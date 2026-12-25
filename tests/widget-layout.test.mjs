import test from 'node:test';
import assert from 'node:assert/strict';
import layout from '../electron/widget-layout.cjs';

const display={id:1,workArea:{x:-1440,y:0,width:1440,height:860}};
const box={x:-700,y:60,width:320,height:240};
const peer={id:'plan',rect:{x:-327,y:60,width:320,height:240}};

test('placement works on a monitor with negative coordinates',()=>{
  const card=layout.suggested('today',[],display,'right');
  const another=layout.suggested('feedback',[card],display,'right');
  assert.equal(card.rect.x,-336);
  assert.equal(another.rect.y-card.rect.y,252);
  assert.equal(layout.overlaps(card.rect,another.rect),false);
});

test('snap distinguishes card edge from a merge zone and Shift bypasses both',()=>{
  const rect={...box,x:-658};
  const snap=layout.nextDrop(rect,display.workArea,[peer],{x:-625,y:78},false);
  assert.equal(snap.rect.x,-655);
  assert.equal(snap.snapped.x,'plan:left');
  assert.equal(layout.nextDrop(rect,display.workArea,[peer],{x:-190,y:78},false).merge,'plan');
  assert.equal(layout.nextDrop(rect,display.workArea,[peer],{x:-190,y:78},true).rect.x,rect.x);
  assert.equal(layout.nextDrop(rect,display.workArea,[{...peer,locked:true}],{x:-190,y:78},false).merge,undefined);
});

test('layout validation disallows duplicate module ownership',()=>{
  const card=layout.suggested('today',[],display,'right');
  assert.ok(layout.validateCards([card]));
  assert.equal(layout.validateCards([card,{...card,id:'different'}]),false);
  assert.equal(layout.validateCards([{...card,rect:{...card.rect,width:null}}]),false);
});
