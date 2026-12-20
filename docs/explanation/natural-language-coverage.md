# DB Companion에서 자연어로 할 수 있는 작업

## 설정을 바꾸지 않고 확인하기

설정 도우미에 **DB 설정 조회**를 입력하면 조회할 항목을 고를 수 있다. 아래처럼 바로 물어봐도 된다. 결과는 현재 작업 영역에 표시한다. 이 조회에는 AI 모델 호출이나 실행 승인이 필요하지 않다.

| 입력 예시 | 확인할 수 있는 내용 |
|---|---|
| 지금 연결한 DB와 계정을 보여 줘 | 도우미를 처음 불러왔을 때의 DB 이름, 선택 스키마, 로그인 계정. 최신 정보는 페이지를 새로고침해 확인한다. |
| AI 도우미 모델 확인해 줘 | 현재 로그인에서 선택한 도우미 프로필과 제공자, 설정된 모델 이름 |
| 이 프로필의 피드백 현황 보여 줘 | 선택한 프로필의 첫 페이지에 표시된 유형별 건수. 대상이 없으면 프로필부터 선택한다. |
| 에이전트 팀 목록 | Select AI Agent에 등록된 팀 이름 |
| 메모리 저장소 목록 보여 줘 | 저장소 이름. 저장된 대화와 기억은 조회하지 않는다. |
| 워크플로우 에이전트 목록 보여 줘 | Agent Engine에 등록된 이름. 워크플로우는 실행하지 않는다. |

접속 정보를 제외한 위 다섯 가지 조회는 로그인 계정과 같은 스키마에서 사용한다. 실행 동의에 체크한 뒤에도 실행 버튼을 누르기 전에는 **이 작업을 취소해 줘**로 승인을 해제할 수 있다.

## 업무별 MCP 접근 결과 비교하기

설정 도우미에 **MCP 접근 결과를 비교해 줘**라고 입력하거나 DDS 관리자 화면에서 **MCP 접근 결과 비교**를 연다. 인증과 도구 호출은 외부 클라이언트가 담당한다. DB Companion은 현재 화면에서 입력한 기대값과 선택한 요약 파일을 브라우저에서 비교한다.

### 재고 예제로 확인하기

1. **검증 기준 → 직접 설정**을 선택한다. 경로에 `LAB`, 도구에 `list_stock`, 범위 목록에 `동부, 서부, 중부`, 확인할 열에 `원가`를 입력한다. 합계는 선택하지 않는다.
2. 첫 번째 별칭을 `EAST_ONLY`로 설정한다. 조회를 허용하고 동부 2건, 서부 0건, 중부 0건, 원가 마스킹 2건을 입력한다.
3. 두 번째 별칭을 `GUEST`로 설정하고 **거부 (401)**를 고른다. 401과 403 모두 허용하려면 **접근 거부 (HTTP 401 또는 403)**를 선택한다.
4. **요약 파일 작성 예시**에서 [재고 예제](../../src/main/resources/static/examples/access/stock-summary.json)를 내려받아 연다. 두 항목이 일치한다. 거부 기준을 403으로 바꾸고 같은 파일을 다시 열면 `GUEST`만 불일치로 바뀐다.

기준을 바꾸면 이전 판정이 지워진다. 화면을 벗어나기 전에 필요한 비교 보고서를 저장한다. 예제 파일은 단계별 작업의 실측으로 인정되지 않는다.

### 외부 클라이언트에서 버전 2 파일 만들기

실제 업무에서는 먼저 사용자별로 허용할 범위와 예상 건수를 정한다. 범위는 1~12개, 마스킹을 확인할 열은 최대 12개, 사용자 별칭은 1~32개까지 입력한다. 경로, 도구, 범위, 열, 별칭에는 공백 없이 64자 이내의 문자·숫자·밑줄·하이픈을 사용한다. 첫 글자 뒤에는 마침표도 쓸 수 있다.

파일은 32KB 이내의 JSON으로 만든다. 실명, 토큰, 원본 행, 기대값을 넣지 않는다. `version`은 숫자 2로 지정한다. `source`는 실제 호출에만 `EXTERNAL_SUMMARY`를 쓰고 예제에는 `EXAMPLE`을 쓴다. `route`와 `tool`은 화면과 대소문자까지 맞춘다. `checkedAt`에는 UTC 측정 시각을 기록한다.

| `results`의 사용자별 항목 | 작성 방법 |
|---|---|
| `id`, `status` | 사용자 별칭과 호출 결과를 쓴다. 조회 성공은 `RETURNED`, 접근 거부는 `DENIED`, 호출 실패는 `ERROR`다. |
| 조회 성공 시 `counts`, `other` | 각 행을 한 범위에만 집계한다. 0건인 범위도 이름과 건수를 넣는다. 목록 밖의 행은 `other`에 합산하며 한 건이라도 있으면 불일치다. |
| 조회 성공 시 `masked` | 열 이름별로 가려진 행 수를 넣는다. 확인할 열이 없으면 `{}`를 쓴다. |
| 조회 성공 시 `identityMatch`, `uniqueKeys` | DB가 인식한 최종 사용자가 일치하는지, 업무 기준 키에 누락과 중복이 없는지 각각 참·거짓으로 기록한다. |
| HTTP 접근 거부 시 `http` | `id`, `status`와 함께 숫자 401 또는 403만 넣는다. |
| MCP 인증 거부 시 `rpcCode` (alpha.27부터) | 서버가 인증 거부로 정의한 `-32001`만 넣는다. `http`와 함께 쓰지 않는다. |

#### MCP 인증 거부 확인하기

도구 호출이 HTTP 200으로 끝나도 JSON-RPC 본문에 인증 오류가 있을 수 있다. 해당 서버에서 `-32001`이 인증 거부를 뜻하는지 확인하고 **MCP 거부 (JSON-RPC -32001)**를 선택한다. 외부 클라이언트는 도구가 데이터를 반환하지 않았을 때만 아래처럼 기록한다.

```json
{"id":"GUEST","status":"DENIED","rpcCode":-32001}
```

HTTP 거부와 MCP 거부는 서로 대체할 수 없다. 조회 실패나 의미가 불분명한 오류에는 `{"id":"GUEST","status":"ERROR"}`를 사용한다. 원문 오류 메시지는 넣지 않는다. 이전 버전인 alpha.26에서는 MCP 거부도 `ERROR`로 기록해 미확인으로 남긴다.

#### 합계와 누락된 결과 확인하기

합계를 확인할 때만 파일 최상위에 `sumColumn`으로 선택한 열 이름을 넣고, 각 조회 성공 항목의 `total`에 공개된 값의 정수 합계를 기록한다. 공개값이 없으면 `null`, 합계가 0이면 숫자 0을 쓴다.

누락된 사용자와 호출 실패는 미확인으로 표시한다. 등록하지 않은 별칭, 중복된 사용자 결과나 정의되지 않은 필드가 있으면 파일을 거부한다. 보고서는 외부 클라이언트가 제공한 집계만 비교하므로 실제 인증과 정책 적용 여부는 해당 호출 경로에서 확인해야 한다.

기존 Northwind 예제와 Python·JavaScript·Java 변환기는 기본 모드의 버전 1 형식을 그대로 사용한다.

## 고객과 주문의 관계를 찾아 조회하기

설정 도우미에서 테이블을 어떻게 연결할지 고른 뒤 같은 대화에서 SQL과 결과를 확인할 수 있다.

1. **고객과 주문 관계를 찾아 줘**라고 입력한다. 같은 표현에 여러 뜻이 있으면 **의미 후보 보여 줘**로 목록을 확인한다. 예를 들어 **구매 고객으로 선택해 줘** 또는 **고객은 1번 의미로 선택해 줘**라고 입력한다. 선택한 뜻을 확인한 뒤 **정의 적용해 줘**라고 입력한다.라고 입력한다. 업무 용어의 뜻이 여러 개면 질문에 맞는 뜻을 고른다.
2. **경로 후보 보여 줘**라고 입력한다. 목록을 확인하고 **두 번째 경로 선택해 줘**처럼 번호로 고른다. 1번을 고른 뒤에는 **1번 말고 2번 경로 선택해 줘**로 바꿀 수 있다. 여러 테이블의 관계를 조합할 때는 **근거 보기**에서 **선택한 검증 관계로 조인**을 고르고 필요한 테이블과 관계를 직접 선택한다.
3. **이 경로로 SQL 만들어 줘**라고 입력한다. 미리보기에서 모델에 전송할 내용을 확인한다. 동의하고 생성을 누르면 모델이 호출되며 비용이 발생할 수 있다.
4. 생성된 SQL의 연결 조건과 필터를 검토한다. 조회하려면 실행에 동의한 뒤 **이 SQL 실행**을 누른다.
5. **결과를 확인해 줘**라고 입력하면 이미 조회한 결과를 다시 볼 수 있다. 실행 전에는 SQL 검토 화면으로 안내한다. 질문을 바꾸면 경로를 다시 선택해야 한다.

뜻을 바꿀 때는 **구매 고객 말고 지원 고객으로 바꿔 줘**처럼 입력하고 **정의 적용해 줘**로 관계를 다시 찾는다. 뜻을 바꾸면 기존 경로와 SQL 실행 동의가 해제된다. 업무 용어 사전에 저장된 정의는 바뀌지 않는다.

### 조회 조건을 추가하거나 바꾸기

온톨로지 질의의 질문을 열어 둔 상태에서 다음과 같이 이어서 입력한다.

| 입력 예시 | 질문에 반영되는 조건 |
|---|---|
| 울산만 보여 줘 | 울산만 |
| 최근 3개월 조건 추가해 줘 | 울산만, 최근 3개월 |
| 울산 말고 창원만 | 창원만, 최근 3개월 |
| 최근 3개월 대신 최근 6개월로 바꿔 줘 | 창원만, 최근 6개월 |
| 현재 조건을 보여 줘 | 질문과 추가한 조건을 작업 영역에서 확인한다. |
| 기간 조건은 빼 줘 | 창원만 |
| 변경 전후 조건을 비교해 줘 | 변경 전에는 창원과 최근 6개월, 변경 후에는 창원만 표시된다. |
| 직전 조건으로 되돌려 줘 | 창원만, 최근 6개월 |
| 처음 질문으로 돌아가자 | 고객과 주문 관계를 찾아 줘 |

**현재 조건을 보여 줘**는 검색하거나 SQL을 실행하지 않는다. 기존 실행 동의도 유지한다. 번호는 대화에서 추가한 조건에만 붙는다. 기간이 여러 개라면 **2번 조건을 빼 줘**처럼 표시된 번호를 쓰거나 **최근 6개월 조건을 빼 줘**처럼 조건 전체를 입력한다. 질문 맨 앞의 단일 기간도 **기간 조건은 빼 줘**로 제거할 수 있다.

