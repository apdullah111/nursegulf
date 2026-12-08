/**
 * Get plain text out of whatever the visitor has.
 *
 * A PDF is read with pdf.js and a DOCX with mammoth, both loaded only when someone actually
 * opens a file, so the route costs nothing until it is used. A scan with no text layer comes
 * back empty, and that is reported as a scan rather than as an empty CV.
 */
export type ExtractResult = {
  text: string;
  kind: 'pdf' | 'docx' | 'text';
  pages?: number;
  problem?: string;
};

async function fromPdf(file: File): Promise<ExtractResult> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker: any = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    for (const item of content.items as any[]) {
      line += item.str || '';
      if (item.hasEOL) { out.push(line.trim()); line = ''; }
      else if (item.str && !/\s$/.test(item.str)) line += ' ';
    }
    if (line.trim()) out.push(line.trim());
    out.push('');
  }
  const text = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    text,
    kind: 'pdf',
    pages: doc.numPages,
    problem: text.replace(/\s/g, '').length < 120
      ? 'This PDF has no text layer. It is a scan or a photo, so the words cannot be read without OCR.'
      : undefined,
  };
}

async function fromDocx(file: File): Promise<ExtractResult> {
  const mammoth: any = await import('mammoth/mammoth.browser.js');
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const text = String(value || '').replace(/\n{3,}/g, '\n\n').trim();
  return { text, kind: 'docx' };
}

export async function extractFile(file: File): Promise<ExtractResult> {
  const name = (file.name || '').toLowerCase();
  try {
    if (name.endsWith('.pdf') || file.type === 'application/pdf') return await fromPdf(file);
    if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return await fromDocx(file);
    if (/\.(txt|md|rtf)$/.test(name) || file.type.startsWith('text/')) {
      return { text: (await file.text()).trim(), kind: 'text' };
    }
    return { text: '', kind: 'text', problem: 'That file type cannot be read here. A PDF, a Word document or plain text works.' };
  } catch (e: any) {
    // The library's own message ("Setting up fake worker failed: ... pdf.worker ...") is a wall of
    // text on a phone and used to widen the page past the screen. One sentence for the person, and
    // the detail in the console for whoever has to debug it.
    if (typeof console !== 'undefined') console.warn('[cv] could not extract file', e);
    return {
      text: '',
      kind: 'text',
      problem: 'That file could not be read here. A PDF with selectable text, a Word document or plain text works; a scan has to be pasted in as text.',
    };
  }
}
