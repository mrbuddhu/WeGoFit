-- F1 / F2: one ranked search over every catalogued food, including the Africa quick picks.
-- Seed rows are generated from mobile/src/data/foods.js plus common staples.
create extension if not exists pg_trgm;

create table if not exists public.food_catalog (
  id       bigint generated always as identity primary key,
  name     text not null,
  serving  text not null,
  kcal     numeric not null,
  protein  numeric not null default 0,
  carbs    numeric not null default 0,
  fat      numeric not null default 0,
  region   text not null default 'global',
  country  text,
  keywords text not null default ''
);
create unique index if not exists food_catalog_name_idx on public.food_catalog (lower(name));
create index if not exists food_catalog_trgm_idx on public.food_catalog using gin (lower(name || ' ' || keywords) gin_trgm_ops);
alter table public.food_catalog enable row level security;
drop policy if exists food_catalog_read on public.food_catalog;
create policy food_catalog_read on public.food_catalog for select to anon, authenticated using (true);
revoke insert, update, delete on public.food_catalog from anon, authenticated;

insert into public.food_catalog (name, serving, kcal, protein, carbs, fat, region, country, keywords) values
  ('Chicken Breast','100g',165,31,0,3.6,'global',null,''),
  ('Brown Rice','100g cooked',112,2.6,23,0.9,'global',null,''),
  ('Banana','1 medium',89,1.1,23,0.3,'global',null,''),
  ('Whole Egg','1 large',72,6,0.4,5,'global',null,''),
  ('Greek Yogurt','170g',100,17,6,0.7,'global',null,''),
  ('Almonds','28g',164,6,6,14,'global',null,''),
  ('Oats','40g dry',150,5,27,3,'global',null,''),
  ('Salmon','100g',208,20,0,13,'global',null,''),
  ('Sweet Potato','100g',86,1.6,20,0.1,'global',null,''),
  ('Avocado','100g',160,2,9,15,'global',null,''),
  ('Broccoli','100g',34,2.8,7,0.4,'global',null,''),
  ('Tuna (canned)','100g',116,26,0,1,'global',null,''),
  ('White Rice','100g cooked',130,2.7,28,0.3,'global',null,''),
  ('Peanut Butter','2 tbsp',190,8,6,16,'global',null,''),
  ('Cottage Cheese','100g',98,11,3.4,4.3,'global',null,''),
  ('Lentils','100g cooked',116,9,20,0.4,'global',null,''),
  ('Whole Milk','240ml',149,8,12,8,'global',null,''),
  ('Orange','1 medium',62,1.2,15,0.2,'global',null,''),
  ('Spinach','100g',23,2.9,3.6,0.4,'global',null,''),
  ('Lean Ground Beef','100g',215,26,0,12,'global',null,''),
  ('Quinoa','100g cooked',120,4.4,21,1.9,'global',null,''),
  ('Apple','1 medium',95,0.5,25,0.3,'global',null,''),
  ('Whey Protein','1 scoop 30g',120,24,3,2,'global',null,''),
  ('Olive Oil','1 tbsp',119,0,0,14,'global',null,''),
  ('Blueberries','100g',57,0.7,14,0.3,'global',null,''),
  ('Matoke (steamed)','200g',176,2,45,0.4,'african','Uganda',''),
  ('Posho / Ugali','150g',207,2,46,0.6,'african','Uganda',''),
  ('Rolex (egg & chapati)','1 piece',320,12,38,13,'african','Uganda',''),
  ('Groundnut Stew','200g',380,14,18,28,'african','Uganda',''),
  ('Katogo (offal stew)','200g',290,22,18,14,'african','Uganda',''),
  ('Matooke & beans','300g',340,12,65,2,'african','Uganda',''),
  ('Nswaa (fried termites)','50g',140,18,4,7,'african','Uganda',''),
  ('Sim Sim (sesame) paste','30g tbsp',170,5,6,15,'african','Uganda',''),
  ('Cassava (boiled)','150g',198,1.5,48,0.3,'african','Uganda',''),
  ('Malewa (bamboo shoots)','100g',27,2.6,5,0.3,'african','Uganda',''),
  ('Ugali (maize)','150g',216,2.1,48,0.6,'african','Kenya',''),
  ('Sukuma Wiki','100g',35,3.4,6,0.7,'african','Kenya',''),
  ('Nyama Choma (goat)','100g',273,49,3,6,'african','Kenya',''),
  ('Chapati (1 piece)','60g',150,4,26,4,'african','Kenya',''),
  ('Githeri (maize+beans)','200g',280,14,48,2,'african','Kenya',''),
  ('Mukimo','200g',240,6,48,2,'african','Kenya',''),
  ('Irio','200g',220,7,42,2,'african','Kenya',''),
  ('Omena (dried fish)','50g',116,20,0,4,'african','Kenya',''),
  ('Mandazi (1 piece)','50g',160,3,26,5,'african','Kenya',''),
  ('Kachumbari salad','100g',25,1,5,0.2,'african','Kenya',''),
  ('Samosa (1 piece)','60g',190,5,20,10,'african','Kenya',''),
  ('Pilau rice','200g',320,8,58,6,'african','Kenya',''),
  ('Uji (millet porridge)','250ml',130,3,28,1,'african','Kenya',''),
  ('Tilapia (Lake Vic.)','100g',128,26,0,3,'african','Kenya',''),
  ('Bhajia (potato snack)','100g',220,4,28,11,'african','Kenya',''),
  ('Wali wa Nazi (coconut rice)','200g',340,5,60,9,'african','Tanzania',''),
  ('Biryani (meat & rice)','250g',420,22,52,12,'african','Tanzania',''),
  ('Ugali (cassava)','150g',195,1.5,47,0.2,'african','Tanzania',''),
  ('Mshikaki (meat skewer)','100g',210,24,4,11,'african','Tanzania',''),
  ('Zanzibar mix (street food)','200g',380,12,48,16,'african','Tanzania',''),
  ('Isombe (cassava leaves)','150g',95,5,14,3,'african','Rwanda',''),
  ('Igisafuliya (cowpea stew)','200g',230,12,34,5,'african','Rwanda',''),
  ('Brochette (grilled meat)','100g',215,25,2,12,'african','Rwanda',''),
  ('Mizuzu (fried plantain)','100g',180,1.5,42,1,'african','Rwanda',''),
  ('Chai (spiced milk tea)','240ml',90,3,14,3,'african','EA',''),
  ('Dawa cocktail (honey+lime)','200ml',120,0,30,0,'african','Kenya',''),
  ('Fresh mango juice','300ml',130,1,33,0.5,'african','EA',''),
  ('Passion fruit juice','300ml',105,1,27,0.2,'african','EA',''),
  ('Fermented millet (obushera)','300ml',115,2,24,0.5,'african','Uganda',''),
  ('Roasted maize (corn cob)','100g',130,3.5,27,2,'african','EA',''),
  ('Sweet potato (boiled)','150g',129,2.4,30,0.2,'african','EA',''),
  ('Pumpkin (boiled)','100g',26,1,6,0.1,'african','EA',''),
  ('Ndengu (green grams)','150g',180,13,30,1,'african','EA',''),
  ('Red kidney beans (cooked)','150g',170,12,30,0.5,'african','EA',''),
  ('Groundnuts (roasted)','30g',170,7,5,14,'african','EA',''),
  ('Jackfruit (ripe)','100g',95,1.7,23,0.6,'african','EA',''),
  ('Avocado (hass, 1 medium)','150g',240,3,13,22,'african','EA',''),
  ('Eggplant stew','200g',110,3,14,5,'african','EA',''),
  ('Liver (beef, fried)','100g',175,27,5,5,'african','EA',''),
  ('Matumbo (tripe stew)','150g',180,20,5,9,'african','EA',''),
  ('Fried egg','1 large (46g)',90,6.3,0.4,7,'global',null,'fried eggs'),
  ('Boiled egg','1 large (50g)',78,6.3,0.6,5.3,'global',null,'hard boiled eggs'),
  ('Scrambled eggs','2 eggs (120g)',182,12,2,13.5,'global',null,'scrambled egg'),
  ('Omelette (plain)','2 eggs (120g)',188,13,1,14.5,'global',null,'omelet eggs'),
  ('Poached egg','1 large (50g)',72,6.3,0.4,5,'global',null,'poached eggs'),
  ('Egg white','1 large (33g)',17,3.6,0.2,0.1,'global',null,'eggs'),
  ('White bread','1 slice (30g)',80,2.7,15,1,'global',null,'toast'),
  ('Brown bread (whole wheat)','1 slice (32g)',81,4,14,1.1,'global',null,'toast wholemeal'),
  ('White rice (cooked)','1 cup (160g)',205,4.3,45,0.4,'global',null,''),
  ('Fried rice','1 cup (160g)',238,5.5,37,7.5,'global',null,''),
  ('Chicken thigh (cooked)','100g',209,26,0,11,'global',null,''),
  ('Chicken drumstick (cooked)','1 piece (75g)',130,21,0,4.3,'global',null,''),
  ('Fried chicken','100g',260,24,9,14,'global',null,''),
  ('Beef (lean, cooked)','100g',217,26,0,12,'global',null,''),
  ('Beef stew','1 cup (240g)',235,22,12,11,'global',null,''),
  ('Minced beef (cooked)','100g',250,26,0,15,'global',null,'ground beef'),
  ('Goat meat (cooked)','100g',143,27,0,3,'global',null,''),
  ('Fish (tilapia, cooked)','100g',128,26,0,2.7,'global',null,''),
  ('Skimmed milk','1 cup (240ml)',83,8.3,12,0.2,'global',null,'skim'),
  ('Plain yogurt','1 cup (245g)',149,8.5,11.4,8,'global',null,'yoghurt'),
  ('Cheddar cheese','30g',121,7,0.4,10,'global',null,''),
  ('Butter','1 tbsp (14g)',102,0.1,0,11.5,'global',null,''),
  ('Mango','1 cup (165g)',99,1.4,25,0.6,'global',null,'fruit'),
  ('Pineapple','1 cup (165g)',82,0.9,22,0.2,'global',null,'fruit'),
  ('Watermelon','1 cup (154g)',46,0.9,12,0.2,'global',null,'fruit'),
  ('Pawpaw (papaya)','1 cup (145g)',62,0.7,16,0.4,'global',null,'fruit'),
  ('Grapes','1 cup (151g)',104,1.1,27,0.2,'global',null,'fruit'),
  ('Oatmeal porridge','1 cup (234g)',166,5.9,28,3.6,'global',null,'oats'),
  ('Spaghetti (cooked)','1 cup (140g)',221,8,43,1.3,'global',null,'pasta'),
  ('Irish potato (boiled)','150g',130,2.8,30,0.2,'global',null,'potatoes'),
  ('French fries (chips)','100g',312,3.4,41,15,'global',null,''),
  ('Tomato','1 medium (123g)',22,1.1,4.8,0.2,'global',null,''),
  ('Cabbage (cooked)','1 cup (150g)',34,1.9,8,0.1,'global',null,''),
  ('Sugar','1 tsp (4g)',16,0,4,0,'global',null,''),
  ('Black coffee','1 cup (240ml)',2,0.3,0,0,'global',null,''),
  ('Black tea','1 cup (240ml)',2,0,0.5,0,'global',null,'')
