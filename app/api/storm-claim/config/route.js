import { NextResponse } from 'next/server';
import { handleConfig } from '../../../../lib/storm-claim/handlers.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await handleConfig();
  return NextResponse.json(result.json, { status: result.status });
}
