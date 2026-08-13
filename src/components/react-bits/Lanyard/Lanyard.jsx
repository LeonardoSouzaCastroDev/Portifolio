/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, extend, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF, useTexture } from '@react-three/drei';
import { BallCollider, CuboidCollider, Physics, RigidBody, useRopeJoint, useSphericalJoint } from '@react-three/rapier';
import { MeshLineGeometry, MeshLineMaterial } from 'meshline';
import * as THREE from 'three';
import cardGLB from '../../../assets/lanyard/card.glb';
import lanyardTexture from '../../../assets/lanyard/lanyard.png';
import './Lanyard.css';

extend({ MeshLineGeometry, MeshLineMaterial });

const FRONT_UV_RECT = { x: 0, y: 0, w: 0.5, h: 0.755 };
const BACK_UV_RECT = { x: 0.5, y: 0, w: 0.5, h: 0.757 };
const PULL_DISTANCE = 2.45;

function useImageAsset(source) {
  const [image, setImage] = useState(null);

  useEffect(() => {
    if (!source) {
      setImage(null);
      return undefined;
    }

    let cancelled = false;
    const nextImage = new Image();
    nextImage.onload = () => {
      if (!cancelled) setImage(nextImage);
    };
    nextImage.onerror = () => {
      if (!cancelled) setImage(null);
    };
    nextImage.src = source;

    return () => {
      cancelled = true;
    };
  }, [source]);

  return image;
}

