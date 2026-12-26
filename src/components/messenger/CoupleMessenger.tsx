import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Key,
  Link2,
  MessageCircleHeart,
  Pin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import {
  CoupleChatMessage,
  CoupleChatRoom,
  CoupleFontSize,
  CoupleWallpaperStyle,
  UserProfile
} from "../../types";
import { fetchFromPhpApi } from "../../apiClient";
import {
  formatChatJalaliDivider,
  mergeIncrementalMessages,
  searchCoupleMessages,
  toggleOptimisticReaction
} from "../../utils/coupleMessengerLogic";
import { toPersianDigits } from "../../utils/jalali";
import { ToghroolArtwork } from "../ToghroolMascot";
import { CoupleMessageBubble } from "./CoupleMessageBubble";
import { CoupleChatComposer } from "./CoupleChatComposer";

interface CoupleMessengerProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  partnerProfile: UserProfile | null;
  isPartnerOnline: boolean;
  renderAvatar: (
    profile: UserProfile | null,
    fallback: string,
    sizeClass: string,
    ringClass?: string
  ) => React.ReactNode;
  onOpenPairingModal?: () => void;
  onUnreadChanged?: (count: number) => void;
}

const WALLPAPER_STYLES: Record<
  CoupleWallpaperStyle,
  { label: string; bgHex: string; dotHex: string }
> = {
  cream: { label: "کرم طغرل", bgHex: "#FAF6F0", dotHex: "rgba(123,63,228,0.06)" },
  lavender: { label: "یاسی لطیف", bgHex: "#F5F0FF", dotHex: "rgba(123,63,228,0.09)" },
  blush: { label: "رز پاستلی", bgHex: "#FFF3F8", dotHex: "rgba(148,34,88,0.08)" },
  mint: { label: "نعنایی آرام", bgHex: "#F2FBF5", dotHex: "rgba(26,99,41,0.08)" }
};

const ICEBREAKER_CHIPS = [
  "سلام عشقم! روزت چطور پیش میره؟ 💜",
  "امشب یه قهوه یا چای دونفره بزنیم؟ ☕",
  "فقط اومدم بگم خیلی دوستت دارم 🥰"
];

