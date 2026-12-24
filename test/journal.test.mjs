import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { checkJournal } from '../journal.mjs';
const example = file => readFileSync(new URL('../examples/'+file+'.csv',import.meta.url),'utf8');
const run = (body,scale) => checkJournal('entry,account,debit,credit\n'+body,scale);
test('Arabic digits and decimal separator',()=>assert.equal(checkJournal(example('ar')).ok,true));
test('two errors hidden by a balanced file total',()=>{
  assert.deepEqual(checkJournal(example('offset')).issues.map(x=>[x.entry,x.excess,x.difference]),
    [['J01','debit','0.001'],['J02','credit','0.001']]);
});
test('reordered headers, BOM, mixed digits, CRLF',()=>{
  assert.ok(checkJournal('\uFEFFCredit,رقم القيد,ACCOUNT,Debit\r\n,A,bank,۲۴.٣\r\n24.3,A,cash,').ok);
});
test('quoted names, quotes, lines and physical row numbers',()=>{
  const r = run('x,"A, ""B""\nC",1,\nx,Z,,1\ny,Z,2,');
  assert.equal(r.issues[0].line,5);
});
test('beyond Number precision',()=>assert.equal(run('a,x,123456789012345678.002,\na,y,,123456789012345678.001').issues[0].difference,'0.001'));
test('zero and two decimal scales',()=>{
  assert.ok(run('a,x,2,\na,y,,2',0).ok);
  assert.equal(run('a,x,1.001,',2).issues[0].code,'invalid_amount');
});
test('reject ambiguous or negative amounts without false secondary errors',()=>{
  for (const amount of ['1e2','-4','+1','1٬000','"1,2"','.', '٠٫١٢٣٤']) {
    const r = run('x,A,2,\nx,B,,'+amount);
    assert.deepEqual(r.issues.map(i=>i.code),['invalid_amount']);
  }
});
test('exactly one positive side',()=>{
  for(const value of ['0,0',',','1,2']) assert.equal(run('x,A,'+value).issues[0].code,'one_positive_side_required');
});
test('empty keys',()=>{
  assert.deepEqual(run(',A,1,\nx,,1,').issues.map(i=>i.code),['missing_entry','missing_account']);
});
test('strict CSV, headers and scale',()=>{
  for(const text of ['','x,Y,1','x,"Y,1,','x,a"b,1,','x,"Y"z,1,']) assert.throws(()=>run(text));
  assert.throws(()=>checkJournal('entry,account,debit,مدين\na,b,1,'));
  assert.throws(()=>run('x,A,1,',7));
});
test('CLI status codes',()=>{
  for (const [sample,status] of [['ar',0],['offset',1],['not-here',2]]) {
    const r=spawnSync(process.execPath,['cli.mjs','examples/'+sample+'.csv'],{cwd:new URL('../',import.meta.url)});
    assert.equal(r.status,status);
  }
});
