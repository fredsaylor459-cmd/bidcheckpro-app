import { NextResponse } from 'next/server';
import { handleCaption } from '../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.', code: 'invalid_json' }, { status: 400 });
  }
  const result = await handleCaption(body);
  return NextResponse.json(result.json, { status: result.status });
}
