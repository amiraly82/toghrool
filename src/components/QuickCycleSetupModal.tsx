import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Droplet, Calendar, Sparkles, Heart } from "lucide-react";
import JalaliDatePicker from "./JalaliDatePicker";
import { toPersianDigits } from "../utils/jalali";

interface QuickCycleSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (lastPeriodStartDate: string, cycleLength: number, periodLength: number) => void;
}

export const QuickCycleSetupModal: React.FC<QuickCycleSetupModalProps> = ({
  isOpen,
  onClose,
  onSave
}) => {
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    return now.toISOString().split("T")[0];
  });
  const [cycleLength, setCycleLength] = useState<number>(28);
  const [periodLength, setPeriodLength] = useState<number>(6);

  if (!isOpen) return null;

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate) return;
    onSave(startDate, cycleLength, periodLength);
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 z-50 text-right"
        dir="rtl"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.96 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#FAF6F0] rounded-t-[30px] sm:rounded-[30px] w-full max-w-md shadow-[0_-16px_48px_-16px_rgba(31,27,46,0.28)] sm:shadow-[0_24px_60px_-24px_rgba(31,27,46,0.28)] overflow-hidden p-5 sm:p-6 text-[#1F1B2E]"
        >
          <div className="w-12 h-1.5 bg-[#1F1B2E]/15 rounded-full mx-auto mb-4 sm:hidden" />

          {/* Header */}
          <div className="flex items-center justify-between pb-3.5 border-b border-[#1F1B2E]/8 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-[16px] bg-[#FFD8EC] flex items-center justify-center text-[#942258] shrink-0">
                <Droplet className="w-5 h-5 fill-current stroke-[1.9]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#1F1B2E]">راه‌اندازی چرخه سلامت بانوان 🩸✨</h3>
                <p className="text-[11px] text-[#7A7485] font-bold mt-0.5">تنظیم سریع برای پیش‌بینی هوشمند و همراهی پارتنر</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="w-9 h-9 rounded-full bg-white hover:bg-[#F3EEE6] text-[#1F1B2E] flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-xs shrink-0"
            >
              <X className="w-4 h-4 stroke-[2]" />
            </button>
          </div>

          <p className="text-xs text-[#7A7485] font-medium leading-relaxed mb-4">
            برای فعال‌سازی چرخه بیولوژیک، پیش‌بینی روزهای تخمک‌گذاری، PMS و پیام‌های خودکار همراهی برای پارتنرتان، لطفاً ۳ سوال کوتاه زیر را مشخص کنید:
          </p>

          <form onSubmit={handleStart} className="space-y-3.5">
            {/* Last Period Start Date */}
            <div className="bg-white rounded-[22px] p-4 shadow-[0_6px_20px_-10px_rgba(31,27,46,0.08)]">
              <label className="text-xs font-extrabold text-[#1F1B2E] mb-2 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#7B3FE4] stroke-[2]" />
                <span>تاریخ شروع آخرین پریود</span>
              </label>
              <JalaliDatePicker
                value={startDate}
                onChange={setStartDate}
                placeholder="انتخاب تاریخ آخرین پریود..."
              />
            </div>

            {/* Cycle Length */}
            <div className="bg-white rounded-[22px] p-4 shadow-[0_6px_20px_-10px_rgba(31,27,46,0.08)]">
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-extrabold text-[#1F1B2E] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#7B3FE4] stroke-[2]" />
                  <span>طول معمول چرخه (فاصله دو پریود)</span>
                </label>
                <span className="text-xs font-extrabold text-[#7B3FE4] bg-[#EDE4FF] px-3 py-0.5 rounded-full">
                  {toPersianDigits(cycleLength)} روز
                </span>
              </div>
              <div className="flex items-center gap-1.5 mb-3">
                {[25, 28, 30, 32].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setCycleLength(d)}
                    className={`flex-1 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      cycleLength === d
                        ? "bg-[#1F1B2E] text-white shadow-xs"
                        : "bg-[#FAF6F0] text-[#1F1B2E] hover:bg-[#EDE4FF]/60"
                    }`}
                  >
                    {toPersianDigits(d)} روز
                  </button>
                ))}
              </div>
              <input
                type="range"
                min="20"
                max="45"
                value={cycleLength}
                onChange={(e) => setCycleLength(parseInt(e.target.value, 10))}
                className="w-full h-2.5 bg-[#EDE4FF] rounded-full appearance-none cursor-pointer accent-[#7B3FE4]"
              />
            </div>

            {/* Period Length */}
            <div className="bg-white rounded-[22px] p-4 shadow-[0_6px_20px_-10px_rgba(31,27,46,0.08)]">
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-extrabold text-[#1F1B2E] flex items-center gap-1.5">
                  <Droplet className="w-4 h-4 text-[#942258] stroke-[2]" />
                  <span>طول مدت خونریزی</span>
                </label>
                <span className="text-xs font-extrabold text-[#942258] bg-[#FFD8EC] px-3 py-0.5 rounded-full">
                  {toPersianDigits(periodLength)} روز
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[4, 5, 6, 7, 8].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setPeriodLength(d)}
                    className={`flex-1 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      periodLength === d
                        ? "bg-[#1F1B2E] text-white shadow-xs"
                        : "bg-[#FAF6F0] text-[#1F1B2E] hover:bg-[#FFD8EC]/60"
                    }`}
                  >
                    {toPersianDigits(d)} روز
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center gap-2.5">
              <button
                type="submit"
                disabled={!startDate}
                className="flex-1 py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 shadow-[0_10px_24px_-8px_rgba(31,27,46,0.38)]"
              >
                <Heart className="w-4 h-4 text-[#FF85B3] fill-current" />
                <span>شروع و فعال‌سازی هوشمند</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3.5 bg-white hover:bg-[#F3EEE6] text-[#7A7485] rounded-full text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                بعداً
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default QuickCycleSetupModal;
