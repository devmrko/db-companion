package com.dbcompanion.service;

import com.dbcompanion.model.Ontology;
import com.dbcompanion.model.OntologyRelations;
import com.dbcompanion.model.SelectAiEvidence;
import com.dbcompanion.model.SelectAiTest.AggregationCheck;
import com.dbcompanion.model.SelectAiTest.Outcome;
import java.util.*;
import net.sf.jsqlparser.expression.Expression;
import net.sf.jsqlparser.expression.Function;
import net.sf.jsqlparser.expression.operators.conditional.AndExpression;
import net.sf.jsqlparser.expression.operators.relational.EqualsTo;
import net.sf.jsqlparser.expression.operators.relational.ExistsExpression;
import net.sf.jsqlparser.schema.Column;
import net.sf.jsqlparser.schema.Table;
import net.sf.jsqlparser.statement.select.*;
import tools.jackson.databind.json.JsonMapper;

/** Advisory only. Review the checked SQL and its selected generation-time evidence.
 * Never infer cardinality from object names or ask the database for result values. */
public final class SelectAiAggregation {
    private static final JsonMapper JSON=new JsonMapper();
    private static final AggregationCheck UNSUPPORTED=new AggregationCheck("UNSUPPORTED","","");
    private final Map<String,String> aliases=new HashMap<>();
    private final Map<String,Ontology.Snapshot> tables=new HashMap<>();
    private final List<OntologyRelations.Relation> selected=new ArrayList<>();
    private final Set<AggregationCheck> checks=new LinkedHashSet<>();
    private final String owner;
    private final SelectAiEvidence.Snapshot evidence;
    private record JoinKey(String left,String right) {}
    private record Edge(String left,String right,Set<JoinKey> keys) {}
    private SelectAiAggregation(Outcome result){
        owner=result.profile().selection().owner();
        evidence=result.evidence();
    }

    public static List<AggregationCheck> review(Outcome result,SelectAiReadSql.Checked checked){
        if(result.sqlReferences()==null||!"PARSED".equals(result.sqlReferences().status()))return List.of(UNSUPPORTED);
        try{
            var statement=SelectAiSqlReferences.parseSelect(checked.sql());
            if(!(statement instanceof PlainSelect query)||!simple(query))return List.of(UNSUPPORTED);
            var review=new SelectAiAggregation(result);
            review.inspect(query);
            if(review.aggregated&&(result.confirmation()==null||result.confirmation().conditions().stream()
                    .noneMatch(c->c.key().equals("aggregation")))){
                review.add("NO_GRAIN","","");
            }
            return List.copyOf(review.checks);
        }catch(Exception ignored){
            // An unsupported parser or evidence shape must not change SQL authorization.
            return List.of(UNSUPPORTED);
        }
    }
    private static boolean simple(PlainSelect query){
        return query.getWithItemsList()==null&&query.getOracleHierarchical()==null&&query.getFromItem() instanceof Table
            &&query.getFromItem().getPivot()==null&&query.getFromItem().getUnPivot()==null;
    }
    private void add(String code,String expression,String relation){
        checks.add(new AggregationCheck(code,expression,relation));
    }
    private static String identifier(String name){
        var parts=SqlObjectName.parts(name);
        if(parts.size()!=1)throw new IllegalArgumentException();
        return parts.getFirst();
    }
    private String register(FromItem from){
        if(!(from instanceof Table table)||from.getPivot()!=null||from.getUnPivot()!=null)throw new IllegalArgumentException();
        var parts=SqlObjectName.parts(table.getFullyQualifiedName());
        String name=parts.getLast(),schema=parts.size()==1?owner:parts.getFirst();
        String alias=table.getAlias()==null?name:identifier(table.getAlias().getName());
        if(parts.size()>2||aliases.containsValue(name)||aliases.putIfAbsent(alias,name)!=null)throw new IllegalArgumentException();
        if(evidence!=null&&!schema.equals(evidence.schema()))throw new IllegalArgumentException();
        return alias;
    }
    private boolean aggregated;
    private void inspect(PlainSelect query){
        var functions=new ArrayList<Function>();
        for(var item:query.getSelectItems()){
            var expression=item.getExpression();
            if(expression instanceof Function f&&Set.of("COUNT","SUM","AVG").contains(f.getName().toUpperCase(Locale.ROOT))){
                functions.add(f);
            }else if(!(expression instanceof Column||expression instanceof AllColumns
                    ||expression instanceof net.sf.jsqlparser.expression.LongValue||expression instanceof net.sf.jsqlparser.expression.StringValue)){
                checks.add(UNSUPPORTED);
            }
        }
        if(functions.isEmpty())return;
        aggregated=true;
        if(functions.size()>20)throw new IllegalArgumentException();
        register(query.getFromItem());
        var edges=new ArrayList<Edge>();
        if(query.getJoins()!=null)for(var join:query.getJoins()){
            if(join.isNatural()||join.getOnExpressions().size()!=1||edges.size()>=12)throw new IllegalArgumentException();
            edges.add(edge(register(join.getRightItem()),join.getOnExpressions().iterator().next()));
        }
        boolean exists=query.getWhere() instanceof ExistsExpression;
        if(query.getWhere() instanceof ExistsExpression filter){
            if(!edges.isEmpty()||filter.isNot()||!(filter.getRightExpression() instanceof ParenthesedSelect sub)
                ||!(sub.getSelect() instanceof PlainSelect inner)||!simple(inner)||inner.getJoins()!=null
                ||inner.getGroupBy()!=null||inner.getHaving()!=null)throw new IllegalArgumentException();
            edges.add(edge(register(inner.getFromItem()),inner.getWhere()));
        }else if(query.getWhere()!=null&&query.getWhere().toString().toUpperCase(Locale.ROOT).contains("SELECT"))throw new IllegalArgumentException();
        if(evidence!=null)loadEvidence();
        for(var f:functions)inspectFunction(f,edges,exists);
    }
    private String alias(Column column){
        if(column.getTable()==null&&aliases.size()==1)return aliases.keySet().iterator().next();
        if(column.getTable()==null)return null;
        String value=identifier(column.getTable().getFullyQualifiedName());
        return aliases.containsKey(value)?value:null;
    }
    private Edge edge(String right,Expression on){
        var stack=new ArrayDeque<Expression>();stack.push(on);
        var keys=new HashSet<JoinKey>();String left=null;
        while(!stack.isEmpty()){
            var part=stack.pop();
            if(part instanceof AndExpression both){stack.push(both.getLeftExpression());stack.push(both.getRightExpression());continue;}
            if(!(part instanceof EqualsTo eq)||!(eq.getLeftExpression() instanceof Column a)
                ||!(eq.getRightExpression() instanceof Column b))throw new IllegalArgumentException();
            if(right.equals(alias(a))){var swap=a;a=b;b=swap;}
            String other=alias(a);
            if(other==null||other.equals(right)||!right.equals(alias(b))||left!=null&&!left.equals(other))throw new IllegalArgumentException();
            left=other;keys.add(new JoinKey(identifier(a.getColumnName()),identifier(b.getColumnName())));
        }
        return new Edge(aliases.get(left),aliases.get(right),keys);
    }

