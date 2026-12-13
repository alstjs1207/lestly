import { type FormEvent, useState } from "react";

/** Reveal and focus the first invalid field, including folded mobile fields. */
export function useFormValidation(reveal: (field: HTMLElement) => void) {
  const [error, setError] = useState<string | null>(null);
  const onInvalidCapture = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const field = event.target as HTMLInputElement;
    if (
      event.currentTarget.querySelector(
        "input:invalid, select:invalid, textarea:invalid",
      ) !== field
    )
      return;
    reveal(field);
    const label = field.labels?.[0]?.textContent?.replace(/\s+/g, " ").trim();
    setError(`${label ? label + ": " : ""}${field.validationMessage}`);
    requestAnimationFrame(() => field.focus());
  };
  return { error, onInvalidCapture, clear: () => setError(null) };
}
