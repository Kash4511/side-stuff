import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { SetupGuide } from "@/components/setup-guide";
import { ensureStats, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) return <SetupGuide />;

  const { user } = await requireUser();
  if (!user) redirect("/login");

  const profile = await loadProfile(user.id);
  if (!profile) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="serif text-3xl">Profile was not created.</h1>
        <p className="mt-3 text-muted">
          Run <code>supabase/schema.sql</code> in the Supabase SQL editor, then refresh this page.
          The script builds your profile and the default day.
        </p>
      </main>
    );
  }

  const ready = await ensureStats(profile);
  return <AppShell profile={ready}>{children}</AppShell>;
}
