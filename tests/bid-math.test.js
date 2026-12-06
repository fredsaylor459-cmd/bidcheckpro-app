'use strict';

const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { checkBidArithmetic, compareBids, exactAmount } = require('../lib/bid-math');

const MISMATCH = [
  'Labor $1,000',
  'Materials $800',
  'Electrical $360',
  'Total $2,660',
].join('\n');

describe('bid arithmetic', () => {
  test('signed dollar discounts and accounting credits reduce the line-item sum', () => {
    for (const credit of ['-$20.50', '$-20.50', '−$20.50', '($20.50)']) {
      const result = checkBidArithmetic(['Labor $100', `Credit ${credit}`, 'Total $79.50'].join('\n'));
      assert.equal(result.sumCents, 7950);
      assert.equal(result.statedCents, 7950);
      assert.equal(result.checkedTwice, true);
      assert.deepEqual(result.flags.map((flag) => flag.issue), ['Checked twice']);
    }
  });

  test('negative quantities are not needed to reconcile a per-unit credit or negative total', () => {
    const result = checkBidArithmetic('Credit 2 ea -$0.50 -$1.00\nBalance due -1.00');
    assert.equal(result.sumCents, -100);
    assert.equal(result.statedCents, -100);
    assert.equal(result.checkedTwice, true);
    assert.deepEqual(result.flags.map((flag) => flag.issue), ['Checked twice']);
  });

  test('flags a stated total that does not match the line items, 2160 vs 2660', () => {
    const result = checkBidArithmetic(MISMATCH);
    assert.equal(result.sumCents, 216000);
    assert.equal(result.statedCents, 266000);
    assert.equal(exactAmount(result.sumCents), '$2,160');
    assert.equal(exactAmount(result.statedCents), '$2,660');
    const flag = result.flags.find((item) => item.issue === 'Total does not match line items');
    assert.ok(flag);
    assert.match(flag.note, /\$2,160/);
    assert.match(flag.note, /\$2,660/);
    assert.match(flag.note, /\$2,160 vs \$2,660/);
  });

  test('a total that matches the line items is not flagged', () => {
    const result = checkBidArithmetic('Labor $1,000\nMaterials $800\nElectrical $360\nTotal $2,160');
    assert.equal(result.sumCents, 216000);
    assert.equal(result.statedCents, 216000);
    assert.equal(result.flags.some((item) => item.issue === 'Total does not match line items'), false);
    assert.equal(result.checkedTwice, true);
    assert.match(result.flags.find((item) => item.issue === 'Checked twice').note, /Both passes agree/);
  });

  test('flags a line extension that is not quantity times rate', () => {
    const result = checkBidArithmetic('Framing labor 10 hr $40 $500\nTotal $500');
    const flag = result.flags.find((item) => item.issue === 'Line total does not match quantity times rate');
    assert.ok(flag);
    assert.match(flag.note, /\$400 vs \$500/);
    assert.equal(result.checkedTwice, false);
    assert.equal(result.flags.some((item) => item.issue === 'Checked twice'), false);
  });

  test('compares two bids by their stated totals', () => {
    const other = 'Labor $1,000\nMaterials $800\nElectrical $360\nTotal $2,160';
    const result = compareBids(MISMATCH, other);
    assert.equal(result.comparison.bidACents, 266000);
    assert.equal(result.comparison.bidBCents, 216000);
    assert.equal(result.comparison.differenceCents, 50000);
    assert.equal(result.comparison.higher, 'a');
    const flag = result.flags.find((item) => item.issue === 'Bid totals differ');
    assert.match(flag.note, /\$2,660/);
    assert.match(flag.note, /\$2,160/);
    assert.equal(JSON.stringify(result).includes(MISMATCH), false);
  });

  test('a line extension and a payment schedule are checked twice in cents', () => {
    const wrongLine = [
      'Framing labor 12 hr $65 $900',
      'Lumber package $4,200',
      'Total $5,100',
    ].join('\n');
    const line = checkBidArithmetic(wrongLine);
    assert.equal(line.checkedTwice, false);
    const extension = line.flags.find((flag) => flag.issue === 'Line total does not match quantity times rate');
    assert.match(extension.note, /\$780 vs \$900/);
    assert.equal(line.flags.some((flag) => flag.issue === 'Total does not match line items'), false);

    const schedule = [
      'Labor $1,000',
      'Materials $800',
      'Subtotal $1,800',
      'Tax $144',
      'Total $1,944',
      'Payment schedule',
      'Deposit $1,000',
      'Final payment $800',
    ].join('\n');
    const pay = checkBidArithmetic(schedule);
    assert.equal(pay.checkedTwice, false);
    const payFlag = pay.flags.find((flag) => flag.issue === 'Payment schedule does not match the total');
    assert.match(payFlag.note, /\$1,800 vs \$1,944/);

    const agreed = [
      'Labor $1,000',
      'Materials $800',
      'Subtotal $1,800',
      'Tax $144',
      'Total $1,944',
      'Payment schedule',
      'Deposit $944',
      'Final payment $1,000',
    ].join('\n');
    const ok = checkBidArithmetic(agreed);
    assert.equal(ok.checkedTwice, true);
    assert.match(ok.flags.find((flag) => flag.issue === 'Checked twice').note, /payment schedule/i);

    const cents = checkBidArithmetic('Tile 1.15 hr $33.33 $38.33\nTotal $38.33');
    assert.equal(cents.checkedTwice, true);
    assert.equal(cents.flags.some((flag) => flag.issue === 'Line total does not match quantity times rate'), false);
  });

  test('an apples-to-apples total uses only a real price on its own line', () => {
    const adjusted = compareBids(
      'Kitchen remodel\nDumpster $400\nTotal $400',
      'Kitchen remodel\nCabinets $1,000\nTotal $1,000',
    );
    assert.equal(adjusted.comparison.adjustedACents, 140000);
    assert.equal(adjusted.comparison.adjustedBCents, 140000);
    assert.equal(adjusted.comparison.addedToA[0].sourceLine.includes('Cabinets'), true);
    assert.equal(adjusted.comparison.addedToA[0].cents, 100000);

    const combined = compareBids(
      'Kitchen remodel\nDemo $800\nTotal $800',
      'Kitchen remodel\nDemo and haul off $950\nTotal $950',
    );
    assert.equal(combined.comparison.addedToA.length, 0);
    assert.ok(combined.comparison.unpricedOnA.some((label) => /haul off/i.test(label)));
    const note = combined.flags.find((flag) => flag.issue === 'Adjusted total from the other bid').note;
    assert.match(note, /No dollar amount was added/);
    assert.doesNotMatch(note, /950/);
  });

  test('a deposit on one bid is not added as missing work', () => {
    const result = compareBids(
      'Labor $1,000\nTotal $1,000\nDeposit at signing $500',
      'Labor $1,000\nTotal $1,000',
    );
    assert.equal(result.comparison.addedToB.length, 0);
    assert.equal(result.comparison.adjustedBCents, 100000);
    assert.equal(result.comparison.adjustedACents, 100000);
  });

  test('a percent-only schedule is checked against the total', () => {
    const uneven = [
      'Labor $1,000',
      'Total $1,000',
      'Payment schedule',
      'Deposit 60%',
      'Final payment 50%',
    ].join('\n');
    const bad = checkBidArithmetic(uneven);
    assert.equal(bad.checkedTwice, false);
    assert.ok(bad.flags.some((flag) => flag.issue === 'Payment schedule does not match the total'));

    const even = [
      'Labor $1,000',
      'Total $1,000',
      'Payment schedule',
      'Deposit 40%',
      'Final payment 60%',
    ].join('\n');
    const good = checkBidArithmetic(even);
    assert.equal(good.checkedTwice, true);
    assert.match(good.flags.find((flag) => flag.issue === 'Checked twice').note, /payment schedule/i);
  });
});
