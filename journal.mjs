/** Strict CSV with quoted fields, escaped quotes, CRLF and embedded newlines. */
function* rows(text) {
  let line = 1, start = 1, row = [], cell = '', state = 'start';
  const fail = () => { throw new Error('Invalid CSV quoting at line ' + line); };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    let c = text[i];
    if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      c = '\n';
    }
    if (state === 'quoted') {
      if (c === '"') state = 'closed';
      else {
        cell += c;
        if (c === '\n') line++;
      }
    } else if (c === ',' || c === '\n') {
      row.push(cell.trim());
      if (c === '\n') {
        if (row.length > 1 || row[0]) yield [start, row];
        start = ++line;
        row = [];
      }
      cell = '';
      state = 'start';
    } else if (c === '"') {
      if (state === 'plain') fail();
      if (state === 'closed') cell += '"';
      state = 'quoted';
    } else {
      if (state === 'closed') fail();
      cell += c;
      state = 'plain';
    }
  }
  if (state === 'quoted') fail();
  if (cell.trim() || row.length) yield [start, [...row, cell.trim()]];
}

const headers = new Map([
  ['entry','entry'],['رقم القيد','entry'],['account','account'],['الحساب','account'],
  ['debit','debit'],['مدين','debit'],['credit','credit'],['دائن','credit']
]);
function parseAmount(raw, scale) {
  if (!raw) return 0n;
  const amount = raw.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15)).replace(/٫/g,'.');
  if (!/^[0-9]{1,30}(?:\.[0-9]+)?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > scale) return null;
  return BigInt(whole + fraction.padEnd(scale,'0'));
}
function format(n, scale) {
  if (!scale) return String(n);
  const s = String(n).padStart(scale + 1,'0');
  return s.slice(0,-scale) + '.' + s.slice(-scale);
}

/** Validate one single-currency journal. Invalid entries never receive a balance verdict. */
export function checkJournal(text, scale = 3) {
  if (typeof text !== 'string') throw new TypeError('Expected CSV text');
  if (!Number.isInteger(scale) || scale < 0 || scale > 6) throw new Error('Scale must be 0 to 6');
  const stream = rows(text);
  const names = stream.next().value?.[1].map(x => headers.get(x.toLowerCase()));
  if (!names || names.length !== 4 || names.includes(undefined) || new Set(names).size !== 4)
    throw new Error('Expected four unique columns: entry,account,debit,credit');
  const [id, account, debit, credit] = ['entry','account','debit','credit'].map(key => names.indexOf(key));
  const entries = new Map(), issues = [];
  let count = 0;
  for (const [line, row] of stream) {
    count++;
    if (row.length !== 4) throw new Error('Expected 4 columns at line ' + line);
    const entry = row[id];
    if (!entry) {
      issues.push({line, code:'missing_entry'});
      continue;
    }
    if (!entries.has(entry)) entries.set(entry,{balance:0n, invalid:false, first:line});
    const group = entries.get(entry);
    const d = parseAmount(row[debit],scale), c = parseAmount(row[credit],scale);
    const error = !row[account] ? 'missing_account' :
      d === null || c === null ? 'invalid_amount' :
      (d > 0n) === (c > 0n) ? 'one_positive_side_required' : null;
    if (error) {
      group.invalid = true;
      issues.push({line,entry,code:error});
    } else group.balance += d - c;
  }
  if (!count) throw new Error('No journal rows');
  for (const [entry, {balance,invalid,first}] of entries) {
    if (invalid || !balance) continue;
    issues.push({line:first,entry,code:'unbalanced',excess:balance>0n?'debit':'credit',
      difference:format(balance>0n?balance:-balance,scale)});
  }
  return {ok:!issues.length, scale, rows:count, entries:entries.size, issues};
}
