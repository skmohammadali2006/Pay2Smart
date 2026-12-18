-- Pay2Smart — customisable colourful home offer banners
--
-- Adds editable copy and colour controls to public.banners. The mobile home
-- carousel renders these fields directly, so staff can create a branded banner
-- from Admin → Content → Banners without shipping an app update.

alter table public.banners
  add column if not exists eyebrow text not null default 'Pay2Smart offer',
  add column if not exists bg_start text not null default '#FF6A3D',
  add column if not exists bg_end text not null default '#D62976',
  add column if not exists text_color text not null default '#FFFFFF',
  add column if not exists accent_color text not null default '#FFE28A';

alter table public.banners drop constraint if exists banners_bg_start_hex;
alter table public.banners add constraint banners_bg_start_hex
  check (bg_start ~ '^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$');

alter table public.banners drop constraint if exists banners_bg_end_hex;
alter table public.banners add constraint banners_bg_end_hex
  check (bg_end ~ '^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$');

alter table public.banners drop constraint if exists banners_text_color_hex;
alter table public.banners add constraint banners_text_color_hex
  check (text_color ~ '^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$');

alter table public.banners drop constraint if exists banners_accent_color_hex;
alter table public.banners add constraint banners_accent_color_hex
  check (accent_color ~ '^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$');

-- Give the three default offers distinct gradients on first upgrade. Only
-- rows still holding the migration default colours are touched, so later
-- staff customisations are never overwritten by re-running this file.
update public.banners
   set eyebrow = 'Instant recharge',
       bg_start = '#FF7A18',
       bg_end = '#D92D6B',
       text_color = '#FFFFFF',
       accent_color = '#FFE28A'
 where title = 'Recharge in seconds'
   and bg_start = '#FF6A3D'
   and bg_end = '#D62976';

update public.banners
   set eyebrow = 'Cashback offer',
       bg_start = '#6D28D9',
       bg_end = '#2563EB',
       text_color = '#FFFFFF',
       accent_color = '#A7F3D0'
 where title = 'Pay bills, earn cashback'
   and bg_start = '#FF6A3D'
   and bg_end = '#D62976';

update public.banners
   set eyebrow = 'Wallet top-up',
       bg_start = '#047857',
       bg_end = '#0E7490',
       text_color = '#FFFFFF',
       accent_color = '#FDE68A'
 where title = 'Add money, pay instantly'
   and bg_start = '#FF6A3D'
   and bg_end = '#D62976';
