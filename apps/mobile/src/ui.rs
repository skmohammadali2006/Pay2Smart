use dioxus::document;
use dioxus::prelude::*;

use crate::api::{civil_from_days, now_ms};

/// Pay2Smart mark: circular rupee with the speed lines from the supplied logo.
pub const LOGO_MARK_PATH: &str = "M332.1 0.6 L327.6 0.8 L320.6 1.4 L311.1 2.8 L304.9 4.0 L292.6 7.3 L285.2 9.9 L278.6 12.5 L266.6 18.3 L258.9 22.8 L253.1 26.6 L242.9 34.3 L237.4 39.1 L233.2 43.1 L233.4 43.4 L254.4 43.4 L256.4 43.6 L258.6 44.3 L261.4 45.5 L263.4 47.0 L265.5 49.1 L267.5 52.1 L268.9 56.1 L269.1 60.1 L268.5 63.6 L267.4 66.4 L265.5 69.1 L262.9 71.7 L259.4 73.7 L256.4 74.6 L254.4 74.9 L158.4 74.9 L155.6 75.5 L151.9 77.3 L149.9 78.8 L147.6 81.4 L146.0 83.9 L145.3 85.9 L144.6 88.6 L144.5 92.1 L145.1 95.4 L146.4 98.4 L148.6 101.6 L151.6 104.2 L155.1 106.0 L158.4 106.8 L221.6 106.8 L226.1 107.8 L229.1 109.4 L232.1 111.9 L233.9 114.4 L235.5 117.6 L236.3 121.6 L236.0 125.6 L234.8 129.4 L232.3 133.1 L229.4 135.7 L226.1 137.5 L221.6 138.5 L125.1 138.6 L121.4 139.8 L119.1 141.1 L117.4 142.5 L115.5 144.4 L113.9 146.9 L112.8 149.4 L112.0 153.1 L112.0 155.6 L112.5 158.6 L113.5 161.4 L116.0 165.1 L118.6 167.4 L120.6 168.7 L123.1 169.7 L125.9 170.4 L238.9 170.4 L242.9 171.3 L246.1 172.8 L249.2 175.4 L251.4 178.4 L253.0 182.4 L253.4 184.9 L253.4 187.1 L252.7 190.6 L251.0 194.4 L248.4 197.6 L245.9 199.5 L241.9 201.2 L238.9 201.8 L168.4 201.8 L165.9 202.3 L162.9 203.5 L159.6 205.8 L157.0 208.9 L155.9 210.9 L155.0 213.1 L154.4 216.6 L154.6 220.6 L155.8 224.4 L157.8 227.6 L159.9 229.8 L162.9 231.9 L165.9 233.1 L169.1 233.7 L215.9 233.8 L223.3 243.4 L229.0 249.9 L235.9 256.7 L240.6 260.9 L246.1 265.4 L253.1 270.5 L259.9 274.9 L268.6 279.9 L277.6 284.2 L285.1 287.2 L294.4 290.4 L304.9 293.1 L314.9 295.0 L324.4 296.1 L333.1 296.6 L341.1 296.6 L348.1 296.2 L355.6 295.5 L364.4 294.1 L370.4 292.9 L377.6 291.0 L386.4 288.2 L397.6 283.7 L405.9 279.7 L410.9 276.9 L421.9 269.9 L428.6 264.9 L434.4 260.2 L438.4 256.5 L445.1 249.8 L453.4 240.1 L458.4 233.4 L463.2 226.1 L466.7 220.1 L470.7 212.4 L475.7 200.6 L479.5 189.1 L481.4 181.9 L482.9 174.4 L484.2 165.1 L484.9 157.9 L485.1 144.6 L484.1 131.1 L483.0 123.4 L481.6 116.4 L478.2 103.9 L476.2 97.9 L472.7 89.1 L465.9 75.6 L462.2 69.4 L458.2 63.4 L453.9 57.6 L449.4 52.1 L445.2 47.4 L438.4 40.6 L428.1 31.8 L417.6 24.3 L405.6 17.3 L397.9 13.5 L390.6 10.5 L381.4 7.3 L375.4 5.5 L368.1 3.8 L362.1 2.6 L354.6 1.5 L346.4 0.8 L341.1 0.5Z M357.1 63.1 L299.4 63.3 L295.8 65.4 L290.8 78.1 L290.5 84.1 L291.9 86.4 L325.1 87.0 L333.1 88.1 L346.0 94.4 L352.7 103.1 L352.6 103.4 L298.4 104.6 L294.7 108.4 L290.8 119.1 L291.3 126.6 L295.4 127.9 L355.1 127.9 L356.4 129.4 L354.7 135.4 L350.3 143.1 L345.9 147.3 L340.1 150.6 L331.1 153.5 L323.1 154.4 L294.4 155.1 L293.1 157.6 L293.6 177.1 L356.1 249.4 L359.4 250.9 L393.1 250.6 L393.4 250.4 L393.5 249.6 L393.6 247.9 L393.5 247.1 L332.5 177.4 L353.4 172.7 L362.1 168.7 L370.3 162.9 L380.7 150.1 L384.7 141.1 L388.4 128.0 L407.1 127.7 L410.9 125.4 L417.0 110.4 L416.7 105.4 L414.1 104.1 L387.4 104.0 L379.4 87.4 L406.1 87.0 L410.4 85.5 L417.0 70.4 L416.7 64.4 L414.4 63.1Z M13.9 138.6 L9.6 140.0 L7.6 141.3 L5.0 143.6 L2.5 147.4 L1.5 150.1 L1.0 153.1 L1.0 155.6 L1.5 158.4 L2.5 161.1 L3.6 163.1 L5.0 164.9 L7.1 166.9 L9.4 168.4 L12.4 169.7 L15.9 170.4 L70.4 170.2 L74.6 169.0 L78.6 166.4 L81.5 163.1 L82.6 161.1 L83.5 158.9 L84.1 155.6 L84.1 153.1 L83.5 149.6 L82.2 146.6 L80.7 144.4 L78.1 141.8 L75.6 140.1 L72.6 138.9 L70.9 138.5Z M87.1 201.9 L84.2 202.6 L81.6 203.8 L78.1 206.6 L76.3 208.9 L75.0 211.1 L73.8 215.4 L73.8 220.1 L74.5 223.1 L75.8 225.9 L77.8 228.6 L78.9 229.7 L81.1 231.4 L83.1 232.5 L86.1 233.5 L88.6 233.9 L121.4 233.8 L125.4 232.6 L127.6 231.5 L129.4 230.2 L131.7 227.9 L134.0 224.1 L134.7 221.9 L135.3 218.9 L135.1 215.4 L134.0 211.4 L132.4 208.6 L130.9 206.7 L128.4 204.6 L125.6 203.0 L121.4 201.8Z";

