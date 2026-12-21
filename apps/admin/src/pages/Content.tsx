import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  FileText,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { useAuth, canManage } from "../lib/auth";
import { dateTime } from "../lib/format";
import { uploadImage } from "../lib/media";
import type { Banner, Category, ContentPage as ContentDoc } from "../lib/types";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  Textarea,
  Toggle,
} from "../components/ui";

const emptyBanner: Banner = {
  id: "", title: "", subtitle: "", eyebrow: "Pay2Smart offer", image_url: null,
  action_type: "none", action_value: null,
  bg_start: "#FF7A18", bg_end: "#D92D6B", text_color: "#FFFFFF", accent_color: "#FFE28A",
  sort_order: 0, is_active: true, is_coming_soon: false,
};

const BANNER_PRESETS = [
  { name: "Sunset", bg_start: "#FF7A18", bg_end: "#D92D6B", text_color: "#FFFFFF", accent_color: "#FFE28A" },
  { name: "Violet", bg_start: "#6D28D9", bg_end: "#2563EB", text_color: "#FFFFFF", accent_color: "#A7F3D0" },
  { name: "Emerald", bg_start: "#047857", bg_end: "#0E7490", text_color: "#FFFFFF", accent_color: "#FDE68A" },
  { name: "Berry", bg_start: "#BE123C", bg_end: "#7C3AED", text_color: "#FFFFFF", accent_color: "#FBCFE8" },
  { name: "Citrus", bg_start: "#F59E0B", bg_end: "#EA580C", text_color: "#FFFFFF", accent_color: "#FEF3C7" },
  { name: "Ocean", bg_start: "#1D4ED8", bg_end: "#0891B2", text_color: "#FFFFFF", accent_color: "#CFFAFE" },
];

function safeHex(value: string | undefined, fallback: string): string {
  const digits = (value ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(digits) || /^[0-9a-fA-F]{6}$/.test(digits)) {
    return `#${digits.toUpperCase()}`;
  }
  return fallback;
}

function colorInputValue(value: string | undefined, fallback: string): string {
  const hex = safeHex(value, fallback);
  if (hex.length === 4) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return hex.toLowerCase();
}

function onColor(hex: string): string {
  const full = colorInputValue(hex, "#FFE28A").slice(1);
  const channel = (part: string) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(full.slice(0, 2)) +
    0.7152 * channel(full.slice(2, 4)) +
    0.0722 * channel(full.slice(4, 6));
  return luminance > 0.5 ? "#111111" : "#FFFFFF";
}

function bannerWithDefaults(banner: Banner): Banner {
  return {
    ...banner,
    eyebrow: banner.eyebrow ?? "Pay2Smart offer",
    bg_start: safeHex(banner.bg_start, "#FF7A18"),
    bg_end: safeHex(banner.bg_end, "#D92D6B"),
    text_color: safeHex(banner.text_color, "#FFFFFF"),
    accent_color: safeHex(banner.accent_color, "#FFE28A"),
  };
}

function BannerColorField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={colorInputValue(value, fallback)}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono uppercase" maxLength={7} />
      </div>
    </Field>
  );
}

const emptyPage: ContentDoc = {
  slug: "", title: "", body: "", is_active: true, updated_at: "",
};

const STANDARD_PAGES = [
  { slug: "privacy", title: "Privacy Policy" },
  { slug: "terms", title: "Terms & Conditions" },
  { slug: "about", title: "About Pay2Smart" },
  { slug: "refunds", title: "Refund Policy" },
  { slug: "contact", title: "Contact Us" },
  { slug: "faq", title: "Frequently Asked Questions" },
];

type Tab = "banners" | "pages";

