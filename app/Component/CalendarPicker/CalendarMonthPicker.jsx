"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function getYearsAround(currentYear, range = 10) {
  const years = [];
  for (let y = currentYear - range; y <= currentYear + range; y++) {
    years.push(y);
  }
  return years;
}

export default function CalendarMonthPicker({
  value,
  onChange,
  disabled = false,
  className = "",
  label = "Select Month",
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

    switch (e.key) {
      case "Escape":
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      case "ArrowLeft":
        e.preventDefault();
        navigateMonth(-1);
        break;
      case "ArrowRight":
        e.preventDefault();
        navigateMonth(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        navigateMonth(-3);
        break;
      case "ArrowDown":
        e.preventDefault();
        navigateMonth(3);
        break;
      case "PageUp":
        e.preventDefault();
        setViewYear((y) => y - 1);
        break;
      case "PageDown":
        e.preventDefault();
        setViewYear((y) => y + 1);
        break;
      case "Home":
        e.preventDefault();
        setViewYear(currentYear);
        setViewMonth(currentMonth);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        break;
    }
  };

  const navigateMonth = (delta) => {
    let newMonth = viewMonth + delta;
    let newYear = viewYear;
    while (newMonth < 0) { newMonth += 12; newYear -= 1; }
    while (newMonth > 11) { newMonth -= 12; newYear += 1; }
    
    if (minDate && new Date(newYear, newMonth, 1) < minDate) return;
    if (maxDate && new Date(newYear, newMonth + 1, 0) > maxDate) return;
    
    setViewMonth(newMonth);
    setViewYear(newYear);
  };

  const selectMonth = (month) => {
    if (minDate && new Date(viewYear, month, 1) < minDate) return;
    if (maxDate && new Date(viewYear, month + 1, 0) > maxDate) return;
    
    const selected = new Date(viewYear, month, 1);
    onChange?.(selected);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const selectYear = (year) => {
    if (minDate && new Date(year, viewMonth, 1) < minDate) return;
    if (maxDate && new Date(year, viewMonth + 1, 0) > maxDate) return;
    
    setViewYear(year);
  };

  const isCurrentMonth = (month) => 
    viewYear === currentYear && month === currentMonth;

  const isSelectedMonth = (month) =>
    value && viewYear === value.getFullYear() && month === value.getMonth();

  const isDisabledMonth = (month) => {
    if (minDate && new Date(viewYear, month, 1) < minDate) return true;
    if (maxDate && new Date(viewYear, month + 1, 0) > maxDate) return true;
    return false;
  };

  const formatValue = (date) => {
    if (!date) return "";
    return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  };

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
        <span className="truncate flex-1 text-left">{formatValue(value) || "Select month"}</span>
        <ChevronRight size={16} className={`text-slate-400 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label={label}
          className={`
            absolute z-50 mt-1.5 min-w-[280px] bg-white border border-slate-200 rounded-xl shadow-lg
            overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150
          `}
        >
          {/* Header with Year Selector */}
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

          {/* Month Grid */}
          <div className="grid grid-cols-3 gap-1 p-3">
            {MONTHS.map((monthName, monthIndex) => (
              <button
                key={monthIndex}
                type="button"
                onClick={() => selectMonth(monthIndex)}
                disabled={isDisabledMonth(monthIndex)}
                className={`
                  relative py-2.5 px-2 text-sm font-medium rounded-lg transition-all
                  ${isSelectedMonth(monthIndex)
                    ? "bg-primary text-white shadow-sm"
                    : isCurrentMonth(monthIndex)
                    ? "bg-slate-100 text-slate-900 ring-2 ring-inset ring-primary/30"
                    : "text-slate-600 hover:bg-slate-50"
                  }
                  ${isDisabledMonth(monthIndex) ? "opacity-30 cursor-not-allowed" : ""}
                `}
                aria-selected={isSelectedMonth(monthIndex)}
                aria-current={isCurrentMonth(monthIndex) && !isSelectedMonth(monthIndex) ? "date" : undefined}
              >
                {monthName.slice(0, 3)}
              </button>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 bg-slate-50/50">
            <button
              type="button"
              onClick={() => { setViewYear(currentYear); setViewMonth(currentMonth); }}
              className="text-xs font-medium text-primary hover:text-primary/80"
            >
              This Month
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