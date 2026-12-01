// Post chain: scene -> bloom -> "finish" (depth of field, motion blur, grade, grain).
import * as THREE from 'three';
import { EffectComposer, RenderPass, UnrealBloomPass, Pass, FullScreenQuad } from 'three/addons';

const FINISH_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uAspect, uNear, uFar, uFocus, uDof, uMaxBlur, uTime, uVignette, uGrain, uExposure, uFade;
uniform vec2 uMotion;
varying vec2 vUv;

float viewZ(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  return (uNear * uFar) / (uFar - d * (uFar - uNear));
}
float coc(vec2 uv){
  float z = viewZ(uv);
  return clamp(abs(z - uFocus) / max(z, 1.0) * uDof * 9.0, 0.0, 1.0);
}
float hash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// Narkowicz/Hill style ACES fit
vec3 aces(vec3 v){
  const mat3 A = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  const mat3 B = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  v = A * v;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(B * (a / b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
}

void main(){
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0);

  #if DOF_TAPS > 0
  if (uDof > 0.004) {
    float c0 = coc(vUv);
    float w0 = 1.0 / (1.0 + max(col.r, max(col.g, col.b)) * 0.6);
    vec3 acc = col * w0; float w = w0;
    float rot = n * 6.2832;
    for (int i = 1; i <= DOF_TAPS; i++) {
      float fi = float(i);
      float r = sqrt(fi / float(DOF_TAPS));
      float a = fi * 2.39996 + rot * 0.35;
      vec2 o = vec2(cos(a), sin(a) * uAspect) * r * uMaxBlur;
      float cs = coc(vUv + o);
      // A tap contributes if it is itself blurred enough to reach this pixel,
      // or if this pixel is blurred and the tap lies inside its own disc.
      float k = smoothstep(r - 0.12, r + 0.12, max(cs, c0)) * (0.15 + cs);
      // Tone-weighted average: hot pixels spread as soft bokeh instead of sparkling.
      vec3 tap = texture2D(tDiffuse, vUv + o).rgb;
      k *= 1.0 / (1.0 + max(tap.r, max(tap.g, tap.b)) * 0.6);
      acc += tap * k;
      w += k;
    }
    col = mix(col, acc / w, smoothstep(0.0, 0.08, max(c0, 0.0) + 0.02));
  }
  #endif

  #if MOTION_TAPS > 0
  if (dot(uMotion, uMotion) > 1e-7) {
    // Keep the center of frame crisper than its edges, like a panning lens.
    vec2 p = vUv - 0.5;
    float edge = 0.35 + 1.1 * dot(p, p);
    vec3 acc = col; float w = 1.0;
    for (int i = 0; i < MOTION_TAPS; i++) {
      float s = (float(i) + n) / float(MOTION_TAPS) - 0.5;
      acc += texture2D(tDiffuse, vUv + uMotion * s * edge).rgb;
      w += 1.0;
    }
    col = acc / w;
  }
  #endif

  vec2 q = vUv - 0.5;
  q.x *= mix(1.0, uAspect, 0.35);
  col *= 1.0 - uVignette * smoothstep(0.16, 0.85, dot(q, q) * 1.6);
  col *= uExposure;
  vec3 o = toSRGB(aces(col));
  o += (n - 0.5) * uGrain;
  o += (hash(gl_FragCoord.yx + 7.3) - 0.5) / 255.0; // dither: no banding in the glow
  o *= uFade;
  gl_FragColor = vec4(o, 1.0);
}`;

class FinishPass extends Pass {
  constructor(camera, { dofTaps, motionTaps }) {
    super();
    this.camera = camera;
    this.uniforms = {
      tDiffuse: { value: null }, tDepth: { value: null },
      uTexel: { value: new THREE.Vector2() }, uAspect: { value: 1 },
      uNear: { value: 1 }, uFar: { value: 100 }, uFocus: { value: 50 }, uDof: { value: 0 },
      uMaxBlur: { value: 0.012 }, uTime: { value: 0 }, uVignette: { value: 0.6 },
      uGrain: { value: 0.028 }, uExposure: { value: 1 }, uFade: { value: 1 },
      uMotion: { value: new THREE.Vector2() },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { DOF_TAPS: dofTaps, MOTION_TAPS: motionTaps },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FINISH_FRAGMENT,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) {
    this.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.uniforms.uAspect.value = w / h;
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

export function createPost({ renderer, scene, camera, quality }) {
  const high = quality === 'high';
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(size.x, size.y),
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.4, 0.55, 0.9);
  composer.addPass(bloom);
  const finish = new FinishPass(camera, { dofTaps: high ? 22 : 10, motionTaps: high ? 8 : 0 });
  composer.addPass(finish);

  return {
    composer, bloom, finish, uniforms: finish.uniforms,
    resize(w, h, dpr) {
      composer._pixelRatio = dpr; // setPixelRatio() would reallocate every target a second time
      composer.setSize(w, h);
      // Bloom never needs native resolution.
      bloom.setSize((w * dpr) * (0.5), (h * dpr) * 0.5);
    },
    render: () => composer.render(),
  };
}
