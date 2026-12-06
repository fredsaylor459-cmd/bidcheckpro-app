'use strict';

const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { checkBidArithmetic, compareBids } = require('../lib/bid-math');
const { findMissedItems } = require('../lib/missed-items');
const { reviewContract } = require('../lib/contract-checks');
const { readableText } = require('../lib/bid-extract');
const { presentReview } = require('../lib/report');
const {
  NEW_BUILD_HOMEOWNER,
  FRAMING_SUB,
  SHORTHAND_ROOFER,
  KITCHEN_A,
  KITCHEN_B,
} = require('./fixtures/sample-bids');

describe('review fixes', () => {
  test('gibberish pdf text is not treated as a readable bid', () => {
    assert.equal(readableText('#### $$ x9f qqq ^^^'), false);
    assert.equal(readableText('Framing labor and stamped plans for the house'), true);
  });

  test('quantity times rate forms are checked, and unchecked lines block Checked twice', () => {
    const forms = [
      'Labor 10 hrs @ $85 $900\nTotal $900',
      'Labor 10 x $85 = $900\nTotal $900',
      'Labor 10 hrs @ $85/hr $900\nTotal $900',
      'Shingles 28 sq @ $200/sq $5,700\nTotal $5,700',
    ];
    forms.forEach((text) => {
      const result = checkBidArithmetic(text);
      assert.equal(result.checkedTwice, false, text);
      assert.equal(result.flags.some((flag) => flag.issue === 'Checked twice'), false);
      assert.ok(result.flags.some((flag) => flag.issue === 'Line total does not match quantity times rate' || flag.issue === 'Line math could not be read'));
    });
  });

  test('unit rates, alternates, and phase subtotals are not added into the job total', () => {
    const text = [
      'Labor $1,000',
      'Materials $800',
      '$90/sheet extra',
      '$8/sf',
      'Optional beam $500',
      'Phase 1 subtotal $1,000',
      'Total $1,800',
    ].join('\n');
    const result = checkBidArithmetic(text);
    assert.equal(result.sumCents, 180000);
    assert.equal(result.statedCents, 180000);
    assert.equal(result.flags.some((flag) => flag.issue === 'Total does not match line items'), false);
  });

  test('a combined supply and install line covers the separate lines, and an uncertain match has no adjusted total', () => {
    const covered = compareBids(
      'Roof replacement\nShingles supply and install $4,800\nTotal $4,800',
      'Roof replacement\nSupply shingles $2,000\nInstall shingles $2,800\nTotal $4,800',
    );
    assert.equal(covered.comparison.addedToA.length, 0);
    assert.equal(covered.comparison.addedToB.length, 0);

    const kitchens = compareBids(KITCHEN_A, KITCHEN_B);
    const scope = kitchens.flags.filter((flag) => flag.issue === 'Scope not in the other bid').map((flag) => flag.line);
    assert.equal(scope.some((line) => /only: cabinets$/i.test(line)), false);
    assert.ok(scope.some((line) => /backsplash|tile/i.test(line)));

    const sameWords = compareBids(
      'Roof replacement\nTear out existing shingles $1,800\nTotal $1,800',
      'Roof replacement\nDemo shingles $1,600\nTotal $1,600',
    );
    assert.deepEqual(sameWords.flags.filter((flag) => flag.issue === 'Scope not in the other bid'), []);

    const uncertain = compareBids(
      'Roof replacement\nTear off architectural shingles $1,800\nTotal $1,800',
      'Roof replacement\nInstall architectural shingles $4,800\nTotal $4,800',
    );
    assert.equal(uncertain.comparison.uncertain, true);
    assert.equal(uncertain.comparison.adjustedACents, null);
    assert.equal(uncertain.comparison.adjustedBCents, null);
  });

  test('a homeowner new build with lump trades does not invent sub-item misses', () => {
    const result = findMissedItems(NEW_BUILD_HOMEOWNER);
    assert.equal(result.trades.some((trade) => trade.id === 'newbuild'), true);
    for (const id of ['plumbing_underground', 'plumbing_topout', 'plumbing_fixtures', 'electrical_rough', 'electrical_fixtures', 'hvac_rough', 'hvac_trim', 'interior_paint', 'exterior_paint', 'framing_lumber', 'framing_labor', 'slab_pour']) {
      assert.equal(result.flags.some((flag) => flag.id === id), false, id);
    }
    assert.ok(result.flags.some((flag) => flag.id === 'plumbing_lump'));
    assert.match(result.flags.find((flag) => flag.id === 'plumbing_lump').note, /rough-in, top-out, fixtures/);
  });

  test('a framing addition with labor and lumber and a slab on grade stays framing', () => {
    const result = findMissedItems(FRAMING_SUB);
    assert.equal(result.trades.some((trade) => trade.id === 'newbuild'), false);
    assert.equal(result.trades.some((trade) => trade.id === 'framing'), true);
    assert.equal(result.flags.some((flag) => flag.id === 'framing_lumber'), false);
  });

  test('shorthand roofing reads I and W, and a dollar decking allowance is not a second flag', () => {
    const roof = findMissedItems(SHORTHAND_ROOFER);
    assert.equal(roof.flags.some((flag) => flag.id === 'ice_and_water'), false);
    const deck = findMissedItems('Roof replacement\nArchitectural shingles $4,800\nAllowance for decking $500\nTotal $5,300');
    assert.equal(deck.flags.some((flag) => flag.id === 'decking'), false);
    const contract = reviewContract('Roof replacement\nAllowance for decking repair\nTotal $4,800');
    assert.equal(contract.flags.filter((flag) => flag.issue === 'Allowance with no amount' && /decking/i.test(flag.line)).length, 0);
  });

  test('license, payment, deductible, and timeline wording from real bids', () => {
    const licensed = reviewContract('Kitchen remodel\nLic#123456\nLic. # 998877\nLicense No. 445566\nTotal $1');
    assert.equal(licensed.paperwork.find((row) => row.id === 'license').status, 'in');

    const half = reviewContract('Labor $10,000\nTotal $10,000\nHalf up front');
    assert.ok(half.flags.some((flag) => flag.issue === 'Front-loaded schedule' || flag.issue === 'Pay in full up front'));
    const full = reviewContract('Labor $10,000\nTotal $10,000\nPayment in full due before work starts');
    assert.ok(full.flags.some((flag) => flag.issue === 'Pay in full up front'));
    const down = reviewContract('Labor $8,000\nTotal $8,000\n$5,000 down to start');
    assert.ok(down.flags.some((flag) => flag.kind === 'payment'));
    const draw = reviewContract('Labor $10,000\nTotal $10,000\nDraw 1 $8,000 at signing');
    assert.ok(draw.flags.some((flag) => /Front-loaded|Pay in full|California|Florida/.test(flag.issue) || flag.kind === 'payment'));

    const texas = reviewContract('Roof replacement in Texas\nWe will cover your deductible\nTotal $5,000');
    assert.ok(texas.flags.some((flag) => flag.issue === 'Deductible offer'));
    const plumbing = reviewContract('Plumbing in Texas\nTotal $5,000');
    assert.ok(plumbing.licenseLookup.lookups.some((row) => /Plumbing Examiners/.test(row.board)));
    assert.equal(plumbing.licenseLookup.lookups.some((row) => /tdlr\.texas\.gov/i.test(row.url) && /Plumbing Examiners/.test(row.board)), false);
    const hvac = reviewContract('HVAC in Texas\nTotal $5,000');
    assert.ok(hvac.licenseLookup.lookups.some((row) => /tdlr\.texas\.gov/i.test(row.url)));
    assert.match(reviewContract('Roofing in Arizona\nTotal $5,000').licenseLookup.url, /azroc|roc\.az/i);
    assert.match(reviewContract('Roofing in Oregon\nTotal $5,000').licenseLookup.url, /ccb\.state\.or\.us/);
    assert.match(reviewContract('Roofing in Washington\nTotal $5,000').licenseLookup.url, /lni\.wa\.gov/);

    const timed = reviewContract('Start June 3\nFinish in 3 weeks\nTakes about 4 weeks\nTotal $1');
    assert.notEqual(timed.paperwork.find((row) => row.id === 'start_date').status, 'not in');
    assert.notEqual(timed.paperwork.find((row) => row.id === 'finish_date').status, 'not in');
    assert.notEqual(timed.terms.timeline.status, 'not in');

    const sending = reviewContract('Labor $1,000\nTotal $1,000', { side: 'sending' });
    sending.flags.forEach((flag) => {
      assert.doesNotMatch(flag.note, /Ask the builder/);
    });
  });

  test('the free preview keeps the counts and only the first three flags', () => {
    const full = {
      summary: 'Full review.',
      flags: [1, 2, 3, 4, 5].map((n) => ({
        line: `Item ${n}`,
        issue: n === 1 ? 'Total does not match line items' : `Not in this bid: Item ${n}`,
        note: 'note',
        severity: n === 1 ? 'high' : 'medium',
        kind: n === 1 ? 'math_check' : 'commonly_missed',
      })),
      questions: ['Does the price include the permit, or is it covered somewhere else?'],
    };
    const preview = presentReview(full, { thorough: false });
    assert.equal(preview.flags.length, 3);
    assert.equal(preview.lockedCount, 2);
    assert.match(preview.tally.line, /1 math error/);
    assert.equal(preview.flags[0].kind, 'math_check');
    const paid = presentReview(full, { thorough: true });
    assert.equal(paid.flags.length, 5);
    assert.equal(paid.lockedCount, 0);
    assert.ok(paid.groups.fixFirst.length >= 1);
  });

  test('vague material skips labor, supplied-by, and title lines', () => {
    const result = reviewContract([
      'KITCHEN REMODEL',
      'Install shingles $4,800',
      'Cabinets supplied by GC',
      'Standard cabinets $6,400',
      'Total $6,400',
    ].join('\n'));
    const vague = result.flags.filter((flag) => flag.issue === 'Vague material').map((flag) => flag.line);
    assert.deepEqual(vague, ['Standard cabinets $6,400']);
  });
});
