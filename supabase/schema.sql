-- Streaks schema, Row Level Security, and signup seed.
-- Paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to re-run: objects are replaced, existing tables are kept.
--
-- Privacy model
--   * A person can read and write only their own habits, logs, plans, and units.
--   * points_daily is an aggregate. Friends can read it, so they see the day's
--     percent without seeing private habit rows.
--   * A friend can read a habit and its logs only when the habit is marked
--     visible_to_friends AND the profile visibility is "friends" AND the
--     friendship is accepted.
--   * "private" profiles stay hidden from friends. Search still works, via
--     search_users(), which returns only username and avatar.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text,
  avatar_url text,
  city text not null default 'Hyderabad',
  country text not null default 'India',
  asr_method text not null default 'hanafi',
  visibility text not null default 'friends',
  streak_threshold int not null default 70,
  timezone text not null default 'Asia/Kolkata',
  exam_date date not null default '2026-12-22',
  reminder_enabled boolean not null default false,
  reminder_minutes int not null default 10,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  -- Last civil date whose points and streak have been materialized.
  stats_through date,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_asr_method check (asr_method in ('hanafi', 'standard')),
  constraint profiles_visibility check (visibility in ('friends', 'private')),
  constraint profiles_threshold check (streak_threshold between 1 and 100),
  constraint profiles_reminder check (reminder_minutes between 1 and 120)
);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  category text not null,
  -- checkbox: value 0 or 1. counter: value is a count, scored against target.
  -- A planned_time on either type is the "time-based" schedule shown on the timeline.
  type text not null,
  target int,
  planned_time time,
  visible_to_friends boolean not null default true,
  sort_order int not null default 0,
  archived boolean not null default false,
  -- Civil dates, so a habit does not rewrite history from before it existed,
  -- and archiving stops it from counting after archived_on.
  starts_on date not null default current_date,
  archived_on date,
  -- Exam days auto-skip this habit (study session 1) unless the user logs it.
  skip_on_exam boolean not null default false,
  -- Matches Aladhan timing keys: Fajr, Dhuhr, Asr, Maghrib, Isha.
  prayer_key text,
  friday_label text,
  friday_time time,
  created_at timestamptz not null default now(),
  constraint habits_type check (type in ('checkbox', 'counter')),
  constraint habits_target check (target is null or target > 0)
);

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  -- Checkbox: 0 or 1. Counter: the count. Ignored when skipped is true.
  value int not null default 0,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  unique (habit_id, date),
  constraint habit_logs_value check (value >= 0 and value <= 1000)
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique (requester_id, addressee_id),
  constraint friendships_status check (status in ('pending', 'accepted')),
  constraint friendships_distinct check (requester_id <> addressee_id)
);

-- One row per pair, regardless of who sent the request.
create unique index if not exists friendships_pair_unique
  on public.friendships (
    least(requester_id, addressee_id),
    greatest(requester_id, addressee_id)
  );

create table if not exists public.points_daily (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  points int not null default 0,
  completion_percent numeric(5, 2) not null default 0,
  -- Streak length at the end of this day. Today keeps yesterday's streak
  -- until the day actually clears the threshold, so an unfinished morning
  -- does not look like a broken streak.
  streak_after int not null default 0,
  used_freeze boolean not null default false,
  primary key (user_id, date)
);

create table if not exists public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  main_study text not null default '',
  extra_task text not null default '',
  notes text not null default '',
  job_target int not null default 10,
  is_exam_day boolean not null default false,
  main_done boolean not null default false,
  extra_done boolean not null default false,
  unique (user_id, date),
  constraint daily_plans_job_target check (job_target >= 0)
);

create table if not exists public.study_units (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text not null,
  title text not null default '',
  status text not null default 'leftover',
  scheduled_date date,
  sort_order int not null default 0,
  unique (user_id, code),
  constraint study_units_status check (status in ('leftover', 'scheduled', 'done'))
);

