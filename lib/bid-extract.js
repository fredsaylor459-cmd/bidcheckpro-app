'use strict';

const zlib = require('zlib');
const { formatPdfPages } = require('./pdf-lines');
const { readBidImage, visionConfigured } = require('./model-client');

const MAX_BYTES = 4 * 1024 * 1024;
const PASTE = 'Please paste the text. This file has no text layer, and no model is configured to read it.';
const PARSE_FAILED = 'This PDF could not be read. Paste the text.';
const TOO_BIG = 'File too big. Paste the text or use a smaller photo.';
const CONSENT = 'Check the consent box so this photo can be read, or paste the text.';

function decodeLiteral(body) {
  let out = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = body[i + 1];
    if (next == null) break;
    if (/[0-7]/.test(next)) {
      let oct = next;
      let consumed = 1;
      while (consumed < 3 && /[0-7]/.test(body[i + 1 + consumed] || '')) {
        oct += body[i + 1 + consumed];
        consumed += 1;
      }
      out += String.fromCharCode(parseInt(oct, 8));
      i += consumed;
      continue;
    }
    const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
    out += map[next] || next;
    i += 1;
  }
  return out;
}

function hexToText(digits) {
  const clean = String(digits || '').replace(/\s+/g, '');
  if (!clean || clean.length % 2) return '';
  let out = '';
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (!code) continue;
    out += String.fromCharCode(code);
  }
  return out;
}

function stringsFromContent(content) {
  const text = content.toString('latin1');
  const pieces = [];
  const literal = /\((?:\\.|[^\\)])*\)\s*Tj/g;
  const hex = /<([0-9A-Fa-f\s]+)>\s*Tj/g;
  const array = /\[(.*?)\]\s*TJ/gs;
  let match;
  while ((match = literal.exec(text))) {
    const raw = match[0].replace(/\)\s*Tj$/, '').slice(1);
    pieces.push(decodeLiteral(raw));
  }
  while ((match = hex.exec(text))) {
    const decoded = hexToText(match[1]);
    if (decoded.trim()) pieces.push(decoded);
  }
  while ((match = array.exec(text))) {
    const inner = match[1];
    const parts = [];
    const re = /\((?:\\.|[^\\)])*\)|<([0-9A-Fa-f\s]+)>/g;
    let part;
    while ((part = re.exec(inner))) {
      parts.push(part[1] ? hexToText(part[1]) : decodeLiteral(part[0].slice(1, -1)));
    }
    if (parts.length) pieces.push(parts.join(''));
  }
  return pieces.join('\n');
}

const MAX_STREAM_BYTES = 1024 * 1024;
const MAX_INFLATED_BYTES = 4 * 1024 * 1024;

function readableText(text) {
  const body = String(text || '').replace(/---\s*page\s+\d+\s*---/gi, ' ');
  const letters = (body.match(/[A-Za-z]/g) || []).length;
  const compact = body.replace(/\s+/g, '');
  if (letters < 12 || !compact.length) return false;
  if (letters / compact.length < 0.45) return false;
  const words = body.toLowerCase().match(/[a-z]{3,}/g) || [];
  if (words.length < 3) return false;
  const withVowel = words.filter((word) => /[aeiou]/.test(word));
  return withVowel.length / words.length >= 0.6;
}

function loadPdfjsForNode() {
  const { createRequire } = require('module');
  const nodeRequire = createRequire(__filename);
  const id = ['pdfjs-dist', 'legacy', 'build', 'pdf.js'].join('/');
  return nodeRequire(id);
}

async function readPdfLayer(bytes, reader) {
  const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  let fromPdfjs = '';
  let parseFailed = false;
  try {
    if (typeof reader === 'function') fromPdfjs = await reader(raw);
    else fromPdfjs = await formatPdfPages(loadPdfjsForNode(), raw);
  } catch {
    parseFailed = true;
    fromPdfjs = '';
  }
  if (readableText(fromPdfjs)) return { text: fromPdfjs, parseFailed: false };
  const legacy = legacyPdfText(raw);
  if (readableText(legacy)) return { text: legacy, parseFailed: false };
  return { text: '', parseFailed };
}

