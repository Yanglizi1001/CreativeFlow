import { PopupMenu } from './WorkflowControls';
import React, { useEffect, useRef, useState } from 'react';
import { countItems } from './data';
import { AcrylicSelect, Button, ExplorerPanel, Icon, Mark, StatusTag, TypeIcon } from './ui';

import {read} from './Daily.jsx';
import {scopeKey,sources,resolve} from './daily.mjs';
import {can as visibleTo} from './collaboration/permissions';
export function TitleBar({ onDaily,onReview,query, setQuery, flow, onSpace, onProject, onTask, menuItems, onClose }) {
  const api = window.creativeFlowWindow;
  const headerRef = useRef(null);
  const [maximized,setMaximized]=useState(false);
  useEffect(()=>{let live=true;const off=api?.onWindowStateChanged?.(state=>{if(live)setMaximized(state.maximized);});api?.getWindowState?.().then(state=>{if(live)setMaximized(state.maximized);}).catch(()=>{});return()=>{live=false;off?.();};},[]);
  useEffect(() => {
    if (!query.trim()) return;
    const close = event => { if (!headerRef.current?.contains(event.target)) setQuery(''); };
    const escape = event => { if (event.key === 'Escape') { event.preventDefault(); setQuery(''); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [query, setQuery]);
  const matches=[];
  if(query.trim()){
    const has=s=>s?.toLowerCase().includes(query.trim().toLowerCase());
    const space=scopeKey(flow.space),options=sources(flow,visibleTo);
    const groups={'日程':[],'项目':[],'任务':[],'修改意见':[]};
    if(space)for(const a of read(space).items){
      const title=resolve(a,options).title;
      if(has(title)||has(a.notes))groups.日程.push([title,a.date||'未定日期',()=>onDaily({space,id:a.id})]);
    }
    for(const p of flow.db.projects.filter(p=>visibleTo(flow,p,'view'))){
      if(has(p.name))groups.项目.push([p.name,'项目',()=>onProject(p.id)]);
      for(const t of p.tasks.filter(t=>visibleTo(flow,t,'view'))){
        if(has(t.name))groups.任务.push([t.name,p.name,()=>onTask(p.id,t.id)]);
        for(const v of t.versions.filter(v=>visibleTo(flow,v,'view'))){
          const hit=v.lists.flatMap(l=>l.items).find(i=>has(i.text));
          if(hit)groups.修改意见.push([hit.text,t.name+' · '+v.name,()=>t.type==='视频'?onReview(p.id,t.id,v.id):onTask(p.id,t.id)]);
        }
      }
    }
    for(const [label,rows] of Object.entries(groups))if(rows.length)matches.push(<section key={label}><strong>{label}</strong>{rows.slice(0,12).map(([title,sub,open],i)=><button key={i} onClick={()=>{open();setQuery('')}}><span>{title}<small>{sub}</small></span><Icon name="chevron"/></button>)}</section>);
  }
  return <header ref={headerRef} className="titlebar">
    <div className="brand"><Mark /><PopupMenu className="brand-menu" label="应用菜单" icon={null} items={menuItems}>创作流<Icon name="down" size={12}/></PopupMenu></div>
    <Button className="space-switch" onClick={onSpace} title="切换空间 / 加入公司">{flow.space?.name||'我的项目'}<Icon name="down" size={12}/></Button>
    <label className="global-search"><Icon name="search" /><input aria-label="全局搜索" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索日程、项目、任务或修改意见…" /></label>
    {query.trim() ? <div className="search-results">{matches}{!matches.length ? <p>没有匹配的项目、任务或修改意见</p> : null}<button onClick={()=>setQuery('')}>关闭搜索</button></div> : null}<div className="window-controls"><button title="最小化到任务栏" aria-label="最小化到任务栏" onClick={() => api?.minimize()}><WindowGlyph kind="minimize"/></button><button title={maximized?"还原":"最大化"} aria-label={maximized?"还原窗口":"最大化窗口"} onClick={() => api?.toggleMaximize()}><WindowGlyph kind={maximized?"restore":"maximize"}/></button><button className="close" title="关闭窗口" aria-label="关闭窗口" onClick={() => onClose?onClose():api?.close()}><WindowGlyph kind="close"/></button></div>
  </header>;
}

const navItems = [['today', 'home', '今日'], ['projects', 'folder', '项目'], ['review', 'video', '审阅'], ['calendar', 'calendar', '日历'], ['feedback', 'comment', '修改意见']];
function NavButton({ icon, label, compactLabel=label, iconSize=19, ...props }) {
  return <button type="button" title={label} aria-label={label} data-compact-label={compactLabel} {...props}>
    <span className="nav-highlight" aria-hidden="true"/>
    <Icon name={icon} size={iconSize}/>
    <span aria-hidden="true" className="nav-label-expanded">{label}</span>
  </button>;
}

export function NavRail({ view, setView, expanded, canExpand, onToggle }) {
  const toggleLabel=expanded?'收起导航':'展开导航';
  return <aside className="navrail">
    <nav aria-label="主导航">{navItems.map(([id, icon, label])=>
      <NavButton key={id} icon={icon} label={label} className={view===id?'active':''} aria-current={view===id?'page':undefined} onClick={()=>setView(id)}/>
    )}</nav>
    <div className="nav-bottom">
      {canExpand&&<NavButton icon="right" iconSize={17} label={toggleLabel} compactLabel="展开导航" className="nav-toggle" aria-expanded={expanded} onClick={onToggle}/>}
      <NavButton icon="settings" label="设置" aria-current={view==='settings'?'page':undefined} className={`bottom ${view==='settings'?'active':''}`} onClick={()=>setView('settings')}/>
    </div>
  </aside>;
}

export function ProjectExplorer({ flow, query, onNewProject, onNewTask, onProject, onTask }) {
  const projects = flow.db.projects.filter(project => !query || `${project.name} ${project.tasks.map(task => task.name).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <ExplorerPanel id="project-directory" title="项目与任务" storageKey="creative-flow-project-explorer-width" actions={<button title="新建项目" aria-label="新建项目" onClick={onNewProject}><Icon name="plus"/></button>}>
    <div className="explorer-list">{projects.map(project => <section key={project.id} className={flow.active.project?.id === project.id ? 'current' : ''}>
      <button className="project-row" onClick={() => onProject(project.id)}><i style={{ background: project.color }} /><Icon name="folder" /><strong>{project.name}</strong><span>{project.tasks.length}</span></button>
      {flow.active.project?.id === project.id ? <div className="task-tree">{project.tasks.map(task => { const progress = countItems(task); return <button key={task.id} className={flow.active.task?.id === task.id ? 'active' : ''} onClick={() => onTask(project.id, task.id)}><TypeIcon type={task.type} /><span>{task.name}</span><em>{progress.done}/{progress.total}</em></button>; })}<button className="add-tree" onClick={onNewTask}><Icon name="plus" />新增任务</button></div> : null}
    </section>)}</div>
    <Button icon="plus" className="new-project" onClick={onNewProject}>新建项目</Button>
  </ExplorerPanel>;
}

function WindowGlyph({kind}) {
 const paths={minimize:'M1 6.5h10',maximize:'M1.5 1.5h9v9h-9z',restore:'M3.5 3.5v-2h7v7h-2M1.5 3.5h7v7h-7z',close:'m1.5 1.5 9 9m0-9-9 9'};
 return <svg className="window-glyph" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true"><path d={paths[kind]}/></svg>;
}
