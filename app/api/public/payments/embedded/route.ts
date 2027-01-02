import { NextResponse } from "next/server";
import { openEmbeddedBooking } from "../../../../../lib/embedded-booking";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
export async function POST(request: Request) {
  try {
    const { agreementId, sessionId, access, brand } = await request.json();
    if (brand !== "jermaine" || ![agreementId, sessionId, access].every(v => typeof v === "string"))
      return NextResponse.json({ error: "Invalid payment link." }, { status: 400, headers });
    const result = await openEmbeddedBooking(agreementId, sessionId, access);
    if (result) return NextResponse.json(result, { headers });
    return NextResponse.json({ error: "Payment link unavailable." }, { status: 404, headers });
  } catch { return NextResponse.json({ error: "Unable to open payment." }, { status: 503, headers }); }
}
