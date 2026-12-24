# Daftar Check

[العربية](README.ar.md)

A local, dependency-free CSV checker for double-entry journals with Arabic or English headers. The example file totals 50.001 on both sides. Yet one entry has an extra 0.001 debit and another has an extra 0.001 credit. Daftar Check reports both.

## Try it on Windows

Download the repository as a ZIP, extract it and open **demo.html** in Edge or Chrome. The page contains its own code, two fictional samples and no external services. Pick a sample, paste text or select a UTF-8 CSV of up to 2 MiB. The interface is in Arabic. The browser shows the first 100 issues.

## Command line or JavaScript

Use Node.js 22 or 24. No install or build is needed to run the examples.

~~~sh
node cli.mjs examples/ar.csv
node cli.mjs examples/offset.csv 3
node --test
~~~

The second command intentionally returns status 1. Status 0 means the rows passed the checks, 1 indicates journal issues and 2 indicates an unreadable file, invalid arguments or malformed CSV.

~~~js
import { checkJournal } from './journal.mjs';
const report = checkJournal('entry,account,debit,credit\nA,Cash,1.001,\nA,Sales,,1',3);
console.log(report.issues[0]);
// { line: 2, entry: 'A', code: 'unbalanced', excess: 'debit', difference: '0.001' }
~~~

## Input contract

- One currency per file. Provide a unique ID per entry and repeat it on all its lines. IDs are compared as text after trimming. Different entries must never share an ID.
- Supply exactly four different headers in any order. Use entry, account, debit, credit or رقم القيد, الحساب, مدين, دائن respectively. Extra columns are rejected.
- Use commas as delimiters and double quotes for fields containing commas or newlines. Save as UTF-8. Empty lines are ignored.
- Each row requires an account and one positive amount. The other side must be zero or blank. Western, Arabic-Indic and Persian digits work. Use . or ٫ as the decimal point. No grouping separators, negative amounts or exponents.
- Choose 0–6 decimal places (default 3). Amounts support up to 30 integer digits. Excess fractional places are rejected, never rounded. Arithmetic uses integer units via BigInt.
- A balance error points to the first line of the entry. Entries with invalid rows cannot be assessed in full. Fix row errors and rerun. Missing IDs may leave other entries looking incomplete.
- This checker does not verify account selection, originality, tax treatment or completeness. The CLI reads the entire input into memory and prints entry IDs in reports. Keep real data and reports private.

## Contributing

Use only invented examples. Include a small failing test, describe the expected result, then run node --test and node build.mjs. Edit template.html or journal.mjs for UI changes and regenerate demo.html. Help is welcome with additional synthetic CSV fixtures and accessible Arabic error messages. Never include client records or secrets in issues or pull requests.

MIT license. This repository is independent of any commercial accounting application.
