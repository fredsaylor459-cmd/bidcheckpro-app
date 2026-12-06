'use strict';

const { dollarAmounts, exactAmount } = require('./bid-math');
const { locateLine } = require('./cite');

const LOOKUPS = {
  CA: {
    name: 'California',
    board: 'Contractors State License Board',
    url: 'https://web.cslb.ca.gov/onlineservices/checklicenseII/checklicense.aspx',
  },
  FL: {
    name: 'Florida',
    board: 'Department of Business and Professional Regulation',
    url: 'https://www.myfloridalicense.com/wl11.asp',
  },
  AZ: {
    name: 'Arizona',
    board: 'Registrar of Contractors',
    url: 'https://azroc.my.site.com/AZRoc/s/contractor-search',
  },
  OR: {
    name: 'Oregon',
    board: 'Construction Contractors Board',
    url: 'https://www.ccb.state.or.us/search/',
  },
  WA: {
    name: 'Washington',
    board: 'Department of Labor and Industries',
    url: 'https://lni.wa.gov/licensing-permits/contractors/hiring-a-contractor/verify-contractor-tradesperson-business/',
  },
  TX: {
    name: 'Texas',
    board: 'Texas Department of Licensing and Regulation (some trades only; Texas does not issue a statewide roofing or general contractor license)',
    url: 'https://www.tdlr.texas.gov/LicenseSearch/',
  },
};

const CA_STATUTE = 'https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=BPC&sectionNum=7159.5';
const FL_STATUTE = 'https://www.flsenate.gov/laws/statutes/2025/489.126';
const TX_DEDUCTIBLE = 'https://www.tdi.texas.gov/Consumer/storms/roofing-and-insurance-know-the-law.html';

function zipState(zip) {
  const match = String(zip || '').match(/\b(\d{5})(?:-\d{4})?\b/);
  if (!match) return null;
  const prefix = Number(match[1].slice(0, 3));
  if (prefix >= 900 && prefix <= 961) return 'CA';
  if (prefix >= 320 && prefix <= 349) return 'FL';
  if ((prefix >= 750 && prefix <= 799) || prefix === 885) return 'TX';
  if (prefix >= 850 && prefix <= 865) return 'AZ';
  if (prefix >= 970 && prefix <= 979) return 'OR';
  if (prefix >= 980 && prefix <= 994) return 'WA';
  return null;
}

function textStates(text) {
  const found = [];
  if (/\bcalifornia\b/i.test(text)) found.push('CA');
  if (/\bflorida\b/i.test(text)) found.push('FL');
  if (/\btexas\b/i.test(text)) found.push('TX');
  if (/\barizona\b/i.test(text)) found.push('AZ');
  if (/\boregon\b/i.test(text)) found.push('OR');
  if (/\bwashington\b/i.test(text)) found.push('WA');
  const postal = String(text || '').match(/\b(AZ|CA|FL|OR|TX|WA)\s+\d{5}\b/);
  if (postal && !found.includes(postal[1])) found.push(postal[1]);
  return found;
}

function jobState(text, zip) {
  const named = textStates(text);
  const fromZip = zipState(zip) || zipState(text);
  if (named.length > 1) return { code: null, how: 'ambiguous' };
  if (named.length === 1 && fromZip && fromZip !== named[0]) return { code: null, how: 'ambiguous' };
  if (named.length === 1) return { code: named[0], how: 'the bid' };
  if (fromZip) return { code: fromZip, how: 'the ZIP code' };
  return { code: null, how: 'unknown' };
}

