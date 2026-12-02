import { pettyCashTranslator } from './translations.js';
import { receiptArchivePath } from './model.js';
import { createPettyCashWorkbook } from './exportWorkbook.js';
export { createPettyCashWorkbook };

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPettyCash({ bundle, downloadReceipt, ...options }) {
  const t = pettyCashTranslator(options.language);
  const workbook = await createPettyCashWorkbook(options);
  const buffer = await workbook.xlsx.writeBuffer();
  const name = t('pettyCash.exportName', { month: options.month });
  if (!bundle) {
    downloadBlob(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      `${name}.xlsx`,
    );
    return;
  }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file(`${name}.xlsx`, buffer);
  // Bound concurrency and download one receipt at a time to avoid overwhelming mobile connections.
  for (const row of options.rows)
    zip.file(receiptArchivePath(row), await (await downloadReceipt(row)).arrayBuffer());
  downloadBlob(await zip.generateAsync({ type: 'blob' }), `${name}.zip`);
}
