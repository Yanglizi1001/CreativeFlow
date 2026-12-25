// Generates a local test page for Edge Chromium. Widget IPC is stubbed; geometry is real.
const fs = require('node:fs');
const path = require('node:path');

const output = path.resolve(process.argv[2]);
fs.mkdirSync(output,{recursive:true});
for (const file of ['runtime.js','main.js','main.css']) {
  fs.copyFileSync(path.join('output','daily',file),path.join(output,file));
}
const cases = [
  ...[240,305,336].flatMap(width=>['today','plan','feedback'].map(tab=>({mode:'widget',width,tab}))),
  ...[420,860,1280].map(width=>({mode:'settings',width}))
];
const frames = cases.map((item,id)=>{
  const spec = new URLSearchParams();
  for(const [key,value] of Object.entries({...item,id}))spec.set(key,value);
  return '<iframe title="Widget test '+id+'" width="'+item.width+'" height="'+
    (item.mode==='widget'?244:780)+'" src="./case.html?'+spec+'"></iframe>';
}).join('');
fs.writeFileSync(path.join(output,'index.html'),`<!doctype html><meta charset="utf-8">
<pre id="results">WAITING</pre><template id="cases">${frames}</template><div id="running"></div><script>
const results=new Map();
const cases=document.querySelector('#cases').content.children;
const running=document.querySelector('#running');
const loadCase=index=>running.replaceChildren(cases[index].cloneNode());
addEventListener('message',event=>{
  if(!event.data?.geometry)return;
  results.set(event.data.id,event.data);
  if(results.size!==${cases.length}){loadCase(results.size);return;}
  const lines=[...results.values()].sort((a,b)=>a.id-b.id).map(x=>(x.error?'FAIL':'PASS')+
    ' '+x.label+(x.error?' '+x.error:''));
  document.querySelector('#results').textContent=lines.join(String.fromCharCode(10));
});
loadCase(0);
</script>`);
fs.writeFileSync(path.join(output,'case.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<link rel="stylesheet" href="./main.css"><div id="root"></div>
<script src="./setup.js"></script><script src="./runtime.js"></script><script src="./main.js"></script>
<script src="./measure.js"></script>`);

function setup() {
  const params=new URLSearchParams(location.search);
  const mode=params.get('mode');
  if(mode==='widget')location.hash='#/widgets/check';
  // File origins can share storage between iframes. All frames use the same synthetic record.
  const key='creativeflow.daily.v1.local';
  const now=new Date();
  const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  localStorage.setItem(key,JSON.stringify({schema:1,scope:key,items:[{
    id:'geometry',title:'这是一个用于检查日程卡片极窄布局的很长的任务名称以及附加的补充说明',date:day,start:'09:00',end:'11:00',
    state:'active',priority:'high',kind:'自定义超长事项分类名称示例',notes:'',follow:'',projectId:'',taskId:'',versionId:''
  }]}));
  const card={id:'check',name:'用于验证标题栏省略和按钮固定的超长组合名称',dock:true,
    tabs:['today','plan','feedback'],active:params.get('tab')||'today'};
  let state={cards:[card],edge:'right',key:'Ctrl+Alt+Shift+J',displays:[
    {id:1,label:'显示器一 1920 × 1080'},{id:2,label:'连接在扩展坞上的显示器二 2560 × 1440'}]};
  window.creativeFlowWindow={widgets:{
    get:async()=>state,onState:()=>()=>{},onTarget:()=>()=>{},onGuide:()=>()=>{},
    onEffect:callback=>{setTimeout(()=>callback({showing:true,direction:'right',reduce:true}),0);return ()=>{};},
    command:async(name,payload)=>{
      if(name==='preferences'){
        if(payload.key==='Alt+K')throw Error('快捷键已被占用');
        state={...state,...payload};
      }
      return state;
    }
  }};
}

async function measure() {
  const params=new URLSearchParams(location.search);
  const id=Number(params.get('id')),mode=params.get('mode'),width=Number(params.get('width')),tab=params.get('tab');
  const label=[mode,tab,width].filter(Boolean).join(' ');
  const wait=(ms=50)=>new Promise(resolve=>setTimeout(resolve,ms));
  const query=selector=>document.querySelector(selector);
  const assert=(ok,message)=>{if(!ok)throw Error(message);};
  const bounds=node=>node.getBoundingClientRect();
  const inside=(node,container)=>bounds(node).left>=bounds(container).left-1&&bounds(node).right<=bounds(container).right+1;
  const noOverflow=(node,description)=>assert(node&&node.scrollWidth<=node.clientWidth+1,description+' scrolls horizontally');
  async function ready(find,description='view') {
    for(let i=0;i<40;i++){const value=find();if(value)return value;await wait();}
    throw Error(description+' did not render');
  }
  try {
    if(mode==='widget') {
      const deck=await ready(()=>query('.widget-deck.visible'));
      const bar=query('.deck-bar'),title=bar.querySelector('strong');
      const buttons=[...bar.querySelectorAll('.deck-icon')];
      for(const button of buttons)assert(inside(button,bar),'title bar icon out of bounds');
      assert(bounds(title).right<=bounds(buttons[0]).left,'title overlaps actions');
      for(let index=1;index<buttons.length;index++)
        assert(bounds(buttons[index-1]).right<=bounds(buttons[index]).left,'header actions overlap');
      assert((getComputedStyle(query('.deck-open')).display==='none')===(width<=305),'unexpected header compact layout');
      const tabs=query('.deck-tabs');assert(tabs.querySelectorAll('button').length===3,'expected three tabs');
      assert(getComputedStyle(tabs).overflowX==='auto','tab bar cannot scroll');
      const body=query('.deck-body');
      if(tab==='today'){
        const row=await ready(()=>query('.deck-today-row'));
        const title=row.querySelector('.deck-item'),state=row.querySelector('select');
        assert(title.querySelector('strong').textContent.length>25,'long task fixture missing');
        assert(bounds(title).right<=bounds(state).left&&inside(state,row),'task overlaps status');
        noOverflow(row,'today row');
      } else {
        const list=await ready(()=>query('.widget-groups'));
        for(const text of list.querySelectorAll('.widget-group-title>strong,.widget-task-title>strong,.deck-link,.widget-opinion-text')){
          text.textContent='审核排版时使用的很长的项目名称和修改意见'+ 'W'.repeat(42);
        }
        for(const item of list.querySelectorAll('.widget-group-title,.widget-task-title,.widget-plan-task,.widget-feedback-row')){
          assert(inside(item,list),'project or feedback row outside its list');
          noOverflow(item,'project or feedback row');
        }
        noOverflow(list,'widget list');
      }
      noOverflow(body,'card content');
      buttons[0].click();
      const menu=await ready(()=>query('.deck-menu'));
      assert(inside(menu,deck),'menu out of bounds');
      for(const button of menu.querySelectorAll('button')){
        if(bounds(button).width>0)assert(inside(button,menu),'menu item out of bounds');
      }
    } else {
      const settings=await ready(()=>[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='设置'));
      settings.click();
      const section=await ready(()=>query('.widget-settings'));
      await ready(()=>query('#widget-key'));
      for(const row of section.querySelectorAll('.setting-row')){
        noOverflow(row,'settings row');
        for(const el of row.children){if(bounds(el).width>0)assert(inside(el,row),'settings control out of bounds');}
      }
      const input=query('#widget-key');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'j',code:'KeyJ',ctrlKey:true,bubbles:true,cancelable:true}));
      await ready(()=>input.value==='Ctrl+J','shortcut value: '+input.value);
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',altKey:true,bubbles:true,cancelable:true}));
      await ready(()=>query('.widget-settings-error'),'conflict message');
      assert(input.value==='Ctrl+J','previous shortcut lost after conflict');
      assert(section.querySelectorAll('.desktop-switch input[role=switch]').length===4,'settings switch styling not reused');
    }
    parent.postMessage({geometry:true,id,label},'*');
  }catch(error){parent.postMessage({geometry:true,id,label,error:error.message},'*');}
}
fs.writeFileSync(path.join(output,'setup.js'),'('+setup.toString()+')();');
fs.writeFileSync(path.join(output,'measure.js'),'('+measure.toString()+')();');

// Optional local runner. A loopback origin lets all frames report results consistently.
if(process.argv[3]){
  const {createServer}=require('node:http');
  const {spawn}=require('node:child_process');
  const mime={
    'index.html':'text/html','case.html':'text/html','setup.js':'text/javascript',
    'measure.js':'text/javascript','runtime.js':'text/javascript','main.js':'text/javascript','main.css':'text/css'
  };
  const server=createServer((request,response)=>{
    const file=request.url.split('?')[0].slice(1);
    if(!Object.hasOwn(mime,file)){response.writeHead(404).end();return;}
    response.writeHead(200,{'Content-Type':mime[file]+'; charset=utf-8'});
    fs.createReadStream(path.join(output,file)).pipe(response);
  });
  server.listen(0,'127.0.0.1',()=>{
    const child=spawn(process.argv[3],[
      '--headless=new','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+path.join(output,'edge-profile'),
      '--virtual-time-budget=13000','--dump-dom',
      'http://127.0.0.1:'+server.address().port+'/index.html'
    ],{windowsHide:true});
    const buffers=[];
    child.stdout.on('data',chunk=>buffers.push(chunk));
    child.stderr.on('data',chunk=>process.stderr.write(chunk));
    const timeout=setTimeout(()=>child.kill(),30000);
    child.on('error',error=>{console.error(error);process.exitCode=1;});
    child.on('close',code=>{
      clearTimeout(timeout);
      server.close();
      const dom=Buffer.concat(buffers).toString('utf8');
      fs.writeFileSync(path.join(output,'layout-dom.txt'),dom);
      const result=/<pre id="results">([\s\S]*?)<\/pre>/.exec(dom)?.[1]||'NO OUTPUT';
      console.log(result);
      process.exitCode=code||result.split('\n').filter(line=>line.startsWith('PASS ')).length!==cases.length?1:0;
    });
  });
}
