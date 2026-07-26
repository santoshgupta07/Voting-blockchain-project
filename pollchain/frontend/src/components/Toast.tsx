import { useEffect, useState, createContext, useContext, useCallback, useRef } from "react";

export type ToastType = "success" | "error" | "info";
interface Toast { id: number; message: string; type: ToastType; leaving?: boolean; }

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });
export const useToast = () => useContext(ToastContext);

let _id = 0;
const DURATION = 4000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
  }, []);

  const toast = useCallback((message: string, type: ToastType = "info") => {
    const id = ++_id;
    setToasts((prev) => [...prev, { id, message, type }]);
    const timer = setTimeout(() => dismiss(id), DURATION);
    timers.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => {
    const t = timers.current;
    return () => { t.forEach(clearTimeout); };
  }, []);

  const iconMap: Record<ToastType, string> = {
    success: "✅",
    error: "❌",
    info: "ℹ️",
  };
  const colorMap: Record<ToastType, string> = {
    success: "border-green-500/40 bg-green-900/30 text-green-200",
    error:   "border-red-500/40 bg-red-900/30 text-red-200",
    info:    "border-starlight/40 bg-ink-soft text-ink-text",
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 items-end"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="alert"
            className={`toast-enter ${t.leaving ? "toast-leave" : ""} flex items-start gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-xl max-w-sm text-sm font-medium ${colorMap[t.type]}`}
          >
            <span className="text-base shrink-0">{iconMap[t.type]}</span>
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => dismiss(t.id)}
              className="text-current/60 hover:text-current shrink-0 ml-1 text-lg leading-none"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
