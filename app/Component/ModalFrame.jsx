"use client";

import { useEffect, useRef } from "react";

// Modal infrastructure shared by the refund pages: fixed-div dialog (not a
// native <dialog>, which would mark SweetAlert2 inert), focus trap + restore,
// body scroll lock, backdrop click-to-close and a stack-aware Escape handler
// so only the top-most modal reacts.
const escapeStack = [];
let bodyLockCount = 0;
let previousBodyOverflow = "";

function handleDocumentKeyDown(event) {
  if (event.key !== "Escape") return;
  // Never dismiss an app modal while a SweetAlert2 dialog sits on top of it.
  if (document.querySelector(".swal2-container")) return;
  const top = escapeStack[escapeStack.length - 1];
  if (!top) return;
  event.preventDefault();
  if (!top.isDisabled()) top.close();
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export default function ModalFrame({
  onClose,
  labelledBy,
  children,
  className = "",
  closeDisabled = false,
  initialFocusSelector = "",
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);

  // Keep the latest callbacks available to the stable Escape/stack handlers
  // without reading or mutating refs during render.
  useEffect(() => {
    onCloseRef.current = onClose;
    closeDisabledRef.current = closeDisabled;
  }, [onClose, closeDisabled]);

  useEffect(() => {
    const panel = panelRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const entry = {
      close: () => onCloseRef.current?.(),
      isDisabled: () => closeDisabledRef.current,
    };

    escapeStack.push(entry);
    if (escapeStack.length === 1) {
      document.addEventListener("keydown", handleDocumentKeyDown);
    }
    if (bodyLockCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
    }
    bodyLockCount += 1;
    document.body.style.overflow = "hidden";

    const target =
      (initialFocusSelector && panel?.querySelector(initialFocusSelector)) || panel;
    const raf = window.requestAnimationFrame(() => {
      target?.focus?.({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(raf);
      const index = escapeStack.indexOf(entry);
      if (index !== -1) escapeStack.splice(index, 1);
      if (escapeStack.length === 0) {
        document.removeEventListener("keydown", handleDocumentKeyDown);
      }
      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
    // The dialog mounts once per open state; live values are read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePanelKeyDown = (event) => {
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
      (element) => element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true"
    );
    if (focusable.length === 0) {
      event.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || active === panel || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !panel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-sm sm:p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className={`notice-modal-panel flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl focus:outline-none ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
