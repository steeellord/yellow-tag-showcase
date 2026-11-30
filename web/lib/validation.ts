// Small shared validators for mutating API routes. Every route returns 400
// with a field-level message instead of letting bad input reach Prisma.

export function isNonEmptyString(value: unknown, maxLength: number): value is string {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

// Accepts "+91 98765 43210", "919876543210" or "9876543210" and normalizes
// to "+919876543210". Returns null when the number is not a valid Indian
// mobile number.
export function normalizePhone(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const digits = value.replace(/[\s-]/g, '');
    if (digits.startsWith('+91')) {
        return /^\+91[6-9]\d{9}$/.test(digits) ? digits : null;
    }
    if (digits.startsWith('91') && digits.length === 12) {
        const withPlus = `+${digits}`;
        return /^\+91[6-9]\d{9}$/.test(withPlus) ? withPlus : null;
    }
    if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
    return null;
}

export function isValidLat(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLng(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180;
}
