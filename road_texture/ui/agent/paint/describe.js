// A sentence → what to paint: {hour, weather, land: [...], items: {...}, mood, style, season, seed, said}.
//   “a sunset over the sea with palm trees”, “snowy mountains at night with the northern lights”,
//   “a rainy city skyline at dusk, neon”, “a desert road at noon, flat style”.
// Nothing is guessed from outside the sentence: what it does not name gets a quiet default (hills and a field
// by day). `said` lists the words that were read, for the answer (“Painted: sea, palm trees, sunset”).
import { hash } from './noise.js';

const lower = s => String(s || '').toLowerCase();
const has = (t, rx) => rx.test(t);

// the hour a time word means (the painter's sky follows the hour, so an animation can move through it)
const TIME_WORDS = [
  [/\b(sun ?rise|dawn|daybreak|first light|early morning)\b/, 6.3, 'sunrise'],
  [/\bmorning\b/, 9, 'morning'],
  [/\b(noon|midday|high noon)\b/, 13, 'noon'],
  [/\bafternoon\b/, 16, 'afternoon'],
  [/\b(golden hour|magic hour)\b/, 18.2, 'golden hour'],
  [/\b(sun ?set|sundown|evening)\b/, 19, 'sunset'],
  [/\b(dusk|twilight|blue hour)\b/, 19.7, 'dusk'],
  [/\b(night|midnight|nighttime|starry|stars|moonlit|moonlight|northern lights|aurora|at dark)\b/, 23, 'night'],
  [/\b(day|daytime|sunny|bright day)\b/, 13.5, 'day'],
];
export function hourIn(text) {
  const t = lower(text);
  for (const m of t.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/g)) { let h = +m[1]; if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0; return { hour: h + (+m[2] || 0) / 60, word: m[0] }; }
  for (const [rx, h, w] of TIME_WORDS) if (rx.test(t)) return { hour: h, word: w };
  return null;
}

// land kinds, what they are called
const LAND = [
  ['sea', /\b(seas?|oceans?|seascape|coast(line)?|waves|bay|harbou?r|shore|seaside|surf)\b/],
  ['beach', /\b(beach(es)?|sandy shore|tropical|island|lagoon)\b/],
  ['lake', /\b(lakes?|ponds?|loch)\b/],
  ['river', /\b(rivers?|streams?|creek|canal)\b/],
  ['mountains', /\b(mountains?|mountainous|peaks?|alps|alpine|summits?|ranges?|volcano(es)?|cliffs?)\b/],
  ['hills', /\b(hills?|hilly|rolling|valley|countryside|meadows?)\b/],
  ['desert', /\b(deserts?|dunes?|sahara|sand dunes|canyon|arid)\b/],
  ['city', /\b(city|cities|skyline|cityscape|downtown|skyscrapers?|towers?|metropolis|urban|buildings)\b/],
  ['forest', /\b(forests?|woods|woodland|jungle|rainforest|grove)\b/],
  ['field', /\b(fields?|farm(land)?|grass(land)?|lawn|prairie|plains?|park|garden)\b/],
  ['road', /\b(roads?|streets?|highway|motorway|path|lane|avenue|drive)\b/],
  ['snowfield', /\b(snowfield|tundra|glacier|ice field|arctic|polar)\b/],
];
const TREES = [['cactus', /\b(cacti|cactus(es)?|saguaros?)\b/], ['palm', /\b(palms?|palm trees?|coconut|tropical)\b/], ['pine', /\b(pines?|pine trees?|firs?|spruces?|conifers?|evergreens?|christmas trees?)\b/], ['round', /\b(oaks?|maples?|trees?|bushes|orchard|woods|forest|park|garden|jungle)\b/]];
const ITEMS = [
  ['house', /\b(houses?|cabins?|cottages?|huts?|farmhouse|village|homes?|barn)\b/],
  ['lighthouse', /\blight ?houses?\b/],
  ['windmill', /\b(windmills?|wind turbines?)\b/],
  ['boats', /\b(boats?|sailboats?|yachts?|ships?|sail(ing)?)\b/],
  ['birds', /\b(birds?|seagulls?|gulls|flock)\b/],
  ['moon', /\b(moon|moonlit|moonlight|full moon|crescent)\b/],
  ['aurora', /\b(northern lights|aurora|aurora borealis)\b/],
  ['rainbow', /\brainbows?\b/],
  ['balloons', /\b(hot[- ]air )?balloons?\b/],
  ['people', /\b(people|person|man|woman|figures?|walkers?|crowd|couple)\b/],
];
const WEATHER = [
  ['storm', /\b(storm|stormy|thunder(storm)?|lightning)\b/],
  ['rain', /\b(rain|rainy|raining|drizzle|showers?|wet)\b/],
  ['snow', /\b(snow|snowy|snowing|snowfall|blizzard|winter wonderland)\b/],
  ['fog', /\b(fog|foggy|mist|misty|haze|hazy)\b/],
  ['overcast', /\b(overcast|grey sky|gray sky|gloomy|dull)\b/],
  ['cloudy', /\b(cloudy|clouds?|partly cloudy)\b/],
  ['clear', /\b(clear( sky)?|cloudless|sunny)\b/],
];
const MOODS = [
  ['neon', /\b(neon|synth ?wave|vapou?r ?wave|cyber ?punk|retro ?wave|outrun|80s)\b/],
  ['pastel', /\b(pastel|soft colou?rs?|candy)\b/],
  ['moody', /\b(moody|dark|dramatic|gloomy|ominous|cinematic)\b/],
  ['warm', /\b(warm|cozy|cosy|golden|amber)\b/],
  ['cool', /\b(cool|cold|icy|frosty|blue tones?)\b/],
  ['vibrant', /\b(vibrant|vivid|colou?rful|bright colou?rs?|saturated|bold)\b/],
  ['muted', /\b(muted|faded|washed out|desaturated|calm)\b/],
  ['mono', /\b(black and white|monochrome|greyscale|grayscale|b&w|noir)\b/],
  ['sepia', /\b(sepia|vintage|old photo|antique|retro photo)\b/],
  ['dreamy', /\b(dreamy|magical|fairy ?tale|fantasy|ethereal)\b/],
];
const STYLES = [
  ['flat', /\b(flat|minimal(ist)?|vector|simple shapes|poster style|graphic|low ?poly|geometric)\b/],
  ['watercolor', /\b(water ?colou?rs?|aquarelle|ink wash)\b/],
  ['retro', /\b(synth ?wave|retro ?wave|outrun|vapou?r ?wave)\b/],
  ['painted', /\b(oil painting|painted|painterly|impressionist|brush ?strokes?|gouache|acrylic)\b/],
];
const SEASONS = [['autumn', /\b(autumn|fall colou?rs?|in fall|autumnal|october)\b/], ['spring', /\b(spring|blossoms?|cherry blossoms?|sakura|flowers?)\b/], ['winter', /\b(winter|wintry|christmas)\b/], ['summer', /\bsummer\b/]];

