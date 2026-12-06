'use strict';

const { findMissedItems } = require('./missed-items');

function exactAmount(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  if (abs % 100 === 0) return `${sign}${abs / 100}`;
  return `${sign}${(abs / 100).toFixed(2)}`;
}

function parseMoneyToken(whole, fraction) {
  const dollars = Number(String(whole).replace(/,/g, ''));
  if (!Number.isFinite(dollars)) return null;
  let cents = 0;
  if (fraction) {
    const digits = String(fraction);
    cents = digits.length === 1 ? Number(digits) * 10 : Number(digits.slice(0, 2));
  }
  return dollars * 100 + cents;
}

function dollarAmounts(line) {
  const amounts = [];
  const re = /(?:(\()\s*)?(?:([-−])\s*)?\$\s*(?:([-−])\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(\s*\))?/g;
  let match;
  while ((match = re.exec(line))) {
    const cents = parseMoneyToken(match[4], match[5]);
    const negative = match[2] || match[3] || (match[1] && match[6]);
    if (cents != null) amounts.push(negative && cents ? -cents : cents);
  }
  return amounts;
}

function bareAmount(line) {
  const match = line.match(/(?:grand\s+total|total|amount\s+due|balance\s+due|contract\s+total|contract\s+amount|subtotal)\s*[:.]?\s*(\()?\s*([-−])?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(\))?\s*$/i);
  if (!match || Boolean(match[1]) !== Boolean(match[5])) return null;
  const cents = parseMoneyToken(match[3], match[4]);
  return (match[1] || match[2]) && cents ? -cents : cents;
}

function isTotalLine(line) {
  return /^\s*(grand\s+total|total|amount\s+due|balance\s+due|contract\s+total|contract\s+amount)\b/i.test(line);
}

function isSubtotalLine(line) {
  return /^\s*subtotal\b/i.test(line);
}

function quantityRateMismatch(line, amounts) {
  if (amounts.length < 2) return null;
  const firstDollar = line.indexOf('$');
  if (firstDollar < 0) return null;
  const head = line.slice(0, firstDollar).replace(/(?:\(\s*)?[-−]?\s*$/, '');
  const qtyMatch = head.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hours|hour|ea|each|ls|sf|sq|sh|sheets|lf|cy|ton|tons|day|days|wk|wks|week|weeks)?\s*$/i);
  if (!qtyMatch) return null;
  const qty = Number(qtyMatch[1]);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) return null;
  const rate = amounts[amounts.length - 2];
  const extension = amounts[amounts.length - 1];
  const expected = Math.round(qty * rate);
  if (expected === extension) return null;
  return { expected, actual: extension };
}

function checkBidArithmetic(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const flags = [];
  const items = [];
  let stated = null;
  let statedLine = null;
  let subtotal = null;
  let subtotalLine = null;

  lines.forEach((line) => {
    const amounts = dollarAmounts(line);
    if (isTotalLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : bareAmount(line);
      if (value != null) {
        stated = value;
        statedLine = line;
      }
      return;
    }
    if (isSubtotalLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : bareAmount(line);
      if (value != null) {
        subtotal = value;
        subtotalLine = line;
      }
      return;
    }
    if (!amounts.length) return;
    const mismatch = quantityRateMismatch(line, amounts);
    if (mismatch) {
      flags.push({
        line,
        issue: 'Line total does not match quantity times rate',
        note: `Quantity times rate is ${exactAmount(mismatch.expected)} but the line states ${exactAmount(mismatch.actual)} (${exactAmount(mismatch.expected)} vs ${exactAmount(mismatch.actual)}).`,
        severity: 'high',
      });
    }
    items.push({ line, cents: amounts[amounts.length - 1] });
  });

  const sumCents = items.length ? items.reduce((total, item) => total + item.cents, 0) : null;
  const statedCents = stated != null ? stated : subtotal;
  const statedLabel = stated != null ? statedLine : subtotalLine;
  if (statedCents != null && sumCents != null && sumCents !== statedCents) {
    flags.unshift({
      line: statedLabel,
      issue: 'Total does not match line items',
      note: `Line items add up to ${exactAmount(sumCents)} but the stated total is ${exactAmount(statedCents)} (${exactAmount(sumCents)} vs ${exactAmount(statedCents)}).`,
      severity: 'high',
    });
  }

  return {
    flags,
    sumCents,
    statedCents,
    itemCount: items.length,
  };
}

