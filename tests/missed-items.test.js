'use strict';

const assert = require('node:assert/strict');
const { describe, test, beforeEach, afterEach } = require('node:test');
const { checkBidArithmetic, compareBids, listScopeLabels } = require('../lib/bid-math');
const { findMissedItems } = require('../lib/missed-items');
const { handleCheckout, handleReview, handleCompare } = require('../lib/handlers');
const { setModelClientForTests } = require('../lib/model-client');
const { resetTestDoubles } = require('./helpers');

const ROOF_INCOMPLETE = [
  'ABC Roofing',
  'Roof replacement, 24 squares',
  '',
  'Tear off existing shingles                 $1,800',
  'Architectural shingles, 24 sq              $4,800',
  'Synthetic underlayment                     $450',
  'Drip edge                                  $220',
  'Ice and water shield                       $380',
  'Total                                      $8,010',
].join('\n');

const ROOF_COMPLETE = [
  'ABC Roofing',
  'Roof replacement, 24 squares, architectural shingles',
  '',
  'Tear-off and dumpster                         $1,800',
  'Architectural shingles, 24 sq                 $4,800',
  'Synthetic underlayment                        $620',
  'Ice and water shield at eaves and valleys     $380',
  'Drip edge, eaves and rakes                    $220',
  'Starter course along the eaves                $160',
  'Hip and ridge cap                             $240',
  'Lead pipe jacks                               $140',
  'Step flashing and counterflashing             $260',
  'Ridge vent                                    $180',
  'Decking replacement, per sheet if wood is bad $45',
  'Building permit                               $175',
  'Magnet sweep and cleanup                      $150',
  'Total                                         $9,170',
].join('\n');

const KITCHEN_INCOMPLETE = [
  'Kitchen remodel',
  'Cabinets and install     $6,400',
  'Quartz countertops       $3,200',
  'Total                    $9,600',
].join('\n');

const KITCHEN_COMPLETE = [
  'Kitchen remodel',
  'Demo and haul-off                              $1,200',
  'Cabinets                                       $6,400',
  'Quartz countertops                             $3,200',
  'Backsplash tile                                $980',
  'Electrical rough-in and dedicated circuits     $1,450',
  'Plumbing rough-in                              $980',
  'Range hood ducted to the outside              $640',
  'Appliance hookup for range, dishwasher, fridge $420',
  'Patch and paint                                $700',
  'Building permit                                $185',
  'Total                                          $16,155',
].join('\n');

const BATH_INCOMPLETE = [
  'Bathroom remodel',
  'Acrylic tub and tile surround   $4,800',
  'Vanity and top                  $1,100',
  'Toilet                          $380',
  'Total                           $6,280',
].join('\n');

const BATH_COMPLETE = [
  'Bathroom remodel',
  'Demo and haul-off of tub and tile   $900',
  'Cement board backer                 $320',
  'Schluter waterproofing              $480',
  'Shower valve                        $260',
  'Acrylic tub                         $1,400',
  'Tile surround                       $2,200',
  'Exhaust fan ducted outside          $340',
  'Vanity and top                      $1,100',
  'Toilet                              $380',
  'Building permit                     $160',
  'Total                               $7,540',
].join('\n');

const FRAMING_INCOMPLETE = [
  'Room addition framing',
  'Wall framing labor, 2x4 studs and headers   $4,800',
  'Floor joists                                $1,600',
  'Roof trusses                                $2,200',
  'Total                                       $8,600',
].join('\n');

const FRAMING_COMPLETE = [
  'Room addition framing',
  'Wall framing, studs, headers, and plates      $4,800',
  'Floor joists                                  $1,600',
  'Roof trusses                                  $2,200',
  'Wall and roof sheathing, OSB                 $1,450',
  'Hold-downs, anchor bolts, and hurricane ties  $640',
  'Structural engineering, stamped plans         $900',
  'Truss layout drawings included',
  'LVL header sizing included',
  'Shear wall engineering included',
  'Plan revisions included',
  'Permit                                        $280',
  'Framing inspection included',
  'Total                                         $11,870',
].join('\n');

const PLAIN_BID = 'Labor $1,000\nMaterials $800\nElectrical $360\nTotal $2,660';

function missedIds(text) {
  return findMissedItems(text).flags.map((flag) => flag.id);
}