// “no trees”, “without clouds”: what is left out
function without(t) {
  const out = new Set();
  for (const m of t.matchAll(/\b(?:no|without|minus|hide)\s+(?:any\s+)?(\w+(?:\s+\w+)?)/g)) out.add(m[1]);
  return [...out].join(' ');
}

// the words that make a sentence a scene to paint (used by the skills to decide, not by the painter)
export const SCENE_NOUNS = /\b(landscapes?|scenery|seascapes?|cityscapes?|skylines?|(?<!the |this |my |our )(city|cities|town)(?! (layer|object|model|block|scene))|vistas?|panoramas? of|seas?|oceans?|beach(es)?|coast(line)?|islands?|lakes?|ponds?|rivers?|mountains?|peaks?|alps|hills?|valleys?|meadows?|deserts?|dunes?|canyons?|forests?|woods|jungles?|fields?|countryside|farmland|prairie|sky|skies|clouds|stars|starry|night sky|moon|aurora|northern lights|rainbows?|sun ?sets?|sun ?rises?|volcano(es)?|glaciers?|waterfalls?|lighthouses?|windmills?|cabins?|cottages?|villages?|palm trees?|pine trees?|sailboats?|boats?|harbou?rs?|bays?|tundra|snowfields?)\b/;

export function describe(text, { seed } = {}) {
  const t = lower(text).replace(/[“”"]/g, ' ');
  const no = without(t);
  const said = [];
  const take = (list, rx2) => list.filter(([name, rx]) => rx.test(t) && !(no && rx.test(no)));
  const time = hourIn(t);
  const hour = time ? time.hour : 13.5;
  if (time) said.push(time.word);
  const land = take(LAND).map(([n]) => n);
  // a road and a city's streets are the same word: “city streets” is a city
  if (land.includes('city') && land.includes('road') && !/\b(road|highway|motorway)\b/.test(t)) land.splice(land.indexOf('road'), 1);
  if (land.includes('beach') && !land.includes('sea') && !land.includes('lake')) land.push('sea');
  if (!land.length) land.push('hills', 'field');
  said.push(...land);
  const tree = (take(TREES)[0] || [null])[0];
  const items = {};
  for (const [n] of take(ITEMS)) { items[n] = true; said.push(n); }
  let weather = (take(WEATHER)[0] || ['clear'])[0];
  if (weather === 'clear' && /\bclouds?\b/.test(t) && !/\b(no|without) clouds?\b/.test(t)) weather = 'cloudy';
  if (weather !== 'clear') said.push(weather);
  const moods = take(MOODS).map(([n]) => n);
  const style = (take(STYLES)[0] || ['painted'])[0];
  const season = (take(SEASONS)[0] || [weather === 'snow' || land.includes('snowfield') ? 'winter' : 'summer'])[0];
  if (season !== 'summer') said.push(season);
  const trees = no && /\btrees?\b/.test(no) ? null
    : tree || (land.includes('desert') ? 'cactus' : land.includes('forest') ? 'pine' : land.includes('beach') ? 'palm' : land.includes('mountains') ? 'pine' : land.includes('field') || land.includes('hills') || land.includes('river') || land.includes('lake') ? 'round' : null);
  if (tree) said.push(tree === 'round' ? 'trees' : tree === 'cactus' ? 'cacti' : tree + ' trees');
  const many = /\b(lots of|many|dense|thick|full of|a forest of|crowded)\b/.test(t) ? 1.8 : /\b(a few|few|some|sparse|lonely|a single|one)\b/.test(t) ? 0.45 : 1;
  // a moon at night unless left out; clouds come with rain and storms
  if (hour >= 20.2 || hour < 5.5) { if (!(no && /moon/.test(no))) items.moon = true; items.stars = !(weather === 'overcast' || weather === 'rain' || weather === 'storm'); }
  if (moods.includes('neon') && !land.includes('city') && /\b(city|grid|retro|synth)/.test(t)) land.push('city');
  return {
    text: String(text || ''), seed: seed ?? hash(t), hour, weather, land, trees, many, items, moods, style, season,
    clouds: !(no && /clouds?/.test(no)) && weather !== 'clear' ? (weather === 'overcast' || weather === 'rain' || weather === 'storm' ? 1 : 0.6) : (no && /clouds?/.test(no) ? 0 : 0.25),
    said: [...new Set(said)],
  };
}
