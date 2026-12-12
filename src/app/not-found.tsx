import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6">
      <h1 className="serif text-4xl">No one by that name.</h1>
      <Link href="/friends" className="mt-4 text-sm text-moss-strong">
        Back to friends
      </Link>
    </main>
  );
}
