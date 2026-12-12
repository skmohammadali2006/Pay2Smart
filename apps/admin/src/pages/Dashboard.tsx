import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CircleDollarSign,
  Headphones,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { inr, timeAgo, statusMeta, titleCase } from "../lib/format";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Spinner, StatCard, Tabs } from "../components/ui";

type Daily = { day: string; orders: number; gmv_paise: number; revenue_paise: number };
type Metrics = {
  gmv_paise: number;
  orders: number;
  success_orders: number;
  failed_orders: number;
  success_rate: number;
  revenue_paise: number;
  cashback_paise: number;
  topups_paise: number;
  new_users: number;
  pending_topups: number;
  open_tickets: number;
  wallet_float_paise: number;
  daily: Daily[];
  recent_orders: Array<{
    id: string;
    order_no: number;
    amount_paise: number;
    status: string;
    created_at: string;
    full_name: string | null;
    phone: string;
    category_name: string;
  }>;
  top_services: Array<{ id: string; name: string; orders: number; gmv_paise: number }>;
};

function buildSeries(daily: Daily[], days: number): Daily[] {
  const map = new Map(daily.map((d) => [d.day, d]));
  const out: Daily[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    out.push(map.get(key) ?? { day: key, orders: 0, gmv_paise: 0, revenue_paise: 0 });
  }
  return out;
}

