"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function getYearsAround(currentYear, range = 10) {
  const years = [];
  for (let y = currentYear - range; y <= currentYear + range; y++) {
    years.push(y);
  }
  return years;
}

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay();
}

export default function CalendarDayPicker({
  value,
  onChange,
  disabled = false,
  className = "",
  label = "Select Date",
  minDate,
  maxDate,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => value?.getFullYear() || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => value?.getMonth() || new Date().getMonth());
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);

  const currentDate = new Date();
  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();
  const currentDay = currentDate.getDate();

  // Reset view to value when it changes
  useEffect(() => {
    if (value) {
      setViewYear(value.getFullYear());
      setViewMonth(value.getMonth());
    }
  }, [value]);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (triggerRef.current && !triggerRef.current.contains(e.target) &&
          dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    const daysInMonth = getDaysInMonth(viewYear, viewMonth);
    const selectedDay = value?.getDate() || 1;

    switch (e.key) {
      case "Escape":
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      case "ArrowLeft":
        e.preventDefault();
        navigateDay(-1);
        break;
      case "ArrowRight":
        e.preventDefault();
        navigateDay(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        navigateDay(-7);
        break;
      case "ArrowDown":
        e.preventDefault();
        navigateDay(7);
        break;
      case "PageUp":
        e.preventDefault();
        navigateMonth(-1);
        break;
      case "PageDown":
        e.preventDefault();
        navigateMonth(1);
        break;
      case "Home":
        e.preventDefault();
        goToToday();
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        selectDay(selectedDay);
        break;
    }
  };

  const navigateDay = (delta) => {
    if (!value) return;
    const daysInMonth = getDaysInMonth(viewYear, viewMonth);
    let newDay = value.getDate() + delta;
    let newMonth = viewMonth;
    let newYear = viewYear;

    while (newDay < 1) {
      newMonth -= 1;
      if (newMonth < 0) { newMonth = 11; newYear -= 1; }
      newDay += getDaysInMonth(newYear, newMonth);
    }
    while (newDay > getDaysInMonth(newYear, newMonth)) {
      newDay -= getDaysInMonth(newYear, newMonth);
      newMonth += 1;
      if (newMonth > 11) { newMonth = 0; newYear += 1; }
    }

    const newDate = new Date(newYear, newMonth, newDay);
    if (minDate && newDate < minDate) return;
    if (maxDate && newDate > maxDate) return;

    onChange?.(newDate);
    setViewYear(newYear);
    setViewMonth(newMonth);
  };

  const navigateMonth = (delta) => {
    let newMonth = viewMonth + delta;
    let newYear = viewYear;
    while (newMonth < 0) { newMonth += 12; newYear -= 1; }
    while (newMonth > 11) { newMonth -= 12; newYear += 1; }

    const daysInNewMonth = getDaysInMonth(newYear, newMonth);
    const day = Math.min(value?.getDate() || 1, daysInNewMonth);
    const newDate = new Date(newYear, newMonth, day);

    if (minDate && newDate < minDate) return;
    if (maxDate && newDate > maxDate) return;

    setViewMonth(newMonth);
    setViewYear(newYear);
  };

  const goToToday = () => {
    const today = new Date();
    if (minDate && today < minDate) return;
    if (maxDate && today > maxDate) return;
    onChange?.(today);
    setViewYear(currentYear);
    setViewMonth(currentMonth);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const selectDay = (day) => {
    const selected = new Date(viewYear, viewMonth, day);
    if (minDate && selected < minDate) return;
    if (maxDate && selected > maxDate) return;
    onChange?.(selected);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const selectYear = (year) => {
    const daysInNewMonth = getDaysInMonth(year, viewMonth);
    const day = Math.min(value?.getDate() || 1, daysInNewMonth);
    const newDate = new Date(year, viewMonth, day);
    if (minDate && newDate < minDate) return;
    if (maxDate && newDate > maxDate) return;
    setViewYear(year);
  };

  const selectMonth = (month) => {
    const daysInNewMonth = getDaysInMonth(viewYear, month);
    const day = Math.min(value?.getDate() || 1, daysInNewMonth);
    const newDate = new Date(viewYear, month, day);
    if (minDate && newDate < minDate) return;
    if (maxDate && newDate > maxDate) return;
    setViewMonth(month);
  };

  const isToday = (day) =>
    viewYear === currentYear && viewMonth === currentMonth && day === currentDay;

  const isSelectedDay = (day) =>
    value && viewYear === value.getFullYear() && viewMonth === value.getMonth() && day === value.getDate();

  const isDisabledDay = (day) => {
    const date = new Date(viewYear, viewMonth, day);
    if (minDate && date < minDate) return true;
    if (maxDate && date > maxDate) return true;
    return false;
  };

  const formatValue = (date) => {
    if (!date) return "";
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  };

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
  const prevMonthDays = getDaysInMonth(viewYear, viewMonth === 0 ? 11 : viewMonth - 1);

  // Build calendar days
  const calendarDays = [];
  
  // Previous month trailing days
  for (let i = firstDay - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    calendarDays.push({ day, isCurrentMonth: false, date: new Date(viewYear, viewMonth - 1, day) });
  }
  
  // Current month days
  for (let day = 1; day <= daysInMonth; day++) {
    calendarDays.push({ day, isCurrentMonth: true, date: new Date(viewYear, viewMonth, day) });
  }
  
  // Next month leading days
  const totalCells = calendarDays.length;
  const remainingCells = (7 - (totalCells % 7)) % 7;
  for (let day = 1; day <= remainingCells; day++) {
    calendarDays.push({ day, isCurrentMonth: false, date: new Date(viewYear, viewMonth + 1, day) });
  }

  return (
    <div className={`relative inline-flex ${className}`} ref={triggerRef}>
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={label}
        className={`
          flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700
          bg-white border border-slate-200 rounded-lg
          hover:bg-slate-50 hover:border-slate-300
          focus:outline-none focus:ring-2 focus:ring-offset-2
          disabled:opacity-50 disabled:cursor-not-allowed
          min-w-[180px] max-w-[240px]
        `}
      >
        <Calendar size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
        <span className="truncate flex-1 text-left">{formatValue(value) || "Select date"}</span>
        <ChevronRight size={16} className={`text-slate-400 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label={label}
          className={`
            absolute z-50 mt-1.5 w-[320px] bg-white border border-slate-200 rounded-xl shadow-lg
            overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150
          `}
        >
          {/* Header with Month/Year Selectors */}
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={() => navigateMonth(-1)}
              disabled={minDate && new Date(viewYear, viewMonth - 1, 1) < minDate}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-2 flex-1 justify-center">
              <select
                value={viewMonth}
                onChange={(e) => selectMonth(Number(e.target.value))}
                className="text-sm font-semibold text-slate-900 bg-transparent border-0 focus:outline-none focus:ring-1 focus:ring-inset mr-1"
                aria-label="Select month"
              >
                {MONTHS.map((m, i) => (
                  <option key={i} value={i}>{m}</option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => selectYear(Number(e.target.value))}
                className="text-sm font-semibold text-slate-900 bg-transparent border-0 focus:outline-none focus:ring-1 focus:ring-inset"
                aria-label="Select year"
              >
                {getYearsAround(currentYear, 15).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => navigateMonth(1)}
              disabled={maxDate && new Date(viewYear, viewMonth + 1, 1) > maxDate}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 px-3 py-2 text-center">
            {WEEKDAYS.map((d) => (
              <div key={d} className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">{d}</div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 px-3 pb-3">
            {calendarDays.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => item.isCurrentMonth && selectDay(item.day)}
                disabled={!item.isCurrentMonth || isDisabledDay(item.day)}
                className={`
                  aspect-square text-sm font-medium rounded-lg transition-all
                  ${isSelectedDay(item.day)
                    ? "bg-primary text-white shadow-sm"
                    : isToday(item.day)
                    ? "bg-slate-100 text-slate-900 ring-2 ring-inset ring-primary/30"
                    : item.isCurrentMonth
                    ? "text-slate-600 hover:bg-slate-50"
                    : "text-slate-300"
                  }
                  ${isDisabledDay(item.day) ? "opacity-30 cursor-not-allowed" : ""}
                `}
                aria-selected={isSelectedDay(item.day)}
                aria-current={isToday(item.day) && !isSelectedDay(item.day) ? "date" : undefined}
                aria-disabled={!item.isCurrentMonth || isDisabledDay(item.day)}
              >
                {item.day}
              </button>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 bg-slate-50/50">
            <button
              type="button"
              onClick={goToToday}
              className="text-xs font-medium text-primary hover:text-primary/80"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}