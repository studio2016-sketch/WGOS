import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, requireApiBrandAdmin } from "../../../../../lib/authz";
import { buildGoogleAuthorizationUrl, generateOauthState, generatePkcePair } from "../../../../../lib/search-console/oauth";
import { createGoogleOauthAttempt } from "../../../../../lib/search-console/oauth-attempts";

import { isApprovedProperty } from "../../../../../lib/search-console/property-allowlist";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => ({}));
  const brandId = String(body?.brandId || "");
  const propertyUrl = typeof body?.propertyUrl === "string" ? body.propertyUrl : "";
  if (!/^[0-9a-f-]{36}$/i.test(brandId)) return NextResponse.json({ error: "INVALID_BRAND" }, { status: 400 });
  const permission = await requireApiBrandAdmin(auth.identity, brandId);
  if (!permission.ok) return NextResponse.json({ error: permission.error }, { status: permission.status });
  if (!await isApprovedProperty(auth.identity, brandId, propertyUrl)) return NextResponse.json({ error: "PROPERTY_NOT_APPROVED" }, { status: 403 });
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_GSC_REDIRECT_URI;
  if (!clientId || !redirectUri) return NextResponse.json({ error: "GOOGLE_OAUTH_NOT_CONFIGURED" }, { status: 503 });
  const { verifier, challenge } = generatePkcePair();
  const state = generateOauthState();
  await createGoogleOauthAttempt({
    brandId, userId: String(auth.identity.auth_user_id), redirectUri, state, verifier, propertyUrl,
  });
  return NextResponse.json({
    authorizationUrl: buildGoogleAuthorizationUrl({ clientId, redirectUri, state, codeChallenge: challenge }),
  }, { headers: { "Cache-Control": "no-store" } });
}
