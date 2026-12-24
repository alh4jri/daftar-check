# Daftar Check

[الشرح بالعربية](README.ar.md) · [Download the offline app](https://github.com/alh4jri/daftar-check/raw/refs/heads/main/demo.html) · [Sample workbook](https://github.com/alh4jri/daftar-check/raw/refs/heads/main/sample.xlsx)

A local journal checker for Arabic and English accounting exports. Use the bilingual HTML app, the Node.js command line, or import the JavaScript library. No build step for users, no server and no runtime packages.

## A one-fils example

| Entry | Debit (KWD) | Credit (KWD) | What to check |
| --- | ---: | ---: | --- |
| J01 | 20.001 | 20.000 | Extra 0.001 debit |
| J02 | 30.000 | 30.001 | Extra 0.001 credit |
| Total | 50.001 | 50.001 | Both errors disappear in the total |

[Try these four lines](examples/offset.csv). The second sample, [review.csv](review.csv), balances in every entry but repeats an invoice across two entries and posts both sides of another entry to the same account.

## Open on a desktop

1. Download demo.html and open it locally in a current Chrome or Edge browser. Alternatively, use Code → Download ZIP, extract, and open demo.html.
2. Choose English or Arabic. Import CSV, TSV or a values-only XLSX sheet, or paste a small journal.
3. Confirm the currency, decimal scale and column assignments. If invoice numbers are reused across vendors, map the party field. Optional amount alerts include the threshold itself.
4. Run the check. Review the source rows. Download the full JSON report or print to PDF from your browser. The print view includes the first 500 findings across all filters. JSON includes all findings.

The app reads local files without sending journal data to a service. Reports include identifiers and amounts. Keep reports and printouts private.

## What the results mean

| Result | Interpretation |
| --- | --- |
| Error | Missing entry or account, hidden characters in identifiers, invalid precision, missing or double-sided posting, or an unbalanced entry. Correct inputs and run again. |
| Review | Same account on both sides, repeated lines, matching sets of account/amount lines under different IDs, repeated invoice references by party, reappearing IDs, numeral variants or the optional threshold. Check the source document before acting. |

Review flags can describe legitimate transactions. A pair of identical entries may represent a monthly charge. Reusing one entry ID for distinct transactions can hide errors. Use unique IDs. The checker cannot establish fraud, tax compliance, document authenticity, ledger completeness or the correct account classification. It never edits your source file.

## File contract

- Four required columns in any order: entry, account, debit, credit. Optional invoice, party and currency fields. Extra columns are ignored. See [column labels](journal.mjs) or set zero-based column indices manually. Use one header row. Do not include subtotals, merged cells, or repeated headers.
- Use one currency per file, one entry ID for all its lines, a nonempty account and one positive amount per row. Leave the other side empty or zero. Amounts support Western, Arabic-Indic and Persian digits, decimal point '.' or '٫', up to 30 integer digits and a scale of 0–6. No grouping separators, commas as decimals, exponents, negatives or rounding. Integer units use BigInt.
- Entry IDs are trimmed and case-sensitive. Different digit systems stay distinct. Comparison of accounts and invoice references normalizes digits, case and spacing. Map party to distinguish vendors. The invoice check compares different entries, not lines within one entry.
- CSV requires UTF-8. Commas, semicolons and tabs are supported. Text containing a delimiter or line break must be quoted. Extra embedded line breaks can shift physical text line numbers relative to worksheet rows.
- Browser file limit 5 MiB. XLSX support is for simple, unencrypted, values-only worksheets in modern browsers. The selected sheet cannot contain formulas. Export results as values first. No XLS, XLSM, styles, formatted dates or calculated fields. Use text for identifiers with leading zeros and high-precision numbers. Limits include 256 columns, 100,001 worksheet rows and 16 MiB per expanded XML part. Use trusted exports. For large files use CSV.
- One currency only. Currency presets set the precision and validate a mapped currency column. Custom precision performs no currency conversion. Totals exclude invalid rows. Fix errors before relying on totals.

## Library and CLI

Use Node.js 22 or 24 in the extracted directory. CSV/TSV only in Node. No npm installation required.

~~~sh
node cli.mjs examples/ar.csv
node cli.mjs examples/offset.csv 3
node cli.mjs review.csv 3 1000
~~~

Exit codes are 0 for clean, 1 for input row or balance errors, 2 for invalid file or configuration, 3 for review warnings only. In v0.2, check both ok and needsReview.

~~~js
import { checkJournal, inspectColumns } from './journal.mjs';
const text = 'ref,ledger,dr,cr,extra\nA,Cash,1.001,,x\nA,Sales,,1,y';
const { mapping } = inspectColumns(text);
const report = checkJournal(text, 3, {
  currency: 'KWD',
  columns: { ...mapping, entry: 0, account: 1 },
  threshold: '1000.000'
});
console.log(report.issues[0].difference); // 0.001
~~~

## Reproduce the checks

~~~sh
node --test
node verify.mjs
node build.mjs
git diff --exit-code -- demo.html
~~~

The test suite covers the core and CLI. The separate deterministic verifier runs 10,000 synthetic journals, half with deliberately introduced differences, then 100,000 CSV lines. These are engineering tests, not usage statistics. Rebuild the single-file app after editing journal.mjs, excel.mjs or template.html.

For a browser check, open sample.xlsx. The Arabic sheet should balance. The English sheet should show one 0.001 debit difference. The Formula sheet should be rejected. Try the repeated invoice sample and check for three review flags before printing.

## Contribute

Use synthetic data only. A useful first contribution is a small, anonymized-by-construction fixture for a new exporter, a regression test for an ambiguous header, or an accessibility improvement. Include expected results and the exact command or browser steps. Never post real financial records, IDs or account details.

MIT · Independent project · No npm release required.
