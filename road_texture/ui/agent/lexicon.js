// The agent's English for this program (Brain · words). Everything the agent can read is listed here or
// learned at run time from the program itself (control labels, commands, the manual, the code index) and,
// from phase 2 on, from the daily training sets. Nothing here is guessed by a model: each word says which
// act, value, direction, colour or concept it stands for.

// ------------------------------------------------------------------ acts (what a sentence asks to do)
// lemma -> act. A verb's other forms (moves, moved, moving) are found by lemma() in language.js.
export const VERBS = {
  // choosing
  select: 'select', choose: 'select', pick: 'select', grab: 'select', highlight: 'select', mark: 'select',
  deselect: 'deselect', unselect: 'deselect', unpick: 'deselect', unmark: 'deselect',
  // removing / showing
  delete: 'delete', remove: 'delete', erase: 'delete', destroy: 'delete', trash: 'delete', drop: 'delete', kill: 'delete', clear: 'clear', wipe: 'delete',
  hide: 'hide', conceal: 'hide', unhide: 'show', show: 'show', reveal: 'show', display: 'show', unhid: 'show',
  isolate: 'isolate', solo: 'isolate', focus: 'frame', frame: 'frame', zoom: 'zoom', center: 'frame', centre: 'frame', fit: 'frame',
  // transforming
  move: 'move', shift: 'move', nudge: 'move', translate: 'move', slide: 'move', push: 'move', pull: 'move', drag: 'move', bring: 'move', send: 'move',
  put: 'place', place: 'place', position: 'place', set: 'set', locate: 'place', relocate: 'move', raise: 'raise', lift: 'raise', lower: 'lower', sink: 'lower',
  rotate: 'rotate', turn: 'turn', spin: 'rotate', twist: 'rotate', orient: 'rotate', flip: 'mirror', mirror: 'mirror', face: 'face',
  scale: 'scale', resize: 'scale', grow: 'grow', shrink: 'shrink', enlarge: 'grow', expand: 'grow', stretch: 'scale', squash: 'scale', size: 'scale', double: 'double', halve: 'halve',
  duplicate: 'duplicate', copy: 'duplicate', clone: 'duplicate', replicate: 'duplicate', repeat: 'repeat', instance: 'instance', array: 'duplicate',
  replace: 'replace', swap: 'replace', exchange: 'replace', substitute: 'replace',
  rename: 'rename', name: 'rename', call: 'rename', label: 'rename', title: 'rename',
  group: 'group', ungroup: 'ungroup', classify: 'group', categorize: 'group', categorise: 'group', tag: 'group', assign: 'assign',
  align: 'align', snap: 'align', arrange: 'arrange', distribute: 'arrange', scatter: 'arrange', spread: 'arrange', stack: 'arrange', line: 'arrange',
  // values and settings
  change: 'change', make: 'make', adjust: 'change', modify: 'change', tweak: 'change', alter: 'change', update: 'change', edit: 'edit', tune: 'change', configure: 'change', apply: 'apply', use: 'apply', give: 'apply',
  increase: 'increase', raises: 'increase', boost: 'increase', add: 'add', strengthen: 'increase', intensify: 'increase', brighten: 'brighten', warm: 'warm', heat: 'warm',
  decrease: 'decrease', reduce: 'decrease', lessen: 'decrease', weaken: 'decrease', diminish: 'decrease', cut: 'decrease', trim: 'trim', split: 'split', splice: 'split', crop: 'crop', speed: 'speed', slow: 'speed', accelerate: 'speed', mute: 'mute', unmute: 'unmute', reverse: 'reverse', dim: 'darken', darken: 'darken', cool: 'cool', soften: 'soften', sharpen: 'sharpen', blur: 'blur',
  enable: 'enable', activate: 'enable', start: 'start', switch: 'switch', toggle: 'toggle', disable: 'disable', deactivate: 'disable', stop: 'stop', pause: 'stop', end: 'stop', quit: 'stop', exit: 'stop', resume: 'start', play: 'play', run: 'run', execute: 'run', launch: 'run', trigger: 'run', press: 'press', click: 'press', tick: 'enable', untick: 'disable', check: 'check', optimize: 'optimize', optimise: 'optimize', stage: 'stage', prepare: 'prepare', approve: 'approve', confirm: 'approve', accept: 'approve',
  // the Template's wires
  connect: 'connect', wire: 'connect', link: 'connect', plug: 'connect', disconnect: 'disconnect', unwire: 'disconnect', unlink: 'disconnect', unplug: 'disconnect', detach: 'disconnect',
  reset: 'reset', restore: 'restore', revert: 'undo', undo: 'undo', redo: 'redo', recover: 'restore', bring_back: 'restore',
  // making things
  create: 'create', generate: 'generate', build: 'create', carve: 'create', produce: 'create', construct: 'create', design: 'create', assemble: 'assemble', compile: 'assemble', stitch: 'assemble', composite: 'assemble', paint: 'paint', color: 'paint', colour: 'paint', tint: 'paint', texture: 'paint', spawn: 'create', insert: 'add', import: 'import', load: 'open', open: 'open', close: 'close', save: 'save', store: 'store', remember: 'store', keep: 'store', export: 'export', download: 'export', upload: 'import',
  // pictures & video
  render: 'render', capture: 'capture', screenshot: 'capture', snap_shot: 'capture', photograph: 'capture', shoot: 'capture', film: 'record', record: 'record', take: 'take', grade: 'grade', enhance: 'enhance', improve: 'enhance', beautify: 'enhance', polish: 'enhance', relight: 'relight', light: 'light', illuminate: 'light', fade: 'fade', dissolve: 'fade', pan: 'move', tilt: 'rotate', dolly: 'dolly', crane: 'crane', truck: 'move', pedestal: 'move', aim: 'aim', point: 'aim',
  // understanding
  analyze: 'analyze', analyse: 'analyze', inspect: 'analyze', examine: 'analyze', diagnose: 'analyze', profile: 'analyze', audit: 'audit', measure: 'measure', test: 'analyze', benchmark: 'analyze', evaluate: 'analyze', review: 'analyze',
  explain: 'explain', describe: 'explain', tell: 'tell', teach: 'explain', define: 'explain', summarize: 'explain', summarise: 'explain', clarify: 'explain',
  find: 'find', search: 'find', look: 'look', locate_: 'find', seek: 'find', where: 'find', list: 'list', count: 'count', enumerate: 'list', see: 'look', view: 'look', watch: 'look', go: 'go', walk: 'walk', fly: 'go', navigate: 'go', visit: 'go', enter: 'go', orbit: 'orbit', compare: 'compare', learn: 'learn', train: 'train', study: 'learn', know: 'know', understand: 'know', think: 'know', help: 'help', let: 'let', want: 'want', need: 'want', like: 'want', wish: 'want', try: 'try', can: 'can', could: 'can', would: 'can', should: 'can', please: 'please',
};

