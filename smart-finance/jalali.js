// Exact Jalali <-> Gregorian helpers + Persian digit & Toman formatters
// Pure ES module (zero dependencies). Drop-in reusable in src/utils/.

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
];

export function toLatinDigits(str) {
  if (str == null) return '';
  let out = String(str);
  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(PERSIAN_DIGITS[i], String(i)).replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return out;
}

export function toPersianDigits(val) {
  if (val == null) return '';
  return String(val).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatNumberFa(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return '۰';
  return new Intl.NumberFormat('fa-IR').format(Math.round(n));
}

export function formatToman(num, withSign = false) {
  const n = Math.round(Number(num) || 0);
  const absFormatted = new Intl.NumberFormat('fa-IR').format(Math.abs(n));
  if (n < 0) return `−${absFormatted} تومان`;
  if (withSign && n > 0) return `+${absFormatted} تومان`;
  return `${absFormatted} تومان`;
}

export function formatCompactToman(num) {
  const n = Number(num) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    const m = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1);
    return `${sign}${toPersianDigits(m)} م`;
  }
  if (abs >= 1_000) {
    const k = Math.round(abs / 1_000);
    return `${sign}${formatNumberFa(k)} ه‍ ت`;
  }
  return `${sign}${formatNumberFa(abs)}`;
}

export function gregorianToJalali(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
  let jy = -1595 + (33 * Math.floor(days / 12053));
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let jm, jd;
  if (days < 186) {
    jm = 1 + Math.floor(days / 31);
    jd = 1 + (days % 31);
  } else {
    jm = 7 + Math.floor((days - 186) / 30);
    jd = 1 + ((days - 186) % 30);
  }
  return { jy, jm, jd };
}

export function jalaliToGregorian(jyInput, jm, jd) {
  const jy = jyInput + 1595;
  let days = -355668 + (365 * jy) + (Math.floor(jy / 33) * 8) + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0);
  const salA = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (let i = 0; i < 13 && gd > salA[i]; i++) {
    gd -= salA[i];
    gm = i + 1;
  }
  return { gy, gm, gd };
}

export function isValidIsoDate(str) {
  if (typeof str !== 'string' || !/^(\d{4})-(\d{2})-(\d{2})$/.test(str.trim())) return false;
  const [, y, m, d] = str.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const yi = Number(y), mi = Number(m), di = Number(d);
  const dt = new Date(Date.UTC(yi, mi - 1, di));
  return dt.getUTCFullYear() === yi && dt.getUTCMonth() === mi - 1 && dt.getUTCDate() === di;
}

export function todayTehranIso() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function formatPersianDate(isoDate) {
  if (!isValidIsoDate(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const { jy, jm, jd } = gregorianToJalali(y, m, d);
  return `${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1]} ${toPersianDigits(jy)}`;
}

export function formatShortPersianDate(isoDate) {
  if (!isValidIsoDate(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const { jm, jd } = gregorianToJalali(y, m, d);
  return `${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1]}`;
}
