// Contract: https://developers.booking.com/_bundle/demand/docs/open-api/3.3/demand-api.yaml
// Only three read operations are used. Results are never stored on this server.
const endpoint = 'https://demandapi.booking.com/3.3/';
const language = 'en-us';
const day = 86_400_000;
const locations = [
  { city: 'Lisbon', country: 'Portugal', airport: 'LIS' },
  { city: 'Tokyo', country: 'Japan', airport: 'HND', aliases: ['TYO', 'NRT'] },
  { city: 'San Juan', country: 'Puerto Rico', airport: 'SJU' },
  { city: 'Naples', country: 'Italy', airport: 'NAP' },
  { city: 'Houston', country: 'Texas', airport: 'IAH', aliases: ['HOU'] },
];
const result = (status, offers = []) => ({ status, offers });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function destinationFor(input) {
  const requested = input.trim().toLowerCase().replace(/\s+/g, ' ');
  return locations.find(({ city, country, airport, aliases = [] }) => {
    const codes = [airport, ...aliases];
    const names = [city, city + ', ' + country];
    return [...codes, ...names, ...names.flatMap(name => codes.map(code => name + ' (' + code + ')'))]
      .some(value => value.toLowerCase() === requested);
  });
}

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().startsWith(value) ? +date : NaN;
}

function validRequest(body, now) {
  if (!body || typeof body.destination !== 'string' || !body.destination.trim() || body.destination.length > 160) return false;
  const start = isoDay(body.depart);
  const end = isoDay(body.returnDate);
  const today = isoDay(now.toISOString().slice(0, 10));
  return Number.isInteger(body.travelers) && body.travelers >= 1 && body.travelers <= 9
    && Number.isInteger(body.rooms) && body.rooms >= 1 && body.rooms <= body.travelers
    && start >= today && end > start && end - start <= 90 * day && end - today <= 500 * day;
}

function bookingLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['www.booking.com', 'booking.com'].includes(url.hostname)
        && !url.username && !url.password && !url.port && url.pathname.startsWith('/hotel/')) return url.href;
  } catch { /* A missing or invalid link must not become a checkout link. */ }
}

function positive(value) {
  return Number.isFinite(value) && value > 0;
}

function offerFor(row, label, observedAt, guests, rooms) {
  const display = row?.price?.display?.booker_currency;
  const total = row?.price?.total?.booker_currency;
  const url = bookingLink(row?.url);
  if (typeof label !== 'string' || !label.trim() || !url || row.currency?.booker !== 'USD'
      || !positive(display) || !positive(total) || total < display) return null;

  // Aggregate price.total is already the whole stay for the requested room allocation.
  // An incalculable tax can appear alongside a numeric total. Search cannot confirm all fees.
  const charges = row.products?.flatMap?.(product =>
    Array.isArray(product?.price?.charges) ? product.price.charges : []) || [];
  const unknown = charges.some(charge => charge?.condition === null &&
    (charge.mode === 'incalculable' || !Number.isFinite(charge.total_amount?.booker_currency)));
  const feeNote = unknown
    ? 'A mandatory charge has no calculated amount. Confirm it at checkout.'
    : 'Confirm mandatory charges at checkout. Conditional charges and chosen extras may apply.';
  return {
    category: 'stay', label: label.trim(), amount: total, currency: 'USD', includesAllFees: false, observedAt, url,
    detail: 'Booking.com · U.S. desktop reference rate · ' + guests + (guests === 1 ? ' adult' : ' adults') +
      ' · ' + rooms + (rooms === 1 ? ' room' : ' rooms') + ' for the full stay. Display price ' + usd.format(display) +
      '. Supplier trip total ' + usd.format(total) + '. ' + feeNote,
  };
}

export async function searchStays(body, { env = process.env, fetcher = fetch, now = new Date() } = {}) {
  if (!validRequest(body, now)) return result('invalid');
  const location = destinationFor(body.destination);
  if (!location) return result('unsupported');
  const token = env.BOOKING_DEMAND_TOKEN;
  const affiliate = env.BOOKING_AFFILIATE_ID;
  if (typeof token !== 'string' || !token.trim() || !/^\d+$/.test(affiliate || '')) return result('unconfigured');

  const signal = AbortSignal.timeout(8500);
  async function post(path, payload) {
    const response = await fetcher(endpoint + path, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal,
      headers: { Authorization: 'Bearer ' + token, 'X-Affiliate-Id': affiliate, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Supplier unavailable');
    const json = await response.json();
    if (!Array.isArray(json?.data)) throw new Error('Invalid supplier response');
    return json.data;
  }

  try {
    const cities = await post('common/locations/cities', { airport: location.airport, languages: [language], rows: 100 });
    const matches = cities.filter(place => Number.isSafeInteger(place?.id) && place.id !== 0 &&
      place.name?.[language]?.toLowerCase() === location.city.toLowerCase());
    if (matches.length !== 1) return result('unsupported');
    const rows = await post('accommodations/search', {
      city: matches[0].id, booker: { country: 'us', platform: 'desktop' }, currency: 'USD',
      checkin: body.depart, checkout: body.returnDate,
      guests: { number_of_adults: body.travelers, number_of_rooms: body.rooms },
      extras: ['products', 'extra_charges'], rows: 10,
    });
    if (rows.length === 0) return result('available');
    const ids = [...new Set(rows.map(row => row?.id).filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 10);
    if (ids.length === 0) return result('unavailable');
    const details = await post('accommodations/details', { accommodations: ids, languages: [language] });
    const names = new Map(details.map(property => [property.id, property.name?.[language]]));
    const observedAt = now.toISOString();
    const offers = ids.map(id => offerFor(rows.find(row => row.id === id), names.get(id), observedAt, body.travelers, body.rooms))
      .filter(Boolean).sort((a, b) => a.amount - b.amount);
    return offers.length ? result('available', offers) : result('unavailable');
  } catch {
    return result('unavailable');
  }
}

export function createStayHandler({ search = searchStays, clock = Date.now } = {}) {
  let starts = [];
  let active = 0;
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  const reject = code => Response.json(result('invalid'), { status: code, headers });
  return async function handler(request) {
    if (request.method !== 'POST') return reject(405);
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return reject(403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reject(415);
    if (Number(request.headers.get('content-length')) > 2048) return reject(413);
    let body;
    try {
      const text = await request.text();
      if (text.length > 2048) return reject(413);
      body = JSON.parse(text);
    } catch { return reject(400); }
    const time = clock();
    starts = starts.filter(start => start > time - 60_000);
    if (active >= 4 || starts.length >= 30) return Response.json(result('unavailable'), { status: 429, headers });
    starts.push(time);
    active++;
    try {
      const data = await search(body);
      const status = data.status === 'invalid' ? 400 : (data.status === 'unavailable' ? 503 : 200);
      return Response.json(data, { status, headers });
    } finally { active--; }
  };
}

export const POST = createStayHandler({
  search: body => searchStays(body, { env: process.env.TRAVEL_ENABLE_SUPPLIER_SEARCH === 'true' ? process.env : {} }),
});
