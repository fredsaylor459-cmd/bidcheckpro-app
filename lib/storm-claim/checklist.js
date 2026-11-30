'use strict';

const { stateName } = require('./copy');

const ROOF_OBSERVATIONS = ['missing_shingles', 'lifted_tabs', 'hail', 'leaks'];

// Warm states where an eave ice barrier is often a cold-climate item.
// The ice-and-water question still appears. The wording tells the reader not
// to assume the eave ice barrier applies.
const WARM_STATES = new Set(['FL', 'HI', 'LA', 'AZ', 'TX', 'GA', 'AL', 'MS', 'SC', 'NM']);

const ROOF_LABELS = {
  asphalt: 'Asphalt shingles',
  wood: 'Wood shakes or wood shingles',
  metal: 'Metal',
  tile: 'Tile',
  flat: 'Flat or rolled roofing',
  unknown: 'Roof type not known',
};

const OBS_LABELS = {
  missing_shingles: 'Missing shingles',
  lifted_tabs: 'Lifted or creased tabs',
  hail: 'Hail hits',
  leaks: 'Leaks or ceiling stains',
  gutter_fascia: 'Gutter or fascia damage',
  siding: 'Siding',
  windows: 'Windows',
  fence_other: 'Fence or other',
};

function hasObs(input, id) {
  return Array.isArray(input.observations) && input.observations.includes(id);
}

function roofWork(input) {
  // Roof type, age, and layer count are asked on every form, including a fence
  // or siding claim. Those fields describe the house. They are not a report of
  // roof damage, so they do not add a tear-off checklist by themselves.
  return ROOF_OBSERVATIONS.some((id) => hasObs(input, id));
}

function pitched(input) {
  return input.roofType !== 'flat';
}

function shingleLike(input) {
  return input.roofType === 'asphalt' || input.roofType === 'wood' || input.roofType === 'unknown';
}

function steepConfirmed(input) {
  if (input.stories === '2' || input.stories === '3+') return true;
  const pitch = String(input.pitch || '').trim().toLowerCase();
  if (!pitch) return false;
  if (pitch.includes('steep')) return true;
  const fraction = pitch.match(/(\d+(?:\.\d+)?)\s*\/\s*12/);
  if (fraction && Number(fraction[1]) >= 7) return true;
  const bare = pitch.match(/^(\d+(?:\.\d+)?)$/);
  if (bare && Number(bare[1]) >= 7 && Number(bare[1]) <= 24) return true;
  return false;
}

function item(fields) {
  return fields;
}

function textOf(value, input) {
  return typeof value === 'function' ? value(input) : value;
}

function materialize(entry, input, group) {
  return {
    id: entry.id,
    group,
    title: entry.title,
    estimateName: textOf(entry.estimateName, input),
    plain: textOf(entry.plain, input),
    ask: textOf(entry.ask, input),
  };
}

