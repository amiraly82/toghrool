import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { 
  formatPersianDate, toPersianDigits, gregorianToJalali, jalaliToGregorian, 
  getDaysInJalaliMonth, JALALI_MONTHS, JALALI_WEEKDAYS, getTehranDate 
} from "../utils/jalali";

export interface JalaliDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export default function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب تاریخ شمسی...",
  className = ""
}: JalaliDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const today = getTehranDate();
  const [todayJy, todayJm, todayJd] = gregorianToJalali(today.getFullYear(), today.getMonth() + 1, today.getDate());

  let initialYear = todayJy;
  let initialMonth = todayJm;

  if (value) {
    const parts = value.split("-");
    if (parts.length === 3) {
      const gy = parseInt(parts[0], 10);
      const gm = parseInt(parts[1], 10);
      const gd = parseInt(parts[2], 10);
      if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) {
        const [jy, jm] = gregorianToJalali(gy, gm, gd);
        initialYear = jy;
        initialMonth = jm;
      }
    }
  }

  const [viewYear, setViewYear] = useState(initialYear);
  const [viewMonth, setViewMonth] = useState(initialMonth);

  useEffect(() => {
    if (value) {
      const parts = value.split("-");
      if (parts.length === 3) {
        const gy = parseInt(parts[0], 10);
        const gm = parseInt(parts[1], 10);
        const gd = parseInt(parts[2], 10);
        if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) {
          const [jy, jm] = gregorianToJalali(gy, gm, gd);
          setViewYear(jy);
          setViewMonth(jm);
        }
      }
    }
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  const handleSelectDay = (dayNum: number) => {
    const [gy, gm, gd] = jalaliToGregorian(viewYear, viewMonth, dayNum);
    const dateStr = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    onChange(dateStr);
    setIsOpen(false);
  };

  const handleSelectToday = () => {
    const [gy, gm, gd] = jalaliToGregorian(todayJy, todayJm, todayJd);
    const dateStr = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    onChange(dateStr);
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange("");
    setIsOpen(false);
  };

  const toggleOpen = () => {
    if (!isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      if (spaceBelow < 340 && spaceAbove > spaceBelow) {
        setOpenUpward(true);
      } else {
        setOpenUpward(false);
      }
    }
    setIsOpen(!isOpen);
  };

  const daysInMonth = getDaysInJalaliMonth(viewYear, viewMonth);
  const [gFirstY, gFirstM, gFirstD] = jalaliToGregorian(viewYear, viewMonth, 1);
  const firstDayGDate = new Date(gFirstY, gFirstM - 1, gFirstD);
  const offset = (firstDayGDate.getDay() + 1) % 7;

  const cells: (number | null)[] = [];
  for (let i = 0; i < offset; i++) {
    cells.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    cells.push(i);
  }

  let activeJy = -1;
  let activeJm = -1;
  let activeJd = -1;
  if (value) {
    const parts = value.split("-");
    if (parts.length === 3) {
      const gy = parseInt(parts[0], 10);
      const gm = parseInt(parts[1], 10);
      const gd = parseInt(parts[2], 10);
      if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) {
        [activeJy, activeJm, activeJd] = gregorianToJalali(gy, gm, gd);
      }
    }
  }

  const yearsRange = [];
  for (let y = 1300; y <= todayJy + 10; y++) {
    yearsRange.push(y);
  }

  const handleMonthChange = (newMonth: number) => {
    setViewMonth(newMonth);
    const baseDay = activeJd > 0 ? activeJd : 1;
    const maxDay = getDaysInJalaliMonth(viewYear, newMonth);
    const clampedDay = Math.min(baseDay, maxDay);
    const [gy, gm, gd] = jalaliToGregorian(viewYear, newMonth, clampedDay);
    const dateStr = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    onChange(dateStr);
  };

  const handleYearChange = (newYear: number) => {
    setViewYear(newYear);
    const baseDay = activeJd > 0 ? activeJd : 1;
    const maxDay = getDaysInJalaliMonth(newYear, viewMonth);
    const clampedDay = Math.min(baseDay, maxDay);
    const [gy, gm, gd] = jalaliToGregorian(newYear, viewMonth, clampedDay);
    const dateStr = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    onChange(dateStr);
  };

  return (
    <div ref={containerRef} className={`relative w-full text-right ${className}`} dir="rtl">
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full px-4 py-3 bg-[#FAF6F0] hover:bg-[#EDE4FF]/35 border border-[#1F1B2E]/12 rounded-full text-xs text-[#1F1B2E] focus:outline-none flex items-center justify-between cursor-pointer transition-colors font-bold"
      >
        <span className={value ? "text-[#1F1B2E] font-bold" : "text-[#7A7485] font-medium"}>
          {value ? formatPersianDate(value) : placeholder}
        </span>
        <CalendarIcon className="w-4 h-4 text-[#7B3FE4] stroke-[2]" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: openUpward ? -8 : 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: openUpward ? -8 : 8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className={`absolute left-0 right-0 sm:left-auto w-full max-w-[344px] ${
              openUpward ? "bottom-full mb-2" : "top-full mt-2"
            } bg-[#FAF6F0] border border-[#1F1B2E]/12 rounded-[26px] p-4 sm:p-5 z-[140] text-right shadow-2xl`}
          >
            {/* Header: < Month Year > */}
            <div className="flex items-center justify-between mb-4 px-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="w-9 h-9 rounded-full border border-[#1F1B2E]/10 bg-white hover:bg-[#EDE4FF]/50 flex items-center justify-center text-[#1F1B2E] cursor-pointer transition-colors shadow-xs"
                title="ماه قبل"
              >
                <ChevronRight className="w-4 h-4 stroke-[2]" />
              </button>

              <div className="flex items-center gap-1.5">
                <select
                  value={viewMonth}
                  onChange={(e) => handleMonthChange(parseInt(e.target.value, 10))}
                  className="bg-white border border-[#1F1B2E]/10 text-xs font-bold text-[#1F1B2E] cursor-pointer focus:outline-none text-center px-2.5 py-1.5 rounded-full shadow-xs"
                >
                  {JALALI_MONTHS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>

                <select
                  value={viewYear}
                  onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
                  className="bg-white border border-[#1F1B2E]/10 text-xs font-bold text-[#1F1B2E] cursor-pointer focus:outline-none text-center px-2.5 py-1.5 rounded-full shadow-xs"
                >
                  {yearsRange.map((y) => (
                    <option key={y} value={y}>
                      {toPersianDigits(y)}
                    </option>
                  ))}
                </select>

                {(viewYear !== todayJy || viewMonth !== todayJm) && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewYear(todayJy);
                      setViewMonth(todayJm);
                    }}
                    className="px-2.5 py-1.5 bg-[#1F1B2E] text-white rounded-full text-[11px] font-bold cursor-pointer flex items-center gap-1 shrink-0"
                    title="پرش به ماه و تاریخ امروز"
                  >
                    <CalendarIcon className="w-3 h-3 stroke-[2]" />
                    <span>امروز</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                className="w-9 h-9 rounded-full border border-[#1F1B2E]/10 bg-white hover:bg-[#EDE4FF]/50 flex items-center justify-center text-[#1F1B2E] cursor-pointer transition-colors shadow-xs"
                title="ماه بعد"
              >
                <ChevronLeft className="w-4 h-4 stroke-[2]" />
              </button>
            </div>

            {/* Weekdays header */}
            <div className="grid grid-cols-7 gap-1.5 text-center mb-2.5">
              {JALALI_WEEKDAYS.map((w, idx) => (
                <span
                  key={idx}
                  className="text-[11px] font-bold text-[#7A7485]"
                >
                  {w}
                </span>
              ))}
            </div>

            {/* Day grid (Soft Pastel Squircle Tiles) */}
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {cells.map((dayNum, idx) => {
                if (dayNum === null) {
                  return <div key={`empty-${idx}`} className="aspect-square" />;
                }

                const isSelected =
                  activeJy === viewYear &&
                  activeJm === viewMonth &&
                  activeJd === dayNum;

                const isToday =
                  todayJy === viewYear &&
                  todayJm === viewMonth &&
                  todayJd === dayNum;

                return (
                  <button
                    key={`day-${dayNum}`}
                    type="button"
                    onClick={() => handleSelectDay(dayNum)}
                    className={`aspect-square rounded-[12px] border transition-colors flex flex-col items-center justify-center cursor-pointer select-none ${
                      isSelected
                        ? "bg-[#1F1B2E] border-[#1F1B2E] text-white shadow-xs"
                        : isToday
                        ? "bg-[#EDE4FF] border-[#7B3FE4]/25 text-[#7B3FE4]"
                        : "bg-white border-[#1F1B2E]/10 hover:bg-[#EDE4FF]/40 text-[#1F1B2E]"
                    }`}
                  >
                    <span className="text-xs font-bold leading-none">
                      {toPersianDigits(dayNum)}
                    </span>
                    {isToday && (
                      <span className="text-[8px] font-bold leading-none mt-0.5">
                        امروز
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Action buttons (Today, Clear) */}
            <div className="flex items-center justify-between border-t border-[#1F1B2E]/10 mt-4 pt-3 text-xs font-bold">
              <button
                type="button"
                onClick={handleSelectToday}
                className="bg-[#1F1B2E] text-white cursor-pointer py-1.5 px-3.5 rounded-full text-[11px]"
              >
                انتخاب امروز
              </button>
              {value && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="bg-white text-[#1F1B2E] border border-[#1F1B2E]/10 cursor-pointer py-1.5 px-3 rounded-full hover:bg-[#FFD8EC]/60 flex items-center gap-1 text-[11px]"
                >
                  <X className="w-3 h-3 stroke-[2]" />
                  پاک کردن
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