**변경 전후 조건을 비교해 줘**는 직전 질문과 현재 질문을 작업 영역에 표시한다. 바뀐 질문이나 조건은 강조된다. 이때 모델을 호출하거나 SQL을 실행하지 않으며 기존 실행 동의도 유지한다.

**직전 조건으로 되돌려 줘**를 반복하면 현재 작업에서 대화로 바꾼 질문을 한 단계씩 되돌린다. 처음 질문으로 복원한 직후에도 사용할 수 있다. 이전 SQL, 조회 결과, 실행 동의와 별도로 입력한 확정 조건은 복원하지 않는다.

#### 서로 다른 두 시점의 조건 비교하기

**2번과 4번 조건을 비교해 줘**라고 입력하면 요청한 순서대로 두 질문과 조건이 표시된다. 예를 들어 2번이 ‘울산만’, 4번이 ‘창원만, 최근 3개월’이면 각 이력에서 달라진 조건이 강조된다. 두 이력의 내용이 같으면 도우미가 알려 준다.

번호가 기억나지 않으면 **처음 질문과 지금 질문을 비교해 줘**라고 입력한다. **현재 조건과 2번을 비교해 줘**처럼 번호와 함께 써도 된다. 중간에 질문을 복원하거나 되돌렸다면 그 뒤 화면에 표시된 질문이 현재 질문이다.

화면에서 직접 비교하려면 **조건 변경 이력 보여 줘**라고 입력하고 서로 다른 번호 두 개를 선택한 뒤 **이력 비교**를 누른다. 비교해도 현재 질문과 실행 동의는 유지된다. 비교 대상은 질문과 조건이며 SQL이나 조회 결과는 포함하지 않는다.

#### 다른 질문에서 조건 하나만 가져오기

처음 질문이 ‘최근 3개월 울산 주문을 보여 줘’이고 현재 질문이 ‘최근 6개월 창원 주문을 보여 줘’라면 다음처럼 요청한다. 두 예시는 각각 같은 상태에서 시작한다.

| 요청 | 새 질문 |
|---|---|
| 처음 조건에서 지역만 현재 조건으로 바꿔 줘 | 최근 3개월 창원 주문을 보여 줘 |
| 처음 질문에서 기간만 지금 질문으로 바꿔 줘 | 최근 6개월 울산 주문을 보여 줘 |

앞에 지정한 질문을 기준으로 뒤에 지정한 질문에서 조건 하나를 가져온다. **조건 변경 이력 보여 줘**로 번호를 확인한 뒤 **현재 조건에서 지역만 2번 조건으로 바꿔 줘**라고 요청할 수도 있다.

지역은 일부 지명과 ‘지역은 수원’처럼 지역을 명시한 표현을 인식한다. 기간은 ‘최근 3개월’, ‘지난달’처럼 한 가지로 구분되는 표현을 사용한다. 옮길 조건을 하나로 정할 수 없으면 질문을 유지한다. 질문이 바뀌면 기존 실행 동의가 해제된다. **직전 조건으로 되돌려 줘**로 수정 전 질문을 다시 불러올 수 있다.

상품, 고객 등급, 주문 상태도 같은 방식으로 옮길 수 있다. 다음은 상품만 이전 값으로 되돌리는 예다.

1. 주문 질문에 **상품은 노트북 조건 추가해 줘**, **고객 등급은 VIP 조건 추가해 줘**, **주문 상태는 배송 완료 조건 추가해 줘**를 차례로 입력한다.
2. **노트북 말고 모니터로 바꿔 줘**라고 입력한다.
3. **조건 변경 이력 보여 줘**로 ‘상품은 노트북’이 있는 번호를 확인한다. 2번이라면 **2번 이력에서 상품만 가져와 줘**라고 입력한다. 고객 등급과 주문 상태는 그대로 유지된다.

각 항목은 이름과 값을 한 줄에 함께 쓴다. 띄어쓰기가 있는 상품명은 **상품명="Model 42"**처럼 따옴표로 묶는다.

#### 업무 용어나 열 이름으로 조건 가져오기

온톨로지 질의에서 현재 질문에 적용된 업무 용어와 그 별칭, 검색에 포함된 승인 테이블의 열 이름을 사용할 수 있다. 검색 응답에 열 표시명과 별칭이 있으면 함께 인식한다.

- ‘판매 경로’의 별칭이 ‘구매 채널’이면 **처음 질문에서 판매 경로만 현재 질문으로 바꿔 줘**로 ‘구매 채널은 온라인’ 조건을 가져올 수 있다.
- 현재 검색에 `PAY_TYPE` 열이 하나만 있고 3번 이력에 `PAY_TYPE=카드`가 있다면, 이력 목록을 열고 **3번 이력에서 PAY_TYPE만 가져와 줘**라고 입력한다.

추가 항목의 이름은 현재 질문의 검색 결과에서 확인한다. 목록에 없는 이름이나 여러 열에서 쓰는 별칭은 자동으로 적용하지 않는다. 질문을 직접 수정한 뒤에는 다시 검색해야 한다.

#### 등록한 값으로 조건 지정하기

온톨로지 질의에서 관계 검색을 마친 뒤 **VIP만 보여 줘**라고 입력한다. 예를 들어 현재 검색에 포함된 승인 테이블의 `GRADE` 열에 코드 `P1`, 표시명 ‘우수 고객’, 별칭 ‘VIP’가 한 값으로 등록돼 있으면 세 표현 모두 같은 열을 가리킨다.

- **VIP만 보여 줘**를 입력하면 질문에 `GRADE: VIP`가 표시된다. 열 표시명이 있으면 그 이름을 사용한다.
- **P1만**으로 바꾸면 같은 항목의 조건을 교체하고 기간 등 다른 조건은 유지한다.
- **직전 조건으로 되돌려 줘**로 이전 질문을 불러올 수 있다. SQL을 실행하려면 다시 검토하고 동의한다.

현재 검색에 나온 승인 테이블의 저장된 정의를 확인한다. 매핑이 없으면 입력한 표현을 그대로 추가한다. 숫자만 있는 코드는 금액과 혼동할 수 있어 항목 이름을 함께 입력한다.

#### 주문 조건을 한 문장으로 바꾸기

온톨로지 질의에서 주문에 관한 질문으로 관계 검색을 마친 뒤 **VIP 고객 중 최근 3개월 동안 울산에서 주문한 건만 보여 줘**라고 입력한다. ‘VIP’가 승인 테이블의 고객 등급 열 `GRADE`에 등록돼 있으면 **현재 조건을 보여 줘**로 다음 세 항목을 확인할 수 있다.

| 항목 | 질문에 반영할 표현 |
|---|---|
| 고객 등급 | `GRADE: VIP` |
| 기간 | 최근 3개월 |
| 주문 지역 | `주문 지역: 울산` |

**지난달 창원에서 주문한 건만 보여 줘**로 기간과 지역만 바꿀 수 있다. 다른 조건은 유지된다. 한 문장으로 바꾼 조건은 이력에 한 번만 기록된다. **직전 조건으로 되돌려 줘**로 한꺼번에 되돌릴 수 있다.

고객 값과 기간은 하나씩 지정한다. 지역은 **울산 또는 창원**처럼 여러 곳을 고를 수 있다. 고객 값의 뜻이 여러 개라면 선택을 마쳐야 전체 조건이 적용된다. 값을 찾을 수 없거나 모르는 지역이 섞여 있으면 질문을 유지한다.

#### 주문 금액과 수량을 함께 지정하기

| 후속 질문 | 적용되는 조건 |
|---|---|
| 10만 원 이상 20만 원 미만이고 수량 3개 이상 주문만 보여 줘 | 100,000원은 포함하고 200,000원은 제외한다. 수량도 3개 이상이어야 한다. |
| 금액 50만 원 초과 또는 수량 2개 이하 주문만 보여 줘 | 두 조건 중 하나만 충족해도 된다. |
| 수량 5개 이상 AND (금액 10만 원 이하 OR 금액 50만 원 이상) 주문만 보여 줘 | 수량은 항상 5개 이상이어야 한다. 금액은 괄호 안의 두 조건 중 하나를 충족하면 된다. |

금액은 원·만 원·억 원, 수량은 개 단위로 정수를 입력한다. **50만 원부터 100만 원까지**는 양 끝값을 포함한다. **현재 조건을 보여 줘**로 원 단위 금액과 괄호를 확인할 수 있다.

AND와 OR를 섞을 때는 먼저 계산할 조건을 괄호로 묶는다. 묶음이 불분명하거나 **5개 초과 6개 미만**처럼 가능한 값이 없으면 질문은 그대로 유지된다. 금액과 수량이 OR로 연결돼 있다면 둘을 함께 다시 지정한다.

조건을 바꾸면 기존 실행 동의가 해제되고 관계를 다시 검색한다. 실제 조회 전에는 생성된 SQL의 금액·수량 열, 비교 연산자와 괄호를 확인한 뒤 실행에 동의한다.

#### 주문을 집계하고 순위 바꾸기

주문 관계를 검색한 뒤 기간이나 금액 조건을 먼저 입력한다. 이어서 다음과 같이 집계 기준과 순서를 바꿀 수 있다.

| 순서 | 후속 질문 | 질문에 반영할 내용 |
|---|---|---|
| 1 | 지난달 10만 원 이상 주문만 보여 줘 | 지난달 주문 중 금액이 100,000원 이상인 주문 |
| 2 | 지역별 주문 금액을 합산해서 상위 5개만 보여 줘 | 앞에서 고른 주문을 지역별로 합산하고 합계가 큰 순서로 5곳 |
| 3 | 하위 3개만 보여 줘 | 같은 지역별 합계가 작은 순서로 3곳 |
| 4 | 전체를 오름차순으로 정렬해 줘 | 순위 제한을 풀고 모든 지역을 합계가 작은 순서로 정렬 |
| 5 | 월별 주문 건수를 보여 줘 | 기간과 금액 조건은 유지하고 지역별 합계를 월별 건수로 교체 |

지역별·상품별·고객별·월별·일별로 묶을 수 있다. 주문 건수를 세거나 금액·수량의 합계, 평균, 최댓값, 최솟값을 지정한다. **상위 5개**처럼 순위만 말하려면 먼저 묶을 항목과 집계 기준을 지정해야 한다. **지역별 주문 금액 상위 5개**에는 합계인지 평균인지도 적어 준다.

