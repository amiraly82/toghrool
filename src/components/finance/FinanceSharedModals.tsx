import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Check,
  Sparkles,
  PiggyBank,
  Heart,
  ShieldCheck,
  CalendarClock,
  Trash2,
  ChevronDown,
  Utensils,
  Car,
  ShoppingBag,
  Home,
  Compass,
  HeartPulse,
  Gift,
  Layers,
  Send
} from "lucide-react";
import {
  CoupleSavingGoal,
  FinanceSharingSettings,
  RecurringBill,
  SavingGoalColorTheme,
  SharedSplitMode,
  WishlistItem
} from "../../types";
import { MonthlyWrappedResult, suggestCategoryFromText } from "../../utils/financeEngine";
import { toPersianDigits, toGregorianIsoString } from "../../utils/jalali";
import JalaliDatePicker from "../JalaliDatePicker";
import { ToghroolArtwork } from "../ToghroolMascot";

export const FINANCE_CATEGORIES = [
  { id: "food", name: "غذا و خوراکی", pastelHex: "#FFF0B3", pastelBg: "bg-[#FFF0B3]", Icon: Utensils },
  { id: "transport", name: "حمل و نقل و بنزین", pastelHex: "#C9F0FF", pastelBg: "bg-[#C9F0FF]", Icon: Car },
  { id: "clothing", name: "خرید و پوشاک", pastelHex: "#FFD8EC", pastelBg: "bg-[#FFD8EC]", Icon: ShoppingBag },
  { id: "housing", name: "قبوض و اجاره خانه", pastelHex: "#CCF7D1", pastelBg: "bg-[#CCF7D1]", Icon: Home },
  { id: "entertainment", name: "تفریح و سفر", pastelHex: "#EDE4FF", pastelBg: "bg-[#EDE4FF]", Icon: Compass },
  { id: "health", name: "درمان و سلامت", pastelHex: "#DDF7E3", pastelBg: "bg-[#DDF7E3]", Icon: HeartPulse },
  { id: "gifts", name: "هدیه و خیریه", pastelHex: "#FFE4D6", pastelBg: "bg-[#FFE4D6]", Icon: Gift },
  { id: "other", name: "متفرقه", pastelHex: "#EFECE6", pastelBg: "bg-[#EFECE6]", Icon: Layers }
];

export const QUICK_EXPENSE_PRESETS = [
  { id: "cafe", label: "☕ کافه", shortLabel: "☕ کافه ۱۵۰ت", amount: 150000, category: "غذا و خوراکی", description: "کافه و قهوه" },
  { id: "grocery", label: "🛒 خرید خانه", shortLabel: "🛒 خرید خانه ۴۰۰ت", amount: 400000, category: "غذا و خوراکی", description: "خرید سوپرمارکت" },
  { id: "ride", label: "🚕 تردد", shortLabel: "🚕 تردد ۱۰۰ت", amount: 100000, category: "حمل و نقل و بنزین", description: "تردد و اسنپ" },
  { id: "dinner", label: "🍕 شام دونفره", shortLabel: "🍕 شام ۵۰۰ت", amount: 500000, category: "غذا و خوراکی", description: "قرار شام دونفره" },
  { id: "gift", label: "🎁 هدیه", shortLabel: "🎁 هدیه ۳۰۰ت", amount: 300000, category: "هدیه و خیریه", description: "هدیه و سوپرایز" }
];

export const GOAL_COLOR_THEMES: Record<
  SavingGoalColorTheme,
  { label: string; cardBg: string; barMain: string; badgeBg: string; badgeText: string }
> = {
  lavender: { label: "یاسی", cardBg: "bg-[#EDE4FF]/70", barMain: "#7B3FE4", badgeBg: "bg-white/90", badgeText: "text-[#7B3FE4]" },
  pink: { label: "صورتی", cardBg: "bg-[#FFD8EC]/70", barMain: "#D9468F", badgeBg: "bg-white/90", badgeText: "text-[#942258]" },
  mint: { label: "نعنایی", cardBg: "bg-[#CCF7D1]/70", barMain: "#22A958", badgeBg: "bg-white/90", badgeText: "text-[#1A6329]" },
  yellow: { label: "کرمی", cardBg: "bg-[#FFF0B3]/75", barMain: "#D99B00", badgeBg: "bg-white/90", badgeText: "text-[#7A5B00]" },
  sky: { label: "آسمانی", cardBg: "bg-[#C9F0FF]/70", barMain: "#2088C2", badgeBg: "bg-white/90", badgeText: "text-[#1D5B8A]" }
};

export function formatToman(val: number): string {
  return `${new Intl.NumberFormat("fa-IR").format(Math.round(val))} تومان`;
}

export function formatCommaNumericInput(rawInput: string): string {
  const normalized = rawInput
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/\D/g, "");
  if (!normalized) return "";
  return new Intl.NumberFormat("en-US").format(parseInt(normalized, 10));
}

export function parseCommaNumericInput(formatted: string): number {
  const normalized = formatted
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/,/g, "");
  const num = parseFloat(normalized);
  return isNaN(num) ? 0 : num;
}

const WISHLIST_EMOJI_MAP: Record<string, string> = {
  trip: "✈️",
  buy: "🎁",
  place: "☕",
  book: "📚",
  movie: "🎬"
};

/* ------------------------------------------------------------------------- */
/* 1. TRANSACTION DRAWER MODAL (Shared or Personal + Quick Presets)          */
/* ------------------------------------------------------------------------- */
export interface TransactionPresetSeed {
  amount?: number;
  category?: string;
  description?: string;
  type?: "expense" | "income";
  splitMode?: SharedSplitMode;
}

