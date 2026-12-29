import React, {useState} from 'react';
import {shiftDate} from './dates';
import {blank, byTime, duration, outstandingBefore, rowInfo, setState, states, validDate} from './daily.mjs';
import {Button, Modal} from './ui';

const weekdays = ['周一','周二','周三','周四','周五','周六','周日'];
const dragType = 'application/x-creativeflow-schedule';

export function ScheduleNavigation({day, today, days, weekly, choose, changeView, onMonth}) {
  const inCurrentWeek=days.some(({date})=>date===today);
  return <nav className="schedule-nav" aria-label="日程日期与视图">
    <div className="schedule-toolbar">
    <div className="daily-date">
      <button aria-label="上一周" onClick={()=>choose(shiftDate(day,'week',-1))}>‹</button>
      {weekly?<span>{days[0].date} – {days.at(-1).date.slice(days[0].date.slice(0,4)===days.at(-1).date.slice(0,4)?5:0)}</span>:
        <input aria-label="工作日" type="date" value={day} onChange={event=>choose(event.target.value)}/>}
      <button aria-label="下一周" onClick={()=>choose(shiftDate(day,'week',1))}>›</button>
      {(weekly?!inCurrentWeek:day!==today)&&<button onClick={()=>choose(today)}>{weekly?'回到本周':'回到今天'}</button>}
    </div>
    <div className="schedule-switch">
      <button aria-pressed={!weekly} onClick={()=>changeView('day')}>日</button>
      <button aria-pressed={weekly} onClick={()=>changeView('week')}>周</button>
      <button onClick={()=>onMonth(day)}>月历</button>
    </div>
    </div>
    {!weekly && <div className="schedule-strip">
      {days.map(({date, count},index)=><button key={date}
        aria-label={date+'，未完成 '+count+' 项'} aria-pressed={day===date}
        aria-current={today===date?'date':undefined} onClick={()=>choose(date)}>
        {weekdays[index]} <b>{Number(date.slice(-2))}</b>{count>0 && <em>{count}</em>}
      </button>)}
    </div>}
  </nav>;
}

export function Unfinished({plan, cutoff, weekly, onScheduled}) {
  const {items, options, today, edit, save, put} = plan;
  const rows = outstandingBefore(items, cutoff);
  const [all, showAll] = useState(false);
  const [expanded, expand] = useState(!weekly);
  const [batch, setBatch] = useState(false);
  const [selection, select] = useState(new Set());
  const [target, setTarget] = useState(today);
  const [confirming, setConfirming] = useState(false);
  if(!rows.length)return null;
  const selected = rows.filter(item=>selection.has(item.id));
  function endBatch(){
    setConfirming(false);
    setBatch(false);
    select(new Set());
  }
  function schedule(group,date){
    const ids = new Set(group.map(item=>item.id));
    if(!ids.size || !validDate(date))return;
    const rescheduled=items.map(item=>ids.has(item.id)?{...item,date}:item);
    if(save(rescheduled,ids)){
      endBatch();
      onScheduled({ids,date,before:items});
    }
  }
  function toggle(id){
    const next = new Set(selection);
    if(next.has(id))next.delete(id);
    else next.add(id);
    select(next);
  }
  return <section className="carry-list" aria-label="此前未完成">
    <div className="carry-heading">
      <button aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        {expanded?'⌄':'›'}　此前未完成 · {rows.length}
      </button>
      {!batch && <button onClick={()=>{expand(true);setBatch(true);setTarget(today)}}>批量安排</button>}
    </div>
    {expanded && <>
      {batch && <div className="carry-tools">
        <strong role="status">已选 {selected.length} 项</strong>
        <button onClick={()=>select(new Set(selected.length===rows.length?[]:rows.map(item=>item.id)))}>
          {selected.length===rows.length?'取消全选':'全选 '+rows.length+' 项'}
        </button>
        <button onClick={endBatch}>取消选择</button>
        <Button variant="primary" disabled={!selected.length} onClick={()=>setConfirming(true)}>安排日期</Button>
      </div>}
      {rows.slice(0,all?undefined:5).map(item=>{
        const {label,source} = rowInfo(item,options,today);
        return <article key={item.id} className={batch&&selection.has(item.id)?'carry-selected':''} draggable={weekly&&!batch}
          onDragStart={event=>event.dataTransfer.setData(dragType,item.id)}>
          <input type="checkbox" checked={batch&&selection.has(item.id)} aria-label={(batch?'选择 ':'完成 ')+label}
            onChange={()=>batch?toggle(item.id):put(setState(item,'done'))}/>
          <button className="carry-title" onClick={()=>batch?toggle(item.id):edit(item)}>{label}
            {source && <small>{source}</small>}
          </button>
          {item.state==='active' && <span>进行中</span>}
          <time dateTime={item.date} title={item.date}>{item.date===shiftDate(today,'day',-1)?'昨天':item.date}</time>
          {!batch && <>
            <button onClick={()=>schedule([item],today)}>移至今天</button>
            <details className="daily-more" name="carry-actions">
              <summary aria-label={'此前事项操作 · '+label}>⋯</summary>
              <div onClick={event=>event.currentTarget.parentElement.open=false}>
                <button onClick={()=>edit(item)}>编辑 / 改期</button>
                <button onClick={()=>edit({...item,state:'waiting'})}>等待跟进</button>
                <button className="daily-danger" onClick={()=>plan.remove(item)}>删除事项</button>
              </div>
            </details>
          </>}
        </article>;
      })}
      {rows.length>5 && <button onClick={()=>showAll(!all)}>{all?'收起列表':'查看全部 '+rows.length+' 项'}</button>}
    </>}
    {confirming&&<Modal title="批量安排日期" onClose={()=>setConfirming(false)} footer={<>
      <Button onClick={()=>setConfirming(false)}>取消</Button>
      <Button variant="primary" disabled={!selected.length||!validDate(target)} onClick={()=>schedule(selected,target)}>安排所选 {selected.length} 项</Button>
    </>}>
      <p>将选中的 {selected.length} 项安排到指定日期，保留原有状态、时段和项目关联。</p>
      <label className="batch-date">工作日期<input type="date" aria-label="批量改期日期" value={target} onChange={event=>setTarget(event.target.value)}/></label>
    </Modal>}
  </section>;
}

