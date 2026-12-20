import type { TimeFormat } from "@/lib/types";

export function formatTime(value: string | null | undefined, clock: TimeFormat = "12"): string {
  if (!value) return "";
  const match = value.match(/(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hour24 = Number(match[1]);
  const minute = match[2];
  if (clock === "24") return `${String(hour24).padStart(2, "0")}:${minute}`;
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour = hour24 % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
}

export function normalizeTime(value: string): string {
  const match = value.match(/(\d{1,2}):(\d{2})/);
  if (!match) return value;
  return `${match[1].padStart(2, "0")}:${match[2]}:00`;
}

export function timeToMinutes(value: string): number {
  const match = value.match(/(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToLabel(total: number, clock: TimeFormat = "12"): string {
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hour24 = Math.floor(wrapped / 60);
  const minute = String(wrapped % 60).padStart(2, "0");
  if (clock === "24") return `${String(hour24).padStart(2, "0")}:${minute}`;
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour = hour24 % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
}

export function num(value: number | string | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function personName(display: string | null | undefined, username: string): string {
  const trimmed = display?.trim();
  return trimmed || username;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const letters = parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
  return letters || "?";
}

export function hueFromName(name: string): number {
  return [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
}
