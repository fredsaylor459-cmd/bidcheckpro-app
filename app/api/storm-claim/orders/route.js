import { NextResponse } from 'next/server';
import { handleCreateOrder } from '../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.', code: 'invalid_json' }, { status: 400 });
  }
  const result = await handleCreateOrder(body);
  return NextResponse.json(result.json, { status: result.status });
}
