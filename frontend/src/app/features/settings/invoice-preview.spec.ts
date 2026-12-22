import { previewSheets, sampleInvoice } from './invoice-preview';

describe('Sample invoice pagination', () => {
  const single = sampleInvoice('none', false).lines;
  const many = sampleInvoice('inter', true).lines;
  const terms = 'Sample\n'.repeat(19).padEnd(1500, 'W');
  const footer = 'Example\nFooter\n'.padEnd(240, 'W');

  it('keeps a short invoice and its closing information together', () => {
    expect(previewSheets(single, false, false, 'Keep this copy.', footer)).toEqual([
      { lines: single, summary: true, terms: 'Keep this copy.', footer },
    ]);
  });

  it('preserves a continuous roll including all 200 rows and the last footer', () => {
    expect(previewSheets(many, true, false, terms, footer)).toEqual([
      { lines: many, summary: true, terms, footer },
    ]);
  });

  for (const thermal of [false, true]) {
    const label = thermal ? 'simulated roll' : 'A4';
    it('retains item order, a single summary and all public text on ' + label, () => {
      const sheets = previewSheets(many, thermal, true, terms, footer);
      expect(sheets.flatMap(page => page.lines)).toEqual(many);
      expect(sheets.filter(page => page.lines.length).length).toBe(thermal ? 50 : 25);
      expect(sheets.filter(page => page.summary).length).toBe(1);
      expect(sheets.find(page => page.summary)?.lines.length).toBe(0);
      expect(sheets.map(page => page.terms).join('')).toBe(terms);
      expect(sheets.filter(page => page.footer).length).toBe(1);
      expect(sheets.at(-1)?.footer).toBe(footer);
    });

    it('keeps combining marks attached at ' + label + ' continuation boundaries', () => {
      const text = 'W'.repeat(thermal ? 239 : 639) + 'பை';
      const sheets = previewSheets(single, thermal, true, text);
      expect(sheets.at(-1)?.terms).toBe('பை');
      expect(sheets.map(page => page.terms).join('')).toBe(text);
    });
  }
});