function AreaChart({ data }: { data: Daily[] }) {
  const width = 760;
  const height = 210;
  const pad = { top: 18, right: 8, bottom: 22, left: 8 };
  const max = Math.max(...data.map((d) => d.gmv_paise), 1);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const step = data.length > 1 ? innerW / (data.length - 1) : innerW;
  const points = data.map((d, i) => {
    const x = pad.left + i * step;
    const y = pad.top + innerH - (d.gmv_paise / max) * innerH;
    return [x, y] as const;
  });
  const line = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${points.at(-1)?.[0] ?? pad.left},${pad.top + innerH} L${pad.left},${pad.top + innerH} Z`;
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[210px] w-full" role="img" aria-label="Daily GMV chart">
      <defs>
        <linearGradient id="gmvFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line
          key={f}
          x1={pad.left}
          x2={width - pad.right}
          y1={pad.top + innerH * f}
          y2={pad.top + innerH * f}
          stroke="#E2E8F0"
          strokeDasharray={f === 1 ? undefined : "3 5"}
        />
      ))}
      <path d={area} fill="url(#gmvFill)" />
      <path d={line} fill="none" stroke="#059669" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={data[i].gmv_paise > 0 ? 2.4 : 0} fill="#059669" />
      ))}
      {data.map((d, i) =>
        i % labelEvery === 0 ? (
          <text key={d.day} x={pad.left + i * step} y={height - 4} textAnchor="middle" fontSize="9" fill="#94A3B8">
            {new Date(`${d.day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function DashboardPage() {
  const [days, setDays] = useState(30);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    supabase
      .rpc("admin_metrics", { p_days: days })
      .then(({ data, error: rpcError }) => {
        if (cancelled) return;
        if (rpcError) setError(rpcError.message);
        else {
          setError(null);
          setMetrics(data as Metrics);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days, refreshKey]);

  const series = useMemo(() => buildSeries(metrics?.daily ?? [], days), [metrics, days]);
  const topMax = Math.max(...(metrics?.top_services ?? []).map((s) => s.orders), 1);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Overview"
        title="Business at a glance"
        subtitle="Payments, wallet float and customer activity across every service."
        action={
          <>
            <Tabs
              tabs={[
                { id: "7", label: "7 days" },
                { id: "30", label: "30 days" },
                { id: "90", label: "90 days" },
              ]}
              active={String(days)}
              onChange={(id) => setDays(Number(id))}
            />
            <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={() => setRefreshKey((k) => k + 1)}>
              Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <Card className="mb-5 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
          <p className="mt-1 text-xs text-rose-600">
            If this says the function does not exist, apply the migrations and confirm your staff row exists.
          </p>
        </Card>
      ) : null}

      {loading && !metrics ? (
        <Spinner label="Loading metrics…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="GMV"
              value={inr(metrics?.gmv_paise, true)}
              hint={`${metrics?.success_orders ?? 0} successful orders`}
              icon={<TrendingUp size={18} />}
            />
            <StatCard
              label="Net revenue"
              value={inr(metrics?.revenue_paise, true)}
              hint={`After ${inr(metrics?.cashback_paise, true)} cashback`}
              icon={<CircleDollarSign size={18} />}
              tone="sky"
            />
            <StatCard
              label="Wallet top-ups"
              value={inr(metrics?.topups_paise, true)}
              hint={`${metrics?.pending_topups ?? 0} awaiting approval`}
              icon={<Wallet size={18} />}
              tone="amber"
            />
            <StatCard
              label="Wallet float"
              value={inr(metrics?.wallet_float_paise, true)}
              hint="Customer balances held"
              icon={<Banknote size={18} />}
              tone="slate"
            />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
            <Card>
              <CardHeader
                title="GMV trend"
                subtitle="Successful payment value per day"
                action={
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Period GMV</p>
                    <p className="text-sm font-bold text-slate-900">{inr(metrics?.gmv_paise)}</p>
                  </div>
                }
              />
              <div className="px-4 pb-4 pt-2">
                <AreaChart data={series} />
              </div>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Orders</p>
                  <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                    <ShoppingBag size={17} />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-extrabold">{metrics?.orders ?? 0}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <ArrowUpRight size={13} className="text-emerald-600" /> {metrics?.success_orders ?? 0} successful
                </p>
              </Card>
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Success rate</p>
                  <span className="rounded-lg bg-sky-50 p-2 text-sky-600">
                    <TrendingUp size={17} />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-extrabold">{metrics?.success_rate ?? 0}%</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <ArrowDownRight size={13} className="text-rose-500" /> {metrics?.failed_orders ?? 0} failed / refunded
                </p>
              </Card>
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">New customers</p>
                  <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
                    <UserPlus size={17} />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-extrabold">{metrics?.new_users ?? 0}</p>
                <p className="mt-1 text-xs text-slate-500">In the last {days} days</p>
              </Card>
              <Link to="/support" className="block">
                <Card className="h-full p-5 transition-colors hover:border-emerald-200">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Support</p>
                    <span className="rounded-lg bg-rose-50 p-2 text-rose-600">
                      <Headphones size={17} />
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold">{metrics?.open_tickets ?? 0}</p>
                  <p className="mt-1 text-xs text-slate-500">Open tickets need a reply</p>
                </Card>
              </Link>
            </div>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
            <Card>
              <CardHeader
                title="Recent orders"
                subtitle="Latest payments across all services"
                action={
                  <Link to="/orders" className="text-xs font-semibold text-emerald-700 hover:underline">
                    View all
                  </Link>
                }
              />
              {metrics?.recent_orders?.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                        <th className="px-5 py-2.5 font-semibold">Order</th>
                        <th className="px-3 py-2.5 font-semibold">Customer</th>
                        <th className="px-3 py-2.5 font-semibold">Service</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                        <th className="px-5 py-2.5 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.recent_orders.map((o) => (
                        <tr key={o.id} className="border-b border-slate-50 last:border-0">
                          <td className="px-5 py-3">
                            <Link to={`/orders?q=${o.order_no}`} className="font-semibold text-slate-800 hover:text-emerald-700">
                              #{o.order_no}
                            </Link>
                            <p className="text-[11px] text-slate-400">{timeAgo(o.created_at)}</p>
                          </td>
                          <td className="px-3 py-3">
                            <p className="max-w-[130px] truncate text-xs font-medium text-slate-700">
                              {o.full_name || "Customer"}
                            </p>
                            <p className="text-[11px] text-slate-400">{o.phone}</p>
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-600">{o.category_name}</td>
                          <td className="px-3 py-3 text-right text-xs font-bold">{inr(o.amount_paise)}</td>
                          <td className="px-5 py-3 text-right">
                            <Badge status={o.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  icon={<ShoppingBag size={18} />}
                  title="No orders yet"
                  description="Payments made in the mobile app will appear here in real time."
                />
              )}
            </Card>

            <Card>
              <CardHeader title="Top services" subtitle="By order volume" />
              {metrics?.top_services?.length ? (
                <div className="space-y-3.5 p-5">
                  {metrics.top_services.map((s, i) => (
                    <div key={s.id}>
                      <div className="mb-1 flex items-center justify-between gap-3">
                        <p className="truncate text-xs font-semibold text-slate-700">
                          <span className="mr-1.5 text-slate-400">{i + 1}.</span>
                          {s.name}
                        </p>
                        <p className="shrink-0 text-[11px] text-slate-500">
                          {s.orders} · {inr(s.gmv_paise, true)}
                        </p>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.max(4, (s.orders / topMax) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Nothing yet" description="Service performance appears after the first payments." />
              )}
              <div className="border-t border-slate-100 px-5 py-3">
                <p className="text-[11px] text-slate-500">
                  Statuses are <span className="font-semibold text-slate-700">{titleCase("success")}</span>,{" "}
                  failed or refunded. Refunds return to the customer wallet automatically.
                </p>
              </div>
            </Card>
          </div>

          {(metrics?.pending_topups ?? 0) > 0 ? (
            <Card className="mt-5 flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/60 p-4">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-amber-100 p-2 text-amber-700">
                  <Wallet size={17} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-amber-900">
                    {metrics?.pending_topups} top-up{metrics?.pending_topups === 1 ? "" : "s"} need review
                  </p>
                  <p className="text-xs text-amber-700">Verify the UTR in your bank account before crediting the wallet.</p>
                </div>
              </div>
              <Link to="/topups">
                <Button size="sm" variant="secondary">Review top-ups</Button>
              </Link>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
