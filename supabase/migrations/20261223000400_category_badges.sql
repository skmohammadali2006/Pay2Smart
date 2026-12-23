-- Pay2Smart — configurable service badges
--
-- Service tiles can carry any short badge configured from Admin → Catalogue,
-- or no badge at all. Mobile recharge defaults to "Upto 4% Cashback". Empty
-- strings are normalised to null so the app never renders a blank pill.

alter table public.categories drop constraint if exists categories_badge_check;

update public.categories
   set badge = null
 where badge is not null and btrim(badge) = '';

update public.categories
   set badge = 'Upto 4% Cashback'
 where id = 'mobile'
   and (badge is null or btrim(badge) = '' or badge in ('Popular', 'New', 'Trending'));

notify pgrst, 'reload schema';
