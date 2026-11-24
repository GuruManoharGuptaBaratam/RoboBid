import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Text, Line } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

type Props={state:any; mode:string; onCell:(x:number,y:number)=>void; onSelect:(kind:string,id:string)=>void; selected:any; speed?:number};
function RobotModel({r,selected,onSelect,speed=1}:any){
 const group=useRef<THREE.Group>(null);
 const target=useRef(new THREE.Vector3(r.x,.2,r.y));
 const initialized=useRef(false);
 useEffect(()=>{target.current.set(r.x,.2,r.y)},[r.x,r.y]);
 useFrame((_,delta)=>{
  if(!group.current)return;
  if(!initialized.current){group.current.position.copy(target.current);initialized.current=true;return;}
  const before=group.current.position.clone();
  group.current.position.lerp(target.current,1-Math.exp(-7*speed*delta));
  const dx=target.current.x-before.x,dz=target.current.z-before.z;
  if(Math.abs(dx)+Math.abs(dz)>.002)group.current.rotation.y=Math.atan2(dx,dz);
 });
 return <group ref={group} onClick={(e)=>{e.stopPropagation();onSelect('robot',r.id)}}>
  <mesh castShadow><boxGeometry args={[.58,.28,.48]}/><meshStandardMaterial color={selected?'#2563eb':'#526b80'} metalness={.35} roughness={.45}/></mesh>
  <mesh position={[0,.17,0]}><cylinderGeometry args={[.17,.2,.08,12]}/><meshStandardMaterial color="#dce6ed"/></mesh>
  {[-.2,.2].map((x:number)=>[-.18,.18].map((z:number)=><mesh key={`${x}-${z}`} position={[x,-.11,z]} rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.09,.09,.07,12]}/><meshStandardMaterial color="#273746"/></mesh>))}
  <mesh position={[0,.31,0]}><sphereGeometry args={[.045,10,8]}/><meshStandardMaterial color={r.battery_pct<20?'#d34c4c':'#4b9b78'} emissive="#163b2a"/></mesh>
  <Text position={[0,.55,0]} fontSize={.19} color="#233343" anchorX="center">{r.id} · {Math.round(r.battery_pct)}%</Text>
 </group>;
}
function WarehouseScene({state,mode,onCell,onSelect,selected,speed=1}:Props){
 const layout:string[]=state?.layout??[]; const h=layout.length,w=layout[0]?.length??0;
 const robots=state?.robots??[],tasks=state?.tasks??[];
 const blocked=useMemo(()=>layout.flatMap((row,y)=>[...row].flatMap((c,x)=>c==='#'?[{x,y}]:[])),[layout]);
 const pick=(e:any,x:number,y:number)=>{e.stopPropagation(); if(mode!=='none')onCell(x,y)};
 return <>
  <ambientLight intensity={1.1}/><directionalLight position={[10,16,8]} intensity={1.6} castShadow/>
  <mesh rotation={[-Math.PI/2,0,0]} position={[w/2-.5,-.08,h/2-.5]} receiveShadow><planeGeometry args={[w,h]}/><meshStandardMaterial color="#e9edf0"/></mesh>
  <Grid position={[w/2-.5,-.055,h/2-.5]} args={[w,h]} cellSize={1} cellThickness={0.5} sectionSize={5} sectionThickness={1} fadeDistance={40} cellColor="#cbd5df" sectionColor="#9aa9b8" />
  {blocked.map(({x,y}:any)=><group key={`rack-${x}-${y}`} position={[x,0,y]}>
   <mesh position={[0,.62,0]} castShadow receiveShadow><boxGeometry args={[.86,1.25,.86]}/><meshStandardMaterial color="#8495a5"/></mesh>
   {[.25,.65,1.05].map(z=><mesh key={z} position={[0,z,.445]}><boxGeometry args={[.9,.035,.05]}/><meshStandardMaterial color="#d6a45c"/></mesh>)}
  </group>)}
  {layout.map((row,y)=>[...row].map((c,x)=>c!=='#'?<mesh key={`cell-${x}-${y}`} position={[x,-.005,y]} onClick={(e)=>pick(e,x,y)}><boxGeometry args={[.94,.035,.94]}/><meshStandardMaterial color={c==='P'?'#f7e7bc':c==='D'?'#d5eadb':'#f6f7f8'}/></mesh>:null))}
  {robots.map((r:any)=><RobotModel key={r.id} r={r} speed={speed} selected={selected?.kind==='robot'&&selected.id===r.id} onSelect={onSelect}/>)}
  {tasks.map((t:any)=><group key={t.id}>
   <mesh position={[t.px,.16,t.py]} onClick={(e)=>{e.stopPropagation();onSelect('task',t.id)}}><cylinderGeometry args={[.2,.2,.3,6]}/><meshStandardMaterial color={t.status==='completed'?'#8c9a9f':t.status==='unassigned'?'#d99b3c':'#4c80b5'} emissive="#382710" emissiveIntensity={.08}/></mesh>
   <mesh position={[t.dx,.12,t.dy]} onClick={(e)=>{e.stopPropagation();onSelect('task',t.id)}}><coneGeometry args={[.2,.34,4]}/><meshStandardMaterial color={t.status==='completed'?'#9ba7a9':'#5c9c78'}/></mesh>
   <Text position={[t.px,.48,t.py]} fontSize={.16} color="#283b4b" anchorX="center">{t.id}</Text>
  </group>)}
  {robots.filter((r:any)=>r.route_path?.length>1).map((r:any)=><Line key={`route-${r.id}`} points={r.route_path.map((p:number[])=>new THREE.Vector3(p[0],.07,p[1]))} color={selected?.id===r.id?'#2563eb':'#7794aa'} lineWidth={2}/>)}
  <OrbitControls makeDefault target={[w/2,0,h/2]} maxPolarAngle={Math.PI/2.05} minDistance={5} maxDistance={35}/>
 </>}
export default function Arena(props:Props){return <div className="arena3d"><Canvas shadows camera={{position:[12,15,16],fov:42}}><WarehouseScene {...props}/></Canvas><div className="arena-hint">Drag to orbit · Scroll to zoom · Right-drag to pan · Robot motion interpolated</div></div>}
