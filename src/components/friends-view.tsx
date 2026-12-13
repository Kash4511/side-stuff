"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { addFriendByUsername, removeFriend, respondToRequest, searchUsers, sendFriendRequest } from "@/lib/actions";
import { personName } from "@/lib/format";
import { usernameFromLink } from "@/lib/paths";
import type { FriendCard } from "@/lib/types";

type Result = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

export function FriendsView({ cards, username }: { cards: FriendCard[]; username: string }) {
  const [query, setQuery] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const accepted = cards.filter((card) => card.friendship_status === "accepted");
  const incoming = cards.filter((card) => card.friendship_status === "pending" && card.direction === "incoming");
  const outgoing = cards.filter((card) => card.friendship_status === "pending" && card.direction === "outgoing");

  function onSearch(value: string) {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    startTransition(async () => {
      const found = await searchUsers(value.trim());
      if (found.error) setMessage(found.error);
      setResults(found.results as Result[]);
    });
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-4xl">Friends</h1>
        <p className="mt-1 text-sm text-muted">Accept requests here, or share your code and link.</p>
      </header>

      <section className="card space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Accept friend requests</h2>
          <span className="rounded-full bg-moss-soft px-3 py-1 text-sm font-medium text-moss-strong">{incoming.length}</span>
        </div>
        {incoming.length === 0 ? (
          <p className="text-sm text-muted">No requests waiting. When someone adds your code or opens your link, they show up here.</p>
        ) : (
          <ul className="space-y-3">
            {incoming.map((card) => (
              <li key={card.friend_id} className="rounded-2xl border border-line p-3">
                <div className="flex items-center gap-3">
                  <Avatar name={card.display_name} username={card.username} url={card.avatar_url} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{personName(card.display_name, card.username)}</p>
                    <p className="text-sm text-muted">@{card.username} wants to connect</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    className="h-12 rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await respondToRequest(card.friend_id, true);
                        setMessage(result.error ?? `You and @${card.username} are friends.`);
                        if (!result.error) router.refresh();
                      });
                    }}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="h-12 rounded-full border border-line text-sm font-medium disabled:opacity-60"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await respondToRequest(card.friend_id, false);
                        setMessage(result.error ?? `Declined @${card.username}.`);
                        if (!result.error) router.refresh();
                      });
                    }}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="card space-y-3 p-4">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Friend code</h2>
          <p className="serif text-3xl tracking-wide">{username ? `@${username}` : "—"}</p>
          <p className="text-sm text-muted">Someone can type this code to add you.</p>
          <button
            type="button"
            className="h-12 w-full rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60"
            disabled={!username}
            onClick={() => {
              if (!username) return;
              navigator.clipboard.writeText(username).then(
                () => setMessage("Code copied."),
                () => setMessage(username),
              );
            }}
          >
            Copy code
          </button>
        </div>
        <div className="card space-y-3 p-4">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Friend link</h2>
          <p className="break-all text-sm">{username ? `/add/${username}` : "Your link appears with your profile."}</p>
          <p className="text-sm text-muted">Opening the link sends you a friend request.</p>
          <button
            type="button"
            className="h-12 w-full rounded-full border border-line text-sm font-medium disabled:opacity-60"
            disabled={!username}
            onClick={() => {
              const link = `${window.location.origin}/add/${username}`;
              navigator.clipboard.writeText(link).then(
                () => setMessage("Link copied."),
                () => setMessage(link),
              );
            }}
          >
            Copy link
          </button>
        </div>
      </section>

      <form
        className="card space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const name = usernameFromLink(linkInput);
          if (!name) {
            setMessage("Enter a friend code, @username, or paste their link.");
            return;
          }
          startTransition(async () => {
            const result = await addFriendByUsername(name);
            setMessage(result.error ?? `Request sent to @${name}.`);
            if (!result.error) setLinkInput("");
          });
        }}
      >
        <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Add someone</h2>
        <input
          value={linkInput}
          onChange={(event) => setLinkInput(event.target.value)}
          placeholder="Code, @username, or link"
          className="h-12 w-full rounded-2xl border border-line bg-paper px-4"
        />
        <button disabled={pending} className="h-12 w-full rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Adding…" : "Add friend"}
        </button>
      </form>

      <label className="block">
        <span className="sr-only">Search users</span>
        <input
          value={query}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Search username"
          className="h-12 w-full rounded-2xl border border-line bg-card px-4"
        />
      </label>

      {results.length > 0 ? (
        <ul className="space-y-2">
          {results.map((person) => {
            const known = cards.find((card) => card.friend_id === person.id);
            return (
              <li key={person.id} className="card flex items-center gap-3 p-3">
                <Avatar name={person.display_name} username={person.username} url={person.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="truncate">{personName(person.display_name, person.username)}</p>
                  <p className="text-sm text-muted">@{person.username}</p>
                </div>
                {known?.friendship_status === "accepted" ? (
                  <span className="text-sm text-muted">Friends</span>
                ) : known ? (
                  <span className="text-sm text-muted">Pending</span>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    className="h-12 rounded-full bg-fill px-4 text-sm font-medium text-white"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await sendFriendRequest(person.id);
                        setMessage(result.error ?? "Request sent.");
                      });
                    }}
                  >
                    Add
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {outgoing.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm uppercase tracking-[0.14em] text-muted">Sent</h2>
          <ul className="space-y-2">
            {outgoing.map((card) => (
              <li key={card.friend_id} className="card flex items-center gap-3 p-3">
                <Avatar name={card.display_name} username={card.username} url={card.avatar_url} />
                <p className="flex-1 text-sm">@{card.username}</p>
                <button
                  type="button"
                  className="text-sm text-muted"
                  onClick={() => {
                    startTransition(async () => {
                      await removeFriend(card.friend_id);
                    });
                  }}
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-[0.14em] text-muted">Your people</h2>
        {accepted.length === 0 ? (
          <p className="text-sm text-muted">No friends yet. Add the demo accounts from Settings after seeding.</p>
        ) : (
          <ul className="space-y-2">
            {accepted.map((card) => {
              const hidden = card.visibility === "private" || card.today_percent === null;
              return (
                <li key={card.friend_id}>
                  <Link href={`/friends/${card.username}`} className="card flex items-center gap-3 p-3">
                    <Avatar name={card.display_name} username={card.username} url={card.avatar_url} size={48} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{personName(card.display_name, card.username)}</p>
                      <p className="text-sm text-muted">@{card.username}</p>
                    </div>
                    <div className="text-right text-sm">
                      {hidden ? (
                        <p className="text-muted">Private</p>
                      ) : (
                        <>
                          <p className="tabular-nums">{Math.round(card.today_percent ?? 0)}%</p>
                          <p className="text-muted">{card.current_streak ?? 0} day streak</p>
                        </>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </div>
  );
}
