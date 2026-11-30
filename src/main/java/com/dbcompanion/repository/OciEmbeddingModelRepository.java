package com.dbcompanion.repository;

import com.dbcompanion.model.OciEmbeddingModels;
import com.dbcompanion.model.OciEmbeddingModels.*;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** Uses the same DB Credential and OCI REST transport as profile model selection. */
@Repository
public class OciEmbeddingModelRepository {
    private final OciProfileCatalogRepository catalog;
    private final JsonMapper mapper;
    public OciEmbeddingModelRepository(OciProfileCatalogRepository catalog,JsonMapper mapper){this.catalog=catalog;this.mapper=mapper;}
    public Page list(Request request){
        var response=catalog.request(request.query().credential(),OciEmbeddingModels.uri(request));
        return OciEmbeddingModels.parseRest(response.body(),response.nextPage(),mapper);
    }
}