**현재 조건을 보여 줘**로 집계 기준과 순서를 확인한다. SQL 검토 시에는 집계 전 필터가 맞는지, 주문이 중복 계산되지 않는지, 집계한 값으로 정렬한 뒤 개수를 제한하는지 확인한다. 동점 처리 방식은 생성된 SQL에서 확인한다.

#### 주문이 늘어난 금액과 비율 비교하기

주문 관계를 검색한 뒤 **지난달보다 주문 금액이 많이 증가한 지역 상위 5개를 보여 줘**라고 입력한다. 지역별 주문 금액 합계가 늘어난 곳만 대상으로 증가액이 큰 순서로 5곳을 요청한다. **증감률로 바꿔 줘**라고 하면 같은 지역별 합계를 사용하고 순위 기준을 백분율로 바꾼다. **직전 조건으로 되돌려 줘**로 증가액 기준을 복원한다.

| 입력 예시 | 비교 기준 |
|---|---|
| 지난달 대비 지역별 주문 금액 증감률 상위 5개 | 이번 달과 지난달의 같은 날짜·시각까지 누계. 해당 날짜가 없으면 말일까지 |
| 전년 동월 대비 상품별 주문 수량 증감분 | 이번 달과 작년 같은 달의 같은 시점까지 수량 합계 차이 |
| 지난주 대비 상품별 주문 건수 감소율 상위 3개 | 이번 주와 지난주 월요일부터 같은 요일·시각까지 건수가 줄어든 비율 |
| 어제 대비 고객별 주문 건수 증가율 상위 5명 | 오늘과 어제 자정부터 같은 시각까지 건수가 늘어난 비율 |

증감률은 (현재 값 − 기준값) ÷ 기준값 × 100이다. 증가율은 증가한 항목만, 감소율은 감소한 항목만 대상으로 하고 감소율은 (기준값 − 현재 값) ÷ 기준값 × 100으로 표시하도록 요청한다. 기준값이 0이거나 없으면 비율을 계산하지 않고 순위에서도 제외하도록 요청한다.

기간이 충돌하면 기존 질문을 유지한다. **현재 조건을 보여 줘**로 기간을 확인하고, 필요하면 **기간 조건은 빼 줘**로 기존 단일 기간을 제거한 뒤 다시 입력한다. 생성된 SQL에서 두 기간에 같은 필터를 적용했는지, 기준값이 0이거나 없는 항목을 순위 계산 전에 제외했는지 확인한다.

#### 조회한 지역에서 상품별로 더 보기

1. 주문 관계를 검색하고 **지난달보다 주문 금액이 많이 증가한 지역 상위 5개를 보여 줘**라고 입력한다. 생성된 SQL을 검토하고 실행해 지역별 증가액을 화면에 표시한다.
2. **그중 가장 많이 증가한 지역의 상품별 내역을 보여 줘**라고 입력한다. 증감률로 조회했다면 **그중 증감률이 가장 높은 지역의 상품별 내역을 보여 줘**라고 입력한다.
3. 조회 결과에서 증가액이나 증감률이 가장 큰 지역을 확인한다. 동점이면 후보가 여러 개 표시된다. 지역 버튼을 누르거나 **2번**처럼 번호를 입력한다. **선택 취소**를 입력하면 기존 질문과 결과를 유지한다.
4. **현재 조건을 보여 줘**로 선택한 지역과 비교 기간을 확인한다. 같은 지역에서 감소한 상품도 볼 수 있도록 지역 순위와 증가한 항목만 보는 조건은 해제한다. 관계를 다시 선택하고 새 SQL을 검토한 뒤 실행한다.

화면에서 받은 결과 전체를 비교한다. SQL이 상위 5개만 반환했다면 그 5개 안에서만 비교한다. 지역명만 다음 질문에 추가하며 다른 열의 값은 복사하지 않는다.

결과에는 지역 열(REGION)과 질문에 맞는 증가액 열(AMOUNT_INCREASE) 또는 증감률 열(CHANGE_PCT)이 하나씩 있어야 한다. 지역별 한 행에 숫자를 단위 기호 없이 표시한다. 결과가 잘렸거나 지역이 중복되거나 인식할 수 없는 지역명 또는 빈 값이 있으면 선택하지 않는다. 양수인 값이 없을 때도 기존 질문을 유지한다.

#### 조회 결과와 업무 정의를 이용해 다른 기준으로 보기

온톨로지 질의에서 **센터별 고객 처리량을 보여 줘**로 조회한 뒤 **그중 처리 건수가 가장 높은 센터의 유형별 내역을 보여 줘**라고 입력한다. 화면에 표시된 센터를 선택하면 기존 조건과 집계 방식을 유지하면서 해당 센터의 접수 유형별 처리량을 묻는 질문으로 바뀐다. 관계를 다시 선택하고 생성된 SQL을 검토한 뒤 실행한다.

이 예시에서 사용하는 업무 정의는 다음과 같다.

| 질문에서 쓴 표현 | 승인된 열 이름 | 필요한 설정 |
|---|---|---|
| 처리 건수 | 처리량 | 숫자 열에 ‘처리 건수’를 별칭으로 등록 |
| 센터 | 담당 센터 | ‘센터’를 별칭으로 등록하고 센터 코드에 표시명을 매핑 |
| 유형 | 접수 유형 | ‘유형’을 별칭으로 등록 |

세 열 모두 선택한 관계의 테이블에서 비민감으로 확인돼야 한다. 조회 결과에는 센터별로 한 행씩, 센터와 처리량 열이 각각 하나씩 있어야 한다. 처리량이 같은 센터가 여러 곳이면 원하는 곳을 선택한다. **선택 취소**로 기존 결과를 유지할 수 있다.

**그중 대기 시간이 가장 짧은 창구의 요일별 내역을 보여 줘**처럼 최솟값도 찾을 수 있다. 현재 받은 행 안에서 비교하며, 승인된 값 매핑의 표시명만 질문에 반영한다. 결과가 잘렸거나 열 이름이 모호하거나 선택 중 정의가 바뀌면 적용하지 않는다.

#### 업무 정의로 후속 질문 확인하기

AI 설정 도우미에서 온톨로지 질의를 실행한 뒤 결과가 잘리지 않았을 때 사용할 수 있다. 선택한 경로에서 승인된 항목 이름이나 별칭을 입력한다. 민감하지 않다고 표시된 항목만 사용할 수 있다.

| 입력 예시 | 확인할 내용 |
|---|---|
| 처리량 100 이상 | 숫자 항목에 조건을 추가한다. 같은 항목의 기존 숫자 조건은 교체한다. 숫자는 해당 항목의 단위로 입력한다. |
| 유형별 처리 건수 합계 상위 3개 | 등록한 별칭에 따라 ‘접수 유형별 처리량 합계’처럼 표시한다. |
| 유형별 정상 처리율 보여 줘 | ‘정상 처리율’에 등록한 계산식과 대상 범위, 제외 조건을 확인한다. 지표 이름 뒤에 합계나 평균을 붙이지 않는다. |
| 하위 2개 | 이전에 추가한 집계의 항목과 계산 방법을 유지하고 순위를 바꾼다. |
| 접수일 기준 지난달 대비 센터별 처리량 평균 증감률 | 날짜 항목과 두 기간의 비교 범위, 계산식을 확인한다. 기존 기간 조건이 있으면 먼저 확인하고 정리한다. |

1. 대화창에 후속 질문을 입력한 뒤 조회 결과 아래에서 **업무 정의로 확인**을 누른다. 이 단계에서는 모델을 호출하지 않는다.
2. 처음 질문과 변경할 조건을 함께 읽는다. 이름이 여러 항목과 일치하거나 자료형이 맞지 않으면 항목 이름과 정의를 확인한다.
3. **이 조건으로 관계 다시 검색**을 누른다. 이때 정의 버전이 바뀌었으면 적용을 중단한다. 관계를 다시 검색한 뒤 SQL 생성과 실행은 각각 검토한다.

#### 사전에 등록한 지표의 기준 확인하기

‘유형별 정상 처리율’에서 ‘유형’은 선택한 경로의 승인된 항목이다. ‘정상 처리율’은 업무 용어 사전에 등록한 활성 용어나 별칭이다. 사전의 SQL 기준, 업무 규칙, 집계 방법 중 하나 이상이 필요하다.

**업무 정의로 확인**을 누른 뒤 용어 이름과 버전이 있는 항목을 펼친다. 계산식과 함께 집계 대상, 제외 조건, 단위를 읽는다. 예를 들어 ‘지점별 가용 재고’는 ‘가용 재고’의 계산식과 ‘지점’의 대상 조건을 각각 확인한다. 같은 이름의 지표가 여러 개이거나 선택한 경로에서 등록한 열을 찾지 못하면 사전과 경로를 확인한다.

**이 조건으로 관계 다시 검색**을 누르면 사전을 다시 조회한다. 검토한 기준이 바뀌면 적용을 중단한다. 사전에 등록한 SQL은 생성 참고 자료로만 사용한다. 생성된 SQL과 조회 결과가 업무 기준에 맞는지 별도로 확인한다.

#### 실행 전 업무 기준 점검 읽기

업무 용어를 선택해 온톨로지 질의에서 SQL을 생성하면 실행 동의란 위에 **실행 전 업무 기준 점검**이 표시된다. 용어 이름과 버전을 펼쳐 사전 기준과 생성된 SQL을 대조한다.

| 표시 | 확인할 내용 |
|---|---|
| 같은 표현을 찾지 못했습니다 | 계산식이나 필터가 빠졌는지, 같은 의미를 다른 방식으로 썼는지 확인한다. 같은 열을 사용하는 후보가 하나면 해당 식도 함께 표시한다. |
| 집계 방식이 다릅니다 | 예를 들어 고유 항목을 세는 기준인데 생성된 SQL이 중복을 포함해 세는지 확인한다. |
| 직접 확인 | 문장으로 적은 업무 규칙과 대상 범위, 복잡한 조건이나 여러 조회를 합친 SQL은 원문을 대조한다. |
| SQL에서 확인 | 해당 식이나 열을 찾았다. 필터에 쓰인 열을 찾았어도 비교 연산자와 값은 따로 확인한다. |

점검은 SQL을 실행하지 않는다. 집계값과 업무 정답은 별도로 확인한다.

#### 고칠 항목만 선택해 SQL 다시 만들기

1. 같은 표현을 찾지 못했거나 집계 방식이 다른 항목 중에서 고칠 항목을 선택한다. 선택하면 기존 실행 동의가 해제된다.
2. **선택 항목으로 재생성 미리보기**를 누른다. 기존 질문과 근거에 이전 SQL 전체와 선택한 점검 내용이 추가된다. 전송 내용을 확인하고 동의해야 AI에 요청한다.
3. **선택한 항목과 SQL의 변경 내용**에서 점검 상태와 SQL을 전후로 비교한다. 선택하지 않은 필터나 집계 범위도 달라질 수 있으므로 새 SQL 전체를 검토한 뒤 실행에 동의한다.

