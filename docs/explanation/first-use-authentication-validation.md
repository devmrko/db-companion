# 새 환경에서 첫 AI 응답까지 검증

이 검증은 처음 접속한 사용자가 DB Companion 화면과 제공된 안내로 인증을 준비하고, 프로필을 만든 뒤 실제 AI 응답까지 확인할 수 있는지 판단한다. 개발자의 SQL·API 우회 설정을 사용자 성공으로 계산하지 않는다.

## 적용 기준과 현재 범위

사용자가 2026-11-30 합의한 전역 기준의 정본은 벡터 메모리 `87dba50e-a5a1-4f0f-a114-c527553d427d`다. 방법의 출처는 [GOV.UK 과업 기반 사용성 테스트](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing)와 [NN/g Cognitive Walkthrough](https://www.nngroup.com/articles/cognitive-walkthroughs/)다. 개발자 사전 검토, 합성 화면 회귀 테스트, 실제 사용자 과업 완료를 구분한다.

이번 구현은 기존 `LocalObjectCreation`의 서버 보관 미리보기, 만료, 세션 결속, 동의, 일회 실행, 오류 비밀값 제거와 `SessionDataSource`를 재사용한다. 새 프레임워크나 외부 MCP 서버는 추가하지 않는다. OCI 인증이라는 제품 기능에 한정된 코드이므로 범용 Foundation에 중복 유틸리티를 만들지 않는다.

## 사용자 과제

“새 ADB에 연결했습니다. OCI Generative AI를 사용할 수 있게 설정하고 첫 질문의 응답을 확인하세요.”

관찰자용 시작 조건: 새 DB 또는 인증·프로필이 없는 지정 계정, 설치된 앱과 Wallet, 이용할 OCI 리전·모델·구획, 필요 시 협력할 OCI/DB 관리자. 교육 자료를 제공했는지 명시한다. 실제 사용자에게 정답 메뉴·클릭 순서는 알려주지 않으며 별도 설명·설정 대행은 개입으로 기록한다.

## 경로와 성공 증거

| 경로 | 화면에서 이어져야 할 작업 | 성공 증거 |
|---|---|---|
| 외부 제공자 API Key | 인증 방식 선택 → 사용자명 → 실행 코드 확인 → 비밀값 입력 → 동의·생성 | DB에 등록된 Credential 확인 후 실제 프로필 호출 |
| OCI API 서명키 | IAM 사용자·공개키 등록·사용자 그룹 정책 → 공개 식별자 입력 → 코드 확인 → 개인키 입력 → 동의·생성 | 생성된 Credential 재조회와 실제 OCI 모델 응답 |
| OCI Resource Principal / ADMIN | ADB를 포함한 동적 그룹·GenAI 구획 정책 → DB 활성화 확인·적용 | ADMIN Credential 활성 상태 재조회; IAM 성공은 아직 아님 |
| OCI Resource Principal / 일반 사용자 | ADMIN이 기존 사용자에 사용 권한 부여 → 원래 계정으로 복귀 → Credential 목록 새로고침 | 정확한 ADMIN Credential에 대한 대상 사용자 grant 확인 및 대상 사용자로 실제 호출 |
| 첫 프로필 | 이력 저장소 준비 → 제공자·모델·인증·리전·구획 선택 → 실행 가능한 상태 선택·생성 → 자연어 데이터 조회에서 첫 질문 | 생성·설정 이력과 실제 AI 응답; 목록 존재만으로 완료 판정하지 않음 |
| 오류 복구 | 잘못된 키, IAM 누락, ADMIN 미접속, 없는 대상 사용자, 세션 변경, 실행 후 응답 유실 | 원인·담당 역할·다음 동작이 보이고 비밀값 노출·자동 재시도 없이 복구 가능 |

모델·리전·OCID·비밀값은 교육용 실환경에서 사용자가 선택·입력한다. OCI IAM은 콘솔 담당자가 수행하며 앱이 자동 생성하지 않는다. ADMIN 작업을 별도 브라우저/시크릿 세션에서 수행해야 원래 프로필 탭의 로그인을 유지할 수 있다. 같은 브라우저 일반 새 탭은 세션을 공유한다.

## 이번 결함과 보완

기존 화면은 인증 준비 링크로 이동할 수 있었지만 사용자명·비밀값 폼만 제공했다. 사용자 리허설에서 Resource Principal을 설정하지 못했으므로 해당 과업은 실패다. 링크·입력값 유지 테스트 통과를 이 과업의 완료 증거로 사용할 수 없다.

보완 구현:

- 인증 방식을 명시적으로 선택하고 해당 필드만 표시한다. Resource Principal 이름은 `OCI$RESOURCE_PRINCIPAL`로 고정하며 키·비밀번호를 받지 않는다.
- OCI 서명키는 `CREATE_CREDENTIAL`의 `user_ocid`, `tenancy_ocid`, `private_key`, `fingerprint` 인자를 사용한다. 개인키는 확인 후 실행 시에만 전송하며 미리보기·앱 이력·서버 세션에 넣지 않는다.
- Resource Principal은 ADMIN 소유 스키마에서만 설정한다. DB 활성화와 기존 사용자 권한 부여는 각각 별도 동의·실행이다. `grant_option`은 설정하지 않는다.
- 사용자 권한 부여는 기존 일반 사용자만 대상으로 하고 미리보기의 사용자 ID와 적용 시 ID를 비교한다. 먼저 DB 활성화가 필요하다는 오류와 계정 준비 경로를 제공한다.
- OCI 콘솔 위치, 담당자, 복사할 값, IAM 예시, DB 설정 순서와 프로필로 돌아가는 경로를 제공한다.
- DB 설정 재조회 성공과 IAM·모델 호출 성공을 별도로 표시한다. 상태 불명·실행 오류는 자동 재시도하지 않는다.

## 증거의 범위

`AuthenticationSetupTest`는 합성 JDBC로 인자 결속, 비밀값 분리, 관리자 경계, 사용자 ID 변경 거절과 일회 실행을 검사한다. `AuthenticationSetupTemplateTest`는 네 언어와 ADMIN/일반 사용자 화면을 렌더링한다. 합성 브라우저 회귀 검사도 실제 OCI·DB 호출을 대체하지 않는다.

이 구현 시점의 실제 IAM 설정·Credential 생성·권한 부여·첫 모델 호출과 독립 사용자 재시험은 **미검증**이다. 실제 DB를 SQLcl·직접 SQL/API로 대신 설정하지 않는다. 사용자가 앱에서 수행한 결과만 실제 과업 증거로 추가한다. 배포 전 후보 코드 검증을 배포된 기능으로 보고하지 않는다.

참고: [Oracle Resource Principal 설정·검증](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/resource-principal.html), [OCI Select AI 인증 예시](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/select-ai-examples.html), [CREATE_CREDENTIAL 인자](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/dbms-cloud-subprograms.html).
