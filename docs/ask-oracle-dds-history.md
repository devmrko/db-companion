# Ask Oracle DDS 대화 이력 보완

SQL 생성과 DDS 조회를 분리한 Ask Oracle 앱 사본에서 저장된 질문·SQL을 최근 대화, 본문 검색, 대화 재열기로 확인하는 보완 도구다. DB Companion을 통과하지 않은 Ask Oracle 요청도 앱이 저장한 이력으로 다시 찾을 수 있다.

이 도구는 `DBC_APEX_SQL_ONLY` 호환 함수, `ADB_CHAT_PROMPTS.DBC_DDS_APP_USER`, 기존 DDS Data Grant가 이미 구성된 앱을 대상으로 한다. 원본 일반 계정 앱이나 임의의 APEX 앱을 변환하는 도구가 아니다. Oracle 공식 제품 패치와도 구분한다.

## 동작

- 화면 대화 ID와 소유자의 SQL 생성용 Conversation ID는 다를 수 있다. 목록은 해당 DDS 사용자의 `ADB_CHAT_PROMPTS`에서 생성한다.
- 첫 질문을 대화 제목으로 사용하고, 제목과 각 질문 본문을 합친 텍스트 앞 4,000자를 검색한다.
- DDS 신원은 `ORA_END_USER_CONTEXT.username`으로 확인한다. 검증 환경의 DDS 조회에서는 `APEX$SESSION.APP_USER`가 NULL이었다.
- 과거 SQL 응답은 SQL 유형을 유지한다. 검색 입력은 APEX 자동 검색과 연결하고, 모달 검색 결과의 인코딩된 대상 링크를 해석한다.
- 이력은 질문·프로파일·생성 SQL이다. 다시 열린 표는 저장 SQL을 현재 DDS 권한으로 재실행한 결과이며, 당시 반환 행의 영구 보관과 구분한다.

## 적용

Python 3.9 이상과 해당 앱을 Export/Import할 권한이 필요하다. 먼저 원본 앱과 지원 객체를 백업하고 별도 앱 사본에서 진행한다. 앱 메타데이터 Import는 SQL ROLLBACK으로 되돌리지 못하므로 원본 Export를 보관한다.

SQLcl에서 설치된 DDS 앱 사본을 비공개 폴더에 전체 split Export한다. 앱 ID는 실제 값으로 바꾼다.

```sql
cd /private/path/before
apex export -applicationid <APP_ID> -split -expNoSubscriptions
```

저장소 루트의 운영체제 터미널에서 실행한다. `f100`은 실제 Export 폴더명, `DEMO_OWNER`는 Parsing Schema로 바꾼다. 출력은 새 경로여야 한다.

```sh
python3 tools/apex/patch_dds_history.py \
  /private/path/before/f100 /private/path/reviewed-history \
  --schema DEMO_OWNER
```

`history-patch-manifest.json`의 변경 7개와 전후 SHA-256을 검토한다. 두 목록, 검색 설정, 응답 이력 프로세스, 페이지 1·4, 검색 JavaScript가 대상이다. 입력 Export는 변경하지 않는다. 전체 복사본에는 비공개 앱 설정이 포함될 수 있으므로 출력 폴더도 공개 저장소에 추가하지 않는다.

SQLcl에서 올바른 DB·Workspace·앱 사본·Parsing Schema를 확인한 후 실행한다.

```sql
BEGIN
  APEX_APPLICATION_INSTALL.SET_WORKSPACE('<WORKSPACE>');
  APEX_APPLICATION_INSTALL.SET_APPLICATION_ID(<APP_ID>);
  APEX_APPLICATION_INSTALL.SET_SCHEMA('<PARSING_SCHEMA>');
  APEX_APPLICATION_INSTALL.SET_AUTO_INSTALL_SUP_OBJ(FALSE);
END;
/
@/private/path/reviewed-history/install_history.sql
```

`install_history.sql`은 지정한 컴포넌트만 교체한다. 앱 전체 삭제, Supporting Objects 설치, Credential·프로파일·Data Grant 변경은 포함하지 않는다. 페이지 1·4는 보관한 Export에 수정한 내용을 다시 생성하므로 동시 편집 중인 앱에 적용하지 않는다. 되돌릴 때는 보관한 원본 7개 컴포넌트를 동일한 APEX 부분 Import 방식으로 복원한다.

## 확인

1. IAM A로 로그인하고 기존 질문이 최근 대화에 보이는지 확인한다.
2. 대화 제목과 제목에 없는 후속 질문 문구를 각각 검색한다. 입력 후 결과를 기다린 뒤 선택한다.
3. 새로고침 후 대화를 다시 열고 질문·프로파일·SQL을 확인한다.
4. IAM B에서 A의 질문이 목록·검색에 없는지, A의 요청 ID를 직접 지정해도 응답·SQL 조회가 차단되는지 확인한다.
5. B 자신의 질문을 실행·새로고침·재열기하고, 결과에 B의 DDS 정책이 적용되는지 확인한다.

전용 Autonomous AI Database 26ai / APEX 26.2.1 / 합성 데이터의 실제 화면에서 목록·본문 검색·재열기·직접 ID 접근 차단 등 17항목을 통과했다. A는 EU 2, B는 APAC 3을 반환했다. 고정·해제 동작 자체, 긴 본문 전체 검색, 다른 APEX 버전·원본 일반 계정 앱·다른 대화 모드는 이 검증 범위 밖이다. Export 구조가 다르면 강제 치환하지 않고 중단한다.

오프라인 도구 검사는 DB·로그인·AI 호출 없이 실행한다.

```sh
python3 -m unittest discover -s tools/apex -p 'test_*.py'
```

[Select AI 네이티브 이력과 보관 범위](native-select-ai-history.md), [사용자가 저장한 당시 결과](select-ai-result-history.md), [Oracle APEX 검색 설정](https://docs.oracle.com/en/database/oracle/apex/24.1/htmdb/editing-a-search-page.html)을 참고한다.
