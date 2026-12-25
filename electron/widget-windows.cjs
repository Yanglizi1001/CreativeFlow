const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const { kinds, fit, overlaps, position, suggested, nextDrop, validateCards } = require('./widget-layout.cjs');

const defaultKey = 'Ctrl+Alt+Shift+J';
const titles = {today:'今日日程', plan:'项目安排', feedback:'修改意见'};
const {validWidgetShortcut:validKey}=require('./widget-shortcut.cjs');

function createWidgets({sessionId, main, openMain, inheritedTop}) {
  const file = path.join(app.getPath('userData'), 'widget-layout.json');
  const windows = new Map();
  const returning = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const defaults = {
    key: defaultKey, edge:'right', follow:false, autoHide:false, reduce:false,
    startup:false, visible:false, top:inheritedTop, cards:[]
  };
  let config = {...defaults};
  let saved = false;
  try {
    const old = JSON.parse(fs.readFileSync(file,'utf8'));
    if (validateCards(old.cards)) {
      config = {...defaults,...old,cards:old.cards};
      if (!validKey(config.key)) config.key = defaultKey;
      if (config.edge !== 'left') config.edge = 'right';
      saved = true;
    }
  } catch {}
  let visible = false, registered = '', hotkeyError = '', undo = null, drag = null, hideTimer, focusBefore;
  let lastToggle = 0, lastReveal = 0, invocationDisplay = null;
  let closing = false;
  let transient = true;
  let scope='personal';
  let layouts={personal:config.cards};
  if(config.layouts&&typeof config.layouts==='object') {
    for(const [key,value] of Object.entries(config.layouts)) {
      if(validateCards(value))layouts[key]=value;
    }
  }
  if(layouts.personal)config.cards=layouts.personal;
  const live = () => [...windows.values()].map(item=>item.win).filter(win=>!win.isDestroyed());
  const owns = sender => live().some(win=>win.webContents===sender);
  const display = id => screen.getAllDisplays().find(d=>d.id===id);
  const effective = card => (config.follow && card.dock && invocationDisplay ? display(invocationDisplay) : null) ||
    display(card.display) || screen.getPrimaryDisplay();

  function place(kind, cards, destination, id) {
    return suggested(kind, cards.map(card=>({...card,display:effective(card).id})),destination,config.edge,id);
  }

  function recommended(kindsToAdd) {
    const cards = [];
    const target = screen.getPrimaryDisplay();
    for (const kind of kindsToAdd) {
      const card = place(kind,cards,target);
      if (card) cards.push(card);
      else if(cards.length) cards[0].tabs.push(kind);
    }
    return cards;
  }

  if (!saved) {
    const upgraded = fs.existsSync(path.join(app.getPath('userData'),'desktop-preferences.json'));
    config.cards = recommended(upgraded ? ['plan','feedback'] : ['today','feedback']);
  }

  function store(next) {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const nextLayouts={...layouts,[scope]:next.cards};
    fs.writeFileSync(file+'.tmp',JSON.stringify({...next,layouts:nextLayouts},null,2));
    fs.renameSync(file+'.tmp',file);
    config = next;
    layouts = nextLayouts;
  }

  function layoutBounds() {
    const placed = [];
    for (const card of [...config.cards].sort((a,b)=>Number(Boolean(display(b.display)))-Number(Boolean(display(a.display))))) {
      const device = effective(card);
      let rect = position(card,device,config.edge);
      if (!display(card.display) || device.id !== card.display) {
        const peers = placed.filter(item=>item.display===device.id);
        if (peers.some(peer=>overlaps(peer.rect,rect))) {
          rect = suggested(card.active,peers,device,config.edge)?.rect || rect;
        }
      }
      placed.push({...card,display:device.id,rect});
    }
    return placed;
  }

  function selectScope(value) {
    if(typeof value!=='string'||value.length>450||!value.startsWith('space:')&&value!=='personal'||value===scope)return;
    cancelDrag();
    layouts={...layouts,[scope]:config.cards};
    scope=value;
    config={...config,cards:layouts[scope]||recommended(['today','feedback'])};
    undo=null;
    refresh();
  }

  function snapshot() {
    const {key,edge,follow,autoHide,reduce,startup,top,cards} = config;
    return {key,edge,follow,autoHide,reduce,startup,top,cards,visible,hotkeyError,undo:!!undo,
      displays:screen.getAllDisplays().map((d,index)=>({id:d.id,label:d.label || '显示器 '+(index+1)}))};
  }

  function emit() {
    const data=snapshot();
    for (const win of [main(),...live()]) {
      if (win && !win.isDestroyed()) win.webContents.send('widgets:state',data);
    }
  }

  function commit(cards, remember = true) {
    const previous = config.cards;
    store({...config,cards,visible});
    if (remember) undo = previous;
    refresh();
  }

  function refresh() {
    const placed = layoutBounds();
    for (const [id,item] of windows) {
      if (!placed.some(card=>card.id===id)) {
        windows.delete(id);
        if (!item.win.isDestroyed()) item.win.destroy();
      }
    }
    for (const card of placed) if (card.hidden) windows.get(card.id)?.win.hide();
    if (visible) for (const card of placed.filter(entry=>!entry.hidden)) {
      const item = windows.get(card.id) || create(card);
      item.win.setBounds(card.rect);
      item.win.setAlwaysOnTop(config.top || transient);
      if (item.ready && !item.win.isVisible()) reveal(item,card);
    }
    emit();
  }

  function effect(item, card, showing) {
    item.win.webContents.send('widgets:effect',{
      showing, direction: card.dock ? config.edge : 'fade', reduce: config.reduce
    });
  }

  function reveal(item, card) {
    effect(item,card,true);
    item.win.setIgnoreMouseEvents(false);
    item.win.showInactive();
  }

  function create(card) {
    const win = new BrowserWindow({
      ...card.rect, show:false, frame:false, transparent:true, backgroundColor:'#00000000',
      resizable:false, maximizable:false, minimizable:false, fullscreenable:false, skipTaskbar:true,
      hasShadow:true, alwaysOnTop:true, title:titles[card.active],
      icon:path.join(__dirname,'assets','app.ico'),
      webPreferences:{
        preload:path.join(__dirname,'preload.cjs'),
        additionalArguments:['--creative-flow-session='+sessionId],contextIsolation:true,nodeIntegration:false
      }
    });
    const item = {win,ready:false};
    windows.set(card.id,item);
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    win.webContents.on('did-finish-load',()=>emit());
    win.once('ready-to-show',()=>{
      item.ready=true;
      const current=layoutBounds().find(entry=>entry.id===card.id);
      if (visible&&current&&!current.hidden) reveal(item,current);
    });
    win.on('close',event=>{if(!closing){event.preventDefault();setVisible(false);}});
    win.on('closed',()=>{if(windows.get(card.id)===item)windows.delete(card.id);});
    win.on('blur',()=>{
      if(!config.autoHide || !visible || drag || Date.now()-lastReveal<300) return;
      setTimeout(()=>{
        if (visible && !drag && !live().some(w=>w.isFocused())) setVisible(false);
      },90);
    });
    win.loadFile(path.join(__dirname,'..','dist','index.html'),{hash:'/widgets/'+card.id}).catch(error=>console.error(error));
    return item;
  }

  function setVisible(value, fromPointer = true) {
    if (visible===value) return;
    clearTimeout(hideTimer);
    cancelDrag();
    visible=value;
    if(value)transient=fromPointer;
    if (config.startup) {
      try {store({...config,visible});} catch(error){console.error(error);}
    }
    if (value) {
      lastReveal=Date.now();
      focusBefore=BrowserWindow.getFocusedWindow();
      if (fromPointer) invocationDisplay=returning().id;
      refresh();
      // Reverse an exit animation when the windows are still visible.
      for(const card of layoutBounds()) {
        const item=windows.get(card.id);
        if(item?.ready&&!card.hidden) reveal(item,card);
      }
    } else {
      const hadFocus=live().some(win=>win.isFocused());
      for (const card of config.cards) {
        const item=windows.get(card.id);
        if (!item?.win.isVisible()) continue;
        item.win.setIgnoreMouseEvents(true);
        effect(item,card,false);
      }
      hideTimer=setTimeout(()=>{
        for(const win of live()) win.hide();
        if (hadFocus && focusBefore && !focusBefore.isDestroyed() && focusBefore.isVisible()) focusBefore.focus();
      },config.reduce?0:165);
      emit();
    }
  }

  function register(key) {
    if (!validKey(key)) throw Error('请按住 Ctrl、Alt 或 Shift，再按字母、数字或 F1–F12。');
    if (key===registered) return;
    if (key && !globalShortcut.register(key,()=>{
      const now=Date.now();
      if(now-lastToggle<110)return;
      lastToggle=now;
      setVisible(!visible);
    })) throw Error('此快捷键已被占用或由系统保留。');
    if (registered) globalShortcut.unregister(registered);
    registered=key;
  }

  try {register(config.key);} catch(error){hotkeyError=error.message;}

  function cancelDrag() {
    if (!drag) return;
    const current=drag;
    drag=null;
    clearTimeout(current.hoverTimer);
    if(!current.win.isDestroyed()) {
      current.win.setBounds(current.original);
      current.win.webContents.send('widgets:guide',null);
    }
  }
  function startDrag(card, win, payload) {
    if(card.locked || drag) return;
    const point=screen.getCursorScreenPoint();
    const original=win.getBounds();
    const tab=card.tabs.length>1&&card.tabs.includes(payload.tab)?payload.tab:null;
    drag={card,win,original,point,tab,resize:payload.resize===true,started:false,result:null};
  }

  function moveDrag(payload) {
    if(!drag) return;
    const point=screen.getCursorScreenPoint();
    const {original,card,win}=drag;
    const dx=point.x-drag.point.x, dy=point.y-drag.point.y;
    if (!drag.started && Math.hypot(dx,dy)<5) return;
    drag.started=true;
    const target=drag.resize?effective(card):screen.getDisplayNearestPoint(point);
    const area=target.workArea;
    const peers=layoutBounds().filter(peer=>peer.id!==card.id && peer.display===target.id);
    let rect={...original,x:original.x+dx,y:original.y+dy};
    if(drag.resize) {
      const anchorRight=card.dock&&config.edge==='right';
      const available=anchorRight?original.x+original.width-area.x:area.x+area.width-original.x;
      const width=Math.min(available,Math.max(Math.min(240,available),original.width+(anchorRight?-dx:dx)));
      rect={...original,width,height:Math.min(original.height+dy,area.y+area.height-original.y)};
      if(anchorRight)rect.x=original.x+original.width-width;
    }
    const drop=drag.resize?{rect:fit(rect,area)}:nextDrop(rect,area,peers,point,Boolean(payload.shift),drag.result?.snapped);
    if (drop.merge!==drag.result?.merge) {
      clearTimeout(drag.hoverTimer);
      drag.mergeReady=false;
      if(drop.merge)drag.hoverTimer=setTimeout(()=>{
        if(drag?.win===win && drag.result?.merge===drop.merge) {
          drag.mergeReady=true;
          drag.result.ready=true;
          win.webContents.send('widgets:guide','松开加入组合');
        }
      },250);
    }
    const merge=Boolean(drop.merge && drag.mergeReady);
    const invalid=peers.some(peer=>overlaps(peer.rect,drop.rect)) ||
      (drag.tab && target.id===effective(card).id && overlaps(original,drop.rect));
    drag.result={...drop,target,merge:drop.merge,ready:merge,invalid};
    if (!drag.tab) win.setBounds(drop.rect);
    win.webContents.send('widgets:guide',merge?'松开加入组合':invalid?'空间不足':drop.snapped?.x||drop.snapped?.y?'松开对齐':drag.tab?'拖到组外拆出卡片':'');
  }

  function finishDrag(payload) {
    if (!drag) return;
    moveDrag(payload);
    const current=drag;
    cancelDrag();
    const result=current.result;
    if (!current.started || !result || (result.invalid&&!result.ready)) return;
    const {card,tab,resize}=current;
    const moving=tab?[tab]:card.tabs;
    let cards=config.cards.flatMap(entry=>{
      if (entry.id!==card.id) return [entry];
      if (!tab) return [];
      const tabs=entry.tabs.filter(kind=>kind!==tab);
      return [{...entry,tabs,active:tabs.includes(entry.active)?entry.active:tabs[0]}];
    });
    if(result.ready) {
      cards=cards.map(entry=>entry.id===result.merge?{...entry,tabs:[...entry.tabs,...moving],active:moving[0]}:entry);
    } else {
      const rect=result.rect;
      const atEdge=result.snapped?.x==='screen:'+config.edge;
      cards.push({...card,id:tab?randomUUID():card.id,tabs:moving,active:tab||card.active,
        display:result.target.id,rect,dock:resize?card.dock:atEdge});
    }
    commit(cards);
  }

  function moveAll(destination) {
    if (!destination) throw Error('显示器已断开。');
    const cards=[];
    for(const card of config.cards) {
      const next=place(card.active,cards,destination,card.id);
      if (!next) throw Error('该屏幕空间不足。');
      cards.push({...card,display:destination.id,dock:next.dock,rect:next.rect});
    }
    commit(cards);
  }

  function command(card, name, payload) {
    const cards=config.cards;
    const kind=payload.kind;
    const replace=changes=>commit(cards.map(entry=>entry.id===card.id?{...entry,...changes}:entry));
    switch(name) {
      case 'toggle': return setVisible(!visible);
      case 'hide': return setVisible(false);
      case 'show-card': return commit(cards.map(entry=>entry.id===payload.id?{...entry,hidden:false}:entry));
      case 'show': return setVisible(true);
      case 'reset': return commit(recommended(['today','feedback']));
      case 'move-all': return moveAll(payload.id===undefined?returning():display(payload.id));
      case 'undo':
        if(undo){const previous=undo;undo=null;commit(previous,false);}
        return;
      case 'add': {
        if(!kinds.includes(kind)||cards.some(entry=>entry.tabs.includes(kind)))return;
        const next=place(kind,cards,returning(),randomUUID());
        if(!next)throw Error('没有足够的空间放置卡片。');
        return commit([...cards,next]);
      }
      case 'preferences': {
        const patch={};
        for(const field of ['follow','autoHide','reduce','startup','top']) {
          if(typeof payload[field]==='boolean')patch[field]=payload[field];
        }
        if(payload.edge==='left'||payload.edge==='right')patch.edge=payload.edge;
        const previous=config.key;
        try {
          if(typeof payload.key==='string'){register(payload.key);patch.key=payload.key;}
          store({...config,...patch,visible});
        } catch(error) {
          if(registered!==previous)try{register(previous);}catch{}
          throw error;
        }
        if(patch.key!==undefined)hotkeyError='';
        return refresh();
      }
      case 'open-main': {
        const ids=[payload.projectId,payload.taskId,payload.versionId].filter(id=>id!==undefined);
        if(!['today','project','task','review','settings','projects','feedback'].includes(payload.view) ||
          ids.some(id=>typeof id!=='string'||id.length>200))return;
        setVisible(false);
        return openMain(payload);
      }
    }
    if(!card)return;
    switch(name) {
      case 'lock': return replace({locked:!card.locked});
      case 'tab':
        if(card.tabs.includes(kind))return replace({active:kind});
        return;
      case 'rename':
        if(typeof payload.name==='string')return replace({name:payload.name.trim().slice(0,24)});
        return;
      case 'order': {
        const tabs=[...card.tabs];
        const from=tabs.indexOf(kind), to=from+payload.offset;
        if(from<0||![1,-1].includes(payload.offset)||to<0||to>=tabs.length)return;
        [tabs[from],tabs[to]]=[tabs[to],tabs[from]];
        return replace({tabs});
      }
      case 'move': {
        if(card.locked)return;
        const destination=display(payload.id);
        const next=destination&&place(card.active,cards.filter(entry=>entry.id!==card.id),destination,card.id);
        if(!next)throw Error('目标屏幕没有足够空间。');
        return replace({display:destination.id,rect:next.rect,dock:next.dock});
      }
      case 'hide-card': return replace({hidden:true});
      case 'remove': return commit(cards.filter(entry=>entry!==card));
      case 'split': {
        if(card.locked||card.tabs.length<2||!card.tabs.includes(kind))return;
        const next=place(kind,cards,effective(card),randomUUID());
        if(!next)throw Error('没有足够的空间拆出卡片。');
        const tabs=card.tabs.filter(id=>id!==kind);
        return commit([...cards.map(entry=>entry===card?{...entry,tabs,active:tabs.includes(card.active)?card.active:tabs[0]}:entry),next]);
      }
      case 'ungroup': {
        if(card.locked||card.tabs.length<2)return;
        const [first,...rest]=card.tabs;
        const layout=cards.map(entry=>entry===card?{...entry,name:'',tabs:[first],active:first}:entry);
        for(const kind of rest) {
          const next=place(kind,layout,effective(card),randomUUID());
          if(!next)throw Error('没有足够的空间解散此组。');
          layout.push(next);
        }
        return commit(layout);
      }
    }
  }

  function authorized(event) {
    const sender=event.sender;
    return (main()?.webContents===sender||owns(sender)) && event.senderFrame===sender.mainFrame;
  }

  ipcMain.handle('widgets:get',event=>{
    if(!authorized(event))throw Error('无效窗口。');
    return snapshot();
  });
  ipcMain.handle('widgets:command',(event,name,payload={})=>{
    if(!authorized(event))throw Error('无效窗口。');
    const card=config.cards.find(entry=>windows.get(entry.id)?.win.webContents===event.sender);
    if(name==='scope') {
      if(main()?.webContents===event.sender)selectScope(payload?.value);
    } else command(card,name,payload||{});
    return snapshot();
  });
  ipcMain.on('widgets:drag',(event,phase,payload={})=>{
    if(!authorized(event))return;
    const card=config.cards.find(entry=>windows.get(entry.id)?.win.webContents===event.sender);
    if(!card)return;
    try {
      if(phase==='start')startDrag(card,windows.get(card.id).win,payload);
      else if(drag?.win.webContents===event.sender) {
        if(phase==='move')moveDrag(payload);
        if(phase==='finish')finishDrag(payload);
        if(phase==='cancel')cancelDrag();
      }
    } catch(error) {
      cancelDrag();
      event.sender.send('widgets:guide',error.message);
    }
  });

  for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,()=>{cancelDrag();refresh();});
  return {
    windows:live, owns, show:()=>setVisible(true), hide:()=>setVisible(false), toggle:()=>setVisible(!visible),
    moveHere:()=>moveAll(returning()), restore:()=>{if(config.startup&&config.visible)setVisible(true);},
    setTop:top=>{if(config.top!==top){store({...config,top});refresh();}},
    dispose:()=>{closing=true;cancelDrag();clearTimeout(hideTimer);if(registered)globalShortcut.unregister(registered);}
  };
}

module.exports = {createWidgets};