function assertNoMisses(text) {
  const math = checkBidArithmetic(text);
  assert.equal(math.sumCents, math.statedCents, `sum ${math.sumCents} stated ${math.statedCents}`);
  assert.deepEqual(missedIds(text), []);
}

function assertFlagTone(flag) {
  assert.match(flag.issue, /^Not in this bid: /);
  assert.equal(flag.kind, 'commonly_missed');
  assert.match(flag.note, /Ask the builder to add it or confirm it is covered elsewhere|Add it to the bid, or note that it is covered elsewhere/);
  assert.equal(flag.where, 'Not on any line of this bid.');
  assert.doesNotMatch(flag.note, /you forgot|you left|scam|rip-?off|dishonest|may have left/i);
  assert.ok(flag.note.length > 40);
}

describe('commonly missed items', () => {
  test('a roof replacement flags starter strip, ridge cap, and pipe boots, and keeps the $360 math error', () => {
    const math = checkBidArithmetic(ROOF_INCOMPLETE);
    assert.equal(math.sumCents, 765000);
    assert.equal(math.statedCents, 801000);
    const result = findMissedItems(ROOF_INCOMPLETE);
    assert.deepEqual(result.trades.map((trade) => trade.id), ['roofing']);
    const ids = result.flags.map((flag) => flag.id);
    for (const id of ['starter_strip', 'ridge_cap', 'pipe_boots', 'step_flashing', 'vents', 'decking', 'permit', 'cleanup']) {
      assert.ok(ids.includes(id), id);
    }
    for (const id of ['drip_edge', 'ice_and_water', 'underlayment', 'tearoff_disposal']) {
      assert.equal(ids.includes(id), false, id);
    }
    result.flags.forEach(assertFlagTone);
    const starter = result.flags.find((flag) => flag.id === 'starter_strip');
    assert.match(starter.note, /eaves/i);
    const boots = result.flags.find((flag) => flag.id === 'pipe_boots');
    assert.match(boots.note, /vent/i);
  });

  test('a complete roof written in contractor wording does not flag those items', () => {
    assertNoMisses(ROOF_COMPLETE);
    const result = findMissedItems(ROOF_COMPLETE);
    assert.match(result.tradeLabel, /roofing/);
  });

  test('different words for the same roofing piece count as present', () => {
    const text = [
      'Roof replacement',
      'Starter course at the eaves',
      'Hip and ridge',
      'Lead pipe jacks',
      'Total $1',
    ].join('\n');
    const ids = missedIds(text);
    assert.equal(ids.includes('starter_strip'), false);
    assert.equal(ids.includes('ridge_cap'), false);
    assert.equal(ids.includes('pipe_boots'), false);
    assert.ok(ids.includes('drip_edge'));
  });

  test('ridge vent is not ridge cap, and vent boots are pipe boots rather than attic vents', () => {
    const ridgeVent = missedIds('Roof replacement\nRidge vent\nTotal $100');
    assert.ok(ridgeVent.includes('ridge_cap'));
    assert.equal(ridgeVent.includes('vents'), false);

    const boots = missedIds('Roof replacement\nVent boots $100\nTotal $100');
    assert.equal(boots.includes('pipe_boots'), false);
    assert.ok(boots.includes('vents'));
  });

  test('a pipe-boot repair and a gutter invoice do not get the full roof checklist', () => {
    const repair = [
      'ABC Roofing',
      'Roof repair',
      'Replace 2 pipe boots $180',
      'Seal the leak $90',
      'Total $270',
    ].join('\n');
    assert.deepEqual(missedIds(repair), []);

    const gutters = 'ABC Roofing\nSeamless gutters 120 lf $1,800\nTotal $1,800';
    assert.deepEqual(findMissedItems(gutters).trades, []);
    assert.deepEqual(missedIds(gutters), []);
  });

  test('a metal roof does not ask for a shingle starter strip, and a flat roof does not ask for ridge cap', () => {
    const metal = [
      'Standing seam metal roof replacement',
      'Panels 24 sq $7,000',
      'Underlayment $800',
      'Total $7,800',
    ].join('\n');
    const metalIds = missedIds(metal);
    assert.equal(metalIds.includes('starter_strip'), false);
    assert.ok(metalIds.includes('ridge_cap'));

    const flat = [
      'TPO roof replacement',
      'Tear-off of existing roof $2,000',
      'TPO membrane $6,000',
      'Total $8,000',
    ].join('\n');
    const flatIds = missedIds(flat);
    assert.equal(flatIds.includes('starter_strip'), false);
    assert.equal(flatIds.includes('ridge_cap'), false);
    assert.equal(flatIds.includes('vents'), false);
    assert.equal(flatIds.includes('underlayment'), false);
    assert.ok(flatIds.includes('pipe_boots'));
  });

  test('kitchen, bath, and framing bids flag the common gaps and a written bid does not', () => {
    const kitchen = missedIds(KITCHEN_INCOMPLETE);
    for (const id of ['electrical_rough', 'plumbing_rough', 'permit', 'appliance_hookup', 'backsplash', 'demo_haul', 'patch_paint']) {
      assert.ok(kitchen.includes(id), id);
    }
    assert.equal(kitchen.includes('range_hood'), false);
    assertNoMisses(KITCHEN_COMPLETE);

    const withRange = missedIds('Kitchen remodel\nCabinets $4,000\nGas range supplied by owner $0\nTotal $4,000');
    assert.ok(withRange.includes('range_hood'));
    assert.ok(withRange.includes('appliance_hookup'));

    const electricalOnly = missedIds('Kitchen remodel\nElectrical rough-in $1,200\nCabinets $4,000\nTotal $5,200');
    assert.equal(electricalOnly.includes('electrical_rough'), false);
    assert.ok(electricalOnly.includes('plumbing_rough'));

    const bath = missedIds(BATH_INCOMPLETE);
    for (const id of ['waterproofing', 'exhaust_fan', 'shower_valve', 'tile_backer', 'permit', 'demo_haul']) {
      assert.ok(bath.includes(id), id);
    }
    assert.equal(bath.includes('shower_pan'), false);
    assertNoMisses(BATH_COMPLETE);

    const shower = missedIds('Bathroom remodel\nTile the shower $3,000\nTotal $3,000');
    assert.ok(shower.includes('shower_pan'));
    assert.ok(shower.includes('waterproofing'));

    const framing = missedIds(FRAMING_INCOMPLETE);
    for (const id of ['hold_downs', 'sheathing', 'engineering', 'inspections', 'permit']) {
      assert.ok(framing.includes(id), id);
    }
    assert.equal(findMissedItems(FRAMING_INCOMPLETE).trades.some((trade) => trade.id === 'roofing'), false);
    assertNoMisses(FRAMING_COMPLETE);
  });

  test('an indented bid is still checked, and the word waterproofing counts as present', () => {
    const indented = [
      ' Roof replacement, 24 squares',
      ' Architectural shingles $4,800',
      ' Total $4,800',
    ].join('\n');
    assert.ok(missedIds(indented).includes('starter_strip'));

    const bath = [
      'Bathroom remodel',
      'Tile the shower $2,000',
      'Waterproofing $400',
      'Total $2,400',
    ].join('\n');
    assert.equal(missedIds(bath).includes('waterproofing'), false);
  });

  test('demo does not cover haul-off, bare words need a roofing line, and a decking allowance needs a sheet rate', () => {
    const demoOnly = 'Kitchen remodel\nDemo $800\nCabinets $4,000\nTotal $4,800';
    assert.ok(missedIds(demoOnly).includes('demo_haul'));
    const hauled = 'Kitchen remodel\nDemo and haul-off $1,200\nCabinets $4,000\nTotal $5,200';
    assert.equal(missedIds(hauled).includes('demo_haul'), false);

    const looseWords = [
      'Roof replacement',
      'Flashing $400',
      'Pipe flashing $80',
      'Work boots for the crew $40',
      'Bottle jacks for the scaffold $60',
      'Total $580',
    ].join('\n');
    const loose = missedIds(looseWords);
    assert.ok(loose.includes('step_flashing'));
    assert.equal(loose.includes('pipe_boots'), false);
    assert.ok(loose.includes('starter_strip'));

    const bareLine = 'Roof replacement\nStarter $80\nBoots $90\nTotal $170';
    const bare = missedIds(bareLine);
    assert.equal(bare.includes('starter_strip'), false);
    assert.equal(bare.includes('pipe_boots'), false);

    const allowance = 'Roof replacement\nArchitectural shingles $4,800\nAllowance for decking repair\nTotal $4,800';
    const deck = findMissedItems(allowance).flags.find((flag) => flag.id === 'decking');
    assert.ok(deck);
    assert.equal(deck.issue, 'Check the rate per sheet');
    assert.match(deck.note, /per-sheet rate/i);
    assert.equal(deck.severity, 'low');

    const rated = 'Roof replacement\nAllowance for decking $45 per sheet\nTotal $45';
    assert.equal(missedIds(rated).includes('decking'), false);
  });

  test('square feet in a kitchen are not roofing squares', () => {
    const text = [
      'Kitchen remodel',
      'Cabinets $4,000',
      'Backsplash 45 sq ft $600',
      'Tile 45 sq. ft. $200',
      'Flooring 120 square feet $900',
      'Total $5,700',
    ].join('\n');
    const result = findMissedItems(text);
    assert.equal(result.trades.some((trade) => trade.id === 'roofing'), false);
    assert.equal(result.trades.some((trade) => trade.id === 'kitchen'), true);
    assert.equal(missedIds(text).includes('starter_strip'), false);
  });

  test('a labor and materials bid is not treated as a trade checklist', () => {
    const result = findMissedItems(PLAIN_BID);
    assert.deepEqual(result.trades, []);
    assert.deepEqual(result.flags, []);
  });

  test('a ground-up new build is one checklist, and the gaps are named directly', () => {
    const shared = [
      'New build, ground-up to turnkey',
      'PE stamped plans and engineering fee',
      'Truss layout drawings',
      'LVL header calcs',
      'Shear wall engineering',
      'Plan revisions included',
      'Lot survey and staking',
      '811 utility locates',
      'Clearing and grading',
      'Silt fence',
      'Temporary power pole',
      'Porta john',
      'Gravel construction entrance',
      'Footing excavation',
      'Under-slab plumbing rough-in',
      'Vapor barrier under the slab',
      'Rebar and welded wire mesh',
      'Monolithic slab pour and finish',
      'Foundation survey',
      'Framing lumber package',
      'Roof trusses',
      'Wall sheathing',
      'Housewrap',
      'Windows and exterior doors',
      'Framing labor',
      'Anchor bolts and hurricane ties',
      'Roof deck, OSB',
      'Architectural shingles',
      'Starter course along the eaves',
      'Hip and ridge cap',
      'Lead pipe jacks',
      'Drip edge',
      'Ice and water shield',
      'Synthetic underlayment',
      'Step flashing and counterflashing',
      'Ridge vent',
      'Magnet sweep of nails',
      'Plumbing top-out',
      'Electrical rough-in',
      'HVAC rough',
      'Low voltage pre-wire',
      'Batt insulation',
      'Drywall hang, tape, and finish',
      'Hardie siding',
      'Soffit and fascia',
      'Gutters',
      'Exterior paint',
      'Interior doors and trim',
      'Cabinets',
      'Quartz countertops',
      'Floor tile',
      'LVP flooring',
      'Interior paint',
      'Plumbing fixtures',
      'Electrical fixtures and devices',
      'HVAC equipment and trim-out',
      'Appliances',
      'Mirrors and shower glass',
      'Door hardware',
      'Final grade',
      'Landscaping and sod',
      'Concrete flatwork for the walks and patio',
      'Punch list',
      'One year warranty',
    ];
    const covered = [
      'Building permit and fees',
      'Underground plumbing inspection',
      'Footing and pre-pour inspection',
      'Framing inspection',
      'Rough-in inspections for plumbing, electrical, and mechanical',
      'Insulation inspection',
      'Final building inspection',
      'Roll-off and haul-off',
      'Termite pre-treat',
      'C.O. included',
      'Rough and final cleaning',
    ];
    const complete = findMissedItems([...shared, ...covered].join('\n'));
    assert.deepEqual(complete.trades.map((trade) => trade.id), ['newbuild']);
    assert.deepEqual(complete.flags.map((flag) => flag.id), []);

    const incomplete = findMissedItems(shared.join('\n'));
    assert.deepEqual(incomplete.flags.map((flag) => flag.id).sort(), [
      'certificate_of_occupancy',
      'dumpster',
      'final_clean',
      'inspections',
      'permit',
      'termite',
    ]);
    incomplete.flags.forEach(assertFlagTone);
    assert.match(incomplete.flags.find((flag) => flag.id === 'permit').issue, /Not in this bid: Building permit and fees/);

    const addition = [
      'Room addition framing',
      'Foundation and slab',
      'Framing lumber package',
      'Roof trusses',
      'Total $8,600',
    ].join('\n');
    const additionReview = findMissedItems(addition);
    assert.equal(additionReview.trades.some((trade) => trade.id === 'newbuild'), false);
    assert.equal(additionReview.trades.some((trade) => trade.id === 'framing'), true);
  });

  test('the sending side still asks them to check, without accusing', () => {
    const flag = findMissedItems(ROOF_INCOMPLETE, { side: 'sending' }).flags.find((item) => item.id === 'starter_strip');
    assert.match(flag.note, /before you send the bid/i);
    assertFlagTone(flag);
  });
});

