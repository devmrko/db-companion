# 프로필 생성에서 OCI 목록으로 설정 선택

프로필 생성에서 OCI 모델·리전·구획을 선택한 DB Credential로 조회한 목록에서 고른다. `object_list`는 기존 공통 객체 선택 부품을 사용하며, 스키마 선택·객체 검색·추가·제거와 JSON 직접 편집을 제공한다.

## 목록의 출처와 순서

1. 제공자와 Credential을 선택한다. 앱 서버의 OCI CLI 자격증명을 자동으로 빌려 사용하지 않는다.
2. OCI 조회 설정에서 Tenancy OCID와 기준 리전을 입력한다. 새 환경에서 이 값은 OCI 콘솔의 테넌시 정보·리전 선택에서 가져온다. 이 값은 모델 호출 프로필의 속성으로 저장하지 않는다.
3. 선택한 Credential로 IAM `ListCompartments`를 조회한다. 사용자가 실제 모델 호출에 사용할 구획을 선택한다. 테넌시 루트는 선택 가능한 별도 항목이며 자동 지정하지 않는다.
4. IAM `ListRegionSubscriptions`의 READY 리전과 GenAI `ListModelDiscovery`의 현재 On-demand Chat 모델 지원 리전을 교차한다. 모델별 `availability`에서 리전을 가져오므로 고정 리전·모델 목록을 사용하지 않는다.
5. 선택한 리전의 모델을 고르면 API가 반환한 `modelId`를 그대로 프로필에 반영한다. OCI API 형식도 제공자 메타데이터에 맞춰 COHERE 또는 GENERIC으로 반영한다.
6. 조회 대상 스키마에서 테이블·뷰 등을 검색해 `object_list`에 추가한다. 선택 결과는 미리보기·생성 요청의 JSON과 같은 값이다.

모든 목록은 페이지를 따라 조회하며, 페이지 오류·반복 커서·상한 도달을 빈 목록이나 전체 목록으로 표시하지 않는다. 요청 실패는 지원 불가 판정과 구분하고 기존 프로필 초안은 유지한다. 목록 접근 권한과 실제 모델 추론 권한은 다르므로 마지막에는 실제 질문 응답을 확인해야 한다.

## 실행 위치와 권한

앱은 기존 `SessionDataSource`, 현재 로그인 계정의 활성 Credential, `DBMS_CLOUD.SEND_REQUEST`를 사용한다. 고정 OCI HTTPS 호스트의 GET 요청만 허용하며 URL·프로토콜을 사용자가 지정할 수 없다. OCI IAM 정책·구독·리소스를 생성하거나 변경하지 않으며 목록 조회는 모델 추론 호출이 아니다. HTTP 응답 캐시는 사용하지 않는다.

조회에는 Credential 사용 권한, DBMS_CLOUD 실행과 필요한 네트워크 접근 외에 해당 OCI 메타데이터 조회 IAM 권한이 필요하다. IAM 구획·구독 리전 조회, GenAI 모델 조회가 거절되면 이를 안내하고 명시적인 직접 입력 경로를 제공한다. 다른 OCI 계정의 CLI로 목록 조회가 성공해도 DB Resource Principal의 조회 성공으로 보고하지 않는다.

## 검증 범위

- URI 구성, 리전/OCID 검증, 고정 GET, 모델 식별자와 지원 리전 파싱, 은퇴한 리전 제외, 페이지 추적과 오류 처리를 단위 검사한다.
- 합성 브라우저 검사는 새 프로필 버튼에서 시작해 Credential·구획·리전·모델 선택과 객체 추가가 JSON에 반영되는지 확인한다. IAM 실패 시 초안 유지와 390px/1460px 화면도 확인한다.
- 2026-11-30 OCI CLI의 읽기 전용 조회에서는 구독 리전 43개, Ashburn의 활성 Chat 모델 46개, Model Discovery 모델 58개와 지원 리전 교집합 9개를 확인했다. 특정 계정·시점의 결과이며 UI에 고정 목록으로 넣지 않는다.
- 당시 새 교육용 ADB Resource Principal을 사용한 실제 추론은 ORA-20404로 실패했다. 기존 동적 그룹과 정책을 조회했고 직접 추론 허용 정책 연결이 원인 후보로 남았다. 정책은 변경하지 않았으며, 수정 후 재호출 성공은 아직 확인하지 않았다.

참고: [OCI Model Discovery](https://docs.oracle.com/en-us/iaas/Content/generative-ai/model-discovery.htm), [SDK·REST 조회 절차](https://docs.oracle.com/en-us/iaas/Content/generative-ai/model-discovery-tutorial.htm), [구독 리전 조회](https://docs.oracle.com/en-us/iaas/Content/Identity/regions/list_subscribed_infrastructure_regions.htm), [Select AI 프로필](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/create-ai-profile.html).
