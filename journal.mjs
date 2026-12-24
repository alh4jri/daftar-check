/** Strict CSV with quoted fields, escaped quotes, CRLF and embedded newlines. */
function* rows(text, separator) {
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
    } else if (c === separator || c === '\n') {
      if (row.length >= 256) throw new Error('Too many columns');
      row.push(cell.trim());
      if (c === '\n') {
        if (row.length > 1 || row[0] || state === 'closed') yield [start, row];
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
  if (cell.trim() || row.length || state === 'closed') yield [start, [...row, cell.trim()]];
}

const aliases = {
  entry: ['entry','journal','journal entry','journal id','entry id','entry no','voucher no','رقم القيد','القيد','رقم السند'],
  account: ['account','account name','account code','ledger account','الحساب','اسم الحساب','رقم الحساب'],
  debit: ['debit','dr','debit amount','مدين','المدين','مبلغ مدين'],
  credit: ['credit','cr','credit amount','دائن','الدائن','مبلغ دائن'],
  invoice: ['invoice','invoice no','invoice number','invoice id','رقم الفاتورة','فاتورة'],
  party: ['party','vendor','supplier','customer','المورد','اسم المورد','العميل','الطرف'],
  currency: ['currency','currency code','العملة','عملة']
};
const digits = s => s.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));
const stripped = s => s.replace(/[\p{Cf}\u034f\uFE00-\uFE0F]/gu,'').trim();
const key = s => digits(stripped(s)).normalize('NFC').replace(/\s+/g,' ').toLowerCase();

function parseAmount(raw, scale) {
  if (!raw) return 0n;
  const amount = digits(raw).replace(/٫/g,'.');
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
function splitTable(text,delimiter) {
  if (typeof text !== 'string') throw new TypeError('Expected CSV text');
  if (!delimiter) {
    const first = text.trimStart().split(/[\r\n]/,1)[0];
    delimiter = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
  }
  if (![',',';','\t'].includes(delimiter)) throw new Error('Invalid delimiter');
  const stream = rows(text,delimiter);
  const names = stream.next().value?.[1];
  if (!names || names.length<4 || names.length>256) throw new Error('Expected 4 to 256 columns');
  const fields = names.map(s => key(s).replace(/[_-]/g,' ').replace(/\.$/,''));
  const mapping = {};
  for (const [k,labels] of Object.entries(aliases)) {
    const indices = fields.flatMap((s,i)=>labels.includes(s)?[i]:[]);
    mapping[k] = indices.length === 1 ? indices[0] : -1;
  }
  return {names, mapping, delimiter, stream};
}

/** Preview zero-based column indices. -1 means missing or ambiguous. */
export function inspectColumns(text,delimiter) {
  const { names,mapping } = splitTable(text,delimiter);
  return { names,mapping };
}

/** One currency per file. Hard errors and indicators for human review stay separate. */
export function checkJournal(text, scale=3, options={}) {
  if (!Number.isInteger(scale)||scale<0||scale>6) throw new Error('Scale must be 0 to 6');
  const {names,mapping,stream} = splitTable(text,options.delimiter);
  const cols = {...mapping,...options.columns};
  const used = new Set();
  for (const field of Object.keys(aliases)) {
    const index=cols[field];
    if (index===-1 && ['invoice','party','currency'].includes(field)) continue;
    if (!Number.isInteger(index)||index<0||index>=names.length||used.has(index))
      throw new Error('Missing, ambiguous or reused column: '+field);
    used.add(index);
  }
  const threshold=options.threshold ? parseAmount(String(options.threshold).trim(),scale) : 0n;
  if (threshold===null) throw new Error('Invalid review threshold');
  let currency=key(options.currency||'').toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) throw new Error('Expected three-letter currency');
  const entries=new Map(), issues=[], warnings=[], invoices=new Map(), signatures=new Map();
  let count=0, debit=0n, credit=0n, validRows=0, lastId;
  for (const [line,row] of stream) {
    if (row.length!==names.length) throw new Error('Unexpected column count at line '+line);
    count++;
    const id=row[cols.entry], rawAccount=row[cols.account], account=key(rawAccount);
    const entry=stripped(id);
    if (!entry) {issues.push({line,code:'missing_entry'});continue;}
    if (!entries.has(entry)) entries.set(entry,{balance:0n, invalid:false, first:line, items:[], accounts:new Map()});
    const group=entries.get(entry);
    if (lastId!==entry && group.first!==line) warnings.push({line,entry,code:'reopened_entry',relatedLine:group.first});
    lastId=entry;
    const d=parseAmount(row[cols.debit],scale), c=parseAmount(row[cols.credit],scale);
    const code=!account?'missing_account':id!==entry||stripped(rawAccount)!==rawAccount?'hidden_character':
      d===null||c===null?'invalid_amount':(d>0n)===(c>0n)?'one_positive_side_required':null;
    if (code) {
      group.invalid=true;
      issues.push({line,entry,code});
      continue;
    }
    if (cols.currency!==-1) {
      const value=key(row[cols.currency]).toUpperCase();
      if (!/^[A-Z]{3}$/.test(value) || (currency && currency!==value))
        throw new Error('Missing or mixed currency at line '+line);
      currency=value;
    }
    validRows++;
    group.balance+=d-c;
    debit+=d; credit+=c;
    const side=d>0n?1:2, sides=group.accounts.get(account)||0;
    if (sides && !(sides & side)) warnings.push({line,entry,code:'both_sides',relatedLine:group.first});
    group.accounts.set(account,sides|side);
    if (threshold && d+c>=threshold) warnings.push({line,entry,code:'threshold',amount:format(d+c,scale)});
    const invoice=key(row[cols.invoice]||''), party=key(row[cols.party]||'');
    if (invoice) {
      const ref=JSON.stringify([party,invoice]);
      const prev=invoices.get(ref);
      if (!prev) invoices.set(ref,{entry,line});
      else if (prev.entry!==entry && prev.last!==entry) {
        warnings.push({line,entry,code:'invoice_reused',relatedLine:prev.line,relatedEntry:prev.entry});
        prev.last=entry;
      }
    }
    group.items.push([JSON.stringify([account,String(d),String(c)]),line]);
  }
  if (!count) throw new Error('No journal rows');
  const variants=new Map();
  for (const [entry,g] of entries) {
    const first=g.first, normalized=digits(entry);
    if (variants.has(normalized)) warnings.push({line:first,entry,code:'id_variant',relatedLine:variants.get(normalized)});
    else variants.set(normalized,first);
    if (g.invalid) continue;
    if (g.balance!==0n) {
      issues.push({line:first,entry,code:'unbalanced',excess:g.balance>0n?'debit':'credit',
        difference:format(g.balance>0n?g.balance:-g.balance,scale)});
      continue;
    }
    const seen=new Map(), parts=[];
    for (const [part,line] of g.items) {
      if (seen.has(part)) warnings.push({line,entry,code:'repeated_line',relatedLine:seen.get(part)});
      else seen.set(part,line);
      parts.push(part);
    }
    const sig=JSON.stringify(parts.sort()), other=signatures.get(sig);
    if (other) warnings.push({line:first,entry,code:'matching_entry',relatedLine:other.line,relatedEntry:other.entry});
    else signatures.set(sig,{line:first,entry});
  }
  return {ok:issues.length===0,needsReview:!!warnings.length,scale,currency,rows:count,validRows,
    entries:entries.size,debit:format(debit,scale),credit:format(credit,scale),issues,warnings};
}