export function ContentPage() {
  const { staff } = useAuth();
  const { push } = useToast();
  const canEdit = canManage(staff?.role, "catalog");

  const [tab, setTab] = useState<Tab>("banners");
  const [rows, setRows] = useState<Banner[]>([]);
  const [pages, setPages] = useState<ContentDoc[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState<Banner | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<Banner | null>(null);

  const [pageForm, setPageForm] = useState<ContentDoc | null>(null);
  const [pageSaving, setPageSaving] = useState(false);
  const [pageDeleting, setPageDeleting] = useState<ContentDoc | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [b, c, p] = await Promise.all([
      supabase.from("banners").select("*").order("sort_order"),
      supabase.from("categories").select("*").order("sort_order"),
      supabase.from("content_pages").select("*").order("slug"),
    ]);
    setLoading(false);
    if (b.error) push({ title: "Could not load banners", description: b.error.message, tone: "error" });
    if (p.error) push({ title: "Could not load pages", description: p.error.message, tone: "error" });
    setRows(((b.data ?? []) as Banner[]).map(bannerWithDefaults));
    setCategories((c.data ?? []) as Category[]);
    setPages((p.data ?? []) as ContentDoc[]);
  }, [push]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!form || !canEdit) return;
    if (!form.title.trim()) {
      push({ title: "A title is required", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      eyebrow: form.eyebrow.trim(),
      image_url: form.image_url,
      action_type: form.action_type,
      action_value: form.action_value,
      bg_start: safeHex(form.bg_start, "#FF7A18"),
      bg_end: safeHex(form.bg_end, "#D92D6B"),
      text_color: safeHex(form.text_color, "#FFFFFF"),
      accent_color: safeHex(form.accent_color, "#FFE28A"),
      sort_order: form.sort_order,
      is_active: form.is_active,
      is_coming_soon: form.is_coming_soon,
    };
    const { error } = form.id
      ? await supabase.from("banners").update(payload).eq("id", form.id)
      : await supabase.from("banners").insert(payload);
    setSaving(false);
    if (error) push({ title: "Could not save banner", description: error.message, tone: "error" });
    else {
      push({ title: "Banner saved" });
      setForm(null);
      load();
    }
  }

  async function upload(file: File) {
    if (!form) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, "banners");
      setForm((current) => (current ? { ...current, image_url: url } : current));
      push({ title: "Banner image uploaded to Cloudflare R2" });
    } catch (e) {
      push({ title: "Upload failed", description: e instanceof Error ? e.message : "Try again.", tone: "error" });
    } finally {
      setUploading(false);
    }
  }

  async function remove() {
    if (!deleting || !canEdit) return;
    const { error } = await supabase.from("banners").delete().eq("id", deleting.id);
    if (error) push({ title: "Could not delete", description: error.message, tone: "error" });
    else { push({ title: "Banner deleted" }); setDeleting(null); load(); }
  }

  async function savePage() {
    if (!pageForm || !canEdit) return;
    const slug = pageForm.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!/^[a-z0-9-]{2,40}$/.test(slug)) {
      push({ title: "Use a short slug", description: "Lowercase letters, numbers and hyphens, e.g. shipping-policy.", tone: "error" });
      return;
    }
    if (!pageForm.title.trim() || pageForm.body.trim().length < 20) {
      push({ title: "Title and body are required", description: "Write at least a sentence in the body.", tone: "error" });
      return;
    }
    setPageSaving(true);
    const existing = pages.some((p) => p.slug === slug);
    const { error } = existing
      ? await supabase
          .from("content_pages")
          .update({
            title: pageForm.title.trim(),
            body: pageForm.body.trim(),
            is_active: pageForm.is_active,
            updated_at: new Date().toISOString(),
          })
          .eq("slug", slug)
      : await supabase.from("content_pages").insert({
          slug,
          title: pageForm.title.trim(),
          body: pageForm.body.trim(),
          is_active: pageForm.is_active,
        });
    setPageSaving(false);
    if (error) push({ title: "Could not save page", description: error.message, tone: "error" });
    else {
      push({ title: "Page saved", description: "The app picks it up the next time it opens the page." });
      setPageForm(null);
      load();
    }
  }

  async function removePage() {
    if (!pageDeleting || !canEdit) return;
    const { error } = await supabase.from("content_pages").delete().eq("slug", pageDeleting.slug);
    if (error) push({ title: "Could not delete page", description: error.message, tone: "error" });
    else { push({ title: "Page deleted" }); setPageDeleting(null); load(); }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="App content"
        title="Banners & legal pages"
        subtitle="Home carousel images and the Privacy, Terms, About and help pages customers read in the app."
        action={
          canEdit ? (
            tab === "banners" ? (
              <Button size="sm" icon={<Plus size={14} />} onClick={() => setForm({ ...emptyBanner, sort_order: rows.length * 10 + 10 })}>
                New banner
              </Button>
            ) : (
              <Button size="sm" icon={<Plus size={14} />} onClick={() => setPageForm({ ...emptyPage })}>
                New page
              </Button>
            )
          ) : null
        }
      />

      {!canEdit ? (
        <Card className="mb-4 border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Your role can view content but not change it. Ask an admin or ops teammate to edit pages.
        </Card>
      ) : null}

      <div className="mb-5">
        <Tabs
          tabs={[
            { id: "banners" as Tab, label: `Banners (${rows.length})` },
            { id: "pages" as Tab, label: `Legal pages (${pages.length})` },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {loading ? (
        <Spinner />
      ) : tab === "banners" ? (
        rows.length === 0 ? (
          <Card><EmptyState icon={<ImagePlus size={20} />} title="No banners yet" description="Add a banner to highlight an offer or a service." /></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((b) => {
              const start = safeHex(b.bg_start, "#FF7A18");
              const end = safeHex(b.bg_end, "#D92D6B");
              const text = safeHex(b.text_color, "#FFFFFF");
              const accent = safeHex(b.accent_color, "#FFE28A");
              return (
              <Card key={b.id} className="overflow-hidden">
                <div
                  className="relative flex h-40 flex-col justify-end overflow-hidden bg-[#0B1F33] p-4"
                  style={{ backgroundImage: `linear-gradient(135deg, ${start} 0%, ${end} 100%)`, color: text }}
                >
                  {b.image_url ? (
                    <>
                      <img src={b.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />
                      <div
                        className="absolute inset-0"
                        style={{ backgroundImage: `linear-gradient(90deg, ${start} 0%, transparent 88%)` }}
                      />
                    </>
                  ) : null}
                  <div
                    className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full opacity-20"
                    style={{ backgroundColor: accent }}
                  />
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span
                      className="max-w-[70%] truncate rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest"
                      style={{ backgroundColor: accent, color: onColor(accent) }}
                    >
                      {b.eyebrow || "Pay2Smart offer"}
                    </span>
                    <span
                      className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold"
                      style={{ backgroundColor: accent, color: onColor(accent) }}
                    >
                      →
                    </span>
                  </div>
                  <div className="relative z-10 mt-4">
                    <p className="text-base font-bold leading-tight" style={{ color: text }}>{b.title}</p>
                    {b.subtitle ? <p className="mt-1 line-clamp-2 text-[11px] opacity-85" style={{ color: text }}>{b.subtitle}</p> : null}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0 text-[11px] text-slate-500">
                    <p className="truncate capitalize">Action: {b.action_type}{b.action_value ? ` → ${b.action_value}` : ""}</p>
                    <p className="mt-0.5 flex items-center gap-1.5">
                      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${b.is_coming_soon ? "bg-amber-100 text-amber-800" : b.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {b.is_coming_soon ? "Coming soon" : b.is_active ? "Live" : "Hidden"}
                      </span>
                      <span>Sort {b.sort_order}</span>
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setForm(bannerWithDefaults({ ...b }))}><Pencil size={13} /></Button>
                      <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => setDeleting(b)}><Trash2 size={13} /></Button>
                    </div>
                  ) : null}
                </div>
              </Card>
              );
            })}
          </div>
        )
      ) : pages.length === 0 ? (
        <Card><EmptyState icon={<BookOpen size={20} />} title="No pages yet" description="Run the seed migration or add Privacy and Terms pages below." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {pages.map((p) => (
            <Card key={p.slug} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
                    <FileText size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{p.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">/{p.slug}</p>
                  </div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {p.is_active ? "Published" : "Hidden"}
                </span>
              </div>
              <p className="mt-3 line-clamp-4 flex-1 text-xs leading-relaxed text-slate-500">
                {p.body.replace(/\s+/g, " ").slice(0, 260)}{p.body.length > 260 ? "…" : ""}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[10px] text-slate-400">Updated {p.updated_at ? dateTime(p.updated_at) : "—"}</span>
                {canEdit ? (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" icon={<Pencil size={13} />} onClick={() => setPageForm({ ...p })}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => setPageDeleting(p)}><Trash2 size={13} /></Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Banner editor */}
      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? "Edit banner" : "New banner"}
        width="max-w-xl"
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button loading={saving} onClick={save}>Save banner</Button></>}
      >
        {form ? (
          (() => {
            const start = safeHex(form.bg_start, "#FF7A18");
            const end = safeHex(form.bg_end, "#D92D6B");
            const text = safeHex(form.text_color, "#FFFFFF");
            const accent = safeHex(form.accent_color, "#FFE28A");
            return (
          <div className="space-y-4">
            <div
              className="relative flex h-44 flex-col justify-end overflow-hidden rounded-2xl p-4 shadow-sm"
              style={{ backgroundImage: `linear-gradient(135deg, ${start} 0%, ${end} 100%)`, color: text }}
            >
              {form.image_url ? (
                <>
                  <img src={form.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />
                  <div
                    className="absolute inset-0"
                    style={{ backgroundImage: `linear-gradient(90deg, ${start} 0%, transparent 88%)` }}
                  />
                </>
              ) : null}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span
                  className="max-w-[75%] truncate rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest"
                  style={{ backgroundColor: accent, color: onColor(accent) }}
                >
                  {form.eyebrow.trim() || "Pay2Smart offer"}
                </span>
                <span
                  className="grid h-7 w-7 place-items-center rounded-full text-sm font-bold"
                  style={{ backgroundColor: accent, color: onColor(accent) }}
                >
                  →
                </span>
              </div>
              <div className="relative z-10 mt-5">
                <p className="text-xl font-bold leading-tight" style={{ color: text }}>
                  {form.title.trim() || "Banner title"}
                </p>
                {form.subtitle.trim() ? (
                  <p className="mt-1 max-w-[34ch] text-[11.5px] leading-relaxed opacity-85" style={{ color: text }}>
                    {form.subtitle}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700">Quick palettes</p>
              <div className="flex flex-wrap gap-2">
                {BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        bg_start: preset.bg_start,
                        bg_end: preset.bg_end,
                        text_color: preset.text_color,
                        accent_color: preset.accent_color,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-slate-400"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundImage: `linear-gradient(135deg, ${preset.bg_start}, ${preset.bg_end})` }}
                    />
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700">
              <ImagePlus size={16} />
              {uploading ? "Uploading to Cloudflare…" : form.image_url ? "Replace image" : "Upload optional banner image (JPG/PNG, 16:9)"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) upload(f);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-[11px] text-slate-500">
              Stored in Cloudflare R2. The app tints the picture with your first colour and keeps text on the left.
              {form.image_url ? (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, image_url: null })}
                  className="ml-1 font-semibold text-rose-600 hover:underline"
                >
                  Remove image
                </button>
              ) : null}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Eyebrow badge" hint="Short pill label above the title.">
                <Input
                  value={form.eyebrow}
                  maxLength={32}
                  placeholder="Pay2Smart offer"
                  onChange={(e) => setForm({ ...form, eyebrow: e.target.value })}
                />
              </Field>
              <Field label="Title">
                <Input value={form.title} maxLength={60} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </Field>
            </div>
            <Field label="Subtitle">
              <Input value={form.subtitle} maxLength={120} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
            </Field>

            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700">Banner colours</p>
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                <BannerColorField
                  label="Gradient start"
                  value={form.bg_start}
                  fallback="#FF7A18"
                  onChange={(value) => setForm({ ...form, bg_start: value })}
                />
                <BannerColorField
                  label="Gradient end"
                  value={form.bg_end}
                  fallback="#D92D6B"
                  onChange={(value) => setForm({ ...form, bg_end: value })}
                />
                <BannerColorField
                  label="Text"
                  value={form.text_color}
                  fallback="#FFFFFF"
                  onChange={(value) => setForm({ ...form, text_color: value })}
                />
                <BannerColorField
                  label="Badge & arrow accent"
                  value={form.accent_color}
                  fallback="#FFE28A"
                  onChange={(value) => setForm({ ...form, accent_color: value })}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Use hex colours like #FF7A18. Keep text light on dark gradients, or dark on bright gradients.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Action">
                <Select value={form.action_type} onChange={(e) => setForm({ ...form, action_type: e.target.value, action_value: null })}>
                  <option value="none">No action</option>
                  <option value="category">Open service</option>
                  <option value="wallet">Open wallet</option>
                  <option value="url">Open link</option>
                </Select>
              </Field>
              {form.action_type === "category" ? (
                <Field label="Service">
                  <Select value={form.action_value ?? ""} onChange={(e) => setForm({ ...form, action_value: e.target.value })}>
                    <option value="">Choose…</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </Field>
              ) : form.action_type === "url" ? (
                <Field label="URL"><Input value={form.action_value ?? ""} onChange={(e) => setForm({ ...form, action_value: e.target.value })} placeholder="https://…" /></Field>
              ) : null}
              <Field label="Sort order"><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            </div>
            <div className="flex flex-wrap gap-5">
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Show in app" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
            );
          })()
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete banner?"
        description="It disappears from the home carousel immediately."
        footer={<><Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="danger" onClick={remove}>Delete</Button></>}
      >
        <p className="text-sm text-slate-600">{deleting?.title}</p>
      </Modal>

      {/* Legal / informational page editor */}
      <Modal
        open={Boolean(pageForm)}
        onClose={() => setPageForm(null)}
        title={pageForm && pages.some((p) => p.slug === pageForm.slug) ? "Edit page" : "New page"}
        description="Blank lines separate paragraphs in the app. Keep the language plain and specific."
        width="max-w-2xl"
        footer={<><Button variant="outline" onClick={() => setPageForm(null)}>Cancel</Button><Button loading={pageSaving} onClick={savePage}>Save page</Button></>}
      >
        {pageForm ? (
          <div className="space-y-4">
            {pages.some((p) => p.slug === pageForm.slug) ? (
              <Field label="Slug" hint="The address in the app. It cannot be changed after the page is created.">
                <Input value={pageForm.slug} disabled className="font-mono" />
              </Field>
            ) : (
              <>
                <Field label="Slug" hint="Lowercase letters, numbers and hyphens. Customers will not see it.">
                  <Input
                    value={pageForm.slug}
                    onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value })}
                    placeholder="shipping-policy"
                    className="font-mono"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {STANDARD_PAGES.filter((standard) => !pages.some((p) => p.slug === standard.slug)).map((standard) => (
                    <button
                      key={standard.slug}
                      type="button"
                      onClick={() => setPageForm({ ...pageForm, slug: standard.slug, title: standard.title })}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700"
                    >
                      + {standard.title}
                    </button>
                  ))}
                </div>
              </>
            )}
            <Field label="Title">
              <Input value={pageForm.title} onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })} placeholder="Privacy Policy" />
            </Field>
            <Field label="Body" hint={`${pageForm.body.length} characters`}>
              <Textarea
                value={pageForm.body}
                onChange={(e) => setPageForm({ ...pageForm, body: e.target.value })}
                className="min-h-72 font-normal leading-relaxed"
                placeholder={"Pay2Smart respects your privacy…\n\nWe collect only the information needed…"}
              />
            </Field>
            <Toggle checked={pageForm.is_active} onChange={(v) => setPageForm({ ...pageForm, is_active: v })} label="Published in the app" />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(pageDeleting)}
        onClose={() => setPageDeleting(null)}
        title="Delete this page?"
        description="Links in the app will show no content. This cannot be undone."
        footer={<><Button variant="outline" onClick={() => setPageDeleting(null)}>Cancel</Button><Button variant="danger" onClick={removePage}>Delete page</Button></>}
      >
        <p className="text-sm text-slate-600">{pageDeleting?.title} (/{pageDeleting?.slug})</p>
      </Modal>
    </div>
  );
}
