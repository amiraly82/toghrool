import React from "react";
import { ArrowLeft } from "lucide-react";
import { ToghroolArtwork } from "./ToghroolMascot";

export const LEX = {
  canvas: "#FAF6F0",
  ink: "#1F1B2E",
  muted: "#7C758C",
  beige: "#F2ECE1",
  yellow: "#FFF0B3",
  orchid: "#FFD8EC",
  orange: "#FFE5D9",
  sky: "#C9F0FF",
  periwinkle: "#EDE4FF",
  green: "#CCF7D1",
  tipBlue: "#C9F0FF"
};

const WAVE_COLORS = ["#EDE4FF", "#FFD8EC", "#FFF0B3", "#CCF7D1", "#C9F0FF"];

/**
 * Soft pastel ribbon strip without harsh ink outlines.
 */
export const LexWaveStrip: React.FC<{ className?: string; colors?: string[]; flip?: boolean }> = ({
  className = "h-5",
  colors = WAVE_COLORS,
  flip = false
}) => {
  const W = 600;
  const H = 36;
  const n = colors.length;
  const stops = [0, 0.36, 0.52, 0.68, 0.84, 1].slice(0, n + 1).map((s) => s * W);
  const edge = (x: number) => `M ${x + 14} ${H} C ${x + 18} ${H}, ${x + 10} 0, ${x} 0`;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={`block w-full ${className}`}
      style={flip ? { transform: "scaleY(-1)" } : undefined}
      aria-hidden="true"
    >
      {colors.map((c, i) => {
        const x0 = stops[i];
        if (i === 0) return <rect key={i} x="0" y="0" width={W} height={H} fill={c} />;
        return <path key={i} d={`${edge(x0)} L ${W} 0 L ${W} ${H} Z`} fill={c} />;
      })}
    </svg>
  );
};

export const LexWaveBands: React.FC<{ className?: string; colors?: string[]; center: string }> = ({
  className = "h-24",
  colors = [LEX.sky, LEX.green, LEX.orange, LEX.periwinkle],
  center
}) => {
  const bands = (side: "l" | "r") =>
    colors.map((c, i) => {
      const x = side === "l" ? 20 + i * 26 : 580 - i * 26;
      const dir = side === "l" ? 1 : -1;
      const w = 200;
      return (
        <path
          key={side + i}
          d={
            side === "l"
              ? `M 0 0 L ${x} 0 C ${x + 22 * dir} 25, ${x - 18 * dir} 50, ${x} 75 S ${x + 18 * dir} 125, ${x} 150 L 0 150 Z`
              : `M ${w * 3} 0 L ${x} 0 C ${x + 22 * dir} 25, ${x - 18 * dir} 50, ${x} 75 S ${x + 18 * dir} 125, ${x} 150 L ${w * 3} 150 Z`
          }
          fill={c}
        />
      );
    });
  return (
    <svg viewBox="0 0 600 150" preserveAspectRatio="none" className={`block w-full ${className}`} aria-hidden="true">
      <rect x="0" y="0" width="600" height="150" fill={center} />
      {[...bands("l")].reverse()}
      {[...bands("r")].reverse()}
    </svg>
  );
};

export const LexSectionHeader: React.FC<{
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}> = ({ title, actionLabel, onAction, className = "" }) => (
  <div className={`mb-3 ${className}`} dir="rtl">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[17px] font-black text-[#1F1B2E] leading-tight">{title}</h2>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1 text-[12px] font-bold text-[#7C758C] hover:text-[#1F1B2E] cursor-pointer"
        >
          <span>{actionLabel}</span>
          <ArrowLeft className="w-4 h-4 stroke-[2]" />
        </button>
      )}
    </div>
  </div>
);

/** Clean Mobile Segmented Pill Switcher */
export const LexUnderlineTabs: React.FC<{
  tabs: { id: string; label: string; count?: number; dot?: boolean }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, active, onChange, className = "" }) => (
  <div className={`bg-[#EFEAE1] p-1 rounded-full flex items-center gap-1 ${className}`} dir="rtl">
    {tabs.map((t) => {
      const isActive = t.id === active;
      return (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`flex-1 py-2.5 px-3 rounded-full text-[13px] transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            isActive
              ? "bg-white text-[#1F1B2E] font-bold shadow-[0_4px_12px_-4px_rgba(31,27,46,0.12)]"
              : "text-[#7C758C] font-medium hover:text-[#1F1B2E]"
          }`}
        >
          <span>{t.label}</span>
          {typeof t.count === "number" && (
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full ${
                isActive ? "bg-[#EDE4FF] text-[#7B3FE4]" : "bg-black/5 text-[#7C758C]"
              }`}
            >
              {t.count.toLocaleString("fa-IR")}
            </span>
          )}
          {t.dot && <span className="w-2 h-2 rounded-full bg-[#FF7E6B]" />}
        </button>
      );
    })}
  </div>
);

/** Soft Bento Empty State featuring the Toghrool Mascot */
export const LexEmptyState: React.FC<{
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  accent?: string;
}> = ({ title, body, actionLabel, onAction, accent = "#7B3FE4" }) => (
  <div
    className="bg-white rounded-[28px] px-6 py-8 text-center shadow-[0_12px_32px_-14px_rgba(31,27,46,0.08)]"
    dir="rtl"
  >
    <div className="w-28 h-28 mx-auto mb-3 animate-float">
      <ToghroolArtwork slotId="empty_wishlist" mood="sleepy" className="w-full h-full" />
    </div>
    <h3 className="text-[19px] font-black text-[#1F1B2E] leading-tight">{title}</h3>
    <p className="text-[13px] text-[#7C758C] mt-2 leading-relaxed max-w-xs mx-auto font-medium">{body}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 px-6 py-3 rounded-full text-[13px] font-bold text-white cursor-pointer active:scale-[0.97] transition-all shadow-md"
        style={{ backgroundColor: accent }}
      >
        {actionLabel}
      </button>
    )}
  </div>
);
