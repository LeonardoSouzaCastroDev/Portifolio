import { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Center, Float, Text, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import './Balloon.css';

const MODEL_URL = '/models/balloon/balloon1.gltf';
const CONTROL_COUNT = 28;
const ROPE_EXTENSION = 0.1;

function createRopePhysics(rope, balloon) {
  rope.geometry = rope.geometry.clone();

  const position = rope.geometry.getAttribute('position');
  position.setUsage(THREE.DynamicDrawUsage);
  const rest = Float32Array.from(position.array);
  let minimumX = Infinity;
  let maximumX = -Infinity;

  for (let index = 0; index < rest.length; index += 3) {
    minimumX = Math.min(minimumX, rest[index]);
    maximumX = Math.max(maximumX, rest[index]);
  }

  const ropeLength = Math.max(maximumX - minimumX, 0.001);
  const buckets = Array.from({ length: CONTROL_COUNT }, () => ({ center: new THREE.Vector3(), count: 0 }));

  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const offset = vertex * 3;
    const progress = (rest[offset] - minimumX) / ropeLength;
    const control = Math.min(CONTROL_COUNT - 1, Math.round(progress * (CONTROL_COUNT - 1)));
    buckets[control].center.x += rest[offset];
    buckets[control].center.y += rest[offset + 1];
    buckets[control].center.z += rest[offset + 2];
    buckets[control].count += 1;
  }

  const points = buckets.map(({ center, count }, index) => {
    const progress = index / (CONTROL_COUNT - 1);
    const restPoint = count
      ? center.multiplyScalar(1 / count)
      : new THREE.Vector3(minimumX + ropeLength * progress, 0, 0);

    // Mantém uma pequena extensão na ponta livre sem deslocar o topo preso ao balão.
    restPoint.x += progress * ROPE_EXTENSION;
    return { rest: restPoint, position: restPoint.clone(), velocity: new THREE.Vector3() };
  });

  const segmentLengths = points.map((point, index) => (
    index === 0 ? 0 : point.rest.distanceTo(points[index - 1].rest)
  ));

  const vertexSegment = new Uint16Array(position.count);
  const vertexMix = new Float32Array(position.count);
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const progress = (rest[vertex * 3] - minimumX) / ropeLength;
    const value = progress * (CONTROL_COUNT - 1);
    const control = Math.min(CONTROL_COUNT - 2, Math.floor(value));
    vertexSegment[vertex] = control;
    vertexMix[vertex] = Math.min(1, value - control);
  }

  rope.updateMatrixWorld(true);
  balloon.updateMatrixWorld(true);
  const balloonWorld = balloon.getWorldPosition(new THREE.Vector3());
  const balloonInRopeSpace = rope.worldToLocal(balloonWorld.clone());

  return {
    rope,
    balloon,
    position,
    rest,
    points,
    segmentLengths,
    vertexSegment,
    vertexMix,
    attachmentOffset: points[0].rest.clone().sub(balloonInRopeSpace),
    initialized: false,
    previousAnchorWorld: balloonWorld.clone(),
    currentAnchorWorld: new THREE.Vector3(),
    localAnchor: new THREE.Vector3(),
    localGravity: new THREE.Vector3(),
    localWind: new THREE.Vector3(),
    localAnchorVelocity: new THREE.Vector3(),
    target: new THREE.Vector3(),
    delta: new THREE.Vector3(),
    inverseRopeRotation: new THREE.Quaternion(),
    anchor: null,
  };
}

