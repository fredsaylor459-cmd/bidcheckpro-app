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

function withoutSquareFeet(text) {
  return String(text || '')
    .replace(/\b\d[\d,]*\s*sq\.?\s*ft\.?\b/gi, ' ')
    .replace(/\bsq\.?\s*ft\.?\b/gi, ' ')
    .replace(/\bsqft\b/gi, ' ')
    .replace(/\bsquare\s+feet\b/gi, ' ')
    .replace(/\bsquare\s+foot\b/gi, ' ');
}

function hasRoofingSquares(text) {
  const stripped = withoutSquareFeet(text);
  const roofing = /\b(roof|roofing|shingles?|reroof|re-roof)\b/i.test(stripped);
  if (/\b\d[\d,]*\s*squares\b/i.test(stripped)) return true;
  return roofing && /\b\d[\d,]*\s*sq\b/i.test(stripped);
}

function hasFullRoofScope(text) {
  if (hasAny(text, ['roof replacement', 'new roof', 'reroof', 're roof', 'entire roof', 'whole roof'])) return true;
  const repair = /\b(repairs?|patches?|patching|leaks?|leaking|service call)\b/i.test(text);
  if (repair) return false;
  if (hasRoofingSquares(text)) return true;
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
  if (hasRoofingSquares(text)) score += 3;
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
    if (allowance && !rateOrCount) {
      if (/\$\s*\d/.test(line)) covered = true;
      else allowanceGap = true;
    } else covered = true;
  });
  if (covered) return 'covered';
  if (allowanceGap) return 'soft';
  return 'missing';
}