const GENERAL = [
  item({
    id: 'permit',
    title: 'Permit',
    estimateName: 'Permit, roofing',
    plain: 'Many cities require a roofing permit. Ask who pulls it and whether the permit fee is its own line.',
    ask: 'Who pulls the roofing permit, and is the permit fee written as its own line?',
  }),
  item({
    id: 'dumpster_haul_off',
    title: 'Dumpster and haul-off',
    estimateName: 'Dumpster / haul debris',
    plain: 'Old roofing has to leave the property. Ask whether the dumpster or the haul-off is included, and where the debris goes.',
    ask: 'Is the dumpster or haul-off included, and where does the debris go?',
  }),
  item({
    id: 'code_upgrades',
    title: 'Code upgrades (ordinance and law)',
    estimateName: 'Ordinance or law — code-required items',
    plain: 'If today\'s building code requires something the old roof did not have, your policy may have a section called ordinance or law. This report does not read your policy. Ask the adjuster to look at that section and to say which code items, if any, are on the estimate.',
    ask: 'Does my policy have an ordinance or law section, and which code items are on the written estimate?',
  }),
  item({
    id: 'overhead_profit',
    title: 'Overhead and profit',
    estimateName: 'Overhead and profit',
    plain: 'On a job with more than one trade, estimates sometimes list overhead and profit as their own lines. Whether your policy pays them is in your policy. This report does not decide that. Ask if those lines are on the written estimate, and ask them to explain the answer in writing.',
    ask: 'Are overhead and profit on the written estimate? Please explain the answer in writing.',
  }),
  item({
    id: 'matching',
    title: 'Matching and uniform appearance',
    estimateName: 'Matching / uniform appearance',
    plain: 'A repair that does not match the rest of the slope, the siding, or the gutters is a common dispute. Some policies and some states have matching rules. This report does not decide which rule applies to you. Ask how a patch that would not match will be handled, and ask for the answer in writing.',
    ask: 'How will you handle a repair that would not match the surrounding shingles, siding, or gutters? Please answer in writing.',
  }),
  item({
    id: 'steep_or_high',
    title: 'Steep or high charges',
    estimateName: 'Steep charge / high charge',
    plain: (input) => (steepConfirmed(input)
      ? 'You entered a second story or a steep pitch. Steep and high charges are often missing or buried inside another line. Ask for them as their own lines if the slope is about 7/12 or steeper, or the work is two stories or higher.'
      : 'If any slope is about 7/12 or steeper, or the work is on a second story, steep and high charges belong on their own lines. You did not enter a steep pitch or a second story. Ask anyway if part of the roof is harder to walk or higher than one story.'),
    ask: (input) => (steepConfirmed(input)
      ? 'I entered a steep pitch or more than one story. Are steep and high charges written as their own lines?'
      : 'If any slope is about 7/12 or steeper, or the roof is a second story, are steep and high charges written as their own lines?'),
  }),
  item({
    id: 'satellite_antenna',
    title: 'Satellite dish or antenna',
    estimateName: 'Detach and reset satellite dish / antenna',
    plain: 'If a satellite dish or an antenna is fastened to the roof, someone has to take it off and put it back. If you do not have one, skip this.',
    ask: 'If a dish or antenna is on the roof, is detach and reset written as its own line? If there is none, please note that.',
  }),
  item({
    id: 'solar_detach_reset',
    title: 'Solar panels, detach and reset',
    estimateName: 'Detach and reset solar panels',
    plain: 'If solar panels are fastened to the roof, someone has to take them off and put them back. If you do not have solar panels, skip this.',
    ask: 'If solar panels are on the roof, is detach and reset written as its own line? If there are none, please note that.',
  }),
  item({
    id: 'tarp_mitigation',
    title: 'Tarp and emergency drying',
    estimateName: 'Tarp / emergency dry-in',
    plain: 'A tarp or other temporary cover that stops more water is often its own line. Ask for that cover, and for any fans or drying, to be written down. Keep the receipts.',
    ask: 'Is the tarp or other emergency drying written as its own line?',
  }),
];

