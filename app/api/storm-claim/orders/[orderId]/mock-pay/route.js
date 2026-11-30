import { NextResponse } from 'next/server';
import { handleMockPay } from '../../../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const result = await handleMockPay({
    orderId: params.orderId,
    token: (req.headers.get('x-storm-claim-token') || '').trim(),
  });
  return NextResponse.json(result.json, { status: result.status });
}