function licenseLookupsFor(state, text) {
  const none = {
    state: null,
    url: '',
    lookups: [],
    note: 'No state was clear on this bid, so there is no license-board link. This review did not look up a license and did not verify one.',
  };
  if (!state || !state.code) return none;
  if (state.code === 'TX') {
    const plumbing = /\bplumb/i.test(text || '');
    const electrical = /\b(electric|hvac|air conditioning)\b/i.test(text || '');
    const general = /\b(general contractor|framing|new build|whole house|turnkey|room addition)\b/i.test(text || '');
    const tradeHits = [plumbing, electrical].filter(Boolean).length;
    const lookups = [];
    const statewide = {
      board: 'Texas does not license roofers or general contractors statewide. Some trades are licensed by TDLR',
      url: 'https://www.tdlr.texas.gov/LicenseSearch/',
    };
    if (general || tradeHits !== 1) lookups.push(statewide);
    if (plumbing) {
      lookups.push({
        board: 'Texas State Board of Plumbing Examiners',
        url: 'https://www.tsbpe.texas.gov/',
      });
    }
    if (electrical) {
      lookups.push({
        board: 'Texas Department of Licensing and Regulation',
        url: 'https://www.tdlr.texas.gov/LicenseSearch/',
      });
    }
    if (!lookups.length) lookups.push(statewide);
    return {
      state: 'TX',
      name: 'Texas',
      board: lookups[0].board,
      url: lookups[0].url,
      lookups,
      note: 'Look the license up yourself. This review did not look up a license and did not verify one.',
    };
  }
  const row = LOOKUPS[state.code];
  if (!row) return none;
  return {
    state: state.code,
    name: row.name,
    board: row.board,
    url: row.url,
    lookups: [{ board: row.board, url: row.url }],
    note: `Look the license up yourself at the ${row.board}. This review did not look up a license and did not verify one.`,
  };
}

function licenseLookup(state, text) {
  return licenseLookupsFor(state, text);
}

function lineCents(line) {
  const amounts = dollarAmounts(line);
  if (!amounts.length) return null;
  return amounts[amounts.length - 1];
}

function cited(text, line) {
  return locateLine(text, line.trim()).where;
}

function roundPercent(totalCents, percent) {
  const [whole, frac = ''] = String(percent).split('.');
  const scale = 10 ** frac.length;
  const pct = Number(whole) * scale + Number(frac || 0);
  const numerator = BigInt(totalCents) * BigInt(pct);
  const denom = BigInt(100 * scale);
  const half = denom / 2n;
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  return Number((neg ? -1n : 1n) * ((abs + half) / denom));
}

function isFullUpFrontLine(line) {
  return /\b(pay in full|paid in full|payment in full|full payment)\b/i.test(line)
    || /\b(entire|whole)\s+(?:amount|balance|price|payment)\b/i.test(line)
    || /\b100\s*%/.test(line);
}

function paymentEntries(text) {
  const entries = [];
  let inSchedule = false;
  String(text || '').split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line) {
      inSchedule = false;
      return;
    }
    if (/^\s*(payment\s+schedule|draw\s+schedule|schedule\s+of\s+payments|progress\s+payments)\s*:?\s*$/i.test(line)) {
      inSchedule = true;
      return;
    }
    const labeled = /\b(deposit|down\s*payment|\d+\s*%\s*down|\$\s*[\d,.]+\s*down|down to start|half up\s*front|up\s*front|upfront|draw\s*\d+|payment in full|pay in full|paid in full|full payment|due at signing|due on signing|at signing|due before work|before work starts|balance on completion|entire amount|100\s*%)\b/i.test(line);
    if (!labeled && !inSchedule) return;
    if (/^\s*(grand\s+total|total|subtotal|sales\s+tax|tax)\b/i.test(line)) return;
    const cents = lineCents(line);
    const percent = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    const half = /\bhalf\b/i.test(line) && /\bup\s*front|upfront\b/i.test(line);
    entries.push({
      line,
      cents,
      percent: percent ? percent[1] : (half ? '50' : null),
      upfront: /\b(deposit|down\b|signing|before\s+work|pay\s+in\s+full|paid\s+in\s+full|payment\s+in\s+full|full payment|up\s*front|upfront|half|100\s*%|entire amount)\b/i.test(line),
      fullWords: isFullUpFrontLine(line) || /\b(due before work|before work starts)\b/i.test(line),
      final: /\b(final payment|upon completion|balance on completion)\b/i.test(line) && !/\bdown\b/i.test(line),
    });
  });
  return entries;
}

