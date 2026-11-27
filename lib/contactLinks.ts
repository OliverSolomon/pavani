/** Pavani's WhatsApp line, used when no number is given. */
export const PAVANI_WHATSAPP = "254745260289";

export function whatsappLink(number: string | null | undefined, message: string): string {
  const digits = (number || PAVANI_WHATSAPP).replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function telLink(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
