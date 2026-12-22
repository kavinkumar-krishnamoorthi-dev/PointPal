# Synthetic invoice layout acceptance

21 December 2026 IST · Prompt 023B · FR-BS-07 and FR-BS-11 · D08, D15, D17 and O10 · T07 and T11

Use the [approved rendering matrix](BUSINESS-SETTINGS-DESIGN-v0.3.0.md#rendering) and [validation record](../VALIDATION.md#prompt-023b-thermal-validation). The only selectable defaults remain `standard-a4` and `thermal-80`.

| Paper | Browser fixture | Disposition |
|---|---|---|
| A4 | 210 × 297 mm, 12 mm margins, 186 × 273 mm content, 10.5 pt | Eight sample lines per item page. Repeat column headings and keep totals, words, optional payment examples and signoff together. |
| 80 mm | 4 mm side margins, 72 mm content, 10 pt values and 9 pt labels | Continuous by default. A full-width item precedes three numeric columns. Wide figures move to individual rows. |
| 58 mm trial | 5 mm side margins, 48 mm content, 9 pt | Test stylesheet only. Stacking each label above its value preserves width at the cost of more paper. Keep disabled pending owner review and a separate contract amendment. |

## How to review the preview

1. Use an isolated local synthetic owner. Open **Invoice Preferences** at `/settings/templates` and select **Preview invoice**. Changes render locally. Saving is unnecessary for this review.
2. Compare **Fit width** and **Actual size**. Tab to the scrollable sample to inspect a wide page on a narrow screen. Check each page for the sample watermark, seller, buyer, addresses, number, date, currency, supply context and page count.
3. Switch between intra-state GST, inter-state GST and non-GST. Look for CGST and SGST or IGST on the exclusive sample basis. The non-GST invoice omits GST identifiers, charges and tax invoice claims. Confirm the HSN, quantity, rate, amount, final total and signatory remain visible.
4. Compare one item with **200 items**. Check the unbroken product name, Tamil and Devanagari text, aligned decimal strings and the final footer. On 80 mm, compare the continuous roll with **Simulate page breaks**. Every four sample items start another block in this simulation. Actual roll length is unrestricted.
5. Check optional contact, words, marks and public text. Only synthetic logo, signature and payment placeholders appear. Use synthetic terms and footer text. Inspect print media at 100% for the invoice alone, without the settings editor, controls or private image views.
6. Review the 48 mm comparison through the [Playwright fixture](../../frontend/test/browser/thermal.spec.cjs) only. It overrides CSS on a synthetic 80 mm sample and checks the selected value is unchanged. The UI option remains disabled. The [API regression](../../backend/test/020b/invoice-history.test.cjs) checks HTTP 422 for an unsupported identifier.

## What the checks establish

[InvoicePreview](../../frontend/src/app/features/settings/invoice-preview.ts) uses the fixed one-line and 200-line fixtures. The long sample puts the closing group after its item pages. Continuations preserve the original text in order, including grapheme clusters. The footer appears once at the end. These budgets apply only to the fixed sample. A future issue renderer requires independent pagination and statutory review.

The tests compare the 16-character document number, 200-character product label, three decimal quantity places, six price places, 18-digit paise total, 1,500 characters over 20 lines of terms and a 240-character three-line footer. They check column or stacked alignment, single-line monetary values, text bounds, a one CSS pixel rounding tolerance, line height of at least 1.25, marks within half the width and 18 mm height, and the last reachable footer. The print stylesheet restores nominal dimensions even when the screen preview is scaled.

The browser uses local fonts. Inspect rendered scripts on each target environment. Screen and print-media emulation cannot certify installed printer fonts, paper feed, actual driver margins, physical page breaks or device support. There is no printer integration, PDF generation, invoice issue, number allocation or change to the API, database or tax rules in 023B.
