import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { 
  Heart, Plus, Trash2, Calendar as CalendarIcon, BookOpen, Film, ShoppingBag, MapPin, Compass, 
  Send, ExternalLink, Flame, Sparkles, LogOut, CheckCircle, Bell, BellOff, RefreshCw, ChevronLeft, ChevronRight, 
  MessageCircleHeart, X, Edit2, User, Palette, Layers, Pizza, Coffee, Music, Smile, Camera, Gift, Settings,
  Droplet, HeartHandshake, Search, Wallet, Smartphone, Download, Maximize2, Lock, Unlock,
  Copy, Check, Key, Share2, MoreHorizontal, Zap, SlidersHorizontal, Minus, MessageCircle, Home, Dices
} from "lucide-react";

import FinanceSection from "./FinanceSection";
import ImpoPeriodTracker from "./ImpoPeriodTracker";
import JalaliDatePicker from "./JalaliDatePicker";
import DateRouletteModal from "./DateRouletteModal";
import EmotionalStatusSheet from "./EmotionalStatusSheet";
import EmpathyCoPilotCard from "./EmpathyCoPilotCard";
import DailyQuestionCard from "./DailyQuestionCard";
import DailyQuestionModal from "./DailyQuestionModal";
import PartnerCheatSheetModal from "./PartnerCheatSheetModal";
import WhiteFlagModal from "./WhiteFlagModal";
import WhiteFlagReceivedModal from "./WhiteFlagReceivedModal";
import AnniversaryModal, { calculateDaysBetween } from "./AnniversaryModal";
import PartnerHubSheet from "./PartnerHubSheet";
import CoupleMessenger from "./messenger/CoupleMessenger";
import { formatMessagePreviewText } from "../utils/coupleMessengerLogic";
import { CoupleChatUnreadSummary } from "../types";
import { ToghroolArtwork, ArtworkStudioModal, ArtworkSlotId } from "./ToghroolMascot";
import { LexGuidanceCard } from "./LexGuidanceCard";
import { LexUnderlineTabs, LexEmptyState, LexSectionHeader, LexWaveStrip } from "./LexUI";
import { getGenderTheme } from "../utils/genderTheme";
import { triggerPwaInstall } from "../utils/pwaInstall";
import { NeoWishSticker, NeoCoolHeartMascot, NeoSparkle } from "./NeoBrutalStickers";
import { getTehranDateString } from "../utils/dailyQuestions";
import {
  triggerDeviceNotification,
  triggerHardwareVibration,
  requestDeviceNotificationPermission,
  subscribeUserToPushNotifications,
  playHeartbeatAudio,
  HEARTBEAT_VIBRATION_PATTERN
} from "../utils/deviceNotifications";
import { getNeedStatusOption, getBatteryVisual } from "../utils/emotionalStatus";
import { toPersianDigits } from "../utils/jalali";

// @ts-ignore
import { toJalaali, toGregorian, jalaaliMonthLength, isLeapJalaaliYear } from "jalaali-js";

// Gregorian to Jalali (Solar) conversion helpers using official jalaali-js package
function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const res = toJalaali(gy, gm, gd);
  return [res.jy, res.jm, res.jd];
}

const JALALI_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"
];

function formatPersianDate(dateStr: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const gy = parseInt(parts[0], 10);
  const gm = parseInt(parts[1], 10);
  const gd = parseInt(parts[2], 10);
  if (isNaN(gy) || isNaN(gm) || isNaN(gd)) return dateStr;
  const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
  return `${jd} ${JALALI_MONTHS[jm - 1]} ${jy}`;
}

function isJalaliLeapYear(jy: number): boolean {
  return isLeapJalaaliYear(jy);
}

function getJalaliDaysInMonth(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm);
}

function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  const res = toGregorian(jy, jm, jd);
  return [res.gy, res.gm, res.gd];
}

function getTehranDate(): Date {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hour12: false
    });
    const parts = formatter.formatToParts(new Date());
    const partMap = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return new Date(
      parseInt(partMap.year, 10),
      parseInt(partMap.month, 10) - 1,
      parseInt(partMap.day, 10),
      parseInt(partMap.hour, 10),
      parseInt(partMap.minute, 10),
      parseInt(partMap.second, 10)
    );
  } catch (e) {
    return new Date();
  }
}

function formatTehranDateAndTime(date: Date) {
  const [jy, jm, jd] = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const weekdays = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
  const weekday = weekdays[date.getDay()];
  const timeStr = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  return {
    weekday,
    jalaliDateStr: `${jd} ${JALALI_MONTHS[jm - 1]} ${jy}`,
    timeStr
  };
}

const SYMPTOM_LABELS: Record<string, string> = {
  cramps: "درد شکم و دل‌پیچه 💥",
  headache: "سردرد 🤕",
  bloating: "نفخ بدنی 🎈",
  backache: "کمردرد 🪵",
  fatigue: "خستگی مفرط 🥱",
  tender_breasts: "حساسیت سینه‌ها 🍒",
  insomnia: "بی‌خوابی 🦉",
};

const MOOD_LABELS: Record<string, string> = {
  happy: "خوشحال و پرانرژی 😊",
  sensitive: "حساس و دل‌نازک 🥺",
  tired: "خسته و بی‌حال 😴",
  crampy: "کلافه و بی‌حوصله 🌪️",
  anxious: "نگران و مضطرب 😰",
  neutral: "معمولی و آرام 😐",
};

const FLOW_LABELS: Record<string, string> = {
  none: "بدون خونریزی ⚪",
  light: "کم / سبک 💧",
  medium: "متوسط 🩸",
  heavy: "زیاد / شدید 🔥",
};
import { auth } from "../firebase";
import { WishlistItem, UserProfile, LinkPreview, Poke, Memory, MemoryComment, MemoryReaction, ImpoPeriodSettings, WishlistBudget } from "../types";
import { calculateCycleStatus } from "../utils/impoCycleEngine";
import { fetchFromPhpApi, clearAuthSession } from "../apiClient";

interface DashboardProps {
  userProfile: UserProfile;
  onRefreshProfile: () => void;
  onUpdateUserProfile?: (updated: UserProfile) => void;
  onOpenPairingModal?: () => void;
}

// Preset configurations for adding custom shelves (categories)
const PRESET_ICONS: Record<string, any> = {
  Heart, Sparkles, Compass, MapPin, ShoppingBag, BookOpen, Film, Coffee, Pizza, Music, Palette, Smile, Camera, Gift, Flame
};

const PRESET_ICONS_LIST = [
  { name: "Heart", label: "💖 قلب" },
  { name: "Sparkles", label: "✨ درخشش" },
  { name: "Compass", label: "🧭 سفرهامون" },
  { name: "MapPin", label: "📍 آدرس‌ها" },
  { name: "ShoppingBag", label: "🛍️ خریدنی" },
  { name: "BookOpen", label: "📖 کتاب" },
  { name: "Film", label: "🎬 فیلم و سریال" },
  { name: "Coffee", label: "☕ کافه‌گردی" },
  { name: "Pizza", label: "🍕 غذاگردی" },
  { name: "Music", label: "🎵 آهنگ‌ها" },
  { name: "Palette", label: "🎨 هنری" },
  { name: "Smile", label: "😊 حس خوب" },
  { name: "Camera", label: "📷 عکاسی" },
  { name: "Gift", label: "🎁 کادو" },
  { name: "Flame", label: "🔥 هیجان" }
];

const PRESET_COLORS_LIST = [
  { name: "rose", label: "صورتی پاستلی", bg: "bg-[#EBA2F8]", border: "border-[#E5ADD2]", color: "text-[#1C1C1C]", barHex: "#EBA2F8" },
  { name: "pink", label: "گلبهی ملایم", bg: "bg-[#F9C6B8]", border: "border-[#EAAC9C]", color: "text-[#1C1C1C]", barHex: "#F9C6B8" },
  { name: "emerald", label: "سبز مریم‌گلی", bg: "bg-[#A7B86C]", border: "border-[#94A659]", color: "text-[#1C1C1C]", barHex: "#A7B86C" },
  { name: "blue", label: "آبی پودری", bg: "bg-[#A9ABEE]", border: "border-[#9EB9E8]", color: "text-[#1C1C1C]", barHex: "#A9ABEE" },
  { name: "violet", label: "یاسی ملایم", bg: "bg-[#E2C9F4]", border: "border-[#CEB0E4]", color: "text-[#1C1C1C]", barHex: "#E2C9F4" },
  { name: "amber", label: "زرد کره‌ای", bg: "bg-[#FFFF66]", border: "border-[#E5C954]", color: "text-[#1C1C1C]", barHex: "#FFFF66" },
  { name: "indigo", label: "سبز روشن", bg: "bg-[#DCE6B5]", border: "border-[#C6D49A]", color: "text-[#1C1C1C]", barHex: "#DCE6B5" },
  { name: "teal", label: "شنی گرم", bg: "bg-[#E9E7E1]", border: "border-[#DED9C8]", color: "text-[#1C1C1C]", barHex: "#A7B86C" }
];

const PRESET_AVATARS = ["🐱", "🐰", "🦊", "🐻", "🐼", "🐨", "🦁", "🐯", "🦄", "💖", "✨", "🧸", "🐣", "🥑", "🍕"];

// Default shelves (categories)
const DEFAULT_CATEGORIES = [
  { id: "place", label: "جاهایی که بریم", iconName: "MapPin", color: "text-[#1C1C1C]", bg: "bg-[#A7B86C]", border: "border-[#94A659]", barHex: "#A7B86C", icon: MapPin },
  { id: "buy", label: "خریدنی‌ها", iconName: "ShoppingBag", color: "text-[#1C1C1C]", bg: "bg-[#A9ABEE]", border: "border-[#9EB9E8]", barHex: "#A9ABEE", icon: ShoppingBag },
  { id: "trip", label: "سفرهامون", iconName: "Compass", color: "text-[#1C1C1C]", bg: "bg-[#EBA2F8]", border: "border-[#E5ADD2]", barHex: "#EBA2F8", icon: Compass },
  { id: "book", label: "کتاب‌هایی که بخونیم", iconName: "BookOpen", color: "text-[#1C1C1C]", bg: "bg-[#FFFF66]", border: "border-[#E5C954]", barHex: "#FFFF66", icon: BookOpen },
  { id: "movie", label: "فیلم‌هایی که ببینیم", iconName: "Film", color: "text-[#1C1C1C]", bg: "bg-[#F9C6B8]", border: "border-[#EAAC9C]", barHex: "#F9C6B8", icon: Film }
];

// Helper to render Soft Pastel user avatars with crisp white ring
const renderAvatar = (profile: UserProfile | null, fallbackLetter = "❤️", sizeClasses = "w-10 h-10", ringClasses = "") => {
  if (!profile) {
    return (
      <div className={`${sizeClasses} ${ringClasses} bg-[#EDE4FF] rounded-full flex items-center justify-center ring-2 ring-white text-xs font-bold text-[#1F1B2E] shadow-xs`}>
        {fallbackLetter}
      </div>
    );
  }
  const isEmoji = profile.photoURL && profile.photoURL.length <= 4;
  if (profile.photoURL && !isEmoji) {
    return (
      <img
        src={profile.photoURL}
        alt={profile.displayName}
        className={`${sizeClasses} ${ringClasses} rounded-full object-cover ring-2 ring-white bg-[#EDE4FF] shadow-xs`}
        referrerPolicy="no-referrer"
        onError={(e) => {
          (e.target as any).src = "https://api.dicebear.com/7.x/adventurer/svg?seed=" + profile.uid;
        }}
      />
    );
  } else if (profile.photoURL && isEmoji) {
    return (
      <div className={`${sizeClasses} ${ringClasses} bg-[#EDE4FF] rounded-full flex items-center justify-center ring-2 ring-white text-lg shadow-xs`}>
        {profile.photoURL}
      </div>
    );
  } else {
    const initial = profile.displayName ? profile.displayName.charAt(0) : "💕";
    return (
      <div className={`${sizeClasses} ${ringClasses} bg-[#FFD8EC] text-[#1F1B2E] rounded-full flex items-center justify-center ring-2 ring-white font-bold text-sm shadow-xs`}>
        {initial}
      </div>
    );
  }
};

