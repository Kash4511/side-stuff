import { NextResponse } from "next/server";
import { requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 500 });
  }

  const { supabase, user } = await requireUser();
  if (!user) return new NextResponse("Sign in to export.", { status: 401 });

  const [{ data: logs }, { data: habits }] = await Promise.all([
    supabase.from("habit_logs").select("date, habit_id, value, skipped").eq("user_id", user.id).order("date"),
    supabase.from("habits").select("id, name, category, type, target").eq("user_id", user.id),
  ]);

  const byId = new Map((habits ?? []).map((habit) => [habit.id, habit]));
  const header = ["date", "habit", "category", "type", "value", "skipped", "target"];
  const lines = [header.join(",")];

  for (const log of logs ?? []) {
    const habit = byId.get(log.habit_id);
    lines.push(
      [
        log.date,
        cell(habit?.name ?? ""),
        cell(habit?.category ?? ""),
        cell(habit?.type ?? ""),
        String(log.value),
        log.skipped ? "true" : "false",
        habit?.target ?? "",
      ].join(","),
    );
  }

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"streaks.csv\"",
    },
  });
}

function cell(value: string | number) {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
