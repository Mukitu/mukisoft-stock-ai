export type ReportExportFormat = 'png' | 'pdf';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function sanitizeSymbol(symbol: string): string {
  return (symbol || 'STOCK')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_');
}

/**
 * Formats a local timestamp as e.g. "02 Dec 2026, 11:02 AM".
 */
export function formatExportTimestamp(date: Date = new Date()): string {
  const day = pad2(date.getDate());
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  const rawHours = date.getHours();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const minutes = pad2(date.getMinutes());
  return `${day} ${month} ${year}, ${pad2(hours12)}:${minutes} ${period}`;
}

/**
 * Formats a local date as YYYY-MM-DD for export filenames.
 */
export function formatExportFileDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Builds the official Report Reference ID: MS-{SYMBOL}-{YYYYMMDD}
 */
export function buildReportReferenceId(symbol: string, date: Date = new Date()): string {
  const cleanSymbol = sanitizeSymbol(symbol);
  const compactDate = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
  return `MS-${cleanSymbol}-${compactDate}`;
}

/**
 * Builds the standardized export filename: {SYMBOL}_MukiSoft_Stock_AI_{YYYY-MM-DD}.{ext}
 */
export function buildReportExportFilename(
  symbol: string,
  ext: ReportExportFormat,
  date: Date = new Date()
): string {
  return `${sanitizeSymbol(symbol)}_MukiSoft_Stock_AI_${formatExportFileDate(date)}.${ext}`;
}

function waitForNextFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function loadImageDimensions(
  dataUrl: string,
  fallbackWidth: number,
  fallbackHeight: number
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || fallbackWidth,
        height: img.naturalHeight || fallbackHeight,
      });
    };
    img.onerror = () => resolve({ width: fallbackWidth, height: fallbackHeight });
    img.src = dataUrl;
  });
}

const DESKTOP_WINDOW_WIDTH = 1280;
const DESKTOP_REPORT_WIDTH = 1200;
const EXPORT_PIXEL_RATIO = 2;

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch?.[1] || 'image/png';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const blob = dataUrlToBlob(dataUrl);
  const href = blob ? URL.createObjectURL(blob) : dataUrl;
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (blob) {
    window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }
}

async function ensureWebFontsReady(): Promise<void> {
  if (!('fonts' in document) || !document.fonts) return;
  await document.fonts.ready;
  const loadingTasks: Promise<FontFace>[] = [];
  document.fonts.forEach((font) => {
    if (font.status === 'unloaded') {
      loadingTasks.push(font.load());
    }
  });
  if (loadingTasks.length > 0) {
    await Promise.allSettled(loadingTasks);
    await document.fonts.ready;
  }
}

/**
 * Clones a report element into an off-screen 1280px desktop stage with enforced 1200px layout width
 * so mobile viewports capture the exact desktop layout without touching or flickering the visible UI.
 */
function mountOffscreenDesktopClone(element: HTMLElement): {
  target: HTMLElement;
  cleanup: () => void;
} {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '-10000px';
  host.style.width = `${DESKTOP_WINDOW_WIDTH}px`;
  host.style.minWidth = `${DESKTOP_WINDOW_WIDTH}px`;
  host.style.maxWidth = `${DESKTOP_WINDOW_WIDTH}px`;
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.classList.add('export-mode');
  clone.style.width = `${DESKTOP_REPORT_WIDTH}px`;
  clone.style.minWidth = `${DESKTOP_REPORT_WIDTH}px`;
  clone.style.maxWidth = `${DESKTOP_REPORT_WIDTH}px`;
  clone.style.margin = '0';
  clone.style.boxSizing = 'border-box';

  const sourceCanvases = element.querySelectorAll('canvas');
  const clonedCanvases = clone.querySelectorAll('canvas');
  sourceCanvases.forEach((srcCanvas, idx) => {
    const dstCanvas = clonedCanvases[idx];
    if (!dstCanvas) return;
    dstCanvas.width = srcCanvas.width;
    dstCanvas.height = srcCanvas.height;
    const ctx = dstCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(srcCanvas, 0, 0);
    }
  });

  host.appendChild(clone);
  document.body.appendChild(host);

  return {
    target: clone,
    cleanup: () => {
      if (host.parentNode) {
        host.parentNode.removeChild(host);
      }
    },
  };
}

