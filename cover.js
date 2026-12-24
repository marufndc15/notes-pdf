// Makes the cover of a PDF: a small JPEG of its first page, which the app shows beside the title. The
// app does the same for the PDFs that are uploaded there, in core/data/.../cover/FirstPage.kt.

const WIDTH = 360;
const QUALITY = 0.75;
const PATIENCE = 30_000;
const HERE = new URL('./vendor/pdfjs/', import.meta.url).href;

/** Gives the JPEG, or null when it cannot be made. A PDF is fine without a cover. */
export async function firstPage(pdf) {
  let loading;
  let timer;
  try {
    const { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } = await import('./vendor/pdfjs/pdf.min.mjs');
    GlobalWorkerOptions.workerSrc = `${HERE}pdf.worker.min.mjs`;
    // Reads only the parts it needs, so that a big PDF never has to fit in the memory.
    const range = new PDFDataRangeTransport(pdf.size, null);
    range.requestDataRange = async (from, to) =>
      range.onDataRange(from, new Uint8Array(await pdf.slice(from, to).arrayBuffer()));
    loading = getDocument({ range, wasmUrl: HERE, disableAutoFetch: true, disableStream: true });
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Too slow')), PATIENCE); });
    return await Promise.race([draw(loading), late]);
  } catch (error) {
    console.warn('No cover for this PDF', error);
    return null;
  } finally {
    clearTimeout(timer);
    loading?.destroy().catch(() => {});
  }
}

async function draw(loading) {
  const page = await (await loading.promise).getPage(1);
  const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.min(Math.max(1, Math.round(viewport.height)), WIDTH * 2);
  // "print" goes on while the owner looks at another tab; the usual way waits for this one to show.
  await page.render({ canvas, viewport, background: '#fff', intent: 'print' }).promise;
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
}