async function extractPdfText(bytes, reader) {
  const read = await readPdfLayer(bytes, reader);
  return read.text;
}

function legacyPdfText(bytes) {
  const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const latin = raw.toString('latin1');
  const pages = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let inflatedTotal = 0;
  let truncated = false;
  while ((match = streamRe.exec(latin))) {
    if (pages.length >= 40 || inflatedTotal >= MAX_INFLATED_BYTES) {
      truncated = true;
      break;
    }
    const start = match.index;
    const dictStart = latin.lastIndexOf('<<', start);
    const dict = dictStart >= 0 ? latin.slice(dictStart, start) : '';
    let data = Buffer.from(match[1], 'latin1');
    if (data.length > MAX_STREAM_BYTES) {
      truncated = true;
      break;
    }
    if (/FlateDecode/.test(dict)) {
      try {
        data = zlib.inflateSync(data, { maxOutputLength: MAX_STREAM_BYTES });
      } catch {
        continue;
      }
    }
    inflatedTotal += data.length;
    if (inflatedTotal > MAX_INFLATED_BYTES) {
      truncated = true;
      break;
    }
    const text = stringsFromContent(data).replace(/\u0000/g, '').trim();
    if (text) pages.push(text);
  }
  if (truncated || !pages.length) return '';
  return pages.map((page, index) => `--- page ${index + 1} ---\n${page}`).join('\n\n');
}

function looksLikePdf(bytes, mime, filename) {
  const name = String(filename || '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return true;
  return bytes.length >= 4 && bytes.slice(0, 4).toString() === '%PDF';
}

function looksLikeImage(bytes, mime, filename) {
  const name = String(filename || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/png' || /\.(jpe?g|png)$/.test(name)) return true;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return true;
  if (bytes.length >= 8 && bytes.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return true;
  return false;
}

async function extractBidFile({ bytes, filename, mime, consent, pdfReader }) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  if (!data.length) {
    return { ok: false, status: 400, error: 'Choose a PDF or a photo.', code: 'file_required' };
  }
  if (data.length > MAX_BYTES) {
    return { ok: false, status: 400, error: TOO_BIG, code: 'file_too_large' };
  }
  const type = String(mime || '');
  if (!looksLikePdf(data, type, filename) && !looksLikeImage(data, type, filename)) {
    return { ok: false, status: 400, error: 'Upload a PDF, JPG, or PNG, or paste the text.', code: 'file_type' };
  }

  let text = '';
  let parseFailed = false;
  if (looksLikePdf(data, type, filename)) {
    const read = await readPdfLayer(data, pdfReader);
    text = read.text;
    parseFailed = read.parseFailed;
  }
  if (readableText(text)) {
    return { ok: true, text, stored: false };
  }

  const image = looksLikeImage(data, type, filename) || looksLikePdf(data, type, filename);
  if (!image) {
    return { ok: false, status: 422, error: PASTE, code: 'paste_text' };
  }
  const modelReady = visionConfigured();
  if (modelReady && consent !== true) {
    return { ok: false, status: 400, error: CONSENT, code: 'consent_required' };
  }
  const read = await readBidImage({ bytes: data, mime: type || 'image/png' });
  if (read && String(read).trim().length >= 10) {
    return { ok: true, text: String(read).trim(), stored: false };
  }
  if (parseFailed) return { ok: false, status: 422, error: PARSE_FAILED, code: 'paste_text' };
  return { ok: false, status: 422, error: PASTE, code: 'paste_text' };
}

module.exports = {
  MAX_BYTES,
  TOO_BIG,
  readableText,
  extractPdfText,
  extractBidFile,
};
