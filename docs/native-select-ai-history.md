# Select AI 호출 방식별 실행 이력 확인

과거 질문·SQL을 찾는 경우와 당시 반환 행을 다시 보는 경우는 조회할 이력이 다르다. Select AI 단독 호출, Agent, Conversation을 구분해 조회한다. DB Companion의 **결과 보관**은 성공한 표시 결과를 별도로 저장하는 기능이다.

## DB Companion에서 과거 기록 열기

다른 SQL 클라이언트에서 실행했더라도 현재 로그인 계정의 Oracle 네이티브 뷰에 남아 있는 자료를 읽는다. 이력 조회는 모델 호출·SQL 재실행·테이블 생성을 하지 않는다.

1. **실행 이력 → Agent 실행**에서 Team 실행을 선택하고 Task를 연다.
2. **Tool 호출·당시 출력 → Tool 호출 조회**를 선택한다. 해당 `TEAM_EXEC_ID`와 `TASK_ORDER`의 호출을 10건씩 조회한다.
3. 호출을 선택하면 `INVOCATION_ID`까지 일치하는 입력·`OUTPUT`·`TOOL_OUTPUT`을 연다. 출력이 배열 형태의 행 JSON이면 최대 200행을 표로 미리 본다. 큰 정수는 원문 자릿수를 유지하며, 원본 JSON은 공통 HTML 뷰어에서 확인·복사·내려받는다. 일반 텍스트나 복잡한 출력은 원문으로 확인한다.
4. **저장된 대화**에서는 질문·생성 SQL·응답을 연다. `RUNSQL`의 저장 응답이 생성 SQL인 경우 당시 결과 행과 구분하는 안내를 표시한다.
5. **Select AI SQL / GENERATE → 감사 로그**에서는 조회 권한이 있는 계정으로 검색하고 상세를 연다. 호출 SQL과 **기록된 바인드 값**을 따로 표시한다. 바인드는 해당 상세를 열 때만 읽으며 목록에서는 수집하지 않는다. 입력값이 포함되므로 조직의 감사 조회 권한으로 접근을 제한한다.

Tool 기록이 없는 Task는 실제 Tool 호출이 없다고 표시한다. Task의 완료 상태, 대화 ID나 가까운 시각만으로 조회 실행·Tool 연결을 만들어내지 않는다. 다른 스키마를 선택해서 소유권 제한을 우회할 수 없다. 해당 DB에서 뷰 또는 권한이 없으면 오류와 원천을 안내하며 자동 권한 부여를 하지 않는다.

일반 계정의 Tool·Conversation 읽기는 별도 이력 테이블이나 ADMIN 권한이 필요하지 않았다. 이 환경에서 SQL 매핑과 원본 감사 조회는 일반 계정에 열려 있지 않아 관리자 계정으로 확인했다. 전체 DB의 이력을 읽는 권한과 본인 네이티브 이력 조회 권한을 구분한다.

## 실제 확인 결과

2026-11-28 교육용 Autonomous AI Database 26ai(23.26.4.1.0), 일반 업무 스키마, 합성 데이터로 호출한 뒤 **새 DB 연결**에서 조회했다. 기준 값은 APAC 4행·EU 5행·US 2행이다. 기존 업무 프로파일·데이터는 수정하지 않고 별도 검증 프로파일과 Agent 객체를 사용했다.

| 순서·호출 | 새 연결에서 확인한 이력 | 당시 반환 행 |
|---|---|---|
| 1. 대화 ID 없는 `SELECT AI '질문'` 및 `SELECT AI RUNSQL …` | 공개 Conversation 이력에 없음. 관리자의 `V$MAPPED_SQL`에서 SQL 문법 호출의 원문·변환 SQL 확인 | 매핑 뷰에 없음 |
| 1. 대화 ID 없는 `DBMS_CLOUD_AI.GENERATE(...)` | `SHOWSQL`·`RUNSQL` 성공. 공개 Conversation 이력에 없음. 이번 함수 호출의 질문은 `V$MAPPED_SQL`에서도 발견되지 않음 | 함수 반환값에는 행 JSON. 해당 이력으로 보관되지 않음 |
| 2. 사용자 정의 PL/SQL Tool을 호출한 Agent | Team 상태, Task 입력·최종 답변, Tool 입력·출력 | `USER_AI_AGENT_TOOL_HISTORY.OUTPUT`에 실제 3행 JSON 포함 |
| 2. 내장 SQL Tool을 호출한 Agent | Team·Task·Tool 이력. Task 최종 결과에도 이번에는 3행 JSON 포함 | Tool `OUTPUT`에 실제 3행 JSON 포함 |
| 3. `conversation=true`만 지정한 세션 대화 | 같은 연결과 새 연결 모두 공개 Conversation 뷰에서 질문을 찾지 못함 | 호출 반환값과 영구 이력을 구분 |
| 3. 이름 있는 Conversation + 함수 `SHOWSQL` | 질문·생성 SQL | 없음 |
| 3. 이름 있는 Conversation + 함수 `RUNSQL` | 질문·생성 SQL. 호출 반환값은 행 JSON | `PROMPT_RESPONSE`에는 원본 행 없음 |
| 3. 이름 있는 Conversation + 함수 `EXPLAINSQL` | 질문·SQL을 포함한 설명문 | 원본 결과 표가 아님 |
| 3. 이름 있는 Conversation + 함수 `NARRATE` | 질문·숫자가 포함된 서술형 응답 | 원본 결과 표가 아님 |
| 3. 이름 있는 Conversation + 함수 `CHAT` | 질문·응답문 | 데이터 조회 행 보관 기능과 구분 |
| 3. 이름 있는 Conversation + `SELECT AI '질문'` | 기본 `RUNSQL`로 기록. 질문·생성 SQL | 호출 시 표는 반환하지만 `PROMPT_RESPONSE`에는 원본 행 없음 |

