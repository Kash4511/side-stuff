"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { blankNewAccount } from "@/lib/actions";
import { safeNext } from "@/lib/paths";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next")) ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(params.get("error") ? "Sign-in did not finish. Try again." : "");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const supabase = createClient();
    const { error: signError } = await supabase.auth.signInWithPassword({ email, password });
    setPending(false);
    if (signError) {
      setError(signError.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Pick up today’s list."
      footer={
        <>
          New here? <Link href="/signup" className="text-moss-strong">Create an account</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        {error ? <p className="text-sm text-amber">{error}</p> : null}
        <button disabled={pending} className="h-12 w-full rounded-full bg-fill text-white disabled:opacity-60">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <GoogleButton next={next} />
    </AuthShell>
  );
}

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next")) ?? "/";
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setError("Username must be 3–20 characters: letters, numbers, underscore.");
      setPending(false);
      return;
    }

    const supabase = createClient();
    const { data, error: signError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username: clean, display_name: displayName.trim() || clean },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setPending(false);
    if (signError) {
      setError(signError.message);
      return;
    }
    document.cookie = "streaks-blank=1; Path=/; Max-Age=86400; SameSite=Lax";
    if (!data.session) {
      setNotice("Check your email to confirm the account, then sign in.");
      return;
    }
    await blankNewAccount();
    document.cookie = "streaks-blank=; Path=/; Max-Age=0";
    router.push(next);
    router.refresh();
  }

  return (
    <AuthShell
      title="Start a streak."
      subtitle="Start with a blank plan."
      footer={
        <>
          Already have an account? <Link href="/login" className="text-moss-strong">Sign in</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Display name" value={displayName} onChange={setDisplayName} autoComplete="name" />
        <Field label="Username" value={username} onChange={setUsername} autoComplete="username" />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
        {error ? <p className="text-sm text-amber">{error}</p> : null}
        {notice ? <p className="text-sm text-moss-strong">{notice}</p> : null}
        <button disabled={pending} className="h-12 w-full rounded-full bg-fill text-white disabled:opacity-60">
          {pending ? "Creating…" : "Create account"}
        </button>
      </form>
      <GoogleButton next={next} blank />
    </AuthShell>
  );
}

function GoogleButton({ next, blank = false }: { next: string; blank?: boolean }) {
  const [error, setError] = useState("");

  async function signIn() {
    setError("");
    const supabase = createClient();
    if (next !== "/") {
      document.cookie = `streaks-next=${encodeURIComponent(next)}; Path=/; Max-Age=600; SameSite=Lax`;
    }
    if (blank) {
      document.cookie = "streaks-blank=1; Path=/; Max-Age=86400; SameSite=Lax";
    }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) setError(oauthError.message);
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={signIn} className="h-12 w-full rounded-full border border-line bg-card">
        Continue with Google
      </button>
      {error ? <p className="mt-2 text-sm text-amber">{error}</p> : null}
    </div>
  );
}

function AuthShell({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12">
      <p className="text-sm font-medium tracking-wide text-moss">Streaks</p>
      <h1 className="serif mt-2 text-4xl text-ink">{title}</h1>
      <p className="mt-2 text-muted">{subtitle}</p>
      <div className="mt-8">{children}</div>
      <p className="mt-6 text-sm text-muted">{footer}</p>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-muted">{label}</span>
      <input
        required={label !== "Display name"}
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        className="h-12 w-full rounded-2xl border border-line bg-card px-4 outline-none"
      />
    </label>
  );
}