interface TransactionDrawerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "shared" | "personal";
  myUid: string;
  myName: string;
  partnerUid?: string;
  partnerName: string;
  initialPreset?: TransactionPresetSeed | null;
  onSubmitShared: (payload: {
    amount: number;
    category: string;
    description: string;
    date: string;
    type: "expense" | "income";
    paidByUid: string;
    paidByName: string;
    splitMode: SharedSplitMode;
    payerSharePercent: number;
  }) => Promise<void>;
  onSubmitPersonal: (payload: {
    amount: number;
    category: string;
    description: string;
    date: string;
    type: "expense" | "income";
  }) => Promise<void>;
}

export const TransactionDrawerModal: React.FC<TransactionDrawerModalProps> = ({
  isOpen,
  onClose,
  mode,
  myUid,
  myName,
  partnerUid,
  partnerName,
  initialPreset,
  onSubmitShared,
  onSubmitPersonal
}) => {
  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [amountStr, setAmountStr] = useState("");
  const [category, setCategory] = useState(FINANCE_CATEGORIES[0].name);
  const [manualCategory, setManualCategory] = useState(false);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(() => toGregorianIsoString(new Date()));
  const [paidByUid, setPaidByUid] = useState(myUid);
  const [splitMode, setSplitMode] = useState<SharedSplitMode>("equal");
  const [payerSharePercent, setPayerSharePercent] = useState(50);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLocalError(null);
    setSubmitting(false);
    setDate(toGregorianIsoString(new Date()));
    setPaidByUid(myUid);
    setPayerSharePercent(50);
    setManualCategory(Boolean(initialPreset?.category));
    setTxType(initialPreset?.type ?? "expense");
    setAmountStr(
      initialPreset?.amount
        ? new Intl.NumberFormat("en-US").format(initialPreset.amount)
        : ""
    );
    setCategory(initialPreset?.category || FINANCE_CATEGORIES[0].name);
    setDescription(initialPreset?.description || "");
    setSplitMode(initialPreset?.splitMode || "equal");
  }, [isOpen, initialPreset, myUid]);

  if (!isOpen) return null;

  const applyQuickChip = (preset: (typeof QUICK_EXPENSE_PRESETS)[number]) => {
    setTxType("expense");
    setAmountStr(new Intl.NumberFormat("en-US").format(preset.amount));
    setCategory(preset.category);
    setDescription(preset.description);
    setManualCategory(true);
  };

  const handleDescriptionChange = (val: string) => {
    setDescription(val);
    if (!manualCategory) {
      const suggested = suggestCategoryFromText(val);
      if (suggested) setCategory(suggested);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseCommaNumericInput(amountStr);
    if (numAmount <= 0) {
      setLocalError("لطفاً مبلغ معتبری وارد کنید.");
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      if (mode === "shared") {
        const effectiveSplit: SharedSplitMode =
          paidByUid === "shared_pot" ? "shared_pot" : txType === "income" ? "shared_pot" : splitMode;
        const paidName =
          paidByUid === "shared_pot"
            ? "صندوق مشترک"
            : paidByUid === myUid
            ? myName
            : partnerName;
        await onSubmitShared({
          amount: numAmount,
          category,
          description: description.trim(),
          date,
          type: txType,
          paidByUid,
          paidByName: paidName,
          splitMode: effectiveSplit,
          payerSharePercent: effectiveSplit === "custom" ? payerSharePercent : effectiveSplit === "gift" ? 100 : 50
        });
      } else {
        await onSubmitPersonal({
          amount: numAmount,
          category,
          description: description.trim(),
          date,
          type: txType
        });
      }
      onClose();
    } catch (err: any) {
      setLocalError(err?.message || "ثبت تراکنش با خطا مواجه شد.");
    } finally {
      setSubmitting(false);
    }
  };

  const effectivePartnerUid = partnerUid || "__partner__";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-lg w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right overflow-y-auto max-h-[90vh] no-scrollbar text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="w-12 h-1.5 bg-[#1F1B2E]/15 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                mode === "shared" ? "bg-[#EDE4FF] text-[#7B3FE4]" : "bg-[#FFD8EC] text-[#942258]"
              }`}
            >
              <Sparkles className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#1F1B2E]">
                {mode === "shared" ? "ثبت در صندوق مشترک ما" : "ثبت در جیب شخصی من"}
              </h3>
              <p className="text-[11px] font-semibold text-[#7A7485]">
                {mode === "shared"
                  ? "هر دو نفر می‌بینند و تراز خودکار محاسبه می‌شود"
                  : "کاملاً محرمانه و فقط قابل مشاهده برای شما"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white hover:bg-[#F3EEE6] flex items-center justify-center text-[#1F1B2E] cursor-pointer shadow-xs"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        {/* 1-Tap Quick Presets */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {QUICK_EXPENSE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyQuickChip(p)}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-[#FFF0B3] text-[#1F1B2E] text-[11px] font-extrabold whitespace-nowrap shrink-0 shadow-xs cursor-pointer transition-colors"
            >
              {p.shortLabel}
            </button>
          ))}
        </div>

        {localError && (
          <div className="bg-[#FFE5E5] text-[#8F1F2E] text-xs font-bold p-3 rounded-[18px]">
            {localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Expense / Income Toggle */}
          <div className="grid grid-cols-2 gap-1.5 bg-white p-1.5 rounded-full shadow-xs">
            <button
              type="button"
              onClick={() => setTxType("expense")}
              className={`py-2 text-xs rounded-full font-extrabold transition-all cursor-pointer ${
                txType === "expense" ? "bg-[#FFD8EC] text-[#1F1B2E]" : "text-[#7A7485]"
              }`}
            >
              {mode === "shared" ? "هزینه مشترک" : "هزینه شخصی"}
            </button>
            <button
              type="button"
              onClick={() => setTxType("income")}
              className={`py-2 text-xs rounded-full font-extrabold transition-all cursor-pointer ${
                txType === "income" ? "bg-[#CCF7D1] text-[#1F1B2E]" : "text-[#7A7485]"
              }`}
            >
              {mode === "shared" ? "شارژ صندوق ما" : "درآمد شخصی"}
            </button>
          </div>

          {/* Amount */}
          <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
            <label className="text-xs font-extrabold text-[#1F1B2E] block">مبلغ (تومان)</label>
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="مثال: ۴۵۰,۰۰۰"
              value={amountStr}
              onChange={(e) => setAmountStr(formatCommaNumericInput(e.target.value))}
              className="w-full bg-[#FAF6F0] rounded-[16px] px-4 py-2.5 text-sm font-black text-[#1F1B2E] placeholder:text-[#7A7485] text-right outline-none"
            />
          </div>

          {/* Description + Auto-suggest Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
              <label className="text-xs font-extrabold text-[#1F1B2E] block">توضیح کوتاه</label>
              <input
                type="text"
                placeholder="مثال: اسنپ، کافه، اجاره..."
                value={description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                className="w-full bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-bold text-[#1F1B2E] placeholder:text-[#7A7485] outline-none"
              />
            </div>

            <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
              <label className="text-xs font-extrabold text-[#1F1B2E] block">دسته‌بندی</label>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setManualCategory(true);
                  }}
                  className="w-full appearance-none bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-bold text-[#1F1B2E] outline-none cursor-pointer"
                >
                  {FINANCE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#7A7485] stroke-[2] absolute left-3 top-2.5 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Shared Payer & Split Options */}
          {mode === "shared" && (
            <div className="bg-white rounded-[22px] p-4 shadow-xs space-y-3">
              <div>
                <label className="text-xs font-extrabold text-[#1F1B2E] block mb-2">
                  {txType === "income" ? "کی به صندوق واریز کرد؟" : "کی پرداخت کرد؟"}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaidByUid(myUid);
                      if (splitMode === "shared_pot") setSplitMode("equal");
                    }}
                    className={`py-2 px-2 rounded-full text-[11px] font-extrabold transition-all cursor-pointer truncate ${
                      paidByUid === myUid ? "bg-[#1F1B2E] text-white" : "bg-[#FAF6F0] text-[#1F1B2E]"
                    }`}
                  >
                    من ({myName})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaidByUid(effectivePartnerUid);
                      if (splitMode === "shared_pot") setSplitMode("equal");
                    }}
                    className={`py-2 px-2 rounded-full text-[11px] font-extrabold transition-all cursor-pointer truncate ${
                      paidByUid === effectivePartnerUid ? "bg-[#1F1B2E] text-white" : "bg-[#FAF6F0] text-[#1F1B2E]"
                    }`}
                  >
                    {partnerName}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaidByUid("shared_pot");
                      setSplitMode("shared_pot");
                    }}
                    className={`py-2 px-2 rounded-full text-[11px] font-extrabold transition-all cursor-pointer truncate ${
                      paidByUid === "shared_pot" ? "bg-[#7B3FE4] text-white" : "bg-[#EDE4FF]/70 text-[#7B3FE4]"
                    }`}
                  >
                    صندوق مشترک
                  </button>
                </div>
              </div>

              {txType === "expense" && paidByUid !== "shared_pot" && (
                <div className="pt-2 border-t border-[#1F1B2E]/6 space-y-2.5">
                  <label className="text-xs font-extrabold text-[#1F1B2E] block">نحوه سهم‌بندی:</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode("equal");
                        setPayerSharePercent(50);
                      }}
                      className={`py-2 rounded-full text-[11px] font-extrabold cursor-pointer ${
                        splitMode === "equal" ? "bg-[#FFF0B3] text-[#1F1B2E] ring-2 ring-[#7B3FE4]/30" : "bg-[#FAF6F0] text-[#7A7485]"
                      }`}
                    >
                      ۵۰/۵۰ مساوی
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode("custom");
                        if (payerSharePercent === 50 || payerSharePercent === 100) setPayerSharePercent(70);
                      }}
                      className={`py-2 rounded-full text-[11px] font-extrabold cursor-pointer ${
                        splitMode === "custom" ? "bg-[#C9F0FF] text-[#1F1B2E] ring-2 ring-[#7B3FE4]/30" : "bg-[#FAF6F0] text-[#7A7485]"
                      }`}
                    >
                      نسبتی (درصدی)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode("gift");
                        setPayerSharePercent(100);
                      }}
                      className={`py-2 rounded-full text-[11px] font-extrabold cursor-pointer ${
                        splitMode === "gift" ? "bg-[#FFD8EC] text-[#942258] ring-2 ring-[#942258]/25" : "bg-[#FAF6F0] text-[#7A7485]"
                      }`}
                    >
                      مهمون ❤️
                    </button>
                  </div>

                  {splitMode === "custom" && (
                    <div className="bg-[#FAF6F0] p-3 rounded-[18px] space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>سهم پرداخت‌کننده: {toPersianDigits(payerSharePercent)}٪</span>
                        <span className="text-[#7B3FE4]">سهم پارتنر: {toPersianDigits(100 - payerSharePercent)}٪</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={90}
                        step={5}
                        value={payerSharePercent}
                        onChange={(e) => setPayerSharePercent(parseInt(e.target.value, 10))}
                        className="w-full h-2 bg-[#EDE4FF] rounded-full appearance-none cursor-pointer accent-[#7B3FE4]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Date Picker */}
          <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
            <label className="text-xs font-extrabold text-[#1F1B2E] block">تاریخ</label>
            <JalaliDatePicker value={date} onChange={setDate} placeholder="انتخاب تاریخ..." />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-extrabold rounded-full transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? "در حال ذخیره..."
              : mode === "shared"
              ? "ثبت در صندوق مشترک ✨"
              : "ذخیره در جیب شخصی"}
          </button>
        </form>
      </motion.div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* 2. SAVING GOAL MODAL (Create/Edit + Connect Directly to Wishlist)         */
/* ------------------------------------------------------------------------- */
interface SavingGoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingGoal: CoupleSavingGoal | null;
  wishlistItems: WishlistItem[];
  onSaveGoal: (payload: {
    id?: string;
    title: string;
    emoji: string;
    colorTheme: SavingGoalColorTheme;
    targetAmount: number;
    currentAmount?: number;
    targetDate?: string | null;
    wishlistItemId?: string | null;
  }) => Promise<void>;
}

const GOAL_EMOJIS = ["✈️", "🏠", "💍", "🚗", "🎮", "🌴", "🎁", "🐷"];

export const SavingGoalModal: React.FC<SavingGoalModalProps> = ({
  isOpen,
  onClose,
  editingGoal,
  wishlistItems,
  onSaveGoal
}) => {
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("✈️");
  const [colorTheme, setColorTheme] = useState<SavingGoalColorTheme>("lavender");
  const [targetAmountStr, setTargetAmountStr] = useState("");
  const [initialAmountStr, setInitialAmountStr] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [wishlistItemId, setWishlistItemId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLocalError(null);
    setSubmitting(false);
    if (editingGoal) {
      setTitle(editingGoal.title);
      setEmoji(editingGoal.emoji || "🐷");
      setColorTheme(editingGoal.colorTheme || "lavender");
      setTargetAmountStr(new Intl.NumberFormat("en-US").format(editingGoal.targetAmount));
      setInitialAmountStr("");
      setTargetDate(editingGoal.targetDate || "");
      setWishlistItemId(editingGoal.wishlistItemId || null);
    } else {
      setTitle("");
      setEmoji("✈️");
      setColorTheme("lavender");
      setTargetAmountStr("");
      setInitialAmountStr("");
      setTargetDate("");
      setWishlistItemId(null);
    }
  }, [isOpen, editingGoal]);

  if (!isOpen) return null;

  const openWishes = wishlistItems.filter((w) => !w.isCompleted).slice(0, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmt = parseCommaNumericInput(targetAmountStr);
    const initialAmt = parseCommaNumericInput(initialAmountStr);
    if (!title.trim() || targetAmt <= 0) {
      setLocalError("عنوان قلک و مبلغ هدف معتبر الزامی است.");
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      await onSaveGoal({
        id: editingGoal?.id,
        title: title.trim(),
        emoji,
        colorTheme,
        targetAmount: targetAmt,
        currentAmount: editingGoal ? undefined : initialAmt,
        targetDate: targetDate || null,
        wishlistItemId
      });
      onClose();
    } catch (err: any) {
      setLocalError(err?.message || "خطا در ذخیره قلک هدف.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-lg w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right overflow-y-auto max-h-[90vh] no-scrollbar text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="w-12 h-1.5 bg-[#1F1B2E]/15 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[14px] bg-[#FFF0B3] text-[#7A5B00] flex items-center justify-center shrink-0">
              <PiggyBank className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#1F1B2E]">
                {editingGoal ? "ویرایش قلک مشترک" : "ساخت قلک هدف دونفره"}
              </h3>
              <p className="text-[11px] font-semibold text-[#7A7485]">
                با هم برای رویاها و برنامه‌های آینده پس‌انداز کنید
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-[#1F1B2E] cursor-pointer shadow-xs"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        {/* Connect directly from Wishlist */}
        {openWishes.length > 0 && (
          <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-2">
            <span className="text-[11px] font-extrabold text-[#7B3FE4] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>اتصال مستقیم به یک آرزو (۱ کلیکی):</span>
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {openWishes.map((w) => {
                const selected = wishlistItemId === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      if (selected) {
                        setWishlistItemId(null);
                      } else {
                        setWishlistItemId(w.id);
                        setTitle(w.title);
                        if (WISHLIST_EMOJI_MAP[w.category]) setEmoji(WISHLIST_EMOJI_MAP[w.category]);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                      selected
                        ? "bg-[#7B3FE4] text-white"
                        : "bg-[#EDE4FF]/65 text-[#1F1B2E] hover:bg-[#EDE4FF]"
                    }`}
                  >
                    {WISHLIST_EMOJI_MAP[w.category] || "✨"} {w.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {localError && (
          <div className="bg-[#FFE5E5] text-[#8F1F2E] text-xs font-bold p-3 rounded-[18px]">
            {localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="bg-white rounded-[22px] p-4 shadow-xs space-y-3">
            <div>
              <label className="text-xs font-extrabold text-[#1F1B2E] block mb-1.5">عنوان هدف / قلک</label>
              <input
                type="text"
                required
                placeholder="مثال: سفر بهار شمال، خرید تلویزیون..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-[#FAF6F0] rounded-[16px] px-4 py-2.5 text-xs font-bold text-[#1F1B2E] outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {GOAL_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEmoji(em)}
                    className={`w-9 h-9 rounded-[12px] text-base flex items-center justify-center cursor-pointer transition-all ${
                      emoji === em ? "bg-[#1F1B2E] scale-105" : "bg-[#FAF6F0]"
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {(Object.keys(GOAL_COLOR_THEMES) as SavingGoalColorTheme[]).map((themeKey) => (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => setColorTheme(themeKey)}
                    title={GOAL_COLOR_THEMES[themeKey].label}
                    className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                      GOAL_COLOR_THEMES[themeKey].cardBg
                    } ${colorTheme === themeKey ? "ring-2 ring-[#1F1B2E] scale-110" : ""}`}
                    style={{ backgroundColor: GOAL_COLOR_THEMES[themeKey].barMain }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
              <label className="text-xs font-extrabold text-[#1F1B2E] block">مبلغ هدف (تومان)</label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="مثال: ۲۰,۰۰۰,۰۰۰"
                value={targetAmountStr}
                onChange={(e) => setTargetAmountStr(formatCommaNumericInput(e.target.value))}
                className="w-full bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-black text-[#1F1B2E] outline-none"
              />
            </div>

            {!editingGoal && (
              <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
                <label className="text-xs font-extrabold text-[#1F1B2E] block">موجودی اولیه (اختیاری)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="مثال: ۲,۰۰۰,۰۰۰"
                  value={initialAmountStr}
                  onChange={(e) => setInitialAmountStr(formatCommaNumericInput(e.target.value))}
                  className="w-full bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-bold text-[#1F1B2E] outline-none"
                />
              </div>
            )}
          </div>

          <div className="bg-white rounded-[22px] p-3.5 shadow-xs space-y-1">
            <label className="text-xs font-extrabold text-[#1F1B2E] block">
              تاریخ هدف (اختیاری — برای محاسبه سهم ماهانه)
            </label>
            <JalaliDatePicker value={targetDate} onChange={setTargetDate} placeholder="انتخاب تاریخ هدف..." />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-extrabold rounded-full transition-all cursor-pointer disabled:opacity-50"
          >
            {submitting ? "در حال ذخیره..." : editingGoal ? "ذخیره تغییرات قلک" : "ساخت قلک مشترک 🎉"}
          </button>
        </form>
      </motion.div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* 3. CONTRIBUTE GOAL MODAL (Quick Top-up + Partner Cheer Notification)      */
/* ------------------------------------------------------------------------- */
interface ContributeGoalModalProps {
  goal: CoupleSavingGoal | null;
  onClose: () => void;
  partnerName: string;
  hasPartner: boolean;
  onContribute: (payload: {
    goalId: string;
    amount: number;
    note: string;
    notifyPartner: boolean;
  }) => Promise<void>;
}

const DEPOSIT_CHIPS = [
  { label: "+۲۰۰ هزار", value: 200000 },
  { label: "+۵۰۰ هزار", value: 500000 },
  { label: "+۱ میلیون", value: 1000000 },
  { label: "+۲ میلیون", value: 2000000 }
];

export const ContributeGoalModal: React.FC<ContributeGoalModalProps> = ({
  goal,
  onClose,
  partnerName,
  hasPartner,
  onContribute
}) => {
  const [amountStr, setAmountStr] = useState("500,000");
  const [note, setNote] = useState("");
  const [notifyPartner, setNotifyPartner] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!goal) return;
    setAmountStr("500,000");
    setNote("");
    setNotifyPartner(true);
    setSubmitting(false);
  }, [goal]);

  if (!goal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseCommaNumericInput(amountStr);
    if (amt <= 0) return;
    setSubmitting(true);
    try {
      await onContribute({
        goalId: goal.id,
        amount: amt,
        note: note.trim(),
        notifyPartner: hasPartner && notifyPartner
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-md w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
          <div className="flex items-center gap-2.5">
            <div className="w-11 h-11 rounded-[16px] bg-[#CCF7D1] flex items-center justify-center text-xl">
              {goal.emoji}
            </div>
            <div>
              <h3 className="text-base font-black text-[#1F1B2E]">شارژ قلک «{goal.title}»</h3>
              <p className="text-[11px] font-semibold text-[#7A7485]">
                باقی‌مانده تا هدف: {formatToman(remaining)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center cursor-pointer shadow-xs"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-4 gap-1.5">
            {DEPOSIT_CHIPS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setAmountStr(new Intl.NumberFormat("en-US").format(c.value))}
                className="py-2 rounded-full bg-white hover:bg-[#FFF0B3] text-[#1F1B2E] text-[11px] font-extrabold shadow-xs cursor-pointer transition-colors"
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-[22px] p-4 shadow-xs space-y-2.5">
            <div>
              <label className="text-xs font-extrabold block mb-1">مبلغ واریز (تومان)</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(formatCommaNumericInput(e.target.value))}
                className="w-full bg-[#FAF6F0] rounded-[16px] px-4 py-2.5 text-sm font-black text-[#1F1B2E] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-extrabold block mb-1">یادداشت کوتاه (اختیاری)</label>
              <input
                type="text"
                placeholder="مثال: پس‌انداز آخر هفته"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full bg-[#FAF6F0] rounded-[16px] px-4 py-2.5 text-xs font-bold text-[#1F1B2E] outline-none"
              />
            </div>
          </div>

          {hasPartner && (
            <label className="bg-[#EDE4FF]/70 p-3.5 rounded-[20px] flex items-center justify-between gap-2 cursor-pointer">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#1F1B2E]">
                <Heart className="w-4 h-4 text-[#7B3FE4] fill-current shrink-0" />
                <span>ارسال خبر خوش و تشویق برای {partnerName} 🎉</span>
              </div>
              <input
                type="checkbox"
                checked={notifyPartner}
                onChange={(e) => setNotifyPartner(e.target.checked)}
                className="w-4.5 h-4.5 accent-[#7B3FE4] cursor-pointer shrink-0"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#1F1B2E] text-white text-xs font-extrabold rounded-full cursor-pointer disabled:opacity-50"
          >
            {submitting ? "در حال ثبت..." : "واریز به قلک مشترک 🐷"}
          </button>
        </form>
      </motion.div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* 4. RECURRING BILLS MODAL (Manage Monthly Fixed Commitments)               */
/* ------------------------------------------------------------------------- */
interface RecurringBillsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bills: RecurringBill[];
  defaultScope: "shared" | "personal";
  onSaveBill: (payload: {
    scope: "shared" | "personal";
    title: string;
    category: string;
    amount: number;
    dueDay: number;
  }) => Promise<void>;
  onDeleteBill: (id: string) => Promise<void>;
}

export const RecurringBillsModal: React.FC<RecurringBillsModalProps> = ({
  isOpen,
  onClose,
  bills,
  defaultScope,
  onSaveBill,
  onDeleteBill
}) => {
  const [scope, setScope] = useState<"shared" | "personal">(defaultScope);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("قبوض و اجاره خانه");
  const [amountStr, setAmountStr] = useState("");
  const [dueDay, setDueDay] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setScope(defaultScope);
    setTitle("");
    setCategory("قبوض و اجاره خانه");
    setAmountStr("");
    setDueDay(1);
    setSubmitting(false);
  }, [isOpen, defaultScope]);

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseCommaNumericInput(amountStr);
    if (!title.trim() || amt <= 0) return;
    setSubmitting(true);
    try {
      await onSaveBill({
        scope,
        title: title.trim(),
        category,
        amount: amt,
        dueDay
      });
      setTitle("");
      setAmountStr("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-lg w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right overflow-y-auto max-h-[90vh] no-scrollbar text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[14px] bg-[#C9F0FF] text-[#1D5B8A] flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#1F1B2E]">اقساط و هزینه‌های ثابت ماهانه</h3>
              <p className="text-[11px] font-semibold text-[#7A7485]">
                ابتدای هر ماه از بودجه کل کم می‌شوند تا «پول آزاد» دقیق بماند
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center cursor-pointer shadow-xs"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="bg-white rounded-[24px] p-4 shadow-xs space-y-3">
          <div className="grid grid-cols-2 gap-1.5 bg-[#FAF6F0] p-1 rounded-full">
            <button
              type="button"
              onClick={() => setScope("shared")}
              className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                scope === "shared" ? "bg-[#1F1B2E] text-white" : "text-[#7A7485]"
              }`}
            >
              قسط / قبض مشترک
            </button>
            <button
              type="button"
              onClick={() => setScope("personal")}
              className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                scope === "personal" ? "bg-[#1F1B2E] text-white" : "text-[#7A7485]"
              }`}
            >
              تعهد شخصی من
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              placeholder="عنوان (مثال: اجاره خانه، اینترنت)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-bold outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="مبلغ ماهانه (تومان)"
              value={amountStr}
              onChange={(e) => setAmountStr(formatCommaNumericInput(e.target.value))}
              className="w-full bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-black outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="relative">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full appearance-none bg-[#FAF6F0] rounded-[16px] px-3.5 py-2.5 text-xs font-bold outline-none cursor-pointer"
              >
                {FINANCE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#7A7485] absolute left-3 top-2.5 pointer-events-none" />
            </div>

            <div className="flex items-center justify-between bg-[#FAF6F0] rounded-[16px] px-3.5 py-2">
              <span className="text-[11px] font-bold text-[#7A7485]">روز سررسید:</span>
              <input
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(Math.max(1, Math.min(31, parseInt(e.target.value || "1", 10))))}
                className="w-12 text-center bg-white rounded-full py-1 text-xs font-black outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-[#7B3FE4] text-white text-xs font-extrabold rounded-full cursor-pointer disabled:opacity-50"
          >
            {submitting ? "در حال ثبت..." : "+ افزودن تعهد ماهانه"}
          </button>
        </form>

        <div className="space-y-2 max-h-[240px] overflow-y-auto no-scrollbar">
          {bills.length === 0 ? (
            <p className="text-center text-xs text-[#7A7485] py-4 font-semibold">
              هنوز قسط یا هزینه ثابتی تعریف نشده است.
            </p>
          ) : (
            bills.map((b) => (
              <div
                key={b.id}
                className="bg-white rounded-[20px] p-3.5 flex items-center justify-between gap-2 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-[#1F1B2E]">{b.title}</span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        b.scope === "shared" ? "bg-[#EDE4FF] text-[#7B3FE4]" : "bg-[#FFD8EC] text-[#942258]"
                      }`}
                    >
                      {b.scope === "shared" ? "مشترک" : "شخصی"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7A7485] font-semibold mt-0.5">
                    {formatToman(b.amount)} • روز {toPersianDigits(b.dueDay)} هر ماه
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteBill(b.id)}
                  className="w-8 h-8 rounded-full hover:bg-[#FFE5E5] text-[#7A7485] hover:text-[#D94E4E] flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* 5. FINANCE PRIVACY & SHARED/PERSONAL BUDGET MODAL                         */
/* ------------------------------------------------------------------------- */
interface FinancePrivacyBudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  partnerName: string;
  sharing: FinanceSharingSettings;
  personalIncomeGoal: number;
  personalBudgets: { [cat: string]: number };
  onSaveAll: (payload: {
    sharing: {
      shareNetSavings: boolean;
      shareMonthlyBudgetPct: boolean;
      sharePersonalIncome: boolean;
      sharedMonthlyBudget: number;
    };
    personalIncomeGoal: number;
    personalBudgets: { [cat: string]: number };
  }) => Promise<void>;
}

export const FinancePrivacyBudgetModal: React.FC<FinancePrivacyBudgetModalProps> = ({
  isOpen,
  onClose,
  partnerName,
  sharing,
  personalIncomeGoal,
  personalBudgets,
  onSaveAll
}) => {
  const [shareNet, setShareNet] = useState(sharing.shareNetSavings);
  const [sharePct, setSharePct] = useState(sharing.shareMonthlyBudgetPct);
  const [shareInc, setShareInc] = useState(sharing.sharePersonalIncome);
  const [sharedBudgetStr, setSharedBudgetStr] = useState("");
  const [personalGoalStr, setPersonalGoalStr] = useState("");
  const [catBudgetStrs, setCatBudgetStrs] = useState<{ [cat: string]: string }>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setShareNet(sharing.shareNetSavings);
    setSharePct(sharing.shareMonthlyBudgetPct);
    setShareInc(sharing.sharePersonalIncome);
    setSharedBudgetStr(
      sharing.sharedMonthlyBudget > 0
        ? new Intl.NumberFormat("en-US").format(sharing.sharedMonthlyBudget)
        : ""
    );
    setPersonalGoalStr(
      personalIncomeGoal > 0 ? new Intl.NumberFormat("en-US").format(personalIncomeGoal) : ""
    );
    const nextCats: { [cat: string]: string } = {};
    FINANCE_CATEGORIES.forEach((c) => {
      const val = personalBudgets?.[c.name] || 0;
      nextCats[c.name] = val > 0 ? new Intl.NumberFormat("en-US").format(val) : "";
    });
    setCatBudgetStrs(nextCats);
    setSubmitting(false);
  }, [isOpen, sharing, personalIncomeGoal, personalBudgets]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const parsedCats: { [cat: string]: number } = {};
      FINANCE_CATEGORIES.forEach((c) => {
        parsedCats[c.name] = parseCommaNumericInput(catBudgetStrs[c.name] || "");
      });
      await onSaveAll({
        sharing: {
          shareNetSavings: shareNet,
          shareMonthlyBudgetPct: sharePct,
          sharePersonalIncome: shareInc,
          sharedMonthlyBudget: parseCommaNumericInput(sharedBudgetStr)
        },
        personalIncomeGoal: parseCommaNumericInput(personalGoalStr),
        personalBudgets: parsedCats
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-lg w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right overflow-y-auto max-h-[90vh] no-scrollbar text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[14px] bg-[#EDE4FF] text-[#7B3FE4] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#1F1B2E]">بودجه و حریم خصوصی مالی</h3>
              <p className="text-[11px] font-semibold text-[#7A7485]">
                دقیق مشخص کن {partnerName} چه آماری از جیب شخصی‌ات ببیند
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center cursor-pointer shadow-xs"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Privacy Toggles */}
          <div className="bg-white rounded-[24px] p-4 shadow-xs space-y-3">
            <span className="text-xs font-black text-[#7B3FE4] block">اشتراک‌گذاری اختیاری جیب شخصی</span>

            <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
              <span>نمایش موجودی خالص و نرخ پس‌انداز ماهانه به {partnerName}</span>
              <input
                type="checkbox"
                checked={shareNet}
                onChange={(e) => setShareNet(e.target.checked)}
                className="w-4.5 h-4.5 accent-[#7B3FE4] cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
              <span>نمایش درصد مصرف بودجه ماهانه شخصی</span>
              <input
                type="checkbox"
                checked={sharePct}
                onChange={(e) => setSharePct(e.target.checked)}
                className="w-4.5 h-4.5 accent-[#7B3FE4] cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
              <span>نمایش مجموع درآمد ماهانه من</span>
              <input
                type="checkbox"
                checked={shareInc}
                onChange={(e) => setShareInc(e.target.checked)}
                className="w-4.5 h-4.5 accent-[#7B3FE4] cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* Shared Budget */}
          <div className="bg-[#EDE4FF]/65 rounded-[22px] p-4 space-y-1.5">
            <label className="text-xs font-extrabold text-[#1F1B2E] block">
              سقف بودجه ماهانه صندوق مشترک ما (تومان)
            </label>
            <input
              type="text"
              inputMode="numeric"
              placeholder="مثال: ۲۰,۰۰۰,۰۰۰"
              value={sharedBudgetStr}
              onChange={(e) => setSharedBudgetStr(formatCommaNumericInput(e.target.value))}
              className="w-full bg-white rounded-[16px] px-4 py-2.5 text-xs font-black outline-none"
            />
            <p className="text-[11px] font-semibold text-[#1F1B2E]/70">
              برای محاسبه «پول آزاد این ماه» در صندوق مشترک و همگام‌سازی بین هر دو نفر استفاده می‌شود.
            </p>
          </div>

          {/* Personal Goal & Category Limits */}
          <div className="bg-[#FFF0B3]/70 rounded-[22px] p-4 space-y-1.5">
            <label className="text-xs font-extrabold text-[#1F1B2E] block">
              هدف درآمد ماهانه شخصی من (تومان)
            </label>
            <input
              type="text"
              inputMode="numeric"
              placeholder="مثال: ۲۵,۰۰۰,۰۰۰"
              value={personalGoalStr}
              onChange={(e) => setPersonalGoalStr(formatCommaNumericInput(e.target.value))}
              className="w-full bg-white rounded-[16px] px-4 py-2.5 text-xs font-black outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-extrabold block">سقف بودجه دسته‌بندی‌های شخصی:</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[200px] overflow-y-auto no-scrollbar">
              {FINANCE_CATEGORIES.map((cat) => (
                <div key={cat.id} className="bg-white p-3 rounded-[18px] shadow-xs space-y-1">
                  <label className="text-[11px] font-bold flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.pastelHex }} />
                    <span>{cat.name}</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="بدون سقف"
                    value={catBudgetStrs[cat.name] || ""}
                    onChange={(e) =>
                      setCatBudgetStrs((prev) => ({
                        ...prev,
                        [cat.name]: formatCommaNumericInput(e.target.value)
                      }))
                    }
                    className="w-full bg-[#FAF6F0] rounded-[12px] px-3 py-1.5 text-xs font-bold outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#1F1B2E] text-white text-xs font-extrabold rounded-full cursor-pointer disabled:opacity-50"
          >
            {submitting ? "در حال ذخیره..." : "ذخیره تنظیمات و بودجه ✓"}
          </button>
        </form>
      </motion.div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* 6. MONTHLY WRAPPED & MONEY DATE MODAL                                     */
/* ------------------------------------------------------------------------- */
interface MonthlyWrappedModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthLabel: string;
  wrapped: MonthlyWrappedResult;
  partnerName: string;
  hasPartner: boolean;
  onInviteMoneyDate?: () => void;
}

const MONEY_DATE_CHECKLIST = [
  "تراز دونفره این ماه رو با خیال راحت صاف یا جبران کنیم",
  "سهم واریز ماه آینده به قلک‌ها رو تایید کنیم",
  "یک بودجه شاد برای قرار یا تفریح ماه بعد کنار بذاریم ☕"
];

export const MonthlyWrappedModal: React.FC<MonthlyWrappedModalProps> = ({
  isOpen,
  onClose,
  monthLabel,
  wrapped,
  partnerName,
  hasPartner,
  onInviteMoneyDate
}) => {
  const [checkedItems, setCheckedItems] = useState<number[]>([]);

  useEffect(() => {
    if (isOpen) setCheckedItems([]);
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleItem = (idx: number) => {
    setCheckedItems((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1B2E]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] p-5 sm:p-6 max-w-lg w-full shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] space-y-4 text-right overflow-y-auto max-h-[90vh] no-scrollbar text-[#1F1B2E]"
        dir="rtl"
      >
        <div className="rounded-[26px] bg-gradient-to-br from-[#EDE4FF] via-[#FFEAF4] to-[#FFF3D6] p-5 relative overflow-hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5 flex-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/85 text-[10px] font-extrabold text-[#7B3FE4]">
                <Sparkles className="w-3 h-3" />
                <span>قرار مالی • {monthLabel}</span>
              </span>
              <h3 className="text-lg font-black text-[#1F1B2E] leading-snug">{wrapped.headline}</h3>
              <p className="text-xs font-medium text-[#1F1B2E]/75 leading-relaxed">{wrapped.tip}</p>
            </div>
            <div className="w-20 h-20 rounded-[22px] bg-white/85 flex items-center justify-center shrink-0 shadow-xs">
              <ToghroolArtwork slotId="finance_mascot" mood={wrapped.mood} className="w-16 h-16" />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/85 flex items-center justify-center absolute top-3 left-3 cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white rounded-[20px] p-3 text-center shadow-xs">
            <span className="text-[10px] font-bold text-[#7A7485] block">نرخ پس‌انداز</span>
            <span className="text-sm font-black text-[#1F1B2E] mt-0.5 block">
              {toPersianDigits(wrapped.savingsRate)}٪
            </span>
          </div>
          <div className="bg-white rounded-[20px] p-3 text-center shadow-xs">
            <span className="text-[10px] font-bold text-[#7A7485] block">بیشترین خرج</span>
            <span className="text-xs font-black text-[#942258] mt-1 block truncate">
              {wrapped.topCategory || "—"}
            </span>
          </div>
          <div className="bg-white rounded-[20px] p-3 text-center shadow-xs">
            <span className="text-[10px] font-bold text-[#7A7485] block">واریز قلک‌ها</span>
            <span className="text-xs font-black text-[#1A6329] mt-1 block">
              {wrapped.goalDepositsThisMonth > 0 ? formatToman(wrapped.goalDepositsThisMonth) : "۰"}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-[24px] p-4 shadow-xs space-y-2.5">
          <span className="text-xs font-black text-[#1F1B2E] block">چک‌لیست قرار ۵ دقیقه‌ای با {partnerName}:</span>
          {MONEY_DATE_CHECKLIST.map((item, idx) => {
            const done = checkedItems.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => toggleItem(idx)}
                className={`w-full p-3 rounded-[16px] text-xs font-bold flex items-center gap-2.5 text-right cursor-pointer transition-all ${
                  done ? "bg-[#CCF7D1]/70 text-[#1A6329] line-through" : "bg-[#FAF6F0] text-[#1F1B2E]"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    done ? "bg-[#1A6329] text-white" : "bg-white border border-[#1F1B2E]/15"
                  }`}
                >
                  {done && <Check className="w-3 h-3 stroke-[2.5]" />}
                </span>
                <span>{item}</span>
              </button>
            );
          })}
        </div>

        {hasPartner && onInviteMoneyDate && (
          <button
            type="button"
            onClick={() => {
              onInviteMoneyDate();
              onClose();
            }}
            className="w-full py-3.5 bg-[#1F1B2E] text-white text-xs font-extrabold rounded-full flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4 text-[#FFF0B3]" />
            <span>دعوت {partnerName} به قرار مالی ماهانه 💌</span>
          </button>
        )}
      </motion.div>
    </div>
  );
};
