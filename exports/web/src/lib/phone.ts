export const EGYPT_PHONE_ERROR = 'من فضلك أدخل رقم موبايل مصري صحيح مكوّن من 11 رقمًا';
export const EGYPT_MOBILE_REGEX = /^(010|011|012|015)\d{8}$/;

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/**
 * Converts Arabic-Indic and Persian digits into standard English digits (0-9).
 */
export function toEnglishDigits(input: string): string {
  let result = input;
  for (let i = 0; i < 10; i++) {
    result = result.replaceAll(ARABIC_DIGITS[i], String(i)).replaceAll(PERSIAN_DIGITS[i], String(i));
  }
  return result;
}

/**
 * Normalizes user input strictly to English digits only (no spaces, dashes, or +20).
 * Keeps max 11 digits when formatting for UI fields.
 */
export function sanitizePhoneDigits(input: string): string {
  return toEnglishDigits(input).replace(/\D/g, '');
}

/**
 * Cleans a stored or auth-provided phone number into the 11-digit local Egyptian format
 * so +20 is never shown in any visible input field.
 */
export function toLocalEgyptianDisplay(input?: string | null): string {
  if (!input) return '';
  let digits = sanitizePhoneDigits(input);
  if (digits.startsWith('0020') && digits.length === 14) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith('20') && digits.length === 12) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Validates that the phone number contains strictly 11 digits (Arabic or English input allowed)
 * and starts with 010, 011, 012, or 015.
 */
export function isValidEgyptianMobile(input: string): boolean {
  const local = toEnglishDigits(input).replace(/[\s\-()]/g, '');
  return EGYPT_MOBILE_REGEX.test(local);
}

/**
 * Returns the canonical 11-digit Egyptian mobile string (e.g. "01012345678") if valid, else null.
 */
export function normalizeEgyptianMobile(input: string): string | null {
  const local = toEnglishDigits(input).replace(/[\s\-()]/g, '');
  if (!EGYPT_MOBILE_REGEX.test(local)) return null;
  return local;
}

/**
 * Internal key strictly for Firebase phoneIndex & synthetic auth email backward compatibility.
 * Preserves compatibility with existing Firebase accounts (2010XXXXXXXX).
 */
export function toInternalPhoneKey(input: string): string {
  const local = toLocalEgyptianDisplay(input);
  if (EGYPT_MOBILE_REGEX.test(local)) {
    return `20${local.slice(1)}`;
  }
  return sanitizePhoneDigits(input);
}

/**
 * Strictly internal E.164 formatter used only inside Firebase signInWithPhoneNumber SDK call.
 * Never rendered or shown to users.
 */
export function toInternalSmsFormat(input: string): string {
  const key = toInternalPhoneKey(input);
  return key ? `+${key}` : '';
}
