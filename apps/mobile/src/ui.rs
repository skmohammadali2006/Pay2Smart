use dioxus::prelude::*;

use crate::api::{civil_from_days, now_ms};

pub const APP_CSS: &str = r#"
:root {
  --navy: #081A2B;
  --navy-2: #102E45;
  --ink: #0B1728;
  --emerald: #0BA678;
  --emerald-2: #17C995;
  --emerald-dark: #047857;
  --emerald-soft: #E8FAF3;
  --amber: #F5A623;
  --amber-soft: #FFF7E8;
  --bg: #F4F7F9;
  --card: #FFFFFF;
  --text: #0C1B2A;
  --muted: #68798C;
  --line: #E8EEF3;
  --line-strong: #DCE6EE;
  --rose: #E2475F;
  --rose-soft: #FFF0F3;
  --sky: #1479B8;
  --sky-soft: #EAF6FD;
  --radius: 24px;
  --shadow-sm: 0 2px 8px rgba(8, 26, 43, .035);
  --shadow: 0 14px 34px rgba(8, 26, 43, .07), 0 2px 6px rgba(8, 26, 43, .03);
  --shadow-lg: 0 26px 60px rgba(8, 26, 43, .13), 0 6px 16px rgba(8, 26, 43, .05);
  --ease: cubic-bezier(.22, 1, .36, 1);
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body {
  margin: 0; padding: 0; min-height: 100%;
  background: #E8EDF1;
  color: var(--text);
  font-family: "SF Pro Display", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
}
body { overscroll-behavior-y: none; }
button, input, select, textarea { font-family: inherit; }
button { -webkit-user-select: none; user-select: none; }
a { color: inherit; text-decoration: none; }
img { max-width: 100%; }

.app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 520px;
  min-height: 100dvh;
  margin: 0 auto;
  background:
    radial-gradient(70% 28% at 100% 0%, rgba(11,166,120,.075), transparent 60%),
    radial-gradient(60% 22% at 0% 8%, rgba(245,166,35,.055), transparent 60%),
    var(--bg);
  padding-bottom: calc(104px + env(safe-area-inset-bottom));
  overflow-x: hidden;
}

/* ----------------------------- motion ----------------------------- */
.page-in, .screen { animation: pageIn .42s var(--ease) both; }
@keyframes pageIn {
  from { opacity: 0; transform: translateY(10px) scale(.995); }
  to { opacity: 1; transform: none; }
}
.screen > * { animation: rise .5s var(--ease) both; }
.screen > *:nth-child(1) { animation-delay: .015s; }
.screen > *:nth-child(2) { animation-delay: .045s; }
.screen > *:nth-child(3) { animation-delay: .075s; }
.screen > *:nth-child(4) { animation-delay: .105s; }
.screen > *:nth-child(5) { animation-delay: .135s; }
.screen > *:nth-child(6) { animation-delay: .165s; }
.screen > *:nth-child(7) { animation-delay: .195s; }
@keyframes rise {
  from { opacity: 0; transform: translateY(9px); }
  to { opacity: 1; transform: none; }
}
@keyframes shimmer { 0% { background-position: -240% 0; } 100% { background-position: 240% 0; } }
@keyframes floaty { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@keyframes pulseRing { 0% { box-shadow: 0 0 0 0 rgba(11,166,120,.32); } 70% { box-shadow: 0 0 0 18px rgba(11,166,120,0); } 100% { box-shadow: 0 0 0 0 rgba(11,166,120,0); } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes splashBar { 0% { width: 8%; } 55% { width: 72%; } 100% { width: 96%; } }
@keyframes glowDrift { 0%,100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(-14px,10px,0) scale(1.08); } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
}

.screen { flex: 1; padding: 0 18px 30px; }
.screen.flush { padding: 0 0 26px; }

/* ----------------------------- top bar ----------------------------- */
.topbar {
  display: flex; align-items: center; gap: 12px;
  padding: calc(15px + env(safe-area-inset-top)) 18px 14px;
  position: sticky; top: 0; z-index: 30;
  background: linear-gradient(180deg, rgba(244,247,249,.97) 60%, rgba(244,247,249,0));
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
}
.topbar h1 { margin: 0; font-size: 21px; font-weight: 800; letter-spacing: -.45px; }
.topbar p { margin: 2px 0 0; font-size: 10.5px; color: var(--muted); letter-spacing: .01em; }
.topbar .grow { flex: 1; min-width: 0; }
.icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 41px; height: 41px; border-radius: 14px; border: 1px solid var(--line);
  background: rgba(255,255,255,.86); color: #33475B; cursor: pointer; flex: none;
  box-shadow: var(--shadow-sm);
  transition: transform .16s var(--ease), background .16s ease, border-color .16s ease;
}
.icon-btn:active { transform: scale(.92); background: #fff; }
.icon-btn.ghost { border: none; background: transparent; box-shadow: none; }
.icon-btn.dark { background: rgba(255,255,255,.12); border-color: rgba(255,255,255,.15); color: #fff; }

.brandmark {
  display: inline-flex; align-items: center; justify-content: center;
  width: 43px; height: 43px; border-radius: 15px; background: var(--navy); flex: none;
  box-shadow: 0 10px 22px rgba(8,26,43,.22); position: relative; overflow: hidden;
}
.brandmark::after {
  content: ""; position: absolute; inset: -40% -20% auto auto; width: 40px; height: 40px;
  border-radius: 50%; background: rgba(23,201,149,.35); filter: blur(8px);
}
.brandmark svg { width: 23px; height: 23px; position: relative; z-index: 1; }

/* ----------------------------- hero ----------------------------- */
.hero {
  position: relative; overflow: hidden; border-radius: 26px; padding: 21px;
  background:
    radial-gradient(120% 150% at 100% -10%, #1E5877 0%, #123A53 35%, var(--navy) 82%);
  color: #fff;
  box-shadow: 0 22px 48px rgba(8,26,43,.25), inset 0 1px 0 rgba(255,255,255,.09);
  isolation: isolate;
}
.hero::before {
  content: ""; position: absolute; width: 220px; height: 220px; right: -80px; top: -110px;
  border-radius: 50%; background: radial-gradient(circle, rgba(23,201,149,.34), transparent 68%);
  animation: glowDrift 9s ease-in-out infinite;
}
.hero::after {
  content: ""; position: absolute; width: 150px; height: 150px; left: -60px; bottom: -84px;
  border-radius: 50%; background: radial-gradient(circle, rgba(245,166,35,.2), transparent 70%);
}
.hero > * { position: relative; z-index: 1; }
.hero .eyebrow {
  font-size: 9.5px; font-weight: 750; letter-spacing: .18em; text-transform: uppercase;
  color: #7FE6C4; display: flex; align-items: center; gap: 6px;
}
.hero .balance { font-size: 37px; font-weight: 800; letter-spacing: -1.6px; margin: 5px 0 0; }
.hero .balance small { font-size: 15px; font-weight: 600; letter-spacing: 0; color: rgba(255,255,255,.55); margin-left: 4px; }
.hero .hero-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
.hero .hero-sub { margin: 4px 0 0; font-size: 10.5px; color: rgba(255,255,255,.62); }
.hero-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 999px;
  background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.08);
  font-size: 9.5px; font-weight: 700; color: #C9F7E6; backdrop-filter: blur(6px);
}
.wallet-hero { margin-top: 2px; }

/* ----------------------------- sections ----------------------------- */
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 24px 2px 12px; }
.section-head h2 { margin: 0; font-size: 14.5px; font-weight: 800; letter-spacing: -.15px; }
.section-head .link { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 750; color: var(--emerald-dark); cursor: pointer; background: none; border: 0; padding: 3px; }
.section-head .hint { font-size: 9.5px; color: var(--muted); }