describe('compare matching', () => {
  test('headings are not work items', () => {
    const text = [
      'KITCHEN REMODEL',
      'Scope of Work:',
      'ABC Roofing',
      'Demo and haul off $950',
      'LABOR',
      'Labor $1,000',
    ].join('\n');
    assert.deepEqual(listScopeLabels(text), ['demo and haul off', 'labor']);
  });

  test('demo does not cover haul-off, and a short label does not swallow a combined line', () => {
    const bidA = [
      'Kitchen remodel',
      'Demo                 $800',
      'Cabinets             $4,000',
      'Total                $4,800',
    ].join('\n');
    const bidB = [
      'KITCHEN REMODEL',
      'Scope of Work',
      'Demo and haul off    $950',
      'Cabinets, countertops, and backsplash $9,200',
      'Total                $10,150',
    ].join('\n');
    const result = compareBids(bidA, bidB);
    const scope = result.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.ok(scope.some((line) => /haul off/i.test(line)));
    assert.ok(scope.some((line) => /countertops/i.test(line)));
    assert.ok(scope.some((line) => /backsplash/i.test(line)));
    assert.equal(scope.some((line) => /only: demo$/i.test(line)), false);
    assert.equal(scope.some((line) => /only: cabinets$/i.test(line)), false);
    assert.equal(JSON.stringify(result.flags).toLowerCase().includes('scope of work'), false);

    const sameHaul = compareBids(
      'Kitchen remodel\nDemolition and dumpster $900\nTotal $900',
      'Kitchen remodel\nDemo and haul off $950\nTotal $950',
    );
    assert.deepEqual(sameHaul.flags.filter((flag) => flag.issue === 'Scope not in the other bid'), []);
  });

  test('felt matches synthetic underlayment, and tear-off does not match installing shingles', () => {
    const felt = compareBids(
      'Roof replacement\nFelt $200\nTotal $200',
      'Roof replacement\nSynthetic underlayment $240\nTotal $240',
    );
    assert.deepEqual(felt.flags.filter((flag) => flag.issue === 'Scope not in the other bid'), []);

    const install = compareBids(
      'Roof replacement\nArchitectural shingles $4,800\nTotal $4,800',
      'Roof replacement\nInstall architectural shingles $4,800\nTotal $4,800',
    );
    assert.deepEqual(install.flags.filter((flag) => flag.issue === 'Scope not in the other bid'), []);

    const different = compareBids(
      'Roof replacement\nTear off existing shingles $1,800\nTotal $1,800',
      'Roof replacement\nInstall architectural shingles $4,800\nTotal $4,800',
    );
    const scope = different.flags.filter((flag) => flag.issue === 'Scope not in the other bid');
    assert.equal(scope.length, 2);
    assert.match(scope.map((flag) => flag.line).join('\n'), /tear off existing shingles/i);
    assert.match(scope.map((flag) => flag.line).join('\n'), /install architectural shingles/i);
  });

  test('tear-off does not swallow a supply line, and an exclusion is not an inclusion', () => {
    const torn = compareBids(
      'Roof replacement\nArchitectural shingles $4,800\nTotal $4,800',
      'Roof replacement\nTear off architectural shingles $1,800\nTotal $1,800',
    );
    const tornScope = torn.flags.filter((flag) => flag.issue === 'Scope not in the other bid');
    assert.equal(tornScope.length, 2);

    const permit = compareBids(
      'Kitchen remodel\nIncludes building permit\nCabinets $4,000\nTotal $4,000',
      'Kitchen remodel\nExcludes building permit\nCabinets $4,000\nTotal $4,000',
    );
    const permitScope = permit.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.equal(permitScope.some((line) => /exclude building permit/i.test(line)), true);
    assert.equal(permitScope.some((line) => /bid a only: building permit/i.test(line)), true);
  });

  test('a numbered scope list without prices still shows real differences', () => {
    const result = compareBids(
      'Roof replacement\n1. Tear off existing shingles\n2. Architectural shingles\nTotal $5,000',
      'Roof replacement\n1. Architectural shingles\n2. Pipe boots\nTotal $5,000',
    );
    const scope = result.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.ok(scope.some((line) => /tear off existing shingles/.test(line)));
    assert.ok(scope.some((line) => /pipe boots/.test(line)));
    assert.equal(scope.some((line) => /architectural shingles/.test(line)), false);
    assert.equal(scope.some((line) => /roof replacement/.test(line)), false);
  });

  test('supply only and install only stay different, and an exclusion covers every part', () => {
    const cabinets = compareBids(
      'Kitchen remodel\nCabinets, supply only $4,000\nTotal $4,000',
      'Kitchen remodel\nCabinets, install only $6,000\nTotal $6,000',
    );
    const cabinetScope = cabinets.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.ok(cabinetScope.some((line) => /supply only/i.test(line)));
    assert.ok(cabinetScope.some((line) => /install only/i.test(line)));
    assert.equal(cabinetScope.some((line) => /only: cabinets$/i.test(line)), false);

    const excluded = compareBids(
      'Kitchen remodel\nExcludes permits and disposal\nCabinets $4,000\nTotal $4,000',
      'Kitchen remodel\nDisposal $300\nCabinets $4,000\nTotal $4,300',
    );
    const excludedScope = excluded.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.ok(excludedScope.some((line) => /exclude/i.test(line) && /disposal/i.test(line)));
    assert.ok(excludedScope.some((line) => /only: disposal$/i.test(line)));
  });

  test('ridge cap and pipe boots stay different lines', () => {
    const result = compareBids(
      'Roof replacement\nArchitectural shingles $5,000\nRidge cap $240\nTotal $5,240',
      'Roof replacement\nArchitectural shingles $5,000\nPipe boots $180\nTotal $5,180',
    );
    const scope = result.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.deepEqual(scope.sort(), ['Bid A only: ridge cap', 'Bid B only: pipe boots']);
  });
});