이번 시험에서 이름 있는 대화는 `retention_days:1`로 생성했고 설정값 1을 다시 읽었다. 실제 하루 경과 후 삭제는 시험하지 않았다. Agent Task가 자동으로 만든 대화는 보존 7일·대화 길이 30으로 조회됐다. 대화 길이는 모델에 전달하는 맥락 범위이며 결과 행의 보관 한도가 아니다.

이 결과는 해당 DB 패치·모델·작은 합성 데이터의 검증이다. 큰 Tool 출력의 잘림, 장기 보존·정리, 다른 모델·DB 패치, DB 재시작 후 매핑 유지까지 검증한 것은 아니다.

## 1. Select AI 단독 호출

두 인터페이스를 각각 확인한다. `<PROFILE_NAME>`은 세션 대화를 사용하지 않는 자신의 프로파일명으로 바꾼다. 모델 호출이 발생한다.

```sql
BEGIN
  DBMS_CLOUD_AI.SET_PROFILE('<PROFILE_NAME>');
  DBMS_CLOUD_AI.CLEAR_CONVERSATION_ID();
END;
/
SELECT AI 'Count all LAB_ACTIVITY rows by REGION';

SELECT DBMS_CLOUD_AI.GENERATE(
  prompt       => 'Count all LAB_ACTIVITY rows by REGION',
  profile_name => '<PROFILE_NAME>',
  action       => 'runsql',
  attributes   => '{"conversation":false}') AS response
FROM dual;
```

SQL 문법의 매핑은 이번 DB에서 `V$MAPPED_SQL`로 조회됐다. 일반 실습 계정은 ORA-00942가 발생했고 ADMIN은 조회됐다. 이력을 위해 일반 사용자에게 추가 권한을 부여하지 않았다.

```sql
-- 허용된 관리자 연결에서만 실행. 결과 행을 보관하는 뷰가 아님.
SELECT sql_id, sql_fulltext, mapped_sql_id, mapped_sql_fulltext,
       translation_timestamp
FROM v$mapped_sql
WHERE UPPER(sql_text) LIKE 'SELECT AI%';
```

`V$MAPPED_SQL`은 메모리의 SQL 변환 매핑이다. 영구 실행 감사나 결과 보관으로 취급하지 않는다. 이번 DB에서 `V$CLOUD_AI_SQL` 이름은 확인되지 않았으므로 다른 환경의 예제를 그대로 적용하지 않는다.

## 2. Agent 이력

`RUN_TEAM`을 초기화 없이 호출하면 이번 DB에서는 ORA-20053이 발생했고 Team·Task·Tool 기록이 생성되지 않았다. `SET_TEAM`으로 세션을 준비하거나 명시적 Conversation ID를 전달한다. 아래는 기존 Team을 사용하는 예다.

```sql
BEGIN
  DBMS_CLOUD_AI_AGENT.SET_TEAM(team_name=>'<TEAM_NAME>');
END;
/
VARIABLE answer CLOB
BEGIN
  :answer := DBMS_CLOUD_AI_AGENT.RUN_TEAM(
    team_name=>'<TEAM_NAME>', user_prompt=>'<QUESTION>');
END;
/
SELECT :answer AS response FROM dual;

SELECT team_exec_id, team_name, state, start_date, end_date
FROM user_ai_agent_team_history
WHERE team_name='<TEAM_NAME>' ORDER BY start_date DESC;

SELECT task_order, task_name, input, result, state, conversation_params
FROM user_ai_agent_task_history
WHERE team_exec_id='<TEAM_EXEC_ID>' ORDER BY task_order, start_date;

SELECT invocation_id, task_order, tool_name, input, output, tool_output
FROM user_ai_agent_tool_history
WHERE team_exec_id='<TEAM_EXEC_ID>' ORDER BY start_date, invocation_id;
```

`OUTPUT`은 Tool의 실제 반환값이며 이번 결과는 `{"status":"success","result":"[행 JSON 문자열]"}` 구조였다. `TOOL_OUTPUT`은 별도 진단 출력이다. `RESULT`는 Agent의 최종 응답이므로 항상 원본 표라고 가정하지 않는다. 이번 Task 순번은 **0**부터 시작했다. 목록에서 읽은 실제 순번으로 상세를 요청한다.

내장 SQL Tool 첫 실행은 `SUCCEEDED`였지만 “조회가 필요하다”는 답만 남기고 Tool을 호출하지 않았다. 지시를 보강한 재실행에서 실제 Tool 호출·출력·기준 행 수를 확인했다. 성공 상태만으로 실제 조회를 판정하지 않는다.

초기 DB 검증에서는 기존 Agent Task 상세 API로 최종 결과 JSON을 읽었다. 이후 Tool 목록·상세와 저장된 출력의 표 렌더링을 추가했다. 현재 사용 방법은 앞의 **DB Companion에서 확인** 절차를 따른다. Task 최종 답변과 실제 Tool 출력은 별도로 표시한다.

## 3. 이름 있는 Conversation

프로파일의 `conversation=true`만 지정한 세션 대화는 공개 이력으로 조회할 수 없다. 여러 연결에서 이력을 읽으려면 이름 있는 대화를 만들고 ID를 명시한다. 예제는 SQLcl에서 실행하며 새 대화를 생성하고 모델을 호출한다.

