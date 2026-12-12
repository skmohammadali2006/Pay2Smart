export function inr(paise: number | null | undefined, compact = false): string {
  const value = (paise ?? 0) / 100;
  if (compact && Math.abs(value) >= 10000000) return `₹${(value / 10000000).toFixed(2)}Cr`;
  if (compact && Math.abs(value) >= 100000) return `₹${(value / 100000).toFixed(2)}L`;
  if (compact && Math.abs(value) >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return dateOnly(iso);
}

export const STATUS_META: Record<string, { label: string; className: string; dot: string }> = {
  success: { label: "Success", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  processing: { label: "Processing", className: "bg-sky-50 text-sky-700 border-sky-200", dot: "bg-sky-500" },
  created: { label: "Created", className: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400" },
  failed: { label: "Failed", className: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
  refunded: { label: "Refunded", className: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500" },
  paid: { label: "Paid", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  pending: { label: "Pending", className: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500" },
  rejected: { label: "Rejected", className: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
  expired: { label: "Expired", className: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400" },
  open: { label: "Open", className: "bg-sky-50 text-sky-700 border-sky-200", dot: "bg-sky-500" },
  resolved: { label: "Resolved", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  closed: { label: "Closed", className: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400" },
  active: { label: "Active", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  blocked: { label: "Blocked", className: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
};

export function statusMeta(status: string) {
  return STATUS_META[status] ?? {
    label: status,
    className: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  };
}

export function percent(bps: number | null | undefined): string {
  return `${((bps ?? 0) / 100).toFixed(2)}%`;
}

export function initials(name: string): string {
  return (name || "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function titleCase(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