function tearoffApplies(ctx) {
  const groundUp = hasAny(ctx.text, ['new construction', 'new build', 'ground up', 'turnkey', 'turn key', 'whole house']);
  if (groundUp && !hasAny(ctx.text, ['tear off', 'tearoff', 'remove existing', 'strip'])) return false;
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
    phrases: ['ice and water', 'ice shield', 'ice barrier', 'peel and stick', 'peel stick', 'self adhered', 'self adhering', 'leak barrier', 'i and w'],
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

function plansPresent(text) {
  if (hasAny(text, [
    'stamped plan', 'stamped drawing', 'stamped letter', 'sealed plan', 'sealed drawing',
    'pe stamp', 'engineer stamp', 'engineered drawing', 'engineered plan', 'engineered plans',
    'structural plan', 'structural drawing', 'architectural plan', 'building plans',
    'plan set', 'engineering fee', 'plans and engineering', 'engineering and plans',
  ])) return true;
  return String(text || '').split(/\r?\n/).some((line) => {
    if (!hasAny(line, ['structural engineer', 'structural engineering'])) return false;
    if (hasAny(line, ['truss', 'shear', 'hold down', 'holddown', 'lvl', 'psl', 'header calc', 'beam calc'])) return false;
    return true;
  });
}

function trussEngineeringPresent(text) {
  return hasAny(text, [
    'truss engineering', 'truss layout', 'truss drawing', 'truss calc', 'truss design', 'engineered truss',
  ]);
}

function beamSizingPresent(text) {
  return hasAny(text, [
    'lvl', 'psl', 'glulam', 'microlam', 'parallam', 'header calc', 'header sizing',
    'beam calc', 'beam sizing', 'engineered beam', 'engineered header',
  ]);
}

function shearEngineeringPresent(text) {
  return hasAny(text, [
    'shear wall engineering', 'shear engineering', 'shear wall design', 'hold down engineering',
    'hold-down engineering', 'holddown engineering', 'lateral design', 'lateral engineering', 'seismic design',
  ]);
}

function planRevisionsPresent(text) {
  return hasAny(text, ['plan revision', 'revised plan', 'revised drawing', 'engineering revision', 'plan change', 'redline']);
}

function structuralEngineeringApplies(ctx) {
  return /\b(addition|new build|ground up|whole house|new construction|turnkey|turn key)\b/i.test(ctx.text)
    || hasAny(ctx.text, ['shear', 'seismic', 'hurricane', 'hold down', 'holddown', 'anchor bolt']);
}

function beamSizingApplies(ctx) {
  return /\b(addition|new build|ground up|whole house|new construction)\b/i.test(ctx.text)
    || hasAny(ctx.text, ['header', 'beam', 'lvl', 'psl', 'glulam']);
}

function trussEngineeringApplies(ctx) {
  return hasAny(ctx.text, ['truss', 'trusses']);
}

const PLAN_ITEMS = [
  {
    id: 'engineering',
    name: 'Engineering and plans',
    present: plansPresent,
    why: 'Permits often require stamped plans. The engineering fee is a real cost the bid should show, or the bid should say it is excluded.',
  },
  {
    id: 'truss_engineering',
    name: 'Truss engineering and layout',
    applies: trussEngineeringApplies,
    present: trussEngineeringPresent,
    why: 'Truss engineering and the layout drawings are often a separate fee from the truss lumber. The bid should show that price or say the truss package includes it.',
  },
  {
    id: 'beam_sizing',
    name: 'Beam and header sizing',
    applies: beamSizingApplies,
    present: beamSizingPresent,
    why: 'An LVL, PSL, or header needs a size and a calc. A lumber line that only says headers does not include that engineering.',
  },
  {
    id: 'shear_engineering',
    name: 'Shear wall and hold-down engineering',
    applies: structuralEngineeringApplies,
    present: shearEngineeringPresent,
    why: 'Where the plans call for shear walls or hold-downs, that engineering is its own cost. Hardware on the lumber list is not the calc.',
  },
  {
    id: 'plan_revisions',
    name: 'Plan revisions',
    present: planRevisionsPresent,
    why: 'Plan revisions show up after the first submittal. The bid should say whether one round is included or billed later.',
  },
];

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
    phrases: ['sheathing', 'sheeting', 'zip system'],
    why: 'Wall and roof sheathing is easy to leave out of a framing labor price. The bid should say whether the shell is included or is boards and studs only.',
  },
  ...PLAN_ITEMS,
  {
    id: 'inspections',
    name: 'Inspections',
    phrases: ['inspection', 'inspector'],
    why: 'Framing has to be inspected before it is covered. Someone has to schedule that, and the bid should say who.',
  },
  permitItem(),
];

function lineHas(text, phrases, reject) {
  return String(text || '').split(/\r?\n/).some((line) => {
    if (reject && reject(line)) return false;
    return hasAny(line, phrases);
  });
}

function inspectionsPresent(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => !hasAny(line, ['termite', 'pest inspection', 'home inspection']));
  const body = lines.join('\n');
  if (hasAny(body, ['inspections included', 'all inspections', 'all required inspections', 'building inspections', 'inspection fees', 'city inspections'])) {
    return true;
  }
  let count = 0;
  if (hasAny(body, ['underground plumbing inspection', 'under slab inspection', 'ground rough inspection'])) count += 1;
  if (hasAny(body, ['pre pour inspection', 'prepour inspection', 'footing inspection', 'slab inspection', 'foundation inspection'])) count += 1;
  if (hasAny(body, ['framing inspection'])) count += 1;
  if (hasAny(body, ['rough in inspection', 'rough inspection', 'electrical inspection', 'mechanical inspection', 'hvac inspection'])) count += 1;
  if (hasAny(body, ['insulation inspection'])) count += 1;
  if (hasAny(body, ['final inspection', 'final building inspection'])) count += 1;
  return count >= 3;
}

