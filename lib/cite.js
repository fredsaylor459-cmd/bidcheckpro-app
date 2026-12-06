'use strict';

function locateLine(text, line) {
  const raw = String(text || '');
  const needle = String(line || '').trim();
  if (!needle) return { where: 'Not on any line of this bid.', page: null };
  const idx = raw.indexOf(needle);
  if (idx < 0) return { where: 'Not on any line of this bid.', page: null };
  const before = raw.slice(0, idx);
  const pages = [...before.matchAll(/---\s*page\s+(\d+)\s*---/gi)];
  const page = pages.length ? Number(pages[pages.length - 1][1]) : null;
  const shown = needle.length > 180 ? `${needle.slice(0, 177)}...` : needle;
  return {
    where: page ? `Page ${page}: ${shown}` : `Line: ${shown}`,
    page: Number.isInteger(page) ? page : null,
  };
}

function withWhere(flag, text) {
  if (!flag || typeof flag !== 'object') return flag;
  if (flag.where) return flag;
  const rawLine = String(flag.line || '');
  const stripped = rawLine.replace(/^Bid [AB]:\s*/, '');
  const found = locateLine(text, stripped);
  if (found.where === 'Not on any line of this bid.' && stripped && String(text || '').includes(stripped)) {
    return { ...flag, where: `Line: ${stripped}`, page: null };
  }
  return { ...flag, where: found.where, page: found.page };
}

module.exports = { locateLine, withWhere };
