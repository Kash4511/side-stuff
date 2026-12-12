# Streaks

A daily routine tracker. Tick habits, keep a streak, and see friends on a leaderboard.

## 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and create a project. Pick a region close to you. Save the database password somewhere safe.
2. In **Authentication → Sign In / Providers**, leave **Email** enabled.
   For local testing, turn **Confirm email** off so signup drops you straight into the app. Turn it back on before you share the app.
3. Optional Google sign-in: **Authentication → Sign In / Providers → Google**. Use a Google OAuth client, and add these redirect URLs:
   - `http://localhost:3000/auth/callback`
   - `https://YOUR-VERCEL-DOMAIN/auth/callback`
   Also set the Site URL under **Authentication → URL Configuration** to the same origin.
4. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and run it. This creates the tables, the signup trigger (profile, default habits, exam plan, leftover units), the scoring function, and Row Level Security.
5. In **Project Settings → API**, copy:
   - Project URL
   - `anon` `public` key
   - `service_role` key (only for the seed script)

## 2. Environment variables

```powershell
Copy-Item .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

The service role key bypasses Row Level Security. It is used only by `npm run seed`. Do not prefix it with `NEXT_PUBLIC_` and do not commit `.env.local`.

On Vercel, add the same variables in the project settings. Set `NEXT_PUBLIC_SITE_URL` to the production URL.

## 3. Run it

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), create an account, and you should land on today’s timeline. The signup trigger already inserted the prayer, study, diet, job, and sleep habits, the 12–22 Dec 2026 plan, and the leftover units (IS U2–U5 and OE-II U1–U5).

### Check the daily view

- The list is in time order. A “Now” line sits at the current time. Unchecked items before that line are marked overdue.
- Prayer times come from the Aladhan API for your city (Hyderabad, India by default). Asr uses Hanafi unless you switch it in Settings.
- The ring is today’s completion percent. Counters use + and −. Job applications use that day’s `job_target`.
- The day strip only goes back 7 days. Changing an older day updates points and the streak.
- 16 Dec and 19 Dec are exam days: Study session 1 is skipped and is left out of the percent. Tap it if you did it anyway.
- Fridays rename Zuhr to Jumu'ah and shift Zuhr, lunch, and nap later.
- “Finals start in N days” counts down to 22 Dec 2026. Change the date in Settings.

### Check streaks

Open **Stats**.

- The heatmap is the last 12 months. Darker green means a higher percent. A gold outline is a freeze.
- A day counts when you clear the threshold (default 70%). Change it in Settings.
- One missed day per Monday–Sunday week freezes the streak instead of breaking it. A second miss that week resets it. Today does not break the streak until the day is over.
- Habit streaks (Fajr, and the rest) are listed under the chart.
- **Weekly summary** shows the best day, the weakest habit over 30 days, and streak history.

### Check friends and privacy

```bash
npm run seed
```

Then in the app: **Settings → Add demo friends**.

Demo logins, all with password `StreaksDemo123!`:

| Username | Email | What to look for |
|---|---|---|
| aisha | aisha@example.com | About a 30-day streak, top of the board |
| maryam | maryam@example.com | A freeze on Monday of this week |
| omar | omar@example.com | Streak broke this week, then restarted |
| zayd | zayd@example.com | No current streak, a partial today |

- Search a username on **Friends**, send a request, and accept it from the other account.
- Open a friend. You see their heatmap, today’s visible habits, and their overall percent.
- In Settings, hide one habit (“Visible to friends” off) and set the profile to Private. A friend should see “Private” and no habit list. Your own percent still includes the hidden habit.

### Check the leaderboard

Open **Ranks**. Tabs are Today, This week, This month, and All time.

Points: 10 per finished checkbox, up to 10 for a counter (proportional), +20 for a fully finished day, +2 per streak day capped at 30. The week is Monday–Sunday. Last week’s highest scorer gets the winner line.

### Check the extras

- **Plan**: calendar of the exam period. Drag a leftover unit onto a day whose main study is empty, or tap the unit and then the day. Tick units done. Edit any day’s focus, extra task, note, job target, and exam flag.
- **Settings → Remind me**: allows notifications. A prayer reminder fires while the tab is open, a few minutes before the time. Closed-tab push needs a push server, which this app does not run.
- **Settings → Export CSV** downloads your logs.
- The finals countdown is on the home page.

## Deploy

Push the repo to GitHub and import it in Vercel. Add the env vars from `.env.local`. Add the Vercel URL to the Supabase redirect allow-list. Run `supabase/schema.sql` once per Supabase project; you do not run it on Vercel.
