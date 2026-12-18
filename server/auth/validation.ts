import isEmail from 'validator/lib/isEmail.js';
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && isEmail(email, { allow_display_name: false, allow_utf8_local_part: false }) ? email : null;
}
export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 6 && /[A-Z]/.test(value) && /[0-9]/.test(value) && Buffer.byteLength(value, 'utf8') <= 72;
}
