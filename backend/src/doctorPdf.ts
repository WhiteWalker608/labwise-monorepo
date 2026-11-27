import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { ApiError, type Report } from './contracts.js';
import { disclaimer, doctorQuestions } from './demoData.js';

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 36;
const WIDTH = A4[0] - MARGIN * 2;
const INK = rgb(0.16, 0.15, 0.21);
const MUTED = rgb(0.42, 0.39, 0.47);
const PLUM = rgb(0.384, 0.294, 0.525);
const COLORS = { red: rgb(0.65, 0.22, 0.26), amber: rgb(0.55, 0.36, 0.09), green: rgb(0.13, 0.42, 0.40) };

/** Built-in PDF fonts keep generation offline. Never silently discard unsupported patient text. */
function printable(value: string): string {
  return value.replace(/[\u2010-\u2015\u2212]/gu, '-')
    .replace(/[\u00a0\u202f]/gu, ' ').replace(/[µμ]/gu, 'u')
    .replace(/≤/gu, '<=').replace(/≥/gu, '>=')
    .replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"');
}

function width(text: string, font: PDFFont, size: number): number {
  try {
    return font.widthOfTextAtSize(text, size);
  } catch {
    throw new ApiError(422, 'PDF_UNSUPPORTED_TEXT', 'The offline doctor PDF currently supports Latin-script report text only');
  }
}

/** Wrap rather than truncate clinical values; reject overflow instead of losing information. */
function lines(value: string, font: PDFFont, size: number, maxWidth: number, maxLines: number): string[] {
  const result: string[] = [];
  let line = '';
  for (const word of printable(value).split(/\s+/u)) {
    if (width(word, font, size) > maxWidth) {
      throw new ApiError(422, 'PDF_LAYOUT_LIMIT', 'A report field is too wide for the one-page doctor summary');
    }
    const next = line ? `${line} ${word}` : word;
    if (width(next, font, size) > maxWidth) {
      result.push(line);
      line = word;
    } else line = next;
  }
  if (line) result.push(line);
  if (result.length > maxLines) {
    throw new ApiError(422, 'PDF_LAYOUT_LIMIT', 'Report text is too long for the one-page doctor summary');
  }
  return result;
}

/** Clinician-facing English sheet, as in the reference implementation; no external assets or AI. */
export async function buildDoctorPdf(report: Report): Promise<Uint8Array> {
  if (report.biomarkers.length > 12) {
    throw new ApiError(422, 'PDF_LAYOUT_LIMIT', 'The one-page prototype supports at most 12 biomarkers; no readings were omitted');
  }
  const doc = await PDFDocument.create();
  doc.setTitle('Labwise - One-Page Doctor Summary');
  doc.setAuthor('Labwise');
  doc.setSubject('Report readings and questions for a doctor; not a diagnosis');
  doc.setLanguage('en-IN');
  const page = doc.addPage(A4);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const draw = (value: string, x: number, y: number, size = 10, font = regular, color = INK, maxWidth = WIDTH, maxLines = 1) => {
    lines(value, font, size, maxWidth, maxLines).forEach((line, index) => {
      page.drawText(line, { x, y: y - index * (size + 3), size, font, color });
    });
  };

  draw('labwise. | One-Page Doctor Summary', MARGIN, 794, 18, bold, PLUM);
  draw(`${report.patient.name} | ${report.patient.age} years | ${report.patient.sex.replace('_', ' ')}`, MARGIN, 766, 11, bold, INK, WIDTH, 2);
  draw(`${report.labName} | ${report.reportDate}`, MARGIN, 730, 10, regular, MUTED);
  draw(report.title, MARGIN, 710, 10, regular, INK, WIDTH, 2);
  const flagged = report.biomarkers.filter((marker) => marker.status !== 'green').length;
  draw(`${report.biomarkers.length} readings | ${flagged} flagged for discussion | Flagged readings first`, MARGIN, 676, 9, bold);

  const columns = [MARGIN, 225, 330, 457] as const;
  const widths = [179, 95, 117, 102] as const;
  ['Biomarker', 'Value / unit', 'Reference range', 'Report badge'].forEach((label, index) => {
    draw(label, columns[index]!, 649, 9, bold, MUTED, widths[index]!);
  });
  const order = { red: 0, amber: 1, green: 2 };
  const markers = [...report.biomarkers].sort((a, b) => order[a.status] - order[b.status]);
  let y = 626;
  for (const marker of markers) {
    draw(marker.name, columns[0], y, 10, bold, INK, widths[0], 2);
    draw(`${marker.value} ${marker.unit}`, columns[1], y, 9, regular, INK, widths[1], 2);
    draw(marker.refRange, columns[2], y, 9, regular, MUTED, widths[2], 2);
    draw(marker.status.toUpperCase(), columns[3], y, 9, bold, COLORS[marker.status], widths[3]);
    page.drawLine({ start: { x: MARGIN, y: y - 23 }, end: { x: A4[0] - MARGIN, y: y - 23 }, thickness: 0.5, color: rgb(0.9, 0.88, 0.93) });
    y -= 34;
  }

  y -= 12;
  draw('Questions to ask your doctor', MARGIN, y, 12, bold, PLUM);
  for (const [index, question] of doctorQuestions('english').entries()) {
    y -= 24;
    draw(`${index + 1}. ${question}`, MARGIN, y, 10, regular, INK, WIDTH, 1);
  }
  // Fixed footer remains below even the maximum 12-row table and questions.
  draw('Reference ranges use the units shown. Badges are report labels, not a diagnosis.', MARGIN, 90, 9, regular, MUTED);
  draw(disclaimer('english'), MARGIN, 72, 9, bold, INK);
  draw('English clinician summary | Generated offline | Page 1 of 1', MARGIN, 45, 9, regular, MUTED);
  return doc.save();
}
