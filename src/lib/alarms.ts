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
// Opening takbirs only: the voice starts just after 0.5s and the phrase ends in the pause before 32s.
const ADHAN_START = 0.55;
const ADHAN_END = 30.45;

let audio: AudioContext | null = null;
let loop = 0;
let live: AudioScheduledSourceNode[] = [];
let adhan: HTMLAudioElement | null = null;
let playToken = 0;
let clipTimer = 0;

function context() {
  if (!audio) audio = new AudioContext();
  return audio;
}

function media(url: string, current: HTMLAudioElement | null) {
  if (current) return current;
  const clip = new Audio(url);
  clip.preload = "auto";
  return clip;
}

function adhanAudio() {
  adhan = media(ADHAN_URL, adhan);
  return adhan;
}

function prime(clip: HTMLAudioElement) {
  if (!clip.paused) return;
  const token = playToken;
  clip.volume = 0;
  const started = clip.play();
  if (!started) return;
  started
    .then(() => {
      if (token !== playToken) return;
      clip.pause();
      clip.volume = 1;
    })
    .catch(() => {
      if (token === playToken) clip.volume = 1;
    });
}

export function unlockAlarmSound() {
  const ctx = context();
  if (ctx.state === "suspended") void ctx.resume();
  prime(adhanAudio());
}

function release(clip: HTMLAudioElement | null) {
  if (!clip) return;
  clip.onended = null;
  clip.ontimeupdate = null;
  clip.pause();
}

export function stopAlarmSound() {
  playToken += 1;
  window.clearInterval(loop);
  window.clearTimeout(clipTimer);
  loop = 0;
  clipTimer = 0;
  for (const node of live) {
    try {
      node.stop();
    } catch {
      // already stopped
    }
  }
  live = [];
  release(adhan);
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
  marimbaPhrase(ctx, now);
}

function marimba(ctx: AudioContext, when: number, frequency: number) {
  const partials = [
    { ratio: 1, gain: 0.2, decay: 0.48 },
    { ratio: 4, gain: 0.07, decay: 0.16 },
    { ratio: 9.3, gain: 0.025, decay: 0.07 },
  ];
  for (const partial of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const peak = frequency * partial.ratio;
    osc.frequency.setValueAtTime(peak * 1.012, when);
    osc.frequency.exponentialRampToValueAtTime(peak, when + 0.03);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(partial.gain, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + partial.decay);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + partial.decay + 0.02);
    live.push(osc);
  }

  const length = Math.floor(ctx.sampleRate * 0.025);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.setValueAtTime(1600, when);
  const click = ctx.createGain();
  click.gain.setValueAtTime(0.14, when);
  click.gain.exponentialRampToValueAtTime(0.0001, when + 0.025);
  noise.connect(filter);
  filter.connect(click);
  click.connect(ctx.destination);
  noise.start(when);
  noise.stop(when + 0.03);
  live.push(noise);
}

function marimbaPhrase(ctx: AudioContext, now: number) {
  const notes = [880, 1174.66, 1567.98, 1174.66, 880, 698.46, 880, 1174.66];
  const times = [0, 0.16, 0.32, 0.48, 0.72, 0.88, 1.08, 1.28];
  notes.forEach((frequency, index) => marimba(ctx, now + times[index], frequency));
}

function playTone(kind: AlarmKind) {
  const ctx = context();
  void ctx.resume();
  let played = 0;
  const once = () => {
    phrase(ctx, kind);
    played += 1;
    if (played >= 6) stopAlarmSound();
  };
  once();
  loop = window.setInterval(once, kind === "salah" ? 4200 : 3200);
}

function rejected(error: unknown) {
  if (!error || typeof error !== "object" || !("name" in error)) return false;
  return String(error.name) === "AbortError";
}

function playFile(clip: HTMLAudioElement, token: number, start: number, end: number | null, times: number) {
  clip.volume = 1;
  let remaining = times;

  const arm = () => {
    clip.ontimeupdate = () => {
      if (token !== playToken || end == null) return;
      if (clip.currentTime >= end) {
        clip.ontimeupdate = null;
        clip.pause();
      }
    };
    clip.onended = () => {
      if (token !== playToken) return;
      remaining -= 1;
      if (remaining <= 0) return;
      const again = () => {
        if (token !== playToken) return;
        void clip.play();
      };
      clip.addEventListener("seeked", again, { once: true });
      clip.currentTime = start;
    };
  };

  const startPlayback = () => {
    if (token !== playToken) return Promise.resolve();
    arm();
    const started = clip.play();
    if (!started) return Promise.reject(new Error("unavailable"));
    if (end != null) {
      void started.then(() => {
        if (token !== playToken) return;
        window.clearTimeout(clipTimer);
        clipTimer = window.setTimeout(() => {
          if (token !== playToken) return;
          clip.pause();
        }, Math.ceil((end - start) * 1000) + 200);
      });
    }
    return started;
  };

  const seek = () => {
    if (token !== playToken) return Promise.resolve();
    if (Math.abs(clip.currentTime - start) < 0.08) return startPlayback();
    return new Promise<void>((resolve, reject) => {
      const done = () => {
        startPlayback().then(() => resolve()).catch(reject);
      };
      clip.addEventListener("seeked", done, { once: true });
      try {
        clip.currentTime = start;
      } catch (error) {
        clip.removeEventListener("seeked", done);
        reject(error);
      }
    });
  };

  if (clip.readyState >= 1) return seek();
  return new Promise<void>((resolve, reject) => {
    clip.addEventListener("error", () => reject(new Error("load")), { once: true });
    clip.addEventListener(
      "loadedmetadata",
      () => {
        seek().then(() => resolve()).catch(reject);
      },
      { once: true },
    );
  });
}

export function playAlarm(kind: AlarmKind) {
  stopAlarmSound();
  if (kind === "study") {
    playTone("study");
    return;
  }
  const token = playToken;
  void playFile(adhanAudio(), token, ADHAN_START, ADHAN_END, 1).catch((error: unknown) => {
    if (token !== playToken || rejected(error)) return;
    playTone("salah");
  });
}
