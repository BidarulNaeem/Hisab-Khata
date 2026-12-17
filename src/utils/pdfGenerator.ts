import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Renders an array of discrete A4 page DOM nodes into a crisp multi-page PDF.
 * Each page is rendered separately so even 1,000+ product rows never exceed
 * browser canvas limits or clip rows across page boundaries.
 */
export async function exportPaginatedA4Pdf(
  pageElements: HTMLElement[],
  filename: string,
): Promise<void> {
  if (pageElements.length === 0) return;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;

  for (let i = 0; i < pageElements.length; i++) {
    const el = pageElements[i];
    const canvas = await html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
  }

  pdf.save(filename);
}

/**
 * Renders an array of discrete A4 page DOM nodes as crisp PNG image file(s).
 */
export async function exportPaginatedA4Png(
  pageElements: HTMLElement[],
  baseFilename: string,
): Promise<void> {
  if (pageElements.length === 0) return;
  const cleanBase = baseFilename.replace(/\.png$/i, '');

  for (let i = 0; i < pageElements.length; i++) {
    const el = pageElements[i];
    const canvas = await html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
    const dataUrl = canvas.toDataURL('image/png');
    const name =
      pageElements.length === 1
        ? `${cleanBase}.png`
        : `${cleanBase}_page${i + 1}.png`;
    triggerDataUrlDownload(dataUrl, name);
  }
}

/**
 * Renders an 80mm thermal receipt DOM node to an exact-width PDF.
 */
export async function exportThermal80mmPdf(
  element: HTMLElement,
  filename: string,
): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2.5,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  const widthMm = 80;
  const heightMm = Math.max(80, Math.ceil((canvas.height * widthMm) / canvas.width));
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
    compress: true,
  });
  const imgData = canvas.toDataURL('image/jpeg', 0.95);
  pdf.addImage(imgData, 'JPEG', 0, 0, widthMm, heightMm, undefined, 'FAST');
  pdf.save(filename);
}

/**
 * Renders an 80mm thermal receipt DOM node as a crisp PNG file.
 */
export async function exportThermal80mmPng(
  element: HTMLElement,
  filename: string,
): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2.5,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  const dataUrl = canvas.toDataURL('image/png');
  triggerDataUrlDownload(dataUrl, filename);
}

/**
 * Exports a general DOM element (such as Financial Report) into paginated A4 PDF pages.
 */
export async function exportDomElementToPdf(
  element: HTMLElement,
  filename: string,
): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 10;
  const usableW = pageW - margin * 2;
  const usableH = pageH - margin * 2;

  const imgWidthMm = usableW;
  const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;
  const totalPages = Math.max(1, Math.ceil(imgHeightMm / usableH));

  const imgData = canvas.toDataURL('image/jpeg', 0.94);

  for (let p = 0; p < totalPages; p++) {
    if (p > 0) pdf.addPage('a4', 'portrait');
    const yOffset = margin - p * usableH;
    pdf.addImage(imgData, 'JPEG', margin, yOffset, imgWidthMm, imgHeightMm, undefined, 'FAST');
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(`Page ${p + 1} of ${totalPages}`, pageW - margin, pageH - 4, { align: 'right' });
  }

  pdf.save(filename);
}