pub const APP_CSS: &str = r#"
/* Hallmark · v2.0.0 · Pay2Smart mobile · genre: modern-minimal · idea: ink on warm paper, one primary action per screen · pre-emit critique: P5 H4 E4 S4 R5 V4 · weakest: S, kept the category's own bill-pay furniture instead of a generic template */
/* Hallmark · surface: absolute · modern-minimal permits white paper; the warm ground carries the tint */
/* Hallmark · waive 7b · modern-minimal white paper · the app is a native surface, not a marketing page */
:root {
  --font-body: "Satoshi", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-display: "Satoshi", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;

  --paper: #F5F4F0;
  --surface: #FFFFFF;
  --surface-2: #EFEEE9;
  --surface-3: #E6E5DE;
  --ink: #151517;
  --ink-2: #2A2A2D;
  --text: #1B1B1D;
  --muted: #6C6C71;
  --muted-2: #94949A;
  --line: #E4E3DC;
  --line-strong: #D3D2CA;

  --on-ink: #F8F7F3;
  --on-ink-muted: rgba(248, 247, 243, .64);
  --on-ink-line: rgba(248, 247, 243, .2);
  --on-ink-soft: rgba(248, 247, 243, .09);

  --danger: #A3312A;
  --danger-soft: #F7E8E5;
  --warning: #6F5416;
  --warning-soft: #F4EDDB;
  --info: #2F4A63;
  --info-soft: #EAF0F5;

  --radius-sm: 12px;
  --radius: 18px;
  --radius-lg: 24px;
  --shadow-sm: 0 1px 2px rgba(21, 21, 23, .05);
  --shadow: 0 8px 24px rgba(21, 21, 23, .06);
  --shadow-lg: 0 18px 48px rgba(21, 21, 23, .12);
  --backdrop: rgba(21, 21, 23, .46);
  --sheet-shadow: 0 -20px 50px rgba(21, 21, 23, .18);
  --desk: #E9E8E2;
  --app-shadow: 0 0 80px rgba(21, 21, 23, .12);
  --nav-shadow: 0 2px 8px rgba(21, 21, 23, .08);
  --ease: cubic-bezier(.2, .7, .2, 1);
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body {
  margin: 0; padding: 0; min-height: 100%;
  background: var(--paper);
  color: var(--text);
  font-family: var(--font-body);
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  overflow-x: clip;
}
body { overscroll-behavior-y: none; }
button, input, select, textarea { font: inherit; color: inherit; }
button { -webkit-user-select: none; user-select: none; }
a { color: inherit; text-decoration: none; }
img { max-width: 100%; }
::selection { background: var(--ink); color: var(--on-ink); }
:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }

.app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 520px;
  min-height: 100dvh;
  margin: 0 auto;
  background: var(--paper);
  overflow-x: clip;
}
.app.with-nav { padding-bottom: calc(104px + env(safe-area-inset-bottom)); }

/* ----------------------------- motion ----------------------------- */
.screen { animation: fadeIn .2s var(--ease) both; }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes splashBar { from { transform: scaleX(.08); } to { transform: scaleX(1); } }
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
  background: var(--paper);
}
.topbar h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -.45px; text-wrap: balance; overflow-wrap: break-word; }
.topbar p { margin: 2px 0 0; font-size: 11px; color: var(--muted); }
.topbar .grow { flex: 1; min-width: 0; }
.icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 42px; height: 42px; border-radius: var(--radius-sm); border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); cursor: pointer; flex: none;
  transition: background .15s ease, transform .15s var(--ease);
}
.icon-btn:active { transform: scale(.94); background: var(--surface-2); }
.icon-btn.is-busy svg { animation: spin .8s linear infinite; }
.icon-btn.ghost { border: none; background: transparent; }
.icon-btn.dark { background: var(--on-ink-soft); border-color: var(--on-ink-line); color: var(--on-ink); }
.notif-dot {
  position: absolute; top: 8px; right: 8px; width: 7px; height: 7px; border-radius: 50%;
  background: var(--danger); border: 1.5px solid var(--surface);
}
.notif-dot.inline { position: static; flex: none; border: 0; width: 6px; height: 6px; background: var(--ink); }

/* Home notification control: calm paper button, ink bell, a real unread count. */
.notif-btn {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 40px; height: 40px; flex: none; padding: 0; cursor: pointer;
  border-radius: 13px; border: 1px solid var(--line); background: var(--surface); color: var(--ink);
  transition: transform .15s var(--ease), background .15s ease;
}
.notif-btn:active { transform: scale(.94); background: var(--surface-2); }
.notif-btn .notif-count {
  position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px;
  padding: 0 5px; border-radius: 999px; display: grid; place-items: center;
  background: var(--danger); color: #FFF6F4; border: 2px solid var(--paper);
  font-size: 9.5px; font-weight: 700; letter-spacing: 0; line-height: 1;
  font-variant-numeric: tabular-nums;
}
.notif-btn.has-unread { border-color: var(--line-strong); }
.notif-btn.has-unread::after {
  content: ""; position: absolute; inset: -1px; border-radius: 13px;
  border: 1px solid var(--danger); opacity: 0;
  animation: notifRing 2.6s var(--ease) infinite;
}
@keyframes notifRing {
  0%, 68% { opacity: 0; transform: scale(1); }
  76% { opacity: .55; }
  100% { opacity: 0; transform: scale(1.18); }
}

.brandmark {
  display: inline-flex; align-items: center; justify-content: center;
  width: 42px; height: 42px; border-radius: var(--radius-sm);
  background: var(--ink); color: var(--on-ink); flex: none;
}
.brandmark svg { width: 32px; height: 19.6px; }

/* ----------------------------- hero ----------------------------- */
.hero {
  position: relative; overflow: hidden; border-radius: var(--radius-lg); padding: 22px;
  background: var(--ink); color: var(--on-ink);
  box-shadow: var(--shadow-lg);
}
.hero .eyebrow { font-size: 12px; font-weight: 500; color: var(--on-ink-muted); }
.hero .balance { font-size: 35px; font-weight: 700; letter-spacing: -1.4px; margin: 6px 0 0; }
.hero .balance small { font-size: 15px; font-weight: 500; letter-spacing: 0; color: var(--on-ink-muted); margin-left: 4px; }
.hero .hero-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
.hero .hero-sub { margin: 5px 0 0; font-size: 12px; color: var(--on-ink-muted); line-height: 1.45; }
.hero .hero-note {
  display: flex; align-items: center; gap: 6px; margin: 14px 0 0;
  font-size: 11.5px; color: var(--on-ink-muted); line-height: 1.4;
}
.wallet-hero { margin-top: 2px; }

/* ----------------------------- sections ----------------------------- */
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 24px 2px 12px; }
.section-head h2 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -.2px; text-wrap: balance; }
.section-head .link { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: var(--ink); cursor: pointer; background: none; border: 0; padding: 3px; }
.section-head .link.busy svg { animation: spin .8s linear infinite; }
.section-head .link:disabled { cursor: default; color: var(--muted); }
.section-head .hint { font-size: 10.5px; color: var(--muted); }

/* ----------------------------- cards ----------------------------- */
.card {
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  box-shadow: var(--shadow-sm); position: relative;
}
.card.pad { padding: 18px; }
.card.tight { border-radius: var(--radius-sm); }
.card.pay-card { border-color: var(--line-strong); box-shadow: var(--shadow); }