async function captureIsolatedReportPng(element: HTMLElement): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const { target, cleanup } = mountOffscreenDesktopClone(element);

  try {
    await ensureWebFontsReady();
    await waitForNextFrames();

    const rect = target.getBoundingClientRect();
    const safeWidth = DESKTOP_REPORT_WIDTH;
    const safeHeight = Math.max(1, Math.ceil(Math.max(rect.height, target.scrollHeight)));
    const pixelRatio = EXPORT_PIXEL_RATIO;

    const captureStyle: Partial<CSSStyleDeclaration> = {
      width: `${safeWidth}px`,
      minWidth: `${safeWidth}px`,
      maxWidth: `${safeWidth}px`,
      boxSizing: 'border-box',
      textRendering: 'optimizeLegibility',
      fontFeatureSettings: '"kern" 1, "liga" 1',
    };

    const shouldIncludeExportNode = (domNode: HTMLElement): boolean =>
      !(
        domNode instanceof HTMLElement &&
        (domNode.dataset.exportIgnore === 'true' || domNode.classList.contains('export-hide'))
      );

    const { toPng } = await import('html-to-image');
    type DesktopCaptureOptions = NonNullable<Parameters<typeof toPng>[1]> & {
      windowWidth: number;
    };
    const baseOptions: DesktopCaptureOptions = {
      windowWidth: DESKTOP_WINDOW_WIDTH,
      width: safeWidth,
      height: safeHeight,
      canvasWidth: safeWidth,
      canvasHeight: safeHeight,
      pixelRatio,
      backgroundColor: '#f8fafc',
      cacheBust: false,
      style: captureStyle,
      filter: shouldIncludeExportNode,
    };

    let dataUrl: string;
    try {
      dataUrl = await toPng(target, baseOptions);
    } catch {
      dataUrl = await toPng(target, {
        ...baseOptions,
        skipFonts: true,
      });
    }

    const dims = await loadImageDimensions(
      dataUrl,
      safeWidth * pixelRatio,
      safeHeight * pixelRatio
    );

    return {
      dataUrl,
      width: dims.width,
      height: dims.height,
    };
  } finally {
    cleanup();
  }
}

/**
 * Captures the isolated stock analysis report element at fixed 1200px desktop width (2x resolution)
 * and exports it as a crisp PNG or a proportionally fitted single-page PDF.
 */
export async function exportIsolatedReport({
  element,
  symbol,
  format,
  capturedAt = new Date(),
}: {
  element: HTMLElement;
  symbol: string;
  format: ReportExportFormat;
  capturedAt?: Date;
}): Promise<string> {
  const filename = buildReportExportFilename(symbol, format, capturedAt);
  const { dataUrl, width, height } = await captureIsolatedReportPng(element);

  if (format === 'png') {
    triggerDataUrlDownload(dataUrl, filename);
    return filename;
  }

  const { jsPDF } = await import('jspdf');
  const marginMm = 12;
  const aspectRatio = height / Math.max(1, width);

  // Fit standard A4 landscape/portrait cleanly for fixed 1200px desktop captures,
  // preserving exact aspect ratio and balanced margins across mobile and desktop browsers.
  const isWide = width >= height;
  const isVeryTall = aspectRatio > 1.55;

  const pdf = isVeryTall
    ? new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [
          210,
          Math.min(850, Math.max(297, Math.round((210 - marginMm * 2) * aspectRatio + marginMm * 2))),
        ],
        compress: true,
      })
    : new jsPDF({
        orientation: isWide ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const availWidth = pageWidth - marginMm * 2;
  const availHeight = pageHeight - marginMm * 2;
  const scale = Math.min(availWidth / width, availHeight / height);
  const renderWidth = width * scale;
  const renderHeight = height * scale;
  const offsetX = (pageWidth - renderWidth) / 2;
  const offsetY = Math.max(marginMm, (pageHeight - renderHeight) / 2);

  // Balanced pure white margins around the embedded 2x desktop report sheet
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, renderWidth, renderHeight, undefined, 'SLOW');
  pdf.save(filename);

  return filename;
}
