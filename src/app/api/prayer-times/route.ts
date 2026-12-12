import { NextRequest, NextResponse } from "next/server";

// University of Islamic Sciences, Karachi. Common for the subcontinent.
// school=1 is Hanafi Asr. school=0 is Standard (Shafi'i).
const METHOD = "1";

export async function GET(request: NextRequest) {
  const city = (request.nextUrl.searchParams.get("city") || "Hyderabad").slice(0, 80);
  const country = (request.nextUrl.searchParams.get("country") || "India").slice(0, 80);
  const school = request.nextUrl.searchParams.get("school") === "0" ? "0" : "1";
  const date = request.nextUrl.searchParams.get("date") ?? "";
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const stamp = match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  const path = stamp ? `timingsByCity/${stamp}` : "timingsByCity";
  const upstream = `https://api.aladhan.com/v1/${path}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${METHOD}&school=${school}`;

  const response = await fetch(upstream, { next: { revalidate: 60 * 60 * 12 } });
  if (!response.ok) {
    return NextResponse.json({ error: "Prayer times are unavailable." }, { status: 502 });
  }

  const body = (await response.json()) as {
    code?: number;
    data?: { timings?: Record<string, string> };
  };
  const timings = body.data?.timings;
  if (body.code !== 200 || !timings) {
    return NextResponse.json({ error: "No timings for that city." }, { status: 404 });
  }

  return NextResponse.json(
    {
      date,
      city,
      country,
      school: school === "1" ? "hanafi" : "standard",
      timings: {
        Fajr: timings.Fajr,
        Dhuhr: timings.Dhuhr,
        Asr: timings.Asr,
        Maghrib: timings.Maghrib,
        Isha: timings.Isha,
      },
    },
    { headers: { "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=86400" } },
  );
}