function updateRopePhysics(physics, delta, elapsedTime, windStrength) {
  const {
    rope,
    balloon,
    points,
    segmentLengths,
    position,
    rest,
    vertexSegment,
    vertexMix,
    attachmentOffset,
    previousAnchorWorld,
    currentAnchorWorld,
    localAnchor,
    localGravity,
    localWind,
    localAnchorVelocity,
    target,
    delta: pointDelta,
    inverseRopeRotation,
    anchor,
  } = physics;

  const dt = Math.min(delta, 1 / 30);
  rope.updateMatrixWorld(true);
  balloon.updateMatrixWorld(true);

  balloon.getWorldPosition(currentAnchorWorld);
  rope.getWorldQuaternion(inverseRopeRotation);
  inverseRopeRotation.invert();

  if (!physics.initialized) {
    previousAnchorWorld.copy(currentAnchorWorld);
    physics.initialized = true;
  }

  localAnchorVelocity
    .subVectors(currentAnchorWorld, previousAnchorWorld)
    .multiplyScalar(1 / Math.max(dt, 0.001))
    .applyQuaternion(inverseRopeRotation);

  localAnchor.copy(currentAnchorWorld);
  rope.worldToLocal(localAnchor);
  localAnchor.add(attachmentOffset);

  // O primeiro ponto é cinemático: acompanha exatamente o balão.
  points[0].position.copy(localAnchor);
  points[0].velocity.set(0, 0, 0);

  localGravity.set(0, -2.2, 0).applyQuaternion(inverseRopeRotation);
  localWind.set(0.8, 0, 0.2).applyQuaternion(inverseRopeRotation);

  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    const previous = points[index - 1];
    const progress = index / (points.length - 1);

    target.copy(previous.position).add(
      pointDelta
        .subVectors(point.rest, previous.rest)
        .normalize()
        .multiplyScalar(segmentLengths[index]),
    );

    // Lag/drag: o ponto tenta alcançar o segmento anterior com atraso.
    point.velocity.addScaledVector(pointDelta.subVectors(target, point.position), 22 * dt);
    point.velocity.addScaledVector(localAnchorVelocity, -0.075 * progress);
    point.velocity.addScaledVector(localGravity, (0.3 + progress * 0.8) * dt);

    const gust =
      Math.sin(elapsedTime * 1.1 + index * 0.72) * 0.58 +
      Math.sin(elapsedTime * 0.5 + index * 1.24) * 0.42;
    point.velocity.addScaledVector(localWind, gust * windStrength * progress * dt);

    point.velocity.multiplyScalar(Math.exp(-5.6 * dt));
    point.position.addScaledVector(point.velocity, dt);
  }

  // Restrições de comprimento: a corda não estica entre os pontos de controle.
  for (let pass = 0; pass < 3; pass += 1) {
    points[0].position.copy(localAnchor);
    for (let index = 1; index < points.length; index += 1) {
      const point = points[index];
      const previous = points[index - 1];
      pointDelta.subVectors(point.position, previous.position);
      const currentLength = pointDelta.length();
      if (currentLength > 0.0001) {
        point.position.addScaledVector(
          pointDelta,
          -(currentLength - segmentLengths[index]) / currentLength,
        );
      }
    }
  }

  // Deforma a malha estática usando o deslocamento interpolado da espinha física.
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const control = vertexSegment[vertex];
    const mix = vertexMix[vertex];
    const current = points[control];
    const next = points[control + 1];
    const offset = vertex * 3;

    const deltaX = (current.position.x - current.rest.x) * (1 - mix) + (next.position.x - next.rest.x) * mix;
    const deltaY = (current.position.y - current.rest.y) * (1 - mix) + (next.position.y - next.rest.y) * mix;
    const deltaZ = (current.position.z - current.rest.z) * (1 - mix) + (next.position.z - next.rest.z) * mix;

    position.array[offset] = rest[offset] + deltaX;
    position.array[offset + 1] = rest[offset + 1] + deltaY;
    position.array[offset + 2] = rest[offset + 2] + deltaZ;
  }

  position.needsUpdate = true;
  rope.geometry.computeVertexNormals();
  if (anchor) anchor.position.copy(points[points.length - 1].position);
  previousAnchorWorld.copy(currentAnchorWorld);
}

