import test from 'node:test';
import assert from 'node:assert/strict';
const {buildingInfoRows, unitInfoRows, formatPrice, unitLabel} = await import('../road_texture/ui/web-floors.js');
const {sanitizeProperties} = await import('../road_texture/ui/web-selection.js');

test('the building card shows its survey: location with its map link, floors, area, units', () => {
  const units = [{status: 'available'}, {status: 'unavailable'}, {status: 'available'}];
  const rows = buildingInfoRows({location: '12 Corniche El Nil, Cairo', location_url: 'https://maps.google.com/?q=30,31', floors_count: 12, area_m2: 1250.5, units_count: 48}, {floors: 3, units});
  const by = Object.fromEntries(rows.map(r => [r.label, r]));
  assert.equal(by.Location.value, '12 Corniche El Nil, Cairo'); assert.equal(by.Location.link, 'https://maps.google.com/?q=30,31');
  assert.equal(by.Floors.value, 12, 'the survey number wins over the floors found');
  assert.equal(by.Area.value, '1,250.5 m²'); assert.equal(by.Units.value, 48);
  assert.equal(by['Units available'].value, 2); assert.equal(by['Units not available'].value, 1);
  const bare = buildingInfoRows({}, {floors: 3, units: []});
  assert.deepEqual(bare.map(r => r.label), ['Floors', 'Units']); assert.equal(bare[0].value, 3);
  assert.equal(buildingInfoRows({location_url: 'javascript:alert(1)'}).some(r => r.link), false, 'only web links open');
});

test('the unit card shows floor, availability, price in the building currency, area and rooms', () => {
  const rows = unitInfoRows({floor: 2, status: 'unavailable', price: 3500000, area_m2: 92.4, room_count: 3}, {currency: 'EGP'}, 'Floor 2');
  assert.deepEqual(rows.map(r => [r.label, r.value]), [['Floor', 'Floor 2'], ['Availability', 'Not available'], ['Price', formatPrice(3500000, 'EGP')], ['Area', '92.4 m²'], ['Rooms', 3]]);
  assert.match(formatPrice(2500, 'USD'), /\$2,500/);
  assert.equal(formatPrice(null, 'USD'), null);
  assert.equal(unitLabel({name: 'Flat A', number: '101'}), 'Flat A'); assert.equal(unitLabel({number: '101'}), 'Unit 101');
});

test('the HTML export keeps the survey, the unit names, colours, prices and areas', () => {
  const out = sanitizeProperties({name: 'Nile Tower', location: 'Cairo', location_url: 'https://maps.example/x', floors_count: 12, units_count: 2, area_m2: 1250, currency: 'EGP',
    units: [{id: 'unit_a', floor: 1, name: 'Flat A', color: '#60a5fa', price: 3500000, area_m2: 92.4, status: 'unavailable', room_count: 3}]});
  assert.equal(out.location, 'Cairo'); assert.equal(out.location_url, 'https://maps.example/x'); assert.equal(out.currency, 'EGP');
  assert.equal(out.floors_count, 12); assert.equal(out.units_count, 2); assert.equal(out.area_m2, 1250);
  const [u] = out.units; assert.equal(u.name, 'Flat A'); assert.equal(u.color, '#60a5fa'); assert.equal(u.price, 3500000); assert.equal(u.area_m2, 92.4); assert.equal(u.status, 'unavailable');
  const bad = sanitizeProperties({location_url: 'javascript:alert(1)', currency: 'dollars', area_m2: -5, units: [{price: 'x', color: 'red'}]});
  assert.equal(bad.location_url, undefined); assert.equal(bad.currency, undefined); assert.equal(bad.area_m2, undefined);
  assert.equal(bad.units[0].price, undefined); assert.equal(bad.units[0].color, undefined);
});

const {exchangeRates, convertPrice, RATE_SOURCES} = await import('../road_texture/ui/web-floors.js');
const memory = () => { const m = new Map(); return {get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v)}; };

test('exchange rates: the first service that answers, kept a day, an older rate when all fail', async () => {
  const calls = [], storage = memory(); let clock = 1e12;
  const fetcher = async url => { calls.push(url); if (url.includes('jsdelivr')) return {ok: false}; return {ok: true, json: async () => ({date: '2026-11-27', egp: {usd: 0.0203, eur: 0.0188}})}; };
  const got = await exchangeRates('EGP', {fetcher, storage, now: () => clock});
  assert.equal(got.rates.usd, 0.0203); assert.equal(got.date, '2026-11-27'); assert.equal(calls.length, 2, 'the mirror answered after the first failed');
  await exchangeRates('egp', {fetcher, storage, now: () => clock + 3600e3}); assert.equal(calls.length, 2, 'kept for a day');
  const down = async () => { throw new Error('offline'); };
  const old = await exchangeRates('egp', {fetcher: down, storage, now: () => clock + 2 * 864e5}); assert.equal(old.rates.usd, 0.0203, 'an older rate is better than none');
  await assert.rejects(exchangeRates('usd', {fetcher: down, storage: memory()}));
  // open.er-api.com: upper-case codes, unix time
  const er = await RATE_SOURCES[2].read({result: 'success', time_last_update_unix: 1795737600, rates: {USD: 0.0203}}, 'egp');
  assert.equal(er.rates.usd, 0.0203); assert.match(er.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('a unit price is shown only in the chosen currency', () => {
  assert.equal(convertPrice(3000000, 'EGP', 'USD', {usd: 0.0203}), 60900); assert.equal(convertPrice(5, 'EGP', 'EGP', {}), 5); assert.equal(convertPrice(5, 'EGP', 'XXX', {}), null);
  const u = {floor: 1, status: 'available', price: 3000000, area_m2: 90, room_count: 3};
  const rows = Object.fromEntries(unitInfoRows(u, {currency: 'EGP'}, 'Ground floor', {currency: 'USD', rates: {date: '2026-11-27', rates: {usd: 0.0203}}}).map(r => [r.label, r.value]));
  assert.equal(rows.Price, formatPrice(60900, 'USD')); assert.equal(rows.Price, '$60,900.00');
  assert.equal(rows['Listed price'], undefined); assert.equal(rows.Rate, undefined, 'only the price, in the chosen currency');
  const offline = unitInfoRows(u, {currency: 'EGP'}, '', {currency: 'USD', rates: null});
  assert.equal(Object.fromEntries(offline.map(r => [r.label, r.value])).Price, formatPrice(3000000, 'EGP'), 'the building currency until a rate is known');
  assert.deepEqual(offline.map(r => r.label), ['Floor', 'Availability', 'Price', 'Area', 'Rooms']);
});
