const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'ads.js'), 'utf8');
eval(src.replace('window.BIDCHECK_ADS', 'global.BIDCHECK_ADS'));

for (const ad of global.BIDCHECK_ADS) {
  const lines = [
    `# Day ${ad.day}: ${ad.title}`,
    '',
    `**Runtime:** ${ad.runtimeSec}s · **Format:** 9:16 vertical (1080×1920)`,
    '**Platforms:** TikTok · Facebook Reels/Feed · YouTube Shorts',
    `**Hook:** ${ad.hook}`,
    `**Angle:** ${ad.angle}`,
    `**CTA:** ${ad.cta}`,
    `**Price cue:** ${ad.priceCue}`,
    '',
    '## Voiceover (record dry, then music bed -18dB)',
    '',
    ...ad.voiceover.map((line, i) => `${i + 1}. ${line}`),
    '',
    '## On-screen text (burned-in or captions)',
    '',
    ...ad.onScreenText.map((t) => `- ${t}`),
    '',
    '## Beat sheet',
    '',
    '| Time | Screen | Text | Sub |',
    '| --- | --- | --- | --- |',
    ...ad.beats.map((b) => `| ${b.t}s | ${b.screen} | ${b.text} | ${b.sub} |`),
    '',
    '## Shot list',
    '',
    ...ad.shotList.map((s, i) => `${i + 1}. ${s}`),
    '',
    '## Captions (paste at publish)',
    '',
    '### TikTok',
    ad.captions.tiktok,
    '',
    '### Facebook',
    ad.captions.facebook,
    '',
    '### YouTube Shorts',
    ad.captions.youtube,
    '',
    '## Hashtags',
    ad.hashtags.join(' '),
    '',
    '## Publish checklist',
    `- [ ] Export 1080×1920 H.264, ≤${ad.runtimeSec + 2}s`,
    '- [ ] Safe margins: keep text inside center 80%',
    '- [ ] Captions burned OR native auto-captions on',
    '- [ ] End card shows BidCheckPro + CTA for ≥3s',
    '- [ ] Link in bio / first comment: product URL',
    '- [ ] Cross-post same cut to TikTok, Facebook, YouTube same day',
    '',
  ];
  fs.writeFileSync(path.join(__dirname, ad.id, 'SCRIPT.md'), lines.join('\n'));
  console.log('wrote', ad.id);
}
