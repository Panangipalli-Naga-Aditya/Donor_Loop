import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  MapPin,
  MessageSquareLock,
  Pause,
  Play,
  RotateCcw,
  Users,
} from 'lucide-react';
import { BLOOD_GROUPS } from '../../lib/compatibility';
import {
  createBagLabelTexture,
  createBloodBagPouchGeometry,
  createBloodDropGeometry,
  createContactShadowTexture,
  createFloorGridTexture,
  createFrameScheduler,
  createStudioEnvironment,
  detectSoftwareGl,
  disposeObject3D,
  isWebGLAvailable,
} from '../../lib/threeUtils';
import type {
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  PageRoute,
  PlatformStats,
  PublicDonor,
} from '../../types';

interface BloodVault3DProps {
  stats: PlatformStats | null;
  donors?: PublicDonor[];
  requests?: BloodRequestItem[];
  focusedGroup?: BloodGroup | 'ALL';
  onFocusedGroupChange?: (group: BloodGroup | 'ALL') => void;
  onNavigate?: (page: PageRoute, opts?: { bloodGroup?: BloodGroup }) => void;
  onOpenMap?: (bloodGroup: BloodGroup | 'ALL') => void;
  onOpenChat?: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

type GroupCountMap = Record<
  BloodGroup,
  { totalDonors: number; availableDonors: number; openRequests: number }
>;

const EMPTY_COUNTS: GroupCountMap = {
  'A+': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'A-': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'B+': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'B-': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'AB+': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'AB-': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'O+': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
  'O-': { totalDonors: 0, availableDonors: 0, openRequests: 0 },
};

const MAX_DONOR_PODS = 6;
const DROPLETS_PER_STREAM = 7;
const TOTAL_DROPLETS = MAX_DONOR_PODS * DROPLETS_PER_STREAM;

interface BagEntry {
  bloodGroup: BloodGroup;
  group: THREE.Group;
  liquidMesh: THREE.Mesh;
  meniscusMesh: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  hitMesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseRotY: number;
  floorRingMat: THREE.MeshStandardMaterial;
}

interface DonorPodEntry {
  group: THREE.Group;
  heartDrop: THREE.Mesh;
  glowRingMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  portWorldPos: THREE.Vector3;
}

const DEFAULT_CAM_POS = new THREE.Vector3(0, 3.85, 11.4);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.85, 0);

