import { FormBuilder, Validators } from '@angular/forms';
import { Series, SeriesView } from '../../core/settings/settings-api';

const calendar = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' });

export function sampleNumber(series: Series, instant = new Date(), ordinal = 1) {
  const { prefix, separator, year, padding } = series;
  const capacity = 10 ** padding - 1;
  if (!Number.isInteger(padding) || padding < 1 || padding > 10 || !Number.isSafeInteger(ordinal)
      || ordinal < 1 || ordinal > capacity || !['', '-', '/'].includes(separator)
      || !['none', 'YYZZ'].includes(year) || !/^[A-Z]{1,6}$/.test(prefix) || prefix === 'PR') return;
  const parts = [prefix];
  if (year === 'YYZZ') {
    const date = calendar.formatToParts(instant);
    const start = Number(date.find(x => x.type === 'year')?.value) -
      (Number(date.find(x => x.type === 'month')?.value) < 4 ? 1 : 0);
    const pair = (n: number) => String(n % 100).padStart(2, '0');
    parts.push(pair(start) + pair(start + 1));
  }
  const maximumLength = [...parts, String(capacity)].join(separator).length;
  if (maximumLength > 16) return;
  return { sample: [...parts, String(ordinal).padStart(padding, '0')].join(separator), capacity, maximumLength };
}

export function seriesForm(builder: FormBuilder) {
  const fb = builder.nonNullable;
  return fb.group({
    prefix: fb.control('', control => {
      const v = control.value;
      return !/\p{Cc}/u.test(v) && /^[a-zA-Z]{1,6}$/.test(v.trim()) && v.trim().toUpperCase() !== 'PR'
        ? null : { hint: 'Use 1–6 English letters. PR is reserved.' };
    }),
    separator: fb.control<Series['separator'] | 'choose'>('choose', Validators.pattern(/^(?:-|\/)?$/)),
    year: fb.control<Series['year'] | ''>('', [Validators.required, Validators.pattern(/^(none|YYZZ)$/)]),
    padding: fb.control('', [Validators.required, Validators.pattern(/^(?:[1-9]|10)$/)]),
  });
}

export function seriesDraft(view: SeriesView) {
  return { prefix: view.prefix, separator: view.separator ?? 'choose' as const, year: view.year ?? '' as const,
    padding: view.padding === undefined ? '' : String(view.padding) };
}

export function configured(form: ReturnType<typeof seriesForm>): Series | undefined {
  const { prefix, separator, year, padding } = form.getRawValue();
  if (form.invalid || separator === 'choose' || !year) return;
  return { prefix: prefix.trim().toUpperCase(), separator, year, padding: Number(padding) };
}
