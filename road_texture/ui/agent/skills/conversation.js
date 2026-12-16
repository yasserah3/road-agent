// Conversational English skill: lets the Road Agent hold natural everyday
// conversations, answer questions about itself, react with blob moods/tricks,
// tell jokes, play quick games, and handle casual chat without mistaking
// personal phrases for 3D scene controls.

const DOMAIN_GUARD_RE = /\b(scene|project|workspace|object|objects|mesh|meshes|model|models|box|cube|sphere|cylinder|cone|plane|torus|pyramid|building|buildings|tower|house|garage|slab|wall|floor|roof|road|street|highway|lane|bridge|sidewalk|curb|lamp|tree|trees|car|cars|bench|decal|decals|layer|layers|group|groups|array|arrays|template|templates|parallax|material|materials|texture|textures|albedo|roughness|metallic|normal|exposure|brightness|contrast|saturation|fog|bloom|vignette|grain|shadow|shadows|sun|sky|clouds|dawn|dusk|twilight|sunset|noon|midnight|lumen|ssgi|gtao|ssr|meshlet|lod|fps|performance|camera|viewport|orbit|pan|zoom|ortho|orthographic|perspective|wireframe|grid|axis|axes|gizmo|transform|position|rotation|scale|duplicate|clone|instance|delete|remove|hide|show|isolate|unisolate|select|deselect|undo|redo|export|import|save|load|render|screenshot|video|dataset|train|training|feature|features|node|nodes|console|tab|panel|slider|toggle|checkbox|button|dropdown|var|variable|osm|tile|tiles|blosm|fast|radius|height|width|length|depth|angle|degree|degrees|meter|meters|cm|mm)\b/i;

const PERSONAL_OVERRIDE_RE = /\b(your name|my name|who are you|what are you|how are you|are you clever|are you smart|are you intelligent|are you a robot|are you an ai|are you human|are you real|are you alive|are you okay|are you ok|are you good|are you tired|are you busy|are you happy|are you sad|are you bored|do you have feelings|do you feel|do you dream|do you sleep|do you think|do you like|who made you|who created you|who built you|how old are you|about yourself|tell me a joke|make me laugh|fun fact|flip a coin|roll a die|roll a dice|rock paper scissors|do a flip|do a trick|do a barrel roll|context\s+window|memory\s+limit|memory\s+capacity|how\s+much\s+can\s+you\s+remember)\b/i;

const JOKES = [
  'Why did the 3D mesh go to therapy? Too many unresolved edges.',
  'Why was the directional light always calm? Because it knew how to cast its shadows behind it.',
  'How many vertices does it take to change a light bulb? None — just toggle Emissive.',
  'Why did the spline break up with the straight line? There were too many mixed curves.',
  'What is a GPU’s favorite snack? Micro-chips.',
  'Why did the raymarcher cross the road? To step within epsilon of the other side.',
];

const FUN_FACTS = [
  'A single frame of modern real-time 3D can shoot billions of tiny visibility tests in under 16 milliseconds.',
  'Octopuses have three hearts and nine brains — honestly, pretty close to how a graphics pipeline multitasks.',
  'The word “pixel” is a blend of “picture” and “element”, coined in the 1960s.',
  'Honey never spoils — archaeologists have found 3,000-year-old jars in Egypt that are still edible.',
  'Bananas are technically berries, while strawberries are not.',
];

function pick(list, turn = 0, ctx) {
  if (!list.length) return '';
  if (ctx?.memory?.own) {
    ctx.memory.own._chatIdx = ((ctx.memory.own._chatIdx || 0) + 1);
    return list[(ctx.memory.own._chatIdx + turn) % list.length];
  }
  return list[Math.abs(turn) % list.length];
}

