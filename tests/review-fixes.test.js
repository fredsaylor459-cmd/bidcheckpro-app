'use strict';

const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { checkBidArithmetic, compareBids } = require('../lib/bid-math');
const { findMissedItems } = require('../lib/missed-items');
const { reviewContract } = require('../lib/contract-checks');
const { readableText } = require('../lib/bid-extract');
const { presentReview, dedupeFlags } = require('../lib/report');
const { ruleBasedReview } = require('../lib/review-rules');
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
      'Phase 1 subtotal $1,000',
      'Materials $800',
      '$90/sheet extra',
      '$8/sf',
      'Optional beam $500',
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
    const skipped = reviewContract([
      "Kitchen remodel - Dave's Cabinets & Remodeling",
      'Electrical, 4 new outlets',
      'Sink and faucet hookup',
      'Tile backsplash $1,100',
      'Total $1,100',
    ].join('\n'));
    assert.equal(skipped.flags.some((flag) => flag.issue === 'Vague material'), false);
  });

  test('pay in full wording is flagged even without the words pay in full', () => {
    [
      '100% due at signing',
      'Due at signing 100%',
      'Entire amount due at signing',
      'Full payment up front',
      '100 percent due up front',
      'Pay all up front',
    ].forEach((line) => {
      const result = reviewContract(`Labor $10,000\nTotal $10,000\n${line}`);
      assert.ok(result.flags.some((flag) => flag.issue === 'Pay in full up front'), line);
    });
  });

  test('each phase subtotal is checked against that phase', () => {
    const good = checkBidArithmetic([
      'Framing $10,000',
      'Phase 1 subtotal $10,000',
      'Electrical $8,000',
      'Phase 2 subtotal $8,000',
      'Total $18,000',
    ].join('\n'));
    assert.equal(good.flags.some((flag) => flag.severity === 'high'), false);
    assert.equal(good.checkedTwice, true);

    const bad = checkBidArithmetic([
      'Framing $10,000',
      'Phase 1 subtotal $10,000',
      'Electrical $8,000',
      'Drywall $2,000',
      'Phase 2 subtotal $8,000',
      'Total $20,000',
    ].join('\n'));
    const flag = bad.flags.find((item) => item.issue === 'Subtotal does not match line items');
    assert.match(flag.line, /Phase 2/);
    assert.match(flag.note, /\$10,000/);
    assert.match(flag.note, /\$8,000/);
  });

  test('a percent fee and an each-rate are checked', () => {
    const fee = checkBidArithmetic([
      'Labor $80,000',
      'Materials $20,000',
      'Builder fee 15% $15,000',
      'Total $115,000',
    ].join('\n'));
    assert.equal(fee.checkedTwice, true);
    const wrong = checkBidArithmetic([
      'Labor $80,000',
      'Materials $20,000',
      'Builder fee 15% $20,000',
      'Total $120,000',
    ].join('\n'));
    assert.ok(wrong.flags.some((flag) => flag.issue === 'Percent fee does not match'));
    const each = checkBidArithmetic('24 windows @ $350 each $8,400\nTotal $8,400');
    assert.equal(each.checkedTwice, true);
    const laborFee = checkBidArithmetic([
      'Labor $80,000',
      'Materials $20,000',
      'Builder fee 15% of labor $12,000',
      'Total $112,000',
    ].join('\n'));
    assert.equal(laborFee.flags.some((flag) => flag.issue === 'Percent fee does not match'), false);
    assert.equal(laborFee.checkedTwice, true);
    const materialFee = checkBidArithmetic([
      'Labor $80,000',
      'Materials $20,000',
      'Builder fee 15% of materials $3,000',
      'Total $103,000',
    ].join('\n'));
    assert.equal(materialFee.checkedTwice, true);
    const both = checkBidArithmetic([
      'Labor $80,000',
      'Materials $20,000',
      'Permits $5,000',
      'Builder fee 10% of labor and materials $10,000',
      'Total $115,000',
    ].join('\n'));
    assert.equal(both.flags.some((flag) => flag.issue === 'Percent fee does not match'), false);
    assert.equal(both.checkedTwice, true);
    const missingLabor = checkBidArithmetic('Overhead 10% of labor $1,000\nTotal $1,000');
    const feeFlag = missingLabor.flags.find((flag) => /overhead/i.test(flag.line));
    assert.ok(feeFlag);
    assert.match(feeFlag.note, /No labor lines were found/);
    assert.doesNotMatch(feeFlag.note, /quantity times price/i);
  });

  test('tear-out, paint, and a combined cabinet line are the same scope', () => {
    const tear = compareBids(
      'Roof replacement\nTear out $1,800\nTotal $1,800',
      'Roof replacement\nDemo $1,600\nTotal $1,600',
    );
    assert.equal(tear.flags.filter((flag) => flag.issue === 'Scope not in the other bid').length, 0);

    const paint = compareBids(
      'Interior\nPaint $2,400\nTotal $2,400',
      'Interior\nPainting (walls and ceiling) $2,200\nTotal $2,200',
    );
    assert.equal(paint.flags.filter((flag) => flag.issue === 'Scope not in the other bid').length, 0);

    const cabinets = compareBids(
      'Kitchen remodel\nCabinets & countertops supply and install $9,000\nTotal $9,000',
      'Kitchen remodel\nCabinets $4,000\nCountertops $3,000\nCabinet install $2,000\nTotal $9,000',
    );
    assert.equal(cabinets.flags.filter((flag) => flag.issue === 'Scope not in the other bid').length, 0);

    const named = compareBids(
      'Kitchen remodel\nCabinets & countertops supply and install $9,000\nDemo kitchen $800\nTotal $9,800',
      'Kitchen remodel\nShaker maple cabinets $4,000\nQuartz countertops $3,200\nDemo and haul off $950\nTotal $8,150',
    );
    assert.deepEqual(named.flags.filter((flag) => flag.issue === 'Scope not in the other bid'), []);
  });

  test('the sending side uses seller wording in paperwork questions', () => {
    const sending = reviewContract('Labor $1,000\nTotal $1,000', { side: 'sending' });
    assert.ok(sending.questions.length > 3);
    sending.questions.forEach((question) => {
      assert.doesNotMatch(question, /\bAsk\b/);
      assert.doesNotMatch(question, /^(What|Can you|Will you|How many|Who|Is )\b/);
    });
    sending.flags.forEach((flag) => {
      assert.doesNotMatch(flag.note, /Ask the builder/);
      assert.doesNotMatch(flag.note, /\bAsk\b/);
    });
    const rules = ruleBasedReview('Labor $1,000\nTotal $1,000', 'sending', true);
    rules.questions.forEach((question) => {
      assert.doesNotMatch(question, /\bAsk\b/);
    });
  });

  test('a dollar allowance is not an open item and is not also vague material', () => {
    const rules = ruleBasedReview('Cabinet allowance $5,000\nTotal $5,000', 'receiving', true);
    assert.equal(rules.flags.some((flag) => flag.issue === 'Open or vague'), false);
    const contract = reviewContract('Cabinet allowance $5,000\nTotal $5,000');
    const onLine = contract.flags.filter((flag) => /Cabinet allowance/.test(flag.line));
    assert.equal(onLine.some((flag) => flag.issue === 'Vague material' || flag.issue === 'Allowance with no amount' || flag.issue === 'Open or vague'), false);
  });

  test('new-build warranty and cleanup flags are merged', () => {
    const missed = findMissedItems(NEW_BUILD_HOMEOWNER);
    const contract = reviewContract(NEW_BUILD_HOMEOWNER);
    const merged = dedupeFlags([...missed.flags, ...contract.flags]);
    assert.equal(merged.filter((flag) => /warrant/i.test(`${flag.id || ''} ${flag.line} ${flag.issue}`)).length, 1);
    assert.equal(merged.filter((flag) => /\bclean/i.test(`${flag.id || ''} ${flag.line} ${flag.issue}`)).length, 1);
    const math = dedupeFlags([
      { kind: 'math_check', line: 'Cleanup 10 hrs @ $50 $400', issue: 'Line total does not match quantity times rate' },
      { kind: 'math_check', line: 'Warranty 2 hrs @ $40 $90', issue: 'Line total does not match quantity times rate' },
      { kind: 'commonly_missed', id: 'cleanup', line: 'Cleanup', issue: 'Not in this bid: Cleanup' },
      { kind: 'commonly_missed', id: 'warranty', line: 'Warranty', issue: 'Not in this bid: Warranty' },
    ]);
    assert.equal(math.filter((flag) => flag.kind === 'math_check').length, 2);
  });

  test('a framing bid in Texas does not show only the plumbing board', () => {
    const framing = reviewContract('Room addition framing in Texas\nFraming labor $18,000\nPlumbing excluded\nTotal $18,000');
    assert.ok(framing.licenseLookup.lookups.length > 1);
    assert.match(framing.licenseLookup.lookups[0].board, /Licensing and Regulation/);
    assert.doesNotMatch(framing.licenseLookup.lookups[0].board, /\./);
    assert.equal(framing.licenseLookup.lookups.filter((row) => /tdlr\.texas\.gov/.test(row.url)).length, 1);
    assert.match(framing.licenseLookup.note, /does not license/);
    assert.ok(framing.licenseLookup.lookups.some((row) => /Plumbing Examiners/.test(row.board)));
  });

  test('a timeline written on one line is not repeated', () => {
    const terms = reviewContract('Start June 3 and finish in 3 weeks\nTotal $1').terms;
    assert.equal((terms.timeline.text.match(/Start June 3/g) || []).length, 1);
  });

  test('the free preview does not return the paperwork rows', () => {
    const full = reviewContract('Labor $1,000\nTotal $1,000');
    const preview = presentReview({
      flags: full.flags,
      paperwork: full.paperwork,
      terms: full.terms,
      comparison: { bidACents: 100, unpricedOnA: ['haul off'], unpricedOnB: ['demo'] },
      questions: full.questions,
      summary: 'Preview',
    }, { thorough: false });
    assert.equal(preview.paperwork, undefined);
    assert.equal(preview.terms, undefined);
    assert.equal(preview.comparison.unpricedOnA, undefined);
    assert.equal(preview.comparison.unpricedOnB, undefined);
    assert.equal(preview.comparison.bidACents, 100);
    assert.equal(preview.paperworkCount, 12);
    assert.equal(preview.flags.length, 3);
    assert.ok(preview.lockedCount > 0);
  });
});
