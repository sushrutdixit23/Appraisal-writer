// Sentinel - GSTIN shape, check digit, PAN and state. A GSTIN is two digits of state code, the holder's ten-character PAN,
// an entity number, a letter (Z today) and a check character worked out from the first fourteen. A GSTIN that fails its
// check digit was almost always misread or mistyped, so it is flagged, not trusted.

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;

/** The check character for the first fourteen characters (alternate weights 1 and 2, base 36). */
export function gstinCheckChar(first14: string): string | null {
  if (first14.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(first14[i]);
    if (v < 0) return null;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinCheck = { gstin: string; shape_ok: boolean; check_ok: boolean; pan: string | null; state_code: string | null; state: string | null };

export function checkGstin(raw: string): GstinCheck {
  const gstin = raw.replace(/\s+/g, "").toUpperCase();
  const shape_ok = SHAPE.test(gstin);
  const check_ok = shape_ok && gstinCheckChar(gstin.slice(0, 14)) === gstin[14];
  const state_code = shape_ok ? gstin.slice(0, 2) : null;
  return { gstin, shape_ok, check_ok, pan: shape_ok ? gstin.slice(2, 12) : null, state_code, state: state_code ? STATES[state_code] ?? null : null };
}

/** GST state codes, as used in the first two characters of a GSTIN. */
export const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "25": "Daman and Diu", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "28": "Andhra Pradesh (before 2014)", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
  "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
  "97": "Other territory", "99": "Centre jurisdiction",
};
