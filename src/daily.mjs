// Personal plans contain references only. Project and version titles stay in the source database.
export function scopeKey(space) {
  if (!space) return 'creativeflow.daily.v1.local';
  if (!space.id || !space.memberId) return null;
  return 'creativeflow.daily.v1.' + JSON.stringify([space.id, space.memberId]);
}
const fields = {
  id:'', date:'', title:'', start:'', end:'', notes:'',
  state:'open', follow:'', projectId:'', taskId:'', versionId:''
};
export const blank = date => ({...fields,id:crypto.randomUUID(),date});
export const validDate = s => /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const time = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validate(item) {
  if (!item || Object.keys(fields).some(k=>typeof item[k]!=='string') || !item.id)
    throw Error('日程字段不完整');
  if(item.priority!==undefined&&(typeof item.priority!=="string"||!Object.hasOwn(priorities,item.priority)))throw Error('未知优先级');
  if(item.kind!==undefined&&(typeof item.kind!=='string'||item.kind.length>20))throw Error('类型请限制在 20 字以内');
  if (!item.title.trim() && !item.taskId) throw Error('请填写事项名称');
  if (Boolean(item.projectId)!==Boolean(item.taskId) || (item.versionId && !item.taskId))
    throw Error('关联信息不完整');
  if (!Object.hasOwn(states,item.state)) throw Error('未知状态');
  if ((item.date && !validDate(item.date)) || (item.follow && !validDate(item.follow)))
    throw Error('请检查日期');
  if ((item.start || item.end) && (!item.date || !time(item.start) || !time(item.end) || item.start>=item.end))
    throw Error('请设置日期及同一天内的起止时间，结束须晚于开始');
  return item;
}
export function decode(raw,key) {
  const data=JSON.parse(raw);
  if (!key || data.scope!==key || data.schema!==1 || !Array.isArray(data.items))
    throw Error('备份不属于当前空间或格式不匹配');
  const ids=new Set();
  for (const item of data.items) {
    validate(item);
    if (ids.has(item.id)) throw Error('存在重复事项');
    ids.add(item.id);
  }
  return data.items;
}
export const encode=(items,scope)=>JSON.stringify({schema:1,scope,items});
export function persist(storage,key,previous,next) {
  const raw=encode(next,key);
  decode(raw,key);
  if (storage.getItem(key)!==previous) throw Error('其他窗口已更新日程，请重新载入后操作');
  storage.setItem(key,raw);
  return raw;
}
export const overlaps=(a,b)=>Boolean(a.id!==b.id && a.date===b.date && a.start && b.start &&
  a.start<b.end && b.start<a.end);
export function conflict(items,changed) {
  return items.find(a=>changed.has(a.id) && items.some(b=>overlaps(a,b)));
}
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
export const byTime=(a,b)=>(a.start||'Z').localeCompare(b.start||'Z');
export function duration(items) {
  let total=0,until=0;
  for (const a of items.filter(a=>a.start).sort(byTime)) {
    total+=Math.max(0, minutes(a.end)-Math.max(until,minutes(a.start)));
    until=Math.max(until,minutes(a.end));
  }
  return total;
}
export function reschedule(items,ids,date) {
  return items.map(a=>!ids.has(a.id)||a.state==='done'?a:{
    ...a,date,state:'open',follow:'',start:date?a.start:'',end:date?a.end:''
  });
}
export function reorder(items,id,target) {
  const a=items.find(i=>i.id===id), b=items.find(i=>i.id===target);
  if (!a || !b || a===b || a.date!==b.date || a.start || b.start) return items;
  const result=items.filter(i=>i!==a);
  result.splice(items.indexOf(b),0,a);
  return result;
}
export function bucket(a,today) {
  if (a.state==='done') return '';
  if (a.state==='waiting') return a.follow && a.follow<=today?'到期跟进':'等待中';
  if (!a.date) return '未定日期';
  return a.date<today?'此前未完':'';
}
export function outstandingBefore(items,cutoff) {
  return items.filter(item=>bucket(item,cutoff)==='此前未完')
    .sort((a,b)=>b.date.localeCompare(a.date)||byTime(a,b));
}
export function sources(flow,can) {
  return flow.db.projects.filter(p=>can(flow,p,'view')).flatMap(p=>
    p.tasks.filter(t=>can(flow,t,'view')).map(t=>({
      projectId:p.id,taskId:t.id,projectName:p.name,taskName:t.name,label:p.name+' / '+t.name,due:t.due||p.due||'',
      video:t.type==='视频',finished:['已完成','已交付','已归档','已取消'].includes(t.status) ||
        ['已完成','已交付','已归档','已取消'].includes(p.status),
      mine:!flow.space || Boolean(flow.space.memberId && t.collaboration?.assigneeId===flow.space.memberId),
      versions:t.versions.filter(v=>can(flow,v,'view')).map(v=>({
        id:v.id,name:v.name,count:v.lists.reduce((n,l)=>n+l.items.filter(i=>!i.done).length,0)
      }))
    })));
}
export const sameTask=(a,b)=>a.projectId===b.projectId && a.taskId===b.taskId;
export function resolve(a,options) {
  const task=options.find(t=>sameTask(t,a));
  const version=a.versionId?task?.versions.find(v=>v.id===a.versionId):task?.versions.at(-1);
  const missing=Boolean(a.taskId && (!task || (a.versionId && !version)));
  return {task,version,missing,title:a.title||task?.label||'原关联不可用'};
}
export const reminders=(options,until)=>options.filter(t=>t.mine && !t.finished && t.due && t.due<=until)
  .sort((a,b)=>a.due.localeCompare(b.due));
