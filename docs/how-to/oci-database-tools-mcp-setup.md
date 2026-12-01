# OCI Database Tools 원격 MCP 연결

DB Companion에서 준비한 데이터를 OCI의 관리형 Database Tools MCP Server를 통해 조회하려는 OCI 관리자와 MCP 클라이언트 사용자를 위한 안내입니다. 연결·도구·사용자 권한을 준비한 뒤 실제 신원과 조회 결과까지 확인합니다. 이 문서로 MCP 서버나 IAM 리소스가 자동 생성되지는 않습니다.

기존 OCI Domain 사용자에게 본인 행만 보이게 하려면 [IAM 토큰 기반 DDS 실행 가이드와 설정 계획 파일](oci-database-tools-mcp-dds-plan.md)을 따르세요. 해당 경로의 실제 클라우드 등록·정책 적용·원격 사용자 조회는 아직 실행하지 않았습니다.

## 먼저 실행 경로 구분

| 경로 | 실행 위치·인증 | 이 문서의 범위 |
|---|---|---|
| OCI Database Tools MCP | OCI 관리형 원격 서버, Database Tools Connection, IAM Domain·Application Role, OAuth/PAT | 대상 경로 |
| SQLcl 로컬 MCP | 사용자의 컴퓨터에서 SQLcl 프로세스·저장 연결을 사용 | 별도 경로. 로컬 성공을 OCI 원격 성공으로 보고하지 않음 |
| OCI Database Services 관리형 MCP | DB 인프라·운영 리소스의 제어 영역 API | SQL Toolset을 제공하는 Database Tools MCP와 구분 |

