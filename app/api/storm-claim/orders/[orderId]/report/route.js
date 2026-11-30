import { NextResponse } from 'next/server';
import { handleReport } from '../../../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const result = await handleReport({
    orderId: params.orderId,
    token: (req.headers.get('x-storm-claim-token') || '').trim(),
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : '',
  });
  if (result.bytes) {
    return new NextResponse(result.bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="storm-claim-prep-report.pdf"',
        'Cache-Control': 'no-store',
      },
    });
  }
  return NextResponse.json(result.json, { status: result.status });
}