// phrasal verbs: "turn on", "switch off", "bring back" ... checked before the single verb
export const PHRASAL = {
  'turn on': 'enable', 'turn off': 'disable', 'switch on': 'enable', 'switch off': 'disable', 'shut off': 'disable', 'shut down': 'disable', 'power on': 'enable', 'power off': 'disable',
  'turn up': 'increase', 'turn down': 'decrease', 'crank up': 'increase', 'dial up': 'increase', 'dial down': 'decrease', 'tone down': 'decrease', 'ramp up': 'increase', 'bump up': 'increase', 'scale up': 'grow', 'scale down': 'shrink', 'size up': 'grow', 'size down': 'shrink',
  'turn around': 'turnaround', 'spin around': 'turnaround', 'flip over': 'mirror', 'bring back': 'restore', 'put back': 'restore', 'get rid': 'delete', 'get rid of': 'delete', 'take away': 'delete', 'take out': 'delete', 'throw away': 'delete',
  'hook up': 'connect', 'plug in': 'connect', 'pick up': 'select', 'look at': 'frame', 'look through': 'enter', 'switch to': 'switch', 'zoom in': 'zoomin', 'zoom out': 'zoomout', 'push in': 'dolly', 'pull out': 'dolly', 'dolly in': 'dolly', 'dolly out': 'dolly', 'boom up': 'crane', 'boom down': 'crane', 'speed up': 'speed', 'slow down': 'speed', 'cut out': 'trim', 'trim out': 'trim', 'fade in': 'fade', 'fade out': 'fade', 'go to': 'go', 'move to': 'place', 'set up': 'set', 'line up': 'arrange', 'clean up': 'cleanup', 'tidy up': 'cleanup',
  'take a screenshot': 'capture', 'take a picture': 'capture', 'take a photo': 'capture', 'take a render': 'render', 'make a render': 'render', 'take a video': 'record', 'shoot a video': 'record', 'record a video': 'record', 'make a video': 'record', 'capture a video': 'record', 'show me': 'show_me', 'tell me': 'tell', 'find out': 'find', 'figure out': 'analyze', 'work out': 'analyze', 'carry on': 'continue', 'go on': 'continue', 'go ahead': 'continue', 'never mind': 'cancel', 'forget it': 'cancel', 'calm down': 'decrease',
};

// irregular verb (and a few noun) forms -> lemma
export const IRREGULAR = {
  made: 'make', makes: 'make', making: 'make', took: 'take', taken: 'take', taking: 'take', put: 'put', putting: 'put', set: 'set', setting: 'set', cut: 'cut', cutting: 'cut',
  gave: 'give', given: 'give', went: 'go', gone: 'go', goes: 'go', did: 'do', done: 'do', does: 'do', saw: 'see', seen: 'see', got: 'get', gotten: 'get', ran: 'run', running: 'run', began: 'begin', begun: 'begin',
  brought: 'bring', bought: 'buy', thought: 'think', knew: 'know', known: 'know', told: 'tell', found: 'find', built: 'build', kept: 'keep', left: 'leave', lit: 'light', lighted: 'light', spun: 'spin', drew: 'draw', drawn: 'draw', shown: 'show', hid: 'hide', hidden: 'hide', hiding: 'hide',
  grew: 'grow', grown: 'grow', shrank: 'shrink', shrunk: 'shrink', swung: 'swing', stuck: 'stick', chose: 'choose', chosen: 'choose', wrote: 'write', written: 'write', rode: 'ride', flew: 'fly', flown: 'fly', fell: 'fall', fallen: 'fall', held: 'hold', meant: 'mean', sent: 'send', spent: 'spend', stood: 'stand', understood: 'understand', learnt: 'learn', burnt: 'burn',
  is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', am: 'be', has: 'have', had: 'have', having: 'have',
  children: 'child', people: 'person', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', geese: 'goose', leaves: 'leaf', shelves: 'shelf', knives: 'knife', lives: 'life', halves: 'half', wolves: 'wolf', boxes: 'box', glasses: 'glass', buses: 'bus', benches: 'bench', couches: 'couch', sofas: 'sofa', cacti: 'cactus', indices: 'index', vertices: 'vertex', matrices: 'matrix', axes: 'axis', analyses: 'analysis', bases: 'base', passes: 'pass', lenses: 'lens', series: 'series', species: 'species',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad', more: 'more', less: 'less', further: 'far', farther: 'far', furthest: 'far', farthest: 'far',
};

// words with no meaning of their own here (kept out of matching, never "corrected")
export const STOP = new Set(('a an the this that these those of to in on at for by with from into onto over under about as and or but so ' +
  'it its it\'s is are be been was were am do does did done i me my mine we us our you your yours he she they them their ' +
  'please kindly just now then also too very really quite some any each every all both either neither own same such ' +
  'can could would should will shall may might must let lets let\'s go ahead want need like wish okay ok hey hi hello thanks thank ' +
  'there here which what who whom whose where when why how than if else up down out off again once more most less least much many few little bit ' +
  'one ones thing things stuff kind sort way time').split(' '));

