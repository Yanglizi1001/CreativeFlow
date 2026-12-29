import {useOpinionSorting,useOpinionSorter,OpinionSortControls,OpinionGroups,OpinionStamp,opinionTimeTitle} from './OpinionSorting';
import { CreateActions } from './WorkflowControls';
import {usePersistentDraft} from './collaboration/drafts';
import {canEditOpinion} from './collaboration/permissions';
import { taskColor } from './calendarLayout';
import { projectColor, readableText } from './colors';
import { Gantt } from './Schedule';
import {useDaily,DailyEditor,range} from './Daily.jsx';
import {resolve,blank,byTime,timeline} from './daily.mjs';
import { MonthCalendar } from './MonthCalendar';
import { taskOnDate, taskPeriod } from './calendarLayout';
import { TaskInspector } from './TaskInspector';
import { ProjectContextDrawer } from './projectViews';
import { useViewState } from './viewState';
import React, { useEffect, useMemo, useState } from 'react';
import { countItems } from './data';
import { dateKey, parseDate, weekBounds, monthCells, shiftDate } from './dates';
import { AcrylicSelect, Breadcrumbs, Button, Check, Icon, OverlayDrawer, StatusTag, TypeIcon, useEscape } from './ui';

const workViews = [
  { value: 'all', label: '全部任务' },
  { value: 'production', label: '制作中' },
  { value: 'modifying', label: '修改中' },
  { value: 'review', label: '审核中' },
  { value: 'delivered', label: '已交付' },
];

function matchesWorkView(task, view) {
  if (view === 'all') return true;
  if (view === 'production') return ['前期策划', '中期拍摄', '后期制作'].includes(task.status);
  if (view === 'modifying') return task.status === '修改中';
  if (view === 'review') return ['内部审核', '客户审核'].includes(task.status);
  return task.status === '已交付';
}

export function TodayView({flow,plan,day,locate,onOpenTask,onReview,onNewProject}){
  const [stage,setStage]=useViewState('TodayView-workView','all');
  const [project,setProject]=useViewState('today-project','');
  const [status,setStatus]=useViewState('today-arranged','');
  const [reverse,sort]=useViewState('today-desc',false);
  const rows=plan.options.map(t=>{
    const p=flow.db.projects.find(p=>p.id===t.projectId),task=p.tasks.find(a=>a.id===t.taskId);
    const linked=plan.items.filter(a=>a.projectId===p.id&&a.taskId===task.id);
    const active=linked.find(a=>a.date===day&&a.state!=='done')||linked.find(a=>a.state!=='done')||linked.at(-1);
    return {p,t,task,linked,active};
  }).filter(({p,task,active})=>(!project||project===p.id)&&matchesWorkView(task,stage)&&(!status||(status==='yes')===!!active))
    .sort((a,b)=>!a.t.due&&!b.t.due?0:!a.t.due?1:!b.t.due?-1:(reverse?-1:1)*a.t.due.localeCompare(b.t.due));
  const count=rows.filter(r=>r.active).length;
  return <main className="page today-page"><div className="project-filters">
    <h2>项目任务</h2>
    <select aria-label="项目筛选" value={project} onChange={e=>setProject(e.target.value)}><option value="">全部项目</option>{flow.db.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <select aria-label="阶段筛选" value={stage} onChange={e=>setStage(e.target.value)}>{workViews.map(w=><option key={w.value} value={w.value}>{w.label}</option>)}</select>
    <select aria-label="安排筛选" value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部安排</option><option value="yes">已安排</option><option value="no">未安排</option></select>
    <button className="button" onClick={()=>sort(!reverse)}>截止日 {reverse?'↓':'↑'}</button>
    <button className="button" onClick={()=>{setProject('');setStage('all');setStatus('')}}>重置</button>
    <Button onClick={()=>onNewProject()}>新建项目</Button></div>
    <table className="delivery"><thead><tr>{['交付任务','阶段','截止日','待处理意见','我的安排','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(({p,t,task,linked,active})=>{
        const v=t.versions.at(-1);
        const add=()=>plan.edit({...blank(day),projectId:p.id,taskId:task.id});
        return <tr key={JSON.stringify([p.id,task.id])}>
          <td><button onClick={()=>onOpenTask(p.id,task.id)}>{p.name}<small>{task.name} {v?.name}</small></button></td>
          <td><StatusTag value={task.status} compact/></td><td>{t.due||'未设置'}</td>
          <td><button onClick={()=>v&&t.video?onReview(p.id,task.id,v.id):onOpenTask(p.id,task.id)}>{v?v.count+' 条 · '+v.name:'无版本'}</button></td>
          <td>{active?<button onClick={()=>locate(active)}>{active.state==='done'?'已完成 · ':''}{active.date||'未定日期'} {active.start}{linked.length>1?' · 共 '+linked.length+' 项':''}</button>:'未安排'}</td>
          <td><button onClick={active?()=>locate(active):add}>{active?'查看日程':day===plan.today?'加入今天':'加入 '+day}</button>
            {active&&<button onClick={add}>再安排一次</button>}</td>
        </tr>
      })}</tbody></table><p>共 {rows.length} 项交付　·　已安排 {count} 项　·　未安排 {rows.length-count} 项</p></main>
}