const HEADING_LINES = new Set([
  'scope of work', 'scope', 'inclusions', 'inclusion', 'exclusions', 'exclusion',
  'notes', 'note', 'terms', 'terms and conditions', 'proposal', 'estimate', 'bid',
  'quote', 'quotation', 'description', 'line items', 'overview', 'summary', 'project',
  'work to be performed', 'labor', 'materials', 'material', 'description of work',
  'specifications', 'specs', 'conditions', 'payment terms', 'warranty',
  'prepared for', 'prepared by', 'contractor', 'customer', 'homeowner',
  'job address', 'address', 'location', 'date', 'phone', 'email',
  'clarifications', 'assumptions', 'alternates', 'options', 'base bid',
  'schedule', 'timeline', 'qualifications', 'roofing', 'roofing bid',
  'kitchen', 'kitchen remodel', 'bathroom', 'bathroom remodel', 'bath remodel',
  'framing', 'addition', 'room addition', 'proposal for', 'estimate for',
  'bid proposal', 'work included', 'work excluded', 'general conditions',
  'roof replacement',
]);

const SCOPE_FILLER = new Set([
  'and', 'the', 'of', 'a', 'an', 'to', 'for', 'with', 'on', 'in', 'per',
  'including', 'included', 'incl', 'include', 'includes', 'all', 'job', 'ls',
  'each', 'ea', 'off', 'from', 'at', 'by', 'or', 'be', 'is', 'are',
  'existing', 'new', 'complete',
]);

const SCOPE_GENERIC = new Set([
  'labor', 'material', 'work', 'supply', 'tax', 'fee', 'cost', 'item',
  'service', 'general', 'misc', 'miscellaneous', 'price', 'amount', 'lump',
  'sum', 'bid', 'job', 'install', 'replace',
]);

const SCOPE_BLOCKING = new Set([
  'remove', 'tear', 'strip', 'demo', 'demolish', 'repair', 'dispose', 'exclude',
]);

function stripDecor(line) {
  return String(line || '').trim().replace(/^(?:[-*•]+\s+)+/, '').trim();
}

function isAllCapsTitle(line) {
  const letters = line.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  if (line !== line.toUpperCase()) return false;
  return line.trim().split(/\s+/).length <= 10;
}

function isHeading(line) {
  const trimmed = stripDecor(line);
  if (!trimmed) return true;
  if (/^[-=_*#.\s]+$/.test(trimmed)) return true;
  if (dollarAmounts(trimmed).length) return false;
  if (/@/.test(trimmed) || /\b\d{3}[-.)\s]\d{3}[-.\s]\d{4}\b/.test(trimmed)) return true;
  const text = trimmed.replace(/[:.\s]+$/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (HEADING_LINES.has(text)) return true;
  if (/:\s*$/.test(trimmed) && trimmed.split(/\s+/).length <= 8) return true;
  if (isAllCapsTitle(trimmed)) return true;
  return false;
}

function scopeLabelFromLine(line) {
  const trimmed = stripDecor(line);
  if (!trimmed) return null;
  if (isTotalLine(trimmed) || isSubtotalLine(trimmed) || isHeading(line)) return null;
  const priced = dollarAmounts(trimmed).length > 0;
  const bullet = /^\s*[-*•]/.test(String(line || ''));
  const marked = /^(?:includes?|including|excludes?|excluding)\b/i.test(trimmed);
  const numbered = /^\d+[.)]\s+\S/.test(trimmed);
  if (!priced && !bullet && !marked && !numbered) return null;
  let cut = trimmed.split('$')[0];
  if (/^(?:excludes?|excluding)\b/i.test(cut)) cut = cut.replace(/^(?:excludes?|excluding)\b/i, 'exclude ');
  else cut = cut.replace(/^(?:includes?|including)\b/i, ' ');
  cut = cut.replace(/^(?:\d+|[A-Za-z])[.)]\s+/, ' ');
  cut = cut.replace(/[.\-–—_]{2,}/g, ' ');
  cut = cut.replace(/\b(?:hr|hrs|hours|hour|ea|each|ls|sf|sq|sh|sheets|lf|cy|ton|tons|day|days|wk|wks|week|weeks|sqft|square|squares)\b/gi, ' ');
  cut = cut.replace(/\d+(?:\.\d+)?/g, ' ');
  const label = cut.replace(/\s+/g, ' ').trim().toLowerCase();
  if (label.length < 3) return null;
  if (!priced && HEADING_LINES.has(label)) return null;
  return label;
}

