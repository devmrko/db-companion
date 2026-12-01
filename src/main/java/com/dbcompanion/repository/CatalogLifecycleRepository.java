package com.dbcompanion.repository;

import com.dbcompanion.model.MountedCatalogs;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Only owner-local registration state is changed; remote tables and DB links are untouched. */
@Repository
public class CatalogLifecycleRepository {
    private final JdbcTemplate jdbc;
    private final MountedCatalogsRepository mounted;
    public CatalogLifecycleRepository(JdbcTemplate source,MountedCatalogsRepository mounted){
        jdbc=new JdbcTemplate(Objects.requireNonNull(source.getDataSource()));jdbc.setQueryTimeout(30);this.mounted=mounted;
    }
    public MountedCatalogs.Detail read(String name){
        var list=mounted.list();
        if(!"AVAILABLE".equals(list.status()))throw new IllegalStateException("Catalog registration list unavailable");
        var entry=list.items().stream().filter(e->e.name().equals(name)).findFirst().orElseThrow(()->new IllegalArgumentException("Catalog no longer exists"));
        var detail=mounted.detail(entry);
        if(detail.fields().stream().noneMatch(f->Set.of("CATALOG_ID","CREATED","CREATED_AT").contains(f.key())&&f.value()!=null&&!f.value().isBlank()))
            throw new UnsupportedOperationException("Stable catalog identity unavailable");
        return detail;
    }
    public MountedCatalogsRepository.Target api(String action){
        var target=mounted.catalogApiTarget();String method=method(action);
        var methods=jdbc.queryForList("SELECT PROCEDURE_NAME FROM SYS.ALL_PROCEDURES WHERE OWNER=? AND OBJECT_NAME=? AND PROCEDURE_NAME=?",String.class,target.owner(),target.name(),method);
        if(methods.isEmpty())throw new UnsupportedOperationException("Catalog lifecycle API not visible");
        return target;
    }
    public static String method(String action){if(action==null)throw new IllegalArgumentException("Missing catalog operation");return switch(action){case "ENABLE","DISABLE"->"UPDATE_CATALOG_PROPERTY";case "UNMOUNT"->"UNMOUNT";default->throw new IllegalArgumentException("Unsupported catalog operation");};}
    public static String sql(MountedCatalogsRepository.Target api,String action){
        method(action);
        return action.equals("UNMOUNT")?"BEGIN "+api.sql()+".UNMOUNT(catalog_name => ?); END;":
            "BEGIN "+api.sql()+".UPDATE_CATALOG_PROPERTY(catalog_name => ?, catalog_property => 'IS_ENABLED', new_value => ?); END;";
    }
    public void change(MountedCatalogsRepository.Target api,String action,String name){
        method(action);
        if(action.equals("UNMOUNT"))jdbc.update(sql(api,action),name);
        else jdbc.update(sql(api,action),name,action.equals("ENABLE")?"YES":"NO");
    }
    public boolean verified(String action,String name){
        var list=mounted.list();if(!"AVAILABLE".equals(list.status()))return false;
        var rows=list.items().stream().filter(e->e.name().equals(name)).toList();
        if(action.equals("UNMOUNT"))return rows.isEmpty();
        return rows.size()==1&&com.dbcompanion.model.CatalogOperations.enabled(rows.getFirst().enabled())==action.equals("ENABLE");
    }
}
