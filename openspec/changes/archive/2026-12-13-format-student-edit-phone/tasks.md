## 구현 및 검증

- [x] STU-001: 입력 시에만 포맷팅하고 초기값은 그대로 표시하는 원인을 확인한다.
- [x] 수강생 전화번호와 보호자 연락처의 초기 표시를 기존 함수로 통일한다.
- [x] 숫자만 저장된 번호·기존 하이픈 번호·빈 보호자 번호의 수정 화면 렌더링을 검증한다.
- [x] 관련 단위 테스트·타입·빌드와 spec:check를 실행하고 결과를 기록한다.

Node 24.22.3에서 다음 검증을 수행했다.

- `npm run test:unit`: 265건 통과.
- `SENTRY_AUTH_TOKEN= SENTRY_ORG= SENTRY_PROJECT= VERCEL= npm run build`: Node 검증·타입 검사·빌드 통과.
- 빌드된 실제 수강생 수정 라우트에 격리 loader fixture를 주입한 SSR 검사: 숫자만 저장된 휴대폰, 기존 하이픈 번호, 10자리 지역번호, 빈 보호자 번호의 4개 조합·8개 초기 입력값 통과. DB 접속 없이 확인했다.
- `npm run test:student-types:ssr`: 통과.
- `npm run spec:check`: 통과.

초기 렌더링 표시만 수정하며 기존 입력 중 포맷팅과 저장 정규화는 유지한다. 미결 정책 질문 없음.
