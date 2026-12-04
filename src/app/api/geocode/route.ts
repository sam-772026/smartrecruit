import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { cleanPlaceQuery } from "@/lib/nearby";
import { PlaceLookupError, lookupPlace } from "@/lib/geocode";

/** Postcode or suburb → map point, for workers who don't share their device location. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.kind !== "worker") return NextResponse.json({ error: "Sign in as a worker" }, { status: 401 });

  const q = cleanPlaceQuery(new URL(req.url).searchParams.get("q") ?? "");
  if (!q) return NextResponse.json({ error: "Type a postcode or suburb" }, { status: 400 });
  try {
    return reply(await lookupPlace(q));
  } catch (e) {
    if (e instanceof PlaceLookupError) return NextResponse.json({ error: e.message }, { status: 502 });
    throw e;
  }
}

function reply(hit: { lat: number; lng: number; label: string } | null) {
  if (!hit) return NextResponse.json({ error: "We couldn't find that place in Australia" }, { status: 404 });
  return NextResponse.json(hit, { headers: { "Cache-Control": "private, max-age=86400" } });
}
