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

async function embedPhoto(doc, photo) {
  if (!photo.bytes || !photo.bytes.length) return null;
  try {
    if (photo.contentType === 'image/png' || (photo.bytes[0] === 0x89 && photo.bytes[1] === 0x50)) {
      return await doc.embedPng(photo.bytes);
    }
    if (photo.contentType === 'image/jpeg' || photo.bytes[0] === 0xff) {
      return await doc.embedJpg(photo.bytes);
    }
  } catch {
    return null;
  }
  return null;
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

  function addPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    drawHeader(page);
    drawFooter(page);
    y = PAGE_H - 56;
    return page;
  }

  function ensure(height) {
    if (!page || y - height < bottom) addPage();
  }

  function drawLines(lines, size, usedFont, color, gap) {
    for (const line of lines) {
      ensure(gap);
      page.drawText(line, { x: MARGIN, y: y - size, size, font: usedFont, color });
      y -= gap;
    }
  }

  function paragraph(text, size, usedFont, color, gap) {
    const blocks = pdfText(text).split(/\n+/);
    for (const block of blocks) {
      const lines = wrap(block, usedFont, size, width);
      if (!lines.length) continue;
      drawLines(lines, size, usedFont, color, gap);
      y -= 4;
    }
  }

  function heading(text) {
    ensure(28);
    y -= 8;
    page.drawText(pdfText(text), { x: MARGIN, y: y - 14, size: 14, font: bold, color: INK });
    y -= 20;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: MARGIN + 120, y },
      thickness: 1,
      color: RULE,
    });
    y -= 10;
  }

  function labeled(label, value) {
    paragraph(label, 10, bold, INK, 13);
    paragraph(value, 11, font, INK, 14);
  }

  addPage();
  paragraph(report.title, 20, bold, INK, 24);
  paragraph(`Prepared by ${report.preparedBy} on ${report.preparedOn}.`, 11, font, INK, 14);
  paragraph(report.intro, 11, font, INK, 14);
  paragraph(report.disclaimer, 11, bold, INK, 14);
  paragraph(report.stateLicenseNote, 10, font, INK, 13);
  if (report.stateCallout) paragraph(report.stateCallout, 11, bold, INK, 14);

  heading('1. Claim info');
  for (const row of report.summary) labeled(row.label, row.value);
  if (report.measurements) {
    paragraph('Measurements', 12, bold, INK, 16);
    paragraph(report.measurements.notice, 10, bold, INK, 13);
    for (const line of report.measurements.items) paragraph(line, 11, font, INK, 14);
  } else {
    paragraph('No measurements were entered.', 11, font, MUTED, 14);
  }

  heading('2. Photo log');
  paragraph('Each caption, location, and note was entered by the homeowner. Blank means nothing was typed.', 11, font, INK, 14);
  if (!report.photos.length) {
    paragraph('No photos were uploaded.', 11, font, INK, 14);
  }
  for (const photo of report.photos) {
    ensure(36);
    paragraph(`Photo ${photo.index} — ${photo.filename}`, 12, bold, INK, 16);
    const image = await embedPhoto(doc, photo);
    if (image) {
      const maxW = width;
      const maxH = 280;
      const scale = Math.min(maxW / image.width, maxH / image.height, 1);
      const drawW = image.width * scale;
      const drawH = image.height * scale;
      ensure(drawH + 8);
      page.drawImage(image, { x: MARGIN, y: y - drawH, width: drawW, height: drawH });
      y -= drawH + 8;
    } else {
      paragraph('This photo could not be placed in the PDF. The file name is listed above.', 11, font, INK, 14);
    }
    labeled('Caption you entered', photo.caption || 'No caption entered.');
    labeled('Location you entered', photo.location || 'No location entered.');
    labeled('Notes you entered', photo.notes || 'No notes entered.');
  }

  heading('3. Damage list');
  paragraph(report.damageIntro, 11, font, INK, 14);
  report.damage.forEach((line, index) => {
    paragraph(`${index + 1}. ${line.title}`, 12, bold, INK, 16);
    paragraph(`Often written on an estimate as: ${line.estimateName}`, 10, font, MUTED, 13);
    paragraph(line.detail, 11, font, INK, 14);
  });

  heading('4. Commonly missed items to ask about');
  paragraph(report.generalIntro, 11, font, INK, 14);
  paragraph('General list', 12, bold, INK, 16);
  for (const entry of report.general) {
    paragraph(entry.title, 12, bold, INK, 16);
    paragraph(`Often written on an estimate as: ${entry.estimateName}`, 10, font, MUTED, 13);
    paragraph(entry.plain, 11, font, INK, 14);
  }
  paragraph('Included from what you entered', 12, bold, INK, 16);
  paragraph(report.relevantIntro, 11, font, INK, 14);
  if (!report.relevant.length) {
    paragraph('No extra items were added from the form.', 11, font, INK, 14);
  }
  for (const entry of report.relevant) {
    paragraph(entry.title, 12, bold, INK, 16);
    paragraph(`Often written on an estimate as: ${entry.estimateName}`, 10, font, MUTED, 13);
    paragraph(entry.plain, 11, font, INK, 14);
  }

  heading('5. Questions to ask your adjuster');
  report.questions.forEach((question, index) => {
    paragraph(`${index + 1}. ${question}`, 11, font, INK, 14);
  });

  heading('6. Claim checklist and next steps');
  report.nextSteps.forEach((step, index) => {
    paragraph(`${index + 1}. ${step}`, 11, font, INK, 14);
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
  return { bytes, pageCount: pages.length, footerDraws };
}

module.exports = { renderStormPdf, pdfText, wrap };