// politeness / framing words skipped at the start of a request ("could you please", "I want you to")
export const FRAMING = ['please', 'kindly', 'could you', 'can you', 'would you', 'will you', 'could u', 'can u', 'i want you to', 'i would like you to',
  "i'd like you to", 'i need you to', 'i want to', 'i would like to', "i'd like to", 'i need to', 'help me', 'help me to', 'go ahead and', 'try to', 'just',
  'now', 'also', 'and', 'then', 'ok', 'okay', 'so', 'hey', 'agent', 'blob', 'buddy', 'mate', 'quickly', 'for me', 'i wish', 'lets', "let's", 'let us', 'we need to', 'we should', 'you should', 'you can'];

// ------------------------------------------------------------------ numbers
export const NUM_WORDS = { zero: 0, nil: 0, none: 0, one: 1, a: 1, an: 1, single: 1, two: 2, pair: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, dozen: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
export const NUM_SCALE = { hundred: 100, thousand: 1000, million: 1e6, k: 1000 };
export const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1, final: -1 };
// fractions and multipliers (as a factor)
export const FACTORS = { half: 0.5, halves: 0.5, quarter: 0.25, third: 1 / 3, double: 2, twice: 2, triple: 3, thrice: 3, quadruple: 4, tenfold: 10, hundredfold: 100 };

// ------------------------------------------------------------------ units -> kind and factor to the base unit
export const UNITS = {
  // length (metres)
  m: ['length', 1], meter: ['length', 1], metre: ['length', 1], meters: ['length', 1], metres: ['length', 1], mtr: ['length', 1],
  cm: ['length', 0.01], centimeter: ['length', 0.01], centimetre: ['length', 0.01], centimeters: ['length', 0.01], centimetres: ['length', 0.01],
  mm: ['length', 0.001], millimeter: ['length', 0.001], millimetre: ['length', 0.001], millimeters: ['length', 0.001], millimetres: ['length', 0.001],
  km: ['length', 1000], kilometer: ['length', 1000], kilometre: ['length', 1000], kilometers: ['length', 1000], kilometres: ['length', 1000],
  ft: ['length', 0.3048], foot: ['length', 0.3048], feet: ['length', 0.3048], in: ['length', 0.0254], inch: ['length', 0.0254], inches: ['length', 0.0254], yd: ['length', 0.9144], yard: ['length', 0.9144], yards: ['length', 0.9144],
  // angle (degrees)
  deg: ['angle', 1], degree: ['angle', 1], degrees: ['angle', 1], '°': ['angle', 1], rad: ['angle', 180 / Math.PI], radian: ['angle', 180 / Math.PI], radians: ['angle', 180 / Math.PI], turn: ['angle', 360], turns: ['angle', 360],
  // ratio
  '%': ['percent', 1], percent: ['percent', 1], pct: ['percent', 1], percentage: ['percent', 1],
  x: ['times', 1], '×': ['times', 1], times: ['times', 1], fold: ['times', 1],
  // light and time
  k: ['kelvin', 1], kelvin: ['kelvin', 1], lux: ['lux', 1], lm: ['lumen', 1], lumen: ['lumen', 1], lumens: ['lumen', 1], cd: ['candela', 1], candela: ['candela', 1], ev: ['ev', 1], stop: ['ev', 1], stops: ['ev', 1],
  px: ['pixel', 1], pixel: ['pixel', 1], pixels: ['pixel', 1],
  s: ['second', 1], sec: ['second', 1], secs: ['second', 1], second: ['second', 1], seconds: ['second', 1], ms: ['second', 0.001], millisecond: ['second', 0.001], milliseconds: ['second', 0.001], min: ['second', 60], minute: ['second', 60], minutes: ['second', 60], h: ['hour', 1], hr: ['hour', 1], hour: ['hour', 1], hours: ['hour', 1], 'o\'clock': ['hour', 1], oclock: ['hour', 1], am: ['hour', 1], pm: ['hour', 1],
  fps: ['fps', 1], mb: ['bytes', 1048576], gb: ['bytes', 1073741824],
};

// ------------------------------------------------------------------ directions and axes
// world: +x east, -z north, +y up (the program's convention: the walk start defaults to the south side, +z)
// view: relative to the camera (left/right/forward/back on the ground, up/down vertical)
export const DIRECTIONS = {
  left: { frame: 'view', v: [-1, 0, 0] }, right: { frame: 'view', v: [1, 0, 0] }, leftward: { frame: 'view', v: [-1, 0, 0] }, rightward: { frame: 'view', v: [1, 0, 0] },
  forward: { frame: 'view', v: [0, 0, -1] }, forwards: { frame: 'view', v: [0, 0, -1] }, ahead: { frame: 'view', v: [0, 0, -1] }, away: { frame: 'view', v: [0, 0, -1] }, further: { frame: 'view', v: [0, 0, -1] }, farther: { frame: 'view', v: [0, 0, -1] },
  back: { frame: 'view', v: [0, 0, 1] }, backward: { frame: 'view', v: [0, 0, 1] }, backwards: { frame: 'view', v: [0, 0, 1] }, closer: { frame: 'view', v: [0, 0, 1] }, nearer: { frame: 'view', v: [0, 0, 1] }, toward: { frame: 'view', v: [0, 0, 1] }, towards: { frame: 'view', v: [0, 0, 1] },
  up: { frame: 'world', v: [0, 1, 0] }, upward: { frame: 'world', v: [0, 1, 0] }, upwards: { frame: 'world', v: [0, 1, 0] }, higher: { frame: 'world', v: [0, 1, 0] }, above: { frame: 'world', v: [0, 1, 0] }, top: { frame: 'world', v: [0, 1, 0] },
  down: { frame: 'world', v: [0, -1, 0] }, downward: { frame: 'world', v: [0, -1, 0] }, downwards: { frame: 'world', v: [0, -1, 0] }, lower: { frame: 'world', v: [0, -1, 0] }, below: { frame: 'world', v: [0, -1, 0] }, under: { frame: 'world', v: [0, -1, 0] }, bottom: { frame: 'world', v: [0, -1, 0] },
  north: { frame: 'world', v: [0, 0, -1] }, south: { frame: 'world', v: [0, 0, 1] }, east: { frame: 'world', v: [1, 0, 0] }, west: { frame: 'world', v: [-1, 0, 0] },
  northeast: { frame: 'world', v: [0.7071, 0, -0.7071] }, northwest: { frame: 'world', v: [-0.7071, 0, -0.7071] }, southeast: { frame: 'world', v: [0.7071, 0, 0.7071] }, southwest: { frame: 'world', v: [-0.7071, 0, 0.7071] },
};
export const AXES = { x: 'x', y: 'y', z: 'z', horizontal: 'x', horizontally: 'x', sideways: 'x', vertical: 'y', vertically: 'y', height: 'y', tall: 'y', width: 'x', wide: 'x', depth: 'z', deep: 'z', length: 'z', long: 'z', pitch: 'x', yaw: 'y', heading: 'y', roll: 'z' };
// rotation words
export const SPIN = { clockwise: -1, cw: -1, anticlockwise: 1, counterclockwise: 1, ccw: 1, 'counter-clockwise': 1, 'anti-clockwise': 1 };

