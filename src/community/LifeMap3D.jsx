import React,{useMemo} from 'react';
import {Canvas} from '@react-three/fiber';
import {OrbitControls,Html,Line} from '@react-three/drei';
import * as THREE from 'three';
import {statusOf} from './lifemap-data';
import {useI18n} from '../i18n';
const height=(x,z)=>Math.sin(x*.3)*Math.cos(z*.25)*.5;
function Terrain({villages,selected,onSelect}){const{tr}=useI18n();const geometry=useMemo(()=>{const g=new THREE.PlaneGeometry(20,20,32,32);g.rotateX(-Math.PI/2);const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,height(p.getX(i),p.getZ(i)));g.computeVertexNormals();return g},[]);return <><mesh geometry={geometry}><meshStandardMaterial color="#184737" roughness={1} wireframe/></mesh>{villages.map(v=>{const x=(v.x-50)/5,z=(v.y-50)/5;return <group key={v.id} position={[x,height(x,z)+.3,z]}><mesh onClick={()=>onSelect(v)}><sphereGeometry args={[selected.id===v.id ? .24 : .16,16,16]}/><meshStandardMaterial color={statusOf(v).color} emissive={statusOf(v).color} emissiveIntensity={.6}/></mesh><Html position={[0,.6,0]} center><button className="twin-label" onClick={()=>onSelect(v)}>{tr(v.name)}</button></Html></group>})}<Line points={villages.map(v=>{const x=(v.x-50)/5,z=(v.y-50)/5;return [x,height(x,z)+.05,z]})} color="#66a998" lineWidth={1} dashed dashSize={.15} gapSize={.15}/></>}
export default function LifeMap3D(props){return <div className="lifemap-twin"><Canvas camera={{position:[10,13,13],fov:48}} dpr={[1,1.3]} frameloop="demand"><color attach="background" args={['#091b28']}/><ambientLight intensity={2}/><directionalLight position={[4,10,3]} intensity={2}/><Terrain {...props}/><OrbitControls enablePan={false} minDistance={8} maxDistance={35} maxPolarAngle={Math.PI/2.2}/></Canvas></div>}
