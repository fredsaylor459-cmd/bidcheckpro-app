'use strict';

const {
  US_STATES,
  ROOF_TYPES,
  LAYER_OPTIONS,
  STORY_OPTIONS,
  OBSERVATIONS,
} = require('./copy');

const STATE_SET = new Set(US_STATES.map((row) => row[0]));
const ROOF_SET = new Set(ROOF_TYPES.map((row) => row[0]));
const LAYER_SET = new Set(LAYER_OPTIONS.map((row) => row[0]));
const STORY_SET = new Set(STORY_OPTIONS.map((row) => row[0]));
const OBS_SET = new Set(OBSERVATIONS.map((row) => row[0]));

function cleanLine(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanNotes(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim()
    .slice(0, max);
}

function utcDay(date) {
  return date.toISOString().slice(0, 10);
}

function isRealDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [year, month, day] = iso.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.getUTCFullYear() === year
    && utc.getUTCMonth() === month - 1
    && utc.getUTCDate() === day;
}

function normalizeClaim(body = {}, now = new Date()) {
  const errors = [];
  if (body.contactInsurer === true || body.notifyInsurer === true || body.fileClaim === true) {
    return {
      ok: false,
      code: 'no_insurer_contact',
      errors: ['This product does not contact your insurer or file a claim.'],
    };
  }
  if (body.educationConsent !== true) {
    errors.push('Check the box that says you will send this report yourself.');
  }

  const homeownerName = cleanLine(body.homeownerName, 80);
  const address1 = cleanLine(body.address1, 120);
  const address2 = cleanLine(body.address2, 120);
  const city = cleanLine(body.city, 80);
  const state = cleanLine(body.state, 2).toUpperCase();
  const zip = cleanLine(body.zip, 10);
  const stormName = cleanLine(body.stormName, 80);
  const dateOfLoss = cleanLine(body.dateOfLoss, 10);
  const insurerName = cleanLine(body.insurerName, 80);
  const roofType = cleanLine(body.roofType, 20);
  const layers = cleanLine(body.layers, 10);
  const pitch = cleanLine(body.pitch, 40);
  const stories = body.stories == null || body.stories === '' ? '' : cleanLine(body.stories, 10);
  const seenNotes = cleanNotes(body.seenNotes, 1000);
  const measurementNotes = cleanNotes(body.measurementNotes, 800);

  if (address1.length < 4) errors.push('Type the street address.');
  if (city.length < 2) errors.push('Type the city.');
  if (!STATE_SET.has(state)) errors.push('Choose a state.');
  if (!/^\d{5}(?:-\d{4})?$/.test(zip)) errors.push('Type a 5-digit ZIP code.');
  if (stormName.length < 2) errors.push('Type the storm name.');
  if (!isRealDate(dateOfLoss)) errors.push('Type the date of loss.');
  else if (dateOfLoss > utcDay(now)) errors.push('The date of loss cannot be in the future.');
  else if (dateOfLoss < '1990-01-01') errors.push('Type a date of loss after 1989.');
  if (!ROOF_SET.has(roofType)) errors.push('Choose a roof type, or choose I do not know.');
  if (!LAYER_SET.has(layers)) errors.push('Choose how many layers, or choose I do not know.');
  if (!STORY_SET.has(stories)) errors.push('Choose the number of stories, or skip it.');

  let roofAgeYears = null;
  const ageRaw = body.roofAgeYears;
  const ageUnknown = body.roofAgeUnknown === true || ageRaw === 'unknown' || ageRaw === '' || ageRaw == null;
  if (!ageUnknown) {
    const age = Number(ageRaw);
    if (!Number.isInteger(age) || age < 0 || age > 120) {
      errors.push('Type the roof age in whole years, or mark that you do not know.');
    } else {
      roofAgeYears = age;
    }
  }

  const rawObs = Array.isArray(body.observations) ? body.observations : [];
  const observations = [];
  for (const item of rawObs) {
    const id = cleanLine(item, 40);
    if (!OBS_SET.has(id)) {
      errors.push('One of the damage boxes was not recognized.');
      break;
    }
    if (!observations.includes(id)) observations.push(id);
  }
  if (observations.length === 0 && !seenNotes) {
    errors.push('Choose what you see, or write a short note about the damage.');
  }

  let squares = null;
  if (body.squares != null && String(body.squares).trim() !== '') {
    const value = Number(body.squares);
    if (!Number.isFinite(value) || value <= 0 || value > 400) {
      errors.push('Roof area must be a number of squares between 1 and 400, or blank.');
    } else {
      squares = Math.round(value * 10) / 10;
    }
  }

  if (errors.length) return { ok: false, code: 'invalid_claim', errors };

  return {
    ok: true,
    claim: {
      homeownerName,
      address1,
      address2,
      city,
      state,
      zip,
      stormName,
      dateOfLoss,
      insurerName,
      roofType,
      roofAgeYears,
      layers,
      observations,
      seenNotes,
      squares,
      stories,
      pitch,
      measurementNotes,
      educationConsent: true,
    },
  };
}

module.exports = {
  normalizeClaim,
  cleanLine,
  cleanNotes,
  STATE_SET,
  OBS_SET,
};
