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
  const filename = typeof file.name === 'string' ? file.name : '';
  const mime = typeof file.type === 'string' ? file.type : '';
  let pdfReader;
  const pdfName = filename.toLowerCase().endsWith('.pdf') || mime === 'application/pdf';
  const pdfMagic = bytes.length >= 4 && bytes.slice(0, 4).toString() === '%PDF';
  if (pdfName || pdfMagic) {
    const { readPdfJsText } = await import('../../../lib/pdfjs-read.js');
    pdfReader = readPdfJsText;
  }
  const result = await handleExtract({
    bytes,
    filename,
    mime,
    consent: form.get('consent') === 'true',
    pdfReader,
  });
  return NextResponse.json(result.json, { status: result.status });
}
