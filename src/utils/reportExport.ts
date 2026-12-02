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

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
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

async function captureIsolatedReportPng(element: HTMLElement): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  await ensureWebFontsReady();
  await waitForNextFrames();

  const rect = element.getBoundingClientRect();
  const safeWidth = Math.max(1, Math.round(rect.width));
  const safeHeight = Math.max(1, Math.round(rect.height));
  const pixelRatio = 3;

  const captureStyle: Partial<CSSStyleDeclaration> = {
    textRendering: 'optimizeLegibility',
    fontFeatureSettings: '"kern" 1, "liga" 1',
  };

  const shouldIncludeExportNode = (domNode: HTMLElement): boolean =>
    !(
      domNode instanceof HTMLElement &&
      (domNode.dataset.exportIgnore === 'true' || domNode.classList.contains('export-hide'))
    );

  const { toPng } = await import('html-to-image');
  let dataUrl: string;
  try {
    dataUrl = await toPng(element, {
      pixelRatio,
      backgroundColor: '#f8fafc',
      cacheBust: false,
      style: captureStyle,
      filter: shouldIncludeExportNode,
    });
  } catch {
    dataUrl = await toPng(element, {
      pixelRatio,
      backgroundColor: '#f8fafc',
      cacheBust: false,
      skipFonts: true,
      style: captureStyle,
      filter: shouldIncludeExportNode,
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
}

/**
 * Captures the isolated stock analysis report element at 3x resolution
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

  // Fit standard A4 portrait/landscape cleanly for normal desktop captures;
  // for tall narrow-screen captures, size a proportional single-page PDF so nothing shrinks or clips.
  const isWide = width > height * 1.15;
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

  // Balanced pure white margins around the embedded 3x report sheet
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, renderWidth, renderHeight, undefined, 'SLOW');
  pdf.save(filename);

  return filename;
}