    private void loadEvidence(){
        if(evidence==null||evidence.entries().isEmpty())return;
        var items=JSON.readTree(evidence.source()).path("evidence");
        for(var entry:evidence.entries()){
            var table=entry.document().source();
            tables.put(table.table(),table);
        }
        var database=evidence.entries().getFirst().document().source().database();
        var graph=OntologyRelations.analyze(database,evidence.schema(),evidence.entries(),"");
        for(var relation:graph.relations()){
            if(!OntologyInquiry.confirmed(relation)||!relation.condition().isBlank()||!evidence.schema().equals(relation.targetSchema()))continue;
            for(var node:items){
                if("RELATION".equals(node.path("kind").asString())&&node.path("usable").asBoolean(false)
                   &&relation.status().equals(node.path("status").asString())&&relation.source().equals(node.path("source").asString())
                   &&relation.target().equals(node.path("target").asString())&&node.path("from").equals(JSON.valueToTree(relation.sourceColumns()))
                   &&node.path("to").equals(JSON.valueToTree(relation.targetColumns()))){
                    selected.add(relation);break;
                }
            }
        }
    }
    private boolean matches(Edge edge,OntologyRelations.Relation relation){
        boolean forward=edge.left().equals(relation.source())&&edge.right().equals(relation.target());
        if(!forward&&!(edge.right().equals(relation.source())&&edge.left().equals(relation.target())))return false;
        if(relation.sourceColumns().size()!=edge.keys().size()||relation.targetColumns().size()!=edge.keys().size())return false;
        for(int i=0;i<edge.keys().size();i++){
            String source=relation.sourceColumns().get(i),target=relation.targetColumns().get(i);
            if(!edge.keys().contains(forward?new JoinKey(source,target):new JoinKey(target,source)))return false;
        }
        return true;
    }
    private boolean unique(String name,List<String> columns){
        var table=tables.get(name);
        return table!=null&&table.keys().stream().anyMatch(k->OntologyRelations.targetKey(k)&&columns.containsAll(k.columns()));
    }
    private void inspectFunction(Function f,List<Edge> edges,boolean exists){
        String expression=f.toString();
        if(f.getParameters()==null||f.getParameters().size()!=1||expression.length()>256){checks.add(UNSUPPORTED);return;}
        var arg=f.getParameters().getFirst();
        boolean count="COUNT".equalsIgnoreCase(f.getName()),distinct=f.isDistinct()||f.isUnique();
        if(!(arg instanceof Column)&&!(count&&arg instanceof AllColumns)){checks.add(UNSUPPORTED);return;}
        if(count)add(distinct?"COUNT_DISTINCT":"COUNT_ROWS",expression,"");
        String measure=arg instanceof Column c?aliases.get(alias(c)):null;
        if(arg instanceof Column c&&(measure==null||tables.containsKey(measure)&&tables.get(measure).columns().stream()
                .noneMatch(col->col.name().equals(identifier(c.getColumnName()))))){add("UNKNOWN_COLUMN",expression,"");return;}
        if(!count&&distinct&&arg instanceof Column c&&!unique(measure,List.of(identifier(c.getColumnName()))))add("DISTINCT_VALUES",expression,"");
        if(edges.isEmpty())return;
        if(exists)add("EXISTS_FILTER",expression,"");
        if(tables.isEmpty()){add("NO_EVIDENCE","","");return;}
        for(var edge:edges){
            String pair=edge.left()+" ↔ "+edge.right();
            var matching=selected.stream().filter(r->matches(edge,r)).toList();
            if(matching.size()!=1){add("NO_RELATION","",pair);continue;}
            var relation=matching.getFirst();
            if(!unique(relation.target(),relation.targetColumns())){add("NO_KEY","",pair);continue;}
            if(exists||count||distinct)continue;
            if(relation.target().equals(measure)&&!unique(relation.source(),relation.sourceColumns()))
                add("REPEATED_MEASURE",expression,pair);
        }
        if(!count&&!distinct&&!exists&&edges.size()>1)add("MULTIPLE_JOINS",expression,"");
    }
}
