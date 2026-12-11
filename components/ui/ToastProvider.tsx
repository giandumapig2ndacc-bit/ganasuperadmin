"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface ToastItem {
  id: number;
  message: string;
  tone: "success" | "error";
}

interface ToastContextValue {
  pushToast: (message: string, tone?: "success" | "error") => void;
}

const ToastContext = createContext<ToastContextValue>({ pushToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current = [];
    };
  }, []);

  const pushToast = useCallback((message: string, tone: "success" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      timersRef.current = timersRef.current.filter((t) => t !== timer);
    }, 3200);
    timersRef.current.push(timer);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`animate-reveal pointer-events-auto flex items-center gap-2.5 rounded-full px-4 py-2.5 text-[12px] font-medium backdrop-blur-xl ring-1 shadow-[0_14px_34px_-12px_rgba(22,20,18,0.35)] ${
                toast.tone === "error"
                  ? "bg-[#7F1D1D]/95 text-[#FEE2E2] ring-red-300/30"
                  : "bg-[#161412]/95 text-[#F5F1E8] ring-white/15"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  toast.tone === "error" ? "bg-red-300" : "bg-[#32D583]"
                }`}
              />
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
