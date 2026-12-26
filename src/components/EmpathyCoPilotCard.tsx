import React from "react";
import { motion } from "motion/react";
import { Moon, Droplet, Gift, ChevronLeft, X } from "lucide-react";
import { WishlistItem } from "../types";

interface EmpathyCoPilotCardProps {
  phase: string; // 'pms' | 'period'
  phaseTitle: string;
  partnerTip?: string;
  partnerName: string;
  partnerWishlistItems?: WishlistItem[];
  onOpenWishlistItem?: (item: WishlistItem) => void;
  onViewWishlist?: () => void;
  onDismiss?: () => void;
}

export default function EmpathyCoPilotCard({
  phase,
  phaseTitle,
  partnerTip,
  partnerName,
  partnerWishlistItems = [],
  onViewWishlist,
  onDismiss
}: EmpathyCoPilotCardProps) {
  const suggestedWish =
    partnerWishlistItems.find(
      (item) => !item.isCompleted && (item.category === "place" || item.category === "buy" || item.category === "movie")
    ) || partnerWishlistItems.find((item) => !item.isCompleted);

  const isPMS = phase === "pms";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-[28px] p-5 text-right relative overflow-hidden text-[#1F1B2E] ${
        isPMS
          ? "bg-gradient-to-br from-[#EDE4FF] via-[#F4EEFF] to-[#E2F3FF] shadow-[0_12px_30px_-14px_rgba(123,63,228,0.16)]"
          : "bg-gradient-to-br from-[#FFD8EC] via-[#FFE6F3] to-[#FFF0F6] shadow-[0_12px_30px_-14px_rgba(148,34,88,0.14)]"
      }`}
      dir="rtl"
    >
      <div className="relative z-10 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-[16px] bg-white/95 flex items-center justify-center shrink-0 shadow-xs ${
                isPMS ? "text-[#7B3FE4]" : "text-[#942258]"
              }`}
            >
              {isPMS ? <Moon className="w-5 h-5 stroke-[2]" /> : <Droplet className="w-5 h-5 stroke-[2] fill-current" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-[#7A7485]">کوپایلوت همدلی طغرل</span>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-white/90 whitespace-nowrap shadow-[0_2px_8px_-4px_rgba(31,27,46,0.12)] ${
                    isPMS ? "text-[#7B3FE4]" : "text-[#942258]"
                  }`}
                >
                  {phaseTitle}
                </span>
              </div>
              <h3 className="text-sm sm:text-[15px] font-black text-[#1F1B2E] mt-0.5 truncate">
                هوای {partnerName} رو داشته باش! {isPMS ? "🌙" : "🌸"}
              </h3>
            </div>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="بستن یادآور همدلی"
              className="w-8 h-8 rounded-full bg-white/90 hover:bg-white text-[#1F1B2E] flex items-center justify-center shrink-0 cursor-pointer transition-all shadow-xs active:scale-95"
            >
              <X className="w-4 h-4 stroke-[2]" />
            </button>
          )}
        </div>

        <p className="text-xs text-[#1F1B2E]/80 leading-relaxed font-medium">
          {partnerTip ||
            (isPMS
              ? "تغییرات طبیعی هورمونی در روزهای قبل از قاعدگی ممکنه باعث افت انرژی، خستگی یا حساسیت بشه. بهترین هدیه، صبر و گوش دادن بدون قضاوت است."
              : "در روزهای پریود، آرامش، استراحت، نوشیدنی گرم و مراقبت بدون بحث به پارتنرتان حس امنیت و حال خوب می‌دهد.")}
        </p>

        {suggestedWish ? (
          <div className="bg-white/95 rounded-[22px] p-3.5 flex items-center justify-between gap-3 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.1)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-[12px] bg-[#CCF7D1] flex items-center justify-center text-[#1A6329] shrink-0">
                <Gift className="w-4 h-4 stroke-[2]" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#7A7485] block">پیشنهاد سورپرایز از ویش‌لیست او:</span>
                <p className="text-xs font-extrabold text-[#1F1B2E] truncate mt-0.5">{suggestedWish.title}</p>
              </div>
            </div>
            {onViewWishlist && (
              <button
                type="button"
                onClick={onViewWishlist}
                className="px-3.5 py-2 rounded-full bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-[11px] font-bold shrink-0 transition-all cursor-pointer flex items-center gap-1 active:scale-95"
              >
                <span>مشاهده</span>
                <ChevronLeft className="w-3.5 h-3.5 stroke-[2]" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 pt-0.5 text-[11px] font-bold text-[#1F1B2E]">
            <span className="bg-white/90 px-3 py-1.5 rounded-full shadow-[0_2px_8px_-4px_rgba(31,27,46,0.1)]">☕ دم کردن دمنوش بابونه</span>
            <span className="bg-white/90 px-3 py-1.5 rounded-full shadow-[0_2px_8px_-4px_rgba(31,27,46,0.1)]">🍫 خوراکی مورد علاقه</span>
            <span className="bg-white/90 px-3 py-1.5 rounded-full shadow-[0_2px_8px_-4px_rgba(31,27,46,0.1)]">🫂 آغوش گرم و بدون توقع</span>
          </div>
        )}
      </div>
    </motion.div>
  );
}
