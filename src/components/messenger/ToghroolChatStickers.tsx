import React from "react";
import { ToghroolArtwork } from "../ToghroolMascot";

export interface ToghroolChatStickerDef {
  id: string;
  label: string;
  emoji: string;
  mood: "happy" | "calm" | "sleepy" | "love";
  bgClass: string;
  pillTextClass: string;
}

export const TOGHROOL_CHAT_STICKERS: ToghroolChatStickerDef[] = [
  {
    id: "toghrool-hello",
    label: "سلام عشقم!",
    emoji: "💜",
    mood: "happy",
    bgClass: "bg-gradient-to-br from-[#EDE4FF] to-[#FFEAF4]",
    pillTextClass: "text-[#7B3FE4]"
  },
  {
    id: "toghrool-love",
    label: "بوس و بغل",
    emoji: "🥰",
    mood: "love",
    bgClass: "bg-gradient-to-br from-[#FFD8EC] to-[#FFF0F6]",
    pillTextClass: "text-[#942258]"
  },
  {
    id: "toghrool-miss",
    label: "دلم تنگته",
    emoji: "🥺",
    mood: "calm",
    bgClass: "bg-gradient-to-br from-[#FFE5D9] to-[#FFF3D6]",
    pillTextClass: "text-[#9E2A1B]"
  },
  {
    id: "toghrool-proud",
    label: "دمت گرم!",
    emoji: "✨",
    mood: "happy",
    bgClass: "bg-gradient-to-br from-[#FFF0B3] to-[#FFF8DC]",
    pillTextClass: "text-[#7A5B00]"
  },
  {
    id: "toghrool-coffee",
    label: "قهوه بزنیم؟",
    emoji: "☕",
    mood: "happy",
    bgClass: "bg-gradient-to-br from-[#F5EFE6] to-[#FFF0B3]",
    pillTextClass: "text-[#1F1B2E]"
  },
  {
    id: "toghrool-date",
    label: "بزن بریم!",
    emoji: "🎉",
    mood: "love",
    bgClass: "bg-gradient-to-br from-[#CCF7D1] to-[#E9FCEF]",
    pillTextClass: "text-[#1A6329]"
  },
  {
    id: "toghrool-peace",
    label: "آشتی؟",
    emoji: "🕊️",
    mood: "calm",
    bgClass: "bg-gradient-to-br from-[#C9F0FF] to-[#EAF8FF]",
    pillTextClass: "text-[#1D5B8A]"
  },
  {
    id: "toghrool-night",
    label: "شب بخیر",
    emoji: "🌙",
    mood: "sleepy",
    bgClass: "bg-gradient-to-br from-[#E5DCFF] to-[#D9EEFF]",
    pillTextClass: "text-[#4B2C99]"
  }
];

export const ToghroolChatStickerArt: React.FC<{
  stickerId: string;
  compact?: boolean;
}> = ({ stickerId, compact = false }) => {
  const def =
    TOGHROOL_CHAT_STICKERS.find((s) => s.id === stickerId) ||
    TOGHROOL_CHAT_STICKERS[0];

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center select-none ${def.bgClass} ${
        compact
          ? "w-20 h-20 rounded-[20px] p-1.5"
          : "w-36 h-36 rounded-[28px] p-3 shadow-[0_10px_26px_-12px_rgba(31,27,46,0.16)]"
      }`}
    >
      <span
        className={`absolute ${
          compact ? "top-1 left-1.5 text-xs" : "top-2 left-2.5 text-lg"
        }`}
        aria-hidden="true"
      >
        {def.emoji}
      </span>
      <div className={compact ? "w-11 h-11" : "w-20 h-20"}>
        <ToghroolArtwork
          slotId="home_hero_mascot"
          mood={def.mood}
          className="w-full h-full"
        />
      </div>
      <span
        className={`bg-white/90 rounded-full font-black whitespace-nowrap shadow-2xs ${def.pillTextClass} ${
          compact ? "text-[9.5px] px-2 py-0.5 mt-0.5" : "text-xs px-3 py-0.5 mt-1.5"
        }`}
      >
        {def.label}
      </span>
    </div>
  );
};
