import React,{useState,useLayoutEffect,useRef} from 'react';
import {shiftDate,parseDate,weekBounds} from './dates';
import {ScheduleNavigation, Unfinished, WeekBoard, scheduleDays} from './ScheduleViews';
import {Button,Icon} from './ui';
import {blank,rowInfo,states,priorities,setState,byTime,duration,reorder,validDate} from './daily.mjs';
import {TodayView} from './views';
import {useDaily,DailyEditor,Inbox,CloseDay,range} from './Daily.jsx';

export function DailyBoard(props) {
  const plan=useDaily(props.flow);
  const {today,key,items,options,now,put,edit,save,undo}=plan;
  const [tab,switchTab]=useState(()=>sessionStorage.getItem(key+'.tab')||localStorage.getItem(key+'.default')||'daily');
  const [selected,select]=useState(()=>sessionStorage.getItem(key+'.date')||'');
  const day=selected||today;
  const [mode,setMode]=useState(()=>sessionStorage.getItem(key+'.mode')||'day');
  const weekly=tab==='daily'&&mode==='week';
  const [start,end]=weekBounds(day);
  const days=scheduleDays(start,items);
  const currentWeek=start<=today&&today<=end;
  const [weekInbox,setWeekInbox]=useState(false);
  const [showDone,setShowDone]=useState(false);
  const [arrangement,setArrangement]=useState(null);
  const [keepNotice,setKeepNotice]=useState(false);
  const notice=arrangement?.before===undo?arrangement:null;
  React.useEffect(()=>{
    if(!notice||keepNotice)return;
    const timer=setTimeout(()=>setArrangement(null),5000);
    return ()=>clearTimeout(timer);
  },[notice,keepNotice]);
  function undoArrangement(){
    if(undo&&save(undo))setArrangement(null);
  }
  function showArrangement(result){
    setKeepNotice(false);
    setArrangement(result);
  }
  function changeView(value){
    sessionStorage.setItem(key+'.mode',value);
    setMode(value);
    setWeekInbox(false);
    if(main.current)main.current.scrollTop=0;
  }
  const [text,type]=useState(()=>sessionStorage.getItem(key+'.quick')||'');
  const [closing,closeDay]=useState(false);
  const [collapsed,collapse]=useState(()=>window.innerWidth<930);
  const [fold,foldDone]=useState(true);
  const [draftDate,setDraftDate]=useState(()=>sessionStorage.getItem(key+'.quickDate')||'');
  useLayoutEffect(()=>{
    sessionStorage.setItem(key+'.quick',text);
    sessionStorage.setItem(key+'.quickDate',text?draftDate:'');
  },[text,draftDate,key]);
  const [group,showGroup]=useState('');
  const composing=useRef(false);
  const target=text?draftDate||day:day;
  const main=useRef(null);
  const menu=useRef(null);
  const quickDraft=useRef(null);
  useLayoutEffect(()=>{
    function dismiss(e){
      if(menu.current?.open && (e.key==='Escape'||(e.type==='pointerdown'&&!menu.current.contains(e.target)))) menu.current.open=false;
      if(e.key==='Escape'&&!plan.draft&&!closing){
        setWeekInbox(false);
        if(window.innerWidth<900)collapse(true);
      }
    }
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',dismiss);
    return ()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',dismiss)};
  },[plan.draft,closing]);
  useLayoutEffect(()=>{
    if(!plan.draft && quickDraft.current){
      if(items.some(a=>a.id===quickDraft.current)) type('');
      quickDraft.current=null;
    }
  },[plan.draft,items]);
  const file=useRef(null);
  const list=items.filter(a=>a.date===day).sort(byTime);
  const incomplete=list.filter(a=>a.state!=='done');
  const done=list.length-incomplete.length;
  const mins=duration(list);
  const time=now.toTimeString().slice(0,5);
  const visible=incomplete;
  const untimed=visible.filter(a=>!a.start);
  const scrollKey=key+(weekly?'.weekScroll':'.scroll');
  function choose(value) {
    if(!validDate(value))return;
    sessionStorage.setItem(key+'.date',value===today?'':value);
    sessionStorage.removeItem(scrollKey);select(value===today?'':value);
    if(main.current)main.current.scrollTop=0;
  }
  useLayoutEffect(()=>{
    const el=main.current;
    if(el)el.scrollTop=Number(sessionStorage.getItem(scrollKey)||0);
  },[tab,day,scrollKey]);
  function locate(a){
    changeView('day');
    switchTab('daily');sessionStorage.setItem(key+'.tab','daily');
    if(a.date)choose(a.date);
    else {collapse(false);showGroup(a.state==='waiting'?'等待中':'未定日期')}
    if(a.state==='done')foldDone(false);
    edit(a);
  }
  useLayoutEffect(()=>{
    const hit=props.hit;
    if(!hit||hit.space!==key)return;
    const a=items.find(a=>a.id===hit.id);
    if(a)locate(a);
    props.clearHit();
  },[props.hit]);
  function remember(a){
    sessionStorage.setItem(key+'.focus',a.id);
  }
  useLayoutEffect(()=>{
    const id=sessionStorage.getItem(key+'.focus');
    if(id&&tab==='daily'){
      const el=Array.from(main.current?.querySelectorAll('[data-focus]')||[]).find(n=>n.dataset.focus===id);
      el?.focus({preventScroll:true});sessionStorage.removeItem(key+'.focus');
    }
  },[tab,key]);
  function order(a,id){if(id && id!==a.id)save(reorder(items,a.id,id))}
  function row(a) {
    const {label:title,task,version,missing,priority,kind,icon,source,alert:warning,opinions}=rowInfo(a,options,today);
    const current=a.date===today && a.start && time>=a.start && time<a.end && ['open','active'].includes(a.state);
    const idx=untimed.indexOf(a);
    const review=task?.video&&version;
    const jump=()=>{remember(a);review?props.onReview(a.projectId,a.taskId,version.id):props.onOpenTask(a.projectId,a.taskId)};
    const action=task&&!missing?jump:()=>edit(a);
    const actionText=task&&!missing?(review?'打开审阅 ›':'打开任务 ›'):a.start?'编辑':'安排时间';
    const project=()=>{remember(a);props.onProject(a.projectId)};
    const priorityLabel=priority==='normal'?'普通':priority==='high'?'↑ 高':'↓ 低';
    return <article key={a.id} className={'daily-row '+(current?'current ':'')+a.state+(notice?.ids.has(a.id)?' arrangement-arrived':'')}
      draggable={!a.start&&a.state!=='done'} onDragStart={e=>e.dataTransfer.setData('application/x-cf-day',a.id)}
      onDragOver={e=>{if(!a.start)e.preventDefault()}}
      onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('application/x-cf-day');if(id)save(reorder(items,id,a.id))}}>
      {a.start?<button className="daily-time" onClick={()=>edit(a)}>{range(a)}</button>:a.state==='done'?<time>时间待定</time>:<div className="daily-order">
        <button aria-label="上移" disabled={!idx} onClick={()=>order(a,untimed[idx-1]?.id)}>↑</button>
        <button aria-label="下移" disabled={idx===untimed.length-1} onClick={()=>order(a,untimed[idx+1]?.id)}>↓</button></div>}
      <input type="checkbox" aria-label={'完成 '+title} checked={a.state==='done'} onChange={()=>put(setState(a,a.state==='done'?'open':'done'))}/>
      <div className="daily-copy">
        <div className="daily-topline">
          <button className="daily-info" title={title} data-focus={a.id} onClick={()=>edit(a)}><b>{title}</b></button>
          <label className={'daily-priority '+priority} title={'优先级：'+priorities[priority]}>
            {priorityLabel}
            <select aria-label={'优先级 · '+title} value={priority} onChange={e=>put({...a,priority:e.target.value})}>
              {Object.entries(priorities).map(([id,name])=><option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
        <div className="daily-meta" title={[kind,source,warning].filter(Boolean).join(' · ')}>
          <Icon name={icon} size={13}/><span className="daily-kind">{kind}</span>
          {source&&(task?<button className="daily-project" title={source} onClick={project}>{source}</button>:<span>{source}</span>)}
          {warning&&(opinions?<button className="daily-opinions" onClick={jump}>{warning}</button>:<span className="daily-danger">{warning}</span>)}
        </div>
      </div>
      <select className={'daily-state '+a.state} value={a.state} aria-label={'状态 · '+title}
        onChange={e=>put(setState(a,e.target.value))}>
        {Object.entries(states).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
      <button className="daily-primary-action" onClick={action}>{actionText}</button>
      <details className="daily-more"><summary aria-label="事项操作">⋯</summary><div onClick={e=>e.currentTarget.parentElement.open=false}>
        <button className="daily-compact-action" onClick={action}>{task&&!missing?(review?'进入审阅':'查看任务'):a.start?'修改时间':'设置时段'}</button>
        <button onClick={()=>edit(a)}>编辑 / 改期</button>
        {a.state!=='done'&&<><button onClick={()=>edit({...a,state:'waiting'})}>等待跟进</button>
          <button onClick={()=>plan.move(new Set([a.id]),'')}>退回未定日期</button></>}
        <button className="daily-danger" onClick={()=>{if(confirm('删除这条个人事项？'))save(items.filter(i=>i.id!==a.id))}}>删除</button>
      </div></details>
    </article>
  }
  return <div className="daily-shell" data-tab={tab}>
    <div className="daily-head">
      <div className="daily-context"><h1>今日</h1>
      {tab==='projects'&&<div className="daily-date">
        <button aria-label="前一天" onClick={()=>choose(shiftDate(day,'day',-1))}>‹</button>
        <input aria-label="工作日" type="date" value={day} onChange={e=>choose(e.target.value)}/>
        <span>{parseDate(day).toLocaleDateString('zh-CN',{weekday:'short'})}</span>
        <button aria-label="后一天" onClick={()=>choose(shiftDate(day,'day',1))}>›</button>
        {day!==today&&<button onClick={()=>choose(today)}>回到今天</button>}</div>}
      </div>
      <div className="segmented daily-tabs" role="group" aria-label="今日视图">{[['daily','我的日程'],['projects','项目任务']].map(([id,label])=>
        <button key={id} aria-pressed={tab===id} className={tab===id?'active':''} onClick={()=>{switchTab(id);sessionStorage.setItem(key+'.tab',id)}}>{label}</button>)}</div>
      <div className="daily-actions">
      <details className="daily-menu" ref={menu} onClick={e=>{if(e.target.closest("button"))menu.current.open=false}}><summary>更多</summary><div className="daily-menu-panel">
        <button onClick={()=>{localStorage.setItem(key+'.default',tab);alert('已设置默认页签')}}>设为默认页签</button>
        <button disabled={!!plan.error} onClick={plan.backup}>备份个人日程</button>
        <button disabled={!!plan.error} onClick={()=>file.current.click()}>恢复个人日程</button>
        <input hidden type="file" ref={file} accept=".json" onChange={e=>{plan.restore(e.target.files[0]);e.target.value=''}}/></div></details>
      <button className="daily-primary" onClick={()=>tab==='daily'?edit(blank(day)):props.onNewTask(day)}>{tab==='daily'?'＋ 新建事项':'＋ 新建任务'}</button>
      </div>
    </div>
    {tab==='projects'?<TodayView {...props} plan={plan} day={day} locate={locate}/>:plan.error?<p role="alert">{plan.error}，未覆盖本地数据。</p>:
      <main className="daily-body" ref={main} onScroll={e=>sessionStorage.setItem(scrollKey,e.currentTarget.scrollTop)}>
        <div className={'daily-grid'+((weekly?!weekInbox:collapsed)?' collapsed':'')+(weekly?' weekly':'')}>
          <section>
          <ScheduleNavigation day={day} today={today} days={days} weekly={weekly} choose={choose} changeView={changeView} onMonth={props.onMonth}/>
          {notice&&<div className="arrangement-notice"
            onPointerEnter={()=>setKeepNotice(true)} onPointerLeave={e=>setKeepNotice(e.currentTarget.contains(document.activeElement))}
            onFocus={()=>setKeepNotice(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setKeepNotice(e.currentTarget.matches(':hover'))}}>
            <span role="status">已安排 {notice.ids.size} 项到 {notice.date===today?'今天':notice.date}</span>
            {(weekly?notice.date<start||notice.date>end:notice.date!==day)&&<Button onClick={()=>choose(notice.date)}>查看该日</Button>}
            <Button onClick={undoArrangement}>撤销改期</Button>
          </div>}
          {weekly?<><div className="week-actions">
            <button aria-pressed={showDone} onClick={()=>setShowDone(!showDone)}>{showDone?'隐藏已完成':'显示已完成'}</button>
            {undo&&<button onClick={()=>save(undo)}>撤销</button>}
            <button aria-expanded={weekInbox} onClick={()=>setWeekInbox(!weekInbox)}>{weekInbox?'折叠待处理':'展开待处理'}</button>
          </div>
          {currentWeek&&<Unfinished key={'week-'+start} plan={plan} cutoff={start} weekly onScheduled={showArrangement}/>}
          <WeekBoard plan={plan} days={days} showDone={showDone} highlight={notice?.ids} chooseDay={date=>{choose(date);changeView('day')}}/>
          </>:<>
          <form className="daily-quick" onSubmit={e=>{e.preventDefault();if(!composing.current&&text.trim()&&(target===day||confirm('保存到原工作日 '+target+'？'))&&put({...blank(target),title:text.trim()}))type('')}}>
          <input aria-label="快速记录" value={text} placeholder={'＋  记一件事，回车加入'+(target===today?'今天':target)+'…'} onCompositionStart={()=>composing.current=true} onCompositionEnd={()=>composing.current=false} onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault()}} onChange={e=>{if(!text)setDraftDate(day);type(e.target.value)}}/>
          <button type="button" onClick={()=>{const a={...blank(target),title:text.trim()};quickDraft.current=a.id;edit(a)}}>{target===today?'今天':target}　·　设时间 / 关联项目</button>
        </form>
        {day===today&&<Unfinished key={today} plan={plan} cutoff={today} onScheduled={showArrangement}/>}
        <header><h2>{day===today?'今日安排':'当日安排'}</h2>
            <span>已完成 {done} / {list.length}　·　已排 {Math.floor(mins/60)} 小时 {mins%60} 分</span>
            {undo&&<button onClick={()=>save(undo)}>撤销</button>}
            <button disabled={!incomplete.length} onClick={()=>closeDay(true)}>收尾与顺延 ›</button>
            <button aria-expanded={!collapsed} onClick={()=>collapse(!collapsed)}>{collapsed?'展开待处理':'折叠待处理'}</button></header>
            {visible.filter(a=>a.start).map(row)}
            {!!untimed.length&&<h3>时间待定 · {untimed.length}</h3>}{untimed.map(row)}
            {!!done&&<><button className="daily-done" aria-expanded={!fold} onClick={()=>foldDone(!fold)}>{fold?'›':'⌄'}　已完成 · {done}</button>{!fold&&list.filter(a=>a.state==='done').map(row)}</>}
            {!incomplete.length&&<div className="daily-empty"><h2>{list.length?'当日事项已完成':'当天还没有安排'}</h2>
              <button onClick={()=>edit(blank(day))}>从项目挑选或新建事项</button></div>}
          </>}
          </section>
          {(weekly?weekInbox:!collapsed)&&<aside className="daily-inbox"><button className="daily-hide" onClick={()=>weekly?setWeekInbox(false):collapse(true)}>关闭待处理</button><Inbox key={group} initial={group} onOpenTask={props.onOpenTask} plan={plan} day={day} locate={locate}/></aside>}
        </div>
      </main>}
    {closing&&<CloseDay plan={plan} rows={incomplete} day={day} close={()=>closeDay(false)}/>}
    <DailyEditor plan={plan}/>
  </div>
}
