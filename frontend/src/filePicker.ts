export async function pickReportFile(): Promise<File | null> {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/pdf,image/jpeg,image/png';
  input.setAttribute('aria-label', 'Choose PDF or photo report');
  input.hidden = true; document.body.append(input);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true; input.remove(); resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    input.click();
  });
}

export function validateReportFile(file: File): string | null {
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return 'Please choose a PDF, JPG, or PNG report.';
  if (file.size === 0) return 'This file is empty. Please choose another report.';
  if (file.size > 10 * 1024 * 1024) return 'Please choose a report smaller than 10 MB.';
  return null;
}
