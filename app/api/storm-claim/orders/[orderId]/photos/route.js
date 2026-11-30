import { NextResponse } from 'next/server';
import { handleAddPhoto } from '../../../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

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
