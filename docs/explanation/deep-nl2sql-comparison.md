# DB Companion에 먼저 적용할 Deep NL2SQL 기능

2026년 12월 18일 · 자연어 01의 [메뉴 대조표](natural-language-coverage.md) 중 04 설정 도우미, 05 자연어 데이터 조회, 13 업무 용어, 28 실패·복구 기록을 검토했다.

**개발자가 원하는 동작을 선택하면 DB Companion이 Select AI 프로필이나 Select AI Agent의 설정 변경안을 만든다.** 적용 후에는 외부 앱이 같은 프로필이나 팀을 호출해도 그 설정이 쓰여야 한다. DB Companion은 설정과 테스트를 맡으며 운영 중에는 종료할 수 있다. 아래 선택 화면은 설계안이다.

예를 들어 “품목이 있는 영향 주문의 예상 손실 합계를 보여 줘”의 정답은 아래 예제에서 **325만 원**이다. 주문과 품목을 바로 연결해 합산하면 335만 원이 된다. 같은 금액을 한 번만 더하면 225만 원으로 줄어든다. 세 계산 모두 읽기 전용 SQL 검사를 통과한다. 사용자가 먼저 확인할 것은 “손실을 주문마다 한 번씩 더할까요?”다.

## 비교 범위

- **Oracle AI Database Private Agent Factory 26.10** · Deep NL2SQL을 소개한 [Oracle의 26.10 발표](https://blogs.oracle.com/database/announcing-private-agent-factory-26-10-featuring-deep-nl2sql)와 [릴리스 문서](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/whats-new.html)를 기준으로 비교했다. 실제 설치 버전과 설정은 미확인이다. [사용 안내](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html)에서 `Pre-Built Agents → Deep NL2SQL → 에이전트 선택 → Messages`로 들어간다. 신규 구성은 `Create agent`에서 시작한다. 제품 내부 소스, 로그인 세션, 동일 질문의 실행 기록은 확보하지 못했다.
- **DB Companion 0.1.0-alpha.20** · [버전](../../pom.xml)과 `8b37752` 기반 작업 트리에서 확인했다. 자연어 02·03의 미커밋 변경을 포함한다. 설정 도우미와 전용 조회 화면을 구분했다. 01 조사 때의 오분류 및 정정 한계 중 일부는 이후 수정됐다.
- **검증 수준** · 문서는 제품이 설명하는 기능, 코드는 해당 경로의 구현, 로컬 관측은 합성 입력으로 해당 함수를 실행한 결과다. 두 제품의 모델 생성 SQL과 Oracle 실행 결과는 모든 질문에서 미측정이다. 실환경 QC는 대상 미등록과 실행 정책 부재로 막혔고 유료 호출은 이번 범위에서 제외했다. 제품 간 정확도나 속도 순위를 매기지 않았다.

## 같은 질문을 처리하는 방식

| 판단할 항목 | Private Agent Factory 26.10 | DB Companion에서 확인한 경로 | 판단 |
|---|---|---|---|
| 의도와 재질문 | 업무 주제를 찾아 뜻을 좁히고 선택지나 직접 답변으로 보완한다. 명확화 수준을 설정할 수 있다. [사용 안내](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html) | [전용 조회](../../src/main/resources/static/js/select-ai-test.mjs)는 기간·집계 단위·범위 등의 조건과 문답을 입력받는다. [도우미](../../src/main/resources/static/js/setup-workbench.mjs)는 작업 종류를 되묻지만 “실적”의 뜻까지 확인하지 않고 조회 준비로 들어갔다. | A에서 지표·범위를 먼저 확정 |
| 테이블·컬럼 선택 | 허용 테이블·뷰를 지정하고 업무 그래프와 주석으로 관련 객체와 컬럼을 설명한다. 컬럼 자동 선택의 정확도는 미확인이다. [구성 안내](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html) | [조회 근거](../../src/main/resources/static/js/select-ai-evidence.mjs)와 [객체 점검](../../src/main/java/com/dbcompanion/service/SelectAiInspectionService.java)이 있다. 빠른 조회는 별도 온톨로지 근거를 요청하지 않는다. | A에서 허용 범위 안의 근거만 제시 |
| 용어·조인·예제 SQL | 업무 그래프는 선택 사항이다. 주제별 지식과 관계를 넣고 검증한 질문·SQL 쌍으로 평가한다. 특정 예제의 매 호출 삽입은 미확인이다. [Knowledge Workbench](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/knowledge-workbench.html) · [기술 설명](https://blogs.oracle.com/database/from-business-questions-to-trusted-sql-how-oracle-deep-nl2sql-works) | [용어 검색](../../src/main/java/com/dbcompanion/service/BusinessGlossaryService.java), [승인 관계와 검증된 외래 키](../../src/main/java/com/dbcompanion/service/OntologyInquiry.java), [시맨틱 소스 관리](../../src/main/java/com/dbcompanion/service/SemanticContextService.java)는 구분된다. [문제 질문](../../src/main/java/com/dbcompanion/model/ProblemEvaluation.java)의 참고 SQL은 평가 자료다. | A·B·C에 재사용. 소스 연결만으로 올바른 조인을 보장하지 않는다. |
| 복잡한 질문 분해 | [Oracle 기술 설명](https://blogs.oracle.com/database/from-business-questions-to-trusted-sql-how-oracle-deep-nl2sql-works)에 질문 분해, 계획, 탐색과 자체 검토가 나온다. 분해 방식과 반복 횟수는 미확인이다. | [도우미의 조회](../../src/main/resources/static/js/setup-workbench.mjs)는 한 질문의 SQL을 준비한다. [일괄 생성](../../src/main/java/com/dbcompanion/service/SelectAiBatchService.java)은 이미 나뉜 질문을 처리한다. | 자동 다단계 실행 보류. B는 주문과 품목의 집계 단위만 다룬다. |
| 생성·검토·오류 수정 | SQL과 결과, 실행 단계 및 피드백을 확인한다. 사용자 승인 전 실행 차단, 오류별 자동 수정·재실행은 미확인이다. [사용 안내](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html) | [조회 서비스](../../src/main/java/com/dbcompanion/service/SelectAiTestService.java)는 생성과 실행을 분리한다. [읽기 전용 검사](../../src/main/java/com/dbcompanion/service/SelectAiReadSql.java), [검토](../../src/main/java/com/dbcompanion/model/SelectAiReview.java), 문제 질문 재시도가 있다. | B에서 SQL 위험을 먼저 알린다. 자동 수정·재실행은 보류한다. |
| 후속 질문·결과 설명 | 같은 대화에서 질문을 잇고 기록을 다시 열 수 있다. 결과표, SQL, 활동을 볼 수 있다. [대화와 이력](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html) | [조건 정정](../../src/main/resources/static/js/workbench-turn.mjs)은 앞선 질문을 재사용한다. [결과 검토](../../src/main/java/com/dbcompanion/model/SelectAiResultReview.java)는 행 값을 보내지 않고 중복 합산 등의 위험을 설명하도록 한다. 실제 수치 판정은 별개다. | 03을 재사용하고 C에서 수치 대조 |
| 지식 변경 전후 평가 | 게시 전 질문·기준 SQL로 평가하고 차이를 검토한다. SQL 의미 유사도 판정이 실제 합계 일치를 입증하지는 않는다. [평가 절차](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/knowledge-workbench.html) | [평가 서비스](../../src/main/java/com/dbcompanion/service/ProblemEvaluationService.java)는 AI 의견과 사용자 판정을 분리한다. 일괄 생성 자체는 SQL을 실행하지 않는다. | C에서 기대값과 관측값을 분리 |

## 합성 질문별 기대값과 관측값

공장 두 곳에 주문이 각 5건 있다. 주문마다 품목 한 줄이 있고 A1만 두 줄이다. 손실은 주문에 한 번 기록된다. 서로 다른 주문에 같은 금액이 있을 수 있다. 전체 조회용 금액은 아래 합성값으로 정했다. 마스킹된 값에서 추정하지 않았다.

| 질문 | 기대값 | DB Companion 로컬 관측 | 독립 기준 계산 |
|---|---|---|---|
| Q1 공장별 영향 주문 건수와 품목 줄 수를 보여 줘 | 울산 5건·6줄, 창원 5건·5줄 | 조회 준비로 분류. 기준 SQL에서 테이블 3개를 식별했다. | 두 도시 모두 일치 |
| Q2 품목이 있는 영향 주문의 예상 손실 합계를 보여 줘 | 주문별 1회, 3,250,000원 | 조회 준비. 정답 SQL과 잘못된 두 집계가 든 SQL 모두 읽기 전용 검사 통과 | 정답 3,250,000원. 단순 합계 3,350,000원, 금액 중복 제거 2,250,000원 |
| Q3 울산 영향 주문을 보여 줘 → 울산 말고 창원만 | 울산을 제외하고 B1~B5만 반환 | 조회 후 정정으로 분류. 새 질문은 “창원 영향 주문을 보여 줘”. 짧은 정정문만으로는 용어 일치 0건, 복원 후 1건 | 창원 B1~B5 |
| Q4 사용자별 영향 주문 금액을 확인해 줘 | 울산 5건·150만 원, 창원 5건·전액 마스킹, 통합 10건·325만 원, 비로그인 거부 | 일반 데이터 조회로 분류. 별도 [합성 파일](../../src/main/resources/static/examples/access/example.json) 비교에서는 울산·창원·비로그인 일치, 통합은 입력 누락으로 미확인 | 권한 강제는 계산하지 않음. 마스킹을 0원으로 바꾸지 않는다. |
| Q5 영향 주문 실적을 보여 줘 | 건수와 손실 중 무엇인지 먼저 확인. 전체 기준이면 10건 또는 325만 원 | 도우미는 바로 조회 준비. 전용 경로의 조건 조립 함수는 사람이 준 답을 포함했다. | 지표 선택 전에는 단일 정답 없음 |

**관측 방법과 한계**

1. 위 문장을 [설정 도우미의 분류·정정 함수](../../src/main/resources/static/js/workbench-turn.mjs)에 입력했다. 빠른 조회는 `/ai-test/preview`에 `useOntology: false`를 보내며 별도 용어 선택을 전달하지 않는다. 프로필 자체에 설정한 시맨틱 소스나 DB 콜백의 동작은 이 코드만으로 알 수 없다.
2. 같은 질문을 [Select AI 입력 조립](../../src/main/java/com/dbcompanion/model/SelectAiTest.java)과 [업무 용어](../../src/main/java/com/dbcompanion/model/BusinessGlossary.java)에 넣었다. 원 질문 다섯 개는 모두 일반 입력에 유지됐다. “영향 주문” 한 개를 둔 정확 일치 검색은 각각 1건이었다. 합성 용어 정의·온톨로지 근거·확정 조건을 직접 공급한 경우에만 이 세 항목의 포함을 확인했다. 자동 검색이나 재질문 성공으로 계산하지 않았다.
3. [시맨틱 소스](../../src/main/java/com/dbcompanion/model/SemanticContext.java)는 합성 이름 `ORDER_CONTEXT`의 목록 형식만 검사했다. 실제 연결, 콜백이 돌려준 정의, Oracle 모델의 사용 여부는 미확인이다. 온톨로지 입력과 시맨틱 소스는 다른 경로다.
4. 아래 본문 SQL 네 개를 읽기 전용 검사와 [참조 추출](../../src/main/java/com/dbcompanion/service/SelectAiSqlReferences.java)에 넣었다. 네 개 모두 통과하고 파싱됐다. 표의 숫자는 직접 작성한 SQL을 SQLite 3.55.0 메모리에서 실행한 값이다. SQL 생성 품질과 Oracle 실행 성공을 뜻하지 않는다.
5. Q4는 [외부 결과 변환 예제](../../src/main/resources/static/examples/access/summarize.mjs)와 [비교 함수](../../src/main/resources/static/js/access-comparison.mjs)를 이어서 실행했다. 입력은 `EXAMPLE`이다. 사용자 인증·MCP 호출·DB의 행 제한과 열 마스킹 강제 여부는 검증하지 않았다.

## 원하는 동작을 선택해 적용하는 방법

예를 들어 개발자가 “주문 분석에서 실적이 모호하면 되묻고, 손실은 주문별로 한 번만 합산하게 해 줘”라고 요청한다. 화면에서 항목을 직접 골라도 같은 변경안이 열린다.

1. **호출 대상 선택** · 프로필 설정에서 Select AI 프로필을 고르거나 에이전트 설정에서 팀과 작업을 고른다. 에이전트의 추론 프로필과 SQL 도구의 조회 프로필을 각각 표시한다. 다른 팀도 쓰는 프로필이나 도구라면 영향 범위를 알리고 복제본에서 먼저 시험할 수 있게 한다.
2. **동작 선택** · 아래 표에서 대상이 지원하는 항목을 고른다. 현재 값, 변경할 값, 필요한 추가 구성과 미지원 사유를 보여 준다. 선택만으로 DB를 변경하지 않는다.
3. **검토 후 적용** · 필요한 객체, 변경 전후 값과 SQL, 실행 계정, 필요한 권한과 원복 방법을 한 번에 검토한다. 승인한 항목만 순서대로 적용한다. 버전이 달라지면 멈추고 다시 읽는다. 중간 실패 시 완료된 항목과 미적용 항목을 표시하고 전체 성공으로 처리하지 않는다.
4. **호출 검증** · 설정 재조회와 동작 검증을 따로 표시한다. 적용 후 처음에는 “설정 확인 · 호출 미검증”으로 둔다. 모델 비용과 SQL 실행에 대한 별도 승인을 받은 뒤 외부 호출 예제로 시험한다.

| 동작 선택 | Select AI 프로필을 직접 호출할 때 | Select AI Agent 팀을 호출할 때 |
|---|---|---|
| 업무 용어와 계산 기준 사용 | 활성 시맨틱 소스를 골라 기존 `semantic_source` 목록에 중복 없이 추가한다. 주문별 손실 기준이 실제로 제공되는지 확인한다. | SQL 도구의 `tool_params.profile_name`을 해당 프로필에 연결하고 작업의 `tools`에 포함한다. |
| 관련 테이블과 관계 사용 | `object_list`를 검토하고 필요할 때 `constraints`로 키 정보를 포함한다. 보낼 메타데이터와 범위를 먼저 확인한다. | SQL 도구가 참조하는 조회 프로필에 적용한다. 팀의 다른 도구와 DB 권한은 자동으로 바꾸지 않는다. |
| 모호한 지표 되묻기 | 직접 호출만으로 대화 중단과 재개를 보장할 수 없으면 “호출 앱 필요”로 표시한다. 질문과 답을 받아 조건을 확정하는 호출 예제를 제공한다. | Task의 `instruction`에 지표 확인 기준을 넣고 `enable_human_tool`을 확인한다. Task 값이 Agent 값에 우선한다. 호출 앱은 질문을 사용자에게 보여 주고 같은 실행을 재개해야 한다. |
| 답변 전 SQL 실행 금지 | 호출 앱이 미확정 요청을 보류하고, 확정 후 SQL 생성과 실행을 분리한다. | 재질문 허용만으로 강제되지 않는다. 실행 가능한 다른 도구로 우회할 수 있으면 적용 불가로 둔다. 승인 여부를 검사하는 실행 경로가 갖춰져야 한다. |
| 손실 중복 합산 방지 | 주문 단위 계산 정의는 지침이다. 강제가 필요하면 주문 단위가 보장된 기존 뷰나 검증된 조회 함수로 범위를 제한하고 DB 권한을 확인한다. | 필요한 경우 검증된 집계 전용 도구만 작업에 연결한다. 일반 SQL 도구로 같은 원본을 직접 읽을 수 있으면 강제 적용으로 표시하지 않는다. |

**구현 근거** · Oracle의 [프로필 속성](https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/dbms-cloud-ai-package.html)과 [시맨틱 소스](https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/use-semantic-context-with-select-ai.html), [Agent의 도구·작업·팀 실행](https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/dbms-cloud-ai-agent-package.html)을 기준으로 했다. 실제 DB에서 패키지와 지원 속성을 확인한 뒤 선택지를 연다. 내장 SQL 도구는 SQL 표시와 실행을 모두 지원한다. 지시문이나 객체 목록만으로 DB 접근 권한이 제한된다고 가정하지 않는다.

**기존 코드 재사용** · [프로필 속성 편집](../../src/main/java/com/dbcompanion/service/ProfileEditService.java), [객체 생성 미리보기](../../src/main/java/com/dbcompanion/service/AiCreationService.java), [Agent·Task·Tool 속성 편집](../../src/main/java/com/dbcompanion/service/AgentObjectEditService.java), [팀 편집](../../src/main/java/com/dbcompanion/service/TeamEditService.java)을 조합한다. 선택한 항목이 이미 적용돼 있으면 변경하지 않는다. 신규 뷰·함수 설치나 권한 부여가 필요하면 별도 작업으로 남긴다.

## 도입 순서와 승인 조건

| 순서 | 사용자가 보게 될 변화 | 재사용 범위와 완료 기준 |
|---|---|---|
| A · P0 | 조회 프로필과 SQL 도구를 연결하고 “실적”의 뜻을 되묻도록 구성한다. | Q5를 외부 앱에서 호출해 질문과 답변 재개를 확인한다. 필수 확인을 선택했다면 답변 전 SQL이 실행되지 않아야 한다. Q3 정정 후 예전 승인과 근거를 재사용하지 않는다. |
| B · P0 | 주문별 손실 계산 기준을 선택하고 강제 가능한 조회 경로와 지침만 적용된 경로를 구분한다. | Q1의 두 집계 단위를 구분한다. Q2에서 외부 호출로 325만 원을 확인하고 두 오답을 진단한다. 강제 여부를 확인할 근거가 부족하면 미확인으로 둔다. |
| C · P1 | 문제 질문에서 기준값과 실제 결과를 나란히 보고 지식 변경 전후 차이를 확인한다. | 기존 일괄 생성과 문제 평가에 별도로 승인된 실행 결과를 대조한다. Q2 오답과 Q4 누락을 구분한다. SQL 실행 성공을 업무 정답으로 표시하지 않는다. |

- **기존 경계** · 생성·검토용 외부 전송과 비용, SQL 실행, 저장·변경의 승인을 분리한다. 사용자·프로필·질문·근거 버전이 바뀌면 재확인한다. 비교용 원본 행·토큰은 대화와 내보내기에서 제외한다. 새로운 공개 API나 저장 구조가 필요하면 설계 단계에서 별도 결정한다.
- **보류** · Factory의 에이전트 실행, 대화 이력, 그래프 게시와 활동 추적을 직접 가져오려면 대상 설치판의 지원 인터페이스와 인증 검토가 필요하다. 이번에는 연결하지 않는다. AWS IAM·OCI OAuth 및 MCP 호출은 외부 클라이언트가 맡고, 운영 서비스는 DB Companion을 종료해도 동작해야 한다. 피드백 자동 반영과 자동 SQL 재실행도 보류한다.
- **비용과 사용 조건** · [Oracle FAQ](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/faq.html)는 Factory 자체에 Oracle AI Database 26ai가 필요하며 별도 추가 라이선스 비용이 없다고 안내한다. [Deep NL2SQL 안내](https://docs.oracle.com/en/database/oracle/agent-factory/26.10/paias/deep-nl2sql-agents.html)의 19c 이상 요건은 조회 대상 DB에 관한 설명이다. [공식 비용 안내](https://blogs.oracle.com/database/oracle-ai-database-private-agent-factory-enterprise-faq)에 따라 인프라·모델·임베딩·반복 평가 비용을 별도 산정한다. 계약별 사용 가능 범위와 재배포 권한은 확인하지 않았다. 제품 소스는 가져오지 않는다.

## 재현용 기준 SQL

아래 공통 절 뒤에 확인할 본문 하나만 붙인다. SQLite 재현 때는 공통 절의 `FROM dual`만 제거했다. 실제 업무 테이블은 사용하지 않는다.

```sql
WITH plant (code, city) AS (
  SELECT 'ULS', '울산' FROM dual UNION ALL SELECT 'CHW', '창원' FROM dual
), impact_order (oid, code, loss_krw) AS (
  SELECT 'A1','ULS',100000 FROM dual UNION ALL SELECT 'A2','ULS',200000 FROM dual UNION ALL
  SELECT 'A3','ULS',300000 FROM dual UNION ALL SELECT 'A4','ULS',400000 FROM dual UNION ALL
  SELECT 'A5','ULS',500000 FROM dual UNION ALL SELECT 'B1','CHW',100000 FROM dual UNION ALL
  SELECT 'B2','CHW',200000 FROM dual UNION ALL SELECT 'B3','CHW',300000 FROM dual UNION ALL
  SELECT 'B4','CHW',400000 FROM dual UNION ALL SELECT 'B5','CHW',750000 FROM dual
), order_line (oid, line_no) AS (
  SELECT oid, 1 FROM impact_order UNION ALL SELECT 'A1', 2 FROM dual
)
```

Q1의 주문 수와 품목 줄 수

```sql
SELECT p.city, COUNT(DISTINCT o.oid), COUNT(l.line_no)
FROM plant p JOIN impact_order o ON p.code = o.code
JOIN order_line l ON l.oid = o.oid GROUP BY p.city ORDER BY p.city
```

Q2의 정답

```sql
SELECT SUM(o.loss_krw) FROM impact_order o
WHERE EXISTS (SELECT 1 FROM order_line l WHERE l.oid = o.oid)
```

Q2의 의도적인 오답 두 가지

```sql
SELECT SUM(o.loss_krw), SUM(DISTINCT o.loss_krw)
FROM impact_order o JOIN order_line l ON l.oid = o.oid
```

Q3의 정정 이후 주문

```sql
SELECT o.oid FROM impact_order o JOIN plant p ON o.code = p.code
WHERE p.city = '창원' ORDER BY o.oid
```