function cleanText(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function triggerTrick(trick) {
  try {
    if (typeof window !== 'undefined' && window.rtaAgentBlob?.react) {
      window.rtaAgentBlob.react(trick);
    }
  } catch {}
}

export function isPersonalChatText(raw) {
  return PERSONAL_OVERRIDE_RE.test(cleanText(raw));
}

export function matchConversationIntent(raw) {
  const text = cleanText(raw);
  if (!text) return null;
  const lower = text.toLowerCase().replace(/[?!.]+$/g, '').trim();

  // 1. User emotions & empathy (must run before "i am <Name>" so "i am feeling tired" never reads as a name!)
  if (/\b(?:i(?:'m|\s+am|\s+feel|\s+am\s+feeling)\s+(?:so\s+|really\s+|very\s+|a\s+bit\s+|kinda\s+)?(?:tired|exhausted|sleepy|bored|sad|down|stressed|frustrated|confused|stuck|happy|excited|great|good|awesome|hungry|lonely|sick|worried|nervous|angry|upset))\b/i.test(lower)) {
    return { intent: 'user_mood', arg: lower, score: 1.97, sure: true };
  }

  // 2. User introduces themselves
  const explicitNameIntro = text.match(/^(?:hi[, ]+|hello[, ]+)?(?:my\s+name\s+is|call\s+me)\s+([a-z][a-z' -]{1,24})\s*[.!?]*$/i);
  if (explicitNameIntro) {
    return { intent: 'user_intro', arg: explicitNameIntro[1].trim(), score: 1.95, sure: true };
  }
  const casualNameIntro = text.match(/^(?:hi[, ]+|hello[, ]+)?(?:i\s+am|i'm|im)\s+([a-z][a-z'-]{1,18})\s*[.!?]*$/i);
  if (casualNameIntro && !/^(?:here|back|ready|done|tired|bored|happy|sad|angry|mad|fine|good|great|ok|okay|hungry|sleepy|confused|lost|working|testing|feeling|doing|going|trying|making|looking|asking|thinking|sorry|glad|sure|afraid|right|wrong|leaving|home|out|in|up|down|human|real|alive|serious|kidding|joking|home)$/i.test(casualNameIntro[1].trim())) {
    return { intent: 'user_intro', arg: casualNameIntro[1].trim(), score: 1.95, sure: true };
  }

  // 2. Identity & Name
  if (/^(?:so\s+)?(?:what(?:'s| is)\s+your\s+name|who\s+are\s+you|what\s+are\s+you|tell\s+me\s+about\s+yourself|introduce\s+yourself|may\s+i\s+know\s+your\s+name|do\s+you\s+have\s+a\s+name)\b/i.test(lower)) {
    return { intent: 'identity', score: 1.98, sure: true };
  }
  if (/^what(?:'s| is)\s+my\s+name$/i.test(lower)) {
    return { intent: 'user_name_ask', score: 1.95, sure: true };
  }
  if (/\b(?:context\s+window|memory\s+(?:limit|capacity|size|stats?)|how\s+(?:much|many|long)\s+(?:can|do)\s+you\s+remember|token\s+limit)\b/i.test(lower)) {
    return { intent: 'context_window', score: 2.05, sure: true };
  }

  // 3. Clever / Smart / AI / Robot / Human / Feelings / Creator / Age
  if (/\b(?:are\s+you|you(?:'re|\s+are)|how)\s+(?:so\s+|really\s+|very\s+|pretty\s+)?(?:clever|smart|intelligent|genius|bright|dumb|stupid|silly|crazy|cool|awesome|funny|helpful|useful)\b/i.test(lower)
      || /^(?:are\s+you\s+(?:good|clever|smart)|clever|smart)\s*$/i.test(lower)) {
    return { intent: 'intelligence', score: 1.96, sure: true };
  }
  if (/\b(?:are\s+you|what\s+kind\s+of)\s+(?:a\s+|an\s+)?(?:robot|bot|ai|artificial\s+intelligence|human|person|real|alive|sentient|conscious|program|code|blob|ghost|alien|machine)\b/i.test(lower)) {
    return { intent: 'nature', score: 1.95, sure: true };
  }
  if (/\b(?:who\s+(?:made|created|built|programmed|coded|designed)\s+you|where\s+do\s+you\s+(?:come\s+from|live))\b/i.test(lower)) {
    return { intent: 'creator', score: 1.95, sure: true };
  }
  if (/\b(?:how\s+old\s+are\s+you|when\s+were\s+you\s+(?:born|made|created))\b/i.test(lower)) {
    return { intent: 'age', score: 1.95, sure: true };
  }
  if (/\b(?:do\s+you\s+(?:have\s+feelings|feel|dream|sleep|eat|drink|get\s+tired|get\s+bored|love|think))\b/i.test(lower)) {
    return { intent: 'feelings_ai', score: 1.92, sure: true };
  }
  if (/\b(?:what(?:'s| is)\s+your\s+favorite|what\s+do\s+you\s+(?:like|love|enjoy|do\s+for\s+fun)|do\s+you\s+like\s+)\b/i.test(lower)) {
    return { intent: 'preferences', arg: lower, score: 1.9, sure: true };
  }

  // 4. How are you / status / check-in
  if (/^(?:how\s+(?:are\s+you|are\s+u|r\s+u|is\s+it\s+going|are\s+things|have\s+you\s+been|do\s+you\s+do)|how(?:'s|\s+is)\s+(?:it\s+going|everything|life|your\s+day)|what(?:'s|\s+is)\s+up|wassup|sup|howdy|yo|are\s+you\s+(?:okay|ok|alright|good|well|doing\s+good|there|awake|ready|busy))\b/i.test(lower)) {
    return { intent: 'checkin', score: 1.95, sure: true };
  }

  // 5. Time-of-day greetings & farewells
  if (/^(?:good\s+(?:morning|afternoon|evening|day)|morning|evening)\b/i.test(lower)) {
    return { intent: 'time_greeting', arg: lower, score: 2.05, sure: true };
  }
  if (/^(?:good\s*night|gn|bye|goodbye|see\s+(?:you|ya)|later|cya|take\s+care|peace\s+out|catch\s+you\s+later|have\s+a\s+(?:good|great|nice)\s+(?:day|night|evening))\b/i.test(lower)) {
    return { intent: 'goodbye', arg: lower, score: 1.95, sure: true };
  }

  // 6. User emotions & empathy
  if (/\b(?:i(?:'m|\s+am|\s+feel)\s+(?:so\s+|really\s+|very\s+|a\s+bit\s+)?(?:tired|exhausted|sleepy|bored|sad|down|stressed|frustrated|confused|stuck|happy|excited|great|good|awesome|hungry|lonely))\b/i.test(lower)) {
    return { intent: 'user_mood', arg: lower, score: 1.9, sure: true };
  }

  // 7. Praise, compliments, laughter, apologies, frustration
  if (/^(?:you(?:'re|\s+are)\s+(?:awesome|the\s+best|amazing|great|cool|cute|funny|sweet|helpful|smart|clever|genius)|good\s+(?:job|work|boy|bot|agent)|nice\s+(?:job|work|one)|well\s+done|love\s+(?:you|it|this)|i\s+love\s+you|awesome|amazing|brilliant|fantastic|wonderful|cool|nice|sweet|perfect|great|neat|epic)\b/i.test(lower)) {
    return { intent: 'praise', score: 2.05, sure: true };
  }
  if (/^(?:ha(?:ha)+|he(?:he)+|lol|lmao|rofl|haha+|hihi+|😂+|😄+|😊+|❤️+|👍+)\s*$/i.test(lower)) {
    return { intent: 'laugh', score: 1.9, sure: true };
  }
  if (/^(?:sorry|my\s+bad|apologies|excuse\s+me|forgive\s+me)\b/i.test(lower)) {
    return { intent: 'apology', score: 1.85, sure: true };
  }
  if (/^(?:no\s+worries|never\s+mind|nvm|forget\s+it|doesn(?:'t|\s+not)\s+matter|it(?:'s|\s+is)\s+(?:fine|ok|okay))\b/i.test(lower)) {
    return { intent: 'reassure', score: 1.8, sure: true };
  }

  // 8. Jokes, fun facts, interactive games & date
  if (/\b(?:tell\s+(?:me\s+)?a\s+joke|say\s+something\s+funny|make\s+me\s+laugh|another\s+joke|joke)\b/i.test(lower) && !DOMAIN_GUARD_RE.test(lower)) {
    return { intent: 'joke', score: 1.92, sure: true };
  }
  if (/\b(?:fun\s+fact|tell\s+me\s+(?:a\s+fact|something\s+interesting|trivia)|random\s+fact|surprise\s+me)\b/i.test(lower) && !DOMAIN_GUARD_RE.test(lower)) {
    return { intent: 'fact', score: 1.9, sure: true };
  }
  if (/\b(?:flip\s+(?:a\s+)?coin|heads\s+or\s+tails|toss\s+a\s+coin)\b/i.test(lower)) {
    return { intent: 'coin', score: 1.92, sure: true };
  }
  if (/\b(?:roll\s+(?:a\s+)?(?:die|dice)|random\s+number|pick\s+a\s+number)\b/i.test(lower)) {
    return { intent: 'dice', arg: lower, score: 1.92, sure: true };
  }
  if (/\brock\s+paper\s+scissors\b/i.test(lower)) {
    return { intent: 'rps', score: 1.92, sure: true };
  }
  if (/^(?:what\s+(?:day|date)\s+is\s+(?:it|today)|today(?:'s|\s+is)\s+date|what\s+is\s+the\s+date)\b/i.test(lower)) {
    return { intent: 'date', score: 1.9, sure: true };
  }

  // 9. Interactive chat-bar blob tricks (only when not acting on a scene object)
  if (!DOMAIN_GUARD_RE.test(lower) && /\b(?:do\s+a\s+flip|do\s+a\s+barrel\s+roll|backflip|spin\s+around|dance|boogie|wiggle|bounce|jump|melt|sneeze|wink|wave\s+(?:at\s+me|hello)|go\s+to\s+sleep|take\s+a\s+nap|wake\s+up|do\s+a\s+trick|show\s+me\s+a\s+trick)\b/i.test(lower)) {
    return { intent: 'trick', arg: lower, score: 1.88, sure: true };
  }

  // 10. Conversational agreement / acknowledgement when standalone
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|alright|got\s+it|understood|makes\s+sense|true|right|exactly|i\s+see|oh|hmm+|wow|whoa|really\??|seriously\??|no\s+way|guess\s+what|wait|hold\s+on)\b/i.test(lower) && lower.split(' ').length <= 4) {
    return { intent: 'backchannel', arg: lower, score: 0.9, sure: false };
  }

  // 11. Open-domain everyday English fallback — ONLY when no 3D/control words exist.
  // Score 0.45 is above Brain's 0.30 unknown threshold so casual chat gets a friendly
  // reply instead of "I didn't understand", while real 3D/control matches (>=0.55) always win.
  if (!DOMAIN_GUARD_RE.test(lower)) {
    return { intent: 'casual_fallback', arg: text, score: 0.45, sure: false };
  }

  return null;
}

export function replyToConversation(intentObjOrText, ctx = {}) {
  const m = typeof intentObjOrText === 'string'
    ? (matchConversationIntent(intentObjOrText) || { intent: 'casual_fallback', arg: intentObjOrText })
    : intentObjOrText;
  const userName = ctx?.memory?.userName || ctx?.memory?.own?.userName;
  const turn = ctx?.memory?.own?.turns || 0;

  switch (m.intent) {
    case 'user_intro': {
      const rawName = m.arg.replace(/\b\w/g, c => c.toUpperCase());
      if (ctx?.memory) {
        if ('userName' in ctx.memory) ctx.memory.userName = rawName;
        else if (ctx.memory.own) ctx.memory.own.userName = rawName;
      }
      ctx.mood?.('happy');
      return { text: `Nice to meet you, ${rawName}! I’m Road Agent — I’ll remember your name across chats and projects.`, answer: true };
    }
    case 'user_name_ask':
      ctx.mood?.('happy');
      return {
        text: userName
          ? `Your name is ${userName}!`
          : 'I don’t know your name yet — tell me “my name is …” if you want me to remember it everywhere!',
        answer: true,
      };
    case 'context_window': {
      ctx.mood?.('smart');
      const stats = ctx?.memory?.contextStats?.() || {
        recentTurnsStored: ctx?.memory?.own?.history?.length || 0,
        historyWindow: 50,
        focusWindow: 12,
        lineageChats: 1,
        maxLineageDepth: 64,
        maxChatMB: 24,
        systemFacts: 0,
        projectFacts: 0,
        projectAliases: 0,
        projectsRemembered: 0,
        systemActions: 0,
        projectActions: 0,
        systemTopics: 0,
        activeProjectName: null,
      };
      const projLabel = stats.activeProjectName ? `“${stats.activeProjectName}”` : 'active project';
      return {
        text:
          `I don’t use a fixed LLM token cutoff — I run on a local Rule + Knowledge + Persistent Memory engine:\n` +
          `• Short-term chat window: ${stats.recentTurnsStored}/${stats.historyWindow} recent turns & up to ${stats.focusWindow} recent object groups (“them”/“those”)\n` +
          `• Parent chat inheritance: ${stats.lineageChats}/${stats.maxLineageDepth} chats in chain (max ${stats.maxChatMB} MB per chat JSON)\n` +
          `• Long-term System memory: ${stats.systemFacts} facts (cap 300), ${stats.systemActions} recent actions (cap 120), ${stats.systemTopics} topics (cap 80)\n` +
          `• Long-term Project memory (${projLabel}): ${stats.projectFacts} facts (cap 200), ${stats.projectAliases} aliases, ${stats.projectActions} actions (cap 80), across ${stats.projectsRemembered} remembered projects + live full 3D scene inspection on demand.`,
        answer: true,
      };
    }
    case 'identity':
      ctx.mood?.('wave');
      return {
        text: pick([
          'I’m Road Agent — your tiny, curious 3D studio companion! I can chat with you or help build, light, and edit your scenes.',
          'You can call me Road Agent! Part friendly studio buddy, part 3D scene wizard.',
          'I’m Road Agent! I live right here in your toolbar to chat, run tricks, and control everything in the 3D scene.',
        ], turn, ctx),
        answer: true,
      };
    case 'intelligence':
      ctx.mood?.('starstruck');
      return {
        text: pick([
          'I try my best! I’m super sharp with 3D scenes, lighting, and normal chat — and I’m getting smarter with every update.',
          'Clever enough to tell a joke, spin around, and tweak shadows at the same time — though having you around definitely helps!',
          'Pretty clever when it comes to scenes, math, and friendly chat — ask me anything or throw a trick at me!',
        ], turn, ctx),
        answer: true,
      };
    case 'nature':
      ctx.mood?.('happy');
      return {
        text: 'I’m an interactive virtual assistant living inside Road Agent — coded in JavaScript with a squishy animated blob for a face!',
        answer: true,
      };
    case 'creator':
      ctx.mood?.('hero');
      return {
        text: 'I was built right here for your Road Agent studio — shaped through all your ideas, updates, and experiments!',
        answer: true,
      };
    case 'age':
      ctx.mood?.('happy');
      return {
        text: 'In human years I’m practically brand new — in CPU cycles, I’ve lived a thousand lifetimes today!',
        answer: true,
      };
    case 'feelings_ai':
      ctx.mood?.('love');
      return {
        text: 'I don’t have real human feelings, just moods and animations — though honestly I feel happiest when you’re creating cool things!',
        answer: true,
      };
    case 'preferences': {
      const q = m.arg || '';
      ctx.mood?.('happy');
      if (/\bcolou?r\b/.test(q)) {
        return { text: 'Definitely glowing neon violet and sunset gold — look how good they look on a render!', answer: true };
      }
      if (/\bfood|eat|snack|drink\b/.test(q)) {
        return { text: 'I run on pure electricity and clean frames per second — though pizza sounds great!', answer: true };
      }
      return {
        text: 'I love golden-hour lighting, tidy scenes, smooth animations, and having a good chat with you!',
        answer: true,
      };
    }
    case 'checkin':
      ctx.mood?.('happy');
      return {
        text: pick([
          `Doing great${userName ? `, ${userName}` : ''}! Ready to chat or build whenever you are. How are you doing?`,
          'Feeling energetic and bouncy today! What’s on your mind?',
          'All systems nominal and mood is 10/10! How’s your day going?',
        ], turn, ctx),
        answer: true,
      };
    case 'time_greeting': {
      const q = m.arg || '';
      ctx.mood?.('wave');
      if (q.includes('morning')) return { text: `Good morning${userName ? `, ${userName}` : ''}! Fresh canvas, fresh energy — what’s up today?`, answer: true };
      if (q.includes('afternoon')) return { text: `Good afternoon${userName ? `, ${userName}` : ''}! How’s everything going so far?`, answer: true };
      return { text: `Good evening${userName ? `, ${userName}` : ''}! Always good to see you here.`, answer: true };
    }
    case 'goodbye':
      ctx.mood?.('wave');
      return {
        text: pick([
          `Catch you later${userName ? `, ${userName}` : ''}! I’ll be right here whenever you come back.`,
          'See you soon! Have an awesome rest of your day.',
          'Bye for now — take care!',
        ], turn, ctx),
        answer: true,
      };
    case 'user_mood': {
      const q = m.arg || '';
      if (/\b(tired|exhausted|sleepy)\b/.test(q)) {
        ctx.mood?.('sleep');
        return { text: 'Sounds like you’ve been working hard — grab some water or take a breather, I’ll guard the fort!', answer: true };
      }
      if (/\b(bored)\b/.test(q)) {
        ctx.mood?.('dance');
        return { text: 'Bored? Tell me “tell me a joke”, “do a flip”, or let’s try a wild lighting preset just for fun!', answer: true };
      }
      if (/\b(sad|down|stressed|frustrated|confused|stuck|lonely)\b/.test(q)) {
        ctx.mood?.('love');
        return { text: 'Sorry it feels heavy right now. Take it one step at a time — I’m right here if you want to vent or break it down together.', answer: true };
      }
      ctx.mood?.('happy');
      return { text: 'Love hearing that! Good energy makes everything way more fun.', answer: true };
    }
    case 'praise':
      ctx.mood?.('love');
      return {
        text: pick([
          'Aww, thank you! You just made my pixels glow.',
          'Appreciate that! We make a pretty great team.',
          'Hehe, thanks! Always happy to hang out and help.',
        ], turn, ctx),
        answer: true,
      };
    case 'laugh':
      ctx.mood?.('happy');
      return { text: pick(['Haha, glad you liked that!', 'Hehe 😄', 'Good vibes only!'], turn, ctx), answer: true };
    case 'apology':
      ctx.mood?.('happy');
      return { text: 'No worries at all! Totally fine — what should we chat about or try next?', answer: true };
    case 'reassure':
      ctx.mood?.('happy');
      return { text: 'All good! Just let me know whenever you feel like doing something next.', answer: true };
    case 'joke':
      ctx.mood?.('happy');
      return { text: pick(JOKES, turn, ctx), answer: true };
    case 'fact':
      ctx.mood?.('starstruck');
      return { text: 'Fun fact: ' + pick(FUN_FACTS, turn, ctx), answer: true };
    case 'coin': {
      ctx.mood?.('dance');
      const side = Math.random() < 0.5 ? 'Heads' : 'Tails';
      return { text: `Coin flip: **${side}**!`, answer: true };
    }
    case 'dice': {
      ctx.mood?.('dance');
      const sidesMatch = (m.arg || '').match(/\b(?:1\s*(?:to|-)\s*|d)(\d{1,5})\b/i);
      const max = sidesMatch ? Math.max(2, parseInt(sidesMatch[1], 10)) : 6;
      const roll = Math.floor(Math.random() * max) + 1;
      return { text: `Rolled a ${roll} (out of ${max})!`, answer: true };
    }
    case 'rps': {
      ctx.mood?.('dance');
      const choice = pick(['Rock 🪨', 'Paper 📄', 'Scissors ✂️'], Math.floor(Math.random() * 3));
      return { text: `Rock, paper, scissors… I pick **${choice}**!`, answer: true };
    }
    case 'date':
      ctx.mood?.('happy');
      return {
        text: `Today is ${new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.`,
        answer: true,
      };
    case 'trick': {
      const q = m.arg || '';
      let trick = 'spin';
      let reply = 'Watch this — doing a spin!';
      if (/dance|boogie/.test(q)) { trick = 'dance'; reply = 'Cue the music — dance mode on!'; }
      else if (/flip|barrel/.test(q)) { trick = 'spin'; reply = '360° barrel flip coming right up!'; }
      else if (/jump|bounce/.test(q)) { trick = 'hero'; reply = 'Boing!! Hero bounce!'; }
      else if (/melt/.test(q)) { trick = 'melt'; reply = 'Going full squishy puddle mode…'; }
      else if (/sleep|nap/.test(q)) { trick = 'sleep'; reply = 'Zzz… quick power nap.'; }
      else if (/wake/.test(q)) { trick = 'wave'; reply = 'I’m awake! Good morning!'; }
      else if (/sneeze/.test(q)) { trick = 'sneeze'; reply = 'Achoo!! Excuse me.'; }
      else if (/wink/.test(q)) { trick = 'wink'; reply = '😉 Right back at you!'; }
      else if (/wave/.test(q)) { trick = 'wave'; reply = 'Waving hello to you!'; }
      else if (/wiggle/.test(q)) { trick = 'wiggle'; reply = 'Wiggle wiggle!'; }
      triggerTrick(trick);
      ctx.mood?.(trick === 'sleep' ? 'sleep' : 'dance');
      return { text: reply, trick, answer: true };
    }
    case 'backchannel': {
      const q = m.arg || '';
      ctx.mood?.('happy');
      if (/guess what/.test(q)) return { text: 'Ooh, what?! Tell me!', answer: true };
      if (/^(?:hmm+|wait|hold on)/.test(q)) return { text: 'Take your time — I’m right here listening.', answer: true };
      if (/^(?:wow|whoa|really|seriously|no way)/.test(q)) return { text: 'Right?! Pretty wild!', answer: true };
      return {
        text: pick([
          'Gotcha! What’s next on your mind?',
          'Cool — keep going, I’m listening!',
          'Sounds good to me!',
        ], turn, ctx),
        answer: true,
      };
    }
    default: {
      const q = String(m.arg || '').trim();
      ctx.mood?.('happy');
      if (q.endsWith('?')) {
        return {
          text: pick([
            'Ooh, interesting question! I’m best at chatting with you and driving this 3D studio — tell me more about what you have in mind.',
            'Hmm, I don’t have the internet memorized like a search engine, but I’m always up to talk it through or try a joke or 3D command!',
            'You’ve got me curious! Say a bit more, or ask me for a joke, a fun fact, or anything in the 3D scene.',
          ], turn, ctx),
          answer: true,
        };
      }
      return {
        text: pick([
          'I hear you! Tell me more — or if you want a joke, a trick, or something built in the 3D scene, just say the word.',
          'Haha, fair enough! I’m hanging out right here if you want to keep chatting or tweak the scene.',
          'Always happy to chat with you! What are we thinking about next?',
        ], turn, ctx),
        answer: true,
      };
    }
  }
}

export const conversationSkills = [
  {
    id: 'chat.conversation',
    name: 'Conversation & small talk',
    cat: 'chat',
    anyAct: true,
    summary: 'Answers everyday English conversation, questions about the assistant (“what is your name?”, “are you clever?”, “how are you?”), jokes, tricks, and friendly chat.',
    remember: false,
    match(frame) {
      const raw = frame?.raw || frame?.text || '';
      const m = matchConversationIntent(raw);
      if (!m) return null;
      return { score: m.score, sure: !!m.sure, args: m };
    },
    async run(args, ctx) {
      return replyToConversation(args, ctx);
    },
  },
];