export function BloodVault3D({
  stats,
  donors = [],
  requests = [],
  focusedGroup: controlledGroup,
  onFocusedGroupChange,
  onNavigate,
  onOpenMap,
  onOpenChat,
}: BloodVault3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [internalGroup, setInternalGroup] = useState<BloodGroup | 'ALL'>('A+');
  const activeGroup = controlledGroup ?? internalGroup;

  const setActiveGroup = (next: BloodGroup | 'ALL') => {
    setInternalGroup(next);
    onFocusedGroupChange?.(next);
  };

  const [isPlaying, setIsPlaying] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState(false);

  // Derive counts directly from merged predefined + live Firestore donors & requests
  const countsMap: GroupCountMap = useMemo(() => {
    const base: GroupCountMap = {
      'A+': { ...EMPTY_COUNTS['A+'] },
      'A-': { ...EMPTY_COUNTS['A-'] },
      'B+': { ...EMPTY_COUNTS['B+'] },
      'B-': { ...EMPTY_COUNTS['B-'] },
      'AB+': { ...EMPTY_COUNTS['AB+'] },
      'AB-': { ...EMPTY_COUNTS['AB-'] },
      'O+': { ...EMPTY_COUNTS['O+'] },
      'O-': { ...EMPTY_COUNTS['O-'] },
    };
    if (donors.length > 0 || requests.length > 0) {
      for (const d of donors) {
        if (!base[d.bloodGroup]) continue;
        base[d.bloodGroup].totalDonors += 1;
        if (d.availability === 'Available') base[d.bloodGroup].availableDonors += 1;
      }
      for (const r of requests) {
        if (!base[r.bloodGroup]) continue;
        if (['Pending', 'Matched', 'In Progress'].includes(r.status)) {
          base[r.bloodGroup].openRequests += 1;
        }
      }
      return base;
    }
    for (const row of stats?.bloodGroupCounts ?? []) {
      base[row.bloodGroup] = {
        totalDonors: row.totalDonors,
        availableDonors: row.availableDonors,
        openRequests: row.openRequests,
      };
    }
    return base;
  }, [donors, requests, stats]);

  const totalRosterDonors = useMemo(
    () => Object.values(countsMap).reduce((sum, g) => sum + g.totalDonors, 0),
    [countsMap],
  );
  const totalOpenRequests = useMemo(
    () => Object.values(countsMap).reduce((sum, g) => sum + g.openRequests, 0),
    [countsMap],
  );

  // Keep reactive refs so Three.js scene updates cleanly without tearing down WebGL context
  const activeGroupRef = useRef<BloodGroup | 'ALL'>(activeGroup);
  const countsRef = useRef<GroupCountMap>(countsMap);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const sceneSyncRef = useRef<((snapCamera?: boolean) => void) | null>(null);
  const resetCamRef = useRef<(() => void) | null>(null);
  const onSelectCallbackRef = useRef(setActiveGroup);

  activeGroupRef.current = activeGroup;
  countsRef.current = countsMap;
  isPlayingRef.current = isPlaying;
  onSelectCallbackRef.current = setActiveGroup;

  const prevActiveGroupRef = useRef<BloodGroup | 'ALL'>(activeGroup);

  // Trigger scene data sync; only snap camera when activeGroup actually changes
  useEffect(() => {
    const groupChanged = prevActiveGroupRef.current !== activeGroup;
    prevActiveGroupRef.current = activeGroup;
    sceneSyncRef.current?.(groupChanged);
  }, [activeGroup, countsMap]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    if (!isWebGLAvailable()) {
      setWebglError(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x160718, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D blood bank rack displaying eight blood sacks with animated donor flow streams',
    );
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x160718, 0.036);
    const studioEnv = createStudioEnvironment(renderer);
    scene.environment = studioEnv.envMap;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.copy(DEFAULT_CAM_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 17.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // Camera transition state (cancels cleanly when user drags!)
    const camGoalPos = DEFAULT_CAM_POS.clone();
    const camGoalTarget = DEFAULT_CAM_TARGET.clone();
    let camTransitionActive = false;

    const cancelTransition = () => {
      camTransitionActive = false;
    };
    controls.addEventListener('start', cancelTransition);

    // --- Studio Lighting ---
    const hemi = new THREE.HemisphereLight(0xf8e8dc, 0x20071f, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3ea, 2.2);
    keyLight.position.set(6, 10, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 28;
      keyLight.shadow.camera.left = -9;
      keyLight.shadow.camera.right = 9;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimCoral = new THREE.DirectionalLight(0xff4d6d, 1.8);
    rimCoral.position.set(-7, 5, -6);
    scene.add(rimCoral);

    const rimLavender = new THREE.DirectionalLight(0xd8c7f2, 1.1);
    rimLavender.position.set(7, 3, -7);
    scene.add(rimLavender);

    const focusSpot = new THREE.PointLight(0xff5e78, 9, 10, 2);
    focusSpot.position.set(0, 2.6, 2.2);
    scene.add(focusSpot);

    // --- Shared Premium Materials ---
    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0xd8cdd4,
      metalness: 0.88,
      roughness: 0.26,
      envMapIntensity: 1.4,
    });
    const champagneMat = new THREE.MeshStandardMaterial({
      color: 0xf1d3bd,
      metalness: 0.9,
      roughness: 0.24,
      envMapIntensity: 1.45,
    });
    const darkPlinthMat = new THREE.MeshStandardMaterial({
      color: 0x260920,
      metalness: 0.32,
      roughness: 0.42,
    });
    const pouchMat = isSoftwareGl
      ? new THREE.MeshPhysicalMaterial({
          color: 0xfff5f6,
          transparent: true,
          opacity: 0.26,
          roughness: 0.14,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xfff8f9,
          transparent: true,
          opacity: 0.32,
          roughness: 0.08,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          transmission: 0.22,
          ior: 1.46,
          depthWrite: false,
        });

    const bloodLiquidMat = new THREE.MeshPhysicalMaterial({
      color: 0xa60c2c,
      emissive: 0x4b0414,
      emissiveIntensity: 0.58,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });

    // --- 1. Grounded Studio Floor & Pedestal Stage ---
    const floorTex = createFloorGridTexture(maxAniso);
    const floorGeo = new THREE.CircleGeometry(24, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.15,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    // Low luxury stage plinth under the gantry rack
    const stageGeo = new THREE.CylinderGeometry(5.9, 6.25, 0.22, 64);
    const stage = new THREE.Mesh(stageGeo, darkPlinthMat);
    stage.position.set(0, 0.11, -0.4);
    stage.receiveShadow = true;
    stage.castShadow = true;
    scene.add(stage);

    const stageTrimGeo = new THREE.TorusGeometry(6.0, 0.032, 16, 96);
    const stageTrim = new THREE.Mesh(stageTrimGeo, champagneMat);
    stageTrim.rotation.x = Math.PI / 2;
    stageTrim.position.set(0, 0.22, -0.4);
    scene.add(stageTrim);

    // Soft contact shadow decal on pedestal
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(11.5, 4.2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const rackShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    rackShadow.rotation.x = -Math.PI / 2;
    rackShadow.position.set(0, 0.23, -0.9);
    scene.add(rackShadow);

    // --- 2. Architectural Curved IV Gantry Rack (composite multi-part) ---
    const gantryGroup = new THREE.Group();
    scene.add(gantryGroup);

    const rackCurvePoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const angle = THREE.MathUtils.lerp(-0.92, 0.92, t);
      const x = Math.sin(angle) * 5.2;
      const z = -Math.cos(angle) * 2.0 + 0.65;
      rackCurvePoints.push(new THREE.Vector3(x, 3.85, z));
    }
    const topRailCurve = new THREE.CatmullRomCurve3(rackCurvePoints);
    const topRailGeo = new THREE.TubeGeometry(topRailCurve, 64, 0.075, 16, false);
    const topRail = new THREE.Mesh(topRailGeo, brushedSteelMat);
    topRail.castShadow = true;
    gantryGroup.add(topRail);

    // Subtle secondary champagne accent rail slightly above
    const accentPts = rackCurvePoints.map((p) => new THREE.Vector3(p.x, p.y + 0.14, p.z));
    const accentRailGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(accentPts),
      48,
      0.025,
      12,
      false,
    );
    const accentRail = new THREE.Mesh(accentRailGeo, champagneMat);
    gantryGroup.add(accentRail);

    // Left and right stanchion columns + weighted footplates + gussets
    const endLeft = rackCurvePoints[0];
    const endRight = rackCurvePoints[rackCurvePoints.length - 1];
    [endLeft, endRight].forEach((pt) => {
      const colGroup = new THREE.Group();
      colGroup.position.set(pt.x, 0.22, pt.z);

      // Base foot flange
      const footGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.16, 28);
      const foot = new THREE.Mesh(footGeo, darkPlinthMat);
      foot.position.y = 0.08;
      foot.castShadow = true;
      foot.receiveShadow = true;
      colGroup.add(foot);

      const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.024, 12, 32), champagneMat);
      footRing.rotation.x = Math.PI / 2;
      footRing.position.y = 0.16;
      colGroup.add(footRing);

      // Vertical brushed post
      const postHeight = pt.y - 0.22;
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.105, postHeight, 20),
        brushedSteelMat,
      );
      post.position.y = postHeight / 2;
      post.castShadow = true;
      colGroup.add(post);

      // Mid decorative champagne sleeve
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.112, 0.112, 0.22, 20),
        champagneMat,
      );
      sleeve.position.y = 1.65;
      colGroup.add(sleeve);

      // Top elbow cap sphere
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 20), champagneMat);
      cap.position.y = postHeight;
      colGroup.add(cap);

      gantryGroup.add(colGroup);
    });

    // --- 3. Eight Composite Hanging Blood Sacks ---
    const pouchGeo = createBloodBagPouchGeometry(0.92, 1.32, 0.29, 1);
    const liquidGeo = createBloodBagPouchGeometry(0.84, 1.18, 0.23, 0.9);
    const seamFlangeGeo = new THREE.BoxGeometry(0.96, 1.38, 0.022);
    const hookGeo = new THREE.TorusGeometry(0.095, 0.018, 12, 24, Math.PI * 1.45);
    const eyeletRingGeo = new THREE.TorusGeometry(0.055, 0.014, 10, 20);
    const portGeo = new THREE.CylinderGeometry(0.042, 0.048, 0.19, 14);
    const labelGeo = new THREE.PlaneGeometry(0.66, 0.82);

    const bags: BagEntry[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    BLOOD_GROUPS.forEach((bg, idx) => {
      const u = THREE.MathUtils.lerp(0.085, 0.915, idx / (BLOOD_GROUPS.length - 1));
      const railPos = topRailCurve.getPointAt(u);
      const tangent = topRailCurve.getTangentAt(u);
      // Normal pointing roughly toward viewer (+Z)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      if (normal.z < 0) normal.negate();
      const rotY = Math.atan2(normal.x, normal.z);

      const bagGroup = new THREE.Group();
      bagGroup.position.set(railPos.x, railPos.y - 1.02, railPos.z);
      bagGroup.rotation.y = rotY;
      scene.add(bagGroup);

      // Top hanging metal S-hook attaching to rail
      const hook = new THREE.Mesh(hookGeo, champagneMat);
      hook.position.set(0, 0.96, 0);
      hook.rotation.z = Math.PI * 0.25;
      bagGroup.add(hook);

      const eyelet = new THREE.Mesh(eyeletRingGeo, brushedSteelMat);
      eyelet.position.set(0, 0.78, 0);
      bagGroup.add(eyelet);

      // Inner heat-sealed translucent seam border
      const seamMat = new THREE.MeshStandardMaterial({
        color: 0xe6d6dc,
        transparent: true,
        opacity: 0.28,
        roughness: 0.35,
      });
      const seam = new THREE.Mesh(seamFlangeGeo, seamMat);
      seam.position.z = -0.008;
      bagGroup.add(seam);

      // Inner dynamic crimson blood liquid mesh
      const liquidMesh = new THREE.Mesh(liquidGeo, bloodLiquidMat);
      liquidMesh.position.set(0, -0.58, 0);
      // Offset pivot visually by scaling Y and adjusting Y position in sync
      bagGroup.add(liquidMesh);

      // Subtle glossy meniscus ellipse cap at top of liquid
      const meniscusGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.025, 24);
      const meniscusMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xc21536,
        emissiveIntensity: 0.65,
        roughness: 0.15,
      });
      const meniscusMesh = new THREE.Mesh(meniscusGeo, meniscusMat);
      meniscusMesh.scale.set(1, 1, 0.28);
      bagGroup.add(meniscusMesh);

      // Outer contoured PVC blood sack pouch
      const outerPouch = new THREE.Mesh(pouchGeo, pouchMat);
      outerPouch.castShadow = true;
      bagGroup.add(outerPouch);

      // Twin bottom medical ports + collars
      [-0.19, 0.19].forEach((px) => {
        const port = new THREE.Mesh(portGeo, brushedSteelMat);
        port.position.set(px, -0.74, 0);
        bagGroup.add(port);

        const collar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.055, 14),
          champagneMat,
        );
        collar.position.set(px, -0.66, 0);
        bagGroup.add(collar);
      });

      // Clinical front label with procedural CanvasTexture
      const labelMat = new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.FrontSide,
      });
      const labelMesh = new THREE.Mesh(labelGeo, labelMat);
      labelMesh.position.set(0, 0.02, 0.195);
      bagGroup.add(labelMesh);

      // Invisible generous raycast hit box for effortless bag clicking
      const hitGeo = new THREE.BoxGeometry(1.06, 1.56, 0.52);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { bloodGroup: bg };
      bagGroup.add(hitMesh);
      hitMeshes.push(hitMesh);

      // Subtle glowing halo ring on stage floor directly beneath bag
      const floorRingMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xff4d6d,
        emissiveIntensity: 0.0,
        transparent: true,
        opacity: 0.0,
        roughness: 0.25,
      });
      const floorRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 32), floorRingMat);
      floorRing.rotation.x = -Math.PI / 2;
      floorRing.position.set(railPos.x, 0.235, railPos.z);
      scene.add(floorRing);

      bags.push({
        bloodGroup: bg,
        group: bagGroup,
        liquidMesh,
        meniscusMesh,
        labelMat,
        hitMesh,
        basePos: bagGroup.position.clone(),
        baseRotY: rotY,
        floorRingMat,
      });
    });

    // --- 4. Sculpted Composite 3D Donor Pods (up to 6 active donating members) ---
    const donorPods: DonorPodEntry[] = [];
    const donorDropGeo = createBloodDropGeometry(0.11, 18, 14);
    const podShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });

    for (let i = 0; i < MAX_DONOR_PODS; i++) {
      const pod = new THREE.Group();
      pod.visible = false;
      scene.add(pod);

      // Contact shadow beneath donor pod
      const podShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), podShadowMat);
      podShadow.rotation.x = -Math.PI / 2;
      podShadow.position.y = 0.015;
      pod.add(podShadow);

      // Stepped pedestal disc
      const baseDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.64, 0.14, 28),
        darkPlinthMat,
      );
      baseDisc.position.y = 0.07;
      baseDisc.castShadow = true;
      baseDisc.receiveShadow = true;
      pod.add(baseDisc);

      // Luminous donor status ring around base
      const glowRingMat = new THREE.MeshStandardMaterial({
        color: 0xff8298,
        emissive: 0xff4d6d,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      });
      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.028, 12, 40), glowRingMat);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = 0.14;
      pod.add(glowRing);

      // Stylized composite human donor bust (clean architectural luxury aesthetic)
      const bodyMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x3b122a : 0x2b173c,
        roughness: 0.36,
        metalness: 0.24,
      });
      const headMat = new THREE.MeshStandardMaterial({
        color: 0xf4ded0,
        roughness: 0.28,
        metalness: 0.12,
      });

      // Lower skirt / pedestal torso
      const torsoLower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.34, 0.62, 24),
        bodyMat,
      );
      torsoLower.position.y = 0.46;
      torsoLower.castShadow = true;
      pod.add(torsoLower);

      // Rounded shoulders capsule
      const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 12, 20), bodyMat);
      shoulders.rotation.z = Math.PI / 2;
      shoulders.position.y = 0.94;
      shoulders.castShadow = true;
      pod.add(shoulders);

      // Upper neck collar ring
      const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 12, 24), champagneMat);
      neckRing.rotation.x = Math.PI / 2;
      neckRing.position.y = 1.15;
      pod.add(neckRing);

      // Sculpted head sphere
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 24), headMat);
      head.position.y = 1.42;
      head.castShadow = true;
      pod.add(head);

      // Floating luminous heart / blood-drop badge hovering gently at chest
      const heartMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xff214b,
        emissiveIntensity: 1.15,
        roughness: 0.15,
      });
      const heartDrop = new THREE.Mesh(donorDropGeo, heartMat);
      heartDrop.position.set(0, 0.96, 0.32);
      pod.add(heartDrop);

      // Side miniature donation drip-arm node where blood tube starts
      const armPort = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), champagneMat);
      armPort.position.set(0, 1.05, -0.26);
      pod.add(armPort);

      donorPods.push({
        group: pod,
        heartDrop,
        glowRingMat,
        headMat,
        bodyMat,
        portWorldPos: new THREE.Vector3(),
      });
    }

    // --- 5. Dynamic Transfusion Tubes + Animated Flowing Droplets ---
    const tubesGroup = new THREE.Group();
    scene.add(tubesGroup);
    const tubeMat = new THREE.MeshPhysicalMaterial({
      color: 0xff9aae,
      transparent: true,
      opacity: 0.32,
      roughness: 0.12,
      metalness: 0.0,
      depthWrite: false,
    });
    let activeCurves: THREE.CatmullRomCurve3[] = [];

    const flowDropGeo = createBloodDropGeometry(0.068, 14, 10);
    const flowDropMat = new THREE.MeshStandardMaterial({
      color: 0xff2e58,
      emissive: 0xff2e58,
      emissiveIntensity: 1.25,
      roughness: 0.12,
    });
    const flowDropsMesh = new THREE.InstancedMesh(flowDropGeo, flowDropMat, TOTAL_DROPLETS);
    flowDropsMesh.frustumCulled = false;
    scene.add(flowDropsMesh);

    const dummy = new THREE.Object3D();
    const tmpPos = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);

    // Sync scene geometry, labels, donor pods, tubes, and optional camera target
    const syncScene = (snapCamera = false) => {
      const selected = activeGroupRef.current;
      const map = countsRef.current;
      const isShowcase = false;

      // Refresh every blood bag label and liquid level
      bags.forEach((bag) => {
        const entry = map[bag.bloodGroup];
        const isSel = selected === bag.bloodGroup;
        const donorCount = entry.totalDonors;

        // Swap procedural CanvasTexture cleanly
        const oldTex = bag.labelMat.map;
        bag.labelMat.map = createBagLabelTexture({
          bloodGroup: bag.bloodGroup,
          donorCount,
          availableCount: entry.availableDonors,
          openRequests: entry.openRequests,
          isSelected: isSel,
          isShowcase,
          maxAnisotropy: maxAniso,
        });
        bag.labelMat.needsUpdate = true;
        oldTex?.dispose();

        // Scale inner liquid level gracefully based on donor count (0 -> 0.12 minimal trace, 5+ -> 0.94 full)
        const fillRatio =
          donorCount <= 0 ? 0.08 : THREE.MathUtils.clamp(0.22 + donorCount * 0.16, 0.22, 0.94);
        bag.liquidMesh.scale.set(1, fillRatio, 1);
        bag.liquidMesh.position.y = -0.58 + (fillRatio * 1.18) / 2 - 0.02;
        bag.liquidMesh.visible = donorCount > 0;
        bag.meniscusMesh.visible = donorCount > 0;
        bag.meniscusMesh.position.y = -0.58 + fillRatio * 1.12;
        bag.meniscusMesh.scale.set(0.75 + fillRatio * 0.25, 1, 0.26);

        // Spotlight ring under selected bag
        bag.floorRingMat.opacity = isSel ? 0.85 : 0.0;
        bag.floorRingMat.emissiveIntensity = isSel ? 1.1 : 0.0;
      });

      // Clear old transfusion tubes cleanly
      while (tubesGroup.children.length > 0) {
        const child = tubesGroup.children[0] as THREE.Mesh;
        child.geometry?.dispose();
        tubesGroup.remove(child);
      }
      activeCurves = [];

      // Determine target bag for donor flow visualization
      const targetBag =
        selected === 'ALL'
          ? bags.find((b) => b.bloodGroup === 'A+') ?? bags[0]
          : bags.find((b) => b.bloodGroup === selected) ?? bags[0];

      const donorCount = map[targetBag.bloodGroup].totalDonors;
      const visiblePodCount = Math.min(MAX_DONOR_PODS, Math.max(0, donorCount));

      // Place donor pods in a graceful forward semi-circle facing the active blood sack
      const targetWorld = targetBag.basePos.clone();
      const spreadAngle = visiblePodCount <= 1 ? 0 : Math.min(1.55, 0.48 * (visiblePodCount - 1));
      const podRadius = 3.15;

      donorPods.forEach((pod, idx) => {
        if (idx >= visiblePodCount) {
          pod.group.visible = false;
          return;
        }
        pod.group.visible = true;

        const frac = visiblePodCount === 1 ? 0.5 : idx / (visiblePodCount - 1);
        const angle = THREE.MathUtils.lerp(-spreadAngle / 2, spreadAngle / 2, frac);
        const px = THREE.MathUtils.clamp(targetWorld.x * 0.52 + Math.sin(angle) * podRadius, -4.6, 4.6);
        const pz = Math.min(3.9, targetWorld.z + 2.35 + Math.cos(angle) * 1.35);

        pod.group.position.set(px, 0.22, pz);
        // Face donor pod gently toward the target blood sack
        pod.group.lookAt(targetWorld.x, 0.22, targetWorld.z);

        // Build curved transfusion tube from donor pod's back/arm node up into the bag's port manifold
        const start = new THREE.Vector3(px, 1.32, pz);
        const end = new THREE.Vector3(
          targetWorld.x + (idx % 2 === 0 ? -0.19 : 0.19),
          targetWorld.y - 0.78,
          targetWorld.z,
        );
        const mid1 = new THREE.Vector3(
          THREE.MathUtils.lerp(start.x, end.x, 0.28),
          Math.max(start.y, end.y) + 0.55 + (idx % 2) * 0.18,
          THREE.MathUtils.lerp(start.z, end.z, 0.25),
        );
        const mid2 = new THREE.Vector3(
          THREE.MathUtils.lerp(start.x, end.x, 0.72),
          end.y - 0.55,
          THREE.MathUtils.lerp(start.z, end.z, 0.85),
        );

        const curve = new THREE.CatmullRomCurve3([start, mid1, mid2, end]);
        activeCurves.push(curve);

        const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.026, 8, false);
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubesGroup.add(tubeMesh);
      });

      // Smooth focus spot light
      focusSpot.position.set(targetWorld.x, 2.75, targetWorld.z + 1.8);

      // Update camera preset goal smoothly
      if (snapCamera) {
        if (selected === 'ALL') {
          camGoalPos.copy(DEFAULT_CAM_POS);
          camGoalTarget.copy(DEFAULT_CAM_TARGET);
        } else {
          const offsetX = targetWorld.x * 0.65;
          camGoalTarget.set(targetWorld.x * 0.55, 1.85, targetWorld.z * 0.35 + 0.55);
          camGoalPos.set(offsetX + (targetWorld.x >= 0 ? -1.4 : 1.4), 3.35, 7.6);
        }
        camTransitionActive = true;
      }
    };

    sceneSyncRef.current = syncScene;
    resetCamRef.current = () => {
      camGoalPos.copy(DEFAULT_CAM_POS);
      camGoalTarget.copy(DEFAULT_CAM_TARGET);
      camTransitionActive = true;
    };

    // Initial scene population
    syncScene(false);

    // Raycast click on any blood bag to select it cleanly (ignore drags!)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // user was orbiting, not clicking
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const bg = hits[0].object.userData.bloodGroup as BloodGroup | undefined;
        if (bg) {
          onSelectCallbackRef.current(bg);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Responsive sizing
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 240);
        const h = Math.max(Math.floor(entry.contentRect.height), 300);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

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

    // Animation loop
    const clock = new THREE.Clock();
    const schedule = createFrameScheduler(renderer, isSoftwareGl);
    let cancelNext: (() => void) | null = null;
    let disposed = false;
    let simTime = 0;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      if (isPlayingRef.current) {
        simTime += dt;
      }

      if (!contextLost) {
        // Gentle pendulum sway on hanging blood bags
        const selected = activeGroupRef.current;
        bags.forEach((bag, i) => {
          const isSel = selected === bag.bloodGroup;
          const sway = Math.sin(simTime * 0.95 + i * 0.85) * 0.025;
          bag.group.rotation.z = sway;
          const targetY = bag.basePos.y + (isSel ? 0.14 : 0) + Math.sin(simTime * 1.3 + i) * 0.02;
          const targetZ = bag.basePos.z + (isSel ? 0.28 : 0);
          bag.group.position.y = THREE.MathUtils.damp(bag.group.position.y, targetY, 5, dt);
          bag.group.position.z = THREE.MathUtils.damp(bag.group.position.z, targetZ, 5, dt);
          const targetScale = isSel ? 1.12 : 1.0;
          bag.group.scale.setScalar(THREE.MathUtils.damp(bag.group.scale.x, targetScale, 5, dt));
        });

        // Subtle bob on donor heart-drops
        donorPods.forEach((pod, i) => {
          if (!pod.group.visible) return;
          pod.heartDrop.position.y = 0.96 + Math.sin(simTime * 2.2 + i * 1.1) * 0.04;
          pod.heartDrop.rotation.y = simTime * 1.4 + i;
        });

        // Animate flowing ruby blood droplets along active donor transfusion curves
        let instanceIdx = 0;
        for (let cIdx = 0; cIdx < activeCurves.length; cIdx++) {
          const curve = activeCurves[cIdx];
          for (let d = 0; d < DROPLETS_PER_STREAM; d++) {
            const u = (simTime * 0.42 + d / DROPLETS_PER_STREAM + cIdx * 0.13) % 1;
            curve.getPointAt(u, tmpPos);
            curve.getTangentAt(u, tmpTan);
            dummy.position.copy(tmpPos);
            dummy.quaternion.setFromUnitVectors(upVec, tmpTan);
            const fade = Math.sin(u * Math.PI);
            dummy.scale.setScalar(0.55 + fade * 0.72);
            dummy.updateMatrix();
            flowDropsMesh.setMatrixAt(instanceIdx++, dummy.matrix);
          }
        }
        // Hide unused droplet instances cleanly at scale 0
        for (let i = instanceIdx; i < TOTAL_DROPLETS; i++) {
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          flowDropsMesh.setMatrixAt(i, dummy.matrix);
        }
        flowDropsMesh.instanceMatrix.needsUpdate = true;

        // One-shot damped camera transition
        if (camTransitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoalPos.x, 4.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoalPos.y, 4.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoalPos.z, 4.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoalTarget.x, 4.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoalTarget.y, 4.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoalTarget.z, 4.5, dt);
          if (
            camera.position.distanceTo(camGoalPos) < 0.04 &&
            controls.target.distanceTo(camGoalTarget) < 0.04
          ) {
            camTransitionActive = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);
      }

      cancelNext = schedule(tick);
    };

    renderer.render(scene, camera);
    cancelNext = schedule(tick);

    return () => {
      disposed = true;
      cancelNext?.();
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelTransition);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      disposeObject3D(scene);
      studioEnv.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentStats =
    activeGroup === 'ALL'
      ? {
          label: 'All 8 Blood Groups',
          totalDonors: Object.values(countsMap).reduce((s, v) => s + v.totalDonors, 0),
          openRequests: Object.values(countsMap).reduce((s, v) => s + v.openRequests, 0),
          flowDonors: countsMap['A+'].totalDonors,
          flowGroup: 'A+' as BloodGroup,
        }
      : {
          label: activeGroup,
          totalDonors: countsMap[activeGroup].totalDonors,
          openRequests: countsMap[activeGroup].openRequests,
          flowDonors: countsMap[activeGroup].totalDonors,
          flowGroup: activeGroup,
        };

  const activeGroupForList: BloodGroup = activeGroup === 'ALL' ? 'A+' : activeGroup;
  const activeDonorsList = useMemo(
    () => donors.filter((d) => d.bloodGroup === activeGroupForList),
    [donors, activeGroupForList],
  );
  const firstActiveDonor = activeDonorsList[0] || null;
  const donorNamesSummary = activeDonorsList
    .slice(0, 4)
    .map((d) => {
      const parts = d.displayName.split(' ');
      return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : d.displayName;
    })
    .join(', ');

  return (
    <div className="relative w-full overflow-hidden rounded-[2rem] border border-[#F8E8DC]/18 bg-[#160718] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]">
      {/* Dedicated empty 3D viewport mount — no sibling churn, no backdrop-filter over canvas */}
      <div
        ref={mountRef}
        className="relative h-[520px] w-full sm:h-[580px] lg:h-[630px]"
      />

      {/* Fallback message only if WebGL is completely unavailable */}
      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#160718] p-8 text-center">
          <Droplets className="h-14 w-14 text-[#FF4D6D]" />
          <h3 className="mt-4 font-[Outfit] text-2xl font-bold text-[#FFF8F4]">
            3D View Unavailable
          </h3>
          <p className="mt-2 max-w-md text-sm text-[#D8C7F2]/80">
            Your browser could not initialize a 3D graphics context. Please enable hardware
            acceleration or open the Blood Directory directly.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('find-donors')}
              className="dl-btn-primary mt-6 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
            >
              Open Donor Directory
            </button>
          )}
        </div>
      )}

      {/* Minimal Top-Left Corner Caption (no opaque box blocking the 3D scene) */}
      {!webglError && (
        <div className="pointer-events-none absolute top-5 left-5 max-w-md sm:top-6 sm:left-6">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#FF8298] uppercase">
            Live Roster 3D Vault · {totalRosterDonors} Donors · {totalOpenRequests} Open Req
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <span className="font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
              {currentStats.label}
            </span>
            <span className="text-sm font-semibold text-[#F8E8DC]/90 tabular-nums">
              {currentStats.flowDonors}{' '}
              {currentStats.flowDonors === 1 ? 'member' : 'members'} donating ·{' '}
              {currentStats.openRequests} open req
            </span>
          </div>
          {donorNamesSummary && (
            <p className="mt-1 text-xs font-medium text-[#F8E8DC]/85">
              Active {activeGroupForList} donors: {donorNamesSummary}
              {activeDonorsList.length > 4 ? ` +${activeDonorsList.length - 4} more` : ''}
            </p>
          )}
          <p className="mt-0.5 text-[11px] text-[#D8C7F2]/70">
            Drag to orbit · Scroll to zoom · Click any blood sack
          </p>
        </div>
      )}

      {/* Compact Top-Right Quick Actions */}
      {!webglError && (
        <div className="absolute top-5 right-5 flex flex-wrap items-center justify-end gap-2 sm:top-6 sm:right-6">
          {onOpenMap && (
            <button
              type="button"
              onClick={() => onOpenMap(activeGroup)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F8E8DC]/24 bg-[#190D27]/92 px-3.5 py-2 text-xs font-semibold text-[#FFF8F4] transition-colors hover:border-[#FF4D6D] hover:text-[#FF8298]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#FF8298]" />
              Map Routes
            </button>
          )}
          {onOpenChat && firstActiveDonor && (
            <button
              type="button"
              onClick={() =>
                onOpenChat(
                  {
                    uid: firstActiveDonor.ownerId || firstActiveDonor.id,
                    name: firstActiveDonor.displayName,
                    role: 'donor',
                    bloodGroup: firstActiveDonor.bloodGroup,
                    refId: firstActiveDonor.id,
                    isDemo: firstActiveDonor.isDemo,
                  },
                  `${firstActiveDonor.bloodGroup} donor coordination`,
                  firstActiveDonor.bloodGroup,
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#4ade80]/35 bg-[#190D27]/92 px-3.5 py-2 text-xs font-semibold text-[#86efac] transition-colors hover:bg-[#16A34A]/25"
            >
              <MessageSquareLock className="h-3.5 w-3.5" />
              Encrypted Chat
            </button>
          )}
          {onNavigate && activeGroup !== 'ALL' && (
            <button
              type="button"
              onClick={() => onNavigate('find-donors', { bloodGroup: activeGroup })}
              className="cursor-pointer rounded-xl border border-[#F8E8DC]/24 bg-[#D7193F]/90 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF4D6D]"
            >
              {activeGroup} Donors
            </button>
          )}
        </div>
      )}

      {/* Single Collapsible Bottom-Center Control Dock (solid dark RGBA, NO backdrop-filter over WebGL) */}
      {!webglError && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex flex-col items-center px-3 sm:px-6">
          {dockOpen ? (
            <div
              className="pointer-events-auto flex max-w-full flex-col gap-2.5 rounded-2xl border border-[#F8E8DC]/18 px-3.5 py-3 shadow-2xl"
              style={{ backgroundColor: 'rgba(25, 13, 39, 0.92)' }}
            >
              {/* Row 1: Blood Group Sack Selector */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveGroup('ALL')}
                  className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    activeGroup === 'ALL'
                      ? 'bg-[#FF4D6D] text-white'
                      : 'bg-white/6 text-[#D8C7F2] hover:bg-white/14 hover:text-white'
                  }`}
                >
                  All 8 Sacks
                </button>
                {BLOOD_GROUPS.map((bg) => {
                  const cnt = countsMap[bg].totalDonors;
                  const active = activeGroup === bg;
                  return (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setActiveGroup(bg)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? 'bg-[#D7193F] text-white'
                          : 'bg-white/6 text-[#F8E8DC] hover:bg-white/14 hover:text-white'
                      }`}
                    >
                      <span>{bg}</span>
                      <span
                        className={`rounded px-1 text-[10px] tabular-nums ${
                          active ? 'bg-black/25 text-white' : 'bg-white/10 text-[#FF8298]'
                        }`}
                      >
                        {cnt}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Animation & View Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#F8E8DC]/12 pt-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F8E8DC]/15 bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-[#F8E8DC]">
                  <Users className="h-3 w-3 text-[#FF8298]" />
                  {totalRosterDonors} Donors · {totalOpenRequests} Open Requests
                </span>

                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F8E8DC]/16 bg-white/8 px-3 py-1 text-[11px] font-semibold text-[#FFF8F4] transition-colors hover:bg-white/16"
                >
                  {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup('ALL');
                    resetCamRef.current?.();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F8E8DC]/16 bg-white/8 px-3 py-1 text-[11px] font-semibold text-[#FFF8F4] transition-colors hover:bg-white/16"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset View
                </button>

                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  aria-label="Hide 3D controls"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#D8C7F2] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Hide
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDockOpen(true)}
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F8E8DC]/20 px-4 py-2 text-xs font-semibold text-[#FFF8F4] shadow-xl transition-colors hover:border-[#FF4D6D]"
              style={{ backgroundColor: 'rgba(25, 13, 39, 0.92)' }}
            >
              <Users className="h-3.5 w-3.5 text-[#FF8298]" />
              Show 3D Controls
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
