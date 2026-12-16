import "./auth-flow.css";
import "./concept-login.css";

import { OTPInputContext } from "input-otp";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CircleX,
  Link2Off,
  Loader2,
  LockKeyhole,
  Mail,
} from "lucide-react";
import {
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, useFetcher, useNavigate, useNavigation } from "react-router";

import { InputOTP, InputOTPGroup } from "~/core/components/ui/input-otp";

import { type VerificationResult, passwordStrength } from "../lib/auth-flow";
import { AUTH_MOTION, animateSpring, useAuthMotion } from "../lib/auth-motion";
import { LoginBrand, LoginMessageHeader } from "./login-brand";
import { KakaoLoginMark } from "./logos/kakao";

const signupSteps = ["이메일", "인증 코드", "프로필", "업체 정보"];
const resetSteps = ["이메일", "메일 확인", "새 비밀번호"];

export function AuthShell({
  step,
  reset,
  title,
  description,
  aside,
  children,
  centered,
  back,
}: {
  step: number;
  reset?: boolean;
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  centered?: boolean;
  back?: string;
}) {
  const steps = reset ? resetSteps : signupSteps;
  return (
    <main
      data-step={step}
      className={`concept-login auth-flow ${reset ? "auth-reset" : ""} ${centered ? "auth-centered" : ""}`}
    >
      <header className="auth-top">
        <Link to="/login" className="login-word">
          <img src="/favicon.svg" alt="" />
          Lestly
        </Link>
        <ol
          className="auth-steps"
          aria-label={reset ? "비밀번호 찾기 단계" : "회원가입 단계"}
        >
          {steps.map((label, i) => (
            <li
              key={label}
              className={
                i + 1 === step ? "current" : i + 1 < step ? "done" : ""
              }
              aria-current={i + 1 === step ? "step" : undefined}
            >
              <i>
                {i + 1 < step ? <Check size={14} aria-label="완료" /> : i + 1}
              </i>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <div className="auth-login-link">
          {!reset && <span>이미 계정이 있나요? </span>}
          <Link to="/login">{reset ? "로그인으로 돌아가기" : "로그인"}</Link>
        </div>
      </header>
      <div className="auth-mobile-top">
        <Link to={back ?? "/login"}>
          <ArrowLeft size={16} />
          {reset && step === 3 ? (
            <span className="sr-only">로그인으로 돌아가기</span>
          ) : back ? (
            "이전"
          ) : (
            "로그인"
          )}
        </Link>
        <b className="auth-mobile-count">
          {Math.min(step, steps.length)}/{steps.length}
        </b>
        <span className="auth-mobile-progress">
          {steps.map((label, i) => (
            <i className={i < step ? "on" : ""} key={label} />
          ))}
        </span>
      </div>
      <div className="auth-main">
        {!centered && (
          <div className="auth-lead">
            <div className="auth-eyebrow">
              {reset
                ? "비밀번호 찾기"
                : `관리자 회원가입 · ${step === 4 ? "마지막 단계" : `${step}/4`}`}
            </div>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
            {aside && <div className="auth-aside">{aside}</div>}
          </div>
        )}
        {centered ? (
          <div className="auth-done">
            {children}
            <h1>{title}</h1>
            {description && <p>{description}</p>}
            {aside}
          </div>
        ) : (
          <section className="auth-card" aria-label={`${steps[step - 1]} 입력`}>
            {children}
          </section>
        )}
      </div>
    </main>
  );
}

export function AuthError({ children }: { children?: ReactNode }) {
  return children ? (
    <div className="auth-error" role="alert">
      {children}
    </div>
  ) : null;
}

export function AuthSubmit({
  children,
  disabled,
}: {
  children: ReactNode;
  disabled?: boolean;
}) {
  const pending = useNavigation().state !== "idle";
  return (
    <button
      className="auth-submit"
      type="submit"
      disabled={disabled || pending}
    >
      {pending ? (
        <>
          <Loader2 className="auth-spin" size={18} />
          처리하고 있어요
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function PasswordField({
  name,
  label,
  value,
  onChange,
  compare,
  error,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  compare?: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  const motion = useAuthMotion();
  const confirmation = compare !== undefined;
  const match = confirmation && Boolean(value) && compare === value;
  const score = confirmation ? (value ? 4 : 0) : passwordStrength(value);
  const status = confirmation
    ? match
      ? "일치해요"
      : value
        ? "비밀번호가 일치하지 않습니다"
        : "위 비밀번호를 다시 입력해 주세요"
    : value.length > 0 && value.length < 8
      ? "너무 짧아요"
      : ["8자 이상 입력해 주세요", "약함", "보통", "좋음", "강함"][score];
  const pupil = useRef<SVGCircleElement>(null);
  const slash = useRef<SVGPathElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const previousVisible = useRef(false);
  const previousScore = useRef(0);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      if (!desktop.matches) setVisible(false);
    };
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    const from = previousVisible.current;
    previousVisible.current = visible;
    if (!motion || from === visible) return;
    const animations = [
      animateSpring(
        pupil.current,
        (p) => ({ transform: `scale(${from ? 1 - 0.5 * p : 0.5 + 0.5 * p})` }),
        AUTH_MOTION.passwordEye,
        { id: "password-pupil" },
      ),
      animateSpring(
        slash.current,
        (p) => ({ strokeDashoffset: `${from ? 23 * (1 - p) : 23 * p}` }),
        AUTH_MOTION.passwordEye,
        { id: "password-slash" },
      ),
    ];
    return () => animations.forEach((a) => a?.cancel());
  }, [visible, motion]);
  useLayoutEffect(() => {
    const from = previousScore.current;
    previousScore.current = score;
    if (!motion) return;
    const animations = Array.from(
      bars.current?.querySelectorAll("i > span") ?? [],
    ).map((el, index) => {
      const before = index < from ? 1 : 0;
      const after = index < score ? 1 : 0;
      if (before === after) return null;
      return animateSpring(
        el,
        (p) => ({
          transform: `scaleX(${Math.max(0, before + (after - before) * p)})`,
        }),
        AUTH_MOTION.passwordBar,
        { delay: index * AUTH_MOTION.barStagger, id: `password-bar-${index}` },
      );
    });
    return () => animations.forEach((a) => a?.cancel());
  }, [score, motion]);
  return (
    <div className="auth-field auth-password">
      <label htmlFor={name}>{label}</label>
      <div
        className={`auth-password-box ${error || (confirmation && value && !match) ? "invalid" : ""}`}
      >
        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
          aria-invalid={Boolean(error || (confirmation && value && !match))}
          aria-describedby={`${name}-hint`}
        />
        <button
          className={`auth-eye ${visible ? "open" : ""}`}
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={`${label} ${visible ? "숨기기" : "보기"}`}
          aria-pressed={visible}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle ref={pupil} className="pupil" cx="12" cy="12" r="3" />
            <path ref={slash} className="slash" d="M4 20 20 4" />
          </svg>
        </button>
      </div>
      <div
        ref={bars}
        className={`auth-password-bars strength-${confirmation ? (match ? 4 : 1) : score}`}
        aria-hidden="true"
      >
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < score ? "on" : ""}>
            <span />
          </i>
        ))}
      </div>
      <div
        id={`${name}-hint`}
        className="auth-password-hint"
        aria-live="polite"
      >
        <div className="auth-password-web-hint">
          <b key={status}>{status}</b>
          <span>
            {confirmation
              ? match
                ? "위 비밀번호와 같아요"
                : value
                  ? "위 비밀번호와 다시 맞춰 주세요"
                  : ""
              : "8자 이상이면 쓸 수 있어요 · 숫자·기호를 섞으면 더 안전해요"}
          </span>
        </div>
        <span
          className={`auth-password-mobile-hint ${value && (confirmation ? match : value.length >= 8) ? "ok" : ""}`}
        >
          {value && (
            <>
              {(confirmation ? match : value.length >= 8) && (
                <Check size={13} />
              )}
              {confirmation
                ? match
                  ? "일치해요"
                  : "비밀번호가 일치하지 않아요"
                : value.length >= 8
                  ? "8자 이상"
                  : "8자 이상 입력해 주세요"}
            </>
          )}
        </span>
      </div>
      <AuthError>{error}</AuthError>
    </div>
  );
}

function AnimatedCodeSlot({ index }: { index: number }) {
  const { slots } = useContext(OTPInputContext);
  const slot = slots[index];
  const digit = useRef<HTMLSpanElement>(null);
  const motion = useAuthMotion();
  useLayoutEffect(() => {
    if (!motion || !slot.char) return;
    const animations = [
      animateSpring(
        digit.current,
        (p) => ({ transform: `translateY(${-14 * (1 - p)}px)` }),
        AUTH_MOTION.codeDigit,
        { id: `code-digit-${index}` },
      ),
      animateSpring(
        digit.current,
        (p) => ({ opacity: Math.max(0, Math.min(1, p)) }),
        AUTH_MOTION.codeOpacity,
        { id: `code-opacity-${index}` },
      ),
    ];
    return () => animations.forEach((a) => a?.cancel());
  }, [slot.char, motion, index]);
  return (
    <div data-slot="input-otp-slot" data-active={slot.isActive}>
      <span className="auth-code-face" aria-hidden="true" />
      <span ref={digit} className="auth-code-digit">
        {slot.char}
      </span>
      {slot.hasFakeCaret && <i className="auth-code-caret" />}
    </div>
  );
}

export function CodeVerification({
  email,
  action,
  initiallySent = true,
}: {
  email: string;
  action?: string;
  initiallySent?: boolean;
}) {
  const verify = useFetcher<VerificationResult>();
  const resend = useFetcher<VerificationResult>();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(initiallySent);
  const [remaining, setRemaining] = useState(initiallySent ? 60 : 0);
  const [deadline, setDeadline] = useState(() =>
    initiallySent ? Date.now() + 60_000 : 0,
  );
  const [error, setError] = useState("");
  const [state, setState] = useState<
    "input" | "queued" | "checking" | "verified" | "error"
  >("input");
  const motion = useAuthMotion();
  const input = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const queued = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previousState = useRef(state);
  const lastShape = useRef({ gap: 0, padding: 40, radius: 0, opacity: 0 });
  const lastVerify = useRef<VerificationResult | undefined>(undefined);
  const lastResend = useRef<VerificationResult | undefined>(undefined);
  const navigate = useNavigate();
  const busy =
    verify.state !== "idle" ||
    resend.state !== "idle" ||
    ["queued", "checking", "verified"].includes(state);
  useEffect(() => {
    if (sent) input.current?.focus();
  }, [sent]);
  useLayoutEffect(() => {
    if (state === "error") input.current?.focus();
  }, [state]);
  useEffect(() => () => clearTimeout(queued.current), []);
  useEffect(() => {
    const update = () =>
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    update();
    if (!deadline) return;
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [deadline]);
  useEffect(() => {
    if (
      verify.state !== "idle" ||
      !verify.data ||
      lastVerify.current === verify.data
    )
      return;
    lastVerify.current = verify.data;
    if (group.current) {
      const css = getComputedStyle(group.current);
      const cell = group.current.children[1];
      const face = cell?.querySelector(".auth-code-face");
      lastShape.current = {
        gap: parseFloat(css.columnGap),
        padding: parseFloat(css.paddingRight),
        radius: cell
          ? parseFloat(getComputedStyle(cell).borderTopLeftRadius)
          : 0,
        opacity: face ? Number(getComputedStyle(face).opacity) : 0,
      };
    }
    if (verify.data.verified && verify.data.next) setState("verified");
    else {
      locked.current = false;
      setState("error");
      setCode("");
      setError(verify.data.error || "확인하지 못했어요. 다시 입력해 주세요.");
      input.current?.focus();
    }
  }, [verify.state, verify.data]);
  useEffect(() => {
    if (state !== "verified" || !verify.data?.next) return;
    const timer = setTimeout(
      () => navigate(verify.data!.next!),
      AUTH_MOTION.confirmedWait,
    );
    return () => clearTimeout(timer);
  }, [state, verify.data, navigate]);
  useEffect(() => {
    if (
      resend.state !== "idle" ||
      !resend.data ||
      lastResend.current === resend.data
    )
      return;
    lastResend.current = resend.data;
    if (resend.data.sent) {
      setSent(true);
      setCode("");
      setError("");
      setState("input");
      setRemaining(60);
      setDeadline(Date.now() + 60_000);
      input.current?.focus();
    } else
      setError(
        resend.data.error ||
          "코드를 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    locked.current = false;
  }, [resend.state, resend.data]);
  useLayoutEffect(() => {
    const previous = previousState.current;
    previousState.current = state;
    if (!motion) return;
    const animations: (Animation | null)[] = [];
    const gap = group.current
      ? parseFloat(
          getComputedStyle(group.current).getPropertyValue("--auth-code-gap"),
        ) || 6
      : 6;
    if (state === "checking" || state === "verified" || state === "error") {
      const closing = state !== "error";
      const start =
        state === "checking"
          ? { gap, padding: 0, radius: 14, opacity: 1 }
          : lastShape.current;
      const endGap = closing ? 0 : gap;
      const glyphWidth =
        group.current
          ?.querySelector(".auth-code-digit")
          ?.getBoundingClientRect().width || 12;
      const endPadding =
        closing && group.current
          ? Math.max(
              30,
              (group.current.clientWidth - 8 * (glyphWidth + 14)) / 2,
            )
          : 0;
      animations.push(
        animateSpring(
          group.current,
          (p) => ({
            gap: `${Math.max(0, start.gap + (endGap - start.gap) * p)}px`,
            paddingRight: `${Math.max(0, start.padding + (endPadding - start.padding) * p)}px`,
            paddingLeft: `${Math.max(0, start.padding + (endPadding - start.padding) * p)}px`,
          }),
          AUTH_MOTION.codeMerge,
          { id: closing ? "code-merge" : "code-split" },
        ),
      );
      for (const [index, cell] of Array.from(
        group.current?.children ?? [],
      ).entries()) {
        animations.push(
          animateSpring(
            cell,
            (p) => {
              const r = Math.max(
                0,
                start.radius + ((closing ? 0 : 14) - start.radius) * p,
              );
              return {
                borderTopLeftRadius: `${index === 0 ? 14 : r}px`,
                borderBottomLeftRadius: `${index === 0 ? 14 : r}px`,
                borderTopRightRadius: `${index === 7 ? 14 : r}px`,
                borderBottomRightRadius: `${index === 7 ? 14 : r}px`,
              };
            },
            AUTH_MOTION.codeMerge,
            { id: `code-corner-${index}` },
          ),
        );
        animations.push(
          animateSpring(
            cell.querySelector(".auth-code-face"),
            (p) => ({
              opacity: Math.max(
                0,
                Math.min(
                  1,
                  start.opacity + ((closing ? 0 : 1) - start.opacity) * p,
                ),
              ),
            }),
            AUTH_MOTION.codeMerge,
            { id: `code-face-${index}` },
          ),
        );
      }
    }
    if (state === "verified")
      animations.push(
        animateSpring(
          result.current,
          (p) => ({
            opacity: Math.max(0, Math.min(1, p)),
            transform: `translateY(${6 * (1 - p)}px)`,
          }),
          AUTH_MOTION.confirmed,
          { id: "code-confirmed" },
        ),
      );
    if (state === "error" && previous !== "error")
      animations.push(
        wrap.current?.animate(
          [0, -8, 8, -8, 8, -8, 8, 0].map((x, index) => ({
            transform: `translateX(${x}px)`,
            offset: index / 7,
          })),
          { duration: 400, easing: "ease-out" },
        ) ?? null,
      );
    return () => animations.forEach((a) => a?.cancel());
  }, [state, motion]);
  const send = () => {
    if (busy || locked.current || remaining) return;
    locked.current = true;
    setError("");
    resend.submit({ intent: "resend", email }, { method: "post", action });
  };
  const submitCode = (value: string) => {
    if (busy || locked.current || !/^\d{8}$/.test(value)) return;
    locked.current = true;
    setError("");
    setState("queued");
    queued.current = setTimeout(() => {
      setState("checking");
      verify.submit(
        { intent: "verify", email, token: value },
        { method: "post", action },
      );
    }, AUTH_MOTION.codeWait);
  };
  const login = !initiallySent;
  return (
    <div className="auth-verification" data-state={state} data-login={login}>
      {login && (
        <div className="auth-verification-heading">
          {!sent && (
            <span className="auth-badge">
              <Mail size={26} />
            </span>
          )}
          <h2>
            {sent ? (
              <>
                메일로 받은
                <br />
                코드를 입력해요
              </>
            ) : (
              "이메일 인증 필요"
            )}
          </h2>
          <p>
            <b className="auth-address">{email}</b>
            {sent
              ? " 로 보냈어요"
              : " 계정은 아직 이메일 인증 전이에요. 로그인하기 전에 이메일을 인증해주세요."}
          </p>
        </div>
      )}
      {!sent ? (
        <>
          <p className="auth-help">메일로 8자리 코드를 보내 드려요.</p>
          <button
            className="auth-submit"
            type="button"
            onClick={send}
            disabled={busy}
          >
            {resend.state !== "idle" ? "보내고 있어요" : "인증 코드 받기"}
          </button>
        </>
      ) : (
        <>
          <div ref={wrap} className="auth-code-wrap">
            <InputOTP
              ref={input}
              maxLength={8}
              pattern="[0-9]*"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="8자리 인증 코드"
              aria-describedby="code-status"
              aria-invalid={state === "error"}
              value={code}
              onChange={(v) => {
                setCode(v);
                if (state === "error") setState("input");
              }}
              onComplete={submitCode}
              disabled={busy}
              containerClassName="auth-otp-container"
            >
              <InputOTPGroup
                ref={group}
                className="auth-otp"
                aria-hidden="true"
              >
                {Array.from({ length: 8 }, (_, index) => (
                  <AnimatedCodeSlot index={index} key={index} />
                ))}
              </InputOTPGroup>
            </InputOTP>
            {state === "checking" && (
              <Loader2
                className="auth-spin auth-code-spinner"
                aria-hidden="true"
                size={16}
              />
            )}
            {state === "verified" && (
              <div
                ref={result}
                className="auth-code-result verified"
                role="status"
              >
                <CheckCheck size={24} />
                확인됐어요
              </div>
            )}
          </div>
          {state === "checking" ? (
            <p className="auth-help" id="code-status" role="status">
              확인하고 있어요…
            </p>
          ) : state === "verified" ? (
            <p className="auth-help" id="code-status" role="status">
              {verify.data?.next === "/admin/signup/profile"
                ? "잠시 후 프로필 설정으로 넘어가요"
                : verify.data?.next === "/admin"
                  ? "관리자 홈으로 이동하고 있어요…"
                  : verify.data?.next?.startsWith("/dashboard")
                    ? "홈으로 이동하고 있어요…"
                    : "이동하고 있어요…"}
            </p>
          ) : (
            <>
              <div className="auth-resend">
                <span>메일이 안 왔나요?</span>
                <button
                  type="button"
                  disabled={busy || remaining > 0}
                  onClick={send}
                >
                  {resend.state !== "idle" ? (
                    "보내고 있어요"
                  ) : (
                    <>
                      <span className="auth-resend-web">인증 코드 재발송</span>
                      <span className="auth-resend-mobile">코드 다시 받기</span>
                    </>
                  )}
                  {remaining > 0 && (
                    <span>
                      {" "}
                      {Math.floor(remaining / 60)}:
                      {String(remaining % 60).padStart(2, "0")}
                    </span>
                  )}
                </button>
              </div>
              <p className="auth-help" id="code-status" aria-live="polite">
                {resend.state === "idle" && resend.data?.sent
                  ? "새 코드를 보냈어요. "
                  : ""}
                8칸을 다 채우면 바로 확인해요 · 스팸 메일함도 확인해 주세요
              </p>
            </>
          )}
        </>
      )}
      <AuthError>
        {error && !sent ? (
          <>
            <b>메일을 보내지 못했어요</b>
            <span>{error}</span>
          </>
        ) : (
          error
        )}
      </AuthError>
    </div>
  );
}

export function KakaoHint() {
  return (
    <div className="auth-kakao-hint">
      <span>
        <KakaoLoginMark />
      </span>
      <div>
        <b>카카오로 로그인했나요?</b>
        <small>비밀번호 없이 카카오로 들어오면 돼요</small>
      </div>
    </div>
  );
}

export function AuthFailure({
  title,
  message,
  hint,
  invite,
  retry,
  blocked,
  retryKakao,
}: {
  title: string;
  message: string;
  hint: string;
  invite?: boolean;
  retry?: boolean;
  blocked?: boolean;
  retryKakao?: boolean;
}) {
  return (
    <main className="concept-login login-page auth-failure">
      <LoginBrand />
      <section className="auth-failure-panel">
        <div className="auth-failure-inner">
          <LoginMessageHeader
            organization="Lestly"
            subtitle={invite ? "수업 초대" : "로그인"}
          />
          <div className="auth-failure-copy">
            <span className="auth-badge auth-badge-error">
              {invite ? (
                <Link2Off size={28} />
              ) : blocked ? (
                <LockKeyhole size={28} />
              ) : (
                <CircleX size={28} />
              )}
            </span>
            <h1>{title}</h1>
            <p>{message}</p>
          </div>
          <div className="auth-failure-hint">{hint}</div>
          {retryKakao && (
            <Link
              className="auth-failure-kakao"
              to="/auth/social/start/kakao"
              reloadDocument
            >
              <KakaoLoginMark />
              카카오로 다시 시도
            </Link>
          )}
          {retry ? (
            <Link className="auth-submit" to="/login">
              로그인으로 돌아가기
            </Link>
          ) : (
            <p className="auth-help">
              이미 연결한 계정이 있나요? <Link to="/login">로그인</Link>
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
