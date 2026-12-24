import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {checkJournal,inspectColumns} from './journal.mjs';
const csv=s=>'entry,account,debit,credit\n'+s;
const run=(s,o={})=>checkJournal(csv(s),3,o);
const warns=s=>run(s).warnings.map(w=>w.code);
const normal='1,A,1,\n1,B,,1\n';
test('empty quoted rows are malformed, even at EOF',()=>{
  for(const end of ['""','""\r\n'])assert.throws(()=>run(normal+end),/column/);
});
test('invisible account cannot pass',()=>{
  for(const symbol of ['\u200b','\u200f','\u2066','\u00ad'])
    assert.equal(run('1,'+symbol+',1,\n1,B,,1').issues[0].code,'missing_account');
});
test('hidden characters within an ID or account are surfaced',()=>{
  for(const s of ['A\u200bB,C,1,','A,B\u200bC,1,'])assert.equal(run(s).issues[0].code,'hidden_character');
});
test('reimport under same ID yields line warnings without changing the totals',()=>{
  const r=run(normal+normal);
  assert.equal(r.ok,true);assert.equal(r.needsReview,true);assert.equal(r.debit,'2.000');
  assert.deepEqual(r.warnings.map(w=>w.relatedLine),[2,3]);
});
test('reordered postings under new ID still match',()=>{
  assert.deepEqual(warns(normal+'2,B,,1.000\n2,A,۱,'),['matching_entry']);
});
test('matching totals alone do not trigger a duplicate',()=>{
  assert.deepEqual(warns(normal+'2,C,1,\n2,B,,1'),[]);
});
test('accounts on both sides warn once',()=>{
  assert.deepEqual(warns('x,Bank,1,\nx,bank,,1'),['both_sides']);
});
test('ID comparison reports ambiguous digit forms without merging',()=>{
  const r=run('1,A,1,\n١,B,,1');
  assert.equal(r.entries,2);assert.equal(r.issues.length,2);assert.equal(r.warnings[0].code,'id_variant');
});
test('noncontiguous postings are marked',()=>{
  assert.deepEqual(warns('a,A,1,\nb,C,2,\nb,D,,2\na,B,,1'),['reopened_entry']);
});
test('check invoices across entries within one vendor',()=>{
  const s=readFileSync('review.csv','utf8');
  const r=checkJournal(s);
  assert.deepEqual(r.warnings.map(x=>x.code).sort(),['both_sides','invoice_reused','matching_entry']);
  const different=s.split('\n').map(l=>l.startsWith('A02')?l.replace('متجر تجريبي','أخرى'):l).join('\n');
  assert.equal(checkJournal(different).warnings.some(w=>w.code==='invoice_reused'),false);
});
test('separate one-currency journals',()=>{
  const s='entry,account,debit,credit,currency\na,b,2,,KWD\na,c,,2,';
  assert.throws(()=>checkJournal(s+'SAR'),/currency/);
  assert.throws(()=>checkJournal(s+'KWD',3,{currency:'USD'}),/currency/);
  assert.equal(checkJournal(s+'kwd').currency,'KWD');
});
test('optional threshold uses integer units including equality',()=>{
  assert.equal(run(normal,{threshold:'١٫٠٠٠'}).warnings.length,2);
  assert.equal(run(normal,{threshold:'1.001'}).warnings.length,0);
  assert.throws(()=>run(normal,{threshold:'??'}));
});
test('semicolon and tab separated input, extra columns, localized labels',()=>{
  for (const s of [';','\t']){
    const f='رقم السند;رقم الحساب;المدين;الدائن;تاريخ\nأ;ب;1;;x\nأ;ج;;1;x'.replaceAll(';',s);
    assert.equal(inspectColumns(f).mapping.credit,3);
    assert.ok(checkJournal(f).ok);
  }
});
test('explicit zero-based mapping rejects collisions',()=>{
  const s='id,ac,d,c\nA,B,1,\nA,C,,1';
  const columns={entry:0,account:1,debit:2,credit:3};
  assert.ok(checkJournal(s,3,{columns}).ok);
  assert.throws(()=>checkJournal(s,3,{columns:{...columns,debit:3}}));
});
test('review-only CLI status',()=>{
  const c=spawnSync(process.execPath,['cli.mjs','review.csv'],{encoding:'utf8'});
  assert.equal(c.status,3);assert.equal(JSON.parse(c.stdout).needsReview,true);
});
test('dangerous-looking text stays plain in serialized reports',()=>{
  const r=run('<img>,a,1,');
  assert.equal(JSON.parse(JSON.stringify(r)).issues[0].entry,'<img>');
});
