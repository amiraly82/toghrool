import {
  gregorianToJalali,
  jalaliToGregorian,
  getDaysInJalaliMonth,
  getTehranDate,
  JALALI_MONTHS,
  toPersianDigits
} from "./jalali";
import { SharedFinanceTransaction, CoupleSavingGoal } from "../types";

export interface JalaliMonthRef {
  jy: number;
  jm: number;
  key: string;
  label: string;
}

export interface SafeToSpendResult {
  baseIncome: number;
  committedTotal: number;
  safeToSpend: number;
  dailyAllowance: number;
  isOverCommitted: boolean;
}

export interface CoupleBalanceResult {
  netForMe: number;
  absBalance: number;
  direction: "owed_to_me" | "i_owe" | "balanced";
  isBalanced: boolean;
  totalSharedExpense: number;
  myPaidTotal: number;
  partnerPaidTotal: number;
  unsettledCount: number;
}

export interface GoalMetricsResult {
  percent: number;
  remaining: number;
  myTotal: number;
  partnerTotal: number;
  myPct: number;
  partnerPct: number;
  monthsRemaining: number | null;
  suggestedPerPersonMonthly: number | null;
}

export interface MonthlyWrappedResult {
  savingsRate: number;
  prevSavingsRate: number;
  savingsRateDelta: number;
  topCategory: string | null;
  topCategoryAmount: number;
  goalDepositsThisMonth: number;
  sharedTxCount: number;
  headline: string;
  tip: string;
  mood: "happy" | "calm" | "love";
}

/** Format a Jalali year and month into canonical sortable key YYYY-MM. */
export function formatJalaliMonthKey(jy: number, jm: number): string {
  return `${jy}-${String(jm).padStart(2, "0")}`;
}

/** Extract Jalali year, month, and key from an ISO YYYY-MM-DD date string. */
export function getJalaliMonthFromIso(
  isoDate: string
): { jy: number; jm: number; key: string } | null {
  if (!isoDate || typeof isoDate !== "string") return null;
  const datePart = isoDate.trim().split("T")[0].split(" ")[0];
  const parts = datePart.split("-");
  if (parts.length !== 3) return null;
  const gy = parseInt(parts[0], 10);
  const gm = parseInt(parts[1], 10);
  const gd = parseInt(parts[2], 10);
  if (isNaN(gy) || isNaN(gm) || isNaN(gd) || gm < 1 || gm > 12 || gd < 1 || gd > 31) {
    return null;
  }
  try {
    const [jy, jm] = gregorianToJalali(gy, gm, gd);
    return { jy, jm, key: formatJalaliMonthKey(jy, jm) };
  } catch {
    return null;
  }
}

/** Return the current Jalali year, month, day, key, and Persian label. */
export function getCurrentJalaliMonth(
  now?: Date
): JalaliMonthRef & { jd: number } {
  const d = now ?? getTehranDate();
  const [jy, jm, jd] = gregorianToJalali(
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate()
  );
  return {
    jy,
    jm,
    jd,
    key: formatJalaliMonthKey(jy, jm),
    label: `${JALALI_MONTHS[jm - 1]} ${toPersianDigits(jy)}`
  };
}

/** Shift a Jalali month by delta months, wrapping across Esfand and Farvardin. */
export function shiftJalaliMonth(
  jy: number,
  jm: number,
  delta: number
): JalaliMonthRef {
  const zeroIndexed = jy * 12 + (jm - 1) + delta;
  const newJy = Math.floor(zeroIndexed / 12);
  const newJm = (((zeroIndexed % 12) + 12) % 12) + 1;
  return {
    jy: newJy,
    jm: newJm,
    key: formatJalaliMonthKey(newJy, newJm),
    label: `${JALALI_MONTHS[newJm - 1]} ${toPersianDigits(newJy)}`
  };
}

/** Convert a Jalali month into Gregorian ISO start and end bounds. */
export function getJalaliMonthGregorianBounds(
  jy: number,
  jm: number
): { startIso: string; endIso: string } {
  const [sGy, sGm, sGd] = jalaliToGregorian(jy, jm, 1);
  const lastDay = getDaysInJalaliMonth(jy, jm);
  const [eGy, eGm, eGd] = jalaliToGregorian(jy, jm, lastDay);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    startIso: `${sGy}-${pad(sGm)}-${pad(sGd)}`,
    endIso: `${eGy}-${pad(eGm)}-${pad(eGd)}`
  };
}

/** Check whether an ISO date falls within the specified Jalali year and month. */
export function isIsoDateInJalaliMonth(
  isoDate: string,
  jy: number,
  jm: number
): boolean {
  const parsed = getJalaliMonthFromIso(isoDate);
  return parsed !== null && parsed.jy === jy && parsed.jm === jm;
}

