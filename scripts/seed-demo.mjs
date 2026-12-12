import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";

// Creates four demo accounts and fills their history.
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local. Never ship that key to the browser.

loadEnv(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const demos = [
  { email: "aisha@example.com", username: "aisha", display_name: "Aisha Rahman" },
  { email: "omar@example.com", username: "omar", display_name: "Omar Farooq" },
  { email: "zayd@example.com", username: "zayd", display_name: "Zayd Khan" },
  { email: "maryam@example.com", username: "maryam", display_name: "Maryam Siddiqui" },
];

const password = "StreaksDemo123!";
const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

for (const demo of demos) {
  const { error } = await admin.auth.admin.createUser({
    email: demo.email,
    password,
    email_confirm: true,
    user_metadata: { username: demo.username, display_name: demo.display_name },
  });

  if (error && !/already|exists|registered/i.test(error.message)) {
    console.error(`Could not create ${demo.email}: ${error.message}`);
    process.exit(1);
  }

  console.log(error ? `${demo.username} already exists` : `created ${demo.username}`);
}

const { error: seedError } = await admin.rpc("seed_demo_history");
if (seedError) {
  console.error(`seed_demo_history failed: ${seedError.message}`);
  console.error("Run supabase/schema.sql in the SQL editor first.");
  process.exit(1);
}

console.log("");
console.log("Demo history is ready.");
console.log(`Password for all four accounts: ${password}`);
console.log("Sign in as yourself, open Settings, and click Add demo friends.");

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}
