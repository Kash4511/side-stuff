"use client";

import { useEffect, useState } from "react";
import {
  playAlarm,
  readAlarmModes,
  scheduleAlarms,
  stopAlarmSound,
  unlockAlarmSound,
  writeAlarmMode,
  type ScheduledAlarm,
} from "@/lib/alarms";
import { nowMinutes, todayISO } from "@/lib/dates";
import { minutesToLabel } from "@/lib/format";
import type { Habit, PrayerTimings, Profile } from "@/lib/types";

type Notice = {
  tag: string;
  title: string;
  name: string;
  body: string;
  kind: "salah" | "study";
  habitId: string;
  snoozeMinutes: number;
  at: number;
};

export function AlarmClock({
  profile,
  habits,
  exam,
}: {
  profile: Profile;
  habits: Habit[];
  exam: boolean;
}) {
  const [banner, setBanner] = useState<Notice | null>(null);
  const [snoozed, setSnoozed] = useState<Notice[]>([]);

  useEffect(() => {
    if (!profile.reminder_enabled) return;
    let timer = 0;
    let cancelled = false;
    const fired = new Set<string>();
    const today = todayISO(profile.timezone);
    const school = profile.asr_method === "standard" ? "0" : "1";
    const prayerUrl = `/api/prayer-times?city=${encodeURIComponent(profile.city)}&country=${encodeURIComponent(profile.country)}&school=${school}&date=${today}`;

    function ring(notice: Notice) {
      if (fired.has(notice.tag) || sessionStorage.getItem(`streaks-alarmed:${notice.tag}`)) return;
      fired.add(notice.tag);
      sessionStorage.setItem(`streaks-alarmed:${notice.tag}`, "1");
      setBanner(notice);
      playAlarm(notice.kind);
      navigator.serviceWorker?.ready.then((registration) => {
        registration.showNotification(notice.title, {
          body: notice.body,
          tag: notice.tag,
          requireInteraction: true,
          data: notice,
          actions: [
            { action: "snooze", title: "Snooze" },
            { action: "stop", title: "Stop" },
          ],
        } as NotificationOptions).catch(() => undefined);
      }).catch(() => undefined);
    }

    async function tick() {
      if (cancelled) return;
      const modes = readAlarmModes(profile.id);
      let prayer: PrayerTimings | null = null;
      try {
        const response = await fetch(prayerUrl);
        if (response.ok) {
          const body = (await response.json()) as { timings?: PrayerTimings };
          prayer = body.timings ?? null;
        }
      } catch {
        prayer = null;
      }
      const planned = scheduleAlarms({ habits, modes, date: today, exam, prayer });
      const extra = snoozed.filter((item) => item.at > Date.now() - 60_000);
      const alarms: ScheduledAlarm[] = [
        ...planned,
        ...extra.map((item) => ({
          id: item.tag,
          baseId: item.tag,
          habitId: item.habitId,
          name: item.name,
          kind: item.kind,
          at: item.at,
          minutes: 0,
        })),
      ];
      const payload = alarms.map((alarm) => ({
        tag: alarm.id,
        name: alarm.name,
        title: alarm.kind === "salah" ? `Salah · ${alarm.name}` : `Study · ${alarm.name}`,
        body: alarm.minutes ? minutesToLabel(alarm.minutes) : "Snoozed alarm",
        kind: alarm.kind,
        habitId: alarm.habitId,
        snoozeMinutes: profile.reminder_minutes,
        at: alarm.at,
      }));
      navigator.serviceWorker?.ready.then((registration) => {
        registration.active?.postMessage({
          type: "schedule",
          alarms: payload.filter((alarm) => alarm.at > Date.now() - 2000),
        });
      }).catch(() => undefined);

      const now = Date.now();
      const due = payload.find((alarm) => alarm.at <= now && now - alarm.at < 15 * 60_000);
      if (due) ring(due);
      const upcoming = payload.filter((alarm) => alarm.at > now).sort((a, b) => a.at - b.at)[0];
      const wait = upcoming ? Math.min(upcoming.at - now, 20_000) : 20_000;
      timer = window.setTimeout(tick, Math.max(wait, 1000));
    }

    function onMessage(event: MessageEvent) {
      const data = event.data;
      if (!data) return;
      if (data.type === "stop") {
        stopAlarmSound();
        setBanner(null);
        return;
      }
      if (data.type === "snooze" && data.alarm) {
        sessionStorage.removeItem(`streaks-alarmed:${data.alarm.tag}`);
        setSnoozed((current) => [...current, data.alarm as Notice]);
        stopAlarmSound();
        setBanner(null);
        return;
      }
      if (data.type === "open" && data.alarm) {
        setBanner(data.alarm as Notice);
        playAlarm(data.alarm.kind);
      }
    }

    function onModes() {
      window.clearTimeout(timer);
      tick().catch(() => undefined);
    }

    navigator.serviceWorker?.register("/sw.js").catch(() => undefined);
    window.addEventListener("pointerdown", unlockAlarmSound, { once: true });
    navigator.serviceWorker?.addEventListener("message", onMessage);
    window.addEventListener("streaks-alarm-modes", onModes);
    document.addEventListener("visibilitychange", onModes);
    tick().catch(() => undefined);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      window.removeEventListener("streaks-alarm-modes", onModes);
      document.removeEventListener("visibilitychange", onModes);
    };
  }, [profile, habits, exam, snoozed]);

  if (!banner) return null;

  function snooze() {
    if (!banner) return;
    stopAlarmSound();
    const at = Date.now() + Math.max(1, profile.reminder_minutes) * 60_000;
    const next: Notice = {
      ...banner,
      tag: `${banner.habitId}:snooze:${at}`,
      at,
      body: `Snoozed until ${minutesToLabel(nowMinutes(profile.timezone) + profile.reminder_minutes)}`,
    };
    sessionStorage.setItem(`streaks-alarmed:${banner.tag}`, "1");
    setSnoozed((current) => [...current, next]);
    setBanner(null);
  }

  function choose(kind: "salah" | "study") {
    if (!banner) return;
    writeAlarmMode(profile.id, banner.habitId, kind);
    setBanner({
      ...banner,
      kind,
      title: `${kind === "salah" ? "Salah" : "Study"} · ${banner.name}`,
    });
    playAlarm(kind);
  }

  return (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-lg md:bottom-6">
      <p className="font-medium">{banner.title}</p>
      <p className="mt-1 text-paper/80">{banner.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={snooze} className="h-11 rounded-full bg-paper px-4 font-medium text-ink">
          Snooze {profile.reminder_minutes}m
        </button>
        <button
          type="button"
          onClick={() => {
            stopAlarmSound();
            setBanner(null);
          }}
          className="h-11 rounded-full border border-paper/40 px-4"
        >
          Stop
        </button>
        <button type="button" onClick={() => choose("salah")} className={`h-11 rounded-full px-4 ${banner.kind === "salah" ? "bg-paper text-ink" : "border border-paper/40"}`}>
          Salah
        </button>
        <button type="button" onClick={() => choose("study")} className={`h-11 rounded-full px-4 ${banner.kind === "study" ? "bg-paper text-ink" : "border border-paper/40"}`}>
          Study
        </button>
      </div>
    </div>
  );
}
