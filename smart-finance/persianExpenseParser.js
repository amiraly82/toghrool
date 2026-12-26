// 100% local Persian natural-language expense/income parser.
// Zero external AI/API, zero VPN, sub-5ms CPU, handles colloquial Persian & multiple items.

import { toLatinDigits, todayTehranIso, addDaysIso } from './jalali.js';
import { sha256Hex } from './iranBankSmsParser.js';

export const TOGHROOL_CATEGORIES = [
  'غذا و خوراکی',
  'حمل و نقل و بنزین',
  'خرید و پوشاک',
  'قبوض و اجاره خانه',
  'تفریح و سفر',
  'درمان و سلامت',
  'هدیه و خیریه',
  'متفرقه'
];

const CATEGORY_KEYWORDS = [
  { category: 'غذا و خوراکی', words: ['غذا', 'ناهار', 'شام', 'صبحانه', 'کافه', 'قهوه', 'چای', 'سوپرمارکت', 'سوپر', 'نان', 'نون', 'نانوایی', 'میوه', 'گوشت', 'مرغ', 'پیتزا', 'برگر', 'فست فود', 'رستوران', 'ساندویچ', 'آبمیوه', 'بستنی', 'شیرینی', 'خوراکی', 'لبنیات', 'ماست', 'تخم مرغ', 'برنج', 'روغن', 'اکالا', 'اسنپ فود'] },
  { category: 'حمل و نقل و بنزین', words: ['اسنپ', 'تپسی', 'ماکسیم', 'بنزین', 'گاز', 'مترو', 'اتوبوس', 'تاکسی', 'کرایه', 'بلیت', 'بلیط', 'پارکینگ', 'تعویض روغن', 'کارواش', 'تعمیر ماشین', 'لاستیک', 'بیمه ماشین', 'آژانس', 'پیک', 'عوارضی'] },
  { category: 'خرید و پوشاک', words: ['لباس', 'کفش', 'شلوار', 'پیراهن', 'مانتو', 'روسری', 'شال', 'کت', 'کیف', 'دیجی کالا', 'دیجیکالا', 'خرید', 'پوشاک', 'آرایشی', 'بهداشتی', 'عطر', 'ادکلن', 'ساعت', 'گوشی', 'لپ تاپ', 'لوازم', 'وسایل', 'تکنولایف', 'ترب', 'باسلام'] },
  { category: 'قبوض و اجاره خانه', words: ['اجاره', 'رهن', 'شارژ', 'آب', 'برق', 'گاز خانگی', 'تلفن', 'اینترنت', 'موبایل', 'بسته', 'همراه اول', 'ایرانسل', 'رایتل', 'مخابرات', 'قبض', 'قسط', 'وام', 'اقساط', 'شهریه', 'بیمه', 'آپارتمان'] },
  { category: 'تفریح و سفر', words: ['سفر', 'مسافرت', 'هتل', 'اقامت', 'سینما', 'تئاتر', 'کنسرت', 'بازی', 'گیم', 'باشگاه', 'استخر', 'کوه', 'تفریح', 'گردش', 'تور', 'دیت', 'بیرون', 'بليت هواپيما', 'پرواز', 'قطار', 'ویلا'] },
  { category: 'درمان و سلامت', words: ['دکتر', 'پزشک', 'دارو', 'داروخانه', 'آزمایش', 'دندان', 'دندون', 'ویزیت', 'بیمارستان', 'کلینیک', 'عینک', 'روانشناس', 'مشاور', 'درمان', 'سلامت', 'ویتامین', 'مکمل', 'فیزیوتراپی'] },
  { category: 'هدیه و خیریه', words: ['هدیه', 'کادو', 'گل', 'تولد', 'سالگرد', 'خیریه', 'کمک', 'صدقه', 'نذری', 'سوپرایز', 'سورپرایز', 'شیرینی تولد'] }
];

const INCOME_WORDS = ['حقوق', 'واریز', 'درآمد', 'دستمزد', 'پاداش', 'عیدی', 'سود', 'فروش', 'تسویه گرفتم', 'گرفتم', 'دریافت', 'پروژه', 'فریلنس', 'بدهیشو داد'];
const SHARED_WORDS = ['مشترک', 'نصف نصف', 'نصف‌نصف', 'دنگ', 'با هم', 'باهم', 'با سارا', 'با پارتنر', 'با عشقم', 'با همسرم', 'با دوستم', 'برای هر دو', 'تقیسم'];
const GIFT_WORDS = ['هدیه گرفتم براش', 'مهمونم', 'مهمونش', 'به حساب من', 'گیفت'];