export function CalendarView({ flow, onNewProject, onNewTask, onOpenTask, monthRequest, clearMonthRequest }) {
  const plan=useDaily(flow);
  const [personal,togglePersonal]=useViewState('daily-calendar-personal',true);
  const [periods,togglePeriods]=useViewState('daily-calendar-periods',true);
  const [deadlines,toggleDeadlines]=useViewState('daily-calendar-deadlines',true);
  const [mode, setMode] = useViewState('CalendarView-mode', 'month');
  const [selectedDate, setSelectedDate] = useState(() => monthRequest || sessionStorage.getItem('calendar-date') || dateKey());
  useEffect(()=>{
    if(!monthRequest)return;
    setMode('month');
    togglePersonal(true);
    clearMonthRequest();
  },[monthRequest]);
  const [drawer, setDrawer] = useState(null);
  useEscape(() => setDrawer(null), Boolean(drawer)&&!plan.draft);
  const tasks = useMemo(() => flow.db.projects.flatMap(project => project.tasks.flatMap(task => {
    const due=task.due||project.due;
    if (!due) return [];
    if (!periods) return deadlines?[{...task,project,start:due,due,name:'截止 · '+task.name}]:[];

    return [{...task,project,due}];
  })), [flow.db.projects,periods,deadlines]);
  useEffect(()=>{if(!drawer||drawer.type==='day')return;const exists=d=>d?.type==='day'||flow.db.projects.some(p=>p.id===d?.projectId&&(d.type==='project'||p.tasks.some(t=>t.id===d.taskId)));if(!exists(drawer)){let back=drawer.back;while(back&&!exists(back))back=back.back;setDrawer(back||null);if(back?.type==='task')flow.selectPath(back);}},[flow.db.projects,drawer]);
  const selectedIso = selectedDate;
  const [weekStart, weekEnd] = weekBounds(selectedIso);
  useEffect(() => { sessionStorage.setItem('calendar-date', selectedDate); }, [selectedDate]);
  const agendaTasks = useMemo(() => tasks.filter(task => mode === 'day' ? taskOnDate(task,selectedIso) : mode === 'week' ? taskPeriod(task).start <= weekEnd && taskPeriod(task).end >= weekStart : task.due?.startsWith(selectedIso.slice(0, 7))).sort((a, b) => (a.due || '').localeCompare(b.due || '')), [tasks, mode, selectedIso]);
  const mine=personal && mode!=='gantt'?plan.items.filter(a=>a.date):[];
  const marks={};
  if(deadlines)for(const t of tasks)marks[t.due]=(marks[t.due]||0)+1;
  function drag(e,a){e.dataTransfer.setData('application/x-daily',a.id)}
  function drop(e,date){
    e.preventDefault();
    const a=mine.find(a=>a.id===e.dataTransfer.getData('application/x-daily'));
    if(a&&date!==a.date)plan.put({...a,date});
  }
  const counts=mine.reduce((c,a)=>{c[a.date]=(c[a.date]||0)+1;return c},{});
  function personalList(from,to=from){
    if(!personal||mode==='gantt')return null;
    const rows=mine.filter(a=>a.date>=from&&a.date<=to).sort((a,b)=>a.date.localeCompare(b.date)||byTime(a,b));
    const scaled=mode==='day'&&!drawer;
    const {first,last,blocks,columns}=timeline(rows);
    return <div className={'daily-agenda'+(scaled?' daily-scale':'')}>
      {from!==to&&<div className="daily-week">{Array.from({length:7},(_,i)=>{
        const date=shiftDate(from,'day',i);
        return <button key={date} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,date)} onClick={()=>{setSelectedDate(date);setMode('day')}}>{date.slice(5)} · {counts[date]||0} 项</button>
      })}</div>}
      <button onClick={()=>plan.edit(blank(from===to?from:selectedDate))}>＋ 新建个人事项</button>
      {scaled&&<div className="scale-track" style={{height:(last-first)*48,minWidth:columns*150+60}}>
        {Array.from({length:last-first},(_,i)=><time style={{top:i*48}} key={i}>{String(first+i).padStart(2,'0')}:00</time>)}
        {blocks.map(({a,lane,top,height})=>{
          const label=range(a)+'　'+resolve(a,plan.options).title;
          return <button key={a.id} title={label} onClick={()=>plan.edit(a)}
            style={{top,height,left:'calc(56px + (100% - 56px) * '+lane/columns+')',width:'calc((100% - 56px) / '+columns+' - 3px)'}}>{a.state==='done'?'✓ ':a.state==='waiting'?'等待 · ':a.state==='active'?'进行中 · ':''}{label}</button>
        })}
      </div>}
      {rows.filter(a=>!scaled||!a.start).map(a=><button key={a.id} draggable onDragStart={e=>drag(e,a)} onClick={()=>plan.edit(a)}>{a.state==='done'?'✓ ':a.state==='waiting'?'等待 · ':a.state==='active'?'进行中 · ':''}{from!==to?a.date.slice(5)+' ':''}{range(a)}　{resolve(a,plan.options).title}</button>)}
    </div>;
  }
  const showTask = (task, back = null) => { flow.selectPath({projectId:task.project.id,taskId:task.id}); setDrawer({type:'task',projectId:task.project.id,taskId:task.id,back}); };
  const showProject = (project, back = null) => setDrawer({type:'project',projectId:project.id,back});
  const backPanel = () => { const previous=drawer?.back; if(previous?.type==='task')flow.selectPath({projectId:previous.projectId,taskId:previous.taskId}); setDrawer(previous||null); };
  const showDetail = task => showTask(task);
  const showDay = day => { if (!day) return; setSelectedDate(day); setDrawer({ type: 'day', day }); };
  return <main className="page calendar-page">
    
    <div className="page-heading"><div><h1>计划</h1><p>以月、周、日查看具体任务和所处阶段。</p></div><div className="heading-actions"><div className="segmented">{[['month', '月'], ['week', '周'], ['day', '日'], ['gantt','甘特']].map(([id, label]) => <button key={id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>{label}</button>)}</div><CreateActions onTask={()=>onNewTask(selectedDate,drawer?.projectId)} onProject={()=>onNewProject(selectedDate)}/></div></div>
    <div className="calendar-toolbar"><Button icon="left" aria-label="上一周期" onClick={() => { setSelectedDate(shiftDate(selectedDate, mode==='gantt'?'month':mode, -1)); setDrawer(null); }} /><strong>{(mode === 'month'||mode==='gantt') ? selectedIso.slice(0, 7) : mode === 'week' ? `${weekStart} — ${weekEnd}` : selectedIso}</strong><Button icon="right" aria-label="下一周期" onClick={() => { setSelectedDate(shiftDate(selectedDate, mode, 1)); setDrawer(null); }} /><Button onClick={() => { setSelectedDate(dateKey()); setDrawer({ type: 'day', day: dateKey() }); }}>今天</Button></div>
    {mode!=='gantt'&&<div className="daily-filters">
      <label><input type="checkbox" checked={personal} onChange={e=>togglePersonal(e.target.checked)}/> 我的日程</label>
      <label><input type="checkbox" checked={periods} onChange={e=>togglePeriods(e.target.checked)}/> 项目排期</label>
      <label><input type="checkbox" checked={deadlines} onChange={e=>toggleDeadlines(e.target.checked)}/> 项目截止日</label>
      {plan.undo&&<button className="button" onClick={()=>plan.save(plan.undo)}>撤销日程变更</button>}
      {plan.error&&<span role="alert">{plan.error}</span>}
    </div>}
    {mode==='week'?personalList(weekStart,weekEnd):mode==='day'||mode==='month'?personalList(selectedDate):null}
    <DailyEditor plan={plan}/>
    {mode === 'gantt' ? <Gantt projects={flow.db.projects} date={selectedDate} onProject={project=>showProject(project)} onTask={(project,task)=>showTask({...task,project})} onOpenTask={onOpenTask}/> : mode === 'month' ? <MonthCalendar marks={marks} drop={personal?drop:null} counts={counts} value={selectedDate} tasks={tasks} selected={selectedDate} onDay={showDay} onDetail={showDetail}/> : <div className="agenda">{agendaTasks.map(task => <button key={`${task.project.id}-${task.id}`} onClick={() => showDetail(task)}><time>{task.realDue?'排期至 ':''}{task.due || '未设日期'}</time><i style={{ background: taskColor(task) }} /><span><strong>{task.name}</strong><small>{task.project.name}</small></span><StatusTag value={task.project.status} kind="project" compact /><StatusTag value={task.status} compact /><Icon name="chevron" /></button>)}{agendaTasks.length === 0 ? <div className="inline-empty">此时段没有项目任务</div> : null}</div>}
    {drawer?.type === 'task' && flow.active.task ? <TaskInspector key={drawer.taskId} flow={flow} onClose={()=>setDrawer(null)} onBack={drawer.back?backPanel:undefined} onProject={()=>showProject(flow.active.project,drawer)}/> : null}
    {drawer?.type === 'project' ? <CalendarDetail selected={drawer} flow={flow} onClose={() => setDrawer(null)} onBack={drawer.back?backPanel:undefined} onInspectTask={(projectId,taskId)=>{const project=flow.db.projects.find(p=>p.id===projectId);const task=project?.tasks.find(t=>t.id===taskId);if(task)showTask({...task,project},drawer);}} /> : null}
    {drawer?.type === 'day' ? <DayPlanDrawer personal={personalList(drawer.day)} day={drawer.day} tasks={tasks.filter(task => taskOnDate(task,drawer.day))} flow={flow} onClose={() => setDrawer(null)} onShowProject={task=>showProject(task.project,drawer)} onShowTask={task=>showTask(task,drawer)} onNewProject={()=>onNewProject(drawer.day)} onNewTask={() => { const ids=[...new Set(tasks.filter(task=>taskOnDate(task,drawer.day)).map(task=>task.project.id))];onNewTask(drawer.day,ids.length===1?ids[0]:undefined); }} /> : null}
  </main>;
}

