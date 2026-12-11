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
              className={`animate-reveal pointer-events-auto flex items-center gap-2.5 rounded-full px-4 py-2.5 text-[12px] font-medium backdrop-blur-xl ring-1 ${
                toast.tone === "error"
                  ? "bg-red-950/90 text-red-200 ring-red-400/30"
                  : "bg-[#0a1322]/90 text-[#f4f7fb] ring-[#f5a524]/30"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  toast.tone === "error" ? "bg-red-400" : "bg-[#32d583]"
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
