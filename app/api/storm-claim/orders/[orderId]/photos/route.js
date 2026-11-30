import { NextResponse } from 'next/server';
import { handleAddPhoto } from '../../../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

// A phone photo is sent as base64 inside JSON. 1.2MB of base64 is accepted.
// The handler allows up to 1.8 million base64 characters (about 1.2MB of image bytes).
// next.config.js sets the body parser limit to 2mb so this route is not cut off at 1mb.

function tokenFrom(req) {
  return (req.headers.get('x-storm-claim-token') || '').trim();
}

export async function POST(req, { params }) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.', code: 'invalid_json' }, { status: 400 });
  }
  const result = await handleAddPhoto({
    orderId: params.orderId,
    token: tokenFrom(req),
    body,
  });
  return NextResponse.json(result.json, { status: result.status });
}