export const CoupleMessenger: React.FC<CoupleMessengerProps> = ({
  isOpen,
  onClose,
  userProfile,
  partnerProfile,
  isPartnerOnline,
  renderAvatar,
  onOpenPairingModal,
  onUnreadChanged
}) => {
  const coupleKey = userProfile.coupleId || userProfile.uid;
  const partnerName = partnerProfile?.displayName || "پارتنر";
  const hasPairedPartner = Boolean(userProfile.partnerUid || partnerProfile?.uid);

  const [room, setRoom] = useState<CoupleChatRoom>("couple");
  const [wallpaper, setWallpaper] = useState<CoupleWallpaperStyle>(() => {
    try {
      const v = localStorage.getItem("toghrool_chat_wallpaper") as CoupleWallpaperStyle;
      if (v && WALLPAPER_STYLES[v]) return v;
    } catch {}
    return "cream";
  });
  const [fontSize, setFontSize] = useState<CoupleFontSize>(() => {
    try {
      const f = localStorage.getItem("toghrool_chat_fontsize") as CoupleFontSize;
      if (f === "sm" || f === "md" || f === "lg") return f;
    } catch {}
    return "md";
  });

  const [messagesByRoom, setMessagesByRoom] = useState<
    Record<CoupleChatRoom, CoupleChatMessage[]>
  >(() => {
    const loadCached = (r: CoupleChatRoom): CoupleChatMessage[] => {
      try {
        const raw = localStorage.getItem(`toghrool_chat_msgs_${coupleKey}_${r}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    };
    return {
      couple: loadCached("couple"),
      saved: loadCached("saved")
    };
  });

  const [pinnedByRoom, setPinnedByRoom] = useState<Record<CoupleChatRoom, string | null>>({
    couple: null,
    saved: null
  });
  const [draftByRoom, setDraftByRoom] = useState<Record<CoupleChatRoom, string>>({
    couple: "",
    saved: ""
  });

  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnlineLive, setPartnerOnlineLive] = useState(isPartnerOnline);
  const [partnerBatteryLive, setPartnerBatteryLive] = useState<number | null>(
    partnerProfile?.batteryLevel ?? null
  );
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [replyingTo, setReplyingTo] = useState<CoupleChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<CoupleChatMessage | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"media" | "links" | "settings">("settings");
  const [confirmClear, setConfirmClear] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption: string } | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const maxUpdatedRef = useRef<Record<CoupleChatRoom, number>>({ couple: 0, saved: 0 });
  const lastTypingSentAtRef = useRef<number>(0);
  const typingIdleTimerRef = useRef<number | null>(null);
  const onUnreadChangedRef = useRef(onUnreadChanged);
  const lastReportedUnreadRef = useRef<number | null>(null);

  useEffect(() => {
    onUnreadChangedRef.current = onUnreadChanged;
  }, [onUnreadChanged]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const persistRoomCache = useCallback(
    (targetRoom: CoupleChatRoom, list: CoupleChatMessage[]) => {
      try {
        localStorage.setItem(
          `toghrool_chat_msgs_${coupleKey}_${targetRoom}`,
          JSON.stringify(list.slice(-120))
        );
      } catch {}
    },
    [coupleKey]
  );

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    listEndRef.current?.scrollIntoView({ behavior });
  }, []);

  const isNearBottom = useCallback((): boolean => {
    const el = listContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 240;
  }, []);

  // Fetch initial room messages + start 3.5s incremental delta sync when open
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const fetchRoom = async (isInitial: boolean) => {
      if (isInitial) setLoadingInitial(true);
      const sinceMs = isInitial ? 0 : maxUpdatedRef.current[room];
      try {
        const res = await fetchFromPhpApi("getChatMessages", {
          room,
          sinceUpdatedMs: sinceMs,
          markRead: room === "couple"
        });
        if (cancelled || !res || res.status !== "success") return;

        const incoming: CoupleChatMessage[] = Array.isArray(res.messages) ? res.messages : [];
        const wasNearBottom = isNearBottom();

        setMessagesByRoom((prev) => {
          const base = isInitial ? [] : prev[room];
          const nextList = isInitial
            ? incoming.filter((m) => !m.isDeleted)
            : incoming.length > 0
            ? mergeIncrementalMessages(base, incoming)
            : base;

          let maxTs = maxUpdatedRef.current[room];
          for (const m of incoming) {
            if (m.updatedAtMs > maxTs) maxTs = m.updatedAtMs;
          }
          maxUpdatedRef.current[room] = maxTs;

          if (isInitial || incoming.length > 0) {
            persistRoomCache(room, nextList);
          }
          return isInitial || incoming.length > 0 ? { ...prev, [room]: nextList } : prev;
        });

        setPinnedByRoom((prev) => ({
          ...prev,
          [room]: res.pinnedMessageId || null
        }));

        if (room === "couple") {
          setPartnerTyping(Boolean(res.partnerTyping));
          if (typeof res.partnerOnline === "boolean") {
            setPartnerOnlineLive(res.partnerOnline);
          }
          if (typeof res.partnerBattery === "number") {
            setPartnerBatteryLive(res.partnerBattery);
          }
        }
        if (typeof res.unreadCount === "number" && res.unreadCount !== lastReportedUnreadRef.current) {
          lastReportedUnreadRef.current = res.unreadCount;
          onUnreadChangedRef.current?.(res.unreadCount);
        }

        if (isInitial) {
          window.setTimeout(() => scrollToBottom("auto"), 30);
        } else if (
          incoming.some((m) => !m.isDeleted && m.senderUid !== userProfile.uid) &&
          wasNearBottom
        ) {
          window.setTimeout(() => scrollToBottom("smooth"), 50);
        }
      } finally {
        if (!cancelled && isInitial) setLoadingInitial(false);
      }
    };

    maxUpdatedRef.current[room] = 0;
    void fetchRoom(true);

    const interval = window.setInterval(() => {
      void fetchRoom(false);
    }, 3500);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isOpen, room, userProfile.uid, isNearBottom, persistRoomCache, scrollToBottom]);

  // Clear typing status when closing messenger
  useEffect(() => {
    if (!isOpen && lastTypingSentAtRef.current > 0) {
      lastTypingSentAtRef.current = 0;
      void fetchFromPhpApi("setChatTyping", { isTyping: false });
    }
  }, [isOpen]);

  const activeMessages = messagesByRoom[room] || [];
  const activePinnedId = pinnedByRoom[room];
  const pinnedMessage = useMemo(
    () => (activePinnedId ? activeMessages.find((m) => m.id === activePinnedId) : undefined),
    [activeMessages, activePinnedId]
  );

  const searchMatches = useMemo(
    () => searchCoupleMessages(activeMessages, searchQuery),
    [activeMessages, searchQuery]
  );

  const messagesWithDividers = useMemo(() => {
    const out: Array<
      | { type: "divider"; label: string; key: string }
      | { type: "msg"; msg: CoupleChatMessage }
    > = [];
    let lastLabel = "";
    for (const msg of activeMessages) {
      const lbl = formatChatJalaliDivider(msg.createdAtMs);
      if (lbl !== lastLabel) {
        out.push({ type: "divider", label: lbl, key: `div-${lbl}-${msg.id}` });
        lastLabel = lbl;
      }
      out.push({ type: "msg", msg });
    }
    return out;
  }, [activeMessages]);

  const jumpToMessage = useCallback((messageId: string) => {
    const el = document.getElementById(`cmsg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedId(messageId);
      window.setTimeout(() => {
        setHighlightedId((curr) => (curr === messageId ? null : curr));
      }, 1800);
    }
  }, []);

  const handleStepSearch = (dir: "next" | "prev") => {
    if (searchMatches.length === 0) return;
    const nextIdx =
      dir === "next"
        ? (activeSearchIdx + 1) % searchMatches.length
        : (activeSearchIdx - 1 + searchMatches.length) % searchMatches.length;
    setActiveSearchIdx(nextIdx);
    jumpToMessage(searchMatches[nextIdx]);
  };

  const handleDraftChange = (val: string) => {
    setDraftByRoom((prev) => ({ ...prev, [room]: val }));
    if (room === "couple" && hasPairedPartner && !editingMessage) {
      const now = Date.now();
      if (val.trim().length > 0 && now - lastTypingSentAtRef.current > 2800) {
        lastTypingSentAtRef.current = now;
        void fetchFromPhpApi("setChatTyping", { isTyping: true });
      }
      if (typingIdleTimerRef.current) {
        window.clearTimeout(typingIdleTimerRef.current);
      }
      typingIdleTimerRef.current = window.setTimeout(() => {
        lastTypingSentAtRef.current = 0;
        void fetchFromPhpApi("setChatTyping", { isTyping: false });
      }, 4200);
    }
  };

  const dispatchNewMessage = async (payload: {
    kind: "text" | "image" | "voice" | "sticker";
    text: string;
    mediaUrl?: string | null;
    voiceDuration?: number | null;
    stickerId?: string | null;
  }) => {
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowMs = Date.now();
    const replySnapshot = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderUid === userProfile.uid ? "شما" : replyingTo.senderName,
          text:
            replyingTo.text ||
            (replyingTo.kind === "image"
              ? "📷 تصویر"
              : replyingTo.kind === "voice"
              ? "🎤 پیام صوتی"
              : "✨ استیکر")
        }
      : null;

    const optimistic: CoupleChatMessage = {
      id: tempId,
      coupleId: coupleKey,
      room,
      senderUid: userProfile.uid,
      senderName: userProfile.displayName,
      kind: payload.kind,
      text: payload.text,
      mediaUrl: payload.mediaUrl || null,
      voiceDuration: payload.voiceDuration || null,
      stickerId: payload.stickerId || null,
      replyTo: replySnapshot,
      reactions: [],
      isEdited: false,
      readByPartner: room === "saved",
      status: "sending",
      createdAtMs: nowMs,
      updatedAtMs: nowMs
    };

    setReplyingTo(null);
    setDraftByRoom((prev) => ({ ...prev, [room]: "" }));
    setMessagesByRoom((prev) => ({
      ...prev,
      [room]: [...(prev[room] || []), optimistic]
    }));
    window.setTimeout(() => scrollToBottom("smooth"), 35);

    const res = await fetchFromPhpApi("sendChatMessage", {
      message: {
        room,
        kind: payload.kind,
        text: payload.text,
        mediaUrl: payload.mediaUrl || null,
        voiceDuration: payload.voiceDuration || null,
        stickerId: payload.stickerId || null,
        replyTo: replySnapshot
      }
    });

    if (res && res.status === "success" && res.message) {
      const savedMsg: CoupleChatMessage = res.message;
      if (savedMsg.updatedAtMs > maxUpdatedRef.current[room]) {
        maxUpdatedRef.current[room] = savedMsg.updatedAtMs;
      }
      setMessagesByRoom((prev) => {
        const merged = mergeIncrementalMessages(prev[room] || [], [savedMsg], tempId);
        persistRoomCache(room, merged);
        return { ...prev, [room]: merged };
      });
    } else {
      // Remove failed optimistic row and restore draft if text
      setMessagesByRoom((prev) => ({
        ...prev,
        [room]: (prev[room] || []).filter((m) => m.id !== tempId)
      }));
      if (payload.kind === "text") {
        setDraftByRoom((prev) => ({ ...prev, [room]: payload.text }));
      }
      showToast(res?.message || "ارسال پیام انجام نشد. اتصال اینترنت را بررسی کنید.");
    }
  };

  const handleSendText = async (text: string) => {
    if (editingMessage) {
      const targetId = editingMessage.id;
      setEditingMessage(null);
      setDraftByRoom((prev) => ({ ...prev, [room]: "" }));
      setMessagesByRoom((prev) => ({
        ...prev,
        [room]: (prev[room] || []).map((m) =>
          m.id === targetId ? { ...m, text, isEdited: true } : m
        )
      }));

      const res = await fetchFromPhpApi("editChatMessage", {
        id: targetId,
        room,
        text
      });
      if (res && res.status === "success" && res.message) {
        setMessagesByRoom((prev) => {
          const merged = mergeIncrementalMessages(prev[room] || [], [res.message]);
          persistRoomCache(room, merged);
          return { ...prev, [room]: merged };
        });
        showToast("پیام ویرایش شد ✨");
      } else {
        showToast(res?.message || "ویرایش پیام انجام نشد.");
      }
      return;
    }

    await dispatchNewMessage({ kind: "text", text });
  };

  const handleReactMessage = async (msgId: string, emoji: string) => {
    setMessagesByRoom((prev) => ({
      ...prev,
      [room]: (prev[room] || []).map((m) =>
        m.id === msgId
          ? { ...m, reactions: toggleOptimisticReaction(m.reactions, emoji) }
          : m
      )
    }));

    const res = await fetchFromPhpApi("toggleChatReaction", {
      id: msgId,
      room,
      emoji
    });
    if (res && res.status === "success" && res.message) {
      if (res.message.updatedAtMs > maxUpdatedRef.current[room]) {
        maxUpdatedRef.current[room] = res.message.updatedAtMs;
      }
      setMessagesByRoom((prev) => {
        const merged = mergeIncrementalMessages(prev[room] || [], [res.message]);
        persistRoomCache(room, merged);
        return { ...prev, [room]: merged };
      });
    }
  };

  const handlePinMessage = async (msg: CoupleChatMessage) => {
    const nextPin = activePinnedId === msg.id ? "" : msg.id;
    setPinnedByRoom((prev) => ({ ...prev, [room]: nextPin || null }));
    const res = await fetchFromPhpApi("pinChatMessage", {
      room,
      messageId: nextPin
    });
    if (res && res.status === "success") {
      showToast(nextPin ? "پیام در بالای گفتگو سنجاق شد 📌" : "سنجاق پیام برداشته شد");
    }
  };

  const handleDeleteMessage = async (msg: CoupleChatMessage) => {
    setMessagesByRoom((prev) => {
      const filtered = (prev[room] || []).filter((m) => m.id !== msg.id);
      persistRoomCache(room, filtered);
      return { ...prev, [room]: filtered };
    });
    if (activePinnedId === msg.id) {
      setPinnedByRoom((prev) => ({ ...prev, [room]: null }));
    }

    const res = await fetchFromPhpApi("deleteChatMessage", {
      id: msg.id,
      room
    });
    if (res && res.status === "success") {
      showToast("پیام حذف شد");
    } else {
      showToast(res?.message || "حذف پیام انجام نشد.");
    }
  };

  const handleSaveToCloudNotes = async (msg: CoupleChatMessage) => {
    const res = await fetchFromPhpApi("sendChatMessage", {
      message: {
        room: "saved",
        kind: msg.kind,
        text: msg.text,
        mediaUrl: msg.mediaUrl || null,
        voiceDuration: msg.voiceDuration || null,
        stickerId: msg.stickerId || null,
        forwardedFrom: msg.senderName
      }
    });
    if (res && res.status === "success" && res.message) {
      setMessagesByRoom((prev) => {
        const merged = mergeIncrementalMessages(prev.saved || [], [res.message]);
        persistRoomCache("saved", merged);
        return { ...prev, saved: merged };
      });
      showToast("در «یادداشت ابری من» ذخیره شد 🔖");
    } else {
      showToast("خطا در ذخیره پیام.");
    }
  };

  const handleClearHistory = async () => {
    const res = await fetchFromPhpApi("clearChatHistory", { room });
    if (res && res.status === "success") {
      setMessagesByRoom((prev) => ({ ...prev, [room]: [] }));
      setPinnedByRoom((prev) => ({ ...prev, [room]: null }));
      persistRoomCache(room, []);
      setConfirmClear(false);
      setDrawerOpen(false);
      showToast("تاریخچه گفتگو پاک‌سازی شد");
    }
  };

  const mediaMessages = useMemo(
    () => activeMessages.filter((m) => m.kind === "image" && m.mediaUrl),
    [activeMessages]
  );
  const linkMessages = useMemo(
    () => activeMessages.filter((m) => /https?:\/\/\S+/.test(m.text)),
    [activeMessages]
  );

  if (!isOpen) return null;

  const wp = WALLPAPER_STYLES[wallpaper] || WALLPAPER_STYLES.cream;
  const coupleComposerDisabled = room === "couple" && !hasPairedPartner;

  return (
    <div
      className="fixed inset-0 z-[95] bg-[#EFECE6] flex justify-center"
      dir="rtl"
    >
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 18 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-[430px] h-dvh flex flex-col relative overflow-hidden text-[#1F1B2E] shadow-[0_0_50px_-15px_rgba(31,27,46,0.2)]"
        style={{
          backgroundColor: wp.bgHex,
          backgroundImage: `radial-gradient(${wp.dotHex} 1.4px, transparent 1.4px)`,
          backgroundSize: "20px 20px"
        }}
      >
        {/* Toast Pill */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-[#1F1B2E] text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg whitespace-nowrap"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===== TOP HEADER ===== */}
        <header className="shrink-0 bg-[#FAF6F0]/92 backdrop-blur-md border-b border-[#1F1B2E]/8 px-3.5 pt-2.5 pb-2 z-20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={onClose}
                aria-label="بازگشت به برنامه"
                className="w-9 h-9 rounded-full bg-white hover:bg-[#EDE4FF] text-[#1F1B2E] flex items-center justify-center shadow-xs shrink-0 cursor-pointer transition-colors"
              >
                <ArrowRight className="w-4.5 h-4.5 stroke-[2.2]" />
              </button>

              {room === "couple" ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    {renderAvatar(partnerProfile, "💖", "w-10 h-10")}
                    {hasPairedPartner && (
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
                          partnerOnlineLive ? "bg-[#5ED46A]" : "bg-[#C9C5BD]"
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-black text-[#1F1B2E] truncate leading-tight">
                      {hasPairedPartner ? partnerName : "گفتگوی دونفره طغرل"}
                    </h2>
                    <p
                      className={`text-[11px] font-bold truncate leading-tight mt-0.5 ${
                        partnerTyping
                          ? "text-[#7B3FE4]"
                          : partnerOnlineLive
                          ? "text-[#1A6329]"
                          : "text-[#7A7485]"
                      }`}
                    >
                      {!hasPairedPartner
                        ? "در انتظار اتصال پارتنر"
                        : partnerTyping
                        ? "در حال نوشتن..."
                        : partnerOnlineLive
                        ? `آنلاین در طغرل ${
                            partnerBatteryLive !== null
                              ? `• باتری ${toPersianDigits(partnerBatteryLive)}٪`
                              : "✦"
                          }`
                        : partnerBatteryLive !== null
                        ? `باتری پارتنر ${toPersianDigits(partnerBatteryLive)}٪`
                        : "فضای ابری خصوصی شما"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#EDE4FF] to-[#FFD8EC] text-[#7B3FE4] flex items-center justify-center shadow-xs shrink-0">
                    <Bookmark className="w-4.5 h-4.5 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-black text-[#1F1B2E] truncate leading-tight">
                      یادداشت‌های ابری من
                    </h2>
                    <p className="text-[11px] font-bold text-[#7A7485] truncate mt-0.5">
                      فضای شخصی ذخیره پیام، ایده کادو و عکس
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Header Utility Icons */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((p) => !p);
                  if (searchOpen) setSearchQuery("");
                }}
                aria-label="جستجو در پیام‌ها"
                className={`w-9 h-9 rounded-full flex items-center justify-center shadow-xs transition-colors cursor-pointer ${
                  searchOpen
                    ? "bg-[#7B3FE4] text-white"
                    : "bg-white text-[#1F1B2E] hover:bg-[#EDE4FF]"
                }`}
              >
                <Search className="w-4 h-4 stroke-[2]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  setDrawerOpen(true);
                }}
                aria-label="رسانه‌ها و ظاهر گفتگو"
                className="w-9 h-9 rounded-full bg-white hover:bg-[#FFF0B3] text-[#1F1B2E] flex items-center justify-center shadow-xs transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 stroke-[2]" />
              </button>
            </div>
          </div>

          {/* 2-Room Segmented Pill Switcher */}
          <div className="bg-white p-1 rounded-full grid grid-cols-2 gap-1 shadow-[0_4px_14px_-8px_rgba(31,27,46,0.1)]">
            <button
              type="button"
              onClick={() => {
                setRoom("couple");
                setReplyingTo(null);
                setEditingMessage(null);
              }}
              className={`h-8 rounded-full text-[11.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                room === "couple"
                  ? "bg-[#1F1B2E] text-white shadow-2xs"
                  : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              <MessageCircleHeart className="w-3.5 h-3.5 stroke-[2]" />
              <span>گفتگوی دونفره ما</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRoom("saved");
                setReplyingTo(null);
                setEditingMessage(null);
              }}
              className={`h-8 rounded-full text-[11.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                room === "saved"
                  ? "bg-[#1F1B2E] text-white shadow-2xs"
                  : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 stroke-[2]" />
              <span>یادداشت ابری من</span>
            </button>
          </div>

          {/* Pinned Message Slim Bar */}
          {pinnedMessage && (
            <div className="bg-white/90 rounded-[18px] px-3 py-1.5 flex items-center justify-between gap-2 shadow-2xs border border-[#1F1B2E]/6">
              <button
                type="button"
                onClick={() => jumpToMessage(pinnedMessage.id)}
                className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
              >
                <Pin className="w-3.5 h-3.5 text-[#7B3FE4] shrink-0" />
                <div className="min-w-0">
                  <span className="text-[10px] font-black text-[#7B3FE4] block">پیام سنجاق‌شده</span>
                  <span className="text-[11px] font-semibold text-[#1F1B2E] block truncate">
                    {pinnedMessage.text ||
                      (pinnedMessage.kind === "image"
                        ? "📷 تصویر"
                        : pinnedMessage.kind === "voice"
                        ? "🎤 پیام صوتی"
                        : "✨ استیکر طغرل")}
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void handlePinMessage(pinnedMessage)}
                className="w-6 h-6 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#7A7485] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* In-Chat Search Bar */}
          {searchOpen && (
            <div className="bg-white rounded-[18px] px-3 py-1.5 flex items-center gap-2 shadow-2xs border border-[#1F1B2E]/6">
              <Search className="w-4 h-4 text-[#7A7485] shrink-0" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveSearchIdx(0);
                }}
                placeholder="جستجو در پیام‌ها..."
                className="flex-1 bg-transparent text-xs font-bold text-[#1F1B2E] placeholder:text-[#7A7485] outline-none"
              />
              {searchQuery && (
                <span className="text-[10.5px] font-extrabold text-[#7B3FE4] whitespace-nowrap">
                  {searchMatches.length > 0
                    ? `${toPersianDigits(activeSearchIdx + 1)} از ${toPersianDigits(searchMatches.length)}`
                    : "یافت نشد"}
                </span>
              )}
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() => handleStepSearch("prev")}
                className="w-7 h-7 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center disabled:opacity-35 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() => handleStepSearch("next")}
                className="w-7 h-7 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center disabled:opacity-35 cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </header>

        {/* ===== MESSAGES SCROLL TIMELINE ===== */}
        <div
          ref={listContainerRef}
          onScroll={() => {
            const el = listContainerRef.current;
            if (!el) return;
            setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 260);
          }}
          className="flex-1 overflow-y-auto px-3.5 py-4 space-y-2.5 no-scrollbar"
        >
          {room === "couple" && !hasPairedPartner ? (
            <div className="h-full flex items-center justify-center py-8">
              <div className="bg-white rounded-[28px] p-6 text-center shadow-[0_12px_32px_-14px_rgba(31,27,46,0.1)] space-y-3 max-w-[320px]">
                <div className="w-24 h-24 mx-auto">
                  <ToghroolArtwork slotId="auth_pairing_mascot" mood="love" className="w-full h-full" />
                </div>
                <h3 className="text-base font-black text-[#1F1B2E]">اتاق گفتگوی دونفره شما</h3>
                <p className="text-xs font-semibold text-[#7A7485] leading-relaxed">
                  به محض اینکه پارتنرت با کد اختصاصی متصل بشه، می‌تونید اینجا با هم چت کنید، ویس و عکس بفرستید. تا اون موقع می‌تونی از تب «یادداشت ابری من» استفاده کنی!
                </p>
                {onOpenPairingModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPairingModal();
                    }}
                    className="w-full py-3 rounded-full bg-[#1F1B2E] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Key className="w-4 h-4 text-[#FFF0B3]" />
                    <span>اتصال به پارتنر</span>
                  </button>
                )}
              </div>
            </div>
          ) : loadingInitial && activeMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-bold text-[#7A7485]">
              در حال باز کردن پیام‌ها...
            </div>
          ) : activeMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center py-6">
              <div className="bg-white/95 rounded-[28px] p-5 text-center shadow-[0_12px_32px_-14px_rgba(31,27,46,0.1)] space-y-3 max-w-[330px]">
                <div className="w-22 h-22 mx-auto">
                  <ToghroolArtwork slotId="home_hero_mascot" mood="love" className="w-full h-full" />
                </div>
                <h3 className="text-[15px] font-black text-[#1F1B2E]">
                  {room === "couple"
                    ? `اولین پیام رو برای ${partnerName} بفرست 💬`
                    : "دفترچه و فضای ابری شخصی تو 🔖"}
                </h3>
                <p className="text-[11.5px] font-semibold text-[#7A7485] leading-relaxed">
                  {room === "couple"
                    ? "تمامی پیام‌ها، عکس‌ها و ویس‌ها امن و خصوصی روی هاست اختصاصی طغرل ذخیره می‌شن."
                    : "لینک کادوها، یادداشت‌های روزانه یا پیام‌های مهم گفتگو رو اینجا برای خودت نگه دار."}
                </p>

                {room === "couple" && (
                  <div className="space-y-1.5 pt-1">
                    {ICEBREAKER_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => void dispatchNewMessage({ kind: "text", text: chip })}
                        className="w-full py-2 px-3 rounded-full bg-[#EDE4FF]/70 hover:bg-[#EDE4FF] text-[#1F1B2E] text-[11px] font-extrabold transition-colors cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            messagesWithDividers.map((item) =>
              item.type === "divider" ? (
                <div key={item.key} className="flex justify-center my-2 select-none">
                  <span className="px-3 py-0.5 rounded-full bg-white/85 text-[#7A7485] text-[10.5px] font-extrabold shadow-2xs">
                    {item.label}
                  </span>
                </div>
              ) : (
                <CoupleMessageBubble
                  key={item.msg.id}
                  message={item.msg}
                  room={room}
                  isOwn={item.msg.senderUid === userProfile.uid}
                  isHighlighted={highlightedId === item.msg.id}
                  fontSize={fontSize}
                  onReply={(m) => {
                    setEditingMessage(null);
                    setReplyingTo(m);
                  }}
                  onEdit={(m) => {
                    setReplyingTo(null);
                    setEditingMessage(m);
                    setDraftByRoom((prev) => ({ ...prev, [room]: m.text }));
                  }}
                  onPin={(m) => void handlePinMessage(m)}
                  onSaveToCloudNotes={
                    room === "couple" ? (m) => void handleSaveToCloudNotes(m) : undefined
                  }
                  onDelete={(m) => void handleDeleteMessage(m)}
                  onReact={(id, em) => void handleReactMessage(id, em)}
                  onCopy={(txt) => {
                    navigator.clipboard?.writeText(txt).catch(() => {});
                    showToast("متن پیام کپی شد ✓");
                  }}
                  onJumpToMessage={jumpToMessage}
                  onPreviewImage={(url, caption) => setLightboxImage({ url, caption })}
                />
              )
            )
          )}
          <div ref={listEndRef} />
        </div>

        {/* Floating Scroll-to-Bottom Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            aria-label="پرش به آخرین پیام"
            className="absolute bottom-22 left-4 z-20 w-10 h-10 rounded-full bg-white text-[#7B3FE4] shadow-md border border-[#1F1B2E]/8 flex items-center justify-center cursor-pointer active:scale-95"
          >
            <ArrowDown className="w-4.5 h-4.5 stroke-[2.2]" />
          </button>
        )}

        {/* ===== COMPOSER ===== */}
        <CoupleChatComposer
          draft={draftByRoom[room] || ""}
          replyingTo={replyingTo}
          editingMessage={editingMessage}
          disabled={coupleComposerDisabled}
          onDraftChange={handleDraftChange}
          onCancelReplyOrEdit={() => {
            if (editingMessage) {
              setDraftByRoom((prev) => ({ ...prev, [room]: "" }));
            }
            setReplyingTo(null);
            setEditingMessage(null);
          }}
          onSendText={handleSendText}
          onSendImage={(url, caption) =>
            dispatchNewMessage({ kind: "image", text: caption, mediaUrl: url })
          }
          onSendVoice={(url, durationSec) =>
            dispatchNewMessage({
              kind: "voice",
              text: "",
              mediaUrl: url,
              voiceDuration: durationSec
            })
          }
          onSendSticker={(stickerId, label) =>
            dispatchNewMessage({ kind: "sticker", text: label, stickerId })
          }
          onNotifyError={showToast}
        />

        {/* ===== MEDIA, LINKS & APPEARANCE SHEET ===== */}
        <AnimatePresence>
          {drawerOpen && (
            <div
              className="fixed inset-0 z-50 bg-[#1F1B2E]/45 backdrop-blur-xs flex items-end justify-center"
              onClick={() => setDrawerOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 40 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[430px] bg-[#FAF6F0] rounded-t-[30px] p-5 max-h-[82vh] overflow-y-auto no-scrollbar space-y-4 shadow-2xl"
                dir="rtl"
              >
                <div className="flex items-center justify-between pb-3 border-b border-[#1F1B2E]/8">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4.5 h-4.5 text-[#7B3FE4]" />
                    <h3 className="text-sm font-black text-[#1F1B2E]">ظاهر چت و رسانه‌های اشتراکی</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="w-8 h-8 rounded-full bg-white flex items-center justify-center shadow-2xs cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="bg-white p-1 rounded-full grid grid-cols-3 gap-1 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setDrawerTab("settings")}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                      drawerTab === "settings" ? "bg-[#1F1B2E] text-white" : "text-[#7A7485]"
                    }`}
                  >
                    ظاهر گفتگو
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab("media")}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                      drawerTab === "media" ? "bg-[#1F1B2E] text-white" : "text-[#7A7485]"
                    }`}
                  >
                    تصاویر ({toPersianDigits(mediaMessages.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab("links")}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                      drawerTab === "links" ? "bg-[#1F1B2E] text-white" : "text-[#7A7485]"
                    }`}
                  >
                    لینک‌ها ({toPersianDigits(linkMessages.length)})
                  </button>
                </div>

                {drawerTab === "settings" && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-[22px] p-4 space-y-2.5 shadow-2xs">
                      <span className="text-xs font-black text-[#1F1B2E] block">رنگ پس‌زمینه چت:</span>
                      <div className="grid grid-cols-2 gap-2">
                        {(Object.keys(WALLPAPER_STYLES) as CoupleWallpaperStyle[]).map((wKey) => (
                          <button
                            key={wKey}
                            type="button"
                            onClick={() => {
                              setWallpaper(wKey);
                              try {
                                localStorage.setItem("toghrool_chat_wallpaper", wKey);
                              } catch {}
                            }}
                            className={`p-2.5 rounded-[16px] flex items-center gap-2 text-xs font-extrabold cursor-pointer transition-all ${
                              wallpaper === wKey
                                ? "ring-2 ring-[#7B3FE4] bg-[#FAF6F0]"
                                : "bg-[#FAF6F0]/60 hover:bg-[#FAF6F0]"
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full border border-[#1F1B2E]/15 shrink-0"
                              style={{ backgroundColor: WALLPAPER_STYLES[wKey].bgHex }}
                            />
                            <span>{WALLPAPER_STYLES[wKey].label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white rounded-[22px] p-4 space-y-2.5 shadow-2xs">
                      <span className="text-xs font-black text-[#1F1B2E] block">اندازه متن پیام‌ها:</span>
                      <div className="grid grid-cols-3 gap-2">
                        {([
                          { id: "sm", label: "ظریف" },
                          { id: "md", label: "متوسط" },
                          { id: "lg", label: "درشت" }
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setFontSize(opt.id);
                              try {
                                localStorage.setItem("toghrool_chat_fontsize", opt.id);
                              } catch {}
                            }}
                            className={`py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                              fontSize === opt.id
                                ? "bg-[#7B3FE4] text-white"
                                : "bg-[#FAF6F0] text-[#1F1B2E]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeMessages.length > 0 && (
                      <div className="bg-white rounded-[22px] p-4 shadow-2xs">
                        {!confirmClear ? (
                          <button
                            type="button"
                            onClick={() => setConfirmClear(true)}
                            className="w-full py-2.5 rounded-full bg-[#FFF0EE] text-[#D94E4E] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>
                              پاک‌سازی تاریخچه {room === "couple" ? "گفتگوی دونفره" : "یادداشت‌های ابری"}
                            </span>
                          </button>
                        ) : (
                          <div className="space-y-2 text-center">
                            <p className="text-xs font-bold text-[#1F1B2E]">
                              آیا از پاک‌سازی کامل پیام‌های این بخش مطمئن هستی؟
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmClear(false)}
                                className="py-2 rounded-full bg-[#FAF6F0] text-xs font-extrabold cursor-pointer"
                              >
                                انصراف
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleClearHistory()}
                                className="py-2 rounded-full bg-[#D94E4E] text-white text-xs font-extrabold cursor-pointer"
                              >
                                بله، پاک شود
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === "media" && (
                  <div>
                    {mediaMessages.length === 0 ? (
                      <div className="py-10 text-center text-xs font-bold text-[#7A7485] bg-white rounded-[22px]">
                        <ImageIcon className="w-7 h-7 mx-auto mb-2 text-[#7B3FE4]/60" />
                        هنوز تصویری در این گفتگو ارسال نشده است.
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        {mediaMessages.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              setLightboxImage({ url: m.mediaUrl!, caption: m.text });
                            }}
                            className="aspect-square rounded-[16px] overflow-hidden bg-white shadow-2xs cursor-pointer"
                          >
                            <img
                              src={m.mediaUrl!}
                              alt={m.text || "تصویر"}
                              className="w-full h-full object-cover hover:scale-105 transition-transform"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === "links" && (
                  <div className="space-y-2">
                    {linkMessages.length === 0 ? (
                      <div className="py-10 text-center text-xs font-bold text-[#7A7485] bg-white rounded-[22px]">
                        <Link2 className="w-7 h-7 mx-auto mb-2 text-[#7B3FE4]/60" />
                        هنوز پیوندی ارسال نشده است.
                      </div>
                    ) : (
                      linkMessages.map((m) => {
                        const urlMatch = m.text.match(/https?:\/\/\S+/);
                        const href = urlMatch ? urlMatch[0] : "#";
                        return (
                          <a
                            key={m.id}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block bg-white rounded-[18px] p-3 shadow-2xs hover:bg-[#EDE4FF]/35 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-[#1F1B2E]">{m.senderName}</span>
                              <ExternalLink className="w-3.5 h-3.5 text-[#7B3FE4]" />
                            </div>
                            <p className="text-[11.5px] text-[#7B3FE4] font-semibold truncate mt-1" dir="ltr">
                              {href}
                            </p>
                          </a>
                        );
                      })
                    )}
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ===== FULLSCREEN IMAGE LIGHTBOX ===== */}
        <AnimatePresence>
          {lightboxImage && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxImage(null)}
              className="fixed inset-0 z-[120] bg-[#1F1B2E]/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="absolute top-5 left-5 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.caption || "تصویر گفتگو"}
                onClick={(e) => e.stopPropagation()}
                className="max-w-full max-h-[78vh] rounded-[22px] object-contain shadow-2xl"
              />
              {lightboxImage.caption && (
                <p className="mt-3 text-white text-xs sm:text-sm font-bold text-center max-w-sm">
                  {lightboxImage.caption}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};

export default CoupleMessenger;
