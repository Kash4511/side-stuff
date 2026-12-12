"use client";

import { useState } from "react";
import { Avatar } from "@/components/avatar";
import { monthStart, weekRange } from "@/lib/dates";
import { personName } from "@/lib/format";
import type { FriendCard, Profile } from "@/lib/types";

type Row = { user_id: string; date: string; points: number };
type Tab = "today" | "week" | "month" | "all";

export function LeaderboardView({
  profile,
  cards,
  points,
  today,
}: {
  profile: Profile;
  cards: FriendCard[];
  points: Row[];
  today: string;
}) {
  const [tab, setTab] = useState<Tab>("today");
  const lastWeek = weekRange(today, "last");
  const thisWeek = weekRange(today, "this");
  const range = rangeFor(tab, today);

  const people = new Map<string, Person>();
  people.set(profile.id, {
    id: profile.id,
    username: profile.username,
    display: personName(profile.display_name, profile.username),
    avatar: profile.avatar_url,
    streak: profile.current_streak,
    hidden: false,
    self: true,
  });

  for (const card of cards) {
    if (card.friendship_status !== "accepted") continue;
    people.set(card.friend_id, {
      id: card.friend_id,
      username: card.username,
      display: personName(card.display_name, card.username),
      avatar: card.avatar_url,
      streak: card.current_streak ?? 0,
      hidden: card.visibility === "private",
      self: false,
    });
  }

  const totals = new Map<string, number>();
  for (const row of points) {
    if (row.date < range.start || row.date > range.end) continue;
    totals.set(row.user_id, (totals.get(row.user_id) ?? 0) + row.points);
  }

  const ranked = [...people.values()]
    .filter((person) => !person.hidden)
    .map((person) => ({ ...person, points: totals.get(person.id) ?? 0 }))
    .sort((a, b) => b.points - a.points || b.streak - a.streak || a.username.localeCompare(b.username));

  const hidden = [...people.values()].filter((person) => person.hidden);
  const winnerId = winnerOf(points, people, lastWeek.start, lastWeek.end);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="serif text-4xl">Ranks</h1>
        <p className="mt-1 text-sm text-muted">
          You and your friends. The week runs Monday to Sunday and resets each Monday.
        </p>
      </header>

      {winnerId ? (
        <p className="card px-4 py-3 text-sm">
          Winner of last week: <strong>{people.get(winnerId)?.display}</strong>
        </p>
      ) : (
        <p className="text-sm text-muted">Last week has no scored days yet.</p>
      )}

      <div className="flex gap-2 overflow-x-auto">
        {(
          [
            ["today", "Today"],
            ["week", "This week"],
            ["month", "This month"],
            ["all", "All time"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-11 shrink-0 rounded-full px-4 text-sm ${
              tab === id ? "bg-fill text-white" : "border border-line bg-card"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ol className="space-y-2">
        {ranked.map((person, index) => (
          <li key={person.id} className="card flex items-center gap-3 p-3">
            <span className="w-6 text-center text-sm tabular-nums text-muted">{index + 1}</span>
            <Avatar name={person.display} username={person.username} url={person.avatar} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {person.display}
                {person.self ? <span className="text-muted"> · you</span> : null}
              </p>
              <p className="text-sm text-muted">
                {person.streak} day streak
                {person.id === winnerId ? <span className="ml-2 text-moss">Week winner</span> : null}
              </p>
            </div>
            <p className="text-lg font-semibold tabular-nums">{person.points}</p>
          </li>
        ))}
      </ol>

      {hidden.length > 0 ? (
        <p className="text-sm text-muted">
          Hidden from the board: {hidden.map((person) => `@${person.username}`).join(", ")}. Their profiles are private.
        </p>
      ) : null}

      <details className="text-sm text-muted">
        <summary className="cursor-pointer">How points work</summary>
        <p className="mt-2 leading-6">
          10 for each finished checkbox. Counters earn up to 10, in proportion to the target
          (job applications use that day&apos;s target). A finished day adds 20. The streak adds 2
          points per day, capped at 30. This week is {thisWeek.start} to {today}.
        </p>
      </details>
    </div>
  );
}

type Person = {
  id: string;
  username: string;
  display: string;
  avatar: string | null;
  streak: number;
  hidden: boolean;
  self: boolean;
};

function rangeFor(tab: Tab, today: string) {
  if (tab === "today") return { start: today, end: today };
  if (tab === "week") return weekRange(today, "this");
  if (tab === "month") return { start: monthStart(today), end: today };
  return { start: "1970-01-01", end: today };
}

function winnerOf(
  points: Row[],
  people: Map<string, Person>,
  start: string,
  end: string,
) {
  const totals = new Map<string, number>();
  for (const row of points) {
    if (row.date < start || row.date > end) continue;
    const person = people.get(row.user_id);
    if (!person || person.hidden) continue;
    totals.set(row.user_id, (totals.get(row.user_id) ?? 0) + row.points);
  }
  let best: { id: string; points: number } | null = null;
  for (const [id, value] of totals) {
    if (!best || value > best.points) best = { id, points: value };
  }
  if (!best || best.points <= 0) return null;
  return best.id;
}
