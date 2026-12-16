import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  isolateBackgroundPush,
  startAuthFixture,
} from "./helpers/auth-browser-fixture.mjs";

const fixture = await startAuthFixture();
let browser;
try {
  const safari = process.env.PLAYWRIGHT_BROWSER === "webkit";
  browser = safari
    ? await webkit.launch()
    : await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  await isolateBackgroundPush(page);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === fixture.base
      ? route.continue()
      : route.abort(),
  );
  await page.goto(fixture.base + "/login", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => window.__reactRouterDataRouter?.state.initialized,
  );

  async function resize(width, height) {
    await page.setViewportSize({ width, height });
    // Allow ResizeObserver, React's update and the following layout to settle.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
        ),
    );
  }
  async function measure() {
    return page.evaluate(() => {
      const grid = document.querySelector(".login-grid");
      const columns = [...grid.querySelectorAll(".login-column")];
      const cards = [...grid.querySelectorAll(".login-sample-card")];
      const tracks = columns.map((col) => col.querySelector(".login-track"));
      return {
        columns: columns.length,
        rows: columns[0].querySelector(".login-card-group").children.length,
        dimensions: cards.map((card) => {
          const css = getComputedStyle(card);
          const box = card.getBoundingClientRect();
          return {
            width: parseFloat(css.width),
            height: parseFloat(css.height),
            boxWidth: box.width,
            boxHeight: box.height,
            overflow:
              card.scrollWidth > card.clientWidth ||
              card.scrollHeight > card.clientHeight,
          };
        }),
        speeds: tracks.map((track) => {
          const css = getComputedStyle(track);
          return (
            track.firstElementChild.offsetHeight /
            parseFloat(css.animationDuration)
          );
        }),
        directions: tracks.map(
          (track) => getComputedStyle(track).animationDirection,
        ),
        decorative: grid.closest("[aria-hidden=true]") !== null,
        focusable: grid.querySelectorAll("a,button,input,[tabindex]").length,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
  }
  // Check actual rendered coverage at several animation phases, including the
  // seam. Invert the DOM transform to map viewport corners into the grid.
  async function checkCoverage() {
    const result = await page.evaluate(() => {
      const viewport = document.querySelector(".login-columns");
      const grid = document.querySelector(".login-grid");
      const css = getComputedStyle(grid);
      const [ox, oy] = css.transformOrigin.split(" ").map(parseFloat);
      const matrix = new DOMMatrix()
        .translate(grid.offsetLeft + ox, grid.offsetTop + oy)
        .multiply(new DOMMatrix(css.transform))
        .translate(-ox, -oy)
        .inverse();
      const points = [0, viewport.clientWidth].flatMap((x) =>
        [0, viewport.clientHeight].map((y) =>
          new DOMPoint(x, y).matrixTransform(matrix),
        ),
      );
      const tracks = [...grid.querySelectorAll(".login-track")];
      let covered = points.every(
        (point) => point.x >= -1 && point.x <= grid.offsetWidth + 1,
      );
      let identical = true;
      for (const track of tracks) {
        const [first, second] = track.children;
        identical &&=
          first.innerHTML === second.innerHTML &&
          first.offsetHeight === second.offsetHeight &&
          Math.abs(second.offsetTop - first.offsetTop - first.offsetHeight) <=
            1;
        const animation = track.getAnimations()[0];
        animation.pause();
        const duration = animation.effect.getTiming().duration;
        for (const phase of [0, 0.25, 0.5, 0.75, 0.999999, 1.000001]) {
          animation.currentTime = duration * phase;
          const transform = new DOMMatrix(getComputedStyle(track).transform);
          const top = track.offsetTop + transform.m42;
          covered &&= points.every(
            (point) =>
              point.y >= top - 1 && point.y <= top + track.offsetHeight + 1,
          );
        }
        // A cycle travels exactly one group. Card spacing is unchanged at its seam.
        animation.currentTime = duration * 0.000001;
        const start = new DOMMatrix(getComputedStyle(track).transform).m42;
        animation.currentTime = duration * 0.999999;
        const end = new DOMMatrix(getComputedStyle(track).transform).m42;
        identical &&=
          Math.abs(Math.abs(end - start) - first.offsetHeight) < 0.1;
      }
      return { covered, identical };
    });
    assert.deepEqual(result, { covered: true, identical: true });
  }

  let cases = 0;
  let reference;
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
    await page.waitForFunction(
      (dark) => document.documentElement.classList.contains("dark") === dark,
      colorScheme === "dark",
    );
    const sizes = [
      [1024, 800],
      [1440, 900],
      [1920, 900],
      [2560, 900],
      [3440, 900],
      [3840, 2160],
      [1440, 1800],
      [1024, 2400],
      [5120, 1440],
      [1440, 900],
    ];
    let narrow;
    for (const [width, height] of sizes) {
      await resize(width, height);
      const sample = await measure();
      reference ??= sample.dimensions[0];
      for (const card of sample.dimensions) {
        assert.equal(card.width, 160);
        assert.equal(card.height, 156);
        assert.ok(Math.abs(card.boxWidth - reference.boxWidth) < 0.1);
        assert.ok(Math.abs(card.boxHeight - reference.boxHeight) < 0.1);
        assert.equal(card.overflow, false);
      }
      assert.equal(sample.overflow, false);
      assert.equal(sample.decorative, true);
      assert.equal(sample.focusable, 0);
      sample.speeds.forEach((speed, index) =>
        assert.ok(
          Math.abs(
            speed - [672 / 26, 672 / 32, 672 / 22, 672 / 30][index % 4],
          ) < 0.01,
        ),
      );
      sample.directions.forEach((direction, index) =>
        assert.equal(direction, index % 2 ? "reverse" : "normal"),
      );
      if (width === 1440 && height === 900) narrow = sample;
      if (width === 3440) assert.ok(sample.columns > narrow.columns);
      if (width === 1440 && height === 1800)
        assert.ok(sample.rows > narrow.rows);
      await checkCoverage();
      console.log(
        `${colorScheme} ${width}×${height}: ${sample.columns} columns × ${sample.rows} rows/group`,
      );
      if (process.env.CAPTURE && width === 1440 && height === 900) {
        await page.screenshot({
          animations: "disabled",
          path: join(
            tmpdir(),
            `lestly-login-background-${colorScheme}-${safari ? "webkit" : "chrome"}.png`,
          ),
        });
      }
      cases++;
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await page
        .locator(".login-track")
        .first()
        .evaluate((track) => getComputedStyle(track).animationName),
      "none",
    );
    await resize(390, 844);
    assert.equal(await page.locator(".login-brand").isVisible(), false);
    assert.equal((await measure()).columns, 4);
    await resize(2560, 1440);
    assert.equal(await page.locator(".login-brand").isVisible(), true);
    assert.ok((await measure()).columns > 4);
    assert.equal(
      await page
        .locator(".login-track")
        .first()
        .evaluate((track) => getComputedStyle(track).animationName),
      "none",
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    `Login background: ${cases} viewport/theme cases, resize, coverage, seamless loops, speed, reduced motion and mobile passed (${safari ? "WebKit" : "Chrome"}).`,
  );
} finally {
  await browser?.close();
  await fixture.close();
}
