import React, { useState, useEffect, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import {
  Wallet,
  TrendingDown,
  TrendingUp,
  Plus,
  Trash2,
  PiggyBank,
  Settings,
  Check,
  BarChart2,
  ShieldCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Users,
  CalendarClock,
  Pencil,
  CheckCircle2,
  UtensilsCrossed,
  HeartHandshake
} from "lucide-react";
import { fetchFromPhpApi } from "../apiClient";
import {
  UserProfile,
  PrivateExpense,
  PrivateBudget,
  SharedFinanceTransaction,
  CoupleSavingGoal,
  RecurringBill,
  FinanceSharingSettings,
  PartnerFinanceSnapshot,
  WishlistItem,
  SavingGoalColorTheme
} from "../types";
import {
  formatPersianDate,
  getDaysInJalaliMonth,
  toGregorianIsoString,
  toPersianDigits
} from "../utils/jalali";
import {
  getCurrentJalaliMonth,
  shiftJalaliMonth,
  getJalaliMonthGregorianBounds,
  isIsoDateInJalaliMonth,
  calculateSafeToSpend,
  calculateCoupleBalance,
  calculateGoalMetrics,
  buildMonthlyWrapped
} from "../utils/financeEngine";
import { ToghroolArtwork } from "./ToghroolMascot";
import {
  FINANCE_CATEGORIES,
  QUICK_EXPENSE_PRESETS,
  GOAL_COLOR_THEMES,
  formatToman,
  TransactionDrawerModal,
  TransactionPresetSeed,
  SavingGoalModal,
  ContributeGoalModal,
  RecurringBillsModal,
  FinancePrivacyBudgetModal,
  MonthlyWrappedModal
} from "./finance/FinanceSharedModals";

interface FinanceSectionProps {
  userProfile: UserProfile;
  partnerName?: string;
  partnerUid?: string;
  wishlistItems?: WishlistItem[];
  onSendFinancePoke?: (message: string) => void;
}

const formatShortToman = (val: number) => {
  const absVal = Math.abs(val);
  const sign = val < 0 ? "−" : "";
  if (absVal === 0) return "۰";
  if (absVal >= 1000000) {
    return `${sign}${toPersianDigits((absVal / 1000000).toFixed(1).replace(/\.0$/, ""))} م`;
  }
  if (absVal >= 1000) {
    return `${sign}${toPersianDigits(Math.round(absVal / 1000))} هـ`;
  }
  return `${sign}${toPersianDigits(absVal)}`;
};

const STARTER_GOAL_TEMPLATES: Array<{
  title: string;
  emoji: string;
  targetAmount: number;
  colorTheme: SavingGoalColorTheme;
}> = [
  { title: "سفر بعدی ما", emoji: "✈️", targetAmount: 15000000, colorTheme: "sky" },
  { title: "وسایل و خانه", emoji: "🏠", targetAmount: 30000000, colorTheme: "mint" },
  { title: "هدیه و سالگرد", emoji: "🎁", targetAmount: 5000000, colorTheme: "pink" }
];

export default function FinanceSection({
  userProfile,
  partnerName = "پارتنر",
  partnerUid = "",
  wishlistItems = [],
  onSendFinancePoke
}: FinanceSectionProps) {
  const coupleKey = userProfile.coupleId || userProfile.uid;
  const cacheStorageKey = `toghrool_shared_finance_${coupleKey}`;

  const [activeSpace, setActiveSpace] = useState<"shared" | "personal">("shared");
  const [sharedSubTab, setSharedSubTab] = useState<"ledger" | "jars" | "bills">("ledger");
  const currentMonthRef = useMemo(() => getCurrentJalaliMonth(), []);
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentJalaliMonth());

  // Personal state
  const [expenses, setExpenses] = useState<PrivateExpense[]>([]);
  const [budget, setBudget] = useState<PrivateBudget | null>(null);

  // Shared couple state (hydrated instantaneously from cache when available)
  const [sharedTransactions, setSharedTransactions] = useState<SharedFinanceTransaction[]>(() => {
    try {
      const raw = localStorage.getItem(cacheStorageKey);
      if (raw) return JSON.parse(raw).sharedTransactions || [];
    } catch {}
    return [];
  });
  const [savingGoals, setSavingGoals] = useState<CoupleSavingGoal[]>(() => {
    try {
      const raw = localStorage.getItem(cacheStorageKey);
      if (raw) return JSON.parse(raw).savingGoals || [];
    } catch {}
    return [];
  });
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>(() => {
    try {
      const raw = localStorage.getItem(cacheStorageKey);
      if (raw) return JSON.parse(raw).recurringBills || [];
    } catch {}
    return [];
  });
  const [mySharing, setMySharing] = useState<FinanceSharingSettings>(() => {
    try {
      const raw = localStorage.getItem(cacheStorageKey);
      if (raw && JSON.parse(raw).mySharing) return JSON.parse(raw).mySharing;
    } catch {}
    return {
      userId: userProfile.uid,
      coupleId: coupleKey,
      shareNetSavings: false,
      shareMonthlyBudgetPct: false,
      sharePersonalIncome: false,
      sharedMonthlyBudget: 0,
      sharedCategoryBudgets: {}
    };
  });
  const [partnerSnapshot, setPartnerSnapshot] = useState<PartnerFinanceSnapshot | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [selectedFilterCategory, setSelectedFilterCategory] = useState("all");
  const [selectedFilterType, setSelectedFilterType] = useState<"all" | "expense" | "income">("all");

  // Modal states
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txPresetSeed, setTxPresetSeed] = useState<TransactionPresetSeed | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<CoupleSavingGoal | null>(null);
  const [contributeTargetGoal, setContributeTargetGoal] = useState<CoupleSavingGoal | null>(null);
  const [billsModalOpen, setBillsModalOpen] = useState(false);
  const [privacyBudgetModalOpen, setPrivacyBudgetModalOpen] = useState(false);
  const [wrappedModalOpen, setWrappedModalOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    id: string;
    scope: "shared" | "personal" | "goal";
    label: string;
  } | null>(null);

  // Backward compatibility hook used by automation/tests
  useEffect(() => {
    (window as any).__FINANCE_TEST__ = {
      setShowBudgetModal: setPrivacyBudgetModalOpen,
      setShowTxForm: setTxModalOpen,
      setActiveSpace
    };
  }, []);

  const triggerSuccess = useCallback((msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3200);
  }, []);

  const persistSharedCache = useCallback(
    (patch: Partial<{
      sharedTransactions: SharedFinanceTransaction[];
      savingGoals: CoupleSavingGoal[];
      recurringBills: RecurringBill[];
      mySharing: FinanceSharingSettings;
    }>) => {
      try {
        const existingRaw = localStorage.getItem(cacheStorageKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : {};
        localStorage.setItem(cacheStorageKey, JSON.stringify({ ...existing, ...patch }));
      } catch {}
    },
    [cacheStorageKey]
  );

  // Fetch both personal data and shared bundle scoped to selected Jalali month bounds
  useEffect(() => {
    if (!userProfile?.uid) return;
    let isMounted = true;

    const loadAllFinance = async () => {
      setLoading(true);
      try {
        const bounds = getJalaliMonthGregorianBounds(selectedMonth.jy, selectedMonth.jm);
        const [expRes, bRes, bundleRes] = await Promise.all([
          fetchFromPhpApi("getExpenses"),
          fetchFromPhpApi("getBudget"),
          fetchFromPhpApi("getSharedFinanceBundle", {
            monthStart: bounds.startIso,
            monthEnd: bounds.endIso
          })
        ]);

        if (!isMounted) return;

        if (expRes?.status === "success" && Array.isArray(expRes.expenses)) {
          setExpenses(expRes.expenses);
        }
        if (bRes?.status === "success" && bRes.budget) {
          setBudget(bRes.budget);
        }
        if (bundleRes?.status === "success") {
          const stx = Array.isArray(bundleRes.sharedTransactions) ? bundleRes.sharedTransactions : [];
          const goals = Array.isArray(bundleRes.savingGoals) ? bundleRes.savingGoals : [];
          const bills = Array.isArray(bundleRes.recurringBills) ? bundleRes.recurringBills : [];
          const sharing = bundleRes.mySharing || {
            userId: userProfile.uid,
            coupleId: coupleKey,
            shareNetSavings: false,
            shareMonthlyBudgetPct: false,
            sharePersonalIncome: false,
            sharedMonthlyBudget: 0,
            sharedCategoryBudgets: {}
          };
          setSharedTransactions(stx);
          setSavingGoals(goals);
          setRecurringBills(bills);
          setMySharing(sharing);
          if (bundleRes.partnerSnapshot) {
            setPartnerSnapshot(bundleRes.partnerSnapshot);
          }
          persistSharedCache({
            sharedTransactions: stx,
            savingGoals: goals,
            recurringBills: bills,
            mySharing: sharing
          });
        }
      } catch (err) {
        console.error("Error reading finance data:", err);
        if (isMounted) setError("خطا در همگام‌سازی اطلاعات مالی.");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadAllFinance();
    return () => {
      isMounted = false;
    };
  }, [userProfile?.uid, selectedMonth.jy, selectedMonth.jm, coupleKey, persistSharedCache]);

  // --- MUTATION HANDLERS ---
  const handleAddSharedTransaction = async (payload: {
    amount: number;
    category: string;
    description: string;
    date: string;
    type: "expense" | "income";
    paidByUid: string;
    paidByName: string;
    splitMode: any;
    payerSharePercent: number;
  }) => {
    setError(null);
    const res = await fetchFromPhpApi("addSharedTransaction", {
      transaction: payload
    });
    if (res?.status === "success" && res.transaction) {
      const next = [res.transaction, ...sharedTransactions];
      setSharedTransactions(next);
      persistSharedCache({ sharedTransactions: next });
      triggerSuccess("در صندوق مشترک ثبت شد ✨");
    } else {
      throw new Error(res?.message || "خطا در ثبت تراکنش مشترک.");
    }
  };

  const handleAddPersonalTransaction = async (payload: {
    amount: number;
    category: string;
    description: string;
    date: string;
    type: "expense" | "income";
  }) => {
    setError(null);
    const res = await fetchFromPhpApi("addExpense", {
      expense: payload
    });
    if (res?.status === "success") {
      const newEntry: PrivateExpense = {
        id: res.id || `tx_${Date.now()}`,
        userId: userProfile.uid,
        ...payload,
        createdAt: new Date().toISOString()
      };
      setExpenses((prev) => [newEntry, ...prev]);
      triggerSuccess("تراکنش شخصی ذخیره شد ✓");
    } else {
      throw new Error(res?.message || "ثبت تراکنش شخصی با خطا مواجه شد.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    const { id, scope } = deleteConfirm;
    setError(null);
    try {
      if (scope === "personal") {
        const res = await fetchFromPhpApi("deleteExpense", { id });
        if (res?.status === "success") {
          setExpenses((prev) => prev.filter((e) => e.id !== id));
          triggerSuccess("تراکنش حذف شد");
        }
      } else if (scope === "shared") {
        const res = await fetchFromPhpApi("deleteSharedTransaction", { id });
        if (res?.status === "success") {
          const next = sharedTransactions.filter((t) => t.id !== id);
          setSharedTransactions(next);
          persistSharedCache({ sharedTransactions: next });
          triggerSuccess("تراکنش مشترک حذف شد");
        }
      } else if (scope === "goal") {
        const res = await fetchFromPhpApi("deleteSavingGoal", { id });
        if (res?.status === "success") {
          const next = savingGoals.filter((g) => g.id !== id);
          setSavingGoals(next);
          persistSharedCache({ savingGoals: next });
          triggerSuccess("قلک حذف شد");
        }
      }
      setDeleteConfirm(null);
    } catch {
      setError("حذف مورد با خطا مواجه شد.");
    }
  };

  const handleSettleBalance = async (withDinnerTreat: boolean) => {
    if (balance.isBalanced) return;
    const payerIsPartner = balance.direction === "owed_to_me";
    const payerUid = payerIsPartner ? partnerUid || "__partner__" : userProfile.uid;
    const payerName = payerIsPartner ? partnerName : userProfile.displayName;
    const desc = withDinnerTreat
      ? "تسویه با قرار شام دونفره 🍕"
      : "تسویه دوستانه تراز ماهانه ✨";

    try {
      const res = await fetchFromPhpApi("settleCoupleBalance", {
        recordSettlement: true,
        amount: balance.absBalance,
        paidByUid: payerUid,
        paidByName: payerName,
        description: desc,
        date: toGregorianIsoString(new Date())
      });
      if (res?.status === "success") {
        const settledList = sharedTransactions.map((t) => ({ ...t, isSettled: true }));
        const next = res.settlement ? [res.settlement, ...settledList] : settledList;
        setSharedTransactions(next);
        persistSharedCache({ sharedTransactions: next });
        confetti({
          particleCount: 40,
          spread: 60,
          origin: { y: 0.7 },
          colors: ["#CCF7D1", "#EDE4FF", "#FFF0B3", "#FFD8EC"]
        });
        triggerSuccess(withDinnerTreat ? "قرار شام ثبت و تراز صاف شد 🍕✨" : "تراز دونفره با موفقیت صاف شد ✓");
        if (withDinnerTreat && onSendFinancePoke) {
          onSendFinancePoke(
            `${userProfile.displayName} تراز مالی این ماه رو با یک «قرار شام دونفره 🍕» صاف کرد!`
          );
        }
      }
    } catch {
      setError("خطا در تسویه تراز دونفره.");
    }
  };

  const handleSaveGoal = async (payload: {
    id?: string;
    title: string;
    emoji: string;
    colorTheme: SavingGoalColorTheme;
    targetAmount: number;
    currentAmount?: number;
    targetDate?: string | null;
    wishlistItemId?: string | null;
  }) => {
    const res = await fetchFromPhpApi("saveSavingGoal", { goal: payload });
    if (res?.status === "success" && res.goal) {
      const next = payload.id
        ? savingGoals.map((g) => (g.id === payload.id ? res.goal : g))
        : [res.goal, ...savingGoals];
      setSavingGoals(next);
      persistSharedCache({ savingGoals: next });
      triggerSuccess(payload.id ? "قلک به‌روزرسانی شد" : "قلک هدف جدید ساخته شد 🐷✨");
    } else {
      throw new Error(res?.message || "خطا در ذخیره قلک.");
    }
  };

  const handleContributeGoal = async (payload: {
    goalId: string;
    amount: number;
    note: string;
    notifyPartner: boolean;
  }) => {
    const res = await fetchFromPhpApi("contributeSavingGoal", {
      goalId: payload.goalId,
      amount: payload.amount,
      note: payload.note,
      date: toGregorianIsoString(new Date())
    });
    if (res?.status === "success" && res.goal) {
      const next = savingGoals.map((g) => (g.id === res.goal.id ? res.goal : g));
      setSavingGoals(next);
      persistSharedCache({ savingGoals: next });
      confetti({
        particleCount: res.goal.isCompleted ? 80 : 35,
        spread: 65,
        origin: { y: 0.7 },
        colors: ["#7BE389", "#EDE4FF", "#FFF0B3", "#FFD8EC"]
      });
      triggerSuccess(
        res.goal.isCompleted
          ? `تبریک! قلک «${res.goal.title}» کامل پر شد 🎉`
          : `${formatToman(payload.amount)} به قلک اضافه شد 🐷`
      );
      if (payload.notifyPartner && onSendFinancePoke) {
        onSendFinancePoke(
          `${userProfile.displayName} مبلغ ${formatToman(payload.amount)} به قلک مشترک «${res.goal.title}» واریز کرد! 🐷🎉`
        );
      }
    }
  };

  const handleSaveBill = async (payload: {
    scope: "shared" | "personal";
    title: string;
    category: string;
    amount: number;
    dueDay: number;
  }) => {
    const res = await fetchFromPhpApi("saveRecurringBill", { bill: payload });
    if (res?.status === "success" && res.bill) {
      const next = [res.bill, ...recurringBills];
      setRecurringBills(next);
      persistSharedCache({ recurringBills: next });
      triggerSuccess("تعهد ماهانه جدید ثبت شد ✓");
    }
  };

  const handleDeleteBill = async (id: string) => {
    const res = await fetchFromPhpApi("deleteRecurringBill", { id });
    if (res?.status === "success") {
      const next = recurringBills.filter((b) => b.id !== id);
      setRecurringBills(next);
      persistSharedCache({ recurringBills: next });
      triggerSuccess("قسط حذف شد");
    }
  };

  const handleToggleBillPaid = async (bill: RecurringBill) => {
    const currentlyPaid = bill.paidMonths.includes(selectedMonth.key);
    const res = await fetchFromPhpApi("toggleRecurringBillPaid", {
      id: bill.id,
      monthKey: selectedMonth.key,
      alsoLogTransaction: !currentlyPaid,
      date: toGregorianIsoString(new Date())
    });
    if (res?.status === "success" && res.bill) {
      const nextBills = recurringBills.map((b) => (b.id === bill.id ? res.bill : b));
      setRecurringBills(nextBills);
      persistSharedCache({ recurringBills: nextBills });

      if (res.loggedTransaction?.transaction) {
        if (res.loggedTransaction.scope === "shared") {
          const nextTx = [res.loggedTransaction.transaction, ...sharedTransactions];
          setSharedTransactions(nextTx);
          persistSharedCache({ sharedTransactions: nextTx });
        } else {
          setExpenses((prev) => [res.loggedTransaction.transaction, ...prev]);
        }
      }
      triggerSuccess(currentlyPaid ? "وضعیت پرداخت برداشته شد" : `قسط «${bill.title}» پرداخت و ثبت شد ✓`);
    }
  };

  const handleSavePrivacyAndBudgets = async (payload: {
    sharing: {
      shareNetSavings: boolean;
      shareMonthlyBudgetPct: boolean;
      sharePersonalIncome: boolean;
      sharedMonthlyBudget: number;
    };
    personalIncomeGoal: number;
    personalBudgets: { [cat: string]: number };
  }) => {
    const [shareRes, budgetRes] = await Promise.all([
      fetchFromPhpApi("saveFinanceSharing", { sharing: payload.sharing }),
      fetchFromPhpApi("saveBudget", {
        budgets: payload.personalBudgets,
        monthlyIncomeGoal: payload.personalIncomeGoal
      })
    ]);

    if (shareRes?.status === "success" && shareRes.sharing) {
      setMySharing(shareRes.sharing);
      persistSharedCache({ mySharing: shareRes.sharing });
    }
    if (budgetRes?.status === "success") {
      setBudget({
        userId: userProfile.uid,
        budgets: payload.personalBudgets,
        monthlyIncomeGoal: payload.personalIncomeGoal,
        updatedAt: new Date().toISOString()
      });
    }
    triggerSuccess("تنظیمات حریم خصوصی و بودجه ذخیره شد ✨");
  };

  // --- MONTHLY DERIVED CALCULATIONS ---
  const prevMonthRef = useMemo(
    () => shiftJalaliMonth(selectedMonth.jy, selectedMonth.jm, -1),
    [selectedMonth.jy, selectedMonth.jm]
  );

  const isViewingCurrentMonth =
    selectedMonth.jy === currentMonthRef.jy && selectedMonth.jm === currentMonthRef.jm;

  const remainingDaysInSelectedMonth = useMemo(() => {
    const totalDays = getDaysInJalaliMonth(selectedMonth.jy, selectedMonth.jm);
    return isViewingCurrentMonth ? Math.max(1, totalDays - currentMonthRef.jd + 1) : totalDays;
  }, [selectedMonth.jy, selectedMonth.jm, isViewingCurrentMonth, currentMonthRef.jd]);

  // Shared monthly slices
  const sharedTxInMonth = useMemo(
    () => sharedTransactions.filter((t) => isIsoDateInJalaliMonth(t.date, selectedMonth.jy, selectedMonth.jm)),
    [sharedTransactions, selectedMonth.jy, selectedMonth.jm]
  );
  const prevSharedTxInMonth = useMemo(
    () => sharedTransactions.filter((t) => isIsoDateInJalaliMonth(t.date, prevMonthRef.jy, prevMonthRef.jm)),
    [sharedTransactions, prevMonthRef.jy, prevMonthRef.jm]
  );

  const balance = useMemo(
    () => calculateCoupleBalance(sharedTransactions, userProfile.uid),
    [sharedTransactions, userProfile.uid]
  );

  const sharedBills = useMemo(
    () => recurringBills.filter((b) => b.scope === "shared"),
    [recurringBills]
  );
  const personalBills = useMemo(
    () => recurringBills.filter((b) => b.scope === "personal"),
    [recurringBills]
  );

  const goalDepositsInMonth = useMemo(() => {
    let sum = 0;
    for (const g of savingGoals) {
      for (const c of g.contributions || []) {
        if (isIsoDateInJalaliMonth(c.date, selectedMonth.jy, selectedMonth.jm)) {
          sum += Math.max(0, Number(c.amount) || 0);
        }
      }
    }
    return sum;
  }, [savingGoals, selectedMonth.jy, selectedMonth.jm]);

  const sharedStats = useMemo(() => {
    let monthlyExpense = 0;
    let monthlyPotIncome = 0;
    const byCategory: { [cat: string]: number } = {};
    sharedTxInMonth.forEach((t) => {
      if (t.type === "expense") {
        monthlyExpense += t.amount;
        byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
      } else if (t.type === "income") {
        monthlyPotIncome += t.amount;
      }
    });
    const unpaidSharedBillsTotal = sharedBills
      .filter((b) => !b.paidMonths.includes(selectedMonth.key))
      .reduce((acc, b) => acc + b.amount, 0);

    const safeMetrics = calculateSafeToSpend({
      monthlyIncome: mySharing.sharedMonthlyBudget > 0 ? mySharing.sharedMonthlyBudget : monthlyPotIncome,
      monthlyIncomeGoal: mySharing.sharedMonthlyBudget,
      fixedBillsTotal: unpaidSharedBillsTotal,
      monthlyGoalContribution: goalDepositsInMonth,
      variableSpent: monthlyExpense,
      remainingDaysInMonth: remainingDaysInSelectedMonth
    });

    const totalGoalSaved = savingGoals.reduce((acc, g) => acc + (Number(g.currentAmount) || 0), 0);
    return {
      monthlyExpense,
      monthlyPotIncome,
      byCategory,
      unpaidSharedBillsTotal,
      safeMetrics,
      totalGoalSaved
    };
  }, [
    sharedTxInMonth,
    sharedBills,
    selectedMonth.key,
    mySharing.sharedMonthlyBudget,
    goalDepositsInMonth,
    remainingDaysInSelectedMonth,
    savingGoals
  ]);

  // Personal monthly slices
  const personalTxInMonth = useMemo(
    () => expenses.filter((e) => isIsoDateInJalaliMonth(e.date, selectedMonth.jy, selectedMonth.jm)),
    [expenses, selectedMonth.jy, selectedMonth.jm]
  );
  const prevPersonalTxInMonth = useMemo(
    () => expenses.filter((e) => isIsoDateInJalaliMonth(e.date, prevMonthRef.jy, prevMonthRef.jm)),
    [expenses, prevMonthRef.jy, prevMonthRef.jm]
  );

  const personalStats = useMemo(() => {
    const totalIncome = personalTxInMonth
      .filter((item) => item.type === "income")
      .reduce((sum, item) => sum + item.amount, 0);
    const totalExpense = personalTxInMonth
      .filter((item) => item.type === "expense")
      .reduce((sum, item) => sum + item.amount, 0);
    const netSavings = totalIncome - totalExpense;

    const expensesByCategory: { [cat: string]: number } = {};
    FINANCE_CATEGORIES.forEach((c) => {
      expensesByCategory[c.name] = 0;
    });
    personalTxInMonth
      .filter((item) => item.type === "expense")
      .forEach((item) => {
        if (expensesByCategory[item.category] !== undefined) {
          expensesByCategory[item.category] += item.amount;
        } else {
          expensesByCategory["متفرقه"] += item.amount;
        }
      });

    const unpaidPersonalBills = personalBills
      .filter((b) => !b.paidMonths.includes(selectedMonth.key))
      .reduce((s, b) => s + b.amount, 0);

    const safeMetrics = calculateSafeToSpend({
      monthlyIncome: totalIncome,
      monthlyIncomeGoal: budget?.monthlyIncomeGoal || 0,
      fixedBillsTotal: unpaidPersonalBills,
      monthlyGoalContribution: 0,
      variableSpent: totalExpense,
      remainingDaysInMonth: remainingDaysInSelectedMonth
    });

    return { totalIncome, totalExpense, netSavings, expensesByCategory, safeMetrics };
  }, [personalTxInMonth, personalBills, selectedMonth.key, budget?.monthlyIncomeGoal, remainingDaysInSelectedMonth]);

  // Wrapped data aligned with active space
  const monthlyWrapped = useMemo(() => {
    if (activeSpace === "shared") {
      const prevExp = prevSharedTxInMonth
        .filter((t) => t.type === "expense")
        .reduce((s, t) => s + t.amount, 0);
      const prevInc = prevSharedTxInMonth
        .filter((t) => t.type === "income")
        .reduce((s, t) => s + t.amount, 0);
      return buildMonthlyWrapped({
        currentMonthLabel: selectedMonth.label,
        currentIncome: sharedStats.safeMetrics.baseIncome,
        currentExpense: sharedStats.monthlyExpense,
        prevIncome: prevInc > 0 ? prevInc : mySharing.sharedMonthlyBudget,
        prevExpense: prevExp,
        categoryTotals: sharedStats.byCategory,
        goalDepositsThisMonth: goalDepositsInMonth,
        sharedTxCount: sharedTxInMonth.length
      });
    }
    const prevPExp = prevPersonalTxInMonth.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const prevPInc = prevPersonalTxInMonth.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    return buildMonthlyWrapped({
      currentMonthLabel: selectedMonth.label,
      currentIncome: personalStats.totalIncome,
      currentExpense: personalStats.totalExpense,
      prevIncome: prevPInc,
      prevExpense: prevPExp,
      categoryTotals: personalStats.expensesByCategory,
      goalDepositsThisMonth: goalDepositsInMonth,
      sharedTxCount: personalTxInMonth.length
    });
  }, [
    activeSpace,
    selectedMonth.label,
    sharedStats,
    sharedTxInMonth.length,
    prevSharedTxInMonth,
    mySharing.sharedMonthlyBudget,
    goalDepositsInMonth,
    personalStats,
    personalTxInMonth.length,
    prevPersonalTxInMonth
  ]);

  const filteredSharedTransactions = useMemo(
    () =>
      sharedTxInMonth.filter((item) => {
        const matchesCat = selectedFilterCategory === "all" || item.category === selectedFilterCategory;
        const matchesType =
          selectedFilterType === "all" ||
          (selectedFilterType === "expense" && item.type === "expense") ||
          (selectedFilterType === "income" && (item.type === "income" || item.type === "settlement"));
        return matchesCat && matchesType;
      }),
    [sharedTxInMonth, selectedFilterCategory, selectedFilterType]
  );

  const filteredPersonalTransactions = useMemo(
    () =>
      personalTxInMonth.filter((item) => {
        const matchesCat = selectedFilterCategory === "all" || item.category === selectedFilterCategory;
        const matchesType = selectedFilterType === "all" || item.type === selectedFilterType;
        return matchesCat && matchesType;
      }),
    [personalTxInMonth, selectedFilterCategory, selectedFilterType]
  );

  const openTxDrawerWithPreset = (seed?: TransactionPresetSeed) => {
    setTxPresetSeed(seed || null);
    setTxModalOpen(true);
  };

  return (
    <div className="space-y-4" dir="rtl">
      {successMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-[#1F1B2E] text-white px-5 py-3 rounded-full flex items-center gap-2.5 z-50 shadow-lg">
          <div className="w-5 h-5 rounded-full bg-[#CCF7D1] text-[#1F1B2E] flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 stroke-[2.2]" />
          </div>
          <span className="text-xs font-bold whitespace-nowrap">{successMessage}</span>
        </div>
      )}

      {error && (
        <div className="bg-[#FFE5E5] p-3.5 rounded-[20px] text-[#8F1F2E] text-xs font-bold flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-[11px] underline cursor-pointer">
            بستن
          </button>
        </div>
      )}

      {/* 1. SPACE SEGMENTED SWITCHER (صندوق مشترک ما | جیب شخصی من) */}
      <div
        className="bg-white p-1.5 rounded-full grid grid-cols-2 gap-1 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]"
        dir="rtl"
      >
        <button
          type="button"
          onClick={() => {
            setActiveSpace("shared");
            setSelectedFilterCategory("all");
            setSelectedFilterType("all");
          }}
          className={`h-9.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            activeSpace === "shared" ? "bg-[#1F1B2E] text-white shadow-xs" : "text-[#7A7485] hover:text-[#1F1B2E]"
          }`}
        >
          <Users className="w-3.5 h-3.5 stroke-[2]" />
          <span>صندوق مشترک ما</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSpace("personal");
            setSelectedFilterCategory("all");
            setSelectedFilterType("all");
          }}
          className={`h-9.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            activeSpace === "personal" ? "bg-[#1F1B2E] text-white shadow-xs" : "text-[#7A7485] hover:text-[#1F1B2E]"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 stroke-[2]" />
          <span>جیب شخصی من</span>
        </button>
      </div>

      {/* 2. COMPACT JALALI MONTH BAR + SETTINGS */}
      <div className="bg-white rounded-[22px] px-3 py-2 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftJalaliMonth(m.jy, m.jm, -1))}
            className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1F1B2E] cursor-pointer transition-colors"
            title="ماه قبل"
          >
            <ChevronRight className="w-4 h-4 stroke-[2]" />
          </button>

          <div className="flex items-center gap-1.5 px-1">
            <span className="text-xs sm:text-sm font-black text-[#1F1B2E] whitespace-nowrap">
              {selectedMonth.label}
            </span>
            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(getCurrentJalaliMonth())}
                className="px-2.5 py-0.5 rounded-full bg-[#1F1B2E] text-white text-[10px] font-bold cursor-pointer"
              >
                این ماه
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftJalaliMonth(m.jy, m.jm, 1))}
            className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1F1B2E] cursor-pointer transition-colors"
            title="ماه بعد"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPrivacyBudgetModalOpen(true)}
          className="h-8 px-3 rounded-full bg-[#FAF6F0] hover:bg-[#EDE4FF] flex items-center gap-1.5 text-[#1F1B2E] text-[11px] font-extrabold cursor-pointer transition-colors"
          title="بودجه و حریم خصوصی"
        >
          <Settings className="w-3.5 h-3.5 stroke-[2]" />
          <span>تنظیمات</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* SPACE A: SHARED COUPLE FINANCE («صندوق مشترک ما» - CLEAN 3-TAB)   */}
      {/* ================================================================= */}
      {activeSpace === "shared" && (
        <div className="space-y-3.5">
          {/* Row 1: Single Unified Monthly Summary Card (Replaces 3 pills + Giant Mascot Hero!) */}
          <div className="rounded-[28px] bg-gradient-to-br from-[#E7F9ED] via-[#F4FCF7] to-white p-4.5 shadow-[0_10px_28px_-14px_rgba(26,99,41,0.14)] border border-[#1F1B2E]/5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#5E5770] block">
                  {sharedStats.safeMetrics.baseIncome > 0
                    ? sharedStats.safeMetrics.isOverCommitted
                      ? `کسری بودجه ${selectedMonth.label}`
                      : `بودجه آزاد ${selectedMonth.label}`
                    : `خرج مشترک ${selectedMonth.label}`}
                </span>
                <h2
                  className={`text-[21px] sm:text-[23px] font-black leading-tight mt-0.5 truncate ${
                    sharedStats.safeMetrics.baseIncome > 0 && sharedStats.safeMetrics.isOverCommitted
                      ? "text-[#D94E4E]"
                      : "text-[#1F1B2E]"
                  }`}
                >
                  {sharedStats.safeMetrics.baseIncome > 0
                    ? formatToman(Math.abs(sharedStats.safeMetrics.safeToSpend))
                    : formatToman(sharedStats.monthlyExpense)}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => openTxDrawerWithPreset({ type: "expense" })}
                className="px-4 py-2.5 rounded-2xl bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-[0.98] transition-all inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>ثبت خرج</span>
              </button>
            </div>

            {sharedStats.safeMetrics.baseIncome > 0 && (() => {
              const spentPct = Math.min(
                100,
                Math.round((sharedStats.monthlyExpense / Math.max(1, sharedStats.safeMetrics.baseIncome)) * 100)
              );
              return (
                <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(spentPct > 0 ? 6 : 0, spentPct)}%`,
                      backgroundColor: sharedStats.safeMetrics.isOverCommitted ? "#EF4444" : "#22C55E"
                    }}
                  />
                </div>
              );
            })()}

            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#5E5770] flex-wrap">
              <span>خرج ماه: {formatShortToman(sharedStats.monthlyExpense)}</span>
              <span>قلک‌ها: {formatShortToman(sharedStats.totalGoalSaved)}</span>
              <span className="text-[#1F1B2E]">
                {balance.isBalanced
                  ? "تراز: متعادل ✓"
                  : balance.direction === "owed_to_me"
                  ? `طلب از ${partnerName}: ${formatShortToman(balance.absBalance)}`
                  : `سهم به ${partnerName}: ${formatShortToman(balance.absBalance)}`}
              </span>
            </div>

            {partnerSnapshot?.hasSharedAny && (
              <div className="inline-flex items-center flex-wrap gap-2 bg-white/90 px-3 py-1 rounded-full text-[10.5px] font-extrabold text-[#1F1B2E] shadow-2xs">
                <span className="text-[#7B3FE4]">{partnerSnapshot.partnerName}:</span>
                {partnerSnapshot.shareNetSavings && partnerSnapshot.netSavings !== null && partnerSnapshot.netSavings !== undefined && (
                  <span>
                    پس‌انداز {formatShortToman(partnerSnapshot.netSavings)} ({toPersianDigits(partnerSnapshot.monthlySavingsRate ?? 0)}٪)
                  </span>
                )}
                {partnerSnapshot.shareMonthlyBudgetPct && partnerSnapshot.monthlyBudgetPct !== null && partnerSnapshot.monthlyBudgetPct !== undefined && (
                  <span>• مصرف بودجه {toPersianDigits(partnerSnapshot.monthlyBudgetPct)}٪</span>
                )}
                {partnerSnapshot.sharePersonalIncome && partnerSnapshot.monthlyIncome !== null && partnerSnapshot.monthlyIncome !== undefined && (
                  <span>• درآمد {formatShortToman(partnerSnapshot.monthlyIncome)}</span>
                )}
              </div>
            )}
          </div>

          {/* Row 2: Compact Couple Balance Strip (Only expands settle buttons when unbalanced) */}
          {!balance.isBalanced && (
            <div className="bg-white rounded-[22px] p-3.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <HeartHandshake className="w-4 h-4 text-[#7B3FE4] shrink-0" />
                  <span className="text-xs font-extrabold text-[#1F1B2E] truncate">
                    {balance.direction === "owed_to_me"
                      ? `سهم همراهی ${partnerName}: ${formatToman(balance.absBalance)}`
                      : `سهم همراهی شما به ${partnerName}: ${formatToman(balance.absBalance)}`}
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF0B3] text-[#7A5B00] text-[10px] font-extrabold shrink-0">
                  نیاز به تراز
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSettleBalance(false)}
                  className="py-2 px-3 rounded-full bg-[#FAF6F0] hover:bg-[#CCF7D1]/70 text-[#1F1B2E] text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1A6329] stroke-[2.2]" />
                  <span>تسویه شد</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSettleBalance(true)}
                  className="py-2 px-3 rounded-full bg-[#FFF0B3] hover:bg-[#FFE685] text-[#1F1B2E] text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <UtensilsCrossed className="w-3.5 h-3.5 text-[#7A5B00] stroke-[2]" />
                  <span>جبران با قرار شام 🍕</span>
                </button>
              </div>
            </div>
          )}

          {/* Row 3: Clean 3-Sub-Tab Bar (تراکنش‌ها | قلک‌ها | قبض و قرار) */}
          <div className="bg-white p-1 rounded-[20px] grid grid-cols-3 gap-1 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]">
            <button
              type="button"
              onClick={() => setSharedSubTab("ledger")}
              className={`py-2 rounded-[16px] text-xs font-extrabold cursor-pointer transition-all ${
                sharedSubTab === "ledger" ? "bg-[#EDE4FF] text-[#1F1B2E]" : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              تراکنش‌ها
            </button>
            <button
              type="button"
              onClick={() => setSharedSubTab("jars")}
              className={`py-2 rounded-[16px] text-xs font-extrabold cursor-pointer transition-all ${
                sharedSubTab === "jars" ? "bg-[#EDE4FF] text-[#1F1B2E]" : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              قلک‌ها ({toPersianDigits(savingGoals.length)})
            </button>
            <button
              type="button"
              onClick={() => setSharedSubTab("bills")}
              className={`py-2 rounded-[16px] text-xs font-extrabold cursor-pointer transition-all ${
                sharedSubTab === "bills" ? "bg-[#EDE4FF] text-[#1F1B2E]" : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              قبض و قرار
            </button>
          </div>

          {/* SUB-TAB 2: Shared Saving Jars («قلک‌های آرزوهای ما») */}
          {sharedSubTab === "jars" && (
          <div className="bg-white rounded-[28px] p-5 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-[12px] bg-[#FFF0B3] text-[#7A5B00] flex items-center justify-center">
                  <PiggyBank className="w-4.5 h-4.5 stroke-[2]" />
                </div>
                <div>
                  <h3 className="text-[15px] font-black text-[#1F1B2E]">قلک‌های هدفمند ما</h3>
                  <p className="text-[10.5px] font-semibold text-[#7A7485]">متصل به رویاها و آرزوهای مشترک</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setGoalModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#EDE4FF] hover:bg-[#DFD0FF] text-[#7B3FE4] text-xs font-extrabold cursor-pointer transition-colors"
              >
                + ساخت قلک
              </button>
            </div>

            {savingGoals.length === 0 ? (
              <div className="bg-[#FAF6F0] rounded-[24px] p-4 space-y-3 text-center">
                <p className="text-xs font-bold text-[#1F1B2E]">
                  هنوز قلک مشترکی نساختید! با یک کلیک از الگوهای آماده شروع کن:
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {STARTER_GOAL_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.title}
                      type="button"
                      onClick={() =>
                        handleSaveGoal({
                          title: tpl.title,
                          emoji: tpl.emoji,
                          targetAmount: tpl.targetAmount,
                          colorTheme: tpl.colorTheme,
                          currentAmount: 0
                        })
                      }
                      className={`${GOAL_COLOR_THEMES[tpl.colorTheme].cardBg} p-3 rounded-[20px] flex flex-col items-center gap-1 cursor-pointer hover:scale-[1.02] transition-transform`}
                    >
                      <span className="text-xl">{tpl.emoji}</span>
                      <span className="text-[11px] font-black text-[#1F1B2E]">{tpl.title}</span>
                      <span className="text-[9.5px] font-bold text-[#7A7485]">
                        {formatShortToman(tpl.targetAmount)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {savingGoals.map((goal) => {
                  const theme = GOAL_COLOR_THEMES[goal.colorTheme] || GOAL_COLOR_THEMES.lavender;
                  const metrics = calculateGoalMetrics(goal, userProfile.uid);
                  const totalContribs = Math.max(1, metrics.myTotal + metrics.partnerTotal);
                  const myPortionWidth =
                    goal.targetAmount > 0
                      ? Math.min(100, (metrics.myTotal / goal.targetAmount) * 100)
                      : (metrics.myTotal / totalContribs) * metrics.percent;
                  const partnerPortionWidth = Math.max(0, Math.min(100 - myPortionWidth, metrics.percent - myPortionWidth));

                  return (
                    <div key={goal.id} className={`${theme.cardBg} rounded-[24px] p-4 space-y-3`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-11 h-11 rounded-[15px] bg-white flex items-center justify-center text-xl shadow-xs shrink-0">
                            {goal.emoji}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="text-sm font-black text-[#1F1B2E] truncate">{goal.title}</h4>
                              {goal.wishlistItemId && (
                                <span className="text-[9.5px] font-extrabold px-2 py-0.5 rounded-full bg-white text-[#7B3FE4]">
                                  ✨ آرزو
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-bold text-[#1F1B2E]/75 mt-0.5">
                              {formatToman(goal.currentAmount)} از {formatToman(goal.targetAmount)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${theme.badgeBg} ${theme.badgeText}`}>
                            {toPersianDigits(metrics.percent)}٪
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGoal(goal);
                              setGoalModalOpen(true);
                            }}
                            className="w-7 h-7 rounded-full bg-white/80 hover:bg-white flex items-center justify-center text-[#1F1B2E] cursor-pointer"
                            title="ویرایش قلک"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirm({ id: goal.id, scope: "goal", label: `قلک «${goal.title}»` })
                            }
                            className="w-7 h-7 rounded-full bg-white/80 hover:bg-[#FFE5E5] flex items-center justify-center text-[#7A7485] hover:text-[#D94E4E] cursor-pointer"
                            title="حذف قلک"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Two-tone Partner Contribution Progress Bar */}
                      <div className="w-full h-3 rounded-full bg-white overflow-hidden flex p-0.5 gap-0.5">
                        {myPortionWidth > 0 && (
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${myPortionWidth}%`, backgroundColor: theme.barMain }}
                          />
                        )}
                        {partnerPortionWidth > 0 && (
                          <div
                            className="h-full rounded-full transition-all duration-500 opacity-55"
                            style={{ width: `${partnerPortionWidth}%`, backgroundColor: "#1F1B2E" }}
                          />
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-[10.5px] font-bold text-[#1F1B2E]/75 space-y-0.5">
                          <div>
                            سهم من: {toPersianDigits(metrics.myPct)}٪ • سهم {partnerName}: {toPersianDigits(metrics.partnerPct)}٪
                          </div>
                          {goal.isCompleted || metrics.remaining <= 0 ? (
                            <span className="text-[#1A6329] font-extrabold block">🎉 هدف قلک کامل شد!</span>
                          ) : metrics.suggestedPerPersonMonthly !== null && (
                            <span className="block">
                              {metrics.monthsRemaining
                                ? `پیشنهاد رسیدن به موقع: هر نفر ماهانه ${formatShortToman(metrics.suggestedPerPersonMonthly)} (${toPersianDigits(metrics.monthsRemaining)} ماه)`
                                : `سهم هر نفر از باقی‌مانده: ${formatShortToman(metrics.suggestedPerPersonMonthly)}`}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setContributeTargetGoal(goal)}
                          className="px-4 py-2 rounded-full bg-[#1F1B2E] text-white text-[11px] font-extrabold cursor-pointer active:scale-95 transition-transform shrink-0"
                        >
                          + واریز به قلک
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* SUB-TAB 3: Shared Fixed Commitments + Monthly Financial Date Report */}
          {sharedSubTab === "bills" && (
          <div className="space-y-3.5">
          <div className="bg-white rounded-[28px] p-4 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-[11px] bg-[#C9F0FF] text-[#1D5B8A] flex items-center justify-center">
                  <CalendarClock className="w-4 h-4 stroke-[2]" />
                </div>
                <span className="text-xs sm:text-sm font-black text-[#1F1B2E]">
                  اقساط و تعهدات ثابت ({selectedMonth.label})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBillsModalOpen(true)}
                className="px-3 py-1 rounded-full bg-[#FAF6F0] hover:bg-[#C9F0FF]/50 text-[#1F1B2E] text-[11px] font-extrabold cursor-pointer"
              >
                + مدیریت اقساط
              </button>
            </div>

            {sharedBills.length === 0 ? (
              <p className="text-[11px] font-semibold text-[#7A7485]">
                قبوض، اجاره یا اقساط ثابت ماهانه رو تعریف کن تا ابتدای هر ماه کنار گذاشته بشن.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {sharedBills.map((bill) => {
                  const isPaid = bill.paidMonths.includes(selectedMonth.key);
                  return (
                    <div
                      key={bill.id}
                      className={`p-3 rounded-[20px] flex items-center justify-between gap-2 ${
                        isPaid ? "bg-[#CCF7D1]/50" : "bg-[#FAF6F0]"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className={`text-xs font-extrabold block truncate ${isPaid ? "line-through text-[#1A6329]" : "text-[#1F1B2E]"}`}>
                          {bill.title}
                        </span>
                        <span className="text-[10.5px] font-semibold text-[#7A7485]">
                          {formatShortToman(bill.amount)} • روز {toPersianDigits(bill.dueDay)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleBillPaid(bill)}
                        className={`px-3 py-1.5 rounded-full text-[10.5px] font-extrabold cursor-pointer shrink-0 transition-all ${
                          isPaid ? "bg-white text-[#1A6329]" : "bg-[#1F1B2E] text-white"
                        }`}
                      >
                        {isPaid ? "پرداخت شد ✓" : "ثبت پرداخت"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Monthly Financial Date Wrapped Card */}
          <button
            type="button"
            onClick={() => setWrappedModalOpen(true)}
            className="w-full bg-white hover:bg-[#FDFBFF] rounded-[24px] p-4 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)] flex items-center justify-between gap-3 text-right cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-[14px] bg-[#EDE4FF] text-[#7B3FE4] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-black text-[#1F1B2E] truncate">قرار مالی ماهانه ({selectedMonth.label})</h4>
                <p className="text-[11px] font-semibold text-[#7A7485] truncate mt-0.5">خلاصه هوشمند خرج‌ها، پس‌انداز و مقایسه با ماه قبل</p>
              </div>
            </div>
            <ChevronLeft className="w-4 h-4 text-[#7A7485] shrink-0" />
          </button>
          </div>
          )}

          {/* SUB-TAB 1: Quick-Log Chips + Shared Monthly Transactions */}
          {sharedSubTab === "ledger" && (
          <div className="bg-white p-5 rounded-[28px] space-y-4 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-black text-[#1F1B2E]">ثبت سریع و دفترچه ماه</h3>
              <button
                type="button"
                onClick={() => openTxDrawerWithPreset({ type: "expense" })}
                className="px-3.5 py-1.5 rounded-full bg-[#1F1B2E] text-white text-[11px] font-extrabold cursor-pointer"
              >
                + مورد جدید
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {QUICK_EXPENSE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    openTxDrawerWithPreset({
                      amount: p.amount,
                      category: p.category,
                      description: p.description,
                      type: "expense"
                    })
                  }
                  className="px-3 py-1.5 rounded-full bg-[#FAF6F0] hover:bg-[#FFF0B3] text-[#1F1B2E] text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex p-1 bg-[#FAF6F0] rounded-full">
                {(["all", "expense", "income"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSelectedFilterType(f)}
                    className={`px-3 py-1.5 text-[11px] font-extrabold rounded-full cursor-pointer transition-all ${
                      selectedFilterType === f ? "bg-white text-[#1F1B2E] shadow-xs" : "text-[#7A7485]"
                    }`}
                  >
                    {f === "all" ? "همه" : f === "expense" ? "هزینه‌ها" : "شارژ و تسویه"}
                  </button>
                ))}
              </div>

              <div className="relative">
                <select
                  value={selectedFilterCategory}
                  onChange={(e) => setSelectedFilterCategory(e.target.value)}
                  className="appearance-none bg-[#FAF6F0] text-[#1F1B2E] rounded-full pl-8 pr-3.5 py-2 text-[11px] font-extrabold outline-none cursor-pointer"
                >
                  <option value="all">همه دسته‌ها</option>
                  {FINANCE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.name}>{cat.name}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#7A7485] absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            {loading && sharedTransactions.length === 0 ? (
              <div className="py-8 text-center text-[#7A7485] text-xs font-bold">
                در حال بارگذاری صندوق مشترک...
              </div>
            ) : filteredSharedTransactions.length > 0 ? (
              <div className="divide-y divide-[#1F1B2E]/6">
                {filteredSharedTransactions.map((item) => {
                  const catInfo =
                    FINANCE_CATEGORIES.find((c) => c.name === item.category) ||
                    FINANCE_CATEGORIES[FINANCE_CATEGORIES.length - 1];
                  const ItemIcon = catInfo.Icon;
                  const splitLabel =
                    item.type === "settlement"
                      ? "تسویه"
                      : item.type === "income"
                      ? "شارژ صندوق"
                      : item.splitMode === "gift"
                      ? "مهمون ❤️"
                      : item.splitMode === "shared_pot"
                      ? "صندوق ما"
                      : item.splitMode === "custom"
                      ? `${toPersianDigits(item.payerSharePercent)}/${toPersianDigits(100 - item.payerSharePercent)}`
                      : "۵۰/۵۰";

                  return (
                    <div
                      key={item.id}
                      className="py-3 flex items-center justify-between gap-2.5 hover:bg-[#FAF6F0]/60 px-2 rounded-[18px] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-[14px] ${catInfo.pastelBg} text-[#1F1B2E] flex items-center justify-center shrink-0`}>
                          <ItemIcon className="w-4 h-4 stroke-[2]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-[#1F1B2E] truncate">
                              {item.description || item.category}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDE4FF] text-[#7B3FE4]">
                              {item.paidByName}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF6F0] text-[#7A7485]">
                              {splitLabel}
                            </span>
                          </div>
                          <span className="text-[10.5px] text-[#7A7485] font-medium block mt-0.5">
                            {formatPersianDate(item.date)} • {item.category}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs sm:text-sm font-black ${
                            item.type === "expense" ? "text-[#1F1B2E]" : "text-[#1A6329]"
                          }`}
                        >
                          {item.type === "expense" ? "− " : "+ "}
                          {new Intl.NumberFormat("fa-IR").format(item.amount)}
                          <span className="text-[10px] font-semibold text-[#7A7485] mr-1">ت</span>
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteConfirm({
                              id: item.id,
                              scope: "shared",
                              label: item.description || item.category
                            })
                          }
                          className="w-8 h-8 rounded-full hover:bg-[#FFE5E5] text-[#969084] hover:text-[#D94E4E] flex items-center justify-center cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-[#7A7485] flex flex-col items-center gap-2">
                <div className="w-11 h-11 rounded-full bg-[#FAF6F0] flex items-center justify-center text-[#7B3FE4]">
                  <Wallet className="w-5 h-5 stroke-[1.8]" />
                </div>
                <p className="text-xs font-bold text-[#1F1B2E]">
                  در {selectedMonth.label} هنوز تراکنش مشترکی ثبت نشده
                </p>
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SPACE B: PERSONAL PRIVATE WALLET («جیب شخصی من»)                  */}
      {/* ================================================================= */}
      {activeSpace === "personal" && (
        <div className="space-y-4">
          {/* Personal Bento Balance & Monthly Capsule Bars */}
          <div className="bg-white rounded-[28px] p-5 text-[#1F1B2E] space-y-4 shadow-[0_10px_28px_-12px_rgba(31,27,46,0.08)]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold text-[#7A7485]">
                      موجودی خالص {selectedMonth.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPrivacyBudgetModalOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EDE4FF] text-[10px] font-extrabold text-[#7B3FE4] cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3 stroke-[2]" />
                      <span>
                        {mySharing.shareNetSavings || mySharing.shareMonthlyBudgetPct || mySharing.sharePersonalIncome
                          ? "اشتراک محدود فعال"
                          : "کاملاً محرمانه"}
                      </span>
                    </button>
                  </div>
                  <h2 className="text-[24px] sm:text-[26px] font-black tracking-tight leading-tight text-[#1F1B2E] mt-1 truncate">
                    {new Intl.NumberFormat("fa-IR").format(personalStats.netSavings)}
                    <span className="text-xs font-bold text-[#7A7485] mr-1.5">تومان</span>
                  </h2>
                  {personalStats.safeMetrics.baseIncome > 0 && (
                    <span className="text-[11px] font-bold text-[#1A6329] block mt-0.5">
                      پول آزاد شخصی: {formatToman(personalStats.safeMetrics.safeToSpend)}
                    </span>
                  )}
              </div>
            </div>

            {/* 5 Vertical Pastel Pill Bars (Accurate for selected Jalali month) */}
            {(() => {
              const foodAmt = personalStats.expensesByCategory["غذا و خوراکی"] || 0;
              const funAmt = personalStats.expensesByCategory["تفریح و سفر"] || 0;
              const transAmt = personalStats.expensesByCategory["حمل و نقل و بنزین"] || 0;
              const shopAmt = personalStats.expensesByCategory["خرید و پوشاک"] || 0;
              const saveAmt = Math.max(0, personalStats.netSavings);
              const maxSlot = Math.max(foodAmt, funAmt, transAmt, shopAmt, saveAmt, 1);

              const toPct = (v: number, fallbackPct: number) =>
                v > 0 ? Math.min(94, Math.max(28, Math.round((v / maxSlot) * 92))) : fallbackPct;

              const capsuleSlots = [
                { label: "خوراک", pct: toPct(foodAmt, 38), amount: foodAmt, bg: "#C9F0FF" },
                { label: "تفریح", pct: toPct(funAmt, 52), amount: funAmt, bg: "#FFD8EC" },
                { label: "تردد", pct: toPct(transAmt, 32), amount: transAmt, bg: "#CCF7D1" },
                { label: "خرید", pct: toPct(shopAmt, 44), amount: shopAmt, bg: "#FFF0B3" },
                { label: "ذخیره", pct: toPct(saveAmt, 64), amount: saveAmt, bg: "#EDE4FF" }
              ];

              return (
                <div className="pt-1">
                  <div className="grid grid-cols-5 gap-2 items-end">
                    {capsuleSlots.map((slot, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1.5">
                        <div className="w-full h-30 rounded-[22px] bg-[#FAF6F0] p-1 flex flex-col justify-end overflow-hidden">
                          <div
                            className="w-full rounded-[18px] transition-all duration-500 flex flex-col items-center justify-center px-1 text-center"
                            style={{ height: `${slot.pct}%`, backgroundColor: slot.bg }}
                          >
                            <span className="text-[10px] font-black text-[#1F1B2E] leading-tight">
                              {formatShortToman(slot.amount)}
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] font-extrabold text-[#1F1B2E] truncate max-w-full">
                          {slot.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 2 Side-by-Side Pastel Income / Expense Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#CCF7D1]/70 p-4 rounded-[24px] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#1A6329]">درآمد {selectedMonth.label}</span>
                <div className="w-7 h-7 rounded-full bg-white/85 flex items-center justify-center text-[#1A6329]">
                  <TrendingUp className="w-3.5 h-3.5 stroke-[2.2]" />
                </div>
              </div>
              <h3 className="text-lg font-black text-[#1F1B2E] truncate" dir="ltr">
                +{new Intl.NumberFormat("fa-IR").format(personalStats.totalIncome)}
              </h3>
            </div>

            <div className="bg-[#FFD8EC]/70 p-4 rounded-[24px] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#942258]">هزینه {selectedMonth.label}</span>
                <div className="w-7 h-7 rounded-full bg-white/85 flex items-center justify-center text-[#942258]">
                  <TrendingDown className="w-3.5 h-3.5 stroke-[2.2]" />
                </div>
              </div>
              <h3 className="text-lg font-black text-[#1F1B2E] truncate" dir="ltr">
                -{new Intl.NumberFormat("fa-IR").format(personalStats.totalExpense)}
              </h3>
            </div>
          </div>

          {/* Action CTA + Quick Presets */}
          <div className="bg-white rounded-[28px] p-4 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)] space-y-3">
            <button
              type="button"
              onClick={() => openTxDrawerWithPreset({ type: "expense" })}
              className="w-full py-3.5 px-5 rounded-full bg-[#1F1B2E] hover:bg-[#2E2942] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ثبت تراکنش شخصی جدید</span>
            </button>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {QUICK_EXPENSE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    openTxDrawerWithPreset({
                      amount: p.amount,
                      category: p.category,
                      description: p.description,
                      type: "expense"
                    })
                  }
                  className="px-3 py-1.5 rounded-full bg-[#FAF6F0] hover:bg-[#FFF0B3] text-[#1F1B2E] text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Personal Fixed Bills */}
          {personalBills.length > 0 && (
            <div className="bg-white rounded-[28px] p-4 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)] space-y-2.5">
              <span className="text-xs font-black text-[#1F1B2E] block">تعهدات ثابت شخصی ({selectedMonth.label})</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {personalBills.map((bill) => {
                  const isPaid = bill.paidMonths.includes(selectedMonth.key);
                  return (
                    <div
                      key={bill.id}
                      className={`p-3 rounded-[20px] flex items-center justify-between gap-2 ${
                        isPaid ? "bg-[#CCF7D1]/50" : "bg-[#FAF6F0]"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className={`text-xs font-extrabold block truncate ${isPaid ? "line-through text-[#1A6329]" : "text-[#1F1B2E]"}`}>
                          {bill.title}
                        </span>
                        <span className="text-[10.5px] font-semibold text-[#7A7485]">
                          {formatShortToman(bill.amount)} • روز {toPersianDigits(bill.dueDay)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleBillPaid(bill)}
                        className={`px-3 py-1.5 rounded-full text-[10.5px] font-extrabold cursor-pointer shrink-0 ${
                          isPaid ? "bg-white text-[#1A6329]" : "bg-[#1F1B2E] text-white"
                        }`}
                      >
                        {isPaid ? "پرداخت شد ✓" : "ثبت پرداخت"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Budget Breakdown & Ring Chart (Monthly) */}
          <div className="bg-white p-5 rounded-[28px] space-y-5 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-black text-[#1F1B2E]">بودجه دسته‌بندی‌های {selectedMonth.label}</h3>
              <button
                type="button"
                onClick={() => setPrivacyBudgetModalOpen(true)}
                className="px-3.5 py-1.5 bg-[#FFF0B3] text-[#1F1B2E] rounded-full text-xs font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <span>تنظیم سقف‌ها</span>
                <ChevronDown className="w-3.5 h-3.5 stroke-[2]" />
              </button>
            </div>

            <div className="space-y-3.5">
              {FINANCE_CATEGORIES.map((cat) => {
                const spent = personalStats.expensesByCategory[cat.name] || 0;
                const limit = Number(budget?.budgets?.[cat.name]) || 0;
                const percent =
                  limit > 0
                    ? Math.min(100, Math.round((spent / limit) * 100))
                    : personalStats.totalExpense > 0
                    ? Math.min(100, Math.round((spent / personalStats.totalExpense) * 100))
                    : 0;
                const isOverBudget = limit > 0 && spent > limit;
                const CategoryIcon = cat.Icon;

                return (
                  <div key={cat.id} className="flex items-center gap-3 py-0.5">
                    <div className={`w-9 h-9 rounded-[14px] ${cat.pastelBg} text-[#1F1B2E] flex items-center justify-center shrink-0`}>
                      <CategoryIcon className="w-4 h-4 stroke-[2]" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-extrabold text-[#1F1B2E] truncate">{cat.name}</span>
                        <span className="text-[11px] font-semibold text-[#7A7485]">
                          {new Intl.NumberFormat("fa-IR").format(spent)} ت
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#FAF6F0] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.max(spent > 0 ? 10 : 0, percent)}%`,
                            backgroundColor: isOverBudget ? "#FF8080" : "#5ED46A"
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-left shrink-0 min-w-[52px]">
                      <span className={`text-xs font-black ${isOverBudget ? "text-[#D94E4E]" : "text-[#1F1B2E]"}`}>
                        {toPersianDigits(percent)}٪
                      </span>
                      <span className="text-[9.5px] text-[#7A7485] block font-medium">
                        {limit > 0 ? "از سقف" : "از خرج"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-[#FAF6F0] rounded-[24px] p-5 flex flex-col items-center justify-center gap-4">
              <span className="text-xs font-bold text-[#7A7485]">سهم دسته‌بندی هزینه‌های {selectedMonth.label}</span>
              {personalStats.totalExpense > 0 ? (
                <>
                  <div className="relative w-40 h-40 flex items-center justify-center">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 160 160">
                      <circle cx="80" cy="80" r="62" fill="none" stroke="#EFEAE0" strokeWidth="16" />
                      {(() => {
                        const r = 62;
                        const circ = 2 * Math.PI * r;
                        const activeCats = FINANCE_CATEGORIES.filter(
                          (c) => (personalStats.expensesByCategory[c.name] || 0) > 0
                        );
                        const gapLen = activeCats.length > 1 ? 8 : 0;
                        let cumulative = 0;

                        return activeCats.map((cat) => {
                          const spent = personalStats.expensesByCategory[cat.name] || 0;
                          const rawLen = (spent / personalStats.totalExpense) * circ;
                          const segLen = Math.max(4, rawLen - gapLen);
                          const offset = -cumulative;
                          cumulative += rawLen;

                          return (
                            <circle
                              key={cat.id}
                              cx="80"
                              cy="80"
                              r={r}
                              fill="none"
                              stroke={cat.pastelHex}
                              strokeWidth="16"
                              strokeDasharray={`${segLen} ${circ}`}
                              strokeDashoffset={offset}
                              strokeLinecap="round"
                            />
                          );
                        });
                      })()}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                      <span className="text-[10px] font-semibold text-[#7A7485]">جمع هزینه‌ها</span>
                      <span className="text-sm font-black text-[#1F1B2E] mt-0.5 truncate max-w-[100px]">
                        {new Intl.NumberFormat("fa-IR").format(personalStats.totalExpense)}
                      </span>
                      <span className="text-[10px] text-[#7A7485]">تومان</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-5 flex flex-col items-center text-center text-[#7A7485] gap-2">
                  <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center text-[#7B3FE4] shadow-xs">
                    <BarChart2 className="w-5 h-5 stroke-[1.8]" />
                  </div>
                  <p className="text-xs font-bold text-[#1F1B2E]">در این ماه هزینه‌ای ثبت نشده</p>
                </div>
              )}
            </div>
          </div>

          {/* Personal Monthly Transactions Ledger */}
          <div className="bg-white p-5 rounded-[28px] space-y-4 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
            <div className="flex flex-col gap-3">
              <h3 className="text-[15px] font-black text-[#1F1B2E]">دفترچه شخصی {selectedMonth.label}</h3>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex p-1 bg-[#FAF6F0] rounded-full">
                  {(["all", "expense", "income"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSelectedFilterType(f)}
                      className={`px-3 py-1.5 text-[11px] font-extrabold rounded-full cursor-pointer transition-all ${
                        selectedFilterType === f ? "bg-white text-[#1F1B2E] shadow-xs" : "text-[#7A7485]"
                      }`}
                    >
                      {f === "all" ? "همه" : f === "expense" ? "هزینه‌ها" : "درآمدها"}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <select
                    value={selectedFilterCategory}
                    onChange={(e) => setSelectedFilterCategory(e.target.value)}
                    className="appearance-none bg-[#FAF6F0] text-[#1F1B2E] rounded-full pl-8 pr-3.5 py-2 text-[11px] font-extrabold outline-none cursor-pointer"
                  >
                    <option value="all">همه دسته‌ها</option>
                    {FINANCE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.name}>{cat.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#7A7485] absolute left-2.5 top-2.5 pointer-events-none" />
                </div>
              </div>
            </div>

            {filteredPersonalTransactions.length > 0 ? (
              <div className="divide-y divide-[#1F1B2E]/6">
                {filteredPersonalTransactions.map((item, idx) => {
                  const categoryInfo =
                    FINANCE_CATEGORIES.find((c) => c.name === item.category) ||
                    FINANCE_CATEGORIES[FINANCE_CATEGORIES.length - 1];
                  const isExpense = item.type === "expense";
                  const ItemIcon = categoryInfo.Icon;

                  return (
                    <div
                      key={`${item.id || "tx"}-${idx}`}
                      className="py-3 flex items-center justify-between gap-2.5 hover:bg-[#FAF6F0]/60 px-2 rounded-[18px] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-[14px] ${categoryInfo.pastelBg} text-[#1F1B2E] flex items-center justify-center shrink-0`}>
                          <ItemIcon className="w-4 h-4 stroke-[2]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-[#1F1B2E] truncate">{item.category}</span>
                            <span className="text-[10.5px] text-[#7A7485] font-medium shrink-0">
                              {formatPersianDate(item.date)}
                            </span>
                          </div>
                          {item.description && (
                            <p className="text-[11px] text-[#7A7485] truncate mt-0.5">{item.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs sm:text-sm font-black ${isExpense ? "text-[#1F1B2E]" : "text-[#1A6329]"}`}>
                          {isExpense ? "− " : "+ "}
                          {new Intl.NumberFormat("fa-IR").format(item.amount)}
                          <span className="text-[10px] font-semibold text-[#7A7485] mr-1">ت</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteConfirm({ id: item.id, scope: "personal", label: item.description || item.category })
                          }
                          className="w-8 h-8 rounded-full hover:bg-[#FFE5E5] text-[#969084] hover:text-[#D94E4E] flex items-center justify-center cursor-pointer"
                          title="حذف تراکنش"
                        >
                          <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-[#7A7485] flex flex-col items-center gap-2">
                <div className="w-11 h-11 rounded-full bg-[#FAF6F0] flex items-center justify-center text-[#7B3FE4]">
                  <Wallet className="w-5 h-5 stroke-[1.8]" />
                </div>
                <p className="text-xs font-bold text-[#1F1B2E]">در این ماه تراکنش شخصی ثبت نشده</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- DELETE CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {deleteConfirm && (
          <div className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-[#FAF6F0] rounded-[30px] w-full max-w-[380px] p-6 text-center space-y-4 shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)]"
              dir="rtl"
            >
              <div className="w-14 h-14 bg-[#FFD8EC] text-[#942258] rounded-full flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6 stroke-[2]" />
              </div>
              <h4 className="text-base font-black text-[#1F1B2E]">حذف {deleteConfirm.label}</h4>
              <p className="text-xs text-[#7A7485] leading-relaxed font-semibold">
                آیا از حذف این مورد مطمئن هستید؟ این عملیات قابل بازگشت نیست.
              </p>
              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="flex-1 py-3 rounded-full bg-white text-[#1F1B2E] text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="flex-1 py-3 rounded-full bg-[#1F1B2E] text-white text-xs font-extrabold cursor-pointer"
                >
                  بله، حذف شود
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODULAR SHARED & PERSONAL MODALS --- */}
      <AnimatePresence>
        {txModalOpen && (
          <TransactionDrawerModal
            isOpen={txModalOpen}
            onClose={() => setTxModalOpen(false)}
            mode={activeSpace}
            myUid={userProfile.uid}
            myName={userProfile.displayName}
            partnerUid={partnerUid}
            partnerName={partnerName}
            initialPreset={txPresetSeed}
            onSubmitShared={handleAddSharedTransaction}
            onSubmitPersonal={handleAddPersonalTransaction}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {goalModalOpen && (
          <SavingGoalModal
            isOpen={goalModalOpen}
            onClose={() => setGoalModalOpen(false)}
            editingGoal={editingGoal}
            wishlistItems={wishlistItems}
            onSaveGoal={handleSaveGoal}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {contributeTargetGoal && (
          <ContributeGoalModal
            goal={contributeTargetGoal}
            onClose={() => setContributeTargetGoal(null)}
            partnerName={partnerName}
            hasPartner={Boolean(partnerUid)}
            onContribute={handleContributeGoal}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {billsModalOpen && (
          <RecurringBillsModal
            isOpen={billsModalOpen}
            onClose={() => setBillsModalOpen(false)}
            bills={recurringBills}
            defaultScope={activeSpace}
            onSaveBill={handleSaveBill}
            onDeleteBill={handleDeleteBill}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {privacyBudgetModalOpen && (
          <FinancePrivacyBudgetModal
            isOpen={privacyBudgetModalOpen}
            onClose={() => setPrivacyBudgetModalOpen(false)}
            partnerName={partnerName}
            sharing={mySharing}
            personalIncomeGoal={budget?.monthlyIncomeGoal || 0}
            personalBudgets={budget?.budgets || {}}
            onSaveAll={handleSavePrivacyAndBudgets}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {wrappedModalOpen && (
          <MonthlyWrappedModal
            isOpen={wrappedModalOpen}
            onClose={() => setWrappedModalOpen(false)}
            monthLabel={selectedMonth.label}
            wrapped={monthlyWrapped}
            partnerName={partnerName}
            hasPartner={Boolean(partnerUid)}
            onInviteMoneyDate={() => {
              if (onSendFinancePoke) {
                onSendFinancePoke(
                  `${userProfile.displayName} دعوتت کرده با هم قرار ۵ دقیقه‌ای مالی ${selectedMonth.label} رو مرور کنید! ☕💰`
                );
              }
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
