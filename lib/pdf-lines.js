'use strict';

function linesFromTextItems(items) {
  const list = (Array.isArray(items) ? items : []).map((item) => ({
    str: item && typeof item.str === 'string' ? item.str : '',
    x: item && Array.isArray(item.transform) ? Number(item.transform[4]) : 0,
    y: item && Array.isArray(item.transform) ? Number(item.transform[5]) : null,
    hasEOL: Boolean(item && item.hasEOL),
  })).filter((item) => item.str);
  const hasY = list.some((item) => Number.isFinite(item.y));
  if (!hasY) {
    const rows = [];
    let bucket = [];
    list.forEach((item) => {
      bucket.push(item.str);
      if (item.hasEOL) {
        const text = bucket.join(' ').replace(/\s+/g, ' ').trim();
        if (text) rows.push(text);
        bucket = [];
      }
    });
    const rest = bucket.join(' ').replace(/\s+/g, ' ').trim();
    if (rest) rows.push(rest);
    return rows;
  }
  const groups = [];
  list.forEach((item) => {
    const y = Number.isFinite(item.y) ? item.y : null;
    const last = groups[groups.length - 1];
    if (!last || y == null || Math.abs(last.y - y) > 2) {
      groups.push({ y: y == null ? (last ? last.y : 0) : y, items: [item] });
    } else last.items.push(item);
  });
  return groups.map((group) => group.items
    .slice()
    .sort((a, b) => a.x - b.x)
    .map((item) => item.str)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()).filter(Boolean);
}

async function formatPdfPages(pdfjs, bytes) {
  const api = pdfjs && typeof pdfjs.getDocument === 'function'
    ? pdfjs
    : (pdfjs && pdfjs.default && typeof pdfjs.default.getDocument === 'function' ? pdfjs.default : null);
  if (!api) return '';
  // A Node Buffer is a Uint8Array, and pdf.js rejects it. Always copy into a plain Uint8Array.
  const data = new Uint8Array(bytes || []);
  const loading = api.getDocument({
    data,
    disableWorker: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const pdf = await loading.promise;
  if (pdf.numPages > 40) return '';
  const pages = [];
  for (let index = 1; index <= pdf.numPages; index += 1) {
    const page = await pdf.getPage(index);
    const content = await page.getTextContent();
    const rows = linesFromTextItems(content.items);
    if (rows.length) pages.push(`--- page ${index} ---\n${rows.join('\n')}`);
  }
  return pages.join('\n\n');
}

module.exports = {
  linesFromTextItems,
  formatPdfPages,
};
