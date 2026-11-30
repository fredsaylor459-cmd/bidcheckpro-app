'use strict';

const { DISCLAIMER, STATE_LICENSE_NOTE, LICENSE_STATES, stateName } = require('./copy');
const {
  NEXT_STEPS,
  buildChecklist,
  buildDamageLines,
  buildQuestions,
  measurementItems,
  buildSummaryRows,
  formatIsoDate,
} = require('./checklist');

const MEASUREMENT_NOTICE = 'Homeowner-entered measurements. These numbers were typed by the homeowner. They are not a roof measurement from a contractor, not an adjuster measurement, and not a price.';

function stateCallout(state) {
  if (!LICENSE_STATES.includes(state)) return null;
  return `You entered ${stateName(state)}. In that state, only a licensed public adjuster or an attorney may prepare, file, or negotiate a claim for someone else for pay. You are preparing this packet yourself.`;
}

function buildStormReport(claim, photos = [], now = new Date()) {
  const checklist = buildChecklist(claim);
  const measurements = measurementItems(claim);
  return {
    title: 'Storm Claim Prep Report',
    footer: DISCLAIMER,
    disclaimer: DISCLAIMER,
    stateLicenseNote: STATE_LICENSE_NOTE,
    stateCallout: stateCallout(claim.state),
    preparedOn: formatIsoDate(now.toISOString().slice(0, 10)),
    preparedBy: claim.homeownerName ? claim.homeownerName : 'the homeowner',
    intro: 'This packet collects photos, notes, and questions the homeowner wrote down. It is not a scope of work, not an estimate, and not a claim filed by BidCheckPro. You send it yourself.',
    summary: buildSummaryRows(claim),
    measurements: measurements.length
      ? { notice: MEASUREMENT_NOTICE, items: measurements }
      : null,
    photos: photos.map((photo, index) => ({
      index: index + 1,
      filename: photo.filename || `photo-${index + 1}`,
      contentType: photo.contentType || '',
      caption: photo.caption || '',
      location: photo.location || '',
      notes: photo.notes || '',
      bytes: photo.bytes || null,
    })),
    damageIntro: 'These lines use plain estimating names so you can ask about them. They are not quantities and they are not prices. They describe what you reported.',
    damage: buildDamageLines(claim),
    generalIntro: 'These are items a roofing superintendent sees left off storm estimates again and again. Ask about the ones that fit the job. Skip the ones that do not. This is a list of questions, not a statement that a policy pays them.',
    general: checklist.general,
    relevantIntro: checklist.roofWork
      ? 'These were included because of the roof, the storm notes, or the damage boxes you checked.'
      : 'Roof-only items were left off because the form did not describe roof damage. If the roof was damaged, add that and make the report again before you rely on this list.',
    relevant: checklist.relevant,
    roofWork: checklist.roofWork,
    questions: buildQuestions(claim, checklist),
    nextSteps: NEXT_STEPS.slice(),
  };
}

module.exports = {
  MEASUREMENT_NOTICE,
  buildStormReport,
  stateCallout,
};
