export function SetupGuide() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium text-moss">Streaks</p>
      <h1 className="serif mt-2 text-4xl text-ink">Connect Supabase to begin.</h1>
      <p className="mt-4 text-muted">
        The app is ready, but it has no database yet. Create a Supabase project, run
        the SQL in <code className="text-ink">supabase/schema.sql</code>, then add the keys below
        to <code className="text-ink">.env.local</code> and restart <code className="text-ink">npm run dev</code>.
      </p>
      <ol className="mt-6 space-y-3 text-sm leading-6">
        <li>1. Supabase → New project. Enable Email auth. Add Google if you want it.</li>
        <li>2. SQL Editor → paste and run <code>supabase/schema.sql</code>.</li>
        <li>3. Project Settings → API. Copy the project URL and the anon key.</li>
        <li>4. Copy <code>.env.example</code> to <code>.env.local</code> and fill in the values.</li>
      </ol>
      <pre className="card mt-6 overflow-x-auto p-4 text-xs leading-6">{`NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=`}</pre>
    </main>
  );
}
