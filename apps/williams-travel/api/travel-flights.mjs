// Vercel Web handler, server only. Duffel v2 offer requests perform flight searches.
const supplierUrl = 'https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=5000&view=offers';
const noCache = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

function reply(status, httpStatus, offers = []) {
  return Response.json({ status, offers }, { status: httpStatus, headers: noCache });
}

function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === value;
}

function searchBody(raw, now) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { origin, destination, depart, returnDate, travelers } = raw;
  if (typeof origin !== 'string' || typeof destination !== 'string' || !/^[A-Z]{3}$/.test(origin)
    || !/^[A-Z]{3}$/.test(destination) || origin === destination) return null;
  // A valid same-day departure can still be yesterday in UTC.
  const earliestLocalDate = new Date(now - 12 * 3600_000).toISOString().slice(0, 10);
  if (!isoDate(depart) || !isoDate(returnDate) || returnDate <= depart || depart < earliestLocalDate) return null;
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 9) return null;
  return { data: { cabin_class: 'economy',
    passengers: Array.from({ length: travelers }, () => ({ type: 'adult' })),
    slices: [{ origin, destination, departure_date: depart }, { origin: destination, destination: origin, departure_date: returnDate }]
  } };
}

function describeSlice(slice) {
  const segments = slice?.segments;
  if (!Array.isArray(segments) || !segments.length) return null;
  const operators = [];
  const parts = [];
  for (const segment of segments) {
    const name = segment?.operating_carrier?.name;
    const operator = typeof name === 'string' ? name.trim() : '';
    const origin = segment?.origin?.iata_code;
    const dest = segment?.destination?.iata_code;
    const time = segment?.departing_at;
    if (!operator || !/^[A-Z]{3}$/.test(origin ?? '') || !/^[A-Z]{3}$/.test(dest ?? '')
      || typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(time)) return null;
    operators.push(operator);
    parts.push(origin + '–' + dest + ' ' + time.slice(0,16).replace('T',' ') + ' (' + operator + ')');
  }
  return { operators, text: parts.join(' / ') };
}

function normalizeOffer(offer, observed) {
  if (offer?.live_mode !== true || offer.total_currency !== 'USD' || typeof offer.total_amount !== 'string'
    || !/^\d{1,12}(\.\d{1,2})?$/.test(offer.total_amount)) return null;
  const amount = Number(offer.total_amount);
  const expiry = Date.parse(offer.expires_at);
  if (amount <= 0 || !Number.isFinite(expiry) || expiry <= observed || !Array.isArray(offer.slices) || offer.slices.length !== 2) return null;
  const [out, back] = offer.slices.map(describeSlice);
  if (!out || !back) return null;
  const operators = [...new Set([...out.operators, ...back.operators])];
  return {
    label: operators.join(' + '), amount, currency: 'USD',
    detail: 'Outbound ' + out.text + '. Return ' + back.text + '. Local departure times. Optional bags and seats may cost extra.',
    observedAt: new Date(observed).toISOString(), expiresAt: new Date(expiry).toISOString(), includesAllFees: false,
  };
}

// Short, instance-local burst limits supplement provider account/deployment quotas.
export function createFlightHandler({ fetcher = fetch, token = () => process.env.TRAVEL_ENABLE_SUPPLIER_SEARCH === 'true' ? process.env.DUFFEL_ACCESS_TOKEN : undefined, now = Date.now } = {}) {
  let active = 0;
  let starts = [];
  return async function search(request) {
    if (request.method !== 'POST') return reply('invalid', 405);
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return reply('invalid', 403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply('invalid', 415);
    if (Number(request.headers.get('content-length')) > 2048) return reply('invalid', 413);
    let body;
    try {
      const text = await request.text();
      if (text.length > 2048) return reply('invalid', 413);
      body = searchBody(JSON.parse(text), now());
    } catch { return reply('invalid', 400); }
    if (!body) return reply('invalid', 400);
    const key = token()?.trim();
    if (!key || !/^duffel_live_[A-Za-z\d_-]+$/.test(key)) return reply('unconfigured', 200);
    const started = now();
    starts = starts.filter(time => time > started - 60_000);
    if (active >= 4 || starts.length >= 30) return reply('unavailable', 429);
    starts.push(started);
    active += 1;
    try {
      const result = await fetcher(supplierUrl, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8500),
        headers: { Authorization: 'Bearer ' + key, 'Duffel-Version': 'v2', Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!result.ok) return reply('unavailable', 503);
      const { data } = await result.json();
      if (data?.live_mode !== true || !Array.isArray(data.offers)) return reply('unavailable', 503);
      const observed = now();
      const ranked = data.offers.map(offer => normalizeOffer(offer, observed)).filter(Boolean).sort((a,b) => a.amount - b.amount);
      const seen = new Set();
      const offers = [];
      for (const offer of ranked) {
        // The cheapest fare for each displayed set of legs prevents repeated cabin/fare variants filling the shortlist.
        if (seen.has(offer.detail)) continue;
        seen.add(offer.detail);
        offers.push(offer);
        if (offers.length === 6) break;
      }
      return reply('available', 200, offers);
    } catch { return reply('unavailable', 503); }
    finally { active -= 1; }
  };
}

export const POST = createFlightHandler();