```sql
VARIABLE cid VARCHAR2(128)
VARIABLE answer CLOB
BEGIN
  :cid := DBMS_CLOUD_AI.CREATE_CONVERSATION(attributes=>
    '{"title":"History example","description":"Synthetic history test","retention_days":1}');
  :answer := DBMS_CLOUD_AI.GENERATE(
    prompt=>'Count all LAB_ACTIVITY rows by REGION',
    profile_name=>'<PROFILE_NAME>', action=>'runsql',
    params=>'{"conversation_id":"'||:cid||'"}');
END;
/
SELECT :cid AS conversation_id, :answer AS response FROM dual;
```

SQL 문법을 사용한다면 같은 연결에서 `DBMS_CLOUD_AI.SET_CONVERSATION_ID(:cid)`와 `SET_PROFILE`을 실행한 후 `SELECT AI '질문'`을 호출한다. SQLcl에서 따옴표 없이 질문에 콜론을 넣으면 바인드 변수로 처리되어 ORA-17041이 날 수 있다. 검증 중 발생한 이 오류는 질문을 작은따옴표로 감싼 뒤 해결했다.

아래는 조회만 수행한다. 새 연결에서는 `<CONVERSATION_ID>`를 앞서 반환된 값으로 바꾼다.

```sql
SELECT conversation_id, conversation_title, retention_days,
       conversation_length, created, modified
FROM user_cloud_ai_conversations
WHERE conversation_id='<CONVERSATION_ID>';

SELECT conversation_prompt_id, profile_name, prompt_action,
       prompt, prompt_response, created
FROM user_cloud_ai_conversation_prompts
WHERE conversation_id='<CONVERSATION_ID>' ORDER BY created;
```

이번 DB의 `DBA_CLOUD_AI_CONVERSATION_PROMPTS`에는 소유자·프로파일·액션·일시 등 메타데이터만 있고 `PROMPT`·`PROMPT_RESPONSE` 열은 없었다. ADMIN이라고 이 뷰에서 모든 사용자의 질문·응답 본문을 읽을 수 있다고 안내하지 않는다. 실제 열은 `ALL_TAB_COLUMNS`로 먼저 확인한다.

## 당시 결과 표가 필요한 경우

- Agent로 실행했다면 해당 실행 ID의 Tool `OUTPUT`과 Task `RESULT`부터 확인한다. 저장된 출력이 있는 범위에서 당시 값을 읽을 수 있다.
- 단독 Select AI 또는 일반 이름 있는 Conversation의 `RUNSQL`이라면 생성 SQL 이력과 반환 행 보관을 구분한다. 이 시험의 대화 이력에는 당시 행이 없었다.
- DB Companion의 [결과 보관](select-ai-result-history.md)은 표시한 행을 사용자가 명시적으로 저장한다. 기존 Agent 네이티브 출력과 별개의 경로다. 저장하지 않은 모든 외부 실행을 소급 복원하는 기능은 아니다.

## 웹에서 확인한 수집 방법

2026-11-28 Oracle 공식 문서·공식 SDK·공식 예제를 추가 조사했다. 기존 이력 조회와 앞으로 실행할 결과 수집을 구분한다.

| 목적 | 방법 | 적용 조건 |
|---|---|---|
| SQLcl에서 `SELECT AI` 결과 남기기 | `SET SQLFORMAT JSON`과 `SPOOL <FILE> CREATE`로 실행 출력을 파일에 기록 | 실행 전에 스풀을 켜야 함. DB 전체의 자동 결과 이력은 아님 |
| 함수·앱 실행 결과를 자동 보관 | `GENERATE(..., action=>'runsql')`의 반환 CLOB 또는 앱이 실제 받은 행을 공통 실행 서비스에서 저장 | 공식 반환 API를 활용한 앱/PLSQL 구현안. 내장 자동 로그 설정을 뜻하지 않음 |
| 대화 질문·SQL 이력 유지 | 이름 있는 Conversation ID를 지정하고 보존 기간 설정 | `RUNSQL`의 원본 행 자동 보관으로 확대하지 않음 |
| 기존 Agent 반환값 조회 | Team 실행 ID로 Task·Tool 이력 연결 | 실제 Tool이 호출되고 출력이 기록된 실행에 적용 |

DB Companion 적용안은 **공통 실행 서비스에서 반환 행을 받은 직후 자동 저장하는 옵션**이다. 이미 받은 행과 SQL을 저장하므로 보관을 위해 모델 호출이나 업무 SQL을 추가 실행할 필요가 없다. 현재 선택형 보관 기능과 저장 한도·소유자 격리를 재사용할 수 있다. 이 옵션은 아직 구현하지 않았다. 앱을 통과하지 않는 SQLcl·APEX·MCP 직접 호출은 각각의 실행 경로에서 수집해야 한다.

추가 후보로 공식 `DBMS_CLOUD_AI_AGENT.RUN_TOOL` 직접 호출 API도 조사했다. 실제 DB에서 기존 사용자 정의 Tool을 직접 실행하자 결과 3행은 반환했으나 **새 Tool 이력은 추가되지 않았다**. 따라서 `RUN_TOOL`로 경로만 바꾸면 자동 이력이 생긴다고 안내하지 않는다. 이 시험은 Task를 실행하는 `RUN_TEAM`과 별개다.

이번 조사에서는 임의 클라이언트의 모든 단독 Select AI 결과 행을 서버에서 영구 자동 보관하는 공개 설정이나, 기록되지 않은 과거 행을 복원하는 Select AI API를 찾지 못했다. 기능 부재 전체를 증명한 것은 아니다. 질문·SQL 이력, 메모리 매핑, 새 실행의 결과 수집을 별도 기능으로 설계한다.

