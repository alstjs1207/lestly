import { ArrowRight, Check, Loader2 } from "lucide-react";
import {
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useFetcher, useNavigate } from "react-router";
import { z } from "zod";

import { AUTH_MOTION, animateSpring, useAuthMotion } from "../lib/auth-motion";

export type EmailSendResult = {
  sent?: boolean;
  success?: boolean;
  next?: string;
  email?: string;
  error?: string;
  fieldErrors?: { email?: string[] };
};
type Glyph = { id: number; char: string; added: boolean };

export function EmailSendForm({
  purpose,
  initialError,
  onSent,
}: {
  purpose: "signup" | "reset";
  initialError?: string;
  onSent?: (email: string) => void;
}) {
  const fetcher = useFetcher<EmailSendResult>();
  const navigate = useNavigate();
  const motion = useAuthMotion();
  const [email, setEmail] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [composing, setComposing] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [scroll, setScroll] = useState(0);
  const [caret, setCaret] = useState(0);
  const [glyphs, setGlyphs] = useState<Glyph[]>([]);
  const [leaving, setLeaving] = useState<
    { id: number; char: string; left: number }[]
  >([]);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLLabelElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const caretElement = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const sentMessage = useRef<HTMLSpanElement>(null);
  const glyphTrack = useRef<HTMLSpanElement>(null);
  const nextId = useRef(0);
  const shake = useRef<Animation | null>(null);
  const characterAnimations = useRef(new Set<Animation>());
  const animatedCharacters = useRef(new Set<string>());
  const glyphState = useRef<Glyph[]>([]);
  const previousFloat = useRef(false);
  const previousValid = useRef(false);
  const previousCaret = useRef(0);
  const submitted = useRef("");
  const locked = useRef(false);
  const lastResult = useRef<EmailSendResult | undefined>(undefined);
  const busy = fetcher.state !== "idle";
  const valid = z.string().email().safeParse(email).success;
  const floating = focused || Boolean(email);
  // Keep long addresses and text selection fully native instead of hiding them
  // behind a delayed run of decorative characters.
  const overlay = motion && !composing && !selecting && email.length <= 48;

  const measure = (value: string) => {
    if (!input.current) return 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return 0;
    const style = getComputedStyle(input.current);
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    context.fontKerning = "none";
    return context.measureText(value).width;
  };
  const syncCaret = () => {
    if (!input.current) return;
    setCaret(
      measure(
        input.current.value.slice(
          0,
          input.current.selectionStart ?? input.current.value.length,
        ),
      ),
    );
    setScroll(input.current.scrollLeft);
    setSelecting(input.current.selectionStart !== input.current.selectionEnd);
  };
  const updateValue = (value: string) => {
    setError("");
    setEmail(value);
    if (value.length > 48) {
      glyphState.current = [];
      setGlyphs([]);
      setLeaving([]);
      return;
    }
    const previous = glyphState.current;
    let prefix = 0;
    let suffix = 0;
    while (
      prefix < Math.min(previous.length, value.length) &&
      previous[prefix].char === value[prefix]
    )
      prefix++;
    while (
      suffix < Math.min(previous.length, value.length) - prefix &&
      previous[previous.length - 1 - suffix].char ===
        value[value.length - 1 - suffix]
    )
      suffix++;
    if (motion && !composing)
      setLeaving((existing) => [
        ...existing,
        ...previous.slice(prefix, previous.length - suffix).map((glyph, i) => ({
          ...glyph,
          left: measure(
            previous
              .slice(0, prefix + i)
              .map((g) => g.char)
              .join(""),
          ),
        })),
      ]);
    const updated = [
      ...previous.slice(0, prefix).map((g) => ({ ...g, added: false })),
      ...Array.from(value.slice(prefix, value.length - suffix), (char) => ({
        id: ++nextId.current,
        char,
        added: true,
      })),
      ...previous
        .slice(previous.length - suffix)
        .map((g) => ({ ...g, added: false })),
    ];
    glyphState.current = updated;
    setGlyphs(updated);
  };
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(syncCaret);
    return () => cancelAnimationFrame(frame);
  }, [email, focused]);
  useEffect(() => {
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) syncCaret();
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const element = input.current;
    const update = () => {
      if (document.activeElement === element) syncCaret();
    };
    element?.addEventListener("select", update);
    document.addEventListener("selectionchange", update);
    return () => {
      element?.removeEventListener("select", update);
      document.removeEventListener("selectionchange", update);
    };
  }, []);
  useEffect(() => () => shake.current?.cancel(), [motion]);
  useLayoutEffect(() => {
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    const from = previousFloat.current;
    previousFloat.current = floating;
    if (!motion || !mobile || from === floating) return;
    const start = from ? 1 : 0;
    const end = floating ? 1 : 0;
    const animation = animateSpring(
      label.current,
      (p) => ({
        transform: `translateY(calc(-50% - ${13 * (start + (end - start) * p)}px)) scale(${1 - 0.3 * (start + (end - start) * p)})`,
      }),
      AUTH_MOTION.label,
      { id: "email-label" },
    );
    return () => animation?.cancel();
  }, [floating, motion]);
  useLayoutEffect(() => {
    const from = previousValid.current;
    previousValid.current = valid;
    if (!motion || from === valid) return;
    const animation = animateSpring(
      arrow.current,
      (p) => ({
        transform: `scale(${from ? 1 - 0.18 * p : 0.82 + 0.18 * p})`,
        opacity: Math.max(
          0,
          Math.min(1, from ? 1 - 0.65 * p : 0.35 + 0.65 * p),
        ),
      }),
      AUTH_MOTION.emailFill,
      { id: "email-arrow" },
    );
    return () => animation?.cancel();
  }, [valid, motion]);
  useLayoutEffect(() => {
    const destination = caret - scroll;
    const from = previousCaret.current;
    previousCaret.current = destination;
    if (!motion) return;
    const animation = animateSpring(
      caretElement.current,
      (p) => ({
        transform: `translateX(${from + (destination - from) * p}px)`,
      }),
      AUTH_MOTION.caret,
      { id: "email-caret" },
    );
    return () => animation?.cancel();
  }, [caret, scroll, motion]);
  useLayoutEffect(() => {
    if (!motion || composing) return;
    const track = (animation: Animation, key: string) => {
      animatedCharacters.current.add(key);
      characterAnimations.current.add(animation);
      void animation.finished.then(
        () => characterAnimations.current.delete(animation),
        () => characterAnimations.current.delete(animation),
      );
    };
    glyphs
      .filter((g) => g.added)
      .forEach((glyph, index) => {
        const key = `in-${glyph.id}`;
        const element = glyphTrack.current?.querySelector(
          `[data-glyph="${glyph.id}"]`,
        );
        if (element && !animatedCharacters.current.has(key))
          track(
            element.animate(
              [
                { transform: "translateY(14px) rotateX(-55deg)", opacity: 0 },
                { transform: "none", opacity: 1 },
              ],
              {
                duration: 500,
                delay: index * AUTH_MOTION.glyphStagger,
                easing: "cubic-bezier(.2,.8,.2,1)",
                fill: "backwards",
              },
            ),
            key,
          );
      });
    for (const element of glyphTrack.current?.querySelectorAll(
      ".auth-email-leaving",
    ) ?? []) {
      const key = `out-${element.getAttribute("data-leaving")}`;
      if (!animatedCharacters.current.has(key))
        track(
          element.animate(
            [
              { transform: "none", opacity: 1 },
              { transform: "translateY(-14px)", opacity: 0 },
            ],
            { duration: 500, fill: "forwards" },
          ),
          key,
        );
    }
  }, [glyphs, leaving, motion, composing]);
  useEffect(
    () => () => {
      characterAnimations.current.forEach((a) => a.cancel());
      characterAnimations.current.clear();
      animatedCharacters.current.clear();
    },
    [motion, composing],
  );

  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), 500);
    return () => clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    if (
      fetcher.state !== "idle" ||
      !fetcher.data ||
      lastResult.current === fetcher.data
    )
      return;
    lastResult.current = fetcher.data;
    if (fetcher.data.sent || fetcher.data.success) setConfirmed(true);
    else {
      locked.current = false;
      setError(
        fetcher.data.error ||
          fetcher.data.fieldErrors?.email?.[0] ||
          "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
      input.current?.focus();
    }
  }, [fetcher.state, fetcher.data]);
  useLayoutEffect(() => {
    if (!confirmed || !motion) return;
    const animations = [
      animateSpring(
        fill.current,
        (p) => ({ transform: `scaleX(${p})` }),
        AUTH_MOTION.emailFill,
        { id: "email-confirm-fill" },
      ),
      animateSpring(
        sentMessage.current,
        (p) => ({
          opacity: Math.max(0, Math.min(1, p)),
          transform: `translateY(${6 * (1 - p)}px)`,
        }),
        AUTH_MOTION.confirmed,
        { id: "email-confirm-message" },
      ),
    ];
    return () => animations.forEach((a) => a?.cancel());
  }, [confirmed, motion]);
  useEffect(() => {
    if (!confirmed) return;
    const timer = setTimeout(() => {
      if (purpose === "signup" && fetcher.data?.next)
        navigate(fetcher.data.next);
      else onSent?.(submitted.current);
    }, AUTH_MOTION.confirmedWait);
    return () => clearTimeout(timer);
  }, [confirmed, purpose, fetcher.data, navigate, onSent]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || confirmed || locked.current || composing) return;
    if (!valid) {
      setError("이메일 형식을 확인해 주세요");
      input.current?.focus();
      shake.current?.cancel();
      if (motion)
        shake.current =
          box.current?.animate(
            [
              { transform: "none" },
              { transform: "translateX(-8px)", offset: 0.12 },
              { transform: "translateX(8px)", offset: 0.28 },
              { transform: "translateX(-5px)", offset: 0.45 },
              { transform: "translateX(5px)", offset: 0.6 },
              { transform: "none" },
            ],
            { duration: 400 },
          ) ?? null;
      return;
    }
    locked.current = true;
    submitted.current = email;
    setError("");
    fetcher.submit({ email }, { method: "post" });
  };
  return (
    <fetcher.Form
      className="auth-email-form"
      method="post"
      noValidate
      onSubmit={submit}
    >
      <div
        className={`auth-email ${email ? "has-value" : ""} ${floating ? "floating" : ""}`}
        data-state={
          confirmed ? "confirmed" : busy ? "sending" : error ? "error" : "input"
        }
        data-overlay={overlay}
      >
        <label ref={label} className="auth-email-label" htmlFor="email">
          이메일
        </label>
        <div ref={box} className={`auth-email-box ${error ? "invalid" : ""}`}>
          <input
            ref={input}
            id="email"
            name="email"
            type="text"
            inputMode="email"
            enterKeyHint="send"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            required
            value={email}
            readOnly={busy || confirmed}
            onChange={(e) => updateValue(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSelect={syncCaret}
            onScroll={syncCaret}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(e) => {
              setComposing(false);
              updateValue(e.currentTarget.value);
            }}
            aria-describedby="email-help"
            aria-invalid={Boolean(error)}
          />
          {overlay && (
            <span className="auth-email-visual" aria-hidden="true">
              <span
                ref={glyphTrack}
                className={`auth-email-glyphs ${confirmed ? "sent" : ""}`}
                style={{ transform: `translateX(${-scroll}px)` }}
              >
                {glyphs.map((g) => (
                  <span
                    className="auth-email-glyph"
                    data-glyph={g.id}
                    key={g.id}
                  >
                    {g.char}
                  </span>
                ))}
                {leaving.map((g) => (
                  <span
                    className="auth-email-leaving"
                    data-leaving={g.id}
                    key={`leaving-${g.id}`}
                    style={{ left: g.left }}
                  >
                    {g.char}
                  </span>
                ))}
              </span>
              {focused && !confirmed && (
                <span
                  ref={caretElement}
                  className="auth-email-caret"
                  style={{ transform: `translateX(${caret - scroll}px)` }}
                />
              )}
            </span>
          )}
          {!confirmed && (
            <button
              ref={arrow}
              data-valid={valid}
              type="submit"
              aria-label={
                purpose === "signup" ? "인증 코드 받기" : "재설정 링크 보내기"
              }
              disabled={!email || busy}
            >
              {busy ? (
                <Loader2 className="auth-spin" size={18} />
              ) : (
                <ArrowRight size={20} />
              )}
            </button>
          )}
          {confirmed && (
            <>
              <span
                ref={fill}
                className="auth-email-success-fill"
                aria-hidden="true"
              />
              <span
                ref={sentMessage}
                className="auth-email-success"
                role="status"
              >
                <Check size={20} />
                {purpose === "signup" ? "코드를 보냈어요" : "메일을 보냈어요"}
              </span>
            </>
          )}
        </div>
        <div
          className="auth-help"
          id="email-help"
          role={error ? "alert" : "status"}
        >
          {error ||
            (confirmed
              ? ""
              : busy
                ? "메일을 보내고 있어요"
                : valid
                  ? `형식이 맞아요 · → 또는 Enter로 ${purpose === "signup" ? "코드를 받아요" : "재설정 링크를 보내요"}`
                  : `${purpose === "signup" ? "가입할" : "가입한"} 이메일 주소를 입력해 주세요`)}
        </div>
      </div>
    </fetcher.Form>
  );
}
