import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import ts from "typescript";

import * as noticeHeaders from "../../app/features/admin/lib/admin-notice.server.ts";
import * as scheduleFormat from "../../app/features/admin/components/schedule-move-format.ts";

// These helpers format text and response cookies without contacting a service.
const localHelpers: Record<string, unknown> = {
  "../../lib/admin-notice.server": noticeHeaders,
  "../../components/schedule-move-format": scheduleFormat,
};

/** Run the real handler source with explicit dependencies and no runtime network access. */
export function loadMockedModule<T>(
  sourceUrl: URL,
  dependencies: Record<string, unknown>,
  globals: Record<string, unknown> = {},
): T {
  const { outputText } = ts.transpileModule(readFileSync(sourceUrl, "utf8"), {
    fileName: sourceUrl.pathname,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const module = { exports: {} };
  // Route metadata uses Vite's import.meta.env. Keep it isolated from real
  // environment values when exercising server handlers in a CommonJS VM.
  const isolatedOutput = outputText.replace(
    /\bimport\.meta\.env\b/g,
    "__viteEnv",
  );
  new Script(isolatedOutput, { filename: sourceUrl.pathname }).runInNewContext({
    __viteEnv: {},
    module,
    exports: module.exports,
    Request,
    Response,
    Headers,
    TextEncoder,
    TextDecoder,
    AbortSignal,
    crypto: globalThis.crypto,
    console: { error() {}, log() {} },
    require(id: string) {
      if (!Object.hasOwn(dependencies, id)) {
        if (Object.hasOwn(localHelpers, id)) return localHelpers[id];
        throw new Error(`Unmocked dependency: ${id}`);
      }
      return dependencies[id];
    },
    fetch() {
      throw new Error("Unmocked network access forbidden");
    },
    ...globals,
  });
  return module.exports as T;
}