create index if not exists habits_user_order on public.habits (user_id, sort_order);
create index if not exists habit_logs_user_date on public.habit_logs (user_id, date);
create index if not exists points_daily_user_date on public.points_daily (user_id, date);
create index if not exists friendships_requester on public.friendships (requester_id);
create index if not exists friendships_addressee on public.friendships (addressee_id);
create index if not exists daily_plans_user_date on public.daily_plans (user_id, date);

-- ---------------------------------------------------------------------------
-- Friendship helper. Security definer so policies can see the pair even
-- when a later policy change would hide one side.
-- ---------------------------------------------------------------------------

create or replace function public.is_accepted_friend(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a)
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Scoring. This is the source of truth for points, percent, and streaks.
-- The TypeScript in src/lib/scoring.ts mirrors the same rules for the
-- optimistic ring on the daily page.
--
-- Points
--   * 10 for a completed checkbox
--   * round(ratio * 10) for a counter, where ratio = min(value / target, 1)
--   * Jobs counters use that day's daily_plans.job_target
--   * +20 when every counted habit is complete
--   * +2 per streak day, capped at 30
--
-- A day counts toward the streak when percent >= streak_threshold (default 70).
-- One missed day per ISO week (Monday–Sunday) is a freeze: the streak does
-- not grow and does not break. A second miss in that week resets it.
-- Today never breaks the streak; it only extends it once the threshold is met.
-- ---------------------------------------------------------------------------

