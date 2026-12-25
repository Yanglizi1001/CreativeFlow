const vm=require('node:vm'),fs=require('fs'),assert=require('node:assert/strict');
class Element{
  constructor(tag){
    this.nodeType=1;this.tagName=this.nodeName=tag.toUpperCase();this.localName=tag;
    this.style={setProperty(){}};this.namespaceURI='http://www.w3.org/1999/xhtml';
    this.childNodes=[];this.ownerDocument=doc;this.attrs={};this.scrollTop=0;
  }
  get options(){return this.childNodes}
  get firstChild(){return this.childNodes[0]}
  get lastChild(){return this.childNodes.at(-1)}
  get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
  set textContent(s){this.childNodes=s?[doc.createTextNode(s)]:[]}
  setAttribute(k,v){this.attrs[k]=v}
  removeAttribute(k){delete this.attrs[k]}
  getAttribute(k){return this.attrs[k]||null}
  appendChild(n){if(n.parentNode)n.parentNode.removeChild(n);n.parentNode=this;this.childNodes.push(n)}
  removeChild(n){this.childNodes=this.childNodes.filter(x=>x!==n);n.parentNode=null}
  insertBefore(n,target){if(n.parentNode)n.parentNode.removeChild(n);n.parentNode=this;this.childNodes.splice(this.childNodes.indexOf(target),0,n)}
  addEventListener(){} removeEventListener(){} focus(){} querySelector(){return null}
  querySelectorAll(){return []} getRootNode(){return doc} contains(){return false}
}
const doc={nodeType:9,baseURI:'file:///example/dist/index.html',createElement:t=>new Element(t),
  createElementNS:(_,t)=>new Element(t),createTextNode:s=>({nodeType:3,nodeValue:s,get textContent(){return this.nodeValue}}),
  querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},
  getElementById:()=>root};
doc.body=new Element('body');doc.documentElement=new Element('html');doc.activeElement=doc.body;
const root=new Element('div');doc.body.appendChild(root);
const store=()=>{const map=new Map();return {setItem:(k,v)=>map.set(k,String(v)),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)}};
const ctx={document:doc,navigator:{userAgent:'component'},innerWidth:Number(process.env.TEST_WIDTH||1360),URL,Blob,Intl,crypto,structuredClone,HTMLElement:Element,HTMLIFrameElement:class{},Node:Element,
  location:{hash:'',protocol:'file:'},localStorage:store(),sessionStorage:store(),console,requestAnimationFrame:f=>setTimeout(f,10),
  cancelAnimationFrame:clearTimeout,setTimeout,clearTimeout,setInterval,clearInterval,addEventListener(){},removeEventListener(){},
  alert:msg=>{throw Error(msg)},confirm:()=>true,ResizeObserver:class{observe(){}disconnect(){}}};