const RELEVANT = [
  item({
    id: 'drip_edge',
    title: 'Drip edge',
    estimateName: 'Drip edge — eave and rake',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'Metal at the roof edge that sends water into the gutter or off the rake. It is a small line and it is easy to leave off.',
    ask: 'Is new drip edge included on the eaves and the rakes?',
  }),
  item({
    id: 'starter_strip',
    title: 'Starter strip',
    estimateName: 'Starter strip — eave',
    include: (input) => roofWork(input) && pitched(input) && shingleLike(input),
    plain: (input) => (input.roofType === 'unknown'
      ? 'If this is a shingle roof, the first row at the eave is the starter strip. Wind gets under the roof when it is missing. Ask them to include it if the roof is shingle, and to say so if it is not.'
      : 'The first row of shingles at the eave. Wind gets under the roof when the starter row is missing. Ask for it as its own line.'),
    ask: 'Is a starter strip at the eaves written as its own line?',
  }),
  item({
    id: 'ice_water',
    title: 'Ice and water shield',
    estimateName: 'Ice and water shield — eaves, valleys, penetrations',
    include: (input) => roofWork(input) && pitched(input),
    plain: (input) => (WARM_STATES.has(input.state)
      ? 'Ice and water shield is a sticky membrane under the shingles. In a warm state, an ice barrier along the eaves is often a cold-climate code item and may not apply. Valleys, pipes, and walls are still the places it gets left off. Ask what your city requires and what the estimate includes.'
      : 'Ice and water shield is a sticky membrane under the shingles. Ask the estimate to say where it goes: along the eaves if local code requires an ice barrier, and in the valleys and around every pipe and wall. Those spots are often missing on the first draft.'),
    ask: (input) => (WARM_STATES.has(input.state)
      ? 'Where is ice and water shield included (valleys, pipes, walls)? Does an eave ice barrier apply under my local code, or does it not?'
      : 'Where is ice and water shield written: eaves, valleys, and around each penetration?'),
  }),
  item({
    id: 'underlayment',
    title: 'Underlayment replacement',
    estimateName: (input) => (input.roofType === 'flat'
      ? 'Flat roof membrane / underlayment'
      : 'Roofing underlayment — replace'),
    include: (input) => roofWork(input),
    plain: (input) => (input.roofType === 'flat'
      ? 'On a flat or rolled roof, the membrane and the sheets under it are the roof. Ask the estimate to name the system and to say, in writing, whether the old roof comes off or stays.'
      : 'Felt or synthetic sheet under the shingles. On a tear-off it is normally replaced. Ask the estimate to show the underlayment line instead of assuming it is included.'),
    ask: (input) => (input.roofType === 'flat'
      ? 'What roof system is on the estimate, and does the old roof come off or stay?'
      : 'Is the underlayment being replaced, and is that its own line?'),
  }),
  item({
    id: 'flashing',
    title: 'Step, counter, and headwall flashing',
    estimateName: 'Step flashing, counterflashing, and headwall flashing',
    include: (input) => roofWork(input),
    plain: 'Metal where the roof meets a wall, a chimney, or a higher roof. Reused step flashing is a common leak later. Ask which walls get new step flashing, new counterflashing, and new headwall flashing.',
    ask: 'Which walls get new step flashing, counterflashing, and headwall flashing?',
  }),
  item({
    id: 'kick_out_flashing',
    title: 'Kick-out flashing',
    estimateName: 'Kick-out flashing',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'Where a roof runs into a side wall, a small piece of flashing called a kick-out sends water into the gutter instead of behind the siding. It is a common leak and it is often left off.',
    ask: 'Is kick-out flashing included where the roof meets a side wall?',
  }),
  item({
    id: 'chimney_cricket',
    title: 'Chimney cricket or saddle',
    estimateName: 'Chimney cricket / saddle',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'If a chimney comes through the roof, a small peaked saddle behind it (a cricket) keeps water from sitting against the chimney. Ask whether you have a chimney and whether that saddle is written down. If there is no chimney, skip this.',
    ask: 'If there is a chimney, is a cricket or saddle written as its own line?',
  }),
  item({
    id: 'skylights',
    title: 'Skylights',
    estimateName: 'Skylight flashing',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'If you have a skylight, the metal around it is a common leak. Ask for each skylight to be listed. If you do not have one, skip this.',
    ask: 'If there is a skylight, is the flashing around it written as its own line?',
  }),
  item({
    id: 'pipe_boots',
    title: 'Pipe boots',
    estimateName: 'Pipe jack / pipe boot',
    include: (input) => roofWork(input),
    plain: 'The boot around a plumbing vent. A cracked boot leaks after a storm even when the shingles look fine. Ask for each pipe to be listed, not one lump for every hole in the roof.',
    ask: 'Is each pipe boot listed on its own, not as one lump for every penetration?',
  }),
  item({
    id: 'vents',
    title: 'Ridge vent, box vents, and other venting',
    estimateName: 'Ridge vent / box vent',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'Ridge vents and box vents move air out of the attic. Ask whether damaged vents are being replaced, and whether the soffit intake is blocked or painted shut.',
    ask: 'Are the ridge vent or box vents being replaced, and is the soffit intake open?',
  }),
  item({
    id: 'ridge_cap',
    title: 'Ridge cap',
    estimateName: 'Hip and ridge cap',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'The cap on the peak and the hips. It is not the same piece as the field shingles. Wind and hail take it off first. Ask for hip and ridge cap as its own line.',
    ask: 'Is hip and ridge cap written as its own line?',
  }),
  item({
    id: 'valley_metal',
    title: 'Valley metal',
    estimateName: 'Valley metal',
    include: (input) => roofWork(input) && pitched(input),
    plain: 'Open valleys are metal. Closed valleys are shingles with extra membrane under them. Ask which kind you have, and ask for the valley as its own line.',
    ask: 'Is the valley metal, or a closed valley, and is it written as its own line?',
  }),
  item({
    id: 'gutter_apron',
    title: 'Gutter apron',
    estimateName: 'Gutter apron',
    include: (input) => hasObs(input, 'gutter_fascia')
      || (roofWork(input) && pitched(input) && (input.roofType === 'asphalt' || input.roofType === 'wood' || input.roofType === 'unknown')),
    plain: 'A metal strip at the eave that turns water into the gutter. It is often left off when the estimate only lists shingles.',
    ask: 'Is gutter apron included at the eaves?',
  }),
  item({
    id: 'gutters_downspouts',
    title: 'Gutters and downspouts',
    estimateName: 'Gutters and downspouts — replace or detach and reset',
    include: (input) => hasObs(input, 'gutter_fascia'),
    plain: 'You reported gutter or fascia damage. Ask whether damaged gutters and downspouts are being replaced or only reset, and ask for the length to be written down.',
    ask: 'Are the damaged gutters and downspouts being replaced or only reset, and what length is written down?',
  }),
  item({
    id: 'fascia_soffit',
    title: 'Fascia and soffit',
    estimateName: 'Fascia and soffit',
    include: (input) => hasObs(input, 'gutter_fascia'),
    plain: 'You reported gutter or fascia damage. The fascia is the board behind the gutter. The soffit is the underside of the overhang. Ask for both to be looked at, not only the shingles.',
    ask: 'Will you look at the fascia and the soffit, and are damaged pieces on the estimate?',
  }),
  item({
    id: 'decking',
    title: 'Decking replacement (sheathing)',
    estimateName: 'Roof decking / sheathing — per sheet, counted at tear-off',
    include: (input) => {
      if (!roofWork(input)) return false;
      if (hasObs(input, 'hail') || hasObs(input, 'leaks')) return true;
      if (input.layers === '2' || input.layers === '3+') return true;
      if (input.roofAgeYears == null) return true;
      return input.roofAgeYears >= 15;
    },
    plain: 'The wood under the roof cannot be counted honestly from the ground. Ask for a per-sheet decking line to be written before any tear-off, with the count at zero until the wood is seen. Do not agree to a tear-off with no written way to count bad sheets.',
    ask: 'Will you write a per-sheet decking line before tear-off, with the count at zero until the wood is seen?',
  }),
  item({
    id: 'first_layer_tearoff',
    title: 'First-layer tear-off',
    estimateName: 'Tear off the first roof layer',
    include: (input) => roofWork(input),
    plain: 'Taking off the original layer of roofing is its own line. Ask to see that line by itself, not buried inside the new roof covering.',
    ask: 'Is tear-off of the first layer written as its own line?',
  }),
  item({
    id: 'additional_layers',
    title: 'Additional layers tear-off',
    estimateName: 'Additional layer — tear-off',
    include: (input) => roofWork(input) && (input.layers === '2' || input.layers === '3+' || input.layers === 'unknown'),
    plain: (input) => {
      if (input.layers === 'unknown') {
        return 'You were not sure how many layers are on the roof. A second layer changes the tear-off. Ask them to confirm the count from the attic or a small test cut before the whole roof comes off, and to write extra layers as their own line.';
      }
      const count = input.layers === '3+' ? '3 or more' : input.layers;
      return `You entered ${count} layers. Extra layers take more labor and more haul-off. Ask for each layer past the first to be written as its own tear-off line.`;
    },
    ask: 'How many layers are on the roof, and is each extra layer a separate tear-off line?',
  }),
  item({
    id: 'interior',
    title: 'Interior water damage',
    estimateName: 'Interior water damage — ceiling, drywall, insulation, paint',
    include: (input) => hasObs(input, 'leaks'),
    plain: 'You reported a leak or a ceiling stain. Inside repairs are often split off the roof estimate and then forgotten. Ask for the ceiling, drywall, insulation, and paint to be written down. Dry the wet areas so the damage does not spread, and keep the receipts.',
    ask: 'Is the interior water damage written down (ceiling, drywall, insulation, paint), separate from the roof?',
  }),
  item({
    id: 'florida_hurricane',
    title: 'Florida hurricane deductible, wind or flood',
    estimateName: 'Hurricane deductible — wind compared with flood',
    include: (input) => input.state === 'FL',
    plain: 'In Florida, a hurricane claim can have a separate deductible, and flood is often a different policy from wind. Ask them to say in writing whether a hurricane deductible applies, and whether this is wind, flood, or both. This report does not read your policy.',
    ask: 'Does a hurricane deductible apply, and is this wind, flood, or both? Please answer in writing.',
  }),
];

