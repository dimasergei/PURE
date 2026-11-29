'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const JSZip=require('jszip');
async function build({root=process.cwd(),out=path.join(root,'public-build')}={}) {
  const zip=new JSZip(),files=['README.md','companion.cjs','package.json','package-lock.json'];
  const date=new Date('2026-11-01T00:00:00.000Z'),manifest={version:1,files:{}};
  for(const file of files) {
    const content=await fs.readFile(path.join(root,'companion',file));
    manifest.files[file]={bytes:content.length,sha256:createHash('sha256').update(content).digest('hex')};
    zip.file('pure-studio-companion/'+file,content,{date,unixPermissions:file.endsWith('.cjs')?0o100755:0o100644,createFolders:false});
  }
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:9},platform:'UNIX'});
  await fs.mkdir(path.join(out,'downloads'),{recursive:true});
  await fs.writeFile(path.join(out,'downloads','pure-studio-companion.zip'),bytes);
  await fs.writeFile(path.join(out,'downloads','pure-studio-companion-manifest.json'),JSON.stringify({...manifest,archive_sha256:createHash('sha256').update(bytes).digest('hex')},null,2)+'\n');
  return {bytes:bytes.length,files:files.length};
}
if(require.main===module)build().then(result=>process.stdout.write('Studio companion packaged: '+result.files+' files, '+result.bytes+' bytes.\n')).catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
module.exports={build};
