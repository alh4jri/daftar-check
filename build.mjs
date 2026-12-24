import { readFileSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(file,'utf8');
const page = read('template.html')
  .replace('/*LIBRARY*/',()=>read('journal.mjs').replace('export function checkJournal','function checkJournal'))
  .replace('/*DATA*/',()=>JSON.stringify(['offset','ar'].map(key=>read('examples/'+key+'.csv'))).replaceAll('<','\\u003c'));
writeFileSync('demo.html',page);
