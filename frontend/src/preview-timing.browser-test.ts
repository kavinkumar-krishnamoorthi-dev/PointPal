import { ApplicationRef, createComponent } from '@angular/core';
import { InvoicePreview, amountWords } from './app/features/settings/invoice-preview';

export async function measure(app: ApplicationRef, count: 20 | 200) {
  if (count !== 20 && count !== 200) throw new Error('Unknown timing fixture');
  const preview = createComponent(InvoicePreview, { environmentInjector: app.injector });
  const host: HTMLElement = preview.location.nativeElement;
  document.body.append(host);
  try {
    preview.instance.large.set(true);
    preview.instance.example.set('none');
    // Shorten only this disposable component's synthetic, untaxed sample before first render.
    const sample = preview.instance.sample();
    if (count === 20) {
      sample.lines.length = count;
      sample.net = sample.total = '200000000000000.00';
      sample.words = amountWords('20000000000000000');
    }
    preview.instance.full.set(true);
    const times = [];
    for (let i = 0; i < 40; i++) {
      const start = performance.now();
      preview.setInput('invoice', { template: i % 2 ? 'thermal-80' : 'standard-a4',
        showLogo: true, showSignature: true, showContact: true, amountInWords: true });
      preview.changeDetectorRef.detectChanges();
      const bottom = host.querySelector('.sign')?.getBoundingClientRect().bottom;
      const elapsed = performance.now() - start;
      if (!bottom || host.querySelectorAll('tbody tr').length !== count) throw new Error('Incomplete sample');
      if (i >= 10) times.push(elapsed);
      await new Promise(requestAnimationFrame);
    }
    return times;
  } finally {
    preview.destroy();
    host.remove();
  }
}
