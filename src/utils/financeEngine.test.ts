import { describe, it, expect } from "vitest";
import {
  formatJalaliMonthKey,
  getJalaliMonthFromIso,
  getCurrentJalaliMonth,
  shiftJalaliMonth,
  isIsoDateInJalaliMonth,
  calculateSafeToSpend,
  calculateCoupleBalance,
  calculateGoalMetrics,
  buildMonthlyWrapped,
  suggestCategoryFromText,
  getJalaliMonthGregorianBounds
} from "./financeEngine";
import { SharedFinanceTransaction, CoupleSavingGoal } from "../types";

const makeTx = (
  overrides: Partial<SharedFinanceTransaction>
): SharedFinanceTransaction => ({
  id: "tx_1",
  coupleId: "c_1",
  createdByUid: "u_me",
  createdByName: "نرگس",
  paidByUid: "u_me",
  paidByName: "نرگس",
  amount: 1000000,
  category: "غذا و خوراکی",
  description: "کافه",
  date: "2026-11-23",
  type: "expense",
  splitMode: "equal",
  payerSharePercent: 50,
  isSettled: false,
  ...overrides
});

describe("financeEngine - Jalali month helpers", () => {
  it("formats zero-padded Jalali month key cleanly", () => {
    expect(formatJalaliMonthKey(1405, 1)).toBe("1405-01");
    expect(formatJalaliMonthKey(1405, 12)).toBe("1405-12");
  });

  it("extracts Jalali month accurately from Gregorian ISO dates", () => {
    // 2026-03-21 is 1405-01-01 (Farvardin 1, 1405)
    expect(getJalaliMonthFromIso("2026-03-21")).toEqual({
      jy: 1405,
      jm: 1,
      key: "1405-01"
    });
    // 2026-11-23 is Azar 1405 (1405-09)
    expect(getJalaliMonthFromIso("2026-11-23")).toEqual({
      jy: 1405,
      jm: 9,
      key: "1405-09"
    });
    expect(getJalaliMonthFromIso("invalid")).toBeNull();
  });

  it("shifts Jalali months across Farvardin <-> Esfand boundaries", () => {
    const backFromFarvardin = shiftJalaliMonth(1405, 1, -1);
    expect(backFromFarvardin.jy).toBe(1404);
    expect(backFromFarvardin.jm).toBe(12);
    expect(backFromFarvardin.key).toBe("1404-12");

    const forwardFromEsfand = shiftJalaliMonth(1404, 12, 1);
    expect(forwardFromEsfand.jy).toBe(1405);
    expect(forwardFromEsfand.jm).toBe(1);
    expect(forwardFromEsfand.key).toBe("1405-01");
  });

  it("returns current Jalali month reference from provided Date and matches ISO check", () => {
    const d = new Date(2026, 10, 23); // Nov 23, 2026 -> Azar 1405
    const cur = getCurrentJalaliMonth(d);
    expect(cur.jy).toBe(1405);
    expect(cur.jm).toBe(9);
    expect(isIsoDateInJalaliMonth("2026-11-23", 1405, 9)).toBe(true);
    expect(isIsoDateInJalaliMonth("2026-11-23", 1405, 8)).toBe(false);
  });
});

describe("financeEngine - calculateSafeToSpend", () => {
  it("subtracts fixed bills, saving goal commitments, and variable spending from income", () => {
    const res = calculateSafeToSpend({
      monthlyIncome: 30000000,
      monthlyIncomeGoal: 25000000,
      fixedBillsTotal: 10000000,
      monthlyGoalContribution: 5000000,
      variableSpent: 5000000,
      remainingDaysInMonth: 10
    });
    expect(res.baseIncome).toBe(30000000);
    expect(res.committedTotal).toBe(15000000);
    expect(res.safeToSpend).toBe(10000000);
    expect(res.dailyAllowance).toBe(1000000);
    expect(res.isOverCommitted).toBe(false);
  });

  it("falls back to monthlyIncomeGoal when actual logged income is 0 and flags over-commitment", () => {
    const res = calculateSafeToSpend({
      monthlyIncome: 0,
      monthlyIncomeGoal: 15000000,
      fixedBillsTotal: 12000000,
      monthlyGoalContribution: 4000000,
      variableSpent: 2000000,
      remainingDaysInMonth: 5
    });
    expect(res.baseIncome).toBe(15000000);
    expect(res.safeToSpend).toBe(-3000000);
    expect(res.dailyAllowance).toBe(0);
    expect(res.isOverCommitted).toBe(true);
  });
});

