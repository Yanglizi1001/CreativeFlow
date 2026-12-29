const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [executable, reportDir, playwrightPath] = process.argv.slice(2);
if (!executable || !reportDir) {
  throw Error('Usage: node scripts/test-desktop-interface.cjs <Windows executable> <report directory> [playwright-core directory]');
}
const { _electron } = require(playwrightPath ? path.resolve(playwrightPath) : 'playwright-core');
const report = path.resolve(reportDir);
fs.mkdirSync(report,{recursive:true});

async function test() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'creativeflow-071-desktop-ui-'));
  const desktop = await _electron.launch({
    executablePath:path.resolve(executable), env:{...process.env,CREATIVEFLOW_TEST_PROFILE:profile}
  });
  const results=[];
  const pass=description=>{results.push(description);console.log('PASS '+description);};
  const errors=[];
  try {
    const page=await desktop.firstWindow();
    page.setDefaultTimeout(4800);
    page.on('pageerror',error=>errors.push(error.message));
    const loc=selector=>page.locator(selector);
    const btn=(name,context=page)=>context.getByRole('button',{name,exact:true});
    const click=(name,context)=>btn(name,context).click();
    const nav=name=>click(name,loc('.navrail'));
    const focused=async control=>{
      const handle=await control.elementHandle();
      await page.waitForFunction(node=>document.activeElement===node,handle);
      await handle.dispose();
    };
    const shot=name=>page.screenshot({path:path.join(report,name+'.png'),animations:'disabled'});
    const resize=(width,height)=>desktop.evaluate(({BrowserWindow},size)=>{
      const win=BrowserWindow.getAllWindows().find(entry=>entry.isVisible());
      win.unmaximize();
      win.setSize(size.width,size.height);
    },{width,height});

    await loc('.daily-shell').waitFor();
    if(await btn('先使用本地项目').isVisible())await click('先使用本地项目');
    await resize(1440,900);
    const date=await page.getByLabel('工作日',{exact:true}).inputValue();
    const shift=n=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
    const monday=-(new Date(date).getUTCDay()+6)%7;
    const rows=[
      ...Array.from({length:7},(_,index)=>({title:'历史事项'+index,date:shift(-1-index*8),state:index===0?'active':'open'})),
      {title:'剪辑审阅',date,start:'09:00',end:'10:30',state:'active'},
      {title:'等待客户',date:shift(-5),state:'waiting',follow:date},
      {title:'未定事项',date:''},
      {title:'完成测试',date,state:'done'}
    ].map((row,index)=>({id:'qa'+index,start:'',end:'',notes:'原备注',kind:'剪辑',priority:'normal',projectId:'',taskId:'',versionId:'',follow:'',state:'open',...row}));
    const scope='creativeflow.daily.v1.local';
    await page.evaluate(({scope,rows})=>localStorage.setItem(scope,JSON.stringify({items:rows,scope,schema:1})),{scope,rows});
    const read=()=>page.evaluate(scope=>JSON.parse(localStorage.getItem(scope)).items,scope);
    await page.reload();
    await loc('.carry-list').waitFor();
    assert.equal(await loc('.carry-list article').count(),5);
    await click('查看全部 7 项');
    assert.equal(await loc('.carry-list article').count(),7);
    assert.ok((await loc('.daily-inbox').innerText()).includes('等待客户'));
    await shot('今日');
    await click('批量安排');
    await page.getByLabel('选择 历史事项0').check();
    await page.getByLabel('选择 历史事项1').check();
    await shot('批量选择');
    await click('安排日期');
    const bulk=page.getByRole('dialog',{name:'批量安排日期'});
    await bulk.getByLabel('批量改期日期').fill(shift(2));
    await click('取消',bulk);
    assert.equal(await loc('.carry-tools strong').innerText(),'已选 2 项');
    assert.deepEqual(await read(),rows);
    await click('安排日期');
    await click('安排所选 2 项',bulk);
    const updated=await read();
    assert.deepEqual(updated.slice(0,2),rows.slice(0,2).map(row=>({...row,date:shift(2)})));
    assert.deepEqual(updated.slice(2),rows.slice(2));
    await click('查看该日');
    assert.equal(await page.getByLabel('工作日',{exact:true}).inputValue(),shift(2));
    assert.equal(await loc('.arrangement-arrived').count(),2);
    await click('撤销改期');
    assert.deepEqual(await read(),rows);
    await click('回到今天');
    await click('批量安排');
    await click('全选 7 项');
    await click('安排日期');
    await bulk.getByLabel('批量改期日期').fill(date);
    await click('安排所选 7 项',bulk);
    assert.equal((await read()).filter(item=>item.date===date&&!['剪辑审阅','完成测试'].includes(item.title)).length,7);
    await click('撤销');
    assert.deepEqual(await read(),rows);
    pass('此前未完成分流与跨月展示，批量选择、全选、取消、跨日改期、查看目标日和两处撤销');

    await click('周');
    assert.equal(await loc('.week-column').count(),7);
    await click('显示已完成');
    assert.ok(await page.getByText('完成测试',{exact:true}).isVisible());
    const destination=loc('.week-column').nth(4);
    await loc('.week-card').filter({hasText:'剪辑审阅'}).dragTo(destination,{
      sourcePosition:{x:3,y:8},targetPosition:{x:20,y:63}
    });
    await page.waitForFunction(({scope,targetDate})=>
      JSON.parse(localStorage.getItem(scope)).items.find(row=>row.title==='剪辑审阅').date===targetDate,
    {scope,targetDate:shift(monday+4)});
    const moved=(await read()).find(row=>row.title==='剪辑审阅');
    if(date!==shift(monday+4))assert.equal(moved.date,shift(monday+4));
    assert.equal(moved.start,'09:00');
    if(date!==shift(monday+4))await click('撤销');
    assert.deepEqual(await read(),rows);
    await shot('周看板');
    await click('下一周');
    await loc('.week-add').first().click();
    assert.equal(await page.getByLabel('工作日期').inputValue(),shift(monday+7));
    await click('取消');
    await click('月历');
    await loc('.range-calendar').waitFor();
    await click('返回上一页');
    assert.equal(await loc('.week-column').first().getAttribute('aria-label'),shift(monday+7)+' 日程');
    await click('回到本周');
    await loc('.week-date').nth(2).click();
    assert.equal(await page.getByLabel('工作日',{exact:true}).inputValue(),shift(monday+2));
    pass('周看板拖动和撤销、跨年、指定日期新建、月历往返和从周进入选中日');

    await click('项目任务');
    await loc('.today-page').waitFor();
    await nav('项目');
    await loc('.project-delivery-table').waitFor();
    const directoryToggle=btn('项目目录',loc('.workspace-path'));
    const directory=loc('#project-directory');
    const mainSurface=loc('.main-surface');
    const railRight=()=>loc('.navrail').evaluate(el=>el.getBoundingClientRect().right);
    const mainLeft=()=>mainSurface.evaluate(el=>el.getBoundingClientRect().left);
    assert.equal(await directoryToggle.getAttribute('aria-expanded'),'false');
    assert.equal(await loc('.explorer.collapsed').count(),0);
    assert.equal(await mainLeft(),await railRight());
    const directoryButtonBox=await directoryToggle.boundingBox();
    await directoryToggle.click();
    await directory.waitFor();
    assert.equal(await directoryToggle.getAttribute('aria-expanded'),'true');
    assert.deepEqual(await directoryToggle.boundingBox(),directoryButtonBox);
    assert.ok(await mainLeft()>await railRight());
    await shot('项目目录展开');
    await directoryToggle.click();
    await directory.waitFor({state:'hidden'});
    assert.deepEqual(await directoryToggle.boundingBox(),directoryButtonBox);
    await focused(directoryToggle);
    assert.equal(await mainLeft(),await railRight());
    pass('项目目录开关在路径栏固定，展开和收起命中位置一致，收起后主区域贴齐导航栏');
    const project=loc('.delivery-row').filter({has:loc('.delivery-toggle')}).first();
    await project.locator('.delivery-toggle').click();
    await loc('.delivery-task-list').waitFor();
    assert.ok(await loc('.delivery-task').count()>0);
    await shot('项目');
    await click('进入审阅',loc('.delivery-task').filter({has:btn('进入审阅')}).first());
    const workspace=loc('.review-workspace');
    const pane=loc('.review-notes');
    const video=loc('.review-player video');
    await video.waitFor();
    await page.waitForFunction(()=>document.querySelector('.review-player video')?.readyState>=2);
    await click('返回上一页');
    assert.ok(await loc('.delivery-task-list').isVisible());
    await click('进入审阅',loc('.delivery-task').filter({has:btn('进入审阅')}).first());
    await page.waitForFunction(()=>document.querySelector('.review-player video')?.readyState>=2);
    pass('项目表展开任务、从项目进入正确视频审阅并返回原展开状态');

    const reviewDirectoryToggle=btn('审阅目录',loc('.workspace-path'));
    const reviewDirectory=loc('#review-directory');
    const reviewCenter=loc('.review-center-page');
    await click('审阅中心',loc('.breadcrumbs'));
    await reviewCenter.waitFor();
    assert.equal(await reviewDirectoryToggle.getAttribute('aria-expanded'),'false');
    assert.equal(await loc('.explorer.collapsed').count(),0);
    assert.equal(await mainLeft(),await railRight());
    const reviewDirectoryButtonBox=await reviewDirectoryToggle.boundingBox();
    await shot('审阅中心目录收起');
    await reviewDirectoryToggle.click();
    await reviewDirectory.waitFor();
    assert.deepEqual(await reviewDirectoryToggle.boundingBox(),reviewDirectoryButtonBox);
    assert.ok(await mainLeft()>await railRight());
    await reviewDirectory.locator('.task-tree button').first().click();
    await page.waitForFunction(()=>document.querySelector('.review-player video')?.readyState>=2);
    assert.equal(await reviewDirectoryToggle.getAttribute('aria-expanded'),'true');
    assert.deepEqual(await reviewDirectoryToggle.boundingBox(),reviewDirectoryButtonBox);
    const notesToggle=workspace.locator('.review-notes-toggle');
    const notesExpandedBefore=await notesToggle.getAttribute('aria-expanded');
    await shot('视频审阅目录展开');
    await reviewDirectoryToggle.click();
    await reviewDirectory.waitFor({state:'hidden'});
    assert.equal(await mainLeft(),await railRight());
    assert.equal(await notesToggle.getAttribute('aria-expanded'),notesExpandedBefore);
    assert.deepEqual(await reviewDirectoryToggle.boundingBox(),reviewDirectoryButtonBox);
    await focused(reviewDirectoryToggle);
    pass('审阅中心和视频审阅共用固定的顶部目录按钮，跨页保留开合状态，收起后没有空栏，修改意见栏独立');

    const moreReviewActions=btn('审阅更多操作',loc('.review-head-actions'));
    const assertReviewActionOrder=()=>loc('.review-head-actions').evaluate(toolbar=>{
      const buttons=[...toolbar.querySelectorAll(':scope > button')];
      const last=buttons.at(-1);
      const end=last.getBoundingClientRect();
      const header=toolbar.closest('.review-workspace-head').getBoundingClientRect();
      const visuallyLast=buttons.slice(0,-1).every(button=>{
        const other=button.getBoundingClientRect();
        return other.top<end.top-1||Math.abs(other.top-end.top)<1&&other.right<end.left;
      });
      return last.getAttribute('aria-label')==='审阅更多操作'
        && buttons[0].getAttribute('aria-label')==='审阅版本操作'
        && buttons[1].textContent.trim()==='新增版本'
        && end.right<=header.right && visuallyLast;
    });
    assert.ok(await assertReviewActionOrder());
    await moreReviewActions.click();
    const reviewMenu=page.getByRole('menu',{name:'审阅更多操作'});
    await reviewMenu.waitFor();
    assert.deepEqual(await reviewMenu.getByRole('menuitem').allTextContents(),['新增视频任务','新建项目']);
    await page.keyboard.press('Escape');
    await reviewMenu.waitFor({state:'hidden'});
    await focused(moreReviewActions);
    await shot('审阅更多操作');

    const background=await loc('.review-player-column').evaluate(el=>getComputedStyle(el).backgroundColor);
    const notesWidth=()=>pane.evaluate(el=>Math.round(el.getBoundingClientRect().width));
    const before=await notesWidth();
    const videoWidthBefore=await loc('.review-player').evaluate(el=>el.clientWidth);
    await video.evaluate(el=>{
      window.originalReviewVideo=el;
      el.currentTime=el.duration*0.2;
    });
    await loc('.review-player-controls select').selectOption('1.25');
    await click('切换静音',loc('.review-player'));
    await click('播放',loc('.review-player'));
    const time=await video.evaluate(el=>el.currentTime);
    await click('进入专注模式');
    await page.waitForFunction(()=>Math.round(document.querySelector('.review-notes').getBoundingClientRect().width)===0);
    assert.equal(await loc('.review-player-column').evaluate(el=>getComputedStyle(el).backgroundColor),background);
    assert.ok(await loc('.review-player').evaluate(el=>el.clientWidth)>videoWidthBefore);
    assert.ok(await video.evaluate((el,time)=>window.originalReviewVideo===el&&!el.paused&&el.currentTime>=time&&el.playbackRate===1.25&&el.muted,time));
    await shot('审阅专注模式');
    await click('退出专注模式');
    await page.waitForFunction(width=>Math.round(document.querySelector('.review-notes').getBoundingClientRect().width)===width,before);
    assert.ok(await video.evaluate(el=>el===window.originalReviewVideo));
    await click('暂停',loc('.review-player'));
    await click('添加修改意见');
    const input=page.getByRole('textbox',{name:'修改意见内容'});
    await input.fill('专注模式测试草稿');
    await click('进入专注模式');
    await workspace.locator('.review-notes-toggle').click();
    assert.equal(await input.inputValue(),'专注模式测试草稿');
    await click('退出专注模式');
    assert.equal(await input.inputValue(),'专注模式测试草稿');
    pass('专注模式浅色背景、播放连续、画面展宽、退出恢复尺寸与意见草稿');

    const list=page.getByRole('list',{name:'修改意见列表'});
    const initial=await list.getByRole('listitem').count();
    const markers=loc('.timeline-marker');
    const initialMarkers=await markers.count();
    const testNotes=['时间点自检意见一','时间点自检意见二'];
    const savedNotice=page.getByText('修改意见已添加',{exact:true});
    for(const [index,note] of testNotes.entries()){
      await savedNotice.waitFor({state:'hidden'});
      await input.fill(note);
      if(index===0)await click('添加');
      else await input.press('Control+Enter');
      await savedNotice.waitFor();
      assert.equal(await list.getByText(note,{exact:true}).count(),1);
      assert.equal(await list.getByRole('listitem').count(),initial+index+1);
      assert.equal(await markers.count(),initialMarkers+index+1);
      await focused(input);
      assert.equal(await input.inputValue(),'');
    }
    await click('整体意见',loc('.review-composer'));
    await input.fill('整体自检意见');
    await input.press('Control+Enter');
    await list.getByText('整体自检意见',{exact:true}).waitFor();
    assert.equal(await markers.count(),initialMarkers+2);
    await focused(input);
    await shot('添加意见即时刷新');
    await input.press('Escape');
    await page.emulateMedia({reducedMotion:'reduce'});
    for(const zoom of [1.25,1.5]){
      await desktop.evaluate(({BrowserWindow},factor)=>BrowserWindow.getAllWindows().find(win=>win.isVisible()).webContents.setZoomFactor(factor),zoom);
      await page.waitForFunction(()=>document.querySelector('.review-workspace').clientWidth<=window.innerWidth);
      assert.ok(await assertReviewActionOrder());
      await click('进入专注模式');
      assert.ok(await workspace.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await click('退出专注模式');
      assert.ok(await btn('添加修改意见').isVisible());
      if(zoom===1.5){
        const playerWidth=()=>loc('.review-player-column').evaluate(el=>el.clientWidth);
        const beforeDirectory=await playerWidth();
        await reviewDirectoryToggle.click();
        assert.equal(await reviewDirectory.evaluate(el=>getComputedStyle(el).position),'absolute');
        assert.equal(await playerWidth(),beforeDirectory);
        await reviewDirectory.locator('.project-row').first().focus();
        await page.keyboard.press('Escape');
        await reviewDirectory.waitFor({state:'hidden'});
        await focused(reviewDirectoryToggle);
      }
    }
    await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(win=>win.isVisible()).webContents.setZoomFactor(1));
    pass('125% 和 150% 界面缩放下专注模式可进入和退出，未出现横向溢出');
    pass('窄布局的审阅目录覆盖打开，不挤压播放器，Esc 关闭后恢复按钮焦点');
    pass('审阅更多操作在宽窗与缩放换行时均位于末端，版本操作保持相邻，菜单内容和返回焦点一致');
    await nav('修改意见');
    await page.getByRole('heading',{name:'修改意见',exact:true}).waitFor();
    await nav('设置');
    assert.match(await loc('.version-info').innerText(),/创作流CreativeFlow.*0\.8\.0/);
    pass('添加按钮和 Ctrl+Enter 即时刷新列表、时间线和合计，整体意见无时间点，编辑焦点保持');

    const spaceButton=btn('管理公司连接');
    await spaceButton.click();
    const space=page.getByRole('dialog',{name:'切换空间'});
    const address=space.getByLabel('协作主机地址');
    await address.fill('https://test.invalid:47840');
    await address.press('Control+a');
    assert.equal(await address.evaluate(el=>el.selectionEnd-el.selectionStart),await address.inputValue().then(value=>value.length));
    await page.keyboard.press('Escape');
    await space.waitFor({state:'hidden'});
    await focused(spaceButton);
    const exported=path.join(profile,'验证备份.json');
    await desktop.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath});},exported);
    await click('导出 JSON');
    await page.getByText(/备份已导出|已导出备份/).waitFor();
    assert.ok(JSON.parse(fs.readFileSync(exported,'utf8')).projects.length);
    pass('设置页、公司空间表单输入及返回焦点、本地项目备份写入隔离目录');

    if(await btn('显示小组件').count()){
      await page.evaluate(()=>window.creativeFlowWindow.widgets.command('preferences',{reduce:true,autoHide:false}));
      await click('显示小组件');
      await btn('收起小组件').waitFor();
      const visibleWidgets=()=>desktop.evaluate(async({BrowserWindow})=>{
        const windows=BrowserWindow.getAllWindows().filter(win=>win.isVisible()&&win.webContents.getURL().includes('#/widgets'));
        return Promise.all(windows.map(win=>win.webContents.executeJavaScript("document.querySelector('.deck-bar strong')?.textContent")));
      });
      let labels=[];
      for(let attempt=0;attempt<20&&!labels.includes('修改意见');attempt++){
        labels=await visibleWidgets();
        if(!labels.includes('修改意见'))await new Promise(resolve=>setTimeout(resolve,150));
      }
      assert.deepEqual(labels.sort(),['今日日程','修改意见'].sort());
      await click('收起小组件');
      await btn('显示小组件').waitFor();
      pass('Windows 日程和意见小组件可独立显示与收起');
    }

    await resize(920,740);
    await page.waitForFunction(()=>window.innerWidth<1050);
    await nav('项目');
    await directoryToggle.click();
    assert.equal(await directory.evaluate(el=>getComputedStyle(el).position),'absolute');
    assert.equal(await mainLeft(),await railRight());
    await shot('窄窗项目目录');
    await directory.locator('.project-row').first().focus();
    await page.keyboard.press('Escape');
    await directory.waitFor({state:'hidden'});
    await focused(directoryToggle);
    pass('窄窗口项目目录在内容上方打开，表格宽度保持，Esc 关闭并恢复开关焦点');
    await nav('今日');
    await click('我的日程');
    assert.equal(await loc('.schedule-strip button').count(),7);
    assert.ok(await loc('.schedule-nav').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(await btn('展开待处理').isVisible())await click('展开待处理');
    await loc('.daily-inbox').waitFor();
    await shot('窄窗口');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await loc('.navrail button').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    pass('窄窗日期和待处理、系统减少动态效果、全程无界面运行错误');

    await resize(1440,900);
    await nav('项目');
    await click('新建项目',loc('.level-heading'));
    const newProject=page.getByRole('dialog',{name:'新建项目',exact:true});
    const projectName='桌面自检项目';
    const taskName='桌面自检短片';
    await newProject.getByLabel('项目名称').fill(projectName);
    await newProject.getByLabel('首个任务').fill(taskName);
    await click('创建',newProject);
    await newProject.waitFor({state:'hidden'});
    const search=page.getByRole('textbox',{name:'全局搜索'});
    await search.fill(projectName);
    await loc('.search-results').getByRole('button',{name:new RegExp(projectName)}).click();
    await loc('.project-detail-main').waitFor();
    await nav('项目');
    await click('展开'+projectName+'任务');
    const newTask=loc('.delivery-task').filter({hasText:taskName});
    await click('进入审阅',newTask);
    await click('新增版本',loc('.review-head-actions'));
    const version=page.getByRole('dialog',{name:'新增版本',exact:true});
    const mediaFile=path.resolve(__dirname,'../src/assets/demo-review.webm');
    await desktop.evaluate(({dialog},filePath)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[filePath]});},mediaFile);
    await click('选择文件',version);
    await version.getByText('demo-review.webm',{exact:true}).waitFor();
    const versionName='自检交付版';
    await version.getByLabel('版本名称').fill(versionName);
    await click('创建版本',version);
    await version.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.review-player video')?.readyState>=2);
    await click('审阅版本操作');
    await page.getByRole('menuitem',{name:'删除当前版本'}).click();
    const deletion=page.getByRole('dialog',{name:'删除版本「'+versionName+'」'});
    await click('删除版本',deletion);
    await deletion.waitFor({state:'hidden'});
    await click('审阅版本操作');
    await page.getByRole('menuitem',{name:'版本回收站'}).click();
    await click('恢复版本');
    await page.getByText('没有可查看的已删除版本。',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await click('选择审阅版本');
    await page.getByRole('option',{name:versionName,exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.review-player video')?.readyState>=2);
    assert.deepEqual(errors,[]);
    pass('新建项目与任务、全局搜索、添加本地媒体版本、删除并从版本回收站恢复播放');
  } catch (error) {
    results.push('FAIL '+error.stack);
    throw error;
  } finally {
    await desktop.close();
    fs.writeFileSync(path.join(report,'桌面交互自检.txt'),results.join('\n')+'\n');
  }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