on conflict (lower(name)) do nothing;

create or replace function public.search_foods(p_query text, p_limit integer default 25)
returns table (id bigint, name text, serving text, kcal numeric, protein numeric, carbs numeric, fat numeric, region text, country text, score real)
language sql stable set search_path = public, extensions as $$
  with q as (select lower(trim(coalesce(p_query, ''))) as term),
  words as (select w from q, regexp_split_to_table(q.term, '\s+') w where w <> ''),
  scored as (
    select f.*,
      greatest(
        case when lower(f.name) = q.term then 3.0
             when lower(f.name) like q.term || '%' then 2.0
             when strpos(lower(f.name), q.term) > 0 then 1.5
             when not exists (select 1 from words where strpos(lower(f.name || ' ' || f.keywords), words.w) = 0) then 1.2
             else 0 end,
        similarity(lower(f.name), q.term),
        word_similarity(q.term, lower(f.name || ' ' || f.keywords))
      )::real as score
    from public.food_catalog f, q
    where length(q.term) >= 2
  )
  select s.id, s.name, s.serving, s.kcal, s.protein, s.carbs, s.fat, s.region, s.country, s.score
  from scored s where s.score >= 0.45
  order by s.score desc, length(s.name), s.name
  limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.search_foods(text, integer) from public;
grant execute on function public.search_foods(text, integer) to anon, authenticated;
