#!/usr/bin/env node
import {readFileSync} from 'node:fs';
import {checkJournal} from './journal.mjs';
const [path,scale='3',threshold='',...extra]=process.argv.slice(2);
try {
  if (!path||!/^[0-6]$/.test(scale)||extra.length) throw new Error('Usage: node cli.mjs FILE.csv [0-6] [threshold]');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path));
  const result=checkJournal(text,Number(scale),{threshold});
  console.log(JSON.stringify(result,null,2));
  process.exitCode=!result.ok?1:result.needsReview?3:0;
} catch (e) {
  console.error(e.message);
  process.exitCode=2;
}
