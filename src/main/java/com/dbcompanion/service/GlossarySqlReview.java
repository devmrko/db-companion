package com.dbcompanion.service;

import com.dbcompanion.model.BusinessGlossary.Term;
import com.dbcompanion.model.GlossaryRdf.Mapping;
import java.util.*;
import net.sf.jsqlparser.expression.*;
import net.sf.jsqlparser.expression.operators.conditional.AndExpression;
import net.sf.jsqlparser.expression.operators.relational.IsNullExpression;
import net.sf.jsqlparser.expression.operators.relational.ParenthesedExpressionList;
import net.sf.jsqlparser.schema.Column;
import net.sf.jsqlparser.schema.Table;
import net.sf.jsqlparser.statement.select.*;

/** Syntactic evidence only. Never changes the reviewed SQL or its authorization. */
public final class GlossarySqlReview {
    private GlossarySqlReview(){}
    public record Check(String term,long revision,String kind,String status,String expected,String observed){}
    private record Field(String table,String column){}
    private record Part(String op,Object value,List<Part> args){
        boolean uses(Field field){return field.equals(value)||args.stream().anyMatch(child->child.uses(field));}
        void fields(Set<Field> result){
            if(value instanceof Field field)result.add(field);
            for(var child:args)child.fields(result);
        }
        void aggregates(Field field,Set<String> found){
            if(AGGREGATES.contains(op)&&args.size()==1&&field.equals(args.getFirst().value))
                found.add(op+(Boolean.TRUE.equals(value)?"_DISTINCT":""));
            for(var child:args)child.aggregates(field,found);
        }
    }
    private record Item(Part part,String text){}
    private static final Set<String> AGGREGATES=Set.of("SUM","AVG","MIN","MAX","COUNT");
    private static final Set<String> COMPARISONS=Set.of("=","<>","!=",">",">=","<","<=","IS NULL","IS NOT NULL");
    private static final Set<String> FUNCTIONS=Set.of("ROUND","TRUNC","COALESCE","NVL","NULLIF","UPPER","LOWER","LENGTH","ABS","TRIM");

    public static List<Check> review(String sql,ReviewedSql.Scope scope,List<Term> terms){
        if(terms.isEmpty())return List.of();
        Query query=null;
        try{
            if(sql!=null&&sql.length()<=20_000)query=new Query(plain(sql),scope);
        }catch(Exception ignored){ /* Report unsupported statements without guessing. */ }
        var checks=new ArrayList<Check>();
        for(var term:terms){
            if(query==null){checks.add(manual(term,"UNSUPPORTED",term.criteria()));continue;}
            try{checks.addAll(query.inspect(term));}
            catch(Exception ignored){checks.add(manual(term,"UNSUPPORTED",term.criteria()));}
        }
        return List.copyOf(checks);
    }
    private static Check manual(Term term,String kind,String text){
        return new Check(term.term(),term.revision(),kind,"MANUAL",text,"");
    }
    private static PlainSelect plain(String sql) throws net.sf.jsqlparser.JSQLParserException {
        if(!(SelectAiSqlReferences.parseSelect(sql) instanceof PlainSelect select)||select.getWithItemsList()!=null
                ||select.getOracleHierarchical()!=null)throw new IllegalArgumentException();
        return select;
    }