const NUMBER_WORDS = {
  'صفر': 0, 'یک': 1, 'یه': 1, 'دو': 2, 'سه': 3, 'چهار': 4, 'چار': 4, 'پنج': 5,
  'شش': 6, 'شیش': 6, 'هفت': 7, 'هشت': 8, 'نه': 9, 'ده': 10, 'یازده': 11,
  'دوازده': 12, 'سیزده': 13, 'چهارده': 14, 'پانزده': 15, 'پونزده': 15,
  'شانزده': 16, 'شونزده': 16, 'هفده': 17, 'هیجده': 18, 'هجده': 18, 'نوزده': 19,
  'بیست': 20, 'سی': 30, 'چهل': 40, 'پنجاه': 50, 'شصت': 60, 'هفتاد': 70,
  'هشتاد': 80, 'نود': 90, 'صد': 100, 'یکصد': 100, 'دویست': 200, 'سیصد': 300,
  'چهارصد': 400, 'پانصد': 500, 'پونصد': 500, 'ششصد': 600, 'هفتصد': 700, 'هشتصد': 800, 'نهصد': 900
};

function normalizePersianInput(raw) {
  let s = toLatinDigits(String(raw || ''));
  s = s.replace(/\u200c/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[ة]/g, 'ه');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

// Converts colloquial Persian number phrases (e.g. "دو و نیم میلیون", "صد و پنجاه", "450 هزار", "1.5 م") into Tomans
function extractAmountToman(clause) {
  const txt = clause;

  // Pattern 1: Numeric + unit (e.g. "2.5 میلیون", "450 هزار", "180000 تومان", "1200000 ریال")
  const numUnit = txt.match(/(\d[\d,٬.]*)\s*(?:و\s*نیم\s*)?(میلیون|ملیون|میل|میلیارد|هزار\s*تومان|هزار\s*تومن|هزار|تومان|تومن|ریال|ريال|تک\s*تومنی|م(?:\s|$)|k(?:\s|$))?/i);
  if (numUnit) {
    const rawStr = numUnit[1].replace(/[,٬]/g, '');
    // Handle Persian thousands separator when 3 digits follow dot (e.g. 1.500.000)
    const cleanNum = /^\d{1,3}(\.\d{3})+$/.test(rawStr) ? rawStr.replace(/\./g, '') : rawStr;
    let val = parseFloat(cleanNum);
    if (Number.isFinite(val) && val > 0) {
      const fullMatch = numUnit[0];
      const hasAndHalf = /و\s*نیم/.test(fullMatch);
      if (hasAndHalf) val += 0.5;
      const unit = (numUnit[2] || '').trim().toLowerCase();
      if (/میلیارد/.test(unit)) return { amount: Math.round(val * 1_000_000_000), matched: fullMatch };
      if (/میلیون|ملیون|میل|^م$/.test(unit)) return { amount: Math.round(val * 1_000_000), matched: fullMatch };
      if (/هزار|^k$/.test(unit)) return { amount: Math.round(val * 1_000), matched: fullMatch };
      if (/ریال|ريال/.test(unit)) return { amount: Math.round(val / 10), matched: fullMatch };
      if (/تومان|تومن/.test(unit)) {
        // Guard: "450 تومن" in Iran colloquially usually means 450,000 Tomans if < 2000
        return { amount: val < 2000 ? Math.round(val * 1000) : Math.round(val), matched: fullMatch };
      }
      // Bare number without unit: Iranian colloquial shorthand
      if (val < 1000) return { amount: Math.round(val * 1000), matched: fullMatch };
      return { amount: Math.round(val), matched: fullMatch };
    }
  }

  // Pattern 2: Persian word numbers (e.g. "دو و نیم میلیون", "صد و پنجاه هزار", "پانصد")
  const tokens = txt.split(' ');
  let total = 0;
  let current = 0;
  let foundAny = false;
  let consumedTokens = [];
  let explicitUnit = null;

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (tk in NUMBER_WORDS) {
      current += NUMBER_WORDS[tk];
      foundAny = true;
      consumedTokens.push(tk);
    } else if (tk === 'و' && foundAny && i + 1 < tokens.length && (tokens[i + 1] in NUMBER_WORDS || tokens[i + 1] === 'نیم' || tokens[i + 1] === 'ربع')) {
      consumedTokens.push(tk);
    } else if (tk === 'نیم' && foundAny) {
      current += 0.5;
      consumedTokens.push(tk);
    } else if (tk === 'ربع' && foundAny) {
      current += 0.25;
      consumedTokens.push(tk);
    } else if ((tk === 'هزار' || tk === 'هزارتومن' || tk === 'هزارتومان') && foundAny) {
      total += (current || 1) * 1_000;
      current = 0;
      explicitUnit = 'thousand';
      consumedTokens.push(tk);
    } else if ((tk === 'میلیون' || tk === 'ملیون' || tk === 'میل') && foundAny) {
      total += (current || 1) * 1_000_000;
      current = 0;
      explicitUnit = 'million';
      consumedTokens.push(tk);
    } else if (tk === 'تومن' || tk === 'تومان') {
      if (foundAny) {
        consumedTokens.push(tk);
        break;
      }
    } else if (foundAny) {
      break;
    }
  }

  if (foundAny) {
    let val = total + current;
    if (!explicitUnit && val < 2000) val *= 1000;
    if (val > 0) return { amount: Math.round(val), matched: consumedTokens.join(' ') };
  }

  return null;
}