function upfrontCents(entry, totalCents) {
  if (Number.isInteger(entry.cents)) return entry.cents;
  if (entry.percent && Number.isInteger(totalCents)) return roundPercent(totalCents, entry.percent);
  return null;
}

function paymentFlags(text, zip, side) {
  const flags = [];
  const state = jobState(text, zip);
  const amounts = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    if (/^\s*(grand\s+total|total|amount\s+due|balance\s+due|contract\s+total)\b/i.test(line.trim())) {
      const cents = lineCents(line);
      if (cents != null) amounts.push(cents);
    }
  });
  const total = amounts.length ? amounts[amounts.length - 1] : null;
  const entries = paymentEntries(text);
  const firstUpfront = entries.find((entry) => entry.upfront) || null;

  if (/\bcash only\b|\bcash payment only\b|\bpayment in cash only\b|\bcash up front\b/i.test(text)) {
    const line = String(text).split(/\r?\n/).find((row) => /cash only|cash payment only|payment in cash only|cash up front/i.test(row)) || 'Cash only';
    flags.push({
      line: line.trim(),
      issue: 'Cash only',
      note: 'This bid says payment is cash only. Ask for a receipt and a form of payment you can trace. Not legal advice.',
      severity: 'high',
      kind: 'payment',
      where: cited(text, line),
    });
  }

  if (firstUpfront && total != null) {
    let due = upfrontCents(firstUpfront, total);
    if (due == null && firstUpfront.fullWords) due = total;
    const fullWords = firstUpfront.fullWords || /\b(pay in full|paid in full|payment in full|100\s*%|entire amount due)\b/i.test(firstUpfront.line);
    if (due != null && (due >= total || fullWords)) {
      flags.push({
        line: firstUpfront.line,
        issue: 'Pay in full up front',
        note: `This bid asks for ${exactAmount(due)} up front, and the stated total is ${exactAmount(total)}. That is the whole price before the work is done. Ask what is left to hold until the job is finished. Not legal advice.`,
        severity: 'high',
        kind: 'payment',
        where: cited(text, firstUpfront.line),
      });
    } else if (due != null && total > 0 && due * 2 >= total) {
      flags.push({
        line: firstUpfront.line,
        issue: 'Front-loaded schedule',
        note: `The first payment is ${exactAmount(due)} of a ${exactAmount(total)} total. That is half or more before the job is described as finished. Ask which work is done before each draw. Not legal advice.`,
        severity: 'high',
        kind: 'payment',
        where: cited(text, firstUpfront.line),
      });
    }

    if (state.code === 'CA' && due != null && total > 0) {
      const cap = Math.min(100000, roundPercent(total, '10'));
      if (due > cap) {
        flags.push({
          line: firstUpfront.line,
          issue: 'California deposit cap',
          note: `This looks like a California job from ${state.how}. The down payment on the bid is ${exactAmount(due)}. California Business and Professions Code section 7159.5(a)(3) says a home-improvement down payment shall not exceed $1,000 or 10 percent of the contract amount, whichever is less. On this total that cap is ${exactAmount(cap)}. A registrar-approved performance and payment bond or joint control can change that rule (section 7159.5(a)(8)). ${CA_STATUTE} Not legal advice.`,
          severity: 'high',
          kind: 'payment',
          where: cited(text, firstUpfront.line),
        });
      }
    }

    if (state.code === 'FL' && due != null && total > 0 && due > roundPercent(total, '10')) {
      flags.push({
        line: firstUpfront.line,
        issue: 'Florida initial payment',
        note: `This looks like a Florida job from ${state.how}. The initial payment is ${exactAmount(due)}, more than 10 percent of the ${exactAmount(total)} total. Florida statute 489.126 does not set a dollar cap. It says a contractor who receives more than 10 percent up front for residential repair, restoration, improvement, or construction must apply for required permits within 30 days and start work within 90 days after those permits are issued, unless you agreed in writing to longer. ${FL_STATUTE} Not legal advice.`,
        severity: 'high',
        kind: 'payment',
        where: cited(text, firstUpfront.line),
      });
    }
  }

  const early = entries.filter((entry) => entry.upfront && !entry.final);
  if (early.length >= 2 && total) {
    const sum = early.reduce((acc, entry) => acc + (upfrontCents(entry, total) || 0), 0);
    if (sum * 10 > total * 7 && !flags.some((flag) => flag.issue === 'Front-loaded schedule' || flag.issue === 'Pay in full up front')) {
      flags.push({
        line: early[0].line,
        issue: 'Front-loaded schedule',
        note: `Payments due up front add up to ${exactAmount(sum)} of a ${exactAmount(total)} total. Ask which work is finished before each of those draws. Not legal advice.`,
        severity: 'high',
        kind: 'payment',
        where: cited(text, early[0].line),
      });
    }
  }

  return flags.map((flag) => ({ ...flag, note: sideNote(flag.note, side) }));
}