function buildChecklist(input) {
  return {
    general: GENERAL.map((entry) => materialize(entry, input, 'general')),
    relevant: RELEVANT.filter((entry) => entry.include(input)).map((entry) => materialize(entry, input, 'relevant')),
    roofWork: roofWork(input),
    steepConfirmed: steepConfirmed(input),
  };
}

function damageLine(title, estimateName, detail) {
  return { title, estimateName, detail };
}

function buildDamageLines(input) {
  const lines = [];
  const roofBits = [ROOF_LABELS[input.roofType] || 'Roof'];
  if (typeof input.roofAgeYears === 'number') roofBits.push(`about ${input.roofAgeYears} years old`);
  else roofBits.push('age not entered');
  if (input.layers === '1') roofBits.push('1 layer');
  else if (input.layers === '2') roofBits.push('2 layers');
  else if (input.layers === '3+') roofBits.push('3 or more layers');
  else roofBits.push('layer count not known');
  lines.push(damageLine(
    'Roof you described',
    'Roof covering — homeowner description',
    `You described the roof as ${roofBits.join(', ')}. This is your description. It is not a measured survey and it is not a price.`
  ));

  if (hasObs(input, 'missing_shingles')) {
    lines.push(damageLine(
      'Missing shingles',
      input.roofType === 'asphalt' || input.roofType === 'unknown'
        ? 'Composition shingles — missing / blown off'
        : 'Roof covering — missing pieces',
      'You reported missing shingles. Ask the estimate to name the slopes and to say whether the repair is a patch or a full slope.'
    ));
  }
  if (hasObs(input, 'lifted_tabs')) {
    lines.push(damageLine(
      'Lifted or creased tabs',
      'Wind-damaged shingles — lifted or creased tabs',
      'You reported lifted or creased tabs. Ask which slopes have creases, and ask that those slopes be named on the estimate.'
    ));
  }
  if (hasObs(input, 'hail')) {
    lines.push(damageLine(
      'Hail hits',
      'Hail impacts to the roof covering',
      'You reported hail hits. Ask the estimate to name the slopes. If someone measured the hits, ask them to write down what they saw. This report does not measure hail.'
    ));
  }
  if (hasObs(input, 'leaks')) {
    lines.push(damageLine(
      'Leak or ceiling stain',
      'Interior water intrusion — ceiling stain or active leak',
      'You reported a leak or a ceiling stain. Ask for the room and the floor to be named, and for the inside repair to be written in addition to the roof.'
    ));
  }
  if (hasObs(input, 'gutter_fascia')) {
    lines.push(damageLine(
      'Gutter or fascia damage',
      'Gutters, downspouts, and fascia — damaged sections',
      'You reported gutter or fascia damage. Ask for the damaged runs to be named, not a single note that says "gutters."'
    ));
  }
  if (hasObs(input, 'siding')) {
    lines.push(damageLine(
      'Siding',
      'Siding — damaged elevation',
      'You reported siding damage. Ask for the side of the house (front, back, left, right) and the material to be written down.'
    ));
  }
  if (hasObs(input, 'windows')) {
    lines.push(damageLine(
      'Windows',
      'Window — damaged unit, reglaze or replace',
      'You reported window damage. Ask for each window to be listed. One allowance for "windows" is hard to check later.'
    ));
  }
  if (hasObs(input, 'fence_other')) {
    lines.push(damageLine(
      'Fence or other',
      'Fence — damaged sections, or other item you named',
      'You reported fence damage or something else. Ask for the material, the length, and the location to be written in your own words below if you added a note.'
    ));
  }
  if (input.seenNotes) {
    lines.push(damageLine(
      'Note you wrote',
      'Homeowner narrative',
      input.seenNotes
    ));
  }
  return lines;
}