export function scheduleDays(start,items){
  const days = Array.from({length:7},(_,index)=>({date:shiftDate(start,'day',index),rows:[],count:0}));
  const dates = new Map(days.map(day=>[day.date,day]));
  for(const item of items){
    const day = dates.get(item.date);
    if(!day)continue;
    day.rows.push(item);
    if(item.state!=='done')day.count++;
  }
  for(const day of days)day.rows.sort(byTime);
  return days;
}

export function WeekBoard({plan, days, chooseDay, showDone, highlight}) {
  const [hover,setHover] = useState('');
  function drop(event,date){
    event.preventDefault();
    setHover('');
    const id = event.dataTransfer.getData(dragType);
    const item = plan.items.find(row=>row.id===id);
    if(item && item.date!==date && item.state!=='done')plan.put({...item,date});
  }
  return <div className="week-scroll"><div className="week-board">
    {days.map(({date,rows,count},index)=>{
      const minutes = duration(rows);
      const current = date===plan.today;
      return <section key={date} aria-label={date+' 日程'} className={'week-column'+(current?' today':'')+(hover===date?' drag-target':'')}
        onDragOver={event=>{
          if(event.dataTransfer.types.includes(dragType)){event.preventDefault();setHover(date)}
        }}
        onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHover('')}}
        onDrop={event=>drop(event,date)} onDragEnd={()=>setHover('')}>
        <button className="week-date" onClick={()=>chooseDay(date)}>
          <b>{current?'今天':weekdays[index]}　{date.slice(5).replace('-','/')}</b>
          <small>{count} 项未完 · {Math.floor(minutes/60)}时{minutes%60}分</small>
        </button>
        {rows.map(item=>{
          const done = item.state==='done';
          if(done&&!showDone)return null;
          const {label,source} = rowInfo(item,plan.options,plan.today);
          return <article key={item.id} className={'week-card '+item.state+(highlight?.has(item.id)?' arrangement-arrived':'')} draggable={!done}
            onDragStart={event=>event.dataTransfer.setData(dragType,item.id)}>
            <input type="checkbox" aria-label={'完成 '+label} checked={done}
              onChange={()=>plan.put(setState(item,done?'open':'done'))}/>
            <button onClick={()=>plan.edit(item)}>
              <b>{label}</b>
              {item.start && <small>{item.start} – {item.end}</small>}
              {source && <small>{source}</small>}
              {item.state!=='open' && <small>{states[item.state]}</small>}
            </button>
          </article>;
        })}
        <button className="week-add" aria-label={date+' 新建事项'} onClick={()=>plan.edit(blank(date))}>＋</button>
      </section>;
    })}
  </div></div>;
}
