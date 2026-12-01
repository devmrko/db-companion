# 외부 앱 설치·연결 안내의 경계와 후속 검증

DB Companion 사용자에게 APEX Ask Oracle과 OCI Database Tools 원격 MCP의 준비 순서·실행 담당자·실제 완료 기준을 제공합니다. 기존 O08 “APEX/OCI 연동도 준비해” 시나리오를 구체화한 설계이며, 이 문서는 외부 서비스를 자동 설치하는 구현 명세가 아닙니다.

## 현재 제공하는 경로

| 항목 | 기존 근거 | 이번 보완 |
|---|---|---|
| APEX Ask Oracle | 특정 DDS 호환 앱의 이력 패치·과거 리허설 기록 | 공식 최신 릴리스 확인, 설치 버전·Parsing Schema·Import·최초 설정·첫 조회·DDS 로그인 가이드 |
| OCI Database Tools MCP | 사용자용 AI 함수의 Custom SQL 호출 예·공식 Toolset 링크 | Connection·Vault·Domain·Server·Toolset·Application Role·Client·OAuth의 원격 설정 가이드 |
| 앱 진입 | 사용자용 AI 함수의 외부 호출 절 | 외부 설정 순서 disclosure, 공식 설정·신원 검증 링크 |

가이드는 [APEX Ask Oracle](how-to/apex-ask-oracle-setup.md), [OCI Database Tools 원격 MCP](how-to/oci-database-tools-mcp-setup.md)입니다. README·첫 사용·SQL 참조에서 연결합니다. 개인 Endpoint·OCID·Wallet·토큰·비밀번호·고객 앱 Export는 포함하지 않습니다.

## 후속 과제와 완료 기준

| ID | 후속 작업 | 완료 근거 | 현재 상태 |
|---|---|---|---|
| EXT-01 | 최신 공식 Ask Oracle을 별도 APEX 앱에 설치 | 선택 버전·Workspace·Parsing Schema·Supporting Objects·무효 객체 조회·첫 NL2SQL 독립 검산 | 가이드 제공, 이번 설치 미실행 |
| EXT-02 | APEX DDS 최종 사용자 로그인 | 지원 버전·SSO·App Identity·정책, 실제 A/B 로그인과 허용/제외 행, 사용자 전환 후 재검증 | 공식 순서 안내, 이번 변경 미실행 |
| EXT-03 | OCI Database Tools 원격 MCP 연결 | 실제 Server/Connection·역할·Client 등록·OAuth 인증·도구 목록·신원 도구 실행 | 가이드 제공, 이번 생성·연결 미실행 |
| EXT-04 | 원격 MCP에서 DDS 사용자별 조회 | OCI IAM DB 토큰 기반 Connection·IAM_GROUP_NAME 매핑·실제 end-user 신원과 A→B→A 행 비교 | 공식 통합 경로 안내, 이번 실행 미검증 |
| EXT-05 | 앱의 단계별 준비 현황 연계 | DB 소유자/DBA/IAM/APEX 담당자의 미완료 단계 보존·외부 완료 근거·원래 사용자 복귀 | 정적 순서 안내 제공, 자동 진단·외부 변경 미구현 |

외부 Client 설정·OAuth 로그인·토큰 획득·APEX Import·DB 권한/정책 변경은 각 담당자가 검토한 뒤 수행해야 합니다. 기존 환경의 로그인/프로필을 자동 전환하지 않습니다. 공개 문서 링크가 있거나 설정 파일이 생성됐다는 사실만으로 실제 연결·사용자 보안이 검증되지는 않습니다.