function DayPlanDrawer({ personal, day, tasks, flow, onClose, onShowProject, onShowTask, onNewProject, onNewTask }) {
  const [versions, setVersions] = useState({});
  return <OverlayDrawer title="今日计划" className="calendar-drawer day-plan-drawer" onClose={onClose}><header><div><h2>{day} · 当日计划</h2><small>共 {new Set(tasks.map(task => task.project.id)).size} 个项目 · {tasks.length} 个任务</small></div><button onClick={onClose} aria-label="关闭"><Icon name="close" /></button></header><div className="day-plan-list">{personal}{tasks.map(task => { const version = task.versions.find(item => item.id === versions[task.id]) || task.versions.at(-1); const progress = countItems(task); return <section key={task.id}><button className="day-project" onClick={() => onShowProject(task)}><span style={{ background: projectColor(task.project), color: readableText(projectColor(task.project)) }}><TypeIcon type={task.project.type} /></span><strong>{task.project.name}</strong><Icon name="chevron" /></button><div className="day-task"><div className="day-task-title"><TypeIcon type={task.type} /><button className="day-task-open" onClick={()=>onShowTask(task)}>{task.name}</button><AcrylicSelect className="compact-version-select" value={version?.id} options={task.versions.map(item => ({ value: item.id, label: item.name }))} label="选择任务版本" onChange={value => setVersions(current => ({ ...current, [task.id]: value }))} /></div><div className="day-task-tags"><StatusTag value={task.project.status} kind="project" compact /><StatusTag value={task.status} compact /></div><p><Icon name="calendar" size={14} />计划完成：{task.realDue || task.due || '未设置'}</p><p><Icon name="list" size={14} />当前版本：{version?.file?.name || version?.name || '尚未建立'}</p><div className="day-progress"><span>任务进度</span><b>{progress.total ? Math.round(progress.done / progress.total * 100) : 0}%</b><i><em style={{ width: `${progress.total ? progress.done / progress.total * 100 : 0}%` }} /></i></div><button className="project-detail-link" onClick={() => onShowProject(task)}>查看项目详情 <Icon name="chevron" size={14} /></button></div></section>; })}{!tasks.length && !personal ? <div className="day-empty"><Icon name="calendar" size={30} /><strong>当天没有项目安排</strong><span>可以新建项目或为当前项目添加任务。</span></div> : null}</div><footer><Button icon="plus" onClick={onNewProject}>新建项目</Button><Button variant="primary" icon="plus" onClick={onNewTask}>新增任务</Button></footer></OverlayDrawer>;
}

