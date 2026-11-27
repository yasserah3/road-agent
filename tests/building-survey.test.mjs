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
