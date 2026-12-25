'use strict';

let testClient = null;
let testVision = null;

function setModelClientForTests(client) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Model test client refused outside NODE_ENV=test');
  }
  testClient = client;
}

function setVisionClientForTests(client) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Vision test client refused outside NODE_ENV=test');
  }
  testVision = client;
}

function visionConfigured() {
  return Boolean(process.env.AI_API_KEY) || (process.env.NODE_ENV === 'test' && Boolean(testVision));
}

async function defaultModelClient({ bidText, side, thorough }) {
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
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: thorough
            ? 'Return JSON flags, summary, and questions for a full single-bid review.'
            : 'Return JSON flags, summary, and questions. This is a free preview.',
        },
        { role: 'user', content: bidText },
      ],
    }),
  });
  if (!response.ok) {
    const error = new Error('model_failed');
    error.code = 'model_failed';
    throw error;
  }
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  return JSON.parse(content);
}

function getModelClient() {
  if (process.env.NODE_ENV === 'test' && testClient) return testClient;
  if (!process.env.AI_API_KEY) return null;
  return defaultModelClient;
}

async function readBidImage({ bytes, mime }) {
  if (process.env.NODE_ENV === 'test' && testVision) {
    return testVision({ bytes, mime });
  }
  if (!process.env.AI_API_KEY) return null;
  const apiUrl = process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions';
  const encoded = Buffer.from(bytes).toString('base64');
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Read this bid or plan. Return only the words you can see, one line per row. Do not add prices or items that are not written.' },
            { type: 'image_url', image_url: { url: `data:${mime || 'image/png'};base64,${encoded}` } },
          ],
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : null;
}

module.exports = {
  setModelClientForTests,
  setVisionClientForTests,
  getModelClient,
  readBidImage,
  visionConfigured,
};
