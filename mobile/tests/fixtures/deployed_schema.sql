-- Column inventory of the deployed public schema (15 Oct 2026), for local migration tests. No data.
create table public.support_tickets (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "ref" text,
  "subject" text,
  "message" text,
  "from_name" text,
  "from_email" text,
  "status" text,
  "created_at" timestamp with time zone default now()
);
create table public.subscriptions (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text,
  "email" text,
  "plan" text,
  "currency" text,
  "amount" numeric,
  "status" text,
  "pesapal_order_id" text,
  "pesapal_tracking_id" text,
  "start_date" timestamp with time zone default now(),
  "end_date" timestamp with time zone default now(),
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "next_billing_date" timestamp with time zone default now(),
  "paid_at" timestamp with time zone default now()
);
create table public.sleep_logs (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "date" date,
  "bed_time" text,
  "wake_time" text,
  "duration" double precision,
  "quality" text,
  "notes" text,
  "logged_at" timestamp with time zone default now()
);
create table public.profiles (
  "id" uuid primary key,
  "email" text,
  "name" text,
  "age" integer,
  "gender" text,
  "height_cm" double precision,
  "weight_kg" double precision,
  "goal_weight" double precision,
  "activity" text,
  "goal" text,
  "calories" integer,
  "protein" integer,
  "carbs" integer,
  "fat" integer,
  "subscription" text,
  "is_vip" boolean,
  "member_since" timestamp with time zone default now(),
  "onboarded" boolean,
  "created_at" timestamp with time zone default now()
);
create table public.squad_feed (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "user_name" text,
  "user_initials" text,
  "content" text,
  "post_type" text,
  "likes" integer,
  "liked_by" text[],
  "edited" boolean,
  "edited_at" timestamp without time zone default now(),
  "created_at" timestamp without time zone default now()
);
create table public.weight_logs (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "date" date,
  "weight_kg" double precision,
  "logged_at" timestamp with time zone default now()
);
create table public.badges_earned (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "badge_id" text,
  "earned_at" timestamp with time zone default now()
);
create table public.meal_plans (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "week_start" date,
  "plan_data" jsonb,
  "generated_at" timestamp with time zone default now()
);
create table public.exercise_logs (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "date" date,
  "name" text,
  "duration_min" integer,
  "calories_burned" integer,
  "distance_km" double precision,
  "avg_speed" double precision,
  "max_speed" double precision,
  "step_count" integer,
  "integrity_score" integer,
  "verified" boolean,
  "source" text,
  "logged_at" timestamp with time zone default now()
);
create table public.messages (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "sender" text,
  "text" text,
  "is_ai" boolean,
  "is_welcome" boolean,
  "read" boolean,
  "created_at" timestamp with time zone default now()
);
create table public.food_logs (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "date" date,
  "meal" text,
  "food_name" text,
  "calories" integer,
  "protein" double precision,
  "carbs" double precision,
  "fat" double precision,
  "quantity" double precision,
  "unit" text,
  "logged_at" timestamp with time zone default now()
);
create table public.user_points (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "total" integer,
  "updated_at" timestamp with time zone default now()
);
create table public.challenge_progress (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "challenge_id" text,
  "progress" integer,
  "target" integer,
  "completed" boolean,
  "joined_at" timestamp with time zone default now(),
  "completed_at" timestamp with time zone default now()
);
create table public.water_logs (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" uuid,
  "date" date,
  "litres" double precision,
  "logged_at" timestamp with time zone default now()
);

-- Constraints present in the live project (checked 5 December 2026).
alter table public.profiles add constraint profiles_email_key unique (email);
alter table public.subscriptions add constraint subscriptions_user_id_key unique (user_id);
alter table public.subscriptions add constraint subscriptions_plan_check check (plan in ('monthly','annual'));
alter table public.subscriptions add constraint subscriptions_currency_check check (currency in ('USD','UGX','KES'));
alter table public.subscriptions add constraint subscriptions_status_check check (status in ('pending','active','expired','cancelled'));
alter table public.challenge_progress add constraint challenge_progress_user_id_challenge_id_key unique (user_id, challenge_id);
alter table public.badges_earned add constraint badges_earned_user_id_badge_id_key unique (user_id, badge_id);
alter table public.user_points add constraint user_points_user_id_key unique (user_id);
