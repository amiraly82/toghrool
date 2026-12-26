import {
  CoupleChatMessage,
  CoupleMessageKind,
  CoupleMessageReaction
} from "../types";
import {
  gregorianToJalali,
  JALALI_MONTHS,
  toPersianDigits
} from "./jalali";

/** Format epoch milliseconds into HH:MM Persian time string. */
export function formatChatTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}`);
}

/** Format voice duration in seconds into M:SS Persian digits. */
export function formatVoiceSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, "0");
  return toPersianDigits(`${mins}:${secs}`);
}

/** Format Jalali date divider pill label ('امروز', 'دیروز', or '۱۲ دی ۱۴۰۵'). */
export function formatChatJalaliDivider(
  timestampMs: number,
  nowMs: number = Date.now()
): string {
  const msgDate = new Date(timestampMs);
  const nowDate = new Date(nowMs);

  const startOfNow = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const startOfMsg = new Date(
    msgDate.getFullYear(),
    msgDate.getMonth(),
    msgDate.getDate()
  ).getTime();

  const diffDays = Math.round((startOfNow - startOfMsg) / 86400000);
  if (diffDays === 0) return "امروز";
  if (diffDays === 1) return "دیروز";

  const [jy, jm, jd] = gregorianToJalali(
    msgDate.getFullYear(),
    msgDate.getMonth() + 1,
    msgDate.getDate()
  );
  const [nowJy] = gregorianToJalali(
    nowDate.getFullYear(),
    nowDate.getMonth() + 1,
    nowDate.getDate()
  );

  const monthName = JALALI_MONTHS[jm - 1] || "";
  if (jy === nowJy) {
    return `${toPersianDigits(jd)} ${monthName}`;
  }
  return `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
}

/** Optimistically toggle an emoji reaction for the current user. */
export function toggleOptimisticReaction(
  reactions: CoupleMessageReaction[],
  emoji: string
): CoupleMessageReaction[] {
  const idx = reactions.findIndex((r) => r.emoji === emoji);
  if (idx === -1) {
    return [...reactions, { emoji, count: 1, reactedByMe: true }];
  }
  const target = reactions[idx];
  if (target.reactedByMe) {
    const nextCount = target.count - 1;
    if (nextCount <= 0) {
      return reactions.filter((_, i) => i !== idx);
    }
    return reactions.map((r, i) =>
      i === idx ? { ...r, count: nextCount, reactedByMe: false } : r
    );
  }
  return reactions.map((r, i) =>
    i === idx ? { ...r, count: r.count + 1, reactedByMe: true } : r
  );
}

/** Search active messages by query text or sender name, returning matching message IDs. */
export function searchCoupleMessages(
  messages: CoupleChatMessage[],
  query: string
): string[] {
  const q = (query || "").trim().toLowerCase();
  if (!q) return [];
  return messages
    .filter(
      (m) =>
        !m.isDeleted &&
        ((m.text || "").toLowerCase().includes(q) ||
          (m.senderName || "").toLowerCase().includes(q))
    )
    .map((m) => m.id);
}

/**
 * Merge incremental server delta messages (including edits, read ticks, reactions,
 * and soft-delete tombstones) into the current sorted message list without duplicates.
 */
export function mergeIncrementalMessages(
  existing: CoupleChatMessage[],
  incoming: CoupleChatMessage[],
  tempClientIdToReplace?: string
): CoupleChatMessage[] {
  const byId = new Map<string, CoupleChatMessage>();
  for (const m of existing) {
    if (tempClientIdToReplace && m.id === tempClientIdToReplace) continue;
    if (!m.isDeleted) {
      byId.set(m.id, m);
    }
  }

  for (const inc of incoming) {
    if (inc.isDeleted) {
      byId.delete(inc.id);
    } else {
      byId.set(inc.id, inc);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

/** Human-readable preview text for a message based on its kind. */
export function formatMessagePreviewText(msg: {
  kind: CoupleMessageKind;
  text: string;
  voiceDuration?: number | null;
}): string {
  if (msg.kind === "image") {
    return msg.text ? `📷 ${msg.text}` : "📷 تصویر";
  }
  if (msg.kind === "voice") {
    return `🎤 پیام صوتی (${formatVoiceSeconds(msg.voiceDuration || 0)})`;
  }
  if (msg.kind === "sticker") {
    return msg.text ? `✨ ${msg.text}` : "✨ استیکر طغرل";
  }
  return msg.text || "";
}
