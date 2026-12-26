// Security-first, 100% client-side Iranian Bank SMS parser.
// Zero network calls, zero VPN, zero raw SMS ever leaves the device.
// Immediately rejects OTP / dynamic password messages before extracting anything.

import { toLatinDigits, gregorianToJalali, jalaliToGregorian, todayTehranIso, isValidIsoDate } from './jalali.js';

const SENSITIVE_OTP_PATTERNS = [
  /رمز\s*(?:دوم|پویا|یک\s*بار\s*مصرف|موقت|اول|عبور|کارت)/i,
  /کد\s*(?:تایید|تأیید|ورود|فعالسازی|فعال\s*سازی|امنیتی|اعتبار)/i,
  /\b(?:otp|cvv2?|pin|passcode|password|verification\s*code|2fa)\b/i,
  /هرگز\s*در\s*اختیار|محرمانه\s*است|به\s*دیگران\s*ندهید/i
];

const EXPENSE_VERBS = [
  'برداشت', 'خرید', 'انتقال به', 'پرداخت', 'کسر', 'کارت به کارت', 'قسط', 'قبض',
  'پایا به', 'ساتنا به', 'پل', 'مانده پس از برداشت', 'هزینه', 'برگشت وجه به مبدا'
];

const INCOME_VERBS = [
  'واریز', 'دریافت', 'حقوق', 'افزایش', 'سود سپرده', 'سود حساب', 'بازگشت وجه',
  'برگشت خرید', 'انتقال از', 'پایا از', 'ساتنا از', 'کش‌بک', 'پاداش'
];

const BANK_SIGNATURES = [
  { key: 'blubank', name: 'بلوبانک', re: /بلو|blubank|بانک سامان.*بلو/i },
  { key: 'mellat', name: 'ملت', re: /بانک\s*ملت|mellat/i },
  { key: 'melli', name: 'ملی', re: /بانک\s*ملی|bmi|بام/i },
  { key: 'saman', name: 'سامان', re: /بانک\s*سامان|sb24/i },
  { key: 'pasargad', name: 'پاسارگاد', re: /پاسارگاد|bpi/i },
  { key: 'tejarat', name: 'تجارت', re: /تجارت|tejarat/i },
  { key: 'saderat', name: 'صادرات', re: /صادرات|bsi/i },
  { key: 'resalat', name: 'رسالت', re: /رسالت|rqbank/i },
  { key: 'sepah', name: 'سپه', re: /بانک\s*سپه|sepah/i },
  { key: 'keshavarzi', name: 'کشاورزی', re: /کشاورزی|bki/i },
  { key: 'parsian', name: 'پارسیان', re: /پارسیان|pec/i },
  { key: 'ayandeh', name: 'آینده', re: /آینده|ba24/i },
  { key: 'shahr', name: 'شهر', re: /بانک\s*شهر|shahr/i }
];