function certificatePresent(text) {
  if (hasAny(text, ['certificate of occupancy', 'occupancy certificate', 'cert of occupancy', 'c of o'])) return true;
  if (hasPhrase(text, 'c o')) return true;
  return String(text || '').split(/\r?\n/).some((line) => {
    const norm = normalizeText(line).trim();
    if (!/(^|\s)co(\s|$)/.test(norm)) return false;
    if (/\b(roofing|plumbing|electric|construction|building|company)\s+co\b/.test(norm)) return false;
    return /\b(final|occupancy|issued|included)\b/.test(norm) || norm === 'co';
  });
}

function topOutPresent(text) {
  if (hasAny(text, ['top out', 'topout', 'plumbing top'])) return true;
  const kept = String(text || '').split(/\r?\n/).filter((line) => !hasAny(line, ['under slab', 'underground', 'below slab', 'in slab'])).join('\n');
  return hasAny(kept, ['plumbing rough', 'rough plumbing']);
}

function newBuildSignals(text) {
  let score = 0;
  if (hasAny(text, ['slab', 'monolithic'])) score += 1;
  if (hasAny(text, ['foundation', 'footing', 'footer', 'footings'])) score += 1;
  if (hasAny(text, ['framing package', 'framing lumber', 'lumber package'])) score += 1;
  if (hasAny(text, ['trusses', 'truss package', 'roof trusses'])) score += 1;
  if (certificatePresent(text)) score += 1;
  const trades = [
    ['plumbing', 'plumber'],
    ['electrical', 'electrician'],
    ['hvac', 'air conditioning', 'furnace'],
    ['shingle', 'roofing'],
    ['drywall', 'sheetrock'],
    ['insulation'],
    ['siding', 'brick', 'stucco'],
  ].filter((group) => hasAny(text, group)).length;
  if (trades >= 3) score += 1;
  const named = hasAny(text, ['new build', 'ground up', 'turnkey', 'turn key', 'whole house', 'new home', 'new construction']);
  if (named) score += 2;
  if (named) return score >= 3;
  return score >= 5 && trades >= 3;
}

function detectNewBuild(text) {
  return newBuildSignals(text) === true;
}

const NEW_BUILD_ROOFING = ROOFING_ITEMS.filter((item) => !['permit', 'tearoff_disposal', 'decking'].includes(item.id));

