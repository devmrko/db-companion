"""Patch only DDS history metadata in a preserved split Ask Oracle export.

The owner creates SQL in a separate native conversation. App history is therefore
the navigation source. Every query scopes to ORA_END_USER_CONTEXT.username;
APEX$SESSION can be NULL under DDS. Existing data grants remain in force.
No grants, credentials or model calls.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil


def sql_value(sql):
    return 'wwv_flow_string.join(wwv_flow_t_varchar2(\n' + ',\n'.join(
        "'" + line.replace("'", "''") + "'" for line in sql.strip().splitlines()) + '))'


def replace_attribute(text, name, value):
    pattern = r'(?s)(,' + re.escape(name) + r'=>).*?(?=\n,p_)'
    assert len(re.findall(pattern, text)) == 1, name
    return re.sub(pattern, lambda m: m[1] + value, text, count=1)


def conversations(schema):
    return f"""WITH chats AS (
 SELECT conversation_id,
        MAX(REGEXP_REPLACE(DBMS_LOB.SUBSTR(prompt,160,1),'[[:space:]]+',' '))
          KEEP (DENSE_RANK FIRST ORDER BY created,id) AS conversation_title,
        MAX(created) AS modified
 FROM {schema}.ADB_CHAT_PROMPTS
 WHERE dbc_dds_app_user=JSON_VALUE(ORA_END_USER_CONTEXT.username,'$' RETURNING VARCHAR2(128))
   AND conversation_id IS NOT NULL AND prompt IS NOT NULL
 GROUP BY conversation_id
)"""


def list_query(schema, pinned=False):
    columns = "'fa-ai-prompt' AS image" if pinned else """conversation_id AS a01,
       'data-conv-id="'||APEX_ESCAPE.HTML_ATTRIBUTE(conversation_id)||'"' AS attributes"""
    return conversations(schema) + f"""
SELECT 1 AS i, conversation_title AS summary,
       APEX_PAGE.GET_URL(p_page=>1,p_items=>'P1_CONV_ID',p_values=>conversation_id) AS url,
       CASE WHEN :P1_CONV_ID=conversation_id THEN 'Y' ELSE 'N' END AS selected,
       {columns}
FROM chats c
WHERE {'EXISTS' if pinned else 'NOT EXISTS'} (
 SELECT 1 FROM {schema}.PIN_CONVERSATIONS p WHERE p.conversation_id=c.conversation_id
)
ORDER BY modified DESC,conversation_id"""


def search_query(schema):
    return conversations(schema) + f"""
SELECT p.conversation_prompt_id AS history_id, c.conversation_id,
       c.conversation_title,
       DBMS_LOB.SUBSTR(TO_CLOB(c.conversation_title)||CHR(10)||p.prompt,4000,1) AS search_text,
       APEX_PAGE.GET_URL(p_page=>1,p_items=>'P1_CONV_ID',p_values=>c.conversation_id) AS conv_url,
       'fa-ai-prompt' AS image, p.created
FROM chats c JOIN {schema}.ADB_CHAT_PROMPTS p ON p.conversation_id=c.conversation_id
WHERE p.dbc_dds_app_user=JSON_VALUE(ORA_END_USER_CONTEXT.username,'$' RETURNING VARCHAR2(128))
ORDER BY p.created DESC,p.id DESC"""


def response_history(schema):
    return f"""DECLARE
 l_response CLOB; l_profile VARCHAR2(300);
BEGIN
 SELECT CASE WHEN prompt_action='SQL' THEN 'SQL | ' ELSE prompt_action||' | ' END||profile_name,
        prompt_response INTO l_profile,l_response
 FROM {schema}.ADB_CHAT_PROMPTS
 WHERE conversation_prompt_id=apex_application.g_x01
   AND dbc_dds_app_user=JSON_VALUE(ORA_END_USER_CONTEXT.username,'$' RETURNING VARCHAR2(128));
 apex_json.open_object;
 apex_json.write('id',apex_application.g_x01);
 apex_json.write('response',l_response);
 apex_json.write('profile_name',l_profile);
 apex_json.write('conversation_time','');
 apex_json.close_object;
EXCEPTION WHEN NO_DATA_FOUND THEN
 apex_json.open_object;apex_json.write('id',apex_application.g_x01);
 apex_json.write('error','No response found for this conversation.');apex_json.close_object;
END;"""


def search_asset(text):
    pattern=r"wwv_flow_imp.g_varchar2_table\(\d+\) := '([0-9A-Fa-f]+)';\n"
    chunks=re.findall(pattern,text);assert chunks,'Expected exported static JavaScript'
    code=bytes.fromhex(''.join(chunks)).decode('utf-8')
    old='    var queryMatch = normalized.match(/[?&]P1_CONV_ID=([^&#]*)/i);'
    assert code.count(old)==1
    code=code.replace(old,"""    // APEX modal search links wrap a URL-encoded target in a dialog-close action.
    var targetMatch = normalized.match(/[?&]target=([^&]*)/i);
    if (targetMatch && targetMatch[1]) normalized = decodeValue(targetMatch[1]);

