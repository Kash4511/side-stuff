import { isFriday } from "@/lib/dates";
import { timeToMinutes } from "@/lib/format";
import type { Habit, PrayerTimings } from "@/lib/types";

export type AlarmKind = "salah" | "study";
export type AlarmMode = "auto" | AlarmKind | "off";

export type ScheduledAlarm = {
  id: string;
  baseId: string;
  habitId: string;
  name: string;
  kind: AlarmKind;
  at: number;
  minutes: number;
};

const SALAH_NAME = /\b(fajr|dhuhr|zuhr|asr|maghrib|isha|jumu'?ah|salah|namaz|prayer)\b/i;

export function autoKind(habit: Pick<Habit, "name" | "category" | "prayer_key" | "friday_label">): AlarmKind | null {
  if (habit.prayer_key || habit.category === "Prayer") return "salah";
  if (SALAH_NAME.test(habit.name) || (habit.friday_label && SALAH_NAME.test(habit.friday_label))) return "salah";
  if (habit.category === "Study" || /\bstudy\b/i.test(habit.name)) return "study";
  return null;
}

export function resolveKind(habit: Pick<Habit, "name" | "category" | "prayer_key" | "friday_label">, mode: AlarmMode | undefined): AlarmKind | null {
  if (mode === "off") return null;
  if (mode === "salah" || mode === "study") return mode;
  return autoKind(habit);
}

function modeKey(userId: string) {
  return `streaks-alarm-mode:${userId}`;
}

export function readAlarmModes(userId: string): Record<string, AlarmMode> {
  try {
    const raw = localStorage.getItem(modeKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const modes: Record<string, AlarmMode> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === "auto" || value === "salah" || value === "study" || value === "off") modes[id] = value;
    }
    return modes;
  } catch {
    return {};
  }
}

export function writeAlarmMode(userId: string, habitId: string, mode: AlarmMode) {
  const modes = readAlarmModes(userId);
  modes[habitId] = mode;
  localStorage.setItem(modeKey(userId), JSON.stringify(modes));
  window.dispatchEvent(new Event("streaks-alarm-modes"));
}

function onDay(habit: Habit, date: string) {
  if (habit.starts_on > date) return false;
  if (habit.archived_on && habit.archived_on < date) return false;
  return true;
}

function clock(habit: Habit, date: string, prayer: PrayerTimings | null) {
  if (isFriday(date) && habit.friday_time) return habit.friday_time;
  const key = habit.prayer_key as keyof PrayerTimings | null;
  const live = key ? prayer?.[key] : undefined;
  return live || habit.planned_time;
}

export function scheduleAlarms(input: {
  habits: Habit[];
  modes: Record<string, AlarmMode>;
  date: string;
  exam: boolean;
  prayer: PrayerTimings | null;
  now?: number;
}): ScheduledAlarm[] {
  const now = input.now ?? Date.now();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const alarms: ScheduledAlarm[] = [];

  for (const habit of input.habits) {
    if (!onDay(habit, input.date)) continue;
    if (input.exam && habit.skip_on_exam) continue;
    const kind = resolveKind(habit, input.modes[habit.id]);
    if (!kind) continue;
    const value = clock(habit, input.date, input.prayer);
    if (!value) continue;
    const minutes = timeToMinutes(value);
    const at = start.getTime() + minutes * 60_000;
    if (at < now - 15 * 60_000) continue;
    const name = isFriday(input.date) && habit.friday_label ? habit.friday_label : habit.name;
    alarms.push({
      id: `${input.date}:${habit.id}`,
      baseId: `${input.date}:${habit.id}`,
      habitId: habit.id,
      name,
      kind,
      at,
      minutes,
    });
  }

  return alarms.sort((a, b) => a.at - b.at);
}

const ADHAN_URL =
  "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b0/Beautiful_adhan.ogg/Beautiful_adhan.ogg.mp3";

let audio: AudioContext | null = null;
let loop = 0;
let live: OscillatorNode[] = [];
let adhan: HTMLAudioElement | null = null;

function context() {
  if (!audio) audio = new AudioContext();
  return audio;
}

function adhanAudio() {
  if (!adhan) {
    adhan = new Audio(ADHAN_URL);
    adhan.preload = "auto";
  }
  return adhan;
}

export function unlockAlarmSound() {
  const ctx = context();
  if (ctx.state === "suspended") void ctx.resume();
  const clip = adhanAudio();
  const volume = clip.volume;
  clip.volume = 0;
  const started = clip.play();
  if (!started) return;
  started
    .then(() => {
      clip.pause();
      clip.currentTime = 0;
      clip.volume = volume || 1;
    })
    .catch(() => {
      clip.volume = volume || 1;
    });
}

export function stopAlarmSound() {
  window.clearInterval(loop);
  loop = 0;
  for (const node of live) {
    try {
      node.stop();
    } catch {
      // already stopped
    }
  }
  live = [];
  if (adhan) {
    adhan.pause();
    adhan.currentTime = 0;
  }
}

function tone(ctx: AudioContext, when: number, frequency: number, duration: number, type: OscillatorType) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.18, when + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + duration + 0.05);
  live.push(osc);
}

function phrase(ctx: AudioContext, kind: AlarmKind) {
  const now = ctx.currentTime + 0.05;
  if (kind === "salah") {
    const notes = [392, 440, 494, 523, 494, 440, 392, 349, 392];
    notes.forEach((frequency, index) => tone(ctx, now + index * 0.42, frequency, 0.38, "sine"));
    return;
  }
  const notes = [784, 988, 784, 988, 1175, 988];
  notes.forEach((frequency, index) => tone(ctx, now + index * 0.16, frequency, 0.14, "square"));
}

function playTone(kind: AlarmKind) {
  const ctx = context();
  void ctx.resume();
  let played = 0;
  const once = () => {
    phrase(ctx, kind);
    played += 1;
    if (played >= (kind === "salah" ? 6 : 12)) stopAlarmSound();
  };
  once();
  loop = window.setInterval(once, kind === "salah" ? 4200 : 1400);
}

export function playAlarm(kind: AlarmKind) {
  stopAlarmSound();
  if (kind === "study") {
    playTone("study");
    return;
  }
  const clip = adhanAudio();
  clip.volume = 1;
  clip.currentTime = 0;
  const started = clip.play();
  if (!started) {
    playTone("salah");
    return;
  }
  started.catch(() => playTone("salah"));
}
