'use strict';

const assert = require('node:assert/strict');
const { describe, test, afterEach } = require('node:test');
const { reviewLocalPrices, setLocalPriceSourceForTests, LOCAL_PRICE_SOURCE } = require('../lib/local-prices');

describe('local prices', () => {
  afterEach(() => {
    process.env.NODE_ENV = 'test';
    setLocalPriceSourceForTests(null);
  });

  test('a ZIP with no configured source does not invent a price', async () => {
    assert.equal(LOCAL_PRICE_SOURCE, null);
    const result = await reviewLocalPrices({
      zip: '75201',
      bidText: 'Framing labor 10 hr $65 $650\nTotal $650',
    });
    assert.equal(result.enabled, false);
    assert.equal(result.comparison, null);
    assert.match(result.note, /No price was estimated/);
    assert.equal(JSON.stringify(result).includes('65'), false);
  });

  test('a configured source can show a labeled wage and still does not invent a material price', async () => {
    process.env.NODE_ENV = 'test';
    setLocalPriceSourceForTests({
      async lookup() {
        return {
          source: 'U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics',
          geography: 'Dallas-Fort Worth-Arlington, TX',
          period: 'May 2024',
          retrieved: '2026-12-06',
          disclaimer: 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.',
          rates: [{ occupation: 'Carpenters', hourlyCents: 2750 }],
        };
      },
    });
    const result = await reviewLocalPrices({
      zip: '75201-1234',
      bidText: 'Framing labor 10 hr $65 $650\nShingles\nTotal $650',
    });
    assert.equal(result.enabled, true);
    assert.equal(result.comparison.length, 1);
    assert.equal(result.comparison[0].wageHourlyCents, 2750);
    assert.equal(result.comparison[0].bidHourlyCents, 6500);
    assert.match(result.comparison[0].source, /Bureau of Labor Statistics/);
    assert.equal(result.period, 'May 2024');
    assert.match(result.note, /not a price for the bid/);
    assert.equal(result.comparison.some((row) => /shingle/i.test(row.occupation)), false);
  });
});
