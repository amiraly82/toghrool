import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Heart, Calendar, Sparkles, Save, Check } from "lucide-react";
import { fetchFromPhpApi } from "../apiClient";
import JalaliDatePicker from "./JalaliDatePicker";
import { toPersianDigits, formatPersianDate } from "../utils/jalali";
import confetti from "canvas-confetti";

interface AnniversaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  relationshipStartDate?: string | null;
  marriageDate?: string | null;
  onSaved: (relStart: string, marriage: string) => void;
}

export function calculateDaysBetween(startDateStr: string): number {
  try {
    const start = new Date(startDateStr);
    const now = new Date();
    const diffTime = now.getTime() - start.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  } catch {
    return 0;
  }
}

export const AnniversaryModal: React.FC<AnniversaryModalProps> = ({
  isOpen,
  onClose,
  relationshipStartDate,
  marriageDate,
  onSaved
}) => {
  const [relDate, setRelDate] = useState<string>(relationshipStartDate || "");
  const [marrDate, setMarrDate] = useState<string>(marriageDate || "");
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const daysTogether = relDate ? calculateDaysBetween(relDate) : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetchFromPhpApi("updateAnniversaries", {
        relationshipStartDate: relDate,
        marriageDate: marrDate
      }, "POST");

      if (res && res.status === "success") {
        confetti({
          particleCount: 35,
          spread: 60,
          origin: { y: 0.7 },
          colors: ["#EBA2F8", "#5ED46A", "#FFFF66"]
        });
        setSavedSuccess(true);
        onSaved(relDate, marrDate);
        setTimeout(() => {
          setSavedSuccess(false);
          onClose();
        }, 1200);
      }
    } catch (err) {
      console.error("Error updating anniversaries:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[120] text-right"
        dir="rtl"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.96 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#FAF6F0] border border-[#1F1B2E]/10 rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] shadow-2xl overflow-y-auto max-h-[90vh] p-6"
        >
          {/* Header */}
          <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between pb-3.5 pt-1 border-b border-[#1F1B2E]/10 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-full bg-[#FFD8EC] flex items-center justify-center text-[#E83E8C] shadow-xs">
                <Heart className="w-5 h-5 fill-current stroke-[2]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#1F1B2E]">روزشمار عشق و سالگردها 💍✨</h3>
                <p className="text-[11px] text-[#7A7485] font-bold">ثبت تاریخ‌های ماندگار زندگی دونفره</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 text-[#1F1B2E] flex items-center justify-center shadow-xs transition-transform active:scale-95 cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2]" />
            </button>
          </div>

          {/* Days Together Counter Card */}
          {daysTogether !== null && daysTogether > 0 && (
            <div className="mb-5 bg-[#EDE4FF] border border-[#7B3FE4]/15 rounded-[22px] p-4 text-center relative overflow-hidden">
              <span className="text-[10.5px] font-extrabold text-[#7B3FE4] bg-white px-3 py-0.5 rounded-full inline-block mb-1.5 shadow-xs">
                تعداد روزهای عاشقی ✦
              </span>
              <div className="flex items-baseline justify-center gap-1.5 my-1">
                <span className="text-3xl font-black text-[#1F1B2E] tracking-tight">
                  {toPersianDigits(daysTogether)}
                </span>
                <span className="text-xs font-bold text-[#1F1B2E]">روز در کنار هم ❤️</span>
              </div>
              <p className="text-[11px] text-[#7A7485] font-bold">
                شروع از {toPersianDigits(formatPersianDate(relDate))}
              </p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="bg-white border border-[#1F1B2E]/10 rounded-[20px] p-3.5 shadow-xs">
              <label className="block text-xs font-bold text-[#1F1B2E] mb-2">
                تاریخ شروع رابطه / آشنایی
              </label>
              <JalaliDatePicker
                value={relDate}
                onChange={setRelDate}
                placeholder="انتخاب تاریخ آشنایی..."
              />
            </div>

            <div className="bg-white border border-[#1F1B2E]/10 rounded-[20px] p-3.5 shadow-xs">
              <label className="block text-xs font-bold text-[#1F1B2E] mb-2 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#7B3FE4] stroke-[2]" />
                <span>تاریخ عقد یا ازدواج (اختیاری)</span>
              </label>
              <JalaliDatePicker
                value={marrDate}
                onChange={setMarrDate}
                placeholder="انتخاب تاریخ ازدواج..."
              />
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                type="submit"
                disabled={saving || !relDate}
                className="flex-1 py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 shadow-sm"
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-4 h-4 text-[#6BCB77] stroke-[2.2]" />
                    <span>با موفقیت ذخیره شد! 🎉</span>
                  </>
                ) : saving ? (
                  <span>در حال ذخیره...</span>
                ) : (
                  <>
                    <Save className="w-4 h-4 text-[#FFE066] stroke-[2]" />
                    <span>ذخیره تاریخ‌های عاشقی</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3.5 bg-white hover:bg-[#EDE4FF]/40 text-[#1F1B2E] border border-[#1F1B2E]/10 rounded-full text-xs font-bold transition-colors cursor-pointer"
              >
                بستن
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default AnniversaryModal;
