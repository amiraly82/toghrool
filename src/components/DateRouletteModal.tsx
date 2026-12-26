import React, { useState } from "react";
import { motion } from "motion/react";
import confetti from "canvas-confetti";
import { Sparkles, X, RotateCw, Check, Shuffle } from "lucide-react";
import { WishlistItem } from "../types";
import { toPersianDigits } from "../utils/jalali";

interface DateRouletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: WishlistItem[];
  onSelectWish?: (item: WishlistItem) => void;
}

export default function DateRouletteModal({
  isOpen,
  onClose,
  items,
  onSelectWish
}: DateRouletteModalProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [selectedItem, setSelectedItem] = useState<WishlistItem | null>(null);
  const [displayIndex, setDisplayIndex] = useState(0);
  const [budgetFilter, setBudgetFilter] = useState<'all' | 'economy' | 'medium' | 'luxury'>('all');

  const eligibleItems = items.filter((item) => {
    if (item.isCompleted) return false;
    if (budgetFilter === 'all') return true;
    return item.budget === budgetFilter;
  });

  const handleSpin = () => {
    if (isSpinning || eligibleItems.length === 0) return;

    setIsSpinning(true);
    setSelectedItem(null);

    if (navigator.vibrate) {
      navigator.vibrate([30, 40, 30, 40]);
    }

    let speed = 60;
    let counter = 0;
    const totalSteps = 22 + Math.floor(Math.random() * 8);

    const spinInterval = () => {
      setDisplayIndex((prev) => (prev + 1) % eligibleItems.length);
      counter++;

      if (counter < totalSteps) {
        speed += 12;
        setTimeout(spinInterval, speed);
      } else {
        const randomIndex = Math.floor(Math.random() * eligibleItems.length);
        const winner = eligibleItems[randomIndex];
        setDisplayIndex(randomIndex);
        setSelectedItem(winner);
        setIsSpinning(false);

        if (navigator.vibrate) {
          navigator.vibrate([80, 50, 100]);
        }

        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ["#EBA2F8", "#FFFF66", "#F29B47", "#5ED46A"]
        });
      }
    };

    setTimeout(spinInterval, speed);
  };

  const getBudgetBadge = (budget?: string) => {
    switch (budget) {
      case 'economy':
        return { label: 'اقتصادی و کم‌خرج', bg: 'bg-[#5ED46A]', text: 'text-[#1C1C1C]', emoji: '🟢' };
      case 'luxury':
        return { label: 'لاکچری و خاص', bg: 'bg-[#EBA2F8]', text: 'text-[#1C1C1C]', emoji: '🟣' };
      case 'medium':
      default:
        return { label: 'میان‌رده و معمول', bg: 'bg-[#FFFF66]', text: 'text-[#1C1C1C]', emoji: '🟡' };
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[120]" dir="rtl" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF6F0] border border-[#1F1B2E]/10 rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] p-6 relative text-right shadow-2xl overflow-y-auto max-h-[90vh]"
      >
        {/* Header */}
        <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between pb-3.5 pt-1 border-b border-[#1F1B2E]/10 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-11 h-11 rounded-full bg-[#CCF7D1] flex items-center justify-center text-[#1A6329] shadow-xs">
              <Sparkles className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#1F1B2E]">گردونه شانس دیت دونفره 🎰</h3>
              <p className="text-[11px] text-[#7A7485] font-bold">نمی‌دونید کجا برید؟ انتخاب رو بسپارید به شانس!</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E] shadow-xs transition-transform active:scale-95 cursor-pointer"
            title="بستن"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        {/* Budget Filter Buttons */}
        <div className="space-y-2 mb-4">
          <label className="text-xs font-bold text-[#1F1B2E] block">فیلتر بودجه دیت:</label>
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-bold">
            {[
              { id: 'all', label: 'همه' },
              { id: 'economy', label: '🟢 اقتصادی' },
              { id: 'medium', label: '🟡 میان‌رده' },
              { id: 'luxury', label: '🟣 لاکچری' }
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBudgetFilter(b.id as any)}
                className={`py-2 rounded-full border transition-all cursor-pointer ${
                  budgetFilter === b.id
                    ? 'bg-[#CCF7D1] border-[#1A6329]/25 text-[#1F1B2E] shadow-xs'
                    : 'bg-white border-[#1F1B2E]/10 text-[#1F1B2E]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* Roulette Display Area */}
        {eligibleItems.length === 0 ? (
          <div className="py-10 px-4 text-center bg-white rounded-[22px] border border-[#1F1B2E]/10 my-4 shadow-xs">
            <p className="text-sm font-black text-[#1F1B2E] mb-1">هیچ آرزویی با این فیلتر پیدا نشد! 🤷‍♂️</p>
            <p className="text-xs text-[#7A7485] font-medium">ابتدا چند ایده کافه، تفریح یا دیت در ویش‌لیست ثبت کنید.</p>
          </div>
        ) : (
          <div className="relative my-4">
            <div className={`p-6 rounded-[24px] border border-[#1F1B2E]/10 text-center transition-all shadow-xs ${
              selectedItem
                ? 'bg-[#CCF7D1]'
                : isSpinning
                ? 'bg-[#EDE4FF]'
                : 'bg-white'
            }`}>
              {selectedItem ? (
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="space-y-3"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white border border-[#1F1B2E]/10 text-[#1F1B2E] shadow-xs">
                    <span>🎉 برنده قرعه‌کشی امروز:</span>
                  </div>
                  <h4 className="text-lg sm:text-xl font-black text-[#1F1B2E] leading-snug">
                    {selectedItem.title}
                  </h4>
                  {selectedItem.description && (
                    <p className="text-xs text-[#1F1B2E]/80 line-clamp-2 font-medium">
                      {selectedItem.description}
                    </p>
                  )}
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {selectedItem.budget && (
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border border-[#1F1B2E]/10 ${getBudgetBadge(selectedItem.budget).bg} ${getBudgetBadge(selectedItem.budget).text}`}>
                        {getBudgetBadge(selectedItem.budget).emoji} {getBudgetBadge(selectedItem.budget).label}
                      </span>
                    )}
                  </div>
                </motion.div>
              ) : isSpinning ? (
                <div className="py-5 space-y-2">
                  <div className="w-12 h-12 rounded-full bg-white border border-[#1F1B2E]/10 mx-auto flex items-center justify-center animate-spin text-[#7B3FE4] shadow-xs">
                    <RotateCw className="w-6 h-6 stroke-[2]" />
                  </div>
                  <h4 className="text-base font-black text-[#1F1B2E] animate-bounce">
                    {eligibleItems[displayIndex]?.title || "در حال چرخش..."}
                  </h4>
                  <p className="text-xs text-[#7B3FE4] font-bold">گردونه در حال چرخشه... 🎲</p>
                </div>
              ) : (
                <div className="py-6 space-y-2">
                  <div className="w-12 h-12 rounded-full bg-[#FFF0B3] mx-auto flex items-center justify-center text-[#1F1B2E] shadow-xs">
                    <Shuffle className="w-6 h-6 stroke-[2]" />
                  </div>
                  <h4 className="text-sm font-black text-[#1F1B2E]">
                    {toPersianDigits(eligibleItems.length)} ایده آماده برای دیت دونفره
                  </h4>
                  <p className="text-xs text-[#7A7485] font-medium">روی دکمه زیر بزنید تا گردونه بچرخه!</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2 pt-2">
          {selectedItem ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSpin}
                className="flex-1 py-3 px-4 bg-white hover:bg-[#EDE4FF]/40 text-[#1F1B2E] border border-[#1F1B2E]/10 font-bold text-xs rounded-full transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5 stroke-[2]" />
                <span>دوباره بچرخون</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onSelectWish) onSelectWish(selectedItem);
                  onClose();
                }}
                className="flex-[1.5] py-3 px-4 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white font-bold text-xs rounded-full transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4 stroke-[2] text-[#6BCB77]" />
                <span>عالیه، برنامه‌ش رو بریزیم! 💖</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSpinning || eligibleItems.length === 0}
              onClick={handleSpin}
              className="w-full py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white font-bold text-xs sm:text-sm rounded-full transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] shadow-sm"
            >
              <Sparkles className="w-4 h-4 text-[#FFE066] stroke-[2]" />
              <span>{isSpinning ? "در حال چرخش گردونه..." : "بچرخون و انتخاب کن! 🎲"}</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
