import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Sparkles,
  History,
  X,
  CheckCircle2,
  Calendar,
  Clock,
  ChevronLeft,
  Flame,
  HeartHandshake
} from "lucide-react";
import { UserProfile, DailyQuestion, DailyQuestionAnswerState } from "../types";
import {
  getTehranDateString,
  getDailyQuestionForDate,
  QUESTION_CATEGORIES
} from "../utils/dailyQuestions";
import { fetchFromPhpApi } from "../apiClient";
import { ToghroolArtwork } from "./ToghroolMascot";
import { formatPersianDate } from "../utils/jalali";

interface DailyQuestionCardProps {
  userProfile: UserProfile;
  partnerProfile: UserProfile | null;
  onOpenModal?: () => void;
  refreshKey?: number;
  embeddedInHero?: boolean;
}

export default function DailyQuestionCard({
  userProfile,
  partnerProfile,
  onOpenModal,
  refreshKey,
  embeddedInHero = false
}: DailyQuestionCardProps) {
  const [todayDateStr] = useState<string>(() => getTehranDateString());
  const [question] = useState<DailyQuestion>(() => getDailyQuestionForDate(todayDateStr));
  const [answerState, setAnswerState] = useState<DailyQuestionAnswerState | null>(null);

  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const partnerName = partnerProfile?.displayName || "پارتنر";
  const categoryMeta = QUESTION_CATEGORIES[question.category] || QUESTION_CATEGORIES.nostalgia;

  const fetchStatus = async () => {
    if (!userProfile.coupleId && !userProfile.uid) return;
    try {
      const res = await fetchFromPhpApi("getDailyQuestion", { date: todayDateStr });
      if (res && res.status === "success") {
        setAnswerState({
          date: todayDateStr,
          question,
          myAnswer: res.myAnswer || null,
          myAnsweredAt: res.myAnsweredAt || null,
          hasPartnerAnswered: !!res.hasPartnerAnswered,
          partnerAnswer: res.partnerAnswer || null,
          partnerAnsweredAt: res.partnerAnsweredAt || null,
          isRevealed: !!res.isRevealed
        });
      }
    } catch (e) {
      console.warn("Error fetching daily question status:", e);
    }
  };

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(fetchStatus, 10000);
    return () => clearInterval(timer);
  }, [todayDateStr, userProfile.coupleId, refreshKey]);

  const handleOpenHistory = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowHistoryModal(true);
    setIsLoadingHistory(true);
    try {
      const res = await fetchFromPhpApi("getDailyQuestionsHistory", {});
      if (res && res.status === "success" && Array.isArray(res.history)) {
        setHistoryList(res.history);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const isRevealed = answerState?.isRevealed === true;
  const hasMyAnswer = !!answerState?.myAnswer;
  const hasPartnerAnswer = answerState?.hasPartnerAnswered === true;

  // Four distinct CTA states requested by the user:
  // State 1: Neither has answered yet
  // State 2: I answered, partner hasn't answered
  // State 3: Partner answered, I haven't answered
  // State 4: Both answered (answers revealed)
  const ctaState = useMemo(() => {
    if (isRevealed || (hasMyAnswer && hasPartnerAnswer)) {
      return {
        type: "both_answered" as const,
        bg: "#CCF7D1",
        title: "جواب‌ها باز شد؛ ببین چی گفتید 💕",
        hint: `هر دو جواب دادید — جواب ${partnerName} منتظرته`,
        Icon: HeartHandshake,
        idle: { scale: [1, 1.02, 1] },
        iconIdle: { scale: [1, 1.25, 1] },
        duration: 1.6
      };
    }
    if (!hasMyAnswer && hasPartnerAnswer) {
      return {
        type: "partner_answered_waiting_me" as const,
        bg: "#FFD8EC",
        title: `${partnerName} جواب داده؛ نوبت توئه 🔥`,
        hint: "جواب بده تا جواب‌های هر دوتون باز بشه",
        Icon: Flame,
        idle: { scale: [1, 1.03, 1], rotate: [0, -0.6, 0.6, 0] },
        iconIdle: { rotate: [0, -14, 14, 0], scale: [1, 1.15, 1] },
        duration: 1.3
      };
    }
    if (hasMyAnswer && !hasPartnerAnswer) {
      return {
        type: "i_answered_waiting_partner" as const,
        bg: "#F3EEFA",
        title: `منتظر جواب ${partnerName} ⏳`,
        hint: "تو جواب دادی — یه تلنگر کوچیک براش بفرست",
        Icon: Clock,
        idle: { y: [0, -2, 0] },
        iconIdle: { rotate: [0, 360] },
        duration: 2.6
      };
    }
    return {
      type: "nobody_answered" as const,
      bg: "#FFF0A8",
      title: "جواب بده",
      hint: "اولین نفر باش که جواب می‌ده",
      Icon: Sparkles,
      idle: { scale: [1, 1.025, 1] },
      iconIdle: { rotate: [0, 18, -18, 0], scale: [1, 1.2, 1] },
      duration: 1.9
    };
  }, [isRevealed, hasMyAnswer, hasPartnerAnswer, partnerName]);

  const card = (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      whileTap={{ scale: 0.99 }}
      onClick={onOpenModal}
      className="bg-white rounded-[28px] shadow-[0_10px_28px_-12px_rgba(31,27,46,0.08)] overflow-hidden cursor-pointer text-right"
      data-cta-state={ctaState.type}
    >
      {/* Calm Minimal White Card Header (No redundant 2nd mascot!) */}
      <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFF0B3] text-[11px] font-extrabold text-[#1F1B2E]">
            <Sparkles className="w-3.5 h-3.5 text-[#7A5B00]" />
            <span>سوال امروز</span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleOpenHistory}
          className="px-2.5 py-1 rounded-full bg-[#FAF6F0] hover:bg-[#EFEAE0] flex items-center gap-1 text-[11px] font-bold text-[#7A7485] hover:text-[#1F1B2E] cursor-pointer shrink-0 transition-colors"
          title="تاریخچه سوال‌ها"
          aria-label="تاریخچه سوال‌ها"
        >
          <History className="w-3.5 h-3.5 stroke-[2]" />
          <span>تاریخچه</span>
        </button>
      </div>

      <div className="px-5 pt-2 pb-5">
        <p className="text-[15px] font-bold text-[#1F1B2E] leading-[1.85] line-clamp-3">{question.text}</p>

        {/* Big Soft Pastel CTA — 4 states, each with its own idle animation */}
        <div className="relative mt-4">
          {ctaState.type !== "i_answered_waiting_partner" && (
            <motion.span
              aria-hidden="true"
              className="absolute inset-0 rounded-full"
              style={{ backgroundColor: ctaState.bg }}
              animate={{ scale: [1, 1.06], opacity: [0.55, 0] }}
              transition={{ repeat: Infinity, duration: ctaState.duration, ease: "easeOut" }}
            />
          )}
          <motion.div
            animate={ctaState.idle}
            transition={{ repeat: Infinity, duration: ctaState.duration, ease: "easeInOut" }}
            className="relative w-full h-[50px] px-5 rounded-full flex items-center justify-center gap-2.5 overflow-hidden shadow-[0_6px_16px_-8px_rgba(31,27,46,0.14)]"
            style={{ backgroundColor: ctaState.bg }}
          >

            <motion.span
              animate={ctaState.iconIdle}
              transition={{ repeat: Infinity, duration: ctaState.duration * (ctaState.type === "i_answered_waiting_partner" ? 2 : 1), ease: ctaState.type === "i_answered_waiting_partner" ? "linear" : "easeInOut" }}
              className="relative flex"
            >
              <ctaState.Icon className="w-4.5 h-4.5 text-[#1F1B2E] stroke-[2]" />
            </motion.span>
            <span className="relative text-[14.5px] font-extrabold text-[#1F1B2E] truncate">{ctaState.title}</span>
          </motion.div>
        </div>
        <p className="mt-2 text-center text-[11.5px] font-semibold text-[#7A7485]">{ctaState.hint}</p>
      </div>
    </motion.div>
  );

  return (
    <div className="w-full" dir="rtl">
      {embeddedInHero ? <div className="mt-3.5">{card}</div> : card}

      {/* --- HISTORY MODAL --- */}
      <AnimatePresence>
        {showHistoryModal && (
          <div
            className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60"
            dir="rtl"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowHistoryModal(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#FAF6F0] shadow-[0_24px_60px_-24px_rgba(31,27,46,0.35)] rounded-[30px] w-full max-w-[400px] p-5 overflow-hidden max-h-[85vh] flex flex-col text-right"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4]">
                    <History className="w-4 h-4 stroke-[2]" />
                  </div>
                  <h3 className="text-[15px] font-black text-[#1F1B2E]">تاریخچه چالش‌های روزانه</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  className="w-9 h-9 rounded-full bg-white hover:bg-[#F3EEE6] flex items-center justify-center text-[#1F1B2E] cursor-pointer shadow-xs"
                >
                  <X className="w-4 h-4 stroke-[2]" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-3 pr-0.5 no-scrollbar">
                {isLoadingHistory ? (
                  <div className="text-center py-10 text-xs text-[#7A7485] font-bold">
                    در حال بارگذاری تاریخچه...
                  </div>
                ) : historyList.length === 0 ? (
                  <div className="text-center py-10 bg-white rounded-[24px] p-6 shadow-xs">
                    <p className="text-xs text-[#7A7485] font-bold leading-relaxed">
                      هنوز تاریخچه‌ای ثبت نشده است. با پاسخ دادن به سوالات امروز، اولین خاطره را بسازید!
                    </p>
                  </div>
                ) : (
                  historyList.map((item, idx) => {
                    const itemDate = item.questionDate || (item as any).date || todayDateStr;
                    const qObj = getDailyQuestionForDate(itemDate);
                    return (
                      <div
                        key={item.id || itemDate || `hist-${idx}`}
                        className="bg-white rounded-[22px] p-4 space-y-2.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-[#1F1B2E]">
                          <span className="flex items-center gap-1 text-[#7A7485]">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{formatPersianDate(itemDate)}</span>
                          </span>
                          <span className="bg-[#CCF7D1] text-[#1A6329] px-2.5 py-0.5 rounded-full flex items-center gap-1 font-extrabold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>قفل بازشده</span>
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-black text-[#1F1B2E]">
                          {qObj.text}
                        </h4>
                        <div className="grid grid-cols-1 gap-2 pt-1 text-xs">
                          <div className="bg-[#FAF6F0] p-3 rounded-[16px]">
                            <span className="font-bold block text-[10px] text-[#7A7485] mb-0.5">
                              پاسخ اول:
                            </span>
                            <p className="font-semibold text-[#1F1B2E]">{item.user1Answer}</p>
                          </div>
                          <div className="bg-[#F6EEFF] p-3 rounded-[16px]">
                            <span className="font-bold block text-[10px] text-[#7B3FE4] mb-0.5">
                              پاسخ دوم:
                            </span>
                            <p className="font-semibold text-[#1F1B2E]">{item.user2Answer}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
