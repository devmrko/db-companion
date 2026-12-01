package com.dbcompanion;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.controller.OciProfileCatalogController;
import com.dbcompanion.model.OciProfileCatalog.*;
import com.dbcompanion.repository.OciProfileCatalogRepository;
import com.dbcompanion.service.OciProfileCatalogService;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.SQLException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.UncategorizedSQLException;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.assertj.core.api.Assertions.*;

class OciCatalogueFailureTest {
    Map<?,?> response(RuntimeException failure) {
        var service=new OciProfileCatalogService(null,null,null){@Override public Page list(PoolSession session,Query query){throw failure;}};
        var request=new MockHttpServletRequest();
        try(var session=new PoolSession(new HikariDataSource(),"DEMO",()->{})) {
            request.getSession().setAttribute(PoolSession.ATTRIBUTE,session);
            var result=new OciProfileCatalogController(service).list("APP","OCI$RESOURCE_PRINCIPAL","ocid1.tenancy.oc1..demo","us-ashburn-1",Kind.DISCOVERY,"","ocid1.compartment.oc1..demo","",request);
            assertThat(result.getStatusCode().value()).isEqualTo(502);
            return (Map<?,?>)result.getBody();
        }
    }
    @Test void interruptedIoIsDistinguishedFromAnOciAuthorizationResponse() {
        var data=response(new UncategorizedSQLException("private SQL",null,new SQLException("ORA-18730: Interrupted IO error. private detail","08006",18730)));
        assertThat(data.get("category")).isEqualTo("DATABASE_IO_INTERRUPTED");
        assertThat(data.get("oracleCode")).isEqualTo(18730);
        assertThat(data.get("ociHttpStatus")).isEqualTo(0);
        assertThat(data.get("error").toString()).doesNotContain("private SQL","private detail");
    }
    @Test void actualOciHttpStatusIsPreservedWithoutResponseBody() {
        var data=response(new OciProfileCatalogRepository.HttpFailure(403));
        assertThat(data.get("category")).isEqualTo("OCI_HTTP_ERROR");
        assertThat(data.get("ociHttpStatus")).isEqualTo(403);
        assertThat(data.get("error").toString()).contains("OCI HTTP 403");
    }
}
