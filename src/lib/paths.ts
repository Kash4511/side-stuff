/** Only same-site paths. Blocks protocol-relative and auth pages so a link cannot bounce sign-in. */
export function safeNext(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const path = value.split("?")[0];
  if (path === "/login" || path === "/signup" || path.startsWith("/auth")) return null;
  return value;
}

export function usernameFromLink(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let name = trimmed;
  try {
    const url = new URL(trimmed);
    const parts = url.pathname.split("/").filter(Boolean);
    const addIndex = parts.indexOf("add");
    name = addIndex >= 0 ? (parts[addIndex + 1] ?? "") : (parts[parts.length - 1] ?? "");
  } catch {
    name = trimmed.split("/").filter(Boolean).pop() ?? trimmed;
  }
  name = name.replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(name) ? name : null;
}