    private static final class Query {
        private final ReviewedSql.Scope scope;
        private final Map<String,String> aliases=new LinkedHashMap<>();
        private final List<Item> projections=new ArrayList<>(),filters=new ArrayList<>();
        Query(PlainSelect select,ReviewedSql.Scope scope){
            this.scope=scope;
            register(select.getFromItem());
            if(select.getJoins()!=null)for(var join:select.getJoins())register(join.getRightItem());
            for(var item:select.getSelectItems())projections.add(item(item.getExpression()));
            if(select.getWhere()!=null)predicates(select.getWhere(),filters,0);
        }
        void register(FromItem from){
            if(!(from instanceof Table table))throw new IllegalArgumentException();
            var parts=SqlObjectName.parts(table.getFullyQualifiedName());
            String name=parts.getLast();
            String alias=table.getAlias()==null?name:SqlObjectName.parts(table.getAlias().getName()).getFirst();
            if(parts.size()>2||parts.size()==2&&!scope.schema().equals(parts.getFirst())||!scope.tables().containsKey(name)
                    ||aliases.containsValue(name)||aliases.putIfAbsent(alias,name)!=null)throw new IllegalArgumentException();
        }
        Field resolve(Column column){
            String name=SqlObjectName.parts(column.getColumnName()).getLast();
            String table=null;
            if(column.getTable()!=null){
                var parts=SqlObjectName.parts(column.getTable().getFullyQualifiedName());
                if(parts.size()==1)table=aliases.get(parts.getFirst());
                if(table==null&&parts.size()<=2&&(parts.size()==1||scope.schema().equals(parts.getFirst()))
                        &&aliases.containsValue(parts.getLast()))table=parts.getLast();
            }else{
                for(String candidate:aliases.values())if(scope.tables().get(candidate).columns().contains(name)){
                    if(table!=null)throw new IllegalArgumentException();
                    table=candidate;
                }
            }
            if(table==null||!scope.tables().get(table).columns().contains(name))throw new IllegalArgumentException();
            return new Field(table,name);
        }
        Part shape(Expression exp,int depth){
            if(depth>32)throw new IllegalArgumentException();
            if(exp instanceof Column c)return new Part("COLUMN",resolve(c),List.of());
            if(exp instanceof LongValue||exp instanceof DoubleValue||exp instanceof StringValue||exp instanceof NullValue||exp instanceof AllColumns)
                return new Part("LITERAL",exp.toString(),List.of());
            if(exp instanceof ParenthesedExpressionList<?> list&&list.size()==1)return shape(list.getFirst(),depth+1);
            if(exp instanceof SignedExpression sign)return new Part("SIGN",sign.getSign(),List.of(shape(sign.getExpression(),depth+1)));
            if(exp instanceof IsNullExpression test)return new Part(test.isNot()?"IS NOT NULL":"IS NULL",null,List.of(shape(test.getLeftExpression(),depth+1)));
            if(exp instanceof BinaryExpression binary){
                String op=binary.getStringExpression().toUpperCase(Locale.ROOT);
                if(!Set.of("+","-","*","/").contains(op)&&!COMPARISONS.contains(op))throw new IllegalArgumentException();
                return new Part(op,null,List.of(shape(binary.getLeftExpression(),depth+1),shape(binary.getRightExpression(),depth+1)));
            }
            if(exp instanceof Function fn){
                String name=fn.getName().toUpperCase(Locale.ROOT);
                if(!AGGREGATES.contains(name)&&!FUNCTIONS.contains(name)||fn.getParameters()==null)throw new IllegalArgumentException();
                return new Part(name,fn.isDistinct()||fn.isUnique(),fn.getParameters().stream().map(arg->shape(arg,depth+1)).toList());
            }
            throw new IllegalArgumentException();
        }
        Item item(Expression exp){
            try{return new Item(shape(exp,0),exp.toString());}
            catch(IllegalArgumentException ignored){return new Item(null,"");}
        }
        void predicates(Expression exp,List<Item> result,int depth){
            if(depth>32)throw new IllegalArgumentException();
            if(exp instanceof AndExpression both){
                predicates(both.getLeftExpression(),result,depth+1);
                predicates(both.getRightExpression(),result,depth+1);
            }else if(exp instanceof ParenthesedExpressionList<?> list&&list.size()==1)predicates(list.getFirst(),result,depth+1);
            else result.add(item(exp));
        }
        List<Check> inspect(Term term){
            var result=new ArrayList<Check>();
            if(!term.criteria().isBlank()){
                try{result.addAll(criteria(term));}
                catch(Exception ignored){result.add(manual(term,"CRITERIA",term.criteria()));}
            }
            var rdf=term.rdf();
            if(rdf!=null){
                for(var mapping:rdf.mappings())mapping(term,mapping,result);
                if(!rdf.scope().isBlank())result.add(manual(term,"SCOPE",rdf.scope()));
                if(!rdf.grain().isBlank())result.add(manual(term,"GRAIN",rdf.grain()));
                for(String rule:rdf.rules())result.add(manual(term,"RULE",rule));
            }
            if(result.isEmpty())result.add(manual(term,"RULE",term.definition()));
            return result;
        }
        List<Check> criteria(Term term) throws net.sf.jsqlparser.JSQLParserException {
            String text=term.criteria().strip();
            if(text.length()>4000||text.contains("--")||text.contains("/*")||text.chars().filter(c->c=='(').count()>64)
                throw new IllegalArgumentException();
            var result=new ArrayList<Check>();
            if(text.matches("(?is)^SELECT\\b.*")){
                var reference=plain(text);
                if(reference.getJoins()!=null||reference.getHaving()!=null||reference.getGroupBy()!=null||
                        reference.getDistinct()!=null||reference.getFetch()!=null||reference.getLimit()!=null||reference.getOffset()!=null)
                    throw new IllegalArgumentException();
                var other=new Query(reference,scope);
                if(!aliases.values().containsAll(other.aliases.values()))throw new IllegalArgumentException();
                for(var item:other.projections)if(!"*".equals(item.text()))result.add(compare(term,item,false));
                for(var item:other.filters)result.add(compare(term,item,true));
            }else{
                // Parse a single expression only. The wrapper is never submitted to a database.
                var select=plain("SELECT "+text.replaceFirst("(?i)^WHERE\\s+","")+" FROM DUAL");
                if(select.getSelectItems().size()!=1||select.getSelectItem(0).getAlias()!=null||select.getDistinct()!=null)
                    throw new IllegalArgumentException();
                var parts=new ArrayList<Item>();
                predicates(select.getSelectItem(0).getExpression(),parts,0);
                for(var item:parts)result.add(compare(term,item,item.part()!=null&&COMPARISONS.contains(item.part().op())));
            }
            if(result.isEmpty())throw new IllegalArgumentException();
            return result;
        }
        Check compare(Term term,Item expected,boolean filter){
            if(expected.part()==null||"LITERAL".equals(expected.part().op()))throw new IllegalArgumentException();
            var items=filter?filters:projections;
            String kind=filter?"FILTER":"FORMULA";
            for(var candidate:items)if(expected.part().equals(candidate.part()))
                return new Check(term.term(),term.revision(),kind,"FOUND",expected.text(),candidate.text());
            if(items.stream().anyMatch(i->i.part()==null))return manual(term,kind,expected.text());
            // Show a contrasting expression only when the same fields identify one candidate.
            var fields=new HashSet<Field>();
            expected.part().fields(fields);
            var related=fields.isEmpty()?List.<Item>of():items.stream().filter(i->fields.stream().allMatch(i.part()::uses)).toList();
            String observed=related.size()==1&&related.getFirst().text().length()<=500?related.getFirst().text():"";
            return new Check(term.term(),term.revision(),kind,"NOT_FOUND",expected.text(),observed);
        }
        private static String aggregate(String key,String name){
            return key.endsWith("_DISTINCT")?key.substring(0,key.length()-9)+"(DISTINCT "+name+")":key+"("+name+")";
        }
        void mapping(Term term,Mapping mapping,List<Check> result){
            if(!scope.schema().equals(mapping.schema())||!scope.tables().containsKey(mapping.table())
                    ||!scope.tables().get(mapping.table()).columns().contains(mapping.column())){
                result.add(manual(term,"MAPPING",""));return;
            }
            var field=new Field(mapping.table(),mapping.column());
            String name=field.table()+"."+field.column();
            if("FILTER".equals(mapping.role())){
                boolean used=filters.stream().anyMatch(i->i.part()!=null&&COMPARISONS.contains(i.part().op())&&i.part().uses(field));
                String status=used?"FOUND":filters.stream().anyMatch(i->i.part()==null)?"MANUAL":"NOT_FOUND";
                result.add(new Check(term.term(),term.revision(),"FILTER_COLUMN",status,name,""));
            }
            if(mapping.aggregation().isEmpty())return;
            var found=new LinkedHashSet<String>();
            for(var item:projections)if(item.part()!=null)item.part().aggregates(field,found);
            String status=found.contains(mapping.aggregation())?"FOUND":!found.isEmpty()?"DIFFERENT":
                    projections.stream().anyMatch(i->i.part()==null)?"MANUAL":"NOT_FOUND";
            result.add(new Check(term.term(),term.revision(),"AGGREGATE",status,
                    aggregate(mapping.aggregation(),name),String.join(", ",found.stream().map(key->aggregate(key,name)).toList())));
        }
    }
}