/** Calculate remaining safe-to-spend balance and daily allowance for a month. */
export function calculateSafeToSpend(params: {
  monthlyIncome: number;
  monthlyIncomeGoal: number;
  fixedBillsTotal: number;
  monthlyGoalContribution: number;
  variableSpent: number;
  remainingDaysInMonth: number;
}): SafeToSpendResult {
  const baseIncome =
    params.monthlyIncome > 0
      ? params.monthlyIncome
      : Math.max(0, params.monthlyIncomeGoal || 0);
  const committedTotal =
    Math.max(0, params.fixedBillsTotal || 0) +
    Math.max(0, params.monthlyGoalContribution || 0);
  const spent = Math.max(0, params.variableSpent || 0);
  const safeToSpend = Math.round(baseIncome - committedTotal - spent);
  const safeDays = Math.max(1, Math.round(params.remainingDaysInMonth || 1));
  const dailyAllowance = safeToSpend > 0 ? Math.round(safeToSpend / safeDays) : 0;

  return {
    baseIncome,
    committedTotal,
    safeToSpend,
    dailyAllowance,
    isOverCommitted: safeToSpend < 0
  };
}

/** Calculate net couple balance from unsettled shared expenses and settlements. */
export function calculateCoupleBalance(
  transactions: SharedFinanceTransaction[],
  myUid: string
): CoupleBalanceResult {
  let netForMe = 0;
  let totalSharedExpense = 0;
  let myPaidTotal = 0;
  let partnerPaidTotal = 0;
  let unsettledCount = 0;

  for (const tx of transactions) {
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === "expense") {
      totalSharedExpense += amt;
      if (tx.paidByUid === myUid) {
        myPaidTotal += amt;
      } else if (tx.paidByUid !== "shared_pot") {
        partnerPaidTotal += amt;
      }
    }

    if (tx.isSettled) continue;

    if (tx.type === "expense") {
      unsettledCount += 1;
      let otherShare = 0;
      if (tx.paidByUid === "shared_pot" || tx.splitMode === "shared_pot" || tx.splitMode === "gift") {
        otherShare = 0;
      } else if (tx.splitMode === "equal") {
        otherShare = amt * 0.5;
      } else if (tx.splitMode === "custom") {
        const pct = Math.max(0, Math.min(100, Number(tx.payerSharePercent) || 0));
        otherShare = amt * ((100 - pct) / 100);
      }

      if (otherShare > 0) {
        if (tx.paidByUid === myUid) {
          netForMe += otherShare;
        } else {
          netForMe -= otherShare;
        }
      }
    } else if (tx.type === "settlement") {
      unsettledCount += 1;
      if (tx.paidByUid === myUid) {
        netForMe += amt;
      } else {
        netForMe -= amt;
      }
    }
  }

  const roundedNet = Math.round(netForMe);
  const absBalance = Math.abs(roundedNet);
  const isBalanced = absBalance < 1000;
  const direction: CoupleBalanceResult["direction"] = isBalanced
    ? "balanced"
    : roundedNet > 0
    ? "owed_to_me"
    : "i_owe";

  return {
    netForMe: roundedNet,
    absBalance,
    direction,
    isBalanced,
    totalSharedExpense: Math.round(totalSharedExpense),
    myPaidTotal: Math.round(myPaidTotal),
    partnerPaidTotal: Math.round(partnerPaidTotal),
    unsettledCount
  };
}

/** Calculate saving goal completion, partner split percentages, and suggested monthly contribution. */
export function calculateGoalMetrics(
  goal: CoupleSavingGoal,
  myUid: string,
  now?: Date
): GoalMetricsResult {
  const target = Math.max(0, Number(goal.targetAmount) || 0);
  const current = Math.max(0, Number(goal.currentAmount) || 0);
  const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const remaining = Math.max(0, target - current);

  let myTotal = 0;
  let partnerTotal = 0;
  for (const c of goal.contributions || []) {
    const amt = Number(c.amount) || 0;
    if (c.userId === myUid) {
      myTotal += amt;
    } else {
      partnerTotal += amt;
    }
  }
  myTotal = Math.max(0, Math.round(myTotal));
  partnerTotal = Math.max(0, Math.round(partnerTotal));

  const sumContrib = myTotal + partnerTotal;
  const myPct = sumContrib > 0 ? Math.round((myTotal / sumContrib) * 100) : 0;
  const partnerPct = sumContrib > 0 ? 100 - myPct : 0;

  let monthsRemaining: number | null = null;
  if (goal.targetDate) {
    const parsedTarget = getJalaliMonthFromIso(goal.targetDate);
    if (parsedTarget) {
      const currentRef = getCurrentJalaliMonth(now);
      const diff =
        (parsedTarget.jy - currentRef.jy) * 12 +
        (parsedTarget.jm - currentRef.jm);
      monthsRemaining = Math.max(1, diff);
    }
  }

  let suggestedPerPersonMonthly: number | null = null;
  if (remaining > 0) {
    const divisorMonths = monthsRemaining ?? 1;
    suggestedPerPersonMonthly = Math.ceil(remaining / (divisorMonths * 2));
  } else {
    suggestedPerPersonMonthly = 0;
  }

  return {
    percent,
    remaining,
    myTotal,
    partnerTotal,
    myPct,
    partnerPct,
    monthsRemaining,
    suggestedPerPersonMonthly
  };
}

