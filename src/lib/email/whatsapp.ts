/** Normalize a phone number to WhatsApp international digits (no +). */
export function toWhatsAppDigits(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

export function buildWhatsAppLink(
  phone: string | null | undefined,
  message?: string | null,
): string | null {
  const digits = toWhatsAppDigits(phone);
  if (!digits) return null;
  const base = `https://wa.me/${digits}`;
  const text = message?.trim();
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text.slice(0, 1000))}`;
}

export function isValidLeadPhone(phone: string | null | undefined): boolean {
  return Boolean(toWhatsAppDigits(phone));
}
