# 기존 OCI 사용자로 Database Tools MCP에서 본인 데이터 조회하기

기존 OCI Identity Domain 사용자로 MCP에 로그인하고, 각 사용자에게 허용된 업무 행만 조회하는 실행 가이드입니다. **OCI Database Tools MCP의 IAM 토큰 연결**을 사용합니다. DB Companion에서는 Data Role·Data Grant를 준비하고, OCI Console에서는 Connection·MCP 서버·클라이언트·IAM 권한을 준비합니다.

사용자 인증 → Database Tools MCP → 같은 사용자의 OCI IAM DB 인증 토큰 → DDS 최종 사용자 신원 → Data Role·Data Grant → 허용된 행 순서입니다. 이 경로는 Oracle의 [Database Tools MCP·DDS 통합](https://docs.oracle.com/en/database/oracle/oracle-database/26/ddscg/integrate-database-tools-mcp-server.html)에 명시되어 있습니다.

`dataaccess.adb…/adb/mcp/v1/databases/…`는 **ADB 내장 MCP**입니다. 내장 MCP의 OAuth 설정을 이 가이드의 서버·클라이언트 설정으로 재사용하지 않습니다. SQLcl 로컬 MCP와도 구분합니다. 전체 구성 요소 설명은 [기존 원격 MCP 안내](oci-database-tools-mcp-setup.md), APEX를 사용하는 경우는 [Ask Oracle 설치·DDS 로그인 안내](apex-ask-oracle-setup.md)를 참고하세요.

## 준비할 값과 담당자

[비밀값 없는 설정 계획 파일](../examples/database-tools-mcp-dds-plan.json)을 복사하여 실제 선택한 리소스 식별자를 채웁니다. 이 파일은 **OCI API 요청이나 MCP 클라이언트의 직접 실행 설정 형식이 아닙니다.** 아래 콘솔 입력값과 검증 결과를 대조하는 용도이며 비밀번호·토큰·Wallet 내용은 넣지 않습니다.

| 담당자 | 확인할 값·권한 | 성공 기준 |
|---|---|---|
| OCI 관리자 | 리전, 구획, 대상 DB, Database Tools Connection, 리소스 Bucket, 필요한 Vault·Key | 같은 DB의 Connection을 명확히 식별 |
| IAM 관리자 | 기존 Identity Domain, 그룹, 실제 사용자 A/B, MCP Application Role | A/B가 해당 서버의 도구를 사용할 수 있음 |
| DB ADMIN | 26ai·OCI IAM 인증 상태, 연결용 일반 역할, IAM 그룹 Data Role | 실제 IAM 신원으로 DB 세션 생성 가능 |
| 데이터 소유자 | 업무 표·사용자 식별 열·Data Grant·독립 검산값 | A/B의 허용·제외 행을 설명할 수 있음 |
| 클라이언트 사용자 | MCP 클라이언트, Public 등록, 실제 Redirect URI·Server URL | 사용자 OAuth 로그인과 실제 도구 호출 성공 |

기존 Domain 사용자·그룹을 사용합니다. IAM 사용자를 실습용 로컬 `CREATE END USER`로 다시 만들지 않습니다. 표의 사용자 식별 값은 실제 인증 신원과 일치해야 합니다. 연결 비밀이 필요하면 지정된 Vault에 보관합니다. [서비스 사전 조건](https://docs.oracle.com/en-us/iaas/database-tools/doc/prerequisites-mcp-server.html).

## 1. 사용자별 IAM 토큰 Connection 준비

OCI Console의 **Developer Services → Database Tools → Connections**에서 기존 Connection을 확인합니다. 고정 DB 사용자·비밀번호 인증이면 사용자별 DDS 경로로 간주하지 않습니다.

1. 대상 DB용 Connection의 Advanced Options에서 **Use token-based authentication**을 선택합니다. DB 사용자명·비밀번호 입력은 생략합니다.
2. Connection Runtime Identity는 **Authenticated Principal**로 선택합니다.
3. Connection properties의 `iam.db.token.scope`를 대상 DB로 한정합니다. 계획 파일에 있는 형식의 구획·DB OCID를 실제 값으로 대체합니다. OCI IAM의 `database-connections` 정책보다 넓게 설정하지 않습니다.
4. TLS 연결·인증서·네트워크 경로를 확인하고 Actions의 **Validate**로 검증합니다. 인증서용 비밀 접근이 필요한 경우에만 해당 비밀의 권한을 준비합니다.

정확한 입력 위치와 범위 형식은 [토큰 기반 Connection 생성](https://docs.oracle.com/en-us/iaas/database-tools/doc/create-database-tools-connection-using-token-based-authentication.html)을 따릅니다. 같은 표시명만 보고 기존 Connection을 교체하지 말고 OCID·대상 DB·인증 방식을 대조합니다.

## 2. MCP 서버와 OCI 권한 연결

**Developer Services → Database Tools → Model Context Protocol Servers → Create**에서 구획·Identity Domain·1번 Connection·서버 리소스 Bucket을 선택합니다. 처음에는 동기 Custom SQL 도구만 사용하고, MCP Server Runtime Identity도 **Authenticated Principal**로 선택합니다. 이 조합은 비동기 요청을 지원하지 않습니다. [서버 생성](https://docs.oracle.com/en-us/iaas/database-tools/doc/creating-mcp-server.html).

서버의 **View recommended policies**에서 선택한 구성에 맞는 정책을 확인합니다. 이 가이드의 조합은 공식 정책 표의 **AP / AP / Token / Resource Scope**입니다.

| 권한 | 적용 대상·범위 |
|---|---|
| `database-tools-mcp-servers-invocation` | A/B의 IAM 그룹, 선택한 MCP 서버 |
| `database-tools-connections` | A/B의 IAM 그룹, 선택한 Connection |
| `database-connections` | A/B의 IAM 그룹, 선택한 DB |
| `database-tools-db-connect-obo` | 선택한 MCP 서버 주체. 사용자 대신 DB 토큰을 받는 권한 |
| `secret-bundles` | 인증서 등 비밀을 사용하는 경우 해당 비밀·구성 주체 |

OBO 권한은 서비스 제약 때문에 tenancy 수준이 필요하므로 **서버 OCID 조건으로 주체를 제한**합니다. 나머지는 가능한 리소스 범위를 사용합니다. SQL Assistant를 쓰지 않는 첫 검증에 Generative AI 권한은 추가하지 않습니다. [구성별 공식 정책](https://docs.oracle.com/en-us/iaas/database-tools/doc/policies-mcp-server.html).

IAM 관리자에게는 해당 서버·Connection의 식별자와 위 구성을 함께 전달합니다. MCP Application Role과 OCI IAM 정책은 별개이므로 한쪽만 준비한 상태를 완료로 보지 않습니다.

## 3. DB의 IAM 인증·Data Role·Data Grant 준비

1. DB ADMIN은 외부 인증 상태를 조회합니다. 기존 인증 설정을 확인한 뒤 OCI IAM DB 인증이 필요한 경우에만 공식 절차의 `DBMS_CLOUD_ADMIN.ENABLE_EXTERNAL_AUTHENTICATION`을 검토합니다. 기존 설정을 무조건 덮어쓰지 않습니다.
2. DB Companion의 **Deep Data Security**에서 IAM DB 인증 토큰 경로를 선택합니다. 기존 IAM 그룹을 **`IAM_GROUP_NAME`**에 매핑합니다. 기본 Domain은 접두사를 생략할 수 있고, 다른 Domain은 `도메인/그룹` 이름을 사용합니다.
3. 해당 Data Role에 `CREATE SESSION`을 가진 일반 DB Role을 연결합니다. 접속 역할에는 업무 표의 포괄 조회 권한을 추가하지 않습니다.
4. 데이터 소유자로 로그인하여 업무 표에 Data Grant를 구성합니다. 본인 행 조건은 사용자가 선택한 사용자 식별 열과 `ORA_END_USER_CONTEXT.username`을 비교합니다.

이 통합의 MCP 클라이언트가 OAuth로 로그인하더라도, **DB가 받는 것은 OCI IAM DB 인증 토큰**입니다. 따라서 이 경로에 `IAM_OAUTH_GROUP` 매핑을 적용하지 않습니다. [DB 측 전체 구성·검산 절차](https://docs.oracle.com/en/database/oracle/oracle-database/26/ddscg/integrate-database-tools-mcp-server.html).

같은 이름의 기존 글로벌 DB 사용자·Application Identity가 있으면 직접 최종 사용자로 접속하는 경로가 달라질 수 있습니다. 최종 사용자 신원은 이름만 추측하지 않고 6번의 실제 도구 결과로 확인합니다.

## 4. 실제 조회용 Custom SQL 도구 등록

서버의 **Toolsets → Create Model Context Protocol Toolset → Custom SQL tool**에서 계획 파일의 `initialTools` 세 항목을 등록합니다. 최초 연결 확인에는 AI 호출이 필요하지 않습니다.

| 도구 | 확인하는 것 |
|---|---|
| `inspect_end_user` | 실제 DDS 최종 사용자 |
| `inspect_active_data_roles` | 그 접속에 활성화된 Data Role |
| `count_visible_business_rows` | DDS가 적용된 업무 표의 조회 가능 행 수 |

각 도구의 Allowed Roles에는 사용할 MCP Application Role을 지정합니다. 도구 SQL의 `<DATA_OWNER>.<BUSINESS_TABLE>`은 데이터 소유자가 검토한 고정 객체명으로 바꿉니다. 도구 호출자가 임의 테이블명·사용자명을 넘겨 보안 조건을 바꾸게 하지 않습니다. [Custom SQL Toolset 생성](https://docs.oracle.com/en-us/iaas/database-tools/doc/tutorial-create-mcp-toolset.html).

IAM 관리자는 서버의 **Roles → Assign Roles**에서 기존 사용자 그룹을 `MCP_User` 등 필요한 Application Role에 연결합니다. 그룹을 새로 만들거나 사용자를 다시 만들 필요가 있는지는 기존 Domain 상태에 따라 결정합니다. [Application Role 할당](https://docs.oracle.com/en-us/iaas/database-tools/doc/tutorial-configure-iam-domain-roles.html).

## 5. Public 클라이언트 등록과 사용자 로그인

1. 서버의 **Clients → Register Model Context Protocol client**에서 데스크톱용 **Public** 유형을 선택합니다.
2. 실제 MCP 클라이언트가 사용하는 Redirect URI를 등록합니다. 콜백 포트·URL을 추측하지 않습니다. Public 등록은 Authorization Code·Refresh Token 경로를 사용합니다.
3. **View Registration Details**에서 Server URL·공개 Client ID·허용 Scope를 확인합니다. ADB 내장 MCP의 URL을 여기에 넣지 않습니다.
4. 원격 HTTP·OAuth를 지원하는 MCP 클라이언트에 실제 URL과 등록 정보를 지정합니다. 브라우저에서 기존 Domain 사용자 A로 로그인하고 필요한 동의를 마칩니다. 비밀번호·MFA·동의는 사용자가 수행하는 단계입니다.

[클라이언트 등록](https://docs.oracle.com/en-us/iaas/database-tools/doc/registering-mcp-client.html), [연결·로그인](https://docs.oracle.com/en-us/iaas/database-tools/doc/connecting-mcp-server.html)을 참고하세요. OAuth를 쓸 수 없는 클라이언트의 PAT 경로는 별도 선택이며 이 가이드의 기본 경로가 아닙니다.

현재 설치된 Codex CLI에서 다음 명령 형식을 확인했습니다. 아래 값은 실제 등록 정보로 대체합니다. `MCP_PUBLIC_CLIENT_ID`는 Public 식별자이며 비밀을 전달하는 인자가 아닙니다.

```bash
codex mcp add oci_database_tools --url "$MCP_SERVER_URL" --oauth-client-id "$MCP_PUBLIC_CLIENT_ID"
codex mcp login oci_database_tools --scopes "$MCP_OAUTH_SCOPES"
```

이 명령은 사용자 로컬 MCP 설정을 추가하고 OAuth 로그인을 시작합니다. 이 문서를 작성하며 실행한 것은 `codex mcp add --help`, `codex mcp login --help`뿐입니다. 기존 MCP 연결은 변경하지 않았습니다.

## 6. A → B → A 실제 결과 검증

먼저 데이터 소유자가 A/B 각각의 허용 행 수와 제외되어야 할 행을 독립 SQL로 확인합니다. 계획 파일의 예상 건수는 그 결과로 채웁니다.

1. A로 로그인하여 `inspect_end_user`가 **실제 A**인지 확인합니다. 이어서 활성 Data Role과 업무 행 수를 기록합니다.
2. 클라이언트에서 로그아웃하거나 별도 인증 프로필을 사용하여 B로 로그인합니다. 신원 도구가 **실제 B**를 반환한 뒤 동일 도구·동일 SQL의 결과를 비교합니다.
3. 다시 A로 로그인하여 A의 허용 결과로 돌아오는지 확인합니다. A/B의 OAuth 캐시 때문에 같은 사용자로 계속 접속하는 경우를 신원 도구로 구분합니다.
4. 행 수뿐 아니라 각 사용자가 제외되어야 할 업무 행도 조회되지 않는지 확인합니다. 사용자에게 추가 역할이 있다면 그 권한까지 반영한 예상값과 비교합니다.

최종 사용자 컨텍스트가 비어 있거나 예상 사용자와 다르면 DDS 검증을 중단합니다. `SESSION_USER`·고정 Connection 사용자·`CLIENTCONTEXT`만으로 DDS 최종 사용자 전파 성공을 대신하지 않습니다. [DB 세션 신원과 역할 전달](https://docs.oracle.com/en-us/iaas/database-tools/doc/database-identity-propagation.html).

| 증상 | 확인할 단계 |
|---|---|
| OAuth 로그인·콜백 실패 | 선택 Domain, Public 등록, Redirect URI, 실제 Client ID·Scope |
| 도구 목록 없음·도구 거절 | MCP Application Role, Toolset Allowed Roles, 서버 호출 IAM 정책 |
| DB 접속 실패 | TOKEN Connection, TLS·네트워크, 토큰 범위, OBO·DB 연결 정책, Data Role의 접속 권한 |
| 신원은 맞지만 행이 잘못 보임 | 실제 그룹·Data Role·추가 권한, Data Grant 대상·조건·업무 식별 값 |
| 역할 메타데이터만 조회 거절 | 진단 뷰 접근 권한. 이를 업무 데이터 0건이나 DDS 성공으로 해석하지 않음 |

## 현재 준비·검증 상태

2026-12-01 공식 문서·기존 저장소 가이드·설치된 CLI 도움말을 대조했습니다. 이 가이드와 계획 JSON을 준비했으며, 실제 OCI 리소스 선택·생성, IAM 정책·Application Role 할당, DB 설정·Data Grant 변경, Client 등록·OAuth 로그인·원격 A/B 조회는 아직 수행하지 않았습니다. 계획 파일의 `NOT_APPLIED`, `verified: false`를 유지합니다.

실제 실행을 이어갈 때 필요한 사용자 단계는 **대상 OCI 구획·Domain·기존 Connection 선택, 관리 권한으로 변경 내용 확인, MCP 클라이언트의 Redirect URI 확인, A/B 각각의 브라우저 로그인·MFA·동의**입니다. 완료 기록에는 실제 리소스 식별자·도구 결과·검산값을 남기고, 공개 저장소에는 비밀과 개인 인증 기록을 올리지 않습니다.