// spatial relations between two things ("put the lamp on the table")
export const RELATIONS = {
  on: 'on', onto: 'on', 'on top of': 'on', atop: 'on', upon: 'on', above: 'above', over: 'above', under: 'under', underneath: 'under', beneath: 'under', below: 'under',
  'next to': 'beside', beside: 'beside', besides: 'beside', near: 'near', nearby: 'near', 'close to': 'near', by: 'beside', alongside: 'beside', against: 'against',
  'in front of': 'front', before: 'front', behind: 'behind', 'at the back of': 'behind', 'to the left of': 'left', 'left of': 'left', 'to the right of': 'right', 'right of': 'right',
  between: 'between', among: 'among', inside: 'inside', within: 'inside', into: 'inside', in: 'inside', at: 'at', 'in the middle of': 'center', 'in the center of': 'center', 'in the centre of': 'center', around: 'around', 'opposite to': 'opposite', opposite: 'opposite', facing: 'facing',
};

// superlatives that pick one thing among many ("the biggest chair")
export const SUPERLATIVES = {
  biggest: ['size', -1], largest: ['size', -1], hugest: ['size', -1], smallest: ['size', 1], tiniest: ['size', 1], littlest: ['size', 1],
  tallest: ['height', -1], highest: ['top', -1], topmost: ['top', -1], shortest: ['height', 1], lowest: ['top', 1], bottommost: ['top', 1],
  widest: ['width', -1], narrowest: ['width', 1], longest: ['length', -1],
  nearest: ['distance', 1], closest: ['distance', 1], farthest: ['distance', -1], furthest: ['distance', -1], remotest: ['distance', -1],
  leftmost: ['screenx', 1], rightmost: ['screenx', -1], newest: ['age', -1], latest: ['age', -1], oldest: ['age', 1], heaviest: ['cost', -1], lightest_: ['cost', 1],
};

// comparatives: word -> {act, dir, amount (relative change), concept}
// "bigger" = scale up, "warmer" = colour temperature down (warmer light) etc.
export const COMPARATIVES = {
  bigger: { act: 'scale', dir: 1 }, larger: { act: 'scale', dir: 1 }, huger: { act: 'scale', dir: 1 }, greater: { act: 'scale', dir: 1 }, smaller: { act: 'scale', dir: -1 }, tinier: { act: 'scale', dir: -1 }, littler: { act: 'scale', dir: -1 },
  taller: { act: 'scale', dir: 1, axis: 'y' }, shorter: { act: 'scale', dir: -1, axis: 'y' }, wider: { act: 'scale', dir: 1, axis: 'x' }, narrower: { act: 'scale', dir: -1, axis: 'x' }, thinner: { act: 'scale', dir: -1, axis: 'x' }, thicker: { act: 'scale', dir: 1, axis: 'x' }, longer: { act: 'scale', dir: 1, axis: 'z' }, deeper: { act: 'scale', dir: 1, axis: 'z' }, flatter: { act: 'scale', dir: -1, axis: 'y' },
  brighter: { act: 'adjust', dir: 1, concept: 'brightness' }, lighter: { act: 'adjust', dir: 1, concept: 'brightness' }, darker: { act: 'adjust', dir: -1, concept: 'brightness' }, dimmer: { act: 'adjust', dir: -1, concept: 'brightness' }, duller: { act: 'adjust', dir: -1, concept: 'saturation' },
  warmer: { act: 'adjust', dir: 1, concept: 'warmth' }, cooler: { act: 'adjust', dir: -1, concept: 'warmth' }, colder: { act: 'adjust', dir: -1, concept: 'warmth' },
  sharper: { act: 'adjust', dir: 1, concept: 'sharpness' }, softer: { act: 'adjust', dir: -1, concept: 'sharpness' }, blurrier: { act: 'adjust', dir: -1, concept: 'sharpness' }, crisper: { act: 'adjust', dir: 1, concept: 'sharpness' },
  stronger: { act: 'adjust', dir: 1, concept: 'strength' }, weaker: { act: 'adjust', dir: -1, concept: 'strength' }, louder: { act: 'adjust', dir: 1, concept: 'strength' }, quieter: { act: 'adjust', dir: -1, concept: 'strength' },
  faster: { act: 'adjust', dir: 1, concept: 'speed' }, quicker: { act: 'adjust', dir: 1, concept: 'speed' }, slower: { act: 'adjust', dir: -1, concept: 'speed' },
  higher: { act: 'adjust', dir: 1, concept: 'value' }, lower: { act: 'adjust', dir: -1, concept: 'value' }, more: { act: 'adjust', dir: 1, concept: 'value' }, less: { act: 'adjust', dir: -1, concept: 'value' }, fewer: { act: 'adjust', dir: -1, concept: 'value' },
  shinier: { act: 'adjust', dir: -1, concept: 'roughness' }, glossier: { act: 'adjust', dir: -1, concept: 'roughness' }, rougher: { act: 'adjust', dir: 1, concept: 'roughness' }, matter: { act: 'adjust', dir: 1, concept: 'roughness' },
  'more saturated': { act: 'adjust', dir: 1, concept: 'saturation' }, 'less saturated': { act: 'adjust', dir: -1, concept: 'saturation' }, punchier: { act: 'adjust', dir: 1, concept: 'contrast' }, flatter_: { act: 'adjust', dir: -1, concept: 'contrast' },
  closer: { act: 'move', dir: 1, concept: 'distance' }, nearer: { act: 'move', dir: 1, concept: 'distance' }, further: { act: 'move', dir: -1, concept: 'distance' }, farther: { act: 'move', dir: -1, concept: 'distance' },
  heavier: { act: 'adjust', dir: 1, concept: 'strength' }, cleaner: { act: 'adjust', dir: -1, concept: 'noise' }, noisier: { act: 'adjust', dir: 1, concept: 'noise' }, smoother: { act: 'adjust', dir: -1, concept: 'noise' },
  realistic: { act: 'enhance', dir: 1, concept: 'realism' }, 'more realistic': { act: 'enhance', dir: 1, concept: 'realism' }, photorealistic: { act: 'enhance', dir: 1, concept: 'realism' }, nicer: { act: 'enhance', dir: 1, concept: 'look' }, prettier: { act: 'enhance', dir: 1, concept: 'look' }, better: { act: 'enhance', dir: 1, concept: 'look' },
};

