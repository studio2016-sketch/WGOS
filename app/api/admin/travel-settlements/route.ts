import {NextResponse} from 'next/server';
import {requireApiUser, requireApiBrand, requireApiBrandAdmin} from '../../../../lib/authz';
import {db} from '../../../../lib/db';
import {campaignReport, parseLine, recordLine, SettlementError} from '../../../../lib/travel/settlements';

const json = (body: unknown, status = 200) => NextResponse.json(body, {status, headers: {'Cache-Control': 'no-store'}});

async function access(write: boolean) {
  const auth = await requireApiUser();
  if (!auth.ok) return {response: json({error: auth.error}, auth.status)};
  const brand = process.env.WGOS_TRAVEL_BRAND_ID?.trim();
  if (!brand) return {response: json({error: 'TRAVEL_REGISTER_UNCONFIGURED'}, 503)};
  const check = write ? requireApiBrandAdmin : requireApiBrand;
  const permission = await check(auth.identity, brand);
  if (!permission.ok) return {response: json({error: permission.error}, permission.status)};
  return {brand, actor: String(auth.identity.auth_user_id)};
}

export async function GET() {
  const context = await access(false);
  if (context.response) return context.response;
  return json(await campaignReport(db(), context.brand));
}

export async function POST(req: Request) {
  const context = await access(true);
  if (context.response) return context.response;
  if (req.headers.get('origin') !== new URL(req.url).origin) return json({error: 'SAME_ORIGIN_REQUIRED'}, 403);
  if (req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return json({error: 'JSON_REQUIRED'}, 415);
  let input: unknown;
  try { input = await req.json(); } catch { return json({error: 'INVALID_JSON'}, 400); }
  try {
    const line = parseLine(input);
    const receipt = await recordLine(db(), context.brand, context.actor, line);
    return json(receipt, receipt.created ? 201 : 200);
  } catch (error) {
    if (error instanceof SettlementError) return json({error: error.message}, error.status);
    throw error;
  }
}
