"use client";

import { useEffect, useState } from "react";
import { nowMinutes, todayISO } from "@/lib/dates";
import { minutesToLabel, timeToMinutes } from "@/lib/format";
import type { PrayerTimings, Profile } from "@/lib/types";

const ORDER = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;

/**
 * Fires a browser notification a few minutes before the next prayer
 * while this tab is open. Background push needs a push server; this
 * covers the in-app reminder the daily routine actually needs.
 */
export function PrayerReminder({ profile }: { profile: Profile }) {
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!profile.reminder_enabled) return;
    let timer = 0;
    let cancelled = false;
    const today = todayISO(profile.timezone);
    const school = profile.asr_method === "standard" ? "0" : "1";
    const url = `/api/prayer-times?city=${encodeURIComponent(profile.city)}&country=${encodeURIComponent(profile.country)}&school=${school}&date=${today}`;

    async function arm() {
      const response = await fetch(url);
      if (!response.ok || cancelled) return;
      const body = (await response.json()) as { timings?: PrayerTimings };
      const timings = body.timings;
      if (!timings) return;

      const now = nowMinutes(profile.timezone);
      const upcoming = ORDER.map((name) => ({
        name,
        minutes: timings[name] ? timeToMinutes(timings[name] as string) : null,
      })).filter((item): item is { name: (typeof ORDER)[number]; minutes: number } => item.minutes !== null);

      const lead = profile.reminder_minutes;
      const inside = upcoming.find((item) => now >= item.minutes - lead && now < item.minutes);
      if (inside) {
        announce(inside.name, inside.minutes);
        return;
      }

      const next = upcoming.find((item) => item.minutes - lead > now);
      if (!next) return;
      const wait = (next.minutes - lead - now) * 60_000;
      timer = window.setTimeout(() => announce(next.name, next.minutes), Math.min(wait, 2_147_000_000));
    }

    function announce(name: string, minutes: number) {
      const key = `streaks-reminded:${today}:${name}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
      const message = `${name} at ${minutesToLabel(minutes)}`;
      setBanner(message);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification("Streaks", { body: message });
      }
      window.setTimeout(() => setBanner(null), 20_000);
    }

    arm().catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [profile]);

  if (!banner) return null;

  return (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-lg md:bottom-6">
      {banner}
    </div>
  );
}