function listScopeLabels(text) {
  const seen = new Set();
  const labels = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const label = scopeLabelFromLine(line);
    if (!label || seen.has(label)) return;
    seen.add(label);
    labels.push(label);
  });
  return labels;
}

function stripPlural(word) {
  if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function canonicalTokens(label) {
  let text = String(label || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const replacements = [
    [/\bhip and ridge caps?\b/g, 'ridgecap'],
    [/\bridge caps?\b/g, 'ridgecap'],
    [/\bhip and ridges?\b/g, 'ridgecap'],
    [/\bpipe jacks?\b/g, 'pipeboot'],
    [/\bpipe boots?\b/g, 'pipeboot'],
    [/\blead jacks?\b/g, 'pipeboot'],
    [/\bvent boots?\b/g, 'pipeboot'],
    [/\bsynthetic underlayments?\b/g, 'underlayment'],
    [/\broofing felts?\b/g, 'underlayment'],
    [/\btar papers?\b/g, 'underlayment'],
    [/\bfelts?\b/g, 'underlayment'],
    [/\bdemolition\b/g, 'demo'],
    [/\bdemolish\b/g, 'demo'],
    [/\bdumpsters?\b/g, 'haul'],
    [/\bdisposal\b/g, 'haul'],
    [/\bdebris\b/g, 'haul'],
    [/\bcounter tops?\b/g, 'countertop'],
    [/\bcountertops?\b/g, 'countertop'],
    [/\bhook ups?\b/g, 'hookup'],
    [/\binstalled\b/g, 'install'],
    [/\binstallation\b/g, 'install'],
  ];
  replacements.forEach(([pattern, to]) => {
    text = text.replace(pattern, to);
  });
  return text.split(' ').map(stripPlural).filter((token) => token && !SCOPE_FILLER.has(token) && !/^\d+$/.test(token));
}

function sameTokenSet(left, right) {
  if (left.length !== right.length || !left.length) return false;
  const other = new Set(right);
  return left.every((token) => other.has(token));
}

function orderedSubset(short, long) {
  let index = 0;
  for (let i = 0; i < long.length; i += 1) {
    if (long[i] === short[index]) index += 1;
    if (index === short.length) return true;
  }
  return false;
}

function extrasAllowed(token, longTokens) {
  const extras = longTokens.filter((extra) => extra !== token);
  if (extras.some((extra) => SCOPE_BLOCKING.has(extra))) return false;
  if (!SCOPE_GENERIC.has(token)) return true;
  return extras.every((extra) => SCOPE_GENERIC.has(extra));
}

function sameScope(left, right) {
  const a = canonicalTokens(left);
  const b = canonicalTokens(right);
  if (!a.length || !b.length) return false;
  if (a.join(' ') === b.join(' ')) return true;
  if (sameTokenSet(a, b)) return true;
  const short = a.length <= b.length ? a : b;
  const long = a.length <= b.length ? b : a;
  if (!orderedSubset(short, long)) return false;
  const shortSet = new Set(short);
  if (long.some((token) => SCOPE_BLOCKING.has(token) && !shortSet.has(token))) return false;
  if (short.length >= 2) return true;
  return extrasAllowed(short[0], long);
}

function unmatchedLabels(source, other) {
  const used = new Set();
  const unmatched = [];
  source.forEach((label) => {
    let found = -1;
    for (let index = 0; index < other.length; index += 1) {
      if (used.has(index)) continue;
      if (sameScope(label, other[index])) {
        found = index;
        break;
      }
    }
    if (found >= 0) used.add(found);
    else unmatched.push(label);
  });
  return { unmatched, used };
}

function compareBids(bidA, bidB, side) {
  const a = checkBidArithmetic(bidA);
  const b = checkBidArithmetic(bidB);
  const aValue = a.statedCents != null ? a.statedCents : a.sumCents;
  const bValue = b.statedCents != null ? b.statedCents : b.sumCents;
  const flags = [
    ...a.flags.map((flag) => ({ ...flag, line: `Bid A: ${flag.line}` })),
    ...b.flags.map((flag) => ({ ...flag, line: `Bid B: ${flag.line}` })),
  ];
  const comparison = {
    bidACents: aValue,
    bidBCents: bValue,
    bidASumCents: a.sumCents,
    bidBSumCents: b.sumCents,
    bidAStatedCents: a.statedCents,
    bidBStatedCents: b.statedCents,
    differenceCents: null,
    higher: null,
  };
  if (aValue != null && bValue != null) {
    comparison.differenceCents = Math.abs(aValue - bValue);
    comparison.higher = aValue === bValue ? 'tie' : aValue > bValue ? 'a' : 'b';
    if (aValue !== bValue) {
      const higher = comparison.higher === 'a' ? 'A' : 'B';
      flags.unshift({
        line: 'Comparison',
        issue: 'Bid totals differ',
        note: `Bid A ${exactAmount(aValue)} vs Bid B ${exactAmount(bValue)}. Bid ${higher} is higher by ${exactAmount(comparison.differenceCents)}.`,
        severity: 'high',
      });
    }
  }
  const labelsA = listScopeLabels(bidA);
  const labelsB = listScopeLabels(bidB);
  const fromA = unmatchedLabels(labelsA, labelsB);
  const fromB = unmatchedLabels(labelsB, labelsA);
  fromA.unmatched.slice(0, 8).forEach((label) => {
    flags.push({
      line: `Bid A only: ${label}`,
      issue: 'Scope not in the other bid',
      note: 'Check whether bid B includes this work. It is written on bid A and did not match a line on bid B.',
      severity: 'medium',
    });
  });
  fromB.unmatched.slice(0, 8).forEach((label) => {
    flags.push({
      line: `Bid B only: ${label}`,
      issue: 'Scope not in the other bid',
      note: 'Check whether bid A includes this work. It is written on bid B and did not match a line on bid A.',
      severity: 'medium',
    });
  });

  const missedA = findMissedItems(bidA, { side });
  const missedB = findMissedItems(bidB, { side });
  missedA.flags.forEach((flag) => flags.push({ ...flag, line: `Bid A: ${flag.line}` }));
  missedB.flags.forEach((flag) => flags.push({ ...flag, line: `Bid B: ${flag.line}` }));

  let summary = 'Compared the two bids.';
  if (aValue != null && bValue != null) {
    summary = aValue === bValue
      ? `Both bids come to ${exactAmount(aValue)}.`
      : `Bid A is ${exactAmount(aValue)} and Bid B is ${exactAmount(bValue)}.`;
  }
  const tradeNotes = [];
  if (missedA.checked > 0) {
    tradeNotes.push(missedA.flags.length
      ? `Bid A looks like ${missedA.tradeLabel}. Check whether the common items flagged below are included.`
      : `Bid A looks like ${missedA.tradeLabel}. The common items we check are written down.`);
  }
  if (missedB.checked > 0) {
    tradeNotes.push(missedB.flags.length
      ? `Bid B looks like ${missedB.tradeLabel}. Check whether the common items flagged below are included.`
      : `Bid B looks like ${missedB.tradeLabel}. The common items we check are written down.`);
  }
  if (tradeNotes.length) summary = `${summary} ${tradeNotes.join(' ')}`;
  const questions = [
    'Which scope items are in one bid and missing from the other?',
    'Are allowances, permits, and disposal included in both totals?',
    'Do both bids use the same units for labor?',
  ];
  [...missedA.questions, ...missedB.questions].forEach((question) => {
    if (!questions.includes(question)) questions.push(question);
  });
  return {
    flags,
    summary,
    questions,
    comparison,
    side: side === 'sending' ? 'sending' : 'receiving',
  };
}

module.exports = {
  exactAmount,
  checkBidArithmetic,
  compareBids,
  listScopeLabels,
};
