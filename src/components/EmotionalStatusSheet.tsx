import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, ArrowLeft, Info } from "lucide-react";
import { NEED_STATUS_OPTIONS } from "../utils/emotionalStatus";
import { toPersianDigits } from "../utils/jalali";

interface EmotionalStatusSheetProps {
  isOpen: boolean;
  onClose: () => void;
  currentBattery: number;
  currentStatus: string;
  onSave: (battery: number, status: string) => Promise<void>;
}

export default function EmotionalStatusSheet({
  isOpen,
  onClose,
  currentBattery,
  currentStatus,
  onSave
}: EmotionalStatusSheetProps) {
  const [battery, setBattery] = useState<number>(currentBattery ?? 80);
  const [status, setStatus] = useState<string>(currentStatus || "calm");
  const [isSaving, setIsSaving] = useState(false);
  const [showNeedInfo, setShowNeedInfo] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setBattery(typeof currentBattery === "number" ? currentBattery : 80);
      setStatus(currentStatus || "calm");
    }
  }, [isOpen, currentBattery, currentStatus]);

  // Ref 4 reactive theme interpolated by battery level
  const getTheme = (val: number) => {
    if (val <= 30) {
      return {
        bg: "#FF6E5B",
        ink: "#3E0E06",
        trackBg: "rgba(62, 14, 6, 0.16)",
        pillBg: "rgba(62, 14, 6, 0.12)",
        headline: "کم‌شارژ و خسته",
        faceMouth: "M 56 108 Q 90 76 124 108", // deep frown like Ref 4 BAD
        eyeSquint: true,
        pupilY: 50
      };
    }
    if (val <= 65) {
      return {
        bg: "#FFCA64",
        ink: "#3B2804",
        trackBg: "rgba(59, 40, 4, 0.16)",
        pillBg: "rgba(59, 40, 4, 0.12)",
        headline: "معمولی و آروم",
        faceMouth: "M 58 96 Q 90 98 122 96", // gentle neutral/slight smile
        eyeSquint: false,
        pupilY: 46
      };
    }
    return {
      bg: "#A2F259",
      ink: "#1A3505",
      trackBg: "rgba(26, 53, 5, 0.15)",
      pillBg: "rgba(26, 53, 5, 0.12)",
      headline: val >= 90 ? "فول شارژ و پرانرژی!" : "حالم خوبه",
      faceMouth: "M 54 88 Q 90 122 126 88", // cheerful Ref 4 GOOD smile
      eyeSquint: false,
      pupilY: 44
    };
  };

  const visual = getTheme(battery);
  const selectedNeed = NEED_STATUS_OPTIONS.find((o) => o.id === status) || NEED_STATUS_OPTIONS[0];

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (navigator.vibrate) {
        navigator.vibrate([40]);
      }
      await onSave(battery, status);
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-xs flex items-center justify-center"
          dir="rtl"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] h-dvh sm:h-[92vh] sm:rounded-[36px] flex flex-col justify-between p-6 relative overflow-hidden transition-colors duration-500 shadow-2xl"
            style={{ backgroundColor: visual.bg, color: visual.ink }}
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onClose}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                style={{ backgroundColor: visual.pillBg }}
                aria-label="بستن"
              >
                <X className="w-5 h-5 stroke-[2.2]" />
              </button>

              <span className="text-xs font-bold tracking-tight opacity-85">
                باتری عاطفی: {toPersianDigits(battery)}٪
              </span>

              <button
                type="button"
                onClick={() => setShowNeedInfo((v) => !v)}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                style={{ backgroundColor: visual.pillBg }}
                aria-label="راهنما"
              >
                <Info className="w-5 h-5 stroke-[2.2]" />
              </button>
            </div>

            {/* Prompt Headline + Expressive Ref 4 Face */}
            <div className="flex flex-col items-center justify-center text-center my-auto py-2">
              <p className="text-[19px] font-extrabold leading-snug max-w-[260px] mb-5">
                الان سطح انرژی و حال و هوات چقدره؟
              </p>

              {/* Giant Expressive Face (Ref 4 style) */}
              <motion.svg
                viewBox="0 0 180 130"
                className="w-48 h-36 select-none"
                animate={{ scale: [1, 1.03, 1] }}
                transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
              >
                {/* Left & Right Big Expressive Eyes */}
                <circle cx="54" cy={visual.pupilY} r="23" fill={visual.ink} />
                <circle cx="126" cy={visual.pupilY} r="23" fill={visual.ink} />
                {/* Cute subtle eyelid slant when low battery */}
                {visual.eyeSquint && (
                  <>
                    <path d={`M 26 ${visual.pupilY - 22} L 78 ${visual.pupilY - 6}`} stroke={visual.bg} strokeWidth="9" strokeLinecap="round" />
                    <path d={`M 154 ${visual.pupilY - 22} L 102 ${visual.pupilY - 6}`} stroke={visual.bg} strokeWidth="9" strokeLinecap="round" />
                  </>
                )}
                {/* Expressive Mouth Curve */}
                <motion.path
                  d={visual.faceMouth}
                  fill="none"
                  stroke={visual.ink}
                  strokeWidth="12"
                  strokeLinecap="round"
                  transition={{ duration: 0.3 }}
                />
              </motion.svg>

              {/* Bold Mood Title like Ref 4 ("BAD" / "GOOD") */}
              <h2 className="text-[32px] font-black tracking-tight mt-2 leading-tight">
                {visual.headline}
              </h2>

              {showNeedInfo && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-2 px-4 py-2 rounded-2xl text-xs font-bold max-w-xs"
                  style={{ backgroundColor: visual.pillBg }}
                >
                  {selectedNeed.description}
                </motion.p>
              )}
            </div>

            {/* Bottom Controls: Slider + Need Pills + Submit */}
            <div className="space-y-4 pb-2">
              {/* Interactive Slider (Ref 4 style) */}
              <div className="space-y-2 px-1">
                <div className="relative flex items-center">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={battery}
                    onChange={(e) => setBattery(parseInt(e.target.value, 10))}
                    className="w-full h-3 rounded-full appearance-none cursor-pointer"
                    style={{
                      backgroundColor: visual.trackBg,
                      accentColor: visual.ink
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-bold opacity-85 px-0.5">
                  <span>خیلی کم</span>
                  <span>متوسط</span>
                  <span>فول شارژ</span>
                </div>
              </div>

              {/* Quick Need Status Pills */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold opacity-80 block px-1">
                  الان بیشتر به چی نیاز داری؟
                </span>
                <div className="flex flex-wrap gap-2">
                  {NEED_STATUS_OPTIONS.map((opt) => {
                    const isSelected = status === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatus(opt.id)}
                        className="shrink-0 px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                        style={{
                          backgroundColor: isSelected ? visual.ink : visual.pillBg,
                          color: isSelected ? visual.bg : visual.ink
                        }}
                      >
                        <span>{opt.emoji}</span>
                        <span>{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Pill Submit Bar (Ref 4 bottom bar) */}
              <div
                className="p-1.5 rounded-full flex items-center justify-between gap-2"
                style={{ backgroundColor: visual.pillBg }}
              >
                <div className="px-3.5 text-xs font-bold truncate flex-1 opacity-90">
                  {selectedNeed.emoji} {selectedNeed.shortLabel}
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSave}
                  className="px-6 py-3.5 rounded-full font-bold text-xs flex items-center gap-2 cursor-pointer transition-transform active:scale-95 shrink-0 disabled:opacity-50"
                  style={{ backgroundColor: visual.ink, color: visual.bg }}
                >
                  {isSaving ? (
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>ثبت حال و هوا</span>
                      <ArrowLeft className="w-4 h-4 stroke-[2.2]" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
