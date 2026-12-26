import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Heart, Sparkles, ChevronLeft, Dices, Flag, FileText, CalendarHeart, MessageCircleHeart } from "lucide-react";
import { UserProfile } from "../types";
import { getNeedStatusOption } from "../utils/emotionalStatus";
import { toPersianDigits } from "../utils/jalali";

interface PartnerHubSheetProps {
  isOpen: boolean;
  onClose: () => void;
  partnerProfile: UserProfile | null;
  isPartnerOnline: boolean;
  daysTogether: number | null;
  renderAvatar: (profile: UserProfile | null, fallback: string, sizeClass: string) => React.ReactNode;
  onSendLovePing: () => void;
  onOpenWhiteFlag: () => void;
  onOpenCheatSheet: () => void;
  onOpenAnniversary: () => void;
  onOpenDailyQuestion?: () => void;
  onOpenDateRoulette?: () => void;
  onOpenChat?: () => void;
}

export default function PartnerHubSheet({
  isOpen,
  onClose,
  partnerProfile,
  isPartnerOnline,
  daysTogether,
  renderAvatar,
  onSendLovePing,
  onOpenWhiteFlag,
  onOpenCheatSheet,
  onOpenAnniversary,
  onOpenDailyQuestion,
  onOpenDateRoulette,
  onOpenChat
}: PartnerHubSheetProps) {
  const partnerName = partnerProfile?.displayName || "پارتنر";
  const need = getNeedStatusOption(partnerProfile?.needStatus || "calm");
  const battery = partnerProfile?.batteryLevel ?? 80;

  const run = (fn: () => void, keepOpen = false) => {
    if (!keepOpen) onClose();
    fn();
  };

  const secondaryActions = [
    ...(onOpenChat
      ? [
          {
            key: "couple_chat",
            Icon: MessageCircleHeart,
            bg: "bg-[#EDE4FF]",
            title: "گفتگوی دونفره (چت ابری)",
            subtitle: "چت خصوصی، ویس، عکس و استیکرهای طغرل",
            onClick: () => run(onOpenChat)
          }
        ]
      : []),
    ...(onOpenDailyQuestion
      ? [
          {
            key: "daily_q",
            Icon: Sparkles,
            bg: "bg-[#FFF0B3]",
            title: "چالش ۳ دقیقه‌ای امروز",
            subtitle: "گفت‌وگوی روزانه برای نزدیکی و صمیمیت بیشتر",
            onClick: () => run(onOpenDailyQuestion, true)
          }
        ]
      : []),
    ...(onOpenDateRoulette
      ? [
          {
            key: "roulette",
            Icon: Dices,
            bg: "bg-[#CCF7D1]",
            title: "گردونه شانس دیت",
            subtitle: "انتخاب تصادفی یک رویا یا برنامه دونفره",
            onClick: () => run(onOpenDateRoulette, true)
          }
        ]
      : []),
    {
      key: "flag",
      Icon: Flag,
      bg: "bg-[#C9F0FF]",
      title: "پرچم سفید",
      subtitle: "پیشنهاد آشتی، بدون شکستن غرور",
      onClick: () => run(onOpenWhiteFlag, true)
    },
    {
      key: "cheat",
      Icon: FileText,
      bg: "bg-[#EDE4FF]",
      title: "تقلب‌نامه شناخت",
      subtitle: "سایزها، نوشیدنی و گل محبوب",
      onClick: () => run(onOpenCheatSheet, true)
    },
    {
      key: "anniv",
      Icon: CalendarHeart,
      bg: "bg-[#FFF0B3]",
      title: "روزشمار و سالگردها",
      subtitle: daysTogether ? `${toPersianDigits(daysTogether)} روز با هم` : "ثبت تاریخ آشنایی",
      onClick: () => run(onOpenAnniversary, true)
    }
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end justify-center z-[90]"
          dir="rtl"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 60 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF6F0] shadow-[0_-16px_48px_-16px_rgba(31,27,46,0.28)] w-full max-w-[430px] max-h-[88vh] overflow-y-auto no-scrollbar rounded-t-[32px] p-5 pb-7 text-right"
          >
            <div className="w-12 h-1.5 bg-[#1F1B2E]/15 rounded-full mx-auto mb-4" />

            {/* Partner identity */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="relative rounded-full ring-2 ring-white shadow-sm">
                  {renderAvatar(partnerProfile, "💖", "w-11 h-11")}
                  <span
                    className={`absolute -bottom-0.5 -left-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${
                      isPartnerOnline ? "bg-[#5ED46A]" : "bg-[#C9C5BD]"
                    }`}
                  />
                </div>
                <div>
                  <h3 className="text-[17px] font-black text-[#1F1B2E]">{partnerName}</h3>
                  <p className="text-[11px] text-[#7A7485] font-semibold mt-0.5">
                    {isPartnerOnline ? "همین الان آنلاین است ✦" : "آفلاین"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-white hover:bg-[#F3EEE6] flex items-center justify-center text-[#1F1B2E] cursor-pointer shadow-xs"
                aria-label="بستن"
              >
                <X className="w-4 h-4 stroke-[2]" />
              </button>
            </div>

            {/* Partner mood — Soft Pastel Card */}
            <div className="bg-[#FFD8EC] rounded-[24px] p-4 mb-3.5 flex items-center gap-3 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.12)]">
              <span className="w-11 h-11 rounded-full bg-white/90 flex items-center justify-center text-xl shrink-0 shadow-xs">
                {need.emoji}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-black text-[#1F1B2E] truncate">{need.label}</p>
                <p className="text-[11px] text-[#1F1B2E]/75 font-medium mt-0.5 leading-relaxed line-clamp-2">{need.description}</p>
              </div>
              <div className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-white/90 text-[#1F1B2E] shrink-0">
                {toPersianDigits(battery)}٪
              </div>
            </div>

            {/* Primary emotional action */}
            <button
              type="button"
              onClick={() => run(onSendLovePing)}
              className="w-full py-3.5 mb-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] shadow-[0_8px_20px_-8px_rgba(31,27,46,0.4)]"
            >
              <Heart className="w-4 h-4 text-[#FF85B3] fill-current" />
              <span>ارسال تپش قلب «الان به یادتم»</span>
            </button>

            {/* Secondary actions in crisp White Bento Card */}
            <div className="bg-white rounded-[26px] divide-y divide-[#1F1B2E]/6 overflow-hidden shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
              {secondaryActions.map((a) => {
                const RowIcon = a.Icon;
                return (
                  <button
                    key={a.key}
                    type="button"
                    onClick={a.onClick}
                    className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#FAF6F0]/70 transition-colors cursor-pointer text-right"
                  >
                    <span className={`w-10 h-10 rounded-[14px] ${a.bg} flex items-center justify-center text-[#1F1B2E] shrink-0`}>
                      <RowIcon className="w-4.5 h-4.5 stroke-[2]" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <span className="text-xs sm:text-sm font-extrabold text-[#1F1B2E] block truncate">{a.title}</span>
                      <span className="text-[11px] text-[#7A7485] font-medium block truncate mt-0.5">{a.subtitle}</span>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-[#7A7485] shrink-0 stroke-[2]" />
                  </button>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
