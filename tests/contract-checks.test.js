'use strict';

const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { reviewContract, reviewCompareContracts } = require('../lib/contract-checks');

describe('contract paperwork and payment flags', () => {
  test('California deposit over the cap is cited, and it is not legal advice', () => {
    const text = [
      'Kitchen remodel, California',
      'Cabinets $8,000',
      'Total $8,000',
      'Deposit at signing $2,000',
    ].join('\n');
    const result = reviewContract(text);
    const flag = result.flags.find((item) => item.issue === 'California deposit cap');
    assert.ok(flag);
    assert.match(flag.note, /7159\.5/);
    assert.match(flag.note, /\$1,000 or 10 percent/);
    assert.match(flag.note, /Not legal advice/);
    assert.match(flag.where, /Deposit at signing/);
    assert.equal(result.licenseLookup.state, 'CA');
    assert.match(result.licenseLookup.url, /^https:\/\/web\.cslb\.ca\.gov\//);
    assert.match(result.licenseLookup.note, /did not verify/i);
    assert.doesNotMatch(result.licenseLookup.note, /\bverified\b/i);
  });

  test('Florida over 10 percent cites the permit clock and does not invent a dollar cap', () => {
    const text = [
      'Bathroom remodel, Florida',
      'Tile $10,000',
      'Total $10,000',
      'Deposit $2,000',
    ].join('\n');
    const flag = reviewContract(text).flags.find((item) => item.issue === 'Florida initial payment');
    assert.ok(flag);
    assert.match(flag.note, /489\.126/);
    assert.match(flag.note, /does not set a dollar cap/);
    assert.match(flag.note, /30 days/);
    assert.match(flag.note, /Not legal advice/);
    assert.doesNotMatch(flag.note, /illegal because/i);
  });

  test('cash only, a missing lien waiver, and a Texas deductible offer are flagged from the words on the bid', () => {
    const cash = reviewContract('Labor $1,000\nTotal $1,000\nCash only').flags.find((item) => item.issue === 'Cash only');
    assert.ok(cash);
    assert.match(cash.where, /Cash only/);

    const lien = reviewContract('Labor $1,000\nTotal $1,000').flags.find((item) => item.issue === 'Not in this bid: Lien waivers');
    assert.ok(lien);
    assert.match(lien.note, /lien/i);

    const texas = reviewContract('Roof replacement in Texas\nArchitectural shingles 24 squares $5,000\nTotal $5,000\nWe will waive your deductible').flags
      .find((item) => item.issue === 'Deductible offer');
    assert.ok(texas);
    assert.match(texas.note, /Texas/);
    assert.match(texas.note, /27\.02|Chapter 707/);
    assert.match(texas.note, /Not legal advice/);
    assert.match(texas.where, /deductible/i);

    const refused = reviewContract('Roof replacement in Texas\nWe will not waive your deductible\nTotal $5,000');
    assert.equal(refused.flags.some((item) => item.issue === 'Deductible offer'), false);
  });

  test('paperwork is marked in, not in, or vague, and a vague material line is named', () => {
    const written = reviewContract([
      'License #1234567',
      'General liability insurance',
      '1 year workmanship warranty',
      'Change orders in writing before the work starts',
      'Start date June 1',
      'Finish date July 15',
      '3-day right to cancel',
      'Excludes landscaping and the fence',
      'Contractor pulls the permit',
      'Final clean included',
      'Lien waiver with each draw',
      'Total $1',
    ].join('\n'));
    const byId = Object.fromEntries(written.paperwork.map((row) => [row.id, row.status]));
    assert.equal(byId.license, 'in');
    assert.equal(byId.insurance, 'in');
    assert.equal(byId.warranty, 'in');
    assert.equal(byId.change_order, 'in');
    assert.equal(byId.start_date, 'in');
    assert.equal(byId.finish_date, 'in');
    assert.equal(byId.cancellation, 'in');
    assert.equal(byId.exclusions, 'in');
    assert.equal(byId.permit_who, 'in');
    assert.equal(byId.cleanup, 'in');
    assert.equal(byId.lien_waiver, 'in');
    assert.equal(written.flags.some((flag) => flag.issue === 'Not in this bid: Lien waivers'), false);

    const vague = reviewContract('Kitchen remodel\nLicensed and insured\nWarranty\nStandard cabinets $6,400\nAllowance for backsplash\nTotal $6,400');
    const vagueIds = Object.fromEntries(vague.paperwork.map((row) => [row.id, row.status]));
    assert.equal(vagueIds.license, 'vague');
    assert.equal(vagueIds.insurance, 'vague');
    assert.equal(vagueIds.warranty, 'vague');
    assert.ok(vague.flags.some((flag) => flag.issue === 'Vague material' && /cabinets/i.test(flag.line)));
    assert.ok(vague.flags.some((flag) => flag.issue === 'Allowance with no amount'));
    assert.equal(vague.flags.some((flag) => flag.issue === 'Vague material' && /architectural/i.test(flag.line)), false);
  });

  test('a specific shingle line is not vague, and compare terms sit side by side', () => {
    const specific = reviewContract('Roof replacement\nGAF Timberline architectural shingles, 24 squares $4,800\nTotal $4,800');
    assert.equal(specific.flags.some((flag) => flag.issue === 'Vague material'), false);

    const compared = reviewCompareContracts(
      'Roof replacement\nDeposit at signing $500\n1 year warranty\nStart date June 1\nFinish date June 20\nExcludes gutters\nTotal $4,800',
      'Roof replacement\nTotal $5,000',
    );
    assert.equal(compared.terms.bidA.deposit.status, 'in');
    assert.equal(compared.terms.bidB.deposit.status, 'not in');
    assert.equal(compared.terms.bidA.warranty.status, 'in');
    assert.equal(compared.terms.bidB.exclusions.status, 'not in');
    assert.ok(compared.questions.some((question) => /deposit/i.test(question)));
  });
});
