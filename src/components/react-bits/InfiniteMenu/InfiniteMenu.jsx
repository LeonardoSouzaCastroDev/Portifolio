import { useEffect, useRef, useState } from 'react';
import { mat4, quat, vec2, vec3, vec4 } from 'gl-matrix';
import BorderGlow from '../BorderGlow/BorderGlow';
import './InfiniteMenu.css';

const discVertShaderSource = `#version 300 es
precision highp float;
precision highp int;

uniform mat4 uWorldMatrix;
uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;
uniform vec3 uCameraPosition;
uniform vec4 uRotationAxisVelocity;

in vec3 aModelPosition;
in vec3 aModelNormal;
in vec2 aModelUvs;
in mat4 aInstanceMatrix;

out vec2 vUvs;
out float vAlpha;
flat out float vCenterDepth;
flat out int vInstanceId;

#define PI 3.141593

void main() {
    vec4 worldPosition = uWorldMatrix * aInstanceMatrix * vec4(aModelPosition, 1.);

    vec3 centerPos = (uWorldMatrix * aInstanceMatrix * vec4(0., 0., 0., 1.)).xyz;
    float radius = length(centerPos.xyz);

    if (gl_VertexID > 0) {
        vec3 rotationAxis = uRotationAxisVelocity.xyz;
        float rotationVelocity = min(.15, uRotationAxisVelocity.w * 15.);
        vec3 stretchDir = normalize(cross(centerPos, rotationAxis));
        vec3 relativeVertexPos = normalize(worldPosition.xyz - centerPos);
        float strength = dot(stretchDir, relativeVertexPos);
        float invAbsStrength = min(0., abs(strength) - 1.);
        strength = rotationVelocity * sign(strength) * abs(invAbsStrength * invAbsStrength * invAbsStrength + 1.);
        worldPosition.xyz += stretchDir * strength;
    }

    // Mantém todos os itens na superfície esférica para preservar a textura
    // e a projeção original do menu.
    worldPosition.xyz = radius * normalize(worldPosition.xyz);

    gl_Position = uProjectionMatrix * uViewMatrix * worldPosition;

    // Tilt visual em coordenadas de tela: preserva a textura e a orientação
    // do disco WebGL, evitando que o culling descarte a bola principal.
    vAlpha = smoothstep(0.5, 1., normalize(worldPosition.xyz).z) * .9 + .1;
    vCenterDepth = centerPos.z;
    vUvs = aModelUvs;
    vInstanceId = gl_InstanceID;
}
`;

const discFragShaderSource = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uTex;
uniform int uItemCount;
uniform int uAtlasSize;
uniform int uHiddenItemIndex;
uniform int uActiveInstanceIndex;

out vec4 outColor;

in vec2 vUvs;
in float vAlpha;
flat in float vCenterDepth;
flat in int vInstanceId;

