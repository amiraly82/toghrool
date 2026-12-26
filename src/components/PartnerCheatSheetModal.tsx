import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Sparkles,
  Heart,
  Coffee,
  Shirt,
  Footprints,
  Flower2,
  UtensilsCrossed,
  Palette,
  ShieldAlert,
  Save,
  Check,
  Send,
  Sparkle,
  Gem,
  Smile
} from "lucide-react";
import { PartnerCheatSheet, UserProfile } from "../types";
import { fetchFromPhpApi } from "../apiClient";

interface PartnerCheatSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  partnerProfile: UserProfile | null;
  onCheatSheetUpdated: (updated: PartnerCheatSheet) => void;
  onSendPoke?: (message: string) => void;
}

const LOVE_LANGUAGES = [
  { id: "words", label: "کلمات تاییدبخش و محبت‌آمیز 💌" },
  { id: "quality_time", label: "وقت باکیفیت و دونفره ⏳" },
  { id: "receiving_gifts", label: "دریافت هدیه و سورپرایز 🎁" },
  { id: "acts_of_service", label: "کمک و توجه به نیازها 🤝" },
  { id: "physical_touch", label: "آغوش و لمس فیزیکی 🫂" }
];

export const PartnerCheatSheetModal: React.FC<PartnerCheatSheetModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  partnerProfile,
  onCheatSheetUpdated,
  onSendPoke
}) => {
  const [activeTab, setActiveTab] = useState<"view_partner" | "edit_mine">("view_partner");

  const [myCheatSheet, setMyCheatSheet] = useState<PartnerCheatSheet>(() => {
    return userProfile.cheatSheet || {};
  });

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [pokeSent, setPokeSent] = useState(false);

  if (!isOpen) return null;

  const partnerCheat = partnerProfile?.cheatSheet || null;
  const partnerName = partnerProfile?.displayName || "پارتنر";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...myCheatSheet,
        updatedAt: Date.now()
      };
      const res = await fetchFromPhpApi("updateCheatSheet", { cheatSheet: payload }, "POST");
      if (res && res.status === "success") {
        onCheatSheetUpdated(payload);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
      }
    } catch (err) {
      console.error("Error saving cheat sheet:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleRequestPartnerFill = () => {
    if (onSendPoke) {
      onSendPoke(`عزیزم، تقلب‌نامه شناختت رو در پروفایل پر کن تا بدونم چه چیزایی خوشحالت می‌کنه! 📝💖`);
      setPokeSent(true);
      setTimeout(() => setPokeSent(false), 3000);
    }
  };

  const hasPartnerData =
    partnerCheat &&
    Object.values(partnerCheat).some((val) => typeof val === "string" && val.trim().length > 0);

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
          className="bg-[#FAF6F0] border border-[#1F1B2E]/10 rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md p-5 border-b border-[#1F1B2E]/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-full bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4] shadow-xs">
                <Sparkles className="w-5 h-5 stroke-[2]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#1F1B2E]">تقلب‌نامه شناخت پارتنر 📝✨</h3>
                <p className="text-[11px] text-[#7A7485] font-bold">راهنمای اختصاصی علایق و جزییات برای غافلگیری‌های عاشقانه</p>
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

          {/* Mode Switcher Tabs */}
          <div className="px-5 pt-3.5 pb-2 flex items-center gap-2 shrink-0 bg-[#FAF6F0]">
            <button
              type="button"
              onClick={() => setActiveTab("view_partner")}
              className={`flex-1 py-2.5 rounded-full text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === "view_partner"
                  ? "bg-[#1F1B2E] border-[#1F1B2E] text-white shadow-xs"
                  : "bg-white border-[#1F1B2E]/10 text-[#1F1B2E]"
              }`}
            >
              <Heart className="w-3.5 h-3.5 stroke-[2]" />
              <span>تقلب‌نامه {partnerName}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("edit_mine")}
              className={`flex-1 py-2.5 rounded-full text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === "edit_mine"
                  ? "bg-[#1F1B2E] border-[#1F1B2E] text-white shadow-xs"
                  : "bg-white border-[#1F1B2E]/10 text-[#1F1B2E]"
              }`}
            >
              <Sparkle className="w-3.5 h-3.5 stroke-[2]" />
              <span>مشخصات من برای پارتنرم</span>
            </button>
          </div>

          {/* Content Area */}
          <div className="p-5 overflow-y-auto flex-1 space-y-4">
            {activeTab === "view_partner" ? (
              <div>
                {!partnerProfile?.coupleId ? (
                  <div className="text-center py-10 px-4 bg-white border border-[#1F1B2E]/10 rounded-[24px] shadow-xs">
                    <Heart className="w-12 h-12 text-[#E83E8C] mx-auto mb-3 stroke-[2]" />
                    <p className="text-sm font-black text-[#1F1B2E]">هنوز به پارتنرت متصل نشده‌ای</p>
                    <p className="text-xs text-[#7A7485] font-medium mt-1">پس از ورود پارتنر با کد اختصاصی، تقلب‌نامه او اینجا نمایش داده می‌شود.</p>
                  </div>
                ) : !hasPartnerData ? (
                  <div className="text-center py-9 px-4 bg-white border border-[#1F1B2E]/10 rounded-[24px] shadow-xs">
                    <div className="w-14 h-14 rounded-full bg-[#FFD8EC] text-[#E83E8C] flex items-center justify-center mx-auto mb-3">
                      <Sparkles className="w-7 h-7 stroke-[2]" />
                    </div>
                    <h4 className="text-sm font-black text-[#1F1B2E]">تقلب‌نامه {partnerName} هنوز خالی است</h4>
                    <p className="text-xs text-[#7A7485] font-medium mt-1.5 max-w-xs mx-auto leading-relaxed">
                      {partnerName} هنوز جزییات علایق خود (سایز، قهوه محبوب، گل مورد علاقه و...) را ثبت نکرده است.
                    </p>

                    <button
                      type="button"
                      onClick={handleRequestPartnerFill}
                      disabled={pokeSent}
                      className="mt-4 px-5 py-3 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-bold rounded-full transition-all cursor-pointer inline-flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-50 shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5 text-[#FF85B3]" />
                      <span>{pokeSent ? "یادآوری ارسال شد! 💌" : `درخواست تکمیل از ${partnerName}`}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-[#FFD8EC] border border-[#E83E8C]/15 rounded-[18px] p-3 flex items-center justify-between text-xs font-bold text-[#1F1B2E]">
                      <span className="flex items-center gap-1.5">
                        <Heart className="w-4 h-4 text-[#E83E8C] fill-current" />
                        <span>راهنمای خوشحال کردن {partnerName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRequestPartnerFill}
                        className="text-[11px] bg-white border border-[#1F1B2E]/10 px-2.5 py-0.5 rounded-full text-[#1F1B2E] cursor-pointer shadow-xs"
                      >
                        {pokeSent ? "ارسال شد! 💖" : "یادآوری به‌روزرسانی"}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {partnerCheat?.clothingSize && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#FFF0B3] flex items-center justify-center text-[#1F1B2E] shrink-0">
                            <Shirt className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">سایز لباس</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.clothingSize}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.shoeSize && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#CCF7D1] flex items-center justify-center text-[#1A6329] shrink-0">
                            <Footprints className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">سایز کفش</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.shoeSize}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.ringSize && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4] shrink-0">
                            <Gem className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">سایز انگشتر</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.ringSize}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.favoriteDrink && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#FAF6F0] flex items-center justify-center text-[#1F1B2E] shrink-0">
                            <Coffee className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">قهوه یا نوشیدنی محبوب</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.favoriteDrink}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.favoriteFlower && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#FFD8EC] flex items-center justify-center text-[#E83E8C] shrink-0">
                            <Flower2 className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">گل مورد علاقه</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.favoriteFlower}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.favoriteFood && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#FFE3C8] flex items-center justify-center text-[#1F1B2E] shrink-0">
                            <UtensilsCrossed className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">غذای آرامش‌بخش و محبوب</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.favoriteFood}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.favoriteColor && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#C9F0FF] flex items-center justify-center text-[#1F1B2E] shrink-0">
                            <Palette className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">رنگ مورد علاقه</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.favoriteColor}</p>
                          </div>
                        </div>
                      )}

                      {partnerCheat?.perfumeStyle && (
                        <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3 flex items-start gap-2.5 shadow-xs">
                          <div className="w-9 h-9 rounded-full bg-[#CCF7D1] flex items-center justify-center text-[#1A6329] shrink-0">
                            <Sparkle className="w-4 h-4 stroke-[2]" />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7485]">سبک رایحه و عطر</span>
                            <p className="text-xs font-bold text-[#1F1B2E] mt-0.5">{partnerCheat.perfumeStyle}</p>
                          </div>
                        </div>
                      )}
                    </div>

                    {partnerCheat?.loveLanguage && (
                      <div className="bg-white border border-[#1F1B2E]/10 rounded-[18px] p-3.5 shadow-xs">
                        <span className="text-[10px] font-bold text-[#7A7485] flex items-center gap-1.5 mb-1">
                          <Heart className="w-3.5 h-3.5 text-[#E83E8C]" />
                          <span>زبان عشق اصلی</span>
                        </span>
                        <p className="text-xs font-bold text-[#1F1B2E]">
                          {LOVE_LANGUAGES.find((l) => l.id === partnerCheat.loveLanguage)?.label || partnerCheat.loveLanguage}
                        </p>
                      </div>
                    )}

                    {partnerCheat?.allergies && (
                      <div className="bg-[#FFE3C8] border border-[#1F1B2E]/10 rounded-[18px] p-3.5">
                        <span className="text-[10px] font-bold text-[#1F1B2E] flex items-center gap-1.5 mb-1">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>آلرژی‌ها، پرهیزها و خط قرمزهای غذایی</span>
                        </span>
                        <p className="text-xs font-bold text-[#1F1B2E]">{partnerCheat.allergies}</p>
                      </div>
                    )}

                    {partnerCheat?.littleFantasies && (
                      <div className="bg-[#CCF7D1] border border-[#1A6329]/15 rounded-[18px] p-3.5">
                        <span className="text-[10px] font-bold text-[#1F1B2E] flex items-center gap-1.5 mb-1">
                          <Smile className="w-3.5 h-3.5" />
                          <span>دلخوشی‌ها و فانتزی‌های کوچک</span>
                        </span>
                        <p className="text-xs font-medium text-[#1F1B2E] leading-relaxed whitespace-pre-line">
                          {partnerCheat.littleFantasies}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Edit My Cheat Sheet Form */
              <form onSubmit={handleSave} className="space-y-3.5">
                <p className="text-xs text-[#7A7485] font-medium leading-relaxed">
                  اطلاعات زیر به {partnerName} کمک می‌کند در خرید هدیه، سفارش خوراکی و قرارها شما را خوشحال‌تر کند.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">سایز لباس</label>
                    <input
                      type="text"
                      placeholder="مثلاً M / 38 / اورسایز"
                      value={myCheatSheet.clothingSize || ""}
                      onChange={(e) => setMyCheatSheet({ ...myCheatSheet, clothingSize: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">سایز کفش</label>
                    <input
                      type="text"
                      placeholder="مثلاً 38 / 42"
                      value={myCheatSheet.shoeSize || ""}
                      onChange={(e) => setMyCheatSheet({ ...myCheatSheet, shoeSize: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">سایز انگشتر</label>
                    <input
                      type="text"
                      placeholder="مثلاً 6 / 14 / باریک"
                      value={myCheatSheet.ringSize || ""}
                      onChange={(e) => setMyCheatSheet({ ...myCheatSheet, ringSize: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">رنگ محبوب</label>
                    <input
                      type="text"
                      placeholder="مثلاً بنفش، سبز زیتونی، سرمه‌ای"
                      value={myCheatSheet.favoriteColor || ""}
                      onChange={(e) => setMyCheatSheet({ ...myCheatSheet, favoriteColor: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">قهوه یا نوشیدنی محبوب</label>
                  <input
                    type="text"
                    placeholder="مثلاً آیس کارامل ماکیاتو با شیر بادام / چای بهارنارنج"
                    value={myCheatSheet.favoriteDrink || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, favoriteDrink: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">گل مورد علاقه</label>
                  <input
                    type="text"
                    placeholder="مثلاً پیونی، رز هلندی قرمز، آفتابگردان، ارکیده"
                    value={myCheatSheet.favoriteFlower || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, favoriteFlower: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">غذای محبوب یا آرامش‌بخش (Comfort Food)</label>
                  <input
                    type="text"
                    placeholder="مثلاً پیتزا سیر و استیک / قورمه‌سبزی / سوشی"
                    value={myCheatSheet.favoriteFood || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, favoriteFood: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">سبک رایحه و عطر محبوب</label>
                  <input
                    type="text"
                    placeholder="مثلاً گرم و وانیلی / خنک و مرکباتی / چوبی و تلخ"
                    value={myCheatSheet.perfumeStyle || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, perfumeStyle: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">زبان عشق اصلی شما</label>
                  <select
                    value={myCheatSheet.loveLanguage || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, loveLanguage: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  >
                    <option value="">انتخاب کنید...</option>
                    {LOVE_LANGUAGES.map((lang) => (
                      <option key={lang.id} value={lang.id}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">آلرژی‌ها، حساسیت‌ها و پرهیزها</label>
                  <input
                    type="text"
                    placeholder="مثلاً به باقلا، بادام‌زمینی، لاکتوز، فلفل تند"
                    value={myCheatSheet.allergies || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, allergies: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1F1B2E] mb-1">فانتزی‌ها و دلخوشی‌های کوچک</label>
                  <textarea
                    rows={2}
                    placeholder="مثلاً شب‌گردی با موزیک، صبحانه در تخت‌خواب، بوی کتاب نو، قدم زدن زیر بارون..."
                    value={myCheatSheet.littleFantasies || ""}
                    onChange={(e) => setMyCheatSheet({ ...myCheatSheet, littleFantasies: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-xs font-medium text-[#1F1B2E] focus:outline-none resize-none transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3.5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 shadow-sm"
                >
                  {saveSuccess ? (
                    <>
                      <Check className="w-4 h-4 text-[#6BCB77] stroke-[2.2]" />
                      <span>با موفقیت ذخیره شد! 🎉</span>
                    </>
                  ) : saving ? (
                    <span>در حال ذخیره...</span>
                  ) : (
                    <>
                      <Save className="w-4 h-4 text-[#FFE066] stroke-[2]" />
                      <span>ذخیره تقلب‌نامه من</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default PartnerCheatSheetModal;
