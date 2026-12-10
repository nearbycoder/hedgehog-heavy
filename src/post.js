// Post-processing: HDR scene render (MSAA) -> bloom on anything brighter than ~1.5 ->
// sRGB output -> a final grade (vignette, saturation, a touch of contrast, and a colour
// split + desaturation when hurt or low on health).
// On phones, or if the adaptive-resolution controller runs out of headroom, the bloom
// pass is switched off; with effects disabled entirely we render straight to the screen.
import { THREE, G, renderer, scene, camera, view, renderScale, resizeHooks } from './core.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const target = new THREE.WebGLRenderTarget(view.w, view.h, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(view.w, view.h), 0.55, 0.35, 1.45);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uHurt: { value: 0 }, uLow: { value: 0 }, uVig: { value: 0.32 }, uSat: { value: 1.1 }, uAspect: { value: 1 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uHurt, uLow, uVig, uSat, uAspect;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      float ca = uHurt * 0.006 + uLow * 0.002;
      vec3 c;
      if (ca > 0.0001) {
        c.r = texture2D(tDiffuse, vUv - d * ca).r;
        c.g = texture2D(tDiffuse, vUv).g;
        c.b = texture2D(tDiffuse, vUv + d * ca).b;
      } else c = texture2D(tDiffuse, vUv).rgb;
      // hue-preserving soft clip: HDR pixels keep their colour and run towards white-hot
      // instead of clipping per channel (which turns hot pink into flat magenta)
      float m = max(max(c.r, c.g), c.b);
      if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.3, 0.0, 0.65));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat - uLow * 0.45);
      c += (c - 0.5) * 0.07;                                  // gentle contrast
      vec2 e = d * vec2(uAspect, 1.0) / max(uAspect, 1.0);
      float vig = 1.0 - smoothstep(0.2, 0.78, length(e) * 1.15);
      c *= mix(1.0 - uVig - uLow * 0.25, 1.0, vig);
      c = mix(c, c * vec3(1.15, 0.75, 0.75), uLow * (1.0 - vig) * 0.6); // red edges when low
      gl_FragColor = vec4(c, 1.0);
    }`,
};
const grade = new ShaderPass(GradeShader);
composer.addPass(grade);

export const post = { enabled: true, bloom, grade, composer };

function resize() {
  composer.setPixelRatio(renderScale.cur);
  composer.setSize(view.w, view.h);
  grade.uniforms.uAspect.value = view.w / view.h;
}
resizeHooks.push(resize);
resize();

export function setEffects(on, { bloomOn = on } = {}) {
  post.enabled = on;
  bloom.enabled = bloomOn;
  document.body.classList.toggle('post', on);
}

let hurt = 0;
export function hurtPulse(k = 1) { hurt = Math.max(hurt, k); }

export function renderFrame(dt) {
  if (!post.enabled) { renderer.render(scene, camera); return; }
  hurt = Math.max(0, hurt - dt * 3.5);
  const P = G.player;
  const playing = G.state === 'playing' || G.state === 'paused' || G.state === 'perk';
  const frac = P && playing && P.alive ? P.hp / P.maxHp : 1;
  const low = frac < 0.3 ? 1 - frac / 0.3 : 0;
  grade.uniforms.uHurt.value = hurt;
  grade.uniforms.uLow.value += (low - grade.uniforms.uLow.value) * Math.min(1, dt * 4);
  composer.render(dt);
}