/* ----------------------------- cards ----------------------------- */
.card {
  background: var(--card); border: 1px solid rgba(232,238,243,.95); border-radius: var(--radius);
  box-shadow: var(--shadow); position: relative;
}
.card.pad { padding: 17px; }
.card.tight { border-radius: 18px; }
.card.pay-card { border-color: #DDF1E8; box-shadow: 0 18px 42px rgba(11,166,120,.09), var(--shadow-sm); }

/* ----------------------------- services ----------------------------- */
.grid-services { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 6px; }
.service {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  background: none; border: 0; cursor: pointer; padding: 2px; color: inherit;
  transition: transform .18s var(--ease);
}
.service:active { transform: scale(.93); }
.service .bubble {
  position: relative; display: flex; align-items: center; justify-content: center;
  width: 54px; height: 54px; border-radius: 19px;
  background: linear-gradient(160deg, #FFFFFF 0%, #F7FAFC 100%);
  border: 1px solid var(--line); box-shadow: 0 8px 18px rgba(8,26,43,.06);
  color: var(--navy-2);
  transition: transform .2s var(--ease), box-shadow .2s ease;
}
.service:active .bubble { transform: translateY(-2px); box-shadow: 0 12px 24px rgba(8,26,43,.09); }
.service .bubble.tint {
  background: linear-gradient(160deg, #F0FDF8, var(--emerald-soft)); border-color: #D2F0E4; color: var(--emerald-dark);
}
.service .label { font-size: 10px; font-weight: 650; color: #3A4C5F; text-align: center; line-height: 1.22; max-width: 76px; }
.service .badge-dot {
  position: absolute; top: -5px; right: -6px; background: linear-gradient(135deg, #FFC65C, var(--amber));
  color: #4A2A00; font-size: 7.5px; font-weight: 850; padding: 2px 5px; border-radius: 999px;
  border: 2px solid var(--bg); letter-spacing: .02em;
}

/* ----------------------------- banners ----------------------------- */
.banner {
  position: relative; overflow: hidden; border-radius: 21px; padding: 17px 19px; color: #fff;
  background: linear-gradient(120deg, #0BA678 0%, #07805E 52%, #0B3B4C 120%);
  box-shadow: 0 16px 34px rgba(11,166,120,.2);
  transition: transform .18s var(--ease);
}
.banner:active { transform: scale(.985); }
.banner::before {
  content: ""; position: absolute; width: 160px; height: 160px; right: -50px; top: -70px;
  border-radius: 50%; background: rgba(255,255,255,.14);
}
.banner::after {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(100deg, transparent 30%, rgba(255,255,255,.13) 45%, transparent 60%);
  background-size: 240% 100%; animation: shimmer 7s linear infinite;
}
.banner .t { position: relative; font-size: 13.5px; font-weight: 800; letter-spacing: -.1px; z-index: 1; display: flex; align-items: center; gap: 6px; }
.banner .s { position: relative; font-size: 10.5px; color: rgba(255,255,255,.8); margin-top: 4px; line-height: 1.45; z-index: 1; }
.announce {
  display: flex; gap: 9px; align-items: flex-start; padding: 12px 14px; border-radius: 16px;
  background: linear-gradient(120deg, #FFFAF0, var(--amber-soft)); border: 1px solid #F9E3B8;
  font-size: 11px; line-height: 1.5; color: #7A4B00; margin-top: 14px;
}

/* ----------------------------- buttons ----------------------------- */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 51px; padding: 0 18px; border-radius: 16px; border: 1px solid transparent;
  font-size: 13.5px; font-weight: 750; cursor: pointer; width: 100%; letter-spacing: -.05px;
  transition: transform .16s var(--ease), opacity .15s ease, box-shadow .2s ease;
  position: relative; overflow: hidden;
}
.btn:active { transform: scale(.977); }
.btn[disabled] { opacity: .48; cursor: not-allowed; transform: none; }
.btn.primary { background: var(--navy); color: #fff; box-shadow: 0 12px 26px rgba(8,26,43,.22); }
.btn.emerald {
  background: linear-gradient(135deg, var(--emerald-2) 0%, var(--emerald) 62%, #078A65 100%);
  color: #fff; box-shadow: 0 14px 30px rgba(11,166,120,.28);
}
.btn.emerald::after {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(100deg, transparent 35%, rgba(255,255,255,.22) 50%, transparent 65%);
  background-size: 260% 100%; animation: shimmer 6s linear infinite; pointer-events: none;
}
.btn.soft { background: var(--emerald-soft); color: var(--emerald-dark); border-color: #D2F0E3; }
.btn.outline { background: #fff; border-color: var(--line-strong); color: #22374B; box-shadow: var(--shadow-sm); }
.btn.ghost { background: transparent; color: #4E6175; min-height: 40px; }
.btn.danger { background: linear-gradient(135deg, #F1667C, var(--rose)); color: #fff; box-shadow: 0 12px 26px rgba(226,71,95,.22); }
.btn.sm { min-height: 40px; width: auto; padding: 0 14px; font-size: 11.5px; border-radius: 13px; }
.btn-row { display: flex; gap: 10px; }
.btn-row .btn { flex: 1; }
.btn-spinner {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35);
  border-top-color: #fff; animation: spin .7s linear infinite; display: inline-block;
}

/* ----------------------------- forms ----------------------------- */
.field { display: block; margin-bottom: 14px; }
.field > .label {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-bottom: 7px; font-size: 11.5px; font-weight: 750; color: #405467;
}
.input, .select, .textarea {
  width: 100%; min-height: 53px; padding: 13px 15px; border-radius: 15px;
  border: 1.5px solid var(--line-strong); background: #fff; color: var(--text);
  font-size: 15px; font-weight: 650; outline: none; appearance: none;
  transition: border-color .18s ease, box-shadow .18s ease, background .18s ease;
}
.input::placeholder, .textarea::placeholder { color: #A6B3C0; font-weight: 500; }
.input:focus, .select:focus, .textarea:focus { border-color: var(--emerald); box-shadow: 0 0 0 4px rgba(11,166,120,.12); background: #FEFFFE; }
.input[disabled] { background: #F2F6F9; color: #94A3B2; }
.textarea { min-height: 112px; resize: vertical; font-weight: 500; line-height: 1.52; }
.hint { margin-top: 5px; font-size: 10.5px; color: var(--muted); line-height: 1.45; }
.row { display: flex; gap: 10px; }
.row > * { flex: 1; min-width: 0; }
.input-icon { position: relative; }
.input-icon > svg { position: absolute; left: 15px; top: 50%; transform: translateY(-50%); color: #8A9AA9; pointer-events: none; }
.input.with-icon { padding-left: 45px; padding-right: 46px; }
.input-action {
  position: absolute; right: 7px; top: 50%; transform: translateY(-50%);
  width: 39px; height: 39px; border: 0; background: transparent; color: #7C8B99;
  display: flex; align-items: center; justify-content: center; border-radius: 11px; cursor: pointer;
}
.input-action:active { background: #F2F6F9; }
.label-link { border: 0; background: none; color: var(--emerald-dark); font-size: 10.5px; font-weight: 750; padding: 0; cursor: pointer; }
.readonly-field {
  display: flex; align-items: center; gap: 9px; min-height: 51px; padding: 0 14px;
  border-radius: 15px; border: 1.5px dashed var(--line-strong); background: #F8FAFC;
  color: #52667A; font-size: 13px; font-weight: 600;
}
.readonly-field .pill { margin-left: auto; }
.reset-box { margin-top: 10px; padding: 13px; border-radius: 16px; background: #F7FAFC; border: 1px solid var(--line); }
.reset-title { font-size: 12px; font-weight: 800; margin-bottom: 2px; }

/* ----------------------------- chips ----------------------------- */
.chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
.chips::-webkit-scrollbar { display: none; }
.chip {
  flex: none; padding: 9px 14px; border-radius: 999px; border: 1px solid var(--line-strong);
  background: #fff; font-size: 11px; font-weight: 750; color: #52667A; cursor: pointer;
  box-shadow: var(--shadow-sm); transition: all .16s var(--ease);
}
.chip:active { transform: scale(.96); }
.chip.active { background: var(--navy); border-color: var(--navy); color: #fff; box-shadow: 0 8px 18px rgba(8,26,43,.18); }
.chip.tint { background: var(--emerald-soft); border-color: #D2F0E3; color: var(--emerald-dark); }

/* ----------------------------- operator / plans ----------------------------- */
.operator-row { display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 8px; scrollbar-width: none; }
.operator-row::-webkit-scrollbar { display: none; }
.operator {
  flex: none; display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 70px;
  padding: 11px 8px 9px; border-radius: 17px; border: 1.5px solid var(--line); background: #fff;
  cursor: pointer; transition: all .17s var(--ease); box-shadow: var(--shadow-sm);
}
.operator.active { border-color: var(--emerald); background: #F4FDF9; box-shadow: 0 9px 20px rgba(11,166,120,.12); transform: translateY(-1px); }
.operator .mark { display: flex; align-items: center; justify-content: center; width: 39px; height: 39px; border-radius: 13px; color: #fff; font-size: 11px; font-weight: 800; letter-spacing: -.2px; }
.operator .name { font-size: 9.5px; font-weight: 750; color: #52667A; max-width: 66px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.plan-list { display: flex; flex-direction: column; gap: 10px; }
.plan {
  display: flex; align-items: stretch; gap: 12px; width: 100%; text-align: left;
  padding: 15px; border-radius: 18px; border: 1.5px solid var(--line); background: #fff;
  cursor: pointer; transition: all .18s var(--ease); box-shadow: var(--shadow-sm);
}
.plan:active { transform: scale(.988); }
.plan.active { border-color: var(--emerald); background: #F5FDF9; box-shadow: 0 12px 26px rgba(11,166,120,.13); }
.plan .price { font-size: 18.5px; font-weight: 800; letter-spacing: -.6px; white-space: nowrap; }
.plan .meta { font-size: 11.5px; font-weight: 750; color: #33475B; margin-top: 2px; }
.plan .desc { font-size: 10.5px; color: var(--muted); margin-top: 3px; line-height: 1.45; }
.plan .right { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; justify-content: center; gap: 4px; }
.pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; font-size: 8.5px; font-weight: 850; background: var(--emerald-soft); color: var(--emerald-dark); letter-spacing: .02em; }
.pill.grey { background: #F1F5F9; color: #64748B; }
.pill.amber { background: var(--amber-soft); color: #8A5A00; }

/* ----------------------------- lists ----------------------------- */
.list { display: flex; flex-direction: column; }
.list-item {
  display: flex; align-items: center; gap: 12px; padding: 14px 4px;
  border-bottom: 1px solid #EFF3F7; background: none; border-left: 0; border-right: 0; border-top: 0;
  width: 100%; text-align: left; color: inherit; cursor: pointer;
  transition: background .15s ease, transform .15s var(--ease);
}
.list-item:active { background: #FAFCFD; }
.list-item:last-child { border-bottom: 0; }
.list-icon { display: flex; align-items: center; justify-content: center; width: 41px; height: 41px; border-radius: 14px; background: #F1F5F9; color: #475569; flex: none; }
.list-icon.emerald { background: var(--emerald-soft); color: var(--emerald-dark); }
.list-icon.amber { background: var(--amber-soft); color: #B45309; }
.list-icon.rose { background: var(--rose-soft); color: var(--rose); }
.list-body { flex: 1; min-width: 0; }
.list-title { font-size: 13px; font-weight: 750; color: #1B2D40; }
.list-sub { font-size: 10.5px; color: var(--muted); margin-top: 2px; line-height: 1.35; }
.list-right { text-align: right; flex: none; }
.amount { font-size: 13px; font-weight: 800; }
.amount.in { color: var(--emerald-dark); }
.amount.out { color: #334155; }

/* ----------------------------- status ----------------------------- */
.status { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; font-size: 8.5px; font-weight: 850; text-transform: uppercase; letter-spacing: .05em; }
.status.success, .status.paid, .status.active, .status.resolved { background: var(--emerald-soft); color: var(--emerald-dark); }
.status.processing, .status.open, .status.pending { background: var(--sky-soft); color: var(--sky); }
.status.failed, .status.rejected, .status.blocked { background: var(--rose-soft); color: var(--rose); }
.status.refunded, .status.created, .status.closed { background: #F1F5F9; color: #64748B; }

/* ----------------------------- summary ----------------------------- */
.summary { background: #fff; border: 1px solid var(--line); border-radius: 20px; padding: 6px 16px; box-shadow: var(--shadow-sm); }
.summary-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid #F0F4F8; font-size: 12px; }
.summary-row:last-child { border-bottom: 0; }
.summary-row .k { color: var(--muted); }
.summary-row .v { font-weight: 750; text-align: right; max-width: 62%; overflow-wrap: anywhere; }
.summary-row.total .k { color: #0F172A; font-weight: 800; }
.summary-row.total .v { font-size: 17px; font-weight: 800; letter-spacing: -.4px; }

/* ----------------------------- alerts ----------------------------- */
.alert { display: flex; gap: 9px; align-items: flex-start; padding: 12px 13px; border-radius: 15px; font-size: 11.5px; line-height: 1.5; margin-bottom: 14px; }
.alert.error { background: var(--rose-soft); border: 1px solid #FBCFD6; color: #9F1239; }
.alert.success { background: var(--emerald-soft); border: 1px solid #C9EEDF; color: #065F46; }
.alert.info { background: var(--sky-soft); border: 1px solid #C7E9F8; color: #075985; }
.alert.warn { background: var(--amber-soft); border: 1px solid #F8E3B9; color: #7A4B00; }

/* ----------------------------- bottom nav ----------------------------- */
.bottom-nav {
  position: fixed; bottom: calc(12px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
  width: calc(100% - 24px); max-width: 496px; z-index: 40;
  display: flex; justify-content: space-around; align-items: center;
  padding: 7px 8px;
  background: rgba(255,255,255,.9); backdrop-filter: blur(22px) saturate(160%); -webkit-backdrop-filter: blur(22px) saturate(160%);
  border: 1px solid rgba(255,255,255,.85);
  border-radius: 24px;
  box-shadow: 0 18px 45px rgba(8,26,43,.18), 0 2px 8px rgba(8,26,43,.05);
}
.nav-item {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px;
  padding: 7px 12px; border: 0; background: none; color: #93A1B0;
  font-size: 8.5px; font-weight: 750; cursor: pointer; border-radius: 16px;
  transition: color .18s ease, background .18s ease, transform .18s var(--ease);
}
.nav-item:active { transform: scale(.94); }
.nav-item.active { color: var(--navy); background: linear-gradient(160deg, #F2FBF7, #E9FAF3); }
.nav-item.active .nav-dot { background: var(--emerald); }
.nav-dot { width: 4px; height: 4px; border-radius: 50%; background: transparent; margin-top: 1px; }

/* ----------------------------- tabs / tpin ----------------------------- */
.tabs { display: flex; gap: 4px; padding: 4px; border-radius: 15px; background: #EBF0F4; }
.tab { flex: 1; padding: 9px 10px; border: 0; border-radius: 12px; background: transparent; font-size: 11px; font-weight: 750; color: #64748B; cursor: pointer; transition: all .16s ease; }
.tab.active { background: #fff; color: var(--navy); box-shadow: 0 2px 7px rgba(11,31,51,.08); }

.tpin { display: flex; gap: 10px; justify-content: center; margin: 18px 0 10px; }
.tpin-box {
  width: 54px; height: 62px; display: flex; align-items: center; justify-content: center;
  border-radius: 17px; border: 1.5px solid var(--line-strong); background: #fff;
  font-size: 24px; font-weight: 800; color: var(--navy);
  transition: all .18s var(--ease);
}
.tpin-box.filled { border-color: var(--emerald); background: #F5FDF9; box-shadow: 0 8px 18px rgba(11,166,120,.12); transform: translateY(-2px); }

/* ----------------------------- empty/loading ----------------------------- */
.empty { padding: 36px 18px; text-align: center; }
.empty .icon-wrap { width: 56px; height: 56px; margin: 0 auto 13px; border-radius: 19px; background: #EDF2F6; display: flex; align-items: center; justify-content: center; color: #64748B; }
.empty h3 { margin: 0 0 4px; font-size: 13px; font-weight: 800; }
.empty p { margin: 0; font-size: 11px; color: var(--muted); line-height: 1.55; }
.loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 44px 20px; color: var(--muted); font-size: 12px; }
.spinner { width: 22px; height: 22px; border-radius: 50%; border: 2.5px solid #DBE3EB; border-top-color: var(--emerald); animation: spin .8s linear infinite; }

/* ----------------------------- sheet ----------------------------- */
.sheet-backdrop { position: fixed; inset: 0; z-index: 60; background: rgba(8,20,32,.46); backdrop-filter: blur(3px); display: flex; align-items: flex-end; justify-content: center; }
.sheet { width: 100%; max-width: 520px; max-height: 88dvh; overflow-y: auto; background: var(--bg); border-radius: 26px 26px 0 0; padding: 8px 18px calc(22px + env(safe-area-inset-bottom)); animation: slideUp .26s var(--ease) both; box-shadow: 0 -20px 50px rgba(8,20,32,.2); }
@keyframes slideUp { from { transform: translateY(30px); opacity: .6; } to { transform: none; opacity: 1; } }
.sheet-grip { width: 42px; height: 4px; border-radius: 999px; background: #CBD5E1; margin: 8px auto 14px; }
.sheet h3 { margin: 0 0 4px; font-size: 16px; font-weight: 800; }
.sheet .sheet-sub { margin: 0 0 16px; font-size: 11px; color: var(--muted); line-height: 1.45; }

/* ----------------------------- auth ----------------------------- */
.auth-page { min-height: 100dvh; display: flex; flex-direction: column; background: #F7FAFC; }
.auth-visual {
  position: relative; overflow: hidden; padding: calc(24px + env(safe-area-inset-top)) 24px 40px;
  background:
    radial-gradient(120% 120% at 100% 0%, #1B5876 0%, #0F3550 38%, var(--navy) 82%);
  color: #fff; border-radius: 0 0 38px 38px;
  box-shadow: 0 24px 50px rgba(8,26,43,.22);
}
.auth-glow { position: absolute; border-radius: 50%; filter: blur(6px); pointer-events: none; }
.auth-glow.one { width: 240px; height: 240px; right: -90px; top: -110px; background: radial-gradient(circle, rgba(23,201,149,.38), transparent 68%); animation: glowDrift 10s ease-in-out infinite; }
.auth-glow.two { width: 160px; height: 160px; left: -70px; bottom: -90px; background: radial-gradient(circle, rgba(245,166,35,.22), transparent 70%); }
.auth-top { display: flex; align-items: center; gap: 10px; position: relative; z-index: 1; }
.auth-logo { width: 44px; height: 44px; border-radius: 15px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.14); display: flex; align-items: center; justify-content: center; backdrop-filter: blur(8px); }
.auth-brand { font-size: 15px; font-weight: 800; letter-spacing: -.2px; }
.auth-secure { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; font-size: 9px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; color: #B9F5E0; background: rgba(255,255,255,.09); padding: 6px 9px; border-radius: 999px; }
.auth-title { position: relative; z-index: 1; margin: 30px 0 0; font-size: 33px; line-height: 1.08; letter-spacing: -1.3px; font-weight: 800; }
.auth-tagline { position: relative; z-index: 1; margin: 9px 0 0; font-size: 12px; color: rgba(255,255,255,.68); line-height: 1.5; }
.auth-pills { position: relative; z-index: 1; display: flex; gap: 6px; flex-wrap: wrap; margin-top: 20px; }
.auth-pills span { font-size: 9.5px; font-weight: 650; color: rgba(255,255,255,.82); padding: 6px 10px; border-radius: 999px; background: rgba(255,255,255,.09); border: 1px solid rgba(255,255,255,.1); }
.auth-sheet {
  flex: 1; margin-top: -22px; position: relative; z-index: 2;
  background: #F7FAFC; border-radius: 30px 30px 0 0; padding: 18px 22px 30px;
  animation: rise .5s var(--ease) both;
}
.seg { display: flex; gap: 4px; padding: 4px; border-radius: 16px; background: #EAEFF4; }
.seg-item { flex: 1; padding: 11px 10px; border: 0; border-radius: 13px; background: transparent; font-size: 11.5px; font-weight: 750; color: #64748B; cursor: pointer; transition: all .2s var(--ease); }
.seg-item.active { background: #fff; color: var(--navy); box-shadow: 0 5px 14px rgba(8,26,43,.09); }
.seg-item[disabled] { opacity: .45; }
.auth-submit { margin-top: 18px; min-height: 54px; font-size: 14px; }
.auth-legal { margin-top: 18px; font-size: 10px; line-height: 1.6; color: #8A99A7; text-align: center; }
.legal-link { border: 0; background: none; padding: 0; font-size: 10px; font-weight: 750; color: var(--emerald-dark); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }

/* ----------------------------- wallet top-up ----------------------------- */
.pay-head { display: flex; align-items: center; gap: 12px; }
.pay-amount {
  margin-top: 14px; padding: 14px 16px; border-radius: 18px;
  background: linear-gradient(120deg, #F0FDF8, #F7FFFC); border: 1px solid #D9F2E7;
  display: flex; align-items: center; justify-content: space-between;
}
.pay-amount strong { font-size: 24px; font-weight: 800; letter-spacing: -.8px; color: #06614A; }
.pay-label { font-size: 10px; text-transform: uppercase; letter-spacing: .1em; font-weight: 750; color: #3C7A65; }
.upi-grid { display: flex; gap: 14px; align-items: flex-start; margin-top: 14px; }
.qr-wrap { width: 132px; height: 132px; flex: none; border-radius: 18px; border: 1px solid var(--line); background: #fff; padding: 8px; box-shadow: var(--shadow-sm); display: flex; align-items: center; justify-content: center; }
.qr-img { width: 100%; height: 100%; object-fit: contain; border-radius: 12px; }
.qr-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; text-align: center; color: #93A2B1; font-size: 8.5px; line-height: 1.3; }
.upi-info { flex: 1; min-width: 0; }
.upi-name { font-size: 12.5px; font-weight: 750; margin: 2px 0 6px; }
.copy-row.big { font-size: 12px; gap: 6px; }
.proof-title { font-size: 13px; font-weight: 800; margin-bottom: 12px; }
.upload-box {
  display: flex; align-items: center; gap: 12px; width: 100%; text-align: left;
  padding: 13px 14px; border-radius: 17px; border: 1.5px dashed var(--line-strong);
  background: #FAFCFD; color: #405467; cursor: pointer;
  transition: all .18s var(--ease);
}
.upload-box:active { transform: scale(.99); }
.upload-box.has-file { border-style: solid; border-color: #C9EEDF; background: #F3FDF9; }
.upload-icon { width: 40px; height: 40px; border-radius: 13px; background: #EFF4F7; display: flex; align-items: center; justify-content: center; color: #6B7D8E; flex: none; }
.upload-icon.done { background: var(--emerald); color: #fff; }
.upload-copy { flex: 1; min-width: 0; }
.upload-title { font-size: 12px; font-weight: 750; }
.upload-sub { font-size: 9.5px; color: var(--muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.steps { display: flex; flex-direction: column; gap: 9px; }
.step { display: flex; align-items: flex-start; gap: 11px; padding: 11px 13px; border-radius: 16px; background: rgba(255,255,255,.72); border: 1px solid var(--line); }
.step-n { width: 23px; height: 23px; border-radius: 8px; background: var(--navy); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; flex: none; }
.step strong { display: block; font-size: 11.5px; font-weight: 800; }
.step span { display: block; font-size: 9.5px; color: var(--muted); margin-top: 1px; line-height: 1.35; }

/* ----------------------------- legal ----------------------------- */
.legal-hero { display: flex; gap: 14px; align-items: flex-start; padding: 20px; border-radius: 24px; background: linear-gradient(135deg, #0D2C43, #081A2B); color: #fff; box-shadow: var(--shadow-lg); position: relative; overflow: hidden; }
.legal-hero::after { content: ""; position: absolute; width: 150px; height: 150px; right: -50px; top: -70px; border-radius: 50%; background: radial-gradient(circle, rgba(23,201,149,.3), transparent 68%); }
.legal-badge { width: 42px; height: 42px; border-radius: 14px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.13); display: flex; align-items: center; justify-content: center; flex: none; color: #8BEBCB; }
.legal-kicker { font-size: 9px; letter-spacing: .16em; text-transform: uppercase; font-weight: 750; color: #7FE6C4; }
.legal-hero h1 { margin: 3px 0 0; font-size: 22px; letter-spacing: -.6px; }
.legal-hero p { margin: 5px 0 0; font-size: 9.5px; color: rgba(255,255,255,.6); line-height: 1.45; }
.legal-card { margin-top: 14px; padding: 20px; border-radius: 24px; background: #fff; border: 1px solid var(--line); box-shadow: var(--shadow); }
.legal-lead { margin: 0 0 14px; font-size: 13px; line-height: 1.72; font-weight: 600; color: #23384C; }
.legal-p { margin: 0 0 14px; font-size: 12px; line-height: 1.78; color: #4E6175; }
.legal-p:last-child { margin-bottom: 0; }
.legal-foot { display: flex; gap: 8px; align-items: center; justify-content: center; margin-top: 18px; color: var(--muted); font-size: 10px; text-align: center; }

/* ----------------------------- misc ----------------------------- */
.success-ring { width: 86px; height: 86px; border-radius: 50%; background: var(--emerald-soft); display: flex; align-items: center; justify-content: center; margin: 18px auto; border: 1px solid #C9EEDF; animation: pulseRing 1.8s ease-out 1; }
.success-ring .inner { width: 60px; height: 60px; border-radius: 50%; background: linear-gradient(135deg, var(--emerald-2), var(--emerald)); color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 12px 26px rgba(11,166,120,.34); }
.fail-ring { background: var(--rose-soft); border-color: #FBCFD6; }
.fail-ring .inner { background: linear-gradient(135deg, #F1667C, var(--rose)); box-shadow: 0 12px 26px rgba(226,71,95,.26); }
.inline-amount { display: flex; align-items: center; gap: 6px; border: 1.5px solid var(--line-strong); border-radius: 15px; padding: 0 14px; background: #fff; min-height: 54px; }
.inline-amount span { font-size: 16px; font-weight: 800; color: #64748B; }
.inline-amount input { flex: 1; border: 0; outline: none; font-size: 18px; font-weight: 750; background: transparent; min-width: 0; }
.amount-quick { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.avatar { width: 47px; height: 47px; border-radius: 16px; background: linear-gradient(140deg, #153E5A, var(--navy)); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 800; flex: none; box-shadow: 0 8px 18px rgba(8,26,43,.2); }
.profile-row { display: flex; align-items: center; gap: 12px; }
.profile-card { overflow: hidden; }
.profile-card::after { content: ""; position: absolute; width: 170px; height: 170px; right: -80px; top: -100px; border-radius: 50%; background: radial-gradient(circle, rgba(11,166,120,.09), transparent 70%); pointer-events: none; }
.muted { color: var(--muted); }
.small { font-size: 10.5px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.copy-row { display: inline-flex; align-items: center; gap: 5px; color: var(--emerald-dark); font-weight: 800; font-size: 11px; cursor: pointer; border: 0; background: none; padding: 0; }
.copy-row:active { opacity: .6; }
.divider { height: 1px; background: #EDF1F5; margin: 14px 0; }
.notice-card { background: linear-gradient(120deg, #FFF9EC, #FFF3D6); border: 1px solid #F7E2B2; border-radius: 17px; padding: 13px 14px; font-size: 10.5px; line-height: 1.55; color: #7A4B00; }
.whatsapp-btn { background: linear-gradient(135deg, #2EEA7A, #1FBF5B); color: #073B1F; box-shadow: 0 12px 26px rgba(31,191,91,.25); }
.mt-2 { margin-top: 8px; } .mt-3 { margin-top: 12px; } .mt-4 { margin-top: 16px; } .mt-5 { margin-top: 20px; }
.mb-2 { margin-bottom: 8px; } .mb-3 { margin-bottom: 12px; } .mb-4 { margin-bottom: 16px; }
.full { width: 100%; }
.text-center { text-align: center; }
.hide { display: none; }
.toast {
  position: fixed; bottom: calc(94px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
  width: calc(100% - 36px); max-width: 484px; z-index: 80;
  background: linear-gradient(135deg, #123B56, var(--navy)); color: #fff; border-radius: 16px;
  padding: 13px 15px; font-size: 11.5px; font-weight: 600;
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  box-shadow: 0 18px 40px rgba(8,26,43,.32); animation: rise .24s var(--ease) both;
  border: 1px solid rgba(255,255,255,.08);
}
.toast-x { opacity: .55; font-size: 16px; }

/* ----------------------------- splash ----------------------------- */
.splash-app { background: var(--navy); padding-bottom: 0; }
.splash {
  position: relative; overflow: hidden; flex: 1; min-height: 100dvh;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0;
  background: radial-gradient(110% 90% at 100% 0%, #1B5876 0%, #0E3249 40%, var(--navy) 80%);
  color: #fff;
}
.splash-orb { position: absolute; border-radius: 50%; filter: blur(3px); }
.splash-orb.one { width: 280px; height: 280px; top: -120px; right: -110px; background: radial-gradient(circle, rgba(23,201,149,.34), transparent 68%); animation: glowDrift 8s ease-in-out infinite; }
.splash-orb.two { width: 220px; height: 220px; bottom: -110px; left: -100px; background: radial-gradient(circle, rgba(245,166,35,.18), transparent 70%); }
.splash-mark { position: relative; z-index: 1; animation: floaty 3.4s ease-in-out infinite; }
.splash-logo {
  width: 86px; height: 86px; border-radius: 28px; display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14);
  box-shadow: 0 24px 50px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.14);
  backdrop-filter: blur(10px);
}
.splash-title { position: relative; z-index: 1; margin-top: 20px; font-size: 25px; font-weight: 800; letter-spacing: -.8px; }
.splash-sub { position: relative; z-index: 1; margin-top: 5px; font-size: 11px; color: rgba(255,255,255,.6); letter-spacing: .02em; }
.splash-bar { position: relative; z-index: 1; width: 140px; height: 3px; border-radius: 999px; background: rgba(255,255,255,.12); overflow: hidden; margin-top: 30px; }
.splash-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #17C995, #F5A623); animation: splashBar 1.15s var(--ease) both; }

@media (min-width: 700px) {
  body { background: #DDE5EB; }
  .app { min-height: 100dvh; box-shadow: 0 0 80px rgba(8,26,43,.16); }
}
"#;

pub fn inr(paise: i64) -> String {
    let negative = paise < 0;
    let value = paise.unsigned_abs();
    let rupees = value / 100;
    let paise_part = value % 100;
    let digits = rupees.to_string();
    let grouped = group_indian(&digits);
    let sign = if negative { "-" } else { "" };
    if paise_part == 0 {
        format!("{sign}₹{grouped}")
    } else {
        format!("{sign}₹{grouped}.{paise_part:02}")
    }
}

fn group_indian(digits: &str) -> String {
    if digits.len() <= 3 {
        return digits.to_string();
    }
    let (head, tail) = digits.split_at(digits.len() - 3);
    let mut parts = Vec::new();
    let mut rest = head;
    while rest.len() > 2 {
        let split = rest.len() - 2;
        parts.push(rest[split..].to_string());
        rest = &rest[..split];
    }
    parts.push(rest.to_string());
    parts.reverse();
    format!("{},{tail}", parts.join(","))
}

/// Parse a rupee amount typed by the customer into paise. Accepts "1,299.50".
pub fn parse_rupees(input: &str) -> Option<i64> {
    let cleaned: String = input
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    if cleaned.is_empty() {
        return None;
    }
    let mut parts = cleaned.split('.');
    let rupees: i64 = parts.next()?.parse().ok()?;
    let paise = parts.next().unwrap_or("0");
    let paise_digits: String = paise.chars().take(2).collect();
    let paise_val: i64 = if paise_digits.is_empty() {
        0
    } else if paise_digits.len() == 1 {
        paise_digits.parse::<i64>().ok()? * 10
    } else {
        paise_digits.parse().ok()?
    };
    Some(rupees * 100 + paise_val)
}

pub fn input_rupees(paise: i64) -> String {
    if paise % 100 == 0 {
        (paise / 100).to_string()
    } else {
        format!("{}.{:02}", paise / 100, paise % 100)
    }
}

pub fn parse_iso_epoch(iso: &str) -> Option<i64> {
    let date = iso.get(0..10)?;
    let time = iso.get(11..19).unwrap_or("00:00:00");
    let mut d = date.split('-');
    let year: i64 = d.next()?.parse().ok()?;
    let month: i64 = d.next()?.parse().ok()?;
    let day: i64 = d.next()?.parse().ok()?;
    let mut t = time.split(':');
    let hh: i64 = t.next()?.parse().ok()?;
    let mm: i64 = t.next()?.parse().ok()?;
    let ss: i64 = t.next().unwrap_or("0").parse().ok()?;
    Some(days_from_civil(year, month, day) * 86_400 + hh * 3600 + mm * 60 + ss)
}

pub fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn human_time(iso: Option<&str>) -> String {
    let Some(text) = iso else {
        return String::new();
    };
    let Some(epoch) = parse_iso_epoch(text) else {
        return text.to_string();
    };
    let now = now_ms() / 1000;
    let diff = now - epoch;
    if diff < 60 {
        return "Just now".to_string();
    }
    if diff < 3600 {
        return format!("{}m ago", diff / 60);
    }
    if diff < 86_400 {
        return format!("{}h ago", diff / 3600);
    }
    if diff < 6 * 86_400 {
        return format!("{}d ago", diff / 86_400);
    }
    let (y, m, d) = civil_from_days(epoch.div_euclid(86_400));
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    format!("{d} {} {y}", MONTHS[(m as usize).saturating_sub(1).min(11)])
}

pub fn human_datetime(iso: Option<&str>) -> String {
    let Some(text) = iso else {
        return String::new();
    };
    let Some(epoch) = parse_iso_epoch(text) else {
        return text.to_string();
    };
    let (y, m, d) = civil_from_days(epoch.div_euclid(86_400));
    let rem = epoch.rem_euclid(86_400);
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    format!(
        "{d} {} {y}, {:02}:{:02}",
        MONTHS[(m as usize).saturating_sub(1).min(11)],
        rem / 3600,
        (rem % 3600) / 60
    )
}

pub fn status_class(status: &str) -> &'static str {
    match status {
        "success" | "paid" | "active" | "resolved" => "success",
        "processing" | "open" | "pending" => "processing",
        "failed" | "rejected" | "blocked" => "failed",
        _ => "refunded",
    }
}

pub fn status_label(status: &str) -> String {
    match status {
        "success" => "Success".into(),
        "processing" => "Processing".into(),
        "failed" => "Refunded".into(),
        "refunded" => "Refunded".into(),
        "paid" => "Paid".into(),
        "pending" => "Pending".into(),
        "open" => "Open".into(),
        "resolved" => "Resolved".into(),
        "closed" => "Closed".into(),
        other => {
            let mut chars = other.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        }
    }
}

/// Minimal, reliable line icons in the Lucide style.
#[component]
pub fn Icon(name: String, #[props(default = 20)] size: i32) -> Element {
    let paths: &[&str] = match name.as_str() {
        "home" => &["M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"],
        "receipt" => &[
            "M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z",
            "M9 8h6",
            "M9 12h6",
            "M9 16h4",
        ],
        "wallet" => &[
            "M3 7a2 2 0 0 1 2-2h13a3 3 0 0 1 3 3v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
            "M3 9h15",
            "M17 13h.01",
        ],
        "headset" => &[
            "M4 14v-2a8 8 0 0 1 16 0v2",
            "M4 14a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2z",
            "M20 14a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2z",
            "M18 18a3 3 0 0 1-3 3h-2",
        ],
        "user" => &[
            "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
            "M4 21a8 8 0 0 1 16 0",
        ],
        "smartphone" => &[
            "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z",
            "M11 18h2",
        ],
        "car" => &[
            "M5 17h14",
            "M6 17l-1-5 2-5h10l2 5-1 5",
            "M6 12h12",
            "M7 17v2",
            "M17 17v2",
        ],
        "satellite" => &[
            "M4 10a10 10 0 0 1 10 10",
            "M4 4a16 16 0 0 1 16 16",
            "M11 13l-6 6",
            "M8 16l2 2",
        ],
        "plug" => &["M12 2v6", "M8 8h8v4a4 4 0 0 1-8 0z", "M12 16v6"],
        "zap" => &["M13 2 4 14h6l-1 8 9-12h-6l1-8z"],
        "credit-card" => &["M3 5h18v14H3z", "M3 10h18", "M7 15h2"],
        "landmark" => &[
            "M3 22h18",
            "M5 18v-7",
            "M9 18v-7",
            "M15 18v-7",
            "M19 18v-7",
            "M12 2 3 7h18z",
        ],
        "flame" => &[
            "M12 2c3 4 6 7 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 2 0 2-3 2-5 0-1 0-3-1-4.5z",
        ],
        "phone" => &[
            "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c1 .3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z",
        ],
        "wifi" => &[
            "M5 12.5a10 10 0 0 1 14 0",
            "M8.5 16a5 5 0 0 1 7 0",
            "M2 9a15 15 0 0 1 20 0",
            "M12 20h.01",
        ],
        "droplets" => &["M12 2.7 6.6 8.2a7.7 7.7 0 1 0 10.8 0z"],
        "tv" => &["M3 5h18v12H3z", "M8 21h8", "M12 17v4"],
        "shield" => &[
            "M12 2 4 5v6c0 5 3.4 9.2 8 11 4.6-1.8 8-6 8-11V5z",
            "m9 12 2 2 4-4",
        ],
        "train" => &[
            "M6 3h12a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2z",
            "M4 9h16",
            "M8 21l2-3",
            "M16 21l-2-3",
        ],
        "gift" => &[
            "M4 8h16v13H4z",
            "M2 8h20v4H2z",
            "M12 8v13",
            "M12 8c-4 0-5-2-5-3.5S9 2 12 8z",
            "M12 8c4 0 5-2 5-3.5S15 2 12 8z",
        ],
        "building" => &[
            "M5 22V4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v18",
            "M16 8h3a2 2 0 0 1 2 2v12",
            "M2 22h20",
            "M9 7h3",
            "M9 11h3",
            "M9 15h3",
        ],
        "users" => &[
            "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
            "M2 21a7 7 0 0 1 14 0",
            "M16 3.5a4 4 0 0 1 0 7.4",
            "M19 14a7 7 0 0 1 3 6",
        ],
        "graduation" => &[
            "M2 9l10-5 10 5-10 5z",
            "M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5",
            "M22 9v6",
        ],
        "heart" => &[
            "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8z",
            "M3.5 12h4l1.5-3 3 6 1.5-3h6",
        ],
        "ticket" => &[
            "M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 0 0-6V6H3z",
            "M13 6v2",
            "M13 11v2",
            "M13 16v2",
        ],
        "arrow-left" => &["M19 12H5", "M12 19l-7-7 7-7"],
        "arrow-right" => &["M5 12h14", "M12 5l7 7-7 7"],
        "chevron-right" => &["M9 18l6-6-6-6"],
        "chevron-down" => &["M6 9l6 6 6-6"],
        "plus" => &["M12 5v14", "M5 12h14"],
        "check" => &["M20 6 9 17l-5-5"],
        "x" => &["M18 6 6 18", "M6 6l12 12"],
        "copy" => &["M9 9h11v11H9z", "M5 15H4V4h11v1"],
        "send" => &["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
        "logout" => &[
            "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
            "M16 17l5-5-5-5",
            "M21 12H9",
        ],
        "bell" => &[
            "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9",
            "M13.7 21a2 2 0 0 1-3.4 0",
        ],
        "key" => &[
            "M21 2l-2 2",
            "M15.5 7.5 19 4",
            "M10.5 13.5 3 21l1 1 1-1 1 1 2-2 1 1 3-3",
            "M14 10a4 4 0 1 0 4-4 4 4 0 0 0-4 4z",
        ],
        "clock" => &["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"],
        "refresh" => &["M21 12a9 9 0 1 1-3-6.7", "M21 3v6h-6"],
        "search" => &["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "m21 21-4.3-4.3"],
        "mail" => &["M3 5h18v14H3z", "m3 6 9 7 9-7"],
        "eye" => &[
            "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z",
            "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
        ],
        "eye-off" => &[
            "M3 3l18 18",
            "M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2",
            "M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a10.6 10.6 0 0 0 5.4-1.5",
            "M9.9 9.9a3 3 0 0 0 4.2 4.2",
        ],
        "upload" => &[
            "M12 16V4",
            "m7 9 5-5 5 5",
            "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
        ],
        "image" => &[
            "M3 4h18v16H3z",
            "M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
            "m21 16-4.5-4.5L7 21",
        ],
        "qr" => &[
            "M4 4h6v6H4z",
            "M14 4h6v6h-6z",
            "M4 14h6v6H4z",
            "M14 14h2v2h-2z",
            "M18 18h2v2h-2z",
            "M14 19h2",
            "M19 14h1v2",
        ],
        "sparkles" => &[
            "M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z",
            "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
        ],
        "whatsapp" => &[
            "M20.5 11.6a8.5 8.5 0 0 1-12.7 7.4L3 20.5l1.6-4.7a8.5 8.5 0 1 1 15.9-4.2z",
            "M9 8.8c.2-.4.4-.4.6-.4h.4c.2 0 .4 0 .5.4l.6 1.4c.1.2 0 .4-.1.5l-.4.5c-.1.2-.2.3 0 .5.4.7 1.1 1.4 1.9 1.9.2.1.4.1.5-.1l.5-.6c.1-.2.3-.2.5-.1l1.4.7c.2.1.3.2.3.4 0 .5-.2 1.3-.7 1.6-.5.4-1.3.5-2 .3-1.4-.4-2.8-1.3-3.8-2.4-1-1-1.8-2.3-2-3.5-.1-.6 0-1.3.3-1.7z",
        ],
        "info" => &[
            "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
            "M12 11v6",
            "M12 7h.01",
        ],
        "lock" => &["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
        "warning" => &[
            "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
            "M12 9v4",
            "M12 17h.01",
        ],
        "external" => &[
            "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
            "M15 3h6v6",
            "M10 14 21 3",
        ],
        "ticket-percent" => &[
            "M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 0 0-6V6H3z",
            "m9 15 6-6",
            "M9 9h.01",
            "M15 15h.01",
        ],
        _ => &[
            "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
            "M12 8v4",
            "M12 16h.01",
        ],
    };
    let paths_nodes: Vec<&str> = paths.to_vec();
    rsx! {
        svg {
            width: "{size}",
            height: "{size}",
            view_box: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            stroke_width: "1.8",
            stroke_linecap: "round",
            stroke_linejoin: "round",
            for d in paths_nodes {
                path { d: "{d}" }
            }
        }
    }
}

#[component]
pub fn BrandMark() -> Element {
    rsx! {
        div { class: "brandmark",
            svg { view_box: "0 0 64 64", width: "26", height: "26",
                path { d: "M36 6 16 36h13l-3 22 21-32H34l2-20Z", fill: "#10B981" }
            }
        }
    }
}

/// Sticky header with a working back button, used by every pushed screen.
pub fn header(app: crate::app::App, title: String, subtitle: String) -> Element {
    rsx! {
        div { class: "topbar",
            button {
                class: "icon-btn",
                onclick: move |_| app.back(),
                Icon { name: "arrow-left".to_string(), size: 19 }
            }
            div { class: "grow",
                h1 { "{title}" }
                if !subtitle.trim().is_empty() {
                    p { "{subtitle}" }
                }
            }
        }
    }
}

#[component]
pub fn Spinner(label: String) -> Element {
    rsx! {
        div { class: "loading",
            div { class: "spinner" }
            span { "{label}" }
        }
    }
}

#[component]
pub fn EmptyState(icon: String, title: String, text: String) -> Element {
    rsx! {
        div { class: "empty",
            div { class: "icon-wrap", Icon { name: icon, size: 24 } }
            h3 { "{title}" }
            p { "{text}" }
        }
    }
}

#[component]
pub fn StatusPill(status: String) -> Element {
    rsx! {
        span { class: "status {status_class(&status)}", "{status_label(&status)}" }
    }
}

#[component]
pub fn Alert(tone: String, message: String) -> Element {
    let icon = if tone == "error" {
        "warning"
    } else if tone == "success" {
        "check"
    } else {
        "info"
    };
    rsx! {
        div { class: "alert {tone}",
            Icon { name: icon, size: 16 }
            span { "{message}" }
        }
    }
}
