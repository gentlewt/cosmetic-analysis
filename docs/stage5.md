# 5단계 검색·비교·추천
서버용 모듈 src/catalog/catalog.mjs. 실행 예시는 tests/catalog.test.mjs 참조. node --test로 검증한다.

1. fromTables는 products, product_versions, product_version_ingredients, ingredients, ingredient_versions, ingredient_aliases를 각각 products, versions, lines, ingredients, ingredientVersions, aliases로 받는다. 서버에서 전체 페이지를 읽고 승인된 최신 버전 목록과 공개 가능한 별칭만 공급한다. 원문과 전체 행 대조가 끝나면 sourceComplete를 명시한다. 누락 시 제외 필터에서 미확인으로 분리한다. draft는 노출하지 않는다. 별도 승인된 임시 공개 범위만 temporaryProducts에 넣는다.
2. catalog는 승인 여부가 검증된 서버 자료를 직접 받을 수도 있다. 이미지, 용량, 주요 태그(key), 승인된 고민 연관성(approvedGoals), 인기 집계(popularity)는 외부에서 공급한다. 값이 없으면 추정하지 않는다. resolve 결과가 여럿이면 사용자 선택 후 ID를 include 또는 exclude에 전달한다. 같은 브랜드나 분류 내 선택은 OR, 필수 성분과 고민은 AND다. 검색 정확도는 이름 일치, 브랜드 일치·접두어, 부분 일치, 성분 일치 순이다. 인기값이 없거나 적합성이 동률이면 정확도순을 쓴다. 20건씩 두 목록을 별도로 누적하며 필터 변경 시 1페이지로 초기화한다.
3. recent와 box는 화면 상태용 순수 함수다. 최근 검색과 조회 기록을 사용자별로 분리한다. compareProducts는 2~4개 고유 제품 버전을 받는다. 평가 결과가 없는 제품은 보류한다. 모든 목표에 맞는 후보가 하나일 때만 선두를 표시하고 동률은 유지한다.
4. evaluate에는 4단계 규격으로 현재 루틴과 후보를 함께 넣는다. 후보별 동일 프로필·규칙·시점에서 계산한 결과만 버전 ID별 Map에 넣는다. 개인별 결과는 사용자 간 공유하지 않는다. recommend의 bundles에는 동일 프로필로 사용 조건 및 조합 조회를 완료한 후보 조합만 넣는다. 각 조합은 후보 제품만 포함하며 기존 루틴과의 별도 충돌 검토를 통과한 조합으로 제한한다. 조합을 무작위로 생성하지 않는다. 조합별로 모든 제품이 독립적으로 기여해야 한다. 표시 순서는 단일, 조합 순이며 각각 내 루틴을 우선한다.
5. 이 모듈은 화면과 연결하기 전 단계다. DB 조회·네트워크 오류 처리·화면 렌더링·저장은 호출 측에서 담당한다. service_settings의 초안을 사용하지 않는다. 권한 검증 전에는 공개하지 않는다.