describe('preview and paid review', { concurrency: false }, () => {
  let doubles;

  beforeEach(() => {
    doubles = resetTestDoubles();
  });

  afterEach(() => {
    setModelClientForTests(null);
  });

  test('the free preview flags the roof gaps and the $360 error without storing the bid', async () => {
    const result = await handleReview({ bidText: ROOF_INCOMPLETE, side: 'receiving', consent: false });
    assert.equal(result.status, 200);
    assert.equal(result.json.preview, true);
    assert.equal(doubles.store.bidCount(), 0);
    assert.equal(result.json.flags.length <= 3, true);
    assert.ok(result.json.lockedCount > 0);
    assert.match(result.json.tally.line, /math error/);
    const lines = result.json.flags.map((flag) => flag.line);
    assert.ok(lines.includes('Starter strip') || result.json.lockedCount > 0);
    const math = result.json.flags.find((flag) => flag.issue === 'Total does not match line items');
    assert.ok(math);
    assert.match(math.note, /\$7,650 vs \$8,010/);
    assert.match(result.json.summary, /roofing bid/i);
    assert.match(result.json.summary, /7,650|7650/);
    result.json.flags.filter((flag) => flag.kind === 'commonly_missed').forEach(assertFlagTone);
    assert.match(result.json.summary, /Free preview/);
    assert.equal(result.json.terms, undefined);

    const clean = await handleReview({ bidText: ROOF_COMPLETE, side: 'receiving', consent: false });
    assert.equal(clean.status, 200);
    assert.equal(clean.json.preview, true);
    assert.deepEqual(clean.json.flags.filter((flag) => flag.kind === 'commonly_missed'), []);
    assert.equal(clean.json.flags.some((flag) => flag.issue === 'Not in this bid: Starter strip'), false);
    assert.match(clean.json.summary, /written in the bid/);
    assert.equal(doubles.store.bidCount(), 0);
  });

  test('a paid review keeps the same roof gaps and is not capped like the preview', async () => {
    const created = await handleCheckout({
      tier: 'single',
      bidText: ROOF_INCOMPLETE,
      side: 'receiving',
      consent: true,
    });
    assert.equal(created.status, 200);
    const stored = await doubles.store.getBid(created.json.bidId);
    doubles.gateway.markPaid(stored.sessionId);
    const review = await handleReview({
      accessToken: created.json.accessToken,
      sessionId: stored.sessionId,
    });
    assert.equal(review.status, 200);
    assert.equal(review.json.preview, false);
    assert.equal(review.json.tier, 'single');
    for (const line of ['Starter strip', 'Ridge cap', 'Pipe boots']) {
      assert.ok(review.json.flags.some((flag) => flag.line === line), line);
    }
    assert.ok(review.json.flags.some((flag) => /\$7,650 vs \$8,010/.test(flag.note)));
  });

  test('a model preview still keeps the trade checks past the two-flag cap', async () => {
    setModelClientForTests(async () => ({
      flags: [
        { line: 'Model flag', issue: 'From the model', note: 'model note', severity: 'low' },
      ],
      summary: 'model summary',
      questions: [],
    }));
    const result = await handleReview({ bidText: ROOF_INCOMPLETE, side: 'receiving', consent: true });
    assert.equal(result.json.preview, true);
    assert.equal(doubles.store.bidCount(), 0);
    assert.equal(result.json.flags.length <= 3, true);
    assert.ok(result.json.lockedCount > 0);
    assert.ok(result.json.flags.some((flag) => flag.line === 'Starter strip' || flag.kind === 'commonly_missed' || flag.kind === 'math_check'));
  });

  test('checkout keeps the chosen trade and ZIP for the paid review', async () => {
    const created = await handleCheckout({
      tier: 'single',
      bidText: 'Studs and plates $4,800\nTotal $4,800',
      side: 'receiving',
      consent: true,
      trade: 'framing',
      zip: '75201',
    });
    assert.equal(created.status, 200);
    const stored = await doubles.store.getBid(created.json.bidId);
    assert.equal(stored.trade, 'framing');
    assert.equal(stored.jobZip, '75201');
    doubles.gateway.markPaid(stored.sessionId);
    const review = await handleReview({
      accessToken: created.json.accessToken,
      sessionId: stored.sessionId,
    });
    assert.equal(review.status, 200);
    assert.match(review.json.summary, /framing/i);
    assert.equal(review.json.localPrices.zip, '75201');
    assert.ok(review.json.flags.some((flag) => flag.id === 'engineering'));
  });

  test('compare preview does not store either bid', async () => {
    const bidA = 'Kitchen remodel\nDemo $800\nCabinets $4,000\nTotal $4,800';
    const bidB = 'KITCHEN REMODEL\nScope of Work\nDemo and haul off $950\nCabinets and hardware $4,200\nTotal $5,150';
    const compared = compareBids(bidA, bidB, 'receiving');
    const scope = compared.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.ok(scope.some((line) => /haul off/i.test(line)));
    assert.equal(scope.some((line) => /only: demo$/i.test(line)), false);
    const result = await handleCompare({
      bidText: bidA,
      secondBidText: bidB,
      side: 'receiving',
      consent: false,
    });
    assert.equal(result.status, 200);
    assert.equal(result.json.preview, true);
    assert.equal(result.json.flags.length <= 3, true);
    assert.equal(result.json.paperwork, undefined);
    assert.equal(result.json.terms, undefined);
    assert.equal(result.json.comparison.unpricedOnA, undefined);
    assert.equal(result.json.comparison.unpricedOnB, undefined);
    assert.ok(result.json.paperworkCount > 0);
    assert.ok(result.json.lockedCount > 0);
    assert.equal(doubles.store.bidCount(), 0);
    assert.equal(JSON.stringify(result.json).toLowerCase().includes('scope of work'), false);
  });
});