function Lanyard({
  position = [0, 0, 20],
  gravity = [0, -40, 0],
  fov = 20,
  transparent = true,
  frontImage = null,
  backImage = null,
  imageFit = 'cover',
  lanyardImage = null,
  lanyardWidth = 1,
  disabled = false,
  onDragStart,
  onDrag,
  onDragEnd,
  onPullProgress,
}) {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="lanyard-wrapper">
      <Canvas
        camera={{ position, fov }}
        dpr={[1, isMobile ? 1.5 : 2]}
        gl={{ alpha: transparent, antialias: true }}
        onCreated={({ gl }) => gl.setClearColor(new THREE.Color(0x000000), transparent ? 0 : 1)}
      >
        <ambientLight intensity={Math.PI} />
        <Physics gravity={gravity} timeStep={isMobile ? 1 / 30 : 1 / 60}>
          <Band
            isMobile={isMobile}
            disabled={disabled}
            frontImage={frontImage}
            backImage={backImage}
            imageFit={imageFit}
            lanyardImage={lanyardImage || lanyardTexture}
            lanyardWidth={lanyardWidth}
            onDragStart={onDragStart}
            onDrag={onDrag}
            onDragEnd={onDragEnd}
            onPullProgress={onPullProgress}
          />
        </Physics>
        <Environment blur={0.75}>
          <Lightformer intensity={2} color="white" position={[0, -1, 5]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
          <Lightformer intensity={3} color="white" position={[-1, -1, 1]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
          <Lightformer intensity={3} color="white" position={[1, 1, 1]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
          <Lightformer intensity={10} color="white" position={[-10, 0, 14]} rotation={[0, Math.PI / 2, Math.PI / 3]} scale={[100, 10, 1]} />
        </Environment>
      </Canvas>
    </div>
  );
}

function Band({
  maxSpeed = 50,
  minSpeed = 0,
  isMobile = false,
  disabled = false,
  frontImage = null,
  backImage = null,
  imageFit = 'cover',
  lanyardImage,
  lanyardWidth = 1,
  onDragStart,
  onDrag,
  onDragEnd,
  onPullProgress,
}) {
  const band = useRef();
  const fixed = useRef();
  const j1 = useRef();
  const j2 = useRef();
  const j3 = useRef();
  const card = useRef();
  const dragInfo = useRef({ active: false, start: new THREE.Vector3(), current: new THREE.Vector3(), offset: new THREE.Vector3(), maxProgress: 0, lastProgress: -1 });
  const vec = useMemo(() => new THREE.Vector3(), []);
  const ang = useMemo(() => new THREE.Vector3(), []);
  const rot = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const [curve] = useState(() => new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]));
  const [dragged, drag] = useState(false);
  const [hovered, hover] = useState(false);
  const { nodes, materials } = useGLTF(cardGLB);
  const texture = useTexture(lanyardImage);
  const frontAsset = useImageAsset(frontImage);
  const backAsset = useImageAsset(backImage);

  const cardMap = useMemo(() => {
    const baseMap = materials.base.map;
    if (!frontImage && !backImage) return baseMap;
    const baseImg = baseMap.image;
    const canvas = document.createElement('canvas');
    canvas.width = baseImg.width; canvas.height = baseImg.height;
    const context = canvas.getContext('2d');
    if (!context) return baseMap;
    context.drawImage(baseImg, 0, 0, canvas.width, canvas.height);
    const drawFitted = (image, rect) => {
      const rx = rect.x * canvas.width; const ry = rect.y * canvas.height;
      const rw = rect.w * canvas.width; const rh = rect.h * canvas.height;
      const pick = imageFit === 'contain' ? Math.min : Math.max;
      const scale = pick(rw / image.width, rh / image.height);
      const dw = image.width * scale; const dh = image.height * scale;
      context.save(); context.beginPath(); context.rect(rx, ry, rw, rh); context.clip();
      context.drawImage(image, rx + (rw - dw) / 2, ry + (rh - dh) / 2, dw, dh); context.restore();
    };
    if (frontImage && frontAsset) drawFitted(frontAsset, FRONT_UV_RECT);
    if (backImage && backAsset) drawFitted(backAsset, BACK_UV_RECT);
    const composite = new THREE.CanvasTexture(canvas);
    composite.colorSpace = THREE.SRGBColorSpace; composite.flipY = baseMap.flipY; composite.anisotropy = 16; composite.needsUpdate = true;
    return composite;
  }, [frontImage, backImage, imageFit, frontAsset, backAsset, materials.base.map]);

  useRopeJoint(fixed, j1, [[0, 0, 0], [0, 0, 0], 1]);
  useRopeJoint(j1, j2, [[0, 0, 0], [0, 0, 0], 1]);
  useRopeJoint(j2, j3, [[0, 0, 0], [0, 0, 0], 1]);
  useSphericalJoint(j3, card, [[0, 0, 0], [0, 1.5, 0]]);

  useEffect(() => {
    if (disabled && dragged) drag(false);
  }, [disabled, dragged]);

  useEffect(() => {
    if (!hovered || disabled) return undefined;
    document.body.style.cursor = dragged ? 'grabbing' : 'grab';
    return () => { document.body.style.cursor = 'auto'; };
  }, [hovered, dragged, disabled]);

  useFrame((state, delta) => {
    if (dragged && !disabled) {
      vec.set(state.pointer.x, state.pointer.y, 0.5).unproject(state.camera);
      dir.copy(vec).sub(state.camera.position).normalize();
      vec.add(dir.multiplyScalar(state.camera.position.length()));
      [card, j1, j2, j3, fixed].forEach((ref) => ref.current?.wakeUp());
      const nextPosition = vec.clone().sub(dragged);
      card.current?.setNextKinematicTranslation({ x: nextPosition.x, y: nextPosition.y, z: nextPosition.z });
      const info = dragInfo.current;
      info.current.copy(nextPosition);
      const progress = Math.min(1, info.start.distanceTo(info.current) / PULL_DISTANCE);
      info.maxProgress = Math.max(info.maxProgress, progress);
      const progressDelta = Math.abs(progress - info.lastProgress);
      if (progressDelta > 0.002) {
        info.lastProgress = progress;
        onPullProgress?.(progress);
        onDrag?.({ position: nextPosition, distance: info.start.distanceTo(info.current), intensity: progressDelta });
      }
    }

    if (fixed.current) {
      [j1, j2].forEach((ref) => {
        if (!ref.current.lerped) ref.current.lerped = new THREE.Vector3().copy(ref.current.translation());
        const clampedDistance = Math.max(0.1, Math.min(1, ref.current.lerped.distanceTo(ref.current.translation())));
        ref.current.lerped.lerp(ref.current.translation(), delta * (minSpeed + clampedDistance * (maxSpeed - minSpeed)));
      });
      curve.points[0].copy(j3.current.translation()); curve.points[1].copy(j2.current.lerped); curve.points[2].copy(j1.current.lerped); curve.points[3].copy(fixed.current.translation());
      band.current.geometry.setPoints(curve.getPoints(isMobile ? 16 : 32));
      ang.copy(card.current.angvel()); rot.copy(card.current.rotation());
      card.current.setAngvel({ x: ang.x, y: ang.y - rot.y * 0.25, z: ang.z });
    }
  });

  curve.curveType = 'chordal';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const segmentProps = { type: 'dynamic', canSleep: true, colliders: false, angularDamping: 4, linearDamping: 4 };

  return (
    <>
      <group position={[0, 4.85, 0]}>
        <RigidBody ref={fixed} {...segmentProps} type="fixed" />
        <RigidBody position={[0.5, 0, 0]} ref={j1} {...segmentProps}><BallCollider args={[0.1]} /></RigidBody>
        <RigidBody position={[1, 0, 0]} ref={j2} {...segmentProps}><BallCollider args={[0.1]} /></RigidBody>
        <RigidBody position={[1.5, 0, 0]} ref={j3} {...segmentProps}><BallCollider args={[0.1]} /></RigidBody>
        <RigidBody position={[2, 0, 0]} ref={card} {...segmentProps} type={dragged ? 'kinematicPosition' : 'dynamic'}>
          <CuboidCollider args={[0.8, 1.125, 0.01]} />
          <group
            scale={2.25}
            position={[0, -1.2, -0.05]}
            onPointerOver={() => hover(true)}
            onPointerOut={() => hover(false)}
            onPointerUp={(event) => {
              event.target.releasePointerCapture(event.pointerId);
              const info = dragInfo.current;
              info.active = false;
              drag(false);
              onDragEnd?.(info.maxProgress);
            }}
            onPointerDown={(event) => {
              if (disabled) return;
              event.target.setPointerCapture(event.pointerId);
              const info = dragInfo.current;
              info.active = true; info.maxProgress = 0; info.lastProgress = -1;
              info.start.copy(card.current.translation());
              info.offset.copy(event.point).sub(info.start);
              drag(info.offset.clone());
              onDragStart?.({ position: info.start.clone() });
            }}
          >
            <mesh geometry={nodes.card.geometry}>
              <meshPhysicalMaterial map={cardMap} map-anisotropy={16} clearcoat={isMobile ? 0 : 1} clearcoatRoughness={0.15} roughness={0.9} metalness={0.8} />
            </mesh>
            <mesh geometry={nodes.clip.geometry} material={materials.metal} material-roughness={0.3} />
            <mesh geometry={nodes.clamp.geometry} material={materials.metal} />
          </group>
        </RigidBody>
      </group>
      <mesh ref={band}>
        <meshLineGeometry />
        <meshLineMaterial color="white" depthTest={false} resolution={isMobile ? [1000, 2000] : [1000, 1000]} useMap map={texture} repeat={[-4, 1]} lineWidth={lanyardWidth} />
      </mesh>
    </>
  );
}

useGLTF.preload(cardGLB);

export default Lanyard;