describe("financeEngine - calculateCoupleBalance", () => {
  it("calculates 50/50 equal split paid by me as partner owing half", () => {
    const res = calculateCoupleBalance(
      [makeTx({ amount: 1000000, paidByUid: "u_me", splitMode: "equal" })],
      "u_me"
    );
    expect(res.netForMe).toBe(500000);
    expect(res.direction).toBe("owed_to_me");
    expect(res.isBalanced).toBe(false);
    expect(res.myPaidTotal).toBe(1000000);
  });

  it("calculates custom 70/30 split paid by partner", () => {
    const res = calculateCoupleBalance(
      [
        makeTx({
          amount: 1000000,
          paidByUid: "u_partner",
          paidByName: "امیرعلی",
          splitMode: "custom",
          payerSharePercent: 70
        })
      ],
      "u_me"
    );
    // Partner's share is 70%, so my obligation is 30% = 300,000
    expect(res.netForMe).toBe(-300000);
    expect(res.direction).toBe("i_owe");
    expect(res.partnerPaidTotal).toBe(1000000);
  });

  it("treats gift and shared_pot expenses as zero inter-partner debt", () => {
    const res = calculateCoupleBalance(
      [
        makeTx({ id: "g1", amount: 800000, paidByUid: "u_me", splitMode: "gift" }),
        makeTx({ id: "p1", amount: 600000, paidByUid: "shared_pot", splitMode: "shared_pot" })
      ],
      "u_me"
    );
    expect(res.netForMe).toBe(0);
    expect(res.isBalanced).toBe(true);
    expect(res.direction).toBe("balanced");
    expect(res.totalSharedExpense).toBe(1400000);
  });

  it("excludes already settled transactions and applies settlement rows", () => {
    const res = calculateCoupleBalance(
      [
        makeTx({ id: "s1", amount: 2000000, paidByUid: "u_me", splitMode: "equal", isSettled: true }),
        makeTx({ id: "u1", amount: 1000000, paidByUid: "u_partner", splitMode: "equal", isSettled: false }),
        makeTx({ id: "set1", amount: 500000, paidByUid: "u_me", type: "settlement", isSettled: false })
      ],
      "u_me"
    );
    expect(res.netForMe).toBe(0);
    expect(res.isBalanced).toBe(true);
  });
});

describe("financeEngine - calculateGoalMetrics", () => {
  const baseGoal: CoupleSavingGoal = {
    id: "goal_1",
    coupleId: "c_1",
    title: "سفر شمال",
    emoji: "🌴",
    colorTheme: "mint",
    targetAmount: 20000000,
    currentAmount: 8000000,
    targetDate: "2027-01-21", // Bahman 1405 (2 months from Nov 23, 2026)
    isCompleted: false,
    createdByUid: "u_me",
    contributions: [
      {
        id: "c1",
        goalId: "goal_1",
        coupleId: "c_1",
        userId: "u_me",
        userName: "نرگس",
        amount: 6000000,
        note: "پس‌انداز ماه",
        date: "2026-11-20"
      },
      {
        id: "c2",
        goalId: "goal_1",
        coupleId: "c_1",
        userId: "u_partner",
        userName: "امیرعلی",
        amount: 2000000,
        note: "واریز",
        date: "2026-11-21"
      }
    ]
  };

  it("computes completion percent, per-partner ratios, and suggested monthly saving per person", () => {
    const metrics = calculateGoalMetrics(baseGoal, "u_me", new Date(2026, 10, 23));
    expect(metrics.percent).toBe(40);
    expect(metrics.remaining).toBe(12000000);
    expect(metrics.myTotal).toBe(6000000);
    expect(metrics.partnerTotal).toBe(2000000);
    expect(metrics.myPct).toBe(75);
    expect(metrics.partnerPct).toBe(25);
    expect(metrics.monthsRemaining).toBe(2);
    expect(metrics.suggestedPerPersonMonthly).toBe(3000000);
  });
});