// how much: adverbs and quantity words -> relative change (0.25 = 25 %)
export const AMOUNTS = {
  'a tiny bit': 0.05, 'a little bit': 0.1, 'a tad': 0.08, tad: 0.08, 'a touch': 0.1, touch: 0.1, slightly: 0.1, 'a bit': 0.15, bit: 0.15, 'a little': 0.15, little: 0.15, somewhat: 0.2, 'kind of': 0.15, 'sort of': 0.15, gently: 0.1, subtly: 0.08, mildly: 0.12, marginally: 0.05,
  moderately: 0.3, fairly: 0.3, quite: 0.35, rather: 0.3, noticeably: 0.35, clearly: 0.4,
  much: 0.6, 'a lot': 0.6, lot: 0.6, lots: 0.6, very: 0.5, really: 0.5, way: 0.8, 'way more': 0.8, significantly: 0.6, considerably: 0.6, substantially: 0.6, heavily: 0.7, strongly: 0.7, greatly: 0.7, hugely: 1.0, massively: 1.2, extremely: 1.0, drastically: 1.2, dramatically: 1.0, totally: 1.0, super: 0.7, insanely: 1.5, enormously: 1.5,
};

// ------------------------------------------------------------------ on / off, yes / no
export const ON_WORDS = new Set(['on', 'yes', 'true', 'enabled', 'enable', 'active', 'visible', 'shown', 'open', 'start', 'started', 'up', 'checked', 'ticked', 'y', 'yep', 'yeah', 'sure', 'ok', 'okay', 'please', 'do', 'go', 'affirmative', 'correct', 'right']);
export const OFF_WORDS = new Set(['off', 'no', 'false', 'disabled', 'disable', 'inactive', 'hidden', 'closed', 'stop', 'stopped', 'unchecked', 'unticked', 'none', 'n', 'nope', 'nah', 'never', 'negative', 'without', 'cancel']);
export const YES = new Set(['yes', 'y', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'please', 'do it', 'go', 'go ahead', 'correct', 'right', 'exactly', 'affirmative', 'fine', 'alright', 'all right', 'sounds good', 'perfect', 'great', 'that one', 'confirm', 'proceed', 'continue', 'agreed', 'absolutely', 'definitely']);
export const NO = new Set(['no', 'n', 'nope', 'nah', 'cancel', 'stop', 'never mind', 'nevermind', 'forget it', 'don\'t', 'do not', 'wrong', 'incorrect', 'not that', 'abort', 'skip']);
export const GREETINGS = new Set(['hi', 'hello', 'hey', 'hiya', 'yo', 'greetings', 'good morning', 'good afternoon', 'good evening', 'howdy', 'sup', 'whats up', 'what\'s up', 'salam', 'hola']);
export const THANKS = new Set(['thanks', 'thank you', 'thx', 'ty', 'cheers', 'appreciate it', 'great job', 'well done', 'good job', 'nice', 'awesome', 'perfect', 'love it', 'amazing', 'cool', 'brilliant']);