export default function Dashboard({ userProfile, onRefreshProfile, onUpdateUserProfile, onOpenPairingModal }: DashboardProps) {
  const effectiveCoupleIdInit = userProfile?.coupleId || userProfile?.uid || "";

  const [items, setItems] = useState<WishlistItem[]>(() => {
    try {
      const raw = effectiveCoupleIdInit ? localStorage.getItem(`toghrool_cached_wishlist_${effectiveCoupleIdInit}`) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [pokes, setPokes] = useState<Poke[]>(() => {
    try {
      const raw = effectiveCoupleIdInit ? localStorage.getItem(`toghrool_cached_pokes_${effectiveCoupleIdInit}`) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeTab, setActiveTab] = useState<string>("home");
  const [showCoupleMessenger, setShowCoupleMessenger] = useState<boolean>(false);
  const [chatUnreadSummary, setChatUnreadSummary] = useState<CoupleChatUnreadSummary>({
    unreadCount: 0,
    partnerTyping: false,
    lastMessage: null
  });

  // Lightweight unread & last-message polling for Couple Cloud Messenger
  useEffect(() => {
    if (!userProfile?.uid || showCoupleMessenger) return;
    let active = true;

    const refreshChatSummary = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetchFromPhpApi("getChatUnreadSummary");
        if (active && res && res.status === "success") {
          setChatUnreadSummary({
            unreadCount: Number(res.unreadCount) || 0,
            partnerTyping: Boolean(res.partnerTyping),
            lastMessage: res.lastMessage || null
          });
        }
      } catch {}
    };

    void refreshChatSummary();
    const timer = window.setInterval(refreshChatSummary, 14000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [userProfile?.uid, userProfile?.coupleId, showCoupleMessenger]);
  const [showArtworkStudio, setShowArtworkStudio] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(() => {
    try {
      if (effectiveCoupleIdInit && localStorage.getItem(`toghrool_cached_wishlist_${effectiveCoupleIdInit}`)) {
        return false;
      }
    } catch {}
    return true;
  });
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);
  const syncNowRef = useRef<(() => Promise<void>) | null>(null);
  const [periodLogTrigger, setPeriodLogTrigger] = useState<number>(0);

  // Dynamic Gender Theme (Male: Sky Blue #38BDF8 | Female: Blossom Pink #FB7185)
  const [currentGender, setCurrentGender] = useState<"female" | "male">(
    () => userProfile?.gender || "male"
  );

  useEffect(() => {
    if (userProfile?.gender) {
      setCurrentGender(userProfile.gender);
    }
  }, [userProfile?.gender]);

  const theme = getGenderTheme(currentGender);

  const handleToggleGender = async () => {
    const nextGender = currentGender === "male" ? "female" : "male";
    setCurrentGender(nextGender);
    if (onUpdateUserProfile) {
      onUpdateUserProfile({
        ...userProfile,
        gender: nextGender
      });
    }
    try {
      await fetchFromPhpApi("updateProfile", { gender: nextGender });
    } catch (err) {
      console.warn("Could not persist gender update:", err);
    }
  };

  // Memories states
  const [memories, setMemories] = useState<Memory[]>(() => {
    try {
      const raw = effectiveCoupleIdInit ? localStorage.getItem(`toghrool_cached_memories_${effectiveCoupleIdInit}`) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [showAddMemoryModal, setShowAddMemoryModal] = useState(false);
  const [selectedMemory, setSelectedMemory] = useState<Memory | null>(null);
  const [memoryFormTitle, setMemoryFormTitle] = useState("");
  const [memoryFormDate, setMemoryFormDate] = useState("");
  const [memoryFormContent, setMemoryFormContent] = useState("");
  const [memoryFormImageUrl, setMemoryFormImageUrl] = useState("");
  const [memoryFormIsTimeCapsule, setMemoryFormIsTimeCapsule] = useState(false);
  const [memoryFormUnlockDate, setMemoryFormUnlockDate] = useState("");
  const [isUploadingMemoryImage, setIsUploadingMemoryImage] = useState(false);
  const [memoryCommentText, setMemoryCommentText] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [showDailyQuestionModal, setShowDailyQuestionModal] = useState(false);
  const [dailyQuestionRefreshTrigger, setDailyQuestionRefreshTrigger] = useState(0);
  const hasCheckedDailyAutoPopup = useRef(false);
  const [copiedCoupleCode, setCopiedCoupleCode] = useState(false);
  const notifiedPokeIds = useRef<Set<string>>(new Set());
  const hasInitializedPokes = useRef(false);

  const handleCopyCoupleCode = () => {
    if (userProfile?.coupleCode) {
      navigator.clipboard.writeText(userProfile.coupleCode);
      setCopiedCoupleCode(true);
      triggerHardwareVibration([80, 50, 80]);
      setTimeout(() => setCopiedCoupleCode(false), 2000);
    }
  };

  const handleShareCoupleCode = async () => {
    if (!userProfile?.coupleCode) return;
    const appOrigin = typeof window !== "undefined" && window.location.origin ? window.location.origin : "https://toghrool.amiralyeasy.ir";
    const shareText = `سلام عزیزم! با این کد در اپلیکیشن دونفره طغرل به من وصل شو:\nکد اتصال شما: ${userProfile.coupleCode}\nورود مستقیم: ${appOrigin}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "کد اتصال در اپلیکیشن طغرل",
          text: shareText,
          url: appOrigin
        });
      } catch (e) {
        handleCopyCoupleCode();
      }
    } else {
      handleCopyCoupleCode();
    }
  };

  const [activeLovePingAlert, setActiveLovePingAlert] = useState<Poke | null>(null);
  const [activeWhiteFlagAlert, setActiveWhiteFlagAlert] = useState<Poke | null>(null);
  const [showPartnerCheatSheetModal, setShowPartnerCheatSheetModal] = useState(false);
  const [showWhiteFlagModal, setShowWhiteFlagModal] = useState(false);
  const [showAnniversaryModal, setShowAnniversaryModal] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showPartnerHub, setShowPartnerHub] = useState(false);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [showMemoriesSearch, setShowMemoriesSearch] = useState(false);
  const [openWishMenuId, setOpenWishMenuId] = useState<string | null>(null);
  const [openReactionMemoryId, setOpenReactionMemoryId] = useState<string | null>(null);
  const [empathyDismissed, setEmpathyDismissed] = useState(() => {
    try {
      return sessionStorage.getItem("empathy_copilot_dismissed") === "1";
    } catch {
      return false;
    }
  });

  const getNotifiedPokeIds = (): Set<string> => {
    try {
      const raw = localStorage.getItem("toghrool_notified_poke_ids");
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  };

  const markPokeIdNotified = (id: string) => {
    try {
      const set = getNotifiedPokeIds();
      set.add(id);
      const arr = Array.from(set).slice(-150);
      localStorage.setItem("toghrool_notified_poke_ids", JSON.stringify(arr));
    } catch {}
  };

  // Dynamic state for custom settings
  const [partnerProfile, setPartnerProfile] = useState<UserProfile | null>(() => {
    try {
      if (userProfile?.uid) {
        const raw = localStorage.getItem(`toghrool_cached_partner_${userProfile.uid}`);
        if (raw) {
          return JSON.parse(raw);
        }
      }
      if ((userProfile as any)?.partner) {
        return (userProfile as any).partner;
      }
    } catch {}
    return null;
  });
  const isPartnerOnline = partnerProfile
    ? partnerProfile.isOnline === true || (!!partnerProfile.lastActiveAt && (Date.now() - partnerProfile.lastActiveAt < 90000))
    : false;
  const [customCategories, setCustomCategories] = useState<any[]>([]);
  const [customTabs, setCustomTabs] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);

  // Modal controls
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAddShelfModal, setShowAddShelfModal] = useState(false);
  const [showAddTabModal, setShowAddTabModal] = useState(false);
  const [showAddNoteModal, setShowAddNoteModal] = useState(false);

  // Profile fields
  const [editDisplayName, setEditDisplayName] = useState(userProfile.displayName || "");
  const [editPhotoURL, setEditPhotoURL] = useState(userProfile.photoURL || "");
  const [editGender, setEditGender] = useState<'female' | 'male'>(userProfile.gender || 'female');
  const [impoSettings, setImpoSettings] = useState<ImpoPeriodSettings | null>(() => {
    try {
      const targetId = userProfile.coupleId || userProfile.uid;
      const cached = localStorage.getItem(`impo_period_settings_${targetId}`);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return null;
  });
  const [showCycleOnCalendar, setShowCycleOnCalendar] = useState<boolean>(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isStandalone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true
    );
  });

  useEffect(() => {
    if (userProfile) {
      setEditDisplayName(userProfile.displayName || "");
      setEditPhotoURL(userProfile.photoURL || "");
      if (userProfile.gender) {
        setEditGender(userProfile.gender);
      }
    }
  }, [userProfile.uid, userProfile.displayName, userProfile.photoURL, userProfile.gender, showProfileModal]);

  // Image Crop states
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropScale, setCropScale] = useState<number>(1);
  const [cropOffset, setCropOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  // Memory Image Cropper States (16:9 aspect ratio)
  const [memoryRawImageSrc, setMemoryRawImageSrc] = useState<string | null>(null);
  const [memoryCropImageSrc, setMemoryCropImageSrc] = useState<string | null>(null);
  const [memoryCropScale, setMemoryCropScale] = useState<number>(1);
  const [memoryCropOffset, setMemoryCropOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingMemoryCrop, setIsDraggingMemoryCrop] = useState(false);
  const [memoryDragStart, setMemoryDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [memoryImageDimensions, setMemoryImageDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const memoryCropViewportRef = useRef<HTMLDivElement>(null);

  // Lightbox modal state for full-size uncropped memory preview
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string; date?: string } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Custom category / shelf fields
  const [newShelfLabel, setNewShelfLabel] = useState("");
  const [newShelfIcon, setNewShelfIcon] = useState("Heart");
  const [newShelfColor, setNewShelfColor] = useState("rose");

  // Custom tab fields
  const [newTabTitle, setNewTabTitle] = useState("");
  const [newTabIcon, setNewTabIcon] = useState("✨");

  // Custom tab scrapbook note fields
  const [newNoteContent, setNewNoteContent] = useState("");
  const [newNoteColor, setNewNoteColor] = useState("yellow");

  // Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<string>("place");
  const [newBudget, setNewBudget] = useState<WishlistBudget>("medium");
  const [newDesc, setNewDesc] = useState("");
  const [newLink, setNewLink] = useState("");
  const [newDate, setNewDate] = useState("");
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [previewData, setPreviewData] = useState<LinkPreview | null>(null);

  // Edit Wish State
  const [showEditWishModal, setShowEditWishModal] = useState(false);
  const [editingWish, setEditingWish] = useState<WishlistItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<string>("place");
  const [editBudget, setEditBudget] = useState<WishlistBudget>("medium");
  const [editDesc, setEditDesc] = useState("");
  const [editLink, setEditLink] = useState("");
  const [editDate, setEditDate] = useState("");
  const [fetchingEditPreview, setFetchingEditPreview] = useState(false);
  const [editPreviewData, setEditPreviewData] = useState<LinkPreview | null>(null);

  // Phase 1: Emotional Status & Date Roulette States
  const [myBatteryLevel, setMyBatteryLevel] = useState<number>(userProfile.batteryLevel ?? 80);
  const [myNeedStatus, setMyNeedStatus] = useState<string>(userProfile.needStatus ?? "calm");
  const [showEmotionalStatusSheet, setShowEmotionalStatusSheet] = useState(false);
  const [isSendingLovePing, setIsSendingLovePing] = useState(false);
  const [showDateRoulette, setShowDateRoulette] = useState(false);
  const [budgetFilter, setBudgetFilter] = useState<'all' | 'economy' | 'medium' | 'luxury'>('all');

  // Notifications
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [showNotificationAlert, setShowNotificationAlert] = useState<string | null>(null);

  // Custom inline modals for iframe compatibility
  const [customConfirm, setCustomConfirm] = useState<{
    isOpen: boolean;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const [customAlert, setCustomAlert] = useState<{
    isOpen: boolean;
    message: string;
  } | null>(null);

  const triggerConfirm = (message: string, onConfirm: () => void) => {
    setCustomConfirm({
      isOpen: true,
      message,
      onConfirm: () => {
        onConfirm();
        setCustomConfirm(null);
      }
    });
  };

  const triggerAlert = (message: string) => {
    setCustomAlert({
      isOpen: true,
      message
    });
  };

  // Calendar State (Jalali)
  const [currentJalaliYear, setCurrentJalaliYear] = useState(() => {
    const today = getTehranDate();
    const [jy] = gregorianToJalali(today.getFullYear(), today.getMonth() + 1, today.getDate());
    return jy;
  });
  const [currentJalaliMonth, setCurrentJalaliMonth] = useState(() => {
    const today = getTehranDate();
    const [, jm] = gregorianToJalali(today.getFullYear(), today.getMonth() + 1, today.getDate());
    return jm;
  });

  // Period Tracker State (for Shared Calendar overlay)
  const [periodSettings, setPeriodSettings] = useState<{
    cycleLength: number;
    periodLength: number;
    lastPeriodStartDate: string;
  } | null>(null);
  const [periodLogs, setPeriodLogs] = useState<any[]>([]);

  // Notification permission check and background Web Push auto-registration
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      const isGranted = Notification.permission === "granted";
      setNotificationsEnabled(isGranted);
      if (isGranted && userProfile?.uid) {
        subscribeUserToPushNotifications().catch(() => {});
      }
    }
  }, [userProfile?.uid]);

  // Continuous Data Synchronization with Host PHP API (MySQL) with Backoff, Caching & Concurrency Guards
  useEffect(() => {
    if (!userProfile?.coupleId && !userProfile?.uid) return;
    let isMounted = true;
    let isSyncing = false;
    let consecutiveErrors = 0;
    let lastSyncTime = 0;

    const syncWithHost = async () => {
      if (isSyncing || !isMounted || (document.hidden && consecutiveErrors > 0)) return;
      isSyncing = true;
      const effectiveCoupleId = userProfile.coupleId || userProfile.uid;
      let anyError = false;

      // 1. Wishlist Items
      try {
        const wishRes = await fetchFromPhpApi('getWishlist', { coupleId: effectiveCoupleId });
        if (isMounted && wishRes && wishRes.status === 'success' && Array.isArray(wishRes.items)) {
          setItems(wishRes.items);
          try {
            localStorage.setItem(`toghrool_cached_wishlist_${effectiveCoupleId}`, JSON.stringify(wishRes.items));
          } catch {}
          setIsServerUnreachable(false);
        } else if (wishRes?.status === 'offline' || wishRes?.code?.startsWith?.('HTTP_')) {
          anyError = true;
          if (isMounted) setIsServerUnreachable(true);
        }
      } catch (e) {
        anyError = true;
        if (isMounted) setIsServerUnreachable(true);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }

      // 2. Shared Memories (Persisted in MySQL on Host)
      try {
        const memRes = await fetchFromPhpApi('getMemories', { coupleId: effectiveCoupleId });
        if (isMounted && memRes && memRes.status === 'success' && Array.isArray(memRes.memories)) {
          setMemories(memRes.memories);
          try {
            localStorage.setItem(`toghrool_cached_memories_${effectiveCoupleId}`, JSON.stringify(memRes.memories));
          } catch {}
        } else if (memRes?.status === 'offline') {
          anyError = true;
        }
      } catch (e) {
        anyError = true;
      }

      // 3. Pokes (Only when paired with partner)
      if (userProfile.coupleId) {
        try {
          const pokeRes = await fetchFromPhpApi('getPokes', { 
            coupleId: userProfile.coupleId,
            recipientUid: userProfile.uid
          });
          if (isMounted && pokeRes && pokeRes.status === 'success' && Array.isArray(pokeRes.pokes)) {
            const unread = pokeRes.pokes.filter((p: Poke) => !p.read);
            setPokes(unread);
            try {
              localStorage.setItem(`toghrool_cached_pokes_${effectiveCoupleId}`, JSON.stringify(unread));
            } catch {}

            const seenSet = getNotifiedPokeIds();

            unread.forEach((newPoke: Poke) => {
              if (!seenSet.has(newPoke.id) && !notifiedPokeIds.current.has(newPoke.id)) {
                notifiedPokeIds.current.add(newPoke.id);
                markPokeIdNotified(newPoke.id);

                const isLovePing =
                  newPoke.itemId === 'love_ping' ||
                  (newPoke.itemTitle && newPoke.itemTitle.includes('به یادتم')) ||
                  (newPoke.message && newPoke.message.includes('به یادتم'));

                const isWhiteFlag =
                  newPoke.itemId === 'white_flag' ||
                  (newPoke.itemTitle && newPoke.itemTitle.includes('پرچم سفید'));

                const isWhiteFlagAccepted =
                  newPoke.itemId === 'white_flag_accepted';

                triggerDeviceNotification({
                  title: isWhiteFlag
                    ? `🕊️ پرچم سفید از طرف ${newPoke.senderName || 'پارتنرت'}`
                    : isWhiteFlagAccepted
                    ? `💖 آشتی پذیرفته شد از طرف ${newPoke.senderName || 'پارتنرت'}!`
                    : isLovePing
                    ? `💖 ${newPoke.senderName || 'پارتنرت'} الان به یادته!`
                    : `💌 پیام از ${newPoke.senderName || 'پارتنرت'}`,
                  body: newPoke.message || 'یک پیام محبت‌آمیز برات فرستاد 💕',
                  tag: `poke_${newPoke.id}`,
                  isLovePing: isLovePing || isWhiteFlag || isWhiteFlagAccepted
                });

                if (isWhiteFlag) {
                  setActiveWhiteFlagAlert(newPoke);
                } else if (isLovePing) {
                  setActiveLovePingAlert(newPoke);
                }
              }
            });
          } else if (pokeRes?.status === 'offline') {
            anyError = true;
          }
        } catch (e) {
          anyError = true;
        }
      }

      // 4. Period Data for Shared Calendar
      try {
        const periodRes = await fetchFromPhpApi('getPeriodData', {
          coupleId: userProfile.coupleId || '',
          uid: userProfile.uid
        });
        if (isMounted && periodRes && periodRes.status === 'success') {
          if (periodRes.settings) {
            const targetId = userProfile.coupleId || userProfile.uid;
            const localRaw = localStorage.getItem(`impo_period_settings_${targetId}`) || localStorage.getItem(`impo_period_settings_${userProfile.uid}`);
            let localBirthDate: string | undefined;
            if (localRaw) {
              try {
                const parsedLocal = JSON.parse(localRaw);
                if (parsedLocal?.birthDate && parsedLocal.birthDate !== '2000-01-01') {
                  localBirthDate = parsedLocal.birthDate;
                }
              } catch {}
            }
            const mergedPeriodSettings = {
              ...periodRes.settings,
              birthDate: (periodRes.settings.birthDate && periodRes.settings.birthDate !== '2000-01-01')
                ? periodRes.settings.birthDate
                : (localBirthDate || periodRes.settings.birthDate || '2000-01-01')
            };
            setImpoSettings(mergedPeriodSettings);
            setPeriodSettings(mergedPeriodSettings);
            localStorage.setItem(`impo_period_settings_${targetId}`, JSON.stringify(mergedPeriodSettings));
          }
          if (Array.isArray(periodRes.logs)) {
            setPeriodLogs(periodRes.logs);
          }
        } else if (periodRes?.status === 'offline') {
          anyError = true;
        }
      } catch (e) {
        anyError = true;
      }

      // 5. Heartbeat & Partner Status
      if (userProfile.uid) {
        try {
          const hbRes = await fetchFromPhpApi('heartbeat', {
            uid: userProfile.uid,
            partnerUid: userProfile.partnerUid || ''
          });
          if (isMounted && hbRes && hbRes.status === 'success') {
            if (hbRes.partner) {
              setPartnerProfile(prev => {
                const nextPartner: UserProfile = {
                  uid: hbRes.partner.uid,
                  email: prev?.email || '',
                  displayName: hbRes.partner.displayName || prev?.displayName || 'پارتنر',
                  coupleCode: prev?.coupleCode || '',
                  partnerEmail: userProfile.email,
                  partnerUid: userProfile.uid,
                  coupleId: userProfile.coupleId,
                  photoURL: hbRes.partner.photoURL,
                  isOnline: !!hbRes.partner.isOnline,
                  lastActiveAt: hbRes.partner.lastActiveAt,
                  gender: hbRes.partner.gender,
                  batteryLevel: hbRes.partner.batteryLevel,
                  needStatus: hbRes.partner.needStatus,
                  needUpdatedAt: hbRes.partner.needUpdatedAt
                };
                try {
                  localStorage.setItem(`toghrool_cached_partner_${userProfile.uid}`, JSON.stringify(nextPartner));
                } catch {}
                return nextPartner;
              });
            }
            if (hbRes.user) {
              if (typeof hbRes.user.batteryLevel === 'number') {
                setMyBatteryLevel(hbRes.user.batteryLevel);
              }
              if (hbRes.user.needStatus) {
                setMyNeedStatus(hbRes.user.needStatus);
              }
            }
          } else if (hbRes?.status === 'offline') {
            anyError = true;
          }
        } catch (e) {
          anyError = true;
        }
      }

      if (anyError) {
        consecutiveErrors = Math.min(consecutiveErrors + 1, 6);
      } else {
        consecutiveErrors = 0;
        if (isMounted) setIsServerUnreachable(false);
      }

      lastSyncTime = Date.now();
      isSyncing = false;
    };

    syncNowRef.current = syncWithHost;
    const loadingSafety = setTimeout(() => {
      if (isMounted) setLoading(false);
    }, 4000);

    syncWithHost();

    // Balanced 15-second polling loop with exponential backoff if host rejects
    let pollTimer: ReturnType<typeof setTimeout>;
    const scheduleNextPoll = () => {
      const delay = consecutiveErrors > 0 
        ? Math.min(15000 * Math.pow(1.5, consecutiveErrors), 60000)
        : 15000;
      pollTimer = setTimeout(async () => {
        if (!isMounted) return;
        await syncWithHost();
        scheduleNextPoll();
      }, delay);
    };
    scheduleNextPoll();

    const handleVis = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSyncTime > 10000) {
        syncWithHost();
      }
    };
    document.addEventListener('visibilitychange', handleVis);

    return () => {
      isMounted = false;
      syncNowRef.current = null;
      clearTimeout(loadingSafety);
      clearTimeout(pollTimer);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [userProfile.coupleId, userProfile.uid, userProfile.partnerUid]);

  // Persist local items updates to cache so offline reloads remain consistent
  useEffect(() => {
    const effectiveCoupleId = userProfile?.coupleId || userProfile?.uid;
    if (!effectiveCoupleId || items.length === 0) return;
    try {
      localStorage.setItem(`toghrool_cached_wishlist_${effectiveCoupleId}`, JSON.stringify(items));
    } catch {}
  }, [items, userProfile?.coupleId, userProfile?.uid]);

  useEffect(() => {
    const effectiveCoupleId = userProfile?.coupleId || userProfile?.uid;
    if (!effectiveCoupleId || memories.length === 0) return;
    try {
      localStorage.setItem(`toghrool_cached_memories_${effectiveCoupleId}`, JSON.stringify(memories));
    } catch {}
  }, [memories, userProfile?.coupleId, userProfile?.uid]);

  // Compute allCategories dynamically
  const allCategories = [
    ...DEFAULT_CATEGORIES,
    ...customCategories.map(cat => {
      const styles = PRESET_COLORS_LIST.find(col => col.name === cat.color) || PRESET_COLORS_LIST[0];
      const IconComponent = PRESET_ICONS[cat.iconName] || Heart;
      return {
        id: cat.id,
        label: cat.label,
        iconName: cat.iconName,
        color: styles.color,
        bg: styles.bg,
        border: styles.border,
        barHex: styles.barHex,
        icon: IconComponent
      };
    })
  ];

  const normalizeCategoryId = (rawCat?: string): string => {
    if (!rawCat) return "place";
    const legacyMap: Record<string, string> = {
      places: "place",
      travels: "trip",
      travel: "trip",
      shopping: "buy",
      books: "book",
      movies: "movie"
    };
    return legacyMap[rawCat] || rawCat;
  };

  // Sync profile editing inputs when profile updates
  useEffect(() => {
    if (userProfile) {
      setEditDisplayName(userProfile.displayName || "");
      setEditPhotoURL(userProfile.photoURL || "");
    }
  }, [userProfile]);

  // Load Custom Categories (Shelves) from local storage
  useEffect(() => {
    if (!userProfile?.coupleId) return;
    try {
      const stored = localStorage.getItem(`couples_categories_${userProfile.coupleId}`);
      if (stored) {
        setCustomCategories(JSON.parse(stored));
      }
    } catch (e) {}
  }, [userProfile?.coupleId]);

  // Load Custom Tabs from local storage
  useEffect(() => {
    if (!userProfile?.coupleId) return;
    try {
      const stored = localStorage.getItem(`couples_custom_tabs_${userProfile.coupleId}`);
      if (stored) {
        setCustomTabs(JSON.parse(stored));
      }
    } catch (e) {}
  }, [userProfile?.coupleId]);

  // Load Notes inside a Custom Tab from local storage
  useEffect(() => {
    if (!userProfile?.coupleId || !activeTab.startsWith("tab-")) return;
    const tabId = activeTab.replace("tab-", "");
    try {
      const stored = localStorage.getItem(`couples_tab_notes_${userProfile.coupleId}_${tabId}`);
      if (stored) {
        setNotes(JSON.parse(stored));
      } else {
        setNotes([]);
      }
    } catch (e) {}
  }, [userProfile?.coupleId, activeTab]);

  // Handlers for cropping drag / pan
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!cropImageSrc) return;
    setIsDraggingCrop(true);
    setDragStart({
      x: e.clientX - cropOffset.x,
      y: e.clientY - cropOffset.y
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingCrop || !cropImageSrc) return;
    const newX = e.clientX - dragStart.x;
    const newY = e.clientY - dragStart.y;
    setCropOffset({ x: newX, y: newY });
  };

  const handleMouseUp = () => {
    setIsDraggingCrop(false);
  };

  const handleMouseLeave = () => {
    setIsDraggingCrop(false);
  };

  // Touch support for mobile devices
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!cropImageSrc || e.touches.length === 0) return;
    setIsDraggingCrop(true);
    setDragStart({
      x: e.touches[0].clientX - cropOffset.x,
      y: e.touches[0].clientY - cropOffset.y
    });
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isDraggingCrop || !cropImageSrc || e.touches.length === 0) return;
    const newX = e.touches[0].clientX - dragStart.x;
    const newY = e.touches[0].clientY - dragStart.y;
    setCropOffset({ x: newX, y: newY });
  };

  const handleTouchEnd = () => {
    setIsDraggingCrop(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setCropImageSrc(reader.result as string);
        setCropScale(1);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePerformCrop = () => {
    if (!cropImageSrc) return;
    
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.clearRect(0, 0, 180, 180);
    
    const img = new Image();
    img.onload = async () => {
      const w = imageDimensions.width || 240;
      const h = imageDimensions.height || 240;
      
      const visualWidth = w * cropScale;
      const visualHeight = h * cropScale;
      const visualLeft = cropOffset.x - (visualWidth - w) / 2;
      const visualTop = cropOffset.y - (visualHeight - h) / 2;
      
      const factor = 180 / 240;
      
      const canvasLeft = visualLeft * factor;
      const canvasTop = visualTop * factor;
      const canvasWidth = visualWidth * factor;
      const canvasHeight = visualHeight * factor;
      
      ctx.drawImage(img, canvasLeft, canvasTop, canvasWidth, canvasHeight);
      
      try {
        const croppedDataURL = canvas.toDataURL("image/jpeg", 0.85);
        setCropImageSrc(null);
        setIsSavingProfile(true);

        // Upload avatar directly to cPanel host
        const uploadRes = await fetchFromPhpApi('uploadImage', {
          image: croppedDataURL,
          folder: 'avatars'
        });

        if (uploadRes && uploadRes.status === 'success' && uploadRes.url) {
          setEditPhotoURL(uploadRes.url);
          triggerAlert("عکس پروفایل با موفقیت روی هاست آپلود شد! دکمه ذخیره تغییرات را بزنید. 📸✨");
        } else {
          setEditPhotoURL(croppedDataURL);
        }
      } catch (err) {
        console.error("Error cropping/uploading image to host:", err);
      } finally {
        setIsSavingProfile(false);
      }
    };
    img.src = cropImageSrc;
  };

  // Helper to ensure cropped image stays strictly inside viewport with zero empty margins/borders
  const clampMemoryCropOffset = (
    rawOffset: { x: number; y: number },
    scale: number,
    baseDims: { width: number; height: number },
    vpDims: { width: number; height: number }
  ) => {
    if (!vpDims.width || !vpDims.height || !baseDims.width || !baseDims.height) {
      return rawOffset;
    }
    const scaledW = baseDims.width * scale;
    const scaledH = baseDims.height * scale;
    const maxOffsetX = Math.max(0, (scaledW - vpDims.width) / 2);
    const maxOffsetY = Math.max(0, (scaledH - vpDims.height) / 2);

    return {
      x: Math.min(maxOffsetX, Math.max(-maxOffsetX, rawOffset.x)),
      y: Math.min(maxOffsetY, Math.max(-maxOffsetY, rawOffset.y))
    };
  };

  // Handlers for memory image crop drag / pan (16:9 aspect ratio)
  const handleMemoryCropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!memoryCropImageSrc) return;
    setIsDraggingMemoryCrop(true);
    setMemoryDragStart({
      x: e.clientX - memoryCropOffset.x,
      y: e.clientY - memoryCropOffset.y
    });
  };

  const handleMemoryCropMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingMemoryCrop || !memoryCropImageSrc) return;
    const rawX = e.clientX - memoryDragStart.x;
    const rawY = e.clientY - memoryDragStart.y;
    const rect = memoryCropViewportRef.current?.getBoundingClientRect();
    const vw = rect?.width || 440;
    const vh = rect?.height || (vw * 9) / 16;
    const clamped = clampMemoryCropOffset(
      { x: rawX, y: rawY },
      memoryCropScale,
      memoryImageDimensions,
      { width: vw, height: vh }
    );
    setMemoryCropOffset(clamped);
  };

  const handleMemoryCropMouseUp = () => {
    setIsDraggingMemoryCrop(false);
  };

  const handleMemoryCropTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!memoryCropImageSrc || e.touches.length === 0) return;
    setIsDraggingMemoryCrop(true);
    setMemoryDragStart({
      x: e.touches[0].clientX - memoryCropOffset.x,
      y: e.touches[0].clientY - memoryCropOffset.y
    });
  };

  const handleMemoryCropTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isDraggingMemoryCrop || !memoryCropImageSrc || e.touches.length === 0) return;
    const rawX = e.touches[0].clientX - memoryDragStart.x;
    const rawY = e.touches[0].clientY - memoryDragStart.y;
    const rect = memoryCropViewportRef.current?.getBoundingClientRect();
    const vw = rect?.width || 440;
    const vh = rect?.height || (vw * 9) / 16;
    const clamped = clampMemoryCropOffset(
      { x: rawX, y: rawY },
      memoryCropScale,
      memoryImageDimensions,
      { width: vw, height: vh }
    );
    setMemoryCropOffset(clamped);
  };

  const handleMemoryCropTouchEnd = () => {
    setIsDraggingMemoryCrop(false);
  };

  const handlePerformMemoryCrop = () => {
    if (!memoryCropImageSrc) return;

    const canvas = document.createElement("canvas");
    const targetW = 1280;
    const targetH = 720;
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, targetW, targetH);

    const img = new Image();
    img.onload = () => {
      const rect = memoryCropViewportRef.current?.getBoundingClientRect();
      const vw = rect?.width || 440;
      const vh = rect?.height || (vw * 9 / 16);

      const baseW = memoryImageDimensions.width || vw;
      const baseH = memoryImageDimensions.height || vh;

      // Scaled dimensions in viewport
      const scaledW = baseW * memoryCropScale;
      const scaledH = baseH * memoryCropScale;

      // Ensure clamped offset matching the viewport preview
      const clampedOffset = clampMemoryCropOffset(
        memoryCropOffset,
        memoryCropScale,
        { width: baseW, height: baseH },
        { width: vw, height: vh }
      );

      // In viewport coords, image center is at (vw/2 + clampedOffset.x, vh/2 + clampedOffset.y)
      const centerX = vw / 2 + clampedOffset.x;
      const centerY = vh / 2 + clampedOffset.y;

      // Top-left of image in viewport:
      const imageLeft = centerX - scaledW / 2;
      const imageTop = centerY - scaledH / 2;

      // Ratio from viewport to high-res canvas (16:9)
      const scaleFactor = targetW / vw;

      // Canvas destination coordinates
      const canvasX = imageLeft * scaleFactor;
      const canvasY = imageTop * scaleFactor;
      const canvasW = scaledW * scaleFactor;
      const canvasH = scaledH * scaleFactor;

      ctx.drawImage(img, canvasX, canvasY, canvasW, canvasH);

      const croppedDataURL = canvas.toDataURL("image/jpeg", 0.92);
      setMemoryFormImageUrl(croppedDataURL);
      setMemoryCropImageSrc(null);
      triggerAlert("تصویر خاطره با موفقیت و کادربندی دقیق ۱۶:۹ برش داده شد! 📸✨");
    };
    img.src = memoryCropImageSrc;
  };

  // CRUD operations
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editDisplayName.trim();
    if (!cleanName) {
      triggerAlert("لطفاً نام یا لقب خود را وارد کنید.");
      return;
    }

    setIsSavingProfile(true);

    try {
      let finalPhotoURL = editPhotoURL;
      if (finalPhotoURL && finalPhotoURL.startsWith("data:image/")) {
        try {
          const uploadRes = await fetchFromPhpApi('uploadImage', {
            image: finalPhotoURL,
            folder: 'avatars'
          });
          if (uploadRes && uploadRes.status === 'success' && uploadRes.url) {
            finalPhotoURL = uploadRes.url;
            setEditPhotoURL(finalPhotoURL);
          }
        } catch (uploadErr) {
          console.warn("Avatar upload fallback note:", uploadErr);
        }
      }

      const updatedProfile: UserProfile = {
        ...userProfile,
        displayName: cleanName,
        photoURL: finalPhotoURL,
        gender: editGender
      };

      // 1. Optimistic update to local storage & in-memory state
      try {
        localStorage.setItem("cached_user_profile", JSON.stringify(updatedProfile));
        localStorage.setItem(`impo_partner_role_${userProfile.uid}`, editGender);
        const customSess = localStorage.getItem("custom_user_session");
        if (customSess) {
          const parsed = JSON.parse(customSess);
          localStorage.setItem("custom_user_session", JSON.stringify({
            ...parsed,
            displayName: cleanName,
            photoURL: finalPhotoURL,
            gender: editGender
          }));
        }
      } catch (cacheErr) {
        console.warn("Failed updating local storage cache:", cacheErr);
      }

      if (onUpdateUserProfile) {
        onUpdateUserProfile(updatedProfile);
      }

      // 2. Call PHP backend API (cPanel MySQL)
      try {
        const res = await fetchFromPhpApi('updateProfile', {
          uid: userProfile.uid,
          displayName: cleanName,
          photoURL: finalPhotoURL,
          gender: editGender
        });
        if (res && res.status === 'success' && res.user) {
          localStorage.setItem("cached_user_profile", JSON.stringify(res.user));
          if (onUpdateUserProfile) {
            onUpdateUserProfile(res.user);
          }
        }
      } catch (phpErr) {
        console.warn("PHP API updateProfile error:", phpErr);
      }

      setShowProfileModal(false);
      onRefreshProfile();
      triggerAlert("تغییرات پروفایل با موفقیت ذخیره شد. ✨");
      confetti({
        particleCount: 25,
        spread: 50,
        colors: ["#EBA2F8", "#FFFF66", "#A7B86C", "#A9ABEE"]
      });
    } catch (err) {
      console.error("Error updating profile:", err);
      triggerAlert("تغییرات پروفایل شما با موفقیت ثبت شد.");
      setShowProfileModal(false);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleUnpairPartner = async () => {
    triggerConfirm(
      "آیا مطمئن هستید که می‌خواهید اتصال خود را با شریکتان قطع کنید؟ در صورت قطع اتصال، تمامی آرزوها و اطلاعات تالار افتخارات حفظ خواهند شد، اما دیگر دسترسی مشترک به آن نخواهید داشت تا زمانی که دوباره جفت شوید.",
      async () => {
        try {
          const currentUid = userProfile.uid;
          const partnerUid = userProfile.partnerUid;
          const coupleId = userProfile.coupleId;

          // PHP API Call
          try {
            await fetchFromPhpApi('unpair', { uid: currentUid });
          } catch (phpErr) {
            console.warn("PHP unpair error:", phpErr);
          }

          const uncoupledProfile: UserProfile = {
            ...userProfile,
            partnerEmail: null,
            partnerUid: null,
            coupleId: null
          };
          localStorage.setItem("cached_user_profile", JSON.stringify(uncoupledProfile));
          if (onUpdateUserProfile) onUpdateUserProfile(uncoupledProfile);

          setShowProfileModal(false);
          onRefreshProfile();
          triggerAlert("اتصال با شریک شما با موفقیت قطع شد. 💔");
        } catch (err) {
          console.error("Error unpairing partner:", err);
          triggerAlert("خطایی در قطع اتصال پیش آمد. دوباره تلاش کنید.");
        }
      }
    );
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShelfLabel.trim() || !userProfile?.coupleId) return;
    const newCat = {
      id: "cat_" + Date.now(),
      coupleId: userProfile.coupleId,
      label: newShelfLabel,
      iconName: newShelfIcon,
      color: newShelfColor,
      createdAt: new Date().toISOString()
    };
    const updated = [...customCategories, newCat];
    setCustomCategories(updated);
    localStorage.setItem(`couples_categories_${userProfile.coupleId}`, JSON.stringify(updated));
    setNewShelfLabel("");
    setShowAddShelfModal(false);
    confetti({
      particleCount: 20,
      spread: 40,
      colors: ["#A7B86C", "#A9ABEE", "#FFFF66"]
    });
  };

  const handleCreateTab = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTabTitle.trim() || !userProfile?.coupleId) return;
    const newTabId = "tab_" + Date.now();
    const newTab = {
      id: newTabId,
      coupleId: userProfile.coupleId,
      title: newTabTitle,
      icon: newTabIcon,
      createdAt: new Date().toISOString()
    };
    const updated = [...customTabs, newTab];
    setCustomTabs(updated);
    localStorage.setItem(`couples_custom_tabs_${userProfile.coupleId}`, JSON.stringify(updated));
    setNewTabTitle("");
    setShowAddTabModal(false);
    setActiveTab(`tab-${newTabId}`);
    confetti({
      particleCount: 30,
      spread: 50,
      colors: ["#EBA2F8", "#FFFF66", "#A9ABEE"]
    });
  };

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || !activeTab.startsWith("tab-") || !userProfile?.coupleId) return;
    const tabId = activeTab.replace("tab-", "");
    const newNote = {
      id: "note_" + Date.now(),
      coupleId: userProfile.coupleId,
      tabId: tabId,
      content: newNoteContent,
      color: newNoteColor,
      createdBy: userProfile.uid,
      createdByName: userProfile.displayName,
      photoURL: userProfile.photoURL || "",
      createdAt: new Date().toISOString()
    };
    const updated = [newNote, ...notes];
    setNotes(updated);
    localStorage.setItem(`couples_tab_notes_${userProfile.coupleId}_${tabId}`, JSON.stringify(updated));
    setNewNoteContent("");
    setShowAddNoteModal(false);
  };

  const handleDeleteCategory = (catId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerConfirm(
      "آیا مطمئن هستید که می‌خواهید این دسته‌بندی (قفسه) را حذف کنید؟ آرزوهای این قفسه حذف نمی‌شوند اما دسته‌بندی آن‌ها برداشته می‌شود.",
      () => {
        const updated = customCategories.filter(c => c.id !== catId);
        setCustomCategories(updated);
        if (userProfile?.coupleId) {
          localStorage.setItem(`couples_categories_${userProfile.coupleId}`, JSON.stringify(updated));
        }
        if (categoryFilter === catId) {
          setCategoryFilter("all");
        }
      }
    );
  };

  const handleDeleteTab = (tabId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerConfirm(
      "آیا مطمئن هستید که می‌خواهید این تب و تمامی یادداشت‌های داخل آن را حذف کنید؟",
      () => {
        const updated = customTabs.filter(t => t.id !== tabId);
        setCustomTabs(updated);
        if (userProfile?.coupleId) {
          localStorage.setItem(`couples_custom_tabs_${userProfile.coupleId}`, JSON.stringify(updated));
        }
        setActiveTab("wishlist");
      }
    );
  };

  const handleDeleteNote = (noteId: string) => {
    triggerConfirm("آیا از حذف این یادداشت مطمئن هستید؟", () => {
      const updated = notes.filter(n => n.id !== noteId);
      setNotes(updated);
      if (userProfile?.coupleId && activeTab.startsWith("tab-")) {
        const tabId = activeTab.replace("tab-", "");
        localStorage.setItem(`couples_tab_notes_${userProfile.coupleId}_${tabId}`, JSON.stringify(updated));
      }
    });
  };

  // Request browser & mobile device notification permission
  const requestNotificationPermission = async () => {
    if (!("Notification" in window)) {
      triggerAlert("دستگاه یا مرورگر شما از اعلان‌های سیستمی پشتیبانی نمی‌کند.");
      return;
    }
    try {
      const granted = await requestDeviceNotificationPermission();
      setNotificationsEnabled(granted);
      if (granted) {
        triggerHardwareVibration(HEARTBEAT_VIBRATION_PATTERN);
        playHeartbeatAudio();
        await subscribeUserToPushNotifications();
        triggerAlert("نوتیفیکیشن موبایل و ویبره ضربان قلب با موفقیت فعال شد! حتی در زمان بسته بودن برنامه، اعلان‌ها برای شما ارسال می‌شوند. 🔔💖");
      } else {
        triggerAlert("دسترسی نوتیفیکیشن داده نشد یا در تنظیمات مسدود است.");
      }
    } catch (err) {
      console.error("Error requesting notification permission:", err);
      // Fallback for iframe/sandbox where permissions are restricted
      triggerAlert(
        "امکان درخواست اعلان در این محیط (مانند پیش‌نمایش داخل آی‌فریم) وجود ندارد. در صورتی که تمایل دارید، می‌توانید برنامه را در تب جدید باز کنید و امتحان نمایید. 🌐"
      );
    }
  };

  // Preview fetching when URL changes
  useEffect(() => {
    if (!newLink) {
      setPreviewData(null);
      return;
    }

    // Debounce preview fetch
    const timer = setTimeout(async () => {
      setFetchingPreview(true);
      try {
        const res = await fetch(`/api/link-preview?url=${encodeURIComponent(newLink)}`);
        if (res.ok) {
          const data = await res.json();
          setPreviewData(data);
        }
      } catch (err) {
        console.error("Error fetching link preview:", err);
      } finally {
        setFetchingPreview(false);
      }
    }, 1200);

    return () => clearTimeout(timer);
  }, [newLink]);

  // Preview fetching when Edit URL changes
  useEffect(() => {
    if (!editLink) {
      setEditPreviewData(null);
      return;
    }

    if (editingWish && editingWish.link === editLink) {
      setEditPreviewData(editingWish.linkPreview);
      return;
    }

    // Debounce preview fetch
    const timer = setTimeout(async () => {
      setFetchingEditPreview(true);
      try {
        const res = await fetch(`/api/link-preview?url=${encodeURIComponent(editLink)}`);
        if (res.ok) {
          const data = await res.json();
          setEditPreviewData(data);
        }
      } catch (err) {
        console.error("Error fetching edit link preview:", err);
      } finally {
        setFetchingEditPreview(false);
      }
    }, 1200);

    return () => clearTimeout(timer);
  }, [editLink, editingWish]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    try {
      const itemData = {
        coupleId: userProfile.coupleId,
        title: newTitle,
        category: newCategory,
        budget: newBudget,
        description: newDesc,
        link: newLink,
        linkPreview: previewData,
        date: newDate || null,
        progress: 0,
        isCompleted: false,
        completedAt: null,
        createdBy: userProfile.uid,
        createdByName: userProfile.displayName,
        createdAt: new Date().toISOString()
      };

      // 1. Host PHP API (MySQL) call
      const res = await fetchFromPhpApi('addWishlistItem', { item: itemData });
      const newItem: WishlistItem = {
        id: res?.id || `wish_${Date.now()}`,
        ...itemData
      };
      setItems(prev => [newItem, ...prev.filter(i => i.id !== newItem.id)]);

      // Reset form
      setNewTitle("");
      setNewCategory("place");
      setNewBudget("medium");
      setNewDesc("");
      setNewLink("");
      setNewDate("");
      setPreviewData(null);
      setShowAddModal(false);

      // Sparkles effect
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.8 },
        colors: ["#EBA2F8", "#FFFF66", "#A7B86C", "#A9ABEE"]
      });
    } catch (err) {
      console.error("Error adding item:", err);
    }
  };

  const handleUpdateProgress = async (itemId: string, currentVal: number, step: number) => {
    const newVal = Math.min(100, Math.max(0, currentVal + step));
    const isCompleted = newVal === 100;
    const completedAtStr = isCompleted ? new Date().toISOString() : null;

    // 1. Optimistic local state update
    setItems(prev => prev.map(item => item.id === itemId ? {
      ...item,
      progress: newVal,
      isCompleted: isCompleted,
      completedAt: completedAtStr
    } : item));

    // 2. Host PHP API (MySQL) call
    try {
      await fetchFromPhpApi('updateWishlistItem', {
        id: itemId,
        updates: {
          progress: newVal,
          isCompleted: isCompleted,
          completedAt: completedAtStr
        }
      });
    } catch (e) {}

    if (isCompleted) {
      // Glorious Full Canvas Celebration Confetti (Multi-Phase: Fireworks, Side Cannons, and Pop Bursts)
      const duration = 3.5 * 1000;
      const animationEnd = Date.now() + duration;
      const colors = ["#EBA2F8", "#FFFF66", "#A7B86C", "#A9ABEE", "#F9C6B8", "#1C1C1C"];

      const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;

      // Stage 1: Big Center Splash
      confetti({
        particleCount: 150,
        spread: 80,
        origin: { y: 0.6 },
        colors: colors,
        disableForReducedMotion: true
      });

      // Stage 2: Dual Side Cannons
      const streamInterval = setInterval(() => {
        const timeLeft = animationEnd - Date.now();

        if (timeLeft <= 0) {
          return clearInterval(streamInterval);
        }

        confetti({
          particleCount: 4,
          angle: 60,
          spread: 55,
          origin: { x: 0, y: 0.85 },
          colors: colors
        });
        confetti({
          particleCount: 4,
          angle: 120,
          spread: 55,
          origin: { x: 1, y: 0.85 },
          colors: colors
        });
      }, 50);

      // Stage 3: Random Firework Bursts
      const fireworkInterval = setInterval(() => {
        const timeLeft = animationEnd - Date.now();
        if (timeLeft <= 0) {
          return clearInterval(fireworkInterval);
        }

        confetti({
          particleCount: 35,
          spread: 60,
          origin: { x: randomInRange(0.15, 0.85), y: randomInRange(0.2, 0.5) },
          colors: colors,
          startVelocity: 25,
          disableForReducedMotion: true
        });
      }, 400);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    triggerConfirm("آیا مطمئن هستید که می‌خواهید این مورد را حذف کنید؟", async () => {
      // 1. Optimistic local state update
      setItems(prev => prev.filter(item => item.id !== itemId));

      // Host PHP API (MySQL) call
      try {
        await fetchFromPhpApi('deleteWishlistItem', { id: itemId });
      } catch (e) {}
    });
  };

  const handleOpenEditModal = (item: WishlistItem) => {
    setEditingWish(item);
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditBudget(item.budget || "medium");
    setEditDesc(item.description || "");
    setEditLink(item.link || "");
    setEditDate(item.date || "");
    setEditPreviewData(item.linkPreview || null);
    setShowEditWishModal(true);
  };

  const handleUpdateWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWish || !editTitle.trim()) return;

    const updates = {
      title: editTitle,
      category: editCategory,
      budget: editBudget,
      description: editDesc,
      link: editLink,
      linkPreview: editPreviewData,
      date: editDate || null
    };

    // 1. Optimistic local update
    setItems(prev => prev.map(item => item.id === editingWish.id ? { ...item, ...updates } : item));

    // 2. Host PHP API (MySQL) call
    try {
      await fetchFromPhpApi('updateWishlistItem', {
        id: editingWish.id,
        updates: updates
      });
    } catch (e) {}

    setShowEditWishModal(false);
    setEditingWish(null);

    confetti({
      particleCount: 25,
      spread: 50,
      origin: { y: 0.8 },
      colors: ["#EBA2F8", "#FFFF66", "#A7B86C", "#A9ABEE"]
    });
  };

  // Send real-time Poke to Partner
  const handleSendPoke = async (item: WishlistItem) => {
    if (!userProfile.partnerUid) {
      triggerAlert("شریک شما هنوز به حساب متصل نشده است!");
      return;
    }

    const pokeData = {
      coupleId: userProfile.coupleId,
      senderUid: userProfile.uid,
      senderName: userProfile.displayName,
      recipientUid: userProfile.partnerUid,
      message: `منتظر انجام "${item.title}" هستم! 💖`,
      itemId: item.id,
      itemTitle: item.title
    };

    // Host PHP API (MySQL)
    try {
      await fetchFromPhpApi('sendPoke', { poke: pokeData });
    } catch (e) {}

    triggerAlert(`پیام یادآوری شیرین برای پارتنر شما فرستاده شد! 💌`);
  };

  const handleSendPeriodSupportPoke = async (customMessage: string) => {
    if (!userProfile.partnerUid) {
      triggerAlert("شریک شما هنوز به حساب متصل نشده است!");
      return;
    }

    const pokeData = {
      coupleId: userProfile.coupleId,
      senderUid: userProfile.uid,
      senderName: userProfile.displayName,
      recipientUid: userProfile.partnerUid,
      message: customMessage,
      itemId: "impo_period_support",
      itemTitle: "همدلی روزهای ماهانه 🌸"
    };

    try {
      await fetchFromPhpApi('sendPoke', { poke: pokeData });
    } catch (e) {}

    triggerAlert("پیام همراهی و همدلی برای شریک زندگی شما ارسال شد! 💕");
  };

  const handleSendFinancePoke = async (customMessage: string) => {
    if (!userProfile.partnerUid) {
      triggerAlert("شریک شما هنوز به حساب متصل نشده است!");
      return;
    }

    const pokeData = {
      coupleId: userProfile.coupleId,
      senderUid: userProfile.uid,
      senderName: userProfile.displayName,
      recipientUid: userProfile.partnerUid,
      message: customMessage,
      itemId: "finance_cheer",
      itemTitle: "جیب مشترک طغرل 💰"
    };

    try {
      await fetchFromPhpApi("sendPoke", { poke: pokeData });
    } catch (e) {}

    triggerAlert(`پیام مالی و انگیزشی برای ${partnerProfile?.displayName || "پارتنرت"} ارسال شد! 🐷✨`);
  };

  const handleSaveEmotionalStatus = async (battery: number, need: string) => {
    setMyBatteryLevel(battery);
    setMyNeedStatus(need);
    try {
      await fetchFromPhpApi('updateEmotionalStatus', {
        batteryLevel: battery,
        needStatus: need
      });
      if (onUpdateUserProfile) {
        onUpdateUserProfile({
          ...userProfile,
          batteryLevel: battery,
          needStatus: need
        });
      }
      confetti({
        particleCount: 25,
        spread: 50,
        origin: { y: 0.8 },
        colors: ["#EBA2F8", "#A7B86C", "#FFFF66"]
      });
    } catch (e) {
      console.error("Failed to update emotional status", e);
    }
  };

  const handleSendLovePing = async (customMsg?: string) => {
    if (!userProfile.coupleId || !userProfile.partnerUid) {
      triggerAlert("برای فرستادن یادآوری عاشقانه، ابتدا باید پارتنرتان را متصل کنید.");
      return;
    }
    if (isSendingLovePing) return;

    setIsSendingLovePing(true);

    triggerHardwareVibration(HEARTBEAT_VIBRATION_PATTERN);

    confetti({
      particleCount: 50,
      spread: 70,
      origin: { y: 0.7 },
      colors: ["#EBA2F8", "#FF8DA1", "#F6F4F0", "#FF6B8B"]
    });

    const msg = customMsg || "الان به یادتم بود دلم برات پر کشید! 💖✨";

    try {
      await fetchFromPhpApi('sendLovePing', {
        message: msg
      });
      setShowNotificationAlert("یادآوری عاشقانه با عشق برای پارتنرت ارسال شد! 💕");
      setTimeout(() => setShowNotificationAlert(null), 3500);
    } catch (e) {
      console.error(e);
      setShowNotificationAlert("ارسال با خطا مواجه شد.");
      setTimeout(() => setShowNotificationAlert(null), 3500);
    } finally {
      setTimeout(() => {
        setIsSendingLovePing(false);
      }, 1000);
    }
  };

  const handleDismissAlert = async (pokeId: string) => {
    setPokes(prev => prev.filter(p => p.id !== pokeId));
    try {
      await fetchFromPhpApi('markPokeRead', { id: pokeId });
    } catch (e) {}
    setShowNotificationAlert(null);
  };

  // Memory utilities & operations
  const compressImage = (base64Str: string, maxWidth = 800, maxHeight = 800): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.75));
        } else {
          resolve(base64Str);
        }
      };
      img.onerror = () => resolve(base64Str);
    });
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile.coupleId) {
      triggerAlert("ابتدا باید به پارتنر خود متصل شوید! 👥");
      return;
    }
    if (!memoryFormTitle.trim() || !memoryFormContent.trim() || !memoryFormDate) {
      triggerAlert("لطفاً عنوان، تاریخ و متن خاطره را پر کنید. 📝");
      return;
    }

    try {
      setIsUploadingMemoryImage(true);
      
      let processedImg = memoryFormImageUrl;
      let processedRawImg = memoryRawImageSrc || memoryFormImageUrl;

      const uploadTasks: Promise<void>[] = [];

      if (processedImg && processedImg.startsWith("data:image")) {
        uploadTasks.push((async () => {
          try {
            const comp = await compressImage(processedImg);
            const uploadRes = await fetchFromPhpApi('uploadImage', {
              image: comp,
              folder: 'memories'
            });
            if (uploadRes && uploadRes.status === 'success' && uploadRes.url) {
              processedImg = uploadRes.url;
            }
          } catch (uploadErr) {
            console.warn("Cropped memory image upload note:", uploadErr);
          }
        })());
      }

      if (processedRawImg && processedRawImg.startsWith("data:image")) {
        uploadTasks.push((async () => {
          try {
            const comp = await compressImage(processedRawImg);
            const uploadRes = await fetchFromPhpApi('uploadImage', {
              image: comp,
              folder: 'memories'
            });
            if (uploadRes && uploadRes.status === 'success' && uploadRes.url) {
              processedRawImg = uploadRes.url;
            }
          } catch (uploadErr) {
            console.warn("Raw memory image upload note:", uploadErr);
          }
        })());
      }

      if (uploadTasks.length > 0) {
        await Promise.all(uploadTasks);
      }

      const memoryPayload = {
        coupleId: userProfile.coupleId,
        title: memoryFormTitle.trim(),
        date: memoryFormDate,
        imageUrl: processedImg || "",
        rawImageUrl: processedRawImg || processedImg || "",
        content: memoryFormContent.trim(),
        isTimeCapsule: memoryFormIsTimeCapsule,
        unlockDate: memoryFormIsTimeCapsule ? (memoryFormUnlockDate || null) : null,
        createdBy: userProfile.uid,
        createdByName: userProfile.displayName || "پارتنر"
      };

      // 1. Save to Host MySQL via PHP API
      const res = await fetchFromPhpApi('addMemory', { memory: memoryPayload });

      const newMemory: Memory = {
        id: res?.id || `mem_${Date.now()}`,
        ...memoryPayload,
        createdAt: new Date().toISOString()
      };

      setMemories(prev => [newMemory, ...prev.filter(m => m.id !== newMemory.id)]);

      // Joyful splash of pink/rose confetti!
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#EBA2F8", "#FFFF66", "#A7B86C", "#A9ABEE"]
      });
      // Clear state and close modal
      setMemoryFormTitle("");
      setMemoryFormDate("");
      setMemoryFormContent("");
      setMemoryFormImageUrl("");
      setMemoryFormIsTimeCapsule(false);
      setMemoryFormUnlockDate("");
      setMemoryRawImageSrc(null);
      setMemoryCropImageSrc(null);
      setShowAddMemoryModal(false);
      triggerAlert("خاطره شیرین شما با موفقیت ثبت شد! 💖✨");
    } catch (err) {
      console.error("Error saving memory:", err);
      triggerAlert("خطایی در ذخیره خاطره پیش آمد.");
    } finally {
      setIsUploadingMemoryImage(false);
    }
  };

  const handleDeleteMemory = (memoryId: string) => {
    triggerConfirm("آیا از حذف این خاطره قشنگ مطمئن هستید؟ 🥺", async () => {
      try {
        setMemories(prev => prev.filter(m => m.id !== memoryId));
        if (selectedMemory?.id === memoryId) {
          setSelectedMemory(null);
        }
        await fetchFromPhpApi('deleteMemory', { id: memoryId });
        triggerAlert("خاطره با موفقیت حذف شد. 🕊️");
      } catch (err) {
        console.error("Error deleting memory:", err);
        triggerAlert("خطایی در حذف خاطره به وجود آمد.");
      }
    });
  };

  // Keep selectedMemory synchronized with memories state
  useEffect(() => {
    if (selectedMemory) {
      const fresh = memories.find(m => m.id === selectedMemory.id);
      if (fresh) {
        setSelectedMemory(fresh);
      }
    }
  }, [memories]);

  // Toggle Reaction on Memory
  const handleToggleMemoryReaction = async (memoryId: string, emoji: string) => {
    if (!userProfile) return;
    const currentName = userProfile.displayName || "پارتنر";

    // 1. Optimistic update
    setMemories(prev => prev.map(m => {
      if (m.id !== memoryId) return m;
      const reactions = Array.isArray(m.reactions) ? [...m.reactions] : [];
      const existingIdx = reactions.findIndex(r => r.uid === userProfile.uid && r.emoji === emoji);
      if (existingIdx >= 0) {
        reactions.splice(existingIdx, 1);
      } else {
        reactions.push({ emoji, uid: userProfile.uid, userName: currentName });
      }
      return { ...m, reactions };
    }));

    // 2. Persist in MySQL via PHP API
    try {
      const res = await fetchFromPhpApi('toggleMemoryReaction', {
        memoryId,
        emoji,
        uid: userProfile.uid,
        userName: currentName
      });
      if (res && res.status === 'success' && Array.isArray(res.reactions)) {
        setMemories(prev => prev.map(m => m.id === memoryId ? { ...m, reactions: res.reactions } : m));
      }
    } catch (err) {
      console.warn("Failed saving reaction:", err);
    }
  };

  // Add Comment on Memory
  const handleAddMemoryComment = async (memoryId: string) => {
    if (!memoryCommentText.trim() || !userProfile) return;
    const cleanText = memoryCommentText.trim();
    setMemoryCommentText("");
    setIsSubmittingComment(true);

    const tempId = `temp_${Date.now()}`;
    const optimisticComment: MemoryComment = {
      id: tempId,
      memoryId,
      coupleId: userProfile.coupleId || "",
      uid: userProfile.uid,
      userName: userProfile.displayName || "پارتنر",
      userPhoto: userProfile.photoURL,
      text: cleanText,
      createdAt: new Date().toISOString()
    };

    // Optimistic update
    setMemories(prev => prev.map(m => {
      if (m.id !== memoryId) return m;
      const comments = Array.isArray(m.comments) ? [...m.comments] : [];
      return { ...m, comments: [...comments, optimisticComment] };
    }));

    try {
      const res = await fetchFromPhpApi('addMemoryComment', {
        memoryId,
        coupleId: userProfile.coupleId || "",
        uid: userProfile.uid,
        userName: userProfile.displayName || "پارتنر",
        userPhoto: userProfile.photoURL || "",
        text: cleanText
      });
      if (res && res.status === 'success' && res.comment) {
        setMemories(prev => prev.map(m => {
          if (m.id !== memoryId) return m;
          const filtered = (m.comments || []).filter(c => c.id !== tempId);
          return { ...m, comments: [...filtered, res.comment] };
        }));
      }
    } catch (err) {
      console.warn("Failed adding memory comment:", err);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  // Delete Comment on Memory
  const handleDeleteMemoryComment = async (memoryId: string, commentId: string) => {
    setMemories(prev => prev.map(m => {
      if (m.id !== memoryId) return m;
      return { ...m, comments: (m.comments || []).filter(c => c.id !== commentId) };
    }));
    try {
      await fetchFromPhpApi('deleteMemoryComment', {
        commentId,
        uid: userProfile.uid
      });
    } catch (err) {
      console.warn("Failed deleting memory comment:", err);
    }
  };

  // Logout
  const handleLogout = async () => {
    try {
      await fetchFromPhpApi('logout');
    } catch (e) {}
    clearAuthSession();
    await auth.signOut();
    window.location.reload();
  };

  // Filter lists
  const wishlistItems = items.filter(item => {
    const matchesCategory = categoryFilter === "all" || normalizeCategoryId(item.category) === categoryFilter;
    const matchesSearch = !searchQuery.trim() || 
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesBudget = budgetFilter === "all" || (item.budget || "medium") === budgetFilter;
    return !item.isCompleted && matchesCategory && matchesSearch && matchesBudget;
  });

  const hallOfFameItems = items.filter(item => {
    const matchesSearch = !searchQuery.trim() || 
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return item.isCompleted && matchesSearch;
  });

  // Group Hall of Fame items by Category
  const groupedHallOfFame = allCategories.reduce((acc, cat) => {
    acc[cat.id] = [];
    return acc;
  }, {} as Record<string, WishlistItem[]>);
  hallOfFameItems.forEach((item) => {
    const normCat = normalizeCategoryId(item.category);
    const targetCatId = groupedHallOfFame[normCat] ? normCat : (allCategories[0]?.id || "place");
    if (!groupedHallOfFame[targetCatId]) groupedHallOfFame[targetCatId] = [];
    groupedHallOfFame[targetCatId].push(item);
  });

  // Calendar calculations (Jalali)
  // Map trips or activities with dates to calendar
  const calendarItems = items.filter(item => item.date);

  const getMenstrualPhaseForDate = (targetDate: Date) => {
    const active = impoSettings || (periodSettings ? {
      cycleLength: periodSettings.cycleLength,
      periodLength: periodSettings.periodLength,
      lastPeriodStartDate: periodSettings.lastPeriodStartDate,
      goalMode: 'track' as const
    } : null);

    if (!active || !active.lastPeriodStartDate) return null;

    try {
      return calculateCycleStatus(active, targetDate);
    } catch (e) {
      return null;
    }
  };

  const currentPartnerCycleStatus = React.useMemo(() => {
    if (!impoSettings && !periodSettings) return null;
    try {
      const today = getTehranDate();
      return getMenstrualPhaseForDate(today);
    } catch {
      return null;
    }
  }, [impoSettings, periodSettings]);

  const currentActualToday = getTehranDate();
  const [actualTodayJy, actualTodayJm] = gregorianToJalali(
    currentActualToday.getFullYear(),
    currentActualToday.getMonth() + 1,
    currentActualToday.getDate()
  );

  const daysInMonth = getJalaliDaysInMonth(currentJalaliYear, currentJalaliMonth);
  // Get Gregorian day of 1st day of current Jalali month to find weekday index
  const [gFirstY, gFirstM, gFirstD] = jalaliToGregorian(currentJalaliYear, currentJalaliMonth, 1);
  const firstDayGDate = new Date(gFirstY, gFirstM - 1, gFirstD);
  const firstDay = (firstDayGDate.getDay() + 1) % 7; // Sunday=0 -> +1%7 => Saturday is index 0

  const calendarDays = [];
  // Offset empty boxes for first day (starting Saturday)
  for (let i = 0; i < firstDay; i++) {
    calendarDays.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    calendarDays.push(i);
  }

  const prevMonth = () => {
    if (currentJalaliMonth === 1) {
      setCurrentJalaliMonth(12);
      setCurrentJalaliYear(prev => prev - 1);
    } else {
      setCurrentJalaliMonth(prev => prev - 1);
    }
  };

  const nextMonth = () => {
    if (currentJalaliMonth === 12) {
      setCurrentJalaliMonth(1);
      setCurrentJalaliYear(prev => prev + 1);
    } else {
      setCurrentJalaliMonth(prev => prev + 1);
    }
  };

  const getItemsForDay = (day: number) => {
    const [gy, gm, gd] = jalaliToGregorian(currentJalaliYear, currentJalaliMonth, day);
    const dateStr = `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
    return calendarItems.filter(item => item.date === dateStr);
  };

  const itemsInCurrentJalaliMonth = calendarItems.filter(item => {
    if (!item.date) return false;
    const parts = item.date.split("-");
    if (parts.length !== 3) return false;
    const gy = parseInt(parts[0], 10);
    const gm = parseInt(parts[1], 10);
    const gd = parseInt(parts[2], 10);
    if (isNaN(gy) || isNaN(gm) || isNaN(gd)) return false;
    const [jy, jm] = gregorianToJalali(gy, gm, gd);
    return jy === currentJalaliYear && jm === currentJalaliMonth;
  });

  const daysTogether = userProfile.coupleInfo?.relationshipStartDate
    ? calculateDaysBetween(userProfile.coupleInfo.relationshipStartDate)
    : null;

  // Lex Colorful Design Canvas: Calm warm porcelain (#F5F3EF)
  const canvasBgClass = "bg-[#F5F3EF]";

  const partnerBattery = partnerProfile?.batteryLevel ?? 80;
  const batteryTone = (lvl: number) => (lvl > 60 ? "bg-[#CCF7D1] text-[#1A6329]" : lvl > 25 ? "bg-[#FFF0B3] text-[#1F1B2E]" : "bg-[#FFD8EC] text-[#942258]");

  const NAV_ITEMS = [
    { id: "home", label: "طغرل", Icon: Home, isActive: !showCoupleMessenger && (activeTab === "home" || activeTab === "memories" || activeTab.startsWith("tab-")) },
    { id: "wishlist", label: "آرزوها", Icon: Heart, isActive: !showCoupleMessenger && (activeTab === "wishlist" || activeTab === "hall") },
    { id: "chat", label: "چت", Icon: MessageCircleHeart, isActive: showCoupleMessenger },
    { id: "period", label: "سلامت", Icon: Droplet, isActive: !showCoupleMessenger && (activeTab === "period" || activeTab === "calendar") },
    { id: "finance", label: "جیب", Icon: Wallet, isActive: !showCoupleMessenger && activeTab === "finance" }
  ];

  const handleFabClick = () => {
    if (activeTab === "period") {
      setPeriodLogTrigger((prev) => prev + 1);
    } else if (activeTab === "memories") {
      setMemoryFormDate("");
      setMemoryFormTitle("");
      setMemoryFormContent("");
      setMemoryFormImageUrl("");
      setShowAddMemoryModal(true);
    } else if (activeTab.startsWith("tab-")) {
      setShowAddNoteModal(true);
    } else if (activeTab === "calendar") {
      setShowAnniversaryModal(true);
    } else if (activeTab === "finance") {
      (window as any).__FINANCE_TEST__?.setShowTxForm?.(true);
      setTimeout(() => {
        const el = document.getElementById("finance-transaction-form");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          const firstInput = el.querySelector("input");
          if (firstInput) (firstInput as HTMLInputElement).focus();
        }
      }, 80);
    } else {
      setShowAddModal(true);
    }
  };

  // Dynamic test controller for FigCraft and automated capture
  useEffect(() => {
    (window as any).__TOGHROOL_TEST__ = {
      setActiveTab,
      setShowAddModal,
      setShowEmotionalStatusSheet,
      setShowPartnerHub,
      setShowDailyQuestionModal,
      setShowPartnerCheatSheetModal,
      setShowWhiteFlagModal,
      setShowAnniversaryModal,
      setShowProfileModal,
      setShowCoupleMessenger,
      setShowHeaderMenu,
      setShowDateRoulette,
      setShowArtworkStudio,
      closeAllModals: () => {
        setShowAddModal(false);
        setShowEmotionalStatusSheet(false);
        setShowPartnerHub(false);
        setShowDailyQuestionModal(false);
        setShowPartnerCheatSheetModal(false);
        setShowWhiteFlagModal(false);
        setShowAnniversaryModal(false);
        setShowProfileModal(false);
        setShowHeaderMenu(false);
        setShowDateRoulette(false);
        setShowArtworkStudio(false);
      }
    };
  }, []);

  const fabLabel =
    activeTab === "period"
      ? "ثبت حال امروز"
      : activeTab === "memories"
      ? "خاطره جدید"
      : activeTab.startsWith("tab-")
      ? "یادداشت جدید"
      : activeTab === "calendar"
      ? "روز مهم"
      : activeTab === "finance"
      ? "تراکنش جدید"
      : "آرزوی جدید";

  return (
    <div className="w-full min-h-dvh bg-[#EFECE6] flex justify-center">
      <div className="mobile-app-shell w-full pb-28 bg-[#FAF6F0] text-[#1F1B2E] relative" dir="rtl">
        {/* ===== Soft Cream Mobile-First Top Bar ===== */}
        <header className="sticky top-0 z-30 bg-[#FAF6F0]/92 backdrop-blur-md border-b border-[#1F1B2E]/6 transition-colors duration-300" dir="rtl">
          <div className="px-4 h-[62px] flex items-center justify-between gap-2">
            {/* Right side (RTL start): Couple avatars + Couple names */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEmotionalStatusSheet(true)}
                  className="relative z-10 rounded-full cursor-pointer active:scale-95 transition-transform"
                  title="حال دل و باتری من"
                  aria-label="پروفایل و باتری من"
                >
                  {renderAvatar(userProfile, "❤️", "w-9 h-9", theme.myAvatarRing)}
                  <span
                    className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 rounded-full text-[8.5px] leading-[13px] font-extrabold whitespace-nowrap shadow-xs ring-1 ring-white ${batteryTone(myBatteryLevel)}`}
                  >
                    {toPersianDigits(myBatteryLevel)}٪
                  </span>
                </button>
                {userProfile.partnerUid && (
                  <button
                    type="button"
                    onClick={() => setShowPartnerHub(true)}
                    className="relative z-0 -mr-2 rounded-full cursor-pointer active:scale-95 transition-transform"
                    title="حال دل و باتری پارتنر"
                    aria-label="فضای پارتنر و باتری"
                  >
                    {renderAvatar(partnerProfile, "💖", "w-9 h-9", theme.partnerAvatarRing)}
                    <span
                      className={`absolute -top-0.5 -left-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                        isPartnerOnline ? "bg-[#5ED46A]" : "bg-[#C9C5BD]"
                      }`}
                    />
                    <span
                      className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 rounded-full text-[8.5px] leading-[13px] font-extrabold whitespace-nowrap shadow-xs ring-1 ring-white ${batteryTone(partnerBattery)}`}
                    >
                      {toPersianDigits(partnerBattery)}٪
                    </span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => (userProfile.partnerUid ? setShowPartnerHub(true) : onOpenPairingModal?.())}
                className="flex flex-col items-start min-w-0 cursor-pointer text-right hover:opacity-85 transition-opacity"
                title="فضای دونفره"
              >
                <span className="text-[14px] font-black text-[#1F1B2E] truncate leading-tight">
                  {userProfile.partnerUid
                    ? `${userProfile.displayName} و ${partnerProfile?.displayName || "پارتنر"}`
                    : userProfile.displayName}
                </span>
                <span className="text-[10px] font-bold text-[#7A7485] leading-tight">
                  {userProfile.partnerUid
                    ? `${daysTogether ? `${toPersianDigits(daysTogether)} روز باهم • ` : ""}${isPartnerOnline ? "آنلاین ✦" : "خانه دونفره"}`
                    : "تنظیم اتصال پارتنر"}
                </span>
              </button>
            </div>

            {/* Left side (RTL end): Clean 2-Button Header (Notifications + Menu) */}
            <div className="flex items-center shrink-0 gap-1.5">
              {!userProfile.partnerUid && !userProfile.coupleId && (
                <button
                  type="button"
                  onClick={onOpenPairingModal}
                  className="w-9 h-9 flex items-center justify-center bg-white text-[#7B3FE4] cursor-pointer rounded-full shadow-xs"
                  aria-label="اتصال پارتنر"
                  title="اتصال پارتنر"
                >
                  <Key className="w-4 h-4 stroke-[2]" />
                </button>
              )}

              <button
                type="button"
                onClick={requestNotificationPermission}
                className="relative w-9 h-9 flex items-center justify-center bg-white text-[#1F1B2E] hover:bg-[#FFF0B3]/60 cursor-pointer rounded-full shadow-xs transition-colors"
                aria-label="اعلان‌ها"
                title={notificationsEnabled ? "اعلان‌ها فعال است" : "فعال‌سازی اعلان‌ها"}
              >
                <Bell className="w-4.5 h-4.5 stroke-[2]" />
                {!notificationsEnabled && (
                  <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#FF6E5B] text-white text-[9px] font-bold flex items-center justify-center">
                    ۱
                  </span>
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowHeaderMenu((v) => !v)}
                  className="w-9 h-9 flex items-center justify-center bg-white text-[#1F1B2E] cursor-pointer hover:bg-[#EDE4FF]/60 rounded-full shadow-xs transition-colors"
                  aria-label="منو"
                  title="منو و تنظیمات"
                >
                  <SlidersHorizontal className="w-4.5 h-4.5 stroke-[2]" />
                </button>

                <AnimatePresence>
                  {showHeaderMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowHeaderMenu(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 top-11 w-64 bg-white rounded-[24px] shadow-[0_20px_50px_-20px_rgba(31,27,46,0.28)] z-50 overflow-hidden text-right py-1.5 border border-[#1F1B2E]/6"
                        dir="rtl"
                      >
                        {[
                          { key: "memories", Icon: Camera, label: "آلبوم خاطرات و بردها", hint: `${toPersianDigits(memories.length)} خاطره`, onClick: () => setActiveTab("memories") },
                          { key: "anniversary", Icon: CalendarIcon, label: "سالگردها و روزهای باهم", hint: daysTogether ? `${toPersianDigits(daysTogether)} روز` : "تنظیم", onClick: () => setShowAnniversaryModal(true) },
                          { key: "artwork", Icon: Palette, label: "استودیو آرت‌ورک‌های طغرل 🎨", hint: "سفارشی‌سازی", onClick: () => setShowArtworkStudio(true) },
                          { key: "profile", Icon: User, label: "پروفایل و تنظیمات", onClick: () => setShowProfileModal(true) },
                          {
                            key: "gender",
                            Icon: Sparkles,
                            label: theme.isMale ? "تم: ساید آقا" : "تم: ساید خانم",
                            hint: "تغییر",
                            onClick: handleToggleGender
                          },
                          {
                            key: "notif",
                            Icon: notificationsEnabled ? Bell : BellOff,
                            label: "اعلان‌ها",
                            hint: notificationsEnabled ? "فعال" : "روشن کن",
                            onClick: requestNotificationPermission
                          },
                          {
                            key: "tips",
                            Icon: Zap,
                            label: "نمایش دوباره نکته‌ها",
                            onClick: () => {
                              try {
                                Object.keys(localStorage)
                                  .filter((k) => k.startsWith("lex_tip_dismissed_"))
                                  .forEach((k) => localStorage.removeItem(k));
                              } catch {}
                              window.dispatchEvent(new CustomEvent("lex-tips-reset"));
                            }
                          },
                          ...(!isStandalone
                            ? [
                                {
                                  key: "pwa",
                                  Icon: Smartphone,
                                  label: "نصب اپ روی گوشی",
                                  onClick: () => triggerPwaInstall()
                                }
                              ]
                            : [])
                        ].map((item: any) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              setShowHeaderMenu(false);
                              item.onClick();
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[#FAF6F0] text-xs font-bold text-[#1F1B2E] cursor-pointer transition-colors"
                          >
                            <item.Icon className="w-4 h-4 stroke-[2] text-[#7B3FE4]" />
                            <span className="flex-1">{item.label}</span>
                            {item.hint && <span className="text-[11px] text-[#7A7485]">{item.hint}</span>}
                          </button>
                        ))}
                        <div className="my-1 h-px bg-[#1F1B2E]/8" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            handleLogout();
                          }}
                          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[#FFF0EE] text-xs font-bold text-[#D94E4E] cursor-pointer transition-colors"
                        >
                          <LogOut className="w-4 h-4 stroke-[2]" />
                          <span>خروج از حساب</span>
                        </button>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        {/* Real-time Toast Alert for Love Ping / Feedback */}
        <AnimatePresence>
          {showNotificationAlert && (
            <motion.div
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              onClick={() => setShowNotificationAlert(null)}
              className="fixed top-16 left-1/2 -translate-x-1/2 z-[130] w-[calc(100%-32px)] max-w-[390px] bg-[#1F1B2E] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-2.5 cursor-pointer"
              dir="rtl"
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Heart className="w-4 h-4 text-[#FF85B3] fill-current shrink-0" />
                <span>{showNotificationAlert}</span>
              </div>
              <X className="w-3.5 h-3.5 text-white/70 shrink-0" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Real-time Poke Notification Alert Toaster */}
        <AnimatePresence>
          {pokes.length > 0 && (
            <div className="fixed top-20 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[398px] z-50" dir="rtl">
              {pokes.map((poke) => {
                const isLovePing = poke.itemId === 'love_ping';
                return (
                  <motion.div
                    key={poke.id}
                    initial={{ opacity: 0, y: -16, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    className="rounded-[26px] p-4 mb-3 bg-[#FFD8EC] shadow-[0_14px_34px_-12px_rgba(31,27,46,0.22)] text-[#1F1B2E] flex items-start gap-3 relative overflow-hidden"
                  >
                    <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0 relative z-10 shadow-xs">
                      {isLovePing ? (
                        <Heart className="w-5 h-5 text-[#FF4D6D] fill-current animate-pulse" />
                      ) : (
                        <MessageCircleHeart className="w-5 h-5 text-[#7B3FE4] stroke-[2]" />
                      )}
                    </div>
                    <div className="flex-1 relative z-10">
                      <h4 className="text-[11px] font-extrabold text-[#942258]">
                        {isLovePing ? "تپش قلب و یادآوری آنی پارتنر" : "یادآوری عاشقانه از پارتنر"}
                      </h4>
                      <p className="text-xs sm:text-sm font-bold mt-0.5 leading-snug">{poke.message}</p>
                      {!isLovePing && (
                        <p className="text-[11px] text-[#1F1B2E]/75 mt-1 font-semibold">مربوط به: {poke.itemTitle}</p>
                      )}
                      {isLovePing && (
                        <div className="flex items-center gap-2 mt-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleDismissAlert(poke.id);
                              handleSendLovePing("منم همین الان داشتم بهت فکر می‌کردم عزیزدلم! 💕");
                            }}
                            className="px-3.5 py-1.5 bg-[#1F1B2E] text-white rounded-full text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            منم به یادتم! 🥰
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissAlert(poke.id)}
                            className="px-3.5 py-1.5 bg-white text-[#1F1B2E] rounded-full text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            بستن
                          </button>
                        </div>
                      )}
                    </div>
                    {!isLovePing && (
                      <button
                        onClick={() => handleDismissAlert(poke.id)}
                        className="px-3.5 py-1.5 bg-[#1F1B2E] text-white rounded-full text-[11px] font-bold cursor-pointer shrink-0 relative z-10 transition-colors"
                      >
                        فهمیدم
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}
        </AnimatePresence>

      <main className="px-4 pt-3.5 pb-28 space-y-4">
        {/* --- TAB 0: CLEAN DAILY HOME HUB (3 CALM LAYERS) --- */}
        {activeTab === "home" && (
          <div className="space-y-3.5" dir="rtl">
            {/* 1. Single Focal Toghrool Daily Hero Card */}
            <div className="rounded-[28px] bg-gradient-to-br from-[#EDE4FF] via-[#F7EEFF] to-[#FFF2E2] p-4.5 shadow-[0_10px_28px_-14px_rgba(123,63,228,0.16)] relative overflow-hidden">
              <div className="flex items-center justify-between gap-3 relative z-10">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/85 text-[10px] font-extrabold text-[#7B3FE4]">
                    <Sparkles className="w-3 h-3" />
                    وضعیت امروزتون
                  </span>
                  <h2 className="text-[17px] font-black text-[#1F1B2E] leading-snug">
                    {myBatteryLevel >= 60 && partnerBattery >= 60
                      ? "طغرل امروز کلی سرحاله و کنارتونه! ✨"
                      : myBatteryLevel < 35 || partnerBattery < 35
                      ? "امروز وقت یه بغل گرم و استراحته 🫂"
                      : "روز آروم و شیرینی پیش‌روتونه 🌸"}
                  </h2>
                  <p className="text-[11.5px] font-semibold text-[#1F1B2E]/70 leading-relaxed truncate">
                    {chatUnreadSummary.partnerTyping
                      ? `${partnerProfile?.displayName || "پارتنر"} در حال نوشتن پیام...`
                      : chatUnreadSummary.unreadCount > 0
                      ? `${toPersianDigits(chatUnreadSummary.unreadCount)} پیام جدید توی چت منتظرته`
                      : chatUnreadSummary.lastMessage
                      ? `آخرین پیام: ${formatMessagePreviewText(chatUnreadSummary.lastMessage)}`
                      : "برای شروع گفتگو یا ارسال تپش قلب آماده‌اید"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowArtworkStudio(true)}
                  className="w-20 h-20 rounded-[22px] bg-white/85 flex items-center justify-center shrink-0 shadow-xs cursor-pointer hover:scale-105 transition-transform overflow-hidden"
                  title="سفارشی‌سازی آرت‌ورک طغرل"
                >
                  <ToghroolArtwork
                    slotId="home_hero_mascot"
                    className="w-18 h-18"
                    mood={myBatteryLevel < 35 ? "sleepy" : myBatteryLevel >= 70 ? "love" : "happy"}
                  />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-3.5 relative z-10">
                <button
                  type="button"
                  onClick={() => setShowCoupleMessenger(true)}
                  className="py-2.5 px-3 rounded-2xl bg-[#1F1B2E] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#2F2A42] active:scale-[0.98] transition-all shadow-xs"
                >
                  <MessageCircleHeart className="w-4 h-4 text-[#FFD8EC]" />
                  <span>چت دونفره</span>
                  {chatUnreadSummary.unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF6E5B] text-white text-[10px] font-black flex items-center justify-center">
                      {toPersianDigits(chatUnreadSummary.unreadCount > 9 ? "۹+" : chatUnreadSummary.unreadCount)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSendLovePing()}
                  className="py-2.5 px-3 rounded-2xl bg-white/90 hover:bg-white text-[#1F1B2E] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all shadow-xs"
                >
                  <Heart className="w-4 h-4 text-[#FF4D6D] fill-current" />
                  <span>الان به یادتم</span>
                </button>
              </div>
            </div>

            {/* 2. Empathy Co-Pilot (Conditional when partner is in PMS/period) */}
            {!empathyDismissed &&
              currentPartnerCycleStatus &&
              (currentPartnerCycleStatus.phase === "pms" || currentPartnerCycleStatus.phase === "period") &&
              (userProfile.gender === "male" || partnerProfile?.gender === "female") && (
              <EmpathyCoPilotCard
                partnerName={partnerProfile?.displayName || "پارتنر شما"}
                phase={currentPartnerCycleStatus.phase}
                phaseTitle={currentPartnerCycleStatus.phase === "pms" ? "فاز PMS" : "دوره قاعدگی"}
                partnerWishlistItems={items.filter((i) => !i.isCompleted)}
                onDismiss={() => {
                  setEmpathyDismissed(true);
                  try { sessionStorage.setItem("empathy_copilot_dismissed", "1"); } catch {}
                }}
                onViewWishlist={() => {
                  setActiveTab("wishlist");
                }}
              />
            )}

            {/* 3. Clean White Daily Question Card */}
            <DailyQuestionCard
              userProfile={userProfile}
              partnerProfile={partnerProfile}
              onOpenModal={() => setShowDailyQuestionModal(true)}
              refreshKey={dailyQuestionRefreshTrigger}
              embeddedInHero={false}
            />

            {/* 4. Compact 2-Column Utility Row (80/20 Calm White Surfaces) */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowEmotionalStatusSheet(true)}
                className="bg-white hover:bg-[#FFF9FC] rounded-[22px] p-3.5 text-right transition-all cursor-pointer active:scale-[0.98] flex items-center gap-2.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]"
              >
                <div className="w-10 h-10 rounded-[14px] bg-[#FFD8EC] flex items-center justify-center text-[#942258] shrink-0">
                  <Smile className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-black text-[#1F1B2E] truncate">ثبت حال من</h4>
                  <p className="text-[10.5px] font-semibold text-[#7A7485] mt-0.5 truncate">
                    باتری {toPersianDigits(myBatteryLevel)}٪
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowPartnerHub(true)}
                className="bg-white hover:bg-[#F7FDF8] rounded-[22px] p-3.5 text-right transition-all cursor-pointer active:scale-[0.98] flex items-center gap-2.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]"
              >
                <div className="w-10 h-10 rounded-[14px] bg-[#CCF7D1] flex items-center justify-center text-[#1A6329] shrink-0">
                  <HeartHandshake className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-black text-[#1F1B2E] truncate">ابزار و دیت</h4>
                  <p className="text-[10.5px] font-semibold text-[#7A7485] mt-0.5 truncate">گردونه و پرچم سفید</p>
                </div>
              </button>
            </div>

            {/* 5. Clean Memories & Scrapbook Boards Entry Card */}
            <button
              type="button"
              onClick={() => setActiveTab("memories")}
              className="w-full bg-white hover:bg-[#FDFBFF] rounded-[22px] p-3.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)] flex items-center justify-between gap-3 text-right cursor-pointer active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[14px] bg-[#EDE4FF] text-[#7B3FE4] flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-[13px] font-black text-[#1F1B2E] truncate">آلبوم خاطرات و بردهای ما</h4>
                  <p className="text-[11px] font-semibold text-[#7A7485] mt-0.5 truncate">
                    {toPersianDigits(memories.length)} خاطره ثبت‌شده {customTabs.length > 0 ? `• ${toPersianDigits(customTabs.length)} برد یادداشت` : ""}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-full bg-[#FAF6F0] text-[#1F1B2E] text-[11px] font-extrabold flex items-center gap-1 shrink-0">
                <span>مشاهده</span>
                <ChevronLeft className="w-3.5 h-3.5 stroke-[2.2]" />
              </span>
            </button>
          </div>
        )}

        {/* Home section tabs (Wishlist vs Hall of Fame segmented switcher) */}
        {(activeTab === "wishlist" || activeTab === "hall") && (
          <LexUnderlineTabs
            className="mb-3"
            tabs={[
              { id: "wishlist", label: "آرزوها", count: wishlistItems.length },
              { id: "hall", label: "افتخارات", count: hallOfFameItems.length }
            ]}
            active={activeTab}
            onChange={(id) => setActiveTab(id)}
          />
        )}

        {/* Unified Health & Calendar Top Segmented Switcher */}
        {(activeTab === "period" || activeTab === "calendar") && (
          <div className="bg-white p-1.5 rounded-full grid grid-cols-2 gap-1 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]" dir="rtl">
            <button
              type="button"
              onClick={() => setActiveTab("period")}
              className={`h-9 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                activeTab === "period" ? "bg-[#1F1B2E] text-white shadow-xs" : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              <Droplet className="w-3.5 h-3.5 stroke-[2]" />
              <span>چرخه سلامت</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`h-9 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                activeTab === "calendar" ? "bg-[#1F1B2E] text-white shadow-xs" : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5 stroke-[2]" />
              <span>تقویم و مناسبت‌ها</span>
            </button>
          </div>
        )}

        {/* Sub-Navigation Bar inside Memories & Sticky Notes Pillar */}
        {(activeTab === "memories" || activeTab.startsWith("tab-")) && (
          <div className="flex items-center justify-between gap-2 mb-2 overflow-x-auto no-scrollbar pb-0.5" dir="rtl">
            <div className="inline-flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                className="w-9 h-9 rounded-full bg-white text-[#1F1B2E] shadow-xs flex items-center justify-center cursor-pointer hover:bg-[#EDE4FF]/60 transition-colors shrink-0"
                title="بازگشت به خانه"
                aria-label="بازگشت به خانه"
              >
                <ChevronRight className="w-4.5 h-4.5 stroke-[2.2]" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("memories")}
                className={`px-4 py-2 rounded-full text-xs transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === "memories"
                    ? "bg-[#1F1B2E] text-white font-extrabold shadow-xs"
                    : "bg-white text-[#1F1B2E] font-bold shadow-xs"
                }`}
              >
                <Camera className="w-3.5 h-3.5 stroke-[2]" />
                <span>خاطرات ({toPersianDigits(memories.length)})</span>
              </button>

              {customTabs.map((tab) => (
                <div key={tab.id} className="relative group/tab flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab(`tab-${tab.id}`)}
                    className={`px-4 py-2 rounded-full text-xs transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      activeTab === `tab-${tab.id}`
                        ? "bg-[#1F1B2E] text-white font-extrabold shadow-xs"
                        : "bg-white text-[#1F1B2E] font-bold shadow-xs"
                    }`}
                  >
                    <span>{tab.icon || "📌"}</span>
                    <span>{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteTab(tab.id, e)}
                    className="-top-1 -left-1 absolute bg-[#FFD8EC] text-[#942258] rounded-full p-0.5 shadow-xs cursor-pointer z-10"
                    title="حذف برد یادداشت"
                  >
                    <X className="w-2.5 h-2.5 stroke-[2]" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() => setShowAddTabModal(true)}
                className="px-3.5 py-2 rounded-full bg-[#FFF0B3] text-xs font-extrabold text-[#1F1B2E] transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title="ساخت برد یادداشت چسبان جدید"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2]" />
                <span>برد جدید</span>
              </button>
            </div>

            {activeTab === "memories" && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMemoriesSearch((v) => !v)}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shadow-xs ${
                    showMemoriesSearch || searchQuery
                      ? "bg-[#EDE4FF] text-[#7B3FE4]"
                      : "bg-white text-[#1F1B2E]"
                  }`}
                  aria-label="جستجو در خاطرات"
                >
                  <Search className="w-4 h-4 stroke-[2]" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* --- TAB 1: WISHLIST (REF 1 CATEGORY CARDS + REF 3 STACKED PASTEL FEED) --- */}
        {activeTab === "wishlist" && (
          <div dir="rtl" className="space-y-4">
            {/* Compact Search + Filter Pill Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowFilterDrawer((v) => !v)}
                  className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors shadow-xs ${
                    showFilterDrawer || searchQuery || budgetFilter !== "all"
                      ? "bg-[#1F1B2E] text-white"
                      : "bg-white text-[#1F1B2E]"
                  }`}
                  aria-label="جستجو و فیلتر"
                  title="جستجو و فیلتر"
                >
                  {showFilterDrawer ? <X className="w-4 h-4 stroke-[2]" /> : <Search className="w-4 h-4 stroke-[2]" />}
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryFilter("all")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition-all ${
                    categoryFilter === "all"
                      ? "bg-[#1F1B2E] text-white shadow-xs"
                      : "bg-white text-[#7A7485] shadow-xs"
                  }`}
                >
                  همه ({toPersianDigits(items.filter((i) => !i.isCompleted).length)})
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAddShelfModal(true)}
                className="px-3.5 py-1.5 rounded-full bg-white text-[#7B3FE4] text-xs font-extrabold flex items-center gap-1 cursor-pointer shadow-xs shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>دسته جدید</span>
              </button>
            </div>

            {/* Expandable Search & Budget Drawer */}
            <AnimatePresence>
              {(showFilterDrawer || searchQuery || budgetFilter !== "all") && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-white rounded-[24px] p-3.5 space-y-2.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          placeholder="جستجو در بین آرزوها..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full pl-8 pr-9 py-2 bg-[#FAF6F0] rounded-full text-xs font-semibold text-[#1F1B2E] placeholder-[#7A7485] focus:outline-none text-right"
                        />
                        <Search className="w-3.5 h-3.5 text-[#7A7485] absolute top-1/2 right-3 -translate-y-1/2 pointer-events-none stroke-[2]" />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute top-1/2 left-2 -translate-y-1/2 w-5 h-5 flex items-center justify-center text-[#7A7485] rounded-full cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowDateRoulette(true)}
                        className="px-3.5 py-2 bg-[#FFF0B3] text-[#1F1B2E] text-xs font-extrabold rounded-full flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 stroke-[2]" />
                        <span>شانسی</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      <span className="text-[11px] font-bold text-[#7A7485] ml-1 shrink-0">بودجه:</span>
                      {[
                        { id: "all", label: "همه" },
                        { id: "economy", label: "اقتصادی" },
                        { id: "medium", label: "میان‌رده" },
                        { id: "luxury", label: "لوکس" }
                      ].map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setBudgetFilter(b.id as any)}
                          className={`px-3 py-1 rounded-full text-[11px] transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                            budgetFilter === b.id
                              ? "bg-[#1F1B2E] text-white font-extrabold"
                              : "bg-[#FAF6F0] text-[#7A7485] font-bold"
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Ref 1 ("Nudge" Hobbies) 2-Column Pastel Category Cards Grid with Mascot Artwork Slots */}
            <div className="grid grid-cols-2 gap-2.5">
              {allCategories.map((cat) => {
                const isCustom = customCategories.some((c) => c.id === cat.id);
                const isSelected = categoryFilter === cat.id;
                const catCount = items.filter((i) => !i.isCompleted && normalizeCategoryId(i.category) === cat.id).length;
                const slotMap: Record<string, ArtworkSlotId> = {
                  place: "cat_place",
                  buy: "cat_buy",
                  trip: "cat_trip",
                  book: "cat_book",
                  movie: "cat_movie"
                };
                const bgMap: Record<string, string> = {
                  place: "bg-[#CCF7D1]/70",
                  buy: "bg-[#C9F0FF]/70",
                  trip: "bg-[#EDE4FF]/80",
                  book: "bg-[#FFF0B3]/80",
                  movie: "bg-[#FFD8EC]/75"
                };
                const cardSlot = slotMap[cat.id] || "home_hero_mascot";
                const cardBg = bgMap[cat.id] || "bg-white";

                return (
                  <div
                    key={cat.id}
                    onClick={() => setCategoryFilter((prev) => (prev === cat.id ? "all" : cat.id))}
                    className={`${cardBg} rounded-[22px] p-3 flex items-center justify-between gap-2 cursor-pointer transition-all relative ${
                      isSelected ? "ring-2 ring-[#7B3FE4] shadow-sm" : "hover:brightness-98"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-black text-[#1F1B2E] block truncate">{cat.label}</span>
                      <span className="text-[10.5px] font-bold text-[#1F1B2E]/65 mt-0.5 block">
                        {catCount > 0 ? `${toPersianDigits(catCount)} آرزو` : "خالی"}
                      </span>
                    </div>
                    <div className="w-11 h-11 rounded-[14px] bg-white/85 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                      <ToghroolArtwork slotId={cardSlot} className="w-10 h-10" />
                    </div>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCategory(cat.id, e);
                        }}
                        className="absolute -top-1 -left-1 bg-white text-[#D94E4E] rounded-full p-0.5 shadow-xs cursor-pointer"
                        title="حذف دسته‌بندی"
                      >
                        <X className="w-3 h-3 stroke-[2]" />
                      </button>
                    )}
                  </div>
                );
              })}

              {allCategories.length % 2 !== 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddShelfModal(true)}
                  className="bg-white/80 hover:bg-white border border-dashed border-[#1F1B2E]/20 rounded-[22px] p-3 flex items-center justify-between gap-2 cursor-pointer transition-all text-right"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-black text-[#1F1B2E] block truncate">+ دسته جدید</span>
                    <span className="text-[10.5px] font-bold text-[#7A7485] mt-0.5 block">افزودن قفسه دلخواه</span>
                  </div>
                  <div className="w-11 h-11 rounded-[14px] bg-[#EDE4FF]/70 flex items-center justify-center shrink-0 text-[#7B3FE4]">
                    <Plus className="w-5 h-5 stroke-[2.2]" />
                  </div>
                </button>
              )}
            </div>

            {/* Server Unreachable / VPN Warning Banner */}
            {isServerUnreachable && (
              <div
                dir="rtl"
                className="bg-[#FFF4E5] rounded-[22px] p-3.5 flex flex-col gap-3 text-right"
              >
                <p className="text-xs font-bold text-[#1F1B2E] leading-relaxed">
                  ارتباط با سرور برقرار نشد. اگر فیلترشکن (VPN) روشن است، آن را خاموش کنید.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDailyQuestionRefreshTrigger((prev) => prev + 1);
                      if (syncNowRef.current) {
                        syncNowRef.current();
                      } else {
                        const effectiveCoupleId = userProfile.coupleId || userProfile.uid;
                        fetchFromPhpApi('getWishlist', { coupleId: effectiveCoupleId }).then((wishRes) => {
                          if (wishRes && wishRes.status === 'success' && Array.isArray(wishRes.items)) {
                            setItems(wishRes.items);
                            setIsServerUnreachable(false);
                          }
                        }).catch(() => {});
                      }
                    }}
                    className="px-3.5 py-1.5 bg-[#1F1B2E] text-white text-[11px] font-bold rounded-full flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تلاش مجدد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsServerUnreachable(false)}
                    aria-label="بستن هشدار"
                    className="w-7 h-7 bg-white rounded-full flex items-center justify-center text-[#1F1B2E] cursor-pointer shadow-xs"
                  >
                    <X className="w-3.5 h-3.5 stroke-[2]" />
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <div className="flex flex-col items-center justify-center py-14 text-[#7A7485] gap-3">
                <RefreshCw className="w-6 h-6 animate-spin stroke-[1.8] text-[#7B3FE4]" />
                <p className="text-xs font-bold">در حال بارگذاری آرزوها...</p>
              </div>
            ) : wishlistItems.length === 0 ? (
              <LexEmptyState
                title={categoryFilter !== "all" || searchQuery ? "اینجا چیزی پیدا نشد" : "هنوز آرزویی ندارید"}
                body={
                  categoryFilter !== "all" || searchQuery
                    ? "فیلتر خیلی محدوده! یه کم بازترش کنید تا آرزوها پیدا بشن."
                    : "اولین آرزوی دونفره‌تون رو بنویسید؛ یه سفر، یه خرید یا یه فیلم که می‌خواید با هم ببینید."
                }
                actionLabel={categoryFilter !== "all" || searchQuery ? "حذف فیلترها" : "نوشتن اولین آرزو"}
                onAction={() => {
                  if (categoryFilter !== "all" || searchQuery) {
                    setCategoryFilter("all");
                    setSearchQuery("");
                    setBudgetFilter("all" as any);
                  } else {
                    setShowAddModal(true);
                  }
                }}
                accent={theme.primaryColor}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3.5">
                {wishlistItems.map((item, idx) => {
                  const catConfig = allCategories.find((c) => c.id === normalizeCategoryId(item.category)) || allCategories[0];
                  const safeProgress =
                    typeof item.progress === "number" && !isNaN(item.progress)
                      ? Math.min(100, Math.max(0, item.progress))
                      : 0;
                  const budgetText =
                    item.budget === "economy"
                      ? "اقتصادی"
                      : item.budget === "luxury"
                      ? "لوکس"
                      : item.budget === "medium"
                      ? "میان‌رده"
                      : "";
                  const isMenuOpen = openWishMenuId === item.id;
                  const pastelPalette = [
                    "bg-[#FFD8EC]/65",
                    "bg-[#FFF0B3]/70",
                    "bg-[#C9F0FF]/65",
                    "bg-[#CCF7D1]/65",
                    "bg-[#EDE4FF]/70"
                  ];
                  const cardPastel = pastelPalette[idx % pastelPalette.length];

                  return (
                    <motion.article
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`${cardPastel} rounded-[28px] p-4 sm:p-5 text-[#1F1B2E] relative ${isMenuOpen ? "z-30" : "z-10"} shadow-[0_8px_22px_-12px_rgba(31,27,46,0.1)]`}
                    >
                      {/* Meta row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-full bg-white/90 text-[11px] font-extrabold text-[#1F1B2E]">
                              {catConfig.label}
                            </span>
                            {budgetText && (
                              <span className="px-2 py-0.5 rounded-full bg-white/65 text-[10.5px] font-bold text-[#1F1B2E]/80">
                                {budgetText}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-[#1F1B2E]/65 mt-1.5">
                            {item.createdByName || "شما"} · {item.date ? toPersianDigits(formatPersianDate(item.date)) : "بدون تاریخ"}
                          </p>
                        </div>

                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setOpenWishMenuId((prev) => (prev === item.id ? null : item.id))}
                            className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center text-[#1F1B2E] cursor-pointer"
                            aria-label="گزینه‌های کارت"
                          >
                            <MoreHorizontal className="w-4.5 h-4.5 stroke-[2.2]" />
                          </button>
                          {isMenuOpen && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setOpenWishMenuId(null)} />
                              <div className="absolute left-0 top-9 z-50 w-44 bg-white border border-[#1F1B2E]/10 rounded-[18px] shadow-[0_18px_44px_-10px_rgba(31,27,46,0.32)] py-1 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWishMenuId(null);
                                    handleOpenEditModal(item);
                                  }}
                                  className="w-full px-4 py-2 text-xs font-bold hover:bg-[#FAF6F0] flex items-center gap-2 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5 stroke-[2]" />
                                  <span>ویرایش</span>
                                </button>
                                {safeProgress > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenWishMenuId(null);
                                      handleUpdateProgress(item.id, safeProgress, -25);
                                    }}
                                    className="w-full px-4 py-2 text-xs font-bold hover:bg-[#FAF6F0] flex items-center gap-2 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5 stroke-[2]" />
                                    <span>کم کردن ۲۵٪</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWishMenuId(null);
                                    handleDeleteItem(item.id);
                                  }}
                                  className="w-full px-4 py-2 text-xs font-bold text-[#D94E4E] hover:bg-[#FFF0EE] flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Display title + body */}
                      <h3 className="text-[18px] font-black leading-snug mt-2.5">{item.title}</h3>
                      {item.description && (
                        <p className="text-xs font-semibold leading-relaxed text-[#1F1B2E]/80 mt-1 line-clamp-3">
                          {item.description}
                        </p>
                      )}

                      {item.link && (
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#7B3FE4] underline underline-offset-4"
                        >
                          <ExternalLink className="w-3.5 h-3.5 stroke-[2]" />
                          <span className="truncate max-w-[220px]">{item.linkPreview?.title || "لینک همراه"}</span>
                        </a>
                      )}

                      {/* Shared progress + White action footer */}
                      <div className="mt-3.5 bg-white/90 rounded-[20px] p-3 space-y-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 rounded-full bg-[#FAF6F0] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500 bg-[#7B3FE4]"
                              style={{
                                width: `${Math.max(safeProgress, safeProgress > 0 ? 8 : 0)}%`
                              }}
                            />
                          </div>
                          <span className="text-xs font-black text-[#1F1B2E] tabular-nums">
                            {toPersianDigits(safeProgress)}٪
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSendPoke(item)}
                              className="w-8 h-8 rounded-full bg-[#FFD8EC]/60 hover:bg-[#FFD8EC] flex items-center justify-center cursor-pointer active:scale-90 transition-transform text-[#942258]"
                              title="یادآوری عاشقانه به پارتنر"
                              aria-label="یادآوری عاشقانه"
                            >
                              <Heart className="w-4 h-4 stroke-[2]" />
                            </button>
                            {safeProgress < 100 && (
                              <button
                                type="button"
                                onClick={() => handleUpdateProgress(item.id, safeProgress, 25)}
                                className="h-8 px-3 rounded-full bg-[#EDE4FF] text-[11px] font-extrabold text-[#7B3FE4] flex items-center cursor-pointer active:scale-95 transition-transform"
                                title="یه قدم جلوتر"
                              >
                                +۲۵٪
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleUpdateProgress(item.id, safeProgress, 100 - safeProgress)}
                            className="px-4 h-8 rounded-full bg-[#1F1B2E] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer active:scale-[0.97] transition-all"
                          >
                            <Check className="w-3.5 h-3.5 text-[#9EF0A9]" />
                            <span>انجام شد</span>
                          </button>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* --- TAB 2: HALL OF FAME (SOFT PASTEL CELEBRATION STAGE) --- */}
        {activeTab === "hall" && (
          <div dir="rtl" className="space-y-4">
            {/* Soft Hero Banner for Hall of Fame */}
            <div className="bg-gradient-to-l from-[#CCF7D1]/70 via-[#FFF0B3]/70 to-[#EDE4FF]/70 rounded-[28px] p-5 text-[#1F1B2E] space-y-3 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold text-[#1A6329]">تالار افتخارات دونفره</span>
                  <h2 className="text-[22px] font-black tracking-tight mt-0.5 text-[#1F1B2E]">
                    {toPersianDigits(items.filter((i) => i.isCompleted).length)} رویای برآورده‌شده
                  </h2>
                  <p className="text-xs font-semibold text-[#1F1B2E]/75 mt-1">
                    آرزوهایی که با هم به ۱۰۰٪ رسوندید و خاطره شدند ✨
                  </p>
                </div>
              </div>

              {items.some((i) => i.isCompleted) && (
                <div className="relative pt-1">
                  <input
                    type="text"
                    placeholder="جستجو در بین افتخارات..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-9 py-2.5 bg-white rounded-full text-xs font-semibold text-[#1F1B2E] placeholder-[#7A7485] focus:outline-none text-right shadow-xs"
                  />
                  <Search className="w-3.5 h-3.5 text-[#7A7485] absolute top-1/2 right-3.5 -translate-y-1/2 pointer-events-none stroke-[2]" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#7A7485] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 stroke-[2]" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {hallOfFameItems.length === 0 ? (
              <div className="bg-white rounded-[28px] p-8 text-center shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
                <div className="w-16 h-16 bg-[#FFF0B3] rounded-full flex items-center justify-center text-[#1F1B2E] mx-auto mb-3.5">
                  <Sparkles className="w-7 h-7 stroke-[2]" />
                </div>
                <h3 className="text-base font-black text-[#1F1B2E]">هنوز موردی ثبت نشده</h3>
                <p className="text-[#7A7485] text-xs font-semibold mt-1.5 max-w-xs mx-auto leading-relaxed">
                  هر زمان یکی از آرزوهای لیست مشترک را تکمیل کنید، به عنوان خاطره ماندگار اینجا ثبت می‌شود.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {allCategories.map((cat) => {
                  const catItems = groupedHallOfFame[cat.id] || [];
                  if (catItems.length === 0) return null;
                  const Icon = cat.icon;

                  return (
                    <div key={cat.id} className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 stroke-[2] text-[#7B3FE4]" />
                          <h3 className="text-sm font-black text-[#1F1B2E]">{cat.label}</h3>
                        </div>
                        <span className="text-[11px] text-[#7A7485] font-bold bg-white px-2.5 py-0.5 rounded-full shadow-xs">
                          {toPersianDigits(catItems.length)} مورد
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        {catItems.map((item) => (
                          <motion.div
                            key={item.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-[#CCF7D1]/70 rounded-[24px] p-4 relative flex flex-col justify-between text-[#1F1B2E]"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-white text-[#1A6329] font-extrabold text-[10px]">
                                  ✓ برآورده‌شده
                                </span>
                                <button
                                  onClick={() => handleDeleteItem(item.id)}
                                  className="w-8 h-8 rounded-full bg-white/85 text-[#D94E4E] hover:bg-white flex items-center justify-center transition-colors cursor-pointer"
                                  title="حذف از تالار افتخارات"
                                >
                                  <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                                </button>
                              </div>

                              <h4 className="text-sm font-black text-[#1F1B2E] leading-snug">{item.title}</h4>
                              {item.description && (
                                <p className="text-xs text-[#1F1B2E]/75 font-semibold mt-1 line-clamp-3 leading-relaxed">
                                  {item.description}
                                </p>
                              )}
                            </div>

                            <div className="mt-3 pt-2.5 border-t border-[#1F1B2E]/8 flex items-center justify-between text-[11px] text-[#1F1B2E]/70 font-bold">
                              <span>ثبت با {item.createdByName}</span>
                              <span>
                                {item.completedAt?.seconds
                                  ? new Date(item.completedAt.seconds * 1000).toLocaleDateString("fa-IR")
                                  : "تکمیل‌شده"}
                              </span>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* --- TAB 3: CALENDAR (REF 3 CIRCULAR DOT-MATRIX CALENDAR STAGE) --- */}
        {activeTab === "calendar" && (
          <div className="space-y-4" dir="rtl">
            <div className="bg-white rounded-[28px] p-5 space-y-4 shadow-[0_10px_28px_-12px_rgba(31,27,46,0.08)]">
              {/* Top Toggle for Cycle Overlay */}
              <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/6">
                <h3 className="text-sm font-black text-[#1F1B2E] flex items-center gap-2">
                  <span className="w-8 h-8 rounded-full bg-[#FFF0B3] flex items-center justify-center text-[#1F1B2E]">
                    <CalendarIcon className="w-4 h-4 stroke-[2]" />
                  </span>
                  <span>تقویم مشترک زوجین</span>
                </h3>
                <button
                  onClick={() => setShowCycleOnCalendar((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    showCycleOnCalendar
                      ? "bg-[#FFD8EC] text-[#942258]"
                      : "bg-[#FAF6F0] text-[#7A7485]"
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${showCycleOnCalendar ? "bg-[#942258]" : "bg-[#C9C5BD]"}`} />
                  <span>چرخه سلامت: {showCycleOnCalendar ? "نمایان" : "مخفی"}</span>
                </button>
              </div>

              {/* Calendar Header: < Month Year > */}
              <div className="flex items-center justify-between px-1">
                <button
                  onClick={prevMonth}
                  className="w-9 h-9 rounded-full bg-[#FAF6F0] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                  title="ماه قبل"
                >
                  <ChevronRight className="w-4 h-4 stroke-[2]" />
                </button>

                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] font-black text-[#1F1B2E]">
                    {JALALI_MONTHS[currentJalaliMonth - 1]} {toPersianDigits(currentJalaliYear)}
                  </h3>
                  {(currentJalaliYear !== actualTodayJy || currentJalaliMonth !== actualTodayJm) && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      type="button"
                      onClick={() => {
                        setCurrentJalaliYear(actualTodayJy);
                        setCurrentJalaliMonth(actualTodayJm);
                      }}
                      className="px-3 py-1 bg-[#1F1B2E] text-white rounded-full text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 shrink-0 whitespace-nowrap"
                      title="بازگشت به تاریخ امروز"
                    >
                      <CalendarIcon className="w-3 h-3 stroke-[2]" />
                      <span>امروز</span>
                    </motion.button>
                  )}
                </div>

                <button
                  onClick={nextMonth}
                  className="w-9 h-9 rounded-full bg-[#FAF6F0] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                  title="ماه بعد"
                >
                  <ChevronLeft className="w-4 h-4 stroke-[2]" />
                </button>
              </div>

              {/* Weekday Labels */}
              <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold text-[#7A7485]">
                <div>شنبه</div>
                <div>یک</div>
                <div>دو</div>
                <div>سه</div>
                <div>چهار</div>
                <div>پنج</div>
                <div>جمعه</div>
              </div>

              {/* Circular Dot-Matrix Day Bubbles */}
              <div className="grid grid-cols-7 gap-2">
                {calendarDays.map((day, idx) => {
                  if (day === null) {
                    return <div key={`empty-${idx}`} className="aspect-square" />;
                  }

                  const dayItems = getItemsForDay(day);
                  const hasItems = dayItems.length > 0;

                  const [gy, gm, gd] = jalaliToGregorian(currentJalaliYear, currentJalaliMonth, day);
                  const targetDate = new Date(gy, gm - 1, gd);
                  const todayNow = getTehranDate();
                  const [tJy, tJm, tJd] = gregorianToJalali(todayNow.getFullYear(), todayNow.getMonth() + 1, todayNow.getDate());
                  const isToday = currentJalaliYear === tJy && currentJalaliMonth === tJm && day === tJd;

                  const phaseInfo = showCycleOnCalendar ? getMenstrualPhaseForDate(targetDate) : null;

                  let tileColorClass = "bg-[#F5F2EC] text-[#1F1B2E] hover:bg-[#EAE4D8]";
                  let phaseLabel = "";

                  if (phaseInfo && !isToday) {
                    if (phaseInfo.phase === "period" || phaseInfo.phase === "due" || phaseInfo.phase === "delayed") {
                      tileColorClass = "bg-[#FFD8EC] text-[#1F1B2E]";
                      phaseLabel = "دوره پریود";
                    } else if (phaseInfo.phase === "pms") {
                      tileColorClass = "bg-[#C9F0FF] text-[#1F1B2E]";
                      phaseLabel = "دوره PMS";
                    } else if (phaseInfo.phase === "ovulation") {
                      tileColorClass = "bg-[#9EF0A9] text-[#1F1B2E]";
                      phaseLabel = "روز تخمک‌گذاری";
                    } else if (phaseInfo.phase === "fertile") {
                      tileColorClass = "bg-[#FFF0B3] text-[#1F1B2E]";
                      phaseLabel = "دوره باروری";
                    }
                  }

                  if (isToday) {
                    tileColorClass = "bg-[#1F1B2E] text-white ring-2 ring-[#7B3FE4]/30";
                  }

                  return (
                    <div
                      key={`day-${day}`}
                      className={`aspect-square rounded-full flex flex-col items-center justify-center transition-colors relative select-none cursor-pointer ${tileColorClass}`}
                      title={`${phaseLabel ? `[${phaseLabel}] ` : ""}${hasItems ? `(${dayItems.length} برنامه: ${dayItems.map((i) => i.title).join("، ")})` : ""}`}
                    >
                      <span className="text-xs font-extrabold leading-none">
                        {toPersianDigits(day)}
                      </span>

                      {isToday && (
                        <span className="text-[8px] font-bold leading-none mt-0.5 text-[#FFF0B3]">
                          امروز
                        </span>
                      )}

                      {hasItems && !isToday && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#7B3FE4] mt-0.5" />
                      )}

                      {hasItems && isToday && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FFF0B3] absolute top-0.5 left-0.5" title="دارای برنامه مشترک" />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bottom 4-Dot Legend */}
              {showCycleOnCalendar && (
                <div className="pt-3 border-t border-[#1F1B2E]/6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-[#7A7485]">
                  <span className="flex items-center gap-1.5 bg-[#FFD8EC]/60 text-[#1F1B2E] px-2.5 py-1 rounded-full">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#F7A8D0] inline-block" />
                    <span>پریود</span>
                  </span>
                  <span className="flex items-center gap-1.5 bg-[#C9F0FF]/60 text-[#1F1B2E] px-2.5 py-1 rounded-full">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#8AD9FA] inline-block" />
                    <span>PMS</span>
                  </span>
                  <span className="flex items-center gap-1.5 bg-[#FFF0B3]/70 text-[#1F1B2E] px-2.5 py-1 rounded-full">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FFE066] inline-block" />
                    <span>باروری</span>
                  </span>
                  <span className="flex items-center gap-1.5 bg-[#CCF7D1]/70 text-[#1F1B2E] px-2.5 py-1 rounded-full">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#7BE389] inline-block" />
                    <span>تخمک‌گذاری</span>
                  </span>
                </div>
              )}
            </div>

            {/* List of items scheduled for current month */}
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-sm font-black text-[#1F1B2E]">برنامه‌ها و سفرهای این ماه</h4>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-3.5 py-1.5 rounded-full bg-[#1F1B2E] text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2]" />
                  <span>برنامه جدید</span>
                </button>
              </div>
              {itemsInCurrentJalaliMonth.length === 0 ? (
                <div className="text-center py-8 px-4 text-[#7A7485] bg-white rounded-[24px] text-xs font-semibold shadow-xs">
                  هیچ برنامه یا سفری برای این ماه تنظیم نشده است. از دکمه «برنامه جدید» آرزویی با تاریخ ثبت کنید.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {itemsInCurrentJalaliMonth.map((item) => {
                    const catConfig = allCategories.find((c) => c.id === normalizeCategoryId(item.category)) || allCategories[0];
                    const CatIcon = catConfig.icon;
                    return (
                      <div
                        key={item.id}
                        className="bg-white rounded-[22px] p-4 flex items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-[14px] bg-[#CCF7D1] text-[#1A6329] flex items-center justify-center shrink-0">
                            {typeof catConfig.iconName === "string" && !PRESET_ICONS[catConfig.iconName] ? (
                              <span className="text-sm">{catConfig.iconName}</span>
                            ) : (
                              <CatIcon className="w-4.5 h-4.5 stroke-[2]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h5 className="text-xs sm:text-sm font-black text-[#1F1B2E] truncate">{item.title}</h5>
                            <span className="text-[11px] text-[#7A7485] font-semibold flex items-center gap-1 mt-0.5">
                              <CalendarIcon className="w-3 h-3 stroke-[2]" />
                              <span>{toPersianDigits(formatPersianDate(item.date))}</span>
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            setActiveTab("wishlist");
                            setCategoryFilter(item.category);
                          }}
                          className="px-3.5 py-1.5 bg-[#FFF0B3] text-[#1F1B2E] rounded-full text-[11px] font-extrabold transition-colors cursor-pointer shrink-0"
                        >
                          مشاهده
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* --- TAB 4: PERIOD TRACKER --- */}
        {activeTab === "period" && (
          <div className="pb-10" dir="rtl">
            <ImpoPeriodTracker
              userProfile={userProfile}
              onSendPoke={handleSendPeriodSupportPoke}
              openLogTrigger={periodLogTrigger}
              onUpdateGender={(gender) => {
                setEditGender(gender);
                if (onUpdateUserProfile) {
                  onUpdateUserProfile({ ...userProfile, gender });
                }
              }}
            />
          </div>
        )}

        {/* --- TAB 5: MEMORIES (SOFT PASTEL ALBUM + MASCOT) --- */}
        {activeTab === "memories" && (
          <div className="space-y-4" dir="rtl">
            {/* Expandable Search Drawer */}
            <AnimatePresence>
              {(showMemoriesSearch || searchQuery) && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="جستجو در عنوان یا متن خاطرات..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-10 py-2.5 bg-white rounded-full text-xs font-semibold text-[#1F1B2E] placeholder-[#7A7485] focus:outline-none text-right shadow-xs"
                    />
                    <Search className="w-3.5 h-3.5 text-[#7A7485] absolute top-1/2 right-3.5 -translate-y-1/2 pointer-events-none stroke-[2]" />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute top-1/2 left-2.5 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#7A7485] rounded-full cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5 stroke-[2]" />
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Clean Compact Action Header for Memories (Photos appear immediately!) */}
            <div className="bg-white rounded-[24px] px-4 py-3.5 text-[#1F1B2E] shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-[15px] font-black tracking-tight truncate text-[#1F1B2E]">
                  آلبوم خاطرات ما ({toPersianDigits(memories.length)})
                </h2>
                <p className="text-[11px] font-semibold text-[#7A7485] truncate mt-0.5">
                  عکس‌ها و کپسول‌های زمان {userProfile.displayName} و {partnerProfile?.displayName || "پارتنر"}
                </p>
              </div>

              <button
                onClick={() => {
                  setMemoryFormDate("");
                  setMemoryFormTitle("");
                  setMemoryFormContent("");
                  setMemoryFormImageUrl("");
                  setShowAddMemoryModal(true);
                }}
                className="px-4 py-2 rounded-full text-xs font-extrabold text-white bg-[#1F1B2E] hover:bg-[#2F2A42] transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.98] shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>ثبت خاطره</span>
              </button>
            </div>

            {/* Memories List */}
            {(() => {
              const filteredMemories = memories.filter(
                (m) =>
                  m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  m.content.toLowerCase().includes(searchQuery.toLowerCase())
              );

              if (filteredMemories.length === 0) {
                return (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white rounded-[28px] p-8 text-center shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]"
                  >
                    <div className="w-16 h-16 bg-[#FFF0B3] rounded-full flex items-center justify-center text-[#1F1B2E] mx-auto mb-3.5">
                      <HeartHandshake className="w-7 h-7 stroke-[2]" />
                    </div>
                    <h3 className="text-base font-black text-[#1F1B2E]">هنوز خاطره‌ای ثبت نشده است</h3>
                    <p className="text-[#7A7485] text-xs font-semibold mt-1.5 leading-relaxed max-w-xs mx-auto">
                      {searchQuery
                        ? "هیچ خاطره‌ای با عبارت جستجو شده پیدا نشد."
                        : "اولین خاطره مشترک خودتان را ثبت کنید تا آلبوم خاطراتتان شکل بگیرد."}
                    </p>
                  </motion.div>
                );
              }

              return (
                <div className="grid grid-cols-1 gap-4">
                  {filteredMemories.map((memory, idx) => {
                    const isCapsule = !!memory.isTimeCapsule;
                    const todayIso = new Date().toISOString().split("T")[0];
                    const isLocked = isCapsule && !!memory.unlockDate && memory.unlockDate > todayIso;
                    const formatIsoToJalaliLabel = (raw?: string | null) => {
                      if (!raw) return "";
                      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
                      if (m && parseInt(m[1], 10) >= 1900) {
                        const [jy, jm, jd] = gregorianToJalali(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
                        return toPersianDigits(`${jd} ${JALALI_MONTHS[jm - 1]} ${jy}`);
                      }
                      return toPersianDigits(raw);
                    };

                    return (
                      <motion.div
                        key={memory.id}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.04 }}
                        onClick={() => {
                          if (isLocked) {
                            triggerAlert(`این خاطره به عنوان یک کپسول زمان تا تاریخ ${formatIsoToJalaliLabel(memory.unlockDate)} قفل است و محتوای آن برای هر دوی شما محفوظ و مهروموم شده است! ⏳🔒`);
                            return;
                          }
                          setSelectedMemory(memory);
                        }}
                        className="group bg-white rounded-[28px] overflow-hidden transition-all flex flex-col text-right relative cursor-pointer shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]"
                      >
                        {/* Optional Memory Image Cover or Locked Capsule Banner */}
                        {isLocked ? (
                          <div className="relative h-32 bg-[#EDE4FF] flex flex-col items-center justify-center text-center p-4 overflow-hidden">
                            <div className="w-10 h-10 rounded-full bg-white text-[#7B3FE4] flex items-center justify-center mb-1.5 shadow-xs">
                              <Lock className="w-4 h-4 stroke-[2]" />
                            </div>
                            <span className="text-xs font-black text-[#1F1B2E]">کپسول زمان مهروموم‌شده</span>
                            <span className="text-[10px] text-[#7B3FE4] mt-0.5 font-bold">
                              بازگشایی در {memory.unlockDate ? formatIsoToJalaliLabel(memory.unlockDate) : "موعد مقرر"}
                            </span>
                          </div>
                        ) : memory.imageUrl ? (
                          <div className="relative h-44 overflow-hidden bg-[#FAF6F0]">
                            <img
                              src={memory.imageUrl}
                              alt={memory.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          </div>
                        ) : null}

                        <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            {/* Quiet Monochrome Date & Author Metadata */}
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8A8479]">
                                <span>
                                  {(() => {
                                    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(memory.date || "");
                                    if (m && parseInt(m[1], 10) >= 1900) {
                                      const [jy, jm, jd] = gregorianToJalali(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
                                      return toPersianDigits(`${jd} ${JALALI_MONTHS[jm - 1]} ${jy}`);
                                    }
                                    return toPersianDigits(memory.date);
                                  })()}
                                </span>
                                <span className="text-[#D0C9B8]">·</span>
                                <span className="text-[#5C5850]">{memory.createdByName}</span>
                              </div>
                              {isCapsule && !isLocked && (
                                <span className="text-[10px] font-medium text-[#5D7C2B] bg-[#EEF4E3] px-2 py-0.5 rounded-full">
                                  گشوده‌شده
                                </span>
                              )}
                            </div>

                            {/* Bold Editorial Memory Title */}
                            <h3 className="text-[17px] sm:text-lg font-black text-[#191817] leading-snug mb-1.5 tracking-tight">
                              {memory.title}
                            </h3>

                            {/* Memory Content */}
                            {isLocked ? (
                              <p className="text-[#A6A297] text-xs font-medium italic select-none blur-[3px]">
                                این متن تا روز بازگشایی کپسول زمان مخفی و محفوظ است و سپس نمایان خواهد شد.
                              </p>
                            ) : (
                              <p className="text-[#6E6A61] text-xs leading-relaxed whitespace-pre-wrap break-words font-medium line-clamp-3">
                                {memory.content}
                              </p>
                            )}

                            {!isLocked && memory.content && memory.content.length > 100 && (
                              <span className="text-[11px] font-bold text-[#191817] mt-2 inline-block underline decoration-[#D8D1C0] decoration-2 underline-offset-4">
                                مطالعه کامل خاطره
                              </span>
                            )}
                          </div>

                        {/* Calm Reactions & Comments Footer (Emoji Picker Progressive on Tap!) */}
                        {(() => {
                          const groupedReactions: { [emoji: string]: { count: number; userReacted: boolean } } = {};
                          (memory.reactions || []).forEach((r) => {
                            if (!groupedReactions[r.emoji]) {
                              groupedReactions[r.emoji] = { count: 0, userReacted: false };
                            }
                            groupedReactions[r.emoji].count += 1;
                            if (r.uid === userProfile.uid) {
                              groupedReactions[r.emoji].userReacted = true;
                            }
                          });
                          const isPickerOpen = openReactionMemoryId === memory.id;

                          return (
                            <div className="pt-3 border-t border-[#E9E7E1] space-y-2">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {Object.entries(groupedReactions).map(([emoji, data]) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleMemoryReaction(memory.id, emoji);
                                      }}
                                      className={`px-2 py-0.5 rounded-full text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 border ${
                                        data.userReacted
                                          ? "bg-[#FFFFFF] text-[#191817] border-[#191817]"
                                          : "bg-[#F4F0E6] text-[#5C5850] border-transparent hover:bg-[#EAE4D7]"
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="text-[10px]">{toPersianDigits(data.count)}</span>
                                    </button>
                                  ))}

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenReactionMemoryId((prev) => (prev === memory.id ? null : memory.id));
                                    }}
                                    className="px-2.5 py-1 rounded-full text-[11px] font-medium text-[#6E6B66] hover:text-[#191817] bg-[#F4F0E6] hover:bg-[#EAE4D7] flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <Smile className="w-3.5 h-3.5 stroke-[1.8]" />
                                    <span>واکنش</span>
                                  </button>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#6E6B66] hover:text-[#191817] px-2 py-1 rounded-full">
                                    <MessageCircleHeart className="w-3.5 h-3.5 stroke-[1.7]" />
                                    <span>
                                      {(memory.comments || []).length > 0
                                        ? `${toPersianDigits((memory.comments || []).length)} نظر`
                                        : "نظر"}
                                    </span>
                                  </span>

                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteMemory(memory.id);
                                    }}
                                    className="w-7 h-7 rounded-full text-[#A6A297] hover:text-[#D94E4E] hover:bg-[#FFF2F2] flex items-center justify-center transition-colors cursor-pointer"
                                    title="حذف خاطره"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 stroke-[1.7]" />
                                  </button>
                                </div>
                              </div>

                              {isPickerOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-1.5 bg-[#F6F4F0] border border-[#EAE4D7] rounded-full px-2.5 py-1 w-fit"
                                >
                                  {["❤️", "😍", "🥹", "😂", "🔥", "🌸"].map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleMemoryReaction(memory.id, emoji);
                                        setOpenReactionMemoryId(null);
                                      }}
                                      className="w-7 h-7 rounded-full hover:bg-white transition-colors text-sm cursor-pointer flex items-center justify-center"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </motion.div>
                  );
                })}
                </div>
              );
            })()}
          </div>
        )}

        {/* --- TAB 6: SHARED & PERSONAL FINANCIAL MANAGEMENT --- */}
        {activeTab === "finance" && (
          <FinanceSection
            userProfile={userProfile}
            partnerName={partnerProfile?.displayName || "پارتنر"}
            partnerUid={userProfile.partnerUid || partnerProfile?.uid || ""}
            wishlistItems={items}
            onSendFinancePoke={handleSendFinancePoke}
          />
        )}

        {/* --- CUSTOM SCRAPBOOK BOARD TAB VIEW (Unified Soft Pastel Bento) --- */}
        {activeTab.startsWith("tab-") && (
          <div className="space-y-4" dir="rtl">
            {(() => {
              const currentTabId = activeTab.replace("tab-", "");
              const tab = customTabs.find((t) => t.id === currentTabId);
              if (!tab) return <p className="text-center text-[#7A7485] font-bold">تب پیدا نشد یا حذف شده است.</p>;

              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 bg-white rounded-[24px] px-4 py-3.5 shadow-[0_6px_18px_-10px_rgba(31,27,46,0.08)]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-[14px] bg-[#FFF0B3] flex items-center justify-center text-base shrink-0">
                        {tab.icon || "✨"}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-black text-[#1F1B2E] truncate">{tab.title}</h2>
                        <p className="text-[#7A7485] text-[11px] font-semibold truncate">
                          یادداشت‌ها و پیام‌های دونفره
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowAddNoteModal(true)}
                      className="py-2 px-4 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-extrabold rounded-full flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                      <span>یادداشت</span>
                    </button>
                  </div>

                  {notes.length === 0 ? (
                    <div className="bg-white rounded-[28px] p-10 text-center shadow-[0_8px_24px_-12px_rgba(31,27,46,0.08)]">
                      <div className="w-14 h-14 bg-[#FFF0B3] rounded-full flex items-center justify-center text-[#1F1B2E] mx-auto mb-3.5">
                        <Edit2 className="w-6 h-6 stroke-[2]" />
                      </div>
                      <h3 className="text-sm font-black text-[#1F1B2E]">این برد هنوز خالیه</h3>
                      <p className="text-[#7A7485] font-semibold text-xs mt-1.5 leading-relaxed">
                        اولین پیام عاشقانه یا یادداشت روزانه‌تان را روی این برد سنجاق کنید تا پارتنرتان ببیند.
                      </p>
                      <button
                        onClick={() => setShowAddNoteModal(true)}
                        className="mt-5 inline-flex items-center py-2.5 px-5 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-extrabold rounded-full gap-1.5 transition-all cursor-pointer active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                        <span>نوشتن اولین یادداشت</span>
                      </button>
                    </div>
                  ) : (
                    /* Soft Pastel Sticky Note Grid */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {notes.map((note) => {
                        const noteBgClasses: Record<string, string> = {
                          yellow: "bg-[#FFF8DC] text-[#1F1B2E]",
                          pink: "bg-[#FFEAF4] text-[#1F1B2E]",
                          blue: "bg-[#E4F6FF] text-[#1F1B2E]",
                          violet: "bg-[#EDE4FF] text-[#1F1B2E]",
                          green: "bg-[#E4F9E8] text-[#1F1B2E]"
                        };
                        const bgClass = noteBgClasses[note.color] || noteBgClasses.yellow;

                        return (
                          <motion.div
                            key={note.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className={`p-5 rounded-[26px] shadow-[0_8px_22px_-12px_rgba(31,27,46,0.1)] relative group/note flex flex-col justify-between min-h-[150px] transition-transform hover:-translate-y-0.5 ${bgClass}`}
                          >
                            <div className="relative">
                              <button
                                onClick={() => handleDeleteNote(note.id)}
                                className="absolute top-0 left-0 w-7 h-7 rounded-full bg-white/85 hover:bg-white text-[#7A7485] hover:text-[#D94E4E] flex items-center justify-center opacity-100 sm:opacity-0 group-hover/note:opacity-100 transition-all cursor-pointer shadow-2xs"
                                title="حذف یادداشت"
                              >
                                <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                              </button>

                              <p className="text-xs sm:text-sm font-bold whitespace-pre-wrap leading-relaxed pl-8 text-right">
                                {note.content}
                              </p>
                            </div>

                            <div className="mt-5 pt-2.5 border-t border-[#1F1B2E]/8 flex items-center justify-between text-[11px] text-[#1F1B2E]/75 font-bold">
                              <div className="flex items-center gap-1.5">
                                {note.photoURL ? (
                                  note.photoURL.length <= 4 ? (
                                    <span className="text-sm">{note.photoURL}</span>
                                  ) : (
                                    <img
                                      src={note.photoURL}
                                      alt=""
                                      className="w-5 h-5 rounded-full object-cover ring-1 ring-white"
                                      referrerPolicy="no-referrer"
                                    />
                                  )
                                ) : (
                                  <span className="text-xs">👤</span>
                                )}
                                <span>{note.createdByName}</span>
                              </div>
                              <span>
                                {note.createdAt?.seconds
                                  ? new Date(note.createdAt.seconds * 1000).toLocaleDateString("fa-IR")
                                  : "ثبت‌شده"}
                              </span>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </main>

      {/* --- ADD NEW WISHLIST ITEM MODAL --- */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-2xl rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] p-5 sm:p-6 overflow-y-auto max-h-[90vh] text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between mb-4 pb-3 pt-1 border-b border-[#1F1B2E]/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#FFD8EC] flex items-center justify-center text-[#E83E8C] shadow-xs">
                    <Heart className="w-4 h-4 stroke-[2]" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-[#1F1B2E]">افزودن آرزوی جدید</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#EDE4FF]/40 flex items-center justify-center text-[#1F1B2E] transition-all cursor-pointer active:scale-95 shadow-xs"
                >
                  <X className="w-4 h-4 stroke-[2]" />
                </button>
              </div>

              <form onSubmit={handleCreateItem} className="space-y-4 text-right">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">عنوان آرزو</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="مثال: سفر به شیراز، خرید کادو تولد، فیلم اینسپشن"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] placeholder-[#7A7485]/70 font-medium focus:outline-none transition-colors text-right"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">دسته‌بندی (قفسه آرزو)</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-right font-bold text-[#1F1B2E] focus:outline-none transition-colors"
                  >
                    {allCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">سطح بودجه / برآورد هزینه</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewBudget('economy')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        newBudget === 'economy'
                          ? 'bg-[#CCF7D1] border-[#1A6329]/25 text-[#1F1B2E] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟢</span>
                      <span>اقتصادی</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewBudget('medium')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        newBudget === 'medium'
                          ? 'bg-[#FFF0B3] border-[#B45309]/25 text-[#1F1B2E] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟡</span>
                      <span>میان‌رده</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewBudget('luxury')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        newBudget === 'luxury'
                          ? 'bg-[#EDE4FF] border-[#7B3FE4]/25 text-[#7B3FE4] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟣</span>
                      <span>لاکچری</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">توضیحات (اختیاری)</label>
                  <textarea
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="جزییات، حس خوب یا برنامه‌ریزی اولیه..."
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] placeholder-[#7A7485]/70 font-medium text-right h-22 resize-none focus:outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">لینک مرتبط / آدرس خرید (اختیاری)</label>
                  <input
                    type="url"
                    value={newLink}
                    onChange={(e) => setNewLink(e.target.value)}
                    placeholder="https://example.com/item"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] placeholder-[#7A7485]/70 font-medium text-left focus:outline-none transition-colors"
                    dir="ltr"
                  />
                  {fetchingPreview && (
                    <span className="text-[11px] text-[#7B3FE4] flex items-center gap-1.5 mt-1 font-bold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>در حال بارگذاری پیش‌نمایش لینک...</span>
                    </span>
                  )}
                  {previewData && (
                    <div className="border border-[#1F1B2E]/10 bg-white p-2.5 rounded-2xl mt-2 flex gap-2.5 items-center shadow-xs">
                      {previewData.image && (
                        <img
                          src={previewData.image}
                          alt="preview"
                          className="w-11 h-11 object-cover rounded-xl shrink-0 border border-[#1F1B2E]/10"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div className="min-w-0">
                        <h5 className="text-xs font-bold text-[#1F1B2E] truncate">{previewData.title}</h5>
                        <p className="text-[10px] font-medium text-[#7A7485] line-clamp-1 mt-0.5">{previewData.description}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-right" dir="rtl">
                  <label className="text-xs font-bold text-[#1F1B2E] block">تاریخ برنامه‌ریزی / انجام (اختیاری)</label>
                  <JalaliDatePicker
                    value={newDate}
                    onChange={setNewDate}
                    placeholder="انتخاب تاریخ برنامه‌ریزی..."
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white font-bold rounded-full text-sm transition-all cursor-pointer active:scale-[0.98] shadow-sm"
                >
                  ثبت آرزو در لیست مشترک
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- EDIT WISHLIST ITEM MODAL --- */}
      <AnimatePresence>
        {showEditWishModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-2xl rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] p-5 sm:p-6 overflow-y-auto max-h-[90vh] text-right text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between mb-4 pb-3 pt-1 border-b border-[#1F1B2E]/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#FFF0B3] flex items-center justify-center text-[#1F1B2E] shadow-xs">
                    <Edit2 className="w-4 h-4 stroke-[2]" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-[#1F1B2E]">ویرایش آرزو</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowEditWishModal(false);
                    setEditingWish(null);
                  }}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#EDE4FF]/40 flex items-center justify-center text-[#1F1B2E] transition-all cursor-pointer active:scale-95 shadow-xs"
                >
                  <X className="w-4 h-4 stroke-[2]" />
                </button>
              </div>

              <form onSubmit={handleUpdateWish} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">عنوان آرزو</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="مثال: سفر به شیراز، خرید کادو تولد، فیلم اینسپشن"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] text-right font-bold focus:outline-none transition-colors"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">دسته‌بندی (قفسه آرزو)</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-right font-bold text-[#1F1B2E] focus:outline-none transition-colors"
                  >
                    {allCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">سطح بودجه / برآورد هزینه</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditBudget('economy')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        editBudget === 'economy'
                          ? 'bg-[#CCF7D1] border-[#1A6329]/25 text-[#1F1B2E] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟢</span>
                      <span>اقتصادی</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditBudget('medium')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        editBudget === 'medium'
                          ? 'bg-[#FFF0B3] border-[#B45309]/25 text-[#1F1B2E] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟡</span>
                      <span>میان‌رده</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditBudget('luxury')}
                      className={`py-2 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        editBudget === 'luxury'
                          ? 'bg-[#EDE4FF] border-[#7B3FE4]/25 text-[#7B3FE4] shadow-xs'
                          : 'bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#EDE4FF]/25'
                      }`}
                    >
                      <span>🟣</span>
                      <span>لاکچری</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">توضیحات (اختیاری)</label>
                  <textarea
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="جزییات، حس خوب یا برنامه‌ریزی اولیه..."
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] text-right h-22 resize-none font-medium focus:outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E] block">لینک مرتبط / آدرس خرید (اختیاری)</label>
                  <input
                    type="url"
                    value={editLink}
                    onChange={(e) => setEditLink(e.target.value)}
                    placeholder="https://example.com/item"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] font-medium text-left focus:outline-none transition-colors"
                    dir="ltr"
                  />
                  {fetchingEditPreview && (
                    <span className="text-[11px] text-[#7B3FE4] flex items-center gap-1.5 mt-1 font-bold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>در حال بارگذاری پیش‌نمایش لینک...</span>
                    </span>
                  )}
                  {editPreviewData && (
                    <div className="border border-[#1F1B2E]/10 bg-white p-2.5 rounded-2xl mt-2 flex gap-2.5 items-center shadow-xs">
                      {editPreviewData.image && (
                        <img
                          src={editPreviewData.image}
                          alt="preview"
                          className="w-11 h-11 object-cover rounded-xl shrink-0 border border-[#1F1B2E]/10"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div className="min-w-0">
                        <h5 className="text-xs font-bold text-[#1F1B2E] truncate">{editPreviewData.title}</h5>
                        <p className="text-[10px] font-medium text-[#7A7485] line-clamp-1 mt-0.5">{editPreviewData.description}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-right" dir="rtl">
                  <label className="text-xs font-bold text-[#1F1B2E] block">تاریخ برنامه‌ریزی / انجام (اختیاری)</label>
                  <JalaliDatePicker
                    value={editDate}
                    onChange={setEditDate}
                    placeholder="انتخاب تاریخ برنامه‌ریزی..."
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white font-bold rounded-full text-sm transition-all cursor-pointer active:scale-[0.98] shadow-sm"
                >
                  به‌روزرسانی آرزو
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- EDIT PROFILE MODAL --- */}
      <AnimatePresence>
        {showProfileModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-2xl rounded-t-[28px] sm:rounded-[28px] w-full max-w-[410px] p-5 sm:p-6 overflow-y-auto max-h-[90vh] text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md flex items-center justify-between mb-4 pb-3 pt-1 border-b border-[#1F1B2E]/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4] shadow-xs">
                    <User className="w-4 h-4 stroke-[2]" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-[#1F1B2E]">ویرایش پروفایل من</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#EDE4FF]/40 flex items-center justify-center text-[#1F1B2E] transition-all cursor-pointer active:scale-95 shadow-xs"
                >
                  <X className="w-4 h-4 stroke-[2]" />
                </button>
              </div>

              {cropImageSrc ? (
                <div className="flex flex-col items-center space-y-4 pt-2">
                  <div className="text-center">
                    <h4 className="text-sm font-black text-[#1F1B2E]">برش تصویر پروفایل</h4>
                    <p className="text-[11px] font-medium text-[#7A7485] mt-1">
                      تصویر را بکشید تا جابجا شود و از لغزنده زیر برای زوم استفاده کنید
                    </p>
                  </div>

                  {/* Circular Crop Viewport */}
                  <div
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseLeave}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    className="w-[240px] h-[240px] rounded-full overflow-hidden border border-[#1F1B2E]/15 relative bg-white cursor-move select-none shadow-md"
                  >
                    <img
                      src={cropImageSrc}
                      alt="Crop preview"
                      className="absolute pointer-events-none max-w-none origin-center"
                      style={{
                        width: imageDimensions.width ? `${imageDimensions.width}px` : "auto",
                        height: imageDimensions.height ? `${imageDimensions.height}px` : "auto",
                        transform: `translate(${cropOffset.x}px, ${cropOffset.y}px) scale(${cropScale})`,
                        transition: isDraggingCrop ? "none" : "transform 0.1s ease-out"
                      }}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        const naturalWidth = img.naturalWidth;
                        const naturalHeight = img.naturalHeight;
                        const ratio = naturalWidth / naturalHeight;
                        let w = 240;
                        let h = 240;
                        if (ratio > 1) {
                          h = 240;
                          w = 240 * ratio;
                        } else {
                          w = 240;
                          h = 240 / ratio;
                        }
                        setImageDimensions({ width: w, height: h });
                        setCropOffset({
                          x: (240 - w) / 2,
                          y: (240 - h) / 2
                        });
                        setCropScale(1);
                      }}
                    />
                    <div className="absolute inset-0 rounded-full border border-dashed border-white/60 pointer-events-none flex items-center justify-center">
                      <div className="w-12 h-12 border border-white/40 rounded-full" />
                    </div>
                  </div>

                  {/* Zoom Control */}
                  <div className="w-full space-y-1 px-4 text-right">
                    <label className="text-[11px] font-bold text-[#1F1B2E] flex justify-between">
                      <span>بزرگنمایی: {toPersianDigits(Math.round(cropScale * 100))}٪</span>
                      <span>زوم</span>
                    </label>
                    <input
                      type="range"
                      min="1"
                      max="4"
                      step="0.05"
                      value={cropScale}
                      onChange={(e) => setCropScale(parseFloat(e.target.value))}
                      className="w-full accent-[#7B3FE4]"
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2.5 w-full pt-2">
                    <button
                      type="button"
                      onClick={() => setCropImageSrc(null)}
                      className="flex-1 py-3 bg-white hover:bg-[#EDE4FF]/40 text-[#1F1B2E] border border-[#1F1B2E]/10 rounded-full text-xs font-bold transition-all cursor-pointer text-center"
                    >
                      لغو
                    </button>
                    <button
                      type="button"
                      onClick={handlePerformCrop}
                      className="flex-1 py-3 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white rounded-full text-xs font-bold transition-all cursor-pointer text-center shadow-sm"
                    >
                      برش و تایید آواتار
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleUpdateProfile} className="space-y-4 text-right">
                  {/* Avatar Preview and Upload Area */}
                  <div className="flex flex-col items-center justify-center p-5 bg-white rounded-[22px] border border-[#1F1B2E]/10 gap-3 shadow-xs">
                    <div className="relative">
                      {(() => {
                        const isEmoji = editPhotoURL && editPhotoURL.length <= 4;
                        const sizeClasses = "w-20 h-20";
                        if (editPhotoURL && !isEmoji) {
                          return (
                            <img
                              src={editPhotoURL}
                              alt="avatar preview"
                              className={`${sizeClasses} rounded-full object-cover border border-[#1F1B2E]/15`}
                              referrerPolicy="no-referrer"
                            />
                          );
                        } else if (editPhotoURL && isEmoji) {
                          return (
                            <div className={`${sizeClasses} bg-[#FFF0B3] rounded-full flex items-center justify-center text-4xl shadow-xs`}>
                              {editPhotoURL}
                            </div>
                          );
                        } else {
                          return (
                            <div className={`${sizeClasses} bg-[#FFD8EC] text-[#1F1B2E] rounded-full flex items-center justify-center font-black text-2xl shadow-xs`}>
                              {editDisplayName ? editDisplayName.charAt(0) : "👤"}
                            </div>
                          );
                        }
                      })()}

                      <label
                        className="absolute -bottom-1 -right-1 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shadow-sm transition-all"
                        title="آپلود و برش عکس جدید"
                      >
                        <Camera className="w-4 h-4 stroke-[2]" />
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <p className="text-[11px] text-[#7A7485] font-medium">
                      برای آپلود و برش عکس روی آیکون دوربین کلیک کنید
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#1F1B2E] block">نام نمایشی شما</label>
                    <input
                      type="text"
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      placeholder="نام یا لقب شما..."
                      className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/12 focus:border-[#7B3FE4] rounded-2xl text-sm text-[#1F1B2E] text-right font-bold focus:outline-none transition-colors"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#1F1B2E] block">نقش و تم شما در طغرل</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditGender("female")}
                        className={`py-2.5 px-3 rounded-full text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          editGender === "female"
                            ? "bg-[#FFD8EC] border-[#E83E8C]/35 text-[#1F1B2E] shadow-xs"
                            : "bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#FFD8EC]/30"
                        }`}
                      >
                        <span>خانم (تم صورتی 💖)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditGender("male")}
                        className={`py-2.5 px-3 rounded-full text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          editGender === "male"
                            ? "bg-[#C9F0FF] border-[#2563EB]/30 text-[#1F1B2E] shadow-xs"
                            : "bg-white border-[#1F1B2E]/10 text-[#7A7485] hover:bg-[#C9F0FF]/30"
                        }`}
                      >
                        <span>آقا (تم آبی 💙)</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[#7A7485] font-medium text-right px-1">
                      {editGender === "female"
                        ? "ساید صورتی: تقویم سلامت و ثبت چرخه قاعدگی، پیش‌بینی روزهای حساس و احوالات روزانه."
                        : "ساید آبی: راهنمای همراهی عاشقانه، هوای پارتنر رو داشتن و هشدارهای همدلی."}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#1F1B2E] block">انتخاب آواتار از ایموجی‌ها</label>
                    <div className="grid grid-cols-5 sm:grid-cols-7 gap-2 bg-white p-3 rounded-[22px] border border-[#1F1B2E]/10 shadow-xs">
                      {PRESET_AVATARS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setEditPhotoURL(emoji)}
                          className={`text-xl p-2 rounded-2xl transition-all cursor-pointer flex items-center justify-center border ${
                            editPhotoURL === emoji
                              ? "bg-[#EDE4FF] border-[#7B3FE4]/35 shadow-xs"
                              : "hover:bg-[#FAF6F0] border-transparent"
                          }`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className={`w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white font-bold rounded-full text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm ${
                      isSavingProfile ? "opacity-75 cursor-wait" : ""
                    }`}
                  >
                    {isSavingProfile ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>در حال ذخیره تغییرات...</span>
                      </>
                    ) : (
                      <span>ذخیره تغییرات پروفایل</span>
                    )}
                  </button>
                </form>
              )}

              {/* --- COUPLE PAIRING & INVITE CODE (Always accessible) --- */}
              {!cropImageSrc && (
                <div className="mt-6 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-[#1F1B2E] flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-[#7B3FE4]" />
                      <span>کد اتصال دونفره شما</span>
                    </h4>
                    <span className="text-[10px] font-bold text-[#7B3FE4] bg-[#EDE4FF] px-2.5 py-0.5 rounded-full">
                      اختصاصی
                    </span>
                  </div>

                  <p className="text-[11px] font-medium text-[#7A7485] mb-3 leading-relaxed">
                    این کد اختصاصی شماست. پارتنر شما در صفحه ورود یا اتصال می‌تواند این کد را وارد کند تا حساب‌های شما فوراً به یکدیگر متصل شوند:
                  </p>

                  <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-3 flex items-center justify-between gap-2.5 shadow-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base sm:text-lg font-black tracking-widest text-[#1F1B2E] select-all bg-[#FFF0B3] px-3.5 py-1.5 rounded-xl">
                        {userProfile.coupleCode || "---"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyCoupleCode}
                        className="px-3 py-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                        title="کپی کردن کد"
                      >
                        {copiedCoupleCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#6BCB77]" />
                            <span>کپی شد!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>کپی کد</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleShareCoupleCode}
                        className="p-2 bg-[#FFD8EC] hover:brightness-95 text-[#942258] rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-95"
                        title="ارسال مستقیم برای پارتنر"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* --- MOBILE NOTIFICATIONS & HEARTBEAT VIBRATION --- */}
              {!cropImageSrc && (
                <div className="mt-5 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-[#1F1B2E] flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-[#7B3FE4]" />
                      <span>نوتیفیکیشن موبایل و ویبره ضربان قلب</span>
                    </h4>
                    <span
                      className={`text-[9.5px] font-bold px-2.5 py-0.5 rounded-full ${
                        notificationsEnabled
                          ? "bg-[#CCF7D1] text-[#1A6329]"
                          : "bg-[#FFE3C8] text-[#1F1B2E]"
                      }`}
                    >
                      {notificationsEnabled ? "فعال" : "غیرفعال"}
                    </span>
                  </div>

                  <p className="text-[11px] font-medium text-[#7A7485] mb-3 leading-relaxed">
                    با فعال بودن این بخش، هنگام دریافت «الان به یادتم» و پیام‌های عاشقانه، نوتیفیکیشن در نوار اعلانات گوشی شما همراه با لرزش طبیعی ضربان قلب پخش می‌شود.
                  </p>

                  <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-3 flex items-center justify-between gap-2.5 shadow-xs">
                    {notificationsEnabled ? (
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#6BCB77] animate-ping" />
                          <span className="text-xs font-bold text-[#1F1B2E]">اعلان‌های گوشی فعال است</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            triggerHardwareVibration(HEARTBEAT_VIBRATION_PATTERN);
                            playHeartbeatAudio();
                            triggerDeviceNotification({
                              title: "💖 تست نوتیفیکیشن و ضربان قلب طغرل",
                              body: "ویبره ضربان قلب با موفقیت تست شد!",
                              isLovePing: true
                            });
                            try {
                              await fetchFromPhpApi('testPushNotification', {}, 'POST');
                            } catch (e) {}
                          }}
                          className="px-3 py-1.5 bg-[#FFD8EC] hover:brightness-95 text-[#1F1B2E] text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1"
                        >
                          <span>💓 تست ضربان قلب</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between w-full">
                        <span className="text-[11px] text-[#7A7485] font-medium">دسترسی نوتیفیکیشن هنوز تایید نشده است.</span>
                        <button
                          type="button"
                          onClick={requestNotificationPermission}
                          className="px-3.5 py-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                        >
                          <Bell className="w-3.5 h-3.5 text-[#FFE066]" />
                          <span>فعال‌سازی نوتیفیکیشن</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Partner Cheat-Sheet Card */}
              {!cropImageSrc && (
                <div className="mt-5 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-[#1F1B2E] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#7B3FE4]" />
                      <span>تقلب‌نامه شناخت پارتنر</span>
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileModal(false);
                      setShowPartnerCheatSheetModal(true);
                    }}
                    className="w-full p-3.5 bg-white hover:bg-[#EDE4FF]/25 border border-[#1F1B2E]/10 rounded-2xl flex items-center justify-between text-right cursor-pointer transition-all group shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#EDE4FF] flex items-center justify-center text-[#7B3FE4] group-hover:scale-105 transition-transform">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#1F1B2E]">مشاهده و ویرایش تقلب‌نامه 📝</p>
                        <p className="text-[10px] text-[#7A7485] font-medium mt-0.5">
                          سایز لباس، قهوه محبوب، گل مورد علاقه و فانتزی‌های کوچک
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#7B3FE4] bg-[#EDE4FF] px-2.5 py-1 rounded-full shrink-0">
                      مشاهده
                    </span>
                  </button>
                </div>
              )}

              {/* Anniversary & Love Days Counter Card */}
              {!cropImageSrc && userProfile.coupleId && (
                <div className="mt-4 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-[#1F1B2E] flex items-center gap-1.5">
                      <Heart className="w-3.5 h-3.5 text-[#E83E8C] fill-current" />
                      <span>روزشمار عشق و سالگردها</span>
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileModal(false);
                      setShowAnniversaryModal(true);
                    }}
                    className="w-full p-3.5 bg-white hover:bg-[#FFD8EC]/25 border border-[#1F1B2E]/10 rounded-2xl flex items-center justify-between text-right cursor-pointer transition-all group shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#FFD8EC] flex items-center justify-center text-[#E83E8C] group-hover:scale-105 transition-transform">
                        <span className="text-base">💍</span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#1F1B2E]">
                          {userProfile.coupleInfo?.relationshipStartDate
                            ? `${toPersianDigits(calculateDaysBetween(userProfile.coupleInfo.relationshipStartDate))} روز عاشقی در کنار هم ❤️`
                            : "تنظیم تاریخ آشنایی و سالگردها"}
                        </p>
                        <p className="text-[10px] text-[#7A7485] font-medium mt-0.5">
                          {userProfile.coupleInfo?.relationshipStartDate
                            ? `شروع از ${toPersianDigits(formatPersianDate(userProfile.coupleInfo.relationshipStartDate))}`
                            : "ثبت تاریخ آشنایی، ازدواج و شمارش روزهای دونفره"}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#1A6329] bg-[#CCF7D1] px-2.5 py-1 rounded-full shrink-0">
                      {userProfile.coupleInfo?.relationshipStartDate ? "مشاهده" : "تنظیم"}
                    </span>
                  </button>
                </div>
              )}

              {/* Partner Management Section */}
              {!cropImageSrc && userProfile.partnerUid && (
                <div className="mt-6 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <h4 className="text-xs font-bold text-[#1F1B2E] mb-2.5">مدیریت ارتباط زوجین</h4>
                  <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="relative">
                        {renderAvatar(partnerProfile, "💖", "w-9 h-9")}
                        <span
                          className={`absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 rounded-full border border-white ${
                            isPartnerOnline ? "bg-[#6BCB77]" : "bg-[#D1CCC0]"
                          }`}
                        />
                      </div>
                      <div className="text-right">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-[#1F1B2E]">{partnerProfile?.displayName || "پارتنر"}</p>
                          <span
                            className={`inline-flex items-center text-[9px] font-bold px-2 py-0.5 rounded-full ${
                              isPartnerOnline
                                ? "bg-[#CCF7D1] text-[#1A6329]"
                                : "bg-[#FAF6F0] text-[#7A7485]"
                            }`}
                          >
                            {isPartnerOnline ? "آنلاین" : "آفلاین"}
                          </span>
                        </div>
                        <p className="text-[10px] font-medium text-[#7A7485] mt-0.5">{partnerProfile?.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleUnpairPartner}
                      className="px-3.5 py-1.5 bg-[#FFE3C8] hover:brightness-95 text-[#B45309] text-[11px] font-bold rounded-full transition-all cursor-pointer"
                    >
                      قطع اتصال
                    </button>
                  </div>
                </div>
              )}

              {/* PWA App Installation Section */}
              {!cropImageSrc && !isStandalone && (
                <div className="mt-6 pt-4 border-t border-[#1F1B2E]/10 text-right" dir="rtl">
                  <h4 className="text-xs font-bold text-[#1F1B2E] mb-2.5">نسخه وب‌اپلیکیشن (PWA)</h4>
                  <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#C9F0FF] flex items-center justify-center text-[#1F1B2E] shrink-0">
                        <Smartphone className="w-4 h-4 stroke-[2]" />
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-[#1F1B2E]">نصب اپلیکیشن روی گوشی</p>
                        <p className="text-[10px] font-medium text-[#7A7485] mt-0.5">اجرای تمام‌صفحه و دسترسی سریع بدون مرورگر</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileModal(false);
                        triggerPwaInstall();
                      }}
                      className="px-3.5 py-2 bg-[#1F1B2E] hover:bg-[#2F2A42] text-white text-[11px] font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95"
                    >
                      <Download className="w-3.5 h-3.5 text-[#87E0FF]" />
                      <span>نصب برنامه</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ADD SHELF / CUSTOM CATEGORY MODAL --- */}
      <AnimatePresence>
        {showAddShelfModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 mb-5 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#BCE9C3] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                    <Layers className="w-4 h-4 stroke-[1.9]" />
                  </div>
                  <h3 className="text-base font-black text-[#1F1B2E]">افزودن دسته‌بندی جدید</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddShelfModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              <form onSubmit={handleCreateCategory} className="space-y-4 text-right">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">عنوان دسته‌بندی جدید</label>
                  <input
                    type="text"
                    value={newShelfLabel}
                    onChange={(e) => setNewShelfLabel(e.target.value)}
                    placeholder="مثال: فیلم‌هایی که باید دید، کافه‌گردی"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/15 rounded-2xl text-sm text-[#1F1B2E] text-right font-bold focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">انتخاب نماد</label>
                  <div className="flex flex-wrap gap-2 bg-white p-3.5 rounded-[22px] border border-[#1F1B2E]/10">
                    {Object.keys(PRESET_ICONS).map((iconName) => (
                      <button
                        key={iconName}
                        type="button"
                        onClick={() => setNewShelfIcon(iconName)}
                        className={`w-9 h-9 rounded-full border transition-all cursor-pointer flex items-center justify-center ${
                          newShelfIcon === iconName
                            ? "bg-[#1F1B2E] text-white border-[#1F1B2E] shadow-sm"
                            : "bg-[#FAF6F0] hover:bg-[#F5E6D3]/60 text-[#1F1B2E] border-[#1F1B2E]/5"
                        }`}
                        title={iconName}
                      >
                        {iconName.length === 1 ? (
                          <span className="text-base">{iconName}</span>
                        ) : (
                          React.createElement(PRESET_ICONS[iconName] || Heart, { className: "w-4 h-4 stroke-[2]" })
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">انتخاب تم رنگی پاستلی</label>
                  <div className="grid grid-cols-2 gap-2">
                    {PRESET_COLORS_LIST.map((colorSet) => (
                      <button
                        key={colorSet.name}
                        type="button"
                        onClick={() => setNewShelfColor(colorSet.name)}
                        className={`px-3 py-2.5 rounded-full border border-[#1F1B2E]/10 text-xs font-bold transition-all cursor-pointer text-center ${colorSet.bg} ${colorSet.color} ${
                          newShelfColor === colorSet.name
                            ? "ring-2 ring-[#7B3FE4]/40 scale-[1.02]"
                            : "opacity-80 hover:opacity-100"
                        }`}
                      >
                        {colorSet.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white font-bold rounded-full text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99]"
                >
                  ایجاد دسته‌بندی آرزو
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ADD CUSTOM SCRAPBOOK BOARD TAB MODAL --- */}
      <AnimatePresence>
        {showAddTabModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 mb-5 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#FFE98F] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                    <Plus className="w-4 h-4 stroke-[1.9]" />
                  </div>
                  <h3 className="text-base font-black text-[#1F1B2E]">ساخت برد یادداشت جدید</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddTabModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              <form onSubmit={handleCreateTab} className="space-y-4 text-right">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">نام برد یادداشت</label>
                  <input
                    type="text"
                    value={newTabTitle}
                    onChange={(e) => setNewTabTitle(e.target.value)}
                    placeholder="مثال: حرف‌های عاشقانه، لیست خرید خونه"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/15 rounded-2xl text-sm text-[#1F1B2E] text-right font-bold focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">نماد برد</label>
                  <div className="grid grid-cols-4 gap-2.5 place-items-center bg-white p-3.5 rounded-[22px] border border-[#1F1B2E]/10">
                    {["✨", "💌", "📌", "🌸", "🏡", "🎬", "✈️", "🍯"].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setNewTabIcon(em)}
                        className={`w-11 h-11 rounded-full text-lg flex items-center justify-center transition-all cursor-pointer border ${
                          newTabIcon === em
                            ? "bg-[#FFE98F] border-[#1F1B2E]/20 ring-2 ring-[#7B3FE4]/30 scale-105"
                            : "bg-[#FAF6F0] hover:bg-[#F5E6D3]/60 border-[#1F1B2E]/5"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white font-bold rounded-full text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99]"
                >
                  ایجاد برد جدید
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ADD SCRAPBOOK NOTE MODAL --- */}
      <AnimatePresence>
        {showAddNoteModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 mb-5 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <h3 className="text-base font-black text-[#1F1B2E]">نوشتن یادداشت جدید روی برد</h3>
                <button
                  type="button"
                  onClick={() => setShowAddNoteModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              <form onSubmit={handleCreateNote} className="space-y-4 text-right">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">متن یادداشت</label>
                  <textarea
                    value={newNoteContent}
                    onChange={(e) => setNewNoteContent(e.target.value)}
                    placeholder="پیام یا یادداشت خودتان را بنویسید..."
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/15 rounded-2xl text-sm text-[#1F1B2E] text-right h-28 resize-none font-medium focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">رنگ کاغذ پاستلی</label>
                  <div className="flex items-center justify-center gap-3 bg-white p-3.5 rounded-[22px] border border-[#1F1B2E]/10">
                    {[
                      { key: "yellow", name: "زرد لیمویی", class: "bg-[#FFE98F]" },
                      { key: "pink", name: "صورتی آبنباتی", class: "bg-[#F7C7F7]" },
                      { key: "blue", name: "آبی آسمانی", class: "bg-[#B5E8FA]" },
                      { key: "violet", name: "بنفش یاسی", class: "bg-[#C8CBFA]" },
                      { key: "green", name: "سبز نعنایی", class: "bg-[#BCE9C3]" }
                    ].map((col) => (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => setNewNoteColor(col.key)}
                        className={`w-10 h-10 rounded-full border border-[#1F1B2E]/15 transition-all cursor-pointer ${col.class} ${
                          newNoteColor === col.key
                            ? "ring-2 ring-[#7B3FE4]/45 scale-110"
                            : "opacity-80 hover:opacity-100"
                        }`}
                        title={col.name}
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white font-bold rounded-full text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99]"
                >
                  سنجاق کردن به برد دونفره
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ADD SWEET MEMORY MODAL --- */}
      <AnimatePresence>
        {showAddMemoryModal && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 overflow-y-auto max-h-[88vh] text-right text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 mb-5 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                    <Camera className="w-4 h-4 stroke-[1.9]" />
                  </div>
                  <h3 className="text-base font-black text-[#1F1B2E]">ثبت خاطره شیرین جدید</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMemoryModal(false)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              <form onSubmit={handleSaveMemory} className="space-y-4">
                {/* Title */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">عنوان خاطره</label>
                  <input
                    type="text"
                    value={memoryFormTitle}
                    onChange={(e) => setMemoryFormTitle(e.target.value)}
                    placeholder="مثال: شام اولین سالگردمون، سفر شمال بارونی"
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/15 rounded-2xl text-xs sm:text-sm text-[#1F1B2E] placeholder-[#1F1B2E]/35 text-right font-bold focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    required
                  />
                </div>

                {/* Date */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">تاریخ خاطره</label>
                  <JalaliDatePicker
                    value={memoryFormDate}
                    onChange={setMemoryFormDate}
                    placeholder="انتخاب تاریخ وقوع خاطره..."
                  />
                </div>

                {/* Image Upload Area with 16:9 Cropper Integration */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#1F1B2E]/80 block">تصویر خاطره (قاب ۱۶:۹)</label>
                    <span className="text-[10px] text-[#1F1B2E] font-bold bg-[#FFE98F] border border-[#1F1B2E]/10 px-2.5 py-0.5 rounded-full">
                      اختیاری با کادربندی دقیق
                    </span>
                  </div>

                  {memoryFormImageUrl ? (
                    <div className="space-y-2">
                      <div className="relative rounded-2xl overflow-hidden border border-[#1F1B2E]/15 aspect-video bg-[#1F1B2E] group">
                        <img
                          src={memoryFormImageUrl}
                          alt="پیش‌نمایش خاطره"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-[#1F1B2E]/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMemoryCropImageSrc(memoryRawImageSrc || memoryFormImageUrl);
                            }}
                            className="px-4 py-2 bg-[#FFE98F] hover:brightness-95 border border-[#1F1B2E]/15 text-[#1F1B2E] text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5"
                          >
                            <Camera className="w-3.5 h-3.5 stroke-[1.9]" />
                            <span>تنظیم مجدد کادر</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMemoryFormImageUrl("");
                              setMemoryRawImageSrc(null);
                            }}
                            className="w-9 h-9 bg-[#FFDFC4] hover:brightness-95 border border-[#1F1B2E]/15 text-[#1F1B2E] rounded-full flex items-center justify-center transition-all cursor-pointer"
                            title="حذف تصویر"
                          >
                            <Trash2 className="w-4 h-4 stroke-[1.9]" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold px-1 text-[#1F1B2E]">
                        <span className="text-[#1F1B2E] flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5 stroke-[1.9] text-[#2E9E56]" />
                          <span>عکس متناسب با قاب ۱۶:۹ آماده شد</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMemoryCropImageSrc(memoryRawImageSrc || memoryFormImageUrl);
                          }}
                          className="text-[#7B3FE4] underline cursor-pointer font-bold"
                        >
                          تغییر برش کادر
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const file = e.dataTransfer.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = () => {
                            const dataUrl = reader.result as string;
                            setMemoryRawImageSrc(dataUrl);
                            setMemoryCropImageSrc(dataUrl);
                            setMemoryCropScale(1);
                            setMemoryCropOffset({ x: 0, y: 0 });
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      className="border border-dashed border-[#1F1B2E]/20 bg-white hover:bg-white/80 rounded-[22px] p-6 text-center transition-all cursor-pointer relative group"
                    >
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = () => {
                              const dataUrl = reader.result as string;
                              setMemoryRawImageSrc(dataUrl);
                              setMemoryCropImageSrc(dataUrl);
                              setMemoryCropScale(1);
                              setMemoryCropOffset({ x: 0, y: 0 });
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className="flex flex-col items-center gap-2 pointer-events-none">
                        <div className="w-11 h-11 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                          <Camera className="w-5 h-5 stroke-[1.9]" />
                        </div>
                        <span className="text-xs font-bold text-[#1F1B2E]">انتخاب عکس و برش در قاب ۱۶:۹ خاطرات</span>
                        <span className="text-[11px] text-[#1F1B2E]/60 font-medium">کلیک کنید یا عکس را بکشید و رها کنید</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1F1B2E]/80 block">داستان و متن خاطره</label>
                  <textarea
                    value={memoryFormContent}
                    onChange={(e) => setMemoryFormContent(e.target.value)}
                    placeholder="اینجا بنویس چه اتفاقی افتاد و چقدر بهمون خوش گذشت..."
                    rows={4}
                    className="w-full px-4 py-3 bg-white border border-[#1F1B2E]/15 rounded-2xl text-xs sm:text-sm text-[#1F1B2E] placeholder-[#1F1B2E]/35 text-right font-medium leading-relaxed resize-none focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    required
                  />
                </div>

                {/* Phase 2: Time Capsule Option */}
                <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-base">⏳</span>
                      <div>
                        <span className="text-xs font-bold text-[#1F1B2E] block">کپسول زمان (نامه به آینده)</span>
                        <span className="text-[10px] font-medium text-[#1F1B2E]/60">قفل کردن محتوای این خاطره تا تاریخی معین</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMemoryFormIsTimeCapsule(!memoryFormIsTimeCapsule)}
                      className={`w-12 h-7 rounded-full border border-[#1F1B2E]/10 transition-colors cursor-pointer relative p-0.5 ${
                        memoryFormIsTimeCapsule ? 'bg-[#BCE9C3]' : 'bg-[#EFEAE2]'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-[#1F1B2E] transition-transform ${
                          memoryFormIsTimeCapsule ? '-translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {memoryFormIsTimeCapsule && (
                    <div className="pt-2.5 border-t border-[#1F1B2E]/10 space-y-1.5">
                      <label className="text-xs font-bold text-[#1F1B2E]/80 block">تاریخ بازگشایی و گشودن کپسول</label>
                      <JalaliDatePicker
                        value={memoryFormUnlockDate}
                        onChange={setMemoryFormUnlockDate}
                        placeholder="انتخاب تاریخ بازگشایی..."
                      />
                      <span className="text-[10px] text-[#1F1B2E] font-medium block bg-[#FFE98F]/70 p-2.5 rounded-xl border border-[#1F1B2E]/10">
                        🔒 تا این تاریخ، محتوای این خاطره برای هر دو نفر شما مهروموم و قفل خواهد ماند.
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isUploadingMemoryImage}
                  className="w-full py-3.5 mt-2 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white text-xs sm:text-sm font-bold rounded-full shadow-sm transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isUploadingMemoryImage ? "در حال پردازش و ثبت..." : "ثبت و ماندگار کردن خاطره"}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MEMORY IMAGE CROPPER MODAL (16:9) --- */}
      <AnimatePresence>
        {memoryCropImageSrc && (
          <div className="fixed inset-0 bg-[#1F1B2E]/55 backdrop-blur-sm flex items-center justify-center p-4 z-[130]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-[#FAF6F0] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] flex flex-col text-right text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 border-b border-[#1F1B2E]/10 mb-4 flex items-center justify-between rounded-t-[28px]">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 text-[#1F1B2E] flex items-center justify-center">
                    <Camera className="w-4 h-4 stroke-[1.9]" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-[#1F1B2E]">
                      کادربندی تصویر خاطره (۱۶:۹)
                    </h3>
                    <p className="text-[11px] text-[#1F1B2E]/65 font-medium">
                      عکس را بکشید تا جابجا شود یا با لغزنده زیر زوم کنید
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMemoryCropImageSrc(null)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                  title="بستن"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              {/* Viewport Frame (16:9 Aspect Ratio) */}
              <div className="relative w-full aspect-video bg-[#1F1B2E] rounded-2xl overflow-hidden select-none touch-none border border-[#1F1B2E]/15">
                <div
                  ref={memoryCropViewportRef}
                  onMouseDown={handleMemoryCropMouseDown}
                  onMouseMove={handleMemoryCropMouseMove}
                  onMouseUp={handleMemoryCropMouseUp}
                  onMouseLeave={handleMemoryCropMouseUp}
                  onTouchStart={handleMemoryCropTouchStart}
                  onTouchMove={handleMemoryCropTouchMove}
                  onTouchEnd={handleMemoryCropTouchEnd}
                  className="w-full h-full relative cursor-grab active:cursor-grabbing overflow-hidden"
                >
                  <img
                    src={memoryCropImageSrc}
                    alt="Memory crop preview"
                    draggable={false}
                    className="absolute pointer-events-none select-none max-w-none"
                    style={{
                      left: "50%",
                      top: "50%",
                      width: memoryImageDimensions.width ? `${memoryImageDimensions.width}px` : "auto",
                      height: memoryImageDimensions.height ? `${memoryImageDimensions.height}px` : "auto",
                      transform: `translate(-50%, -50%) translate(${memoryCropOffset.x}px, ${memoryCropOffset.y}px) scale(${memoryCropScale})`,
                      transformOrigin: "center center",
                      transition: isDraggingMemoryCrop ? "none" : "transform 0.05s ease-out"
                    }}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      const naturalWidth = img.naturalWidth || 800;
                      const naturalHeight = img.naturalHeight || 600;
                      const imgRatio = naturalWidth / naturalHeight;

                      const rect = memoryCropViewportRef.current?.getBoundingClientRect();
                      const vw = rect?.width || 440;
                      const vh = rect?.height || (vw * 9) / 16;
                      const vpRatio = vw / vh;

                      let w = vw;
                      let h = vh;
                      if (imgRatio > vpRatio) {
                        h = vh;
                        w = vh * imgRatio;
                      } else {
                        w = vw;
                        h = vw / imgRatio;
                      }
                      setMemoryImageDimensions({ width: w, height: h });
                      setMemoryCropOffset({ x: 0, y: 0 });
                      setMemoryCropScale(1);
                    }}
                  />

                  {/* Rule-of-thirds grid overlay */}
                  <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 border border-white/30 rounded-2xl">
                    <div className="border-r border-b border-white/20" />
                    <div className="border-r border-b border-white/20" />
                    <div className="border-b border-white/20" />
                    <div className="border-r border-b border-white/20" />
                    <div className="border-r border-b border-white/20" />
                    <div className="border-b border-white/20" />
                    <div className="border-r border-b border-white/20" />
                    <div className="border-r border-b border-white/20" />
                    <div />
                  </div>

                  {/* Badge */}
                  <div className="absolute bottom-2.5 left-2.5 bg-[#FFE98F] border border-[#1F1B2E]/15 text-[10px] text-[#1F1B2E] font-bold px-2.5 py-1 rounded-full pointer-events-none flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[#1F1B2E]" />
                    <span>قاب ۱۶:۹ بدون حاشیه خالی</span>
                  </div>
                </div>
              </div>

              {/* Controls */}
              <div className="mt-4 space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-[#1F1B2E]">
                    <span>بزرگنمایی: {toPersianDigits(Math.round(memoryCropScale * 100))}٪</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMemoryCropOffset({ x: 0, y: 0 });
                        setMemoryCropScale(1);
                      }}
                      className="text-[#7B3FE4] underline text-[11px] cursor-pointer font-bold"
                    >
                      بازنشانی موقعیت و زوم
                    </button>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.02"
                    value={memoryCropScale}
                    onChange={(e) => {
                      const newScale = parseFloat(e.target.value);
                      setMemoryCropScale(newScale);
                      const rect = memoryCropViewportRef.current?.getBoundingClientRect();
                      const vw = rect?.width || 440;
                      const vh = rect?.height || (vw * 9) / 16;
                      setMemoryCropOffset((prev) =>
                        clampMemoryCropOffset(prev, newScale, memoryImageDimensions, { width: vw, height: vh })
                      );
                    }}
                    className="w-full accent-[#1F1B2E] cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setMemoryCropImageSrc(null)}
                    className="flex-1 py-3 bg-white hover:bg-[#F5E6D3]/60 text-[#1F1B2E] border border-[#1F1B2E]/15 font-bold text-xs rounded-full transition-colors cursor-pointer text-center"
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    onClick={handlePerformMemoryCrop}
                    className="flex-[2] py-3 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white font-bold text-xs rounded-full shadow-sm transition-all cursor-pointer text-center flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle className="w-4 h-4 stroke-[1.9] text-[#BCE9C3]" />
                    <span>برش و ثبت کادر خاطره</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- VIEW SWEET MEMORY DETAIL MODAL --- */}
      <AnimatePresence>
        {selectedMemory && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[120]" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 overflow-y-auto max-h-[88vh] text-right text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 mb-5 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                    <Camera className="w-4 h-4 stroke-[1.9]" />
                  </div>
                  <h3 className="text-base font-black text-[#1F1B2E]">خاطره شیرین مشترک</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMemory(null)}
                  className="w-9 h-9 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              <div className="space-y-4">
                {selectedMemory.imageUrl && (
                  <div
                    onClick={() =>
                      setLightboxImage({
                        src: selectedMemory.rawImageUrl || selectedMemory.imageUrl,
                        title: selectedMemory.title,
                        date: selectedMemory.date
                      })
                    }
                    className="rounded-[22px] overflow-hidden border border-[#1F1B2E]/10 aspect-video bg-white relative cursor-pointer group transition-all"
                    title="برای مشاهده عکس کامل و بدون برش کلیک کنید"
                  >
                    <img
                      src={selectedMemory.imageUrl}
                      alt={selectedMemory.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-[#1F1B2E]/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                      <span className="px-4 py-2 bg-[#FFE98F] border border-[#1F1B2E]/15 text-[#1F1B2E] text-xs font-bold rounded-full flex items-center gap-1.5">
                        <Maximize2 className="w-3.5 h-3.5 stroke-[1.9] text-[#1F1B2E]" />
                        <span>مشاهده عکس کامل بدون برش</span>
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 right-2.5 bg-white/95 border border-[#1F1B2E]/10 text-[#1F1B2E] px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 group-hover:opacity-0 transition-opacity pointer-events-none">
                      <Maximize2 className="w-3 h-3 stroke-[1.9]" />
                      <span>اندازه کامل</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#1F1B2E] bg-white border border-[#1F1B2E]/10 px-3 py-1.5 rounded-full">
                    {toPersianDigits(selectedMemory.date)}
                  </span>
                  <span className="font-bold text-[#1F1B2E] bg-[#F5D0FE] border border-[#1F1B2E]/10 px-3 py-1.5 rounded-full">
                    ثبت توسط {selectedMemory.createdByName}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl font-black text-[#1F1B2E] leading-snug">
                  {selectedMemory.title}
                </h2>

                <div className="bg-white p-4 sm:p-5 rounded-[22px] border border-[#1F1B2E]/10 max-h-[300px] overflow-y-auto">
                  <p className="text-[#1F1B2E] text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words font-medium">
                    {selectedMemory.content}
                  </p>
                </div>

                {/* --- MEMORY REACTIONS SECTION --- */}
                <div className="bg-white p-4 rounded-[22px] border border-[#1F1B2E]/10 space-y-3">
                  <span className="text-xs font-bold text-[#1F1B2E]/80 block">واکنش‌های عاشقانه به این خاطره</span>

                  <div className="flex flex-wrap items-center gap-2">
                    {["❤️", "😍", "🥹", "😂", "🔥", "🌸", "✨"].map((emoji) => {
                      const reactions = selectedMemory.reactions || [];
                      const count = reactions.filter((r) => r.emoji === emoji).length;
                      const userReacted = reactions.some((r) => r.emoji === emoji && r.uid === userProfile.uid);

                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleToggleMemoryReaction(selectedMemory.id, emoji)}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold border border-[#1F1B2E]/10 transition-all cursor-pointer flex items-center gap-1.5 ${
                            userReacted
                              ? "bg-[#BCE9C3] text-[#1F1B2E] ring-1 ring-[#1F1B2E]/15"
                              : "bg-[#FAF6F0] hover:bg-[#F5E6D3]/60 text-[#1F1B2E]"
                          }`}
                        >
                          <span className="text-base">{emoji}</span>
                          {count > 0 && <span>{toPersianDigits(count)}</span>}
                        </button>
                      );
                    })}
                  </div>

                  {(() => {
                    const reactions = selectedMemory.reactions || [];
                    if (reactions.length === 0) return null;
                    return (
                      <div className="text-[11px] font-bold text-[#1F1B2E] pt-1 flex flex-wrap gap-1.5">
                        {reactions.map((r, i) => (
                          <span key={i} className="bg-[#FFE98F] border border-[#1F1B2E]/10 px-2.5 py-0.5 rounded-full text-[#1F1B2E]">
                            {r.userName}: {r.emoji}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* --- MEMORY COMMENTS SECTION --- */}
                <div className="bg-white p-4 sm:p-5 rounded-[22px] border border-[#1F1B2E]/10 space-y-4">
                  <div className="flex items-center justify-between pb-2.5 border-b border-[#1F1B2E]/10">
                    <h4 className="text-xs sm:text-sm font-bold text-[#1F1B2E] flex items-center gap-1.5">
                      <MessageCircleHeart className="w-4 h-4 stroke-[1.9]" />
                      <span>گفتگوهای دونفره روی این خاطره</span>
                      <span className="text-xs font-bold text-[#1F1B2E]/60">
                        ({toPersianDigits((selectedMemory.comments || []).length)})
                      </span>
                    </h4>
                  </div>

                  {/* Comments List */}
                  <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                    {(selectedMemory.comments || []).length === 0 ? (
                      <div className="text-center py-5 text-[#1F1B2E]/60 text-xs font-medium bg-[#FAF6F0]/60 rounded-2xl border border-dashed border-[#1F1B2E]/15">
                        هنوز نظری ثبت نشده است. اولین یادداشت را برای این خاطره بنویسید.
                      </div>
                    ) : (
                      (selectedMemory.comments || []).map((comm) => (
                        <div
                          key={comm.id}
                          className="bg-[#FAF6F0] p-3.5 rounded-2xl border border-[#1F1B2E]/10 flex items-start justify-between gap-2 text-right"
                        >
                          <div className="flex items-start gap-2.5 flex-1">
                            <div className="w-8 h-8 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 text-[#1F1B2E] font-bold text-xs flex items-center justify-center shrink-0">
                              {comm.userName ? comm.userName.charAt(0) : "💕"}
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-0.5">
                                <span className="text-xs font-bold text-[#1F1B2E]">{comm.userName}</span>
                                {comm.createdAt && (
                                  <span className="text-[10px] text-[#1F1B2E]/55 font-medium">
                                    {toPersianDigits(formatPersianDate(comm.createdAt.slice(0, 10)))}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#1F1B2E] leading-relaxed font-medium whitespace-pre-wrap break-words">
                                {comm.text}
                              </p>
                            </div>
                          </div>

                          {comm.uid === userProfile.uid && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMemoryComment(selectedMemory.id, comm.id)}
                              className="w-7 h-7 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#FFDFC4] text-[#1F1B2E] flex items-center justify-center transition-colors cursor-pointer"
                              title="حذف نظر من"
                            >
                              <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Add Comment Input Form */}
                  <div className="flex items-center gap-2 pt-2 border-t border-[#1F1B2E]/10">
                    <input
                      type="text"
                      value={memoryCommentText}
                      onChange={(e) => setMemoryCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleAddMemoryComment(selectedMemory.id);
                        }
                      }}
                      placeholder="نظر یا حرف دلت درباره این خاطره..."
                      className="flex-1 px-4 py-2.5 bg-[#FAF6F0]/70 focus:bg-white rounded-full text-xs font-bold border border-[#1F1B2E]/15 text-[#1F1B2E] placeholder-[#1F1B2E]/35 focus:outline-none focus:border-[#7B3FE4]/50 transition-colors"
                    />
                    <button
                      type="button"
                      disabled={isSubmittingComment || !memoryCommentText.trim()}
                      onClick={() => handleAddMemoryComment(selectedMemory.id)}
                      className="px-4 py-2.5 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 disabled:opacity-40 text-white rounded-full text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5 stroke-[2]" />
                      <span>{isSubmittingComment ? "ثبت..." : "ارسال"}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center gap-2 mt-6 pt-4 border-t border-[#1F1B2E]/10">
                <button
                  onClick={() => handleDeleteMemory(selectedMemory.id)}
                  className="px-4 py-2.5 text-xs font-bold text-[#1F1B2E] bg-[#FFDFC4] hover:brightness-95 border border-[#1F1B2E]/10 rounded-full transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5 stroke-[2]" />
                  <span>حذف خاطره</span>
                </button>
                <button
                  onClick={() => setSelectedMemory(null)}
                  className="px-6 py-2.5 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white text-xs sm:text-sm font-bold rounded-full shadow-sm transition-all cursor-pointer"
                >
                  بستن
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- FULLSCREEN UNCROPPED LIGHTBOX MODAL --- */}
      <AnimatePresence>
        {lightboxImage && (
          <div
            className="fixed inset-0 bg-[#1F1B2E]/92 backdrop-blur-md flex flex-col items-center justify-between p-3 sm:p-5 z-[140]"
            dir="rtl"
            onClick={() => setLightboxImage(null)}
          >
            {/* Top Navigation Bar */}
            <div
              className="w-full max-w-5xl flex items-center justify-between text-white py-2 px-1 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 truncate ml-3">
                <span className="font-bold text-sm sm:text-base text-white truncate">
                  {lightboxImage.title}
                </span>
                {lightboxImage.date && (
                  <span className="text-[11px] font-bold text-[#1F1B2E] bg-[#FFE98F] border border-[#1F1B2E]/15 px-2.5 py-0.5 rounded-full shrink-0">
                    {toPersianDigits(lightboxImage.date)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxImage.src}
                  download={`memory-${Date.now()}.jpg`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-10 h-10 rounded-full bg-[#BCE9C3] border border-[#1F1B2E]/15 text-[#1F1B2E] flex items-center justify-center transition-all cursor-pointer"
                  title="دانلود تصویر"
                >
                  <Download className="w-4 h-4 stroke-[1.9]" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="w-10 h-10 rounded-full bg-white border border-[#1F1B2E]/15 hover:bg-[#F5E6D3] text-[#1F1B2E] flex items-center justify-center transition-colors cursor-pointer"
                  title="بستن (Esc)"
                >
                  <X className="w-5 h-5 stroke-[1.9]" />
                </button>
              </div>
            </div>

            {/* Main Image Container */}
            <div
              className="flex-1 w-full max-w-5xl flex items-center justify-center p-1 sm:p-3 relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <motion.img
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                src={lightboxImage.src}
                alt={lightboxImage.title}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[80vh] object-contain rounded-2xl border border-white/15 shadow-2xl select-none"
              />
            </div>

            {/* Bottom Caption Hint */}
            <div
              className="w-full text-center text-[11px] text-white/80 font-medium py-1.5 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <span>نمایش عکس کامل و بدون برش خاطره • برای بستن در هر نقطه کلیک کنید یا کلید Esc را بزنید</span>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* --- CUSTOM CONFIRM MODAL --- */}
      <AnimatePresence>
        {customConfirm?.isOpen && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[130] text-right" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 pb-3 mb-4 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <h3 className="text-base font-black text-[#1F1B2E]">تایید عملیات</h3>
                <button
                  type="button"
                  onClick={() => setCustomConfirm(null)}
                  className="w-8 h-8 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>
              <p className="text-[#1F1B2E] text-sm leading-relaxed mb-5 font-medium bg-white p-4 rounded-2xl border border-[#1F1B2E]/10">
                {customConfirm.message}
              </p>
              <div className="flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => setCustomConfirm(null)}
                  className="px-5 py-2.5 bg-white hover:bg-[#F5E6D3]/60 text-[#1F1B2E] border border-[#1F1B2E]/15 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={customConfirm.onConfirm}
                  className="px-5 py-2.5 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white rounded-full text-xs font-bold shadow-sm transition-all cursor-pointer"
                >
                  تایید و ادامه
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- CUSTOM ALERT MODAL --- */}
      <AnimatePresence>
        {customAlert?.isOpen && (
          <div className="fixed inset-0 bg-[#1F1B2E]/45 backdrop-blur-sm flex items-center justify-center p-4 z-[130] text-right" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-5 pt-0 sm:px-6 sm:pb-6 sm:pt-0 text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-5 pb-3 mb-4 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <h3 className="text-base font-black text-[#1F1B2E]">پیام طغرل</h3>
                <button
                  type="button"
                  onClick={() => setCustomAlert(null)}
                  className="w-8 h-8 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>
              <p className="text-[#1F1B2E] text-sm leading-relaxed mb-5 font-medium bg-white p-4 rounded-2xl border border-[#1F1B2E]/10">
                {customAlert.message}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setCustomAlert(null)}
                  className="px-6 py-2.5 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white rounded-full text-xs font-bold shadow-sm transition-all cursor-pointer"
                >
                  متوجه شدم
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ROMANTIC HEARTBEAT LOVE PING ALERT MODAL --- */}
      <AnimatePresence>
        {activeLovePingAlert && (
          <div
            className="fixed inset-0 bg-[#1F1B2E]/50 backdrop-blur-sm flex items-center justify-center p-4 z-[130] text-center"
            dir="rtl"
            onClick={() => {
              handleDismissAlert(activeLovePingAlert.id);
              setActiveLovePingAlert(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 16 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#FAF6F0] border border-[#1F1B2E]/10 shadow-[0_24px_60px_-28px_rgba(31,27,46,0.35)] rounded-[28px] w-full max-w-[410px] max-h-[88vh] overflow-y-auto px-5 pb-6 pt-0 sm:px-6 sm:pb-7 sm:pt-0 relative text-center text-[#1F1B2E]"
            >
              <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 pt-4 pb-3 mb-4 border-b border-[#1F1B2E]/10 flex items-center justify-between rounded-t-[28px]">
                <span className="text-[11px] font-bold text-[#1F1B2E] bg-[#FFE98F] px-3 py-1 rounded-full border border-[#1F1B2E]/10 inline-block">
                  💓 پالس تپش قلب و یادآوری آنی
                </span>
                <button
                  type="button"
                  onClick={() => {
                    handleDismissAlert(activeLovePingAlert.id);
                    setActiveLovePingAlert(null);
                  }}
                  className="w-8 h-8 rounded-full bg-white border border-[#1F1B2E]/10 hover:bg-[#F5E6D3] flex items-center justify-center text-[#1F1B2E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[1.9]" />
                </button>
              </div>

              {/* Beating Heart Icon with Pulsing Halo */}
              <div className="relative w-24 h-24 mx-auto mb-3 flex items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-[#FFDFC4]/45 animate-ping" />
                <div className="relative z-10 w-16 h-16 rounded-full bg-[#F5D0FE] border border-[#1F1B2E]/10 flex items-center justify-center text-[#1F1B2E]">
                  <Heart className="w-8 h-8 fill-current animate-pulse text-[#E05263] stroke-[#1F1B2E] stroke-[1.5]" />
                </div>
              </div>

              <h3 className="text-base sm:text-lg font-black text-[#1F1B2E] mb-2 leading-relaxed">
                {activeLovePingAlert.senderName || "پارتنرت"} همین الان به یادته!
              </h3>

              <div className="bg-white border border-[#1F1B2E]/10 rounded-2xl p-4 mb-5 text-center">
                <p className="text-xs sm:text-sm font-bold text-[#1F1B2E] leading-relaxed whitespace-pre-line">
                  «{activeLovePingAlert.message}»
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const id = activeLovePingAlert.id;
                    handleDismissAlert(id);
                    setActiveLovePingAlert(null);
                    handleSendLovePing("منم همین الان داشتم بهت فکر می‌کردم عزیزدلم! 💕");
                  }}
                  className="w-full py-3.5 bg-[#1F1B2E] hover:bg-[#1F1B2E]/90 text-white rounded-full text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  <Heart className="w-4 h-4 text-[#F5D0FE] fill-current" />
                  <span>منم همین الان به یادتم! 🥰</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleDismissAlert(activeLovePingAlert.id);
                    setActiveLovePingAlert(null);
                  }}
                  className="w-full py-2.5 bg-white hover:bg-[#F5E6D3]/60 text-[#1F1B2E] border border-[#1F1B2E]/15 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  متوجه شدم و بستن
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- PHASE 1: EMOTIONAL STATUS BOTTOM SHEET --- */}
      <EmotionalStatusSheet
        isOpen={showEmotionalStatusSheet}
        onClose={() => setShowEmotionalStatusSheet(false)}
        currentBattery={myBatteryLevel}
        currentStatus={myNeedStatus}
        onSave={handleSaveEmotionalStatus}
      />

      {/* --- PHASE 1: DATE ROULETTE MODAL --- */}
      <DateRouletteModal
        isOpen={showDateRoulette}
        onClose={() => setShowDateRoulette(false)}
        items={items.filter(i => !i.isCompleted)}
        onSelectWish={(wish) => {
          setActiveTab("wishlist");
        }}
      />

      {/* --- PHASE 2: DAILY INTIMACY ROUTINE MODAL --- */}
      <DailyQuestionModal
        isOpen={showDailyQuestionModal}
        onClose={() => setShowDailyQuestionModal(false)}
        userProfile={userProfile}
        partnerProfile={partnerProfile}
        onAnswerSubmitted={() => setDailyQuestionRefreshTrigger((prev) => prev + 1)}
      />

      {/* --- PHASE 2: PARTNER CHEAT-SHEET MODAL --- */}
      <PartnerCheatSheetModal
        isOpen={showPartnerCheatSheetModal}
        onClose={() => setShowPartnerCheatSheetModal(false)}
        userProfile={userProfile}
        partnerProfile={partnerProfile}
        onCheatSheetUpdated={(updated) => {
          if (onUpdateUserProfile) {
            onUpdateUserProfile({ ...userProfile, cheatSheet: updated });
          }
        }}
        onSendPoke={(msg) => handleSendPoke(msg)}
      />

      {/* --- PHASE 2: WHITE FLAG (PEACE SIGNAL) SENDER MODAL --- */}
      <WhiteFlagModal
        isOpen={showWhiteFlagModal}
        onClose={() => setShowWhiteFlagModal(false)}
        partnerName={partnerProfile?.displayName || "پارتنرت"}
        onSuccess={() => {
          triggerAlert(`پرچم سفید و پیام آشتی با موفقیت برای ${partnerProfile?.displayName || "پارتنرت"} ارسال شد 🕊️🤍`);
        }}
      />

      {/* --- PHASE 2: WHITE FLAG RECEIVED ALERT MODAL --- */}
      <WhiteFlagReceivedModal
        poke={activeWhiteFlagAlert}
        onClose={() => {
          if (activeWhiteFlagAlert) {
            handleDismissAlert(activeWhiteFlagAlert.id);
            setActiveWhiteFlagAlert(null);
          }
        }}
        onAccepted={() => {
          triggerAlert(`آتش‌بس و آشتی با موفقیت پذیرفته شد! 🫂💖`);
        }}
      />

      {/* --- PHASE 3: ANNIVERSARY & LOVE DAYS MODAL --- */}
      <AnniversaryModal
        isOpen={showAnniversaryModal}
        onClose={() => setShowAnniversaryModal(false)}
        relationshipStartDate={userProfile.coupleInfo?.relationshipStartDate}
        marriageDate={userProfile.coupleInfo?.marriageDate}
        onSaved={(relDate, marrDate) => {
          if (onUpdateUserProfile) {
            onUpdateUserProfile({
              ...userProfile,
              coupleInfo: {
                id: userProfile.coupleId || "",
                relationshipStartDate: relDate,
                marriageDate: marrDate,
                createdAt: userProfile.coupleInfo?.createdAt
              }
            });
          }
          triggerAlert("تاریخ‌های سالگرد با موفقیت ذخیره شدند! 💍✨");
        }}
      />

      {/* --- PARTNER HUB BOTTOM SHEET (ALL RELATIONSHIP ACTIONS IN ONE CALM PLACE) --- */}
      <PartnerHubSheet
        isOpen={showPartnerHub}
        onClose={() => setShowPartnerHub(false)}
        partnerProfile={partnerProfile}
        isPartnerOnline={isPartnerOnline}
        daysTogether={daysTogether}
        renderAvatar={renderAvatar}
        onSendLovePing={() => handleSendLovePing()}
        onOpenWhiteFlag={() => setShowWhiteFlagModal(true)}
        onOpenCheatSheet={() => setShowPartnerCheatSheetModal(true)}
        onOpenAnniversary={() => setShowAnniversaryModal(true)}
        onOpenDailyQuestion={() => setShowDailyQuestionModal(true)}
        onOpenDateRoulette={() => setShowDateRoulette(true)}
        onOpenChat={() => setShowCoupleMessenger(true)}
      />

      <CoupleMessenger
        isOpen={showCoupleMessenger}
        onClose={() => setShowCoupleMessenger(false)}
        userProfile={userProfile}
        partnerProfile={partnerProfile}
        isPartnerOnline={isPartnerOnline}
        renderAvatar={renderAvatar}
        onOpenPairingModal={onOpenPairingModal}
        onUnreadChanged={(cnt) =>
          setChatUnreadSummary((prev) =>
            prev.unreadCount === cnt ? prev : { ...prev, unreadCount: cnt }
          )
        }
      />

      <ArtworkStudioModal
        isOpen={showArtworkStudio}
        onClose={() => setShowArtworkStudio(false)}
      />

      {/* ===== Mobile-First FAB (hide on home, finance, and period tabs) ===== */}
      {activeTab !== "home" && activeTab !== "finance" && activeTab !== "period" && (
        <div className="fixed bottom-[calc(82px+env(safe-area-inset-bottom))] inset-x-0 mx-auto max-w-[430px] px-4 z-40 pointer-events-none flex justify-end">
          <motion.button
            type="button"
            onClick={handleFabClick}
            whileTap={{ scale: 0.92 }}
            className="pointer-events-auto w-[54px] h-[54px] rounded-full bg-[#1F1B2E] text-white flex items-center justify-center shadow-[0_12px_28px_-8px_rgba(31,27,46,0.45)] cursor-pointer transition-transform hover:scale-105"
            title={fabLabel}
            aria-label={fabLabel}
          >
            <Plus className="w-6 h-6 stroke-[2.2]" />
          </motion.button>
        </div>
      )}

      {/* ===== Always-Visible Mobile-First Bottom Tab Bar (max-w-[430px]) ===== */}
      <nav
        className="fixed bottom-0 inset-x-0 mx-auto max-w-[430px] z-40 bg-[#FAF6F0]/95 backdrop-blur-md border-t border-[#1F1B2E]/8 pb-[env(safe-area-inset-bottom)]"
        dir="rtl"
        aria-label="ناوبری اصلی"
      >
        <div className="h-[68px] grid grid-cols-5 px-2">
          {NAV_ITEMS.map(({ id, label, Icon, isActive }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === "chat") {
                  setShowCoupleMessenger(true);
                  return;
                }
                setShowCoupleMessenger(false);
                setActiveTab(id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              aria-label={label}
              aria-current={isActive ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <span
                className={`relative px-3.5 py-1 rounded-full transition-colors ${
                  isActive ? "bg-[#EDE4FF] text-[#7B3FE4]" : "text-[#7A7485] group-hover:text-[#1F1B2E]"
                }`}
              >
                <Icon
                  className={`w-[22px] h-[22px] ${isActive ? "stroke-[2.2]" : "stroke-[1.7]"}`}
                  fill={isActive && id === "wishlist" ? "currentColor" : "none"}
                />
                {id === "chat" && chatUnreadSummary.unreadCount > 0 && (
                  <span className="absolute -top-1 left-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF6E5B] text-white text-[9.5px] font-black flex items-center justify-center ring-2 ring-[#FAF6F0]">
                    {toPersianDigits(chatUnreadSummary.unreadCount > 9 ? "۹+" : chatUnreadSummary.unreadCount)}
                  </span>
                )}
                {id === "chat" && chatUnreadSummary.unreadCount === 0 && chatUnreadSummary.partnerTyping && (
                  <span className="absolute top-0 left-1 w-2.5 h-2.5 rounded-full bg-[#7B3FE4] animate-ping" />
                )}
              </span>
              <span className={`text-[10.5px] leading-none ${isActive ? "font-black text-[#1F1B2E]" : "font-semibold text-[#7A7485]"}`}>
                {label}
              </span>
            </button>
          ))}
        </div>
      </nav>
      </div>
    </div>
  );
}