/* ----------------------------- services ----------------------------- */
.grid-services { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px 6px; }
.service {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  background: none; border: 0; cursor: pointer; padding: 2px; color: inherit;
  transition: transform .16s var(--ease);
}
.service:active { transform: scale(.95); }
.service .bubble {
  position: relative; display: flex; align-items: center; justify-content: center;
  width: 52px; height: 52px; border-radius: var(--radius-sm);
  background: var(--surface); border: 1px solid var(--line);
  color: var(--ink);
  transition: background .16s ease, transform .16s var(--ease);
}
.service:active .bubble { transform: translateY(-2px); background: var(--surface-2); }
.service .bubble.tint { background: var(--surface-2); border-color: var(--line); color: var(--ink); }
.service .label { font-size: 10.5px; font-weight: 500; color: var(--ink-2); text-align: center; line-height: 1.25; max-width: 76px; }
.service .badge-dot {
  position: absolute; top: -6px; right: -7px; background: var(--ink); color: var(--on-ink);
  font-size: 8px; font-weight: 600; padding: 2px 5px; border-radius: 999px;
  border: 2px solid var(--paper);
  max-width: 98px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* Badge colour is per service, as asked: credit card reads red, metro green. */
.service .badge-dot.hot { background: #FBE9E7; color: #B42318; }
.service .badge-dot.fresh { background: #E6F4EC; color: #177245; }

/* ----------------------------- offers carousel ----------------------------- */
.offers { margin-top: 2px; }
.offers-rail {
  display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-behavior: smooth;
  scrollbar-width: none; -ms-overflow-style: none; overscroll-behavior-x: contain;
  border-radius: var(--radius-lg);
}
.offers-rail::-webkit-scrollbar { display: none; }
.offer-slide {
  flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always;
  padding: 0; margin: 0; border: 0; background: transparent; text-align: left; cursor: pointer;
}
.offer-card {
  position: relative; overflow: hidden; min-height: 164px; padding: 17px 18px 18px;
  display: flex; flex-direction: column; justify-content: flex-end;
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, var(--offer-start, #FF7A18) 0%, var(--offer-end, #D92D6B) 100%);
  color: var(--offer-text, #FFFFFF);
  border: 1px solid rgba(21, 21, 23, .08);
  box-shadow: 0 12px 28px rgba(21, 21, 23, .16);
  transition: transform .18s var(--ease);
}
.offer-card::before, .offer-card::after {
  content: ""; position: absolute; z-index: 1; border-radius: 50%;
  background: var(--offer-accent, #FFE28A); pointer-events: none;
}
.offer-card::before { width: 190px; height: 190px; right: -62px; top: -82px; opacity: .18; }
.offer-card::after { width: 112px; height: 112px; right: 34px; bottom: -58px; opacity: .11; }
.offer-slide:active .offer-card { transform: scale(.986); }
.offer-image {
  position: absolute; inset: 0; z-index: 0; width: 100%; height: 100%;
  object-fit: cover; opacity: .72;
}
.offer-scrim {
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background: linear-gradient(90deg, var(--offer-start, #FF7A18) 0%, transparent 88%);
}
.offer-top {
  position: relative; z-index: 2; display: flex; align-items: center; justify-content: flex-end;
  margin-bottom: auto; gap: 10px;
}
.offer-coming-soon {
  display: inline-flex; align-items: center; max-width: calc(100% - 44px);
  padding: 4px 9px; border-radius: 999px; overflow: hidden;
  font-size: 9px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
  text-overflow: ellipsis; white-space: nowrap;
  background: var(--offer-accent, #FFE28A); color: var(--offer-on-accent, #111111);
}
.offer-go {
  width: 31px; height: 31px; flex: none; border-radius: 999px; display: grid; place-items: center;
  background: var(--offer-accent, #FFE28A); color: var(--offer-on-accent, #111111);
  border: 1px solid rgba(255, 255, 255, .22);
  transition: transform .16s var(--ease);
}
.offer-slide:active .offer-go { transform: translateX(2px); }
.offer-copy { position: relative; z-index: 2; }
.offer-title {
  margin-top: 16px; font-size: 21px; font-weight: 700;
  letter-spacing: -.55px; line-height: 1.18; text-wrap: balance;
  color: var(--offer-text, #FFFFFF);
}
.offer-sub {
  margin-top: 5px; max-width: 34ch;
  font-size: 11.5px; line-height: 1.5;
  color: var(--offer-text, #FFFFFF); opacity: .86;
}
.offers-dots { display: flex; justify-content: center; align-items: center; gap: 6px; margin-top: 11px; }
.offers-dot {
  width: 6px; height: 6px; padding: 0; border: 0; border-radius: 999px;
  background: var(--line-strong); cursor: pointer;
  transition: width .22s var(--ease), background .22s ease;
}
.offers-dot.active { width: 20px; background: var(--ink); }

/* ----------------------------- notifications ----------------------------- */
.notif-intro {
  display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
  margin: 6px 2px 12px;
}
.notif-intro h2 { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: -.2px; }
.notif-intro span { font-size: 10.5px; color: var(--muted); font-variant-numeric: tabular-nums; }
.notif-list { display: flex; flex-direction: column; gap: 10px; }
.notif-card {
  display: flex; align-items: flex-start; gap: 12px; width: 100%; text-align: left;
  padding: 14px; border-radius: var(--radius); border: 1px solid var(--line);
  background: var(--surface); color: inherit; cursor: pointer; box-shadow: var(--shadow-sm);
  transition: transform .15s var(--ease), border-color .15s ease, background .15s ease;
}
.notif-card:active { transform: scale(.987); background: var(--surface-2); }
.notif-card.unread { border-color: var(--line-strong); }
.notif-card .notif-icon {
  width: 40px; height: 40px; border-radius: 12px; flex: none;
  display: grid; place-items: center; background: var(--surface-2); color: var(--ink);
}
.notif-card .notif-icon.wallet { background: #E6F4EC; color: #177245; }
.notif-card .notif-icon.orders { background: var(--info-soft); color: var(--info); }
.notif-card .notif-icon.support { background: var(--warning-soft); color: var(--warning); }
.notif-card .t { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 700; line-height: 1.3; color: var(--text); }
.notif-card .unread-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--danger); flex: none; }
.notif-card .b {
  margin-top: 3px; font-size: 11.5px; line-height: 1.5; color: var(--muted);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.notif-card .f { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 9px; }
.notif-card .go {
  width: 24px; height: 24px; border-radius: 999px; flex: none;
  display: grid; place-items: center; background: var(--surface-2); color: var(--ink);
}
.notif-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 56px 22px 40px; }
.notif-empty-mark {
  width: 66px; height: 66px; border-radius: 999px; display: grid; place-items: center;
  background: var(--ink); color: var(--on-ink); margin-bottom: 18px; box-shadow: var(--shadow);
}
.notif-empty h2 { margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -.4px; }
.notif-empty p { margin: 7px 0 0; max-width: 30ch; font-size: 12px; line-height: 1.55; color: var(--muted); }

/* Legacy single banner card (kept for other surfaces). */
.banner {
  position: relative; overflow: hidden; border-radius: var(--radius); padding: 16px 18px; color: var(--text);
  background: var(--surface); border: 1px solid var(--line);
  box-shadow: var(--shadow-sm);
  transition: transform .16s var(--ease), background .16s ease;
}
.banner:active { transform: scale(.99); background: var(--surface-2); }
.banner .t { position: relative; font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
.banner .s { position: relative; font-size: 11.5px; color: var(--muted); margin-top: 4px; line-height: 1.45; }
.announce {
  display: flex; gap: 9px; align-items: flex-start; padding: 12px 14px; border-radius: var(--radius-sm);
  background: var(--surface-2); border: 1px solid var(--line);
  font-size: 11.5px; line-height: 1.5; color: var(--ink-2); margin-top: 14px;
}

/* ----------------------------- buttons ----------------------------- */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 50px; padding: 0 18px; border-radius: 14px; border: 1px solid var(--line-strong);
  font-size: 13.5px; font-weight: 600; cursor: pointer; width: 100%;
  background: var(--surface); color: var(--ink);
  transition: transform .15s var(--ease), opacity .15s ease, background .15s ease;
}
.btn:active { transform: scale(.982); }
.btn[disabled] { opacity: .45; cursor: not-allowed; transform: none; }
.btn.primary, .btn.emerald { background: var(--ink); border-color: var(--ink); color: var(--on-ink); }
.btn.soft { background: var(--surface-2); border-color: var(--line); color: var(--ink); }
.btn.outline { background: transparent; border-color: var(--line-strong); color: var(--ink); }
.btn.ghost { background: transparent; border-color: transparent; color: var(--muted); min-height: 40px; }
.btn.danger { background: var(--danger); border-color: var(--danger); color: var(--on-ink); }
.btn.on-dark { background: var(--on-ink); border-color: var(--on-ink); color: var(--ink); }
.btn.on-dark.ghost { background: transparent; border-color: var(--on-ink-line); color: var(--on-ink); }
.btn.sm { min-height: 40px; width: auto; padding: 0 14px; font-size: 12px; border-radius: var(--radius-sm); }
.btn-row { display: flex; gap: 10px; }
.btn-row .btn { flex: 1; }
.btn-spinner {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--on-ink-line);
  border-top-color: var(--on-ink); animation: spin .7s linear infinite; display: inline-block;
}

/* ----------------------------- forms ----------------------------- */
.field { display: block; margin-bottom: 14px; }
.field > .label {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-bottom: 7px; font-size: 12px; font-weight: 600; color: var(--muted);
}
.input, .select, .textarea {
  width: 100%; min-height: 52px; padding: 13px 15px; border-radius: 14px;
  border: 1px solid var(--line-strong); background: var(--surface); color: var(--text);
  font-size: 15px; font-weight: 500; outline: none; appearance: none;
  transition: border-color .16s ease, background .16s ease;
}
.input::placeholder, .textarea::placeholder { color: var(--muted-2); font-weight: 400; }
.input:focus, .select:focus, .textarea:focus { outline: 2px solid var(--ink); outline-offset: -1px; }
.input[disabled] { background: var(--surface-2); color: var(--muted); opacity: 1; cursor: not-allowed; }
.textarea { min-height: 112px; resize: vertical; font-weight: 400; line-height: 1.55; }
.hint { margin-top: 5px; font-size: 11px; color: var(--muted); line-height: 1.45; }
.danger-text { color: var(--danger); }
.row { display: flex; gap: 10px; }
.row > * { flex: 1; min-width: 0; }
.input-icon { position: relative; }
.input-icon > svg { position: absolute; left: 15px; top: 50%; transform: translateY(-50%); color: var(--muted-2); pointer-events: none; }
.input.with-icon { padding-left: 45px; padding-right: 46px; }
.input-leading { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--muted-2); pointer-events: none; }
.input-action {
  position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
  width: 40px; height: 40px; border: 0; background: transparent; color: var(--muted);
  display: flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); cursor: pointer;
}
.input-action:active { background: var(--surface-2); }
.label-link { border: 0; background: none; color: var(--ink); font-size: 11px; font-weight: 600; padding: 0; cursor: pointer; }
.readonly-field {
  display: flex; align-items: center; gap: 9px; min-height: 52px; padding: 0 14px;
  border-radius: 14px; border: 1px dashed var(--line-strong); background: var(--surface-2);
  color: var(--ink-2); font-size: 13px; font-weight: 500;
}
.readonly-field .pill { margin-left: auto; }
.reset-box { margin-top: 10px; padding: 14px; border-radius: var(--radius); background: var(--surface-2); border: 1px solid var(--line); }
.reset-title { font-size: 12.5px; font-weight: 700; margin-bottom: 2px; }

/* ----------------------------- chips ----------------------------- */
.chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
.chips::-webkit-scrollbar { display: none; }
.chip {
  flex: none; padding: 9px 14px; border-radius: 999px; border: 1px solid var(--line-strong);
  background: var(--surface); font-size: 11.5px; font-weight: 600; color: var(--muted); cursor: pointer;
  transition: background .15s ease, color .15s ease, border-color .15s ease, transform .15s var(--ease);
}
.chip:active { transform: scale(.97); }
.chip.active { background: var(--ink); border-color: var(--ink); color: var(--on-ink); }
.chip.tint { background: var(--surface-2); border-color: var(--line); color: var(--ink); }

/* ----------------------------- operator / plans ----------------------------- */
.operator-row { display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 8px; scrollbar-width: none; }
.operator-row::-webkit-scrollbar { display: none; }
.operator {
  flex: none; display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 82px;
  padding: 10px 8px 9px; border-radius: var(--radius); border: 1px solid var(--line); background: var(--surface);
  cursor: pointer; transition: border-color .15s ease, background .15s ease, transform .15s var(--ease);
}
.operator.active { border-color: var(--ink); background: var(--surface-2); transform: translateY(-1px); }
.operator .mark {
  display: flex; align-items: center; justify-content: center;
  width: 60px; height: 34px; padding: 4px 5px;
  border-radius: 10px; background: #FFFFFF; border: 1px solid var(--line);
}
.operator .mark img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
.operator .mark.fallback { padding: 0; border: 0; color: var(--on-ink); font-size: 11px; font-weight: 700; }
.operator .name { font-size: 10px; font-weight: 500; color: var(--ink-2); max-width: 74px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.plan-list { display: flex; flex-direction: column; gap: 10px; }
.plan {
  display: flex; align-items: stretch; gap: 12px; width: 100%; text-align: left;
  padding: 15px; border-radius: var(--radius); border: 1px solid var(--line); background: var(--surface);
  cursor: pointer; transition: border-color .15s ease, background .15s ease, transform .15s var(--ease);
}
.plan:active { transform: scale(.99); }
.plan.active { border-color: var(--ink); background: var(--surface-2); }
.plan .price { font-size: 18px; font-weight: 700; letter-spacing: -.5px; white-space: nowrap; }
.plan .meta { font-size: 12px; font-weight: 600; color: var(--ink-2); margin-top: 2px; }
.plan .desc { font-size: 11px; color: var(--muted); margin-top: 3px; line-height: 1.45; }
.plan .right { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; justify-content: center; gap: 4px; }
.pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; font-size: 9px; font-weight: 600; background: var(--surface-2); color: var(--ink-2); }
.pill.grey { background: var(--surface-2); color: var(--muted); }
.pill.amber { background: var(--warning-soft); color: var(--warning); }

/* ----------------------------- lists ----------------------------- */
.list { display: flex; flex-direction: column; }
.list-item {
  display: flex; align-items: center; gap: 12px; padding: 14px 4px;
  border-bottom: 1px solid var(--line); background: none; border-left: 0; border-right: 0; border-top: 0;
  width: 100%; text-align: left; color: inherit; cursor: pointer;
  transition: background .15s ease;
}
.list-item:active { background: var(--surface); }
.list-item:last-child { border-bottom: 0; }
.list-icon { display: flex; align-items: center; justify-content: center; width: 41px; height: 41px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--ink); flex: none; }
.list-icon.emerald { background: var(--surface-2); color: var(--ink); }
.list-icon.amber { background: var(--warning-soft); color: var(--warning); }
.list-icon.rose { background: var(--danger-soft); color: var(--danger); }
.list-body { flex: 1; min-width: 0; }
.list-title { font-size: 13px; font-weight: 600; color: var(--text); }
.list-sub { font-size: 11px; color: var(--muted); margin-top: 2px; line-height: 1.4; }
.list-right { text-align: right; flex: none; }
.amount { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
/* The ledger is the one place colour carries meaning: money in is green,
   money out is red. Everything else stays ink on paper. */
.amount.in { color: #177245; }
.amount.out { color: #B42318; }
.amount.big { font-size: 15px; letter-spacing: -.2px; }

/* ----------------------------- status ----------------------------- */
.status { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; font-size: 9.5px; font-weight: 600; }
.status.success, .status.paid, .status.active, .status.resolved { background: var(--ink); color: var(--on-ink); }
.status.processing, .status.open, .status.pending { background: var(--surface-2); color: var(--ink-2); }
.status.failed, .status.rejected, .status.blocked { background: var(--danger-soft); color: var(--danger); }
.status.refunded, .status.created, .status.closed { background: var(--surface-2); color: var(--muted); }

/* ----------------------------- summary ----------------------------- */
.summary { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 4px 16px; box-shadow: var(--shadow-sm); }
.summary-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 12px; }
.summary-row:last-child { border-bottom: 0; }
.summary-row .k { color: var(--muted); }
.summary-row .v { font-weight: 600; text-align: right; max-width: 62%; overflow-wrap: break-word; }
.summary-row.total .k { color: var(--text); font-weight: 700; }
.summary-row.total .v { font-size: 17px; font-weight: 700; letter-spacing: -.4px; }

/* ----------------------------- alerts ----------------------------- */
.alert { display: flex; gap: 9px; align-items: flex-start; padding: 12px 13px; border-radius: var(--radius-sm); font-size: 11.5px; line-height: 1.5; margin-bottom: 14px; border: 1px solid var(--line); }
.alert.error { background: var(--danger-soft); border-color: var(--danger-soft); color: var(--danger); }
.alert.success { background: var(--surface-2); border-color: var(--line); color: var(--ink-2); }
.alert.info { background: var(--info-soft); border-color: var(--info-soft); color: var(--info); }
.alert.warn { background: var(--warning-soft); border-color: var(--warning-soft); color: var(--warning); }

/* ----------------------------- bottom nav ----------------------------- */
.bottom-nav {
  position: fixed; bottom: calc(12px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
  width: calc(100% - 24px); max-width: 496px; z-index: 40;
  display: flex; justify-content: space-around; align-items: center;
  padding: 7px 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--nav-shadow);
}
.nav-item {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px;
  padding: 7px 12px; border: 0; background: none; color: var(--muted-2);
  font-size: 9.5px; font-weight: 500; cursor: pointer; border-radius: 14px;
  transition: color .15s ease, background .15s ease, transform .15s var(--ease);
}
.nav-item:active { transform: scale(.95); }
.nav-item.active { color: var(--ink); background: var(--surface-2); }
.nav-item.active .nav-dot { background: var(--ink); }
.nav-dot { width: 4px; height: 4px; border-radius: 50%; background: transparent; margin-top: 1px; }

/* ----------------------------- tabs / tpin ----------------------------- */
.tabs { display: flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-2); }
.tab { flex: 1; padding: 9px 10px; border: 0; border-radius: 11px; background: transparent; font-size: 11.5px; font-weight: 600; color: var(--muted); cursor: pointer; transition: background .15s ease, color .15s ease, box-shadow .15s ease; }
.tab.active { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }

.tpin { display: flex; gap: 10px; justify-content: center; margin: 18px 0 10px; }
.tpin-box {
  width: 54px; height: 62px; display: flex; align-items: center; justify-content: center;
  border-radius: var(--radius); border: 1px solid var(--line-strong); background: var(--surface);
  font-size: 24px; font-weight: 700; color: var(--ink);
  transition: border-color .15s ease, background .15s ease, transform .15s var(--ease);
}
.tpin-box.filled { border-color: var(--ink); background: var(--surface-2); transform: translateY(-2px); }

/* ----------------------------- empty/loading ----------------------------- */
.empty { padding: 36px 18px; text-align: center; }
.empty .icon-wrap { width: 56px; height: 56px; margin: 0 auto 13px; border-radius: var(--radius); background: var(--surface-2); display: flex; align-items: center; justify-content: center; color: var(--muted); }
.empty h3 { margin: 0 0 4px; font-size: 13px; font-weight: 700; text-wrap: balance; }
.empty p { margin: 0; font-size: 11.5px; color: var(--muted); line-height: 1.55; }
.loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 44px 20px; color: var(--muted); font-size: 12px; }
.spinner { width: 22px; height: 22px; border-radius: 50%; border: 2.5px solid var(--line); border-top-color: var(--ink); animation: spin .8s linear infinite; }

/* ----------------------------- sheet ----------------------------- */
.sheet-backdrop { position: fixed; inset: 0; z-index: 60; background: var(--backdrop); display: flex; align-items: flex-end; justify-content: center; }
.sheet { width: 100%; max-width: 520px; max-height: 88dvh; overflow-y: auto; background: var(--paper); border-radius: 24px 24px 0 0; padding: 8px 18px calc(22px + env(safe-area-inset-bottom)); animation: slideUp .24s var(--ease) both; box-shadow: var(--sheet-shadow); }
@keyframes slideUp { from { transform: translateY(24px); opacity: .5; } to { transform: none; opacity: 1; } }
.sheet-grip { width: 42px; height: 4px; border-radius: 999px; background: var(--line-strong); margin: 8px auto 14px; }
.sheet h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; text-wrap: balance; }
.sheet .sheet-sub { margin: 0 0 16px; font-size: 11.5px; color: var(--muted); line-height: 1.45; }

/* ----------------------------- auth ----------------------------- */
.auth-page { min-height: 100dvh; background: var(--paper); }
.auth-shell {
  width: 100%; max-width: 520px; margin: 0 auto; min-height: 100dvh;
  display: flex; flex-direction: column;
  padding: calc(26px + env(safe-area-inset-top)) 22px calc(28px + env(safe-area-inset-bottom));
}
.auth-top { display: flex; align-items: center; gap: 10px; }
.auth-logo {
  width: 42px; height: 42px; border-radius: var(--radius-sm); background: var(--ink); color: var(--on-ink);
  display: flex; align-items: center; justify-content: center;
}
.auth-brand { font-size: 15px; font-weight: 700; letter-spacing: -.2px; }
.auth-intro { margin: 44px 0 28px; }
.auth-title { margin: 0; font-size: 31px; line-height: 1.1; letter-spacing: -1px; font-weight: 700; overflow-wrap: break-word; min-width: 0; text-wrap: balance; }
.auth-tagline { margin: 10px 0 0; font-size: 13px; color: var(--muted); line-height: 1.55; max-width: 34ch; }
.seg { display: flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-2); }
.seg-item { flex: 1; padding: 11px 10px; border: 0; border-radius: 11px; background: transparent; font-size: 12px; font-weight: 600; color: var(--muted); cursor: pointer; transition: background .16s ease, color .16s ease, box-shadow .16s ease; }
.seg-item.active { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
.seg-item[disabled] { opacity: .5; cursor: not-allowed; }
.auth-submit { margin-top: 18px; min-height: 52px; font-size: 14px; }
.auth-legal { margin-top: auto; padding-top: 22px; font-size: 10.5px; line-height: 1.6; color: var(--muted); text-align: center; }
.legal-link { border: 0; background: none; padding: 0; font-size: 10.5px; font-weight: 600; color: var(--ink); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }

/* ----------------------------- wallet top-up ----------------------------- */
.pay-head { display: flex; align-items: center; gap: 12px; }
.pay-amount {
  margin-top: 14px; padding: 14px 16px; border-radius: var(--radius);
  background: var(--surface-2); border: 1px solid var(--line);
  display: flex; align-items: center; justify-content: space-between;
}
.pay-amount strong { font-size: 24px; font-weight: 700; letter-spacing: -.7px; color: var(--ink); }
.pay-label { font-size: 11px; font-weight: 500; color: var(--muted); }
.upi-grid { display: flex; gap: 14px; align-items: flex-start; margin-top: 14px; }
.qr-wrap { width: 132px; height: 132px; flex: none; border-radius: var(--radius); border: 1px solid var(--line); background: var(--surface); padding: 8px; box-shadow: var(--shadow-sm); display: flex; align-items: center; justify-content: center; }
.qr-img { width: 100%; height: 100%; object-fit: contain; border-radius: var(--radius-sm); }
.qr-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; text-align: center; color: var(--muted-2); font-size: 9px; line-height: 1.35; }
.upi-info { flex: 1; min-width: 0; }
.upi-name { font-size: 12.5px; font-weight: 600; margin: 2px 0 6px; }
.copy-row.big { font-size: 12px; gap: 6px; }
.proof-title { font-size: 13px; font-weight: 700; margin-bottom: 12px; }
.upload-box {
  display: flex; align-items: center; gap: 12px; width: 100%; text-align: left;
  padding: 13px 14px; border-radius: var(--radius); border: 1px dashed var(--line-strong);
  background: var(--surface); color: var(--ink-2); cursor: pointer;
  transition: border-color .15s ease, background .15s ease, transform .15s var(--ease);
}
.upload-box:active { transform: scale(.99); }
.upload-box.has-file { border-style: solid; border-color: var(--ink); background: var(--surface-2); }
.upload-icon { width: 40px; height: 40px; border-radius: var(--radius-sm); background: var(--surface-2); display: flex; align-items: center; justify-content: center; color: var(--muted); flex: none; }
.upload-icon.done { background: var(--ink); color: var(--on-ink); }
.upload-copy { flex: 1; min-width: 0; }
.upload-title { font-size: 12px; font-weight: 600; }
.upload-sub { font-size: 10px; color: var(--muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.steps { display: flex; flex-direction: column; gap: 9px; }
.step { display: flex; align-items: flex-start; gap: 11px; padding: 11px 13px; border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--line); }
.step-n { width: 23px; height: 23px; border-radius: 8px; background: var(--ink); color: var(--on-ink); display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 700; flex: none; }
.step strong { display: block; font-size: 11.5px; font-weight: 700; }
.step span { display: block; font-size: 10px; color: var(--muted); margin-top: 1px; line-height: 1.4; }

/* ----------------------------- legal ----------------------------- */
.legal-meta { margin: 0 2px 10px; font-size: 10.5px; color: var(--muted); }
.legal-card { padding: 20px; border-radius: var(--radius-lg); background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
.legal-lead { margin: 0 0 14px; font-size: 13px; line-height: 1.72; font-weight: 600; color: var(--text); }
.legal-p { margin: 0 0 14px; font-size: 12px; line-height: 1.78; color: var(--ink-2); }
.legal-p:last-child { margin-bottom: 0; }
.legal-foot { display: flex; gap: 8px; align-items: center; justify-content: center; margin-top: 18px; color: var(--muted); font-size: 10.5px; text-align: center; }

/* ----------------------------- misc ----------------------------- */
.success-ring { width: 86px; height: 86px; border-radius: 50%; background: var(--surface-2); display: flex; align-items: center; justify-content: center; margin: 18px auto; border: 1px solid var(--line); }
.success-ring .inner { width: 60px; height: 60px; border-radius: 50%; background: var(--ink); color: var(--on-ink); display: flex; align-items: center; justify-content: center; }
.fail-ring { background: var(--danger-soft); border-color: var(--danger-soft); }
.fail-ring .inner { background: var(--danger); }
.inline-amount { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line-strong); border-radius: 14px; padding: 0 14px; background: var(--surface); min-height: 52px; }
.inline-amount span { font-size: 16px; font-weight: 700; color: var(--muted); }
.inline-amount input { flex: 1; border: 0; outline: none; font-size: 18px; font-weight: 700; background: transparent; min-width: 0; }
.amount-quick { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.avatar { width: 47px; height: 47px; border-radius: var(--radius-sm); background: var(--ink); color: var(--on-ink); display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700; flex: none; }
.profile-row { display: flex; align-items: center; gap: 12px; }
.profile-card { overflow: hidden; }
.muted { color: var(--muted); }
.small { font-size: 10.5px; }
.mono { font-family: var(--font-mono); }
.hero .balance, .amount, .plan .price, .pay-amount strong, .summary-row .v, .list-right .amount {
  font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1;
}
.copy-row { display: inline-flex; align-items: center; gap: 5px; color: var(--ink); font-weight: 600; font-size: 11.5px; cursor: pointer; border: 0; background: none; padding: 0; }
.copy-row:active { opacity: .6; }
.divider { height: 1px; background: var(--line); margin: 14px 0; }
.notice-card { background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); padding: 13px 14px; font-size: 11px; line-height: 1.55; color: var(--ink-2); }
.whatsapp-btn { background: var(--ink); border-color: var(--ink); color: var(--on-ink); }
.support-icon { width: 46px; height: 46px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--ink); display: flex; align-items: center; justify-content: center; flex: none; }

/* ----------------------------- support conversation ----------------------------- */
.chat-screen {
  flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0;
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
}
.chat-thread {
  flex: 1 1 auto; display: flex; flex-direction: column; gap: 10px;
  padding: 4px 0 18px;
}
.chat-empty { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; padding: 32px 0; }
.chat-row { display: flex; flex-direction: column; max-width: 84%; }
.chat-row.mine { align-self: flex-end; align-items: flex-end; }
.chat-row.theirs { align-self: flex-start; align-items: flex-start; }
.chat-bubble {
  padding: 11px 14px; border-radius: 18px;
  font-size: 12.5px; line-height: 1.48; white-space: pre-wrap; overflow-wrap: anywhere;
}
.chat-row.mine .chat-bubble {
  background: var(--ink); color: var(--on-ink); border: 1px solid var(--ink);
  border-bottom-right-radius: 5px;
}
.chat-row.theirs .chat-bubble {
  background: var(--surface); color: var(--text); border: 1px solid var(--line);
  border-bottom-left-radius: 5px; box-shadow: var(--shadow-sm);
}
.chat-meta { margin-top: 4px; padding: 0 4px; font-size: 9.5px; color: var(--muted-2); }
.chat-row.mine .chat-meta { text-align: right; }
.chat-composer {
  display: flex; gap: 8px; align-items: flex-end; padding-top: 10px;
  border-top: 1px solid var(--line); background: var(--paper);
}
.chat-composer .textarea {
  min-height: 48px; max-height: 120px; flex: 1; padding: 13px 14px;
  border-radius: 16px; resize: none; line-height: 1.45;
}
.chat-send {
  width: 48px; min-height: 48px; padding: 0; flex: none; border-radius: 16px;
}
.chat-send:disabled { opacity: .45; }
.chat-close { align-self: center; margin-top: 8px; width: auto; padding: 0 16px; }
.mt-2 { margin-top: 8px; } .mt-3 { margin-top: 12px; } .mt-4 { margin-top: 16px; } .mt-5 { margin-top: 20px; }
.mb-2 { margin-bottom: 8px; } .mb-3 { margin-bottom: 12px; } .mb-4 { margin-bottom: 16px; }
.full { width: 100%; }
.text-center { text-align: center; }
.hide { display: none; }
.toast {
  position: fixed; bottom: calc(94px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
  width: calc(100% - 36px); max-width: 484px; z-index: 80;
  background: var(--ink); color: var(--on-ink); border-radius: var(--radius);
  padding: 13px 15px; font-size: 12px; font-weight: 500;
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  box-shadow: var(--shadow-lg); animation: fadeIn .2s var(--ease) both;
}
.toast-x { opacity: .55; font-size: 16px; }

/* ----------------------------- splash ----------------------------- */
.splash-app { background: var(--ink); padding-bottom: 0; }
.splash {
  position: relative; overflow: hidden; flex: 1; min-height: 100dvh;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: var(--ink); color: var(--on-ink);
}
.splash-logo {
  width: 84px; height: 84px; border-radius: 24px; display: flex; align-items: center; justify-content: center;
  background: var(--on-ink-soft); border: 1px solid var(--on-ink-line); color: var(--on-ink);
}
.splash-title { margin-top: 20px; font-size: 24px; font-weight: 700; letter-spacing: -.7px; }
.splash-sub { margin-top: 5px; font-size: 11.5px; color: var(--on-ink-muted); }
.splash-bar { width: 140px; height: 3px; border-radius: 999px; background: var(--on-ink-soft); overflow: hidden; margin-top: 30px; }
.splash-bar-fill { height: 100%; border-radius: 999px; background: var(--on-ink); transform-origin: left; animation: splashBar 1.1s var(--ease) both; }

@media (min-width: 700px) {
  body { background: var(--desk); }
  .app { box-shadow: var(--app-shadow); }
}

/* Premium motion system. Motion is quiet, short and consistent across screens. */
@keyframes rp-screen-enter {
  from { opacity: 0; transform: translate3d(0, 12px, 0) scale(.996); }
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
@keyframes rp-soft-enter {
  from { opacity: 0; transform: translate3d(0, 9px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes rp-nav-enter {
  from { opacity: 0; transform: translate3d(-50%, 12px, 0); }
  to { opacity: 1; transform: translate3d(-50%, 0, 0); }
}
@keyframes rp-glint {
  0%, 100% { opacity: .38; }
  50% { opacity: .72; }
}
.screen { animation: rp-screen-enter .34s cubic-bezier(.22,.68,.18,1) both; }
.topbar { animation: rp-soft-enter .28s .025s cubic-bezier(.22,.68,.18,1) both; }
.screen > .hero,
.screen > .wallet-balance-card,
.screen > .card,
.screen > .steps,
.screen > .wallet-process,
.screen > .grid-services,
.screen > .empty,
.screen > .wallet-empty {
  animation: rp-soft-enter .34s .07s cubic-bezier(.22,.68,.18,1) both;
}
.screen > .section-head { animation: rp-soft-enter .28s .09s cubic-bezier(.22,.68,.18,1) both; }
.screen .list-item { animation: rp-soft-enter .28s ease both; }
.screen .list-item:nth-child(1) { animation-delay: .035s; }
.screen .list-item:nth-child(2) { animation-delay: .065s; }
.screen .list-item:nth-child(3) { animation-delay: .095s; }
.screen .list-item:nth-child(4) { animation-delay: .125s; }
.screen .list-item:nth-child(5) { animation-delay: .155s; }
.bottom-nav { animation: rp-nav-enter .32s .04s cubic-bezier(.22,.68,.18,1) both; }
.btn, .icon-btn, .chip, .nav-item, .service, .banner, .upload-box {
  -webkit-tap-highlight-color: transparent;
  transition-timing-function: cubic-bezier(.22,.68,.18,1);
}
.btn:active { transform: translateY(1px) scale(.985); }
.card, .wallet-balance-card, .wallet-process, .wallet-empty {
  transition: box-shadow .22s ease, border-color .22s ease, transform .22s cubic-bezier(.22,.68,.18,1);
}
.wallet-balance-card::after {
  content: "";
  position: absolute;
  top: 0;
  left: 20px;
  right: 20px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(21,21,23,.16), transparent);
  animation: rp-glint 3.2s ease-in-out infinite;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .screen, .topbar, .screen > .hero, .screen > .card, .screen .list-item, .bottom-nav {
    animation: none !important;
    transform: none !important;
  }
  .wallet-balance-card::after { animation: none !important; }
}

/* Wallet balance: clean editorial hierarchy, not a generic black promo card. */
.wallet-balance-card {
  position: relative; overflow: hidden; margin-top: 2px; padding: 19px 20px 16px;
  border: 1px solid #deddd6; border-radius: 23px;
  background: linear-gradient(145deg, #fff 0%, #f8f7f3 62%, #efeee9 100%);
  box-shadow: 0 10px 26px rgba(21,21,23,.055), 0 1px 2px rgba(21,21,23,.035);
  color: var(--ink);
}
.wallet-balance-head, .wallet-balance-label, .wallet-balance-foot { display: flex; align-items: center; }
.wallet-balance-head { justify-content: space-between; gap: 12px; }
.wallet-balance-label { gap: 11px; min-width: 0; }
.wallet-balance-icon {
  display: flex; align-items: center; justify-content: center; width: 39px; height: 39px;
  flex: none; border-radius: 13px; background: #efeee9; color: #252528; border: 1px solid #e4e3dc;
}
.wallet-balance-kicker { font-size: 10px; line-height: 1.3; font-weight: 700; letter-spacing: .105em; color: #77777b; }
.wallet-balance-caption { margin-top: 3px; font-size: 11px; color: #89898d; }
.wallet-status {
  display: inline-flex; align-items: center; gap: 6px; padding: 6px 9px; border-radius: 999px;
  border: 1px solid #e1e0d9; background: rgba(255,255,255,.76); color: #5d625d;
  font-size: 9px; font-weight: 700; letter-spacing: .08em; flex: none;
}
.wallet-status-dot { width: 6px; height: 6px; border-radius: 50%; background: #71866d; }
.wallet-balance-amount {
  margin-top: 20px; color: #171719; font-size: clamp(34px, 9vw, 42px);
  font-weight: 700; line-height: 1.06; letter-spacing: -.055em; font-variant-numeric: tabular-nums;
}
.wallet-balance-divider { height: 1px; margin: 17px 0 12px; background: #e8e7e1; }
.wallet-balance-foot { justify-content: space-between; gap: 10px; color: #77777b; font-size: 10.5px; }
.wallet-balance-foot span { display: inline-flex; align-items: center; gap: 6px; }
.wallet-balance-foot span:first-child { color: #4d514d; font-weight: 600; }
.wallet-process {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); overflow: hidden;
  border: 1px solid var(--line); border-radius: 17px; background: rgba(255,255,255,.78); box-shadow: var(--shadow-sm);
}
.wallet-process-step { min-width: 0; display: flex; flex-direction: column; gap: 7px; padding: 13px 11px 14px; }
.wallet-process-step + .wallet-process-step { border-left: 1px solid var(--line); }
.wallet-process-number { color: #85858a; font-size: 9px; line-height: 1; font-weight: 700; letter-spacing: .12em; }
.wallet-process-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.wallet-process-copy strong { color: #29292c; font-size: 11px; line-height: 1.25; font-weight: 700; }
.wallet-process-copy span { color: #828287; font-size: 9px; line-height: 1.35; overflow-wrap: anywhere; }
.wallet-empty {
  display: flex; align-items: center; gap: 12px; margin-top: 8px; padding: 14px 15px;
  border: 1px solid var(--line); border-radius: 16px; background: rgba(255,255,255,.72);
}
.wallet-empty-icon {
  display: flex; align-items: center; justify-content: center; width: 38px; height: 38px;
  flex: none; border-radius: 12px; background: #efeee9; color: #6f6f74;
}
.wallet-empty-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.wallet-empty-copy strong { font-size: 12px; color: #353538; font-weight: 700; }
.wallet-empty-copy span { font-size: 10.5px; color: #818186; line-height: 1.4; }
@media (max-width: 370px) {
  .wallet-process-step { padding: 11px 8px 12px; }
  .wallet-process-copy strong { font-size: 10px; }
  .wallet-process-copy span { font-size: 8px; }
  .wallet-balance-card { padding: 17px 16px 14px; }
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
            svg { view_box: "0 0 486 298", width: "32", height: "19.6",
                path { d: "{LOGO_MARK_PATH}", fill: "currentColor", fill_rule: "evenodd" }
            }
        }
    }
}

/// Pull-to-refresh gesture. The browser keeps the scroll position, so a pull
/// only starts at the very top of the page; past the threshold the script
/// pings Rust through `document::eval` and the screen refreshes for real.
pub const PULL_TO_REFRESH_SCRIPT: &str = r#"(function () {
  var tries = 0;
  function start() {
    var root = document.querySelector('[data-ptr]');
    if (!root) {
      if (tries++ < 90) requestAnimationFrame(start);
      return;
    }
    var old = document.getElementById('p2s-ptr');
    if (old) old.remove();

    // Listen on the whole app shell so a pull that begins on the sticky
    // top bar works too. The old screen's listeners are removed as soon as
    // its [data-ptr] root leaves the DOM.
    var surface = root.closest('.app') || root;

    var indicator = document.createElement('div');
    indicator.id = 'p2s-ptr';
    indicator.setAttribute('aria-hidden', 'true');
    indicator.style.cssText = 'position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top));z-index:140;display:flex;align-items:center;gap:8px;padding:9px 15px;border-radius:999px;background:#151517;color:#F8F7F3;font-family:Satoshi,system-ui,sans-serif;font-size:11.5px;font-weight:600;letter-spacing:.01em;box-shadow:0 12px 32px rgba(21,21,23,.28);transform:translate(-50%,-160%);opacity:0;transition:transform .18s ease,opacity .18s ease;pointer-events:none;';
    var ring = document.createElement('span');
    ring.id = 'p2s-ptr-ring';
    ring.style.cssText = 'width:13px;height:13px;border-radius:50%;border:2px solid rgba(248,247,243,.32);border-top-color:#F8F7F3;';
    var text = document.createElement('span');
    text.textContent = 'Pull to refresh';
    indicator.appendChild(ring);
    indicator.appendChild(text);
    document.body.appendChild(indicator);

    var startY = 0;
    var distance = 0;
    var tracking = false;
    var busy = false;

    function setVisible(show) {
      indicator.style.transform = show ? 'translate(-50%,0)' : 'translate(-50%,-160%)';
      indicator.style.opacity = show ? '1' : '0';
    }
    function paint(label, spinning) {
      text.textContent = label;
      ring.style.animation = spinning ? 'spin .7s linear infinite' : 'none';
    }

    function onStart(event) {
      if (busy || event.touches.length !== 1) return;
      if (event.target && event.target.closest && event.target.closest('.bottom-nav, .sheet')) return;
      if (window.scrollY > 0) return;
      tracking = true;
      startY = event.touches[0].clientY;
      distance = 0;
    }

    function onMove(event) {
      if (!tracking || event.touches.length !== 1) return;
      var dy = event.touches[0].clientY - startY;
      if (dy <= 0) {
        distance = 0;
        if (!busy) setVisible(false);
        return;
      }
      if (window.scrollY > 0) {
        tracking = false;
        if (!busy) setVisible(false);
        return;
      }
      if (event.cancelable) event.preventDefault();
      distance = Math.min(130, dy);
      if (distance < 10) {
        if (!busy) setVisible(false);
        return;
      }
      setVisible(true);
      paint(distance >= 78 ? 'Release to refresh' : 'Pull to refresh', false);
    }

    function finish() {
      if (!tracking) return;
      tracking = false;
      if (distance >= 78) {
        busy = true;
        paint('Refreshing…', true);
        try { dioxus.send('refresh'); } catch (_) {}
        setTimeout(function () {
          busy = false;
          distance = 0;
          setVisible(false);
        }, 1500);
      } else {
        distance = 0;
        setVisible(false);
      }
    }

    surface.addEventListener('touchstart', onStart, { passive: true });
    surface.addEventListener('touchmove', onMove, { passive: false });
    surface.addEventListener('touchend', finish, { passive: true });
    surface.addEventListener('touchcancel', finish, { passive: true });

    var guard = setInterval(function () {
      if (!root.isConnected) {
        clearInterval(guard);
        surface.removeEventListener('touchstart', onStart);
        surface.removeEventListener('touchmove', onMove);
        surface.removeEventListener('touchend', finish);
        surface.removeEventListener('touchcancel', finish);
        if (indicator.parentNode) indicator.parentNode.removeChild(indicator);
      }
    }, 300);
  }
  start();
})();
"#;

/// Mounts the pull gesture on the nearest `[data-ptr]` screen container.
#[component]
pub fn PullToRefresh(on_refresh: EventHandler<()>) -> Element {
    use_hook(move || {
        spawn(async move {
            let mut eval = document::eval(PULL_TO_REFRESH_SCRIPT);
            while let Ok(message) = eval.recv::<String>().await {
                if message == "refresh" {
                    on_refresh.call(());
                }
            }
        });
    });
    rsx! {}
}

/// Sticky header with a working back button, used by every pushed screen.
/// Sub-headings are deliberately gone: the title alone names the task.
pub fn header(app: crate::app::App, title: String) -> Element {
    rsx! {
        div { class: "topbar",
            button {
                class: "icon-btn",
                onclick: move |_| app.back(),
                Icon { name: "arrow-left".to_string(), size: 19 }
            }
            div { class: "grow",
                h1 { "{title}" }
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
