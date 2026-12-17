import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

function buildBiconcaveGeometry(radius = 1.45, segments = 64) {
  const points = [];
  const steps = 48;
  const c0 = 0.207;
  const c1 = 2.003;
  const c2 = -1.123;
  const halfThickness = (u) => {
    const r2 = Math.min(1, u * u);
    return 0.5 * Math.sqrt(Math.max(0, 1 - r2)) * (c0 + c1 * r2 + c2 * r2 * r2) * 0.62;
  };
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    points.push(new THREE.Vector2(u * radius, halfThickness(u)));
  }
  for (let i = steps; i >= 0; i--) {
    const u = i / steps;
    points.push(new THREE.Vector2(u * radius, -halfThickness(u)));
  }
  const geom = new THREE.LatheGeometry(points, segments);
  geom.computeVertexNormals();
  return geom;
}

function buildSickleGeometry(segments = 64) {
  const curvePoints = [];
  const count = 24;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const angle = (t - 0.5) * Math.PI * 1.28;
    const r = 1.28;
    curvePoints.push(
      new THREE.Vector3(
        Math.cos(angle) * r - 0.35,
        Math.sin(angle) * r * 1.15,
        Math.sin(t * Math.PI * 2) * 0.08
      )
    );
  }
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const radialSegments = 20;
  const geom = new THREE.TubeGeometry(curve, segments, 0.38, radialSegments, false);
  const pos = geom.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const segIdx = Math.floor(i / (radialSegments + 1));
    const u = Math.min(1, Math.max(0, segIdx / segments));
    const taper = Math.pow(Math.sin(u * Math.PI), 0.72);
    const center = curve.getPointAt(u);
    v.fromBufferAttribute(pos, i).sub(center);
    v.x *= 0.55 + taper * 0.65;
    v.y *= 0.55 + taper * 0.65;
    v.z *= 0.42 + taper * 0.48;
    v.add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geom.computeVertexNormals();
  return geom;
}

