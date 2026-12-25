import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('desktop controller snaps, combines, splits and retains the last valid shortcut',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cf-widget-'));
  const require=createRequire(new URL('../electron/widget-windows.cjs',import.meta.url));
  const handlers=new Map(), keys=new Map(), windows=[],messages=[];
  const source=await readFile(new URL('../electron/widget-windows.cjs',import.meta.url),'utf8');
  class Window extends EventEmitter {
    constructor(rect){
      super();
      this.rect=rect;
      this.webContents=new EventEmitter();
      this.webContents.mainFrame={};
      this.webContents.send=(channel,value)=>{if(channel==='widgets:guide')messages.push(value);};
      this.webContents.setWindowOpenHandler=()=>{};
      windows.push(this);
    }
    getBounds(){return this.rect;}
    setBounds(rect){this.rect=rect;}
    setAlwaysOnTop(){}
    setIgnoreMouseEvents(){}
    isDestroyed(){return !!this.destroyed;}
    isVisible(){return !!this.visible;}
    isFocused(){return false;}
    showInactive(){this.visible=true;}
    hide(){this.visible=false;}
    destroy(){this.destroyed=true;this.emit('closed');}
    async loadFile(){queueMicrotask(()=>this.emit('ready-to-show'));}
    static getFocusedWindow(){return null;}
  }
  const device={id:1,workArea:{x:0,y:0,width:1440,height:900}};
  let cursor={x:0,y:0};
  const screen=Object.assign(new EventEmitter(),{
    getAllDisplays:()=>[device],getDisplayNearestPoint:()=>device,getPrimaryDisplay:()=>device,
    getCursorScreenPoint:()=>cursor
  });
  const ipcMain=new EventEmitter();
  ipcMain.handle=(name,handler)=>handlers.set(name,handler);
  const electron={app:{getPath:()=>folder},BrowserWindow:Window,screen,ipcMain,
    globalShortcut:{
      register:(name,callback)=>{if(name==='Alt+K')return false;keys.set(name,callback);return true;},
      unregister:name=>keys.delete(name)
    }};
  const module={exports:{}};
  runInNewContext(source,{require:name=>name==='electron'?electron:require(name),module,
    setTimeout,clearTimeout,console,__dirname:folder});
  const host=new Window({});
  const controller=module.exports.createWidgets({sessionId:'test',main:()=>host,inheritedTop:true});
  const event=win=>({sender:win.webContents,senderFrame:win.webContents.mainFrame});
  const get=()=>handlers.get('widgets:get')(event(host));
  const command=(name,payload,win=host)=>handlers.get('widgets:command')(event(win),name,payload);
  const drag=(win,phase,payload={})=>ipcMain.emit('widgets:drag',event(win),phase,payload);
  try {
    command('preferences',{key:'Ctrl+J'});
    assert.equal(get().key,'Ctrl+J');
    assert.equal(keys.has('Ctrl+Alt+Shift+J'),false);
    assert.throws(()=>command('preferences',{key:'Alt+K'}),/已被占用/);
    assert.equal(get().key,'Ctrl+J');
    const stored=JSON.parse(await readFile(join(folder,'widget-layout.json'),'utf8'));
    assert.equal(stored.key,'Ctrl+J');
    assert.ok(keys.has(get().key));
    keys.get(get().key)();
    await new Promise(resolve=>setTimeout(resolve,5));
    const [first,second]=controller.windows();
    assert.ok(first.isVisible() && second.isVisible());
    const oldBounds=first.getBounds();
    cursor={x:oldBounds.x+2,y:oldBounds.y+oldBounds.height-2};
    drag(first,'start',{resize:true});
    cursor={x:cursor.x-48,y:cursor.y};
    drag(first,'finish');
    assert.equal(first.rect.width,oldBounds.width+48);
    assert.equal(first.rect.x+first.rect.width,oldBounds.x+oldBounds.width);
    cursor={x:first.rect.x+38,y:first.rect.y+15};
    drag(first,'start');
    cursor={x:second.rect.x+45,y:second.rect.y+15};
    drag(first,'move');
    await new Promise(resolve=>setTimeout(resolve,275));
    drag(first,'finish');
    assert.equal(get().cards.length,1,JSON.stringify({messages,cursor,first:first.rect,second:second.rect}));
    assert.equal(get().cards[0].tabs.join(','),'feedback,today');
    command('split',{kind:'today'},second);
    assert.equal(get().cards.length,2);
    command('undo');
    assert.equal(get().cards.length,1);
    command('hide-card',{},second);
    assert.equal(second.isVisible(),false);
    command('show-card',{id:'feedback'});
    assert.ok(second.isVisible());
    command('scope',{value:'space:["example","member"]'});
    assert.equal(get().cards.length,2);
    command('scope',{value:'personal'});
    assert.equal(get().cards.length,1);
    controller.dispose();
    const restarted=module.exports.createWidgets({sessionId:'restart',main:()=>host,inheritedTop:true});
    try {
      assert.equal(get().key,'Ctrl+J');
      assert.ok(keys.has('Ctrl+J'));
      assert.equal(get().cards.length,1);
    }finally{
      restarted.dispose();
    }
  }finally{
    controller.dispose();
    await rm(folder,{recursive:true,force:true});
  }
});
