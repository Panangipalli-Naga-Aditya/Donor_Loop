import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Droplets } from 'lucide-react';
import {
  createBloodDropGeometry,
  createFrameScheduler,
  createRedBloodCellGeometry,
  createStudioEnvironment,
  detectSoftwareGl,
  disposeObject3D,
  isWebGLAvailable,
} from '../../lib/threeUtils';

interface HeroBloodDrop3DProps {
  fallbackImageSrc?: string;
}

const RBC_COUNT = 16;
const SPARK_COUNT = 42;

interface OrbitParams {
  radiusX: number;
  radiusZ: number;
  yOffset: number;
  speed: number;
  phase: number;
  tiltX: number;
  tiltZ: number;
  scale: number;
  spinSpeed: number;
}

export function HeroBloodDrop3D({ fallbackImageSrc }: HeroBloodDrop3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!isWebGLAvailable()) {
      setFallbackActive(true);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D sculpted ruby blood drop surrounded by orbiting red blood cells and champagne rings',
    );
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const studioEnv = createStudioEnvironment(renderer);
    scene.environment = studioEnv.envMap;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 0.35, 6.2);

    // Three-point dramatic luxury lighting matching Deep Burgundy / Coral / Champagne palette
    const hemi = new THREE.HemisphereLight(0xf8e8dc, 0x240920, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e8, 2.4);
    keyLight.position.set(4.5, 5.5, 4.8);
    scene.add(keyLight);

    const rimCoral = new THREE.DirectionalLight(0xff4d6d, 2.2);
    rimCoral.position.set(-4.8, 1.8, -3.5);
    scene.add(rimCoral);

    const rimLavender = new THREE.PointLight(0xd8c7f2, 10, 14, 2);
    rimLavender.position.set(3.2, -2.5, -2.2);
    scene.add(rimLavender);

    const innerPulseLight = new THREE.PointLight(0xff3b60, 7, 6, 2);
    innerPulseLight.position.set(0, -0.35, 0.8);
    scene.add(innerPulseLight);

    // Root hero assembly for pointer tilt / drag rotation
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // --- 1. Sculpted Multi-Part Blood Drop Core ---
    const dropGroup = new THREE.Group();
    heroGroup.add(dropGroup);

    const coreGeo = createBloodDropGeometry(1.06, 56, 40);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xa80a2a,
      emissive: 0x450313,
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.65,
    });
    const coreDrop = new THREE.Mesh(coreGeo, coreMat);
    dropGroup.add(coreDrop);

    // Outer luminous translucent ruby shell
    const shellGeo = createBloodDropGeometry(1.18, 48, 34);
    const shellMat = isSoftwareGl
      ? new THREE.MeshPhysicalMaterial({
          color: 0xff4d6d,
          transparent: true,
          opacity: 0.22,
          roughness: 0.08,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          depthWrite: false,
          envMapIntensity: 1.8,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xff5e78,
          transparent: true,
          opacity: 0.36,
          transmission: 0.42,
          thickness: 0.65,
          ior: 1.44,
          roughness: 0.05,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.9,
        });
    const outerShell = new THREE.Mesh(shellGeo, shellMat);
    dropGroup.add(outerShell);

    // Inner specular highlight bead / core glow sphere
    const glowGeo = new THREE.SphereGeometry(0.42, 24, 24);
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xff6b86,
      emissive: 0xff2f59,
      emissiveIntensity: 1.45,
      transparent: true,
      opacity: 0.42,
      roughness: 0.2,
      depthWrite: false,
    });
    const innerGlow = new THREE.Mesh(glowGeo, glowMat);
    innerGlow.position.set(0, -0.32, 0.12);
    dropGroup.add(innerGlow);

    // Floating champagne micro-droplet hovering above tip
    const tipDropGeo = createBloodDropGeometry(0.14, 24, 18);
    const tipDropMat = new THREE.MeshStandardMaterial({
      color: 0xf8e8dc,
      emissive: 0xff8298,
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.18,
    });
    const tipDrop = new THREE.Mesh(tipDropGeo, tipDropMat);
    tipDrop.position.set(0, 1.72, 0);
    dropGroup.add(tipDrop);

    // Delicate medical cross halo collar ring resting softly beneath neck
    const collarGeo = new THREE.TorusGeometry(0.54, 0.022, 16, 64);
    const champagneMat = new THREE.MeshStandardMaterial({
      color: 0xf4d8c5,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.5,
    });
    const collar = new THREE.Mesh(collarGeo, champagneMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.56, 0);
    dropGroup.add(collar);

    // --- 2. Three Interlocking Metallic Orbital Gimbal Rings ---
    const ring1Group = new THREE.Group();
    const ring1Geo = new THREE.TorusGeometry(2.05, 0.026, 16, 96);
    const ring1 = new THREE.Mesh(ring1Geo, champagneMat);
    ring1Group.add(ring1);
    ring1Group.rotation.set(Math.PI * 0.38, 0.22, 0.34);

    // Node bead mounted on champagne ring
    const nodeGeo = new THREE.SphereGeometry(0.085, 20, 20);
    const nodeCoralMat = new THREE.MeshStandardMaterial({
      color: 0xff4d6d,
      emissive: 0xff2b55,
      emissiveIntensity: 0.95,
      metalness: 0.2,
      roughness: 0.2,
    });
    const ring1Node = new THREE.Mesh(nodeGeo, nodeCoralMat);
    ring1Node.position.set(2.05, 0, 0);
    ring1Group.add(ring1Node);
    const ring1NodeB = new THREE.Mesh(nodeGeo, tipDropMat);
    ring1NodeB.position.set(-2.05, 0, 0);
    ring1Group.add(ring1NodeB);
    heroGroup.add(ring1Group);

    const ring2Group = new THREE.Group();
    const ring2Geo = new THREE.TorusGeometry(2.38, 0.02, 16, 96);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: 0xff4d6d,
      emissive: 0xd7193f,
      emissiveIntensity: 0.45,
      metalness: 0.68,
      roughness: 0.24,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2Group.add(ring2);
    ring2Group.rotation.set(-Math.PI * 0.32, 0.45, -0.4);
    const ring2Node = new THREE.Mesh(nodeGeo, tipDropMat);
    ring2Node.position.set(0, 2.38, 0);
    ring2Group.add(ring2Node);
    heroGroup.add(ring2Group);

    const ring3Group = new THREE.Group();
    const ring3Geo = new THREE.TorusGeometry(1.76, 0.015, 14, 84);
    const ring3Mat = new THREE.MeshStandardMaterial({
      color: 0xd8c7f2,
      emissive: 0x6b4da8,
      emissiveIntensity: 0.25,
      metalness: 0.78,
      roughness: 0.25,
    });
    const ring3 = new THREE.Mesh(ring3Geo, ring3Mat);
    ring3Group.add(ring3);
    ring3Group.rotation.set(Math.PI * 0.56, -0.32, 0.1);
    const ring3Node = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), ring3Mat);
    ring3Node.position.set(1.76, 0, 0);
    ring3Group.add(ring3Node);
    heroGroup.add(ring3Group);

    // --- 3. Orbiting Biconcave Red Blood Cells (InstancedMesh) ---
    const rbcGeo = createRedBloodCellGeometry(0.24, 22);
    const rbcMat = new THREE.MeshPhysicalMaterial({
      color: 0xc21536,
      emissive: 0x3b0411,
      emissiveIntensity: 0.35,
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.72,
      clearcoatRoughness: 0.22,
    });
    const rbcMesh = new THREE.InstancedMesh(rbcGeo, rbcMat, RBC_COUNT);
    rbcMesh.frustumCulled = false;
    heroGroup.add(rbcMesh);

    const rbcOrbits: OrbitParams[] = Array.from({ length: RBC_COUNT }, (_, i) => {
      const ratio = i / RBC_COUNT;
      return {
        radiusX: 1.85 + (i % 4) * 0.34,
        radiusZ: 1.65 + ((i + 1) % 3) * 0.38,
        yOffset: Math.sin(i * 2.1) * 1.15,
        speed: 0.28 + (i % 5) * 0.08,
        phase: ratio * Math.PI * 2,
        tiltX: (i % 3) * 0.45 - 0.3,
        tiltZ: ((i + 2) % 3) * 0.35 - 0.3,
        scale: 0.55 + (i % 4) * 0.14,
        spinSpeed: 0.6 + (i % 3) * 0.35,
      };
    });

    // --- 4. Ambient Floating Micro-Particles (InstancedMesh) ---
    const sparkGeo = new THREE.SphereGeometry(0.032, 10, 10);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xf8e8dc,
      emissive: 0xff8298,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    sparkMesh.frustumCulled = false;
    heroGroup.add(sparkMesh);

    const sparkSeeds = Array.from({ length: SPARK_COUNT }, (_, i) => {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const radius = 1.65 + ((i * 7) % 10) * 0.19;
      return {
        angle,
        radius,
        yBase: (((i * 13) % 20) / 10 - 1) * 1.85,
        speed: 0.25 + (i % 5) * 0.09,
        scale: 0.45 + (i % 4) * 0.28,
      };
    });

    // Pre-allocated animation helpers (zero GC inside frame loop)
    const dummy = new THREE.Object3D();
    const clock = new THREE.Clock();

    // Pointer hover + drag interaction
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let dragYaw = 0;
    let dragPitch = 0;
    let hoverX = 0;
    let hoverY = 0;
    let currentYaw = 0;
    let currentPitch = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      hoverX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      hoverY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (isDragging) {
        dragYaw += (e.clientX - lastPointerX) * 0.009;
        dragPitch = THREE.MathUtils.clamp(
          dragPitch + (e.clientY - lastPointerY) * 0.006,
          -0.65,
          0.65,
        );
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    };
    const onPointerUp = () => {
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';
    };
    const onPointerLeave = () => {
      isDragging = false;
      hoverX = 0;
      hoverY = 0;
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 200);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Context lost / restored safety
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Frame scheduling
    const schedule = createFrameScheduler(renderer, isSoftwareGl);
    let cancelNext: (() => void) | null = null;
    let disposed = false;

    const updateTransforms = (t: number, dt: number) => {
      // Smoothly damp hero rotation towards pointer drag + subtle hover parallax
      const targetYaw = dragYaw + hoverX * 0.24;
      const targetPitch = dragPitch + hoverY * 0.14;
      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 5, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 5, dt);
      heroGroup.rotation.y = currentYaw + t * 0.12;
      heroGroup.rotation.x = currentPitch;

      // Gentle vertical levitation & heartbeat breath on ruby drop
      dropGroup.position.y = Math.sin(t * 1.15) * 0.12;
      const beat = 1 + Math.pow(Math.max(0, Math.sin(t * 1.9)), 6) * 0.032;
      coreDrop.scale.setScalar(beat);
      outerShell.scale.setScalar(1 + Math.sin(t * 1.9 - 0.35) * 0.015);
      innerGlow.scale.setScalar(0.95 + Math.sin(t * 2.2) * 0.12);
      innerPulseLight.intensity = 6.2 + Math.sin(t * 2.2) * 2.2;
      tipDrop.position.y = 1.72 + Math.sin(t * 1.8) * 0.08;
      tipDrop.rotation.y = t * 0.9;

      // Counter-rotating gimbal rings
      ring1Group.rotation.z = 0.34 + t * 0.22;
      ring1Group.rotation.y = 0.22 + Math.sin(t * 0.4) * 0.16;
      ring2Group.rotation.z = -0.4 - t * 0.18;
      ring2Group.rotation.x = -Math.PI * 0.32 + Math.cos(t * 0.35) * 0.12;
      ring3Group.rotation.z = 0.1 + t * 0.32;

      // Update orbiting biconcave red blood cells
      for (let i = 0; i < RBC_COUNT; i++) {
        const o = rbcOrbits[i];
        const angle = o.phase + t * o.speed;
        const x = Math.cos(angle) * o.radiusX;
        const z = Math.sin(angle) * o.radiusZ;
        const y = o.yOffset * Math.cos(angle * 0.8 + o.tiltX) + Math.sin(t * 0.9 + i) * 0.1;

        dummy.position.set(x, y, z);
        dummy.rotation.set(t * o.spinSpeed + o.tiltX, angle + o.spinSpeed, t * 0.4 + o.tiltZ);
        dummy.scale.setScalar(o.scale);
        dummy.updateMatrix();
        rbcMesh.setMatrixAt(i, dummy.matrix);
      }
      rbcMesh.instanceMatrix.needsUpdate = true;

      // Update floating shimmer droplets
      for (let i = 0; i < SPARK_COUNT; i++) {
        const s = sparkSeeds[i];
        const a = s.angle + t * 0.09 * s.speed;
        const y = s.yBase + Math.sin(t * s.speed + i) * 0.28;
        dummy.position.set(Math.cos(a) * s.radius, y, Math.sin(a) * s.radius);
        dummy.rotation.set(0, 0, 0);
        const pulse = s.scale * (0.72 + Math.sin(t * 2 + i * 0.7) * 0.28);
        dummy.scale.setScalar(pulse);
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      if (!contextLost) {
        updateTransforms(t, dt);
        renderer.render(scene, camera);
      }

      if (!prefersReducedMotion) {
        cancelNext = schedule(tick);
      }
    };

    // Draw first frame immediately
    updateTransforms(0, 0.016);
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      cancelNext = schedule(tick);
    }

    return () => {
      disposed = true;
      cancelNext?.();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeObject3D(scene);
      studioEnv.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallbackActive) {
    return fallbackImageSrc ? (
      <img
        src={fallbackImageSrc}
        alt="Sculpted ruby blood drop surrounded by champagne and coral orbital rings"
        className="h-full w-full object-cover"
      />
    ) : (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#310817] to-[#190D27] p-8 text-center">
        <Droplets className="h-20 w-20 text-[#FF4D6D]" />
        <p className="mt-4 font-[Outfit] text-xl font-bold text-[#FFF8F4]">DonorLoop 3D Network</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none select-none"
    />
  );
}
