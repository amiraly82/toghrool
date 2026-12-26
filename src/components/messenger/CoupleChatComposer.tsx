import React, { useState, useRef, useEffect } from "react";
import {
  Edit2,
  Image as ImageIcon,
  Loader2,
  Mic,
  Reply,
  Send,
  Smile,
  Square,
  X
} from "lucide-react";
import { CoupleChatMessage } from "../../types";
import { formatVoiceSeconds } from "../../utils/coupleMessengerLogic";
import { fetchFromPhpApi } from "../../apiClient";
import {
  TOGHROOL_CHAT_STICKERS,
  ToghroolChatStickerArt
} from "./ToghroolChatStickers";

interface CoupleChatComposerProps {
  draft: string;
  replyingTo: CoupleChatMessage | null;
  editingMessage: CoupleChatMessage | null;
  disabled?: boolean;
  onDraftChange: (val: string) => void;
  onCancelReplyOrEdit: () => void;
  onSendText: (text: string) => Promise<void> | void;
  onSendImage: (mediaUrl: string, caption: string) => Promise<void> | void;
  onSendVoice: (mediaUrl: string | null, durationSec: number) => Promise<void> | void;
  onSendSticker: (stickerId: string, label: string) => Promise<void> | void;
  onNotifyError: (msg: string) => void;
}

const COUPLE_EMOJIS = [
  "❤️", "🥰", "😍", "😘", "🥹", "😊", "😂", "🤣",
  "🫂", "💕", "✨", "🌸", "🌙", "☕", "🍕", "🍰",
  "🎉", "🔥", "👏", "🙏", "🕊️", "🎁", "✈️", "🏠"
];