function deductibleLine(text) {
  return String(text || '').split(/\r?\n/).map((row) => row.trim()).find((row) => {
    if (!/deductible/i.test(row)) return false;
    if (/\b(not|no|never|without|don't|do not|won't|will not|cannot|can't)\b[^.\n]{0,40}\b(waiv|absorb|cover|rebate|pay)/i.test(row)) {
      return false;
    }
    return /waiv\w*(?:\s+\w+){0,3}\s+deductible|absorb\s+(?:your|the)\s+deductible|cover\s+(?:your|the)\s+deductible|pay\s+(?:your|the)\s+deductible|deductible (?:is )?paid by|rebate the deductible|eat the deductible/i.test(row);
  }) || '';
}

function deductibleFlag(text, zip) {
  const line = deductibleLine(text);
  if (!line) return null;
  const roofing = /\b(roof|roofing|shingles?)\b/i.test(text);
  const insurance = /\b(insurance|claim|adjuster|carrier)\b/i.test(text);
  if (!roofing && !insurance) return null;
  const state = jobState(text, zip);
  const sentence = `This ${roofing ? 'roofing' : 'insurance'} bid offers to waive, cover, or rebate the deductible.`;
  const lead = state.code === 'TX'
    ? `This looks like a Texas job from ${state.how}. ${sentence}`
    : `If this job is in Texas, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}`;
  return {
    line: line.trim(),
    issue: 'Deductible offer',
    note: `${lead} Texas Business and Commerce Code section 27.02 and Insurance Code Chapter 707 do not allow a contractor to waive, absorb, or rebate a property-insurance deductible. The Texas Department of Insurance explains it here: ${TX_DEDUCTIBLE} Not legal advice.`,
    severity: 'high',
    kind: 'payment',
    where: cited(text, line),
  };
}

const PAPERWORK = [
  {
    id: 'license',
    name: 'License number',
    question: 'What is the license number, and which state board issued it?',
    status(text) {
      if (/\b(?:license|lic)\.?\s*(?:no\.?|number|#)?\s*#?\s*[A-Z]{0,5}-?\d{3,}/i.test(text)) return 'in';
      if (/\blicen[sc]ed\b|\blicen[sc]e\b|\blic\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'insurance',
    name: 'Insurance',
    question: 'Can you send a certificate of general liability and workers compensation before work starts?',
    status(text) {
      if (/\b(general liability|workers?\s*comp|certificate of insurance|insurance certificate)\b/i.test(text)) return 'in';
      if (/\b(insured|insurance)\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'bond',
    name: 'Bond',
    question: 'Is there a performance and payment bond, and who is the surety?',
    status(text) {
      if (/\b(performance\s+and\s+payment\s+bond|performance\s+bond|payment\s+bond|surety\s+bond)\b/i.test(text)) return 'in';
      if (/\bbond(?:ed)?\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'warranty',
    name: 'Warranty',
    question: 'How long is the workmanship warranty, and what does it leave out?',
    status(text) {
      if (/\b\d+\s*-?\s*(year|yr)\b[^.\n]{0,40}\bwarrant|\bwarrant\w*[^.\n]{0,40}\b\d+\s*-?\s*(year|yr)\b/i.test(text)) return 'in';
      if (/\bwarrant/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'change_order',
    name: 'Change-order terms',
    question: 'Will a change order be in writing, with a price, before the extra work starts?',
    status(text) {
      if (/\bchange\s*orders?\b/i.test(text) && /\b(writing|written|signed|before the work|before work)\b/i.test(text)) return 'in';
      if (/\bchange\s*orders?\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'start_date',
    name: 'Start date',
    question: 'What day does the work start?',
    status(text) {
      if (/\bstart(?:s|ing)?(?:\s+date)?\b[^.\n]{0,40}\b(tbd|to be determined|approx|approximately)\b/i.test(text)) return 'vague';
      if (/\bstart(?:s|ing)?(?:\s+(?:date|on|work))?\b[^.\n]{0,40}\b(\d{1,2}[/-]\d{1,2}|\d{1,2}\s+[A-Za-z]{3,}|[A-Za-z]{3,}\s+\d{1,2})/i.test(text)) return 'in';
      if (/\b(?:takes|about|within)\s+(?:about\s+)?\d+\s*(?:day|week|month)s?\b/i.test(text)) return 'in';
      if (/\bstart date\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'finish_date',
    name: 'Finish date',
    question: 'What day is the job supposed to be finished?',
    status(text) {
      if (/\b(finish|completion|complete by)\b[^.\n]{0,40}\b(tbd|to be determined)\b/i.test(text)) return 'vague';
      if (/\b(finish date|completion date|complete by|substantial completion|finish(?:es)?)\b[^.\n]{0,50}\b(\d{1,2}[/-]\d{1,2}|\d{1,2}\s+[A-Za-z]{3,}|[A-Za-z]{3,}\s+\d{1,2}|\d+\s*(?:day|week|month)s?)/i.test(text)) return 'in';
      if (/\b(?:takes|about|within)\s+(?:about\s+)?\d+\s*(?:day|week|month)s?\b/i.test(text)) return 'in';
      if (/\b(finish date|completion date)\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'cancellation',
    name: 'Cancellation',
    question: 'How many days do I have to cancel, and how do I send that notice?',
    status(text) {
      if (/\b(right to cancel|notice of cancellation|three[-\s]?day|3[-\s]?day)\b/i.test(text)) return 'in';
      if (/\bcancell?ation\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'exclusions',
    name: 'Exclusions',
    question: 'What work is excluded, in a list, not a heading?',
    status(text) {
      const lines = String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const body = lines.filter((line) => /^(?:exclusions?|excludes?|excluding)\b/i.test(line) && line.split(/\s+/).length > 2);
      if (body.length) return 'in';
      if (lines.some((line) => /^(?:exclusions?)\s*:?\s*$/i.test(line) || /^exclusions?\b/i.test(line))) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'permit_who',
    name: 'Who pulls permits',
    question: 'Who pulls the permit, you or the contractor, and whose name is on it?',
    status(text) {
      if (/\b(contractor|we|builder|owner|homeowner)\b[^.\n]{0,40}\bpulls?\s+(?:the\s+)?permits?\b/i.test(text)) return 'in';
      if (/\bpermits?\s+(?:by|pulled by)\s+(?:the\s+)?(contractor|owner|homeowner|builder)\b/i.test(text)) return 'in';
      if (/\bpermits?\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'cleanup',
    name: 'Cleanup',
    question: 'Is daily cleanup and a final clean in the price?',
    status(text) {
      if (/\b(daily\s+clean|final\s+clean|magnet\s+sweep|broom\s+clean|haul[-\s]?off|dumpster)\b/i.test(text)) return 'in';
      if (/\bclean[-\s]?up\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
  {
    id: 'lien_waiver',
    name: 'Lien waivers',
    question: 'Will you give a conditional lien waiver from yourself and the subs with each draw?',
    status(text) {
      if (/\blien\s+waiv|\blien\s+release\b/i.test(text)) return 'in';
      if (/\blien\b/i.test(text)) return 'vague';
      return 'not in';
    },
  },
];

function firstLine(text, pattern) {
  return String(text || '').split(/\r?\n/).map((line) => line.trim()).find((line) => pattern.test(line)) || '';
}

const SENDING_QUESTION = {
  'What is the license number, and which state board issued it?': 'Put the license number and the state board on the bid.',
  'Can you send a certificate of general liability and workers compensation before work starts?': 'Include a certificate of general liability and workers compensation.',
  'Is there a performance and payment bond, and who is the surety?': 'Name the performance and payment bond and the surety, or note that there is none.',
  'How long is the workmanship warranty, and what does it leave out?': 'State how long the workmanship warranty lasts and what it leaves out.',
  'Will a change order be in writing, with a price, before the extra work starts?': 'State that a change order is in writing, with a price, before the extra work starts.',
  'What day does the work start?': 'Put the start date on the bid.',
  'What day is the job supposed to be finished?': 'Put the finish date on the bid.',
  'How many days do I have to cancel, and how do I send that notice?': 'State how many days the customer has to cancel and how they send notice.',
  'What work is excluded, in a list, not a heading?': 'List the excluded work, not just a heading.',
  'Who pulls the permit, you or the contractor, and whose name is on it?': 'Say who pulls the permit and whose name is on it.',
  'Is daily cleanup and a final clean in the price?': 'Say whether daily cleanup and a final clean are in the price.',
  'Will you give a conditional lien waiver from yourself and the subs with each draw?': 'Offer a conditional lien waiver from yourself and the subs with each draw.',
  'When is each payment due, and what work is finished first?': 'State when each payment is due and what work is finished first.',
  'What is the deposit, and when is the rest due?': 'State the deposit and when the rest is due.',
  'What does the warranty cover, and for how long?': 'State what the warranty covers and for how long.',
  'When does the work start and when is it finished?': 'State when the work starts and when it is finished.',
  'What work is excluded from each bid?': 'List the work excluded from each bid.',
};

function questionForSide(question, side) {
  if (side !== 'sending') return question;
  return SENDING_QUESTION[question] || question;
}

function paperworkFor(text, side) {
  return PAPERWORK.map((item) => {
    const status = item.status(text);
    const line = firstLine(text, new RegExp(item.name.split(' ')[0], 'i')) || '';
    const where = status === 'not in'
      ? 'Not on any line of this bid.'
      : (line ? cited(text, line) : 'Not on any line of this bid.');
    return {
      id: item.id,
      name: item.name,
      status,
      question: questionForSide(item.question, side),
      where,
    };
  });
}

function sideNote(note, side) {
  if (side !== 'sending') return note;
  return note
    .replace(/Ask the builder to add it or confirm it is covered elsewhere\.?/g, 'Add it before you send the bid, or note that it is covered elsewhere.')
    .replace(/Ask what /g, 'Say what ')
    .replace(/Ask for /g, 'Include ')
    .replace(/Ask which /g, 'Name which ')
    .replace(/Ask if /g, 'Say if ');
}

function paperworkFlags(text, rows, side) {
  const flags = [];
  rows.forEach((row) => {
    if (row.status === 'in') return;
    if (row.id === 'lien_waiver' && row.status === 'not in') {
      flags.push({
        id: row.id,
        line: 'Lien waivers',
        issue: 'Not in this bid: Lien waivers',
        note: sideNote('Lien waivers are not in this bid. A supplier or a sub can file a lien on the house if they are not paid, even after you have paid the contractor. Ask for a conditional lien waiver with each draw. Ask the builder to add it or confirm it is covered elsewhere.', side),
        severity: 'high',
        kind: 'contract',
        where: 'Not on any line of this bid.',
      });
      return;
    }
    const issue = row.status === 'vague'
      ? `Vague in this bid: ${row.name}`
      : `Not in this bid: ${row.name}`;
    const note = row.status === 'vague'
      ? `${row.name} is mentioned, but not spelled out. ${row.question}`
      : `${row.name} is not in this bid. ${row.question} Ask the builder to add it or confirm it is covered elsewhere.`;
    flags.push({
      id: row.id,
      line: row.name,
      issue,
      note: sideNote(note, side),
      severity: row.status === 'not in' ? 'medium' : 'low',
      kind: 'contract',
      where: row.where,
    });
  });
  return flags;
}

const MATERIAL = /\b(shingles?|cabinets?|countertops?|counter tops?|flooring|tile|windows?|siding|insulation|faucets?|vanit(?:y|ies)|fixtures?|lumber)\b/i;

function materialSpecific(line) {
  if (/\b(architectural|3[-\s]?tab|30[-\s]?year|40[-\s]?year|50[-\s]?year|class\s*[34]|impact resistant|gaf|owens corning|certainteed|timberline|iko|malarkey|kraftmaid|merillat|shaker|quartz|granite|marble|porcelain|ceramic|hardie|james hardie|pella|andersen|milgard|moen|kohler|delta|carrier|trane|lennox|builder grade)\b/i.test(line)) return true;
  if (/\b(model|series)\s*[#:]?\s*[a-z0-9]/i.test(line)) return true;
  if (/\b\d+\s*(sq\b|squares|sf\b|sq\.?\s*ft|lf\b|linear\s+ft|ea\b|each|sheets?|boxes)\b/i.test(line)) return true;
  if (/\b(backsplash|shower tile|floor tile)\b/i.test(line) && dollarAmounts(line).length) return true;
  return false;
}

function isTitleLine(line) {
  if (dollarAmounts(line).length) return false;
  if (/\b(remodel(?:ing)?|construction|builders?|llc|inc\.?)\b/i.test(line)) return true;
  if (/^[A-Z0-9 ,.&'’/-]{3,}$/.test(line) && line.split(/\s+/).length <= 8) return true;
  return false;
}

function materialFlags(text, side) {
  const flags = [];
  String(text || '').split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line) return;
    if (/^\s*(grand\s+total|total|subtotal|sales\s+tax|tax)\b/i.test(line)) return;
    if (isTitleLine(line)) return;
    if (/\b(install|installation|labor|set|hook-?ups?|outlets?)\b/i.test(line)) return;
    if (/\bsupplied by\b|\bby others\b|\bby (?:the )?gc\b/i.test(line)) return;
    if (/^[A-Z0-9 ,.&/-]{3,}$/.test(line) && !/\$/.test(line) && line.split(/\s+/).length <= 6) return;
    if (/\ballowance\b/i.test(line)) {
      if (dollarAmounts(line).length === 0 && !/\b(decking|sheathing|plywood|osb)\b/i.test(line)) {
      flags.push({
        line,
        issue: 'Allowance with no amount',
        note: 'This allowance has no dollar amount. Ask for the amount, or for the price per unit, before you sign. Ask the builder to add it or confirm it is covered elsewhere.',
        severity: 'high',
        kind: 'contract',
        where: cited(text, line),
      });
      }
      return;
    }
    if (!MATERIAL.test(line)) return;
    if (materialSpecific(line)) return;
    flags.push({
      line,
      issue: 'Vague material',
      note: 'This material line does not name a brand, a grade, a model, or a quantity. Ask which product is in the price. Ask the builder to add it or confirm it is covered elsewhere.',
      severity: 'medium',
      kind: 'contract',
      where: cited(text, line),
    });
  });
  return flags.map((flag) => ({ ...flag, note: sideNote(flag.note, side) }));
}

function termText(text, pattern) {
  const line = firstLine(text, pattern);
  if (!line) return { status: 'not in', text: 'Not in this bid', where: 'Not on any line of this bid.' };
  const vague = /\b(tbd|to be determined|standard|as required)\b/i.test(line) && line.split(/\s+/).length < 8;
  return { status: vague ? 'vague' : 'in', text: line, where: cited(text, line) };
}

function joinTimeline(start, finish) {
  if (!start && !finish) return '';
  if (!start || !finish) return start || finish;
  if (start === finish || start.includes(finish) || finish.includes(start)) {
    return start.length >= finish.length ? start : finish;
  }
  return `${start} · ${finish}`;
}

function extractTerms(text) {
  const deposit = termText(text, /\b(deposit|down\s*payment|due at signing|pay in full)\b/i);
  const warranty = termText(text, /\bwarrant/i);
  const start = firstLine(text, /\bstart(?:s|ing)?(?:\s+(?:date|on|work))?\b/i);
  const finish = firstLine(text, /\b(finish date|completion date|complete by|finish(?:es)?\s+in|takes(?:\s+about)?|within\s+\d+)\b/i);
  const timelineText = joinTimeline(start, finish);
  let timeline;
  if (!start && !finish) {
    timeline = { status: 'not in', text: 'Not in this bid', where: 'Not on any line of this bid.' };
  } else if ((start && /\btbd\b/i.test(start)) || (finish && /\btbd\b/i.test(finish)) || !start || !finish) {
    timeline = {
      status: 'vague',
      text: timelineText || 'Not in this bid',
      where: cited(text, start || finish),
    };
  } else {
    timeline = { status: 'in', text: timelineText, where: cited(text, start) };
  }
  const exclusionLines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter((line) => /^(?:exclusions?|excludes?|excluding)\b/i.test(line));
  const exclusions = exclusionLines.length
    ? {
      status: exclusionLines.every((line) => line.split(/\s+/).length <= 2) ? 'vague' : 'in',
      text: exclusionLines.join(' · '),
      where: cited(text, exclusionLines[0]),
    }
    : { status: 'not in', text: 'Not in this bid', where: 'Not on any line of this bid.' };
  return { deposit, warranty, timeline, exclusions };
}

function reviewContract(text, options = {}) {
  const source = String(text || '');
  const state = jobState(source, options.zip);
  const paperwork = paperworkFor(source, options.side);
  const flags = [
    ...paymentFlags(source, options.zip, options.side),
    ...materialFlags(source, options.side),
    ...paperworkFlags(source, paperwork, options.side),
  ];
  const deductible = deductibleFlag(source, options.zip);
  if (deductible) flags.push(deductible);
  const questions = [];
  paperwork.forEach((row) => {
    if (row.status !== 'in' && !questions.includes(row.question)) questions.push(row.question);
  });
  flags.forEach((flag) => {
    const paymentQuestion = questionForSide('When is each payment due, and what work is finished first?', options.side);
    if (flag.kind === 'payment' && !questions.includes(paymentQuestion)) {
      questions.push(paymentQuestion);
    }
  });
  return {
    flags,
    paperwork,
    terms: extractTerms(source),
    licenseLookup: licenseLookup(state, source),
    questions,
  };
}

const TERM_QUESTIONS = [
  'What is the deposit, and when is the rest due?',
  'What does the warranty cover, and for how long?',
  'When does the work start and when is it finished?',
  'What work is excluded from each bid?',
];

function reviewCompareContracts(bidA, bidB, options = {}) {
  const a = reviewContract(bidA, options);
  const b = reviewContract(bidB, options);
  const flags = [
    ...a.flags.map((flag) => ({ ...flag, line: `Bid A: ${flag.line}` })),
    ...b.flags.map((flag) => ({ ...flag, line: `Bid B: ${flag.line}` })),
  ];
  const questions = TERM_QUESTIONS.map((question) => questionForSide(question, options.side));
  [...a.questions, ...b.questions].forEach((question) => {
    if (!questions.includes(question)) questions.push(question);
  });
  return {
    flags,
    paperwork: { bidA: a.paperwork, bidB: b.paperwork },
    terms: { bidA: a.terms, bidB: b.terms },
    licenseLookup: a.licenseLookup.state ? a.licenseLookup : b.licenseLookup,
    questions,
  };
}

module.exports = {
  LOOKUPS,
  jobState,
  reviewContract,
  reviewCompareContracts,
  extractTerms,
  paymentEntries,
};
