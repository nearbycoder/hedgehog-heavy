// Atmosphere: a cloud of drifting motes around the camera, one draw call per area,
// animated entirely on the GPU. Bright ones push past 1.0 so the bloom pass makes them glow.
import { THREE } from './core.js';

const LOOKS = {
  patch:      { count: 260, color: 0xfff3b0, glow: 1.7, size: 0.11, rise: 0.25, sway: 0.9, twinkle: 0.2, height: 9 },   // pollen + dandelion fluff
  greenhouse: { count: 320, color: 0xd8ffd0, glow: 1.4, size: 0.09, rise: 0.45, sway: 0.4, twinkle: 0.3, height: 10 },  // humid spores
  pond:       { count: 150, color: 0xd4ff6a, glow: 3.4, size: 0.16, rise: 0.05, sway: 1.6, twinkle: 1.0, height: 5 },   // fireflies
  shed:       { count: 420, color: 0xffe2b0, glow: 1.3, size: 0.06, rise: 0.04, sway: 0.35, twinkle: 0.5, height: 12 }, // dust motes
  crater:     { count: 360, color: 0xc77dff, glow: 3.0, size: 0.1, rise: 0.9, sway: 0.6, twinkle: 0.6, height: 14, alt: 0x72efdd }, // embers
};

const BOX = 44; // the cloud wraps around the focus point inside this box

export function makeAmbient(areaId) {
  const L = LOOKS[areaId];
  if (!L) return null;
  const pos = new Float32Array(L.count * 3), seed = new Float32Array(L.count), tint = new Float32Array(L.count);
  for (let i = 0; i < L.count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * BOX;
    pos[i * 3 + 1] = Math.random() * L.height;
    pos[i * 3 + 2] = (Math.random() - 0.5) * BOX;
    seed[i] = Math.random();
    tint[i] = L.alt && Math.random() < 0.4 ? 1 : 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // always drawn; it follows the camera
  const col = new THREE.Color(L.color).multiplyScalar(L.glow);
  const alt = new THREE.Color(L.alt ?? L.color).multiplyScalar(L.glow);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() }, uColor: { value: col }, uAlt: { value: alt },
      uSize: { value: L.size }, uRise: { value: L.rise }, uSway: { value: L.sway }, uTwinkle: { value: L.twinkle },
      uHeight: { value: L.height }, uBox: { value: BOX }, uScale: { value: 600 },
    },
    vertexShader: /* glsl */`
      attribute float aSeed; attribute float aTint;
      uniform float uTime, uSize, uRise, uSway, uTwinkle, uHeight, uBox, uScale;
      uniform vec3 uFocus;
      varying float vAlpha; varying float vTint;
      void main() {
        vec3 p = position;
        float t = uTime * (0.6 + aSeed * 0.8);
        p.y = mod(p.y + t * uRise, uHeight) + 0.15;
        p.x += sin(t * 0.7 + aSeed * 40.0) * uSway;
        p.z += cos(t * 0.5 + aSeed * 23.0) * uSway;
        // wrap the cloud around the focus so it never runs out
        p.xz = uFocus.xz + mod(p.xz - uFocus.xz + uBox * 0.5, uBox) - uBox * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = mix(1.0, 0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 3.0) + aSeed * 60.0), uTwinkle);
        // fade in at the bottom/top of the column and at the edge of the box
        float edge = 1.0 - smoothstep(uBox * 0.35, uBox * 0.5, length(p.xz - uFocus.xz));
        float vfade = smoothstep(0.0, 0.8, p.y) * (1.0 - smoothstep(uHeight - 1.5, uHeight, p.y));
        vAlpha = tw * edge * vfade;
        vTint = aTint;
        gl_PointSize = min(uSize * uScale * (0.6 + aSeed * 0.8) / -mv.z, uScale * 0.03); // no giant blobs at the lens
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uAlt;
      varying float vAlpha; varying float vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        a *= a;
        gl_FragColor = vec4(mix(uColor, uAlt, vTint) * a * vAlpha, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, mat };
}

export function updateAmbient(a, time, focus, pixelHeight) {
  if (!a) return;
  a.mat.uniforms.uTime.value = time;
  a.mat.uniforms.uFocus.value.copy(focus);
  a.mat.uniforms.uScale.value = pixelHeight * 0.8;
}
