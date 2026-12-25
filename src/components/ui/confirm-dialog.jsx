"use client";

import { AlertTriangle, HelpCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ConfirmContext = createContext(null);

/**
 * Global interactive confirmation modal matching the HireMind Figma glass system.
 * Replaces native browser `window.confirm()` / `window.alert()` everywhere in the app.
 */
export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const closeWith = useCallback((accepted) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(accepted);
  }, []);

  const confirm = useCallback((options = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        title: options.title || "Are you sure?",
        description: options.description || "Please confirm you want to continue.",
        confirmLabel: options.confirmLabel || "Confirm",
        cancelLabel: options.cancelLabel || "Cancel",
        variant: options.variant || "default", // "default" | "destructive"
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeWith(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, closeWith]);

  const isDestructive = dialog?.variant === "destructive";

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}

      {dialog ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="hm-confirm-title"
          aria-describedby="hm-confirm-desc"
          onClick={() => closeWith(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#18223a]/30 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-[18px] border border-white bg-white p-6 shadow-[0_20px_60px_rgba(24,34,58,0.18)]"
          >
            <div className="flex items-start gap-3.5">
              <span
                className={`flex size-[38px] shrink-0 items-center justify-center rounded-[11px] ${
                  isDestructive
                    ? "bg-[#fef1f2] text-[#c93446]"
                    : "bg-[#eeedff] text-[#4d48d2]"
                }`}
              >
                {isDestructive ? (
                  <AlertTriangle className="size-[18px]" />
                ) : (
                  <HelpCircle className="size-[18px]" />
                )}
              </span>
              <div className="min-w-0 space-y-1.5">
                <h2
                  id="hm-confirm-title"
                  className="text-[17px] leading-snug font-bold text-[#18223a]"
                >
                  {dialog.title}
                </h2>
                <p
                  id="hm-confirm-desc"
                  className="text-[13px] leading-relaxed text-[#526079]"
                >
                  {dialog.description}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="h-[38px] rounded-[9px] border border-[#dde4f0] bg-white px-4 text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-[#f2f5fc]"
              >
                {dialog.cancelLabel}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => closeWith(true)}
                className={`h-[38px] rounded-[9px] px-4 text-[13px] font-semibold text-white transition-opacity hover:opacity-95 ${
                  isDestructive ? "bg-[#dc2626]" : "bg-[#4d48d2]"
                }`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm must be used inside ConfirmProvider");
  }
  return ctx;
}
