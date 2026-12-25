// Offline build for the verified 0.7.1 installation. No network or global npm needed.
// Build tooling reads and writes raw archives, not Electron virtual paths.
if(process.versions.electron)process.noAsar=true;
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../..'));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const tool='node_modules/.daily-tools/esbuild.exe';
const expected='b831d1f1eec20f88d8f232335f787c92da7fabb7eab51092f1d7c8680f1f0996';
if(!fs.existsSync(tool)){
  const versions='D:/Program Files/WorkBuddy/versions';
  const paths=[process.argv[2],process.env.ESBUILD_BINARY_PATH,...(fs.existsSync(versions)?fs.readdirSync(versions):[]).map(v=>
    path.join(versions,v,'resources/app.asar.unpacked/resources/extensions/workbuddy-baas-v2/node_modules/@esbuild/win32-x64/esbuild.exe'))];
  const src=paths.find(p=>p&&fs.existsSync(p)&&hash(fs.readFileSync(p))===expected);
  assert(src,'Missing verified esbuild 0.20.2 (win32-x64)');
  fs.mkdirSync(path.dirname(tool),{recursive:true});
  fs.copyFileSync(src,tool);
}
assert.equal(hash(fs.readFileSync(tool)),expected);
const run=(cmd,args)=>execFileSync(cmd,args,{stdio:'inherit',windowsHide:true});
const base=require('./base.cjs');
const dist=base.files.dist.files;
function originalRuntime(){
const source=base.read(dist.assets.files['index-CV3hk8aH.js']).toString();
const start=source.indexOf('(function(){let e=document.createElement(');
const react=source.indexOf('var l=o((e=>{var t=Symbol.for(');
const end=source.indexOf(',_=c(u(),1),v=m(),y=g(),b=new URL(');
assert(start>0&&react>start&&end>react,'Unexpected dependency layout');
// Keep only the verified production library factories, excluding preload and application code.
return '(()=>{'+source.slice(0,start)+source.slice(react,end)+
  ';window.React=u();window.ReactDOM=Object.assign({},m(),g());})();';
}
const runtime=dist['runtime.js']?base.read(dist['runtime.js']).toString():originalRuntime();
const ctx={window:{},setTimeout,clearTimeout};
require('node:vm').runInNewContext(runtime,ctx);
const lock=fs.readFileSync('pnpm-lock.yaml','utf8');
const electron=fs.readFileSync(path.join(base.directory,'version'),'utf8').trim();
for(const [name,v] of Object.entries({react:ctx.window.React.version,'react-dom':ctx.window.ReactDOM.version,electron})){
  assert(v&&lock.split('      '+name+':')[1]?.split('version: ')[1]?.split(/[\s(]/)[0]===v,name+' lock mismatch');
  console.log(name,v);
}
assert.equal(typeof ctx.window.ReactDOM.createRoot,'function');
const out='output/daily';
fs.mkdirSync(out+'/assets',{recursive:true});
fs.writeFileSync(out+'/runtime.js',runtime);
fs.copyFileSync('../React-LICENSE.txt',out+'/React-LICENSE.txt');
for(const asset of ['demo-review.webm','demo-cover.png'])fs.copyFileSync('src/assets/'+asset,out+'/assets/'+asset);
run(path.resolve(tool),['src/main.jsx','--bundle','--format=iife','--loader:.png=dataurl','--loader:.js=jsx',
  '--alias:react=./scripts/daily-offline/react.cjs','--alias:react-dom/client=./scripts/daily-offline/dom.cjs',
  '--alias:react-dom=./scripts/daily-offline/dom.cjs','--define:import.meta.url=document.baseURI','--outfile='+out+'/main.js']);
const html=fs.readFileSync('index.html','utf8').replace('</head>','<link rel="stylesheet" href="./main.css"></head>')
  .replace('<script type="module" src="/src/main.jsx"></script>','<script src="./runtime.js"></script><script src="./main.js"></script>');
assert(html.includes('runtime.js'));
fs.writeFileSync(out+'/index.html',html);
run(process.execPath,['--check',out+'/main.js']);
run(process.execPath,['scripts/test-daily-render.cjs']);
