import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,encode,decode,rowInfo,setState,validate} from '../src/daily.mjs';
const today='2026-12-15',a={...blank(today),title:'拍摄测试'};
test('legacy rows keep original data and default presentation',()=>{
 const [old]=decode(encode([a],'local'),'local');
 const view=rowInfo(old,[],today);
 assert.equal(view.kind,'日常');assert.equal(view.priority,'normal');assert.deepEqual(old,a);
});
test('active rows and custom types survive backups',()=>{
 const b=setState({...a,priority:'high',kind:'调色',follow:today},'active');
 assert.equal(b.follow,'');assert.deepEqual(decode(encode([b],'local'),'local'),[b]);
 assert.throws(()=>validate({...b,priority:['high']}));
 assert.throws(()=>validate({...b,kind:'a'.repeat(21)}));
});
test('linked rows use live project data and show one alert',()=>{
 const task=Object.freeze({projectId:'p',taskId:'t',projectName:'宣传片',taskName:'初剪',versions:[{id:'v',name:'V1',count:3}]});
 const b={...a,title:'',projectId:'p',taskId:'t',versionId:'v'};
 const view=rowInfo(b,[task],today);
 assert.equal(view.label,'初剪');assert.equal(view.source,'宣传片 / V1');assert.ok(view.opinions);
 assert.equal(rowInfo(b,[{...task,due:today}],today).alert,'今天截止');
 assert.equal(rowInfo(b,[],today).alert,'关联不可用');
 assert.equal(rowInfo(setState(b,'done'),[task],today).task,task);
});