function normalizeSmsText(raw) {
  let txt = toLatinDigits(String(raw || ''));
  txt = txt.replace(/\u200c/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک');
  txt = txt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return txt.trim();
}

export function isSensitiveOtpSms(raw) {
  const norm = normalizeSmsText(raw);
  if (!norm) return false;
  return SENSITIVE_OTP_PATTERNS.some((re) => re.test(norm));
}

function parseAmountToken(rawNum) {
  const cleaned = rawNum.replace(/[,٬\s_./']/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val <= 0 || val > 10_000_000_000_000) return null;
  return val;
}

function detectCurrencyMultiplier(text, nearbyUnit) {
  if (nearbyUnit) {
    if (/ریال|ريال|\brls?\b|\birr\b/i.test(nearbyUnit)) return 0.1;
    if (/تومان|تومن|\btoman\b|\btmn\b/i.test(nearbyUnit)) return 1;
  }
  if (/ریال|ريال|\birr\b|\brls?\b/i.test(text)) return 0.1;
  if (/تومان|تومن|\btoman\b/i.test(text)) return 1;
  // Most Iranian banks default to Rial in SMS alerts
  return 0.1;
}

function extractIsoDate(normText) {
  // Match Jalali YYYY/MM/DD or YY/MM/DD
  const jFull = normText.match(/\b(1[34]\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (jFull) {
    const jy = Number(jFull[1]), jm = Number(jFull[2]), jd = Number(jFull[3]);
    if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31) {
      const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
      const iso = `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
      if (isValidIsoDate(iso)) return iso;
    }
  }
  const jShort = normText.match(/\b(0\d|9\d)[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (jShort) {
    const yy = Number(jShort[1]);
    const jy = yy >= 90 ? 1300 + yy : 1400 + yy;
    const jm = Number(jShort[2]), jd = Number(jShort[3]);
    if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31) {
      const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
      const iso = `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
      if (isValidIsoDate(iso)) return iso;
    }
  }
  // Match Gregorian YYYY-MM-DD
  const gMatch = normText.match(/\b(20\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (gMatch) {
    const iso = `${gMatch[1]}-${gMatch[2].padStart(2, '0')}-${gMatch[3].padStart(2, '0')}`;
    if (isValidIsoDate(iso)) return iso;
  }
  // Match MM/DD without year (common in Mellat/Melli SMS like "09/15-14:22")
  const mdMatch = normText.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:[\s\-]+\d{1,2}:\d{2}|\s|$)/);
  if (mdMatch) {
    const m = Number(mdMatch[1]), d = Number(mdMatch[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const [ty, tm, td] = todayTehranIso().split('-').map(Number);
      const { jy } = gregorianToJalali(ty, tm, td);
      const { gy, gm, gd } = jalaliToGregorian(jy, m, d);
      const iso = `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
      if (isValidIsoDate(iso)) return iso;
    }
  }
  return todayTehranIso();
}

function extractMaskedAccount(normText) {
  // Mask any full 16-digit card number or account/terminal to last 4 digits only
  const card = normText.match(/\b(?:\d{4}[\s\-]?){3}(\d{4})\b/);
  if (card) return `****${card[1]}`;
  const masked = normText.match(/(?:کارت|حساب|سپرده)\s*[:\-]?\s*[\d*xX\-.]{2,18}(\d{4})\b/);
  if (masked) return `****${masked[1]}`;
  const starCard = normText.match(/\*+(\d{4})\b/);
  if (starCard) return `****${starCard[1]}`;
  return '';
}

function extractMerchantHint(normText) {
  // Strictly strip long digit sequences (card/sheba/ref/account numbers) before building hint
  const lines = normText.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/(?:از|به|فروشگاه|پذیرنده|بابت|شرح|مقصد|در)\s*[:\-]?\s*([^\d\n]{2,40})/);
    if (m) {
      const candidate = m[1].replace(/\b(?:ریال|تومان|تومن|مبلغ|مانده|موجودی|حساب|کارت|بانک|تاریخ|ساعت|موفق|شد)\b/g, '').trim();
      if (candidate.length >= 2) return candidate.slice(0, 40);
    }
  }
  const term = normText.match(/(?:پایانه|ترمینال|pos)\s*[:\-]?\s*(\d{4,10})/i);
  if (term) return `پایانه ${term[1].slice(-4)}`;
  return '';
}

export async function sha256Hex(str) {
  const data = new TextEncoder().encode(String(str));
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Safe deterministic non-crypto fallback if subtle unavailable (only for dedupe hash)
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < data.length; i++) {
    const ch = data[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function splitMultiSms(rawBlock) {
  const cleaned = String(rawBlock || '').trim();
  if (!cleaned) return [];
  // Split on blank lines or horizontal dividers often produced when copying multiple SMS
  const blocks = cleaned.split(/\n\s*\n+|[\-=_]{4,}/).map((b) => b.trim()).filter(Boolean);
  return blocks.length > 0 ? blocks : [cleaned];
}

function parseSingleBankSms(block) {
  const norm = normalizeSmsText(block);
  if (!norm || norm.length < 6) return null;

  // 1. Security first: NEVER parse OTP / dynamic password SMS
  if (isSensitiveOtpSms(norm)) {
    return { blocked: true, reason: 'sensitive_otp' };
  }

  // Detect bank name
  let bankName = '';
  for (const sig of BANK_SIGNATURES) {
    if (sig.re.test(norm)) {
      bankName = sig.name;
      break;
    }
  }

  // Determine transaction type (expense vs income)
  let type = null;
  const hasMinusAmount = /(?:^|\n|\s)[\-−]\s*[\d,٬]{3,}/.test(norm);
  const hasPlusAmount = /(?:^|\n|\s)\+\s*[\d,٬]{3,}/.test(norm);

  if (INCOME_VERBS.some((v) => norm.includes(v)) && !EXPENSE_VERBS.some((v) => norm.includes(v))) {
    type = 'income';
  } else if (EXPENSE_VERBS.some((v) => norm.includes(v)) && !INCOME_VERBS.some((v) => norm.includes(v))) {
    type = 'expense';
  } else if (hasPlusAmount && !hasMinusAmount) {
    type = 'income';
  } else if (hasMinusAmount && !hasPlusAmount) {
    type = 'expense';
  } else {
    // Check which verb appears first
    let firstExp = Infinity, firstInc = Infinity;
    for (const v of EXPENSE_VERBS) {
      const idx = norm.indexOf(v);
      if (idx !== -1 && idx < firstExp) firstExp = idx;
    }
    for (const v of INCOME_VERBS) {
      const idx = norm.indexOf(v);
      if (idx !== -1 && idx < firstInc) firstInc = idx;
    }
    if (firstInc < firstExp) type = 'income';
    else if (firstExp < firstInc) type = 'expense';
  }

  // Extract main amount (explicitly labeled or signed)
  let rawAmount = null;
  let amountUnit = '';
  const explicitAmt = norm.match(/(?:برداشت|واریز|خرید|مبلغ|انتقال|پرداخت|کسر|دریافت)\s*[:\-]?\s*([+\-−]?[\d,٬]+)\s*(ریال|ريال|تومان|تومن|irr|rls?|toman)?/i);
  if (explicitAmt) {
    rawAmount = parseAmountToken(explicitAmt[1].replace(/[+\-−]/g, ''));
    amountUnit = explicitAmt[2] || '';
  }
  if (rawAmount === null) {
    const signedAmt = norm.match(/(?:^|\n|\s)([+\-−])\s*([\d,٬]{3,})\s*(ریال|ريال|تومان|تومن|irr|rls?|toman)?/i);
    if (signedAmt) {
      rawAmount = parseAmountToken(signedAmt[2]);
      amountUnit = signedAmt[3] || '';
      if (!type) type = signedAmt[1] === '+' ? 'income' : 'expense';
    }
  }
  if (rawAmount === null) {
    // Fallback: first amount with explicit currency that is NOT labeled as balance
    const unitMatches = [...norm.matchAll(/([\d,٬]{3,})\s*(ریال|ريال|تومان|تومن)/gi)];
    for (const um of unitMatches) {
      const before = norm.slice(Math.max(0, um.index - 18), um.index);
      if (/مانده|موجودی/.test(before)) continue;
      rawAmount = parseAmountToken(um[1]);
      amountUnit = um[2] || '';
      if (rawAmount !== null) break;
    }
  }

  if (rawAmount === null || !type) return null;

  const mult = detectCurrencyMultiplier(norm, amountUnit);
  const amountToman = Math.round(rawAmount * mult);
  if (amountToman <= 0) return null;

  // Extract updated balance (for Balance Check!)
  let balanceAfterToman = null;
  const balMatch = norm.match(/(?:مانده(?:\s*حساب|\s*فعلی|\s*جدید|\s*قابل\s*برداشت)?|موجودی(?:\s*فعلی|\s*جدید)?)\s*[:\-]?\s*([\d,٬]+)\s*(ریال|ريال|تومان|تومن|irr|rls?|toman)?/i);
  if (balMatch) {
    const rawBal = parseAmountToken(balMatch[1]);
    if (rawBal !== null) {
      const bMult = detectCurrencyMultiplier(norm, balMatch[2] || amountUnit);
      balanceAfterToman = Math.round(rawBal * bMult);
    }
  }

  const dateIso = extractIsoDate(norm);
  const maskedTarget = extractMaskedAccount(norm);
  const merchantHint = extractMerchantHint(norm);
  const matchKey = merchantHint || maskedTarget || (bankName ? `bank:${bankName}` : '');
  const description = merchantHint || (bankName ? `تراکنش ${bankName}${maskedTarget ? ' ' + maskedTarget : ''}` : '');

  return {
    blocked: false,
    bankName,
    type,
    amountToman,
    balanceAfterToman,
    currencyDetected: mult === 0.1 ? 'IRR→تومان' : 'تومان',
    dateIso,
    maskedTarget,
    merchantHint,
    matchKey,
    description,
    needsLabel: !merchantHint
  };
}

// Public API: parses one or multiple bank SMS texts entirely in memory.
// Produces safe draft items + SHA-256 dedupeHash (NO raw SMS included in output!).
export async function parseBankSmsBlock(rawBlock) {
  const blocks = splitMultiSms(rawBlock);
  const drafts = [];
  let blockedOtpCount = 0;
  let unrecognizedCount = 0;
  let latestBalance = null;

  for (const b of blocks) {
    const parsed = parseSingleBankSms(b);
    if (!parsed) {
      unrecognizedCount++;
      continue;
    }
    if (parsed.blocked) {
      blockedOtpCount++;
      continue;
    }

    const dedupeInput = `${parsed.dateIso}|${parsed.type}|${parsed.amountToman}|${parsed.maskedTarget}|${parsed.balanceAfterToman ?? ''}|${parsed.bankName}`;
    const dedupeHash = await sha256Hex(dedupeInput);

    if (parsed.balanceAfterToman !== null) {
      latestBalance = {
        amountToman: parsed.balanceAfterToman,
        dateIso: parsed.dateIso,
        bankName: parsed.bankName
      };
    }

    drafts.push({
      scope: 'personal',
      type: parsed.type,
      amount: parsed.amountToman,
      category: parsed.type === 'income' ? 'درآمد متفرقه' : 'متفرقه',
      description: parsed.description,
      date: parsed.dateIso,
      source: 'sms_paste',
      needsLabel: parsed.needsLabel,
      matchKey: parsed.matchKey,
      matchDisplay: parsed.merchantHint || parsed.maskedTarget || parsed.bankName,
      dedupeHash,
      currencyNote: parsed.currencyDetected,
      bankName: parsed.bankName,
      balanceAfterToman: parsed.balanceAfterToman
    });
  }

  return { drafts, blockedOtpCount, unrecognizedCount, latestBalance };
}