방법 근거: [SQLcl 결과 형식과 SPOOL](https://docs.oracle.com/en/database/oracle/sql-developer-command-line/25.4/sqcug/formatting-query-results.html), [GENERATE 함수](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/dbms-cloud-ai-package.html), [SQL에서의 Select AI 활용과 결과 영속화 고려](https://docs.oracle.com/en/database/oracle/oracle-database/26/selai/use-select-ai-in-sql-queries.html), [Tool 직접 호출 API](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/dbms-cloud-ai-agent-package.html).

공식 참조: [Conversation 구분·보존](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/select-ai-enable-conversations.html), [Agent 이력 뷰](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/dbms-cloud-ai-agent-views-history.html), [Agent SQL Tool 예제](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/examples-using-select-ai-agent.html), [메모리의 SQL 매핑](https://docs.oracle.com/en/database/oracle/oracle-database/26/refrn/V-MAPPED_SQL.html).

## Unified Auditing으로 Select AI 실행을 분류할 수 있는가

감사 로그는 일반 DB 계정에서도 남지만 **패키지 실행 감사만으로 모든 Select AI 실행을 정확히 세거나 질문·SQL·결과를 한 건으로 연결할 수는 없었다.** 다음은 2026-11-28 같은 교육용 DB에서 일반 계정으로 실제 시험한 결과다. DDS는 사용하지 않았다.

`DBMS_CLOUD_AI`·`DBMS_CLOUD_AI_AGENT`의 EXECUTE 정책과 합성 `LAB_ACTIVITY` 테이블의 ALL 정책을 별도로 만들고 해당 실습 계정에만 적용했다. 각각 새 연결에서 실행하고 정책 2개와 검증용 프로시저를 삭제한 뒤 다른 관리자 연결로 감사 17건을 읽었다. 기존 감사 자료는 삭제하지 않았다.

| 실제 시험 | 감사에서 확인한 내용 | 분류·연결의 한계 |
|---|---|---|
| `SELECT AI '질문'` 2회 | `translate_sql(sql_text=>:1, translated_text=>:2)` 감사의 `SQL_BINDS`에 원문 질문. 별도 테이블 감사에는 생성 SELECT | 두 번의 조회 기록에 대해 질문을 가진 변환 감사는 1건. 패키지 호출 수를 실행 횟수로 쓰면 누락 |
| 프로파일 활성 상태의 일반 SELECT | 같은 `translate_sql` 패키지 감사에 일반 SELECT 원문이 바인드로 기록 | 패키지명·`translate_sql` 존재만으로 Select AI라고 분류하면 오탐 |
| `GENERATE` 질문 리터럴 | 호출 SQL에 질문·프로파일·액션 | 이 직접 호출은 식별 가능 |
| `GENERATE` 질문 VARCHAR2 바인드 | 호출 SQL과 `SQL_BINDS`에 질문 | SQL 본문만 읽으면 질문을 놓침 |
| `GENERATE` 질문 CLOB 바인드 | 이번 짧은 CLOB 질문도 바인드에서 확인 | 긴 CLOB의 완전 수집은 시험하지 않음 |
| 사용자 프로시저 내부 `GENERATE` | 감사 대상 객체는 `DBMS_CLOUD_AI`, `SQL_TEXT`는 외부 프로시저 호출, 바인드에는 질문 | 본문에는 `GENERATE`가 없어 프로시저 구현을 모르면 세부 동작을 확정하기 어려움 |
| `SET_PROFILE`·`CLEAR_CONVERSATION_ID`·`GET_PROFILE` | 같은 패키지의 EXECUTE 감사로 기록 | 조회 질문 실행과 별도 분류 필요 |
| 잘못된 액션 오류를 호출 블록이 처리 | 호출에서는 ORA-20000 확인, 패키지 감사 `RETURN_CODE=0` | 이 0을 모델·조회 성공으로 표시하면 잘못된 판정 |

변환 감사와 실제 테이블 조회 감사는 같은 세션이어도 `STATEMENT_ID`가 달랐고, 이번 감사 17건의 `EXECUTION_ID`는 모두 NULL이었다. 사용자·시각·세션이 가깝다는 이유만으로 확정 연결하지 않는다. 검증용 `CLIENT_IDENTIFIER`는 시험 케이스를 대조하기 위한 값이며 실제 제품의 Select AI 분류 근거로 사용하지 않았다.

SQLcl은 일부 PL/SQL을 보조 바인드가 있는 블록으로 재작성했다. 따라서 호출자가 작성한 코드의 변수명·형식이 감사 기록에 그대로 남는다고 가정하지 않는다. 실패 시험에서 이전 결과가 들어 있던 IN OUT 바인드도 감사에 보였으나 이는 해당 실패 호출의 결과가 아니다. `SQL_BINDS`를 반환 결과 저장소로 취급하지 않는다.

Oracle는 패키지의 개별 함수·프로시저를 따로 감사할 수 없으며 패키지 전체를 감사한다고 설명한다. 또한 EXECUTE 감사의 성공은 함수·프로시저를 찾아 실행 권한을 확인한 범위를 의미하며 내부 처리 성공과 구분한다. [공식 동작 설명](https://docs.oracle.com/en/database/oracle/oracle-database/26/dbseg/auditing-object-actions.html)

### 현재 DB Companion에서 보이는 범위

같은 실제 감사 자료로 기존 `/db/audit/list` API를 호출했다. `source=original&scope=dds`는 0건, `source=original&scope=all`은 해당 패키지 9건을 반환했다. **원본 전체 조회는 일반 사용자 감사도 읽지만 기본 DDS 필터에서는 제외된다.** 별도 `DBC_AUDIT_ARCHIVE` 수집기는 현재 `END_USER_NAME IS NOT NULL`인 DDS 기록만 복사한다.

기존 `/db/audit` 목록·상세와 DDS 보관 수집기는 그대로다. 이번 보완은 **실행 이력 → Select AI SQL / GENERATE → 감사 로그**의 선택 상세에 `SQL_BINDS`·`CLIENT_IDENTIFIER`를 추가했다. 기존 `CLIENT_PROGRAM_NAME`도 함께 읽는다. 패키지 감사만 확인된 행을 SQL 질문 실행 성공으로 승격하지 않으며, 바인드 문자열을 해석한 Select AI 전용 분류·실행 간 확정 연결은 미구현이다.

보완한다면 원본 감사 조회에 바인드를 포함하고, 실제 원문 `SELECT AI` 또는 직접 `GENERATE` 호출을 확인한 항목과 패키지 접근만 확인한 항목을 구분해야 한다. 반복 실행 누락을 막으려면 실제 데이터 접근 감사·SQL 매핑·Conversation/Agent 원천도 함께 검토해야 한다. 이들을 일대일로 연결하는 완성된 공통 추적기는 이번 시험으로 검증한 것이 아니다.

이번 감사 생성 시험은 SQLcl에서의 일반 계정 호출 범위다. 후속 앱 시험에서 원본 질문 바인드 상세를 확인했다. Ask Oracle UI에서 같은 감사 정책을 켠 실행, 다른 클라이언트·동시 실행·긴 질문·패키지 간 중첩 호출은 미검증이다. 감사 분류·DDS 보관 수집기는 변경하지 않았다.

## 추가 웹 조사와 실제 적용 범위

2026-11-28 확인. 공식 문서에 소개된 기능과 해당 DB에서 실제로 조회 가능한 기능을 구분했다.

| 경로 | 실제 확인 | 제품 적용 |
|---|---|---|
| `V$CLOUD_AI_SQL` | 일반 계정·ADMIN 모두 ORA-00942. ADMIN의 공개 동의어·객체·열 목록에도 노출되지 않음 | 이미 검증한 `SYS.V_$MAPPED_SQL` 경로 유지. 이 오류만으로 모든 DB에서 미지원이라고 단정하지 않음 |
| Tool 이력 | 일반 계정에서 입력·출력과 정확한 실행·Task·호출 키 조회 | Task 상세의 Tool 목록·출력 표·원문 뷰어 연결 |
| 감사 바인드 | 실제 SQLcl 호출 질문이 `SQL_BINDS`에 존재 | 권한 있는 로그인 계정으로 선택 상세에서 원문 조회 |
| `DBMS_USERDIAG` | 패키지·서명 존재. 같은 테스트 연결의 enable/disable 성공. `SESSION_CLOUD_TRACE`는 0행. 기본 로깅 버킷·인증 설정 없음 | 수집 성공으로 표시하지 않음. 트레이스 상시 활성화·DB 전역 로깅 설정 변경 없음 |
| 모델 게이트웨이 | `provider_endpoint`, LiteLLM OCI 지원, Langfuse 프록시 로깅의 공식 문서 확인 | 이 DB에서 통합 배포·호출 미검증. 제품의 완료된 중앙 이력 기능으로 제공하지 않음 |
| Select AI Observe | Oracle 소개 자료에서 비용·호출 수·상호작용 이력 방향 확인. 별도 활성화 API는 확보하지 못함 | 별도 Observe 활성화 메뉴를 만들지 않음 |

SQL Trace는 SQL·바인드·실행 흐름을 진단하는 경로다. 공식 문서는 Object Storage 버킷·인증 및 DB 로깅 속성을 먼저 구성하도록 안내한다. 이번 설정 없는 호출의 0행은 그 원인을 확정한 결과가 아니며, 올바른 저장소 설정과 타깃 지정 뒤 수집·해제·새 연결 재조회까지 추가 검증해야 한다. 세션 뷰는 연결 종료 후 사라지므로 영구 이력 테이블로 취급하지 않는다.

### V$CLOUD_AI_SQL 이름의 추가 확인

2026-11-28 관리자 추가 조회에서 `DBA_OBJECTS`·`DBA_SYNONYMS`·`V$FIXED_TABLE`에는 `V$MAPPED_SQL`과 그 원본 뷰가 보였으나 `CLOUD_AI_SQL` 이름은 없었다. `SYS.V_$CLOUD_AI_SQL`, `SYS.V$CLOUD_AI_SQL`, `C##CLOUD$SERVICE.V$CLOUD_AI_SQL` 직접 조회도 ORA-00942였고 `SYS.V_$MAPPED_SQL`은 성공했다. 단순 공개 동의어 누락만으로 설명되지 않는다. Autonomous ADMIN은 SYS가 아니므로 이 결과를 모든 내부 컨테이너의 객체 부재 증명으로 확대하지 않는다.

사용자 요청에 따라 같은 DB의 `ADMIN`·일반 스키마 계정에 같은 SQL을 각각 신규 연결로 재실행했다. `SESSION_USER`·`CURRENT_USER`·`CURRENT_SCHEMA`가 실제 로그인 계정과 일치함을 확인했다. 기본 활성 역할과 `DBMS_SESSION.SET_ROLE('NONE')` 후의 두 조건을 시험했고, 접속 종료로 세션 변경을 마쳤다. 지속적인 GRANT·REVOKE는 하지 않았다.

| 조회 이름 | ADMIN 기본 역할 / 역할 없음 | 일반 계정 기본 역할 / 역할 없음 |
|---|---|---|
| `V$CLOUD_AI_SQL` | ORA-00942 / ORA-00942 | ORA-00942 / ORA-00942 |
| `SYS.V_$CLOUD_AI_SQL` | ORA-00942 / ORA-00942 | ORA-00942 / ORA-00942 |
| `SYS.V$CLOUD_AI_SQL` | ORA-00942 / ORA-00942 | ORA-00942 / ORA-00942 |
| `C##CLOUD$SERVICE.V$CLOUD_AI_SQL` | ORA-00942 / ORA-00942 | ORA-00942 / ORA-00942 |
| `V$MAPPED_SQL` | 성공 / 성공 | ORA-00942 / ORA-00942 |
| `SYS.V_$MAPPED_SQL` | 성공 / 성공 | ORA-00942 / ORA-00942 |

관리자는 `SYS.V_$MAPPED_SQL`의 SYS 부여 직접 SELECT 권한을 갖고 있었다. 일반 계정은 활성 역할·관련 직접 권한·사전 전체 조회 권한이 없었다. 따라서 `V$MAPPED_SQL`에서는 계정 권한 차이가 확인된다. `V$CLOUD_AI_SQL`은 ADMIN에서도 같은 오류이므로 일반 계정만의 권한 부족으로 설명되지 않지만, Oracle 내부 권한이나 서비스 제공 차이까지 배제한 것은 아니다. 원천별로 이 차이를 유지하며 두 뷰의 오류 원인을 동일하게 취급하지 않는다.

#### 실제 READ 부여·새 접속·회수 시험

2026-11-28 사용자 승인 후 ADMIN으로 교육용 일반 계정에 임시 READ 부여를 실제 실행했다. 부여 전 관련 SYS 객체 권한은 없었다.

| ADMIN에서 실행한 SQL | 실제 부여 결과 | 신규 일반 계정 접속 조회 |
|---|---|---|
| `GRANT READ ON SYS.V_$CLOUD_AI_SQL TO <LAB_USER>` | GRANT 자체 ORA-00942 | 동의어·원본 이름 모두 ORA-00942 |
| `GRANT READ ON SYS.V_$MAPPED_SQL TO <LAB_USER>` | 성공. DBA_TAB_PRIVS에서 READ 확인 | `V$MAPPED_SQL`·`SYS.V_$MAPPED_SQL` 모두 조회 성공 |

실제 사용 시 ADMIN에서 아래 SQL의 `<DB_USER>`를 조회할 계정명으로 치환한다. 해당 뷰의 읽기 권한이며 자기 스키마 기록만으로 제한하는 권한은 아니다. 전체 DB의 SQL 매핑을 읽어야 하는 계정에만 부여한다. 일반 계정으로 새로 로그인하고 **실행 이력 → Select AI SQL / GENERATE → SQL 매핑**에서 확인한다.

```sql
-- ADMIN: SQL 매핑 조회에 필요한 최소 권한
GRANT READ ON SYS.V_$MAPPED_SQL TO <DB_USER>;
```

Feedback에서 마지막 SQL을 참조하는 별도 사용법은 공식 문서의 `SYS.V_$SESSION` READ도 확인한다. 이번 시험에서는 SQL 매핑 조회만 검증했고 SESSION 권한은 부여하지 않았다. 기존 DB Companion의 SQL 매핑 화면도 이 READ 부여 예제를 제공한다.

시험 후 새로 추가된 `SYS.V_$MAPPED_SQL`의 READ만 회수했고 관리자 새 연결의 권한 목록이 부여 전과 동일한 빈 목록으로 복원됐음을 확인했다. 따라서 시험 완료 시 일반 계정의 권한은 남아 있지 않다. 이 결과는 **MAPPED_SQL의 권한 해결은 실제 성공, CLOUD_AI_SQL은 ADMIN의 해당 GRANT로 해결되지 않음**을 구분한 것이다. 후자의 정확한 서비스 제공·내부 권한·문서 명칭 원인은 미확정이다.

사용자가 지목한 [Oracle skills 원문](https://github.com/oracle/skills/blob/main/db/features/select-ai.md#history-and-observability)의 384~402행도 다시 확인했다. 해당 절은 `V$CLOUD_AI_SQL` 조회를 안내하지만 그 뷰의 별도 GRANT·설치·활성화 방법은 명시하지 않는다. 앞부분의 DBMS_CLOUD_AI/AGENT EXECUTE 안내를 해당 뷰의 READ 권한 안내와 혼동하지 않는다.

#### GRANT SELECT 명령 그대로의 추가 시험

사용자가 제시한 AI 개요의 명령은 `READ`가 아닌 `SELECT`이므로 2026-11-28 ADMIN에서 별도로 실행했다. `GRANT SELECT ON SYS.V_$CLOUD_AI_SQL TO WS_LAB`도 부여 자체가 ORA-00942였고, 대조군 `GRANT SELECT ON SYS.V_$MAPPED_SQL TO WS_LAB`은 성공했다. 신규 WS_LAB 연결에서 CLOUD 동의어·원본은 계속 ORA-00942, MAPPED 동의어·원본은 읽기 성공이었다. 따라서 이 환경에서 단순히 READ 대신 SELECT를 주면 해결된다는 결과는 아니었다.

시험 후 새 SELECT 권한을 회수하고 관리자 새 연결에서 부여 전과 동일한 빈 권한 목록을 확인했다. 기존 권한이나 네트워크 허용 목록은 변경하지 않았다.

제시한 `ALL_OBJECTS WHERE OBJECT_NAME LIKE '%CLOUD_AI%'`도 ADMIN·일반 계정에서 그대로 실행했다. 각각 37·24개 객체가 나왔으나 CLOUD_AI_SQL 이름은 없었다. ALL_OBJECTS는 로그인 계정이 볼 수 있는 객체만 보여주므로, 이 결과를 SYS 내부 객체 부재나 모든 환경의 미지원 증명으로 쓰지 않는다. 상세 원본은 비공개 artifact의 `grant-probe-1795872926970347000-*`, `cloud-exact-objects-1795872952891488000-*`이다.

Oracle의 [READ·SELECT 권한 설명](https://docs.oracle.com/en/database/oracle/oracle-database/26/dbseg/managing-object-privileges.html)에 따르면 두 권한 모두 일반 SELECT 조회를 허용하고, SELECT는 추가로 잠금·FOR UPDATE를 허용한다. 이번 시험은 조회 권한 대조이며 잠금 작업은 하지 않았다. SHOWSQL은 현재 요청의 SQL 생성 확인으로, 과거 실행 이력 조회를 대체하지 않는다.

#### 활성 프로파일·동일 세션 재현

문서와 같이 같은 SQLcl 연결에서 `SET_PROFILE` → `GET_PROFILE` → 실제 `SELECT AI SHOWSQL` → 뷰 조회 순서도 시험했다. 일반 계정에 `SYS.V_$MAPPED_SQL`의 임시 READ를 부여한 상태다. `GET_PROFILE`은 스키마를 포함한 `"WS_LAB"."WS_HX_PROFILE"`을 반환했고, 합성 `LAB_ACTIVITY` 전체 행 수 질문의 생성 SQL은 `SELECT COUNT(*) ... FROM "WS_LAB"."LAB_ACTIVITY"`로 성공했다. SHOWSQL 시험이므로 생성한 업무 SELECT를 실제 실행한 결과 행 시험과는 구분한다.

직후 `V$CLOUD_AI_SQL`·`SYS.V_$CLOUD_AI_SQL`은 여전히 ORA-00942였고 `V$MAPPED_SQL`에는 방금 질문과 SHOWSQL의 변환 SQL이 있었다. 따라서 해당 환경에서 **프로파일 활성화 누락이나 SELECT AI 호출 전 조회였기 때문**이라는 가설은 이 재현 결과와 맞지 않는다. 실패한 일반 SQL의 동일 원문 매핑도 함께 보여서, 원문/변환 SQL이 있다는 사실만으로 그 SQL의 실행 성공을 판단하지 않는다.

앞선 동일 세션 재시험 두 번은 SQLcl이 출력 없이 종료돼 실행 여부를 확인하지 못했다. 이후 직접 JDBC 진단에서 ORA-12506(서비스 접속 ACL 차단)을 확인했고 당시 공인 IP가 허용 목록과 달랐다. 이는 기존 ORA-00942와 별도의 접속 장애다. 사용자 승인으로 기존 허용 항목 두 개를 유지하면서 현재 IPv4 하나(/32)만 추가한 뒤 AVAILABLE·허용 목록과 실제 ADMIN/일반 계정 접속 복구를 확인했다. SQLcl 헬퍼도 비정상 종료인데 출력이 없을 때 이를 명시하도록 보완했으며 자동 SQL 재시도는 추가하지 않았다.

직접 JDBC 연결에서도 프로파일 미설정·활성화 후의 두 조건을 대조했다. 각 조건에서 `V$CLOUD_AI_SQL`·`SYS.V_$CLOUD_AI_SQL`은 ORA-00942, `V$MAPPED_SQL`·`SYS.V_$MAPPED_SQL`은 읽기 성공이었다. JDBC 시험은 뷰 접근 대조이며 추가 모델 호출은 없었다. 첫 JDBC 진단의 프로파일명 비교가 스키마가 포함된 반환값을 수용하지 못해 이를 수정한 뒤 재시험을 완료했다. 이는 DB의 프로파일 설정 실패가 아니었다.

SQLcl·JDBC 시험 모두 종료 시 새로 부여한 READ만 회수했고 관리자 새 연결에서 기존의 빈 권한 목록으로 복원된 것을 확인했다. 승인받은 네트워크 /32 추가는 유지했다. 재현 원본은 비공개 `.artifacts/select-ai-history-matrix-20261128/` 아래 `active-profile-1795872358396207000-*`(SQLcl 실제 생성), `active-profile-1795872486139573000-*`(JDBC 재시험·회수), `64-acl-current-ip/verified-readback.json`이다. 접속 정보·IP·인증값은 공개 문서에 싣지 않는다.

웹·공개 GitHub 코드 검색을 추가했다. Oracle LiveLabs의 [IncidentData 점검 문서](https://github.com/oracle-livelabs/partner-solutions/blob/5354073bf6e584ddd840abfcf053d8588f555162/incidentdata-livestack/docs/crimedata-ai-ops.md#L69-L74)에도 애플리케이션 스키마의 `V$CLOUD_AI_SQL` 조회가 ORA-00942였다는 기록이 있다. 해당 문서는 2026-11-25 저장소에 반영됐으며, 이는 다른 공개 프로젝트에서도 같은 오류를 관찰했다는 보완 근거다. 뷰의 폐지·이름 변경을 증명하는 기록은 아니다.

[Oracle Feedback 전용 문서](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/select-ai-feedback.html)는 SQL_ID 조회와 최소 읽기 권한을 `V$MAPPED_SQL`·`SYS.V_$MAPPED_SQL`로 명시한다. [Oracle Python SDK 문서](https://oracle.github.io/python-select-ai/user_guide/profile.html)도 Feedback의 SQL_ID 출처를 `V$MAPPED_SQL`로 설명한다. 반면 [SQL 예제](https://docs.oracle.com/en/database/oracle/oracle-database/26/selai/generate-and-improve-sql-queries.html)는 같은 절의 설명에는 `V$MAPPED_SQL`, 코드에는 `V$CLOUD_AI_SQL`을 쓰고 있다. 공개 명칭 변경·지원 패치·별도 설치 DDL·공식 정정은 이번 검색에서 확보하지 못했다.

따라서 **공식 문서 내부의 이름 불일치는 확인됐으며, 이 DB에서 실제 조회를 검증한 SQL 매핑 경로는 V$MAPPED_SQL**이다. 이름 불일치만으로 문서 오류가 실제 실패 원인이라고 단정하지 않는다. `V$CLOUD_AI_SQL`이 새롭고 별도인 영구 실행 이력 저장소라는 주장은 검증되지 않았으므로 제품 설명에 사용하지 않는다. 문서 오류·이전 이름 잔존·서비스별 제공 차이·관리형 내부 권한 중 정확한 원인은 공식 확인 전까지 미확정으로 둔다.

2026-11-28 후속 검색은 웹의 정확한 이름·원본 뷰 이름·GRANT·enable·rename·버전 조건, GitHub 공개 코드·이슈, OCI Serverless 릴리스 노트 목록까지 확장했다. GitHub 코드 결과는 안내문 사본이 대부분이었고, 조사한 결과에서 별도 설치 DDL·활성화 호출·성공한 독립 실행 로그는 확보하지 못했다. 이는 검색 범위의 결과이며 존재하지 않는다는 증명은 아니다. 현재 OCI 릴리스 노트 목록에서도 `CLOUD_AI_SQL` 이름이나 Observe 활성화 안내를 찾지 못했다.

같은 [26ai SQL 개선 문서](https://docs.oracle.com/en/database/oracle/oracle-database/26/selai/generate-and-improve-sql-queries.html) 안에서 Positive Feedback 예제는 설명·SQL 모두 `V$MAPPED_SQL`인데, 뒤의 SQL_ID Feedback 예제는 설명에 `V$MAPPED_SQL`, SQL에 `V$CLOUD_AI_SQL`을 쓴다. 따라서 단순히 Serverless/Dedicated 문서가 달라 생긴 혼동으로만 설명할 수 없다. 다만 이 불일치가 어느 이름의 공식 정정인지는 확인되지 않았다.

공식 확인을 위한 질문과 재현 근거는 다음으로 한정한다. 아직 지원 요청이나 외부 메시지는 제출하지 않았다.

- Autonomous Serverless 26ai, 커널 23.26.4.1.0에서 `V$CLOUD_AI_SQL`은 정식 제공 뷰인가? 제공 시 최초 서비스 패치·필요 권한·원본 객체 소유자와 이름은 무엇인가?
- `ADMIN`의 `GRANT READ ON SYS.V_$CLOUD_AI_SQL`도 ORA-00942인 경우 필요한 서비스 측 활성화 또는 수정 패치가 있는가?
- 같은 문서에서 혼용한 `V$MAPPED_SQL`과 별도 객체인가, 이전 명칭인가, 예제 오기인가? 공식 정정 또는 버그 번호를 요청한다.
- 재현에는 신원·버전, ADMIN/일반 계정 결과, 같은 세션의 SET_PROFILE·실제 SHOWSQL 성공, MAPPED READ 성공 대조군, CLOUD 조회·GRANT 실패를 함께 사용한다. 인증값·IP·고객 데이터는 포함하지 않는다.

게이트웨이는 `Select AI 프로파일 → OpenAI 호환 엔드포인트 → OCI 모델`과 `게이트웨이 → Langfuse`의 구성 후보다. 모델에 전달된 프롬프트·모델 응답·사용량을 모으는 역할이며 DB의 당시 조회 행을 자동 보관하는 기능이 아니다. DB에서 모델 호출을 생략한 실행, DB 사용자·DDS 사용자 식별 전달, 인증·네트워크·엔드포인트 호환성은 별도 시험 대상이다. 기존 프로파일이나 인증을 자동 변경하지 않았다.

공식 근거: [Oracle Select AI 사용·이력 안내](https://github.com/oracle/skills/blob/main/db/features/select-ai.md), [SQL Trace 구성·조회](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/application-tracing.html), [프로파일 provider_endpoint](https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/dbms-cloud-ai-package.html), [LiteLLM OCI 지원](https://blogs.oracle.com/ai-and-datascience/litellm-natively-supports-generative-ai), [Langfuse 프록시 연동](https://langfuse.com/integrations/gateways/litellm), [Oracle Select AI Observe 소개](https://blogs.oracle.com/machinelearning%2Bselectai/verify-observe-and-secure-your-gen-ai-usage-with-adb-select-ai).

### 제품 검증

일반 계정으로 신규 로그인 두 번에서 과거 Tool 출력 3건(사용자 정의·내장 SQL Tool 포함)을 조회해 네이티브 원문과 6회 대조했다. 다른 스키마는 403, 잘못된 호출 ID·페이지는 400, 없는 실행·호출은 404로 거절했다. 관리자 상세에서 실제 감사 질문 바인드를 읽었다. 이 조회 검증에는 AI 호출·DB 쓰기가 없었다. Chrome에서 Tool 출력·저장 대화를 열고 JSON HTML 뷰어와 1460px·390px의 가로 넘침을 확인했다. 이 단계는 SQLcl에서 생성한 과거 이력을 DB Companion이 읽은 시험이다.

후속으로 실제 Ask Oracle DDS 호환 앱에서 프로파일 질문을 제출해 네이티브 Conversation과 앱의 `ADB_CHAT_PROMPTS` 양쪽에 질문·프로파일·SQL이 남는지 새 DB 연결로 대조했다. 이 앱은 별도 생성 Conversation을 사용하므로 화면 대화 ID와 네이티브 생성 ID가 다르다. 앱의 최근 대화·본문 검색·재열기 누락을 수정한 도구와 실제 A/B 검증 범위는 [Ask Oracle DDS 대화 이력 보완](ask-oracle-dds-history.md)을 참고한다. 당시 결과 표의 영구 보관과 저장 SQL의 재실행은 계속 구분한다.
