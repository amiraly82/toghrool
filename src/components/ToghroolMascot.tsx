import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Upload, RotateCcw, Sparkles, Image as ImageIcon, Check, Palette } from "lucide-react";
import { fetchFromPhpApi } from "../apiClient";

export type ArtworkSlotId =
  | "auth_peeking_top"
  | "auth_peeking_bottom"
  | "auth_pairing_mascot"
  | "home_hero_mascot"
  | "daily_question_mascot"
  | "cat_place"
  | "cat_buy"
  | "cat_trip"
  | "cat_book"
  | "cat_movie"
  | "empty_wishlist"
  | "health_mascot"
  | "memories_mascot"
  | "finance_mascot";

export interface ArtworkSlotMeta {
  id: ArtworkSlotId;
  title: string;
  description: string;
  recommendedSize: string;
  section: string;
  defaultBg: string;
}

export const ARTWORK_SLOTS: ArtworkSlotMeta[] = [
  {
    id: "auth_peeking_top",
    title: "طغرل سرک‌کش (بالای صفحه ورود)",
    description: "کاراکتر بامزه طغرل که از بالای فرم ورود و عضویت نگاه می‌کند",
    recommendedSize: "400×240 px (PNG شفاف)",
    section: "ورود و عضویت",
    defaultBg: "#EDE4FF"
  },
  {
    id: "auth_peeking_bottom",
    title: "طغرل سرک‌کش (پایین صفحه خوش‌آمد)",
    description: "طغرل که از لبه پایین صفحه ورود سرک می‌کشد",
    recommendedSize: "400×220 px (PNG شفاف)",
    section: "ورود و عضویت",
    defaultBg: "#FAF2EA"
  },
  {
    id: "auth_pairing_mascot",
    title: "طغرل پیونددهنده (اتصال زوجین)",
    description: "کاراکتر طغرل در صفحه اتصال با کد اختصاصی",
    recommendedSize: "320×320 px (PNG شفاف)",
    section: "اتصال زوجین",
    defaultBg: "#FFD8EC"
  },
  {
    id: "home_hero_mascot",
    title: "طغرل قهرمان خانه (بچه رابطه شما)",
    description: "آرت‌ورک اصلی کارت خانه که حال‌وهوای رابطه شما را نشان می‌دهد",
    recommendedSize: "400×400 px (PNG شفاف)",
    section: "صفحه خانه",
    defaultBg: "#EDE4FF"
  },
  {
    id: "daily_question_mascot",
    title: "طغرل پرسش‌گر (سوال امروز)",
    description: "کاراکتر کنار کارت سوال روزانه دونفره",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "سوال امروز",
    defaultBg: "#FFF0B3"
  },
  {
    id: "cat_place",
    title: "آرت‌ورک دسته «جاهایی که بریم»",
    description: "تصویرسازی روی کارت دسته‌بندی کافه‌ها و جاهای دیدنی",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "دسته‌بندی آرزوها",
    defaultBg: "#CCF7D1"
  },
  {
    id: "cat_buy",
    title: "آرت‌ورک دسته «خریدنی‌ها»",
    description: "تصویرسازی روی کارت دسته‌بندی خریدها و هدیه‌ها",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "دسته‌بندی آرزوها",
    defaultBg: "#C9F0FF"
  },
  {
    id: "cat_trip",
    title: "آرت‌ورک دسته «سفرهامون»",
    description: "تصویرسازی روی کارت دسته‌بندی سفرها و ماجراجویی",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "دسته‌بندی آرزوها",
    defaultBg: "#FFD8EC"
  },
  {
    id: "cat_book",
    title: "آرت‌ورک دسته «کتاب‌ها»",
    description: "تصویرسازی روی کارت دسته‌بندی کتاب‌های مشترک",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "دسته‌بندی آرزوها",
    defaultBg: "#FFF0B3"
  },
  {
    id: "cat_movie",
    title: "آرت‌ورک دسته «فیلم‌ها»",
    description: "تصویرسازی روی کارت دسته‌بندی فیلم و سریال‌های مشترک",
    recommendedSize: "240×240 px (PNG شفاف)",
    section: "دسته‌بندی آرزوها",
    defaultBg: "#FFE5D9"
  },
  {
    id: "empty_wishlist",
    title: "آرت‌ورک لیست خالی",
    description: "تصویرسازی زمانی که فهرست آرزوها هنوز خالی است",
    recommendedSize: "360×300 px (PNG شفاف)",
    section: "آرزوها",
    defaultBg: "#FAF6F0"
  },
  {
    id: "health_mascot",
    title: "طغرل مراقب (سلامت و چرخه)",
    description: "کاراکتر بخش چرخه سلامت و همراهی عاطفی",
    recommendedSize: "280×280 px (PNG شفاف)",
    section: "سلامت و تقویم",
    defaultBg: "#FFD8EC"
  },
  {
    id: "memories_mascot",
    title: "طغرل عکاس (آلبوم خاطرات)",
    description: "کاراکتر بالای صفحه خاطرات دونفره و کپسول زمان",
    recommendedSize: "280×280 px (PNG شفاف)",
    section: "خاطرات",
    defaultBg: "#EDE4FF"
  },
  {
    id: "finance_mascot",
    title: "طغرل حسابدار (جیب و بودجه)",
    description: "کاراکتر بالای بخش مدیریت مالی و پس‌انداز",
    recommendedSize: "280×280 px (PNG شفاف)",
    section: "جیب و مالی",
    defaultBg: "#CCF7D1"
  }
];

