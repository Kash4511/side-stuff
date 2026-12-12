import { hueFromName, initials, personName } from "@/lib/format";

export function Avatar({
  name,
  username,
  url,
  size = 40,
}: {
  name?: string | null;
  username: string;
  url?: string | null;
  size?: number;
}) {
  const label = personName(name, username);
  if (url) {
    return (
      // User-supplied avatar URLs are arbitrary, so they stay a plain image.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  const hue = hueFromName(label);
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
      style={{
        width: size,
        height: size,
        background: `hsl(${hue} 32% 38%)`,
      }}
    >
      {initials(label)}
    </span>
  );
}
