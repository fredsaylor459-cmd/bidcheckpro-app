import { NextResponse } from 'next/server';
import { handleOrderStatus } from '../../../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  const result = await handleOrderStatus({
    orderId: params.orderId,
    token: (req.headers.get('x-storm-claim-token') || '').trim(),
  });
  return NextResponse.json(result.json, { status: result.status });
}
