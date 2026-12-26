import React, { useState, useEffect, useRef } from "react";
import {
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Edit2,
  Pause,
  Pin,
  Play,
  Reply,
  SmilePlus,
  Trash2
} from "lucide-react";
import {
  CoupleChatMessage,
  CoupleChatRoom,
  CoupleFontSize
} from "../../types";
import {
  formatChatTime,
  formatVoiceSeconds
} from "../../utils/coupleMessengerLogic";
import { toPersianDigits } from "../../utils/jalali";
import { ToghroolChatStickerArt } from "./ToghroolChatStickers";

interface CoupleMessageBubbleProps {
  message: CoupleChatMessage;
  room: CoupleChatRoom;
  isOwn: boolean;
  isHighlighted: boolean;
  fontSize: CoupleFontSize;
  onReply: (msg: CoupleChatMessage) => void;
  onEdit: (msg: CoupleChatMessage) => void;
  onPin: (msg: CoupleChatMessage) => void;
  onSaveToCloudNotes?: (msg: CoupleChatMessage) => void;
  onDelete: (msg: CoupleChatMessage) => void;
  onReact: (msgId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onPreviewImage: (url: string, caption: string) => void;
}

const QUICK_REACTIONS = ["❤️", "🥰", "😂", "🔥", "👏", "🥹"];
const WAVE_BARS = [34, 62, 88, 52, 76, 98, 60, 44, 84, 72, 40, 94, 66, 50, 82, 48, 70, 56, 38, 64];

const FONT_SIZE_CLASS: Record<CoupleFontSize, string> = {
  sm: "text-[12.5px] leading-[1.65]",
  md: "text-[13.5px] leading-[1.7]",
  lg: "text-[15px] leading-[1.75]"
};

export const CoupleMessageBubble: React.FC<CoupleMessageBubbleProps> = ({
  message,
  room,
  isOwn,
  isHighlighted,
  fontSize,
  onReply,
  onEdit,
  onPin,
  onSaveToCloudNotes,
  onDelete,
  onReact,
  onCopy,
  onJumpToMessage,
  onPreviewImage
}) => {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [reactPickerOpen, setReactPickerOpen] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const fallbackDuration = Math.max(1, message.voiceDuration || 8);

  // Close mobile floating action bar when tapping outside
  useEffect(() => {
    if (!actionsOpen && !reactPickerOpen) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
        setReactPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("touchstart", onDocDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("touchstart", onDocDown);
    };
  }, [actionsOpen, reactPickerOpen]);

  // Fallback visual timer only when voice message has no real audio URL
  useEffect(() => {
    if (!isPlayingVoice || message.mediaUrl) return;
    const interval = window.setInterval(() => {
      setVoiceProgress((prev) => {
        if (prev >= 100) {
          setIsPlayingVoice(false);
          setCurrentSec(0);
          return 0;
        }
        const next = prev + 100 / Math.max(fallbackDuration * 4, 12);
        setCurrentSec(Math.floor((next / 100) * fallbackDuration));
        return next;
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [isPlayingVoice, fallbackDuration, message.mediaUrl]);

  const togglePlayVoice = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (message.mediaUrl && audioRef.current) {
      if (isPlayingVoice) {
        audioRef.current.pause();
        setIsPlayingVoice(false);
      } else {
        audioRef.current
          .play()
          .then(() => setIsPlayingVoice(true))
          .catch(() => {
            // Fallback to visual progress if browser blocks or codec unsupported
            setIsPlayingVoice(true);
          });
      }
      return;
    }
    setIsPlayingVoice((p) => !p);
  };

  const isSticker = message.kind === "sticker" && Boolean(message.stickerId);
  const canDelete = isOwn || room === "saved";

  return (
    <div
      id={`cmsg-${message.id}`}
      ref={wrapperRef}
      className={`group relative flex flex-col ${
        isOwn ? "items-start" : "items-end"
      } transition-colors duration-300 ${
        isHighlighted ? "bg-[#EDE4FF]/65 rounded-[22px] py-1 px-2 -mx-1" : ""
      }`}
      onMouseLeave={() => {
        setActionsOpen(false);
        setReactPickerOpen(false);
      }}
    >
      <div className="relative max-w-[84%] sm:max-w-[76%]">
        {/* Floating Toghrool Quick Action Pill */}
        <div
          className={`absolute -top-9 ${
            isOwn ? "right-0" : "left-0"
          } z-20 flex items-center gap-0.5 rounded-full bg-white border border-[#1F1B2E]/8 shadow-[0_10px_26px_-10px_rgba(31,27,46,0.25)] px-1.5 py-0.5 transition-opacity ${
            actionsOpen || reactPickerOpen
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setActionsOpen(false);
              onReply(message);
            }}
            title="پاسخ"
            aria-label="پاسخ"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#EDE4FF] hover:text-[#7B3FE4] cursor-pointer"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setReactPickerOpen((p) => !p);
              setActionsOpen(true);
            }}
            title="واکنش"
            aria-label="واکنش"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#FFD8EC] hover:text-[#942258] cursor-pointer"
          >
            <SmilePlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsOpen(false);
              onPin(message);
            }}
            title="سنجاق"
            aria-label="سنجاق"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#FFF0B3] hover:text-[#7A5B00] cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          {room === "couple" && onSaveToCloudNotes && (
            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                onSaveToCloudNotes(message);
              }}
              title="ذخیره در یادداشت شخصی"
              aria-label="ذخیره در یادداشت شخصی"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#C9F0FF] hover:text-[#1D5B8A] cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" />
            </button>
          )}

          {isOwn && message.kind === "text" && (
            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                onEdit(message);
              }}
              title="ویرایش"
              aria-label="ویرایش"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#EDE4FF] hover:text-[#7B3FE4] cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          )}

          {message.text && (
            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                onCopy(message.text);
              }}
              title="کپی"
              aria-label="کپی"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#FAF6F0] hover:text-[#1F1B2E] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                onDelete(message);
              }}
              title="حذف"
              aria-label="حذف"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A7485] hover:bg-[#FFE5E5] hover:text-[#D94E4E] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Floating Quick Emoji Reaction Bar */}
        {reactPickerOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute -top-19 ${
              isOwn ? "right-0" : "left-0"
            } z-30 flex items-center gap-1 rounded-full bg-white border border-[#1F1B2E]/8 shadow-lg px-2.5 py-1`}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onReact(message.id, emoji);
                  setReactPickerOpen(false);
                  setActionsOpen(false);
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-base hover:scale-125 transition-transform cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Sticker vs Standard Pastel Bento Bubble */}
        {isSticker ? (
          <div
            onClick={() => setActionsOpen((p) => !p)}
            className={`flex flex-col ${isOwn ? "items-start" : "items-end"} gap-1 cursor-pointer`}
          >
            <ToghroolChatStickerArt stickerId={message.stickerId!} />
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/85 text-[#7A7485] text-[10.5px] font-bold shadow-2xs">
              <span>{formatChatTime(message.createdAtMs)}</span>
              {isOwn && room === "couple" && (
                message.readByPartner ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#7B3FE4]" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-[#7A7485]" />
                )
              )}
            </div>
          </div>
        ) : (
          <div
            onClick={() => setActionsOpen((p) => !p)}
            className={`relative px-3.5 py-2.5 cursor-pointer ${
              isOwn
                ? "bg-gradient-to-br from-[#EDE4FF] via-[#F2EAFF] to-[#FCEBF6] text-[#1F1B2E] rounded-[22px] rounded-br-[6px] shadow-[0_6px_18px_-10px_rgba(123,63,228,0.22)]"
                : "bg-white text-[#1F1B2E] rounded-[22px] rounded-bl-[6px] shadow-[0_6px_18px_-10px_rgba(31,27,46,0.1)]"
            }`}
          >
            {message.forwardedFrom && (
              <div className="text-[10.5px] font-extrabold text-[#7B3FE4] mb-1">
                ذخیره‌شده از {message.forwardedFrom}
              </div>
            )}

            {/* Reply Quote */}
            {message.replyTo && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToMessage(message.replyTo!.id);
                }}
                className={`w-full text-right rounded-[14px] px-2.5 py-1.5 mb-1.5 border-r-[3px] transition-colors cursor-pointer ${
                  isOwn
                    ? "bg-white/70 border-[#7B3FE4] hover:bg-white/90"
                    : "bg-[#FAF6F0] border-[#942258] hover:bg-[#FFD8EC]/40"
                }`}
              >
                <div
                  className={`text-[11px] font-black truncate ${
                    isOwn ? "text-[#7B3FE4]" : "text-[#942258]"
                  }`}
                >
                  {message.replyTo.senderName}
                </div>
                <div className="text-[11px] text-[#7A7485] font-semibold truncate">
                  {message.replyTo.text}
                </div>
              </button>
            )}

            {/* Image Attachment */}
            {message.kind === "image" && message.mediaUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPreviewImage(message.mediaUrl!, message.text);
                }}
                className="block w-full overflow-hidden rounded-[16px] mb-1.5 cursor-pointer"
              >
                <img
                  src={message.mediaUrl}
                  alt={message.text || "تصویر گفتگو"}
                  className="w-full max-h-68 object-cover hover:opacity-95 transition-opacity"
                />
              </button>
            )}

            {/* Voice Note Player (Real Host Audio + Interactive Waveform) */}
            {message.kind === "voice" && (
              <div className="flex items-center gap-3 py-1 min-w-[205px] sm:min-w-[235px]">
                {message.mediaUrl && (
                  <audio
                    ref={audioRef}
                    src={message.mediaUrl}
                    preload="metadata"
                    onTimeUpdate={() => {
                      const el = audioRef.current;
                      if (!el) return;
                      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : fallbackDuration;
                      setCurrentSec(Math.floor(el.currentTime));
                      setVoiceProgress(Math.min(100, (el.currentTime / dur) * 100));
                    }}
                    onEnded={() => {
                      setIsPlayingVoice(false);
                      setVoiceProgress(0);
                      setCurrentSec(0);
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={togglePlayVoice}
                  aria-label={isPlayingVoice ? "توقف پیام صوتی" : "پخش پیام صوتی"}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
                    isOwn
                      ? "bg-[#7B3FE4] text-white shadow-xs"
                      : "bg-[#1F1B2E] text-white shadow-xs"
                  }`}
                >
                  {isPlayingVoice ? (
                    <Pause className="w-4 h-4" fill="currentColor" />
                  ) : (
                    <Play className="w-4 h-4 mr-0.5" fill="currentColor" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-end gap-[2.5px] h-6" aria-hidden="true">
                    {WAVE_BARS.map((height, idx) => {
                      const barPct = (idx / WAVE_BARS.length) * 100;
                      const filled = voiceProgress > barPct;
                      return (
                        <span
                          key={idx}
                          className={`flex-1 rounded-full transition-colors ${
                            filled
                              ? isOwn
                                ? "bg-[#7B3FE4]"
                                : "bg-[#1F1B2E]"
                              : isOwn
                              ? "bg-[#7B3FE4]/28"
                              : "bg-[#1F1B2E]/22"
                          }`}
                          style={{ height: `${Math.max(22, height)}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="text-[10.5px] font-bold text-[#7A7485] mt-1">
                    {formatVoiceSeconds(isPlayingVoice ? currentSec : fallbackDuration)}
                  </div>
                </div>
              </div>
            )}

            {/* Text Body */}
            {message.text && (
              <div className={`whitespace-pre-wrap break-words font-medium ${FONT_SIZE_CLASS[fontSize]}`}>
                {message.text}
              </div>
            )}

            {/* Emoji Reactions */}
            {message.reactions.length > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex flex-wrap items-center gap-1.5 mt-2"
              >
                {message.reactions.map((r) => (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={() => onReact(message.id, r.emoji)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold transition-all cursor-pointer ${
                      r.reactedByMe
                        ? "bg-[#7B3FE4] text-white shadow-2xs"
                        : "bg-white/85 text-[#1F1B2E] hover:bg-white shadow-2xs"
                    }`}
                  >
                    <span>{r.emoji}</span>
                    <span>{toPersianDigits(r.count)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Timestamp, Edited label & Read Ticks */}
            <div className="flex items-center justify-end gap-1 mt-1 text-[10px] font-bold text-[#7A7485] select-none">
              {message.isEdited && <span>ویرایش‌شده •</span>}
              <span>{formatChatTime(message.createdAtMs)}</span>
              {isOwn && (
                message.status === "sending" ? (
                  <Clock className="w-3 h-3 text-[#7A7485]" />
                ) : room === "saved" || message.readByPartner ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#7B3FE4]" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-[#7A7485]" />
                )
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
