// Procedural studio: softboxes baked once into a PMREM. Moving light across the
// phone is done by rotating `scene.environmentRotation`, never by re-baking.
import * as THREE from 'three';

function softboxTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const u = Math.abs((x / 127) * 2 - 1);
      const v = Math.abs((y / 127) * 2 - 1);
      const f = (1 - u ** 5) * (1 - v ** 5);
      const k = Math.max(0, Math.min(255, f * 255));
      const i = (y * 128 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

export function createStudioEnvironment(renderer) {
  const studio = new THREE.Scene();
  const map = softboxTexture();
  const plane = new THREE.PlaneGeometry(1, 1);
  const trash = [];

  const box = (w, h, pos, color, power) => {
    const mat = new THREE.MeshBasicMaterial({
      map, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, toneMapped: false,
    });
    mat.color.set(color).multiplyScalar(power);
    const m = new THREE.Mesh(plane, mat);
    m.scale.set(w, h, 1);
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    studio.add(m);
    trash.push(mat);
  };

  // Faint graphite dome keeps metal from collapsing to pure black.
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h=vP.y*.5+.5; gl_FragColor=vec4(mix(vec3(.006,.007,.009),vec3(.034,.037,.043),h*h),1.); }',
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), domeMat);
  studio.add(dome);

  box(3.4, 16, [13, 2, 4], '#ffffff', 13);      // key: tall strip, camera right
  box(1.1, 15, [-13, 0, 5], '#dfe9ff', 12);     // counter: thin cool blade, left
  box(14, 5, [0, 14, 2], '#ffffff', 3.4);       // overhead bank
  box(7, 12, [7, 3, -13], '#f4f7ff', 5);        // back three-quarter
  box(0.7, 14, [-7, 0, -13], '#8fb4ff', 12);    // blue kicker, behind
  box(10, 1.2, [0, -11, 7], '#c9d4e8', 2.2);    // low lip, separates the bottom edge
  box(2.2, 2.2, [-5, 9, 12], '#ffffff', 5);     // small catch light for lenses

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(studio, 0.015, 0.1, 100);
  pmrem.dispose();
  trash.forEach((m) => m.dispose());
  domeMat.dispose(); dome.geometry.dispose(); plane.dispose(); map.dispose();
  return rt.texture;
}
