import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { getDocument } from 'npm:pdfjs-dist@4.10.38/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'npm:pdfjs-dist@4.10.38/legacy/build/pdf.worker.mjs';
import { createFinanceHandler } from './handler.js';
import { pdfLines, parseAccountLines } from '../../../src/features/finance/pdfAccount.js';
(globalThis as any).pdfjsWorker = { WorkerMessageHandler };
const client = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
async function extractPdf(bytes: Uint8Array) {
  const task = getDocument({
    data: bytes,
    isEvalSupported: false,
    useSystemFonts: true,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const pdf = await task.promise;
  try {
    if (pdf.numPages > 12) throw new Error('pdf_limit');
    const lines: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++)
      lines.push(...pdfLines((await (await pdf.getPage(i)).getTextContent()).items));
    return parseAccountLines(lines);
  } finally {
    await pdf.destroy();
  }
}
Deno.serve(createFinanceHandler({ client, env: (key: string) => Deno.env.get(key), extractPdf }));
