import { Suspense } from "react";
import { LoginForm } from "@/components/auth-form";
import { SetupGuide } from "@/components/setup-guide";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  if (!isSupabaseConfigured()) return <SetupGuide />;
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
