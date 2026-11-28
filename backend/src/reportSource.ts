import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { DEMO_MEMBERS, DEMO_REPORTS } from './householdSeed.js';

const sources = new Map(DEMO_REPORTS.filter((report) => report.readings.length).map((report) => [report.id, report]));
const cache = new Map<string, Promise<Uint8Array>>();
export const hasDemoSource = (memberId: string, reportId: string) => sources.get(reportId)?.memberId === memberId;

/** Immutable fixture source, not a regeneration from editable database readings. */
export function demoSourcePdf(memberId: string, reportId: string): Promise<Uint8Array> | null {
  if (!hasDemoSource(memberId, reportId)) return null;
  if (!cache.has(reportId)) {
    const work = (async () => {
      const report = sources.get(reportId)!;
      const member = DEMO_MEMBERS.find((member) => member.id === memberId)!;
      const pdf = await PDFDocument.create();
      pdf.setTitle(`Fictional source - ${report.id}`); pdf.setAuthor('Labwise demo');
      pdf.setCreationDate(new Date('2026-11-18T00:00:00Z')); pdf.setModificationDate(new Date('2026-11-18T00:00:00Z'));
      const regular = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const page = pdf.addPage([595.28, 841.89]);
      const plum = rgb(.38, .29, .53), ink = rgb(.18, .17, .22), muted = rgb(.4, .38, .43);
      const text = (value: string, x: number, y: number, size = 11, strong = false, color = ink) => page.drawText(value.replace(/[–—]/g, '-'), { x, y, size, font: strong ? bold : regular, color });
      text('FICTIONAL DEMO SOURCE', 40, 793, 11, true, plum);
      text('Labwise sample readings', 40, 760, 24, true);
      text('Generated specimen - not a lab-issued report', 40, 738, 11, false, muted);
      text(member.name, 40, 696, 18, true);
      text(`Demo lab label: ${report.labName ?? 'Not provided'}`, 40, 672);
      text(`Collection: ${report.collectionDate ?? 'Not provided'}    Issued: ${report.issueDate ?? 'Not provided'}`, 40, 652);
      text(`Report ID: ${report.id}`, 40, 632, 10, false, muted);
      page.drawRectangle({ x: 40, y: 582, width: 515, height: 29, color: rgb(.96, .95, .98) });
      const columns = [49, 250, 326, 410];
      ['Test / reading', 'Result', 'Unit', 'Lab range'].forEach((label, index) => text(label, columns[index]!, 593, 10, true));
      report.readings.forEach((reading, index) => {
        const y = 561 - index * 38;
        text(reading.rawName, columns[0]!, y);
        text(`${reading.qualifier ?? ''}${reading.valueText}`, columns[1]!, y, 12, true);
        text(reading.unit, columns[2]!, y, 10);
        text(reading.refRangeText || 'Not provided', columns[3]!, y, 10);
        page.drawLine({ start: { x: 40, y: y - 13 }, end: { x: 555, y: y - 13 }, thickness: .5, color: rgb(.87, .86, .9) });
      });
      text('All names, results and lab references on this page are demo fixtures.', 40, 150, 10, false, muted);
      text('This source stays unchanged when a demo profile or reading is edited.', 40, 133, 10, false, muted);
      text('Not medical advice. Discuss actual results with a qualified doctor.', 40, 116, 10, true, plum);
      text('Demo source - page 1 of 1', 40, 45, 10, false, muted);
      return pdf.save();
    })().catch((error) => { cache.delete(reportId); throw error; });
    cache.set(reportId, work);
  }
  return cache.get(reportId)!;
}