void main() {
    int itemIndex = vInstanceId % uItemCount;
    if (itemIndex == uHiddenItemIndex) discard;
    // O culling de faces não é confiável durante o tilt do item ativo.
    // Filtramos pelo centro da face para não desenhar o hemisfério traseiro.
    if (vInstanceId != uActiveInstanceIndex && vCenterDepth < 0.0) discard;
    int cellsPerRow = uAtlasSize;
    int cellX = itemIndex % cellsPerRow;
    // O atlas é desenhado pelo canvas de cima para baixo, enquanto o WebGL
    // amostra texturas de baixo para cima. Invertemos a linha para manter
    // cada disco associado à imagem correta.
    int cellY = itemIndex / cellsPerRow;
    vec2 cellSize = vec2(1.0) / vec2(float(cellsPerRow));
    vec2 cellOffset = vec2(float(cellX), float(cellY)) * cellSize;

    ivec2 texSize = textureSize(uTex, 0);
    float imageAspect = float(texSize.x) / float(texSize.y);
    float containerAspect = 1.0;
    
    float scale = max(imageAspect / containerAspect, 
                     containerAspect / imageAspect);
    
    vec2 st = vec2(vUvs.x, 1.0 - vUvs.y);
    st = (st - 0.5) * scale + 0.5;
    
    st = clamp(st, 0.0, 1.0);
    
    st = st * cellSize + cellOffset;
    
    outColor = texture(uTex, st);
    outColor.a *= vAlpha;
}
`;

class Face {
  constructor(a, b, c) {
    this.a = a;
    this.b = b;
    this.c = c;
  }
}

class Vertex {
  constructor(x, y, z) {
    this.position = vec3.fromValues(x, y, z);
    this.normal = vec3.create();
    this.uv = vec2.create();
  }
}

class Geometry {
  constructor() {
    this.vertices = [];
    this.faces = [];
  }

  addVertex(...args) {
    for (let i = 0; i < args.length; i += 3) {
      this.vertices.push(new Vertex(args[i], args[i + 1], args[i + 2]));
    }
    return this;
  }

  addFace(...args) {
    for (let i = 0; i < args.length; i += 3) {
      this.faces.push(new Face(args[i], args[i + 1], args[i + 2]));
    }
    return this;
  }

  get lastVertex() {
    return this.vertices[this.vertices.length - 1];
  }

  subdivide(divisions = 1) {
    const midPointCache = {};
    let f = this.faces;

    for (let div = 0; div < divisions; ++div) {
      const newFaces = new Array(f.length * 4);

      f.forEach((face, ndx) => {
        const mAB = this.getMidPoint(face.a, face.b, midPointCache);
        const mBC = this.getMidPoint(face.b, face.c, midPointCache);
        const mCA = this.getMidPoint(face.c, face.a, midPointCache);

        const i = ndx * 4;
        newFaces[i + 0] = new Face(face.a, mAB, mCA);
        newFaces[i + 1] = new Face(face.b, mBC, mAB);
        newFaces[i + 2] = new Face(face.c, mCA, mBC);
        newFaces[i + 3] = new Face(mAB, mBC, mCA);
      });

      f = newFaces;
    }

    this.faces = f;
    return this;
  }

  spherize(radius = 1) {
    this.vertices.forEach(vertex => {
      vec3.normalize(vertex.normal, vertex.position);
      vec3.scale(vertex.position, vertex.normal, radius);
    });
    return this;
  }

  get data() {
    return {
      vertices: this.vertexData,
      indices: this.indexData,
      normals: this.normalData,
      uvs: this.uvData
    };
  }

  get vertexData() {
    return new Float32Array(this.vertices.flatMap(v => Array.from(v.position)));
  }

  get normalData() {
    return new Float32Array(this.vertices.flatMap(v => Array.from(v.normal)));
  }

  get uvData() {
    return new Float32Array(this.vertices.flatMap(v => Array.from(v.uv)));
  }

  get indexData() {
    return new Uint16Array(this.faces.flatMap(f => [f.a, f.b, f.c]));
  }

  getMidPoint(ndxA, ndxB, cache) {
    const cacheKey = ndxA < ndxB ? `k_${ndxB}_${ndxA}` : `k_${ndxA}_${ndxB}`;
    if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) {
      return cache[cacheKey];
    }
    const a = this.vertices[ndxA].position;
    const b = this.vertices[ndxB].position;
    const ndx = this.vertices.length;
    cache[cacheKey] = ndx;
    this.addVertex((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
    return ndx;
  }
}

class IcosahedronGeometry extends Geometry {
  constructor() {
    super();
    const t = Math.sqrt(5) * 0.5 + 0.5;
    this.addVertex(
      -1,
      t,
      0,
      1,
      t,
      0,
      -1,
      -t,
      0,
      1,
      -t,
      0,
      0,
      -1,
      t,
      0,
      1,
      t,
      0,
      -1,
      -t,
      0,
      1,
      -t,
      t,
      0,
      -1,
      t,
      0,
      1,
      -t,
      0,
      -1,
      -t,
      0,
      1
    ).addFace(
      0,
      11,
      5,
      0,
      5,
      1,
      0,
      1,
      7,
      0,
      7,
      10,
      0,
      10,
      11,
      1,
      5,
      9,
      5,
      11,
      4,
      11,
      10,
      2,
      10,
      7,
      6,
      7,
      1,
      8,
      3,
      9,
      4,
      3,
      4,
      2,
      3,
      2,
      6,
      3,
      6,
      8,
      3,
      8,
      9,
      4,
      9,
      5,
      2,
      4,
      11,
      6,
      2,
      10,
      8,
      6,
      7,
      9,
      8,
      1
    );
  }
}

class DiscGeometry extends Geometry {
  constructor(steps = 4, radius = 1) {
    super();
    steps = Math.max(4, steps);

    const alpha = (2 * Math.PI) / steps;

    this.addVertex(0, 0, 0);
    this.lastVertex.uv[0] = 0.5;
    this.lastVertex.uv[1] = 0.5;

    for (let i = 0; i < steps; ++i) {
      const x = Math.cos(alpha * i);
      const y = Math.sin(alpha * i);
      this.addVertex(radius * x, radius * y, 0);
      this.lastVertex.uv[0] = x * 0.5 + 0.5;
      this.lastVertex.uv[1] = y * 0.5 + 0.5;

      if (i > 0) {
        this.addFace(0, i, i + 1);
      }
    }
    this.addFace(0, steps, 1);
  }
}

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  const success = gl.getShaderParameter(shader, gl.COMPILE_STATUS);

  if (success) {
    return shader;
  }

  console.error(gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function createProgram(gl, shaderSources, transformFeedbackVaryings, attribLocations) {
  const program = gl.createProgram();

  [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, ndx) => {
    const shader = createShader(gl, type, shaderSources[ndx]);
    if (shader) gl.attachShader(program, shader);
  });

  if (transformFeedbackVaryings) {
    gl.transformFeedbackVaryings(program, transformFeedbackVaryings, gl.SEPARATE_ATTRIBS);
  }

  if (attribLocations) {
    for (const attrib in attribLocations) {
      gl.bindAttribLocation(program, attribLocations[attrib], attrib);
    }
  }

  gl.linkProgram(program);
  const success = gl.getProgramParameter(program, gl.LINK_STATUS);

  if (success) {
    return program;
  }

  console.error(gl.getProgramInfoLog(program));
  gl.deleteProgram(program);
  return null;
}

function makeVertexArray(gl, bufLocNumElmPairs, indices) {
  const va = gl.createVertexArray();
  gl.bindVertexArray(va);

  for (const [buffer, loc, numElem] of bufLocNumElmPairs) {
    if (loc === -1) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, numElem, gl.FLOAT, false, 0, 0);
  }

  if (indices) {
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  }

  gl.bindVertexArray(null);
  return va;
}

function resizeCanvasToDisplaySize(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio);
  const displayWidth = Math.round(canvas.clientWidth * dpr);
  const displayHeight = Math.round(canvas.clientHeight * dpr);
  const needResize = canvas.width !== displayWidth || canvas.height !== displayHeight;
  if (needResize) {
    canvas.width = displayWidth;
    canvas.height = displayHeight;
  }
  return needResize;
}

function makeBuffer(gl, sizeOrData, usage) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, sizeOrData, usage);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return buf;
}

function createAndSetupTexture(gl, minFilter, magFilter, wrapS, wrapT) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
  return texture;
}

class ArcballControl {
  isPointerDown = false;
  orientation = quat.create();
  pointerRotation = quat.create();
  rotationVelocity = 0;
  rotationAxis = vec3.fromValues(1, 0, 0);
  snapDirection = vec3.fromValues(0, 0, -1);
  snapTargetDirection;
  EPSILON = 0.1;
  IDENTITY_QUAT = quat.create();

  constructor(canvas, updateCallback, clickCallback, hoverCallback) {
    this.canvas = canvas;
    this.updateCallback = updateCallback || (() => null);
    this.clickCallback = clickCallback || (() => null);
    this.hoverCallback = hoverCallback || (() => null);

    this.pointerPos = vec2.create();
    this.previousPointerPos = vec2.create();
    this.pointerDownPos = vec2.create();
    this.hasMoved = false;
    this._rotationVelocity = 0;
    this._combinedQuat = quat.create();

    canvas.addEventListener('pointerdown', e => {
      const rect = canvas.getBoundingClientRect();
      vec2.set(this.pointerPos, e.clientX - rect.left, e.clientY - rect.top);
      vec2.copy(this.previousPointerPos, this.pointerPos);
      vec2.copy(this.pointerDownPos, this.pointerPos);
      this.hasMoved = false;
      this.isPointerDown = true;
    });
    canvas.addEventListener('pointerup', () => {
      this.isPointerDown = false;
      if (!this.hasMoved) this.clickCallback({ x: this.pointerPos[0], y: this.pointerPos[1] });
    });
    canvas.addEventListener('pointerleave', () => {
      this.isPointerDown = false;
      this.hoverCallback(null);
    });
    canvas.addEventListener('pointermove', e => {
      const rect = canvas.getBoundingClientRect();
      vec2.set(this.pointerPos, e.clientX - rect.left, e.clientY - rect.top);
      this.hoverCallback({ x: this.pointerPos[0], y: this.pointerPos[1] });
      if (this.isPointerDown) {
        if (vec2.distance(this.pointerPos, this.pointerDownPos) > 6) this.hasMoved = true;
      }
    });

    canvas.style.touchAction = 'none';
  }

  update(deltaTime, targetFrameDuration = 16) {
    const timeScale = deltaTime / targetFrameDuration + 0.00001;
    let angleFactor = timeScale;
    let snapRotation = quat.create();

    if (this.isPointerDown) {
      const INTENSITY = 0.3 * timeScale;
      const ANGLE_AMPLIFICATION = 5 / timeScale;

      const midPointerPos = vec2.sub(vec2.create(), this.pointerPos, this.previousPointerPos);
      vec2.scale(midPointerPos, midPointerPos, INTENSITY);

      if (vec2.sqrLen(midPointerPos) > this.EPSILON) {
        vec2.add(midPointerPos, this.previousPointerPos, midPointerPos);

        const p = this.#project(midPointerPos);
        const q = this.#project(this.previousPointerPos);
        const a = vec3.normalize(vec3.create(), p);
        const b = vec3.normalize(vec3.create(), q);

        vec2.copy(this.previousPointerPos, midPointerPos);

        angleFactor *= ANGLE_AMPLIFICATION;

        this.quatFromVectors(a, b, this.pointerRotation, angleFactor);
      } else {
        quat.slerp(this.pointerRotation, this.pointerRotation, this.IDENTITY_QUAT, INTENSITY);
      }
    } else {
      const INTENSITY = 0.1 * timeScale;
      quat.slerp(this.pointerRotation, this.pointerRotation, this.IDENTITY_QUAT, INTENSITY);

      if (this.snapTargetDirection) {
        const SNAPPING_INTENSITY = 0.2;
        const a = this.snapTargetDirection;
        const b = this.snapDirection;
        const sqrDist = vec3.squaredDistance(a, b);
        const distanceFactor = Math.max(0.1, 1 - sqrDist * 10);
        angleFactor *= SNAPPING_INTENSITY * distanceFactor;
        this.quatFromVectors(a, b, snapRotation, angleFactor);
      }
    }

    const combinedQuat = quat.multiply(quat.create(), snapRotation, this.pointerRotation);
    this.orientation = quat.multiply(quat.create(), combinedQuat, this.orientation);
    quat.normalize(this.orientation, this.orientation);

    const RA_INTENSITY = 0.8 * timeScale;
    quat.slerp(this._combinedQuat, this._combinedQuat, combinedQuat, RA_INTENSITY);
    quat.normalize(this._combinedQuat, this._combinedQuat);

    const rad = Math.acos(this._combinedQuat[3]) * 2.0;
    const s = Math.sin(rad / 2.0);
    let rv = 0;
    if (s > 0.000001) {
      rv = rad / (2 * Math.PI);
      this.rotationAxis[0] = this._combinedQuat[0] / s;
      this.rotationAxis[1] = this._combinedQuat[1] / s;
      this.rotationAxis[2] = this._combinedQuat[2] / s;
    }

    const RV_INTENSITY = 0.5 * timeScale;
    this._rotationVelocity += (rv - this._rotationVelocity) * RV_INTENSITY;
    this.rotationVelocity = this._rotationVelocity / timeScale;

    this.updateCallback(deltaTime);
  }

  quatFromVectors(a, b, out, angleFactor = 1) {
    const axis = vec3.cross(vec3.create(), a, b);
    vec3.normalize(axis, axis);
    const d = Math.max(-1, Math.min(1, vec3.dot(a, b)));
    const angle = Math.acos(d) * angleFactor;
    quat.setAxisAngle(out, axis, angle);
    return { q: out, axis, angle };
  }

  #project(pos) {
    const r = 2;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const s = Math.max(w, h) - 1;

    const x = (2 * pos[0] - w - 1) / s;
    const y = (2 * pos[1] - h - 1) / s;
    let z = 0;
    const xySq = x * x + y * y;
    const rSq = r * r;

    if (xySq <= rSq / 2.0) {
      z = Math.sqrt(rSq - xySq);
    } else {
      z = rSq / Math.sqrt(xySq);
    }
    return vec3.fromValues(-x, y, z);
  }
}

class InfiniteGridMenu {
  TARGET_FRAME_DURATION = 1000 / 60;
  SPHERE_RADIUS = 2;

  #time = 0;
  #deltaTime = 0;
  #deltaFrames = 0;
  #frames = 0;

  camera = {
    matrix: mat4.create(),
    near: 0.1,
    far: 40,
    fov: Math.PI / 4,
    aspect: 1,
    position: vec3.fromValues(0, 0, 3),
    up: vec3.fromValues(0, 1, 0),
    matrices: {
      view: mat4.create(),
      projection: mat4.create(),
      inversProjection: mat4.create()
    }
  };

  nearestVertexIndex = null;
  smoothRotationVelocity = 0;
  scaleFactor = 1.0;
  movementActive = false;
  animationFrameId = null;
  destroyed = false;
  navigationTargetIndex = null;
  hoveredVertexIndex = null;
  hoveredPointer = vec2.create();
  hoverTilt = vec2.create();

  constructor(canvas, items, onActiveItemChange, onMovementChange, onItemClick, onItemHover, onInit = null, scale = 1.0, hiddenItemIndex = -1) {
    this.canvas = canvas;
    this.items = items || [];
    this.onActiveItemChange = onActiveItemChange || (() => {});
    this.onMovementChange = onMovementChange || (() => {});
    this.onItemClick = onItemClick || (() => {});
    this.onItemHover = onItemHover || (() => {});
    this.hiddenItemIndex = hiddenItemIndex;
    this.scaleFactor = scale;
    this.camera.position[2] = 3 * scale;
    this.#init(onInit);
  }

  resize() {
    this.viewportSize = vec2.set(this.viewportSize || vec2.create(), this.canvas.clientWidth, this.canvas.clientHeight);

    const gl = this.gl;
    const needsResize = resizeCanvasToDisplaySize(gl.canvas);
    if (needsResize) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    }

    this.#updateProjectionMatrix(gl);
  }

  run(time = 0) {
    if (this.destroyed) return;
    this.#deltaTime = Math.min(32, time - this.#time);
    this.#time = time;
    this.#deltaFrames = this.#deltaTime / this.TARGET_FRAME_DURATION;
    this.#frames += this.#deltaFrames;

    this.#animate(this.#deltaTime);
    this.#render();

    this.animationFrameId = requestAnimationFrame(t => this.run(t));
  }

  destroy() {
    this.destroyed = true;
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
  }

  setHiddenItemIndex(index) {
    this.hiddenItemIndex = Number.isInteger(index) ? index : -1;
  }

  #handleCanvasClick(pointer) {
    const nearestVertexIndex = this.#findNearestVertexIndex();
    const hitVertexIndex = this.#findHitVertexIndex(pointer);

    // Clique fora de qualquer bola: não abre nem altera o projeto ativo.
    if (hitVertexIndex === null) return;

    // Somente a bola que está na frente pode abrir o projeto. As demais
    // apenas recebem foco e são trazidas para a frente pela órbita.
    if (hitVertexIndex !== nearestVertexIndex) {
      this.#focusVertex(hitVertexIndex);
      return;
    }

    this.navigationTargetIndex = null;
    const itemIndex = nearestVertexIndex % Math.max(1, this.items.length);
    const origin = this.#getItemScreenBounds(nearestVertexIndex) || {
      x: this.canvas.getBoundingClientRect().left + this.control.pointerPos[0],
      y: this.canvas.getBoundingClientRect().top + this.control.pointerPos[1],
      centerX: this.canvas.getBoundingClientRect().left + this.control.pointerPos[0],
      centerY: this.canvas.getBoundingClientRect().top + this.control.pointerPos[1],
      width: 0,
      height: 0,
    };

    this.onItemClick(this.items[itemIndex], itemIndex, origin);
  }

  #handleCanvasHover(pointer) {
    if (!pointer) {
      this.hoveredVertexIndex = null;
      this.onItemHover(null);
      return;
    }

    const hitVertexIndex = this.#findHitVertexIndex(pointer);
    if (hitVertexIndex === null) {
      this.hoveredVertexIndex = null;
      this.onItemHover(null);
      return;
    }

    // O brilho interativo pertence somente ao item principal, que está
    // voltado para a câmera. Os itens laterais continuam apenas navegáveis.
    if (hitVertexIndex !== this.#findNearestVertexIndex()) {
      this.hoveredVertexIndex = null;
      this.onItemHover(null);
      return;
    }

    const bounds = this.#getItemScreenBounds(hitVertexIndex);
    if (!bounds) {
      this.hoveredVertexIndex = null;
      this.onItemHover(null);
      return;
    }

    this.hoveredVertexIndex = hitVertexIndex;
    vec2.copy(this.hoveredPointer, pointer);

    const rect = this.canvas.getBoundingClientRect();
    const itemIndex = hitVertexIndex % Math.max(1, this.items.length);
    this.onItemHover(this.items[itemIndex], itemIndex, bounds, {
      x: rect.left + pointer.x,
      y: rect.top + pointer.y,
    });
  }

  #findHitVertexIndex(pointer) {
    const rect = this.canvas.getBoundingClientRect();
    const x = rect.left + pointer.x;
    const y = rect.top + pointer.y;
    const hits = [];

    for (let index = 0; index < this.instancePositions.length; index += 1) {
      if (index % Math.max(1, this.items.length) === this.hiddenItemIndex) continue;

      const bounds = this.#getItemScreenBounds(index);
      if (!bounds || bounds.width <= 0 || bounds.height <= 0) continue;

      const normalizedX = (x - bounds.centerX) / (bounds.width / 2);
      const normalizedY = (y - bounds.centerY) / (bounds.height / 2);
      if ((normalizedX * normalizedX) + (normalizedY * normalizedY) <= 1) {
        hits.push({ index, depth: bounds.depth || 0 });
      }
    }

    // Quando as áreas se sobrepõem, a face mais próxima da câmera é a que
    // está visualmente por cima e deve receber o clique.
    hits.sort((a, b) => b.depth - a.depth);
    return hits[0]?.index ?? null;
  }

  #focusVertex(index) {
    this.navigationTargetIndex = index;
    this.control.snapTargetDirection = this.#getVertexWorldPosition(index);
  }

  #init(onInit) {
    this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true });
    const gl = this.gl;
    if (!gl) {
      throw new Error('No WebGL 2 context!');
    }

    this.viewportSize = vec2.fromValues(this.canvas.clientWidth, this.canvas.clientHeight);
    this.drawBufferSize = vec2.clone(this.viewportSize);

    this.discProgram = createProgram(gl, [discVertShaderSource, discFragShaderSource], null, {
      aModelPosition: 0,
      aModelNormal: 1,
      aModelUvs: 2,
      aInstanceMatrix: 3
    });
    if (!this.discProgram) {
      throw new Error('Não foi possível criar o programa WebGL do menu infinito.');
    }

    this.discLocations = {
      aModelPosition: gl.getAttribLocation(this.discProgram, 'aModelPosition'),
      aModelUvs: gl.getAttribLocation(this.discProgram, 'aModelUvs'),
      aInstanceMatrix: gl.getAttribLocation(this.discProgram, 'aInstanceMatrix'),
      uWorldMatrix: gl.getUniformLocation(this.discProgram, 'uWorldMatrix'),
      uViewMatrix: gl.getUniformLocation(this.discProgram, 'uViewMatrix'),
      uProjectionMatrix: gl.getUniformLocation(this.discProgram, 'uProjectionMatrix'),
      uCameraPosition: gl.getUniformLocation(this.discProgram, 'uCameraPosition'),
      uScaleFactor: gl.getUniformLocation(this.discProgram, 'uScaleFactor'),
      uRotationAxisVelocity: gl.getUniformLocation(this.discProgram, 'uRotationAxisVelocity'),
      uTex: gl.getUniformLocation(this.discProgram, 'uTex'),
      uFrames: gl.getUniformLocation(this.discProgram, 'uFrames'),
      uItemCount: gl.getUniformLocation(this.discProgram, 'uItemCount'),
      uAtlasSize: gl.getUniformLocation(this.discProgram, 'uAtlasSize'),
      uHiddenItemIndex: gl.getUniformLocation(this.discProgram, 'uHiddenItemIndex'),
      uActiveInstanceIndex: gl.getUniformLocation(this.discProgram, 'uActiveInstanceIndex')
    };

    this.discGeo = new DiscGeometry(56, 1);
    this.discBuffers = this.discGeo.data;
    this.discVAO = makeVertexArray(
      gl,
      [
        [makeBuffer(gl, this.discBuffers.vertices, gl.STATIC_DRAW), this.discLocations.aModelPosition, 3],
        [makeBuffer(gl, this.discBuffers.uvs, gl.STATIC_DRAW), this.discLocations.aModelUvs, 2]
      ],
      this.discBuffers.indices
    );

    this.icoGeo = new IcosahedronGeometry();
    this.icoGeo.subdivide(1).spherize(this.SPHERE_RADIUS);
    this.instancePositions = this.icoGeo.vertices.map(v => v.position);
    this.DISC_INSTANCE_COUNT = this.icoGeo.vertices.length;
    this.#initDiscInstances(this.DISC_INSTANCE_COUNT);

    this.worldMatrix = mat4.create();
    this.#initTexture();

    this.control = new ArcballControl(
      this.canvas,
      deltaTime => this.#onControlUpdate(deltaTime),
      pointer => this.#handleCanvasClick(pointer),
      pointer => this.#handleCanvasHover(pointer)
    );

    this.#updateCameraMatrix();
    this.#updateProjectionMatrix(gl);
    this.resize();

    if (onInit) onInit(this);
  }

  #initTexture() {
    const gl = this.gl;
    this.tex = createAndSetupTexture(gl, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);

    const itemCount = Math.max(1, this.items.length);
    this.atlasSize = Math.ceil(Math.sqrt(itemCount));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const cellSize = 512;

    canvas.width = this.atlasSize * cellSize;
    canvas.height = this.atlasSize * cellSize;

    Promise.all(
      this.items.map(
        item =>
          new Promise(resolve => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.src = item.image;
          })
      )
    ).then(images => {
      images.forEach((img, i) => {
        const x = (i % this.atlasSize) * cellSize;
        const y = Math.floor(i / this.atlasSize) * cellSize;
        ctx.drawImage(img, x, y, cellSize, cellSize);
      });

      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }

  #initDiscInstances(count) {
    const gl = this.gl;
    this.discInstances = {
      matricesArray: new Float32Array(count * 16),
      matrices: [],
      buffer: gl.createBuffer()
    };
    for (let i = 0; i < count; ++i) {
      const instanceMatrixArray = new Float32Array(this.discInstances.matricesArray.buffer, i * 16 * 4, 16);
      instanceMatrixArray.set(mat4.create());
      this.discInstances.matrices.push(instanceMatrixArray);
    }
    gl.bindVertexArray(this.discVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.discInstances.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.discInstances.matricesArray.byteLength, gl.DYNAMIC_DRAW);
    const mat4AttribSlotCount = 4;
    const bytesPerMatrix = 16 * 4;
    for (let j = 0; j < mat4AttribSlotCount; ++j) {
      const loc = this.discLocations.aInstanceMatrix + j;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, bytesPerMatrix, j * 4 * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
  }

  #animate(deltaTime) {
    const gl = this.gl;
    this.control.update(deltaTime, this.TARGET_FRAME_DURATION);

    let positions = this.instancePositions.map(p => vec3.transformQuat(vec3.create(), p, this.control.orientation));
    const scale = 0.25;
    const SCALE_INTENSITY = 0.6;
    positions.forEach((p, ndx) => {
      const s = (Math.abs(p[2]) / this.SPHERE_RADIUS) * SCALE_INTENSITY + (1 - SCALE_INTENSITY);
      const finalScale = s * scale;
      const matrix = mat4.create();
      mat4.multiply(matrix, matrix, mat4.fromTranslation(mat4.create(), vec3.negate(vec3.create(), p)));
      mat4.multiply(matrix, matrix, mat4.targetTo(mat4.create(), [0, 0, 0], p, [0, 1, 0]));
      mat4.multiply(matrix, matrix, mat4.fromScaling(mat4.create(), [finalScale, finalScale, finalScale]));
      mat4.multiply(matrix, matrix, mat4.fromTranslation(mat4.create(), [0, 0, -this.SPHERE_RADIUS]));

      mat4.copy(this.discInstances.matrices[ndx], matrix);
    });

    gl.bindBuffer(gl.ARRAY_BUFFER, this.discInstances.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discInstances.matricesArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.smoothRotationVelocity = this.control.rotationVelocity;
  }

  #render() {
    const gl = this.gl;
    gl.useProgram(this.discProgram);

    // O tilt altera a orientação do disco principal; sem culling a textura
    // continua visível em todos os ângulos. O depth test preserva a ordem da órbita.
    // O disco pode ficar invertido durante a rotação/tilt; manter as duas
    // faces desenhadas evita que o preenchimento desapareça e reste só o glow.
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.uniformMatrix4fv(this.discLocations.uWorldMatrix, false, this.worldMatrix);
    gl.uniformMatrix4fv(this.discLocations.uViewMatrix, false, this.camera.matrices.view);
    gl.uniformMatrix4fv(this.discLocations.uProjectionMatrix, false, this.camera.matrices.projection);
    gl.uniform3f(
      this.discLocations.uCameraPosition,
      this.camera.position[0],
      this.camera.position[1],
      this.camera.position[2]
    );
    gl.uniform4f(
      this.discLocations.uRotationAxisVelocity,
      this.control.rotationAxis[0],
      this.control.rotationAxis[1],
      this.control.rotationAxis[2],
      this.smoothRotationVelocity * 1.1
    );
    const activeInstanceIndex = this.#findNearestVertexIndex();
    gl.uniform1i(this.discLocations.uActiveInstanceIndex, activeInstanceIndex);
    gl.uniform1i(this.discLocations.uItemCount, this.items.length);
    gl.uniform1i(this.discLocations.uAtlasSize, this.atlasSize);
    gl.uniform1i(this.discLocations.uHiddenItemIndex, this.hiddenItemIndex);

    gl.uniform1f(this.discLocations.uFrames, this.#frames);
    gl.uniform1f(this.discLocations.uScaleFactor, this.scaleFactor);
    gl.uniform1i(this.discLocations.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);

    gl.bindVertexArray(this.discVAO);
    gl.drawElementsInstanced(
      gl.TRIANGLES,
      this.discBuffers.indices.length,
      gl.UNSIGNED_SHORT,
      0,
      this.DISC_INSTANCE_COUNT
    );
  }

  #updateCameraMatrix() {
    mat4.targetTo(this.camera.matrix, this.camera.position, [0, 0, 0], this.camera.up);
    mat4.invert(this.camera.matrices.view, this.camera.matrix);
  }

  #updateProjectionMatrix(gl) {
    this.camera.aspect = gl.canvas.clientWidth / gl.canvas.clientHeight;
    const height = this.SPHERE_RADIUS * 0.35;
    const distance = this.camera.position[2];
    if (this.camera.aspect > 1) {
      this.camera.fov = 2 * Math.atan(height / distance);
    } else {
      this.camera.fov = 2 * Math.atan(height / this.camera.aspect / distance);
    }
    mat4.perspective(
      this.camera.matrices.projection,
      this.camera.fov,
      this.camera.aspect,
      this.camera.near,
      this.camera.far
    );
    mat4.invert(this.camera.matrices.inversProjection, this.camera.matrices.projection);
  }

  #onControlUpdate(deltaTime) {
    const timeScale = deltaTime / this.TARGET_FRAME_DURATION + 0.0001;
    let damping = 5 / timeScale;
    let cameraTargetZ = 3 * this.scaleFactor;

    const isMoving = this.control.isPointerDown || Math.abs(this.smoothRotationVelocity) > 0.01;

    if (isMoving !== this.movementActive) {
      this.movementActive = isMoving;
      this.onMovementChange(isMoving);
    }

    const nearestVertexIndex = this.#findNearestVertexIndex();
    const tiltTarget = vec2.create();

    if (!this.control.isPointerDown) {
      const itemIndex = nearestVertexIndex % Math.max(1, this.items.length);
      this.onActiveItemChange(itemIndex);
      const targetIndex = this.navigationTargetIndex ?? nearestVertexIndex;
      const snapDirection = vec3.normalize(vec3.create(), this.#getVertexWorldPosition(targetIndex));
      this.control.snapTargetDirection = snapDirection;

      if (this.hoveredVertexIndex === nearestVertexIndex) {
        const bounds = this.#getItemScreenBounds(nearestVertexIndex);
        if (bounds?.width && bounds?.height) {
          const rect = this.canvas.getBoundingClientRect();
          const pointerX = rect.left + this.hoveredPointer[0];
          const pointerY = rect.top + this.hoveredPointer[1];
          const normalizedX = Math.max(-1, Math.min(1, (pointerX - bounds.centerX) / (bounds.width / 2)));
          const normalizedY = Math.max(-1, Math.min(1, (pointerY - bounds.centerY) / (bounds.height / 2)));
          const maxTilt = Math.PI / 5;
          tiltTarget[0] = normalizedY * maxTilt;
          tiltTarget[1] = -normalizedX * maxTilt;
        }
      }
    } else {
      this.navigationTargetIndex = null;
      cameraTargetZ += this.control.rotationVelocity * 80 + 2.5;
      damping = 7 / timeScale;
    }

    const tiltEase = Math.min(1, Math.max(0.08, deltaTime / 120));
    this.hoverTilt[0] += (tiltTarget[0] - this.hoverTilt[0]) * tiltEase;
    this.hoverTilt[1] += (tiltTarget[1] - this.hoverTilt[1]) * tiltEase;

    this.camera.position[2] += (cameraTargetZ - this.camera.position[2]) / damping;
    this.#updateCameraMatrix();
  }

  #findNearestVertexIndex() {
    const n = this.control.snapDirection;
    const inversOrientation = quat.conjugate(quat.create(), this.control.orientation);
    const nt = vec3.transformQuat(vec3.create(), n, inversOrientation);

    let maxD = -1;
    let nearestVertexIndex;
    for (let i = 0; i < this.instancePositions.length; ++i) {
      const d = vec3.dot(nt, this.instancePositions[i]);
      if (d > maxD) {
        maxD = d;
        nearestVertexIndex = i;
      }
    }
    return nearestVertexIndex;
  }

  #getVertexWorldPosition(index) {
    const nearestVertexPos = this.instancePositions[index];
    return vec3.transformQuat(vec3.create(), nearestVertexPos, this.control.orientation);
  }

  #projectToViewport(position) {
    const clipPosition = vec4.fromValues(position[0], position[1], position[2], 1);
    vec4.transformMat4(clipPosition, clipPosition, this.camera.matrices.view);
    vec4.transformMat4(clipPosition, clipPosition, this.camera.matrices.projection);

    if (Math.abs(clipPosition[3]) < 0.0001) return null;
    const ndcX = clipPosition[0] / clipPosition[3];
    const ndcY = clipPosition[1] / clipPosition[3];
    const rect = this.canvas.getBoundingClientRect();

    return {
      x: rect.left + ((ndcX + 1) / 2) * rect.width,
      y: rect.top + ((1 - ndcY) / 2) * rect.height,
    };
  }

  #getItemScreenBounds(index) {
    const matrix = this.discInstances?.matrices[index];
    const vertices = this.discGeo?.vertices;
    if (!matrix || !vertices?.length) return null;

    const center = vec3.create();
    vec3.transformMat4(center, vec3.fromValues(0, 0, 0), matrix);
    const radius = vec3.length(center);
    const centerPoint = this.#projectToViewport(center);
    const rotationAxis = this.control.rotationAxis;
    const rotationVelocity = Math.min(0.15, this.smoothRotationVelocity * 15);
    const stretchDirection = vec3.cross(vec3.create(), center, rotationAxis);
    if (vec3.length(stretchDirection) > 0.0001) vec3.normalize(stretchDirection, stretchDirection);

    const points = [];
    vertices.forEach((vertex, vertexIndex) => {
      const world = vec3.transformMat4(vec3.create(), vertex.position, matrix);

      if (vertexIndex > 0 && vec3.length(stretchDirection) > 0.0001) {
        const relative = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), world, center));
        const strength = vec3.dot(stretchDirection, relative);
        const inverseAbsStrength = Math.min(0, Math.abs(strength) - 1);
        const stretched = rotationVelocity * Math.sign(strength) * Math.abs(inverseAbsStrength ** 3 + 1);
        vec3.scaleAndAdd(world, world, stretchDirection, stretched);
      }

      vec3.normalize(world, world);
      vec3.scale(world, world, radius);
      const point = this.#projectToViewport(world);
      if (point) points.push(point);
    });

    if (!points.length || !centerPoint) return null;
    const left = Math.min(...points.map(point => point.x));
    const right = Math.max(...points.map(point => point.x));
    const top = Math.min(...points.map(point => point.y));
    const bottom = Math.max(...points.map(point => point.y));
    const width = right - left;
    const height = bottom - top;

    return {
      x: centerPoint.x,
      y: centerPoint.y,
      centerX: centerPoint.x,
      centerY: centerPoint.y,
      depth: center[2],
      left,
      top,
      width,
      height,
      size: Math.max(width, height),
    };
  }
}

const defaultItems = [
  {
    image:
      'https://images.unsplash.com/photo-1782977389500-dd7adad33ebe?q=80&w=600&h=600&fit=crop&sat=-100&auto=format',
    link: 'https://google.com/',
    title: '',
    description: ''
  }
];

export default function InfiniteMenu({ items = [], scale = 1.0, hiddenItemIndex = -1, onActiveChange, onMovingChange, onSelect }) {
  const canvasRef = useRef(null);
  const wrapperRef = useRef(null);
  const sketchRef = useRef(null);
  const [hoveredItem, setHoveredItem] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    let sketch;

    const sourceItems = items.length ? items : defaultItems;
    const handleActiveItem = index => {
      const itemIndex = index % sourceItems.length;
      const item = sourceItems[itemIndex];
      onActiveChange?.(item, itemIndex);
    };
    const handleMovement = moving => {
      onMovingChange?.(moving);
    };
    const handleItemClick = (item, index, pointer) => {
      onSelect?.(item, index, {
        ...pointer,
        projectId: item.slug || item.id || index,
        capturedAt: performance.now(),
      });
    };
    const handleItemHover = (item, index, bounds, pointer) => {
      if (!item || !bounds || !pointer) {
        setHoveredItem(null);
        return;
      }
      setHoveredItem({ item, index, bounds, pointer });
    };

    if (canvas) {
      try {
        sketch = new InfiniteGridMenu(
          canvas,
          sourceItems,
          handleActiveItem,
          handleMovement,
          handleItemClick,
          handleItemHover,
          sk => sk.run(),
          scale,
          hiddenItemIndex
        );
        sketchRef.current = sketch;
      } catch (error) {
        console.error('Não foi possível inicializar o WebGL2 do menu infinito.', error);
      }
    }

    const handleResize = () => {
      if (sketch) {
        sketch.resize();
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      sketch?.destroy();
      sketchRef.current = null;
      setHoveredItem(null);
    };
  }, [items, scale, onActiveChange, onMovingChange, onSelect]);

  useEffect(() => {
    sketchRef.current?.setHiddenItemIndex(hiddenItemIndex);
  }, [hiddenItemIndex]);

  return (
    <div ref={wrapperRef} className="infinite-menu-bleed" style={{ position: 'relative', width: '100%', height: '100%' }}>
      <canvas id="infinite-grid-menu-canvas" ref={canvasRef} aria-label="Menu infinito de projetos" />
      {hoveredItem && wrapperRef.current && (
        <BorderGlow
          className="infinite-menu-item-glow"
          edgeSensitivity={18}
          glowColor="14 42 62"
          backgroundColor="transparent"
          borderRadius={Math.min(hoveredItem.bounds.width, hoveredItem.bounds.height) / 2}
          glowRadius={28}
          glowIntensity={0.9}
          coneSpread={28}
          animated={false}
          colors={['#B5654A', '#C87558', '#E8DCC4']}
          fillOpacity={0.16}
          pointerPosition={hoveredItem.pointer}
          minimumEdgeProximity={78}
          style={{
            left: hoveredItem.bounds.left - wrapperRef.current.getBoundingClientRect().left,
            top: hoveredItem.bounds.top - wrapperRef.current.getBoundingClientRect().top,
            width: hoveredItem.bounds.width,
            height: hoveredItem.bounds.height,
          }}
        />
      )}
    </div>
  );
}
