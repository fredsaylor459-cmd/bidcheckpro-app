'use strict';

const { findMissedItems } = require('./missed-items');

function exactAmount(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const withCommas = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (rem === 0) return `${sign}$${withCommas}`;
  return `${sign}$${withCommas}.${String(rem).padStart(2, '0')}`;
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

function isPhaseSubtotalLine(line) {
  return /^\s*phase\s+\d+\b/i.test(line) && /\bsubtotal\b/i.test(line);
}

function isDocumentSubtotalLine(line) {
  return /^\s*subtotal\b/i.test(line);
}

function isSubtotalLine(line) {
  return isDocumentSubtotalLine(line) || isPhaseSubtotalLine(line);
}

function isOptionalLine(line) {
  return /^\s*(?:optional|alternate|alternates|add(?:\s*on)?|add\.?)\b/i.test(line);
}

function isUnitRateOnly(line, amounts) {
  if (!amounts || amounts.length !== 1) return false;
  return /\/\s*(?:sheet|sf|sq\.?\s*ft|sq|hr|hour|lf|ea|each)\b/i.test(line);
}

function parseQty(text) {
  const match = String(text || '').trim().match(/^(\d+)(?:\.(\d{1,6}))?$/);
  if (!match) return null;
  const frac = match[2] || '';
  const scale = 10 ** frac.length;
  const scaled = Number(match[1]) * scale + Number(frac || 0);
  if (!Number.isSafeInteger(scaled) || scaled <= 0) return null;
  return { scaled, scale };
}

function extendOnce(qty, rateCents, useRemainder) {
  const sign = rateCents < 0 ? -1 : 1;
  const product = BigInt(qty.scaled) * BigInt(Math.abs(rateCents));
  const scale = BigInt(qty.scale);
  let rounded;
  if (useRemainder) {
    const quotient = product / scale;
    const remainder = product % scale;
    rounded = quotient + (remainder * 2n >= scale ? 1n : 0n);
  } else {
    rounded = (product + scale / 2n) / scale;
  }
  const cents = Number(rounded);
  return sign < 0 ? -cents : cents;
}

function extendCents(qtyText, rateCents) {
  const qty = parseQty(qtyText);
  if (!qty || !Number.isSafeInteger(rateCents)) return null;
  const a = extendOnce(qty, rateCents, false);
  const b = extendOnce(qty, rateCents, true);
  return { a, b, agree: a === b, cents: a === b ? a : null };
}

function sumPass(values) {
  if (!values.length) return { agree: true, cents: null };
  let forward = 0;
  for (let i = 0; i < values.length; i += 1) forward += values[i];
  let backward = 0;
  for (let i = values.length - 1; i >= 0; i -= 1) backward += values[i];
  return { agree: forward === backward, cents: forward === backward ? forward : null, forward, backward };
}

function isTaxLine(line) {
  return /^\s*(sales\s+tax|tax|vat)\b/i.test(line);
}

function isScheduleHeading(line) {
  return /^\s*(payment\s+schedule|draw\s+schedule|schedule\s+of\s+payments|progress\s+payments)\s*:?\s*$/i.test(line);
}

function percentOfCents(totalCents, percentText) {
  const match = String(percentText || '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match || !Number.isInteger(totalCents)) return null;
  const frac = match[2] || '';
  const scale = 10 ** frac.length;
  const pct = Number(match[1]) * scale + Number(frac || 0);
  if (!Number.isSafeInteger(pct) || pct < 0 || pct > 100 * scale) return null;
  const numerator = BigInt(totalCents) * BigInt(pct);
  const denom = BigInt(100 * scale);
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  return Number((neg ? -1n : 1n) * ((abs + denom / 2n) / denom));
}

function isPaymentLine(line) {
  const head = line.split('$')[0];
  return /^\s*(?:\d{1,3}(?:\.\d+)?\s*%\s*)?(?:initial\s+|down\s+)?(?:deposit|down\s*payment|draw(?:\s+\d+)?|progress\s+payment|final\s+payment|payment\s+\d+|due\s+at\s+signing|due\s+on\s+signing|due\s+before|upon\s+signing|at\s+signing|before\s+work|pay\s+in\s+full|paid\s+in\s+full|payment\s+in\s+full|full\s+payment|pay\s+all|entire\s+amount)\b/i.test(head)
    || /^\s*100\s*(?:%|percent)/i.test(head);
}

function percentFee(line, amounts) {
  if (!amounts || amounts.length !== 1) return null;
  if (!/\b(fee|overhead|profit|markup)\b/i.test(line)) return null;
  const match = line.match(/(\d{1,3}(?:\.\d{1,2})?)\s*%/);
  if (!match) return null;
  let basis = 'all';
  if (/\b(?:of|on)\s+(?:labor\s+and\s+materials?|materials?\s+and\s+labor)\b/i.test(line)) basis = 'both';
  else if (/\b(?:of|on)\s+labor\b/i.test(line)) basis = 'labor';
  else if (/\b(?:of|on)\s+materials?\b/i.test(line)) basis = 'materials';
  return { percent: match[1], cents: amounts[0], basis };
}

function feeBaseItems(items, basis) {
  if (basis === 'labor') return items.filter((item) => /\blabor\b/i.test(item.line));
  if (basis === 'materials') return items.filter((item) => /\bmaterials?\b/i.test(item.line));
  if (basis === 'both') return items.filter((item) => /\blabor\b/i.test(item.line) || /\bmaterials?\b/i.test(item.line));
  return items;
}

function needsExtensionCheck(line, amounts) {
  if (!amounts || !amounts.length) return false;
  return /(?:@|x|×)\s*\$/i.test(line) || /\$\s*[\d,.]+\s*\/\s*(?:hr|hour|sq|sf|sheet)\b/i.test(line);
}

function lineExtension(line, amounts) {
  const atMatch = line.match(/(\d+(?:\.\d+)?)(?:\s+[a-z][a-z0-9/-]*){0,4}\s*(?:@|x|×)\s*\$/i);
  const firstDollar = line.indexOf('$');
  let qtyText = atMatch ? atMatch[1] : null;
  if (!qtyText && firstDollar >= 0) {
    const head = line.slice(0, firstDollar).replace(/(?:\(\s*)?[-−]?\s*$/, '');
    const qtyMatch = head.match(/(\d+(?:\.\d+)?)\s*(?:hrs?|hours?|hour|ea|each|ls|sf|sq|sh|sheets?|lf|cy|ton|tons|day|days|wk|wks|week|weeks)?\s*(?:@|x|×)?\s*$/i);
    if (qtyMatch) qtyText = qtyMatch[1];
  }
  if (!qtyText || amounts.length < 2) {
    if (needsExtensionCheck(line, amounts)) return { unverified: true };
    return null;
  }
  const qty = Number(qtyText);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) {
    return needsExtensionCheck(line, amounts) ? { unverified: true } : null;
  }
  const extended = extendCents(qtyText, amounts[amounts.length - 2]);
  if (!extended || !extended.agree) {
    return { unverified: !extended, disagree: Boolean(extended && !extended.agree) };
  }
  return {
    disagree: false,
    unverified: false,
    expected: extended.cents,
    actual: amounts[amounts.length - 1],
  };
}

function checkBidArithmetic(text) {
  const rawLines = String(text || '').split(/\r?\n/);
  const flags = [];
  const items = [];
  const beforeSubtotal = [];
  const payments = [];
  const unverified = [];
  let stated = null;
  let statedLine = null;
  let subtotal = null;
  let subtotalLine = null;
  let tax = null;
  let seenSubtotal = false;
  let inSchedule = false;
  let extensionProblem = false;
  let sumProblem = false;
  let scheduleProblem = false;
  let scheduleChecked = false;
  const percentPayments = [];
  let phaseItems = [];

  rawLines.forEach((raw) => {
    const line = raw.trim();
    if (!line) {
      inSchedule = false;
      return;
    }
    if (isScheduleHeading(line)) {
      inSchedule = true;
      return;
    }
    const amounts = dollarAmounts(line);
    if (isTotalLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : bareAmount(line);
      if (value != null) {
        stated = value;
        statedLine = line;
      }
      return;
    }
    if (isPhaseSubtotalLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : bareAmount(line);
      if (value != null && phaseItems.length) {
        const phaseSum = sumPass(phaseItems);
        if (!phaseSum.agree || phaseSum.cents == null) {
          sumProblem = true;
          flags.push({
            line,
            issue: 'Math passes disagree',
            note: 'The line totals in this phase were added twice, and the two passes do not agree.',
            severity: 'high',
            kind: 'math_check',
          });
        } else if (phaseSum.cents !== value) {
          sumProblem = true;
          flags.push({
            line,
            issue: 'Subtotal does not match line items',
            note: `Line items in this phase add up to ${exactAmount(phaseSum.cents)} but the phase subtotal is ${exactAmount(value)} (${exactAmount(phaseSum.cents)} vs ${exactAmount(value)}).`,
            severity: 'high',
            kind: 'math_check',
          });
        }
      }
      phaseItems = [];
      return;
    }
    if (isDocumentSubtotalLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : bareAmount(line);
      if (value != null) {
        subtotal = value;
        subtotalLine = line;
        seenSubtotal = true;
      }
      return;
    }
    if (isTaxLine(line)) {
      const value = amounts.length ? amounts[amounts.length - 1] : null;
      if (value != null) tax = value;
      return;
    }
    if (isOptionalLine(line) || isUnitRateOnly(line, amounts)) return;
    const payment = inSchedule || isPaymentLine(line);
    if (payment) {
      const percentMatch = line.match(/(\d{1,3}(?:\.\d{1,2})?)\s*%/);
      if (amounts.length) payments.push({ line, cents: amounts[amounts.length - 1] });
      else if (percentMatch) percentPayments.push({ line, percent: percentMatch[1] });
      return;
    }
    if (!amounts.length) return;
    const fee = percentFee(line, amounts);
    if (fee) {
      const baseItems = feeBaseItems(items, fee.basis);
      const base = sumPass(baseItems.map((item) => item.cents));
      const expected = baseItems.length && base.agree && base.cents != null ? percentOfCents(base.cents, fee.percent) : null;
      const basisLabel = fee.basis === 'labor'
        ? 'the labor lines'
        : (fee.basis === 'materials'
          ? 'the material lines'
          : (fee.basis === 'both' ? 'the labor and material lines' : 'the lines before this fee'));
      if (!baseItems.length && fee.basis !== 'all') {
        extensionProblem = true;
        const named = fee.basis === 'labor' ? 'labor' : (fee.basis === 'materials' ? 'material' : 'labor or material');
        flags.push({
          line,
          issue: 'Percent fee could not be checked',
          note: `No ${named} lines were found.`,
          severity: 'medium',
          kind: 'math_check',
        });
      } else if (expected == null) {
        extensionProblem = true;
        unverified.push(line);
      } else if (expected !== fee.cents) {
        extensionProblem = true;
        flags.push({
          line,
          issue: 'Percent fee does not match',
          note: `${fee.percent}% of ${basisLabel} is ${exactAmount(expected)} but the line states ${exactAmount(fee.cents)} (${exactAmount(expected)} vs ${exactAmount(fee.cents)}).`,
          severity: 'high',
          kind: 'math_check',
        });
      }
      items.push({ line, cents: fee.cents });
      phaseItems.push(fee.cents);
      if (!seenSubtotal) beforeSubtotal.push(fee.cents);
      return;
    }
    const extension = lineExtension(line, amounts);
    if (extension && extension.unverified) {
      extensionProblem = true;
      unverified.push(line);
    } else if (extension && extension.disagree) {
      extensionProblem = true;
      flags.push({
        line,
        issue: 'Math passes disagree',
        note: 'Quantity times unit price was calculated two ways in integer cents, and the two passes do not agree. This line was not marked checked.',
        severity: 'high',
        kind: 'math_check',
      });
    } else if (extension && extension.expected !== extension.actual) {
      extensionProblem = true;
      flags.push({
        line,
        issue: 'Line total does not match quantity times rate',
        note: `Quantity times rate is ${exactAmount(extension.expected)} but the line states ${exactAmount(extension.actual)} (${exactAmount(extension.expected)} vs ${exactAmount(extension.actual)}). Both passes agree with each other and disagree with this line.`,
        severity: 'high',
        kind: 'math_check',
      });
    }
    const cents = amounts[amounts.length - 1];
    items.push({ line, cents });
    phaseItems.push(cents);
    if (!seenSubtotal) beforeSubtotal.push(cents);
  });

  const itemSum = sumPass(items.map((item) => item.cents));
  const beforeSum = sumPass(beforeSubtotal);
  if (!itemSum.agree || !beforeSum.agree) {
    sumProblem = true;
    flags.push({
      line: 'Math',
      issue: 'Math passes disagree',
      note: 'The line totals were added twice, front to back and back to front, and the two passes do not agree.',
      severity: 'high',
      kind: 'math_check',
    });
  }

  const taxCents = tax == null ? 0 : tax;
  const workCents = itemSum.agree && itemSum.cents != null ? itemSum.cents + taxCents : null;
  const statedCents = stated != null ? stated : subtotal;

  if (subtotal != null && stated != null && beforeSum.agree && beforeSum.cents != null && beforeSum.cents !== subtotal) {
    sumProblem = true;
    flags.push({
      line: subtotalLine,
      issue: 'Subtotal does not match line items',
      note: `Line items before the subtotal add up to ${exactAmount(beforeSum.cents)} but the subtotal is ${exactAmount(subtotal)} (${exactAmount(beforeSum.cents)} vs ${exactAmount(subtotal)}).`,
      severity: 'high',
      kind: 'math_check',
    });
  }

  if (items.length && stated != null && workCents != null && workCents !== stated) {
    sumProblem = true;
    flags.unshift({
      line: statedLine,
      issue: 'Total does not match line items',
      note: `Line items add up to ${exactAmount(workCents)} but the stated total is ${exactAmount(stated)} (${exactAmount(workCents)} vs ${exactAmount(stated)}).`,
      severity: 'high',
      kind: 'math_check',
    });
  } else if (stated == null && subtotal != null && itemSum.agree && itemSum.cents != null && items.length && itemSum.cents + taxCents !== subtotal) {
    sumProblem = true;
    flags.unshift({
      line: subtotalLine,
      issue: 'Total does not match line items',
      note: `Line items add up to ${exactAmount(itemSum.cents + taxCents)} but the stated total is ${exactAmount(subtotal)} (${exactAmount(itemSum.cents + taxCents)} vs ${exactAmount(subtotal)}).`,
      severity: 'high',
      kind: 'math_check',
    });
  }

  if (percentPayments.length && stated == null) {
    scheduleProblem = true;
    flags.push({
      line: percentPayments[0].line,
      issue: 'Payment schedule has no dollar amount',
      note: 'This payment schedule is written in percents, and the bid has no total to check them against. It was not marked checked.',
      severity: 'medium',
      kind: 'math_check',
    });
  } else {
    percentPayments.forEach((entry) => {
      const cents = percentOfCents(stated, entry.percent);
      if (!Number.isInteger(cents)) scheduleProblem = true;
      else payments.push({ line: entry.line, cents });
    });
  }

  if (payments.length >= 2 && stated != null) {
    scheduleChecked = true;
    const paySum = sumPass(payments.map((payment) => payment.cents));
    if (!paySum.agree || paySum.cents !== stated) {
      scheduleProblem = true;
      const shown = paySum.agree ? paySum.cents : paySum.forward;
      flags.push({
        line: payments[0].line,
        issue: 'Payment schedule does not match the total',
        note: `The payment lines add up to ${exactAmount(shown)} but the stated total is ${exactAmount(stated)} (${exactAmount(shown)} vs ${exactAmount(stated)}).`,
        severity: 'high',
        kind: 'math_check',
      });
    }
  }

  if (unverified.length) {
    flags.push({
      line: unverified[0],
      issue: 'Line math could not be read',
      note: `These lines look like quantity times price, but they could not be checked: ${unverified.join('; ')}.`,
      severity: 'medium',
      kind: 'math_check',
    });
  }

  const hadNumbers = items.length > 0 || stated != null || subtotal != null;
  const sumCompared = statedCents != null && !sumProblem && itemSum.agree && items.length > 0;
  const checkedTwice = hadNumbers && !extensionProblem && sumCompared && !scheduleProblem;
  if (checkedTwice) {
    const scheduleNote = scheduleChecked
      ? ' The payment schedule was added the same way and matches the total.'
      : '';
    flags.push({
      line: 'Math',
      issue: 'Checked twice',
      note: `Quantity times unit price, and the line totals against the subtotal, tax, and grand total, were each calculated twice in integer cents. Both passes agree with this bid.${scheduleNote}`,
      severity: 'low',
      kind: 'math_check',
    });
  }

  return {
    flags,
    sumCents: items.length && itemSum.agree ? itemSum.cents + taxCents : null,
    statedCents,
    itemCount: items.length,
    checkedTwice,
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
  'existing', 'new', 'complete', 'kitchen', 'bath', 'bathroom',
]);

const SCOPE_GENERIC = new Set([
  'labor', 'material', 'work', 'supply', 'tax', 'fee', 'cost', 'item',
  'service', 'general', 'misc', 'miscellaneous', 'price', 'amount', 'lump',
  'sum', 'bid', 'job', 'install', 'replace',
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
  let text = String(label || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const replacements = [
    [/\bhip and ridge caps?\b/g, 'ridgecap'],
    [/\bhipandridge\b/g, 'ridgecap'],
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
    [/\bpainting\b/g, 'paint'],
    [/\bpainted\b/g, 'paint'],
    [/\btear\s+outs?\b/g, 'demo'],
    [/\btearout\b/g, 'demo'],
    [/\bboxes\b/g, 'cabinet'],
  ];
  replacements.forEach(([pattern, to]) => {
    text = text.replace(pattern, to);
  });
  return text.split(' ').map(stripPlural).filter((token) => token && !SCOPE_FILLER.has(token) && !/^\d+$/.test(token));
}

const VERB_PREFIX = new Set(['install', 'replace', 'supply']);
const SCOPE_MODIFIER = new Set([
  'shaker', 'maple', 'oak', 'cherry', 'white', 'gray', 'grey', 'stained', 'stain', 'builder', 'grade', 'standard',
  'quartz', 'granite', 'marble', 'porcelain', 'ceramic', 'laminate', 'corian', 'butcher',
]);

function partKey(part) {
  let tokens = canonicalTokens(part);
  const only = tokens.includes('only');
  if (!only) {
    const rest = tokens.filter((token) => !VERB_PREFIX.has(token));
    if (rest.length) tokens = rest;
    tokens = tokens.filter((token) => !SCOPE_MODIFIER.has(token));
  }
  if (!tokens.length) return '';
  return tokens.slice().sort().join(' ');
}

function displayPart(part) {
  return part
    .replace(/\bhipandridge\b/g, 'hip and ridge')
    .replace(/\biceandwater\b/g, 'ice and water')
    .replace(/\bpeelandstick\b/g, 'peel and stick');
}

function splitScopeParts(label) {
  let text = String(label || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/&/g, ' and ');
  const excluded = /^(?:excludes?|excluding)\b/.test(text);
  if (excluded) text = text.replace(/^(?:excludes?|excluding)\b\s*/, '');
  text = text.replace(/\bstep and counter flashings?\b/g, 'step flashing and counter flashing');
  text = text.replace(/\bhip and ridge caps?\b/g, 'hipandridge');
  text = text.replace(/\bhip and ridges?\b/g, 'hipandridge');
  text = text.replace(/\bice and water shields?\b/g, 'iceandwater');
  text = text.replace(/\bice and waters?\b/g, 'iceandwater');
  text = text.replace(/\bpeel and sticks?\b/g, 'peelandstick');
  text = text.replace(/\bdemo\s+(?:the\s+)?(?:kitchen|bath|bathroom|room)\b/g, 'demo and haul');
  const supplyInstall = text.match(/^(.*?)\s+supply and install$/);
  if (supplyInstall && supplyInstall[1].trim()) {
    const nouns = supplyInstall[1].split(/\s+and\s+/).map((part) => part.trim()).filter(Boolean);
    if (nouns.length) {
      text = nouns.flatMap((noun) => [`${noun} supply`, `${noun} install`]).join(' and ');
    }
  }
  const parts = text
    .split(/\s*,\s*|\s+and\s+/)
    .map((part) => part.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((part) => part && part !== 'exclude')
    .map((part) => (excluded && !part.startsWith('exclude ') ? `exclude ${part}` : part));
  return parts.filter((part) => partKey(part));
}

function scopePieces(text) {
  const pieces = [];
  listScopeLabels(text).forEach((label) => {
    splitScopeParts(label).forEach((part) => {
      pieces.push({ label, part, key: partKey(part) });
    });
  });
  return pieces;
}

function unmatchedPieces(source, other) {
  const keys = new Set(other.map((piece) => piece.key).filter(Boolean));
  return source.filter((piece) => !piece.key || !keys.has(piece.key));
}

function describeUnmatched(unmatched, allPieces) {
  const byLabel = new Map();
  unmatched.forEach((piece) => {
    if (!byLabel.has(piece.label)) byLabel.set(piece.label, []);
    byLabel.get(piece.label).push(piece);
  });
  const lines = [];
  byLabel.forEach((pieces, label) => {
    const total = allPieces.filter((piece) => piece.label === label).length;
    if (pieces.length === total) lines.push(label);
    else pieces.forEach((piece) => lines.push(displayPart(piece.part)));
  });
  return lines;
}

function workPieces(text) {
  return scopePieces(text).filter((piece) => !isPaymentLine(piece.label));
}

function pricedRows(text) {
  const rows = [];
  String(text || '').split(/\r?\n/).forEach((original) => {
    if (isPaymentLine(stripDecor(original)) || isScheduleHeading(stripDecor(original))) return;
    const label = scopeLabelFromLine(original);
    if (!label) return;
    const parts = splitScopeParts(label);
    const amounts = dollarAmounts(stripDecor(original));
    const cents = amounts.length ? amounts[amounts.length - 1] : null;
    const single = parts.length === 1;
    parts.forEach((part) => {
      rows.push({
        key: partKey(part),
        part,
        cents: single ? cents : null,
        single,
        line: stripDecor(original).trim(),
      });
    });
  });
  return rows;
}

function priceGaps(missing, sourceRows) {
  const added = [];
  const unpriced = [];
  const used = new Set();
  missing.forEach((piece) => {
    let found = -1;
    for (let index = 0; index < sourceRows.length; index += 1) {
      if (used.has(index)) continue;
      const row = sourceRows[index];
      if (row.key === piece.key && row.single && Number.isInteger(row.cents)) {
        found = index;
        break;
      }
    }
    if (found < 0) {
      unpriced.push(displayPart(piece.part));
      return;
    }
    used.add(found);
    added.push({
      label: displayPart(piece.part),
      cents: sourceRows[found].cents,
      sourceLine: sourceRows[found].line,
    });
  });
  return { added, unpriced };
}

function sharesUnmatchedToken(unmatched, otherPieces) {
  return unmatched.some((piece) => {
    const tokens = new Set(String(piece.key || '').split(' ').filter((token) => token && !SCOPE_GENERIC.has(token)));
    return otherPieces.some((other) => {
      if (!other.key || other.key === piece.key) return false;
      return String(other.key).split(' ').some((token) => tokens.has(token));
    });
  });
}

function applesToApples(bidA, bidB, baseA, baseB) {
  const rowsA = pricedRows(bidA);
  const rowsB = pricedRows(bidB);
  const piecesA = workPieces(bidA);
  const piecesB = workPieces(bidB);
  const missingFromA = unmatchedPieces(piecesB, piecesA);
  const missingFromB = unmatchedPieces(piecesA, piecesB);
  const uncertain = sharesUnmatchedToken(missingFromA, piecesA) || sharesUnmatchedToken(missingFromB, piecesB);
  const toA = uncertain ? { added: [], unpriced: missingFromA.map((piece) => displayPart(piece.part)) } : priceGaps(missingFromA, rowsB);
  const toB = uncertain ? { added: [], unpriced: missingFromB.map((piece) => displayPart(piece.part)) } : priceGaps(missingFromB, rowsA);
  const sumAdded = (rows) => rows.reduce((total, row) => total + row.cents, 0);
  return {
    adjustedACents: uncertain ? null : (Number.isInteger(baseA) ? baseA + sumAdded(toA.added) : null),
    adjustedBCents: uncertain ? null : (Number.isInteger(baseB) ? baseB + sumAdded(toB.added) : null),
    uncertain,
    addedToA: toA.added,
    addedToB: toB.added,
    unpricedOnA: toA.unpriced,
    unpricedOnB: toB.unpriced,
  };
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
  const apples = applesToApples(bidA, bidB, aValue, bValue);
  Object.assign(comparison, apples);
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
  if (apples.addedToA.length || apples.addedToB.length || apples.unpricedOnA.length || apples.unpricedOnB.length) {
    const parts = [];
    apples.addedToA.forEach((row) => {
      parts.push(`Added to bid A from bid B's line "${row.sourceLine}": ${row.label} ${exactAmount(row.cents)}.`);
    });
    apples.addedToB.forEach((row) => {
      parts.push(`Added to bid B from bid A's line "${row.sourceLine}": ${row.label} ${exactAmount(row.cents)}.`);
    });
    if (apples.uncertain) {
      parts.push('No apples-to-apples total is shown. Some lines may be the same work in different words, so a price was not added.');
    } else if (Number.isInteger(apples.adjustedACents) && Number.isInteger(apples.adjustedBCents) && (apples.addedToA.length || apples.addedToB.length)) {
      parts.push(`Apples-to-apples totals: bid A ${exactAmount(apples.adjustedACents)}, bid B ${exactAmount(apples.adjustedBCents)}.`);
    }
    const skipped = [...apples.unpricedOnA, ...apples.unpricedOnB];
    if (skipped.length) {
      parts.push(`No dollar amount was added for ${skipped.join(', ')} because the other bid does not price that item on its own line.`);
    }
    flags.push({
      line: 'Apples to apples',
      issue: 'Adjusted total from the other bid',
      note: parts.join(' '),
      severity: 'low',
      kind: 'compare',
    });
  }
  const piecesA = scopePieces(bidA);
  const piecesB = scopePieces(bidB);
  describeUnmatched(unmatchedPieces(piecesA, piecesB), piecesA).slice(0, 8).forEach((label) => {
    flags.push({
      line: `Bid A only: ${label}`,
      issue: 'Scope not in the other bid',
      note: 'Bid B does not show this work on a matching line. A combined line only covers the parts it names.',
      severity: 'medium',
    });
  });
  describeUnmatched(unmatchedPieces(piecesB, piecesA), piecesB).slice(0, 8).forEach((label) => {
    flags.push({
      line: `Bid B only: ${label}`,
      issue: 'Scope not in the other bid',
      note: 'Bid A does not show this work on a matching line. A combined line only covers the parts it names.',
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
      ? `Bid A looks like ${missedA.tradeLabel}. Not in this bid: the items flagged below.`
      : `Bid A looks like ${missedA.tradeLabel}. The items we check are written in the bid.`);
  }
  if (missedB.checked > 0) {
    tradeNotes.push(missedB.flags.length
      ? `Bid B looks like ${missedB.tradeLabel}. Not in this bid: the items flagged below.`
      : `Bid B looks like ${missedB.tradeLabel}. The items we check are written in the bid.`);
  }
  if (tradeNotes.length) summary = `${summary} ${tradeNotes.join(' ')}`;
  const questions = side === 'sending'
    ? [
      'Name the scope items that are in one bid and missing from the other.',
      'Say whether allowances, permits, and disposal are included in both totals.',
      'Use the same units for labor on both bids.',
    ]
    : [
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
  dollarAmounts,
  checkBidArithmetic,
  compareBids,
  listScopeLabels,
  applesToApples,
  extendCents,
};