const STORAGE_KEY = "toghrool_custom_artworks_v1";

export function getCustomArtworksMap(): Partial<Record<ArtworkSlotId, string>> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function setCustomArtworkForSlot(slotId: ArtworkSlotId, url: string | null) {
  try {
    const map = getCustomArtworksMap();
    if (url) {
      map[slotId] = url;
    } else {
      delete map[slotId];
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent("toghrool-artworks-updated"));
  } catch {}
}

/**
 * Adorable vector mascot "طغرل" inspired by Ref 1 (Nudge) & Ref 4.
 * Acts as a cute, lovable default illustration for every artwork slot until replaced with custom PNG/SVG art.
 */
export const ToghroolVectorMascot: React.FC<{
  pose: ArtworkSlotId;
  className?: string;
  mood?: "happy" | "calm" | "sleepy" | "love";
}> = ({ pose, className = "w-full h-full", mood = "happy" }) => {
  // Base colors inspired by Ref 1
  const bodyColor = "#7B5CFA";
  const bellyColor = "#EDE6FF";
  const eyeWhite = "#FFF6EB";
  const pupilColor = "#241B42";
  const beakColor = "#FF8B73";

  if (pose === "auth_peeking_top") {
    return (
      <svg viewBox="0 0 220 120" className={className} fill="none" aria-hidden="true">
        {/* Cute feather tuft */}
        <path
          d="M98 22 C96 10, 108 8, 110 18 C113 8, 125 11, 121 23"
          stroke="#FFD6E8"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Peeking top dome */}
        <path d="M26 120 C26 54, 62 28, 110 28 C158 28, 194 54, 194 120 Z" fill={bodyColor} />
        {/* Blush */}
        <ellipse cx="46" cy="96" rx="11" ry="6" fill="#FF9EC6" opacity="0.55" />
        <ellipse cx="174" cy="96" rx="11" ry="6" fill="#FF9EC6" opacity="0.55" />
        {/* Big Nudge-style cream eyes */}
        <circle cx="82" cy="78" r="28" fill={eyeWhite} />
        <circle cx="138" cy="78" r="28" fill={eyeWhite} />
        <circle cx="88" cy="80" r="14" fill={pupilColor} />
        <circle cx="132" cy="80" r="14" fill={pupilColor} />
        <circle cx="93" cy="74" r="4.5" fill="#FFFFFF" />
        <circle cx="137" cy="74" r="4.5" fill="#FFFFFF" />
        {/* Cute tiny coral beak */}
        <path d="M103 98 Q110 92 117 98 Q110 107 103 98 Z" fill={beakColor} />
      </svg>
    );
  }

  if (pose === "auth_peeking_bottom") {
    return (
      <svg viewBox="0 0 260 120" className={className} fill="none" aria-hidden="true">
        {/* Peeking dome from bottom */}
        <path d="M22 120 C28 45, 72 18, 130 18 C188 18, 232 45, 238 120 Z" fill={bodyColor} />
        {/* Tuft */}
        <path d="M121 20 C118 7, 128 5, 131 15 C135 5, 144 9, 140 21" stroke={bodyColor} strokeWidth="6" strokeLinecap="round" />
        {/* Eyes */}
        <circle cx="94" cy="74" r="32" fill={eyeWhite} />
        <circle cx="166" cy="74" r="32" fill={eyeWhite} />
        <circle cx="98" cy="72" r="15" fill={pupilColor} />
        <circle cx="162" cy="72" r="15" fill={pupilColor} />
        <circle cx="103" cy="65" r="5" fill="#FFFFFF" />
        <circle cx="167" cy="65" r="5" fill="#FFFFFF" />
        {/* Little paws holding bottom edge */}
        <ellipse cx="48" cy="112" rx="14" ry="9" fill="#FF8B73" />
        <ellipse cx="212" cy="112" rx="14" ry="9" fill="#FF8B73" />
        <path d="M121 98 Q130 90 139 98 Q130 109 121 98 Z" fill={beakColor} />
      </svg>
    );
  }

  // Full-body cute Toghrool with pose props
  const propRender = () => {
    switch (pose) {
      case "cat_trip":
        return (
          <g>
            {/* Cute travel beret / compass */}
            <circle cx="146" cy="108" r="16" fill="#FFD166" />
            <circle cx="146" cy="108" r="10" fill="#FFFDF7" />
            <path d="M146 101 L149 108 L146 115 L143 108 Z" fill="#FF6B6B" />
          </g>
        );
      case "cat_buy":
        return (
          <g>
            {/* Shopping pastel gift bag */}
            <rect x="130" y="96" width="28" height="32" rx="8" fill="#FF9EC6" />
            <path d="M137 96 C137 86, 151 86, 151 96" stroke="#7B3FE4" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M144 106 L146 111 L151 112 L147 115 L148 120 L144 117 L140 120 L141 115 L137 112 L142 111 Z" fill="#FFF0B3" />
          </g>
        );
      case "cat_place":
        return (
          <g>
            {/* Cute heart location pin */}
            <path d="M145 78 C134 78, 127 86, 127 96 C127 110, 145 124, 145 124 C145 124, 163 110, 163 96 C163 86, 156 78, 145 78 Z" fill="#63D487" />
            <circle cx="145" cy="95" r="6" fill="#FFFFFF" />
          </g>
        );
      case "cat_book":
        return (
          <g>
            {/* Pastel open book */}
            <rect x="128" y="96" width="32" height="24" rx="5" fill="#FFF0B3" />
            <line x1="144" y1="96" x2="144" y2="120" stroke="#F59E0B" strokeWidth="2.5" />
            <line x1="133" y1="103" x2="140" y2="103" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
            <line x1="148" y1="103" x2="155" y2="103" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case "cat_movie":
        return (
          <g>
            {/* Movie clapper / popcorn */}
            <rect x="130" y="98" width="28" height="24" rx="6" fill="#FF8B73" />
            <circle cx="144" cy="110" r="6" fill="#FFFDF7" />
            <polygon points="142,107 148,110 142,113" fill="#FF8B73" />
          </g>
        );
      case "daily_question_mascot":
        return (
          <g>
            {/* Speech bubble with heart */}
            <rect x="124" y="24" width="38" height="28" rx="12" fill="#FFF0B3" />
            <path d="M138 36 C138 33, 143 32, 143 36 C143 32, 148 33, 148 36 C148 41, 143 44, 143 44 C143 44, 138 41, 138 36 Z" fill="#FF6B8B" />
          </g>
        );
      case "memories_mascot":
        return (
          <g>
            {/* Little cute camera */}
            <rect x="128" y="98" width="32" height="24" rx="7" fill="#6BCFEA" />
            <circle cx="144" cy="110" r="6.5" fill="#FFFFFF" />
            <circle cx="144" cy="110" r="3" fill="#1F1B2E" />
          </g>
        );
      case "finance_mascot":
        return (
          <g>
            {/* Shiny coin */}
            <circle cx="144" cy="108" r="15" fill="#FFD166" />
            <circle cx="144" cy="108" r="10" fill="#FFF0B3" />
            <path d="M144 102 L144 114 M139 108 L149 108" stroke="#D97706" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case "health_mascot":
        return (
          <g>
            {/* Healing leaf + heart */}
            <circle cx="144" cy="105" r="15" fill="#FFB3D9" />
            <path d="M138 103 C138 99, 144 98, 144 103 C144 98, 150 99, 150 103 C150 109, 144 113, 144 113 C144 113, 138 109, 138 103 Z" fill="#FFFFFF" />
          </g>
        );
      case "auth_pairing_mascot":
      case "home_hero_mascot":
      default:
        return (
          <g>
            {/* Floating pink love heart */}
            <path
              d="M140 34 C140 27, 150 25, 152 33 C154 25, 164 27, 164 34 C164 43, 152 50, 152 50 C152 50, 140 43, 140 34 Z"
              fill="#FF7EB6"
            />
            <circle cx="38" cy="48" r="5" fill="#FFF0B3" />
            <circle cx="152" cy="84" r="4" fill="#A8DBF4" />
          </g>
        );
    }
  };

  return (
    <svg viewBox="0 0 180 170" className={className} fill="none" aria-hidden="true">
      {/* Ground soft shadow */}
      <ellipse cx="90" cy="154" rx="46" ry="8" fill="#1F1B2E" opacity="0.08" />
      {/* Little orange bird feet */}
      <path d="M72 142 L68 152 M72 142 L75 152 M108 142 L105 152 M108 142 L112 152" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" />
      {/* Left wing */}
      <ellipse cx="42" cy="102" rx="16" ry="11" transform="rotate(-24 42 102)" fill="#6546E8" />
      {/* Right wing */}
      <ellipse cx="138" cy="102" rx="16" ry="11" transform="rotate(24 138 102)" fill="#6546E8" />
      {/* Tuft on head */}
      <path d="M84 32 C81 20, 91 18, 93 28 C96 18, 105 21, 100 33" stroke={bodyColor} strokeWidth="6" strokeLinecap="round" />
      {/* Chubby round Toghrool body */}
      <rect x="44" y="32" width="92" height="114" rx="46" fill={bodyColor} />
      {/* Soft cream tummy patch */}
      <ellipse cx="90" cy="116" rx="28" ry="22" fill={bellyColor} />
      {/* Cute little heart on belly */}
      <path d="M85 113 C85 110, 90 109, 90 113 C90 109, 95 110, 95 113 C95 117, 90 120, 90 120 C90 120, 85 117, 85 113 Z" fill="#FF87B7" opacity="0.85" />
      {/* Cheek blush */}
      <ellipse cx="59" cy="88" rx="8" ry="4.5" fill="#FF9EC6" opacity="0.7" />
      <ellipse cx="121" cy="88" rx="8" ry="4.5" fill="#FF9EC6" opacity="0.7" />
      {/* Big Expressive Eyes */}
      <circle cx="72" cy="70" r="19" fill={eyeWhite} />
      <circle cx="108" cy="70" r="19" fill={eyeWhite} />
      {mood === "sleepy" ? (
        <>
          <path d="M62 71 Q72 78 82 71" stroke={pupilColor} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M98 71 Q108 78 118 71" stroke={pupilColor} strokeWidth="3.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="75" cy="71" r="9.5" fill={pupilColor} />
          <circle cx="105" cy="71" r="9.5" fill={pupilColor} />
          <circle cx="78" cy="67" r="3" fill="#FFFFFF" />
          <circle cx="108" cy="67" r="3" fill="#FFFFFF" />
        </>
      )}
      {/* Cute small beak */}
      <path d="M84 85 Q90 79 96 85 Q90 94 84 85 Z" fill={beakColor} />
      {propRender()}
    </svg>
  );
};

interface ToghroolArtworkProps {
  slotId: ArtworkSlotId;
  className?: string;
  mood?: "happy" | "calm" | "sleepy" | "love";
  onClick?: () => void;
}

export const ToghroolArtwork: React.FC<ToghroolArtworkProps> = ({
  slotId,
  className = "w-24 h-24",
  mood = "happy",
  onClick
}) => {
  const [customUrl, setCustomUrl] = useState<string | null>(() => {
    return getCustomArtworksMap()[slotId] || null;
  });
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCustomUrl(getCustomArtworksMap()[slotId] || null);
      setImgError(false);
    };
    window.addEventListener("toghrool-artworks-updated", sync);
    return () => window.removeEventListener("toghrool-artworks-updated", sync);
  }, [slotId]);

  if (customUrl && !imgError) {
    return (
      <img
        src={customUrl}
        alt={slotId}
        onClick={onClick}
        onError={() => setImgError(true)}
        className={`object-contain select-none ${className}`}
      />
    );
  }

  return (
    <div onClick={onClick} className={`inline-flex items-center justify-center ${className}`}>
      <ToghroolVectorMascot pose={slotId} mood={mood} className="w-full h-full" />
    </div>
  );
};