재생성 미리보기를 열면 이전 SQL은 실행할 수 없다. 취소했다면 항목을 다시 선택해 새 미리보기를 열 수 있다. 질문이나 경로가 바뀌었거나 이전 SQL이 만료됐다면 처음부터 SQL을 다시 생성한다.

#### 수정한 SQL의 조회 결과 확인하기

수정한 SQL을 검토하고 실행한 뒤 결과 아래에서 **기준값 비교 및 문제 질문 저장**을 펼친다. 같은 데이터와 권한 범위에서 별도로 확인한 값을 입력한다. 예를 들어 건수 하나를 예상했다면 숫자만 입력한다. 여러 열은 탭으로, 여러 행은 줄바꿈으로 구분한다. 열 이름은 빼고 NULL은 `\N`으로 적는다.

**기준값과 비교**를 누르면 화면에 받은 전체 행을 브라우저에서 대조한다. 행 순서는 무시하고 열 순서, 중복 건수, 숫자 표기는 그대로 비교한다. 일부 행이나 값이 잘렸거나 열 개수가 다르면 **미확인**으로 표시한다. 기준값을 바꾸면 다시 비교해야 한다. 이 비교로 SQL을 재실행하거나 기준값을 AI로 전송하지 않는다.

#### 문제 질문에서 수정 전후 SQL과 조회 결과 다시 보기

1. **문제 질문과 결과 함께 저장**을 펼친다. 기준값과 문제 설명을 입력한다.
2. 저장 범위를 확인하고 동의한 뒤 저장한다. 이전 SQL과 새 SQL은 한 질문에 묶이고, 새 SQL을 실행할 때 화면에 받은 조회 행만 연결된다. 결과가 잘렸다면 보이는 범위만 저장한다.
3. 저장 후 **문제 질문** 링크를 연다. 이전 SQL과 새 SQL을 펼쳐 비교한다. 새 SQL의 **보관 결과 확인** 링크에서 당시 조회 행을 확인한다. 이때 SQL을 다시 실행하지 않는다.

로그인한 계정의 스키마와 기존 저장소 `DBC_APP_RECORD`가 필요하다. 새 SQL을 생성한 뒤 10분 안에 같은 질문 화면에서 저장한다. 조회 행은 문제 질문과 별도로 관리된다. 저장 여부가 불확실하다는 안내가 나오면 문제 질문 목록을 먼저 확인한다.

#### 보관한 결과로 같은 질문 다시 시험하기

1. **문제 질문**에서 질문을 선택하고 비교할 실행 기록을 펼친다. 실제 조회 결과가 연결된 기록에서 **이 질문 다시 시험**을 누른다. 수동 메모, 일괄 SQL 생성 기록, 실행하지 않은 이전 SQL에는 재시험 링크가 없다.
2. **Select AI 테스트**에서 저장된 질문과 같은 프로필을 선택한다. 이전 용어와 온톨로지 경로는 자동으로 복원되지 않는다. 필요한 용어와 근거를 확인하고 **SQL 만들기**를 누른다. 전송 내용을 확인하고 동의한다. 저장된 정답과 이전 SQL은 재시험 요청에 추가되지 않는다.
3. 새 SQL의 조회 대상과 조건을 검토한 뒤 실행에 동의한다. **보관한 결과와 이번 조회 비교**에서 기준값을 확인한다. 기준값을 바꾸면 이번 비교에만 적용된다.
4. 두 실행에 사용한 테스트 데이터 버전을 적는다. 데이터와 권한 범위, 열 순서가 같은지 직접 확인하고 **기준값과 비교**를 누른다. 두 결과가 같은 기준값에 맞는지 각각 표시한다. **불일치 → 일치**는 개선, **일치 → 불일치**는 회귀다. 프로필 버전이나 확정 조건이 다르거나 결과가 잘렸다면 개선 여부는 **미확인**으로 남는다.

비교만 하면 새 실행은 저장되지 않는다. 다음 시험의 비교 대상으로 쓰려면 **문제 질문으로 저장**에서 원래 질문을 확인하고 조회 결과 보관도 선택한다.

#### 여러 문제 질문의 개선율과 회귀 건수 확인하기

1. **실패·복구 기록**에서 같은 데이터와 권한으로 시험할 질문을 최대 20개 선택하고 **일괄 재시험**을 누른다. 자연어로는 “실패·복구 기록 메뉴는 어디에 있나요?”라고 물어 화면을 찾을 수 있다.
2. **재시험 프로필**을 고르고 질문을 펼쳐 기준값과 이전 SQL을 확인한다. 선택한 프로필에서 결과를 보관한 실행 중 가장 최근에 생성한 SQL이 비교 대상이다. **테스트 데이터 버전**을 적고 비교 조건을 확인한 뒤 **순차 재시험 시작**을 누른다.
3. 질문마다 전송 내용을 확인한다. 재시험에는 저장된 질문만 넣는다. 이전 SQL과 정답, 용어 정의와 온톨로지 경로는 자동으로 넣지 않는다. 새 SQL의 조건과 열 순서를 확인한 뒤 실행에 따로 동의한다. 조건이 다르면 **이 질문 건너뛰기**를 누른다. **남은 시험 중단**은 다음 요청을 막는다. 이미 보낸 요청은 처리될 수 있다.
4. 결과 표에서 질문을 펼치면 기준값과 전후 조회값을 볼 수 있다. 비교 가능한 질문 중 이전에 틀린 4건에서 3건이 맞아졌다면 **개선율은 75%**다. 이전에 틀린 질문이 없으면 **—**로 표시한다. 이전에 맞았지만 이번에 틀린 건은 **회귀**로 따로 센다.

보관 결과가 없거나 이전에 별도로 조건을 확정한 질문은 건너뛴다. 기본 설정인 **같은 버전으로 재시험**에서는 프로필 버전이 다르면 비교하지 않는다. 결과가 잘린 건과 실패·중단한 건도 집계에서 제외한다. 응답이 끊기면 자동으로 다시 요청하지 않는다. 일괄 비교표는 화면을 떠나면 사라지며 문제 질문에 새 결과를 자동으로 저장하지 않는다.

#### NL2SQL 설정 변경 전후 비교하기

1. 설정을 바꾸기 전에 기준값이 있는 문제 질문과 실제 조회 결과를 함께 보관한다. 변경 전 결과가 없으면 이전 설정의 정답률을 계산할 수 없다.
2. 프리셋을 적용하고 설정을 다시 확인한 뒤 **프로필 변경 전후 비교**를 누른다. **실패·복구 기록**에서도 시작할 수 있다. 질문을 선택하고 **일괄 재시험**을 누른다.
3. 같은 계정과 같은 이름의 **재시험 프로필**을 선택한다. **비교 기준**에서 변경 전 기록의 시각과 버전 번호를 확인해 고른다. 한 질문에 해당 버전의 기록이 여러 개면 결과까지 보관한 SQL 중 가장 최근에 생성한 것을 사용한다.
4. 테스트 데이터, 권한과 열 순서를 확인하고 시험을 시작한다. 전송 미리보기에서 버전 두 개를 확인한다. 처음 확인한 현재 버전이 도중에 바뀌면 남은 요청은 중단된다. 모델 전송과 SQL 실행에는 각각 동의가 필요하다.
5. **정답률**은 전후 결과를 모두 판정할 수 있는 질문 중 기준값과 일치한 비율이다. SQL 생성 시간과 실행 시간은 각각 양쪽에 시간이 있는 질문끼리 평균을 낸다. 시험을 마치고 질문을 펼쳐 두 SQL의 **집계 오류**와 **불필요한 조인**을 검토한다. 전후를 모두 표시한 질문만 해당 항목에 집계한다. **—**는 비교할 기록이 없다는 뜻이다.

이 표는 조회 프로필의 두 버전을 비교한다. 모델이나 데이터가 함께 바뀌면 차이가 프리셋 때문인지 구분할 수 없다. 이전 용어나 대화 맥락을 재사용하지 않으므로 같은 질문만으로 비교 가능한 기록을 고른다. Agent 팀의 되묻기와 도구 호출은 내보낸 예제로 외부 앱에서 별도로 확인한다.

#### 다른 표현으로 물었을 때 AI 해석 확인하기

AI 설정 도우미에서 온톨로지 질의를 실행하고 조회 결과가 잘리지 않았을 때 사용할 수 있다. 현재 계정에 AI 도우미 프로필이 선택돼 있어야 한다.

1. 조회 결과 아래에서 **AI로 후속 질문 해석**을 열고 **그중 처리량으로 제일 앞선 센터를 유형별로 나눠 줘**처럼 한국어로 입력한다. 대화창에서 ‘그중’으로 시작한 문장을 바로 처리할 수 없으면 이 입력란에 문장이 미리 표시될 수 있다.
2. 보낼 문장과 프로필을 확인하고 비용 발생에 동의한 뒤 **한 번 해석하기**를 누른다. 도우미는 입력한 문장과 해석 지시만 보낸다. 조회 결과나 이전 대화는 자동으로 첨부하지 않는다. 민감한 정보를 직접 입력하지 않는다.
3. **그중 처리량이 가장 높은 센터의 유형별 내역을 보여 줘**처럼 해석되면 비교 대상과 방향을 확인한다. 다르면 문장을 고치거나 **닫기**를 누른다. 문장을 고치면 다시 동의해야 한다.
4. 최댓값이나 최솟값을 기준으로 세부 내역을 볼 때는 **이 해석으로 후보 확인**을 누른다. 현재 결과와 승인된 업무 정의로 확인한 후보 중 하나를 선택하면 새 질문으로 관계를 검색한다.

처음 질문에 ‘주문’이 있으면 다음과 같은 수정도 요청할 수 있다.

| 입력 예시 | 확인할 내용 |
|---|---|
| 여기서 지역을 울산으로 바꿔 줘 | 기존 지역 조건을 울산으로 바꾸고 다른 조건은 유지한다. |
| 주문 기간을 이번 달로 제한해 줘 | 이번 달 조건을 추가하거나 기존 기간을 바꾼다. |
| 10만 원을 넘는 주문으로 한정해 줘 | 주문 금액이 100,000원인 주문은 포함하지 않는다. |
| 주문 금액을 지역마다 합쳐서 많은 순으로 5곳만 골라 줘 | 지역별 주문 금액 합계 내림차순 상위 5곳 |
| 작은 순으로 정리해 줘 | 현재 집계 기준을 유지하고 오름차순으로 바꾼다. 기존 순위 제한과 충돌하면 적용할 수 없다. |
| 전월과 비교해 고객마다 주문 건수 증감률을 구해 줘 | 이번 달과 지난달의 같은 시점까지 누적 건수를 비교한다. 기준이 0이거나 누락된 경우 순위에서 제외한다. |

