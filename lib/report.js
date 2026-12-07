'use strict';

function rank(flag) {
  if (!flag) return 9;
  if (flag.issue === 'Checked twice') return 8;
  if (flag.kind === 'math_check') return 0;
  if (flag.kind === 'payment') return 1;
  if (flag.kind === 'commonly_missed' && /lump line/.test(flag.issue || '')) return 3;
  if (flag.kind === 'commonly_missed') return 2;
  if (flag.kind === 'contract' && /Not in this bid/.test(flag.issue || '')) return 4;
  if (/Vague|Allowance/.test(flag.issue || '')) return 5;
  if (flag.severity === 'high') return 1;
  return 6;
}

function groupName(flag) {
  if (flag.issue === 'Checked twice') return 'checked';
  if (flag.kind === 'math_check' || flag.kind === 'payment' || flag.severity === 'high') return 'fixFirst';
  if (flag.kind === 'commonly_missed') return 'missing';
  if (/Vague|Allowance/.test(flag.issue || '')) return 'vague';
  if (flag.kind === 'contract') return 'paperwork';
  return 'missing';
}

function topicOf(flag) {
  if (flag.kind === 'math_check' || flag.kind === 'payment') return '';
  if (flag.kind !== 'commonly_missed' && flag.kind !== 'contract') return '';
  const blob = `${flag.id || ''} ${flag.line || ''} ${flag.issue || ''}`.toLowerCase();
  if (/warrant/.test(blob)) return 'warranty';
  if (/\bclean/.test(blob)) return 'cleanup';
  return '';
}

function dedupeFlags(flags) {
  const list = Array.isArray(flags) ? flags.slice() : [];
  const tradeIds = new Set(list.filter((flag) => flag.kind === 'commonly_missed').map((flag) => flag.id));
  const seen = new Set();
  const topics = new Set();
  return list.filter((flag) => {
    if (flag.kind === 'contract' && flag.id === 'permit_who' && tradeIds.has('permit')) return false;
    if (flag.kind === 'contract' && flag.id === 'cleanup' && (tradeIds.has('cleanup') || tradeIds.has('final_clean'))) return false;
    if (flag.kind === 'contract' && flag.id === 'warranty' && tradeIds.has('warranty')) return false;
    if (flag.issue === 'Allowance with no amount' && list.some((other) => other.id === 'decking' && other.line === flag.line)) return false;
    if (flag.issue === 'Vague material' && list.some((other) => other !== flag && other.line === flag.line && (other.issue === 'Allowance with no amount' || other.issue === 'Open or vague'))) return false;
    const topic = topicOf(flag);
    if (topic) {
      if (topics.has(topic)) return false;
      topics.add(topic);
    }
    const key = `${flag.kind || ''}|${flag.id || ''}|${flag.issue || ''}|${flag.line || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function tallyFlags(flags) {
  const mathErrors = flags.filter((flag) => flag.kind === 'math_check' && flag.issue !== 'Checked twice').length;
  const missing = flags.filter((flag) => flag.kind === 'commonly_missed').length;
  const paperwork = flags.filter((flag) => flag.kind === 'contract' || flag.kind === 'payment').length;
  const vague = flags.filter((flag) => /Vague|Allowance/.test(flag.issue || '')).length;
  return {
    mathErrors,
    missing,
    paperwork,
    vague,
    line: `${mathErrors} math ${mathErrors === 1 ? 'error' : 'errors'}, ${missing} missing ${missing === 1 ? 'item' : 'items'}, ${paperwork} paperwork ${paperwork === 1 ? 'gap' : 'gaps'}.`,
  };
}

function groupFlags(flags) {
  const groups = { fixFirst: [], missing: [], paperwork: [], vague: [], checked: [] };
  flags.forEach((flag) => {
    const name = groupName(flag);
    if (groups[name]) groups[name].push(flag);
    else groups.missing.push(flag);
  });
  return groups;
}

function countPaperwork(paperwork) {
  if (Array.isArray(paperwork)) return paperwork.length;
  if (paperwork && typeof paperwork === 'object') {
    const a = Array.isArray(paperwork.bidA) ? paperwork.bidA.length : 0;
    const b = Array.isArray(paperwork.bidB) ? paperwork.bidB.length : 0;
    return a + b;
  }
  return 0;
}

function presentReview(review, options = {}) {
  const thorough = options.thorough !== false;
  const flags = dedupeFlags(review.flags).slice().sort((a, b) => rank(a) - rank(b));
  const tally = tallyFlags(flags);
  const groups = groupFlags(flags);
  const shown = thorough ? flags : flags.slice(0, 3);
  const lockedCount = thorough ? 0 : Math.max(0, flags.length - shown.length);
  const summary = typeof review.summary === 'string' ? review.summary : '';
  const questions = Array.isArray(review.questions) ? review.questions.slice() : [];
  const next = {
    ...review,
    flags: shown,
    tally,
    groups: thorough ? groups : undefined,
    lockedCount,
    summary,
    paperworkCount: countPaperwork(review.paperwork),
    questions: thorough ? questions : questions.slice(0, 3),
  };
  if (!thorough) {
    delete next.paperwork;
    delete next.terms;
    if (next.comparison && typeof next.comparison === 'object') {
      const comparison = { ...next.comparison };
      delete comparison.unpricedOnA;
      delete comparison.unpricedOnB;
      next.comparison = comparison;
    }
  }
  return next;
}

module.exports = {
  dedupeFlags,
  presentReview,
  tallyFlags,
};