서버 생성 위치는 **OCI Console → Developer Services → Database Tools → Model Context Protocol Servers**입니다. 현재 리전의 서비스 제공 여부와 권한을 먼저 확인합니다. [공식 개요](https://docs.oracle.com/en-us/iaas/database-tools/doc/working-database-tools-mcp-server.html)를 참고하세요.

## 1. Connection과 관리 담당자 준비

OCI 관리자는 기존 DB의 Database Tools Connection, 필요할 때 연결 비밀을 보관할 Vault·Key, IAM Identity Domain, 서버·연결·도구를 관리할 권한을 준비합니다. 새 DB가 반드시 필요한 것은 아닙니다. 비밀은 Vault 등 지정된 저장소에 두며 MCP 설명·도구 SQL·GitHub 파일에 넣지 않습니다. [공식 사전 조건](https://docs.oracle.com/en-us/iaas/database-tools/doc/prerequisites-mcp-server.html)을 확인하세요.

Connection의 DB 인증과 MCP 클라이언트의 OAuth 인증은 서로 다릅니다. 고정 DB 계정 연결은 여러 MCP 사용자가 같은 DB 소유자로 실행될 수 있습니다. MCP 로그인과 Application Role만으로 `ASSIGNED_USER` 본인 행 제한이 자동 적용되지는 않습니다. 최종 사용자별 DDS가 목표이면 6번의 토큰 기반 DB 연결을 선택해야 합니다.

## 2. MCP 서버 생성

콘솔에서 서버명, 구획, Identity Domain, 사용할 Connection, 서버 리소스용 Object Storage Bucket을 선택합니다. Runtime Identity는 IAM 정책의 적용 주체를 결정하므로 **Authenticated principal**과 **Resource principal** 중 실제 운영 방식을 선택합니다. DB 인증 방식과 같은 설정으로 간주하지 않습니다. 생성 후 서버 상태와 선택 Connection을 다시 확인합니다. [공식 서버 생성 절차](https://docs.oracle.com/en-us/iaas/database-tools/doc/creating-mcp-server.html).

IAM 정책은 실제 서버·Connection·구획에 맞춰 관리자가 검토합니다. 이 문서는 모든 리소스에 접근하는 포괄 정책을 제공하지 않습니다. 서버 Resource Principal이 있다는 사실만으로 DB 사용자나 Select AI Credential 권한이 준비되는 것도 아닙니다.

## 3. 작은 Custom SQL Toolset부터 등록

서버의 **Toolsets → Create Model Context Protocol Toolset → Custom SQL tool**에서 이름·설명·Allowed Roles·SQL을 지정합니다. 처음에는 AI나 업무 데이터 조회가 없는 신원 확인 도구로 연결을 확인할 수 있습니다.

```sql
SELECT SYS_CONTEXT('USERENV','SESSION_USER') AS db_session_user,
       SYS_CONTEXT('CLIENTCONTEXT','OAUTH_SUB') AS mcp_oauth_subject
FROM dual
```

이후 이미 있는 합성 업무 표를 읽는 매개변수형 도구를 추가할 수 있습니다. 다음 예시는 대상 표가 있는 소유자 연결용입니다. `shipment_id`를 VARCHAR2/NUMBER 등 실제 열에 맞는 도구 변수로 등록하고 사용자 문자열을 SQL에 이어 붙이지 않습니다.

```sql
SELECT shipment_id, tracking_no, assigned_user
FROM demo_shipment
WHERE shipment_id = :shipment_id
```

이 WHERE 절은 특정 송장을 고르는 조건이며 사용자 보안 정책은 아닙니다. Allowed Roles는 MCP 도구 호출 권한이고, 실제 행 접근은 DB 권한·DDS 정책으로 검증합니다. [공식 Toolset 절차](https://docs.oracle.com/en-us/iaas/database-tools/doc/tutorial-create-mcp-toolset.html)와 [도구 유형](https://docs.oracle.com/en-us/iaas/database-tools/doc/database-tools-mcp-toolsets.html)을 참고하세요. 사용자용 AI 함수를 연결할 때는 [고정 옵션·바인드 호출 예](../callable-ai.md#external-calls)로 이어갑니다. SQL/QUERY 모드의 실제 AI 호출은 별도 사용량이 발생할 수 있습니다.

## 4. 역할 부여와 MCP Client 등록

IAM 관리자는 해당 서버의 Application Roles에 필요한 사용자·그룹을 연결합니다. 일반 사용자가 쓸 도구의 Allowed Roles와 사용자의 역할이 맞아야 합니다. 단지 OCI Console에 로그인할 수 있는 것과 MCP 도구 권한은 다릅니다. [공식 역할 설정](https://docs.oracle.com/en-us/iaas/database-tools/doc/tutorial-configure-iam-domain-roles.html).

서버의 **Clients → Register Model Context Protocol client**에서 실제 실행 유형을 선택합니다. 개인 데스크톱 클라이언트는 일반적으로 Public 유형이며 서버용 Confidential/Trusted Client의 비밀을 데스크톱에 넣는 방식으로 바꾸지 않습니다. Redirect URI와 Scope는 사용 중인 MCP 클라이언트와 등록 화면의 실제 값을 대조합니다. 콜백 주소·클라이언트 ID를 임의로 만들지 않습니다. [공식 Client 등록](https://docs.oracle.com/en-us/iaas/database-tools/doc/registering-mcp-client.html).

## 5. 클라이언트 연결과 첫 GET·SQL 결과 확인

서버의 **Clients → 해당 Client → View Registration Details**에서 실제 Server URL을 확인합니다. 원격 MCP를 지원하는 클라이언트에서 그 URL과 지원되는 OAuth 방식을 선택해 사용자 로그인을 마칩니다. OAuth를 지원하지 않고 HTTP와 PAT를 지원하는 클라이언트의 PAT 경로는 공식 문서의 해당 절차를 따릅니다. 토큰을 대화·공개 설정·명령 인자에 붙이지 않습니다. [공식 연결 방법](https://docs.oracle.com/en-us/iaas/database-tools/doc/connecting-mcp-server.html).

완료 판정은 도구 목록 표시와 실제 신원 도구 실행을 나눕니다. 이어서 한 건의 합성 데이터 조회를 기준 SQL과 대조합니다. 실패하면 Client 인증, Application Role, Toolset Allowed Roles, Connection 상태·DB 권한 중 어느 단계인지 확인합니다. 목록 실패를 업무 데이터 0건으로 해석하지 않습니다. [공식 전체 튜토리얼](https://docs.oracle.com/en-us/iaas/database-tools/doc/tutorial.html).

## 6. 로그인 사용자별 DDS를 사용하는 경우

[Oracle의 Database Tools MCP·DDS 통합](https://docs.oracle.com/en/database/oracle/oracle-database/26/ddscg/integrate-database-tools-mcp-server.html)은 사용자 OAuth 토큰을 같은 사용자의 OCI IAM DB 인증 토큰으로 교환하는 경로입니다. 지원 플랫폼·TLS·OCI IAM 토큰 기반 Connection과 정책을 먼저 확인해야 합니다. 고정 DB 비밀번호 연결에 DDS 적용을 추정하지 않습니다.

이 경로의 Data Role은 `IAM_GROUP_NAME`에 실제 Domain/Group 이름을 매핑합니다. OAuth 그룹 클레임용 `IAM_OAUTH_GROUP` 경로와 섞지 않습니다. 연결용 일반 DB Role의 CREATE SESSION을 해당 Data Role에 부여하고, 소유자는 업무 행에 대한 Data Grant를 구성합니다. 기존 외부 인증 설정이 있다면 관리자와 호환성을 확인한 뒤 준비하며 이 문서의 예시로 기존 설정을 덮어쓰지 않습니다.

실제 도구 연결에서 아래 신원·활성 역할을 확인하고 A→B→A로 같은 SQL의 허용·제외 행을 대조합니다. 로컬 SQLcl 세션에서 같은 결과를 받았다는 사실만으로 이 원격 연결이 검증되지는 않습니다.

```sql
SELECT ORA_END_USER_CONTEXT.username AS dds_end_user FROM dual;
SELECT role_name FROM v$end_user_data_role;
```

고정 Connection에서도 `CLIENTCONTEXT`의 OAuth 사용자 정보가 전달될 수 있습니다. 이는 [세션 신원 전달](https://docs.oracle.com/en-us/iaas/database-tools/doc/database-identity-propagation.html) 정보이며 DDS 정책이 적용됐다는 단독 증거는 아닙니다. 신원·정책·실제 행 결과를 함께 확인하세요.

## 확인 기록과 미검증 범위

2026-12-01 공식 문서와 저장소 경로를 확인했습니다. 이 안내를 작성하며 서버 생성·Client 등록·OAuth 연결·DB 설정·유료 AI 요청은 실행하지 않았습니다. [기존 리허설](../fresh-environment-rehearsal.md)의 SQLcl MCP 결과와 구분합니다.

| 구간 | 완료 근거 |
|---|---|
| 서버·Connection | 실제 리전·서버 상태·Connection 대상과 DB 인증 방식 |
| 권한 | 로그인한 IAM 사용자, Application Role, 도구의 Allowed Roles |
| Client | 등록된 유형·Redirect URI, 실제 Server URL로 인증 성공 |
| 도구 | 목록에 나타나는 도구와 실제 매개변수 호출 결과 |
| 데이터 | 같은 DB·SQL의 독립 검산값과 일치 |
| DDS | 실제 A/B 신원·활성 역할·허용/제외 행, 사용자 전환 후에도 분리 |
