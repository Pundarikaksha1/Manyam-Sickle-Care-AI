import { useI18n } from "./i18n";
import React, { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
function Cell({
  sickle,
  playing,
  rotation,
  zoom
}) {
  const ref = useRef();
  const geometry = useMemo(() => {
    if (sickle) {
      const shape = new THREE.Shape();
      shape.moveTo(-1.5, 0);
      shape.bezierCurveTo(-.7, -.55, .8, -.5, 1.5, .8);
      shape.bezierCurveTo(1.1, -1, -.9, -1.4, -1.5, 0);
      return new THREE.ExtrudeGeometry(shape, {
        depth: .22,
        bevelEnabled: true,
        bevelSize: .12,
        bevelThickness: .12,
        bevelSegments: 8,
        steps: 1
      });
    }
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const r = i / 48 * 1.25;
      const t = r / 1.25;
      const h = .13 + .35 * Math.sin(Math.PI * t);
      points.push(new THREE.Vector2(r, h * Math.sqrt(Math.max(0, 1 - t * t))));
    }
    for (let i = 48; i >= 0; i--) {
      const r = i / 48 * 1.25;
      const t = r / 1.25;
      const h = .13 + .35 * Math.sin(Math.PI * t);
      points.push(new THREE.Vector2(r, -h * Math.sqrt(Math.max(0, 1 - t * t))));
    }
    return new THREE.LatheGeometry(points, 64);
  }, [sickle]);
  useFrame((_, delta) => {
    if (ref.current && playing) ref.current.rotation.y += delta * .25;
  });
  return <group scale={zoom} rotation={[.45, 0, rotation * Math.PI / 180]}><mesh ref={ref} geometry={geometry} rotation={[sickle ? 0 : Math.PI / 2, 0, .3]}><meshPhysicalMaterial color="#c8324d" roughness={.3} metalness={.12} clearcoat={.6} /></mesh></group>;
}
export default function CellLab({
  sickle,
  playing,
  rotation,
  zoom
}) {
  const {
    tr: translateUI
  } = useI18n();
  return <div className="webgl-lab" aria-label={translateUI("Interactive 3D blood cell. Drag to rotate and scroll to zoom.")}><Canvas camera={{
      position: [0, 0, 5],
      fov: 42
    }} dpr={[1, 1.5]} frameloop={playing ? 'always' : 'demand'}><color attach="background" args={['#0b1b2b']} /><ambientLight intensity={1.2} /><directionalLight position={[3, 4, 5]} intensity={4} /><pointLight position={[-4, -2, 3]} color="#70aeb9" intensity={18} /><Cell sickle={sickle} playing={playing} rotation={rotation} zoom={zoom} /><OrbitControls enablePan={false} minDistance={3} maxDistance={8} /></Canvas><span>{translateUI("3D EDUCATIONAL MODEL · Drag to rotate")}</span></div>;
}
