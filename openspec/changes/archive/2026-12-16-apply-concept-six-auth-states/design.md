# Design

## Context

도안 `.doan/canvases/lestly-concept-6-{blend,blend-dark,web}.html`의 m-auth, auth-web, m-login-errors, login-errors, invite-web을 기준으로 한다. 첨부 문서는 없다. 원본 `/Users/msyu/study/lestly`에서 작업하고 시작 시 존재한 도안 3개와 concept-login.css 변경을 보존한다.

## Goals / Non-Goals

인증 화면 공통 컴포넌트와 토큰을 재사용해 모바일·웹 상태를 일치시킨다. DB 스키마·기존 회원가입 권한 흐름은 바꾸지 않는다. preview 배포·푸시는 하지 않는다.

## Decisions

- 전체 화면 AuthShell, 이메일 화살표 입력, PasswordField, CodeVerification 컴포넌트를 공통으로 사용한다. 새 외부 UI 의존성 대신 기존 InputOTP를 사용한다.
- 코드 확인은 fetcher로 처리해 실패·성공 상태를 표시하고 서버가 반환한 내부 목적지로 이동한다. 서버의 역할·계정 상태 검증과 쿠키 전달을 보존한다. 재발송과 확인의 입력 스키마를 구분해 빈 코드로도 재발송한다.
- 대기시간은 서버의 성공 응답 이후부터 60초다. 클라이언트 대기시간은 사용자 안내이며 실제 발송 제한은 인증 제공자가 계속 적용한다. 실패 응답은 재시도를 허용한다.
- login action의 intent로 resend/verify를 구분한다. 성공한 OTP는 getAuthUser와 isAdmin 및 기존 안전 경로 검증을 거쳐 목적지를 결정한다. 일반 비밀번호 오류에서는 계정 상태를 추측하거나 OTP를 발송하지 않는다.
- root의 시스템 테마 적용 경로를 가입과 비밀번호 재설정·카카오 완료 화면까지 확장한다. 일반 관리자·학생 앱 테마 정책을 유지한다.

## Risks / Trade-offs

- 외부 메일·카카오 응답은 격리 fixture 검증이 실제 전달을 증명하지 않는다. 실제 계정 생성이나 메일 발송 없이 액션 계약·브라우저 상태·기존 회귀를 검증한다.
- 도안의 10분 문구는 서비스에 설정된 코드 유효시간 확인이 필요한 내용이다. 서버가 결정하는 만료를 검증하며 검증되지 않은 시간 제한을 새로 강제하지 않는다.
- 자바스크립트 자동 확인의 중복 제출을 ref와 busy 상태로 막고 실패 후 값을 지워 같은 코드 재입력이 가능하게 한다.

## Migration Plan

로컬 구현·검증과 명세 archive만 수행한다. DB 변경과 배포는 없다.
