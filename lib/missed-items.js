'use strict';

// Commonly left-off items, by trade.
// To add a trade, append an object to TRADES:
//   id, label (fits "This looks like {label}."), detect(text) => boolean,
//   context(text) => { scope: 'full'|'repair', style, ... },
//   items: { id, name, phrases or present(), why or whyFor(ctx), when, applies(ctx), onRepair, shared }

function normalizeText(text) {
  return ` ${String(text || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function hasPhrase(text, phrase) {
  const padded = normalizeText(text);
  const body = normalizeText(phrase).trim();
  if (!body) return false;
  const pattern = body.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`\\s${pattern}s?(?=\\s)`).test(padded);
}

function hasAny(text, phrases) {
  return phrases.some((phrase) => hasPhrase(text, phrase));
}

function permitItem() {
  return {
    id: 'permit',
    name: 'Permit',
    shared: true,
    phrases: ['permit', 'permitting', 'permitted'],
    why: 'This kind of work usually needs a building permit. The fee and the paperwork are easy to leave out of the price, or to leave on the homeowner without saying so.',
  };
}

function demoHaulItem() {
  return {
    id: 'demo_haul',
    name: 'Haul-off and dumpster',
    shared: true,
    phrases: ['dumpster', 'disposal', 'haul off', 'hauloff', 'debris', 'debris removal'],
    why: 'Haul-off and the dumpster are often a separate bill from the demo. A demo line by itself does not mean the debris is in the price.',
  };
}

const BARE_LINE_FILLER = new Set([
  'new', 'install', 'the', 'a', 'an', 'and', 'of', 'for', 'with', 'to',
]);

function lineIsJustTerm(line, term) {
  if (hasAny(line, [
    'work boot', 'boot cover', 'bottle jack', 'floor jack', 'jack stand',
    'scaffold', 'starter home', 'jump starter', 'hi lift',
  ])) return false;
  const words = normalizeText(line).trim().split(/\s+/).filter((word) => (
    word && !BARE_LINE_FILLER.has(word) && !/^\d+$/.test(word)
  ));
  if (words.length !== 1) return false;
  return words[0] === term || words[0] === `${term}s`;
}

function presentWithBareLine(text, phrases, term) {
  if (hasAny(text, phrases)) return true;
  return String(text || '').split(/\r?\n/).some((line) => lineIsJustTerm(line, term));
}

function roofStyle(text) {
  const shingle = hasAny(text, ['shingle', 'asphalt', 'composition', '3 tab', 'three tab', 'architectural shingle', 'laminate shingle']);
  const metal = hasAny(text, ['standing seam', 'metal roof', 'metal panel']);
  const tile = hasAny(text, ['concrete tile', 'clay tile', 'tile roof', 'roof tile']);
  const flat = hasAny(text, ['flat roof', 'low slope', 'tpo', 'epdm', 'modified bitumen', 'rolled roofing', 'pvc roof']);
  if (flat && !shingle && !metal && !tile) return 'flat';
  if (metal && !shingle && !tile) return 'metal';
  if (tile && !shingle) return 'tile';
  return 'shingle';
}

function hasFullRoofScope(text) {
  if (hasAny(text, ['roof replacement', 'new roof', 'reroof', 're roof', 'entire roof', 'whole roof'])) return true;
  const repair = /\b(repairs?|patches?|patching|leaks?|leaking|service call)\b/i.test(text);
  if (repair) return false;
  if (/\b\d+\s*(sq|squares)\b/i.test(text)) return true;
  return hasAny(text, ['tear off', 'tearoff', 'shingle', 'standing seam', 'metal roof', 'tpo', 'epdm', 'modified bitumen', 'tile roof', 'roof tile']);
}

function detectRoofing(text) {
  let score = 0;
  const weighted = [
    ['roof replacement', 4],
    ['new roof', 4],
    ['reroof', 4],
    ['re roof', 4],
    ['standing seam', 4],
    ['metal roof', 4],
    ['shingle', 3],
    ['underlayment', 3],
    ['drip edge', 3],
    ['ridge cap', 3],
    ['pipe boot', 3],
    ['pipe jack', 3],
    ['ice and water', 3],
    ['tear off', 3],
    ['tearoff', 3],
    ['tpo', 3],
    ['epdm', 3],
    ['modified bitumen', 3],
    ['roofing', 2],
  ];
  weighted.forEach(([phrase, points]) => {
    if (hasPhrase(text, phrase)) score += points;
  });
  if (/\b\d+\s*(sq|squares)\b/i.test(text)) score += 3;
  if (/\broof\b/i.test(text)) score += 1;
  return score >= 3;
}

function roofContext(text) {
  return {
    text,
    scope: hasFullRoofScope(text) ? 'full' : 'repair',
    style: roofStyle(text),
  };
}

function ventsPresent(text) {
  const stripped = normalizeText(text)
    .replace(/\bvent boots?\b/g, ' ')
    .replace(/\bpipe vents?\b/g, ' ')
    .replace(/\bplumbing vents?\b/g, ' ')
    .replace(/\bvent pipes?\b/g, ' ');
  const padded = ` ${stripped.replace(/\s+/g, ' ').trim()} `;
  if (hasAny(padded, [
    'ridge vent', 'box vent', 'turtle vent', 'roof vent', 'attic vent', 'static vent',
    'soffit vent', 'power vent', 'whirlybird', 'turbine vent', 'ventilation',
  ])) return true;
  return /\svents(?=\s)/.test(padded);
}

const DECKING_WORDS = ['decking', 'redeck', 're deck', 'roof sheathing', 'roof deck', 'plywood', 'osb', 'sheathing', 'bad wood'];

function deckingCoverage(text) {
  let covered = false;
  let allowanceGap = false;
  String(text || '').split(/\r?\n/).forEach((line) => {
    if (!hasAny(line, DECKING_WORDS)) return;
    const allowance = /\ballowance\b/i.test(line);
    const rateOrCount = /per\s*sheet|\/\s*sheet|\bper\s+(?:sq|square)\b|\b\d+\s*sheets?\b/i.test(line);
    if (allowance && !rateOrCount) allowanceGap = true;
    else covered = true;
  });
  if (covered) return 'covered';
  if (allowanceGap) return 'soft';
  return 'missing';
}

function tearoffApplies(ctx) {
  if (/\bnew construction\b/i.test(ctx.text) && !hasAny(ctx.text, ['tear off', 'tearoff', 'remove existing', 'strip'])) return false;
  if (/\baddition\b/i.test(ctx.text) && !hasAny(ctx.text, ['reroof', 're roof', 'roof replacement', 'old roof', 'existing roof', 'tear off', 'tearoff', 'remove existing'])) {
    return false;
  }
  return true;
}

const ROOFING_ITEMS = [
  {
    id: 'starter_strip',
    name: 'Starter strip',
    when: 'shingle',
    present: (text) => presentWithBareLine(text, [
      'starter strip', 'starter course', 'starter row', 'starter shingle', 'eave starter', 'bird stop', 'eave closure',
    ], 'starter'),
    whyFor(ctx) {
      if (ctx.style === 'tile') {
        return 'On a tile roof the eave closure, or bird stop, keeps the first course seated. Wind and water get under the tile when it is left off.';
      }
      return 'Starter strip is the first row at the eaves. Wind gets under the shingles when that row is left off.';
    },
  },
  {
    id: 'ridge_cap',
    name: 'Ridge cap',
    when: 'pitched',
    phrases: ['ridge cap', 'hip and ridge', 'hip ridge', 'hip cap', 'ridge shingle', 'cap shingle'],
    why: 'Ridge cap covers the peak and the hips. Field shingles do not do that job, and wind takes the peak off first.',
  },
  {
    id: 'pipe_boots',
    name: 'Pipe boots',
    present: (text) => presentWithBareLine(text, [
      'pipe boot', 'pipe jack', 'lead jack', 'lead boot', 'vent boot', 'roof boot',
      'neoprene boot', 'plumbing boot', 'jack flashing', 'pipe flashing',
    ], 'boot') || presentWithBareLine(text, [], 'jack'),
    why: 'Pipe boots are the flashing on the plumbing vents. A cracked or missing boot leaks even when the shingles are new.',
  },
  {
    id: 'drip_edge',
    name: 'Drip edge',
    when: 'pitched',
    phrases: ['drip edge', 'dripedge', 'eave metal'],
    why: 'Drip edge is the metal at the eaves and rakes that kicks water off the wood. Without it the fascia and the deck edge stay wet.',
  },
  {
    id: 'ice_and_water',
    name: 'Ice and water shield',
    when: 'pitched',
    phrases: ['ice and water', 'ice shield', 'ice barrier', 'peel and stick', 'peel stick', 'self adhered', 'self adhering', 'leak barrier'],
    why: 'Ice and water shield is the sticky membrane at the eaves, in the valleys, and around pipes and walls. Those are the first places a roof leaks.',
  },
  {
    id: 'underlayment',
    name: 'Underlayment',
    phrases: [
      'underlayment', 'felt', 'tar paper', 'synthetic felt', 'roofing paper',
      '15 pound', '30 pound', '15 lb', '30 lb', 'tpo', 'epdm', 'modified bitumen', 'roof membrane',
    ],
    whyFor(ctx) {
      if (ctx.style === 'flat') {
        return 'On a flat roof the membrane is the roof. The bid should name the system, and say whether the old roof comes off or stays.';
      }
      return 'Underlayment is the felt or synthetic sheet under the shingles. On a tear-off it should be its own line, not assumed inside the shingle price.';
    },
  },
  {
    id: 'step_flashing',
    name: 'Step and counter flashing',
    phrases: [
      'step flashing', 'counter flashing', 'counterflashing', 'headwall', 'sidewall flashing',
      'wall flashing', 'kickout', 'kick out', 'chimney flashing', 'apron flashing',
    ],
    why: 'Step and counter flashing are the metal where the roof runs into a wall or a chimney. Old flashing reused under new shingles is a common leak later.',
  },
  {
    id: 'vents',
    name: 'Vents',
    when: 'pitched',
    present: ventsPresent,
    why: 'Ridge vents or box vents let the attic breathe. The bid should say whether they are being replaced or the old ones are going back on.',
  },
  {
    id: 'decking',
    name: 'Decking replacement',
    coverage: deckingCoverage,
    why: 'The wood under the shingles is not known until the tear-off. A per-sheet price for bad decking keeps that from turning into a surprise change order.',
  },
  {
    id: 'tearoff_disposal',
    name: 'Tear-off and disposal',
    applies: tearoffApplies,
    phrases: ['tear off', 'tearoff', 'remove existing', 'strip existing', 'strip the roof', 'dumpster', 'disposal', 'haul off', 'hauloff', 'debris', 'dispose'],
    why: 'Check whether the old roof comes off and whether a dumpster or haul-off is in the price. A shingle price alone leaves both for later.',
  },
  permitItem(),
  {
    id: 'cleanup',
    name: 'Cleanup',
    phrases: ['cleanup', 'clean up', 'broom clean', 'magnet sweep', 'magnetic', 'nail sweep', 'jobsite clean', 'site clean', 'final clean'],
    why: 'Nails in the yard and the driveway are part of the job. A magnet sweep and cleanup are easy to leave out of the price.',
  },
];

function detectKitchen(text) {
  if (hasAny(text, ['kitchen remodel', 'remodel the kitchen', 'kitchen renovation', 'gut the kitchen', 'gut kitchen'])) return true;
  const kitchen = /\bkitchen\b/i.test(text);
  const cabinets = /\bcabinets?\b/i.test(text);
  const counters = hasAny(text, ['countertop', 'counter top']);
  if (kitchen && (cabinets || counters || /\b(remodel|renovat|gut)\b/i.test(text))) return true;
  if (cabinets && counters && !/\bvanity\b/i.test(text)) return true;
  return false;
}

function kitchenContext(text) {
  const remodel = /\b(remodel|renovat|gut|cabinets?|countertops?|counter tops?)\b/i.test(text);
  return { text, scope: remodel ? 'full' : 'repair', style: 'kitchen' };
}

function rangeHoodApplies(ctx) {
  return /\b(ranges?|cooktops?|stoves?|hoods?|appliances?)\b/i.test(ctx.text);
}

function bareRoughIn(text) {
  const stripped = normalizeText(text)
    .replace(/\belectrical rough ins?\b/g, ' ')
    .replace(/\bplumbing rough ins?\b/g, ' ');
  return hasPhrase(` ${stripped.replace(/\s+/g, ' ').trim()} `, 'rough in')
    || hasPhrase(` ${stripped.replace(/\s+/g, ' ').trim()} `, 'roughin');
}

function electricalPresent(text) {
  if (hasAny(text, ['electrical', 'electrician', 'rewire', 're wire', 'circuit'])) return true;
  return bareRoughIn(text);
}

function plumbingPresent(text) {
  if (hasAny(text, ['plumbing', 'plumber', 'water line', 'drain line', 'supply line', 'gas line'])) return true;
  return bareRoughIn(text);
}

const KITCHEN_ITEMS = [
  {
    id: 'electrical_rough',
    name: 'Electrical rough-in',
    present: electricalPresent,
    why: 'A kitchen usually needs new circuits for the appliances. Electrical rough-in is often a separate electrician, and the bid should say which it is.',
  },
  {
    id: 'plumbing_rough',
    name: 'Plumbing rough-in',
    present: plumbingPresent,
    why: 'Moving a sink or adding a dishwasher means new supply and drain lines. Plumbing rough-in is easy to assume and then bill later.',
  },
  permitItem(),
  {
    id: 'appliance_hookup',
    name: 'Appliance hookup',
    phrases: ['hookup', 'hook up', 'appliance install', 'install appliances', 'set appliances', 'connect appliances', 'appliance connection'],
    why: 'Setting the range, dishwasher, and fridge and hooking them up is separate from buying them. Delivery alone is not the hookup.',
  },
  {
    id: 'backsplash',
    name: 'Backsplash',
    phrases: ['backsplash', 'back splash'],
    why: 'The wall between the counter and the uppers is often a separate tile bill. Cabinet and counter prices do not include it unless the bid says so.',
  },
  demoHaulItem(),
  {
    id: 'patch_paint',
    name: 'Patch and paint',
    phrases: ['paint', 'painting', 'painted', 'prime', 'repaint', 'skim coat', 'patch and paint'],
    why: 'After the cabinets and drywall, someone has to patch the walls and paint. That is often left for the homeowner unless it is written down.',
  },
  {
    id: 'range_hood',
    name: 'Range hood',
    applies: rangeHoodApplies,
    phrases: ['range hood', 'vent hood', 'hood vent', 'exhaust hood', 'microwave hood', 'hood duct', 'duct the hood'],
    why: 'The range hood has to be ducted outside. The appliance price often does not include the hood or the duct.',
  },
];

function detectBathroom(text) {
  if (hasAny(text, ['bathroom remodel', 'bath remodel', 'remodel the bathroom', 'remodel the bath'])) return true;
  if (/\bgut\b/i.test(text) && /\b(bathrooms?|baths?)\b/i.test(text)) return true;
  const room = /\b(bathrooms?|baths?)\b/i.test(text);
  const fixture = /\b(showers?|tubs?|bathtubs?|vanity|toilet)\b/i.test(text);
  if (room && fixture) return true;
  if (/\b(showers?|tubs?)\b/i.test(text) && hasAny(text, ['tile', 'kerdi', 'schluter', 'waterproof']) && !/\bkitchen\b/i.test(text)) {
    return true;
  }
  return false;
}

function bathContext(text) {
  const withoutValve = text.replace(/\bshower valves?\b/gi, ' ');
  const showerWord = /\bshower\b/i.test(withoutValve);
  const tub = /\b(tubs?|bathtubs?)\b/i.test(text);
  const tile = /\btile\b/i.test(text);
  const showerPan = /\b(walk[- ]?in shower|tiled shower|shower pan|shower base|shower stall|custom shower)\b/i.test(withoutValve)
    || (showerWord && !tub);
  return {
    text,
    scope: 'full',
    style: 'bath',
    shower: showerWord || showerPan,
    tub,
    tile,
    showerPan,
    wet: tub || showerWord || showerPan || tile,
  };
}

function fanPresent(text) {
  const stripped = normalizeText(text).replace(/\bceiling fans?\b/g, ' ');
  const padded = ` ${stripped.replace(/\s+/g, ' ').trim()} `;
  return hasAny(padded, ['exhaust fan', 'bath fan', 'bathroom fan', 'vent fan', 'ventilation fan', 'fan']);
}

function valvePresent(text) {
  if (hasAny(text, ['shower valve', 'mixing valve', 'tub valve', 'pressure balance', 'valve and trim', 'shower cartridge'])) {
    return true;
  }
  let stripped = normalizeText(text);
  ['shutoff valve', 'shut off valve', 'stop valve', 'supply valve', 'angle valve', 'ball valve', 'gate valve', 'check valve'].forEach((phrase) => {
    const body = normalizeText(phrase).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    stripped = stripped.replace(new RegExp(`\\s${body}s?(?=\\s)`, 'g'), ' ');
  });
  return hasPhrase(` ${stripped.replace(/\s+/g, ' ').trim()} `, 'valve');
}

const BATHROOM_ITEMS = [
  {
    id: 'waterproofing',
    name: 'Waterproofing',
    when: 'wet',
    phrases: [
      'waterproofing', 'water proofing', 'waterproof', 'water proof', 'kerdi', 'schluter', 'redgard', 'red gard',
      'aqua defense', 'aquadefense', 'vapor barrier', 'pan liner', 'shower liner', 'hot mop', 'shower membrane',
    ],
    why: 'Shower and tub walls have to be waterproofed behind the tile. Cement board by itself is not waterproof, and a leak shows up in the ceiling below.',
  },
  {
    id: 'exhaust_fan',
    name: 'Exhaust fan',
    present: fanPresent,
    why: 'A bath needs a fan ducted to the outside. The fan and the duct are easy to leave off a tile and vanity price.',
  },
  {
    id: 'shower_valve',
    name: 'Shower valve',
    when: 'wet',
    present: valvePresent,
    why: 'The shower or tub valve is buried in the wall. Reusing the old valve is a common leak later, so the bid should say whether a new valve is included.',
  },
  {
    id: 'tile_backer',
    name: 'Tile backer',
    when: 'wet',
    phrases: [
      'backer board', 'cement board', 'hardiebacker', 'hardie backer', 'hardy backer',
      'durock', 'denshield', 'dens shield', 'tile backer', 'wonderboard', 'cbu', 'backer',
    ],
    why: 'Tile on a shower or tub needs cement backer board, not paper drywall. Drywall behind tile falls apart when it gets wet.',
  },
  {
    id: 'shower_pan',
    name: 'Shower pan',
    when: 'showerPan',
    phrases: ['shower pan', 'shower base', 'shower receptor', 'acrylic base', 'fiberglass pan', 'pan liner', 'receptor'],
    why: 'A tiled shower needs a pan or a prefab base. The tile price does not include it.',
  },
  permitItem(),
  demoHaulItem(),
];

function detectFraming(text) {
  const roomAddition = /\b((room|home|house|garage)\s+addition|addition\s+to\s+the\s+(house|home))\b/i.test(text);
  const structuralAddition = /\baddition\b/i.test(text) && /\b(fram|studs?|joists?|foundations?|footings?|slabs?)\b/i.test(text);
  const framingWord = /\b(framing|rough framing|wall framing|roof framing|floor framing)\b/i.test(text);
  const members = /\b(studs?|joists?|headers?|rafters?|trusses?)\b/i.test(text);
  const kitchenOrBath = /\b(kitchen|bathrooms?|baths?)\b/i.test(text);
  if (kitchenOrBath && !/\baddition\b/i.test(text)) return framingWord && members;
  if (roomAddition || structuralAddition) return true;
  return framingWord;
}

function framingContext(text) {
  return { text, scope: 'full', style: 'framing' };
}

const FRAMING_ITEMS = [
  {
    id: 'hold_downs',
    name: 'Hold-downs and hardware',
    phrases: [
      'hold down', 'holddown', 'hurricane tie', 'hurricane strap', 'anchor bolt',
      'joist hanger', 'post base', 'framing hardware', 'structural hardware', 'tension tie', 'strap tie', 'simpson',
    ],
    why: 'Hold-downs, straps, and anchor bolts are what keep an addition on the foundation in wind. Framing labor often prices nails and not the hardware.',
  },
  {
    id: 'sheathing',
    name: 'Sheathing',
    phrases: ['sheathing', 'sheeting', 'osb', 'plywood', 'zip system'],
    why: 'Wall and roof sheathing is easy to leave out of a framing labor price. The bid should say whether the shell is included or is boards and studs only.',
  },
  {
    id: 'engineering',
    name: 'Engineering',
    phrases: ['engineer', 'engineering', 'stamped plan', 'stamped drawing', 'stamped letter', 'sealed plan', 'structural plan', 'structural drawing'],
    why: 'An addition or a structural wall usually needs engineered plans or a stamped letter. That fee is often on the homeowner unless the bid says otherwise.',
  },
  {
    id: 'inspections',
    name: 'Inspections',
    phrases: ['inspection', 'inspector'],
    why: 'Framing has to be inspected before it is covered. Someone has to schedule that, and the bid should say who.',
  },
  permitItem(),
];

const TRADES = [
  {
    id: 'roofing',
    label: 'a roofing bid',
    detect: detectRoofing,
    context: roofContext,
    items: ROOFING_ITEMS,
  },
  {
    id: 'kitchen',
    label: 'a kitchen remodel',
    detect: detectKitchen,
    context: kitchenContext,
    items: KITCHEN_ITEMS,
  },
  {
    id: 'bathroom',
    label: 'a bathroom remodel',
    detect: detectBathroom,
    context: bathContext,
    items: BATHROOM_ITEMS,
  },
  {
    id: 'framing',
    label: 'framing or an addition',
    detect: detectFraming,
    context: framingContext,
    items: FRAMING_ITEMS,
  },
];

function itemApplies(item, ctx) {
  if (ctx.scope === 'repair' && !item.onRepair) return false;
  if (item.when === 'shingle' && ctx.style !== 'shingle' && ctx.style !== 'tile') return false;
  if (item.when === 'pitched' && ctx.style === 'flat') return false;
  if (item.when === 'wet' && !ctx.wet) return false;
  if (item.when === 'showerPan' && !ctx.showerPan) return false;
  if (typeof item.applies === 'function' && !item.applies(ctx)) return false;
  return true;
}

function itemPresent(item, text) {
  if (typeof item.present === 'function') return item.present(text);
  return hasAny(text, item.phrases || []);
}

function itemWhy(item, ctx) {
  if (typeof item.whyFor === 'function') return item.whyFor(ctx);
  return item.why;
}

function joinLabels(labels) {
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

function findMissedItems(text, options = {}) {
  const side = options.side === 'sending' ? 'sending' : 'receiving';
  const source = String(text || '');
  const flags = [];
  const surfaced = [];
  const seenShared = new Set();
  let checked = 0;

  TRADES.forEach((trade) => {
    if (!trade.detect(source)) return;
    const ctx = trade.context(source);
    let tradeChecked = 0;
    trade.items.forEach((item) => {
      if (item.shared && seenShared.has(item.id)) return;
      if (!itemApplies(item, ctx)) return;
      if (item.shared) seenShared.add(item.id);
      tradeChecked += 1;
      checked += 1;
      if (typeof item.coverage === 'function') {
        const status = item.coverage(source);
        if (status === 'covered') return;
        if (status === 'soft') {
          const softNote = side === 'sending'
            ? 'Decking is named as an allowance, but there is no per-sheet rate or a count of sheets. Put a price per sheet on it before you send the bid.'
            : 'Decking is named as an allowance, but there is no per-sheet rate or a count of sheets. Check the price per sheet so bad wood is not an open change order.';
          flags.push({
            id: item.id,
            line: item.name,
            issue: 'Check the rate per sheet',
            note: softNote,
            severity: 'low',
            kind: 'commonly_missed',
            trade: trade.id,
          });
          return;
        }
      }
      if (itemPresent(item, source)) return;
      const why = itemWhy(item, ctx);
      const note = side === 'sending'
        ? `${why} Check whether this is included before you send the bid.`
        : `${why} Check whether this is included.`;
      flags.push({
        id: item.id,
        line: item.name,
        issue: 'Check whether this is included',
        note,
        severity: 'medium',
        kind: 'commonly_missed',
        trade: trade.id,
      });
    });
    if (tradeChecked > 0) surfaced.push(trade);
  });

  const questions = flags.slice(0, 3).map((flag) => `Is the line for ${flag.line.toLowerCase()} written in the price?`);
  return {
    trades: surfaced.map((trade) => ({ id: trade.id, label: trade.label })),
    tradeLabel: surfaced.length ? joinLabels(surfaced.map((trade) => trade.label)) : '',
    flags,
    questions,
    checked,
  };
}

function tradeLead(missed) {
  if (!missed.checked) return '';
  if (missed.flags.length) {
    return `This looks like ${missed.tradeLabel}. The notes that say "Check whether this is included" are items commonly left out of this kind of bid. Each note says why it matters.`;
  }
  return `This looks like ${missed.tradeLabel}. The common items we check for that work are written in the bid.`;
}

function applyMissedItems(review, bidText, options = {}) {
  const thorough = options.thorough !== false;
  const missed = findMissedItems(bidText, { side: options.side });
  let nonMissed = (Array.isArray(review.flags) ? review.flags : []).filter((flag) => flag.kind !== 'commonly_missed');
  if (missed.flags.length || missed.checked > 0) {
    nonMissed = nonMissed.filter((flag) => flag.issue !== 'No obvious soft numbers');
  }
  review.flags = thorough
    ? [...nonMissed, ...missed.flags]
    : [...nonMissed.slice(0, 2), ...missed.flags];
  if (missed.checked > 0) {
    const summary = typeof review.summary === 'string' ? review.summary : '';
    const lead = tradeLead(missed);
    if (lead && !summary.includes('This looks like')) review.summary = `${lead} ${summary}`.trim();
    const questions = Array.isArray(review.questions) ? review.questions.slice() : [];
    missed.questions.forEach((question) => {
      if (!questions.includes(question)) questions.push(question);
    });
    review.questions = questions;
  }
  return review;
}

module.exports = {
  TRADES,
  normalizeText,
  hasPhrase,
  findMissedItems,
  applyMissedItems,
};