const testWidget=process.env.TEST_WIDGET;
const testWidgetSettings=process.env.TEST_WIDGET_SETTINGS;
let widgetState,widgetTarget;
if(testWidget||testWidgetSettings){
  if(testWidget)ctx.location.hash='#/widgets/check';
  widgetState={cards:[{id:'check',tabs:['today','plan','feedback'],active:testWidget||'today'}],displays:[],visible:true,key:'Ctrl+Alt+Shift+J',edge:'right'};
  ctx.creativeFlowWindow={widgets:{
    get:async()=>widgetState,
    onState:()=>()=>{},onGuide:()=>()=>{},onTarget:()=>()=>{},
    onEffect:callback=>{setTimeout(()=>callback({showing:true,direction:'right',reduce:true}),20);return ()=>{};},
    command:async(name,payload)=>{
      if(name==='tab')widgetState={...widgetState,cards:[{...widgetState.cards[0],active:payload.kind}]};
      if(name==='open-main')widgetTarget=payload;
      if(name==='preferences'){
        if(payload.key==='Alt+K')throw Error('快捷键已被占用');
        widgetState={...widgetState,...payload};
      }
      return widgetState;
    }
  }};
}
ctx.window=ctx.self=doc.defaultView=ctx;vm.createContext(ctx);
for(const f of ['runtime.js','main.js'])vm.runInContext(fs.readFileSync('output/daily/'+f,'utf8'),ctx,{filename:f});
const walk=n=>[n,...(n.childNodes||[]).flatMap(walk)];
const find=f=>{const node=walk(doc.body).find(f);if(!node)throw Error('Missing '+f+' in '+doc.body.textContent.slice(0,250));return node};
const props=n=>n[Object.keys(n).find(k=>k.startsWith('__reactProps'))];
const byClass=name=>find(n=>n.attrs?.class?.split(' ').includes(name));
const button=text=>find(n=>n.tagName==='BUTTON'&&n.textContent.trim()===text);
const tick=()=>new Promise(r=>setTimeout(r,55));
async function click(text){props(button(text)).onClick({});await tick()}
async function change(el,value){props(el).onChange({target:{value}});await tick()}
async function submit(name){props(byClass(name)).onSubmit({preventDefault(){}});await tick()}
(async()=>{
  await tick();console.log(root.textContent.slice(0,220));
  if(testWidget){
    byClass('widget-deck');
    await click('今日日程');
    await change(find(n=>n.attrs?.['aria-label']==='快速记今天的事项'),'桌面测试');
    await submit('deck-today-form');
    await change(find(n=>n.attrs?.['aria-label']==='状态 桌面测试'),'active');
    assert.equal(props(find(n=>n.attrs?.['aria-label']==='状态 桌面测试')).value,'active');
    props(byClass('deck-item')).onClick();await tick();
    assert.equal(widgetTarget.view,'today');
    assert.ok(widgetTarget.itemId);
    await click('项目安排');byClass('widget-toolbar');
    await click('修改意见');assert.ok(root.textContent.includes('待处理修改意见'));
    await click('今日日程');
    assert.ok(root.textContent.includes('桌面测试'));
    console.log('PASS desktop card tabs, daily add, status and jump');
    process.exit(0);
  }
  if(testWidgetSettings){
    await click('设置');
    const key=()=>find(n=>n.attrs?.id==='widget-key');
    const input=(values)=>({key:'j',code:'KeyJ',ctrlKey:true,preventDefault(){},stopPropagation(){},currentTarget:{blur(){}},...values});
    props(key()).onKeyDown(input({}));await tick();
    assert.equal(props(key()).value,'Ctrl+J');
    props(key()).onKeyDown(input({key:'k',code:'KeyK',ctrlKey:false,altKey:true}));await tick();
    assert.ok(byClass('widget-settings-error').textContent.includes('已被占用'));
    assert.equal(props(key()).value,'Ctrl+J');
    assert.ok(byClass('desktop-switch'));
    await click('清除');assert.equal(props(key()).value,'');
    console.log('PASS settings record, conflict fallback, clear and native switch markup');
    process.exit(0);
  }
  assert.ok(root.textContent.includes('我的日程'));
  await change(find(n=>n.attrs?.['aria-label']==='快速记录'),'拍摄测试');await submit('daily-quick');
  assert.ok(byClass('daily-info').textContent.includes('拍摄测试'));
  await click('安排时间');
  const times=walk(doc.body).filter(n=>n.tagName==='INPUT'&&(props(n)?.type==='time'));
  await change(times[0],'09:00');await change(times[1],'10:30');await submit('daily-form');
  assert.ok(root.textContent.includes('1 小时 30 分'));
  console.log('PASS render, quick input, editor and time');
  await change(byClass('daily-state'),'active');
  await change(find(n=>n.attrs?.['aria-label']==='优先级 · 拍摄测试'),'high');
  await click('拍摄测试');await change(find(n=>n.attrs?.['aria-label']==='事项类型'),'调色');await submit('daily-form');
  assert.equal(props(byClass('daily-state')).value,'active');
  assert.equal(byClass('daily-kind').textContent,'调色');
  assert.ok(byClass('daily-priority').attrs.class.includes('high'));
  await change(byClass('daily-state'),'open');
  console.log('PASS row state priority and custom kind');
  await click('＋ 新建事项');
  const fields=walk(byClass('daily-form')).filter(n=>n.tagName==='INPUT');
  await change(fields[0],'临时会议');await change(fields[2],'10:00');await change(fields[3],'11:00');
  let asked=false;
  assert.ok(byClass('daily-warning').textContent.includes('重叠 30 分钟'));ctx.confirm=()=>{asked=true;return true};
  await click('取消');assert.ok(asked);assert.ok(!root.textContent.includes('临时会议'));ctx.confirm=()=>true;
  console.log('PASS conflict cancellation');
  await click('收尾与顺延 ›');await change(find(n=>n.attrs?.['aria-label']==='处理方式'),'date');await click('确认处理 1 项');
  assert.ok(!root.textContent.includes('拍摄测试'));await click('撤销');
  assert.ok(root.textContent.includes('拍摄测试'));
  console.log('PASS move and undo');
  const tabs=byClass('daily-tabs'),originalButtons=[button('我的日程'),button('项目任务')];
  const checkTabs=active=>{
    assert.equal(byClass('daily-tabs'),tabs);
    for(const b of originalButtons){
      assert.equal(button(b.textContent),b);
      assert.equal(props(b)['aria-pressed'],b.textContent===active);
    }
  };
  props(find(n=>n.attrs?.['aria-label']==='后一天')).onClick({});await tick();
  button('回到今天');checkTabs('我的日程');
  for(let i=0;i<4;i++){
    await click('项目任务');byClass('today-page');checkTabs('项目任务');
    await click('我的日程');checkTabs('我的日程');button('回到今天');
  }
  await click('回到今天');byClass('daily-row');checkTabs('我的日程');
  console.log('PASS stable controls and selected date across four round trips');
  await click('日历');byClass('daily-count');await click('日');byClass('daily-agenda');
  await click('09:00 – 10:30　拍摄测试');await click('取消');await click('周');byClass('daily-agenda');
  const draggable=walk(byClass('daily-agenda')).find(n=>props(n)?.draggable);
  const other=walk(byClass('daily-week')).find(n=>n.tagName==='BUTTON'&&n.textContent.includes('0 项'));
  const transfer={data:{},setData(k,v){this.data[k]=v},getData(k){return this.data[k]}};
  props(draggable).onDragStart({dataTransfer:transfer});
  props(other).onDrop({dataTransfer:transfer,preventDefault(){}});
  await tick();assert.ok(other.textContent.includes('1 项'));await click('撤销日程变更');
  assert.ok(other.textContent.includes('0 项'));
  console.log('PASS calendar drag to another day and undo');
  await click('今日');byClass('daily-row');
  console.log('PASS project task view + month/day/week, reopen persisted items');
  if(ctx.innerWidth<930)await click('展开待处理');
  await click('加入今天');await submit('daily-form');
  props(byClass('daily-project')).onClick();await tick();
  await click('返回');byClass('daily-project');
  console.log('PASS linked project and return');
  await click('打开审阅 ›');byClass('review-workspace');await click('返回');
  byClass('daily-row');console.log('PASS linked review workspace and return');
  await change(find(n=>n.attrs?.['aria-label']==='全局搜索'),'拍摄测试');
  const result=walk(byClass('search-results')).find(n=>n.tagName==='BUTTON'&&n.textContent.includes('拍摄测试'));
  props(result).onClick();await tick();byClass('daily-modal');await click('取消');
  console.log('PASS scoped daily search and open');
  await click('修改意见');assert.ok(root.textContent.includes('未完成'));
  await click('设置');assert.ok(root.textContent.includes('个人日程'));
  console.log('PASS original feedback and settings');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
