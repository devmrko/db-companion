# APEX Ask Oracle 설치와 첫 조회

DB Companion에서 준비한 테이블·AI 프로필을 APEX Ask Oracle에서 사용하려는 설치 담당자를 위한 안내입니다. Workspace와 앱을 준비하고 첫 질문을 확인하는 경로와, DDS 최종 사용자 로그인을 추가하는 경로를 나눕니다. 이 문서는 설치를 자동 실행하지 않습니다.

## 준비할 대상과 역할

| 담당 | 준비·확인할 항목 |
|---|---|
| DB 소유자 | 업무 테이블, 조회 권한, AI Credential·프로필, 질문과 독립 검산값 |
| DB 관리자 | 설치 스키마의 필요한 직접 권한·할당량, 별도로 검토한 네트워크·Resource Principal 설정 |
| APEX 개발자 | 대상 DB의 Workspace·Parsing Schema·새 앱 ID, Import 권한 |
| IAM·보안 관리자 | DDS를 사용하는 경우 Identity Provider, 앱 등록·SSO·Data Role·Data Grant |

기존 스키마가 있으면 다시 만들지 않습니다. 앱 설치 계정, APEX 로그인 사용자, DDS 최종 사용자는 역할이 다릅니다. APEX에 로그인했다는 사실만으로 행 접근 제한이 설정되지는 않습니다.

설치 전에 다음 값을 실제 환경에서 확인해 기록하세요. 아래 이름은 모두 치환용이며 특정 실습 계정을 전제로 하지 않습니다.

| 값 | 확인 위치·용도 |
|---|---|
| `<WORKSPACE>`, `<NEW_APP_ID>` | APEX Workspace와 덮어쓰지 않을 새 앱 ID |
| `<APP_INSTALL_SCHEMA>` | Workspace에 연결된 전용 Parsing Schema. 앱 지원 객체를 설치할 위치 |
| `<DATA_OWNER>`, `<BUSINESS_TABLE>` | 업무 데이터 소유자와 조회 대상. Parsing Schema와 다를 수 있음 |
| `<AI_PROFILE>`, `<AI_CREDENTIAL>` | Parsing Schema가 실제 사용할 수 있는 프로필·호출 인증 |
| `<IAM_GROUP>`, `<DATA_ROLE>`, `<APP_IDENTITY>` | 기존 IAM 그룹, 그룹에 매핑할 Data Role, APEX OAuth 앱 신원 |

Parsing Schema는 SQL의 실행 위치이고, IAM 로그인 사용자는 DDS가 판별하는 최종 사용자입니다. IAM 사용자마다 DB 스키마를 만들거나 로그인 이름을 Parsing Schema로 바꾸지 않습니다. 다른 스키마의 업무 표를 사용할 때는 실제 객체 소유자·조회 권한·프로필 대상 객체·Data Grant의 대상이 서로 맞아야 합니다. 동의어만 만들었다고 원본 표의 권한이 생기지는 않습니다.

## 1. 버전과 공식 배포본 선택

