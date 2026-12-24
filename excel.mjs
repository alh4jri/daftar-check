// Offline, values-only reader for small, unencrypted XLSX workbooks in modern browsers.
// No formula evaluation, remote relationships, or ZIP extraction to disk.
const limit=16*1024*1024;
function requireValid(ok) { if(!ok) throw new Error('Unsupported or damaged XLSX. Export values as UTF-8 CSV.'); }
function archive(buffer) {
  const data=new DataView(buffer), bytes=new Uint8Array(buffer);
  const u16=o=>data.getUint16(o,true),u32=o=>data.getUint32(o,true);
  const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
  let end=bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557)&&u32(end)!==0x06054b50) end--;
  requireValid(end>=0 && u32(end)===0x06054b50 && u16(end+10)<=1024);
  const files=new Map();
  let ptr=u32(end+16);
  for(let i=0;i<u16(end+10);i++) {
    requireValid(u32(ptr)===0x02014b50 && !(u16(ptr+8)&1));
    const length=u16(ptr+28), name=decode(bytes.subarray(ptr+46,ptr+46+length));
    requireValid(!files.has(name));
    files.set(name,{offset:u32(ptr+42),method:u16(ptr+10),size:u32(ptr+24),packed:u32(ptr+20),crc:u32(ptr+16)});
    ptr+=46+length+u16(ptr+30)+u16(ptr+32);
  }
  const table=Uint32Array.from({length:256},(_,i)=>{
    for(let j=0;j<8;j++) i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
  });
  async function xml(name) {
    const f=files.get(name);
    requireValid(f && f.size<=limit && [0,8].includes(f.method) && u32(f.offset)===0x04034b50);
    const start=f.offset+30+u16(f.offset+26)+u16(f.offset+28);
    requireValid(start+f.packed<=end);
    let stream=new Blob([bytes.subarray(start,start+f.packed)]).stream();
    if(f.method===8) stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
    const reader=stream.getReader(), output=new Uint8Array(f.size);
    let used=0;
    while(true) {
      const {value,done}=await reader.read();
      if(done)break;
      if(used+value.length>f.size){await reader.cancel();requireValid(false);}
      output.set(value,used); used+=value.length;
    }
    let crc=0xffffffff;
    for(const byte of output) crc=table[(crc^byte)&255]^(crc>>>8);
    requireValid(used===f.size && ((~crc)>>>0)===f.crc);
    const xmlText=decode(output);
    requireValid(!/<!DOCTYPE|<!ENTITY/i.test(xmlText));
    const doc=new DOMParser().parseFromString(xmlText,'application/xml');
    requireValid(!doc.querySelector('parsererror'));
    return doc;
  }
  return {files,xml};
}
const nodes=(root,name)=>Array.from(root.getElementsByTagNameNS('*',name));
const rich=root=>nodes(root,'t').map(x=>x.textContent).join('');
const csvCell=s=>'"'+s.replaceAll('"','""')+'"';
export async function openWorkbook(buffer) {
  const {files,xml}=archive(buffer);
  const workbook=await xml('xl/workbook.xml'), rels=await xml('xl/_rels/workbook.xml.rels');
  const links=nodes(rels,'Relationship');
  const sheets=nodes(workbook,'sheet').map(s=>{
    const id=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id');
    const rel=links.find(r=>r.getAttribute('Id')===id);
    requireValid(rel && rel.getAttribute('TargetMode')!=='External');
    const t=rel.getAttribute('Target'), path=t.startsWith('/')?t.slice(1):'xl/'+t;
    requireValid(/^xl\/worksheets\/[a-z0-9_.-]+\.xml$/i.test(path));
    return {name:s.getAttribute('name'),path};
  });
  requireValid(sheets.length);
  const strings=files.has('xl/sharedStrings.xml')?nodes(await xml('xl/sharedStrings.xml'),'si').map(rich):[];
  async function read(index) {
    const doc=await xml(sheets[index].path);
    if(nodes(doc,'f').length) throw new Error('Formula cells found. Paste values into a new workbook first.');
    const output=[];
    let width=0,previous=0,total=0;
    for(const row of nodes(doc,'row')) {
      const line=Number(row.getAttribute('r'));
      requireValid(Number.isInteger(line)&&line>previous&&line<=100001);
      previous=line;
      const fields=[];
      for(const c of nodes(row,'c')) {
        const ref=/^([A-Z]{1,3})([0-9]+)$/.exec(c.getAttribute('r'));
        requireValid(ref&&Number(ref[2])===line);
        let col=0;
        for(const ch of ref[1]) col=26*col+ch.charCodeAt(0)-64;
        const type=c.getAttribute('t')||'n';
        const v=nodes(c,'v')[0]?.textContent??'';
        if(v===''&&type!=='inlineStr') continue;
        requireValid(['n','s','inlineStr','str','b','d'].includes(type)&&col<=256&&fields[col-1]===undefined);
        const value=type==='s'?strings[Number(v)]:type==='inlineStr'?rich(c):v;
        requireValid(typeof value==='string');
        if(!value)continue;
        total+=value.length;
        requireValid(total<=limit);
        fields[col-1]=value;
      }
      if(!fields.length)continue;
      if(!width)width=fields.length;
      requireValid(fields.length<=width);
      const encoded=Array.from({length:width},(_,i)=>csvCell(fields[i]||'')).join(',');
      total+=encoded.length;
      requireValid(total<=limit*2);
      while(output.length<line-1) output.push('');
      output.push(encoded);
    }
    return output.join('\n');
  }
  return {names:sheets.map(s=>s.name),read};
}