function buildQuestions(input, checklist) {
  const questions = [
    'What date of loss is on my claim, and what deadlines does my policy count from that date?',
    'Will you give me the estimate in writing, with quantities, before any repair is agreed?',
    'Which items in this packet are on your estimate, and which ones did you leave off on purpose?',
    'If I disagree with the written estimate, how do I ask for a reinspection, and will you confirm that request in writing?',
    'Where should I send my photos and this packet? I am sending them myself.',
  ];
  const items = [...checklist.general, ...checklist.relevant];
  for (const entry of items) {
    if (!questions.includes(entry.ask)) questions.push(entry.ask);
  }
  if (hasObs(input, 'siding')) {
    questions.push('Which elevations have siding damage, and what material did you write down?');
  }
  if (hasObs(input, 'windows')) {
    questions.push('Will you list each damaged window instead of one allowance for all windows?');
  }
  if (hasObs(input, 'fence_other')) {
    questions.push('What fence or other damage did you include, and what did you leave out?');
  }
  return questions;
}

const NEXT_STEPS = [
  'Take photos and write down the damage before you cover it or make temporary repairs. Keep the original photo files.',
  'Stop more water if you can do it safely (a tarp, a bucket, a board over a broken window). Keep every receipt. A temporary repair is normal. It is not a reason to throw away damaged pieces before an adjuster has seen them, if it is safe to keep them.',
  'A tarp is not a new roof. Do not start a full tear-off until you know who is paying for it and any bad decking will be counted in writing.',
  'Read your policy for deadlines. The date of loss starts the clock for paperwork and for disputes. This report does not calculate those dates.',
  'Ask for the estimate in writing, with quantities. Keep a copy with this packet.',
  'If you disagree with what was written, ask for a reinspection and keep that request in writing.',
  'You send this report yourself. BidCheckPro does not file it, does not negotiate it, and does not call your insurer.',
  'In Florida, California, and North Carolina, only a licensed public adjuster or an attorney may prepare, file, or negotiate a claim for someone else for pay. This product does not do that work.',
];