/** Downscale large camera photos client-side before uploading to cPanel host. */
async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خطا در خواندن فایل تصویر."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("فرمت تصویر معتبر نیست."));
      img.onload = () => {
        const maxDim = 1360;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خطا در پردازش صدا."));
    reader.onloadend = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export const CoupleChatComposer: React.FC<CoupleChatComposerProps> = ({
  draft,
  replyingTo,
  editingMessage,
  disabled = false,
  onDraftChange,
  onCancelReplyOrEdit,
  onSendText,
  onSendImage,
  onSendVoice,
  onSendSticker,
  onNotifyError
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"stickers" | "emoji">("stickers");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [stagedImageDataUrl, setStagedImageDataUrl] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordSecondsRef = useRef<number>(0);
  const cancelRecordingFlagRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => {
        const next = s + 1;
        recordSecondsRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    if (replyingTo || editingMessage) {
      textareaRef.current?.focus();
    }
  }, [replyingTo, editingMessage]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [pickerOpen]);

  // Cleanup active mic stream on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        cancelRecordingFlagRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const handleSelectImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setStagedImageDataUrl(compressed);
      setPickerOpen(false);
      textareaRef.current?.focus();
    } catch (err: any) {
      onNotifyError(err?.message || "خطا در آماده‌سازی تصویر.");
    }
  };

  const handlePrimarySubmit = async () => {
    if (disabled || uploadingMedia) return;

    if (stagedImageDataUrl) {
      setUploadingMedia(true);
      try {
        const res = await fetchFromPhpApi("uploadImage", {
          folder: "chat",
          image: stagedImageDataUrl
        });
        if (res && res.status === "success" && res.url) {
          const cap = draft.trim();
          setStagedImageDataUrl(null);
          await onSendImage(res.url, cap);
        } else {
          onNotifyError(res?.message || "آپلود تصویر روی هاست انجام نشد.");
        }
      } catch {
        onNotifyError("خطا در آپلود تصویر روی هاست.");
      } finally {
        setUploadingMedia(false);
      }
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;
    setPickerOpen(false);
    await onSendText(trimmed);
  };

  const startVoiceRecording = async () => {
    if (disabled || uploadingMedia) return;
    setPickerOpen(false);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onNotifyError("مرورگر شما از ضبط مستقیم پیام صوتی پشتیبانی نمی‌کند.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus"
      ].find((m) => MediaRecorder.isTypeSupported(m));

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;
      recordSecondsRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (cancelRecordingFlagRef.current) {
          audioChunksRef.current = [];
          return;
        }
        const finalSecs = Math.max(1, recordSecondsRef.current);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });
        audioChunksRef.current = [];

        if (blob.size < 40) return;

        setUploadingMedia(true);
        try {
          const dataUrl = await blobToDataUrl(blob);
          const upRes = await fetchFromPhpApi("uploadChatAudio", {
            audio: dataUrl
          });
          if (upRes && upRes.status === "success" && upRes.url) {
            await onSendVoice(upRes.url, finalSecs);
          } else {
            onNotifyError(upRes?.message || "آپلود پیام صوتی با خطا مواجه شد.");
          }
        } catch {
          onNotifyError("خطا در ذخیره پیام صوتی روی هاست.");
        } finally {
          setUploadingMedia(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      onNotifyError("دسترسی به میکروفون داده نشد. مجوز میکروفون مرورگر را بررسی کنید.");
    }
  };

  const stopAndSendVoice = () => {
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      cancelRecordingFlagRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecording = () => {
    cancelRecordingFlagRef.current = true;
    setIsRecording(false);
    setRecordSeconds(0);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handlePrimarySubmit();
    }
  };

  return (
    <div
      ref={popoverRef}
      className="relative shrink-0 px-3 pt-1.5 pb-[max(12px,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#FAF6F0] via-[#FAF6F0]/95 to-transparent z-20"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleSelectImageFile}
      />

      {/* Stickers & Emoji Popover */}
      {pickerOpen && (
        <div className="mb-2 w-full rounded-[26px] bg-white border border-[#1F1B2E]/8 shadow-[0_18px_45px_-18px_rgba(31,27,46,0.25)] overflow-hidden">
          <div className="p-1.5 bg-[#FAF6F0] grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setPickerTab("stickers")}
              className={`py-2 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                pickerTab === "stickers"
                  ? "bg-[#1F1B2E] text-white shadow-2xs"
                  : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              استیکرهای طغرل 🦉
            </button>
            <button
              type="button"
              onClick={() => setPickerTab("emoji")}
              className={`py-2 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                pickerTab === "emoji"
                  ? "bg-[#1F1B2E] text-white shadow-2xs"
                  : "text-[#7A7485] hover:text-[#1F1B2E]"
              }`}
            >
              ایموجی‌های عاشقانه 💕
            </button>
          </div>

          {pickerTab === "stickers" ? (
            <div className="grid grid-cols-4 gap-2 p-3 max-h-56 overflow-y-auto no-scrollbar">
              {TOGHROOL_CHAT_STICKERS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    void onSendSticker(st.id, `${st.label} ${st.emoji}`);
                  }}
                  className="flex items-center justify-center p-0.5 rounded-[22px] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                >
                  <ToghroolChatStickerArt stickerId={st.id} compact />
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-8 gap-1 p-2.5 max-h-48 overflow-y-auto no-scrollbar">
              {COUPLE_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onDraftChange(`${draft}${em}`)}
                  className="h-9 rounded-[12px] text-xl flex items-center justify-center hover:bg-[#FAF6F0] cursor-pointer transition-colors"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Staged Image Preview Banner */}
      {stagedImageDataUrl && (
        <div className="mb-1.5 rounded-[22px] bg-white border border-[#1F1B2E]/8 p-2.5 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={stagedImageDataUrl}
              alt="پیش‌نمایش تصویر"
              className="w-12 h-12 rounded-[14px] object-cover shrink-0"
            />
            <div className="min-w-0">
              <span className="text-xs font-black text-[#1F1B2E] block">تصویر آماده ارسال 📷</span>
              <span className="text-[11px] font-semibold text-[#7A7485] block truncate">
                می‌تونی براش توضیح بنویسی و ارسال بزنی
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStagedImageDataUrl(null)}
            className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#FFE5E5] text-[#1F1B2E] hover:text-[#D94E4E] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyingTo || editingMessage) && (
        <div className="mb-1.5 rounded-[20px] bg-white border border-[#1F1B2E]/8 px-3.5 py-2 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {editingMessage ? (
              <Edit2 className="w-4 h-4 text-[#7B3FE4] shrink-0" />
            ) : (
              <Reply className="w-4 h-4 text-[#7B3FE4] shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-[11.5px] font-black text-[#7B3FE4]">
                {editingMessage ? "ویرایش پیام" : `پاسخ به ${replyingTo?.senderName}`}
              </div>
              <div className="text-[11px] font-semibold text-[#7A7485] truncate">
                {(editingMessage || replyingTo)?.text || "پیوست"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReplyOrEdit}
            className="w-7 h-7 rounded-full bg-[#FAF6F0] flex items-center justify-center text-[#7A7485] hover:text-[#1F1B2E] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Input Bar */}
      <div className="flex items-end gap-2">
        <div className="flex-1 flex items-end gap-1 bg-white border border-[#1F1B2E]/8 rounded-[26px] px-2 py-1 shadow-[0_8px_24px_-12px_rgba(31,27,46,0.12)]">
          <button
            type="button"
            disabled={disabled || isRecording}
            onClick={() => setPickerOpen((p) => !p)}
            aria-label="استیکر و ایموجی"
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              pickerOpen
                ? "bg-[#EDE4FF] text-[#7B3FE4]"
                : "text-[#7A7485] hover:bg-[#FAF6F0] hover:text-[#1F1B2E]"
            }`}
          >
            <Smile className="w-5 h-5 stroke-[1.9]" />
          </button>

          {isRecording ? (
            <div className="flex-1 h-9 flex items-center justify-between px-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#D94E4E]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D94E4E] animate-pulse" />
                <span>در حال ضبط صدا...</span>
                <span className="tabular-nums">{formatVoiceSeconds(recordSeconds)}</span>
              </div>
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="text-[11px] font-extrabold text-[#7A7485] hover:text-[#D94E4E] px-2 py-1 rounded-full cursor-pointer"
              >
                انصراف
              </button>
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              rows={1}
              disabled={disabled}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={disabled ? "برای گفتگو ابتدا پارتنرت را متصل کن..." : "پیام عاشقانه بنویس..."}
              className="flex-1 max-h-28 py-2 px-1 bg-transparent text-[13.5px] font-medium text-[#1F1B2E] placeholder:text-[#7A7485] resize-none focus:outline-none leading-relaxed"
            />
          )}

          {!isRecording && (
            <button
              type="button"
              disabled={disabled || uploadingMedia}
              onClick={() => fileInputRef.current?.click()}
              aria-label="ارسال تصویر"
              title="ارسال عکس از گالری یا دوربین"
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#7A7485] hover:bg-[#FAF6F0] hover:text-[#7B3FE4] transition-colors cursor-pointer"
            >
              <ImageIcon className="w-5 h-5 stroke-[1.9]" />
            </button>
          )}
        </div>

        {/* Circular Action Button (Send / Stop Voice / Start Voice) */}
        {uploadingMedia ? (
          <div className="w-11 h-11 rounded-full bg-[#EDE4FF] text-[#7B3FE4] flex items-center justify-center shrink-0 shadow-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : isRecording ? (
          <button
            type="button"
            onClick={stopAndSendVoice}
            aria-label="ارسال پیام صوتی"
            className="w-11 h-11 rounded-full bg-[#D94E4E] text-white shadow-md flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
          >
            <Square className="w-4.5 h-4.5" fill="currentColor" />
          </button>
        ) : draft.trim().length > 0 || stagedImageDataUrl ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handlePrimarySubmit()}
            aria-label="ارسال پیام"
            className="w-11 h-11 rounded-full bg-[#1F1B2E] hover:bg-[#2F2A42] text-white shadow-md flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
          >
            <Send className="w-4.5 h-4.5 -scale-x-100 text-[#FFF0B3]" />
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startVoiceRecording()}
            aria-label="ضبط پیام صوتی"
            title="ضبط پیام صوتی"
            className="w-11 h-11 rounded-full bg-white border border-[#1F1B2E]/8 text-[#7B3FE4] hover:bg-[#EDE4FF] shadow-xs flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer disabled:opacity-45"
          >
            <Mic className="w-5 h-5 stroke-[2]" />
          </button>
        )}
      </div>
    </div>
  );
};
