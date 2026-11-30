'use strict';

const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const INK = rgb(0.09, 0.08, 0.07);
const MUTED = rgb(0.33, 0.31, 0.28);
const RULE = rgb(0.55, 0.5, 0.42);

function pdfText(value) {
  return String(value == null ? '' : value)
    .replace(/\u2014|\u2013/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/[^\n\r\t\x20-\x7E]/g, '')
    .replace(/\t/g, ' ');
}

function wrap(text, font, size, width) {
  const clean = pdfText(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    if (font.widthOfTextAtSize(word, size) <= width) {
      line = word;
      continue;
    }
    let chunk = '';
    for (const char of word) {
      const trial = chunk + char;
      if (font.widthOfTextAtSize(trial, size) <= width) chunk = trial;
      else {
        if (chunk) lines.push(chunk);
        chunk = char;
      }
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines;
}

function standaloneBytes(bytes) {
  if (!bytes || !bytes.length) return null;
  // Node Buffers are often views into a shared pool. pdf-lib reads imageData.buffer
  // from offset 0, so a pooled JPEG throws "SOI not found" and the photo is dropped.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function embedPhoto(doc, photo) {
  const bytes = standaloneBytes(photo.bytes);
  if (!bytes) return null;
  try {
    if (photo.contentType === 'image/png' || (bytes[0] === 0x89 && bytes[1] === 0x50)) {
      return await doc.embedPng(bytes);
    }
    if (photo.contentType === 'image/jpeg' || bytes[0] === 0xff) {
      return await doc.embedJpg(bytes);
    }
  } catch {
    return null;
  }
  return null;
}

async function photoCanEmbed(bytes, contentType) {
  const doc = await PDFDocument.create();
  const image = await embedPhoto(doc, { bytes, contentType });
  return Boolean(image);
}

async function renderStormPdf(report) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = PAGE_W - MARGIN * 2;
  const footerLines = wrap(report.footer, font, 8, width);
  const footerHeight = 16 + footerLines.length * 10;
  const bottom = MARGIN - 20 + footerHeight;
  let page = null;
  let y = 0;
  let footerDraws = 0;

  function drawFooter(target) {
    footerDraws += 1;
    let cursor = 22 + (footerLines.length - 1) * 10;
    target.drawLine({
      start: { x: MARGIN, y: cursor + 14 },
      end: { x: PAGE_W - MARGIN, y: cursor + 14 },
      thickness: 0.6,
      color: RULE,
    });
    for (const line of footerLines) {
      target.drawText(line, { x: MARGIN, y: cursor, size: 8, font, color: INK });
      cursor -= 10;
    }
  }

  function drawHeader(target) {
    target.drawText('Storm Claim Prep Report', {
      x: MARGIN,
      y: PAGE_H - 36,
      size: 9,
      font: bold,
      color: INK,
    });
    target.drawText('You send this yourself', {
      x: PAGE_W - MARGIN - font.widthOfTextAtSize('You send this yourself', 9),
      y: PAGE_H - 36,
      size: 9,
      font,
      color: MUTED,
    });
  }

  const contentTop = PAGE_H - 56;
  const pageRoom = contentTop - bottom;
  const contentHeights = [];
  let splitBlocks = 0;

  function addPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    drawHeader(page);
    drawFooter(page);
    y = contentTop;
    contentHeights.push(0);
    return page;
  }

  function textLines(text, size, usedFont, color, gap) {
    const lines = [];
    for (const block of pdfText(text).split(/\n+/)) {
      const wrapped = wrap(block, usedFont, size, width);
      for (const line of wrapped) lines.push({ text: line, size, font: usedFont, color, advance: gap });
      if (wrapped.length) lines.push({ text: '', size, font: usedFont, color, advance: 6 });
    }
    return lines;
  }

  function headingLines(text) {
    return [
      { text: '', size: 14, font: bold, color: INK, advance: 8 },
      { text: pdfText(text), size: 14, font: bold, color: INK, advance: 18, rule: true },
      { text: '', size: 14, font: bold, color: INK, advance: 8 },
    ];
  }

  function paintBlock(lines) {
    const height = lines.reduce((sum, line) => sum + line.advance, 0);
    if (!page) addPage();
    if (height <= pageRoom && y - height < bottom) addPage();
    const started = contentHeights.length;
    for (const line of lines) {
      if (y - line.advance < bottom) addPage();
      if (line.text) {
        page.drawText(line.text, {
          x: MARGIN,
          y: y - line.size,
          size: line.size,
          font: line.font,
          color: line.color,
        });
        contentHeights[contentHeights.length - 1] += line.advance;
      }
      if (line.rule) {
        page.drawLine({
          start: { x: MARGIN, y: y - line.size - 4 },
          end: { x: MARGIN + 120, y: y - line.size - 4 },
          thickness: 1,
          color: RULE,
        });
      }
      y -= line.advance;
    }
    if (contentHeights.length !== started) splitBlocks += 1;
  }

  function block(...groups) {
    paintBlock(groups.flat());
  }

  addPage();
  block(textLines(report.title, 20, bold, INK, 24));
  block(textLines(`Prepared by ${report.preparedBy} on ${report.preparedOn}.`, 11, font, INK, 14));
  block(textLines(report.intro, 11, font, INK, 14));
  block(textLines(report.disclaimer, 11, bold, INK, 14));
  block(textLines(report.stateLicenseNote, 10, font, INK, 13));
  if (report.stateCallout) block(textLines(report.stateCallout, 11, bold, INK, 14));

  const summaryBlocks = report.summary.map((row) => [
    ...textLines(row.label, 10, bold, INK, 13),
    ...textLines(row.value, 11, font, INK, 14),
  ]);
  summaryBlocks.forEach((lines, index) => {
    block(index === 0 ? [...headingLines('1. Claim info'), ...lines] : lines);
  });
  if (report.measurements) {
    block(
      textLines('Measurements you entered', 12, bold, INK, 16),
      textLines(report.measurements.notice, 10, bold, INK, 13),
      ...report.measurements.items.map((line) => textLines(line, 11, font, INK, 14)),
    );
  } else if (!summaryBlocks.length) {
    block(headingLines('1. Claim info'), textLines('No measurements were entered.', 11, font, MUTED, 14));
  } else {
    block(textLines('No measurements were entered.', 11, font, MUTED, 14));
  }

  block(
    headingLines('2. Photo log'),
    textLines('Each caption, location, and note was entered by the homeowner. Blank means nothing was typed.', 11, font, INK, 14),
  );
  if (!report.photos.length) {
    block(textLines('No photos were uploaded.', 11, font, INK, 14));
  }
  for (const photo of report.photos) {
    const image = await embedPhoto(doc, photo);
    const captionLines = [
      ...textLines(`Photo ${photo.index} — ${photo.filename}`, 12, bold, INK, 16),
      ...(image ? [] : textLines('This photo could not be placed in the PDF. The file name is listed above.', 11, font, INK, 14)),
      ...textLines('Caption you entered', 10, bold, INK, 13),
      ...textLines(photo.caption || 'No caption entered.', 11, font, INK, 14),
      ...textLines('Location you entered', 10, bold, INK, 13),
      ...textLines(photo.location || 'No location entered.', 11, font, INK, 14),
      ...textLines('Notes you entered', 10, bold, INK, 13),
      ...textLines(photo.notes || 'No notes entered.', 11, font, INK, 14),
    ];
    const textHeight = captionLines.reduce((sum, line) => sum + line.advance, 0);
    let drawH = 0;
    let drawW = 0;
    if (image) {
      const scale = Math.min(width / image.width, 240 / image.height, 1);
      drawW = image.width * scale;
      drawH = image.height * scale;
    }
    const total = textHeight + drawH + (image ? 10 : 0);
    if (!page) addPage();
    if (total <= pageRoom && y - total < bottom) addPage();
    if (image) {
      if (y - drawH - 8 < bottom) addPage();
      page.drawImage(image, { x: MARGIN, y: y - drawH, width: drawW, height: drawH });
      contentHeights[contentHeights.length - 1] += drawH;
      y -= drawH + 8;
    }
    paintBlock(captionLines);
  }

  function itemBlock(entry) {
    return [
      ...textLines(entry.title, 12, bold, INK, 16),
      ...textLines(`Often written on an estimate as: ${entry.estimateName}`, 10, font, MUTED, 13),
      ...textLines(entry.plain, 11, font, INK, 14),
    ];
  }

  report.damage.forEach((line, index) => {
    const body = [
      ...textLines(`${index + 1}. ${line.title}`, 12, bold, INK, 16),
      ...textLines(`Often written on an estimate as: ${line.estimateName}`, 10, font, MUTED, 13),
      ...textLines(line.detail, 11, font, INK, 14),
    ];
    if (index === 0) {
      block(headingLines('3. Damage list'), textLines(report.damageIntro, 11, font, INK, 14), body);
    } else {
      block(body);
    }
  });

  report.general.forEach((entry, index) => {
    if (index === 0) {
      block(
        headingLines('4. Commonly missed items to ask about'),
        textLines(report.generalIntro, 11, font, INK, 14),
        textLines('General list', 12, bold, INK, 16),
        itemBlock(entry),
      );
    } else {
      block(itemBlock(entry));
    }
  });
  report.relevant.forEach((entry, index) => {
    if (index === 0) {
      block(
        textLines('Included from what you entered', 12, bold, INK, 16),
        textLines(report.relevantIntro, 11, font, INK, 14),
        itemBlock(entry),
      );
    } else {
      block(itemBlock(entry));
    }
  });
  if (!report.relevant.length) {
    block(
      textLines('Included from what you entered', 12, bold, INK, 16),
      textLines(report.relevantIntro, 11, font, INK, 14),
      textLines('No extra items were added from the form.', 11, font, INK, 14),
    );
  }

  report.questions.forEach((question, index) => {
    const lines = textLines(`${index + 1}. ${question}`, 11, font, INK, 14);
    if (index === 0) block(headingLines('5. Questions to ask your adjuster'), lines);
    else block(lines);
  });

  report.nextSteps.forEach((step, index) => {
    const lines = textLines(`${index + 1}. ${step}`, 11, font, INK, 14);
    if (index === 0) block(headingLines('6. Claim checklist and next steps'), lines);
    else block(lines);
  });

  const pages = doc.getPages();
  pages.forEach((target, index) => {
    const label = `Page ${index + 1} of ${pages.length}`;
    target.drawText(label, {
      x: PAGE_W - MARGIN - font.widthOfTextAtSize(label, 8),
      y: 12,
      size: 8,
      font,
      color: MUTED,
    });
  });

  const bytes = Buffer.from(await doc.save({ useObjectStreams: false }));
  return {
    bytes,
    pageCount: pages.length,
    footerDraws,
    contentHeights,
    splitBlocks,
  };
}

module.exports = {
  renderStormPdf,
  photoCanEmbed,
  standaloneBytes,
  pdfText,
  wrap,
};
