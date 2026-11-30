package com.dbcompanion.repository;

import com.dbcompanion.common.db.ProfileEditPolicy;
import com.dbcompanion.model.ProfileEdit.Target;
import com.dbcompanion.model.ProfileEdit.ObjectChoice;
import com.dbcompanion.model.ProfileEdit.ObjectChoices;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ProfileEditRepository {
    private final JdbcTemplate jdbc;
    public ProfileEditRepository(JdbcTemplate jdbc) {
        this.jdbc=new JdbcTemplate(Objects.requireNonNull(jdbc.getDataSource())); this.jdbc.setQueryTimeout(10);
    }
    public void save(String packageOwner, Target target, String value) {
        if("status".equals(target.attribute())){
            jdbc.update(ProfileEditPolicy.statusSql(packageOwner,value),statement->statement.setString(1,target.profile()));return;
        }
        requireSemanticSources(target, value);
        jdbc.update(ProfileEditPolicy.sql(packageOwner), statement -> {
            statement.setString(1,target.profile()); statement.setString(2,target.attribute()); statement.setString(3,value);
        });
    }
    public void requireSemanticSources(Target target, String value) {
        if ("semantic_source".equals(target.attribute())) new SemanticContextRepository(jdbc).requireSources(value);
        if (com.dbcompanion.model.AiMemoryPolicy.LINKS.contains(target.attribute()))
            new AiMemoryPolicyRepository(jdbc).requireLink(target.attribute(), value);
    }
    public void requireSemanticSupport(Target target) {
        if ("semantic_source".equals(target.attribute())) new SemanticContextRepository(jdbc).require();
        if (com.dbcompanion.model.AiMemoryPolicy.LINKS.contains(target.attribute()))
            new AiMemoryPolicyRepository(jdbc).require(target.attribute().equals("memory_store_name") ? "memory" : "guardrail");
    }
    public List<String> credentials() {
        return jdbc.queryForList("""
                SELECT CREDENTIAL_NAME FROM SYS.USER_CREDENTIALS WHERE ENABLED = 'TRUE'
                UNION
                SELECT CREDENTIAL_NAME FROM SYS.ALL_CREDENTIALS
                WHERE ENABLED = 'TRUE' AND CREDENTIAL_NAME = 'OCI$RESOURCE_PRINCIPAL'
                ORDER BY CREDENTIAL_NAME
                """, String.class);
    }
    public boolean credentialAvailable(String name) {
        if ("OCI$RESOURCE_PRINCIPAL".equals(name)) {
            // ADB exposes the enabled resource principal through ALL_CREDENTIALS,
            // including when no credential is owned by the current user.
            return !jdbc.queryForList("SELECT CREDENTIAL_NAME FROM SYS.ALL_CREDENTIALS WHERE ENABLED = 'TRUE' AND CREDENTIAL_NAME = ?", String.class, name).isEmpty();
        }
        return !jdbc.queryForList("SELECT CREDENTIAL_NAME FROM SYS.USER_CREDENTIALS WHERE ENABLED = 'TRUE' AND CREDENTIAL_NAME = ?", String.class, name).isEmpty();
    }
    public List<String> suggestions(String attribute, String provider) {
        if (provider == null || !java.util.Set.of("model", "region","oci_compartment_id").contains(attribute)) return List.of();
        return jdbc.queryForList("""
                SELECT a.ATTRIBUTE_VALUE FROM USER_CLOUD_AI_PROFILE_ATTRIBUTES a
                WHERE a.ATTRIBUTE_NAME = ? AND EXISTS (
                  SELECT 1 FROM USER_CLOUD_AI_PROFILE_ATTRIBUTES p
                  WHERE p.PROFILE_NAME = a.PROFILE_NAME AND p.ATTRIBUTE_NAME = 'provider'
                    AND DBMS_LOB.SUBSTR(p.ATTRIBUTE_VALUE, 4000, 1) = ?)
                FETCH FIRST 200 ROWS ONLY
                """, String.class, attribute, provider).stream().filter(Objects::nonNull).distinct().sorted().toList();
    }
    public ObjectChoices objects(String owner, String filter) {
        var rows = jdbc.query("""
                SELECT DISTINCT OBJECT_NAME, OBJECT_TYPE FROM SYS.ALL_OBJECTS
                WHERE OWNER = ? AND SUBOBJECT_NAME IS NULL
                  AND OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW', 'SYNONYM', 'PROPERTY GRAPH')
                  AND (? IS NULL OR INSTR(UPPER(OBJECT_NAME), UPPER(?)) > 0)
                ORDER BY OBJECT_NAME, OBJECT_TYPE FETCH FIRST 101 ROWS ONLY
                """, (row, index) -> new ObjectChoice(row.getString(1), row.getString(2)), owner, filter, filter);
        return new ObjectChoices(List.copyOf(rows.subList(0, Math.min(100, rows.size()))), rows.size() > 100);
    }
    public List<String> embeddingModels() {
        return jdbc.queryForList("SELECT OWNER||'.'||MODEL_NAME FROM SYS.ALL_MINING_MODELS WHERE MINING_FUNCTION='EMBEDDING' AND ALGORITHM='ONNX' ORDER BY OWNER,MODEL_NAME", String.class);
    }
}
