'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describe, test, afterEach } = require('node:test');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const zlib = require('zlib');
const { extractBidFile, extractPdfText, MAX_BYTES } = require('../lib/bid-extract');
const { checkBidArithmetic } = require('../lib/bid-math');
const { setVisionClientForTests } = require('../lib/model-client');
const { handleExtract } = require('../lib/handlers');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function textPdf(lines) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage();
  lines.forEach((line, index) => {
    page.drawText(line, { x: 72, y: 720 - index * 18, size: 12, font });
  });
  return Buffer.from(await doc.save());
}

describe('bid file extract', () => {
  afterEach(() => {
    process.env.NODE_ENV = 'test';
    setVisionClientForTests(null);
    delete process.env.AI_API_KEY;
  });

  test('a text PDF is read from the text layer and is not stored', async () => {
    const bytes = await textPdf([
      'Framing labor, stamped plans',
      'Total $4,800',
    ]);
    const text = await extractPdfText(bytes);
    assert.match(text, /page 1/);
    assert.match(text, /stamped plans/);
    const result = await extractBidFile({
      bytes,
      filename: 'plans.pdf',
      mime: 'application/pdf',
      consent: false,
    });
    assert.equal(result.ok, true);
    assert.equal(result.stored, false);
    assert.match(result.text, /Framing labor/);
    const handled = await handleExtract({ bytes, filename: 'plans.pdf', mime: 'application/pdf', consent: false });
    assert.equal(handled.status, 200);
    assert.equal(handled.json.stored, false);
  });

  test('a photo asks for pasted text until a model is configured, then uses that reading', async () => {
    const missing = await extractBidFile({
      bytes: PNG,
      filename: 'bid.png',
      mime: 'image/png',
      consent: true,
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'paste_text');
    assert.match(missing.error, /paste the text/i);

    process.env.NODE_ENV = 'test';
    setVisionClientForTests(async () => 'Framing labor $4,800\nTotal $4,800');
    const refused = await extractBidFile({ bytes: PNG, filename: 'bid.png', mime: 'image/png', consent: false });
    assert.equal(refused.code, 'consent_required');
    const read = await extractBidFile({ bytes: PNG, filename: 'bid.png', mime: 'image/png', consent: true });
    assert.equal(read.ok, true);
    assert.match(read.text, /Framing labor/);
    assert.equal(read.stored, false);
  });

  test('a multi-line framing PDF keeps each row, so the total is not read as one line', async () => {
    const lines = [
      'Framing labor 300 hours @ $80 $24,000',
      'Materials $250',
      'Total $24,250',
    ];
    const pasted = checkBidArithmetic(lines.join('\n'));
    const bytes = await textPdf(lines);
    const text = await extractPdfText(bytes);
    const rows = text.split(/\n/).map((row) => row.trim()).filter((row) => row && !/^--- page/.test(row));
    assert.equal(rows.length, 3);
    rows.forEach((row, index) => assert.equal(row, lines[index]));
    const math = checkBidArithmetic(text);
    assert.equal(math.checkedTwice, pasted.checkedTwice);
    assert.equal(math.statedCents, pasted.statedCents);
    assert.equal(math.sumCents, pasted.sumCents);
    assert.equal(math.flags.some((flag) => /7,200,000/.test(flag.note || '')), false);

    const collapsedLines = [
      'Framing labor 300 hours @ $80 $24,000',
      'Total $24,250',
    ];
    const collapsed = checkBidArithmetic(collapsedLines.join(' '));
    assert.ok(collapsed.flags.some((flag) => /7,200,000/.test(flag.note || '')));
    const splitPdf = await extractPdfText(await textPdf(collapsedLines));
    const splitMath = checkBidArithmetic(splitPdf);
    assert.equal(splitMath.flags.some((flag) => /7,200,000/.test(flag.note || '')), false);
    assert.equal(splitMath.statedCents, checkBidArithmetic(collapsedLines.join('\n')).statedCents);
  });

  test('a Chrome PDF is read through pdfjs, one row per line', async () => {
    const bytes = fs.readFileSync(path.join(__dirname, 'fixtures', 'chrome-framing.pdf'));
    assert.ok(Buffer.isBuffer(bytes));
    assert.ok(bytes.includes('Skia/PDF'));
    const text = await extractPdfText(bytes);
    const rows = text.split(/\n/).map((row) => row.trim()).filter((row) => row && !/^--- page/.test(row));
    assert.deepEqual(rows, [
      'Framing labor 300 hours @ $80 $24,000',
      'Materials $250',
      'Total $24,250',
    ]);
    const math = checkBidArithmetic(text);
    assert.equal(math.statedCents, 2425000);
    assert.equal(math.checkedTwice, true);
    assert.equal(math.flags.some((flag) => /7,200,000/.test(flag.note || '')), false);
    const result = await extractBidFile({
      bytes,
      filename: 'framing.pdf',
      mime: 'application/pdf',
      consent: false,
    });
    assert.equal(result.ok, true);
    assert.match(result.text, /Total \$24,250/);

    const failed = await extractBidFile({
      bytes,
      filename: 'framing.pdf',
      mime: 'application/pdf',
      consent: false,
      pdfReader: async () => {
        throw new Error('pdfjs rejected the bytes');
      },
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'paste_text');
    assert.match(failed.error, /could not be read/i);
    assert.doesNotMatch(failed.error, /no text layer/i);
  });

  test('a PDF past the page cap is not returned as a partial success', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let index = 0; index < 41; index += 1) {
      const page = doc.addPage();
      page.drawText(`Page ${index + 1} labor total permit framing`, { x: 72, y: 720, size: 12, font });
    }
    const bytes = Buffer.from(await doc.save());
    assert.equal(await extractPdfText(bytes), '');
    const result = await extractBidFile({
      bytes,
      filename: 'long.pdf',
      mime: 'application/pdf',
      consent: false,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /paste the text/i);
  });

  test('a compressed PDF stream that expands too far is skipped', async () => {
    const inflated = Buffer.alloc(2 * 1024 * 1024, 0x41);
    const compressed = zlib.deflateSync(inflated);
    const pdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n<< /Filter /FlateDecode >>\nstream\n'),
      compressed,
      Buffer.from('\nendstream\n'),
    ]);
    assert.equal(await extractPdfText(pdf), '');
  });

  test('a file over 15MB is refused', async () => {
    const result = await extractBidFile({
      bytes: Buffer.alloc(MAX_BYTES + 1, 0x25),
      filename: 'big.pdf',
      mime: 'application/pdf',
      consent: true,
    });
    assert.equal(result.code, 'file_too_large');
  });
});