주문 조건은 한 번에 하나씩 요청한다. 지역·기간·금액·수량을 바꾸거나, 집계에 정렬과 순위 제한을 함께 지정할 수 있다. 기간 비교의 기준은 지난달, 지난주, 어제, 전년 동월이다. 기존 조건과 합친 질문을 읽고 **이 조건으로 관계 다시 검색**을 누른다. 이전 SQL 실행 승인은 해제된다. 새 SQL 생성과 실행에는 각각 동의가 필요하다.

기존 표현으로 바로 처리할 수 있는 질문은 해석용 모델을 호출하지 않는다. AI가 문장에 없는 항목을 제안하거나 한 가지 요청으로 해석하지 못하면 기존 질문을 유지한다. 모델 응답이 잘못되거나 호출이 실패해도 자동으로 재시도하지 않는다.

#### 같은 값이 여러 항목에 해당할 때

예를 들어 ‘공통’이 고객 등급의 ‘우수 고객’과 주문 유형의 ‘정기 주문’에 모두 등록돼 있다면 **공통만 보여 줘**를 입력한 뒤 작업 영역에서 후보를 확인한다.

1. 화면에 표시된 항목을 누르거나 **2번**처럼 번호를 입력한다. ‘정기 주문’을 고르면 그 표현으로 조건을 바꾸고 관계를 다시 찾는다.
2. 선택을 중단하려면 **선택 취소**를 누르거나 입력한다. 질문과 기존 실행 동의는 유지된다.
3. 조건이 바뀐 뒤에는 SQL을 다시 검토하고 실행에 동의한다. 선택만으로 SQL이 실행되지는 않는다.

등록된 표시명이나 별칭으로 각 후보를 구분할 수 있어야 한다. 구분이 어렵거나 선택 도중 정의가 달라지면 적용하지 않는다. 정의가 바뀌었다면 관계를 다시 검색한다.

#### 원하는 시점의 질문으로 돌아가기

1. **지금까지 변경한 조건을 보여 줘**라고 입력한다. 작업 영역에 첫 질문부터 1번, 2번 순으로 표시된다. 마지막 항목에는 **현재** 표시가 붙는다.
2. 항목을 펼쳐 그때의 질문과 조건을 확인한다. 예를 들어 **두 번째 조건 상태로 돌아가자**라고 입력하거나 **2번으로 복원**을 누른다. 이 번호는 질문 전체를 가리킨다. **2번 조건을 빼 줘**는 추가한 조건 한 개를 제거한다.
3. 복원한 질문으로 새로 준비한 내용을 검토한다. 복원도 이력 끝에 추가되므로 기존 번호는 유지된다. **직전 조건으로 되돌려 줘**로 복원 직전의 질문에 돌아갈 수 있다.

현재 작업에서 목록을 열기 전에 복원할 번호를 지정하면 목록이 먼저 표시된다. 번호를 확인한 뒤 다시 요청한다. 이력에는 대화로 바꾼 질문만 남으며 SQL, 조회 결과, 실행 동의는 포함되지 않는다.

**처음 질문으로 돌아가자**는 현재 작업의 첫 질문을 복원한다. 온톨로지 질문 입력란을 직접 고치면 그 내용을 새 기준으로 삼는다. 취소하거나 다른 작업으로 이동하면 이전 작업의 질문은 복원할 수 없다.

바꿀 표현이 질문에 없거나 여러 곳에 있으면 질문은 그대로 유지된다. 원래 조건을 더 구체적으로 지정하거나 질문 입력란을 직접 수정한다.

조건을 바꾸면 수정한 질문 전체로 용어와 관계를 다시 검색한다. 뜻이 여러 개면 다시 선택한다. 이전 SQL 실행 동의는 해제된다. 새 SQL에서 조건이 맞는지 확인하고 실행해야 조회 결과가 바뀐다.

2026년 12월 19일 작업 트리에서 [메뉴와 대화의 결과 비교](../../scripts/scenario/verify-natural-language.mjs)에서 합성 데이터로 29개 메뉴의 일부 동작을 확인했다. 실제 DB 접속과 모델 응답은 검증 범위에서 제외했다. 아래 표는 변경 전 조사 기록이다.

## 최초 조사 범위

2026년 12월 18일 · 0.1.0-alpha.20 · `8b37752` 기반 작업 트리의 미커밋 변경 포함

**사이드바 29개 메뉴 중 4개는 대화에서 시작해 승인 후 실행하는 작업이 있다.** 실습 데이터 생성, SQL 조회, AI 프로필 관리, 업무 용어 관리다. 이 중 어느 것도 해당 메뉴 전체를 대화로 대체하지는 않는다. 7개는 진단·선택·안내문 작성·파일 비교 등 일부 단계만 지원한다. 나머지 18개는 메뉴 링크를 안내할 수 있다.

이 표는 도우미로 가능한 작업과 다음 개발 범위를 정하기 위한 코드 조사다. 대표 요청은 사용자가 하려는 일이며 실제 모델이 그 표현을 인식했다는 뜻은 아니다. 이번 조사에서 운영 DB에 접속하거나 모델을 호출하지 않았다.

## 판정 기준

| 구분 | 메뉴 수 | 기준 |
|---|---:|---|
| 승인 실행 | 4 | 대화창 안에서 적어도 한 가지 업무를 준비하고 사용자가 검토·승인하면 기존 서비스로 실행한다. 결과 확인 범위는 메뉴마다 다르다. |
| 일부 단계 | 7 | 조회·진단, 대화 제어, 화면 선택, 권한 안내문, 후보 목록 또는 외부 파일 비교까지 연결된다. |
| 안내 | 18 | 해당 화면 경로가 등록되어 있다. 대표 작업을 실행할 도우미 동작은 확인되지 않았다. 상세 화면에서 제공하는 AI 기능은 별개다. |

