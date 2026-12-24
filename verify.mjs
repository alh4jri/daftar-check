import { checkJournal } from './journal.mjs';
import assert from 'node:assert/strict';
let seed=707, rnd=()=>seed=(Math.imul(1664525,seed)+1013904223)>>>0;
let count=0, detected=0;const fmt=(a,s)=>s?Math.floor(a/10**s)+'.'+String(a%10**s).padStart(s,'0'):String(a);
let arabic=(v,n)=> n===0?v:v.replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'[+d+10*(n-1)]).replace('.','٫');
for(let i=0;i<10000;i++){
 let s=i%7, a=1+rnd()%5000000, b=2+rnd()%5000000, c=1+rnd()%b, delta=i%2===0?0:(i%4===1?1:-1);
 const m=v=>arabic(fmt(v,s),rnd()%3);
 let data=['entry,account,debit,credit','Q1,"One, 1",'+m(a)+',','Q1,Two,'+m(b)+',','Q1,Three,,'+m(c),'Q1,Four,,'+m(a+b-c+delta)].join(i%2?'\n':'\r\n');
 let res=checkJournal(data,s);
 assert.equal(res.ok,!delta);
 if(delta){assert.equal(res.issues.length,1);assert.equal(res.issues[0].difference,fmt(1,s));assert.equal(res.issues[0].excess,delta>0?'credit':'debit');detected++;}
 count++;
}
console.log({count,detected});
let head='entry,account,debit,credit\n';
let rs=Array.from({length:50000},(_,i)=>i+',A,1,\n'+i+',B,,1\n').join('');
const large=checkJournal(head+rs);assert.ok(large.ok);assert.equal(large.rows,100000);assert.equal(large.entries,50000);console.log({rows:large.rows,entries:large.entries});