function formatIsoDate(iso) {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const [year, month, day] = String(iso).split('-').map(Number);
  if (!year || !month || !day) return String(iso || '');
  return `${months[month - 1]} ${day}, ${year}`;
}

function measurementItems(input) {
  const items = [];
  if (typeof input.squares === 'number') {
    items.push(`Roof area: ${input.squares} squares. Homeowner-entered. Not a measured roof report.`);
  }
  if (input.stories === '1' || input.stories === '2' || input.stories === '3+') {
    const label = input.stories === '3+' ? '3 or more' : input.stories;
    items.push(`Stories: ${label}. Homeowner-entered.`);
  } else if (input.stories === 'unknown') {
    items.push('Stories: you marked that you are not sure. Homeowner-entered.');
  }
  if (input.pitch) {
    items.push(`Pitch you wrote: ${input.pitch}. Homeowner-entered. Not an adjuster\'s pitch.`);
  }
  if (input.measurementNotes) {
    items.push(`Other measurements you wrote: ${input.measurementNotes}`);
  }
  return items;
}

function observationSummary(input) {
  if (!input.observations.length) return 'No boxes checked.';
  return input.observations.map((id) => OBS_LABELS[id] || id).join(', ');
}

function buildSummaryRows(input) {
  const address = [input.address1, input.address2, `${input.city}, ${stateName(input.state)} ${input.zip}`]
    .filter(Boolean)
    .join(', ');
  const rows = [
    ['Property', address],
    ['State', `${stateName(input.state)} (${input.state})`],
    ['Storm', input.stormName],
    ['Date of loss', formatIsoDate(input.dateOfLoss)],
  ];
  if (input.insurerName) {
    rows.push(['Insurer name you typed', `${input.insurerName}. Stored as a label only. Not contacted.`]);
  }
  const age = typeof input.roofAgeYears === 'number' ? `${input.roofAgeYears} years` : 'not entered';
  rows.push(['Roof you described', `${ROOF_LABELS[input.roofType] || input.roofType}; age ${age}; layers ${input.layers === '3+' ? '3 or more' : input.layers}.`]);
  rows.push(['What you checked', observationSummary(input)]);
  if (input.seenNotes) rows.push(['Note you wrote', input.seenNotes]);
  return rows.map(([label, value]) => ({ label, value }));
}

module.exports = {
  WARM_STATES,
  ROOF_LABELS,
  OBS_LABELS,
  NEXT_STEPS,
  roofWork,
  steepConfirmed,
  buildChecklist,
  buildDamageLines,
  buildQuestions,
  measurementItems,
  buildSummaryRows,
  formatIsoDate,
  stateName,
};
