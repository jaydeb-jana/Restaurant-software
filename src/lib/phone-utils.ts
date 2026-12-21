/**
 * Produces a canonical numeric key for mobile numbers so equivalent formats
 * (e.g. "+91 78724 90719", "07872490719", "7872490719") always resolve identically.
 */
export function canonicalPhoneKey(raw: string | null | undefined): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.startsWith('91') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length >= 11) {
    digits = digits.slice(1);
  }
  return digits;
}

export function isSamePhoneNumber(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const keyA = canonicalPhoneKey(a);
  const keyB = canonicalPhoneKey(b);
  return Boolean(keyA && keyB && keyA === keyB);
}
