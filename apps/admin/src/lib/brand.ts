import { supabase } from "./supabase";

/** The one brand name. Legacy names are rewritten to this wherever they are read or saved. */
export const APP_NAME = "BetaPay";

/** "Pay2Smart", "Pay2Back", "RechargePay" and their spaced/cased variants. */
const LEGACY_BRAND = /\bpay\s*2\s*smart\b|\bpay\s*2\s*back\b|\brecharge\s*pay\b/gi;

/** Swap legacy brand names in free text (announcements, instructions, page copy). */
export function replaceBrand(value: string): string {
  return value.replace(LEGACY_BRAND, APP_NAME);
}

/** True when the text still carries an old brand name. */
export function hasLegacyBrand(value: string): boolean {
  return replaceBrand(value) !== value;
}

/** A brand name that is always current and never blank. */
export function brandName(value: string): string {
  const next = replaceBrand(value).trim();
  return next.length ? next : APP_NAME;
}

export type BrandRepair = {
  settings: number;
  pages: number;
  offers: number;
  coupons: number;
};

/**
 * Rewrite legacy names in every place staff can see: the settings row,
 * content pages, home offers and coupons. Notifications are immutable once
 * sent, so those stay as they were delivered.
 */
export async function repairBrandText(): Promise<BrandRepair> {
  const done: BrandRepair = { settings: 0, pages: 0, offers: 0, coupons: 0 };

  const { data: row } = await supabase
    .from("app_settings")
    .select("app_name, app_tagline, support_email, upi_vpa, upi_name, upi_instructions, announcement, maintenance_message")
    .eq("id", 1)
    .maybeSingle();

  if (row) {
    const next = {
      app_name: brandName(row.app_name ?? ""),
      app_tagline: replaceBrand(row.app_tagline ?? ""),
      support_email: replaceBrand(row.support_email ?? ""),
      upi_vpa: replaceBrand(row.upi_vpa ?? ""),
      upi_name: brandName(row.upi_name ?? ""),
      upi_instructions: replaceBrand(row.upi_instructions ?? ""),
      announcement: replaceBrand(row.announcement ?? ""),
      maintenance_message: replaceBrand(row.maintenance_message ?? ""),
    };
    const changed =
      next.app_name !== row.app_name ||
      next.app_tagline !== row.app_tagline ||
      next.support_email !== row.support_email ||
      next.upi_vpa !== row.upi_vpa ||
      next.upi_name !== row.upi_name ||
      next.upi_instructions !== row.upi_instructions ||
      next.announcement !== row.announcement ||
      next.maintenance_message !== row.maintenance_message;

    if (changed) {
      const { error } = await supabase
        .from("app_settings")
        .update({ ...next, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (error) throw new Error(error.message);
      done.settings = 1;
    }
  }

  const { data: pages } = await supabase.from("content_pages").select("slug, title, body");
  for (const page of pages ?? []) {
    const title = replaceBrand(page.title ?? "");
    const body = replaceBrand(page.body ?? "");
    if (title === page.title && body === page.body) continue;
    const { error } = await supabase
      .from("content_pages")
      .update({ title, body, updated_at: new Date().toISOString() })
      .eq("slug", page.slug);
    if (error) throw new Error(error.message);
    done.pages += 1;
  }

  const { data: offers } = await supabase.from("banners").select("id, title, subtitle, eyebrow");
  for (const offer of offers ?? []) {
    const title = replaceBrand(offer.title ?? "");
    const subtitle = replaceBrand(offer.subtitle ?? "");
    const eyebrow = replaceBrand(offer.eyebrow ?? "");
    if (title === offer.title && subtitle === offer.subtitle && eyebrow === offer.eyebrow) continue;
    const { error } = await supabase.from("banners").update({ title, subtitle, eyebrow }).eq("id", offer.id);
    if (error) throw new Error(error.message);
    done.offers += 1;
  }

  const { data: coupons } = await supabase.from("coupons").select("id, title, description");
  for (const coupon of coupons ?? []) {
    const title = replaceBrand(coupon.title ?? "");
    const description = replaceBrand(coupon.description ?? "");
    if (title === coupon.title && description === coupon.description) continue;
    const { error } = await supabase.from("coupons").update({ title, description }).eq("id", coupon.id);
    if (error) throw new Error(error.message);
    done.coupons += 1;
  }

  return done;
}
