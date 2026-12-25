'use strict';

const CAPTION_LABEL = 'Suggested from your notes. This is not an inspection. Edit the words before you keep them.';

const BANNED = [
  /maximize/i,
  /get you paid/i,
  /settlement/i,
  /negotiat/i,
  /percent/i,
  /\bprice\b/i,
  /\$\d/,
];

let testClient = null;

function setCaptionClientForTests(client) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Caption test client refused outside NODE_ENV=test');
  }
  testClient = client;
}

function cleanSuggestion(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > 180) return null;
  if (BANNED.some((pattern) => pattern.test(trimmed))) return null;
  return trimmed;
}

async function defaultCaptionClient({ filename, location, notes, observations }) {
  const apiKey = process.env.AI_API_KEY;
  const apiUrl = process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions';
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: 'Write one short photo caption a homeowner can edit. Use only the notes given. Do not claim you inspected the property. Do not mention money or a claim outcome. One sentence.',
        },
        {
          role: 'user',
          content: JSON.stringify({ filename, location, notes, observations }),
        },
      ],
    }),
  });
  if (!response.ok) {
    const error = new Error('caption_failed');
    error.code = 'caption_failed';
    throw error;
  }
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';
  return cleanSuggestion(content);
}

function captionsAvailable(env = process.env) {
  if (env.NODE_ENV === 'test' && testClient) return true;
  return Boolean(env.AI_API_KEY);
}

function getCaptionClient() {
  if (process.env.NODE_ENV === 'test' && testClient) return testClient;
  if (!process.env.AI_API_KEY) return null;
  return defaultCaptionClient;
}

async function suggestCaption(input = {}) {
  const client = getCaptionClient();
  if (!client) {
    return { available: false, caption: null, label: null };
  }
  const location = String(input.location || '').trim();
  const notes = String(input.notes || '').trim();
  if (!location && !notes) {
    return {
      available: true,
      caption: null,
      label: CAPTION_LABEL,
      error: 'Add a location or a note, then ask for a suggestion.',
    };
  }
  try {
    const caption = cleanSuggestion(await client({
      filename: String(input.filename || '').slice(0, 80),
      location: location.slice(0, 120),
      notes: notes.slice(0, 500),
      observations: Array.isArray(input.observations) ? input.observations.slice(0, 8) : [],
    }));
    return { available: true, caption, label: CAPTION_LABEL };
  } catch {
    return {
      available: true,
      caption: null,
      label: CAPTION_LABEL,
      error: 'A caption suggestion was not available. Type your own.',
    };
  }
}

module.exports = {
  CAPTION_LABEL,
  setCaptionClientForTests,
  captionsAvailable,
  suggestCaption,
  cleanSuggestion,
};