// ------------------------------------------------------------------ colours (name -> hex)
export const COLORS = {
  // CSS named colours
  aliceblue: '#f0f8ff', antiquewhite: '#faebd7', aqua: '#00ffff', aquamarine: '#7fffd4', azure: '#f0ffff', beige: '#f5f5dc', bisque: '#ffe4c4', black: '#000000', blanchedalmond: '#ffebcd', blue: '#0000ff', blueviolet: '#8a2be2', brown: '#a52a2a', burlywood: '#deb887', cadetblue: '#5f9ea0', chartreuse: '#7fff00', chocolate: '#d2691e', coral: '#ff7f50', cornflowerblue: '#6495ed', cornsilk: '#fff8dc', crimson: '#dc143c', cyan: '#00ffff', darkblue: '#00008b', darkcyan: '#008b8b', darkgoldenrod: '#b8860b', darkgray: '#a9a9a9', darkgreen: '#006400', darkgrey: '#a9a9a9', darkkhaki: '#bdb76b', darkmagenta: '#8b008b', darkolivegreen: '#556b2f', darkorange: '#ff8c00', darkorchid: '#9932cc', darkred: '#8b0000', darksalmon: '#e9967a', darkseagreen: '#8fbc8f', darkslateblue: '#483d8b', darkslategray: '#2f4f4f', darkturquoise: '#00ced1', darkviolet: '#9400d3', deeppink: '#ff1493', deepskyblue: '#00bfff', dimgray: '#696969', dodgerblue: '#1e90ff', firebrick: '#b22222', floralwhite: '#fffaf0', forestgreen: '#228b22', fuchsia: '#ff00ff', gainsboro: '#dcdcdc', ghostwhite: '#f8f8ff', gold: '#ffd700', goldenrod: '#daa520', gray: '#808080', grey: '#808080', green: '#008000', greenyellow: '#adff2f', honeydew: '#f0fff0', hotpink: '#ff69b4', indianred: '#cd5c5c', indigo: '#4b0082', ivory: '#fffff0', khaki: '#f0e68c', lavender: '#e6e6fa', lavenderblush: '#fff0f5', lawngreen: '#7cfc00', lemonchiffon: '#fffacd', lightblue: '#add8e6', lightcoral: '#f08080', lightcyan: '#e0ffff', lightgreen: '#90ee90', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', lightpink: '#ffb6c1', lightsalmon: '#ffa07a', lightseagreen: '#20b2aa', lightskyblue: '#87cefa', lightslategray: '#778899', lightsteelblue: '#b0c4de', lightyellow: '#ffffe0', lime: '#00ff00', limegreen: '#32cd32', linen: '#faf0e6', magenta: '#ff00ff', maroon: '#800000', mediumaquamarine: '#66cdaa', mediumblue: '#0000cd', mediumorchid: '#ba55d3', mediumpurple: '#9370db', mediumseagreen: '#3cb371', mediumslateblue: '#7b68ee', mediumspringgreen: '#00fa9a', mediumturquoise: '#48d1cc', mediumvioletred: '#c71585', midnightblue: '#191970', mintcream: '#f5fffa', mistyrose: '#ffe4e1', moccasin: '#ffe4b5', navajowhite: '#ffdead', navy: '#000080', oldlace: '#fdf5e6', olive: '#808000', olivedrab: '#6b8e23', orange: '#ffa500', orangered: '#ff4500', orchid: '#da70d6', palegoldenrod: '#eee8aa', palegreen: '#98fb98', paleturquoise: '#afeeee', palevioletred: '#db7093', papayawhip: '#ffefd5', peachpuff: '#ffdab9', peru: '#cd853f', pink: '#ffc0cb', plum: '#dda0dd', powderblue: '#b0e0e6', purple: '#800080', rebeccapurple: '#663399', red: '#ff0000', rosybrown: '#bc8f8f', royalblue: '#4169e1', saddlebrown: '#8b4513', salmon: '#fa8072', sandybrown: '#f4a460', seagreen: '#2e8b57', seashell: '#fff5ee', sienna: '#a0522d', silver: '#c0c0c0', skyblue: '#87ceeb', slateblue: '#6a5acd', slategray: '#708090', snow: '#fffafa', springgreen: '#00ff7f', steelblue: '#4682b4', tan: '#d2b48c', teal: '#008080', thistle: '#d8bfd8', tomato: '#ff6347', turquoise: '#40e0d0', violet: '#ee82ee', wheat: '#f5deb3', white: '#ffffff', whitesmoke: '#f5f5f5', yellow: '#ffff00', yellowgreen: '#9acd32',
  // architecture and materials
  terracotta: '#c8643c', sand: '#d8c49a', sandstone: '#d1b98a', limestone: '#d9d2bf', travertine: '#d8c8a8', marble: '#ebe8e2', concrete: '#a3a29d', cement: '#9c9a94', plaster: '#e9e4d8', stucco: '#ddd3bf', brick: '#9c4a32', clay: '#b66a4a', slate: '#4e5559', granite: '#7a7672', basalt: '#3c3d3f', charcoal: '#36454f', anthracite: '#383e42', graphite: '#41424c', ash: '#b2beb5',
  oak: '#b8874f', walnut: '#5d4030', teak: '#a0703c', mahogany: '#6c2e1f', cherry: '#8a3a2a', pine: '#d6b07a', birch: '#e3cfa6', maple: '#d3a76a', ebony: '#2a2522', bamboo: '#d4b577', cedar: '#a0583a', ash_wood: '#cbb593',
  brass: '#b5a642', bronze: '#cd7f32', copper: '#b87333', steel: '#8a9097', iron: '#4a4c4e', chrome: '#dcdfe3', aluminium: '#c9ccd0', aluminum: '#c9ccd0', titanium: '#878681', zinc: '#bac4c8', rust: '#b7410e', corten: '#8b4a2b', gunmetal: '#2a3439', platinum: '#e5e4e2', golden: '#d4af37',
  cream: '#fffdd0', offwhite: '#f4f1ea', 'off white': '#f4f1ea', eggshell: '#f0ead6', bone: '#e3dac9', taupe: '#8b8589', mocha: '#7b5b45', coffee: '#6f4e37', caramel: '#c68e5b', mustard: '#e1ad01', ochre: '#cc7722', saffron: '#f4c430', amber: '#ffbf00', honey: '#e4a531', peach: '#ffcba4', apricot: '#fbceb1', rose: '#ff66cc', blush: '#de5d83', burgundy: '#800020', wine: '#722f37', ruby: '#e0115f', scarlet: '#ff2400', cherry_red: '#d2042d', emerald: '#50c878', jade: '#00a86b', mint: '#98ff98', sage: '#9caf88', moss: '#8a9a5b', pistachio: '#93c572', fern: '#4f7942', forest: '#228b22', bottle: '#006a4e', sky: '#87ceeb', ocean: '#006994', sapphire: '#0f52ba', cobalt: '#0047ab', denim: '#1560bd', petrol: '#005f6a', aqua_blue: '#00b7c7', lilac: '#c8a2c8', mauve: '#e0b0ff', lavender_grey: '#c4c3d0', eggplant: '#614051', aubergine: '#3b0910', midnight: '#191970',
  // light colours (for lights and emission)
  candle: '#ff9329', tungsten: '#ffc58f', halogen: '#fff1e0', daylight: '#fffaf4', moonlight: '#c9d6ff', neon: '#39ff14', sodium: '#ffb347',
};
// colour modifiers: name -> [lightness change, saturation change]
export const COLOR_MODS = { light: [0.18, -0.05], pale: [0.25, -0.25], pastel: [0.22, -0.3], dark: [-0.2, 0], deep: [-0.15, 0.1], bright: [0.08, 0.2], vivid: [0, 0.3], muted: [0, -0.35], dusty: [0.02, -0.4], soft: [0.08, -0.2], rich: [-0.06, 0.15], warm: [0, 0], cool: [0, 0], neon: [0.05, 0.4], dull: [-0.05, -0.3] };

