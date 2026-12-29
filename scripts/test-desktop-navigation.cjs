const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [executable, reportDir, playwrightPath] = process.argv.slice(2);
if (!executable || !reportDir) {
  throw Error('Usage: node scripts/test-desktop-navigation.cjs <Windows executable> <report directory> [playwright-core directory]');
}
const { _electron } = require(playwrightPath ? path.resolve(playwrightPath) : 'playwright-core');
const report = path.resolve(reportDir);
const compactWidth=64, expandedWidth=132;
fs.mkdirSync(report, { recursive: true });

async function test() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'creativeflow-071-navigation-'));
  const desktop = await _electron.launch({
    executablePath: path.resolve(executable),
    env: { ...process.env, CREATIVEFLOW_TEST_PROFILE: profile }
  });
  const results = [];
  const pass = description => {
    results.push(description);
    console.log('PASS '+description);
  };
  try {
    const page = await desktop.firstWindow();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const rail = page.locator('.navrail');
    const toggle = rail.locator('.nav-toggle');
    const feedback = page.locator('.feedback-center');
    const screenshot = name => page.screenshot({ path: path.join(report, name+'.png') });
    const waitWidth = width => page.waitForFunction(width=>{
      const nav=document.querySelector('.navrail');
      const highlight=nav.querySelector('.active .nav-highlight');
      return Math.abs(nav.getBoundingClientRect().width-width)<0.01
        && highlight && !highlight.getAnimations().some(animation=>animation.playState==='running');
    },width);
    const readPositions = () => rail.evaluate(node => {
      const icons = Array.from(node.querySelectorAll('button > .icon'), icon => {
        const rect = icon.getBoundingClientRect();
        return [rect.x+rect.width/2, rect.y+rect.height/2];
      });
      const active = node.querySelector('button[aria-current="page"]');
      const marker = getComputedStyle(active,'::before');
      const rect = active.getBoundingClientRect();
      return { icons, mark: [rect.left+parseFloat(marker.left),rect.top+parseFloat(marker.top)], active: active.getAttribute('aria-label') };
    });
    const readLayout = () => rail.evaluate(node => {
      const rows=Array.from(node.querySelectorAll('button'), button=>button.getBoundingClientRect());
      const active=node.querySelector('[aria-current="page"]');
      const row=active.getBoundingClientRect();
      const plate=active.querySelector('.nav-highlight');
      const bounds=plate.getBoundingClientRect();
      const icon=active.querySelector('.icon').getBoundingClientRect();
      const label=active.querySelector('.nav-label-expanded').getBoundingClientRect();
      const compact=getComputedStyle(active,'::after');
      return {
        heights:rows.map(rect=>rect.height),
        mainGaps:rows.slice(1,5).map((rect,index)=>rect.top-rows[index].bottom),
        bottomGap:rows.at(-1).top-rows.at(-2).bottom,
        hitWidth:row.width, plateWidth:bounds.width, plateHeight:bounds.height,
        roomAfterPlate:node.getBoundingClientRect().right-bounds.right,
        plateBottom:bounds.bottom-row.top, plateCenter:bounds.top+bounds.height/2,
        iconCenter:icon.top+icon.height/2, labelCenter:label.top+label.height/2,
        horizontalGap:label.left-icon.right,
        verticalGap:row.top+parseFloat(compact.top)-icon.bottom,
        labelBottom:parseFloat(compact.top)+parseFloat(compact.lineHeight),
        rowBackground:getComputedStyle(active).backgroundColor, plateBackground:getComputedStyle(plate).backgroundColor
      };
    });
    const checkSpacing = layout => {
      assert.ok(layout.heights.every(height=>height===46));
      assert.deepEqual(layout.mainGaps,[4,4,4,4]);
      assert.equal(layout.bottomGap,4);
      assert.ok(layout.hitWidth>layout.plateWidth);
      assert.equal(layout.rowBackground,'rgba(0, 0, 0, 0)');
      assert.notEqual(layout.plateBackground,layout.rowBackground);
    };
    const samePositions = (before, after) => {
      assert.equal(after.active, before.active);
      assert.equal(after.icons.length, before.icons.length);
      const delta = [...before.icons, before.mark].map(([x,y],index) => {
        const [newX,newY] = [...after.icons, after.mark][index];
        return Math.max(Math.abs(x-newX),Math.abs(y-newY));
      });
      assert.ok(delta.every(value=>value<0.15), 'Maximum icon or marker displacement '+Math.max(...delta));
    };
    await rail.waitFor();
    const welcome = page.getByRole('button',{name:'先使用本地项目',exact:true});
    if (await welcome.isVisible()) await welcome.click();
    await desktop.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows().find(window=>window.isVisible());
      win.unmaximize();
      win.setSize(1560,930);
    });
    await page.waitForFunction(()=>window.innerWidth>=1280);
    await page.evaluate(()=>{
      const key='creative-flow-db-v2';
      const sample=JSON.parse(localStorage.getItem(key));
      const list=sample.projects[0].tasks[0].versions[0].lists[0];
      for(let index=0;index<45;index++) list.items.push({
        id:'nav-check-'+index,text:'导航测试示例意见 '+(index+1),time:'00:12',done:false,status:'todo'
      });
      localStorage.setItem(key,JSON.stringify(sample));
    });
    await page.reload();
    await rail.getByRole('button',{name:'修改意见',exact:true}).click();
    await feedback.waitFor();
    const status=feedback.getByRole('button',{name:'完成状态',exact:true});
    await status.click();
    await page.getByRole('option',{name:'全部意见',exact:true}).click();
    await waitWidth(expandedWidth);
    const expanded=await readPositions();
    assert.equal(expanded.icons.length,7);
    const wideLayout=await readLayout();
    checkSpacing(wideLayout);
    assert.equal(wideLayout.plateWidth,116);
    assert.equal(wideLayout.plateHeight,34);
    assert.equal(wideLayout.roomAfterPlate,8);
    assert.ok(Math.abs(wideLayout.plateCenter-wideLayout.iconCenter)<0.15);
    assert.ok(Math.abs(wideLayout.labelCenter-wideLayout.iconCenter)<0.15);
    assert.equal(wideLayout.horizontalGap,8);
    await screenshot('导航展开');

    const trace = (target, reverseAfter) => toggle.evaluate(async (button,{target,reverseAfter}) => {
      const node=button.closest('.navrail');
      const initial=node.getBoundingClientRect().width;
      const positions=()=>{
        const active=node.querySelector('[aria-current="page"]');
        const rect=active.getBoundingClientRect();
        const marker=getComputedStyle(active,'::before');
        return [...Array.from(node.querySelectorAll('button>.icon'), icon=>{
          const bounds=icon.getBoundingClientRect();
          return [bounds.x+bounds.width/2,bounds.y+bounds.height/2];
        }),[rect.left+parseFloat(marker.left),rect.top+parseFloat(marker.top)]];
      };
      const points=positions();
      const samples=[];
      const plates=[];
      const plate=node.querySelector('[aria-current="page"] .nav-highlight');
      let maxDrift=0;
      let reversedAt=null;
      const start=performance.now();
      button.focus();
      button.click();
      return new Promise(resolve=>{
        function inspect(now){
          const width=node.getBoundingClientRect().width;
          samples.push(width);
          const {width:plateWidth,height:plateHeight}=plate.getBoundingClientRect();
          plates.push([plateWidth,plateHeight]);
          positions().forEach(([x,y],index)=>{
            maxDrift=Math.max(maxDrift,Math.abs(x-points[index][0]),Math.abs(y-points[index][1]));
          });
          if(reverseAfter&&reversedAt===null&&now-start>=reverseAfter&&Math.abs(width-initial)>2&&Math.abs(width-target)>2){
            reversedAt=width;
            button.click();
          }
          const goal=reverseAfter?initial:target;
          if(now-start>440||(!reverseAfter||reversedAt!==null)&&now-start>45&&Math.abs(width-goal)<0.1){
            resolve({samples,plates,reversedAt,maxDrift,focused:document.activeElement===button,width});
          } else requestAnimationFrame(inspect);
        }
        requestAnimationFrame(inspect);
      });
    },{target,reverseAfter});

    const hasIntermediateWidth=({samples})=>samples.some(width=>width>compactWidth+2&&width<expandedWidth-2);
    const close=await trace(compactWidth);
    assert.ok(hasIntermediateWidth(close));
    assert.ok(close.plates.some(([width,height])=>width>48&&width<116&&height>34&&height<42));
    assert.ok(close.maxDrift<0.15 && close.focused);
    await waitWidth(compactWidth);
    samePositions(expanded,await readPositions());
    const compactLayout=await readLayout();
    checkSpacing(compactLayout);
    assert.equal(compactLayout.plateWidth,48);
    assert.equal(compactLayout.plateHeight,42);
    assert.ok(compactLayout.verticalGap>=3&&compactLayout.verticalGap<=4);
    assert.ok(compactLayout.plateBottom>=compactLayout.labelBottom);
    await screenshot('导航收起');
    const open=await trace(expandedWidth);
    assert.ok(hasIntermediateWidth(open));
    assert.ok(open.plates.some(([width,height])=>width>48&&width<116&&height>34&&height<42));
    assert.ok(open.maxDrift<0.15 && open.focused);
    await waitWidth(expandedWidth);
    samePositions(expanded,await readPositions());
    pass('七个图标和品牌蓝选中标识在展开、收起与逐帧过渡中均保持原坐标');
    pass('主导航宽度从 64 px 平滑切换到 132 px，展开时选中底色右侧留 8 px');
    pass('两态菜单与底部按钮均为 46 px 行高、4 px 行距；展开选中底色垂直居中，收起底色包住短标签，过渡途中宽高都连续变化');

    const pageState=await feedback.evaluate(node=>{
      node.scrollTop=510;
      window.navigationCheckPage=node;
      return {scroll:node.scrollTop,rows:node.querySelectorAll('.feedback-item').length};
    });
    assert.ok(pageState.scroll>0 && pageState.rows>40);
    const reverse=await trace(compactWidth,52);
    assert.ok(reverse.reversedAt>compactWidth && reverse.reversedAt<expandedWidth);
    assert.ok(reverse.maxDrift<0.15 && reverse.focused);
    await waitWidth(expandedWidth);
    assert.equal(await feedback.evaluate(node=>node===window.navigationCheckPage),true);
    assert.equal(await feedback.evaluate(node=>node.scrollTop),pageState.scroll);
    assert.equal(await feedback.locator('.feedback-item').count(),pageState.rows);
    assert.match(await status.innerText(),/全部意见/);
    pass('快速反向切换不中断，当前页面、筛选、滚动位置和切换按钮焦点保留');

    await page.emulateMedia({reducedMotion:'reduce'});
    await toggle.press('Enter');
    await waitWidth(compactWidth);
    samePositions(expanded,await readPositions());
    assert.equal(await page.locator('.app').evaluate(node=>getComputedStyle(node).transitionDuration),'0s');
    await page.reload();
    await waitWidth(compactWidth);
    await rail.getByRole('button',{name:'设置',exact:true}).click();
    const settings=await readPositions();
    await toggle.press('Space');
    await waitWidth(expandedWidth);
    samePositions(settings,await readPositions());
    pass('键盘可切换，减少动态效果时立即到位，重启页面记住所选宽度，底部设置页标识同样对齐');

    await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(window=>window.isVisible()).setSize(1050,800));
    await waitWidth(compactWidth);
    assert.equal(await toggle.count(),0);
    await rail.getByRole('button',{name:'今日',exact:true}).click();
    await page.locator('.daily-shell').waitFor();
    assert.deepEqual(errors,[]);
    pass('窄窗口维持紧凑导航，常用入口正常，运行无界面异常');
  } catch(error) {
    results.push('FAIL '+error.stack);
    throw error;
  } finally {
    await desktop.close();
    fs.writeFileSync(path.join(report,'导航自检.txt'),results.join('\n')+'\n');
  }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
