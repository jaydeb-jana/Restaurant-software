export interface AreaZoneTableOption {
  id: number;
  tableNumber: string;
  capacity?: number;
  status?: string;
}

/**
 * Generates a compact, URL-safe unique QR token for a dining Area / Zone.
 * Example: ZN-7-MAIN-4K9A
 */
export function generateZoneQrToken(
  tenantId: number,
  zoneName: string,
  randomSuffix?: string
): string {
  const cleanPrefix = zoneName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'AREA';
  const suffix = (
    randomSuffix ||
    Math.random().toString(36).slice(2, 6).toUpperCase()
  )
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
    .padEnd(4, 'X');
  return `ZN-${tenantId}-${cleanPrefix}-${suffix}`;
}

/**
 * Validates and normalizes an extra table number entered by a guest after scanning an Area QR code.
 * Supports numeric table numbers ("6", "15") as well as short alphanumeric codes ("T6", "A-2", "VIP 3").
 */
export function normalizeAreaTableNumberInput(raw: string): {
  valid: boolean;
  tableNumber: string;
  error?: string;
} {
  const trimmed = (raw || '')
    .trim()
    .replace(/^table\s*#?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!trimmed) {
    return {
      valid: false,
      tableNumber: '',
      error: 'Please enter your table number before placing the order.',
    };
  }

  if (trimmed.length > 16) {
    return {
      valid: false,
      tableNumber: '',
      error: 'Table number must be 16 characters or fewer.',
    };
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9\s-]*$/.test(trimmed)) {
    return {
      valid: false,
      tableNumber: '',
      error: 'Use only letters, numbers, or hyphens for the table number.',
    };
  }

  // Uppercase alphabetic prefixes cleanly (e.g. "t6" -> "T6", "6" -> "6")
  const normalized = trimmed.toUpperCase();
  return { valid: true, tableNumber: normalized };
}

/**
 * Matches a guest-entered table number against existing tables in the scanned Area.
 * Handles exact matches ("T1" === "T1") as well as numeric equivalence ("1" <-> "T1").
 * Returns null if the guest entered an extra/unlisted table number.
 */
export function matchZoneTableByInput<T extends AreaZoneTableOption>(
  rawInput: string,
  zoneTables: T[]
): T | null {
  const check = normalizeAreaTableNumberInput(rawInput);
  if (!check.valid) return null;

  const target = check.tableNumber.toLowerCase();
  const targetDigits = target.replace(/^t/, '');

  for (const tbl of zoneTables) {
    const tblNorm = tbl.tableNumber
      .trim()
      .replace(/^table\s*#?\s*/i, '')
      .toLowerCase();
    if (tblNorm === target) {
      return tbl;
    }
    const tblDigits = tblNorm.replace(/^t/, '');
    if (/^\d+$/.test(targetDigits) && /^\d+$/.test(tblDigits) && Number(targetDigits) === Number(tblDigits)) {
      return tbl;
    }
  }

  return null;
}
