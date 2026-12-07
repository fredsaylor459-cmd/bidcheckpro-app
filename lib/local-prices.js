'use strict';

// Local price comparisons stay off until a real source is configured.
// Nothing in this file contains a price. A comparison is shown only when a
// source returns figures, with that source's name and date.
const LOCAL_PRICE_SOURCE = null;

let testSource = null;

function setLocalPriceSourceForTests(source) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Local price test source refused outside NODE_ENV=test');
  }
  testSource = source;
}

function normalizeZip(zip) {
  const match = String(zip || '').trim().match(/^(\d{5})(?:-\d{4})?$/);
  return match ? match[1] : '';
}

function localPricesEnabled() {
  return LOCAL_PRICE_SOURCE === 'bls-oews' || (process.env.NODE_ENV === 'test' && testSource);
}

function laborRatesOnBid(text) {
  const rates = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const hourly = trimmed.match(/\$\s*(\d{1,4}(?:,\d{3})*)(?:\.(\d{2}))?\s*(?:\/|per)\s*(?:hr|hour)\b/i);
    const qty = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hours)\b[^$\n]*\$\s*(\d{1,4}(?:,\d{3})*)(?:\.(\d{2}))?/i);
    let cents = null;
    if (hourly) {
      cents = Number(hourly[1].replace(/,/g, '')) * 100 + Number(hourly[2] || 0);
    } else if (qty) {
      cents = Number(qty[2].replace(/,/g, '')) * 100 + Number(qty[3] || 0);
    }
    if (!Number.isInteger(cents)) return;
    rates.push({ line: trimmed, hourlyCents: cents });
  });
  return rates;
}

function comparisonFromSource(zip, bidText, sourceResult) {
  if (!sourceResult || !Array.isArray(sourceResult.rates) || !sourceResult.rates.length) {
    return {
      enabled: true,
      zip,
      comparison: null,
      source: sourceResult && sourceResult.source ? sourceResult.source : null,
      note: 'The configured source did not return a wage for this ZIP. No price was estimated.',
    };
  }
  const bidRates = laborRatesOnBid(bidText);
  const rows = [];
  bidRates.forEach((bidRate) => {
    const match = sourceResult.rates.find((rate) => rate && Number.isInteger(rate.hourlyCents));
    if (!match) return;
    rows.push({
      line: bidRate.line,
      bidHourlyCents: bidRate.hourlyCents,
      wageHourlyCents: match.hourlyCents,
      occupation: String(match.occupation || ''),
      source: String(sourceResult.source || ''),
      geography: String(sourceResult.geography || ''),
      period: String(sourceResult.period || ''),
      retrieved: String(sourceResult.retrieved || ''),
    });
  });
  if (!rows.length) {
    return {
      enabled: true,
      zip,
      comparison: null,
      source: sourceResult.source || null,
      note: 'A wage source answered, but this bid has no hourly labor rate to set beside it. No price was estimated.',
    };
  }
  return {
    enabled: true,
    zip,
    source: sourceResult.source,
    geography: sourceResult.geography || '',
    period: sourceResult.period || '',
    retrieved: sourceResult.retrieved || '',
    disclaimer: sourceResult.disclaimer || '',
    comparison: rows,
    note: 'These are published wages, not a price for the bid. A bid rate also covers payroll burden, overhead, and profit. No material price was estimated.',
  };
}

async function reviewLocalPrices({ zip, bidText }) {
  const cleaned = normalizeZip(zip);
  if (!cleaned) return null;
  if (!localPricesEnabled()) {
    return {
      enabled: false,
      zip: cleaned,
      comparison: null,
      source: null,
      note: 'No local price source is configured, so this review does not compare prices for this ZIP. No price was estimated.',
    };
  }
  const source = testSource;
  if (!source || typeof source.lookup !== 'function') {
    return {
      enabled: false,
      zip: cleaned,
      comparison: null,
      source: null,
      note: 'No local price source is configured, so this review does not compare prices for this ZIP. No price was estimated.',
    };
  }
  const result = await source.lookup({ zip: cleaned, bidText: String(bidText || '') });
  return comparisonFromSource(cleaned, bidText, result);
}

module.exports = {
  LOCAL_PRICE_SOURCE,
  setLocalPriceSourceForTests,
  reviewLocalPrices,
  laborRatesOnBid,
};
