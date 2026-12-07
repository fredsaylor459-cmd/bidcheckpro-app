'use strict';

const { formatPdfPages } = require('./pdf-lines');

async function readPdfJsText(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.js');
  return formatPdfPages(pdfjs, bytes);
}

module.exports = { readPdfJsText };
