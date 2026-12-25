import React, {useEffect, useRef, useState} from 'react';
import {WidgetPreview} from './Widgets';
import {useDaily} from './Daily.jsx';
import {blank, byTime, rowInfo, setState, states} from './daily.mjs';
import {dateKey} from './dates';
import {Button, Icon} from './ui';
import {widgetShortcutFromEvent} from '../electron/widget-shortcut.cjs';
import './widget-deck.css';

const titles={today:'今日日程',plan:'项目安排',feedback:'修改意见'};

function useWidgetState() {
  const api=window.creativeFlowWindow?.widgets;
  const [state,setState]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!api)return;
    let active=true;
    const off=api.onState(setState);
    api.get().then(value=>{if(active)setState(value);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;off();};
  },[api]);
  async function command(name,payload) {
    setError('');
    try {setState(await api.command(name,payload));}
    catch(error){setError(error.message.replace(/^Error invoking remote method '[^']+': Error: /,''));}
  }
  return {api,state,error,command};
}

function TodayCard({flow,open}) {
  const plan=useDaily(flow);
  const draftKey='creative-flow-widget-draft:'+plan.key;
  const [text,setDraft]=useState(()=>sessionStorage.getItem(draftKey)||'');
  const setText=value=>{setDraft(value);sessionStorage.setItem(draftKey,value);};
  const day=dateKey(plan.now);
  const time=plan.now.toTimeString().slice(0,5);
  const rows=plan.items.filter(item=>item.date===day).sort((a,b)=>(a.state==='done')-(b.state==='done')||byTime(a,b));
  return <div className="deck-today">
    <form className="deck-today-form" onSubmit={event=>{
      event.preventDefault();
      if(text.trim()&&plan.put({...blank(day),title:text.trim()}))setText('');
    }}>
      <input aria-label="快速记今天的事项" value={text} onChange={e=>setText(e.target.value)} placeholder="快速记一条今日事项"/>
      <Button type="submit" variant="primary" disabled={!text.trim()}>添加</Button>
    </form>
    {plan.error&&<p role="alert">{plan.error}</p>}
    {rows.map(item=>{
      const row=rowInfo(item,plan.options,day);
      const active=item.state!=='done'&&item.start&&item.start<=time&&time<item.end;
      return <div className={'deck-today-row'+(active?' current':'')} key={item.id}>
        <input type="checkbox" aria-label={'完成 '+row.label} checked={item.state==='done'}
          onChange={()=>plan.put(setState(item,item.state==='done'?'open':'done'))}/>
        <button className="deck-item" title={row.label} onClick={()=>open({view:'today',itemId:item.id})}>
          <strong>{row.label}</strong>
          <small>{item.start?item.start+'–'+item.end:'时间待定'} · {row.kind}{row.priority!=='normal'?' · '+(row.priority==='high'?'↑ 高':'↓ 低'):''}</small>
        </button>
        <select className={'deck-state '+item.state} aria-label={'状态 '+row.label} value={item.state} onChange={e=>plan.put(setState(item,e.target.value))}>
          {Object.entries(states).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </div>;
    })}
    {!rows.length&&!plan.error&&<p className="deck-empty">今天还没有安排</p>}
  </div>;
}

export function WidgetDeck({id,flow,onTravel,onGuardChange,onSync}) {
  const {api,state,error,command}=useWidgetState();
  const [guide,setGuide]=useState('');
  const [visible,setVisible]=useState(false);
  const [motion,setMotion]=useState('right');
  const [reduced,setReduced]=useState(false);
  const [menu,setMenu]=useState(false);
  const [name,setName]=useState(null);
  const gesture=useRef(null);
  const grip=useRef(null);
  const guard=useRef(null);
  const card=state?.cards.find(entry=>entry.id===id);
  useEffect(()=>{
    if(!api)return;
    const offGuide=api.onGuide(setGuide);
    const offEffect=api.onEffect(value=>{
      setMotion(value.direction);
      setReduced(value.reduce);
      setVisible(value.showing);
      if(!value.showing)setMenu(false);
    });
    return ()=>{offGuide();offEffect();};
  },[api]);
  const setGuard=React.useCallback(next=>{
    guard.current=next;
    onGuardChange?.(next);
  },[onGuardChange]);

  function action(name,payload) {
    const run=()=>{setMenu(false);void command(name,payload);};
    if(['remove','split','ungroup','tab'].includes(name)&&guard.current)guard.current(run);
    else run();
  }

  function open(target) {
    action('open-main',{...target,spaceId:flow.space?.id||'',memberId:flow.space?.memberId||''});
  }

  function start(event,tab,resize=false) {
    if(card.locked||event.button!==0||gesture.current)return;
    if(!tab&&!resize&&event.target.closest('button,input,select,summary'))return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current={pointerId:event.pointerId,startX:event.screenX,startY:event.screenY,moved:false};
    api.drag('start',{tab,resize});
  }

  function move(event) {
    if(gesture.current?.pointerId!==event.pointerId)return;
    if(Math.hypot(event.screenX-gesture.current.startX,event.screenY-gesture.current.startY)>=5)gesture.current.moved=true;
    api.drag('move',{shift:event.shiftKey});
  }

  function finish(event) {
    const current=gesture.current;
    if(current?.pointerId!==event.pointerId)return;
    gesture.current=null;
    api.drag(event.type==='pointerup'?'finish':'cancel',{shift:event.shiftKey});
    if(current.moved)grip.current=performance.now();
  }

  function key(event) {
    if(event.key!=='Escape'||event.defaultPrevented)return;
    if(gesture.current) {
      gesture.current=null;
      api.drag('cancel');
    } else if(menu)setMenu(false);
    else if(name!==null)setName(null);
    else if(!event.target.closest('textarea,[role="dialog"]'))action('hide');
  }

  if(!card)return null;
  const dragging={onPointerMove:move,onPointerUp:finish,onPointerCancel:finish,onLostPointerCapture:finish};
  const grouped=card.tabs.length>1;
  const openCard=()=>open({view:card.active==='today'?'today':card.active==='plan'?'projects':'feedback'});
  const title=grouped?(card.name||'小组件组'):titles[card.active];
  return <main className={'widget-deck '+motion+(visible?' visible':'')+(reduced?' reduced':'')} onKeyDown={key}>
    <header className="deck-bar" onPointerDown={start} {...dragging}>
      <strong title={title}>{title}</strong>
      <Button className="deck-open" icon="external" onClick={openCard}>打开创作流</Button>
      <button className="deck-icon" title="小组件操作" aria-label="小组件操作" aria-expanded={menu} onClick={()=>setMenu(!menu)}>⋯</button>
      <button className="deck-icon" title="收起全部小组件" aria-label="收起全部小组件" onClick={()=>action('hide')}><Icon name="close" size={16}/></button>
    </header>
    {grouped&&<nav className="deck-tabs" aria-label="小组件组">
      {card.tabs.map(tab=><button key={tab} aria-pressed={tab===card.active}
        onPointerDown={event=>start(event,tab)} {...dragging}
        onClick={()=>{if(grip.current===null||performance.now()-grip.current>350)action('tab',{kind:tab});}}>{titles[tab]}</button>)}
    </nav>}
    {menu&&<div className="deck-menu">
      <button className="deck-open-menu" onClick={openCard}>打开创作流</button>
      <button onClick={()=>action('lock')}>{card.locked?'解锁位置和尺寸':'锁定位置和尺寸'}</button>
      {grouped&&<>
        <button onClick={()=>{setMenu(false);setName(card.name||'');}}>重命名组合</button>
        <button disabled={card.locked} onClick={()=>action('split',{kind:card.active})}>拆出当前卡片</button>
        <button disabled={card.locked} onClick={()=>action('ungroup')}>解散组合</button>
        <button onClick={()=>action('order',{kind:card.active,offset:-1})}>将当前标签向左移</button>
        <button onClick={()=>action('order',{kind:card.active,offset:1})}>将当前标签向右移</button>
      </>}
      {state.displays.length>1&&state.displays.map(device=><button key={device.id} disabled={card.locked}
        onClick={()=>action('move',{id:device.id})}>移到 {device.label}</button>)}
      <button disabled={!state.undo} onClick={()=>action('undo')}>撤销布局操作</button>
      <button onClick={()=>action('open-main',{view:'settings'})}>管理小组件</button>
      <button onClick={()=>action('hide-card')}>临时隐藏此卡片</button>
      <button onClick={()=>action('remove')}>从布局移除</button>
    </div>}
    {name!==null&&<form className="deck-rename" onSubmit={event=>{event.preventDefault();action('rename',{name});setName(null);}}>
      <input autoFocus aria-label="组合名称" value={name} maxLength={24} onChange={event=>setName(event.target.value)}/>
      <Button type="submit" variant="primary">保存</Button>
    </form>}
    {error&&<div className="deck-error" role="alert">{error}</div>}
    <div className="deck-body">
      {card.active==='today'
        ?<TodayCard key={flow.space?.id+'|'+flow.space?.memberId} flow={flow} open={open}/>
        :<WidgetPreview key={card.active} flow={flow} module={card.active} onTravel={onTravel} onGuardChange={setGuard}
          onSync={onSync} onOpen={open}/>}
    </div>
    {!card.locked&&<button className={'deck-resize'+(card.dock&&state.edge==='right'?' anchor-right':'')} aria-label="拖动调整大小" onPointerDown={event=>start(event,null,true)} {...dragging}/>}
    {guide&&<div className="deck-guide" role="status">{guide}</div>}
  </main>;
}


const widgetToggles=[
  ['follow','跟随鼠标所在屏幕','唤出时，停靠的小组件显示在鼠标所在的屏幕。'],
  ['autoHide','失去焦点时收起','切换到其他窗口时自动收起小组件。'],
  ['startup','重启后恢复显隐状态','启动后恢复上次显示或隐藏的状态。'],
  ['reduce','减少动画','直接显示和收起小组件。']
];

export function WidgetSettings() {
  const {api,state,error,command}=useWidgetState();
  const [recording,record]=useState(false);
  if(!api)return null;
  const active=new Set(state?.cards.flatMap(card=>card.tabs));
  const save=patch=>command('preferences',patch);

  function capture(event) {
    if(event.key==='Tab')return;
    event.preventDefault();
    event.stopPropagation();
    if(event.key==='Escape') {
      event.currentTarget.blur();
      return;
    }
    const key=widgetShortcutFromEvent(event.nativeEvent||event);
    if(!key)return;
    void save({key});
    event.currentTarget.blur();
  }

  return <section className="settings-group widget-settings" id="widget-settings">
    <h2>桌面小组件</h2>
    <div className="setting-row widget-layout-settings">
      <span className="widget-setting-description">
        <strong>组件布局</strong><small>添加卡片、恢复隐藏的卡片或调整布局。</small>
      </span>
      <div className="widget-settings-controls">
        {Object.entries(titles).map(([kind,label])=><Button key={kind} disabled={!state||active.has(kind)}
          onClick={()=>command('add',{kind})}>{active.has(kind)?label+'已添加':'添加'+label}</Button>)}
        {state?.cards.filter(card=>card.hidden).map(card=><Button key={card.id} title={card.name||titles[card.active]}
          onClick={()=>command('show-card',{id:card.id})}>恢复{card.name||titles[card.active]}</Button>)}
        <Button disabled={!state} onClick={()=>command('toggle')}>{state?.visible?'收起小组件':'显示小组件'}</Button>
        <Button disabled={!state?.undo} onClick={()=>command('undo')}>撤销布局操作</Button>
        <Button disabled={!state} onClick={()=>command('reset')}>恢复推荐布局</Button>
      </div>
    </div>
    {state&&<>
      <div className="setting-row widget-key-setting">
        <label className="widget-setting-description" htmlFor="widget-key">
          <strong>显示／隐藏快捷键</strong><small id="widget-key-help">支持 Ctrl + J 等两键组合。按 Esc 取消录制。</small>
        </label>
        <div className="widget-settings-controls">
          <input id="widget-key" aria-label="录制快捷键" aria-describedby="widget-key-help" readOnly
            placeholder="点击后按组合键" value={recording?'请按组合键':state.key}
            onFocus={()=>record(true)} onBlur={()=>record(false)} onKeyDown={capture}/>
          <Button disabled={!state.key} onClick={()=>save({key:''})}>清除</Button>
        </div>
      </div>
      <div className="setting-row widget-select-setting">
        <label htmlFor="widget-edge"><strong>停靠边缘</strong></label>
        <select id="widget-edge" value={state.edge} onChange={event=>save({edge:event.target.value})}>
          <option value="left">左侧</option><option value="right">右侧</option>
        </select>
      </div>
      {state.displays.length>1&&<div className="setting-row widget-select-setting">
        <label htmlFor="widget-screen"><strong>移动全部组件</strong></label>
        <select id="widget-screen" value="" onChange={event=>command('move-all',{id:Number(event.target.value)})}>
          <option value="" disabled>选择显示器</option>
          {state.displays.map(display=><option key={display.id} value={display.id}>{display.label}</option>)}
        </select>
      </div>}
      {widgetToggles.map(([key,label,help])=><div className="setting-row widget-switch-setting" key={key}>
        <span className="widget-setting-description"><strong>{label}</strong><small id={'widget-help-'+key}>{help}</small></span>
        <label className="desktop-switch">
          <input role="switch" type="checkbox" aria-label={label} aria-describedby={'widget-help-'+key}
            checked={Boolean(state[key])} onChange={event=>save({[key]:event.target.checked})}/>
          <span/>
        </label>
      </div>)}
    </>}
    {(error||state?.hotkeyError)&&<p className="deck-error widget-settings-error" role="alert">{error||state.hotkeyError}</p>}
  </section>;
}
