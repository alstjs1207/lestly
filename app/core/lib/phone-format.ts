/** Display a stored Korean phone number without changing its digits. */
export function formatPhoneNumber(value: string | null | undefined) {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 11) return value;
  const prefix = digits.startsWith("02") ? 2 : 3;
  return `${digits.slice(0, prefix)}-${digits.slice(prefix, -4)}-${digits.slice(-4)}`;
}