const NEW_BUILD_ITEMS = [
  {
    id: 'permit',
    name: 'Building permit and fees',
    shared: true,
    phrases: ['permit', 'permitting', 'permit fee', 'permit fees'],
    why: 'The building permit and its fees are a real cost. The bid should show them or say the owner pulls the permit and pays the fee.',
  },
  ...PLAN_ITEMS,
  {
    id: 'survey_staking',
    name: 'Survey and staking',
    phrases: ['staking', 'stake the lot', 'stakeout', 'building stake', 'lot survey', 'site survey', 'layout survey', 'form survey'],
    why: 'The house has to be staked on the lot before the footings. A survey is often a separate bill.',
  },
  {
    id: 'utility_locates',
    name: 'Utility locates',
    phrases: ['utility locate', 'locates', '811', 'dig safe', 'call before you dig', 'underground locate'],
    why: 'Digging without a locate can hit a line. The locate should be written down.',
  },
  {
    id: 'clearing_grading',
    name: 'Clearing and grading',
    phrases: ['clearing', 'grading', 'grubbing', 'site prep', 'rough grade'],
    why: 'Clearing and grading the lot is its own work before the foundation.',
  },
  {
    id: 'erosion_control',
    name: 'Erosion control',
    phrases: ['erosion', 'silt fence', 'wattle', 'swppp', 'inlet protection'],
    why: 'Most cities want silt fence or other erosion control in place before the dirt work.',
  },
  {
    id: 'temporary_power',
    name: 'Temporary power',
    phrases: ['temporary power', 'temp power', 'construction power', 'saw pole', 'temporary electric'],
    why: 'The crew needs temporary power. The pole and the utility fee are easy to leave off.',
  },
  {
    id: 'portable_toilet',
    name: 'Portable toilet',
    phrases: ['portable toilet', 'porta john', 'porta potty', 'port a john', 'job toilet'],
    why: 'A portable toilet for the crew is a job cost. The bid should include it or say it is excluded.',
  },
  {
    id: 'dumpster',
    name: 'Dumpster and trash haul',
    phrases: ['dumpster', 'roll off', 'rolloff', 'haul off', 'hauloff', 'trash haul', 'debris removal', 'debris haul'],
    why: 'The dumpster and the trash haul are a separate bill. Demo by itself does not mean the debris is in the price.',
  },
  {
    id: 'construction_entrance',
    name: 'Construction entrance',
    phrases: ['construction entrance', 'gravel entrance', 'temporary drive', 'temp drive', 'construction driveway', 'gravel drive'],
    why: 'Trucks need a construction entrance so they do not rut the yard and drag mud into the street.',
  },
  {
    id: 'excavation_footings',
    name: 'Excavation and footings',
    phrases: ['footing', 'footer', 'footers', 'dig footing'],
    why: 'The footings have to be dug before the slab. That dig is not the same as grading the lot.',
  },
  {
    id: 'plumbing_underground',
    name: 'Plumbing underground rough-in',
    phrases: ['underground plumbing', 'under slab plumbing', 'below slab plumbing', 'in slab plumbing', 'plumbing underground'],
    why: 'The under-slab plumbing has to be in before the pour. It is a different trip from the top-out.',
  },
  {
    id: 'vapor_barrier',
    name: 'Vapor barrier',
    phrases: ['vapor barrier', 'visqueen', 'slab vapor', 'moisture barrier under', 'poly under the slab'],
    why: 'A vapor barrier under the slab keeps ground moisture out of the concrete. It is easy to leave out of a pour price.',
  },
  {
    id: 'rebar_mesh',
    name: 'Rebar and mesh',
    phrases: ['rebar', 're bar', 'wire mesh', 'welded wire', 'wwf'],
    why: 'Rebar or welded wire is what holds the slab together. A pour price should say the steel is included.',
  },
  {
    id: 'termite',
    name: 'Termite pre-treat',
    phrases: ['termite', 'pre treat', 'pretreat', 'soil treatment', 'bora care', 'boracare'],
    why: 'The soil is treated for termites before the slab is poured. After the pour, that treatment is a different job.',
  },
  {
    id: 'slab_pour',
    name: 'Slab pour and finish',
    present: (text) => lineHas(text, ['slab pour', 'pour the slab', 'pour and finish', 'monolithic pour', 'concrete slab', 'slab finish', 'finish the slab', 'slab on grade'], (line) => hasAny(line, ['under slab', 'underground', 'before the pour'])),
    why: 'The slab pour and the finish are the concrete itself. Plumbing under the slab is not the pour.',
  },
  {
    id: 'foundation_survey',
    name: 'Foundation survey',
    phrases: ['foundation survey', 'as built survey', 'form check survey', 'pin survey', 'spot survey'],
    why: 'A foundation survey checks that the forms sit where the site plan says. It is often a separate surveyor.',
  },
  {
    id: 'framing_lumber',
    name: 'Framing lumber package',
    phrases: ['framing package', 'framing lumber', 'lumber package', 'lumber delivery', 'labor and lumber'],
    why: 'The framing lumber package is the material. It is not the same line as the crew that stands the walls.',
  },
  {
    id: 'trusses',
    name: 'Trusses',
    present: (text) => lineHas(text, ['trusses', 'truss package', 'roof trusses'], (line) => hasAny(line, ['truss engineering', 'truss layout', 'truss drawing', 'truss calc', 'truss design'])),
    why: 'Roof trusses are a delivery of their own. Truss engineering drawings are a different line.',
  },
  {
    id: 'wall_sheathing',
    name: 'Sheathing',
    phrases: ['wall sheathing', 'wall sheeting', 'zip system'],
    why: 'Wall sheathing closes the frame. Roof deck is a different sheet of wood.',
  },
  {
    id: 'house_wrap',
    name: 'House wrap',
    phrases: ['house wrap', 'housewrap', 'tyvek', 'weather resistant barrier'],
    why: 'House wrap goes on the walls before the siding. Sheathing does not take its place.',
  },
  {
    id: 'windows_doors',
    name: 'Windows and exterior doors',
    phrases: ['windows', 'exterior door', 'entry door', 'ext door'],
    why: 'Windows and exterior doors are usually supplied and set as their own package, not inside framing labor.',
  },
  {
    id: 'framing_labor',
    name: 'Framing labor',
    phrases: ['framing labor', 'frame the house', 'framing crew', 'labor to frame'],
    why: 'Framing labor is the crew. The lumber package does not include the people who stand it.',
  },
  {
    id: 'hold_downs',
    name: 'Hold-downs and hardware',
    present: (text) => lineHas(
      text,
      ['hold down', 'holddown', 'hurricane tie', 'anchor bolt', 'strap tie'],
      (line) => hasAny(line, ['engineering', 'calc', 'design']),
    ),
    why: 'Hold-downs and anchor bolts tie the frame to the foundation. Nails in the labor price are not that hardware.',
  },
  {
    id: 'roof_deck',
    name: 'Roof deck',
    phrases: ['roof deck', 'roof sheathing', 'redeck', 're deck'],
    why: 'The roof deck is the wood the shingles nail to. Wall sheathing is not the roof deck.',
  },
  ...NEW_BUILD_ROOFING,
  {
    id: 'plumbing_topout',
    name: 'Plumbing top-out',
    present: topOutPresent,
    why: 'The top-out is the water and drain lines in the walls. It is a second plumbing trip after the underground.',
  },
  {
    id: 'electrical_rough',
    name: 'Electrical rough',
    phrases: ['electrical rough', 'rough wiring', 'wire the house', 'rough electric'],
    why: 'Electrical rough is the wire in the walls before drywall. Devices and light fixtures come later.',
  },
  {
    id: 'hvac_rough',
    name: 'HVAC rough',
    phrases: ['hvac rough', 'duct rough', 'rough mechanical', 'rough in the ducts'],
    why: 'HVAC rough is the ductwork before the drywall. The condenser and the trim are a later trip.',
  },
  {
    id: 'low_voltage',
    name: 'Low voltage',
    phrases: ['low voltage', 'low volt', 'data wiring', 'pre wire', 'structured wiring', 'thermostat wire'],
    why: 'Low-voltage wire for data and thermostats is pulled before drywall. It is often not in the electrician rough.',
  },
  {
    id: 'inspections',
    name: 'Inspections',
    present: inspectionsPresent,
    why: 'Underground plumbing, pre-pour, framing, rough-in, insulation, and final inspections are separate trips. The bid should say those inspections are included and who calls them in.',
  },
  {
    id: 'insulation',
    name: 'Insulation',
    present: (text) => lineHas(text, ['insulation', 'blown in', 'spray foam'], (line) => /\binspection\b/i.test(line)),
    why: 'Insulation is its own trade after the rough-in and before drywall. An inspection line is not the insulation price.',
  },
  {
    id: 'drywall',
    name: 'Drywall hang, tape, and finish',
    phrases: ['drywall', 'sheetrock', 'hang and finish', 'tape and finish', 'drywall hang'],
    why: 'Drywall hang, tape, and finish close the walls. The paint is a different trade.',
  },
  {
    id: 'siding',
    name: 'Siding, brick, or stucco',
    phrases: ['siding', 'brick', 'stucco', 'stone veneer', 'hardie'],
    why: 'The outside skin, whether siding, brick, or stucco, is its own price after the wrap.',
  },
  {
    id: 'soffit_fascia',
    name: 'Soffit and fascia',
    phrases: ['soffit', 'fascia'],
    why: 'Soffit and fascia close the eaves. Siding on the walls does not cover that.',
  },
  {
    id: 'gutters',
    name: 'Gutters',
    phrases: ['gutter', 'downspout'],
    why: 'Gutters and downspouts carry water off the eaves. A roof price does not include them unless the bid says so.',
  },
  {
    id: 'exterior_paint',
    name: 'Exterior paint',
    phrases: ['exterior paint', 'paint the exterior', 'outside paint'],
    why: 'Exterior paint is the outside coat. Interior paint is a different job.',
  },
  {
    id: 'interior_doors_trim',
    name: 'Interior doors and trim',
    phrases: ['interior door', 'interior trim', 'baseboard', 'door casing'],
    why: 'Interior doors, casing, and base are hung after the paint or with the trim carpenter. Exterior doors are already set.',
  },
  {
    id: 'cabinets',
    name: 'Cabinets',
    phrases: ['cabinet', 'cabinets'],
    why: 'Cabinets are a supplied and installed package. A kitchen allowance with no cabinet line does not name them.',
  },
  {
    id: 'countertops',
    name: 'Countertops',
    phrases: ['countertop', 'counter top'],
    why: 'Countertops are templated and set after the cabinets. The cabinet price does not include the top unless the bid says so.',
  },
  {
    id: 'tile',
    name: 'Tile',
    phrases: ['floor tile', 'tile floor', 'backsplash', 'shower tile', 'tile work'],
    why: 'Tile at the floors, the shower, or the backsplash is its own setter. A flooring line for another material does not cover it.',
  },
  {
    id: 'flooring',
    name: 'Flooring',
    phrases: ['flooring', 'lvp', 'hardwood floor', 'carpet', 'vinyl plank'],
    why: 'Finish flooring is installed near the end. Slab concrete is not the finish floor.',
  },
  {
    id: 'interior_paint',
    name: 'Interior paint',
    phrases: ['interior paint', 'paint the interior', 'inside paint'],
    why: 'Interior paint is the walls and the trim inside. Exterior paint does not cover it.',
  },
  {
    id: 'plumbing_fixtures',
    name: 'Plumbing fixtures',
    phrases: ['plumbing fixture', 'set the fixtures', 'faucet', 'toilet', 'trim out plumbing'],
    why: 'Setting the toilets, faucets, and sinks is the plumbing trim-out, after the top-out is covered.',
  },
  {
    id: 'electrical_fixtures',
    name: 'Electrical fixtures and devices',
    phrases: ['electrical fixture', 'light fixture', 'devices', 'switches and outlets', 'electrical trim'],
    why: 'Switches, outlets, and light fixtures are the electrical trim. Rough wire in the walls is not the devices.',
  },
  {
    id: 'hvac_trim',
    name: 'HVAC equipment and trim-out',
    phrases: ['hvac trim', 'hvac equipment', 'air handler', 'condenser', 'furnace'],
    why: 'The air handler, condenser, or furnace and the registers are set after the rough ducts. Rough-in is not the equipment.',
  },
  {
    id: 'appliances',
    name: 'Appliances',
    phrases: ['appliance'],
    why: 'Appliances are supplied and set on their own. A cabinet price does not include them.',
  },
  {
    id: 'mirrors_glass',
    name: 'Mirrors and shower glass',
    phrases: ['mirror', 'shower glass', 'shower door'],
    why: 'Mirrors and shower glass are measured after the tile. The tile price does not include the glass.',
  },
  {
    id: 'hardware',
    name: 'Hardware',
    phrases: ['door hardware', 'cabinet hardware', 'lockset', 'door knob', 'door handle'],
    why: 'Locks, knobs, and cabinet pulls are a small line that is often left for the owner to buy.',
  },
  {
    id: 'certificate_of_occupancy',
    name: 'Certificate of occupancy',
    present: certificatePresent,
    why: 'The certificate of occupancy, the C.O., is what says the house can be lived in. A final inspection line is not the certificate unless the bid says both.',
  },
  {
    id: 'final_grade',
    name: 'Final grade',
    phrases: ['final grade', 'finish grade', 'fine grade'],
    why: 'Final grade shapes the dirt so water runs away from the house. The first grading pass is not the last one.',
  },
  {
    id: 'landscaping',
    name: 'Landscaping and sod',
    phrases: ['landscaping', 'landscape', 'sod', 'seed and straw'],
    why: 'Sod or seed is the last outside work. Grading does not include the grass unless the bid says so.',
  },
  {
    id: 'flatwork',
    name: 'Concrete flatwork',
    phrases: ['flatwork', 'concrete driveway', 'sidewalk', 'walkway', 'patio slab', 'broom finish'],
    why: 'The driveway, walks, and patio are flatwork poured after the house is up. The house slab is not that concrete.',
  },
  {
    id: 'final_clean',
    name: 'Final cleaning',
    phrases: ['final clean', 'final cleaning', 'rough clean', 'rough cleaning', 'builder clean', 'construction clean', 'house clean'],
    why: 'Rough clean and a final clean are how the house is turned over. A magnet sweep for roofing nails is not the house clean.',
  },
  {
    id: 'punch_list',
    name: 'Punch list',
    phrases: ['punch list', 'punchlist', 'punch out'],
    why: 'A punch list is the last walk-through of items to fix. The bid should say that walk is included.',
  },
  {
    id: 'warranty',
    name: 'Warranty',
    phrases: ['warranty', 'workmanship warranty'],
    why: 'A workmanship warranty should say how long it lasts. A material warranty from a manufacturer is not the same promise.',
  },
];

