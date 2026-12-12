import Link from "next/link";
import { addFriendByUsername } from "@/lib/actions";

export const metadata = { title: "Add friend" };

export default async function AddFriendPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const name = decodeURIComponent(username);
  const result = await addFriendByUsername(name);
  const sent = "ok" in result && result.ok;

  return (
    <main className="mx-auto max-w-lg py-10">
      <h1 className="serif text-4xl">{sent ? "Request sent." : "Could not add them."}</h1>
      <p className="mt-3 text-muted">
        {result.error ?? `@${name.toLowerCase()} can accept you from their Friends page.`}
      </p>
      <Link href="/friends" className="mt-6 inline-block text-sm text-moss-strong">
        Back to friends
      </Link>
    </main>
  );
}
