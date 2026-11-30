# 일반 스키마의 권한을 묶음으로 준비

신규 또는 기존 일반 스키마에서 DB Companion 기능을 사용하기 위해 ADMIN이 권한을 한 번에 준비하는 절차입니다. 가상 데이터 생성 여부와 관계없이 사용합니다.

1. 같은 DB에 ADMIN으로 로그인하고 **DB 계정·권한**을 엽니다.
2. 새 계정이면 생성 양식에서 묶음을 선택합니다. 이미 존재하는 계정이면 **기존 계정의 기능별 권한 설정**의 일반 계정 목록에서 대상을 선택합니다. 목록에는 현재 DB의 지원되는 일반 계정과 상태가 표시되며, 새 계정 생성 후에는 **계정 목록 새로고침**을 누릅니다. 기존 계정을 다시 생성하지 않습니다.
3. **Subset · DB Companion 기본**, **Full set · 스키마 개발·운영** 또는 기능별 Subset을 선택합니다.
4. 대상·권한 추가 SQL을 확인하고 동의한 뒤 적용합니다. 적용 전 대상 USER_ID를 재확인하며, 결과에는 실제 권한을 재조회한 값이 표시됩니다.
5. 일반 계정으로 다시 로그인해 필요한 저장소·인증·프로필을 준비하고 실제 기능을 확인합니다. 권한 부여 성공만으로 AI 호출 성공이나 DDS 적용을 판단하지 않습니다.

| 묶음 | 추가되는 권한 |
|---|---|
| 기본 | CREATE SESSION, CREATE TABLE, CREATE PROCEDURE, CREATE SEQUENCE; DBMS_CLOUD·DBMS_CLOUD_AI 실행 |
| Select AI·인증 | DBMS_CLOUD·DBMS_CLOUD_AI 실행, CREATE SEQUENCE(이력·결과 보관 표 번호) |
| 시멘틱 도우미·저장소 | CREATE TABLE, CREATE PROCEDURE |
| Full set | 기본 + CREATE VIEW·TRIGGER·TYPE·JOB·PROPERTY GRAPH; DBMS_CLOUD_AI_AGENT·CTXSYS.CTX_DDL·SYS.DBMS_RLS 실행 |
| 기능별 | 기존 Agent·Oracle Text·VPD·Graph·RDF·작업 등의 개별 항목 |

기존 계정용 적용은 계정·암호·역할·ACL·quota를 바꾸지 않습니다. 새 계정 생성은 해당 생성안에 DATA 100MB quota가 포함됩니다. 기존 스키마의 공간이 부족하면 별도 검토합니다.

Full set은 일반 스키마 기능용 묶음입니다. DDS 보안 정책 관리, 공용 SQL 조회, Resource Principal 사용 허용, OCI IAM·네트워크, 다른 스키마 객체 접근과 이력 저장소 설치는 각 기능의 별도 절차입니다. DB 버전이나 설치 상태에 따라 지원하지 않는 권한·패키지가 있으면 해당 기능을 제외한 Subset을 사용합니다. 일부 GRANT 후 실패할 수 있으므로 실제 상태를 재조회하고 전체 계정 생성이나 자동 삭제로 복구하지 않습니다.

기본 Select AI 실행 권한과 Resource Principal의 DB 사용자별 활성화는 서로 다른 준비입니다. ADMIN은 같은 화면의 **OCI Resource Principal 사용 설정**(`/db/accounts#resource-principal`)에서 DB 활성화와 사용자 사용 허용 중 작업을 선택합니다. 사용자 사용 허용은 계정 목록에서 대상을 선택한 뒤 코드 확인·동의·적용으로 진행합니다. 완료 후 일반 계정으로 다시 로그인해 인증 목록을 확인합니다. [Select AI 권한](https://docs.oracle.com/en/database/oracle/machine-learning/data-science-agent/dsaug/grant-privileges-select-ai.html), [Resource Principal 안내](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/resource-principal.html)를 참고하세요.
