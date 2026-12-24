import { useRef, useState } from "react";

export class PassRequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export async function passRequest<T>(organizationId: string, query: string) {
  const response = await fetch(
    `/api/admin/lesson-passes?organization_id=${organizationId}&${query}`,
    { headers: { Accept: "application/json" } },
  );
  const body = await response.json();
  if (!response.ok || !body.success)
    throw new PassRequestError(
      body.error ?? "불러오지 못했어요. 다시 시도해 주세요",
      response.status,
      body.code,
    );
  return body.result as T;
}

export function usePassCommand(organizationId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const previous = useRef<{ payload: string; key: string } | null>(null);
  async function send(command: Record<string, unknown>, keyed = true) {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setError("");
    const payload = JSON.stringify(command);
    if (previous.current?.payload !== payload)
      previous.current = { payload, key: crypto.randomUUID() };
    try {
      const response = await fetch(
        `/api/admin/lesson-passes?organization_id=${organizationId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            ...command,
            ...(keyed ? { request_key: previous.current.key } : {}),
          }),
        },
      );
      const body = await response.json();
      if (!response.ok || !body.success)
        throw new PassRequestError(
          body.error ?? "저장하지 못했어요. 다시 시도해 주세요",
          response.status,
          body.code,
        );
      previous.current = null;
      return body;
    } catch (e) {
      const failure =
        e instanceof PassRequestError
          ? e
          : new PassRequestError("저장하지 못했어요. 다시 시도해 주세요", 0);
      setError(failure.message);
      throw failure;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { send, busy, error, setError };
}