// colour temperatures (kelvin) by word
export const KELVIN = { candle: 1900, candlelight: 1900, fire: 1800, sunrise: 2500, sunset: 2500, tungsten: 2700, incandescent: 2700, warm: 3000, 'warm white': 3000, halogen: 3200, 'golden hour': 3400, golden: 3400, neutral: 4000, 'neutral white': 4000, morning: 5200, daylight: 5600, noon: 5800, 'cool white': 6500, cool: 6500, overcast: 7000, cloudy: 7000, shade: 8000, 'blue hour': 9000, twilight: 9000, moonlight: 4100, sky: 10000 };

// ------------------------------------------------------------------ times of day -> the 3D view's presets (+ sun hints)
export const TIMES = {
  dawn: { preset: 'dawn' }, sunrise: { preset: 'dawn' }, daybreak: { preset: 'dawn' }, 'early morning': { preset: 'dawn' }, 'first light': { preset: 'dawn' },
  morning: { preset: 'day', elev: 28, azim: 120 }, 'late morning': { preset: 'day', elev: 45, azim: 150 }, forenoon: { preset: 'day', elev: 40, azim: 140 },
  day: { preset: 'day' }, daytime: { preset: 'day' }, daylight: { preset: 'day' }, noon: { preset: 'day', elev: 70, azim: 180 }, midday: { preset: 'day', elev: 70, azim: 180 }, 'high noon': { preset: 'day', elev: 75, azim: 180 }, zenith: { preset: 'day', elev: 80, azim: 180 },
  afternoon: { preset: 'day', elev: 38, azim: 235 }, 'late afternoon': { preset: 'day', elev: 22, azim: 250 },
  'golden hour': { preset: 'golden' }, golden: { preset: 'golden' }, 'magic hour': { preset: 'golden' }, sunset: { preset: 'golden', elev: 5 }, sundown: { preset: 'golden', elev: 5 }, evening: { preset: 'golden', elev: 12 }, dusk: { preset: 'dawn', azim: 270 },
  'blue hour': { preset: 'night' }, twilight: { preset: 'night' }, night: { preset: 'night' }, nighttime: { preset: 'night' }, midnight: { preset: 'night' }, moonlight: { preset: 'night' }, dark: { preset: 'night' },
};

// ------------------------------------------------------------------ things in a scene (head nouns) -> synonyms
// A scene object matches when its name, type or group contains one of the words. Plurals are handled by lemma().
export const OBJECT_WORDS = {
  chair: ['chair', 'seat', 'stool', 'armchair', 'recliner'], sofa: ['sofa', 'couch', 'settee', 'loveseat', 'sectional'], table: ['table', 'desk', 'counter', 'bench', 'worktop'], bed: ['bed', 'mattress', 'bunk', 'cot'],
  lamp: ['lamp', 'light', 'lantern', 'chandelier', 'pendant', 'sconce', 'spotlight', 'downlight', 'luminaire', 'bulb', 'fixture'], rug: ['rug', 'carpet', 'mat'], curtain: ['curtain', 'drape', 'blind', 'shade'],
  cabinet: ['cabinet', 'cupboard', 'wardrobe', 'closet', 'shelf', 'shelving', 'bookcase', 'dresser', 'drawer', 'storage'], kitchen: ['kitchen', 'oven', 'fridge', 'refrigerator', 'stove', 'sink', 'hob', 'microwave', 'dishwasher'],
  bathroom: ['bathroom', 'toilet', 'wc', 'bathtub', 'bath', 'shower', 'basin', 'washbasin', 'vanity', 'bidet'], decor: ['decor', 'vase', 'frame', 'painting', 'picture', 'poster', 'sculpture', 'statue', 'mirror', 'clock', 'book', 'books', 'pillow', 'cushion', 'plant pot', 'pot'],
  plant: ['plant', 'tree', 'bush', 'shrub', 'palm', 'flower', 'grass', 'hedge', 'foliage', 'ivy', 'fern', 'cactus', 'bamboo', 'leaf', 'leaves'],
  car: ['car', 'vehicle', 'auto', 'automobile', 'truck', 'van', 'bus', 'taxi', 'suv', 'sedan', 'bike', 'bicycle', 'motorbike', 'scooter'], person: ['person', 'people', 'human', 'man', 'woman', 'child', 'pedestrian', 'figure', 'character', 'avatar'],
  building: ['building', 'house', 'tower', 'apartment', 'block', 'villa', 'shop', 'store', 'office', 'skyscraper', 'facade', 'structure', 'home'], wall: ['wall', 'partition', 'fence', 'railing', 'balustrade', 'parapet'], floor: ['floor', 'ground', 'slab', 'deck', 'paving', 'pavement', 'tile', 'tiles'],
  roof: ['roof', 'ceiling', 'canopy', 'awning', 'gutter', 'chimney'], door: ['door', 'gate', 'doorway', 'entrance', 'portal'], window: ['window', 'glass', 'glazing', 'skylight', 'pane'], stair: ['stair', 'stairs', 'staircase', 'step', 'steps', 'ladder', 'ramp', 'elevator', 'lift', 'escalator'],
  column: ['column', 'pillar', 'beam', 'post', 'truss', 'pole'], street: ['street', 'road', 'lane', 'sidewalk', 'kerb', 'curb', 'crossing', 'asphalt', 'path', 'walkway'], prop: ['prop', 'object', 'item', 'asset', 'model', 'mesh', 'thing', 'part', 'piece', 'element'],
  bench_: ['bench', 'bin', 'bollard', 'hydrant', 'sign', 'signpost', 'mailbox', 'kiosk', 'streetlight', 'street lamp', 'lamppost'], water: ['water', 'pool', 'fountain', 'pond', 'lake', 'river', 'sea'],
  electronics: ['tv', 'television', 'screen', 'monitor', 'computer', 'laptop', 'speaker', 'phone', 'appliance'], textile: ['textile', 'fabric', 'blanket', 'sheet', 'towel', 'throw'],
};

