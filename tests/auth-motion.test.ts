import assert from "node:assert/strict";
import test from "node:test";

import {
  springPosition,
  springTiming,
} from "../app/features/auth/lib/auth-motion.ts";

test("spring starts at rest and converges to the target without a terminal jump", () => {
  for (const [stiffness, damping] of [
    [420, 26],
    [700, 32],
    [300, 20],
    [520, 16],
    [400, 28],
    [260, 24],
    [220, 28],
    [300, 24],
  ]) {
    assert(Math.abs(springPosition(0, stiffness, damping)) < 1e-12);
    assert(
      Math.abs(springPosition(0.000001, stiffness, damping) / 0.000001) < 0.001,
    );
    const duration = springTiming(stiffness, damping);
    for (const extra of [0, 50, 100, 150])
      assert(
        Math.abs(
          springPosition((duration + extra) / 1000, stiffness, damping) - 1,
        ) < 0.001,
      );
  }
});

test("underdamped spring overshoots while critical and overdamped responses stay bounded", () => {
  const times = Array.from({ length: 101 }, (_, i) => i / 50);
  assert(times.some((t) => springPosition(t, 300, 20) > 1));
  for (const damping of [20, 30]) {
    const values = times.map((t) => springPosition(t, 100, damping));
    assert(values.every((v) => v >= 0 && v <= 1));
    assert(values.slice(1).every((v, i) => v >= values[i]));
  }
  assert(
    Math.abs(springPosition(0.2, 144, 24) - (1 - 3.4 * Math.exp(-2.4))) < 1e-12,
  );
});
