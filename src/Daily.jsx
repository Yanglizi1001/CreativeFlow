import React,{useState,useEffect,useMemo} from 'react';
import {Modal} from './ui';
import {can} from './collaboration/permissions';
import {dateKey,shiftDate} from './dates';
import {states,priorities,kindIcons,blank,decode,encode,persist,scopeKey,sources,resolve,sameTask,setState,clashes,freeSlot,finishDay,inboxGroups,reschedule,reminderId,readRemovedReminders,changeRemovedReminder} from './daily.mjs';

const next=(day,n=1)=>shiftDate(day,'day',n);
const range=a=>a.start?a.start+' – '+a.end:'时间待定';
export function read(key) {
  try {
    if(!key) throw Error('空间身份尚未就绪');
    const raw=localStorage.getItem(key);
    return {raw,items:raw===null?[]:decode(raw,key)};
  } catch(error){return {items:[],error:error.message};}
}

export function useDaily(flow) {
  // Parent is keyed by space and member. Avoid saving from an effect on mount.
  const key=scopeKey(flow.space);
  const [data,setData]=useState(()=>read(key));
  const [draft,setDraft]=useState(null);
  const [original,setOriginal]=useState(null);
  function edit(a){setDraft(a);setOriginal(a)}
  const dirty=JSON.stringify(original)!==JSON.stringify(draft);
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),30000);
    const sync=e=>{if(e.key===key&&!draft)setData(read(key));};
    window.addEventListener('storage',sync);
    return ()=>{clearInterval(timer);window.removeEventListener('storage',sync)};
  },[key,draft]);
  const options=useMemo(()=>sources(flow,can),[flow.db.projects,flow.space]);
  const {items}=data;
  function save(rows,check=new Set(),accepted=false) {
    if(data.error){alert(data.error);return false}
    try {
      const issues=rows.filter(a=>check.has(a.id)).flatMap(a=>clashes(a,rows).map(({item,length})=>
        resolve(a,options).title+' 与 '+resolve(item,options).title+' 重叠 '+length+' 分钟'));
      if(!accepted&&issues.length&&!confirm(issues.join('\n')+'\n保留重叠并继续？'))return false;
      const late=rows.find(a=>{const due=resolve(a,options).task?.due;return check.has(a.id)&&due&&a.date>due});
      if(late&&!confirm('「'+resolve(late,options).title+'」晚于项目截止日期，仍要安排吗？'))return false;
      const raw=persist(localStorage,key,data.raw,rows);
      setData({items:rows,raw,undo:items});
      return true;
    }catch(error){alert('未保存：'+error.message);return false}
  }
  function put(a,accepted=false) {
    const old=items.find(i=>i.id===a.id);
    const changed=!old||['date','start','end','taskId','projectId'].some(k=>a[k]!==old[k]);
    return save(old?items.map(i=>i===old?a:i):[...items,a],new Set(changed?[a.id]:[]),accepted);
  }
  function move(ids,date){return save(reschedule(items,ids,date),ids)}
  function remove(a){return confirm('删除这条个人事项？')&&save(items.filter(i=>i.id!==a.id));}
  async function backup(){
    if(window.creativeFlowWindow?.exportBackup){
      try {await window.creativeFlowWindow.exportBackup(encode(items,key),'daily')} catch(error){alert('备份失败：'+error.message)}
      return;
    }
    const link=document.createElement('a');
    link.download='CreativeFlow-daily-'+dateKey()+'.json';
    link.href=URL.createObjectURL(new Blob([encode(items,key)],{type:'application/json'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  async function restore(file){
    if(!file)return;
    try{
      const rows=decode(await file.text(),key);
      if(confirm((flow.space?.name||'本机个人空间')+' · 现有 '+items.length+' 项。用备份中的 '+rows.length+' 项替换当前个人日程？不影响项目。'))save(rows);
    }catch(error){alert('恢复失败：'+error.message)}
  }
  return {key,...data,options,now,today:dateKey(now),save,edit,draft,setDraft,dirty,put,move,remove,backup,restore};
}

export function DailyEditor({plan}) {
  const {draft:a,edit,options,items,put,remove}=plan;
  if(!a)return null;
  const existing=items.some(i=>i.id===a.id);
  const {task,missing}=resolve(a,options);
  const change=patch=>plan.setDraft({...a,...patch});
  const collisions=clashes(a,items),slot=collisions.length?freeSlot(a,items):null;
  const field=(name,type='text')=><input type={type} value={a[name]} onChange={e=>change({[name]:e.target.value})}/>;
  const close=()=>{if(!plan.dirty||confirm('放弃未保存的修改？'))edit(null)};
  function submit(e) {
    e.preventDefault();
    if(put({...a,title:a.title.trim(),kind:a.kind?.trim()||'日常',follow:a.state==='waiting'?a.follow:''},collisions.length>0))edit(null);
  }
  return <Modal title={existing?'编辑事项':'新建事项'} onClose={close} className="daily-modal">
    <form className="daily-form" onSubmit={submit}>
      <label>事项名称<input placeholder={task?.label||'输入工作内容'} value={a.title} onChange={e=>change({title:e.target.value})}/></label>
      <div><label>工作日期<input type="date" value={a.date} onChange={e=>change(e.target.value?{date:e.target.value}:{date:'',start:'',end:''})}/></label>
        <label>开始{field('start','time')}</label><label>结束{field('end','time')}</label></div>
      <div><button type="button" onClick={()=>change({start:'',end:''})}>清除时段</button>
        <button type="button" onClick={()=>change({date:'',start:'',end:''})}>移至未定日期</button></div>
      {collisions.length>0&&<section className="daily-warning" role="alert">
        {collisions.map(({item,length})=><div key={item.id}>与「{resolve(item,options).title}」重叠 {length} 分钟</div>)}
        {slot?<button type="button" onClick={()=>change(slot)}>改到 {range(slot)}</button>:<small>当天没有足够的连续空档，请改日或清除时段。</small>}
        <button type="button" onClick={()=>change({start:'',end:''})}>暂不排时</button></section>}
      <label>关联项目任务<select value={task?options.indexOf(task):a.taskId?'missing':''} onChange={e=>{
        const t=options[e.target.value];change({projectId:t?.projectId||'',taskId:t?.taskId||'',versionId:''})
      }}><option value="">无关联</option>{a.taskId&&!task&&<option value="missing" disabled>来源不可用</option>}
        {options.map((t,i)=><option value={i} key={i}>{t.label}{t.due?' · '+t.due:''}</option>)}</select></label>
      {task&&<label>版本<select value={a.versionId} onChange={e=>change({versionId:e.target.value})}>
        <option value="">跟随最新可见版本</option>{missing&&<option disabled value={a.versionId}>原版本不可用</option>}
        {task.versions.map(v=><option key={v.id} value={v.id}>{v.name} · {v.count} 条待处理</option>)}</select></label>}
      {missing&&<small>关联已失效，可重新选择，或填写名称后解除关联。</small>}
      <div><label>状态<select value={a.state} onChange={e=>change({state:e.target.value})}>
        {Object.entries(states).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        {a.state==='waiting'&&<label>跟进日期{field('follow','date')}</label>}</div>
      <div className="daily-attributes">
        <label>优先级<select aria-label="设置优先级" value={a.priority||'normal'} onChange={e=>change({priority:e.target.value})}>
          {Object.entries(priorities).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label>事项类型<input aria-label="事项类型" placeholder="日常 · 选择或输入" maxLength={20} list="daily-kinds" value={a.kind??''} onChange={e=>change({kind:e.target.value})}/></label>
        <datalist id="daily-kinds">{[...new Set([...Object.keys(kindIcons),...items.map(i=>i.kind).filter(Boolean)])].map(k=><option key={k} value={k}/>)}</datalist>
      </div>
      <label>备注<textarea rows="3" value={a.notes} onChange={e=>change({notes:e.target.value})}/></label>
      <div>{existing&&<button type="button" className="daily-danger" onClick={()=>{if(remove(a))edit(null)}}>删除事项</button>}
        <button type="button" onClick={close}>取消</button><button className="daily-primary">{collisions.length?"保留重叠并保存":"保存事项"}</button></div>
    </form>
  </Modal>
}

function CloseDay({plan,rows,day,close}){
  const [decisions,set]=useState(new Map());
  const [revision]=useState(plan.raw);
  const [batch,select]=useState(new Set());
  const defaults={mode:'keep',date:next(day),follow:next(day),release:false};
  const get=id=>decisions.get(id)||defaults;
  function update(ids,patch){
    const copy=new Map(decisions);
    for(const id of ids)copy.set(id,{...get(id),...patch});
    set(copy);
  }
  const changed=new Set(rows.filter(a=>get(a.id).mode!=='keep').map(a=>a.id));
  const invalid=[...changed].some(id=>get(id).mode==='date'&&!get(id).date);
  const preview=invalid?plan.items:finishDay(plan.items,decisions);
  const summary=[['date','改期'],['clear','退回'],['wait','等待'],['keep','保留']].map(([m,label])=>label+' '+rows.filter(a=>get(a.id).mode===m).length).join(' · ');
  const cancel=()=>{if(!changed.size||confirm('放弃本次收尾安排？'))close()};
  return <Modal className="daily-close" title="收尾与顺延" onClose={cancel}>
    <div className="daily-form"><div>
      <button onClick={()=>select(batch.size===rows.length?new Set():new Set(rows.map(a=>a.id)))}>全选 / 取消</button>
      <select aria-label="批量设置" value="" disabled={!batch.size} onChange={e=>update(batch,{...defaults,mode:e.target.value})}>
        <option disabled value="">批量设置 {batch.size} 项</option><option value="date">顺延一天</option><option value="clear">退回未定日期</option><option value="wait">等待回复</option><option value="keep">保留原日</option>
      </select></div>
      {rows.map(a=>{
        const d=get(a.id),change=patch=>update([a.id],patch);
        const proposed=preview.find(b=>b.id===a.id);
        return <section key={a.id} className="close-row">
          <label className="daily-choice"><input type="checkbox" checked={batch.has(a.id)} onChange={()=>{const b=new Set(batch);if(!b.delete(a.id))b.add(a.id);select(b)}}/>{resolve(a,plan.options).title} · {range(a)}</label>
          <select aria-label="处理方式" value={d.mode} onChange={e=>change({...defaults,mode:e.target.value})}>
            <option value="keep">保留原日</option><option value="date">顺延 / 指定日期</option><option value="clear">退回未定日期</option><option value="wait">等待跟进</option>
          </select>
          {['date','wait'].includes(d.mode)&&<><input aria-label={d.mode==='wait'?'跟进日期':'目标日期'} type="date" value={d.mode==='wait'?d.follow:d.date} onChange={e=>change({[d.mode==='wait'?'follow':'date']:e.target.value})}/>
            {a.start&&<label className="daily-choice"><input type="checkbox" checked={d.release} onChange={()=>change({release:!d.release})}/>释放时段</label>}</>}
          {!invalid&&changed.has(a.id)&&clashes(proposed,preview).map(x=><small className="daily-danger" key={x.item.id}>与 {resolve(x.item,plan.options).title} 重叠 {x.length} 分钟</small>)}
        </section>
      })}
      <small>{summary}。只调整个人日程，提交后可整批撤销。</small>
      <div><button onClick={cancel}>取消</button><button className="daily-primary" disabled={invalid||!changed.size} onClick={()=>{if(revision!==plan.raw){alert('其他窗口已更新日程，请重新打开收尾面板');return}if(plan.save(preview,changed))close()}}>确认处理 {changed.size} 项</button></div>
    </div>
  </Modal>
}

function InboxActions({title,children}){
  return <details className="daily-more inbox-more" name="daily-inbox-actions"
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}
    onKeyDown={e=>{
      if(e.key!=='Escape'||!e.currentTarget.open)return;
      e.stopPropagation();
      e.currentTarget.open=false;
      e.currentTarget.querySelector('summary').focus();
    }}>
    <summary aria-label={'待处理操作 · '+title}>⋯</summary>
    <div onClick={e=>{e.currentTarget.parentElement.open=false}}>{children}</div>
  </details>;
}

function loadRemovedReminders(key){
  try{return readRemovedReminders(localStorage,key)}
  catch{return new Set()}
}

function Inbox({plan,day,locate,onOpenTask,initial}){
  const {options,items,today,edit}=plan;
  const removedKey=plan.key&&plan.key+'.removed-reminders.v1';
  const [removed,setRemoved]=useState(()=>loadRemovedReminders(removedKey));
  const [notice,setNotice]=useState(null);
  const [all,expand]=useState(Boolean(initial));
  const [filter,setFilter]=useState(initial||'');
  const [date,setDate]=useState('');
  useEffect(()=>{
    function sync(event){
      if(event.key===removedKey||event.key===null)setRemoved(loadRemovedReminders(removedKey));
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[removedKey]);
  const groups=inboxGroups(items,options,today,next(today),removed);
  const hidden=['未定日期','等待中'];
  const total=Object.entries(groups).reduce((n,[k,v])=>hidden.includes(k)?n:n+v.length,0);
  const shownGroups=all?{...groups,'已移出':options.filter(t=>removed.has(reminderId(t)))}:groups;
  function changeReminder(t,remove){
    try{
      setRemoved(changeRemovedReminder(localStorage,removedKey,t,remove));
      setNotice(remove?{task:t,text:'已移出待处理'}:{text:'已恢复提醒'});
    }catch(error){alert('未保存：'+error.message)}
  }
  function undoNotice(){
    if(notice.task)changeReminder(notice.task,false);
    else if(plan.save(notice.before))setNotice(null);
  }
  function changePersonal(a,remove){
    if(remove?plan.remove(a):plan.put(setState(a,'done')))
      setNotice({before:items,text:remove?'已删除事项':'已标为完成'});
  }
  function project(t){
    const linked=items.filter(a=>sameTask(a,t));
    const active=linked.find(a=>a.state!=='done')||linked.at(-1);
    const openTask=()=>onOpenTask(t.projectId,t.taskId);
    return <article key={reminderId(t)}>
      <small className={t.due<=today?'daily-danger':''}>{t.due} 截止 · 全部可见版本共 {t.versions.reduce((s,v)=>s+v.count,0)} 条未处理</small>
      <button className="daily-name" onClick={openTask}>{t.label}</button>
      <div className="inbox-actions">
        {active&&<button onClick={()=>locate(active)}>{active.state==='done'?'日程已完成，交付未完':'查看安排 · '+(active.date||'日期待定')}</button>}
        <button onClick={()=>edit({...blank(day),taskId:t.taskId,projectId:t.projectId})}>{active?'再安排一次':day===today?'加入今天':'加入 '+day}</button>
        <InboxActions title={t.label}><button onClick={openTask}>查看项目任务</button>
          <button onClick={()=>changeReminder(t,true)}>移出待处理</button></InboxActions>
      </div>
    </article>
  }
  function personal(a){
    const wait=a.state==='waiting';
    const {title}=resolve(a,options);
    return <article key={a.id}><small>{wait?(a.follow?a.follow+' 跟进':'等待回复'):a.date||'未定日期'}</small>
      <button className="daily-name" onClick={()=>edit(a)}>{title}</button>
      <div className="inbox-actions">
        <button onClick={()=>plan.move(new Set([a.id]),day)}>{wait?'恢复处理':day===today?'加入今天':'加入 '+day}</button>
        <button onClick={()=>edit(a)}>{wait?'延后跟进':'选择日期'}</button>
        {wait&&<button onClick={()=>changePersonal(a,false)}>完成</button>}
        <InboxActions title={title}><button onClick={()=>edit(a)}>编辑 / 改期</button>
          <button onClick={()=>changePersonal(a,false)}>标为完成</button>
          <button className="daily-danger" onClick={()=>changePersonal(a,true)}>删除事项</button></InboxActions>
      </div>
    </article>
  }
  function removedProject(t){
    return <article key={reminderId(t)}><small>{t.due?t.due+' 截止':'日期待定'}</small>
      <button className="daily-name" onClick={()=>onOpenTask(t.projectId,t.taskId)}>{t.label}</button>
      <button onClick={()=>changeReminder(t,false)}>恢复提醒</button></article>
  }
  const sections=Object.entries(shownGroups).filter(([k])=>all?(filter?filter===k:k!=='已移出'):!hidden.includes(k))
    .map(([k,v])=>[k,v.filter(a=>!date||(a.follow||a.date||a.due)===date)]).filter(([,v])=>v.length);
  return <><header><h2>待处理 · {total}</h2><button onClick={()=>{expand(!all);setFilter('');setDate('')}}>{all?'收起':'查看全部'}</button></header>
    {notice&&<div className="inbox-notice"><span role="status">{notice.text}</span>
      {(notice.task||(notice.before&&notice.before===plan.undo))&&<button onClick={undoNotice}>撤销</button>}</div>}
    {all&&<div className="inbox-filter"><select aria-label="筛选待处理" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">所有分组</option>{Object.keys(shownGroups).map(g=><option key={g}>{g}</option>)}</select>
      <input aria-label="筛选日期" type="date" value={date} onChange={e=>setDate(e.target.value)}/><button onClick={()=>{setDate('');setFilter('')}}>重置</button></div>}
    {!sections.length&&<small>暂无匹配事项</small>}
    {sections.map(([g,list])=><section key={g}><h3>{g}　{list.length}</h3>
      {list.slice(0,all?undefined:3).map(a=>g==='已移出'?removedProject(a):a.versions?project(a):personal(a))}</section>)}
    {!all&&hidden.map(g=><button key={g} onClick={()=>{expand(true);setFilter(g)}}>{g} {groups[g].length} ›</button>)}
    <button onClick={()=>edit(blank(''))}>＋ 记录未定日期的事项</button></>
}
export function DailyBackup({flow}){
  const plan=useDaily(flow);
  const file=React.useRef(null);
  return <div className="setting-row"><span><strong>个人日程 · {plan.items.length} 项</strong><small>仅当前空间，独立于项目备份</small></span>
    <button className="button" disabled={!!plan.error} onClick={plan.backup}>备份日程</button>
    <button className="button" disabled={!!plan.error} onClick={()=>file.current.click()}>恢复日程</button>
    <input hidden type="file" accept=".json" ref={file} onChange={e=>{plan.restore(e.target.files[0]);e.target.value=''}}/></div>
}
export {Inbox,CloseDay,range};
