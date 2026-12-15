"use client";

import { useEffect, useRef, useState } from "react";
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
  minutes: number;
};

const STATE = "streaks-alarm-state:";
let activeTag: string | null = null;

function heard(tag: string) {
  try {
    return sessionStorage.getItem(STATE + tag) === "heard";
  } catch {
    return false;
  }
}

function markHeard(tag: string) {
  try {
    sessionStorage.setItem(STATE + tag, "heard");
  } catch {
    // private mode
  }
}

function announced(tag: string) {
  try {
    return sessionStorage.getItem(STATE + tag) != null;
  } catch {
    return false;
  }
}

function markAnnounced(tag: string) {
  if (announced(tag)) return;
  try {
    sessionStorage.setItem(STATE + tag, "shown");
  } catch {
    // private mode
  }
}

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
  const [needsTap, setNeedsTap] = useState(false);
  const [nextLabel, setNextLabel] = useState("");
  const [snoozed, setSnoozed] = useState<Notice[]>([]);
  const snoozedRef = useRef(snoozed);
  snoozedRef.current = snoozed;

  useEffect(() => {
    if (!profile.reminder_enabled) {
      setNextLabel("");
      return;
    }
    let cancelled = false;
    let timer = 0;
    let pulse = 0;
    let prayerTimer = 0;
    let prayer: PrayerTimings | null = null;
    let postedAt = 0;
    let postedSig = "";
    const attempted = new Set<string>();
    const school = profile.asr_method === "standard" ? "0" : "1";

    function list(): Notice[] {
      const today = todayISO(profile.timezone);
      const modes = readAlarmModes(profile.id);
      const planned = scheduleAlarms({
        habits,
        modes,
        date: today,
        exam,
        prayer,
        timeZone: profile.timezone,
      });
      const extras = snoozedRef.current.filter((item) => item.at > Date.now() - 60_000);
      const alarms: ScheduledAlarm[] = [
        ...planned,
        ...extras.map((item) => ({
          id: item.tag,
          baseId: item.tag,
          habitId: item.habitId,
          name: item.name,
          kind: item.kind,
          at: item.at,
          minutes: item.minutes,
        })),
      ];
      return alarms.map((alarm) => ({
        tag: alarm.id,
        name: alarm.name,
        title: alarm.kind === "salah" ? `Salah · ${alarm.name}` : `Study · ${alarm.name}`,
        body: alarm.minutes ? minutesToLabel(alarm.minutes) : "Snoozed alarm",
        kind: alarm.kind,
        habitId: alarm.habitId,
        snoozeMinutes: profile.reminder_minutes,
        at: alarm.at,
        minutes: alarm.minutes,
      }));
    }

    function notify(notice: Notice) {
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
      const options = {
        body: notice.body,
        tag: notice.tag,
        requireInteraction: true,
        data: notice,
        actions: [
          { action: "snooze", title: "Snooze" },
          { action: "stop", title: "Stop" },
        ],
      } as NotificationOptions;
      const fallback = () => {
        try {
          new Notification(notice.title, { body: notice.body, tag: notice.tag });
        } catch {
          // The in-app banner still shows.
        }
      };
      const ready = navigator.serviceWorker?.ready;
      if (!ready) {
        fallback();
        return;
      }
      ready
        .then((registration) => registration.showNotification(notice.title, options).catch(fallback))
        .catch(fallback);
    }

    function ring(notice: Notice) {
      if (cancelled || heard(notice.tag)) return;
      const first = !announced(notice.tag);
      markAnnounced(notice.tag);
      if (first) {
        setNeedsTap(false);
        setBanner(notice);
        notify(notice);
      }
      if (activeTag || attempted.has(notice.tag)) return;
      attempted.add(notice.tag);
      activeTag = notice.tag;
      void playAlarm(notice.kind).then((ok) => {
        if (!ok) {
          if (activeTag === notice.tag) activeTag = null;
          setNeedsTap(true);
          setBanner(notice);
          return;
        }
        setNeedsTap(false);
        markHeard(notice.tag);
        window.setTimeout(() => {
          if (activeTag === notice.tag) activeTag = null;
        }, notice.kind === "salah" ? 32_000 : 20_000);
      });
    }

    function isDue(notice: Notice, now: number, minuteNow: number) {
      if (heard(notice.tag)) return false;
      if (notice.tag.includes(":snooze:")) return notice.at <= now && now - notice.at < 15 * 60_000;
      const late = minuteNow - notice.minutes;
      return late >= 0 && late < 15;
    }

    function check() {
      if (cancelled) return;
      const notices = list();
      const now = Date.now();
      const signature = notices.map((alarm) => `${alarm.tag}@${alarm.at}`).join("|");
      if (signature !== postedSig || now - postedAt > 20_000) {
        postedSig = signature;
        postedAt = now;
        navigator.serviceWorker?.ready
          .then((registration) => {
            registration.active?.postMessage({
              type: "schedule",
              alarms: notices.filter((alarm) => alarm.at > now - 2000),
            });
          })
          .catch(() => undefined);
      }
      const minuteNow = nowMinutes(profile.timezone);
      const due = notices.filter((alarm) => isDue(alarm, now, minuteNow)).sort((a, b) => a.at - b.at);
      if (due[0]) ring(due[0]);
      const upcoming = notices.filter((alarm) => alarm.at > now).sort((a, b) => a.at - b.at)[0];
      const label = upcoming ? `${upcoming.name} · ${upcoming.minutes ? minutesToLabel(upcoming.minutes) : upcoming.body}` : "";
      setNextLabel((current) => (current === label ? current : label));
      window.clearTimeout(timer);
      const wait = upcoming ? Math.max(250, Math.min(upcoming.at - now, 15_000)) : 15_000;
      timer = window.setTimeout(check, wait);
    }

    async function loadPrayer() {
      const today = todayISO(profile.timezone);
      const prayerUrl = `/api/prayer-times?city=${encodeURIComponent(profile.city)}&country=${encodeURIComponent(profile.country)}&school=${school}&date=${today}`;
      try {
        const response = await fetch(prayerUrl, { signal: AbortSignal.timeout(4000) });
        if (response.ok) {
          const body = (await response.json()) as { timings?: PrayerTimings };
          prayer = body.timings ?? prayer;
        }
      } catch {
        // Planned times still ring if the prayer service is slow.
      }
      if (!cancelled) check();
    }

    function onMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "stop") {
        const tag = typeof data.tag === "string" ? data.tag : activeTag;
        if (tag) markHeard(tag);
        activeTag = null;
        stopAlarmSound();
        setBanner(null);
        return;
      }
      if (data.type === "snooze" && data.alarm) {
        if (typeof data.previous === "string") markHeard(data.previous);
        activeTag = null;
        stopAlarmSound();
        setBanner(null);
        const next = data.alarm as Notice;
        snoozedRef.current = [...snoozedRef.current, next];
        setSnoozed(snoozedRef.current);
        return;
      }
      if (data.type === "ring" && data.alarm) {
        ring(data.alarm as Notice);
        return;
      }
      if (data.type === "open" && data.alarm) {
        const notice = data.alarm as Notice;
        setBanner(notice);
        activeTag = null;
        void playAlarm(notice.kind);
      }
    }

    let unlocked = false;
    function onPointer() {
      if (!unlocked) {
        unlocked = true;
        unlockAlarmSound();
      }
      check();
    }

    navigator.serviceWorker?.register("/sw.js").catch(() => undefined);
    window.addEventListener("pointerdown", onPointer);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    window.addEventListener("streaks-alarm-modes", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    pulse = window.setInterval(check, 1000);
    check();
    void loadPrayer();
    prayerTimer = window.setInterval(() => void loadPrayer(), 30 * 60_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(pulse);
      window.clearInterval(prayerTimer);
      window.removeEventListener("pointerdown", onPointer);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      window.removeEventListener("streaks-alarm-modes", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [profile, habits, exam]);

  function hear() {
    if (!banner) return;
    unlockAlarmSound();
    setNeedsTap(false);
    void playAlarm(banner.kind).then((ok) => {
      if (!ok) {
        setNeedsTap(true);
        return;
      }
      markHeard(banner.tag);
      activeTag = banner.tag;
    });
  }

  function snooze() {
    if (!banner) return;
    markHeard(banner.tag);
    if (activeTag === banner.tag) activeTag = null;
    stopAlarmSound();
    setNeedsTap(false);
    const at = Date.now() + Math.max(1, profile.reminder_minutes) * 60_000;
    const next: Notice = {
      ...banner,
      tag: `${banner.habitId}:snooze:${at}`,
      at,
      body: `Snoozed until ${minutesToLabel(nowMinutes(profile.timezone) + profile.reminder_minutes)}`,
    };
    snoozedRef.current = [...snoozedRef.current, next];
    setSnoozed(snoozedRef.current);
    setBanner(null);
  }

  function stop() {
    if (banner) markHeard(banner.tag);
    if (banner && activeTag === banner.tag) activeTag = null;
    stopAlarmSound();
    setNeedsTap(false);
    setBanner(null);
  }

  function choose(kind: "salah" | "study") {
    if (!banner) return;
    writeAlarmMode(profile.id, banner.habitId, kind);
    const next = {
      ...banner,
      kind,
      title: `${kind === "salah" ? "Salah" : "Study"} · ${banner.name}`,
    };
    setBanner(next);
    setNeedsTap(false);
    activeTag = next.tag;
    void playAlarm(kind);
  }

  return (
    <>
      {nextLabel && !banner ? (
        <p className="fixed bottom-20 right-3 z-20 max-w-[16rem] truncate rounded-full border border-line bg-card px-3 py-1.5 text-xs text-muted shadow md:bottom-4">
          Next alarm · {nextLabel}
        </p>
      ) : null}
      {banner ? (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-lg md:bottom-6">
      <p className="font-medium">{banner.title}</p>
      <p className="mt-1 text-paper/80">{banner.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={snooze} className="h-11 rounded-full bg-paper px-4 font-medium text-ink">
          Snooze {profile.reminder_minutes}m
        </button>
        <button type="button" onClick={stop} className="h-11 rounded-full border border-paper/40 px-4">
          Stop
        </button>
        <button type="button" onClick={() => choose("salah")} className={`h-11 rounded-full px-4 ${banner.kind === "salah" ? "bg-paper text-ink" : "border border-paper/40"}`}>
          Salah
        </button>
        <button type="button" onClick={() => choose("study")} className={`h-11 rounded-full px-4 ${banner.kind === "study" ? "bg-paper text-ink" : "border border-paper/40"}`}>
          Study
        </button>
        {needsTap ? (
          <button type="button" onClick={hear} className="h-11 rounded-full bg-paper px-4 font-medium text-ink">
            Tap to hear
          </button>
        ) : null}
      </div>
    </div>
      ) : null}
    </>
  );
}
