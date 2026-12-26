import { describe, it, expect } from "vitest";
import {
  formatChatTime,
  formatVoiceSeconds,
  formatChatJalaliDivider,
  toggleOptimisticReaction,
  searchCoupleMessages,
  mergeIncrementalMessages,
  formatMessagePreviewText
} from "./coupleMessengerLogic";
import { CoupleChatMessage } from "../types";

const makeMsg = (overrides: Partial<CoupleChatMessage>): CoupleChatMessage => ({
  id: "m1",
  coupleId: "c1",
  room: "couple",
  senderUid: "u1",
  senderName: "امیرعلی",
  kind: "text",
  text: "سلام عشقم",
  reactions: [],
  isEdited: false,
  readByPartner: false,
  createdAtMs: 1700000000000,
  updatedAtMs: 1700000000000,
  ...overrides
});

describe("coupleMessengerLogic", () => {
  it("formats Persian time and voice duration strings accurately", () => {
    const sample = new Date(2026, 11, 22, 9, 5).getTime();
    expect(formatChatTime(sample)).toBe("۰۹:۰۵");
    expect(formatVoiceSeconds(0)).toBe("۰:۰۰");
    expect(formatVoiceSeconds(65)).toBe("۱:۰۵");
  });

  it("formats Jalali date dividers for today, yesterday, and older dates", () => {
    const now = new Date(2026, 11, 22, 14, 0).getTime(); // 1 Dey 1405
    const todayMorning = new Date(2026, 11, 22, 8, 30).getTime();
    const yesterday = new Date(2026, 11, 21, 20, 0).getTime();
    const olderSameJalaliYear = new Date(2026, 10, 25, 12, 0).getTime(); // 4 Azar 1405

    expect(formatChatJalaliDivider(todayMorning, now)).toBe("امروز");
    expect(formatChatJalaliDivider(yesterday, now)).toBe("دیروز");
    expect(formatChatJalaliDivider(olderSameJalaliYear, now)).toBe("۴ آذر");
  });

  it("toggles optimistic emoji reactions cleanly (add, increment, remove)", () => {
    const r1 = toggleOptimisticReaction([], "❤️");
    expect(r1).toEqual([{ emoji: "❤️", count: 1, reactedByMe: true }]);

    // Toggling again when count=1 removes the reaction
    const r2 = toggleOptimisticReaction(r1, "❤️");
    expect(r2).toEqual([]);

    // Toggling when partner already reacted increments count to 2
    const r3 = toggleOptimisticReaction(
      [{ emoji: "🔥", count: 1, reactedByMe: false }],
      "🔥"
    );
    expect(r3).toEqual([{ emoji: "🔥", count: 2, reactedByMe: true }]);
  });

  it("searches messages case-insensitively while ignoring deleted messages", () => {
    const list = [
      makeMsg({ id: "m1", text: "امشب بریم کافه؟" }),
      makeMsg({ id: "m2", text: "حتماً عزیزم", isDeleted: true }),
      makeMsg({ id: "m3", text: "ساعت هشت آماده باش" })
    ];
    expect(searchCoupleMessages(list, "کافه")).toEqual(["m1"]);
    expect(searchCoupleMessages(list, "عزیزم")).toEqual([]);
  });

  it("merges incremental deltas, updates edited/read states, replaces temp IDs, and removes tombstones", () => {
    const existing = [
      makeMsg({ id: "m1", text: "اول", createdAtMs: 100, updatedAtMs: 100, readByPartner: false }),
      makeMsg({ id: "m2", text: "حذف شدنی", createdAtMs: 200, updatedAtMs: 200 }),
      makeMsg({ id: "temp_99", text: "در حال ارسال", createdAtMs: 300, updatedAtMs: 300 })
    ];

    const delta = [
      makeMsg({ id: "m1", text: "اول (ویرایش)", isEdited: true, readByPartner: true, createdAtMs: 100, updatedAtMs: 400 }),
      makeMsg({ id: "m2", text: "", isDeleted: true, createdAtMs: 200, updatedAtMs: 410 }),
      makeMsg({ id: "m3_real", text: "در حال ارسال", createdAtMs: 305, updatedAtMs: 305 })
    ];

    const merged = mergeIncrementalMessages(existing, delta, "temp_99");
    expect(merged.map((m) => m.id)).toEqual(["m1", "m3_real"]);
    expect(merged[0].isEdited).toBe(true);
    expect(merged[0].readByPartner).toBe(true);
    expect(merged[0].text).toBe("اول (ویرایش)");
  });

  it("formats preview snippets across text, image, voice, and sticker kinds", () => {
    expect(formatMessagePreviewText({ kind: "image", text: "" })).toBe("📷 تصویر");
    expect(formatMessagePreviewText({ kind: "image", text: "غروب شمال" })).toBe("📷 غروب شمال");
    expect(formatMessagePreviewText({ kind: "voice", text: "", voiceDuration: 14 })).toBe("🎤 پیام صوتی (۰:۱۴)");
    expect(formatMessagePreviewText({ kind: "sticker", text: "بوس و بغل" })).toBe("✨ بوس و بغل");
  });
});
