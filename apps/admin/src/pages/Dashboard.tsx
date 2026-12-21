import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, RefreshCw, ShoppingBag, Wallet } from "lucide-react";
import { supabase } from "../lib/supabase";
import { inr, timeAgo, titleCase } from "../lib/format";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Spinner, Tabs, TableWrap } from "../components/ui";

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
  const height = 190;
  const pad = { top: 14, right: 9, bottom: 23, left: 9 };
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
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  return (
    <div className="admin-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily successful order value trend">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={pad.left}
            x2={width - pad.right}
            y1={pad.top + innerH * f}
            y2={pad.top + innerH * f}
            stroke="var(--color-rule)"
            strokeDasharray={f === 1 ? undefined : "2 5"}
          />
        ))}
        <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map(([x, y], i) => (
          data[i].gmv_paise > 0 ? <circle key={data[i].day} cx={x} cy={y} r="2.8" fill="var(--color-accent)" /> : null
        ))}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.day} x={pad.left + i * step} y={height - 3} textAnchor="middle" fontSize="10" fill="var(--color-muted)">
              {new Date(`${d.day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </text>
          ) : null,
        )}
      </svg>
    </div>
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
        title="Business at a glance"
        subtitle="Payments, wallet balances and customer activity across every service."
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
            <Button variant="outline" size="sm" icon={<RefreshCw size={13} />} onClick={() => setRefreshKey((k) => k + 1)}>
              Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700" role="alert">
          <strong>Dashboard metrics could not be loaded.</strong>
          <p className="mt-1 text-xs">{error}</p>
          <p className="mt-1 text-xs">Check the admin metrics function and staff permissions.</p>
        </Card>
      ) : null}

      {loading && !metrics ? (
        <Spinner label="Loading dashboard records" />
      ) : (
        <div className="admin-dashboard-grid">
          <div className="admin-dashboard-main">
            <Card>
              <CardHeader
                title="Gross merchandise value"
                subtitle={`Daily GMV for the last ${days} days`}
                action={
                  <div className="text-right">
                    <p className="text-[10px] text-slate-500">Period total</p>
                    <p className="font-mono text-sm font-semibold tabular-nums text-slate-100">{inr(metrics?.gmv_paise)}</p>
                  </div>
                }
              />
              <AreaChart data={series} />
            </Card>

            <Card>
              <CardHeader
                title="Recent orders"
                subtitle="Latest payments across all services"
                action={<Link to="/orders" className="text-xs font-semibold text-amber-400 hover:underline">View all orders</Link>}
              />
              {metrics?.recent_orders?.length ? (
                <TableWrap>
                  <table>
                    <thead>
                      <tr>
                        <th className="text-left">Order</th>
                        <th className="text-left">Customer</th>
                        <th className="text-left">Service</th>
                        <th className="text-right">Amount</th>
                        <th className="text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.recent_orders.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <Link to={`/orders?q=${o.order_no}`} className="font-semibold text-slate-100 hover:text-amber-300">
                              #{o.order_no}
                            </Link>
                            <p className="mt-1 text-[10px] text-slate-500">{timeAgo(o.created_at)}</p>
                          </td>
                          <td>
                            <p className="max-w-[150px] truncate text-slate-200">{o.full_name || "Customer"}</p>
                            <p className="mt-1 text-[10px] text-slate-500">{o.phone}</p>
                          </td>
                          <td>{o.category_name}</td>
                          <td className="text-right font-mono tabular-nums text-slate-100">{inr(o.amount_paise)}</td>
                          <td className="text-right"><Badge status={o.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <EmptyState
                  icon={<ShoppingBag size={17} />}
                  title="No orders yet"
                  description="Payments made in the mobile app will appear here."
                />
              )}
            </Card>
          </div>

          <aside className="admin-dashboard-aside">
            <Card>
              <CardHeader title="Operational queue" subtitle="Work that may need a staff action" />
              <Link to="/topups" className="admin-ops-link">
                <span>
                  <strong>Top-ups awaiting review</strong>
                  <small>Verify the UTR before crediting a wallet.</small>
                </span>
                <span className="admin-ops-count">{metrics?.pending_topups ?? 0}</span>
              </Link>
              <Link to="/support" className="admin-ops-link">
                <span>
                  <strong>Open support tickets</strong>
                  <small>Customer conversations waiting for a reply.</small>
                </span>
                <span className="admin-ops-count">{metrics?.open_tickets ?? 0}</span>
              </Link>
            </Card>

            <Card>
              <CardHeader title="Financial ledger" subtitle="Actual totals returned by the admin metrics query" />
              <dl className="admin-metric-ledger">
                <div className="admin-metric-row">
                  <dt>GMV</dt>
                  <dd>{inr(metrics?.gmv_paise, true)}</dd>
                </div>
                <div className="admin-metric-row">
                  <div>
                    <dt>Net revenue</dt>
                    <p className="mt-1 text-[10px] text-slate-500">After {inr(metrics?.cashback_paise, true)} cashback</p>
                  </div>
                  <dd>{inr(metrics?.revenue_paise, true)}</dd>
                </div>
                <div className="admin-metric-row">
                  <div>
                    <dt>Wallet top-ups</dt>
                    <p className="mt-1 text-[10px] text-slate-500">Money added to customer wallets</p>
                  </div>
                  <dd>{inr(metrics?.topups_paise, true)}</dd>
                </div>
                <div className="admin-metric-row">
                  <div>
                    <dt>Wallet float</dt>
                    <p className="mt-1 text-[10px] text-slate-500">Current customer balances</p>
                  </div>
                  <dd>{inr(metrics?.wallet_float_paise, true)}</dd>
                </div>
              </dl>
            </Card>

            <Card>
              <CardHeader title="Service performance" subtitle="Ranked by order volume" />
              {metrics?.top_services?.length ? (
                <div>
                  {metrics.top_services.map((s, i) => (
                    <div key={s.id} className="border-b border-slate-200 px-4 py-3 last:border-0">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="min-w-0 truncate text-xs font-semibold text-slate-200">
                          <span className="mr-2 font-mono text-slate-500">{String(i + 1).padStart(2, "0")}</span>
                          {s.name}
                        </p>
                        <p className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                          {s.orders} orders
                        </p>
                      </div>
                      <div className="h-1 overflow-hidden bg-slate-900">
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${Math.max(2, (s.orders / topMax) * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-right font-mono text-[10px] tabular-nums text-slate-500">{inr(s.gmv_paise, true)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No service activity" description="Service performance appears after the first orders." />
              )}
            </Card>

            <Card>
              <CardHeader title="Activity summary" subtitle={`Last ${days} days`} />
              <dl className="admin-metric-ledger">
                <div className="admin-metric-row"><dt>Orders</dt><dd>{metrics?.orders ?? 0}</dd></div>
                <div className="admin-metric-row"><dt>Successful orders</dt><dd>{metrics?.success_orders ?? 0}</dd></div>
                <div className="admin-metric-row"><dt>Failed or refunded</dt><dd>{metrics?.failed_orders ?? 0}</dd></div>
                <div className="admin-metric-row"><dt>Success rate</dt><dd>{metrics?.success_rate ?? 0}%</dd></div>
                <div className="admin-metric-row"><dt>New customers</dt><dd>{metrics?.new_users ?? 0}</dd></div>
              </dl>
              <div className="border-t border-slate-200 px-4 py-3 text-[10px] text-slate-500">
                {titleCase("success")} means the provider completed the payment.
              </div>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
