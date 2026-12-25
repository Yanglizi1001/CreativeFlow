import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,validate,scopeKey,decode,encode,persist,conflict,duration,reorder,bucket,reschedule,resolve,sources,reminders,byTime} from '../src/daily.mjs';

const day='2026-12-15', tomorrow='2026-12-16';
const item=(patch={})=>({...blank(day),title:'整理素材',...patch});
const timed=(start,end)=>item({start,end});
const key=scopeKey(null);
const db={projects:[{id:'p',name:'宣传片',tasks:[{id:'t',name:'剪辑',due:day,type:'视频',
  versions:[{id:'v',name:'样片',lists:[{items:[{done:false},{done:true}]}]}]}]}]};
const link=item({projectId:'p',taskId:'t',versionId:'v'});
const allow=()=>true;
test('无需项目即可创建与恢复完成项',()=>{
  const a=item({state:'done'});
  assert.deepEqual(decode(encode([a],key),key),[a]);
  assert.throws(()=>validate(item({title:' '})));
});
test('拒绝非法日、半个时段、倒置时段和未排日期的时间',()=>{
  for(const patch of [{date:'2026-02-29'},{start:'09:00'},{start:'22:00',end:'08:00'},{date:'',start:'09:00',end:'10:00'}])
    assert.throws(()=>validate(item(patch)));
});
test('相邻时段不冲突，重叠时段取并集，未定时排最后',()=>{
  const a=timed('09:00','10:00'),b=timed('10:00','11:00'),c=timed('09:30','10:30'),d=item();
  assert.equal(conflict([a,b],new Set([a.id])),undefined);
  assert.equal(conflict([a,b,c],new Set([c.id])),c);
  assert.equal(duration([b,c,a,d]),120);
  assert.deepEqual([b,c,d,a].sort(byTime),[a,c,b,d]);
});
test('改期冲突不会污染原数据，撤销可恢复原日期',()=>{
  const a=timed('10:00','11:00'), b=item(), c={...timed('10:30','12:00'),date:tomorrow},d=item({state:'done'});
  const ids=new Set([a.id,b.id,d.id]), before=[a,b,c,d];
  const after=reschedule(before,ids,tomorrow);
  assert.equal(conflict(after,ids).id,a.id);
  assert.equal(after.filter(i=>i.date===tomorrow).length,3);
  assert.equal(before[0].date,day);
  assert.equal(after[3],d);
  assert.deepEqual(reschedule(after,ids,day),before);
});
test('退回待安排清除时段，等待提醒仅在到期后进入跟进组',()=>{
  const a={...timed('12:00','13:00'),state:'waiting',follow:tomorrow};
  assert.equal(bucket(a,day),'等待中');assert.equal(bucket(a,tomorrow),'到期跟进');
  const [b]=reschedule([a],new Set([a.id]),'');
  assert.equal(b.start+b.end+b.date+b.follow,'');assert.equal(bucket(b,day),'未定日期');
  assert.equal(bucket(item(),tomorrow),'此前未完');
  assert.equal(bucket(item({state:'done'}),tomorrow),'');
});
test('手动排序只允许移动同日无时段事项',()=>{
  const a=item(),b=item(),c=item({date:''}),d=timed('14:00','15:00');
  assert.deepEqual(reorder([a,b],a.id,b.id),[b,a]);
  for(const x of [c,d])assert.deepEqual(reorder([x,a],a.id,x.id),[x,a]);
});
test('个人和公司成员相互隔离，身份不全时拒绝读取',()=>{
  const a=scopeKey({id:'a',memberId:'1'}),b=scopeKey({id:'a',memberId:'2'});
  assert.notEqual(a,b);assert.notEqual(key,a);assert.equal(scopeKey({id:'a'}),null);
  assert.throws(()=>decode(encode([item()],a),b));
});
test('拒绝重复、损坏或错误结构的备份',()=>{
  const a=item();
  for(const s of [encode([a,a],key),encode([{}],key),'bad','{}'])assert.throws(()=>decode(s,key));
});
test('存储失败或旧窗口写入不覆盖最新记录',()=>{
  let saved=null;
  const storage={getItem:()=>saved,setItem:(k,v)=>{saved=v}};
  const raw=persist(storage,key,null,[item()]);
  assert.throws(()=>persist(storage,key,null,[]));
  storage.setItem=()=>{throw Error('quota')};
  assert.throws(()=>persist(storage,key,raw,[]));assert.equal(saved,raw);
});
test('同一交付可拆成三次安排而不改动项目或意见',()=>{
  const original=JSON.stringify(db);
  const options=sources({db},allow);
  const plans=[link,{...link,id:'two',date:tomorrow},{...link,id:'three',state:'done'}];
  assert.equal(resolve(plans[2],options).version.count,1);
  assert.equal(reminders(options,tomorrow).length,1);
  assert.equal(reschedule(plans,new Set(['two']),day).length,3);
  assert.equal(JSON.stringify(db),original);
  assert.ok(!encode(plans,key).includes('宣传片'));
});
test('权限撤销只保留个人填写字段，无负责人时不自动推送',()=>{
  const flow={db,space:{id:'x',memberId:'m'}};
  assert.deepEqual(reminders(sources(flow,allow),tomorrow),[]);
  const a=resolve(link,sources(flow,()=>false));
  assert.equal(a.title,link.title);assert.equal(a.missing,true);assert.equal(a.task,undefined);
  const v=resolve(link,sources(flow,(_,x)=>x.id!=='v'));
  assert.equal(v.missing,true);assert.equal(v.version,undefined);
});
test('只取到期范围内尚未交付的提醒',()=>{
  const t=sources({db},allow)[0];
  assert.deepEqual(reminders([t,{...t,due:''},{...t,due:'2027-01-01'},{...t,finished:true}],tomorrow),[t]);
});