export const reminderId=t=>JSON.stringify([t.projectId,t.taskId]);
export function readRemovedReminders(storage,key) {
  const list=key?JSON.parse(storage.getItem(key)??'[]'):[];
  if(!Array.isArray(list)||list.some(id=>typeof id!=='string'))throw Error('已移出的提醒记录无效');
  return new Set(list);
}
export function changeRemovedReminder(storage,key,task,remove) {
  if(!key)throw Error('空间身份尚未就绪');
  const removed=readRemovedReminders(storage,key);
  const id=reminderId(task);
  if(remove)removed.add(id);
  else removed.delete(id);
  storage.setItem(key,JSON.stringify([...removed]));
  return removed;
}

const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
export function clashes(a,rows){
  if(!a.start||!a.end||!a.date||a.start>=a.end)return [];
  return rows.filter(b=>overlaps(a,b)).map(b=>({item:b,
    length:Math.min(minutes(a.end),minutes(b.end))-Math.max(minutes(a.start),minutes(b.start))}));
}
export function freeSlot(a,rows){
  if(!a.start||!a.end||a.start>=a.end)return null;
  const length=minutes(a.end)-minutes(a.start);
  let start=minutes(a.start);
  for(const b of rows.filter(b=>b.id!==a.id&&b.date===a.date&&b.start).sort(byTime)){
    if(minutes(b.start)>=start+length)break;
    start=Math.max(start,minutes(b.end));
  }
  return start+length<1440?{start:clock(start),end:clock(start+length)}:null;
}
export function finishDay(items,decisions){
  return items.map(a=>{
    const d=decisions.get(a.id);
    if(!d||d.mode==='keep'||a.state==='done')return a;
    if(d.mode==='date'&&!validDate(d.date))throw Error('请选择目标日期');
    const waiting=d.mode==='wait',date=waiting?a.date:d.mode==='clear'?'':d.date;
    return validate({...a,date,state:waiting?'waiting':'open',follow:waiting?d.follow:'',
      ...(!date||d.release?{start:'',end:''}:{})});
  });
}
export function inboxGroups(items,options,today,tomorrow,removed){
  const groups={'到期跟进':[],'今日及逾期交付':[],'明天截止':[],'未定日期':[],'等待中':[]};
  for(const a of items){const k=bucket(a,today);if(groups[k])groups[k].push(a)}
  for(const t of reminders(options,tomorrow)){
    if(removed?.has(reminderId(t)))continue;
    if(items.some(a=>sameTask(a,t)&&a.state!=='done'&&a.date&&a.date<=t.due&&a.date>=today))continue;
    groups[t.due<=today?'今日及逾期交付':'明天截止'].push(t);
  }
  return groups;
}

export function timeline(rows){
  const timed=rows.filter(a=>a.start).sort(byTime);
  const first=Math.min(8,...timed.map(a=>Math.floor(minutes(a.start)/60)));
  const last=Math.max(19,...timed.map(a=>Math.ceil(minutes(a.end)/60)));
  const lanes=[],blocks=timed.map(a=>{
    const start=minutes(a.start),end=minutes(a.end);
    let lane=lanes.findIndex(x=>x<=start);
    if(lane<0)lane=lanes.length;
    lanes[lane]=Math.max(end,start+24);
    return {a,lane,top:(start-first*60)*.8,height:Math.max(18,(end-start)*.8-1)};
  });
  return {first,last,blocks,columns:Math.max(1,lanes.length)};
}

export const states={open:'待办',active:'进行中',waiting:'等待中',done:'已完成'};
export const priorities={normal:'普通',high:'高',low:'低'};
export const kindIcons={策划:'list',拍摄:'video',剪辑:'edit',设计:'image',审阅:'play',修改:'edit',会议:'calendar',沟通:'comment',素材整理:'folder',学习:'ppt',日常:'clock',其他:'list'};

export function rowInfo(a,options,today){
  const {task,version,missing,title}=resolve(a,options);
  const kind=a.kind?.trim()||'日常';
  const label=a.title||task?.taskName||title;
  const due=task&&!task.finished&&task.due;
  let alert='',opinions=false;
  if(missing)alert='关联不可用';
  else if(due&&due<today)alert='已逾期 · '+due;
  else if(a.state==='waiting'&&a.follow&&a.follow<=today)alert='跟进到期';
  else if(due===today)alert='今天截止';
  else if(due&&a.date>due)alert='超过截止日 '+due;
  else if(a.state==='waiting'&&a.follow)alert=a.follow+' 跟进';
  else if(version?.count){alert=version.count+' 条待修改';opinions=true}
  return {task,version,missing,label,kind,priority:a.priority||'normal',alert,opinions,
    icon:Object.hasOwn(kindIcons,kind)?kindIcons[kind]:'list',
    source:task?[task.projectName,a.title&&task.taskName,version?.name].filter(Boolean).join(' / '):missing?'':kind==='日常'?'':'日常'};
}
export function setState(item,state){
  return {...item,state,follow:state==='waiting'?item.follow:''};
}