// the program's object types (scene_role / type) and their words
export const TYPE_WORDS = {
  building: ['building', 'buildings', 'house', 'houses', 'structure'], layout: ['layout', 'street', 'streets', 'road', 'roads', 'ground'], foliage: ['foliage', 'plant', 'plants', 'tree', 'trees', 'vegetation', 'greenery'],
  asset: ['asset', 'assets', 'prop', 'props', 'furniture'], interior: ['interior', 'interiors', 'inside', 'indoor', 'furnishing', 'furnishings'],
};

// ------------------------------------------------------------------ system concepts -> words that name them
// The knowledge builder links each concept to the controls, commands and skills whose labels hold these words.
export const CONCEPTS = {
  sun: ['sun', 'sunlight', 'sunshine', 'solar', 'daylight'], shadow: ['shadow', 'shadows', 'shade', 'shading', 'cast'], light: ['light', 'lights', 'lighting', 'illumination', 'lamp', 'lamps'],
  sky: ['sky', 'skies', 'hdri', 'environment', 'atmosphere', 'clouds', 'cloud'], fog: ['fog', 'haze', 'mist', 'aerial'], weather: ['weather', 'rain', 'snow', 'wet', 'puddles', 'storm'],
  exposure: ['exposure', 'brightness', 'bright', 'dark', 'ev'], contrast: ['contrast', 'punch', 'pop'], saturation: ['saturation', 'saturated', 'vibrance', 'colorful', 'colourful', 'vivid', 'desaturate'],
  warmth: ['warmth', 'temperature', 'white balance', 'warm', 'cool', 'tint'], bloom: ['bloom', 'glow', 'glare', 'halo'], dof: ['depth of field', 'dof', 'focus', 'blur', 'bokeh', 'aperture'],
  sharpness: ['sharpness', 'sharp', 'sharpen', 'detail', 'clarity', 'crisp'], vignette: ['vignette', 'corners'], grain: ['grain', 'noise', 'film'],
  time: ['time', 'time of day', 'hour', 'golden hour', 'dawn', 'night', 'day', 'sunset', 'sunrise'], camera: ['camera', 'view', 'viewport', 'lens', 'fov', 'focal', 'perspective', 'orthographic', 'ortho'],
  quality: ['quality', 'resolution', 'detail', 'samples', 'antialiasing', 'aa'], performance: ['performance', 'fps', 'speed', 'fast', 'slow', 'lag', 'frame rate', 'framerate', 'smooth'],
  material: ['material', 'materials', 'texture', 'textures', 'shader', 'surface', 'finish', 'pbr'], roughness: ['roughness', 'rough', 'glossy', 'gloss', 'shiny', 'matte', 'polished'], metalness: ['metalness', 'metallic', 'metal'],
  emission: ['emission', 'emissive', 'glow', 'self-illuminated', 'neon', 'luminous'], opacity: ['opacity', 'transparent', 'transparency', 'see-through', 'alpha', 'translucent'], color: ['color', 'colour', 'hue', 'tint', 'paint'],
  export: ['export', 'html', 'web', 'download', 'glb', 'fbx', 'obj', 'stl', 'package', 'mobile'], walk: ['walk', 'walkthrough', 'play', 'first person', 'fps mode', 'simulation'], floors: ['floor', 'floors', 'level', 'levels', 'storey', 'storeys', 'story', 'cut'],
  interior: ['interior', 'room', 'rooms', 'apartment', 'unit', 'units', 'door', 'doors', 'seat', 'seats'], selection: ['selection', 'selected', 'select', 'pick', 'picked'], meshlets: ['meshlet', 'meshlets', 'lod', 'nanite', 'clusters'],
  occlusion: ['occlusion', 'hidden', 'behind walls', 'culling', 'cull'], foliage: ['foliage', 'plants', 'trees', 'grass', 'vegetation'], decal: ['decal', 'decals', 'sticker', 'stickers'], parallax: ['parallax', 'room map', 'fake interior'],
  render: ['render', 'renders', 'photo', 'path tracing', 'path tracer', 'still', '4k', 'image', 'picture', 'screenshot', 'capture'], video: ['video', 'fly-through', 'flythrough', 'animation', 'movie', 'clip'],
  project: ['project', 'projects', 'scene', 'scenes', 'file', 'files'], undo: ['undo', 'back', 'revert'], help: ['help', 'manual', 'guide', 'how', 'tutorial', 'docs'],
};

// ------------------------------------------------------------------ question words
export const QUESTION_WORDS = new Set(['what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'can', 'could', 'will', 'would', 'should', 'shall', 'may', 'might', 'have', 'has', 'had', 'am']);

// ------------------------------------------------------------------ pronouns that point back to what was talked about
export const PRONOUNS = { it: 'one', its: 'one', itself: 'one', this: 'one', that: 'one', them: 'many', they: 'many', these: 'many', those: 'many', themselves: 'many', 'the same': 'same', same: 'same', 'that one': 'one', 'this one': 'one', 'the other': 'other', 'the others': 'others', others: 'others', 'the rest': 'others' };
export const ALL_WORDS = new Set(['all', 'every', 'each', 'everything', 'everyone', 'whole', 'entire', 'any']);
export const SELECTED_WORDS = new Set(['selected', 'selection', 'chosen', 'picked', 'highlighted', 'current', 'active']);
export const VISIBLE_WORDS = { visible: true, shown: true, hidden: false, invisible: false };

// keyboard rows for spelling: a typo by a neighbouring key costs less
export const KEYBOARD = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

// words a misspelling must never be changed into (too short or too common to guess)
export const NO_CORRECT = new Set(['a', 'an', 'i', 'x', 'y', 'z', 'm', 'cm', 'mm', 'k', 'ok', 'id', 'to', 'by', 'on', 'of', 'in', 'is', 'it', 'at', 'as', 'or', 'up', 'no', 'go', 'do', 'be', 'me', 'my', 'we', 'us']);