describe("financeEngine - buildMonthlyWrapped & suggestCategoryFromText", () => {
  it("summarizes savings rate delta and identifies top spending category", () => {
    const wrapped = buildMonthlyWrapped({
      currentMonthLabel: "آذر ۱۴۰۵",
      currentIncome: 40000000,
      currentExpense: 28000000,
      prevIncome: 40000000,
      prevExpense: 36000000,
      categoryTotals: {
        "غذا و خوراکی": 12000000,
        "تفریح و سفر": 16000000
      },
      goalDepositsThisMonth: 5000000,
      sharedTxCount: 8
    });
    expect(wrapped.savingsRate).toBe(30);
    expect(wrapped.prevSavingsRate).toBe(10);
    expect(wrapped.savingsRateDelta).toBe(20);
    expect(wrapped.topCategory).toBe("تفریح و سفر");
    expect(wrapped.mood).toBe("love");
  });

  it("maps Persian expense keywords to exact Toghrool categories", () => {
    expect(suggestCategoryFromText("قهوه لاته در کافه")).toBe("غذا و خوراکی");
    expect(suggestCategoryFromText("کرایه اسنپ برگشت")).toBe("حمل و نقل و بنزین");
    expect(suggestCategoryFromText("قبض اینترنت مخابرات")).toBe("قبوض و اجاره خانه");
    expect(suggestCategoryFromText("خرید بلیت سفر کیش")).toBe("تفریح و سفر");
    expect(suggestCategoryFromText("ویزیت دندانپزشکی")).toBe("درمان و سلامت");
    expect(suggestCategoryFromText("خرید دسته گل تولد")).toBe("هدیه و خیریه");
    expect(suggestCategoryFromText("خرید کفش ورزشی")).toBe("خرید و پوشاک");
    expect(suggestCategoryFromText("مورد نامشخص")).toBeNull();
  });

  it("computes Jalali month Gregorian bounds cleanly", () => {
    const bounds = getJalaliMonthGregorianBounds(1405, 1);
    expect(bounds.startIso).toBe("2026-03-21");
    expect(bounds.endIso).toBe("2026-04-20");
  });

  it("handles zero remaining days safely in calculateSafeToSpend", () => {
    const res = calculateSafeToSpend({
      monthlyIncome: 10000000,
      monthlyIncomeGoal: 0,
      fixedBillsTotal: 2000000,
      monthlyGoalContribution: 1000000,
      variableSpent: 1000000,
      remainingDaysInMonth: 0
    });
    expect(res.safeToSpend).toBe(6000000);
    expect(res.dailyAllowance).toBe(6000000);
  });

  it("handles goal without targetDate or contributions gracefully", () => {
    const emptyGoal: CoupleSavingGoal = {
      id: "goal_empty",
      coupleId: "c_1",
      title: "پس‌انداز اضطراری",
      emoji: "🐷",
      colorTheme: "lavender",
      targetAmount: 10000000,
      currentAmount: 0,
      targetDate: null,
      isCompleted: false,
      createdByUid: "u_me",
      contributions: []
    };
    const m = calculateGoalMetrics(emptyGoal, "u_me");
    expect(m.percent).toBe(0);
    expect(m.myPct).toBe(0);
    expect(m.partnerPct).toBe(0);
    expect(m.monthsRemaining).toBeNull();
    expect(m.suggestedPerPersonMonthly).toBe(5000000);
  });

  it("treats differences under 1000 Toman as balanced in couple balance", () => {
    const res = calculateCoupleBalance(
      [makeTx({ amount: 1500, paidByUid: "u_me", splitMode: "equal" })],
      "u_me"
    );
    expect(res.netForMe).toBe(750);
    expect(res.isBalanced).toBe(true);
    expect(res.direction).toBe("balanced");
  });

  it("builds calm warning wrapped when expenses exceed income or empty month", () => {
    const over = buildMonthlyWrapped({
      currentMonthLabel: "آذر ۱۴۰۵",
      currentIncome: 10000000,
      currentExpense: 15000000,
      prevIncome: 10000000,
      prevExpense: 10000000,
      categoryTotals: { "خرید و پوشاک": 9000000 },
      goalDepositsThisMonth: 0,
      sharedTxCount: 2
    });
    expect(over.mood).toBe("calm");
    expect(over.topCategory).toBe("خرید و پوشاک");

    const empty = buildMonthlyWrapped({
      currentMonthLabel: "دی ۱۴۰۵",
      currentIncome: 0,
      currentExpense: 0,
      prevIncome: 0,
      prevExpense: 0,
      categoryTotals: {},
      goalDepositsThisMonth: 0,
      sharedTxCount: 0
    });
    expect(empty.mood).toBe("happy");
    expect(empty.topCategory).toBeNull();
  });
});
