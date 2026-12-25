// Desktop-only integration harness. Packaged exclusively in a temporary QA copy.
const {app}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const out=path.dirname(process.execPath);
process.env.CREATIVEFLOW_TEST_PROFILE=fs.mkdtempSync(path.join(os.tmpdir(),'creativeflow-071-daily-'));
const log=msg=>fs.appendFileSync(path.join(out,'smoke.txt'),String(msg)+'\n');
fs.writeFileSync(path.join(out,'smoke.txt'),'Isolated desktop test\n');
const stop=(code,msg)=>{log(msg);app.exit(code)};
process.on('uncaughtException',e=>stop(1,e.stack));
setTimeout(()=>stop(1,'timeout'),30000);
app.once('browser-window-created',(_,win)=>{
  win.show=()=>{};
  const web=win.webContents;
  web.on('console-message',(_,details)=>{if(details.level==='error')log(details.message)});
  web.once('did-finish-load',async()=>{
    const run=code=>web.executeJavaScript(code);
    const pause=()=>new Promise(r=>setTimeout(r,350));
    async function shot(name){
      await pause();
      fs.writeFileSync(path.join(out,name+'.png'),(await web.capturePage()).toPNG());
    }
    try{
      await pause();
      await run(`window.pick=(text,root=document)=>[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
        window.hit=text=>{const b=pick(text);if(!b)throw Error('Missing button: '+text);b.click()};
        window.writeField=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))};
        pick('先使用本地项目')?.click();true`);
      await pause();
      log(await run('document.body.innerText.slice(0,340)'));
      await shot('home');
      for(const width of [1584,1280,1024,860]){
        win.setSize(width,860);await pause();
        const measure=()=>run(`(()=>{
          const header=document.querySelector('.daily-head').getBoundingClientRect();
          const tabs=document.querySelector('.daily-tabs').getBoundingClientRect();
          if(Math.abs(tabs.x+tabs.width/2-header.x-header.width/2)>0.6)throw Error('not centered');
          for(const n of document.querySelectorAll('.daily-date,.daily-actions,.daily-head h1')){
            const r=n.getBoundingClientRect();
            if(r.bottom>tabs.top&&r.top<tabs.bottom&&r.left<tabs.right&&r.right>tabs.left)throw Error('overlap');
          }
          return JSON.stringify([...document.querySelectorAll('.daily-tabs button')].map(n=>n.getBoundingClientRect().toJSON()));
        })()`);
        const first=await measure();
        for(const action of ['document.querySelector(".daily-date button:last-child").click()','hit("项目任务")','hit("我的日程")','hit("回到今天")']){
          await run(action);await pause();if(await measure()!==first)throw Error('tab moved at '+width);
        }
        log('PASS tab geometry '+width+' '+first);
      }
      win.setSize(1360,860);await pause();
      await run(`writeField(document.querySelector('.daily-quick input'),'测试备份素材')`);
      await pause();
      await run("document.querySelector('.daily-quick').requestSubmit()");
      await pause();
      await run("document.querySelector('.daily-info').click()");
      await pause();
      await run(`window.times=document.querySelectorAll('.daily-form input[type=time]');writeField(window.times[0],'09:00')`);
      await pause();
      await run("writeField(window.times[1],'10:30')");
      await pause();
      await shot('edit');
      await run("hit('保存事项')");
      await pause();
      if(!await run("document.body.innerText.includes('1 小时 30 分')"))throw Error('duration');
      log('PASS quick create and time editor');
      await run("hit('收尾与顺延 ›')");await pause();await run(`const mode=document.querySelector('[aria-label="处理方式"]'); mode.value='date';mode.dispatchEvent(new Event('change',{bubbles:true}))`);await pause();await run("hit('确认处理 1 项')");await pause();
      if(await run("!!document.querySelector('.daily-row')"))throw Error('move');
      await run("hit('撤销')");await pause();
      if(!await run("!!document.querySelector('.daily-row')"))throw Error('undo');
      log('PASS move and undo');
      await run("hit('项目任务')");await pause();
      if(!await run("!!document.querySelector('.today-page')"))throw Error('project tab');
      await run("hit('我的日程')");await pause();
      await run("hit('日历')");await pause();
      await shot('calendar');
      if(!await run("!!document.querySelector('.daily-count')"))throw Error('month');
      await run("hit('日')");await pause();
      await run("document.querySelector('.scale-track button').click()");await pause();
      await run("hit('取消')");await pause();
      await run("hit('今日')");await pause();
      log('PASS project tab and calendar');
      win.setSize(1360,860);
      await shot('board');
      win.setSize(860,650);await shot('compact');
      web.once('did-finish-load',async()=>{
        await pause();
        const persisted=await run("document.body.innerText.includes('测试备份素材')");
        if(!persisted){stop(1,'FAIL reload');return;}
        log('PASS reload');
        try {
          await run("window.creativeFlowWindow.widgets.command('preferences',{reduce:true,key:'Ctrl+J'})");
          const settings=await run("window.creativeFlowWindow.widgets.get()");
          if(settings.key!=='Ctrl+J')throw Error('two-key shortcut registration');
          log('PASS two-key shortcut registration');
          await run("window.creativeFlowWindow.widgets.command('show')");
          await pause();
          const cards=require('electron').BrowserWindow.getAllWindows().filter(w=>w!==win);
          if(cards.length!==2||cards.some(w=>!w.isVisible()))throw Error('expected two independent widget windows');
          const labels=await Promise.all(cards.map(w=>w.webContents.executeJavaScript("document.querySelector('.deck-bar strong')?.textContent")));
          if(!labels.includes('今日日程')||!labels.includes('修改意见'))throw Error('unexpected widget titles: '+labels);
          const todayCard=cards[labels.indexOf('今日日程')];
          todayCard.setBounds({...todayCard.getBounds(),width:240,height:244});
          await pause();
          if(todayCard.getContentBounds().width!==240)throw Error('widget width did not reach 240');
          for(const zoom of [1,1.25,1.5]){
            todayCard.webContents.setZoomFactor(zoom);
            await pause();
            const layout=await todayCard.webContents.executeJavaScript(`(() => {
              const header=document.querySelector('.deck-bar');
              const title=header.querySelector('strong');
              const icons=[...header.querySelectorAll('.deck-icon')];
              const right=header.getBoundingClientRect().right;
              return icons.length===2 && icons.every(icon=>icon.getBoundingClientRect().right<=right)
                && title.getBoundingClientRect().right<=icons[0].getBoundingClientRect().left
                && document.querySelector('.deck-body').scrollWidth<=document.querySelector('.deck-body').clientWidth+1
                && getComputedStyle(header.querySelector('.deck-open')).display==='none';
            })()`);
            if(!layout)throw Error('widget layout failed at renderer zoom '+zoom);
          }
          log('PASS widget header and content at 240px with three renderer zoom levels');
          await run("window.creativeFlowWindow.widgets.command('hide')");
          await pause();
          if(cards.some(w=>w.isVisible()))throw Error('widgets still visible');
          stop(0,'PASS independent widget windows and show/hide');
        }catch(error){stop(1,error.stack);}
      });
      web.reload();
    }catch(e){log(await run('document.body.innerText.slice(0,450)'));stop(1,e.stack)}
  });
});
require('./electron/main.cjs');