function ClinicalRbcSceneContent({
  scrollProgressRef,
  mouseRef,
  cellMode = 'normal',
  bgHex = '#eaf4fb',
  interactive = false,
}) {
  const normalRef = useRef();
  const sickleRef = useRef();
  const bgGroupRef = useRef();
  const ringGroupRef = useRef();
  const { camera } = useThree();

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const bgCount = isMobile ? 4 : 8;
  const ringCount = isMobile ? 10 : 16;

  const normalGeo = useMemo(() => buildBiconcaveGeometry(1.42, isMobile ? 36 : 64), [isMobile]);
  const sickleGeo = useMemo(() => buildSickleGeometry(isMobile ? 36 : 60), [isMobile]);
  const miniGeo = useMemo(() => buildBiconcaveGeometry(0.36, 20), []);
  const ringCellGeo = useMemo(() => buildBiconcaveGeometry(0.56, isMobile ? 28 : 44), [isMobile]);
  const ringSickleGeo = useMemo(() => buildSickleGeometry(isMobile ? 28 : 44), [isMobile]);

  const ringCells = useMemo(() => {
    const arr = [];
    for (let i = 0; i < ringCount; i++) {
      const theta = (i / ringCount) * Math.PI * 2;
      const radius = 2.55 + (i % 3) * 0.28;
      const yOffset = Math.sin(theta * 2) * 0.42;
      const isSickle = i === 3 || i === 11;
      arr.push({
        theta,
        radius,
        yOffset,
        isSickle,
        tilt: [0.4 + (i % 4) * 0.35, i * 0.6, (i % 3) * 0.45],
        scale: isSickle ? 0.42 : 0.78 + (i % 3) * 0.14,
      });
    }
    return arr;
  }, [ringCount]);

  const bgCells = useMemo(() => {
    const arr = [];
    for (let i = 0; i < bgCount; i++) {
      const angle = (i / bgCount) * Math.PI * 2;
      const dist = 3.1 + (i % 3) * 0.9;
      arr.push({
        pos: [Math.cos(angle) * dist, ((i % 5) - 2) * 0.75, -2.2 - (i % 3) * 1.0],
        rot: [i * 0.6, i * 1.1, i * 0.4],
        scale: 0.55 + (i % 3) * 0.18,
      });
    }
    return arr;
  }, [bgCount]);

  useFrame((state, delta) => {
    const p = scrollProgressRef?.current ?? 0;
    const mx = mouseRef?.current?.x ?? 0;
    const my = mouseRef?.current?.y ?? 0;
    const t = state.clock.elapsedTime;

    if (normalRef.current) {
      normalRef.current.rotation.x = THREE.MathUtils.lerp(normalRef.current.rotation.x, 0.52 + p * 0.95 + my * 0.2, 0.08);
      normalRef.current.rotation.y += delta * (interactive ? 0.25 : 0.18);
      normalRef.current.rotation.z = THREE.MathUtils.lerp(normalRef.current.rotation.z, 0.16 + mx * 0.2, 0.08);
      const targetScale = cellMode === 'sickle' ? 0.001 : cellMode === 'hero' ? 0.72 : 1;
      const targetX = cellMode === 'hero' ? -1.15 : 0;
      const targetY = cellMode === 'hero' ? -0.45 : 0;
      normalRef.current.scale.setScalar(THREE.MathUtils.lerp(normalRef.current.scale.x, targetScale, 0.12));
      normalRef.current.position.x = THREE.MathUtils.lerp(normalRef.current.position.x, targetX, 0.1);
      normalRef.current.position.y = THREE.MathUtils.lerp(normalRef.current.position.y, targetY, 0.1);
    }

    if (sickleRef.current) {
      sickleRef.current.rotation.y += delta * 0.24;
      sickleRef.current.rotation.x = THREE.MathUtils.lerp(sickleRef.current.rotation.x, 0.24 + p * 0.65 + my * 0.22, 0.08);
      sickleRef.current.rotation.z = THREE.MathUtils.lerp(sickleRef.current.rotation.z, (cellMode === 'hero' ? -0.35 : 0) + mx * 0.25, 0.08);
      const targetScale = cellMode === 'sickle' ? 1.0 : cellMode === 'hero' ? 0.88 : 0.001;
      const targetX = cellMode === 'hero' ? 1.1 : 0;
      const targetY = cellMode === 'hero' ? 0.15 : 0;
      sickleRef.current.scale.setScalar(THREE.MathUtils.lerp(sickleRef.current.scale.x, targetScale, 0.12));
      sickleRef.current.position.x = THREE.MathUtils.lerp(sickleRef.current.position.x, targetX, 0.1);
      sickleRef.current.position.y = THREE.MathUtils.lerp(sickleRef.current.position.y, targetY, 0.1);
    }

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * Math.PI) * 0.8 + mx * 0.25, 0.06);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, p * 0.3 - my * 0.18, 0.06);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 5.1 - p * 0.65, 0.06);
    camera.lookAt(0, 0, 0);

    if (bgGroupRef.current) {
      bgGroupRef.current.rotation.y = t * 0.03 + p * 0.4;
      bgGroupRef.current.position.y = -p * 0.5;
    }

    if (ringGroupRef.current && cellMode === 'circular') {
      ringGroupRef.current.rotation.y = t * 0.22 + p * Math.PI * 2.2;
      ringGroupRef.current.rotation.x = THREE.MathUtils.lerp(ringGroupRef.current.rotation.x, 0.28 + Math.sin(p * Math.PI) * 0.22 + my * 0.18, 0.08);
      ringGroupRef.current.rotation.z = THREE.MathUtils.lerp(ringGroupRef.current.rotation.z, -0.14 + mx * 0.14, 0.08);
      ringGroupRef.current.children.forEach((child, idx) => {
        child.rotation.x += delta * (0.35 + (idx % 3) * 0.14);
        child.rotation.y += delta * (0.45 + (idx % 4) * 0.1);
      });
    }
  });

  return (
    <>
      <color attach="background" args={[bgHex]} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[4, 6, 5]} intensity={2.6} color="#ffffff" />
      <directionalLight position={[-4, -3, 3]} intensity={1.1} color="#0b5cab" />
      <pointLight position={[2, 3, 4]} intensity={5} color="#138a83" />

      {cellMode === 'circular' ? (
        <group ref={ringGroupRef}>
          {ringCells.map((c, idx) => (
            <mesh
              key={idx}
              geometry={c.isSickle ? ringSickleGeo : ringCellGeo}
              position={[Math.cos(c.theta) * c.radius, c.yOffset, Math.sin(c.theta) * c.radius]}
              rotation={c.tilt}
              scale={c.scale}
            >
              <meshPhysicalMaterial
                color={c.isSickle ? '#e11d48' : '#c8233c'}
                roughness={0.26}
                metalness={0.08}
                clearcoat={0.72}
                clearcoatRoughness={0.18}
              />
            </mesh>
          ))}
        </group>
      ) : (
        <>
          <mesh ref={normalRef} geometry={normalGeo}>
            <meshPhysicalMaterial
              color="#c8233c"
              roughness={0.3}
              metalness={0.04}
              clearcoat={0.55}
              clearcoatRoughness={0.22}
            />
          </mesh>

          <mesh ref={sickleRef} geometry={sickleGeo} scale={0.001}>
            <meshPhysicalMaterial
              color="#b91c1c"
              roughness={0.34}
              metalness={0.05}
              clearcoat={0.5}
              clearcoatRoughness={0.25}
            />
          </mesh>
        </>
      )}

      <group ref={bgGroupRef}>
        {bgCells.map((c, idx) => (
          <mesh key={idx} geometry={miniGeo} position={c.pos} rotation={c.rot} scale={c.scale}>
            <meshStandardMaterial color="#d1495b" roughness={0.45} transparent opacity={0.42} />
          </mesh>
        ))}
      </group>
    </>
  );
}

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function FallbackRbcIllustration({ label = 'Clinical 3D RBC Illustration (Static Fallback)' }) {
  return (
    <div className="gov-rbc-fallback" role="img" aria-label={label}>
      <div className="gov-rbc-fallback-disc">
        <div className="gov-rbc-fallback-dimple" />
      </div>
      <span className="gov-rbc-fallback-caption">{label}</span>
    </div>
  );
}

export default function RbcThreeScene({
  scrollProgressRef,
  mouseRef,
  cellMode = 'normal',
  bgHex = '#eaf4fb',
  interactive = false,
  className = '',
}) {
  const [hidden, setHidden] = useState(false);
  const webglOk = useMemo(() => isWebGLAvailable(), []);
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  if (!webglOk) {
    return <FallbackRbcIllustration />;
  }

  return (
    <WebGLErrorBoundary fallback={<FallbackRbcIllustration />}>
      <div className={`rbc-canvas-wrap ${className}`}>
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 5.1], fov: 42 }}
          frameloop={hidden || reducedMotion ? 'demand' : 'always'}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <ClinicalRbcSceneContent
            scrollProgressRef={scrollProgressRef}
            mouseRef={mouseRef}
            cellMode={cellMode}
            bgHex={bgHex}
            interactive={interactive}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
