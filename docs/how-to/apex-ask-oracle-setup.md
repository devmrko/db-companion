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

Resource Principal은 **DB 활성화 → 대상 사용자 사용 허용 → OCI IAM·모델 호출 준비**가 각각 필요합니다. 프로필을 목록에서 볼 수 있다는 것과 모델 응답 성공은 구분합니다. 권한 준비는 [스키마 권한 안내](schema-permission-sets.md), 용어의 외부 호출은 [사용자용 AI 함수](../callable-ai.md)를 참고하세요.

## 3. 새 앱 사본에 Import

APEX 개발자가 선택한 공식 Export를 내려받아 대상 Workspace의 **App Builder → Import**에서 등록합니다. 새 앱 ID와 Parsing Schema를 확인하고 Supporting Objects 설치 내용을 검토합니다. 기존 업무 앱을 덮어쓰지 않고 별도 앱에서 시작합니다. 구체적인 화면은 공식 샘플의 설치 PDF를 사용하세요.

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

```sql
SELECT ORA_END_USER_CONTEXT.username AS dds_user FROM dual;
SELECT role_name FROM v$end_user_data_role;
```

이 조회가 지원되지 않거나 권한이 없으면 신원을 검증하지 못한 상태입니다. 소유자 연결의 행 수를 A/B 제한의 증거로 사용하지 않습니다. 같은 SQL로 허용 행·제외 행을 비교하고, 이벤트 등 연결된 표에도 필요한 정책이 있는지 확인하세요. [DDS 사용자 검증](../dds-end-users.md)을 참고합니다.

기존 [Ask Oracle DDS 이력 패치](../ask-oracle-dds-history.md)는 특정 호환 앱 사본의 보완입니다. 새 공식 앱의 일반 설치 또는 DDS 설정 자체를 대신하지 않습니다. 구조가 다른 최신 Export에 패치를 강제로 적용하지 않습니다.
