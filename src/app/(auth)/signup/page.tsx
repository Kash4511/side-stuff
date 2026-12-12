import { Suspense } from "react";
import { SignupForm } from "@/components/auth-form";
import { SetupGuide } from "@/components/setup-guide";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Sign up" };

export default function SignupPage() {
  if (!isSupabaseConfigured()) return <SetupGuide />;
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