"""+old)
    old="node.querySelector('a[href*=\"P1_CONV_ID\"]')";assert old in code
    code=code.replace(old,"node.querySelector('a[href]')")
    code=code.replace('".a-SearchResults-item-title,', '".a-ResultsItem-title, .a-SearchResults-item-title,')
    data=code.encode('utf-8').hex().upper()
    lines=''.join(f"wwv_flow_imp.g_varchar2_table({i//200+1}) := '{data[i:i+200]}';\n"
                  for i in range(0,len(data),200))
    text=re.sub(pattern,'',text)
    marker='wwv_flow_imp.g_varchar2_table := wwv_flow_imp.empty_varchar2_table;\n'
    assert text.count(marker)==1
    return text.replace(marker,marker+lines)


def patch(source, output, schema):
    assert re.fullmatch(r'[A-Z][A-Z0-9_]{0,127}', schema)
    assert source.is_dir() and not output.exists()
    assert not output.resolve().is_relative_to(source.resolve()), 'Output must be outside source export'
    home=source/'application/pages/page_00001.sql'
    assert home.is_file() and 'DBC_APEX_SQL_ONLY' in home.read_text(), 'Expected an existing DDS SQL-generation bridge app'
    shutil.copytree(source, output)
    changes=[]
    def update(relative, transform):
        p=output/relative; before=p.read_text(); after=transform(before)
        assert before != after, relative
        p.write_text(after)
        changes.append({'file':relative,'beforeSha256':hashlib.sha256(before.encode()).hexdigest(),
                        'afterSha256':hashlib.sha256(after.encode()).hexdigest()})
    for name,pinned in [('llm_converstions_unpinned',False),('llm_conversations_pinned',True)]:
        update('application/shared_components/navigation/lists/'+name+'.sql',
               lambda s,pinned=pinned:replace_attribute(s,'p_list_query',sql_value(list_query(schema,pinned))))
    def search(s):
        s=replace_attribute(s,'p_query_source',sql_value(search_query(schema)))
        s=s.replace("p_searchable_columns=>'CONVERSATION_TITLE'", "p_searchable_columns=>'SEARCH_TEXT'")
        return s.replace("p_pk_column_name=>'CONVERSATION_ID'", "p_pk_column_name=>'HISTORY_ID'")
    update('application/shared_components/navigation/search_config/search_chats.sql',search)
    update('application/shared_components/logic/application_processes/get_response_history.sql',
           lambda s:replace_attribute(s,'p_process_sql_clob',sql_value(response_history(schema))))
    # App prompt rows are the bridge's own history. Keep explicit identity checks
    # on the prompt region even though the existing DDS data grant already filters.
    def page(s):
        old="' where conversation_id = :P1_CONV_ID'))"
        assert s.count(old)==1
        return s.replace(old,"' where conversation_id = :P1_CONV_ID',\n' and dbc_dds_app_user=JSON_VALUE(ORA_END_USER_CONTEXT.username,''$'' RETURNING VARCHAR2(128))'))")
    update('application/pages/page_00001.sql',page)
    def search_page(s):
        old="'search_as_you_type', 'N'"
        assert s.count(old)==1, 'Inspect search page settings'
        return s.replace(old,"'search_as_you_type', 'Y'")
    update('application/pages/page_00004.sql',search_page)
    update('application/shared_components/files/search_chats_page4_js.sql',search_asset)
    for number in (1,4):
        page=(output/f'application/pages/page_{number:05}.sql').read_text()
        header=page[:page.index('wwv_flow_imp_page.create_page(')]
        (output/f'delete_history_page_{number}.sql').write_text(header+
            f'wwv_flow_imp_page.remove_page(p_flow_id=>wwv_flow.g_flow_id,p_page_id=>{number});\n'
            'wwv_flow_imp.component_end;\nend;\n/\n')
    (output/'install_history.sql').write_text(
        'prompt -- DDS history components only; preserve supporting objects and credentials\n'
        '@@application/set_environment.sql\n'
        "BEGIN wwv_flow_imp.g_mode := 'REPLACE'; END;\n/\n"
        '@@delete_history_page_1.sql\n@@delete_history_page_4.sql\n'+
        '\n'.join('@@'+c['file'] for c in changes)+
        '\n@@application/end_environment.sql\n')
    (output/'history-patch-manifest.json').write_text(json.dumps({'schema':schema,'changes':changes,
        'historySource':'ADB_CHAT_PROMPTS','identityPredicate':'DBC_DDS_APP_USER = ORA_END_USER_CONTEXT.username',
        'schemaOrGrantChanges':False,'originalPreserved':True},indent=2))
    return changes


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--schema',required=True);a=p.parse_args()
    print(json.dumps({'changed':patch(a.source,a.output,a.schema)}))
