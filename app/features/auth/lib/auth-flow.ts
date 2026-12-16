import { z } from "zod";

export const verificationSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("resend"), email: z.string().email() }),
  z.object({
    intent: z.literal("verify"),
    email: z.string().email(),
    token: z.string().regex(/^\d{8}$/, "8자리 인증 코드를 입력해주세요"),
  }),
]);

export type VerificationResult = {
  error?: string;
  sent?: boolean;
  verified?: boolean;
  next?: string;
};

export function verificationError(code?: string, sending = false) {
  return code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
    ? "요청이 너무 많아요. 잠시 후 다시 시도해 주세요."
    : sending
      ? "코드를 보내지 못했어요. 잠시 후 다시 시도해 주세요."
      : "코드가 맞지 않거나 만료됐어요. 다시 입력하거나 새 코드를 받아 주세요.";
}

// A strength hint only: the server's minimum password length remains eight.
export function passwordStrength(value: string) {
  if (!value) return 0;
  if (value.length < 8) return 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((p) =>
    p.test(value),
  ).length;
  return Math.min(4, Math.max(1, kinds + (value.length >= 12 ? 1 : 0)));
}
