// Booking.com Demand v3.2 /cars/search and /cars/suppliers. Reads only.
// https://developers.booking.com/demand/docs/open-api/3.2/demand-api/cars/search
const baseUrl = 'https://demandapi.booking.com/3.2/';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const result = (status, offers = []) => ({ status, offers });
const classes = {
  carriers: 'Van or minivan', compact_suv: 'Compact SUV', convertible: 'Convertible', estate: 'Station wagon',
  large: 'Large car', large_suv: 'Full-size SUV', medium: 'Midsize car', midsize_suv: 'Midsize SUV',
  pickup: 'Pickup truck', premium: 'Premium car', small: 'Small car', suvs: 'SUV',
};
const depots = {
  in_terminal: 'in terminal', car_rental_centre: 'rental center', outside_terminal: 'outside terminal',
  airport_hotel: 'airport hotel', shuttle_bus: 'shuttle transfer', meet_greet: 'meet and greet',
  trainstation: 'train station', downtown: 'downtown',
};

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}

function validTrip(body, now) {
  if (!body || typeof body.destination !== 'string' || !/^[A-Z]{3}$/.test(body.destination)) return false;
  const earliestLocalDate = new Date(now - 12 * 3600_000).toISOString().slice(0,10);
  return Number.isInteger(body.driverAge) && body.driverAge >= 18 && body.driverAge <= 99
    && validDate(body.depart) && validDate(body.returnDate)
    && body.depart >= earliestLocalDate && body.depart < body.returnDate;
}

function providerUrl(input) {
  if (typeof input !== 'string') return null;
  try {
    const url = new URL(input);
    if (url.origin === 'https://cars.booking.com' && !url.username && !url.password
      && url.pathname === '/search-results') return url.href;
  } catch { /* Provider may omit its search link. */ }
  return null;
}

function carQuote(row, supplier, trip, observedAt) {
  if (typeof supplier !== 'string' || !supplier.trim() || row?.price?.currency !== 'USD') return null;
  const price = row.price.total;
  if (!['number','string'].includes(typeof price) || !/^\d{1,12}(\.\d{1,2})?$/.test(String(price)) || Number(price) <= 0) return null;
  // The API schema uses categories; Booking's car tutorial also documents car_categories.
  const categories = row.categories ?? row.car_categories;
  if (!Array.isArray(categories)) return null;
  const names = [...new Set(categories.filter(name => typeof name === 'string' && Object.hasOwn(classes,name)).map(name=>classes[name]))];
  if (!names.length) return null;
  const pickup = row.route?.pickup, dropoff = row.route?.dropoff;
  if (!Number.isInteger(pickup?.depot) || !Number.isInteger(dropoff?.depot)) return null;
  function location(depot) {
    return trip.destination + (Object.hasOwn(depots, depot.depot_location_type) ? ' (' + depots[depot.depot_location_type] + ')' : ' airport area');
  }
  const url = providerUrl(row.url?.web);
  return {
    category:'car', label:supplier.trim() + ' · ' + names.join(' / '), amount:Number(price), currency:'USD',
    observedAt, expiresAt:null, includesAllFees:false,
    detail:'One vehicle for the full rental. Pick up ' + location(pickup) + ' ' + trip.depart + ' at noon and return to '
      + location(dropoff) + ' ' + trip.returnDate + ' at noon, local time. U.S. market, driver age ' + trip.driverAge
      + '. Confirm capacity, fees, deposit, and chosen extras with the supplier.',
    ...(url ? {url} : {}),
  };
}

export function createCarHandler({ env = process.env, fetcher = fetch, now = Date.now } = {}) {
  let active = 0;
  let starts = [];
  function reply(status, code, offers) {
    return Response.json(result(status,offers), { status:code, headers });
  }
  return async function search(request) {
    if (request.method !== 'POST') return reply('invalid',405);
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return reply('invalid',403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply('invalid',415);
    if (Number(request.headers.get('content-length')) > 2048) return reply('invalid',413);
    let body;
    try {
      const text = await request.text();
      if (text.length > 2048) return reply('invalid',413);
      body = JSON.parse(text);
    } catch { return reply('invalid',400); }
    if (!validTrip(body,now())) return reply('invalid',400);
    const token = env.BOOKING_DEMAND_TOKEN?.trim(), affiliate = env.BOOKING_AFFILIATE_ID;
    if (env.TRAVEL_ENABLE_SUPPLIER_SEARCH !== 'true' || !token || !/^\d+$/.test(affiliate || '')) return reply('unconfigured',200);
    const started = now();
    starts = starts.filter(time => time > started - 60_000);
    if (active >= 4 || starts.length >= 30) return reply('unavailable',429);
    starts.push(started);
    active++;
    const signal = AbortSignal.timeout(8500);
    async function post(path, payload) {
      const response = await fetcher(baseUrl + path,{ method:'POST', redirect:'error', cache:'no-store', signal,
        headers:{ Authorization:'Bearer ' + token, 'X-Affiliate-Id':affiliate, Accept:'application/json', 'Content-Type':'application/json' },
        body:JSON.stringify(payload) });
      if (!response.ok) throw new Error('Provider unavailable');
      const json = await response.json();
      if (!Array.isArray(json?.data)) throw new Error('Invalid supplier response');
      return json.data;
    }
    try {
      const point = date => ({ location:{ airport:body.destination }, datetime:date + 'T12:00:00' });
      const rows = await post('cars/search',{
        booker:{ country:'us' }, currency:'USD', language:'en-us', driver:{ age:body.driverAge }, maximum_results:10,
        sort:{ by:'price' }, route:{ pickup:point(body.depart), dropoff:point(body.returnDate) },
      });
      const observedAt = new Date(now()).toISOString();
      const usdRows = rows.filter(row => row?.price?.currency === 'USD' && Number.isInteger(row.supplier) && row.supplier > 0).slice(0,10);
      if (!usdRows.length) return reply('available',200,[]);
      const suppliers = await post('cars/suppliers',{ suppliers:[...new Set(usdRows.map(row =>row.supplier))] });
      const names = new Map(suppliers.filter(row => row && typeof row === 'object').map(row => [row.id,row.name]));
      const offers = usdRows.map(row =>carQuote(row,names.get(row.supplier),body,observedAt)).filter(Boolean);
      offers.sort((a,b) => a.amount - b.amount);
      return reply('available',200,offers.slice(0,6));
    } catch { return reply('unavailable',503); }
    finally { active--; }
  };
}

export const POST = createCarHandler();
