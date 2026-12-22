import { AfterViewInit, Component, computed, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Settings } from '../../core/settings/settings-api';

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function words(n: bigint): string {
  if (n < 20n) return small[Number(n)];
  if (n < 100n) return tens[Number(n / 10n)] + (n % 10n ? ' ' + words(n % 10n) : '');
  for (const [unit, label] of [[10000000n, 'crore'], [100000n, 'lakh'], [1000n, 'thousand'], [100n, 'hundred']] as const) {
    if (n >= unit) return words(n / unit) + ' ' + label + (n % unit ? ' ' + words(n % unit) : '');
  }
  throw new Error('Unsupported sample amount');
}

export function amountWords(paise: string) {
  if (!/^\d{1,18}$/.test(paise)) throw new Error('Invalid sample paise');
  const value = BigInt(paise);
  return 'Rupees ' + words(value / 100n) + (value % 100n ? ' and ' + words(value % 100n) + ' paise' : '') + ' only';
}

export const printableWidth = { 'standard-a4': 186, 'thermal-80': 72, 'thermal-58': 48 } as const;
type Example = 'intra' | 'inter' | 'none';

// Fixed fixtures only. These are not billing or statutory calculation routines.
export function sampleInvoice(supply: Example, large: boolean) {
  const gst = supply !== 'none';
  const net = large ? '2000000000000000.00' : '250.00';
  const tax = large ? '360000000000000.00' : '45.00';
  const component = large ? '180000000000000.00' : '22.50';
  const gross = large ? '2360000000000000.00' : '295.00';
  const lines = Array.from({ length: large ? 200 : 1 }, (_, i) => ({
    id: i + 1, label: large && !i ? 'Sample ' + 'x'.repeat(193) :
      i === 1 ? 'Cotton pouch · பருத்தி பை · सूती थैली' : 'Cotton stationery pouch · natural finish',
    quantity: large ? '1.000' : '2.000', price: large ? '10000000000000.000000' : '125.000000',
    amount: large ? '10000000000000.00' : '250.00',
  }));
  const total = gst ? gross : net;
  return { gst, lines, total, net, words: amountWords(total.replace('.', '')),
    taxes: supply === 'intra' ? [['CGST 9%', component], ['SGST 9%', component]] :
      supply === 'inter' ? [['IGST 18%', tax]] : [],
    destination: supply === 'inter' ? 'Karnataka (29)' : 'Tamil Nadu (33)' };
}

type Lines = ReturnType<typeof sampleInvoice>['lines'];
type Sheet = { lines: Lines; summary?: boolean; terms?: string; footer?: string };

// Only the fixed browser sample uses these row budgets. A real document needs its own paginator.
export function previewSheets(lines: Lines, thermal: boolean, breaks: boolean, terms?: string, footer?: string): Sheet[] {
  if (thermal && !breaks) return [{ lines, summary: true, terms, footer }];
  const perPage = thermal ? 4 : 8;
  const sheets: Sheet[] = [];
  for (let i = 0; i < lines.length; i += perPage) sheets.push({ lines: lines.slice(i, i + perPage) });
  if (lines.length !== 1) sheets.push({ lines: [] });
  const summary = sheets[sheets.length - 1];
  summary.summary = true;
  if (terms) {
    const limit = thermal ? 240 : 640;
    // Reserve the closing block for totals and authorization. Keep combining marks with their base.
    if (terms.length <= 180 && terms.split('\n').length <= 4) summary.terms = terms;
    else {
      let part = '', lineCount = 1;
      for (const { segment } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(terms)) {
        if (part && (part.length + segment.length > limit || lineCount > 10)) {
          sheets.push({ lines: [], terms: part });
          part = '';
          lineCount = 1;
        }
        part += segment;
        if (segment === '\n') lineCount++;
      }
      if (part) sheets.push({ lines: [], terms: part });
    }
  }
  sheets[sheets.length - 1].footer = footer;
  return sheets;
}

@Component({
  selector: 'pp-invoice-preview', imports: [MatButtonModule],
  templateUrl: './invoice-preview.html', styleUrl: './invoice-preview.scss',
})
export class InvoicePreview implements AfterViewInit {
  readonly invoice = input.required<Settings['invoice']>();
  readonly bank = input(false);
  readonly upi = input(false);
  readonly instructions = input(false);
  readonly example = signal<Example>('intra');
  readonly large = signal(false);
  readonly full = signal(false);
  readonly breaks = signal(false);
  readonly sample = computed(() => sampleInvoice(this.example(), this.large()));
  readonly thermal = computed(() => this.invoice().template === 'thermal-80');
  readonly width = computed(() => printableWidth[this.invoice().template]);
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly destroy = inject(DestroyRef);
  readonly room = signal(0);
  readonly scale = computed(() => this.full() ? 1 : Math.min(1, this.room() / ((this.width() + 2) * 96 / 25.4)));
  private readonly terms = computed(() => this.invoice().terms);
  private readonly footer = computed(() => this.invoice().footer);
  readonly pages = computed(() => previewSheets(this.sample().lines, this.thermal(), this.breaks(), this.terms(), this.footer()));

  ngAfterViewInit() {
    const node = this.frame().nativeElement;
    const observer = new ResizeObserver(() => this.room.set(node.clientWidth));
    observer.observe(node);
    this.destroy.onDestroy(() => observer.disconnect());
  }
}
