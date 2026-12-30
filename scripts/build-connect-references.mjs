import { mkdir, readFile, copyFile } from 'node:fs/promises';
const root=new URL('../',import.meta.url),out=new URL('dist/connect/reference-docs/',root);
await mkdir(out,{recursive:true});
for(const id of ['agency-sales','agency-rental','fair-housing']){
  const source=new URL('src/connect/reference-docs/'+id+'.pdf',root),bytes=await readFile(source);
  if(bytes.length>12*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid original reference PDF: '+id);
  await copyFile(source,new URL(id+'.pdf',out));
}
console.log('Packaged three unmodified reference PDFs; original source links remain in Connect.');
