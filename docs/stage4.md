# 스킨밸런스 4단계 분석 모듈
Node 24에서 node --test tests/routine.test.mjs tests/decision.test.mjs 실행. routine 테스트 15개, decision 스크립트 내부 16개 사례. 별도 의존성 없음. 예시 입력은 tests/routine.test.mjs의 fixture를 참조한다.

## 서버 연결 계약
- analyze(input, ISO시각)는 버전별 입력과 결과를 복사한다. 입력은 서버에서 조립한 JSON만 사용한다. 브라우저의 승인 플래그를 신뢰하지 않는다. 표시용 응답에 원본 스냅샷을 보내지 않는다.
- version은 확정 루틴 ID. profile.version은 본인 피부 프로필 버전. ready, skin, sensitivity, goals(내부 세부 목표 우선순위 배열), avoid(표준 ID 배열)를 사용한다. 설문 원점수 변환은 3단계가 담당한다.
- items는 routine_items를 순서대로 변환한다. id는 제품 버전, period는 am/pm, order와 frequency는 설정 원문. ingredients에는 원문 순서대로 id(표준 ID 또는 null), raw_name, version(성분 버전), approved를 넣는다. 승인 제품은 approved=true. 원문 완전성 sourceComplete와 전체 ID 연결은 별개다.
- 제품별 reviewed는 검토가 끝난 목표 배열, safetyReviewed는 개인별 주의 검토 완료 여부다. exclusionsChecked는 회피 성분 별칭까지 검토한 경우에만 설정한다. partialReviewId는 미연결 성분이 목표·주의에 영향 없음을 검토한 기록이다. 근거가 누락된 목표는 reviewed에 넣지 않는다.
- claims는 검증된 성분별 주장이다. id는 표준 ID, kind는 benefit/function/caution, axis는 세부 목표 또는 기능, evidence는 출처 ID, approved는 승인 여부다. skin, sensitivity, period는 선택 조건이다. 적용 조건은 제품과 사용 빈도별로 검토하여 applies에 true, false, null을 넣는다. 조건 판정 전에는 null을 유지한다.
- rules.version은 알고리즘과 자료 버전을 식별한다. approved는 규칙 승인, loaded는 대상 제품 전체의 검증된 조합 조회 성공을 뜻한다. 미검증·누락 시 false로 유지한다. pairs의 a,b는 성분 버전 ID다. DB의 interaction_type을 검토해 chemical, irritation, complement, overlap으로 구분한다. id, approved, evidence, warning, reason, advice, conditions, scope(same_period 또는 routine)가 필요하다. 조건 없는 규칙만 unconditional=true. 나머지는 matches에 정렬된 두 period/id 배열의 JSON 문자열을 키로 적용 여부를 넣는다. 제품 내 배합은 제품 검토에서 다루며 병용은 서로 다른 사용 항목끼리 비교한다.
- replacements는 미리 검토된 대체 후보를 하나씩 재분석한다. 교체 후 조합 조회까지 포함한 규칙을 공급한다. 모든 목표에 적합하고 병용 주의와 미확인이 없을 때만 제시하는 보수적 초기 설정이다. 자동 교체 및 순위 계산은 하지 않는다.
- compare는 버전별 차이를 반환한다. 프로필·규칙 변경 시 인과관계를 단정하지 않는다. saveAnalysis는 인증된 서버 전용이다. 본인 확정 루틴과 프로필을 확인해 routine_analyses에 새 행을 삽입한다. 서버는 해당 버전의 실제 구성으로 입력을 재구축해야 한다. 기존 SELECT 정책 유지. 별도 상세 행은 작성하지 않는다.
- 실제 저장과 UI 호출은 아직 연결하지 않았다. 배포 전 승인된 3-3 자료, 조건 매핑 및 권한이 있는 서버 경로에서 검증이 필요하다. 스냅샷에는 필요한 분석 필드만 전달한다.
