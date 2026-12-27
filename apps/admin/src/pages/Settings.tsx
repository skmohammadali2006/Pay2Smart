import { useEffect, useState } from "react";
import { ImagePlus, Info, Megaphone, Save, ShieldAlert, Sparkles, Wallet, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { brandName, hasLegacyBrand, repairBrandText, replaceBrand } from "../lib/brand";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { dateTime } from "../lib/format";
import { uploadImage } from "../lib/media";
import type { AppSettings } from "../lib/types";
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Spinner, Textarea, Toggle } from "../components/ui";

type Form = {
  app_name: string;
  app_tagline: string;
  signup_enabled: boolean;
  support_whatsapp: string;
  support_phone: string;
  support_email: string;
  upi_vpa: string;
  upi_name: string;
  upi_qr_url: string;
  upi_instructions: string;
  provider_mode: "demo" | "live";
  provider_name: string;
  min_topup: string;
  max_topup: string;
  min_recharge: string;
  max_recharge: string;
  cashback_percent: string;
  referral_bonus: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  announcement: string;
};

export function SettingsPage() {
  const { staff } = useAuth();
  const { push } = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legacyBrand, setLegacyBrand] = useState(false);
  const [repairing, setRepairing] = useState(false);

  const isAdmin = staff?.role === "admin";

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error: err }) => {
        setLoading(false);
        if (err || !data) {
          setError(err?.message ?? "Settings row not found. Run the migrations.");
          return;
        }
        const s = data as AppSettings;
        setUpdatedAt(s.updated_at);
        // Older deployments stored the previous brand name. Show the current
        // one straight away so nobody has to retype it, and note that the row
        // still needs a save to be rewritten in the database.
        const text = {
          app_name: brandName(s.app_name),
          app_tagline: replaceBrand(s.app_tagline),
          support_email: replaceBrand(s.support_email),
          upi_vpa: replaceBrand(s.upi_vpa),
          upi_name: brandName(s.upi_name),
          upi_instructions: replaceBrand(s.upi_instructions),
          announcement: replaceBrand(s.announcement),
          maintenance_message: replaceBrand(s.maintenance_message),
        };
        setLegacyBrand(
          hasLegacyBrand(s.app_name) ||
            hasLegacyBrand(s.app_tagline) ||
            hasLegacyBrand(s.support_email) ||
            hasLegacyBrand(s.upi_vpa) ||
            hasLegacyBrand(s.upi_name) ||
            hasLegacyBrand(s.upi_instructions) ||
            hasLegacyBrand(s.announcement) ||
            hasLegacyBrand(s.maintenance_message),
        );
        setForm({
          app_name: text.app_name,
          app_tagline: text.app_tagline,
          signup_enabled: s.signup_enabled,
          support_whatsapp: s.support_whatsapp,
          support_phone: s.support_phone,
          support_email: text.support_email,
          upi_vpa: text.upi_vpa,
          upi_name: text.upi_name,
          upi_qr_url: s.upi_qr_url,
          upi_instructions: text.upi_instructions,
          provider_mode: s.provider_mode,
          provider_name:
            s.provider_mode === "live" &&
            ["", "bbps", "live"].includes(String(s.provider_name ?? "").trim().toLowerCase())
              ? "robotik + zivpe"
              : s.provider_name,
          min_topup: String(s.min_topup_paise / 100),
          max_topup: String(s.max_topup_paise / 100),
          min_recharge: String(s.min_recharge_paise / 100),
          max_recharge: String(s.max_recharge_paise / 100),
          cashback_percent: String(s.cashback_percent_bps / 100),
          referral_bonus: String(s.referral_bonus_paise / 100),
          maintenance_mode: s.maintenance_mode,
          maintenance_message: text.maintenance_message,
          announcement: text.announcement,
        });
      });
  }, []);

  if (loading) return <Spinner label="Loading settings…" />;
  if (!form) {
    return <Card className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error ?? "Settings unavailable."}</Card>;
  }

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  async function save() {
    if (!form) return;
    const f = form;
    setSaving(true);
    const { error: err } = await supabase
      .from("app_settings")
      .update({
        app_name: brandName(f.app_name),
        app_tagline: replaceBrand(f.app_tagline).trim(),
        signup_enabled: f.signup_enabled,
        support_whatsapp: f.support_whatsapp.replace(/\D/g, ""),
        support_phone: f.support_phone.trim(),
        support_email: replaceBrand(f.support_email).trim(),
        upi_vpa: replaceBrand(f.upi_vpa).trim(),
        upi_name: brandName(f.upi_name),
        upi_qr_url: f.upi_qr_url.trim(),
        upi_instructions: replaceBrand(f.upi_instructions).trim(),
        provider_mode: f.provider_mode,
        provider_name: f.provider_name.trim() || (f.provider_mode === "live" ? "robotik + zivpe" : "demo"),
        min_topup_paise: Math.round(Number(f.min_topup || 0) * 100),
        max_topup_paise: Math.round(Number(f.max_topup || 0) * 100),
        min_recharge_paise: Math.round(Number(f.min_recharge || 0) * 100),
        max_recharge_paise: Math.round(Number(f.max_recharge || 0) * 100),
        cashback_percent_bps: Math.round(Number(f.cashback_percent || 0) * 100),
        referral_bonus_paise: Math.round(Number(f.referral_bonus || 0) * 100),
        maintenance_mode: f.maintenance_mode,
        maintenance_message: replaceBrand(f.maintenance_message).trim(),
        announcement: replaceBrand(f.announcement).trim(),
        updated_at: new Date().toISOString(),
        updated_by: staff?.user_id ?? null,
      })
      .eq("id", 1);
    setSaving(false);
    if (err) {
      push({ title: "Could not save settings", description: err.message, tone: "error" });
      return;
    }
    push({ title: "Settings saved", description: "The mobile app picks up the change on its next refresh." });
    setLegacyBrand(false);
    setUpdatedAt(new Date().toISOString());
  }

  async function repairNames() {
    setRepairing(true);
    try {
      const done = await repairBrandText();
      const total = done.settings + done.pages + done.offers + done.coupons;
      push({
        title: total ? "Old brand names fixed" : "Nothing to fix",
        description: total
          ? `Updated ${total} stored ${total === 1 ? "record" : "records"} to BetaPay.`
          : "Every stored name already says BetaPay.",
      });
      setLegacyBrand(false);
      setUpdatedAt(new Date().toISOString());
    } catch (e) {
      push({
        title: "Could not repair names",
        description: e instanceof Error ? e.message : "Try again.",
        tone: "error",
      });
    } finally {
      setRepairing(false);
    }
  }

  async function uploadQr(file: File) {
    if (!form) return;
    setUploadingQr(true);
    try {
      const url = await uploadImage(file, "qr");
      // Persist immediately: the app reads this from app_settings, not local state.
      const { error: err } = await supabase
        .from("app_settings")
        .update({ upi_qr_url: url, updated_at: new Date().toISOString(), updated_by: staff?.user_id ?? null })
        .eq("id", 1);
      if (err) throw new Error(err.message);
      setForm({ ...form, upi_qr_url: url });
      push({ title: "QR code updated", description: "Customers see it the next time they add money." });
    } catch (e) {
      push({ title: "Could not upload QR", description: e instanceof Error ? e.message : "Upload failed.", tone: "error" });
    } finally {
      setUploadingQr(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="System"
        title="Settings"
        subtitle={`Limits, support contacts, payment collection and maintenance. Last saved ${updatedAt ? dateTime(updatedAt) : "—"}.`}
        action={
          isAdmin ? (
            <Button loading={saving} onClick={save} icon={<Save size={15} />}>
              Save changes
            </Button>
          ) : null
        }
      />

      {!isAdmin ? (
        <Card className="mb-4 border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Only an admin can change settings. You can read them here.
        </Card>
      ) : null}

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      {legacyBrand ? (
        <Card className="mb-4 flex items-start gap-3 border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <Info size={16} className="mt-0.5 shrink-0 text-slate-500" />
          <p>
            This row still contains an old brand name. The fields below already show{" "}
            <strong>BetaPay</strong> — press <strong>Save changes</strong> to write it to the database.
          </p>
        </Card>
      ) : null}

      <fieldset disabled={!isAdmin || saving} className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="App identity & support" subtitle="Used across the app and WhatsApp help" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="App name" hint="Shown on the splash, login and receipts">
              <Input value={form.app_name} onChange={(e) => set("app_name", e.target.value)} placeholder="BetaPay" />
            </Field>
            <Field label="Tagline" hint="Shown under the logo on the splash and login screens">
              <Input value={form.app_tagline} onChange={(e) => set("app_tagline", e.target.value)} placeholder="Every bill. One wallet." />
            </Field>
            <Field label="Support email">
              <Input type="email" value={form.support_email} onChange={(e) => set("support_email", e.target.value)} />
            </Field>
            <Field label="WhatsApp number" hint="Digits with country code, e.g. 919876543210">
              <Input value={form.support_whatsapp} onChange={(e) => set("support_whatsapp", e.target.value)} placeholder="919876543210" />
            </Field>
            <Field label="Phone number" hint="Shown when the app cannot open WhatsApp">
              <Input value={form.support_phone} onChange={(e) => set("support_phone", e.target.value)} placeholder="+919876543210" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Home announcement" hint="Empty = hidden. Shown at the top of the home screen.">
                <Textarea value={form.announcement} onChange={(e) => set("announcement", e.target.value)} className="min-h-16" placeholder="Recharges are working normally." />
              </Field>
            </div>
            <div className="sm:col-span-2 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-800">Allow new sign-ups</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  When off, the app hides the create-account tab. Existing customers can still sign in.
                </p>
              </div>
              <Toggle checked={form.signup_enabled} onChange={(v) => set("signup_enabled", v)} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Wallet & top-ups" subtitle="UPI collection details and limits" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="UPI VPA" hint="Where customers send top-up money">
              <Input value={form.upi_vpa} onChange={(e) => set("upi_vpa", e.target.value)} placeholder="business@upi" />
            </Field>
            <Field label="UPI payee name">
              <Input value={form.upi_name} onChange={(e) => set("upi_name", e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="UPI QR code" hint="Customers scan this in the wallet. Upload the QR your bank or UPI app exports.">
                <div className="flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                  {form.upi_qr_url ? (
                    <div className="relative">
                      <img src={form.upi_qr_url} alt="Current UPI QR" className="h-28 w-28 rounded-lg border border-slate-200 bg-white object-contain p-1" />
                      <button
                        type="button"
                        onClick={() => set("upi_qr_url", "")}
                        className="absolute -right-2 -top-2 rounded-full bg-white p-1 text-rose-600 shadow"
                        title="Remove QR (customers will see the UPI ID only)"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-28 w-28 flex-none items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-300">
                      <ImagePlus size={26} />
                    </div>
                  )}
                  <div className="flex-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:ring-emerald-400">
                      <ImagePlus size={14} />
                      {uploadingQr ? "Uploading…" : form.upi_qr_url ? "Replace QR image" : "Upload QR image"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingQr}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadQr(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                      Saved to Cloudflare R2 immediately. Advertising a QR? Make sure it points to <strong>{form.upi_vpa || "your UPI ID"}</strong>.
                      The amount is entered by the customer, so a static QR is fine.
                    </p>
                  </div>
                </div>
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Top-up instructions" hint="Shown above the UTR box on the wallet screen.">
                <Textarea value={form.upi_instructions} onChange={(e) => set("upi_instructions", e.target.value)} className="min-h-20" />
              </Field>
            </div>
            <Field label="Minimum top-up (₹)">
              <Input type="number" value={form.min_topup} onChange={(e) => set("min_topup", e.target.value)} />
            </Field>
            <Field label="Maximum top-up (₹)">
              <Input type="number" value={form.max_topup} onChange={(e) => set("max_topup", e.target.value)} />
            </Field>
            <Field label="Minimum payment (₹)">
              <Input type="number" value={form.min_recharge} onChange={(e) => set("min_recharge", e.target.value)} />
            </Field>
            <Field label="Maximum payment (₹)">
              <Input type="number" value={form.max_recharge} onChange={(e) => set("max_recharge", e.target.value)} />
            </Field>
            <Field label="Site-wide cashback (%)" hint="0 disables automatic cashback">
              <Input type="number" step="0.01" value={form.cashback_percent} onChange={(e) => set("cashback_percent", e.target.value)} />
            </Field>
            <Field label="Referral bonus (₹)" hint="Credited to the referrer on signup">
              <Input type="number" value={form.referral_bonus} onChange={(e) => set("referral_bonus", e.target.value)} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment provider" subtitle="Switch between the demo simulator and the live aggregator" />
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap gap-3">
              {(["demo", "live"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setForm((prev) => {
                      if (!prev) return prev;
                      const currentName = prev.provider_name.trim().toLowerCase();
                      const autoName = mode === "live" ? "robotik + zivpe" : "demo";
                      const shouldReplace = !currentName || currentName === "demo" || currentName === "robotik" ||
                        currentName === "robotik + zivpe" || currentName === "live" || currentName === "bbps";
                      return {
                        ...prev,
                        provider_mode: mode,
                        provider_name: shouldReplace ? autoName : prev.provider_name,
                      };
                    });
                  }}
                  className={`flex-1 rounded-xl border p-4 text-left transition-colors ${
                    form.provider_mode === mode
                      ? "border-emerald-400 bg-emerald-50"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <p className="text-sm font-bold text-slate-900">{mode === "demo" ? "Demo simulator" : "Live aggregator"}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {mode === "demo"
                      ? "Every payment succeeds instantly. Accounts ending 0000 fail so refunds can be tested."
                      : "Uses Robotik (LAPU) for Airtel, Vi and Jio mobile prepaid recharge. Other live services use ZivPe."}
                  </p>
                </button>
              ))}
            </div>
            <Field label="Provider display name">
              <Input value={form.provider_name} onChange={(e) => set("provider_name", e.target.value)} placeholder="robotik + zivpe" />
            </Field>
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-[11px] leading-relaxed text-sky-900">
              <Wallet size={15} className="mt-0.5 shrink-0" />
              <p>
                The mode here is read by the mobile app and edge functions. Live mode routes Airtel, Vi and Jio mobile recharge
                to Robotik and every other recharge or bill to ZivPe. Add{" "}
                <code className="rounded bg-white px-1">ROBOTIK_API_TOKEN</code> and{" "}
                <code className="rounded bg-white px-1">ZIVPE_API_TOKEN</code> as function secrets (optionally{" "}
                <code className="rounded bg-white px-1">ZIVPE_STATIC_IP</code> if you use ZivPe&apos;s static-IP service).
                Set ZivPe codes on operators and billers in Services &amp; plans, and register the{" "}
                <code className="rounded bg-white px-1">provider-callback</code> URL in the ZivPe portal. Both providers
                must accept this server&apos;s outbound IP (403 means the IP or token is blocked).
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Maintenance" subtitle="Pause payments without taking the app down" />
          <div className="space-y-4 p-5">
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert size={17} className="mt-0.5 text-amber-700" />
                  <div>
                    <p className="text-sm font-semibold text-amber-900">Maintenance mode</p>
                    <p className="mt-0.5 text-[11px] text-amber-700">
                      Blocks new recharges and top-ups. Customers can still sign in and view history.
                    </p>
                  </div>
                </div>
                <Toggle checked={form.maintenance_mode} onChange={(v) => set("maintenance_mode", v)} />
              </div>
            </div>
            <Field label="Message shown to customers">
              <Textarea value={form.maintenance_message} onChange={(e) => set("maintenance_message", e.target.value)} />
            </Field>
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
              <Megaphone size={15} className="mt-0.5 shrink-0" />
              <p>
                For a planned pause, turn this on and send a notification from the Notifications page so nobody is
                surprised.
              </p>
            </div>
          </div>
        </Card>
      </fieldset>

      {isAdmin ? (
        <Card className="mt-5 flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-3">
            <Sparkles size={16} className="mt-0.5 shrink-0 text-slate-500" />
            <div>
              <p className="text-sm font-semibold text-slate-800">Old brand text</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Rewrites “Pay2Smart”, “Pay2Back” and “RechargePay” in settings, content pages, offers and coupons. Sent
                notifications keep the wording they were delivered with.
              </p>
            </div>
          </div>
          <Button variant="outline" loading={repairing} disabled={saving} onClick={repairNames}>
            Repair names
          </Button>
        </Card>
      ) : null}

      {isAdmin ? (
        <div className="mt-5 flex justify-end">
          <Button loading={saving} onClick={save} icon={<Save size={15} />}>Save changes</Button>
        </div>
      ) : null}
    </div>
  );
}