function detectDateIso(clause) {
  const today = todayTehranIso();
  if (/پریروز|پریشب/.test(clause)) return addDaysIso(today, -2);
  if (/دیروز|دیشب/.test(clause)) return addDaysIso(today, -1);
  if (/(\d+)\s*روز\s*پیش/.test(clause)) {
    const m = clause.match(/(\d+)\s*روز\s*پیش/);
    const days = Math.min(365, Number(m[1]));
    return addDaysIso(today, -days);
  }
  return today;
}

function detectCategory(clause, type) {
  if (type === 'income') {
    if (/حقوق/.test(clause)) return 'حقوق';
    if (/پروژه|فریلنس/.test(clause)) return 'پروژه';
    return 'درآمد متفرقه';
  }
  for (const group of CATEGORY_KEYWORDS) {
    if (group.words.some((w) => clause.includes(w))) {
      return group.category;
    }
  }
  return 'متفرقه';
}

function splitClauses(norm) {
  // Split on comma, Persian comma, semicolon, newline, or "و" when followed by a number/digit!
  const parts = norm
    .split(/(?:[،,؛;\n]|\s+بعد\s+|\s+و\s+(?=\d))/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  return parts;
}

function cleanDescription(clause, matchedAmount) {
  let desc = clause.replace(matchedAmount, ' ');
  desc = desc.replace(/\b(امروز|دیروز|دیشب|پریروز|پریشب|تومان|تومن|ریال|نصف\s*نصف|نصف‌نصف|مشترک|با هم|باهم|دنگ|خرج کردم|خرج شد|پرداخت کردم|خریدم|زدم|گرفتم|شد|دادم|کردم)\b/g, ' ');
  desc = desc.replace(/\b\d+\s*روز\s*پیش\b/g, ' ');
  desc = desc.replace(/\s+/g, ' ').trim();
  return desc.slice(0, 120);
}

export async function parsePersianExpenseText(rawText, merchantRules = []) {
  const norm = normalizePersianInput(rawText);
  if (!norm) return [];

  const clauses = splitClauses(norm);
  const drafts = [];

  for (const clause of clauses) {
    const amtInfo = extractAmountToman(clause);
    if (!amtInfo) continue;

    const type = INCOME_WORDS.some((w) => clause.includes(w)) ? 'income' : 'expense';
    const isShared = SHARED_WORDS.some((w) => clause.includes(w));
    const isGift = GIFT_WORDS.some((w) => clause.includes(w));
    const date = detectDateIso(clause);
    let category = detectCategory(clause, type);
    let description = cleanDescription(clause, amtInfo.matched) || category;
    let scope = isShared ? 'shared' : 'personal';
    let splitMode = isGift ? 'gift' : 'equal';

    // Match against user's learned merchant rules (substring match against rule display label)
    if (Array.isArray(merchantRules) && merchantRules.length > 0) {
      const lowerClause = clause.toLowerCase();
      const matchedRule = merchantRules.find((r) => {
        const key = String(r.matchDisplay || '').trim().toLowerCase();
        return key.length >= 2 && !key.startsWith('*') && lowerClause.includes(key);
      });
      if (matchedRule) {
        category = matchedRule.category || category;
        scope = matchedRule.defaultScope === 'shared' ? 'shared' : scope;
        if (matchedRule.defaultSplitMode) splitMode = matchedRule.defaultSplitMode;
        if (!description || description === 'متفرقه') description = matchedRule.label;
      }
    }

    const dedupeHash = await sha256Hex(`nlp|${date}|${type}|${amtInfo.amount}|${description}`);

    drafts.push({
      scope,
      type,
      amount: amtInfo.amount,
      category,
      description,
      date,
      splitMode,
      payerSharePercent: isGift ? 100 : 50,
      source: 'voice', // callers override to 'manual' when typed
      needsLabel: false,
      dedupeHash
    });
  }

  return drafts;
}
