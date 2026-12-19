import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BloodGroup } from '../types';

/**
 * Probes WebGL renderer string to detect software rasterizers (SwiftShader, llvmpipe, etc.).
 * Immediately loses the temporary probe context so we never exhaust browser WebGL slots.
 */
export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { powerPreference: 'low-power' }) ||
      canvas.getContext('webgl', { powerPreference: 'low-power' });
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

/**
 * Checks whether the browser supports WebGL at all.
 */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Schedules the next animation frame. On hardware GPUs uses standard rAF;
 * on software WebGL uses a WebGL2 fenceSync poll (with 80ms cap) so we never
 * starve the main thread or pile up unrendered frames.
 */
export function createFrameScheduler(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): (tick: () => void) => () => void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const hasFence =
    isSoftwareGl &&
    typeof WebGL2RenderingContext !== 'undefined' &&
    gl instanceof WebGL2RenderingContext &&
    typeof gl.fenceSync === 'function';

  return (tick: () => void) => {
    let cancelled = false;
    let rafId = 0;
    let pollTimer = 0;
    let sync: WebGLSync | null = null;

    const cleanup = () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (pollTimer) window.clearTimeout(pollTimer);
      if (sync && hasFence) {
        try {
          gl.deleteSync(sync);
        } catch {
          // ignore context-lost delete errors
        }
        sync = null;
      }
    };

    const next = () => {
      if (cancelled) return;
      if (!hasFence) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const start = performance.now();
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();

      const poll = () => {
        if (cancelled) return;
        if (!sync) {
          rafId = requestAnimationFrame(tick);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (
          status === gl.ALREADY_SIGNALED ||
          status === gl.CONDITION_SATISFIED ||
          performance.now() - start > 80
        ) {
          try {
            gl.deleteSync(sync);
          } catch {
            // ignore
          }
          sync = null;
          rafId = requestAnimationFrame(tick);
        } else {
          pollTimer = window.setTimeout(poll, 8);
        }
      };

      pollTimer = window.setTimeout(poll, 4);
    };

    next();
    return cleanup;
  };
}

/**
 * Creates a crisp studio PMREM environment using RoomEnvironment.
 * Works identically on hardware and software WebGL so ruby glass, champagne
 * gold, and brushed stainless steel always reflect richly.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): {
  envMap: THREE.Texture;
  dispose: () => void;
} {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const room = new RoomEnvironment();
  const envTarget = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return {
    envMap: envTarget.texture,
    dispose: () => envTarget.dispose(),
  };
}

/**
 * Builds a high-craft sculpted teardrop profile using LatheGeometry.
 */