function newBuildContext(text) {
  const roof = roofContext(text);
  return { text, scope: 'full', style: roof.style, wet: false };
}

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
  {
    id: 'newbuild',
    label: 'a new build, ground-up to turnkey',
    detect: detectNewBuild,
    context: newBuildContext,
    items: NEW_BUILD_ITEMS,
  },
];

function tradesToCheck(source, forceTrade) {
  if (forceTrade) {
    const trade = TRADES.find((item) => item.id === forceTrade);
    return trade ? [trade] : [];
  }
  if (detectNewBuild(source)) return TRADES.filter((item) => item.id === 'newbuild');
  return TRADES.filter((item) => item.id !== 'newbuild' && item.detect(source));
}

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

function lumpTrades(text) {
  const found = new Set();
  String(text || '').split(/\r?\n/).forEach((raw) => {
    const words = normalizeText(raw).replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
      .filter((word) => word && !['the', 'and', 'all', 'complete', 'work', 'for', 'job', 'package'].includes(word));
    if (words.length !== 1) return;
    if (words[0] === 'plumbing') found.add('plumbing');
    if (words[0] === 'electrical' || words[0] === 'electric') found.add('electrical');
    if (words[0] === 'hvac') found.add('hvac');
    if (words[0] === 'paint' || words[0] === 'painting') found.add('paint');
  });
  return found;
}

