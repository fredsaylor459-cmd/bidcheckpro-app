'use strict';

// Exact footer and page disclaimer. Do not paraphrase.
const DISCLAIMER = 'BidCheckPro is not a public adjuster, attorney, or insurance company. This report is educational documentation you prepare and send yourself. We do not file, negotiate, or contact your insurer for you. Consider a licensed public adjuster or attorney for help with your claim.';

const STATE_LICENSE_NOTE = 'In Florida, California, and North Carolina, only a licensed public adjuster or an attorney may prepare, file, or negotiate an insurance claim for someone else for pay. BidCheckPro does not prepare, file, or negotiate claims for you. This product is education and documentation you prepare and send yourself.';

const LICENSE_STATES = ['FL', 'CA', 'NC'];

const US_STATES = [
  ['AL', 'Alabama'],
  ['AK', 'Alaska'],
  ['AZ', 'Arizona'],
  ['AR', 'Arkansas'],
  ['CA', 'California'],
  ['CO', 'Colorado'],
  ['CT', 'Connecticut'],
  ['DE', 'Delaware'],
  ['DC', 'District of Columbia'],
  ['FL', 'Florida'],
  ['GA', 'Georgia'],
  ['HI', 'Hawaii'],
  ['ID', 'Idaho'],
  ['IL', 'Illinois'],
  ['IN', 'Indiana'],
  ['IA', 'Iowa'],
  ['KS', 'Kansas'],
  ['KY', 'Kentucky'],
  ['LA', 'Louisiana'],
  ['ME', 'Maine'],
  ['MD', 'Maryland'],
  ['MA', 'Massachusetts'],
  ['MI', 'Michigan'],
  ['MN', 'Minnesota'],
  ['MS', 'Mississippi'],
  ['MO', 'Missouri'],
  ['MT', 'Montana'],
  ['NE', 'Nebraska'],
  ['NV', 'Nevada'],
  ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'],
  ['NY', 'New York'],
  ['NC', 'North Carolina'],
  ['ND', 'North Dakota'],
  ['OH', 'Ohio'],
  ['OK', 'Oklahoma'],
  ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'],
  ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'],
  ['SD', 'South Dakota'],
  ['TN', 'Tennessee'],
  ['TX', 'Texas'],
  ['UT', 'Utah'],
  ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington'],
  ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
];

const PREFILL = {
  stormName: 'Hurricane Isaias',
  state: 'FL',
  dateOfLoss: '2026-10-09',
  button: 'Fill the Hurricane Isaias example',
  note: 'Example only: Hurricane Isaias, Florida, landfall October 9, 2026. Type your own address. Change the storm if yours was different.',
};

const ROOF_TYPES = [
  ['asphalt', 'Asphalt shingles'],
  ['wood', 'Wood shakes or wood shingles'],
  ['metal', 'Metal'],
  ['tile', 'Tile'],
  ['flat', 'Flat or rolled roofing'],
  ['unknown', 'I do not know'],
];

const LAYER_OPTIONS = [
  ['1', '1 layer'],
  ['2', '2 layers'],
  ['3+', '3 or more layers'],
  ['unknown', 'I do not know'],
];

const STORY_OPTIONS = [
  ['', 'Skip'],
  ['1', '1 story'],
  ['2', '2 stories'],
  ['3+', '3 or more stories'],
  ['unknown', 'I do not know'],
];

const OBSERVATIONS = [
  ['missing_shingles', 'Missing shingles'],
  ['lifted_tabs', 'Lifted or creased tabs'],
  ['hail', 'Hail hits'],
  ['leaks', 'Leaks or ceiling stains'],
  ['gutter_fascia', 'Gutter or fascia damage'],
  ['siding', 'Siding'],
  ['windows', 'Windows'],
  ['fence_other', 'Fence or other'],
];

function stateName(code) {
  const found = US_STATES.find((row) => row[0] === code);
  return found ? found[1] : code;
}

function pairs(rows) {
  return rows.map(([id, label]) => ({ id, label }));
}

module.exports = {
  DISCLAIMER,
  STATE_LICENSE_NOTE,
  LICENSE_STATES,
  US_STATES,
  PREFILL,
  ROOF_TYPES,
  LAYER_OPTIONS,
  STORY_OPTIONS,
  OBSERVATIONS,
  stateName,
  pairs,
};
