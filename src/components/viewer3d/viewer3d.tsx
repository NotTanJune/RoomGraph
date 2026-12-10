import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { SceneGraph, SceneObject } from "@/types/room";
import { RotateCcw } from "lucide-react";
import { fmt } from "@/lib/scene";
import { buildRoom, disposeObject, type WallInfo } from "./build";

type Props = {
  scene: SceneGraph;
  selectedId: string | null;
  highlightIds: Set<string>;
  onSelect: (id: string | null) => void;
  onChangeObject: (id: string, patch: Partial<SceneObject>) => void;
};

type Ctx = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  room: THREE.Group | null;
  walls: WallInfo[];
  objects: THREE.Group | null;
  objectMap: Map<string, THREE.Group>;
  outline: THREE.Box3Helper | null;
  handle: THREE.Group;
  dimsKey: string;
};

/** Drag handle on top of the selected object: pull up/down to change its height. */
function makeHeightHandle() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xe8542a, depthTest: false, transparent: true });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 8), mat);
  stem.position.y = 0.11;
  const up = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 16), mat);
  up.position.y = 0.27;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
  knob.position.y = 0.17;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 24), mat);
  ring.position.y = 0.17;
  ring.rotation.x = Math.PI / 2;
  for (const m of [stem, up, knob, ring]) {
    m.renderOrder = 999;
    m.userData.heightHandle = true;
    g.add(m);
  }
  // generous invisible hit target
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.17;
  hit.userData.heightHandle = true;
  g.add(hit);
  g.visible = false;
  return g;
}

