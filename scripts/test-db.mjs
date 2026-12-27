// Runs the migrations against an in-process Postgres (PGlite) and exercises the
// money paths. This is the fastest way to catch SQL errors before deploying:
//   pnpm test:db
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { pgcrypto } });
const sql = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");

const check = (name, ok, extra = "") => {
  if (!ok) {
    console.error(`✗ ${name}${extra ? ` — ${extra}` : ""}`);
    process.exitCode = 1;
  } else {
    console.log(`✓ ${name}`);
  }
};

await db.exec(`
  create schema if not exists auth;
  create table if not exists auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    phone text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text, public boolean default false);
  create table if not exists storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text, name text, owner uuid
  );
`);

const migrations = readdirSync(new URL("../supabase/migrations", import.meta.url))
  .filter((f) => f.endsWith(".sql"))
  .sort();
for (const f of migrations) {
  await db.exec(sql(f));
  console.log(`  applied ${f}`);
}

const asUser = async (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const one = async (q, p) => (await db.query(q, p)).rows[0];
const wallet = async (id) =>
  Number((await one("select balance_paise from wallets where user_id=$1", [id])).balance_paise);

// ---------------------------------------------------------------------------
const cat = await one("select count(*)::int as n from categories");
check("catalogue seeded", cat.n === 27, `categories=${cat.n}`);
check("billers seeded", (await one("select count(*)::int n from billers")).n === 139);
const badges = await one(
  `select (select badge from categories where id='mobile') as mobile,
          (select badge from categories where id='ev') as blank`
);
check("mobile recharge badge defaults to Upto 4% Cashback",
  badges.mobile === "Upto 4% Cashback" && badges.blank === null);

// BetaPay branding: defaults, seed copy, functions and legacy-row migration.
const brand = await one(
  `select app_name, upi_name, upi_vpa, support_email,
          (select count(*)::int from content_pages
            where title ~* '(pay2smart|pay2back|rechargepay)'
               or body ~* '(pay2smart|pay2back|rechargepay)') as legacy_pages,
          (select count(*)::int from banners
            where title ~* '(pay2smart|pay2back|rechargepay)'
               or subtitle ~* '(pay2smart|pay2back|rechargepay)'
               or eyebrow ~* '(pay2smart|pay2back|rechargepay)') as legacy_banners,
          (select count(*)::int from notifications
            where title ~* '(pay2smart|pay2back|rechargepay)'
               or body ~* '(pay2smart|pay2back|rechargepay)') as legacy_notifications
   from app_settings where id = 1`
);
check("BetaPay settings defaults",
  brand.app_name === "BetaPay" && brand.upi_name === "BetaPay"
  && brand.upi_vpa === "betapay@upi" && brand.support_email === "care@betapay.example");
check("BetaPay seed content has no old brand",
  brand.legacy_pages === 0 && brand.legacy_banners === 0 && brand.legacy_notifications === 0);
const functions = await one(
  `select
     (select prosrc like '%Welcome to BetaPay%' and prosrc not like '%Pay2Smart%'
        from pg_proc where proname = 'handle_new_user' limit 1) as trigger_ok,
     (select prosrc like '%credited to your BetaPay wallet%' and prosrc not like '%Pay2Smart%'
        from pg_proc where proname = 'approve_topup' limit 1) as topup_ok,
     (select column_default like '%BetaPay offer%'
        from information_schema.columns
       where table_schema = 'public' and table_name = 'banners' and column_name = 'eyebrow') as banner_default_ok`
);
check("BetaPay function and column defaults",
  functions.trigger_ok === true && functions.topup_ok === true && functions.banner_default_ok === true);
await db.query(
  `insert into content_pages (slug, title, body)
   values ('legacy_brand_test', 'About Pay2Smart', 'care@pay2smart.example')`
);
await db.exec(sql("20261224000100_rebrand_betapay.sql"));
const migratedPage = await one(
  "select title, body from content_pages where slug = 'legacy_brand_test'"
);
check("BetaPay migration rewrites legacy stored copy",
  migratedPage.title === "About BetaPay" && migratedPage.body === "care@betapay.example");
await db.query("delete from content_pages where slug = 'legacy_brand_test'");
await db.query("update categories set badge = 'Flat ₹50 off' where id = 'ev'");
check("category badge accepts custom text",
  (await one("select badge from categories where id='ev'")).badge === "Flat ₹50 off");
await db.query("update categories set badge = '' where id = 'ev'");
check("category badge can be cleared",
  (await one("select badge from categories where id='ev'")).badge === "");
await db.query("update categories set badge = null where id = 'ev'");

// Robotik Airtel/Jio/Vi codes and ZivPe BSNL/DTH codes.
const zivpeOps = await one(
  `select
     (select provider_code from operators where code='jio' and category_id='mobile') as jio_robotik,
     (select provider_code from operators where code='airtel' and category_id='mobile') as airtel_robotik,
     (select zivpe_code from operators where code='airtel' and category_id='mobile') as airtel_zivpe,
     (select zivpe_code_low from operators where code='airtel' and category_id='mobile') as airtel_low,
     (select zivpe_low_max_paise from operators where code='airtel' and category_id='mobile') as airtel_max,
     (select provider_code from operators where code='vi' and category_id='mobile') as vi_robotik,
     (select zivpe_code from operators where code='bsnl' and category_id='mobile') as bsnl_zivpe,
     (select zivpe_code from operators where code='tata_play' and category_id='dth') as tatasky_zivpe`
);
check("Robotik mobile and ZivPe BSNL/DTH operator codes seeded",
  zivpeOps.jio_robotik === "3" && zivpeOps.airtel_robotik === "1"
  && zivpeOps.airtel_zivpe === null && zivpeOps.airtel_low === null
  && zivpeOps.airtel_max == null && zivpeOps.vi_robotik === "4"
  && zivpeOps.bsnl_zivpe === "7" && zivpeOps.tatasky_zivpe === "11");
const zivpeBillers = await db.query(
  `select code, provider_code from billers
   where code in ('elec_bses_rajdhani','postpaid_airtel','datacard_bsnl') order by code`
);
check("ZivPe biller codes seeded",
  zivpeBillers.rows.length === 3
  && zivpeBillers.rows.every((b) =>
    b.code === "elec_bses_rajdhani" ? b.provider_code === "510"
    : b.code === "postpaid_airtel" ? b.provider_code === "411"
    : b.provider_code === "13"));
check("bill fetch cache table has RLS and no client grants",
  (await one("select relrowsecurity from pg_class where oid='public.bill_fetch_cache'::regclass")).relrowsecurity === true
  && (await one(
    "select has_table_privilege('anon','public.bill_fetch_cache','select') as a, has_table_privilege('authenticated','public.bill_fetch_cache','select') as u"
  )).a === false);

const userAuth = await one(
  `insert into auth.users (email, raw_user_meta_data)
   values ('asha@betapay.test', '{"full_name":"Asha Verma","phone":"+919000000001","referral_code":"ASHA1234"}'::jsonb)
   returning id`
);
const user = await one("select id, referral_code from profiles where id=$1", [userAuth.id]);
check("auth trigger creates profile", Boolean(user) && user.referral_code !== "");
check("profile creates wallet", (await wallet(user.id)) === 0);
check("auth trigger stores canonical phone",
  (await one("select phone from profiles where id=$1", [user.id])).phone === "+919000000001");
await db.query("update profiles set phone='98765 43210' where id=$1", [user.id]);
check("profile update normalizes phone",
  (await one("select phone from profiles where id=$1", [user.id])).phone === "+919876543210");
let phoneClearRejected = false;
try {
  await db.query("update profiles set phone='' where id=$1", [user.id]);
} catch (e) {
  phoneClearRejected = /PHONE_REQUIRED/.test(e.message);
}
check("profile phone cannot be cleared", phoneClearRejected
  && (await one("select phone from profiles where id=$1", [user.id])).phone === "+919876543210");
await db.query("update profiles set phone='9000000001' where id=$1", [user.id]);
check("legal pages seeded", (await one("select count(*)::int n from content_pages")).n >= 4);
await asUser(user.id);

// Top up ₹500 as service role would.
let bal = await one("select wallet_apply($1, 50000, 'topup', 'topup', 't1', 'seed', null) b", [user.id]);
check("wallet top-up", Number(bal.b) === 50000);

const plan = await one("select id, amount_paise from plans where operator_code='jio' order by amount_paise limit 1");
const orderRes = await one(
  `select start_recharge($1,'mobile','jio',null,'9000000001',null,$2,$3,null,$4,'{}'::jsonb) o`,
  [user.id, plan.id, plan.amount_paise, "idem-mobile-0001"]
);
const order = orderRes.o;
check("order debits wallet", Number(order.amount_paise) === Number(plan.amount_paise)
  && (await wallet(user.id)) === 50000 - Number(plan.amount_paise));
check("order is processing", order.status === "processing");

const replay = await one(
  `select start_recharge($1,'mobile','jio',null,'9000000001',null,$2,$3,null,$4,'{}'::jsonb) o`,
  [user.id, plan.id, plan.amount_paise, "idem-mobile-0001"]
);
check("idempotent replay does not double-debit", replay.o.id === order.id
  && (await wallet(user.id)) === 50000 - Number(plan.amount_paise));

await db.query("select finish_recharge($1, true, 'DEMO-123', null)", [order.id]);
check("successful order", (await one("select status from orders where id=$1", [order.id])).status === "success");

// Coupon + failure path
const orderRes2 = await one(
  `select start_recharge($1,'mobile','jio',null,'9000000002',null,$2,$3,'WELCOME10',$4,'{}'::jsonb) o`,
  [user.id, plan.id, plan.amount_paise, "idem-mobile-0002"]
);
const order2 = orderRes2.o;
const order2Discount = Number(order2.meta?.coupon_discount_paise ?? 0);
check("coupon discount recorded", order2Discount > 0
  && Number(order2.cashback_paise) === 0
  && order2.coupon_code === "WELCOME10");
const couponPayable = Math.max(Number(plan.amount_paise) - order2Discount, 0);
check("coupon reduces wallet debit", (await wallet(user.id)) === 50000
  - Number(plan.amount_paise)
  - couponPayable);
const beforeFail = await wallet(user.id);
await db.query("select finish_recharge($1, false, 'DEMO-ERR', 'Operator downtime')", [order2.id]);
check("failed order refunds discounted payable amount", (await wallet(user.id)) === beforeFail + couponPayable);
check("refund ledger written", (await one(
  "select count(*)::int n from wallet_ledger where user_id=$1 and entry_type='refund'", [user.id]
)).n === 1);
const failNote = await one(
  "select body from notifications where action_value=$1 order by id desc limit 1",
  [order2.id]
);
check("failure notification shows discounted payable",
  failNote.body.includes((couponPayable / 100).toFixed(2)));

// Second coupon use must be rejected
let couponRejected = false;
try {
  await db.query(
    `select start_recharge($1,'mobile','jio',null,'9000000003',null,$2,$3,'WELCOME10',$4,'{}'::jsonb)`,
    [user.id, plan.id, plan.amount_paise, "idem-mobile-0003"]
  );
} catch (e) {
  couponRejected = /COUPON_ALREADY_USED/.test(e.message);
}
check("per-user coupon limit", couponRejected);

// TPIN
await db.query("select set_tpin('1234', null)");
check("tpin verify", (await one("select verify_tpin($1,'1234') ok", [user.id])).ok === true);
check("wrong tpin rejected", (await one("select verify_tpin($1,'9999') ok", [user.id])).ok === false);

// Top-up approval by staff
const staffAuth = await one("insert into auth.users (email, raw_user_meta_data) values ('ops@betapay.test', '{\"full_name\":\"Ops\"}'::jsonb) returning id");
await db.query("insert into staff (user_id,email,full_name,role) values ($1,'ops@betapay.test','Ops','ops')", [staffAuth.id]);
const topup = await one(
  `insert into topups (user_id, amount_paise, method) values ($1, 100000, 'manual') returning id`,
  [user.id]
);
await asUser(user.id);
await db.query("select submit_topup_proof($1, '123456789012', 'https://cdn.example.com/proof.jpg')", [topup.id]);
const proof = await one("select utr, screenshot_url from topups where id=$1", [topup.id]);
check("customer submits UTR + screenshot", proof.utr === "123456789012" && proof.screenshot_url !== null);
await asUser(staffAuth.id);
const approved = await one("select approve_topup($1, null, 'UTR verified') r", [topup.id]);
check("staff approves top-up", approved.r.status === "paid");
check("top-up credited once", (await wallet(user.id)) === beforeFail + couponPayable + 100000);
const approvedAgain = await one("select approve_topup($1, null, 'again') r", [topup.id]);
check("top-up approval idempotent", approvedAgain.r.replayed === true
  && (await wallet(user.id)) === beforeFail + couponPayable + 100000);

const metrics = await one("select admin_metrics(30) m");
check("admin metrics", metrics.m.gmv_paise > 0 && Array.isArray(metrics.m.daily));

// RLS: a customer can read only their own order, and cannot write wallets.
const otherAuth = await one(
  `insert into auth.users (email, raw_user_meta_data) values ('ravi@betapay.test', '{"full_name":"Ravi"}'::jsonb) returning id`
);
const other = await one("select id from profiles where id=$1", [otherAuth.id]);
await db.query("insert into orders (user_id, category_id, account_ref, amount_paise, idempotency_key) values ($1,'mobile','9000000009',1000,'idem-other-1')", [other.id]);
await asUser(user.id);
await db.query("set role authenticated");
const visible = await one("select count(*)::int n from orders");
const own = await one("select count(*)::int n from orders where user_id=$1", [user.id]);
check("RLS shows only own orders", visible.n === own.n && visible.n === 2, `visible=${visible.n} own=${own.n}`);
let walletWriteBlocked = false;
try {
  await db.query("update wallets set balance_paise = 999999999");
} catch (e) {
  walletWriteBlocked = true;
}
check("wallet writes blocked for customers", walletWriteBlocked);
await db.query("reset role");

// ---------------------------------------------------------------------------
// Robotik/ZivPe provider flow, pending settlement and provider metadata
// ---------------------------------------------------------------------------
const providerRoute = await one(
  `select
     (select provider_code from operators where code='jio' and category_id='mobile') as jio_provider,
     (select provider_code from operators where code='airtel' and category_id='mobile') as airtel_provider,
     (select robotik_lapu_id from operators where code='airtel' and category_id='mobile') as airtel_lapu_id`
);
check("Airtel and Jio Robotik mappings plus optional LAPU field",
  providerRoute.jio_provider === "3" && providerRoute.airtel_provider === "1"
  && providerRoute.airtel_lapu_id === null);

await db.query("update app_settings set cashback_percent_bps = 0 where id = 1");
const beforeProvider = await wallet(user.id);
const providerOrder = (await one(
  `select start_recharge($1,'mobile','jio',null,'9000000010',null,$2,$3,null,'idem-provider-0001','{}'::jsonb) o`,
  [user.id, plan.id, plan.amount_paise]
)).o;
check("live provider order can start", providerOrder.status === "processing");
check("routed provider can be recorded before submission",
  (await one("select set_recharge_provider($1,'zivpe') ok", [providerOrder.id])).ok === true
  && (await one("select provider from orders where id=$1", [providerOrder.id])).provider === "zivpe");
check("provider claim succeeds once",
  (await one("select claim_recharge_provider($1) ok", [providerOrder.id])).ok === true
  && (await one("select claim_recharge_provider($1) ok", [providerOrder.id])).ok === false);

const pendingResult = await one(
  `select record_provider_result($1,'pending',null,null,'pending','Awaiting operator',null,null,'{}'::jsonb,90) r`,
  [providerOrder.id]
);
let row = await one("select status, provider_status, provider_message, provider_checked_at, provider_next_check_at from orders where id=$1", [providerOrder.id]);
check("provider pending keeps order processing", pendingResult.r.status === "processing"
  && row.status === "processing" && row.provider_status === "pending"
  && row.provider_checked_at !== null && row.provider_next_check_at !== null);
check("provider pending does not refund", (await wallet(user.id)) === beforeProvider - Number(plan.amount_paise));
check("status check throttled for 90s",
  (await one("select claim_status_check($1, 90) ok", [providerOrder.id])).ok === false);
await db.query(
  "update orders set provider_checked_at = now() - interval '91 seconds', provider_next_check_at = null where id=$1",
  [providerOrder.id]
);
check("status check allowed after 90s",
  (await one("select claim_status_check($1, 90) ok", [providerOrder.id])).ok === true);

const settled = await one(
  `select record_provider_result($1,'success','RTX-1',null,'success','Recharge successful','RID-1','REQ-1','{}'::jsonb,90) r`,
  [providerOrder.id]
);
row = await one("select status, provider_status, provider_ref, provider_recharge_id, provider_req_id from orders where id=$1", [providerOrder.id]);
check("provider success settles order and refs", settled.r.status === "success"
  && row.status === "success" && row.provider_status === "success"
  && row.provider_ref === "RTX-1" && row.provider_recharge_id === "RID-1" && row.provider_req_id === "REQ-1");
const afterProviderSuccess = await wallet(user.id);
const lateResult = await one(
  `select record_provider_result($1,'failure',null,'late failure','failed','late',null,null,'{}'::jsonb,90) r`,
  [providerOrder.id]
);
check("settled order ignores later provider result", lateResult.r.ignored === true
  && (await one("select status from orders where id=$1", [providerOrder.id])).status === "success"
  && (await wallet(user.id)) === afterProviderSuccess);

// Cashback is credited on success without reducing the amount debited up front.
await db.query("update app_settings set cashback_percent_bps = 200 where id = 1");
const beforeCashback = await wallet(user.id);
const cashbackOrder = (await one(
  `select start_recharge($1,'mobile','jio',null,'9000000011',null,$2,$3,null,'idem-cashback-0001','{}'::jsonb) o`,
  [user.id, plan.id, plan.amount_paise]
)).o;
const expectedCashback = (Number(plan.amount_paise) * 200) / 10000;
check("cashback does not reduce upfront debit", Number(cashbackOrder.cashback_paise) === expectedCashback
  && (await wallet(user.id)) === beforeCashback - Number(plan.amount_paise));
await db.query("select finish_recharge($1, true, 'CB-1', null)", [cashbackOrder.id]);
check("cashback credited once on success", (await wallet(user.id)) === beforeCashback - Number(plan.amount_paise) + expectedCashback);
await db.query("update app_settings set cashback_percent_bps = 0 where id = 1");

// Admin manual refund on a successful coupon order returns the discounted payable.
const refundOrder = (await one(
  `select start_recharge($1,'mobile','jio',null,'9000000012',null,$2,$3,'RECHARGE20','idem-adminrefund-0001','{}'::jsonb) o`,
  [user.id, (await one("select id from plans where operator_code='jio' and amount_paise=19900")).id, 19900]
)).o;
const refundPayable = Number(refundOrder.meta.payable_amount_paise);
const beforeAdminRefund = await wallet(user.id);
await db.query("select finish_recharge($1, true, 'RF-1', null)", [refundOrder.id]);
await asUser(staffAuth.id);
const refunded = await one("select admin_refund_order($1, 'test refund') r", [refundOrder.id]);
check("admin refund returns coupon-adjusted payable", refunded.r.status === "refunded"
  && (await wallet(user.id)) === beforeAdminRefund + refundPayable
  && Boolean(await one("select 1 from orders where id=$1 and status='refunded'", [refundOrder.id])));
check("refund notification uses payable", (await one(
  "select body from notifications where action_value=$1 order by id desc limit 1", [refundOrder.id]
)).body.includes((refundPayable / 100).toFixed(2)));
await asUser(user.id);

// Pending submitted orders cannot be manually refunded; failures refund once.
const failOrder = (await one(
  `select start_recharge($1,'mobile','jio',null,'9000000013',null,$2,$3,null,'idem-provider-fail-0001','{}'::jsonb) o`,
  [user.id, (await one("select id from plans where operator_code='jio' and amount_paise=19900")).id, 19900]
)).o;
await db.query("select claim_recharge_provider($1)", [failOrder.id]);
const failPayable = Number(failOrder.meta.payable_amount_paise);
const beforeFailProvider = await wallet(user.id);
await db.query(
  `select record_provider_result($1,'pending',null,null,'pending','Awaiting operator',null,null,'{}'::jsonb,90)`,
  [failOrder.id]
);
await asUser(staffAuth.id);
let blockedPendingRefund = false;
try {
  await db.query("select admin_refund_order($1, 'should not work')", [failOrder.id]);
} catch (e) {
  blockedPendingRefund = /ORDER_STILL_PROCESSING/.test(e.message);
}
check("pending submitted order cannot be manually refunded", blockedPendingRefund);
await asUser(user.id);
const failedProvider = await one(
  `select record_provider_result($1,'failure',null,'Operator declined','failed','Operator declined',null,null,'{}'::jsonb,90) r`,
  [failOrder.id]
);
check("provider failure refunds discounted payable once", failedProvider.r.status === "failed"
  && (await wallet(user.id)) === beforeFailProvider + failPayable);
const retryFail = await one(
  `select record_provider_result($1,'failure',null,'duplicate','failed','duplicate',null,null,'{}'::jsonb,90) r`,
  [failOrder.id]
);
check("failed order not refunded twice", retryFail.r.ignored === true
  && (await wallet(user.id)) === beforeFailProvider + failPayable);

const adminView = await one(
  "select payable_paise, coupon_discount_paise, provider_status, provider_recharge_id from admin_orders where id=$1",
  [providerOrder.id]
);
check("admin_orders exposes provider and payable fields",
  Number(adminView.payable_paise) === Number(plan.amount_paise)
  && adminView.provider_status === "success" && adminView.provider_recharge_id === "RID-1");

console.log("\nDatabase checks finished.");
