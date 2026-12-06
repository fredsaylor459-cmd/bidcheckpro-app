import { NextResponse } from 'next/server';
import { handleExtract } from '../../../lib/handlers.js';

export async function POST(req) {
  let form;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid request.', code: 'invalid_json' }, { status: 400 });
  }
  const file = form.get('file');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return NextResponse.json({ error: 'Choose a PDF or a photo.', code: 'file_required' }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const result = await handleExtract({
    bytes,
    filename: typeof file.name === 'string' ? file.name : '',
    mime: typeof file.type === 'string' ? file.type : '',
    consent: form.get('consent') === 'true',
  });
  return NextResponse.json(result.json, { status: result.status });
}