function CalendarDetail({ selected, flow, onClose, onBack, onInspectTask }) {
  const project=flow.db.projects.find(p=>p.id===selected.projectId);
  if(!project)return null;
  return <ProjectContextDrawer key={project.id} project={project} flow={flow} onClose={onClose} onDeleted={onClose} onBack={onBack} onInspectTask={onInspectTask}/>;
}

export function FeedbackCenter({ flow, onOpenTask }) {
  const [projectFilter, setProjectFilter] = useViewState('FeedbackCenter-projectFilter', 'all');
  const [taskFilter, setTaskFilter] = useViewState('FeedbackCenter-taskFilter', 'all');
  const [statusFilter, setStatusFilter] = useViewState('FeedbackCenter-statusFilter', 'open');
  const [sortMode, setSortMode] = useViewState('FeedbackCenter-sortMode', 'project');
  const [editor,setEditor,draftError]=usePersistentDraft(`feedback:${flow.space?.id||'personal'}:editor`);
  const [editError,setEditError]=useState('');
  const [sorting,setSorting,sortError]=useOpinionSorting('feedback',flow.space);
  const sortRows=useOpinionSorter(sorting,Boolean(editor));
  const editing=editor?.key||null,editDraft=editor?.text||'';
  const setEditDraft=text=>setEditor(current=>({...current,text}));
  const setEditing=value=>{if(value===null)setEditor(null);};
  const startFeedbackEdit=(group,bundle,item,key)=>{if(!canEditOpinion(flow,bundle.version,item))return;setEditError('');setEditor({key,text:item.text,original:item.text,projectId:group.project.id,taskId:group.task.id,versionId:bundle.version.id,listId:bundle.list.id,itemId:item.id});};
  const commitFeedback=async()=>{
    const value=editor;if(!value)return;const text=value.text.trim();if(!text){setEditError('请输入修改意见，草稿已保留。');return;}
    if(text!==value.original){const result=await flow.editItemAt(value.projectId,value.taskId,value.versionId,value.listId,value.itemId,{text},value.original);if(result===null||result===undefined){setEditError('意见已变化或保存失败，草稿已保留，请核对后重试。');return;}}
    setEditor(current=>current?.key===value.key&&current.text===value.text?null:current);setEditError('');
  };
  const rawGroups = useMemo(() => flow.db.projects.flatMap(project => project.tasks.map(task => ({ project, task, bundles: task.versions.flatMap(version => version.lists.map(list => ({ version, list }))) }))).filter(group => group.bundles.some(bundle => bundle.list.items.length)), [flow.db.projects]);
  const [openGroups, setOpenGroups] = useState(() => new Set(rawGroups.filter(group => group.bundles.some(bundle => bundle.list.items.some(item => !item.done))).map(group => group.task.id)));
  const taskOptions = useMemo(() => [{ value: 'all', label: '全部任务' }, ...flow.db.projects.filter(project => projectFilter === 'all' || project.id === projectFilter).flatMap(project => project.tasks.map(task => ({ value: task.id, label: task.name })))], [flow.db.projects, projectFilter]);
  const groups = useMemo(() => {
    const filtered = rawGroups.filter(group => (projectFilter === 'all' || group.project.id === projectFilter) && (taskFilter === 'all' || group.task.id === taskFilter));
    if (sortMode === 'deadline') filtered.sort((a, b) => (a.task.due || '').localeCompare(b.task.due || ''));
    return filtered;
  }, [rawGroups, projectFilter, taskFilter, sortMode]);
  const toggleGroup = taskId => setOpenGroups(current => { const next = new Set(current); if (next.has(taskId)) next.delete(taskId); else next.add(taskId); return next; });
  return <main className="page feedback-center"><div className="page-heading"><div><h1>修改意见</h1><p>跨项目处理修改意见，完成后直接划掉。</p></div></div>
    {editError||draftError?<p className="space-error" role="alert">{editError||draftError}</p>:null}<div className="feedback-filterbar"><AcrylicSelect value={projectFilter} label="筛选项目" onChange={value => { setProjectFilter(value); setTaskFilter('all'); }} options={[{ value: 'all', label: '全部项目' }, ...flow.db.projects.map(project => ({ value: project.id, label: project.name }))]} /><AcrylicSelect value={taskFilter} label="筛选任务" onChange={setTaskFilter} options={taskOptions} /><AcrylicSelect value={statusFilter} label="完成状态" onChange={setStatusFilter} options={[{ value: 'open', label: '仅看未完成' }, { value: 'all', label: '全部意见' }, { value: 'done', label: '仅看已完成' }]} /><AcrylicSelect value={sortMode} label="排序" onChange={setSortMode} options={[{ value: 'project', label: '按项目排列' }, { value: 'deadline', label: '按截止日期' }]} /></div>
    <OpinionSortControls value={sorting} onChange={setSorting} error={sortError} disabled={Boolean(editor)} scope="feedback"/>
    <div className="feedback-task-groups">{groups.map(group => {
      const allItems = group.bundles.flatMap(bundle => bundle.list.items);
      const done = allItems.filter(item => item.done).length;
      const open = openGroups.has(group.task.id);
      return <section key={group.task.id} className={open ? 'open' : ''}><div className="feedback-task-head"><button className="feedback-toggle" onClick={() => toggleGroup(group.task.id)}><Icon name={open ? 'down' : 'right'} /><span className="task-context"><TypeIcon type={group.task.type} /><span><strong>{group.task.name}</strong><small>{group.project.name} · 截止 {group.task.due || '未设置'}</small></span></span></button><StatusTag value={group.project.status} kind="project" compact /><StatusTag value={group.task.status} compact /><span className="feedback-progress">{done}/{allItems.length}</span><Button className="jump-button" onClick={() => onOpenTask(group.project.id, group.task.id)}>进入任务</Button></div>{open ? <div className="feedback-bundles">{group.task.versions.map(version => {
        const bundle={version,list:{id:version.id,name:"全部清单",items:version.lists.flatMap(list=>list.items.map(item=>({...item,sourceListId:list.id,sourceListName:list.name})))}};
        const visible = sortRows(bundle.list.items.filter(item => item.id===editor?.itemId || statusFilter === 'all' || (statusFilter === 'open' ? !item.done : item.done)),bundle.list.id);
        if (!visible.length) return null;
        return <div className="feedback-bundle" key={bundle.list.id}><header><strong>{bundle.version.name} · {bundle.list.name}</strong><span>{bundle.list.items.filter(item => item.done).length}/{bundle.list.items.length}</span></header><OpinionGroups disabled={Boolean(editor)} entries={visible} value={sorting} onChange={setSorting}>{groupRows=>groupRows.map(item => { const editKey = `${bundle.list.id}-${item.id}`; return <div data-opinion-id={item.id} title={opinionTimeTitle(item)} className={`feedback-item ${item.done ? 'done' : ''}`} key={item.id}><Check disabled={!canEditOpinion(flow,bundle.version,item)} checked={item.done} onChange={() => flow.toggleItemAt(group.project.id, group.task.id, bundle.version.id, item.sourceListId, item.id)} label={item.text} /><time className={!item.time?'general-opinion':''}>{item.time || '整体'}</time>{editing === editKey ? <input autoFocus value={editDraft} onChange={event => setEditDraft(event.target.value)} onBlur={commitFeedback} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur();if(event.key==='Escape')setEditing(null); }} /> : <button disabled={!canEditOpinion(flow,bundle.version,item)} onClick={() => startFeedbackEdit(group,{version:bundle.version,list:{id:item.sourceListId}},item,editKey)}>{item.text}<small className="opinion-source">{item.sourceListName}</small><OpinionStamp item={item} value={sorting}/></button>}<span>{item.done ? '已完成' : '未完成'}</span></div>; })}</OpinionGroups></div>;
      })}</div> : null}</section>;
    })}{groups.length === 0 ? <div className="empty-state"><Icon name="check" size={34} /><h2>没有符合条件的修改意见</h2></div> : null}</div>
  </main>;
}