export function createBloodDropGeometry(
  scale = 1,
  radialSegments = 56,
  curvePoints = 40,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= curvePoints; i++) {
    const t = i / curvePoints; // 0 = bottom pole, 1 = sharp tip
    // Smooth parametric teardrop curve
    const y = (t * 2 - 1) * 1.15 * scale;
    const base = Math.sin(Math.PI * Math.pow(t, 0.72));
    const taper = Math.pow(1 - t, 0.42);
    const r = Math.max(0.002, base * taper * 0.92 * scale);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic biconcave red blood cell (erythrocyte) using LatheGeometry.
 */
export function createRedBloodCellGeometry(
  radius = 0.24,
  radialSegments = 28,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const halfSteps = 22;
  for (let i = 0; i <= halfSteps; i++) {
    const angle = (i / halfSteps) * Math.PI; // 0 top center -> PI bottom center
    const x = Math.sin(angle); // 0 -> 1 -> 0
    const r = Math.max(0.0015, x * radius);
    // Classic Evans & Fung biconcave RBC profile
    const ySign = Math.cos(angle) >= 0 ? 1 : -1;
    const x2 = x * x;
    const x4 = x2 * x2;
    const halfThickness =
      0.5 *
      radius *
      Math.sqrt(Math.max(0, 1 - x2)) *
      (0.207 + 2.003 * x2 - 1.123 * x4);
    pts.push(new THREE.Vector2(r, ySign * halfThickness * 0.85));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a soft contoured pillow-shaped medical blood bag pouch geometry
 * by displacing a high-segment RoundedBox-like normalized grid.
 */
export function createBloodBagPouchGeometry(
  width = 0.92,
  height = 1.28,
  depth = 0.28,
  fillRatio = 1,
): THREE.BufferGeometry {
  const segX = 20;
  const segY = 24;
  const segZ = 10;
  const geo = new THREE.BoxGeometry(width, height, depth, segX, segY, segZ);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw; // -1..1
    const ny = y / hh; // -1..1
    const nz = z / hd; // -1..1

    // Slightly wider rounded shoulders, gentle bottom bulge
    const edgePinchX = Math.max(0, 1 - Math.pow(Math.abs(nx), 2.8));
    const edgePinchY = Math.max(0, 1 - Math.pow(Math.abs(ny), 2.4));
    const belly = Math.pow(edgePinchX * edgePinchY, 0.52);

    // Heavier gravity bulge near bottom half of sack
    const gravityBulge = 1 + Math.max(0, -ny) * 0.28 * fillRatio;

    // Slight top/bottom corner taper
    const cornerRound = 1 - 0.11 * Math.pow(Math.abs(ny), 3.4);
    x *= cornerRound;

    // Heat-sealed flat seam flange along outer perimeter
    const zScale = (0.14 + 0.86 * belly) * gravityBulge;
    z = nz * hd * zScale;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a soft radial ground contact shadow texture (multiply/transparent plane).
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(8, 2, 12, 0.72)');
  grad.addColorStop(0.5, 'rgba(12, 3, 18, 0.34)');
  grad.addColorStop(1, 'rgba(12, 3, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a crisp clinical blood bag CanvasTexture label.
 * Updates dynamically when donor counts, selection, or data mode change.
 */
export function createBagLabelTexture(params: {
  bloodGroup: BloodGroup;
  donorCount: number;
  availableCount: number;
  openRequests: number;
  isSelected: boolean;
  isShowcase: boolean;
  maxAnisotropy: number;
}): THREE.CanvasTexture {
  const { bloodGroup, donorCount, availableCount, openRequests, isSelected, isShowcase, maxAnisotropy } =
    params;

  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Background warm ivory medical label with rounded border
  ctx.clearRect(0, 0, w, h);
  const pad = 16;
  const rad = 28;
  ctx.fillStyle = '#FFF8F4';
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, rad);
  ctx.fill();

  // Outer trim
  ctx.lineWidth = isSelected ? 10 : 5;
  ctx.strokeStyle = isSelected ? '#FF4D6D' : '#D9C8D0';
  ctx.stroke();

  // Top burgundy header bar
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, 108, [rad, rad, 0, 0]);
  ctx.clip();
  const headerGrad = ctx.createLinearGradient(0, 0, w, 108);
  headerGrad.addColorStop(0, '#310817');
  headerGrad.addColorStop(1, isSelected ? '#D7193F' : '#5E112B');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(pad, pad, w - pad * 2, 108);
  ctx.restore();

  // Header label copy
  ctx.fillStyle = '#F8E8DC';
  ctx.font = '700 22px "DM Sans", Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DONORLOOP', 46, 64);

  ctx.fillStyle = '#FF8298';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(isShowcase ? 'DEMO UNIT' : 'LIVE UNIT', w - 46, 64);

  ctx.fillStyle = '#D8C7F2';
  ctx.font = '500 17px "DM Sans", Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WHOLE BLOOD · COORDINATION', 46, 98);

  // Blood Group Huge Display
  ctx.fillStyle = '#D7193F';
  ctx.font = '800 162px "Outfit", Poppins, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(bloodGroup, w / 2, 296);

  // Divider line
  ctx.strokeStyle = '#E9DCE3';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(46, 332);
  ctx.lineTo(w - 46, 332);
  ctx.stroke();

  // Donor count callout box
  ctx.fillStyle = donorCount > 0 ? '#FCECEF' : '#F3EFF5';
  ctx.beginPath();
  ctx.roundRect(42, 356, w - 84, 108, 18);
  ctx.fill();

  ctx.fillStyle = donorCount > 0 ? '#310817' : '#6A5F72';
  ctx.font = '800 44px "Outfit", Poppins, sans-serif';
  ctx.textAlign = 'center';
  const donorWord = donorCount === 1 ? 'MEMBER' : 'MEMBERS';
  ctx.fillText(`${donorCount} ${donorWord}`, w / 2, 408);

  ctx.fillStyle = donorCount > 0 ? '#D7193F' : '#85778F';
  ctx.font = '600 21px "DM Sans", Inter, sans-serif';
  ctx.fillText(
    donorCount > 0 ? `${availableCount} active · donating flow` : 'awaiting donors',
    w / 2,
    444,
  );

  // Metadata row: Open Requests + Approx Volume
  const approxMl = Math.min(450, Math.max(donorCount > 0 ? 150 : 0, donorCount * 110));
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6A5F72';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('OPEN REQ', 48, 506);
  ctx.fillStyle = '#17131D';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`${openRequests}`, 48, 538);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6A5F72';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('EST. FLOW', w - 48, 506);
  ctx.fillStyle = '#17131D';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`${approxMl} mL`, w - 48, 538);

  // Decorative barcode at bottom
  const barY = 562;
  const barH = 42;
  let barX = 48;
  const seed = bloodGroup.charCodeAt(0) * 13 + bloodGroup.charCodeAt(1) * 7;
  ctx.fillStyle = '#190D27';
  for (let i = 0; i < 42 && barX < w - 52; i++) {
    const bw = ((seed + i * 17) % 4) + 2;
    const gap = ((seed + i * 11) % 3) + 3;
    ctx.fillRect(barX, barY, bw, barH);
    barX += bw + gap;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle radial floor texture for the dark burgundy studio pedestal.
 */
export function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1D0A1B';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(248, 232, 220, 0.08)';
  ctx.lineWidth = 1.5;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Recursively disposes all geometries, materials, and attached textures inside an Object3D tree.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        const stdMat = mat as THREE.MeshStandardMaterial & {
          map?: THREE.Texture | null;
          normalMap?: THREE.Texture | null;
          roughnessMap?: THREE.Texture | null;
          emissiveMap?: THREE.Texture | null;
        };
        stdMat.map?.dispose();
        stdMat.normalMap?.dispose();
        stdMat.roughnessMap?.dispose();
        stdMat.emissiveMap?.dispose();
        mat.dispose();
      }
    }
  });
}