function findMissedItems(text, options = {}) {
  const side = options.side === 'sending' ? 'sending' : 'receiving';
  const source = String(text || '');
  const flags = [];
  const surfaced = [];
  const seenShared = new Set();
  let checked = 0;

  const questionsFor = (name) => (side === 'sending'
    ? `Should ${name} be added before you send this bid?`
    : `Does the price include ${name}, or is it covered somewhere else?`);

  tradesToCheck(source, options.forceTrade).forEach((trade) => {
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
          const allowanceLine = String(source).split(/\r?\n/).map((row) => row.trim()).find((row) => (
            /\ballowance\b/i.test(row) && hasAny(row, DECKING_WORDS)
          ));
          flags.push({
            id: item.id,
            line: allowanceLine || item.name,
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
      const ask = side === 'sending'
        ? 'Add it to the bid, or note that it is covered elsewhere, before you send the bid.'
        : 'Ask the builder to add it or confirm it is covered elsewhere.';
      const note = `${why} ${ask}`;
      flags.push({
        id: item.id,
        line: item.name,
        issue: `Not in this bid: ${item.name}`,
        note,
        where: 'Not on any line of this bid.',
        severity: 'medium',
        kind: 'commonly_missed',
        trade: trade.id,
      });
    });
    if (tradeChecked > 0) surfaced.push(trade);
  });

  const lumps = lumpTrades(source);
  const lumpIds = {
    plumbing: ['plumbing_underground', 'plumbing_topout', 'plumbing_fixtures', 'plumbing_rough'],
    electrical: ['electrical_rough', 'electrical_fixtures'],
    hvac: ['hvac_rough', 'hvac_trim'],
    paint: ['exterior_paint', 'interior_paint', 'patch_paint'],
  };
  const lumpAsk = {
    plumbing: 'rough-in, top-out, fixtures',
    electrical: 'rough-in, fixtures and devices',
    hvac: 'rough-in, equipment and trim-out',
    paint: 'interior and exterior',
  };
  lumps.forEach((tradeName) => {
    const ids = new Set(lumpIds[tradeName] || []);
    const hit = flags.some((flag) => ids.has(flag.id));
    if (!hit) return;
    for (let index = flags.length - 1; index >= 0; index -= 1) {
      if (ids.has(flags[index].id)) flags.splice(index, 1);
    }
    const label = tradeName === 'hvac' ? 'HVAC' : tradeName[0].toUpperCase() + tradeName.slice(1);
    const ask = side === 'sending'
      ? `Say what it includes (${lumpAsk[tradeName]}) before you send the bid.`
      : `Ask what it includes (${lumpAsk[tradeName]}).`;
    flags.push({
      id: `${tradeName}_lump`,
      line: label,
      issue: `${label} is one lump line`,
      note: `${label} is one lump line. ${ask}`,
      where: 'Not on any line of this bid.',
      severity: 'low',
      kind: 'commonly_missed',
      trade: 'newbuild',
    });
  });

  const questions = flags.filter((flag) => flag.issue.startsWith('Not in this bid')).slice(0, 3)
    .map((flag) => questionsFor(flag.line.toLowerCase()));
  return {
    trades: surfaced.map((trade) => ({ id: trade.id, label: trade.label })),
    tradeLabel: surfaced.length ? joinLabels(surfaced.map((trade) => trade.label)) : '',
    flags,
    questions,
    checked,
  };
}

function tradeLead(missed, side) {
  if (!missed.checked) return '';
  if (missed.flags.length) {
    const ask = side === 'sending'
      ? 'Add each one, or note that it is covered elsewhere, before you send the bid.'
      : 'Ask the builder to add it or confirm it is covered elsewhere.';
    return `This looks like ${missed.tradeLabel}. Not in this bid: the items flagged below. Each note says why it belongs on the job. ${ask}`;
  }
  return `This looks like ${missed.tradeLabel}. The items we check for that work are written in the bid.`;
}

function applyMissedItems(review, bidText, options = {}) {
  const side = options.side === 'sending' ? 'sending' : 'receiving';
  const missed = findMissedItems(bidText, { side, forceTrade: options.forceTrade });
  let nonMissed = (Array.isArray(review.flags) ? review.flags : []).filter((flag) => flag.kind !== 'commonly_missed');
  if (missed.flags.length || missed.checked > 0) {
    nonMissed = nonMissed.filter((flag) => flag.issue !== 'No obvious soft numbers');
  }
  review.flags = [...nonMissed, ...missed.flags];
  if (missed.checked > 0) {
    const summary = typeof review.summary === 'string' ? review.summary : '';
    const lead = tradeLead(missed, side);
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