create or replace function public.recompute_user_stats(p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_threshold int;
  v_tz text;
  v_today date;
  v_account date;
  v_start date;
  v_date date;
  v_exam boolean := false;
  v_job_target int := 10;
  v_ratio_sum numeric;
  v_countable int;
  v_base int;
  v_full boolean;
  v_percent numeric;
  v_points int;
  v_streak int := 0;
  v_longest int := 0;
  v_week text;
  v_prev_week text := '';
  v_freezes int := 0;
  v_success boolean;
  v_freeze boolean;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;

  -- Authenticated callers can only rebuild themselves. Service role and
  -- the signup trigger have a null auth.uid() and are allowed through.
  if auth.uid() is not null and auth.uid() <> v_user then
    raise exception 'forbidden';
  end if;

  select streak_threshold, coalesce(timezone, 'Asia/Kolkata'),
         (created_at at time zone coalesce(timezone, 'Asia/Kolkata'))::date
    into v_threshold, v_tz, v_account
  from public.profiles
  where id = v_user;

  if v_threshold is null then
    return;
  end if;

  v_today := (now() at time zone v_tz)::date;

  select coalesce(min(date), v_account)
    into v_start
  from public.habit_logs
  where user_id = v_user;

  v_start := least(v_start, v_account);
  if v_today - v_start > 370 then
    v_start := v_today - 370;
  end if;

  delete from public.points_daily
  where user_id = v_user
    and date >= v_start
    and date <= v_today;

  v_date := v_start;
  while v_date <= v_today loop
    select coalesce(is_exam_day, false), coalesce(job_target, 10)
      into v_exam, v_job_target
    from public.daily_plans
    where user_id = v_user and date = v_date;

    if not found then
      v_exam := false;
      v_job_target := 10;
    end if;

    select
      coalesce(sum(s.ratio), 0),
      count(*)::int,
      coalesce(sum(s.pts), 0)::int,
      coalesce(bool_and(s.ratio >= 1), false)
    into v_ratio_sum, v_countable, v_base, v_full
    from (
      select
        case
          when h.type = 'counter' then least(
            coalesce(l.value, 0)::numeric / greatest(
              case
                when h.category = 'Jobs' then v_job_target
                else coalesce(h.target, 1)
              end,
              1
            ),
            1
          )
          else case when coalesce(l.value, 0) >= 1 then 1::numeric else 0::numeric end
        end as ratio,
        case
          when h.type = 'counter' then round(
            least(
              coalesce(l.value, 0)::numeric / greatest(
                case
                  when h.category = 'Jobs' then v_job_target
                  else coalesce(h.target, 1)
                end,
                1
              ),
              1
            ) * 10
          )::int
          else case when coalesce(l.value, 0) >= 1 then 10 else 0 end
        end as pts
      from public.habits h
      left join public.habit_logs l
        on l.habit_id = h.id
       and l.date = v_date
       and l.user_id = v_user
      where h.user_id = v_user
        and h.starts_on <= v_date
        and (h.archived_on is null or h.archived_on >= v_date)
        and not (
          coalesce(l.skipped, false)
          or (h.skip_on_exam and v_exam and (l.id is null or coalesce(l.skipped, false)))
        )
    ) s;

    if v_countable = 0 then
      v_percent := 0;
      v_full := false;
      v_base := 0;
    else
      v_percent := round(100.0 * v_ratio_sum / v_countable, 2);
    end if;

    v_week := to_char(v_date, 'IYYY-IW');
    if v_week is distinct from v_prev_week then
      v_freezes := 0;
      v_prev_week := v_week;
    end if;

    v_success := v_percent >= v_threshold;
    v_freeze := false;

    if v_date < v_today then
      if v_success then
        v_streak := v_streak + 1;
      elsif v_streak > 0 and v_freezes < 1 then
        -- First miss this week keeps the streak parked.
        v_freezes := v_freezes + 1;
        v_freeze := true;
      else
        v_streak := 0;
      end if;
    elsif v_success then
      v_streak := v_streak + 1;
    end if;

    if v_streak > v_longest then
      v_longest := v_streak;
    end if;

    v_points := v_base
      + case when v_full then 20 else 0 end
      + least(v_streak * 2, 30);

    insert into public.points_daily (
      user_id, date, points, completion_percent, streak_after, used_freeze
    ) values (
      v_user, v_date, v_points, v_percent, v_streak, v_freeze
    );

    v_date := v_date + 1;
  end loop;

  update public.profiles
  set current_streak = v_streak,
      longest_streak = v_longest,
      stats_through = v_today
  where id = v_user;
end;
$$;

create or replace function public.tg_recompute()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  -- Signup and the demo seed insert hundreds of rows. They turn this off
  -- and recompute once at the end.
  if coalesce(current_setting('app.skip_recompute', true), '') = 'on' then
    return coalesce(new, old);
  end if;

  v_user := coalesce(new.user_id, old.user_id);
  perform public.recompute_user_stats(v_user);
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- New account: profile, default day, exam plan, leftover units.
-- ---------------------------------------------------------------------------

create or replace function public.provision_user(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec auth.users%rowtype;
  base text;
  candidate text;
  suffix int := 0;
  display text;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into rec from auth.users where id = p_id;
  if not found then
    return;
  end if;
  if exists (select 1 from public.profiles where id = p_id) then
    return;
  end if;

  base := lower(coalesce(
    rec.raw_user_meta_data->>'username',
    split_part(coalesce(rec.email, 'user'), '@', 1),
    'user'
  ));
  base := regexp_replace(base, '[^a-z0-9_]', '', 'g');
  base := left(base, 20);
  if char_length(base) < 3 then
    base := left(base || 'user', 20);
  end if;

  candidate := base;
  while exists (select 1 from public.profiles where username = candidate) loop
    suffix := suffix + 1;
    candidate := left(base, 16) || suffix::text;
  end loop;

  display := coalesce(
    nullif(trim(rec.raw_user_meta_data->>'display_name'), ''),
    nullif(trim(rec.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(rec.raw_user_meta_data->>'name'), ''),
    candidate
  );

  insert into public.profiles (id, username, display_name)
  values (rec.id, candidate, display);

  perform set_config('app.skip_recompute', 'on', true);

  -- starts_on is six days back so the "edit the last 7 days" window has
  -- the routine available immediately. User-added habits start today.
  insert into public.habits (
    user_id, name, category, type, target, planned_time, sort_order,
    visible_to_friends, starts_on, skip_on_exam, prayer_key, friday_label, friday_time
  ) values
    (rec.id, 'Fajr', 'Prayer', 'checkbox', null, '05:35', 10, true, v_today - 6, false, 'Fajr', null, null),
    (rec.id, 'Early morning workout (40 min)', 'Fitness', 'checkbox', null, '06:00', 20, true, v_today - 6, false, null, null, null),
    (rec.id, 'Breakfast', 'Diet', 'checkbox', null, '06:45', 30, true, v_today - 6, false, null, null, null),
    (rec.id, 'Study session 1: main unit (3 hrs)', 'Study', 'checkbox', null, '07:45', 40, true, v_today - 6, true, null, null, null),
    (rec.id, 'Job applications on LinkedIn', 'Jobs', 'counter', 10, '11:00', 50, true, v_today - 6, false, null, null, null),
    -- Friday: Zuhr becomes Jumu'ah and shifts later; lunch and nap follow.
    (rec.id, 'Zuhr', 'Prayer', 'checkbox', null, '12:20', 60, true, v_today - 6, false, 'Dhuhr', 'Jumu''ah', '13:15'),
    (rec.id, 'Lunch', 'Diet', 'checkbox', null, '12:45', 70, true, v_today - 6, false, null, null, '14:00'),
    (rec.id, 'Nap (max 45 min)', 'Rest', 'checkbox', null, '13:30', 80, true, v_today - 6, false, null, null, '14:45'),
    (rec.id, 'Study session 2: finish unit, notes, past questions (1.5 hrs)', 'Study', 'checkbox', null, '14:15', 90, true, v_today - 6, false, null, null, null),
    (rec.id, 'Asr', 'Prayer', 'checkbox', null, '16:05', 100, true, v_today - 6, false, 'Asr', null, null),
    (rec.id, 'Quick revision of the day''s unit', 'Study', 'checkbox', null, '17:20', 110, true, v_today - 6, false, null, null, null),
    (rec.id, 'Maghrib', 'Prayer', 'checkbox', null, '17:50', 120, true, v_today - 6, false, 'Maghrib', null, null),
    (rec.id, 'Dinner (light)', 'Diet', 'checkbox', null, '18:15', 130, true, v_today - 6, false, null, null, null),
    (rec.id, 'Isha', 'Prayer', 'checkbox', null, '19:00', 140, true, v_today - 6, false, 'Isha', null, null),
    (rec.id, 'Study session 3: active recall or lab practice', 'Study', 'checkbox', null, '19:30', 150, true, v_today - 6, false, null, null, null),
    (rec.id, 'Sleep on time (latest 12:00 am)', 'Sleep', 'checkbox', null, '23:30', 160, true, v_today - 6, false, null, null, null);

  insert into public.daily_plans (
    user_id, date, main_study, extra_task, notes, job_target, is_exam_day
  ) values
    (rec.id, '2026-12-12', 'IRS U1 + U2', '', 'Two-unit day', 10, false),
    (rec.id, '2026-12-13', 'IRS U3 + U4', '', 'Two-unit day', 10, false),
    (rec.id, '2026-12-14', 'IRS U5', 'Web Tech lab practice (1 hr)', '', 10, false),
    (rec.id, '2026-12-15', 'DIS U1', 'Web Tech lab revision', '', 10, false),
    (rec.id, '2026-12-16', 'DIS U2 (evening)', 'Web Tech Lab External', 'Exam day: skip study session 1', 5, true),
    (rec.id, '2026-12-17', 'DIS U3', 'DIS lab prep', '', 10, false),
    (rec.id, '2026-12-18', 'DIS U4', 'DIS lab revision (1 hr)', 'Friday: Jumu''ah, Zuhr at the masjid, shift lunch and nap', 10, false),
    (rec.id, '2026-12-19', 'Light revision', 'DIS Lab External', 'Exam day', 5, true),
    (rec.id, '2026-12-20', 'DIS U5', '', '', 10, false),
    (rec.id, '2026-12-21', 'IS U1', '', 'Sleep early, finals start tomorrow', 10, false),
    (rec.id, '2026-12-22', 'Finals begin', '', '', 5, false);

  insert into public.study_units (user_id, code, title, status, scheduled_date, sort_order) values
    (rec.id, 'IRS U1', 'Information Retrieval Systems', 'scheduled', '2026-12-12', 10),
    (rec.id, 'IRS U2', 'Information Retrieval Systems', 'scheduled', '2026-12-12', 20),
    (rec.id, 'IRS U3', 'Information Retrieval Systems', 'scheduled', '2026-12-13', 30),
    (rec.id, 'IRS U4', 'Information Retrieval Systems', 'scheduled', '2026-12-13', 40),
    (rec.id, 'IRS U5', 'Information Retrieval Systems', 'scheduled', '2026-12-14', 50),
    (rec.id, 'DIS U1', 'Data Intensive Systems', 'scheduled', '2026-12-15', 60),
    (rec.id, 'DIS U2', 'Data Intensive Systems', 'scheduled', '2026-12-16', 70),
    (rec.id, 'DIS U3', 'Data Intensive Systems', 'scheduled', '2026-12-17', 80),
    (rec.id, 'DIS U4', 'Data Intensive Systems', 'scheduled', '2026-12-18', 90),
    (rec.id, 'DIS U5', 'Data Intensive Systems', 'scheduled', '2026-12-20', 100),
    (rec.id, 'IS U1', 'Information Security', 'scheduled', '2026-12-21', 110),
    (rec.id, 'IS U2', 'Information Security', 'leftover', null, 120),
    (rec.id, 'IS U3', 'Information Security', 'leftover', null, 130),
    (rec.id, 'IS U4', 'Information Security', 'leftover', null, 140),
    (rec.id, 'IS U5', 'Information Security', 'leftover', null, 150),
    (rec.id, 'OE-II U1', 'Open Elective II', 'leftover', null, 160),
    (rec.id, 'OE-II U2', 'Open Elective II', 'leftover', null, 170),
    (rec.id, 'OE-II U3', 'Open Elective II', 'leftover', null, 180),
    (rec.id, 'OE-II U4', 'Open Elective II', 'leftover', null, 190),
    (rec.id, 'OE-II U5', 'Open Elective II', 'leftover', null, 200);

  perform set_config('app.skip_recompute', 'off', true);
  perform public.recompute_user_stats(rec.id);
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.provision_user(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists habit_logs_recompute on public.habit_logs;
create trigger habit_logs_recompute
  after insert or update or delete on public.habit_logs
  for each row execute function public.tg_recompute();

drop trigger if exists habits_recompute on public.habits;
create trigger habits_recompute
  after insert or update or delete on public.habits
  for each row execute function public.tg_recompute();

drop trigger if exists plans_recompute on public.daily_plans;
create trigger plans_recompute
  after insert or update or delete on public.daily_plans
  for each row execute function public.tg_recompute();

-- ---------------------------------------------------------------------------
-- Friend directory. Direct selects on profiles are limited by RLS, so search
-- and the friends list go through these functions.
-- ---------------------------------------------------------------------------

create or replace function public.search_users(q text)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  visibility text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_url, p.visibility
  from public.profiles p
  where auth.uid() is not null
    and char_length(replace(replace(trim(coalesce(q, '')), '%', ''), '_', '')) >= 2
    and p.id <> auth.uid()
    and p.username ilike '%' || replace(replace(trim(q), '%', ''), '_', '') || '%'
  order by p.username
  limit 20;
$$;

create or replace function public.friend_overview()
returns table (
  friend_id uuid,
  username text,
  display_name text,
  avatar_url text,
  visibility text,
  friendship_status text,
  direction text,
  today_percent numeric,
  today_points int,
  current_streak int,
  longest_streak int
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select auth.uid() as id
  ),
  rel as (
    select
      case when f.requester_id = me.id then f.addressee_id else f.requester_id end as friend_id,
      f.status,
      case when f.requester_id = me.id then 'outgoing' else 'incoming' end as direction
    from public.friendships f
    cross join me
    where me.id is not null
      and (f.requester_id = me.id or f.addressee_id = me.id)
  )
  select
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    p.visibility,
    rel.status,
    rel.direction,
    case
      when rel.status = 'accepted' and p.visibility = 'friends' then pd.completion_percent
      else null
    end,
    case
      when rel.status = 'accepted' and p.visibility = 'friends' then pd.points
      else null
    end,
    case
      when rel.status = 'accepted' and p.visibility = 'friends' then p.current_streak
      else null
    end,
    case
      when rel.status = 'accepted' and p.visibility = 'friends' then p.longest_streak
      else null
    end
  from rel
  join public.profiles p on p.id = rel.friend_id
  left join public.points_daily pd
    on pd.user_id = p.id
   and pd.date = (now() at time zone coalesce(p.timezone, 'Asia/Kolkata'))::date;
$$;

-- Links the signed-in user to the four demo accounts created by npm run seed.
create or replace function public.link_demo_friends()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  linked int := 0;
  demo record;
  demo_count int;
begin
  if me is null then
    raise exception 'not signed in';
  end if;

  select count(*) into demo_count
  from public.profiles
  where username in ('aisha', 'omar', 'zayd', 'maryam');

  if demo_count = 0 then
    raise exception 'No demo friends yet. Run npm run seed first.';
  end if;

  for demo in
    select id from public.profiles
    where username in ('aisha', 'omar', 'zayd', 'maryam')
      and id <> me
  loop
    if exists (
      select 1 from public.friendships f
      where least(f.requester_id, f.addressee_id) = least(me, demo.id)
        and greatest(f.requester_id, f.addressee_id) = greatest(me, demo.id)
    ) then
      update public.friendships f
      set status = 'accepted'
      where least(f.requester_id, f.addressee_id) = least(me, demo.id)
        and greatest(f.requester_id, f.addressee_id) = greatest(me, demo.id)
        and f.status <> 'accepted';
    else
      insert into public.friendships (requester_id, addressee_id, status)
      values (me, demo.id, 'accepted');
      linked := linked + 1;
    end if;
  end loop;

  return linked;
end;
$$;

-- Fills ~200 days of logs for the demo accounts, then rebuilds their streaks.
-- Called by scripts/seed-demo.mjs with the service role.
create or replace function public.seed_demo_history()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_dow int;
  v_week_start date;
  demo_ids uuid[];
  r record;
begin
  if auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;

  select array_agg(id) into demo_ids
  from public.profiles
  where username in ('aisha', 'omar', 'zayd', 'maryam');

  if demo_ids is null or coalesce(array_length(demo_ids, 1), 0) < 4 then
    raise exception 'Demo profiles are missing. Create the four auth users first.';
  end if;

  perform set_config('app.skip_recompute', 'on', true);

  -- Habits must exist on the historical days we are about to fill.
  -- The recompute trigger is suppressed until the logs are in place.
  update public.habits
  set starts_on = v_today - 210
  where user_id = any (demo_ids);

  delete from public.habit_logs where user_id = any (demo_ids);

  delete from public.friendships f
  using public.profiles a, public.profiles b
  where f.requester_id = a.id
    and f.addressee_id = b.id
    and a.id = any (demo_ids)
    and b.id = any (demo_ids);

  perform setseed(0.42);

  insert into public.habit_logs (habit_id, user_id, date, value, skipped)
  select
    h.id,
    h.user_id,
    gs::date,
    case
      when h.type = 'counter' then
        case
          when random() < b.bias then coalesce(h.target, 10)
          else floor(random() * coalesce(h.target, 10))::int
        end
      else case when random() < b.bias then 1 else 0 end
    end,
    false
  from public.habits h
  join public.profiles p on p.id = h.user_id
  join (
    values
      ('aisha'::text, 0.88::float8),
      ('maryam', 0.80),
      ('omar', 0.68),
      ('zayd', 0.50)
  ) as b(username, bias) on b.username = p.username
  join generate_series(v_today - 200, v_today, interval '1 day') as gs on true
  where h.archived = false;

  v_dow := extract(isodow from v_today)::int;
  v_week_start := v_today - (v_dow - 1);

  -- Three zero-days in a row always include two misses in one ISO week,
  -- which defeats the freeze and truly breaks the streak. The days after
  -- that are painted perfect so the current streak is a known length.
  update public.habit_logs l
  set value = 0
  from public.habits h, public.profiles p
  where l.habit_id = h.id
    and h.user_id = p.id
    and l.user_id = p.id
    and p.username = 'aisha'
    and l.date between v_today - 32 and v_today - 30;

  update public.habit_logs l
  set value = case when h.type = 'counter' then coalesce(h.target, 10) else 1 end,
      skipped = false
  from public.habits h, public.profiles p
  where l.habit_id = h.id
    and h.user_id = p.id
    and l.user_id = p.id
    and p.username = 'aisha'
    and l.date >= v_today - 29;

  update public.habit_logs l
  set value = 0
  from public.habits h, public.profiles p
  where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
    and p.username = 'maryam'
    and l.date between v_today - 22 and v_today - 20;

  update public.habit_logs l
  set value = case when h.type = 'counter' then coalesce(h.target, 10) else 1 end,
      skipped = false
  from public.habits h, public.profiles p
  where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
    and p.username = 'maryam'
    and l.date >= v_today - 19;

  -- One miss inside the current week: a freeze, not a break.
  if v_week_start < v_today then
    update public.habit_logs l
    set value = 0
    from public.habits h, public.profiles p
    where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
      and p.username = 'maryam'
      and l.date = v_week_start;
  end if;

  update public.habit_logs l
  set value = case when h.type = 'counter' then coalesce(h.target, 10) else 1 end,
      skipped = false
  from public.habits h, public.profiles p
  where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
    and p.username = 'omar'
    and l.date >= v_today - 16;

  -- Two misses this week break Omar's streak. Days after the second
  -- miss stay complete, so his current streak is only as long as the
  -- rest of this week.
  if v_week_start < v_today then
    update public.habit_logs l
    set value = 0
    from public.habits h, public.profiles p
    where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
      and p.username = 'omar'
      and l.date = v_week_start;
  end if;

  if v_week_start + 1 < v_today then
    update public.habit_logs l
    set value = 0
    from public.habits h, public.profiles p
    where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
      and p.username = 'omar'
      and l.date = v_week_start + 1;
  else
    update public.habit_logs l
    set value = 0
    from public.habits h, public.profiles p
    where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
      and p.username = 'omar'
      and l.date in (v_today - 2, v_today - 1);
  end if;

  update public.habit_logs l
  set value = 0
  from public.habits h, public.profiles p
  where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
    and p.username = 'zayd'
    and l.date in (v_today - 2, v_today - 1);

  update public.habit_logs l
  set value = case when h.sort_order <= 50
      then case when h.type = 'counter' then coalesce(h.target, 10) else 1 end
      else 0 end
  from public.habits h, public.profiles p
  where l.habit_id = h.id and h.user_id = p.id and l.user_id = p.id
    and p.username = 'zayd'
    and l.date = v_today;

  insert into public.friendships (requester_id, addressee_id, status)
  select a.id, b.id, 'accepted'
  from public.profiles a
  join public.profiles b on a.username < b.username
  where a.id = any (demo_ids)
    and b.id = any (demo_ids);

  perform set_config('app.skip_recompute', 'off', true);

  for r in select id from public.profiles where id = any (demo_ids) loop
    perform public.recompute_user_stats(r.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.friendships enable row level security;
alter table public.points_daily enable row level security;
alter table public.daily_plans enable row level security;
alter table public.study_units enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
for select using (
  id = auth.uid()
  or (
    visibility = 'friends'
    and public.is_accepted_friend(auth.uid(), id)
  )
  or exists (
    select 1 from public.friendships f
    where f.status = 'pending'
      and (
        (f.requester_id = auth.uid() and f.addressee_id = id)
        or (f.addressee_id = auth.uid() and f.requester_id = id)
      )
  )
);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
for update using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists habits_select_own on public.habits;
create policy habits_select_own on public.habits
for select using (user_id = auth.uid());

drop policy if exists habits_select_friends on public.habits;
create policy habits_select_friends on public.habits
for select using (
  visible_to_friends
  and exists (
    select 1 from public.profiles p
    where p.id = habits.user_id
      and p.visibility = 'friends'
      and public.is_accepted_friend(auth.uid(), p.id)
  )
);

drop policy if exists habits_insert on public.habits;
create policy habits_insert on public.habits
for insert with check (user_id = auth.uid());

drop policy if exists habits_update on public.habits;
create policy habits_update on public.habits
for update using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists habits_delete on public.habits;
create policy habits_delete on public.habits
for delete using (user_id = auth.uid());

drop policy if exists habit_logs_select_own on public.habit_logs;
create policy habit_logs_select_own on public.habit_logs
for select using (user_id = auth.uid());

drop policy if exists habit_logs_select_friends on public.habit_logs;
create policy habit_logs_select_friends on public.habit_logs
for select using (
  exists (
    select 1
    from public.habits h
    join public.profiles p on p.id = h.user_id
    where h.id = habit_logs.habit_id
      and h.user_id = habit_logs.user_id
      and h.visible_to_friends
      and p.visibility = 'friends'
      and public.is_accepted_friend(auth.uid(), h.user_id)
  )
);

drop policy if exists habit_logs_insert on public.habit_logs;
create policy habit_logs_insert on public.habit_logs
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.habits h
    where h.id = habit_id and h.user_id = auth.uid()
  )
);

drop policy if exists habit_logs_update on public.habit_logs;
create policy habit_logs_update on public.habit_logs
for update using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.habits h
    where h.id = habit_id and h.user_id = auth.uid()
  )
);

drop policy if exists habit_logs_delete on public.habit_logs;
create policy habit_logs_delete on public.habit_logs
for delete using (user_id = auth.uid());

drop policy if exists friendships_select on public.friendships;
create policy friendships_select on public.friendships
for select using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists friendships_insert on public.friendships;
create policy friendships_insert on public.friendships
for insert with check (
  requester_id = auth.uid()
  and addressee_id <> auth.uid()
  and status = 'pending'
);

drop policy if exists friendships_update on public.friendships;
create policy friendships_update on public.friendships
for update using (requester_id = auth.uid() or addressee_id = auth.uid())
with check (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists friendships_delete on public.friendships;
create policy friendships_delete on public.friendships
for delete using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists points_select on public.points_daily;
create policy points_select on public.points_daily
for select using (
  user_id = auth.uid()
  or exists (
    select 1 from public.profiles p
    where p.id = points_daily.user_id
      and p.visibility = 'friends'
      and public.is_accepted_friend(auth.uid(), p.id)
  )
);

drop policy if exists plans_all on public.daily_plans;
create policy plans_all on public.daily_plans
for all using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists units_all on public.study_units;
create policy units_all on public.study_units
for all using (user_id = auth.uid())
with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Grants. Streak columns are not updatable by the user; the recompute
-- function (table owner) writes them.
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant update (
  username, display_name, avatar_url, city, country, asr_method,
  visibility, streak_threshold, timezone, exam_date,
  reminder_enabled, reminder_minutes
) on public.profiles to authenticated;

grant select, insert, update, delete on public.habits to authenticated;
grant select, insert, update, delete on public.habit_logs to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select on public.points_daily to authenticated;
grant select, insert, update, delete on public.daily_plans to authenticated;
grant select, insert, update, delete on public.study_units to authenticated;

revoke all on function public.provision_user(uuid) from public;
revoke all on function public.handle_new_user() from public;
revoke all on function public.tg_recompute() from public;
revoke all on function public.recompute_user_stats(uuid) from public;
grant execute on function public.recompute_user_stats(uuid) to authenticated, service_role;

revoke all on function public.is_accepted_friend(uuid, uuid) from public;
grant execute on function public.is_accepted_friend(uuid, uuid) to authenticated;

revoke all on function public.search_users(text) from public;
grant execute on function public.search_users(text) to authenticated;

revoke all on function public.friend_overview() from public;
grant execute on function public.friend_overview() to authenticated;

revoke all on function public.link_demo_friends() from public;
grant execute on function public.link_demo_friends() to authenticated;

revoke all on function public.seed_demo_history() from public;
grant execute on function public.seed_demo_history() to service_role;

-- Accounts created before this script (for example the first Google sign-in)
-- never fired the insert trigger. Build their profile now.
do $$
declare
  missing uuid;
begin
  for missing in
    select u.id
    from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
  loop
    perform public.provision_user(missing);
  end loop;
end $$;

notify pgrst, 'reload schema';
