// In-memory stand-in for Firestore, kept in localStorage so pages in the same browser context share it.
const KEY='fake-firestore';
const listeners=new Set();
const read=()=>JSON.parse(localStorage.getItem(KEY)||'{}');
const write=o=>{ localStorage.setItem(KEY,JSON.stringify(o)); setTimeout(()=>listeners.forEach(f=>f()),0); };
addEventListener('storage',e=>{ if(e.key===KEY) listeners.forEach(f=>f()); });
export function getFirestore(){ return {}; }
export function doc(db,col,id){ return { path:col+'/'+id }; }
export class FieldPath{ constructor(...p){ this.p=p; } }
export function deleteField(){ return { __del:true }; }
export async function setDoc(ref,data){ const o=read(); o[ref.path]=JSON.parse(JSON.stringify(data)); write(o); }
export async function updateDoc(ref,...args){
  const o=read(), d=o[ref.path]; if(!d) throw new Error('not-found');
  for(let i=0;i<args.length;i+=2){ const k=args[i], v=args[i+1], p=k instanceof FieldPath?k.p:String(k).split('.'); let t=d;
    for(let j=0;j<p.length-1;j++){ if(!t[p[j]]||typeof t[p[j]]!=='object') t[p[j]]={}; t=t[p[j]]; }
    if(v && v.__del) delete t[p[p.length-1]]; else t[p[p.length-1]]=v; }
  write(o);
}
export function onSnapshot(ref,cb){
  const fire=()=>{ const d=read()[ref.path]; cb({ exists:()=>!!d, data:()=>JSON.parse(JSON.stringify(d||{})) }); };
  listeners.add(fire); setTimeout(fire,0); return ()=>listeners.delete(fire);
}