[사이드바 정의](../../src/main/resources/templates/fragments/common.html#L22)의 7개 그룹과 [대화 서비스의 메뉴 목록](../../src/main/java/com/dbcompanion/service/AiConversationService.java#L162)을 경로로 대조했다. 29개 모두 목록에 있다. 목록에만 있는 관리자 안내 `/db/admin-help`와 보관 결과 `/ai-executions/results`까지 합치면 31개다. 공통 상단의 계정·언어·스키마 조작과 상세 화면은 독립 메뉴로 중복 집계하지 않았다.

**표 읽는 법** · 첫 열의 번호는 화면에 나타나는 순서다. 각 메뉴에서 가장 깊이 연결된 작업을 기준으로 한 번만 집계했다. ‘안내’의 공통 미지원 사유는 [등록 동작](../../src/main/java/com/dbcompanion/service/AiConversationWorkflows.java#L9)과 [도우미의 실행 분기](../../src/main/resources/static/js/setup-workbench.mjs#L345)에 해당 작업을 맡는 경로가 없다는 것이다. 권한이나 설치 상태에 따라 실제 사용 가능한 기능은 달라진다.

## 시작

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [01 가상 데이터 생성](../../src/main/resources/templates/fragments/common.html#L27) `/db/demo-data` | 승인 실행 | 주문 실습 데이터 만들어 줘 | 기본 요청은 생성용 프롬프트 화면으로 이동한다. 앱 안에서 만들겠다고 명시하면 생성 조건 초안을 열 수 있다. | 저장소와 계정 조건을 갖춘 뒤 샘플·SQL 검토와 실행 승인이 필요하다. 생성값 대조와 이력까지 지원하며 업무 정답과 접근 정책은 별도 검증한다. |
| [02 준비 상태](../../src/main/resources/templates/fragments/common.html#L28) `/ai-setup` | 진단 | 지금 AI 조회에 뭐가 더 필요해? | 대시보드 요약을 읽고 조치 필요·미확인 항목을 표시한다. 첫 활성 프로필을 우선한다. | 특정 프로필의 상세 진단은 준비 상태 화면에서 선택한다. 대화창에서 선택한 프로필과 요약 대상이 다를 수 있다. |
| [03 접속 정보](../../src/main/resources/templates/fragments/common.html#L29) `/` | 안내 | 지금 연결한 DB와 계정을 보여 줘 | 접속 정보 화면의 링크를 제시할 수 있다. | 사용자가 접속 정보와 스키마를 확인한다. 대시보드의 준비 요약은 02에만 집계했다. 로그인·로그아웃, 언어와 스키마 변경은 공통 화면에서 한다. |

## AI 조회·검색

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [04 자연어 설정 도우미](../../src/main/resources/templates/fragments/common.html#L35) `/ai-setup/assistant` | 대화 | 이 작업을 취소해 줘 | 현재 입력과 변경안을 취소한다. 표시한 프로필·활성 소스 목록에서 이름과 번호를 해석한다. | 일반 대화는 모델 선택과 전송 동의가 필요하다. 취소로 이미 적용한 변경을 되돌리지는 않는다. |
| [05 자연어 데이터 조회](../../src/main/resources/templates/fragments/common.html#L36) `/ai-test` | 승인 실행 | 울산 주문 보여 줘. 이번엔 창원만. | 질문과 전송 내용을 보여 주고 SQL 생성과 실행을 따로 승인받는다. 조회 결과와 SQL을 표시한다. | 조건이 정확히 바뀌었는지 확인한다. 결과 저장은 별도 버튼이다. 근거 선택, 프로필 비교, 일괄 생성, AI 평가와 실패 등록은 전용 화면에서 진행한다. |
| [06 의미 검색](../../src/main/resources/templates/fragments/common.html#L37) `/vector-search` | 안내 | 지난달 주문과 비슷한 문서를 벡터로 찾아 줘 | 의미 검색 화면으로 안내한다. | 대상 테이블·벡터 열·모델 선택, 유사도 검색과 행 이력 조회는 전용 화면에서 진행한다. |
| [07 AI 프로필 설정](../../src/main/resources/templates/fragments/common.html#L38) `/ai-profiles` | 승인 실행 | 기존 프로필을 복제해서 업무 용어를 연결해 줘 | 생성·복제 초안, 테이블·모델 선택, 속성 비교, 기존 활성 소스 한 개 추가, 프로필 변경 이력 조회를 지원한다. | 복제와 소스 연결은 나눠 승인한다. 저장값 검증과 이력 조회를 구분한다. 이력 저장소 설치, 소스 정의 편집·권한 부여, 메모리 정책은 별도 작업이다. |
| [08 AI 도우미 설정](../../src/main/resources/templates/fragments/common.html#L39) `/ai-assistant` | 화면 선택 | 도우미가 쓸 모델을 바꿔 줘 | 대화 설정에서 모델 목록을 조회하고 세션용 모델과 응답 토큰 한도를 지정할 수 있다. | 직접 선택하고 전송에 동의해야 한다. 대상 프로필의 모델 속성을 편집하는 요청과 구별한다. |
| [09 AI 피드백](../../src/main/resources/templates/fragments/common.html#L40) `/ai-feedback` | 안내 | 잘못 생성된 SQL을 피드백으로 등록해 줘 | 피드백 화면 위치를 안내한다. | 프로필별 조회, 정정 SQL 입력, 지원되는 피드백 수정 및 추적 이력 확인은 수동이다. |

## AI 에이전트

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [10 에이전트 구성](../../src/main/resources/templates/fragments/common.html#L46) `/ai-agents` | 안내 | 재고 담당 에이전트에 조회 도구를 연결해 줘 | 에이전트 구성 메뉴를 안내한다. | 팀·에이전트·작업·도구를 선택하고 생성·속성 편집·이력 준비를 실행한다. 채팅의 프로필 생성 경로는 다른 객체를 생성하지 않는다. |
| [11 에이전트 메모리](../../src/main/resources/templates/fragments/common.html#L47) `/ai-memory` | 안내 | 저장한 대화에서 사용자별 기억을 확인해 줘 | 메모리 메뉴를 안내한다. | 저장소 준비, 정책 설정, 대화·관찰·추출 기록과 개별 메모리 조회는 전용 화면과 프로필 설정에서 진행한다. |
| [12 워크플로우 편집·실행](../../src/main/resources/templates/fragments/common.html#L48) `/ai-agent-engine` | 안내 | 저장한 에이전트 워크플로를 실행해 줘 | 편집기 위치를 안내한다. | 정의 편집·저장, 실행 대상 선택, 실행과 결과 확인은 편집기에서 진행한다. |

## 업무 지식

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [13 업무 용어](../../src/main/resources/templates/fragments/common.html#L54) `/business-glossary` | 승인 실행 | 연체의 뜻을 찾아서 정의를 고쳐 줘 | 저장소 상태 확인, 용어 검색·목록, 등록·수정, 변경 전후 검토와 승인 저장을 지원한다. | 정확한 용어를 고른다. 저장 응답과 이력을 확인한다. 문서 업로드·분석, 사전 이관, RDF 설명과 저장소 준비는 전용 화면에서 한다. |
| [14 온톨로지](../../src/main/resources/templates/fragments/common.html#L55) `/ontology` | 안내 | 고객과 주문 관계를 그래프로 만들어 줘 | 온톨로지 메뉴로 안내한다. | 메타데이터 수집·범위, 통계, 관계 검토·승인, 정의 생성·가져오기, RDF 및 속성 그래프 구성·복구는 전용 화면에서 한다. |
| [15 온톨로지 기반 질의](../../src/main/resources/templates/fragments/common.html#L56) `/ontology-query` | 안내 | 업무 지식에서 고객과 주문의 연결 경로를 찾아 줘 | 온톨로지 기반 질의 화면으로 안내한다. 대화창의 일반 SQL 준비는 온톨로지 사용을 끈다. | 전용 화면에서 질문 해석·근거 검색, 경로 선택, SQL 검토·실행 및 보관을 진행한다. |
| [16 업무 지식 배포](../../src/main/resources/templates/fragments/common.html#L57) `/semantic-versions` | 안내 | 업무 지식을 새 버전으로 배포해 줘 | 배포 메뉴를 안내한다. | 이력과 저장소 준비, 버전 생성·개정·선택, 배포와 변경 상세 확인은 전용 화면에서 한다. |

## 접근 제어

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [17 DB 계정·권한](../../src/main/resources/templates/fragments/common.html#L63) `/db/accounts` | 권한 안내 | 이 계정에 필요한 AI 권한을 알려 줘 | 기능별 관리자 조치와 확인용 SQL을 제공한다. 현재 권한을 검사한 결과는 없다. | 대상 계정·부여 상태 조회, 계정 생성, 권한 미리보기·부여, 네트워크 접근 제어 설정은 계정 화면에서 한다. |
| [18 사용자별 접근 제어](../../src/main/resources/templates/fragments/common.html#L64) `/db/security` | 파일 비교 | 두 사용자가 보는 주문 금액을 비교해 줘 | 외부 요약 파일을 브라우저에서 비교한다. 사용자 일치 여부, 지역별 건수, 마스킹, 합계, 중복 주문과 미인증 거부를 검사한다. | 외부에서 인증하고 도구를 호출해 요약 파일을 만든다. 실제 정책·역할·사용자 매핑 편집, 토큰 준비 상태와 DB 직접 검증은 별도 작업이다. |
| [19 행 단위 접근 정책](../../src/main/resources/templates/fragments/common.html#L65) `/db/vpd` | 안내 | 지점별로 조회 가능한 행을 제한해 줘 | 행 단위 접근 정책 화면을 안내한다. | 객체와 정책 함수 선택, 조건 검토, 정책 미리보기·실행 및 사용자별 검증은 수동이다. |

## DB 관리

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [20 테이블·컬럼](../../src/main/resources/templates/fragments/common.html#L71) `/tables` | 목록 조회 | 새 프로필에 넣을 테이블을 찾아 줘 | 프로필 생성 중 소유자의 테이블·뷰 후보를 찾고 선택할 수 있다. | 임의 테이블 상세와 데이터 조회, 컬럼 주석·어노테이션 편집, 이력 준비·복원은 전용 화면에서 한다. |
| [21 인증 정보](../../src/main/resources/templates/fragments/common.html#L72) `/db/credentials` | 권한 안내 | 벡터용 인증 정보 생성에 필요한 권한을 알려 줘 | 안내 SQL 조회는 DBMS_VECTOR와 DBMS_CLOUD를 구분한다. 벡터용 안내 화면 전환에는 아래 불일치가 있다. 프로필에는 인증 참조 이름을 사용한다. | 리소스 주체 설정과 인증 정보의 목록·상세를 확인하고 실제 생성·변경은 인증 정보 화면에서 처리한다. 비밀값을 대화에 입력하지 않는다. |
| [22 외부 데이터 연결](../../src/main/resources/templates/fragments/common.html#L73) `/db/external-sources` | 안내 | 외부 카탈로그를 연결해 테이블을 찾아 줘 | 외부 데이터 연결 메뉴를 안내한다. | 연결·ACL 확인, 카탈로그 연결 미리보기, 마운트·탐색·컬럼 확인은 전용 화면에서 한다. |
| [23 REST API 관리](../../src/main/resources/templates/fragments/common.html#L74) `/db/ords` | 안내 | 주문 조회 REST API를 만들고 테스트해 줘 | REST API 관리 화면을 안내한다. | 모듈·템플릿·핸들러 편집, 적용과 실제 요청 테스트는 별도로 진행한다. |
| [24 DB 작업 스케줄](../../src/main/resources/templates/fragments/common.html#L75) `/db/scheduler` | 안내 | 매일 아침 실행되는 작업을 등록해 줘 | 스케줄 화면을 안내한다. | 작업 정의와 코드·실행 이력 조회, 변경 검토·적용, 즉시 실행은 전용 화면에서 한다. |
| [25 DB 함수](../../src/main/resources/templates/fragments/common.html#L76) `/db/functions` | 안내 | 이 함수의 소스를 설명하고 컴파일 오류를 고쳐 줘 | 함수 관리 화면을 안내한다. | 원문 조회, AI 설명, 수정 미리보기·적용, 호출형 AI 함수와 용어 검색 함수의 설치·권한·테스트는 전용 화면에서 한다. |
| [26 예제 스키마 설치](../../src/main/resources/templates/fragments/common.html#L77) `/db/scott-demo` | 안내 | EMP와 DEPT 예제를 설치해 줘 | 예제 스키마 화면을 안내한다. | 기존 객체 확인, 설치 미리보기와 검증은 사용자가 진행한다. 자유 형식의 실습 데이터 생성과 경로가 다르다. |

## 실행·감사 이력

| 번호 · 메뉴 | 연결 단계 | 대표 요청 | 도우미가 하는 일 | 직접 해야 할 일과 한계 |
|---|---|---|---|---|
| [27 실행 이력](../../src/main/resources/templates/fragments/common.html#L83) `/ai-executions` | 안내 | 어제 에이전트가 실행한 작업을 찾아 줘 | 실행 이력과 보관 결과로 가는 경로를 안내한다. 새 조회의 결과 저장은 05에서 제공한다. | 과거 대화·에이전트·작업·도구와 SQL 원문·캐시 보관·권한·상세는 이력 화면에서 찾는다. 미보관 행 복원은 지원하지 않는다. |
| [28 실패·복구 기록](../../src/main/resources/templates/fragments/common.html#L84) `/ai-test/problems` | 안내 | 지난번 실패한 질문을 다시 평가해 줘 | 실패·복구 기록 화면을 안내한다. | 질문 등록, 재시도·비교, 평가·검토·이력, 수정·삭제는 전용 화면에서 한다. |
| [29 감사 기록](../../src/main/resources/templates/fragments/common.html#L85) `/db/audit` | 안내 | 지난주 감사 이력을 찾아 줘 | 감사 기록 메뉴를 안내한다. | 조회 권한 및 원본·보관 상태, 목록·상세 조회와 보관 설정 검토·적용은 전용 화면에서 한다. |

## 승인 뒤에 확인할 수 있는 것

| 작업 | 실행과 재확인 | 확인하지 못하는 것 |
|---|---|---|
| [01 가상 데이터](../../src/main/resources/static/js/synthetic-data.mjs#L62) | 명시적으로 앱 내부 생성을 선택한 경우 샘플·SQL 확인 → 동의 → 실행 → 생성안과 실제 값 대조 | 업무 질문의 정답이나 사용자별 보안 정책. 기본 프롬프트 준비만으로는 테이블이 생기지 않는다. |
| [05 조회](../../src/main/resources/static/js/setup-workbench.mjs#L175) | 질문과 전송 정보 확인 → 생성 비용 동의 → SQL 검토 → 별도 실행 승인 → 결과 표시. [결과 보관](../../src/main/resources/static/js/select-ai-result-archive.mjs#L14)은 별도 선택 | 합계·중복과 업무 정답. 후속 질문은 기존 질문에 새 조건을 덧붙여 다시 준비한다. 이전 결과 행을 전송하지 않는다. |
| [07 생성·복제](../../src/main/resources/static/js/profile-creation-chat.mjs#L128) | 생성안 승인 후 서버 응답의 `verified`와 `done`을 확인하고 이력을 요청한다. 복제 시 피드백은 복사하지 않는다. | 새 프로필로 실제 모델이 응답하는지 여부. 별도 질문이 필요하다. |
| [07 속성·소스](../../src/main/resources/static/js/setup-workbench.mjs#L212) | 편집 전후와 대상 확인 → 버전을 포함해 저장 → 서버의 재조회 판정과 이력 표시 | 기존 소스에 연결한 콜백의 동작이나 접근 정책. 저장이 불확실하면 자동 재실행하지 않는다. |
| [13 용어](../../src/main/resources/static/js/setup-workbench.mjs#L255) | 초안 비교 → 승인 → 저장 응답의 이름·개정 번호·정의 표시 → 이력 조회 시도 | 해당 용어가 이후 생성 SQL에 반영됐는지 여부. 대표 질문으로 확인해야 한다. |

## 혼동하기 쉬운 경로

- **02의 두 진입점** · 대화창은 [첫 활성 프로필을 우선하는 요약](../../src/main/java/com/dbcompanion/service/AiSetupService.java#L24)을 불러온다. 활성 프로필이 없으면 목록의 첫 항목을 사용한다. 준비 상태 상세 화면에 따로 있는 [분석·변경안·적용](../../src/main/resources/static/js/setup-assistant.mjs)은 여기에 합산하지 않았다.
- **04의 대화 처리** · [한국어 표현과 목록 선택 처리](../../src/main/resources/static/js/workbench-turn.mjs)가 먼저 실행된다. 일치하지 않는 입력은 대화 모델 설정과 동의 후 서버에 보낸다. 모델이 호출하는 조회 도구 여섯 개는 프로필 목록·생성 후보·속성·업무 지식 소스·용어 저장소 상태·관리자 조치다. 별도로 작업 동작 19개와 실습 데이터 도구 2개가 있다. 도구 개수는 실행 가능한 메뉴 수와 다르다.
- **07의 편집 범위** · [서버 허용 목록](../../src/main/java/com/dbcompanion/service/AiConversationService.java#L150)은 `conversation`, `comments`, `constraints`, `provider`, `model`, `temperature`, `max_tokens`, `object_list`, `prompt`, `semantic_source`다. 프로필 대상과 대화 모델 선택은 독립적이다.
- **17과 18의 차이** · [관리자 안내](../../src/main/resources/static/js/setup-workbench.mjs#L120)는 권한 확인용 SQL을 만든다. [외부 결과 비교](../../src/main/resources/static/js/access-comparison.mjs)는 Northwind 예제의 지정된 도구와 울산·창원·두 지역·미인증 4개 사례에 한정된다. 파일의 원본성이나 실제 로그인 상태를 검증하지 않는다. 인증과 호출은 외부 클라이언트에서 처리한다.
- **29개에 포함하지 않은 공통 조작** · [상단 메뉴](../../src/main/resources/templates/fragments/common.html#L89)의 로그인 계정 표시, 스키마 전환·갱신, 언어 설정, 로그아웃과 SQL 도움말은 별도 UI다. [대화창 열기·닫기](../../src/main/resources/static/js/floating-assistant.mjs)는 같은 문서에서 작업을 유지하지만 페이지 이동 뒤에도 초안이 유지된다고 가정하면 안 된다.

## 먼저 고칠 세 가지

1. **권한 조회와 주문 조회가 파일 비교로 잘못 연결된다.** “이 계정의 권한 확인해 줘”는 실제 부여 권한 조회가 필요하다. “사용자별 주문 금액을 확인해 줘”는 일반 조회일 수 있다. 두 문장 모두 [현재 분류](../../src/main/resources/static/js/workbench-turn.mjs#L12)에서 `access`가 되어 파일 선택 화면이 열린다. MCP 결과 비교를 명시하지 않은 경우 요청 대상을 먼저 구분해야 한다.
2. **조건 정정이 표현에 따라 끊긴다.** “이번엔 창원만 보여 줘”는 이전 질문을 이어가고 “울산 말고 창원만”, “창원만 보여 줘”는 모델 판단으로 넘어간다. 대화 모델이 없는 환경에서는 설정 화면으로 이동할 수 있다. [이전 질문을 다시 쓰는 분기](../../src/main/resources/static/js/setup-workbench.mjs#L416)에서 프로필·승인 경계를 유지하면서 표현을 확장할 필요가 있다.
3. **벡터 권한 안내 단계의 허용 목록이 다르다.** [안내 SQL 작성](../../src/main/java/com/dbcompanion/service/AdminHelpService.java#L32)과 [작업 도구 설명](../../src/main/java/com/dbcompanion/service/AiConversationWorkflows.java#L27)에는 `vector`가 있다. [작업 검증](../../src/main/java/com/dbcompanion/service/AiConversationService.java#L154)에는 빠져 있어 `workspace.adminGuidance`가 같은 주제를 전달하면 검증에서 거부된다. 코드 대조 결과이며 실제 모델이 이 순서로 요청을 보냈는지는 확인하지 않았다.

## 검증 범위

- **이번 코드 조사** · 화면 경로, 조회 도구, 작업 동작, 자바스크립트의 화면 분기와 Java 컨트롤러를 대조했다. [기존 대화 설계](conversation-workspace.md)의 모든 자유 입력이 모델로 간다는 설명은 현재의 선처리 경로를 반영하지 않는다.
- **직접 실행한 사전 점검** · 아래 9개 문장을 로컬 분류 함수에 입력했다. [대화창](../../src/test/js/workbench-turn.test.mjs), [기본 명령](../../src/test/js/setup-workbench.test.mjs), [프로필 생성](../../src/test/js/profile-creation-chat.test.mjs), [외부 결과 비교](../../src/test/js/access-comparison.test.mjs), [준비 요약](../../src/test/js/dashboard-readiness.test.mjs)의 기존 자바스크립트 테스트 25건이 통과했다. 모의 응답과 합성 데이터를 포함한다.
- **이전 실측 기록** · [기존 시나리오와 검증 기록](../conversational-scenarios.md#실제-검증과-연결)에는 일부 프로필 변경, 용어 저장·이력, 활성 소스 연결과 원복에 대한 부분 실측이 있다. 별도의 화면·API에서 성공한 기록을 현재 도우미의 전체 성공으로 계산하지 않았다.
- **남은 검증** · 현재 빌드의 실제 로그인, 모델 선택과 유료 호출, DB 변경, 사용자별 권한 강제, 외부 MCP 원본 호출은 이번 조사에서 수행하지 않았다. 메뉴와 대화로 같은 업무를 수행해 결과를 비교하는 작업은 별도 QC 대상이다.

| 입력 표현 | 이번에 직접 관찰한 분류 |
|---|---|
| 지금 AI를 쓰려면 뭐가 더 필요해? | 준비 요약 |
| 이 프로필에 업무 용어를 연결해 줘 | 소스 선택 |
| 울산 주문을 보여 줘 | 조회 준비 |
| 울산 주문 내역 좀 뽑아줘 | 로컬 분류 없음 |
| 이번엔 창원만 보여 줘 | 조건 정정 |
| 울산 말고 창원만 | 로컬 분류 없음 |
| 창원만 보여 줘 | 로컬 분류 없음 |
| 이 계정의 권한 확인해 줘 | 외부 파일 비교로 오분류 |
| 사용자별 주문 금액을 확인해 줘 | 외부 파일 비교로 분류. 일반 집계 요청과 구별하지 못함 |

‘로컬 분류 없음’은 대화 모델을 통한 처리 결과가 아직 확인되지 않았다는 뜻이다.

## 근거를 찾는 방법

각 번호의 링크는 해당 화면이나 하위 작업을 제공하는 Java 컨트롤러다. 오른쪽 열은 관련 서비스 이름이다. 화면에 서비스가 있어도 도우미가 호출할 수 있는지는 위의 단계 표를 따른다. 여러 화면이 공유하는 서비스는 각 행에 표시했다.

| 번호 · 화면 | Java 컨트롤러 | 관련 서비스 |
|---|---|---|
| 01 가상 데이터 생성 | [DemoData](../../src/main/java/com/dbcompanion/controller/DemoDataController.java) · [DemoDataRedirect](../../src/main/java/com/dbcompanion/controller/DemoDataRedirectController.java) · [SyntheticData](../../src/main/java/com/dbcompanion/controller/SyntheticDataController.java) | `TnsCatalogService` · `WalletCatalogService` · `SyntheticDataService` |
| 02 준비 상태 | [AiSetup](../../src/main/java/com/dbcompanion/controller/AiSetupController.java) · [AiSetupAssistant](../../src/main/java/com/dbcompanion/controller/AiSetupAssistantController.java) · [QuestionAnalysis](../../src/main/java/com/dbcompanion/controller/QuestionAnalysisController.java) | `AiSetupEvidenceService` · `AiSetupHistoryService` · `AiSetupService` · `DatabaseService` · `AiSetupAssistantService` · `QuestionAnalysisService` |
| 03 접속 정보 | [Login](../../src/main/java/com/dbcompanion/controller/LoginController.java) · [Language](../../src/main/java/com/dbcompanion/controller/LanguageController.java) | `DatabaseService` · `TnsCatalogService` · `WalletCatalogService` |
| 04 자연어 설정 도우미 | [AiConversation](../../src/main/java/com/dbcompanion/controller/AiConversationController.java) | `AiConversationService` |
| 05 자연어 데이터 조회 | [SelectAiTest](../../src/main/java/com/dbcompanion/controller/SelectAiTestController.java) · [SelectAiBatch](../../src/main/java/com/dbcompanion/controller/SelectAiBatchController.java) · [SelectAiInspection](../../src/main/java/com/dbcompanion/controller/SelectAiInspectionController.java) · [SelectAiResultArchive](../../src/main/java/com/dbcompanion/controller/SelectAiResultArchiveController.java) | `ProblemQuestionService` · `SelectAiTestService` · `SelectAiBatchService` · `SelectAiInspectionService` · `SelectAiResultArchiveService` |
| 06 의미 검색 | [VectorSearch](../../src/main/java/com/dbcompanion/controller/VectorSearchController.java) · [TableRowHistory](../../src/main/java/com/dbcompanion/controller/TableRowHistoryController.java) | `VectorSearchService` · `TableRowHistoryService` |
| 07 AI 프로필 설정 | [Workspace](../../src/main/java/com/dbcompanion/controller/WorkspaceController.java) · [AiCreation](../../src/main/java/com/dbcompanion/controller/AiCreationController.java) · [ProfileEdit](../../src/main/java/com/dbcompanion/controller/ProfileEditController.java) · [ProfileHistory](../../src/main/java/com/dbcompanion/controller/ProfileHistoryController.java) · [SemanticContext](../../src/main/java/com/dbcompanion/controller/SemanticContextController.java) · [ProfilePreflight](../../src/main/java/com/dbcompanion/controller/ProfilePreflightController.java) · [ProfileAuditProbe](../../src/main/java/com/dbcompanion/controller/ProfileAuditProbeController.java) · [OciProfileCatalog](../../src/main/java/com/dbcompanion/controller/OciProfileCatalogController.java) · [AiMemoryPolicy](../../src/main/java/com/dbcompanion/controller/AiMemoryPolicyController.java) · [CatalogPreview](../../src/main/java/com/dbcompanion/controller/CatalogPreviewController.java) | `DatabaseService` · `AiCreationService` · `ProfileEditService` · `ProfileHistoryService` · `SemanticContextService` · `ProfilePreflightService` · `ProfileAuditProbeService` · `ProfileHistoryVerificationService` · `OciProfileCatalogService` · `AiMemoryPolicyService` |
| 08 AI 도우미 설정 | [AiAssistant](../../src/main/java/com/dbcompanion/controller/AiAssistantController.java) | `AiAssistantService` |
| 09 AI 피드백 | [AiFeedback](../../src/main/java/com/dbcompanion/controller/AiFeedbackController.java) · [FeedbackEditing](../../src/main/java/com/dbcompanion/controller/FeedbackEditingController.java) · [FeedbackTracking](../../src/main/java/com/dbcompanion/controller/FeedbackTrackingController.java) | `AiFeedbackService` · `FeedbackEditingService` · `FeedbackTrackingService` |
| 10 에이전트 구성 | [AgentCatalog](../../src/main/java/com/dbcompanion/controller/AgentCatalogController.java) · [AgentObjectEdit](../../src/main/java/com/dbcompanion/controller/AgentObjectEditController.java) · [TeamEdit](../../src/main/java/com/dbcompanion/controller/TeamEditController.java) · [AiCreation](../../src/main/java/com/dbcompanion/controller/AiCreationController.java) | `AgentCatalogService` · `AgentObjectEditService` · `TeamEditService` · `AiCreationService` |
| 11 에이전트 메모리 | [MemoryBrowser](../../src/main/java/com/dbcompanion/controller/MemoryBrowserController.java) · [AiMemoryPolicy](../../src/main/java/com/dbcompanion/controller/AiMemoryPolicyController.java) | `AiMemoryPolicyService` |
| 12 워크플로우 편집·실행 | [AgentEngine](../../src/main/java/com/dbcompanion/controller/AgentEngineController.java) | `AgentEngineService` |
| 13 업무 용어 | [BusinessGlossary](../../src/main/java/com/dbcompanion/controller/BusinessGlossaryController.java) · [GlossaryDocument](../../src/main/java/com/dbcompanion/controller/GlossaryDocumentController.java) · [GlossaryTransfer](../../src/main/java/com/dbcompanion/controller/GlossaryTransferController.java) | `BusinessGlossaryService` · `GlossaryDocumentService` · `GlossaryTransferService` |
| 14 온톨로지 | [Ontology](../../src/main/java/com/dbcompanion/controller/OntologyController.java) · [OntologyWizard](../../src/main/java/com/dbcompanion/controller/OntologyWizardController.java) · [OntologyScope](../../src/main/java/com/dbcompanion/controller/OntologyScopeController.java) · [OntologyPipeline](../../src/main/java/com/dbcompanion/controller/OntologyPipelineController.java) · [NativeMetadata](../../src/main/java/com/dbcompanion/controller/NativeMetadataController.java) · [MetadataGraph](../../src/main/java/com/dbcompanion/controller/MetadataGraphController.java) | `OntologyDefinitionGenerationService` · `OntologyGovernanceService` · `OntologyImportService` · `OntologyService` · `OntologyValuesService` · `OntologyWizardService` · `OntologyScopeService` · `OntologyPipelineService` · `NativeMetadataService` · `MetadataGraphService` |
| 15 온톨로지 기반 질의 | [OntologyQuery](../../src/main/java/com/dbcompanion/controller/OntologyQueryController.java) · [OntologyArchive](../../src/main/java/com/dbcompanion/controller/OntologyArchiveController.java) | `OntologyQueryService` · `OntologyArchiveService` |
| 16 업무 지식 배포 | [SemanticVersionPage](../../src/main/java/com/dbcompanion/controller/SemanticVersionPageController.java) · [SemanticRelease](../../src/main/java/com/dbcompanion/controller/SemanticReleaseController.java) · [SemanticChange](../../src/main/java/com/dbcompanion/controller/SemanticChangeController.java) | `SemanticReleaseService` · `SemanticChangeService` |
| 17 DB 계정·권한 | [AccountSetup](../../src/main/java/com/dbcompanion/controller/AccountSetupController.java) · [AiNetworkSetup](../../src/main/java/com/dbcompanion/controller/AiNetworkSetupController.java) · [AdminHelp](../../src/main/java/com/dbcompanion/controller/AdminHelpController.java) | `AccountSetupService` · `AiNetworkSetupService` · `AdminHelpService` |
| 18 사용자별 접근 제어 | [DeepDataSecurity](../../src/main/java/com/dbcompanion/controller/DeepDataSecurityController.java) · [DdsManagement](../../src/main/java/com/dbcompanion/controller/DdsManagementController.java) · [FeatureAccess](../../src/main/java/com/dbcompanion/controller/FeatureAccessController.java) | `DeepDataSecurityService` · `DdsIdentityProbeService` · `DdsManagementService` · `DdsRuntimeProbeService` · `AuditHistoryService` |
| 19 행 단위 접근 정책 | [VpdManagement](../../src/main/java/com/dbcompanion/controller/VpdManagementController.java) | `VpdManagementService` |
| 20 테이블·컬럼 | [Workspace](../../src/main/java/com/dbcompanion/controller/WorkspaceController.java) · [Metadata](../../src/main/java/com/dbcompanion/controller/MetadataController.java) · [HistoryAccess](../../src/main/java/com/dbcompanion/controller/HistoryAccessController.java) | `DatabaseService` · `MetadataHistoryService` · `MetadataService` · `HistoryAccessService` |
| 21 인증 정보 | [CredentialCatalog](../../src/main/java/com/dbcompanion/controller/CredentialCatalogController.java) · [CredentialEdit](../../src/main/java/com/dbcompanion/controller/CredentialEditController.java) · [AdminHelp](../../src/main/java/com/dbcompanion/controller/AdminHelpController.java) · [LocalObjectCreation](../../src/main/java/com/dbcompanion/controller/LocalObjectCreationController.java) | `CredentialCatalogService` · `CredentialEditService` · `AdminHelpService` · `LocalObjectCreationService` |
| 22 외부 데이터 연결 | [ExternalSources](../../src/main/java/com/dbcompanion/controller/ExternalSourcesController.java) · [CatalogOperations](../../src/main/java/com/dbcompanion/controller/CatalogOperationsController.java) · [CatalogColumnProbe](../../src/main/java/com/dbcompanion/controller/CatalogColumnProbeController.java) | `ExternalSourcesService` · `MountedCatalogsService` · `CatalogOperationsService` · `CatalogColumnProbeService` |
| 23 REST API 관리 | [OrdsManagement](../../src/main/java/com/dbcompanion/controller/OrdsManagementController.java) · [OrdsApiTest](../../src/main/java/com/dbcompanion/controller/OrdsApiTestController.java) | `OrdsManagementService` · `OrdsApiTestService` |
| 24 DB 작업 스케줄 | [Scheduler](../../src/main/java/com/dbcompanion/controller/SchedulerController.java) · [SchedulerManagement](../../src/main/java/com/dbcompanion/controller/SchedulerManagementController.java) | `SchedulerService` · `SchedulerManagementService` |
| 25 DB 함수 | [FunctionCatalog](../../src/main/java/com/dbcompanion/controller/FunctionCatalogController.java) · [FunctionRepair](../../src/main/java/com/dbcompanion/controller/FunctionRepairController.java) · [CallableAi](../../src/main/java/com/dbcompanion/controller/CallableAiController.java) · [GlossaryFunction](../../src/main/java/com/dbcompanion/controller/GlossaryFunctionController.java) · [AiAssistant](../../src/main/java/com/dbcompanion/controller/AiAssistantController.java) · [LocalObjectCreation](../../src/main/java/com/dbcompanion/controller/LocalObjectCreationController.java) · [CatalogPreview](../../src/main/java/com/dbcompanion/controller/CatalogPreviewController.java) | `FunctionCatalogService` · `FunctionRepairService` · `CallableAiService` · `GlossaryFunctionService` · `AiAssistantService` · `LocalObjectCreationService` · `DatabaseService` |
| 26 예제 스키마 설치 | [ScottDemo](../../src/main/java/com/dbcompanion/controller/ScottDemoController.java) | `ScottDemoService` |
| 27 실행 이력 | [AiExecutionHistory](../../src/main/java/com/dbcompanion/controller/AiExecutionHistoryController.java) · [AiAgentExecution](../../src/main/java/com/dbcompanion/controller/AiAgentExecutionController.java) · [AiMappedSql](../../src/main/java/com/dbcompanion/controller/AiMappedSqlController.java) · [AiSqlHistory](../../src/main/java/com/dbcompanion/controller/AiSqlHistoryController.java) · [SqlArchiveAccess](../../src/main/java/com/dbcompanion/controller/SqlArchiveAccessController.java) · [SqlCacheArchive](../../src/main/java/com/dbcompanion/controller/SqlCacheArchiveController.java) · [SelectAiResultArchive](../../src/main/java/com/dbcompanion/controller/SelectAiResultArchiveController.java) | `AiExecutionHistoryService` · `AiAgentExecutionService` · `AiMappedSqlService` · `AiSqlHistoryService` · `SqlArchiveAccessService` · `SqlCacheArchiveService` · `SelectAiResultArchiveService` |
| 28 실패·복구 기록 | [ProblemQuestion](../../src/main/java/com/dbcompanion/controller/ProblemQuestionController.java) · [ProblemEvaluation](../../src/main/java/com/dbcompanion/controller/ProblemEvaluationController.java) | `ProblemQuestionService` · `ProblemEvaluationService` |
| 29 감사 기록 | [AuditHistory](../../src/main/java/com/dbcompanion/controller/AuditHistoryController.java) | `AuditHistoryService` |
