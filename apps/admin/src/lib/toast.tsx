import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "../components/ui";

type Tone = "success" | "error" | "info";
type Toast = { id: number; title: string; description?: string; tone: Tone };

type ToastContextValue = {
  push: (t: { title: string; description?: string; tone?: Tone }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((t: { title: string; description?: string; tone?: Tone }) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, title: t.title, description: t.description, tone: t.tone ?? "success" }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 4500);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "flex items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg shadow-slate-900/10",
              t.tone === "success" && "border-emerald-200",
              t.tone === "error" && "border-rose-200",
              t.tone === "info" && "border-sky-200",
            )}
          >
            <span
              className={cn(
                "mt-0.5 shrink-0",
                t.tone === "success" && "text-emerald-600",
                t.tone === "error" && "text-rose-600",
                t.tone === "info" && "text-sky-600",
              )}
            >
              {t.tone === "success" ? <CheckCircle2 size={18} /> : t.tone === "error" ? <TriangleAlert size={18} /> : <Info size={18} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{t.description}</p> : null}
            </div>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Dismiss"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
