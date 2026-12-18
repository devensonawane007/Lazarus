/**
 * Centralized input validation & sanitization helpers.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  return trimmed.length > 4 && trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

function validatePassword(password) {
  if (typeof password !== "string") {
    return { valid: false, message: "Password must be a string" };
  }
  if (password.length < 8) {
    return { valid: false, message: "Password must be at least 8 characters long" };
  }
  if (password.length > 128) {
    return { valid: false, message: "Password cannot exceed 128 characters" };
  }
  return { valid: true };
}

function isValidUuid(value) {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function isValidHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeString(value, maxLength = 1000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function clampPagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, maxLimit)
      : defaultLimit;
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

function parseStringArray(input, { maxItems = 20, maxItemLength = 40, caseTransform = "lower" } = {}) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    let val = raw.trim().slice(0, maxItemLength);
    if (!val) continue;
    if (caseTransform === "lower") val = val.toLowerCase();
    if (caseTransform === "upper") val = val.toUpperCase();
    if (!seen.has(val)) {
      seen.add(val);
      result.push(val);
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

function parsePositiveNumber(value, { min = 0, max = 1e9 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

/**
 * Safe JSON replacer so Prisma BigInt fields never crash res.json()
 */
function safeBigIntReplacer(_key, value) {
  return typeof value === "bigint" ? value.toString() : value;
}

module.exports = {
  isValidEmail,
  validatePassword,
  isValidUuid,
  isValidHttpUrl,
  sanitizeString,
  clampPagination,
  parseStringArray,
  parsePositiveNumber,
  safeBigIntReplacer
};
