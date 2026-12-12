/**
 * BidCheckPro — daily commercial creative pack
 * Vertical 9:16 spots for TikTok, Facebook Reels, YouTube Shorts.
 * Open player.html, pick a day, record the phone frame.
 */
window.BIDCHECK_ADS = [
  {
    id: 'day-01',
    day: 1,
    title: 'The Math Trap',
    runtimeSec: 18,
    hook: 'Your bid says $2,660. The lines add up to $2,160.',
    angle: 'Arithmetic red flag — cents-accurate double check',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Free preview → BidCheckPro',
    url: 'bidcheckpro.com',
    priceCue: 'From $79',
    beats: [
      { t: 0, screen: 'HOOK', text: 'Your contractor’s total:', sub: '$2,660' },
      { t: 3, screen: 'REVEAL', text: 'Add the lines yourself.', sub: '$2,160' },
      { t: 6, screen: 'FLAG', text: '$500 missing.', sub: 'BidCheckPro catches it in cents.' },
      { t: 10, screen: 'PROOF', text: 'Math checked twice.', sub: 'Roof · kitchen · bath · framing · new build' },
      { t: 14, screen: 'CTA', text: 'Paste the bid. Free preview.', sub: 'BidCheckPro · from $79' },
    ],
    voiceover: [
      'Your contractor’s total says two thousand six sixty.',
      'Add the lines yourself — two thousand one sixty.',
      'That’s five hundred dollars sitting in thin air.',
      'BidCheckPro checks the math twice, in cents.',
      'Paste the bid. Free preview.',
    ],
    onScreenText: [
      'TOTAL: $2,660',
      'LINES: $2,160',
      'FLAG: $500 gap',
      'Checked twice · in cents',
      'Free preview · BidCheckPro',
    ],
    captions: {
      tiktok:
        'Your bid total and the line items don’t match. BidCheckPro finds the gap in cents before you sign. Free preview. #bidcheck #contractor #homeowner #construction #hometips',
      facebook:
        'Before you sign that remodel bid: do the line items actually add up to the total? BidCheckPro double-checks the math in cents — roofs, kitchens, baths, framing, new builds. Free preview. From $79.',
      youtube:
        'Bid math that doesn’t add up costs homeowners hundreds. BidCheckPro flags $2,160 vs $2,660 style gaps in seconds. Free preview → BidCheckPro. #Shorts #construction #homeowner',
    },
    hashtags: ['#BidCheckPro', '#ContractorTips', '#HomeRemodel', '#BeforeYouSign', '#Construction'],
    shotList: [
      '0–3s: Close on printed bid total circled, handheld',
      '3–6s: Finger adding line items / highlighter swipe',
      '6–10s: Red flag overlay “$500 gap” on screen',
      '10–14s: Product UI or typed paste mock',
      '14–18s: End card BidCheckPro + Free preview',
    ],
  },
  {
    id: 'day-02',
    day: 2,
    title: 'What’s Not Written',
    runtimeSec: 20,
    hook: 'Demo is on the bid. Haul-off isn’t.',
    angle: 'Missing scope — combined lines don’t cover unnamed work',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'See what’s missing · Free preview',
    url: 'bidcheckpro.com',
    priceCue: 'From $79',
    beats: [
      { t: 0, screen: 'HOOK', text: '“Demo included.”', sub: 'Looks fine… until the dumpster bill.' },
      { t: 4, screen: 'REVEAL', text: 'Haul-off is not on the bid.', sub: 'A combined line only covers what it names.' },
      { t: 9, screen: 'FLAG', text: 'BidCheckPro names what’s missing.', sub: 'Roof · kitchen · bath · framing · new build' },
      { t: 14, screen: 'CTA', text: 'Don’t pay for silence.', sub: 'Paste the bid. Free preview.' },
    ],
    voiceover: [
      'The bid says demo is included.',
      'It never says haul-off.',
      'A combined line only covers the parts it names.',
      'BidCheckPro names what’s not written.',
      'Paste the bid. Free preview.',
    ],
    onScreenText: [
      'Demo ✓',
      'Haul-off — not in this bid',
      'Headings ≠ work',
      'Free preview · BidCheckPro',
    ],
    captions: {
      tiktok:
        '“Demo included” ≠ haul-off. BidCheckPro flags what’s not written on roof, kitchen, bath, framing, and new-build bids. Free preview. #remodel #contractor #hiddenfees',
      facebook:
        'Headings aren’t work. Combined lines don’t cover unnamed scope. BidCheckPro lists what’s missing before you sign — then checks the math and the paperwork. Free preview. From $79.',
      youtube:
        'The most expensive words on a bid are the ones that aren’t there. BidCheckPro finds missing haul-off, permits, and more. Free preview. #Shorts #remodel',
    },
    hashtags: ['#BidCheckPro', '#HiddenFees', '#HomeRemodel', '#Contractor', '#ScopeCreep'],
    shotList: [
      '0–4s: Tear-out / demo pile, text “Demo included”',
      '4–9s: Empty curb / dumpster fee invoice flash',
      '9–14s: Flag list UI: “Not in this bid: Haul-off”',
      '14–20s: End card + CTA',
    ],
  },
  {
    id: 'day-03',
    day: 3,
    title: 'Apples to Apples',
    runtimeSec: 22,
    hook: 'Two bids. Same job. Not the same work.',
    angle: 'Compare two bids — apples-to-apples totals',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Compare my bids · $149',
    url: 'bidcheckpro.com',
    priceCue: '$149 compare',
    beats: [
      { t: 0, screen: 'HOOK', text: 'Bid A: $18,400', sub: 'Bid B: $16,900' },
      { t: 4, screen: 'REVEAL', text: 'Same job. Different scope.', sub: 'The cheaper one left things out.' },
      { t: 9, screen: 'PROOF', text: 'Apples-to-apples total.', sub: 'Only prices that exist on both bids.' },
      { t: 15, screen: 'CTA', text: 'Compare two bids.', sub: 'BidCheckPro · $149' },
    ],
    voiceover: [
      'Two bids. Eighteen four versus sixteen nine.',
      'Same job on paper — not the same work.',
      'BidCheckPro lines them up apples to apples.',
      'It only adds a price that is on its own line in the other bid.',
      'Compare two bids for one forty-nine.',
    ],
    onScreenText: [
      'A $18,400 · B $16,900',
      'Scope ≠ equal',
      'Apples-to-apples adjust',
      'Compare · $149',
    ],
    captions: {
      tiktok:
        'Cheaper isn’t always cheaper. BidCheckPro compares two bids apples-to-apples so you see real scope gaps. $149. #comparebids #homeowner #contractor',
      facebook:
        'Got two remodel quotes? BidCheckPro maps the same work written differently into one item, then builds an apples-to-apples total. Compare two bids — $149. Free preview available first.',
      youtube:
        'Stop picking the low bid blind. BidCheckPro compares scope side by side. $149. #Shorts #constructionquotes',
    },
    hashtags: ['#BidCheckPro', '#CompareBids', '#HomeownerTips', '#Remodel', '#Quotes'],
    shotList: [
      '0–4s: Split screen two bid PDFs',
      '4–9s: Highlight missing line on cheaper bid',
      '9–15s: Apples-to-apples adjust animation',
      '15–22s: Pricing card Compare $149',
    ],
  },
  {
    id: 'day-04',
    day: 4,
    title: 'Paperwork Red Flags',
    runtimeSec: 20,
    hook: 'Cash only. No lien waiver. Vague warranty.',
    angle: 'Contract paperwork checks',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Check the paperwork · Free preview',
    url: 'bidcheckpro.com',
    priceCue: 'From $79',
    beats: [
      { t: 0, screen: 'HOOK', text: 'Looks like a deal.', sub: 'Read the fine print.' },
      { t: 4, screen: 'FLAG', text: 'Cash only.', sub: 'Not in this bid: lien waivers' },
      { t: 9, screen: 'FLAG', text: '“Warranty” with no terms.', sub: 'Vague items get flagged.' },
      { t: 14, screen: 'CTA', text: 'Paperwork check included.', sub: 'BidCheckPro · free preview' },
    ],
    voiceover: [
      'The number looks good.',
      'Cash only. No lien waiver. Warranty with no terms.',
      'BidCheckPro checks the contract paperwork with the math and the missing scope.',
      'Free preview before you sign.',
    ],
    onScreenText: [
      'Cash only ⚠',
      'Lien waivers — missing',
      'Vague warranty ⚠',
      'Paperwork · Free preview',
    ],
    captions: {
      tiktok:
        'Cash only + no lien waiver = walk away until you check. BidCheckPro flags paperwork gaps with the bid review. Free preview. #lienwaiver #contractor #homeowner',
      facebook:
        'BidCheckPro doesn’t only check math. It flags contract paperwork issues — cash-only terms, missing lien waivers, vague warranties — so you know what to ask before you sign. Free preview. From $79.',
      youtube:
        'The bid number is only half the risk. BidCheckPro checks paperwork too. Free preview. #Shorts #homeimprovement',
    },
    hashtags: ['#BidCheckPro', '#LienWaiver', '#ContractTips', '#Homeowner', '#BeforeYouSign'],
    shotList: [
      '0–4s: Signature pen hovering over bid',
      '4–9s: Stamp overlays: Cash only / Missing lien waiver',
      '9–14s: Highlight vague “Warranty” line',
      '14–20s: End card',
    ],
  },
  {
    id: 'day-05',
    day: 5,
    title: 'Contractor Side',
    runtimeSec: 18,
    hook: 'Sending a bid? Find what you left off.',
    angle: 'Sending side — protect your margin and reputation',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Check one bid · $79',
    url: 'bidcheckpro.com',
    priceCue: '$79',
    beats: [
      { t: 0, screen: 'HOOK', text: 'You’re sending the bid.', sub: 'What did you leave off?' },
      { t: 4, screen: 'PROOF', text: 'Missed haul-off. Missed permit.', sub: 'That’s your margin walking out.' },
      { t: 9, screen: 'PROOF', text: '36 years of trades experience.', sub: 'Built into the check.' },
      { t: 13, screen: 'CTA', text: 'Find gaps before the owner does.', sub: 'BidCheckPro · $79' },
    ],
    voiceover: [
      'You’re sending this bid.',
      'Find what you left off before the owner does.',
      'Missed haul-off and permits eat your margin.',
      'Built on thirty-six years of trades experience.',
      'Check one bid for seventy-nine.',
    ],
    onScreenText: [
      'Side: Sending',
      'Find what you left off',
      '36 years trades experience',
      'Check one bid · $79',
    ],
    captions: {
      tiktok:
        'Contractors: run your own bid through BidCheckPro before you send it. Catch what you left off. $79. #contractorlife #constructionbusiness',
      facebook:
        'Sending a roof, kitchen, bath, framing, or new-build bid? BidCheckPro finds missing scope and math gaps before the customer does. Single bid review $79. Built on 36 years of trades experience.',
      youtube:
        'Protect your margin. BidCheckPro flags what you left off your own bid. $79. #Shorts #contractor',
    },
    hashtags: ['#BidCheckPro', '#ContractorLife', '#ConstructionBusiness', '#Bidding', '#Trades'],
    shotList: [
      '0–4s: Contractor at truck / laptop preparing bid',
      '4–9s: Checklist flags appearing',
      '9–13s: “36 years” title card',
      '13–18s: Pricing CTA $79',
    ],
  },
  {
    id: 'day-06',
    day: 6,
    title: 'Receiving Side',
    runtimeSec: 18,
    hook: 'Got a bid? Find the padding before you sign.',
    angle: 'Receiving side — homeowner protection',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Free preview before you sign',
    url: 'bidcheckpro.com',
    priceCue: 'From $79',
    beats: [
      { t: 0, screen: 'HOOK', text: 'You received a bid.', sub: 'Looks clean. Is it?' },
      { t: 4, screen: 'REVEAL', text: 'Padding hides in vague lines.', sub: 'And in math that doesn’t add up.' },
      { t: 9, screen: 'PROOF', text: 'Questions to ask — built in.', sub: 'Before the deposit leaves your account.' },
      { t: 13, screen: 'CTA', text: 'Find padding before you sign.', sub: 'Free preview · BidCheckPro' },
    ],
    voiceover: [
      'You received this bid.',
      'Find the padding before you sign.',
      'Vague lines and bad math cost real money.',
      'BidCheckPro gives you questions to ask.',
      'Start with a free preview.',
    ],
    onScreenText: [
      'Side: Receiving',
      'Find padding before you sign',
      'Questions to ask →',
      'Free preview',
    ],
    captions: {
      tiktok:
        'Got a remodel bid? BidCheckPro finds padding, missing scope, and math errors before you sign. Free preview. #homeowner #remodeltips',
      facebook:
        'Before you write a deposit: paste the bid into BidCheckPro. Free preview flags what’s missing, checks math twice, and surfaces paperwork risks. Full review from $79.',
      youtube:
        'Don’t sign blind. BidCheckPro finds padding in contractor bids. Free preview. #Shorts #homeowner',
    },
    hashtags: ['#BidCheckPro', '#HomeownerTips', '#Remodel', '#BeforeYouSign', '#Deposit'],
    shotList: [
      '0–4s: Homeowner opening email / PDF bid',
      '4–9s: Highlight vague allowance lines',
      '9–13s: “Questions to ask” list animates',
      '13–18s: Free preview CTA',
    ],
  },
  {
    id: 'day-07',
    day: 7,
    title: 'Full Project Cover',
    runtimeSec: 22,
    hook: 'Change orders eat projects. Cover yours.',
    angle: 'Full project coverage $359 + weekly CTA rotation closer',
    platforms: ['TikTok', 'Facebook', 'YouTube'],
    cta: 'Cover my project · $359',
    url: 'bidcheckpro.com',
    priceCue: '$359 · or start free',
    beats: [
      { t: 0, screen: 'HOOK', text: 'The first bid is never the last cost.', sub: 'Change orders. Draws. Scope gaps.' },
      { t: 5, screen: 'PROOF', text: 'Full project coverage.', sub: 'Change orders + draw schedule' },
      { t: 10, screen: 'PROOF', text: 'Or start smaller.', sub: '$79 one bid · $149 compare' },
      { t: 15, screen: 'CTA', text: 'Paste a bid today.', sub: 'BidCheckPro · free preview' },
    ],
    voiceover: [
      'The first bid is never the last cost.',
      'Change orders and draw schedules need the same hard look.',
      'Full project coverage is three fifty-nine.',
      'Or start with one bid for seventy-nine — free preview first.',
      'BidCheckPro. Paste the bid.',
    ],
    onScreenText: [
      'Change orders happen',
      'Full project · $359',
      'Single $79 · Compare $149',
      'Free preview → BidCheckPro',
    ],
    captions: {
      tiktok:
        'Change orders eat projects. BidCheckPro covers the bid, the compare, or the full project. Free preview first. #changeorder #construction #homeowner',
      facebook:
        'Pricing that matches the work: Single bid $79 · Compare two $149 · Full project (change orders + draw schedule) $359. Free preview on BidCheckPro — paste a PDF, photo, or text.',
      youtube:
        'Cover the whole project before the change orders start. BidCheckPro from $79. Free preview. #Shorts #construction',
    },
    hashtags: ['#BidCheckPro', '#ChangeOrder', '#NewBuild', '#ProjectManagement', '#HomeBuild'],
    shotList: [
      '0–5s: Jobsite time-lapse + change-order paperwork',
      '5–10s: Pricing tiers card animation',
      '10–15s: Three price points on screen',
      '15–22s: Brand end card + free preview',
    ],
  },
];
