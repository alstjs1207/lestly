import { useEffect, useState } from "react";

export const AUTH_MOTION = {
  label: [420, 26],
  caret: [700, 32],
  emailFill: [300, 20],
  codeDigit: [520, 16],
  codeOpacity: [400, 28],
  codeMerge: [260, 24],
  confirmed: [220, 28],
  passwordEye: [300, 24],
  passwordBar: [260, 24],
  codeWait: 250,
  confirmedWait: 800,
  glyphStagger: 18,
  barStagger: 60,
} as const;

// Unit mass, zero initial velocity. Values may overshoot one, as a spring does.
export function springPosition(
  seconds: number,
  stiffness: number,
  damping: number,
) {
  const omega = Math.sqrt(stiffness);
  const ratio = damping / (2 * omega);
  if (Math.abs(ratio - 1) < 0.0001)
    return 1 - (1 + omega * seconds) * Math.exp(-omega * seconds);
  if (ratio < 1) {
    const frequency = omega * Math.sqrt(1 - ratio * ratio);
    return (
      1 -
      Math.exp((-damping * seconds) / 2) *
        (Math.cos(frequency * seconds) +
          (damping / (2 * frequency)) * Math.sin(frequency * seconds))
    );
  }
  const root = Math.sqrt(damping * damping - 4 * stiffness);
  const first = (-damping + root) / 2;
  const second = (-damping - root) / 2;
  return (
    1 -
    (second * Math.exp(first * seconds) - first * Math.exp(second * seconds)) /
      (second - first)
  );
}

export function springTiming(stiffness: number, damping: number) {
  for (let milliseconds = 200; milliseconds < 2400; milliseconds += 16) {
    if (
      [0, 0.05, 0.1, 0.15].every(
        (extra) =>
          Math.abs(
            1 - springPosition(milliseconds / 1000 + extra, stiffness, damping),
          ) < 0.001,
      )
    )
      return milliseconds;
  }
  return 2400;
}

export function animateSpring(
  element: Element | null,
  frame: (position: number) => Keyframe,
  spring: readonly [number, number],
  options: { duration?: number; delay?: number; id?: string } = {},
) {
  if (
    !element ||
    !element.animate ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return null;
  const duration = options.duration ?? springTiming(...spring);
  const frames = Array.from({ length: 61 }, (_, index) => ({
    ...frame(
      index === 60
        ? 1
        : springPosition(((index / 60) * duration) / 1000, ...spring),
    ),
    offset: index / 60,
  }));
  const animation = element.animate(frames, {
    duration,
    delay: options.delay ?? 0,
    easing: "linear",
    fill: "backwards",
  });
  animation.id = options.id ?? "auth-spring";
  return animation;
}

export function useAuthMotion() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setEnabled(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return enabled;
}