2026-12-01 확인한 [Oracle 공식 샘플](https://github.com/oracle-devrel/oracle-autonomous-database-samples/tree/main/apex/Ask-Oracle-Select-AI-Chatbot)에는 5.0.0.2와 `ADB-AskOracle-SelectAI-Chatbot-2026-11-18.sql`이 있습니다. 이 버전의 [README](https://github.com/oracle-devrel/oracle-autonomous-database-samples/blob/main/apex/Ask-Oracle-Select-AI-Chatbot/V%205.0.0.2/README.md)는 APEX 26.1.6 이상을 요구하며 APEX 24로 Import할 수 없다고 설명합니다. 이전 버전과 요구 조건을 섞지 말고 선택한 릴리스의 README·Export를 함께 보관하세요.

대상 DB에서 읽기 전용으로 확인합니다.

```sql
SELECT version_no FROM apex_release;
SELECT USER, SYS_CONTEXT('USERENV','DB_NAME') db_name,
       SYS_CONTEXT('USERENV','CURRENT_SCHEMA') current_schema
FROM dual;
```

일반 Ask Oracle 설치 버전 조건과 DDS 조건은 다릅니다. DDS 경로에는 [APEX 26.2의 DDS 지원](https://docs.oracle.com/en/database/oracle/apex/26.2/htmrn/new-features.html)과 아래 별도 준비가 필요합니다. 버전이 낮다면 설치 담당자가 제공되는 업그레이드 경로와 일정부터 확인합니다.

## 2. DB Companion에서 원천 준비

데이터 소유 계정으로 로그인하여 테이블과 AI 프로필을 확인합니다. **가상 데이터 생성**을 사용했다면 질문 파일·업무 용어·기준 SQL·기대값까지 준비합니다. 프로필의 `object_list`에는 이번에 사용할 업무 객체를 선택합니다. 스키마 전체 선택은 나중에 생길 관리 객체도 포함할 수 있습니다.

설치 스키마에는 공식 릴리스가 요구하는 DBMS_CLOUD·DBMS_CLOUD_AI 실행 권한과 사용할 AI Credential이 필요합니다. Agent 기능은 해당 패키지·팀·도구의 별도 준비가 필요합니다. Import 후 무효 객체가 있으면 실제 오류와 선택한 Export의 의존성을 확인합니다. 단순히 모든 권한을 부여하거나 기존 계정을 재생성하지 않습니다.

선택한 5.0.0.2 README의 기본 설치 요구를 DBA가 대상 스키마의 현재 권한과 대조합니다. 아래는 확인할 권한이며 일괄 실행 스크립트가 아닙니다.

| 목적 | 공식 배포본의 요구 사항 |
|---|---|
| 기본 패키지 | `EXECUTE ON DBMS_CLOUD`, `EXECUTE ON DBMS_CLOUD_AI` |
| 새 설치 스키마 준비 | `CREATE SESSION`, `CREATE TABLE`, `CREATE SEQUENCE`, `CREATE PROCEDURE`, `CREATE VIEW`, 필요한 Tablespace quota, `READ ON DIRECTORY DATA_PUMP_DIR` |
| Agent를 사용할 때 | `EXECUTE ON DBMS_CLOUD_AI_AGENT`와 실제 도구의 필요한 권한 |
| 외부 AI 제공자 | 해당 제공자 호스트의 네트워크 ACL 등 환경에 필요한 접근 |

이미 준비된 계정에는 빠진 항목만 검토합니다. `CONNECT`·`RESOURCE` 또는 모든 패키지 권한을 기본값으로 부여하지 않습니다. DBMS_VECTOR 실행 권한과 Select AI의 호출 인증·Resource Principal 사용 허용은 서로 다른 준비 항목입니다.

Resource Principal은 **DB 활성화 → 대상 사용자 사용 허용 → OCI IAM·모델 호출 준비**가 각각 필요합니다. 프로필을 목록에서 볼 수 있다는 것과 모델 응답 성공은 구분합니다. 권한 준비는 [스키마 권한 안내](schema-permission-sets.md), 용어의 외부 호출은 [사용자용 AI 함수](../callable-ai.md)를 참고하세요.

## 3. 새 앱 사본에 Import

APEX 개발자가 선택한 공식 Export를 내려받아 대상 Workspace의 **App Builder → Import**에서 등록합니다. 새 앱 ID와 Parsing Schema를 확인하고 Supporting Objects 설치 내용을 검토합니다. 기존 업무 앱을 덮어쓰지 않고 별도 앱에서 시작합니다. 구체적인 화면은 공식 샘플의 설치 PDF를 사용하세요.

공식 Export에는 Supporting Objects가 포함됩니다. 먼저 원본 Export와 기존 앱·지원 객체를 백업하고, 전용 설치 스키마에서 객체 이름 충돌과 지원 스크립트의 `DROP`·`CREATE` 내용을 검토합니다. 실제 파일에 삭제 구문이 있는지 확인하기 전에 안전하다고 가정하지 않습니다. DDL과 APEX Import는 SQL `ROLLBACK`으로 복구할 수 없습니다. 중간 실패 시 설치 로그와 부분 생성 객체를 확인한 뒤 재시도하고, Supporting Objects를 무조건 반복 설치하지 않습니다.

설치 스키마와 데이터 소유자가 다르면 앱 설정에서 실제 프로필과 업무 객체 접근을 확인합니다. 다른 환경에서 Export한 Credential·Remote Server·프로필 설정이 대상 환경에서도 유효하다고 가정하지 않습니다.

앱 소유자가 처음 실행해 사용할 AI 프로필과 기본 대화 모드를 선택하고 관리 권한을 구성합니다. 5.0.0.2에서는 최종 사용자 화면과 Settings 접근이 분리되므로 설정 작업과 최종 사용자 검증을 다른 역할로 진행합니다. APEX 관리 로그인이 된 상태를 일반 사용자 검증으로 기록하지 않습니다.

## 4. 첫 성공과 범위 기록

승인된 작은 질문 한 개로 SQL 생성·실제 조회·기준 SQL 값을 대조합니다. AI 호출에는 사용량이 발생할 수 있습니다. 화면에 결과가 보이는 것, 정확한 업무 기준으로 계산된 것, 다른 사용자의 행이 제외된 것은 각각 확인해야 합니다.

| 확인 | 완료 근거 |
|---|---|
| 앱 설치 | 선택 버전·Workspace·새 앱 ID·Parsing Schema·Import 결과 |
| 프로필 연결 | 해당 앱이 선택한 프로필과 대상 객체 |
| 첫 NL2SQL | 질문, 생성 SQL, 실제 반환값, 독립 검산값 |
| 용어 적용 | 같은 질문의 용어 연결 전후 근거와 결과. 미실행이면 미검증 |
| 최종 사용자 제한 | 아래 DDS 준비 후 실제 A/B 신원과 허용·제외 행 |

문서 작성 시에는 설치·Import·AI 호출을 새로 실행하지 않았습니다. [이전 리허설](../fresh-environment-rehearsal.md)의 결과는 해당 버전·별도 환경의 관찰이며 이번 5.0.0.2 설치 성공을 뜻하지 않습니다.

## 5. DDS 로그인 추가

[APEX DDS 공식 설정](https://docs.oracle.com/en/database/oracle/apex/26.2/htmdb/configuring-deep-data-security-with-apex.html)에 따라 지원 DB 릴리스(23.26.3 이상), IAM 통합, App Identity·Data Role·Data Grant, Social Sign-In을 준비합니다. OCI IAM과 Microsoft Entra 경로의 필드를 섞지 않습니다.

OCI IAM 경로에서는 개발자가 앱의 **Shared Components → Security Attributes → Configure Deep Data Security**에서 실제 앱 등록의 Client ID·Secret, Identity Domain URL, Database/Application Resource Scope와 로그인 Scope를 입력합니다. 이 값은 IAM 담당자가 준비하며 저장소·로그·화면 캡처에 비밀값을 남기지 않습니다. 적용 후 실제 A/B로 로그인해 DB의 DDS 신원과 정책 결과를 대조합니다. 공식 문서의 세부 순서·Scope를 사용하고 예시 값을 실제 값으로 추정하지 않습니다.

준비 순서는 **기존 IAM 사용자·그룹 확인 → DB용/해당 APEX 앱용 IAM 등록과 그룹 클레임 → DB IAM 연동 → Application Identity·그룹 Data Role → 업무 표 Data Grant → APEX Social Sign-In·DDS 설정 → A/B 로그인 검증**입니다. OAuth 그룹 매핑은 `IAM_OAUTH_GROUP=<IAM_GROUP>`이며 OCI IAM DB 인증 토큰의 `IAM_GROUP_NAME=...`과 같은 경로로 취급하지 않습니다. IAM 사용자에게 로컬 DDS 최종 사용자 생성이나 비밀번호 로그인을 선행 조건으로 요구하지 않습니다.

DBA는 공식 문서의 `CREATE END USER SECURITY CONTEXT` 요구를 대상 DB에 실제 존재하는 APEX 런타임 계정과 대조합니다. 문서에는 `APEX_PUBLIC_ROUTER`와 `APEX_PUBLIC_USER`가 제시되지만 계정 존재를 확인하지 않고 생성하거나 무조건 부여하지 않습니다. DB의 IAM 설정에 쓰는 Database Application ID와 APEX 로그인용 OAuth Client ID도 구분합니다. DB Companion의 Data Role 매핑·Data Grant 미리보기는 이 설정의 일부이며 IAM 앱 등록·토큰 발급·APEX 인증 완료를 대신하지 않습니다.

```sql
SELECT ORA_END_USER_CONTEXT.username AS dds_user FROM dual;
SELECT role_name FROM v$end_user_data_role;
```

이 조회가 지원되지 않거나 권한이 없으면 신원을 검증하지 못한 상태입니다. 소유자 연결의 행 수를 A/B 제한의 증거로 사용하지 않습니다. 같은 SQL로 허용 행·제외 행을 비교하고, 이벤트 등 연결된 표에도 필요한 정책이 있는지 확인하세요. [DDS 사용자 검증](../dds-end-users.md)을 참고합니다.

기존 [Ask Oracle DDS 이력 패치](../ask-oracle-dds-history.md)는 특정 호환 앱 사본의 보완입니다. 새 공식 앱의 일반 설치 또는 DDS 설정 자체를 대신하지 않습니다. 구조가 다른 최신 Export에 패치를 강제로 적용하지 않습니다.

## 6. 막힌 단계 찾기

| 증상 | 확인할 근거와 다음 작업 |
|---|---|
| Import 거절·스키마 선택 불가 | Export의 최소 APEX 버전, Workspace에 연결된 Parsing Schema, Import 권한 |
| Supporting Objects 실패 | 설치 로그의 최초 DDL 오류, 객체 충돌·quota·직접 패키지 권한·부분 설치 상태 |
| 프로필이 보이지 않음 | 실제 Parsing Schema에서 사용할 수 있는 프로필인지, 앱 기본 모드·프로필 선택이 맞는지 |
| Credential·모델 오류 | 프로필 인증 참조, 모델·리전, 네트워크 ACL·OCI 추론 권한. RP이면 DB 활성화와 대상 사용자 허용을 따로 확인 |
| 로그인은 되는데 DDS 신원이 비어 있음 | 지원 버전, Social Sign-In, IAM DB/앱 등록·Scope·그룹 클레임, APEX DDS 설정. Database Accounts 로그인만으로 완료 처리하지 않음 |
| DDS 신원은 있으나 결과가 없거나 과다함 | 실제 신원의 활성 Data Role, 원본 표·연결 표의 Data Grant, 예상 행과 제외 행, SQL이 실행된 경로 |
| DDS 환경에서 SQL 생성만 실패 | 정확한 ORA 코드와 신원·프로필 소유자를 기록. 과거 호환 패치의 성공을 최신 공식 앱의 네이티브 성공으로 해석하지 않음 |

검증 기록에는 버전·새 앱 ID·Parsing Schema·실제 신원 A/B·질문·생성 SQL·반환값·독립 검산값을 남깁니다. 개인 토큰·Client Secret·Credential 원문은 제외합니다. A→B→A 순서로 확인해 사용자 전환 후에도 이전 사용자의 행과 대화가 노출되지 않는지 대조하세요. 앱 Import와 유료 AI 호출, DDS 정책 변경은 이 문서 보완 과정에서 실행하지 않았습니다.
