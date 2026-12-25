import {useEffect,useRef,useState} from 'react';
import {useResizableWidth} from './ui';
const key='creative-flow-review-notes-width';
export function useReviewPaneWidth(versionId){
 const container=useRef(null),[available,setAvailable]=useState(0);
 const saved=useResizableWidth(key,600,320,720);
 useEffect(()=>{const node=container.current;if(!node)return;const observer=new ResizeObserver(([entry])=>setAvailable(Math.round(entry.contentRect.width)));observer.observe(node);return()=>observer.disconnect();},[versionId]);
 const stacked=available>0&&available<880;
 const max=stacked||!available?720:Math.min(720,available-320);
 const width=Math.min(saved.width,max);
 return {container,stacked,compact:(stacked?available:width)<420,size:{...saved,width,max}};
}
