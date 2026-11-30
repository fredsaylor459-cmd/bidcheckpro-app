'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeClaim } = require('../lib/storm-claim/claim');
const { buildStormReport } = require('../lib/storm-claim/report');
const { renderStormPdf } = require('../lib/storm-claim/pdf');

async function main() {
  const normalized = normalizeClaim({
    homeownerName: 'Alex Rivera',
    address1: '418 Palm Court',
    city: 'Tampa',
    state: 'FL',
    zip: '33602',
    stormName: 'Hurricane Isaias',
    dateOfLoss: '2026-10-09',
    insurerName: 'Sample Mutual',
    roofType: 'asphalt',
    roofAgeYears: 16,
    layers: '2',
    observations: ['missing_shingles', 'lifted_tabs', 'hail', 'leaks', 'gutter_fascia'],
    squares: 28,
    stories: '2',
    pitch: '7/12',
    measurementNotes: 'I stepped off the front eave at about 42 feet.',
    seenNotes: 'Shingles in the front yard and a brown stain in the hallway.',
    educationConsent: true,
  }, new Date('2026-11-30T15:00:00Z'));
  if (!normalized.ok) {
    console.error(normalized.errors.join('\n'));
    process.exit(1);
  }
  const photos = [
    {
      filename: 'front-slope.jpg',
      contentType: 'image/jpeg',
      caption: 'Missing shingles on the front slope',
      location: 'Front slope, above the porch',
      notes: 'Tabs were in the front yard the morning after the storm.',
      bytes: fs.readFileSync(path.join(__dirname, '..', 'tests/fixtures/canvas-roof.jpg')),
    },
    {
      filename: 'hallway-ceiling.jpg',
      contentType: 'image/jpeg',
      caption: 'Brown stain on the hallway ceiling',
      location: 'Upstairs hallway',
      notes: 'The stain was larger the next day. This is the homeowner note.',
      bytes: fs.readFileSync(path.join(__dirname, '..', 'tests/fixtures/canvas-ceiling.jpg')),
    },
  ];
  const report = buildStormReport(normalized.claim, photos, new Date('2026-11-30T15:00:00Z'));
  const pdf = await renderStormPdf(report);
  const out = process.env.SAMPLE_PDF || '/opt/cursor/artifacts/storm-claim-sample.pdf';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pdf.bytes);
  console.log(`${out} pages=${pdf.pageCount} bytes=${pdf.bytes.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
