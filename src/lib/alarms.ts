import { instantInZone, isFriday } from "@/lib/dates";
import { timeToMinutes } from "@/lib/format";
import type { Habit, PrayerTimings } from "@/lib/types";
import { readLocalWeekdays, scheduledOn } from "@/lib/weekdays";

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

type KindHabit = Pick<Habit, "name" | "category" | "prayer_key" | "friday_label" | "planned_time" | "friday_time">;

export function autoKind(habit: KindHabit): AlarmKind | null {
  if (habit.prayer_key || habit.category === "Prayer") return "salah";
  if (SALAH_NAME.test(habit.name) || (habit.friday_label && SALAH_NAME.test(habit.friday_label))) return "salah";
  if (habit.planned_time || habit.friday_time || habit.category === "Study" || /\bstudy\b/i.test(habit.name)) return "study";
  return null;
}

export function resolveKind(habit: KindHabit, mode: AlarmMode | undefined): AlarmKind | null {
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
  return scheduledOn(habit, date, readLocalWeekdays(habit.user_id));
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
  timeZone: string;
  now?: number;
}): ScheduledAlarm[] {
  const now = input.now ?? Date.now();
  const alarms: ScheduledAlarm[] = [];

  for (const habit of input.habits) {
    if (!onDay(habit, input.date)) continue;
    if (input.exam && habit.skip_on_exam) continue;
    const kind = resolveKind(habit, input.modes[habit.id]);
    if (!kind) continue;
    const value = clock(habit, input.date, input.prayer);
    if (!value) continue;
    const minutes = timeToMinutes(value);
    const at = instantInZone(input.date, minutes, input.timeZone);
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
let ringtone: HTMLAudioElement | null = null;
let ringUrl = "";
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

function ringAudio() {
  if (!ringUrl) ringUrl = URL.createObjectURL(marimbaWav());
  ringtone = media(ringUrl, ringtone);
  return ringtone;
}

function marimbaWav() {
  const rate = 22050;
  const duration = 3.2;
  const total = Math.floor(rate * duration);
  const samples = new Float32Array(total);
  const notes = [880, 1174.66, 1567.98, 1174.66, 880, 698.46, 880, 1174.66];
  const times = [0, 0.16, 0.32, 0.48, 0.72, 0.88, 1.08, 1.28];
  for (let index = 0; index < notes.length; index += 1) {
    const frequency = notes[index];
    const start = Math.floor(times[index] * rate);
    const partials = [
      { ratio: 1, gain: 0.42, decay: 0.5 },
      { ratio: 4, gain: 0.14, decay: 0.16 },
      { ratio: 9.3, gain: 0.05, decay: 0.07 },
    ];
    for (const partial of partials) {
      const freq = frequency * partial.ratio;
      const length = Math.min(total - start, Math.floor(partial.decay * rate));
      for (let i = 0; i < length; i += 1) {
        const t = i / rate;
        samples[start + i] += Math.sin(2 * Math.PI * freq * t) * partial.gain * Math.exp(-t / (partial.decay * 0.34));
      }
    }
    const click = Math.floor(rate * 0.012);
    for (let i = 0; i < click && start + i < total; i += 1) {
      samples[start + i] += (Math.random() * 2 - 1) * 0.18 * (1 - i / click);
    }
  }
  return wavBlob(samples, rate);
}

function wavBlob(samples: Float32Array, rate: number) {
  const bytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, bytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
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
  prime(ringAudio());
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
  release(ringtone);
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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function blocked(error: unknown) {
  if (!error || typeof error !== "object" || !("name" in error)) return false;
  return String(error.name) === "NotAllowedError";
}

export function playAlarm(kind: AlarmKind): Promise<boolean> {
  stopAlarmSound();
  const token = playToken;
  const clip = kind === "study" ? ringAudio() : adhanAudio();
  const start = kind === "study" ? 0 : ADHAN_START;
  const end = kind === "study" ? null : ADHAN_END;
  const times = kind === "study" ? 6 : 1;
  return withTimeout(playFile(clip, token, start, end, times), 8000).then(
    () => token === playToken,
    (error: unknown) => {
      if (token !== playToken || rejected(error) || blocked(error)) return false;
      if (error instanceof Error && error.message === "timeout") return false;
      const ctx = context();
      if (ctx.state === "suspended") return false;
      playTone(kind);
      return true;
    },
  );
}
