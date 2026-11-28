/** Rules for passwords an admin sets for staff. Shared by the Team page and the server actions. */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** A reason the password is not acceptable, or null when it is. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
  if (/^\s|\s$/.test(password)) return "Remove the space at the start or end.";
  if (new Set(password).size < 5) return "Use a mix of different characters.";
  return null;
}

// No look-alike characters (0/O, 1/l/I), so a password read aloud or copied by hand still works.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A strong random password: four groups of four, for example "Hq7t-mZ3k-Rw9p-c4Xa". */
export function generatePassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]);
  return [0, 4, 8, 12].map((start) => chars.slice(start, start + 4).join("")).join("-");
}