function BalloonModel({ isPulling }) {
  const { scene } = useGLTF(MODEL_URL);
  const { model, ropePhysics } = useMemo(() => {
    const nextModel = scene.clone(true);
    const balloon = nextModel.getObjectByName('Sphere');
    const rope = nextModel.getObjectByName('NurbsPath');

    balloon?.traverse((object) => {
      if (!object.isMesh) return;
      object.material = object.material.clone();
      object.material.color.set('#ad2630');
      object.material.roughness = 0.78;
      object.material.metalness = 0;
      object.material.envMapIntensity = 0.12;
      object.castShadow = true;
    });
    if (balloon) {
      balloon.scale.setScalar(0.78);
      balloon.position.z -= 0.35;
    }

    if (!rope?.isMesh || !balloon) return { model: nextModel, ropePhysics: null };

    rope.material = rope.material.clone();
    rope.material.color.set('#f6d68e');
    rope.material.roughness = 0.3;
    rope.material.metalness = 0;
    if ('emissive' in rope.material) {
      rope.material.emissive.set('#a86b19');
      rope.material.emissiveIntensity = 0.65;
    }

    const physics = createRopePhysics(rope, balloon);
    const anchor = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#f6d68e', emissive: '#8f5710', emissiveIntensity: 0.4, roughness: 0.5 }),
    );
    anchor.position.copy(physics.points[physics.points.length - 1].position);
    rope.add(anchor);
    physics.anchor = anchor;

    return { model: nextModel, ropePhysics: physics };
  }, [scene]);

  useFrame((state, delta) => {
    if (!ropePhysics) return;
    updateRopePhysics(ropePhysics, delta, state.clock.elapsedTime, isPulling ? 0.42 : 0.14);
  });

  return (
    <group position={[0, -1.18, 0]}>
      <Float speed={1.2} rotationIntensity={0.035} floatIntensity={0.1}>
        <Center>
          <group rotation={[-1.23, 0.1, 0]} scale={0.92}>
            <primitive object={model} />
          </group>
        </Center>
      </Float>
    </group>
  );
}

function BalloonInstruction() {
  const target = 'clique no balão';
  const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%&*';
  const [text, setText] = useState(target);

  useEffect(() => {
    let animationFrame;
    let restartTimer;
    let startedAt;

    const scramble = (now) => {
      if (!startedAt) startedAt = now;
      const progress = Math.min((now - startedAt) / 850, 1);
      const revealed = Math.floor(progress * target.length);
      const nextText = target.split('').map((character, index) => {
        if (character === ' ' || index < revealed) return character;
        return glyphs[Math.floor(Math.random() * glyphs.length)];
      }).join('');

      setText(nextText);
      if (progress < 1) {
        animationFrame = requestAnimationFrame(scramble);
      } else {
        restartTimer = window.setTimeout(() => {
          startedAt = undefined;
          animationFrame = requestAnimationFrame(scramble);
        }, 2200);
      }
    };

    animationFrame = requestAnimationFrame(scramble);
    return () => {
      cancelAnimationFrame(animationFrame);
      window.clearTimeout(restartTimer);
    };
  }, []);

  return (
    <Text
      position={[0, 5.05, 0]}
      color="#f0eae0"
      fontSize={0.28}
      letterSpacing={0.08}
      anchorX="center"
      anchorY="middle"
      fillOpacity={0.82}
      renderOrder={10}
      material-transparent
      material-depthTest={false}
      material-depthWrite={false}
    >
      {text}
    </Text>
  );
}

function Balloon({ isPulling }) {
  return (
    <div className="balloon-canvas" aria-hidden="true">
      <Canvas shadows camera={{ position: [0, 0, 18], fov: 34 }} dpr={[1, 1.75]} gl={{ alpha: true, antialias: true }}>
        <ambientLight intensity={0.55} />
        <directionalLight position={[-4, 6, 8]} intensity={1.15} />
        <directionalLight position={[5, -2, 4]} intensity={0.18} />
        <Suspense fallback={null}>
          <BalloonModel isPulling={isPulling} />
          <BalloonInstruction />
        </Suspense>
      </Canvas>
    </div>
  );
}

useGLTF.preload(MODEL_URL);

export default Balloon;
