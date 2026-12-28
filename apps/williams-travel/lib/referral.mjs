const sources = new Set(['guide-lisbon', 'guide-tokyo', 'guide-san-juan', 'guide-amalfi', 'shared-trip', 'direct']);
const target = 'https://wgos.app/api/public/growth-event';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const reply = (recorded, status = 200) => Response.json({recorded}, {status, headers: {'Cache-Control': 'no-store'}});

// No cookies, bearer credentials, browser headers, or arbitrary query data go upstream.
export async function recordReferral(request, config = process.env, send = fetch) {
  if (request.method !== 'POST') return reply(false, 405);
  const origin = config.TRAVEL_SITE_ORIGIN;
  if (!origin || !config.WGOS_TRAVEL_BRAND_ID || !config.WGOS_TRAVEL_CAMPAIGNS) return reply(false);
  if (request.headers.get('origin') !== origin || new URL(request.url).origin !== origin) return reply(false, 403);
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return reply(false, 415);
  if (Number(request.headers.get('content-length')) > 256) return reply(false, 413);
  const reader = request.body?.getReader();
  if (!reader) return reply(false, 400);
  let raw = '';
  const decoder = new TextDecoder();
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 256) { await reader.cancel(); return reply(false, 413); }
      raw += decoder.decode(value, {stream:true});
    }
    raw += decoder.decode();
  } catch { return reply(false, 400); }
  let data;
  try { data = JSON.parse(raw); } catch { return reply(false, 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => !['consent','event','source'].includes(k))) return reply(false, 400);
  if (data.consent !== true) return reply(false);
  if (!sources.has(data.source) || !['provider-click','landing'].includes(data.event)) return reply(false, 400);
  if (data.event === 'landing' && data.source === 'direct') return reply(false);
  let campaignId;
  try { campaignId = JSON.parse(config.WGOS_TRAVEL_CAMPAIGNS)[data.source]; } catch { return reply(false); }
  if (typeof campaignId !== 'string' || !uuid.test(campaignId)) return reply(false);
  try {
    const response = await send(target, {
      method: 'POST', headers: {'Content-Type':'application/json'}, credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({brandId: config.WGOS_TRAVEL_BRAND_ID, campaignId,
        eventType: data.event === 'provider-click' ? 'CLICK' : 'WEBSITE_VISIT'}),
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return reply(false, 502);
    return (await response.json())?.ok === true ? reply(true) : reply(false, 502);
  } catch { return reply(false, 502); }
}
