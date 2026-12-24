import {readFileSync,writeFileSync} from 'node:fs';
const read=file=>readFileSync(file,'utf8');
const samples=['examples/offset.csv','examples/ar.csv','review.csv'].map(read);
const page=read('template.html')
  .replace('/*LIBRARY*/',()=>['journal.mjs','excel.mjs'].map(file=>read(file).replace(/^export /gm,'')).join('\n'))
  .replace('/*DATA*/',()=>JSON.stringify(samples).replaceAll('<','\\u003c'));
writeFileSync('demo.html',page);
