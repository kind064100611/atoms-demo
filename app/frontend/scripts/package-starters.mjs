import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const hash=data=>createHash('sha256').update(data).digest('hex');
const dest='../backend/services/starters';
mkdirSync(dest,{recursive:true});
const pins={};
const image=path=>'data:image/jpeg;base64,'+readFileSync('public'+path).toString('base64');
const base=readFileSync('src/index.css','utf8');
const demo=readFileSync('src/pages/builder.css','utf8').match(/[^{}]*(?:\.demo|^\.primary|,\.primary,)[^{}]*\{[^}]+\}/g).join('\n');
for(const id of ['calculator','snake','draftline-resume']){
  const resume=id==='draftline-resume';
  const files={};
  const result=await build({entryPoints:['scripts/starter-entry.tsx'],bundle:true,write:false,format:'iife',jsx:'automatic',treeShaking:true,minifySyntax:true,legalComments:'inline',define:{STARTER:JSON.stringify(id),'process.env.NODE_ENV':'"production"'},alias:{'@/lib/api':resolve('scripts/starter-service.ts'),'@/lib/resume/store':resolve('scripts/starter-service.ts'),'@':resolve('src')},plugins:[{name:'starter',setup(ctx){
    ctx.onLoad({filter:/\/(Demo|Index|ResumeStudio)\.tsx$/},({path})=>{
      if(path.endsWith('/Demo.tsx')===resume)return {contents:'export default null'};
      let code=readFileSync(path,'utf8');
      if(!resume){
        const start=code.indexOf('function Calculator('),middle=code.indexOf('const directions:'),end=code.indexOf('export default function Demo');
        code=code.slice(0,start)+(id==='snake'?code.slice(middle,end):code.slice(start,middle))+code.slice(end).replace('snake?<Snake/>:<Calculator/>',id==='snake'?'<Snake/>':'<Calculator/>');
      }
      files[path.split('/').pop()]=code;
      return {loader:'tsx',contents:code};
    });
    ctx.onLoad({filter:/\/src\/(components\/resume\/.*\.tsx|lib\/resume\/(samples|examples|types|api)\.ts)$/},({path})=>{
      let code=readFileSync(path,'utf8');files[path.split('/').pop()]=code;
      if(path.endsWith('/samples.ts'))code=code.replace(/\/assets\/portraits\/[\w-]+\.jpg/g,image);
      return {loader:path.endsWith('tsx')?'tsx':'ts',contents:code};
    });
  }}]});
  const css=execFileSync('pnpm',['exec','tailwindcss','-i','-','--content',resume?'./src/pages/{Index,ResumeStudio}.tsx,./src/components/{ui,resume}/*.tsx':'./src/pages/Demo.tsx'],{input:resume?base:base.slice(0,base.indexOf('@layer base'))+demo,encoding:'utf8',maxBuffer:3000000});
  files['styles.css']=css.replaceAll('/assets/midnight-harbour.jpg',()=>image('/assets/midnight-harbour.jpg'));
  files['app.js']=result.outputFiles[0].text;
  files['index.html']='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css"></head><body><div id="app"></div><script src="app.js"></script></body></html>';
  files['starter.json']=JSON.stringify({id,version:1,entry:'index.html'});
  const archive=execFileSync('python',['-c',`import io,json,sys,zipfile
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
 for name,content in sorted(json.load(sys.stdin).items()):
  z.writestr(zipfile.ZipInfo(name),content,compress_type=zipfile.ZIP_DEFLATED)
sys.stdout.buffer.write(out.getvalue())`],{input:JSON.stringify(files),maxBuffer:4000000});
  writeFileSync(`${dest}/${id}.zip`,archive);
  pins[id]={archive:hash(archive),entries:Object.fromEntries(Object.entries(files).sort(([a],[b])=>a.localeCompare(b)).map(([name,value])=>[name,hash(value)]))};
  console.log(id,archive.length,Object.keys(files));
}
for(const file of [`${dest}/pins.json`,'src/pages/starterPins.json'])writeFileSync(file,JSON.stringify(pins,null,2));
