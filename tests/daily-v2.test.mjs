import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,clashes,freeSlot,finishDay,inboxGroups,timeline,encode,decode,scopeKey,readRemovedReminders,changeRemovedReminder,outstandingBefore} from '../src/daily.mjs';

test('跨年未完成事项按日和周分流，不重复出现在待处理栏',()=>{
  const rows=[
    {date:'2026-11-01',state:'active'},
    {date:'2026-12-31',state:'open'},
    {date:'2027-01-01',state:'open'},
    {date:'2026-12-25',state:'waiting',follow:'2027-01-01'},
    {date:'2026-12-12',state:'done'},
    {date:'',state:'open'}
  ];
  assert.deepEqual(outstandingBefore(rows,'2027-01-01'),[rows[1],rows[0]]);
  assert.deepEqual(outstandingBefore(rows,'2026-12-28'),[rows[0]]);
  const groups=inboxGroups(rows,[],'2027-01-01','2027-01-02');
  assert.deepEqual(Object.values(groups).flat(),[rows[3],rows[5]]);
});
const day='2026-12-15',next='2026-12-16';
const item=(start='',end='',patch={})=>({...blank(day),title:'工作',start,end,...patch});
test('recommend earliest continuous same-day opening after multiple conflicts',()=>{
 const rows=[item('10:00','11:30'),item('11:45','12:10'),item('09:00','10:00')];
 const a=item('10:30','11:00');
 assert.equal(clashes(a,rows)[0].length,30);
 assert.deepEqual(freeSlot(a,rows),{start:'12:10',end:'12:40'});
 assert.equal(freeSlot(item('23:15','23:55'),[item('23:00','23:59')]),null);
});
test('finish-day keeps originals and applies four different dispositions atomically',()=>{
 const rows=[item(),item('09:00','10:00'),item(),item('15:00','16:00')];
 const snapshot=encode(rows,'local');
 const d=new Map([[rows[1].id,{mode:'date',date:next,release:true}],[rows[2].id,{mode:'clear'}],[rows[3].id,{mode:'wait',follow:next}]]);
 const out=finishDay(rows,d);
 assert.deepEqual(out.map(a=>a.date),[day,next,'',day]);assert.equal(out[1].start,'');
 assert.equal(out[3].follow,next);assert.equal(out[3].start,'15:00');
 assert.deepEqual(decode(snapshot,'local'),rows);
 d.set(rows[1].id,{mode:'date',date:''});assert.throws(()=>finishDay(rows,d));
 assert.equal(snapshot,encode(rows,'local'));
});
test('active scheduling suppresses duplicate reminders; completed personal work does not close delivery',()=>{
 const t={projectId:'p',taskId:'t',mine:true,due:day,finished:false};
 const a=item('','',{projectId:'p',taskId:'t'});
 assert.equal(inboxGroups([a],[t],day,next)['今日及逾期交付'].length,0);
 assert.equal(inboxGroups([{...a,state:'done'}],[t],day,next)['今日及逾期交付'].length,1);
 assert.equal(inboxGroups([item('','',{state:'waiting',follow:next})],[],day,next)['等待中'].length,1);
});
test('timeline uses separate lanes with proportional positioning for overlaps',()=>{
 const line=timeline([item('10:00','11:00'),item('10:30','11:15'),item('11:00','12:00'),item()]);
 assert.equal(line.columns,2);assert.deepEqual(line.blocks.map(b=>b.top),[96,120,144]);
 assert.deepEqual(line.blocks.map(b=>b.lane),[0,1,0]);
});
test('moving a reminder out of the inbox is restorable and scoped to the member',()=>{
 const values=new Map();
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const key=scopeKey({id:'space',memberId:'first'})+'.removed-reminders.v1';
 const other=scopeKey({id:'space',memberId:'second'})+'.removed-reminders.v1';
 const task={projectId:'p',taskId:'t',mine:true,due:day,finished:false};
 const sameId={...task,projectId:'second-project'};
 const shown=removed=>inboxGroups([],[task,sameId],day,next,removed)['今日及逾期交付'];
 assert.deepEqual(shown(changeRemovedReminder(storage,key,task,true)),[sameId]);
 assert.deepEqual(shown(readRemovedReminders(storage,key)),[sameId]);
 assert.deepEqual(shown(readRemovedReminders(storage,other)),[task,sameId]);
 assert.deepEqual(shown(changeRemovedReminder(storage,key,task,false)),[task,sameId]);
 assert.throws(()=>changeRemovedReminder(storage,null,task,true));
});