export function Viewer3D({ scene, selectedId, highlightIds, onSelect, onChangeObject }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<Ctx | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onChangeRef = useRef(onChangeObject);
  onChangeRef.current = onChangeObject;
  const liveRef = useRef({ scene, selectedId });
  liveRef.current = { scene, selectedId };
  const [heightDrag, setHeightDrag] = useState<{ label: string; h: number } | null>(null);

  const fitCamera = (s: SceneGraph) => {
    const c = ctxRef.current;
    if (!c) return;
    const { width: w, depth: d, height: h } = s.dimensions;
    const r = Math.max(w, d);
    c.camera.position.set(w * 0.55 + r * 0.35, h + r * 0.75, d * 0.6 + r * 0.75);
    c.controls.target.set(0, h * 0.25, 0);
    c.controls.update();
  };

  useEffect(() => {
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.1;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scn = new THREE.Scene();
    scn.background = new THREE.Color("#efe5d3");
    scn.fog = new THREE.Fog("#efe5d3", 18, 45);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 1.5;
    controls.maxDistance = 30;

    // image-based lighting gives soft, realistic bounce light and reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scn.environment = envTex;
    scn.environmentIntensity = 0.55;
    pmrem.dispose();
    scn.add(new THREE.HemisphereLight(0xfff1dc, 0x7a6a58, 0.45));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(-7, 6, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.015;
    sun.shadow.radius = 3;
    scn.add(sun);
    const fill = new THREE.DirectionalLight(0xbcd0ff, 0.35);
    fill.position.set(6, 4, -5);
    scn.add(fill);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: "#e6dac4", roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    ground.receiveShadow = true;
    scn.add(ground);
    const grid = new THREE.GridHelper(40, 80, 0x2a3554, 0x2a3554);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.09;
    grid.position.y = -0.055;
    scn.add(grid);

    const handle = makeHeightHandle();
    scn.add(handle);
    ctxRef.current = { renderer, scene: scn, camera, controls, room: null, walls: [], objects: null, objectMap: new Map(), outline: null, handle, dimsKey: "" };

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const tmp = new THREE.Vector3();
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      controls.update();
      const c = ctxRef.current;
      if (c) {
        for (const wl of c.walls) {
          tmp.copy(camera.position).sub(wl.center);
          const facing = tmp.dot(wl.normal) > 0 && camera.position.y < 40;
          const target = facing ? 0.07 : 1;
          wl.opacity += (target - wl.opacity) * 0.15;
          for (const m of wl.materials) {
            const base = (m.userData.base as number | undefined) ?? 1;
            m.opacity = wl.opacity * base;
            m.depthWrite = wl.opacity > 0.6;
          }
        }
      }
      renderer.render(scn, camera);
    };
    loop();

    const ray = new THREE.Raycaster();
    const ndc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    };
    let down: { x: number; y: number } | null = null;
    // height drag: vertical plane through the object facing the camera
    let hd: { id: string; plane: THREE.Plane; base: number; label: string } | null = null;
    const pd = (e: PointerEvent) => {
      const c = ctxRef.current;
      if (c?.handle.visible) {
        ray.setFromCamera(ndc(e), camera);
        if (ray.intersectObject(c.handle, true).length) {
          const { scene: s, selectedId: sid } = liveRef.current;
          const o = s.objects.find((x) => x.id === sid);
          if (o) {
            const n = new THREE.Vector3().subVectors(camera.position, new THREE.Vector3(o.x, 0, o.z)).setY(0).normalize();
            hd = { id: o.id, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(o.x, 0, o.z)), base: o.y, label: o.label };
            controls.enabled = false;
            renderer.domElement.setPointerCapture(e.pointerId);
            setHeightDrag({ label: o.label, h: o.height });
            e.stopImmediatePropagation();
            return;
          }
        }
      }
      down = { x: e.clientX, y: e.clientY };
    };
    const pm = (e: PointerEvent) => {
      if (!hd) return;
      ray.setFromCamera(ndc(e), camera);
      const p = new THREE.Vector3();
      if (!ray.ray.intersectPlane(hd.plane, p)) return;
      const H = liveRef.current.scene.dimensions.height;
      const h = Math.round(THREE.MathUtils.clamp(p.y - hd.base - 0.17, 0.02, H - hd.base) * 100) / 100;
      onChangeRef.current(hd.id, { height: h });
      setHeightDrag({ label: hd.label, h });
    };
    const pu = (e: PointerEvent) => {
      if (hd) {
        hd = null;
        controls.enabled = true;
        setHeightDrag(null);
        return;
      }
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 5) return;
      const c = ctxRef.current;
      if (!c?.objects) return;
      ray.setFromCamera(ndc(e), camera);
      const hit = ray.intersectObjects(c.objects.children, true)[0];
      onSelectRef.current((hit?.object.userData.objectId as string | undefined) ?? null);
    };
    const hover = (e: PointerEvent) => {
      const c = ctxRef.current;
      if (hd || !c?.handle.visible || e.buttons) return;
      ray.setFromCamera(ndc(e), camera);
      renderer.domElement.style.cursor = ray.intersectObject(c.handle, true).length ? "ns-resize" : "";
    };
    renderer.domElement.addEventListener("pointerdown", pd, { capture: true });
    renderer.domElement.addEventListener("pointermove", pm);
    renderer.domElement.addEventListener("pointermove", hover);
    renderer.domElement.addEventListener("pointerup", pu);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", pd, { capture: true });
      renderer.domElement.removeEventListener("pointermove", pm);
      renderer.domElement.removeEventListener("pointermove", hover);
      renderer.domElement.removeEventListener("pointerup", pu);
      envTex.dispose();
      controls.dispose();
      const c = ctxRef.current;
      if (c?.outline) { c.outline.geometry.dispose(); (c.outline.material as THREE.Material).dispose(); }
      disposeObject(scn);
      renderer.dispose();
      renderer.domElement.remove();
      ctxRef.current = null;
    };
  }, []);

  // rebuild on scene change
  useEffect(() => {
    const c = ctxRef.current;
    if (!c) return;
    if (c.room) {
      c.scene.remove(c.room);
      disposeObject(c.room);
    }
    const prevOpacity = new Map(c.walls.map((w) => [w.side, w.opacity]));
    const built = buildRoom(scene);
    for (const wl of built.walls) {
      for (const m of wl.materials) m.userData.base = m.opacity;
      wl.opacity = prevOpacity.get(wl.side) ?? 1;
    }
    c.room = built.root;
    c.walls = built.walls;
    c.objects = built.objects;
    c.objectMap = built.objectMap;
    c.scene.add(built.root);
    const key = `${scene.dimensions.width}x${scene.dimensions.depth}x${scene.dimensions.height}`;
    if (key !== c.dimsKey) {
      c.dimsKey = key;
      fitCamera(scene);
    }
  }, [scene]);

  // selection + highlight
  useEffect(() => {
    const c = ctxRef.current;
    if (!c) return;
    if (c.outline) {
      c.scene.remove(c.outline);
      c.outline.geometry.dispose();
      (c.outline.material as THREE.Material).dispose();
      c.outline = null;
    }
    c.objectMap.forEach((g, id) => {
      const on = id === selectedId ? 0xe8542a : highlightIds.has(id) ? 0xf2b33d : null;
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!m || !("emissive" in m)) return;
        if (m.userData.origEmissive === undefined) {
          m.userData.origEmissive = m.emissive.getHex();
          m.userData.origIntensity = m.emissiveIntensity;
        }
        if (on !== null) {
          m.emissive.setHex(on);
          m.emissiveIntensity = id === selectedId ? 0.32 : 0.28;
        } else {
          m.emissive.setHex(m.userData.origEmissive as number);
          m.emissiveIntensity = m.userData.origIntensity as number;
        }
      });
    });
    const sel = selectedId ? c.objectMap.get(selectedId) : undefined;
    const so = selectedId ? scene.objects.find((o) => o.id === selectedId) : undefined;
    if (sel && so) {
      const b = new THREE.Box3().setFromObject(sel).expandByScalar(0.03);
      const helper = new THREE.Box3Helper(b, new THREE.Color(0xe8542a));
      c.outline = helper;
      c.scene.add(helper);
      c.handle.position.set(so.x, so.y + so.height, so.z);
      c.handle.visible = true;
    } else {
      c.handle.visible = false;
    }
  }, [selectedId, highlightIds, scene]);

  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} data-testid="viewer-3d" className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      <button
        data-testid="button-reset-camera"
        onClick={() => fitCamera(scene)}
        className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded border border-border bg-card/90 px-2.5 py-1.5 text-xs text-muted-foreground backdrop-blur transition hover:text-foreground"
      >
        <RotateCcw className="h-3 w-3" /> Reset view
      </button>
      {heightDrag && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded bg-foreground/85 px-2.5 py-1 font-mono text-xs text-background" data-testid="text-height-drag">
          {heightDrag.label} · {fmt(heightDrag.h)} m tall
        </div>
      )}
    </div>
  );
}
