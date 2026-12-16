# Context

기준은 `.doan/canvases/lestly-concept-6-web.html`의 `.lsdark-b` 최종 CSS와 `ls-e2-dkb` 요소다. Doan의 현재 선택으로 B를 확인했으므로 별도 선택 질문은 필요하지 않다. 연결 문서는 없다.

# Decisions

- 분야별 배경/태그의 최종 값만 app `concept-login.css`에 이식한다. 필라테스·플라워·요가·도자기는 시안의 뒤쪽 밝기 보정을 적용한다.
- 색상 규칙은 `.dark .concept-login .login-sample-card`에 한정한다. 공유 LoginBrand에서 재사용하므로 다른 인증 화면의 웹 브랜드도 같은 색상 규칙을 따른다.
- 일반/마감/진행 중의 우선순위와 메타 글자 투명도, 분야 점, 막대 바탕·채움 및 마감 테두리를 시안과 맞춘다. 모바일은 브랜드가 숨겨져 있어 영향을 받지 않는다.
- 카드 고정 크기와 ResizeObserver, 모션 코드는 수정하지 않는다. 테마를 강제로 다크로 고정하지 않고 시스템 테마를 따른다.

# Verification

선택된 도안을 Doan에서 렌더링해 확인한다. 실제 캔버스의 계산된 카드 색과 앱을 브라우저에서 대조하고 기존 크기·반복·줄인 모션 및 로그인/모바일 회귀를 확인한다. 루트 지침에 따라 verify:local을 실행하고 실제 DB·발송·배포는 하지 않는다.
