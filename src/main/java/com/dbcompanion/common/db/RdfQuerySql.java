package com.dbcompanion.common.db;

import com.dbcompanion.model.QueryArchive;

/** Only application-generated SPARQL is executable. No client query text is accepted. */
public final class RdfQuerySql {
    private RdfQuerySql(){}
    public enum Api {
        RDF_APIS("RDF_MATCH","RDF_MODELS"), SEM_APIS("SEM_MATCH","SEM_MODELS");
        final String match, models;
        Api(String match,String models){this.match=match;this.models=models;}
    }
    public static final String NETWORK="DBC_RDF", MODEL="DBC_QUERY", VIEW=NETWORK+"#RDFT_"+MODEL;
    public static String construct(String id,boolean result){return "CONSTRUCT { ?s ?p ?o } WHERE { GRAPH <"+QueryArchive.graph(id,result)+"> { ?s ?p ?o } }";}
    private static String literal(String value){return "'"+value.replace("'","''")+"'";}
    public static String select(Api api,String schema,String id,boolean result){
        com.dbcompanion.model.Ontology.name(schema);
        // SEM_MATCH requires a query literal, not a bind. Its only variable component is a validated UUID.
        return "SELECT COALESCE(SUBJ$RDFCLBT,TO_CLOB(SUBJ$RDFTERM)), COALESCE(PRED$RDFCLBT,TO_CLOB(PRED$RDFTERM)), COALESCE(OBJ$RDFCLBT,TO_CLOB(OBJ$RDFTERM)) FROM TABLE(MDSYS."+api.match+"("
            +literal(construct(id,result))+",MDSYS."+api.models+"('"+MODEL+"'),NULL,NULL,NULL,NULL,'CONSTRUCT_UNIQUE=T CONSTRUCT_STRICT=T',NULL,NULL,"+literal(schema)+",'"+NETWORK+"')) FETCH FIRST "+(QueryArchive.MAX_TRIPLES+1)+" ROWS ONLY";
    }
    public static String insert(String schema){return "INSERT INTO "+ProfileHistorySql.object(schema,VIEW)+" (TRIPLE) VALUES (MDSYS.SDO_RDF_TRIPLE_S(?,?,?,?,?,?))";}
    public static String createNetwork(Api api){return "BEGIN MDSYS."+api.name()+".CREATE_RDF_NETWORK(tablespace_name=>?,network_owner=>?,network_name=>'"+NETWORK+"'); END;";}
    public static String createGraph(Api api){return "BEGIN MDSYS."+api.name()+".CREATE_RDF_GRAPH(rdf_graph_name=>'"+MODEL+"',table_name=>NULL,column_name=>NULL,network_owner=>?,network_name=>'"+NETWORK+"'); END;";}
    public static String setupPreview(Api api,String schema,String tablespace){return createNetwork(api).replace("tablespace_name=>?","tablespace_name=>"+literal(tablespace)).replace("network_owner=>?","network_owner=>"+literal(schema))+"\n/\n"+createGraph(api).replace("network_owner=>?","network_owner=>"+literal(schema))+"\n/";}
}
