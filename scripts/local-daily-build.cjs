// Run from the development worktree after compiling dist. Never write into the base installation.
// Build tooling reads and writes raw archives, not Electron virtual paths.
if(process.versions.electron)process.noAsar=true;
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),project=path.resolve(root,'../..');
const {directory:base,files,read}=require('./daily-offline/base.cjs');
const {version}=require('../package.json');
const folder=process.argv[2],qa=process.argv[3]==='qa',staging=process.argv[3]==='staging';
if(!/^\d{8}-\d{2}$/.test(folder)||!/^\d+\.\d+\.\d+-(?:local\.\d+|beta(?:\.\d+)?)$/.test(version))throw Error('Expected YYYYMMDD-NN and a local or beta version');
const temporary=qa||staging;
const target=temporary?path.join(project,'90_临时工作',folder+(qa?'-桌面验证':'-界面复检')):path.join(project,'02_构建与预览',version,folder,'Windows');
if(!temporary&&fs.existsSync(target))throw Error('Archive exists');
const work=path.join(project,'90_临时工作',folder.slice(0,8)+'-日程开发');
fs.mkdirSync(work,{recursive:true});
const app=fs.mkdtempSync(path.join(work,'stage-'));
fs.mkdirSync(app,{recursive:true});
const copy=(source,dest)=>fs.cpSync(source,dest,{recursive:true});
if(!temporary||!fs.existsSync(path.join(target,'创作流.exe'))){
  for(const file of fs.readdirSync(base)){
    if(file==='resources'||file.startsWith('Uninstall')||file==='uninstallerIcon.ico')continue;
    copy(path.join(base,file),path.join(target,file));
  }
  for(const name of ['collaboration-host','elevate.exe'])copy(path.join(base,'resources',name),path.join(target,'resources',name));
}
function extract(nodes,parent) {
  fs.mkdirSync(parent,{recursive:true});
  for(const [name,f] of Object.entries(nodes)){
    const file=path.join(parent,name);
    if(f.files)extract(f.files,file);
    else fs.writeFileSync(file,read(f));
  }
}
extract(files['host-manager'].files.dist.files,path.join(app,'host-manager/dist'));
for(const dir of ['electron','dist','host-manager/electron'])copy(path.join(root,dir==='dist'?'output/daily':dir),path.join(app,dir));
const pkg={...require('../packaging/client/package.json'),version,name:'creative-flow-daily-dev',productName:'创作流日程开发版'};
delete pkg.build;
{
  copy(path.join(root,'scripts/daily-window-test.cjs'),path.join(app,'daily-window-test.cjs'));
  pkg.main='daily-entry.cjs';
  fs.writeFileSync(path.join(app,pkg.main),"if(process.argv.includes('--daily-self-test')||"+qa+")require('./daily-window-test.cjs');else require('./electron/main.cjs');");
  if(qa)copy(path.join(root,'scripts/daily-offline/diagnose.cmd'),path.join(target,'运行诊断.cmd'));
}
fs.writeFileSync(path.join(app,'package.json'),JSON.stringify(pkg,null,2));
// Chromium Pickle string header followed by the concatenated app files.
const chunks=[];
let cursor=0;
function tree(dir){
  const files={};
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())files[entry.name]=tree(file);
    else {
      const data=fs.readFileSync(file);
      const hash=crypto.createHash('sha256').update(data).digest('hex');
      if(data.length>4194304)throw Error('Use the standard ASAR packer for multi-block assets');
      files[entry.name]={size:data.length,offset:String(cursor),integrity:{algorithm:'SHA256',hash,blockSize:4194304,blocks:[hash]}};
      chunks.push(data);cursor+=data.length;
    }
  }
  return {files};
}
const header=Buffer.from(JSON.stringify(tree(app)));
const prefix=Buffer.alloc(16+Math.ceil(header.length/4)*4);
prefix.writeUInt32LE(4,0);
prefix.writeUInt32LE(prefix.length-8,4);
prefix.writeUInt32LE(prefix.length-12,8);
prefix.writeUInt32LE(header.length,12);
header.copy(prefix,16);
fs.writeFileSync(path.join(target,'resources/app.asar'),Buffer.concat([prefix,...chunks]));
console.log(target);