interface ArtworkStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ArtworkStudioModal: React.FC<ArtworkStudioModalProps> = ({ isOpen, onClose }) => {
  const [customMap, setCustomMap] = useState<Partial<Record<ArtworkSlotId, string>>>(() => getCustomArtworksMap());
  const [uploadingSlot, setUploadingSlot] = useState<ArtworkSlotId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomMap(getCustomArtworksMap());
    }
  }, [isOpen]);

  const handleUploadSlot = async (slotId: ArtworkSlotId, file: File) => {
    setUploadingSlot(slotId);
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      let finalUrl = dataUrl;
      try {
        const res = await fetchFromPhpApi("uploadImage", {
          image: dataUrl,
          folder: "artworks"
        });
        if (res && res.status === "success" && res.url) {
          finalUrl = res.url;
        }
      } catch {
        // Fallback smoothly to compressed/local dataUrl
      }
      setCustomArtworkForSlot(slotId, finalUrl);
      setCustomMap(getCustomArtworksMap());
      setUploadingSlot(null);
      setFeedback("آرت‌ورک با موفقیت روی این بخش قرار گرفت!");
      setTimeout(() => setFeedback(null), 2500);
    };
    reader.readAsDataURL(file);
  };

  const handleResetSlot = (slotId: ArtworkSlotId) => {
    setCustomArtworkForSlot(slotId, null);
    setCustomMap(getCustomArtworksMap());
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[110] bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        dir="rtl"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 60 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[430px] bg-[#FAF6F0] rounded-t-[32px] sm:rounded-[32px] p-5 max-h-[88vh] flex flex-col shadow-2xl"
        >
          <div className="w-10 h-1.5 bg-[#1F1B2E]/15 rounded-full mx-auto mb-3 sm:hidden" />

          {/* Header */}
          <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between gap-3 pb-3 pt-1 mb-3 border-b border-[#1F1B2E]/10 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4]">
                <Palette className="w-5 h-5 stroke-[2]" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#1F1B2E]">استودیو آرت‌ورک‌های طغرل</h3>
                <p className="text-[11px] text-[#7C758C] font-medium">
                  تصویرسازی اختصاصی خودت رو جایگزین هر بخش کن
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-[#1F1B2E] shadow-xs cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4 stroke-[2]" />
            </button>
          </div>

          {feedback && (
            <div className="mb-3 px-4 py-2.5 rounded-2xl bg-[#CCF7D1] text-[#1F1B2E] text-xs font-bold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Tip */}
          <div className="mb-3 p-3.5 rounded-[20px] bg-[#EDE4FF] text-[#1F1B2E] text-[11px] leading-relaxed font-medium flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-[#7B3FE4] shrink-0 mt-0.5" />
            <span>
              فایل‌های PNG بدون پس‌زمینه (شفاف) یا SVG بهترین ظاهر را روی کارت‌های پاستلی طغرل دارند.
            </span>
          </div>

          {/* Slots list */}
          <div className="overflow-y-auto space-y-2.5 pr-0.5 flex-1">
            {ARTWORK_SLOTS.map((slot) => {
              const hasCustom = !!customMap[slot.id];
              const isUploading = uploadingSlot === slot.id;
              return (
                <div
                  key={slot.id}
                  className="bg-white rounded-[22px] p-3 flex items-center gap-3 shadow-[0_4px_16px_-8px_rgba(31,27,46,0.08)]"
                >
                  <div
                    className="w-16 h-16 rounded-[18px] flex items-center justify-center p-1.5 shrink-0 overflow-hidden"
                    style={{ backgroundColor: slot.defaultBg }}
                  >
                    <ToghroolArtwork slotId={slot.id} className="w-full h-full" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF6F0] text-[#7C758C]">
                        {slot.section}
                      </span>
                      {hasCustom && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CCF7D1] text-[#1F1B2E]">
                          سفارشی
                        </span>
                      )}
                    </div>
                    <h4 className="text-xs font-bold text-[#1F1B2E] truncate mt-1">{slot.title}</h4>
                    <p className="text-[10px] text-[#7C758C] mt-0.5 line-clamp-1">{slot.recommendedSize}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasCustom && (
                      <button
                        type="button"
                        onClick={() => handleResetSlot(slot.id)}
                        className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#FFE5D9] text-[#1F1B2E] flex items-center justify-center cursor-pointer"
                        title="بازگشت به پیش‌فرض طغرل"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <label className="px-3 py-2 rounded-full bg-[#7B3FE4] hover:bg-[#6A2FD4] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors">
                      {isUploading ? (
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{hasCustom ? "تعویض" : "آپلود"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadSlot(slot.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