/** Build a warm Monthly Wrapped summary for the couple's money date review. */
export function buildMonthlyWrapped(params: {
  currentMonthLabel: string;
  currentIncome: number;
  currentExpense: number;
  prevIncome: number;
  prevExpense: number;
  categoryTotals: { [cat: string]: number };
  goalDepositsThisMonth: number;
  sharedTxCount: number;
}): MonthlyWrappedResult {
  const savingsRate =
    params.currentIncome > 0
      ? Math.round(((params.currentIncome - params.currentExpense) / params.currentIncome) * 100)
      : 0;
  const prevSavingsRate =
    params.prevIncome > 0
      ? Math.round(((params.prevIncome - params.prevExpense) / params.prevIncome) * 100)
      : 0;
  const savingsRateDelta = savingsRate - prevSavingsRate;

  let topCategory: string | null = null;
  let topCategoryAmount = 0;
  for (const [cat, val] of Object.entries(params.categoryTotals || {})) {
    const amt = Number(val) || 0;
    if (amt > topCategoryAmount) {
      topCategoryAmount = amt;
      topCategory = cat;
    }
  }

  let headline = `کارنامه مالی ${params.currentMonthLabel}`;
  let tip = "هر قدم کوچک کنار هم آینده مالی آرام‌تری می‌سازه.";
  let mood: MonthlyWrappedResult["mood"] = "happy";

  if (params.goalDepositsThisMonth > 0 && savingsRate >= 15) {
    headline = `آفرین! ${toPersianDigits(savingsRate)}٪ از درآمد این ماه ذخیره شد 🎉`;
    tip = "هم‌افزایی روی قلک‌های مشترک و کنترل خرج‌ها فوق‌العاده پیش رفت!";
    mood = "love";
  } else if (params.goalDepositsThisMonth > 0) {
    headline = "قلک‌های مشترک این ماه کلی جلو افتادن! 🐷✨";
    tip = topCategory
      ? `بیشترین هزینه در «${topCategory}» بود؛ ماه بعد بخشی ازش می‌تونه بیاد توی قلک.`
      : "تداوم واریزهای کوچک از مبالغ بزرگ مهم‌تره.";
    mood = "happy";
  } else if (params.currentExpense > params.currentIncome && params.currentIncome > 0) {
    headline = `این ماه هزینه‌ها کمی از بودجه جلو زد (${params.currentMonthLabel})`;
    tip = topCategory
      ? `بررسی خرج‌های دسته «${topCategory}» توی قرار مالی ماه بعد خیلی کمک می‌کنه.`
      : "یک سقف نرم برای خرج‌های متفرقه ماه بعد مشخص کنید.";
    mood = "calm";
  } else if (params.sharedTxCount === 0 && params.currentExpense === 0) {
    headline = `شروع تازه برای ${params.currentMonthLabel} 🌱`;
    tip = "اولین هزینه مشترک یا قلک هدف رو ثبت کنید تا گزارش آخر ماه آماده بشه.";
    mood = "happy";
  }

  return {
    savingsRate,
    prevSavingsRate,
    savingsRateDelta,
    topCategory,
    topCategoryAmount,
    goalDepositsThisMonth: Math.round(params.goalDepositsThisMonth),
    sharedTxCount: params.sharedTxCount,
    headline,
    tip,
    mood
  };
}

const KEYWORD_CATEGORY_RULES: Array<{ keywords: string[]; category: string }> = [
  {
    keywords: ["قهوه", "کافه", "رستوران", "شام", "ناهار", "صبحانه", "سوپرمارکت", "میوه", "نان", "فست", "پیتزا", "غذا"],
    category: "غذا و خوراکی"
  },
  {
    keywords: ["اسنپ", "تپسی", "بنزین", "مترو", "تاکسی", "پارکینگ", "اتوبوس", "کرایه ماشین", "آژانس"],
    category: "حمل و نقل و بنزین"
  },
  {
    keywords: ["اجاره", "قبض", "برق", "گاز", "آب", "اینترنت", "شارژ", "قسط", "وام", "تلفن"],
    category: "قبوض و اجاره خانه"
  },
  {
    keywords: ["سفر", "سینما", "کنسرت", "کیش", "شمال", "هتل", "بلیت", "تئاتر", "تفریح", "کافه بازی"],
    category: "تفریح و سفر"
  },
  {
    keywords: ["دارو", "دکتر", "دندان", "ویزیت", "آزمایش", "درمان", "کلینیک", "بیمارستان", "داروخانه"],
    category: "درمان و سلامت"
  },
  {
    keywords: ["کادو", "هدیه", "گل", "تولد", "سالگرد", "خیریه", "ولنتاین"],
    category: "هدیه و خیریه"
  },
  {
    keywords: ["لباس", "کفش", "کیف", "شلوار", "مانتو", "خرید", "پوشاک", "عطر", "آرایشی"],
    category: "خرید و پوشاک"
  }
];

/** Suggest a default expense category from a short Persian description. */
export function suggestCategoryFromText(text: string): string | null {
  const normalized = (text || "").trim().toLowerCase();
  if (!normalized) return null;
  for (const rule of KEYWORD_CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (normalized.includes(kw)) {
        return rule.category;
      }
    }
  }
  return null;
}
