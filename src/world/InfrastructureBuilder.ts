import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  CHARON_CANAL_MAP_PTS,
  distToPolyline2D,
  getSouthCoastMapY,
  getTerrainElevation,
  getWestCoastMapX,
  MAP_ROADS,
  MAP_WORLD_H,
  MAP_WORLD_W,
  mapToWorld,
  WEST_DOCK_PIERS_MAP,
  worldToMap
} from '../data/n109ShowcaseData';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { SkyVisibilityMap } from '../graphics/SkyVisibilityMap';
import {
  enhanceMaterialWithRainPuddles,
  WetGroundUniforms
} from '../graphics/WetRainGroundMaterial';

interface TrafficLane {
  curve: THREE.CatmullRomCurve3;
  laneOffset: number;
  direction: 1 | -1;
  speed: number;
}

interface VehicleState {
  laneIdx: number;
  t: number;
  speedScale: number;
  lengthScale: number;
}

function buildHighwayRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  width: number,
  thickness: number,
  segments = 140
): {
  deckGeo: THREE.BufferGeometry;
  leftRailGeo: THREE.BufferGeometry;
  rightRailGeo: THREE.BufferGeometry;
} {
  const pts = curve.getSpacedPoints(segments);
  const up = new THREE.Vector3(0, 1, 0);

  const deckPositions: number[] = [];
  const deckNormals: number[] = [];
  const deckUvs: number[] = [];
  const deckIndices: number[] = [];

  const leftRailPos: number[] = [];
  const rightRailPos: number[] = [];
  const railIndices: number[] = [];

  const halfW = width * 0.5;
  const totalLen = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    const tangent = curve.getTangent(i / segments).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const tl = p.clone().addScaledVector(right, -halfW);
    const tr = p.clone().addScaledVector(right, halfW);
    const bl = tl.clone().add(new THREE.Vector3(0, -thickness, 0));
    const br = tr.clone().add(new THREE.Vector3(0, -thickness, 0));

    deckPositions.push(tl.x, tl.y, tl.z, tr.x, tr.y, tr.z, bl.x, bl.y, bl.z, br.x, br.y, br.z);
    deckNormals.push(0, 1, 0, 0, 1, 0, -right.x, -0.4, -right.z, right.x, -0.4, right.z);

    const vCoord = (i / segments) * Math.max(8, totalLen * 0.08);
    deckUvs.push(0, vCoord, 1, vCoord, 0, vCoord, 1, vCoord);

    const lTop = tl.clone().add(new THREE.Vector3(0, 0.42, 0));
    const lBot = tl.clone().add(new THREE.Vector3(0, 0.1, 0));
    leftRailPos.push(lBot.x, lBot.y, lBot.z, lTop.x, lTop.y, lTop.z);

    const rTop = tr.clone().add(new THREE.Vector3(0, 0.42, 0));
    const rBot = tr.clone().add(new THREE.Vector3(0, 0.1, 0));
    rightRailPos.push(rBot.x, rBot.y, rBot.z, rTop.x, rTop.y, rTop.z);

    if (i < segments) {
      const a = i * 4;
      const b = (i + 1) * 4;
      deckIndices.push(a + 0, b + 0, a + 1, a + 1, b + 0, b + 1);
      deckIndices.push(a + 2, b + 2, a + 0, a + 0, b + 2, b + 0);
      deckIndices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
      deckIndices.push(a + 3, b + 3, a + 2, a + 2, b + 3, b + 2);

      const ra = i * 2;
      const rb = (i + 1) * 2;
      railIndices.push(ra, rb, ra + 1, ra + 1, rb, rb + 1);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPositions, 3));
  deckGeo.setAttribute('normal', new THREE.Float32BufferAttribute(deckNormals, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();

  const makeRailGeo = (arr: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setIndex(railIndices);
    g.computeVertexNormals();
    return g;
  };

  return {
    deckGeo,
    leftRailGeo: makeRailGeo(leftRailPos),
    rightRailGeo: makeRailGeo(rightRailPos)
  };
}

function createNocturnalRoadTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eCtx = emCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#0d111b';
  ctx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#525252';
  rCtx.fillRect(0, 0, w, h);

  // 雨夜积水镜面低粗糙度水斑
  for (let p = 0; p < 8; p++) {
    const px = 40 + ((p * 67) % (w - 80));
    const py = 32 + ((p * 113) % (h - 64));
    const grad = rCtx.createRadialGradient(px, py, 6, px, py, 48);
    grad.addColorStop(0, '#0e0e0e');
    grad.addColorStop(1, 'rgba(82,82,82,0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(0, 0, w, h);
  }

  // 柔和的路灯地面光晕池
  const pool1 = eCtx.createRadialGradient(w * 0.5, h * 0.25, 8, w * 0.5, h * 0.25, 130);
  pool1.addColorStop(0, '#1e2c48');
  pool1.addColorStop(1, '#000000');
  eCtx.fillStyle = pool1;
  eCtx.fillRect(0, 0, w, h * 0.5);

  const pool2 = eCtx.createRadialGradient(w * 0.5, h * 0.75, 8, w * 0.5, h * 0.75, 130);
  pool2.addColorStop(0, '#2a1a32');
  pool2.addColorStop(1, '#000000');
  eCtx.fillStyle = pool2;
  eCtx.fillRect(0, h * 0.5, w, h * 0.5);

  // 沥青微砂砾
  for (let i = 0; i < 3600; i++) {
    const x = (i * 73) % w;
    const y = (i * 137) % h;
    const v = 13 + (i % 15);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // 中央琥珀双黄线
  ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
  eCtx.fillStyle = 'rgba(217, 119, 6, 0.42)';
  ctx.fillRect(w * 0.5 - 4, 0, 2.5, h);
  ctx.fillRect(w * 0.5 + 1.5, 0, 2.5, h);
  eCtx.fillRect(w * 0.5 - 4, 0, 2.5, h);
  eCtx.fillRect(w * 0.5 + 1.5, 0, 2.5, h);

  // 车道冷白分道虚线
  ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
  eCtx.fillStyle = 'rgba(148, 163, 184, 0.32)';
  for (let y = 14; y < h; y += 64) {
    ctx.fillRect(w * 0.25 - 1.5, y, 2.5, 28);
    ctx.fillRect(w * 0.75 - 1.0, y, 2.5, 28);
    eCtx.fillRect(w * 0.25 - 1.5, y, 2.5, 28);
    eCtx.fillRect(w * 0.75 - 1.0, y, 2.5, 28);
  }

  // 路肩边线
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  eCtx.fillStyle = 'rgba(244, 63, 94, 0.28)';
  ctx.fillRect(7, 0, 3, h);
  ctx.fillRect(w - 10, 0, 3, h);
  eCtx.fillRect(7, 0, 3, h);
  eCtx.fillRect(w - 10, 0, 3, h);

  const makeTex = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };

  return {
    map: makeTex(canvas, true),
    emissiveMap: makeTex(emCanvas, true),
    roughnessMap: makeTex(rCanvas, false)
  };
}

function applyWorldPlanarUV(geo: THREE.BufferGeometry, scale = 0.03): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * scale, pos.getZ(i) * scale);
  }
  uv.needsUpdate = true;
}

export class InfrastructureBuilder {
  public infraGroup = new THREE.Group();
  public reflector?: Reflector;

  private lanes: TrafficLane[] = [];
  private vehicles: VehicleState[] = [];
  private waterNormalMap?: THREE.CanvasTexture;
  private nightBoats: Array<{
    group: THREE.Group;
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
  }> = [];
  private carBodyInst!: THREE.InstancedMesh;
  private carCabinInst!: THREE.InstancedMesh;
  private headlightInst!: THREE.InstancedMesh;
  private headlightPoolInst!: THREE.InstancedMesh;
  private taillightInst!: THREE.InstancedMesh;
  private readonly vehicleCount = 88;
  private wetUniforms!: WetGroundUniforms;
  private railCurve?: THREE.CatmullRomCurve3;
  private trainCars: Array<{ mesh: THREE.Group; offset: number }> = [];
  private walkers: Array<{
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    speed: number;
    phase: number;
    hasUmbrella: boolean;
    hScale: number;
  }> = [];
  private pedTorsoInst?: THREE.InstancedMesh;
  private pedHeadInst?: THREE.InstancedMesh;
  private pedLegLInst?: THREE.InstancedMesh;
  private pedLegRInst?: THREE.InstancedMesh;
  private pedUmbrellaInst?: THREE.InstancedMesh;
  private rainLines?: THREE.LineSegments;
  private rainMat?: THREE.ShaderMaterial;
  private steamPlumes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number; speed: number }> = [];
  private dummy = new THREE.Object3D();
  private tempPos = new THREE.Vector3();
  private tempTangent = new THREE.Vector3();
  private tempRight = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  constructor(
    private parentGroup: THREE.Group,
    private textures: ProceduralTextures,
    private skyVis: SkyVisibilityMap
  ) {
    this.parentGroup.add(this.infraGroup);
    this.wetUniforms = {
      uTime: { value: 0 },
      uWetness: { value: 0.88 },
      uRain: { value: 0.72 },
      uSkyVisTex: { value: this.skyVis.texture },
      uSkyVisBounds: { value: this.skyVis.bounds }
    };
  }

  public buildAll(): void {
    this.buildWaterwaysLandmassAndPiers();
    this.buildEndlessMetropolisHorizon();
    this.buildTopographicHillsAndForest();
    this.buildRoadRailAndCanalBridges();
    this.buildCableStayedBayBridge();
    this.buildWaterfrontPromenadeLightsAndBoats();
    this.buildInstancedTrafficSystem();
    this.buildStreetLifeAndRainAtmosphere();
    this.buildFreightTrainAndPedestrians();
  }

  /**
   * 1. 严格复刻 n109_city_map.html 的西港水域、南部海湾、蜿蜒贯穿的卡戎运河与西区码头四座货运栈桥！
   */
  private buildWaterwaysLandmassAndPiers(): void {
    const mirrorGeo = new THREE.PlaneGeometry(1100, 1100);
    try {
      this.reflector = new Reflector(mirrorGeo, {
        clipBias: 0.003,
        textureWidth: Math.min(1024, Math.floor(window.innerWidth * 0.65)),
        textureHeight: Math.min(1024, Math.floor(window.innerHeight * 0.65)),
        color: 0x3a4966
      });
      this.reflector.rotation.x = -Math.PI / 2;
      this.reflector.position.y = -0.32;
      this.infraGroup.add(this.reflector);
    } catch (err) {
      console.warn('Reflector fallback:', err);
    }

    // 微浪拉丝暗黑镜面海水层（结合水波法线将高楼灯光拉长成垂直闪烁倒影）
    this.waterNormalMap = this.textures.createWaterRippleNormalMap();
    const waterSurface = new THREE.Mesh(
      mirrorGeo,
      new THREE.MeshPhysicalMaterial({
        color: '#050b18',
        normalMap: this.waterNormalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.14,
        metalness: 0.25,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.56
      })
    );
    waterSurface.rotation.x = -Math.PI / 2;
    waterSurface.position.y = -0.28;
    this.infraGroup.add(waterSurface);

    const wetGroundMaps = this.textures.getWetAsphalt(1, 1);
    const landMat = new THREE.MeshStandardMaterial({
      color: '#1b2232',
      map: wetGroundMaps.map,
      normalMap: wetGroundMaps.normalMap,
      normalScale: new THREE.Vector2(0.15, 0.15),
      roughness: 0.80,
      metalness: 0.05
    });
    enhanceMaterialWithRainPuddles(landMat, this.wetUniforms, {
      isRoad: false,
      puddleScale: 0.22,
      rippleStrength: 0.14,
      maxGlossRoughness: 0.26
    });

    // --- A. 主城区北东半岛陆地（卡戎运河以北与以东） ---
    const mainShape = new THREE.Shape();
    const [nwX, nwZ] = mapToWorld(getWestCoastMapX(0), 0);
    mainShape.moveTo(nwX, nwZ);
    const [neX, neZ] = mapToWorld(MAP_WORLD_W + 120, 0);
    mainShape.lineTo(neX, neZ);
    const [seX, seZ] = mapToWorld(MAP_WORLD_W + 120, getSouthCoastMapY(MAP_WORLD_W));
    mainShape.lineTo(seX, seZ);

    // 南海岸从东向西至卡戎运河东岸河口 (mx: 1800 -> 896)
    for (let mx = MAP_WORLD_W; mx >= 896; mx -= 36) {
      const [wx, wz] = mapToWorld(mx, getSouthCoastMapY(mx));
      mainShape.lineTo(wx, wz);
    }

    // 沿卡戎运河东/北岸逆流而上：[[896, 1135], [866, 798], [776, 636], [460, 604], [coastX(604), 604]]
    const canalNorthBank: Array<[number, number]> = [
      [896, getSouthCoastMapY(896)],
      [866, 798],
      [776, 636],
      [460, 604],
      [getWestCoastMapX(604), 604]
    ];
    for (const [cmx, cmy] of canalNorthBank) {
      const [wx, wz] = mapToWorld(cmx, cmy);
      mainShape.lineTo(wx, wz);
    }

    // 沿西港海岸线向北回到起点 (my: 580 -> 0)
    for (let my = 580; my >= 0; my -= 28) {
      const [wx, wz] = mapToWorld(getWestCoastMapX(my), my);
      mainShape.lineTo(wx, wz);
    }
    mainShape.closePath();

    const mainLandGeo = new THREE.ExtrudeGeometry(mainShape, {
      depth: 1.45,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.35,
      bevelSegments: 2
    });
    mainLandGeo.rotateX(Math.PI / 2);
    applyWorldPlanarUV(mainLandGeo, 0.22);

    const mainLandMesh = new THREE.Mesh(mainLandGeo, landMat);
    mainLandMesh.position.y = 0.85;
    mainLandMesh.receiveShadow = true;
    this.infraGroup.add(mainLandMesh);

    // --- B. 西南卡戎独立陆块（被卡戎运河与西港、南海湾三面环抱！） ---
    const charonShape = new THREE.Shape();
    const canalSouthBank: Array<[number, number]> = [
      [getWestCoastMapX(646), 646],
      [460, 646],
      [744, 674],
      [824, 804],
      [854, getSouthCoastMapY(854)]
    ];
    canalSouthBank.forEach(([cmx, cmy], idx) => {
      const [wx, wz] = mapToWorld(cmx, cmy);
      if (idx === 0) charonShape.moveTo(wx, wz);
      else charonShape.lineTo(wx, wz);
    });

    // 卡戎南岸线向西 (mx: 830 -> coastX(1110))
    const swCornerX = getWestCoastMapX(1110);
    for (let mx = 830; mx >= swCornerX; mx -= 32) {
      const [wx, wz] = mapToWorld(mx, getSouthCoastMapY(mx));
      charonShape.lineTo(wx, wz);
    }

    // 卡戎西港岸线向北 (my: 1100 -> 646)
    for (let my = 1100; my >= 650; my -= 26) {
      const [wx, wz] = mapToWorld(getWestCoastMapX(my), my);
      charonShape.lineTo(wx, wz);
    }
    charonShape.closePath();

    const charonLandGeo = new THREE.ExtrudeGeometry(charonShape, {
      depth: 1.45,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.35,
      bevelSegments: 2
    });
    charonLandGeo.rotateX(Math.PI / 2);
    applyWorldPlanarUV(charonLandGeo, 0.22);

    const charonLandMesh = new THREE.Mesh(charonLandGeo, landMat);
    charonLandMesh.position.y = 0.85;
    charonLandMesh.receiveShadow = true;
    this.infraGroup.add(charonLandMesh);

    // --- C. 卡戎运河两岸冷青色荧光护岸灯线（凸显运河水道视觉识别度！） ---
    const canalEdgeMat = new THREE.MeshBasicMaterial({ color: '#0891b2' });
    for (const bankPts of [canalNorthBank, canalSouthBank]) {
      const curvePts = bankPts.map(([mx, my]) => {
        const [wx, wz] = mapToWorld(mx, my);
        return new THREE.Vector3(wx, 0.92, wz);
      });
      const bankCurve = new THREE.CatmullRomCurve3(curvePts);
      const tubeGeo = new THREE.TubeGeometry(bankCurve, 64, 0.14, 6, false);
      this.infraGroup.add(new THREE.Mesh(tubeGeo, canalEdgeMat));
    }

    // --- D. 西区码头 4 座伸入西港的钢筋混凝土货运栈桥（1:1 对应 n109_city_map.html lines 765-770） ---
    const pierDeckMat = new THREE.MeshStandardMaterial({
      color: '#1e2736',
      roughness: 0.65,
      metalness: 0.25
    });
    const bollardMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      roughness: 0.4,
      metalness: 0.6
    });
    for (const [pmx, pmy, pmw, pmh] of WEST_DOCK_PIERS_MAP) {
      const [wx, wz] = mapToWorld(pmx + pmw * 0.5, pmy + pmh * 0.5);
      const pw = pmw * 0.3;
      const pd = pmh * 0.3;

      const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.9, pd), pierDeckMat);
      pierDeck.position.set(wx, 0.65, wz);
      pierDeck.castShadow = true;
      pierDeck.receiveShadow = true;
      this.infraGroup.add(pierDeck);

      // 栈桥水下桩基与系船柱
      for (let px = -pw * 0.42; px <= pw * 0.42; px += pw * 0.28) {
        for (const pz of [-pd * 0.38, pd * 0.38]) {
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.8, 8), pierDeckMat);
          pile.position.set(wx + px, -0.1, wz + pz);
          this.infraGroup.add(pile);

          const bollard = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.18, 0.35, 8),
            bollardMat
          );
          bollard.position.set(wx + px, 1.25, wz + pz);
          this.infraGroup.add(bollard);
        }
      }
    }

    // 西港外海防波堤礁石与红光航标灯塔
    const rockMat = new THREE.MeshStandardMaterial({ color: '#141924', roughness: 0.92 });
    const harborRocks: Array<[number, number, number]> = [
      [-236, 48, 3.6],
      [-242, 82, 4.2],
      [-228, 126, 3.4],
      [-82, 168, 3.8],
      [18, 174, 3.2]
    ];
    for (const [rx, rz, rr] of harborRocks) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 1), rockMat);
      rock.position.set(rx, 0.15, rz);
      rock.scale.set(1.35, 0.6, 1.1);
      rock.castShadow = true;
      this.infraGroup.add(rock);
    }

    const beaconTower = new THREE.Group();
    beaconTower.position.set(-236, 0.4, 48);
    const bCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.3, 8.5, 10),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 })
    );
    bCol.position.y = 4.25;
    beaconTower.add(bCol);
    const bLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#f43f5e' })
    );
    bLamp.position.y = 9.0;
    beaconTower.add(bLamp);
    this.infraGroup.add(beaconTower);
  }

  /**
   * 2. 北麓双山脊高地（西北暗点基地高地 & 东北老大客厅高地）与东南禁猎区暗黑密林地形
   */
  private buildTopographicHillsAndForest(): void {
    const segX = 110;
    const segZ = 76;
    const hillGeo = new THREE.PlaneGeometry(580, 390, segX, segZ);
    hillGeo.rotateX(-Math.PI / 2);

    const pos = hillGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const [mx, my] = worldToMap(wx, wz);
      const elev = getTerrainElevation(wx, wz);

      // 仅在山地隆起区域抬升网格，平地及水域沉于主陆板之下以避免 Z-fighting
      if (
        elev > 1.05 &&
        mx > getWestCoastMapX(my) + 12 &&
        my < getSouthCoastMapY(mx) - 12 &&
        distToPolyline2D(mx, my, CHARON_CANAL_MAP_PTS) > 26
      ) {
        pos.setY(i, elev);
      } else {
        pos.setY(i, -0.65);
      }
    }
    hillGeo.computeVertexNormals();

    const hillMat = new THREE.MeshStandardMaterial({
      color: '#111622',
      roughness: 0.9,
      metalness: 0.08
    });
    const hillMesh = new THREE.Mesh(hillGeo, hillMat);
    hillMesh.receiveShadow = true;
    hillMesh.castShadow = true;
    this.infraGroup.add(hillMesh);

    // 暗夜冷杉/枯木密林 InstancedMesh（分布于西北山麓、东北山麓及东南临空高速山林，严格避开道路与建筑）
    const treeCount = 1350;
    const treeGeo = new THREE.ConeGeometry(2.1, 6.4, 6);
    const treeMat = new THREE.MeshStandardMaterial({
      color: '#0b1018',
      roughness: 0.94
    });
    const forestInst = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);

    let placed = 0;
    let seed = 17;
    const nextRand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const clusters: Array<[number, number, number, number, number]> = [
      // [mapCx, mapCy, rx, ry, count]
      [425, 220, 220, 110, 420], // 西北暗点北麓林带
      [1375, 240, 210, 105, 360], // 东北老大客厅山林
      [880, 95, 250, 85, 220], // 正北远山林带
      [1630, 890, 180, 210, 350] // 东南临空高速禁猎区林海 (IMG_9250)
    ];

    for (const [cx, cy, rx, ry, cCount] of clusters) {
      for (let k = 0; k < cCount && placed < treeCount; k++) {
        const ang = nextRand() * Math.PI * 2;
        const rad = Math.sqrt(nextRand());
        const mx = cx + Math.cos(ang) * rx * rad;
        const my = cy + Math.sin(ang) * ry * rad;

        // 避开暗点基地与老大客厅核心院落及高架/山路
        const nearBase = Math.hypot(mx - 425, my - 245) < 78;
        const nearParlor = Math.hypot(mx - 1375, my - 270) < 58;
        const nearExpwy =
          distToPolyline2D(mx, my, MAP_ROADS.expressway[0]) < 28 ||
          distToPolyline2D(mx, my, MAP_ROADS.arterials[4]) < 22 ||
          distToPolyline2D(mx, my, MAP_ROADS.arterials[5]) < 22;

        if (nearBase || nearParlor || nearExpwy || mx < getWestCoastMapX(my) + 15) {
          this.dummy.scale.set(0, 0, 0);
        } else {
          const [wx, wz] = mapToWorld(mx, my);
          const wy = getTerrainElevation(wx, wz);
          const s = 0.72 + nextRand() * 1.15;
          this.dummy.position.set(wx, wy + s * 2.4, wz);
          this.dummy.rotation.y = nextRand() * Math.PI * 2;
          this.dummy.scale.set(s, s * (0.9 + nextRand() * 0.45), s);
        }
        this.dummy.updateMatrix();
        forestInst.setMatrixAt(placed++, this.dummy.matrix);
      }
    }
    forestInst.instanceMatrix.needsUpdate = true;
    this.infraGroup.add(forestInst);
  }

  /**
   * 3. 1:1 复刻 n109_city_map.html 的四级交通网：
   *    - 临空高架快速路 (Linkon Expwy) & 西延高架匝道
   *    - 索隆酒店中心环岛 (Solon Central Roundabout)
   *    - 乌梅尔塔街与七条主干道（含跨卡戎运河拱桥、北麓盘山公路）
   *    - 次级街巷网（含奇物工坊无灯暗巷）与卡戎工业货运铁轨
   */
  private buildRoadRailAndCanalBridges(): void {
    const roadTex = createNocturnalRoadTexture();
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadTex.map,
      emissiveMap: roadTex.emissiveMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.36,
      roughnessMap: roadTex.roughnessMap,
      roughness: 0.26,
      metalness: 0.25,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12
    });
    enhanceMaterialWithRainPuddles(roadMat, this.wetUniforms, {
      isRoad: true,
      puddleScale: 1.0,
      rippleStrength: 0.28,
      maxGlossRoughness: 0.045
    });

    const secondaryMat = new THREE.MeshStandardMaterial({
      color: '#111622',
      roughness: 0.34,
      metalness: 0.22
    });
    enhanceMaterialWithRainPuddles(secondaryMat, this.wetUniforms, {
      isRoad: true,
      puddleScale: 0.85,
      rippleStrength: 0.22,
      maxGlossRoughness: 0.07
    });

    const pierMat = new THREE.MeshStandardMaterial({
      color: '#141a26',
      roughness: 0.68,
      metalness: 0.28
    });

    const amberRailMat = new THREE.MeshBasicMaterial({ color: '#f59e0b', side: THREE.DoubleSide });
    const crimsonRailMat = new THREE.MeshBasicMaterial({ color: '#fb7185', side: THREE.DoubleSide });
    const cyanRailMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide });

    // --- A. Tier 1: 临空高速高架 (Linkon Expressway) + 北环西延高架 ---
    const expwyMainCurve = new THREE.CatmullRomCurve3(
      MAP_ROADS.expressway[0].map(([mx, my], idx) => {
        const [wx, wz] = mapToWorld(mx, my);
        const elev = Math.max(getTerrainElevation(wx, wz) + 8.2, 10.5 + Math.sin(idx * 0.5) * 1.6);
        return new THREE.Vector3(wx, elev, wz);
      })
    );
    this.buildElevatedViaduct(expwyMainCurve, 8.8, 1.15, roadMat, crimsonRailMat, pierMat, true);
    this.registerDualLanes(expwyMainCurve, 8.8, 22);

    const expwyWestBypass = new THREE.CatmullRomCurve3(
      MAP_ROADS.expressway[1].map(([mx, my], idx) => {
        const [wx, wz] = mapToWorld(mx, my);
        const elev = idx === 0 ? 11.2 : Math.max(getTerrainElevation(wx, wz) + 6.4, 8.2);
        return new THREE.Vector3(wx, elev, wz);
      })
    );
    this.buildElevatedViaduct(expwyWestBypass, 7.2, 1.0, roadMat, cyanRailMat, pierMat, true);
    this.registerDualLanes(expwyWestBypass, 7.2, 19);

    // 北口高速龙门指示牌 "↑ 通往临空市 LINKON CITY"
    const [signX, signZ] = mapToWorld(1108, 55);
    const gantry = new THREE.Group();
    gantry.position.set(signX, 11.2, signZ);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 2.1),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '↑ LINKON CITY 临空市',
          'N109 EXPRESSWAY INTERCHANGE',
          '#fbbf24',
          '#090d16'
        ),
        side: THREE.DoubleSide
      })
    );
    signBoard.position.y = 5.4;
    gantry.add(signBoard);
    for (const sx of [-4.8, 4.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 5.8, 8), pierMat);
      post.position.set(sx, 2.9, 0);
      gantry.add(post);
    }
    this.infraGroup.add(gantry);

    // --- B. 索隆酒店正中心环岛 (Solon Central Roundabout: map 910, 585 -> world 3.0, -4.5) ---
    const [solonX, solonZ] = mapToWorld(910, 585);
    const ringRadius = 16.5;
    const roundaboutGeo = new THREE.RingGeometry(12.2, 20.6, 56);
    roundaboutGeo.rotateX(-Math.PI / 2);
    const roundaboutMesh = new THREE.Mesh(roundaboutGeo, roadMat);
    roundaboutMesh.position.set(solonX, 0.92, solonZ);
    roundaboutMesh.receiveShadow = true;
    this.infraGroup.add(roundaboutMesh);

    // 环岛内外金色路缘灯圈与古典路灯
    for (const r of [12.15, 20.65]) {
      const curb = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.1, 8, 64),
        new THREE.MeshBasicMaterial({ color: '#f59e0b' })
      );
      curb.rotation.x = Math.PI / 2;
      curb.position.set(solonX, 0.96, solonZ);
      this.infraGroup.add(curb);
    }

    const roundaboutPts: THREE.Vector3[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      roundaboutPts.push(
        new THREE.Vector3(
          solonX + Math.cos(a) * ringRadius,
          0.95,
          solonZ + Math.sin(a) * ringRadius
        )
      );
    }
    const roundaboutCurve = new THREE.CatmullRomCurve3(roundaboutPts, true);
    this.lanes.push({ curve: roundaboutCurve, laneOffset: -1.4, direction: 1, speed: 12 });
    this.lanes.push({ curve: roundaboutCurve, laneOffset: 1.4, direction: -1, speed: 11 });

    // --- C. Tier 2: 七条城市主干道（含乌梅尔塔街、跨卡戎运河桥、北麓盘山道） ---
    MAP_ROADS.arterials.forEach((poly, idx) => {
      const curvePts = poly.map(([mx, my]) => {
        const [wx, wz] = mapToWorld(mx, my);
        let wy = getTerrainElevation(wx, wz) + 0.08;
        // 跨越卡戎运河处自动拱起形成跨河桥面！
        const canalD = distToPolyline2D(mx, my, CHARON_CANAL_MAP_PTS);
        if (canalD < 48) {
          wy += (1.0 - canalD / 48) * 2.2;
        }
        return new THREE.Vector3(wx, wy, wz);
      });

      // 加密采样点使跨运河桥与盘山坡度自然贴合地形
      const densePts: THREE.Vector3[] = [];
      const rawCurve = new THREE.CatmullRomCurve3(curvePts);
      const samples = 48;
      for (let s = 0; s <= samples; s++) {
        const p = rawCurve.getPoint(s / samples);
        const [mx, my] = worldToMap(p.x, p.z);
        const canalD = distToPolyline2D(mx, my, CHARON_CANAL_MAP_PTS);
        let h = getTerrainElevation(p.x, p.z) + 0.08;
        if (canalD < 36) {
          h = 0.93 + Math.cos((canalD / 36) * Math.PI * 0.5) * 2.4;
        }
        densePts.push(new THREE.Vector3(p.x, h, p.z));
      }

      const artCurve = new THREE.CatmullRomCurve3(densePts);
      const width = idx === 0 ? 7.6 : 6.4; // 乌梅尔塔街最宽阔
      const { deckGeo } = buildHighwayRibbonGeometry(artCurve, width, 0.22, 96);
      const mesh = new THREE.Mesh(deckGeo, roadMat);
      mesh.receiveShadow = true;
      this.infraGroup.add(mesh);

      if (idx <= 3 || idx === 6) {
        this.registerDualLanes(artCurve, width, 14);
      }

      // 主干道沿街低调现代路灯（乌梅尔塔街配冰蓝与暖金交错灯头）
      this.populateStreetLampsAlongCurve(
        artCurve,
        width * 0.56,
        idx === 0 ? '#bae6fd' : '#fde68a',
        28
      );
    });

    // 在卡戎运河两座主要跨河处建造精致的钢拱跨河桥桁架！
    const canalBridgesMap: Array<[number, number, number]> = [
      [795, 682, -0.68], // 卡戎脊线干道跨河主桥（连接索隆中心与卡戎东区）
      [495, 625, 0.0] // 卡戎西区跨运河北桥
    ];
    for (const [bmx, bmy, rotY] of canalBridgesMap) {
      const [bx, bz] = mapToWorld(bmx, bmy);
      const bridgeArch = new THREE.Group();
      bridgeArch.position.set(bx, 0.85, bz);
      bridgeArch.rotation.y = rotY;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 16.5), roadMat);
      deck.position.y = 2.1;
      bridgeArch.add(deck);

      for (const sx of [-3.9, 3.9]) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(7.2, 0.24, 8, 24, Math.PI),
          new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.75, roughness: 0.3 })
        );
        arch.rotation.y = Math.PI / 2;
        arch.position.set(sx, 1.2, 0);
        bridgeArch.add(arch);

        const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 16.2), cyanRailMat);
        neonStrip.position.set(sx, 2.45, 0);
        bridgeArch.add(neonStrip);
      }
      this.infraGroup.add(bridgeArch);
    }

    // --- D. Tier 3: 次级街巷网格（严格保留奇物工坊西侧 x=590 无照明暗巷！） ---
    for (const secPoly of MAP_ROADS.secondary) {
      const pts = secPoly.map(([mx, my]) => {
        const [wx, wz] = mapToWorld(mx, my);
        return new THREE.Vector3(wx, getTerrainElevation(wx, wz) + 0.05, wz);
      });
      const secCurve = new THREE.CatmullRomCurve3(pts);
      const isDarkAlley = secPoly[0][0] === 590 && secPoly[1][0] === 590;
      const { deckGeo } = buildHighwayRibbonGeometry(
        secCurve,
        isDarkAlley ? 2.8 : 4.2,
        0.1,
        24
      );
      const secMesh = new THREE.Mesh(deckGeo, secondaryMat);
      secMesh.receiveShadow = true;
      this.infraGroup.add(secMesh);
    }

    // --- E. 卡戎西南工业货运铁路 (Freight Rail: 西区码头 -> 废弃工厂 -> 盖亚南侧) ---
    const railPts = MAP_ROADS.rail[0].map(([mx, my]) => {
      const [wx, wz] = mapToWorld(mx, my);
      return new THREE.Vector3(wx, 0.92, wz);
    });
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    this.railCurve = railCurve;
    const railLen = railCurve.getLength();
    const sleeperCount = Math.floor(railLen / 1.4);
    const sleeperMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.88 });
    const steelRailMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.88,
      roughness: 0.24
    });

    for (let i = 0; i <= sleeperCount; i++) {
      const u = i / sleeperCount;
      const p = railCurve.getPointAt(u);
      const tan = railCurve.getTangentAt(u).normalize();
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.32), sleeperMat);
      sleeper.position.copy(p);
      sleeper.rotation.y = Math.atan2(tan.x, tan.z);
      this.infraGroup.add(sleeper);
    }

    for (const railOff of [-0.72, 0.72]) {
      const offsetPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        const p = railCurve.getPointAt(u);
        const tan = railCurve.getTangentAt(u).normalize();
        const right = new THREE.Vector3().crossVectors(tan, this.upVec).normalize();
        offsetPts.push(p.clone().addScaledVector(right, railOff).add(new THREE.Vector3(0, 0.1, 0)));
      }
      const rCurve = new THREE.CatmullRomCurve3(offsetPts);
      const rGeo = new THREE.TubeGeometry(rCurve, 64, 0.07, 6, false);
      this.infraGroup.add(new THREE.Mesh(rGeo, steelRailMat));
    }

    // 南部跨湾通道高架连接线（连接卡戎南岸与东南临空高速，承载斜拉大桥桥面）
    const bayBridgeRoadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-125, 4.5, 146),
      new THREE.Vector3(-68, 12.8, 164),
      new THREE.Vector3(-16, 15.6, 166),
      new THREE.Vector3(28, 16.2, 166),
      new THREE.Vector3(72, 15.6, 166),
      new THREE.Vector3(128, 13.5, 152),
      new THREE.Vector3(174, 12.4, 126)
    ]);
    this.buildElevatedViaduct(
      bayBridgeRoadCurve,
      9.6,
      1.25,
      roadMat,
      amberRailMat,
      pierMat,
      true,
      -32,
      88
    );
    this.registerDualLanes(bayBridgeRoadCurve, 9.6, 23);
  }

  private populateStreetLampsAlongCurve(
    curve: THREE.CatmullRomCurve3,
    offset: number,
    bulbHex: string,
    spacing: number
  ): void {
    const count = Math.floor(curve.getLength() / spacing);
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#141923',
      metalness: 0.78,
      roughness: 0.32
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: bulbHex });

    for (let i = 1; i < count; i++) {
      const u = i / count;
      const pt = curve.getPointAt(u);
      // 跳过索隆环岛正中心重叠段
      if (Math.hypot(pt.x - 3.0, pt.z + 4.5) < 21) continue;

      const tan = curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tan, this.upVec).normalize();
      const side = i % 2 === 0 ? 1 : -1;

      const lx = pt.x + right.x * offset * side;
      const lz = pt.z + right.z * offset * side;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.4, 6), poleMat);
      pole.position.set(lx, pt.y + 2.2, lz);
      this.infraGroup.add(pole);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 6), bulbMat);
      bulb.position.set(lx - right.x * side * 0.55, pt.y + 4.4, lz - right.z * side * 0.55);
      this.infraGroup.add(bulb);
    }
  }

  private buildElevatedViaduct(
    curve: THREE.CatmullRomCurve3,
    width: number,
    thickness: number,
    deckMat: THREE.Material,
    railMat: THREE.Material,
    pierMat: THREE.Material,
    addLights: boolean,
    skipPierMinX = 9999,
    skipPierMaxX = -9999
  ): void {
    const { deckGeo, leftRailGeo, rightRailGeo } = buildHighwayRibbonGeometry(
      curve,
      width,
      thickness,
      160
    );

    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.infraGroup.add(deckMesh);

    const lRail = new THREE.Mesh(leftRailGeo, railMat);
    const rRail = new THREE.Mesh(rightRailGeo, railMat);
    this.infraGroup.add(lRail, rRail);

    const totalLen = curve.getLength();
    const pierCount = Math.floor(totalLen / 25);
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#151b26',
      metalness: 0.8,
      roughness: 0.3
    });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });

    for (let i = 1; i < pierCount; i++) {
      const u = i / pierCount;
      const pt = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();
      const yaw = Math.atan2(tan.x, tan.z);

      if (pt.x > skipPierMinX && pt.x < skipPierMaxX && pt.z > 152) {
        continue;
      }

      const groundY = getTerrainElevation(pt.x, pt.z);
      const pierH = pt.y - groundY + 1.2;
      if (pierH > 2.0) {
        const pierGroup = new THREE.Group();
        pierGroup.position.set(pt.x, pt.y - thickness, pt.z);
        pierGroup.rotation.y = yaw;

        const capBeam = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.95, 1.9), pierMat);
        capBeam.position.y = -0.48;
        pierGroup.add(capBeam);

        for (const sx of [-width * 0.24, width * 0.24]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.86, pierH, 10), pierMat);
          col.position.set(sx, -pierH * 0.5, 0);
          col.castShadow = true;
          pierGroup.add(col);
        }
        this.infraGroup.add(pierGroup);
      }

      if (addLights) {
        const right = new THREE.Vector3().crossVectors(tan, this.upVec).normalize();
        for (const side of [-1, 1]) {
          const lx = pt.x + right.x * (width * 0.48 * side);
          const lz = pt.z + right.z * (width * 0.48 * side);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.5, 6), poleMat);
          pole.position.set(lx, pt.y + 2.25, lz);
          this.infraGroup.add(pole);

          const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), lampBulbMat);
          head.position.set(lx - right.x * side * 0.65, pt.y + 4.5, lz - right.z * side * 0.65);
          this.infraGroup.add(head);
        }
      }
    }
  }

  private registerDualLanes(
    curve: THREE.CatmullRomCurve3,
    roadWidth: number,
    baseSpeed: number
  ): void {
    const offsets = [-roadWidth * 0.26, roadWidth * 0.26];
    offsets.forEach((off, idx) => {
      this.lanes.push({
        curve,
        laneOffset: off,
        direction: idx === 0 ? 1 : -1,
        speed: baseSpeed * (idx === 0 ? 0.95 : 1.08)
      });
    });
  }

  /**
   * 4. 南岸海湾双 A 字索塔跨湾斜拉大桥（还原 wiki_main.jpg 与 IMG_9250.JPG 右侧跨海大桥剪影！）
   */
  private buildCableStayedBayBridge(): void {
    const bridgeGroup = new THREE.Group();
    const pylonXPositions = [-16, 72];
    const bridgeZ = 166;
    const deckY = 15.6;
    const pylonHeight = 92;

    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#121826',
      roughness: 0.38,
      metalness: 0.52
    });
    const cableMat = new THREE.LineBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.52
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff2a4b' });
    const stripMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });

    for (const px of pylonXPositions) {
      const pylon = new THREE.Group();
      pylon.position.set(px, 0, bridgeZ);

      const footing = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.8, 20), pylonMat);
      footing.position.y = 1.4;
      pylon.add(footing);

      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(2.3, pylonHeight, 2.5), pylonMat);
        leg.position.set(0, pylonHeight * 0.5, sz * 4.6);
        leg.rotation.x = sz * 0.088;
        leg.castShadow = true;
        pylon.add(leg);
      }

      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.0, 14.5), pylonMat);
      cross1.position.y = deckY - 1.8;
      pylon.add(cross1);

      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 8.6), pylonMat);
      cross2.position.y = 54;
      pylon.add(cross2);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 6.0, 3.8), pylonMat);
      cap.position.y = pylonHeight + 1.2;
      pylon.add(cap);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 26, 0.38), stripMat);
      strip.position.set(0, pylonHeight - 13, 0);
      pylon.add(strip);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), beaconMat);
      beacon.position.y = pylonHeight + 5.2;
      pylon.add(beacon);

      const cablePoints: number[] = [];
      for (let c = 1; c <= 8; c++) {
        const anchorY = pylonHeight - 4 - (8 - c) * 2.3;
        const spanDist = c * 5.4;
        for (const dirX of [-1, 1]) {
          for (const sideZ of [-5.2, 5.2]) {
            cablePoints.push(0, anchorY, sideZ * 0.14);
            cablePoints.push(dirX * spanDist, deckY + 0.25, sideZ);
          }
        }
      }
      const cableGeo = new THREE.BufferGeometry();
      cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePoints, 3));
      pylon.add(new THREE.LineSegments(cableGeo, cableMat));

      const bridgePt = new THREE.PointLight('#38bdf8', 18, 65, 1.5);
      bridgePt.position.set(0, 32, 0);
      pylon.add(bridgePt);

      bridgeGroup.add(pylon);
    }

    this.infraGroup.add(bridgeGroup);
  }

  /**
   * 5. 88 辆克制稀疏的午夜流光车辆（绝不拥堵，仅点缀高架、斜拉桥与主干道）
   */
  private buildInstancedTrafficSystem(): void {
    const bodyGeo = new THREE.BoxGeometry(1.38, 0.50, 3.25);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#151c2b',
      metalness: 0.84,
      roughness: 0.16,
      clearcoat: 0.92
    });

    const cabinGeo = new THREE.BoxGeometry(1.16, 0.38, 1.65);
    const cabinMat = new THREE.MeshPhysicalMaterial({
      color: '#0b101b',
      metalness: 0.42,
      roughness: 0.08,
      clearcoat: 0.95
    });

    const headGeo = new THREE.BoxGeometry(1.02, 0.14, 0.72);
    const headMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });

    const tailGeo = new THREE.BoxGeometry(1.08, 0.13, 0.84);
    const tailMat = new THREE.MeshBasicMaterial({ color: '#e11d48' });

    // 车辆前方泼洒在湿润水洼上的车灯光池（柔和径向渐变贴图）
    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const pCtx = poolCanvas.getContext('2d');
    if (pCtx) {
      const grad = pCtx.createRadialGradient(64, 18, 4, 64, 62, 62);
      grad.addColorStop(0, 'rgba(255, 244, 214, 0.75)');
      grad.addColorStop(0.45, 'rgba(254, 232, 175, 0.28)');
      grad.addColorStop(1, 'rgba(254, 232, 175, 0.0)');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 128, 128);
    }
    const poolTex = new THREE.CanvasTexture(poolCanvas);
    const poolGeo = new THREE.PlaneGeometry(2.6, 6.2);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.carBodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, this.vehicleCount);
    this.carCabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, this.vehicleCount);
    this.headlightInst = new THREE.InstancedMesh(headGeo, headMat, this.vehicleCount);
    this.headlightPoolInst = new THREE.InstancedMesh(poolGeo, poolMat, this.vehicleCount);
    this.taillightInst = new THREE.InstancedMesh(tailGeo, tailMat, this.vehicleCount);

    this.carBodyInst.frustumCulled = false;
    this.carCabinInst.frustumCulled = false;
    this.headlightInst.frustumCulled = false;
    this.headlightPoolInst.frustumCulled = false;
    this.taillightInst.frustumCulled = false;

    for (let i = 0; i < this.vehicleCount; i++) {
      const laneIdx = i % Math.max(1, this.lanes.length);
      const laneCountOnSame = Math.max(1, Math.floor(this.vehicleCount / this.lanes.length));
      const slot = Math.floor(i / Math.max(1, this.lanes.length));
      this.vehicles.push({
        laneIdx,
        t: (slot / laneCountOnSame + ((i * 0.137) % 0.12)) % 1,
        speedScale: 0.85 + ((i * 19) % 30) * 0.01,
        lengthScale: i % 12 === 0 ? 1.5 : 1.0
      });
    }

    this.infraGroup.add(
      this.carBodyInst,
      this.carCabinInst,
      this.headlightInst,
      this.headlightPoolInst,
      this.taillightInst
    );
  }

  /**
   * 6. 借鉴 new-york-unreal 街道生态细节与夜雨沉浸氛围：
   *    - 16 组十字路口悬臂信号灯、沿街防撞柱与低层垂直灯箱店招
   *    - 18 座冒热气的午夜铸铁井盖
   *    - GPU 驱动动态夜雨雨丝层（跟随相机近景，高空航拍时自动淡出）
   */
  private buildStreetLifeAndRainAtmosphere(): void {
    // 1) 十字路口悬臂信号灯与信号灯头
    const signalSites: Array<[number, number, number]> = [
      [885, 585, 0],
      [935, 585, Math.PI],
      [910, 560, Math.PI * 0.5],
      [910, 610, -Math.PI * 0.5],
      [760, 505, 0.12],
      [1040, 505, -0.08],
      [1180, 505, 0],
      [1345, 515, 0.25],
      [1080, 680, 0.4],
      [795, 680, -0.68],
      [660, 740, 0.15],
      [530, 810, 0],
      [495, 625, 0.2],
      [980, 415, 0],
      [1210, 415, Math.PI * 0.5],
      [1425, 620, 0]
    ];

    const poleMat = new THREE.MeshStandardMaterial({
      color: '#1e2634',
      metalness: 0.72,
      roughness: 0.36
    });
    const postInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.11, 0.15, 6.4, 8),
      poleMat,
      signalSites.length
    );
    const armInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(4.6, 0.14, 0.14),
      poleMat,
      signalSites.length
    );
    const greenLampInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.28),
      new THREE.MeshBasicMaterial({ color: '#10b981' }),
      signalSites.length
    );
    const amberLampInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.28),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' }),
      signalSites.length
    );

    signalSites.forEach(([mx, my, rotY], idx) => {
      const [wx, wz] = mapToWorld(mx, my);
      const wy = getTerrainElevation(wx, wz);

      this.dummy.position.set(wx, wy + 3.2, wz);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      postInst.setMatrixAt(idx, this.dummy.matrix);

      const dirX = Math.cos(rotY);
      const dirZ = -Math.sin(rotY);
      this.dummy.position.set(wx + dirX * 2.1, wy + 6.1, wz + dirZ * 2.1);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.updateMatrix();
      armInst.setMatrixAt(idx, this.dummy.matrix);

      this.dummy.position.set(wx + dirX * 3.4, wy + 5.75, wz + dirZ * 3.4);
      this.dummy.updateMatrix();
      if (idx % 3 === 0) {
        amberLampInst.setMatrixAt(idx, this.dummy.matrix);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        greenLampInst.setMatrixAt(idx, this.dummy.matrix);
      } else {
        greenLampInst.setMatrixAt(idx, this.dummy.matrix);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        amberLampInst.setMatrixAt(idx, this.dummy.matrix);
      }
    });
    postInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    greenLampInst.instanceMatrix.needsUpdate = true;
    amberLampInst.instanceMatrix.needsUpdate = true;
    this.infraGroup.add(postInst, armInst, greenLampInst, amberLampInst);

    // 2) 人行道防撞桩与重点街区悬挑小灯箱（克制不滥光）
    const bollardPts: Array<[number, number, number]> = [];
    for (let i = 0; i < 110; i++) {
      const zone = i % 3;
      const mx =
        zone === 0
          ? 740 + ((i * 29) % 660)
          : zone === 1
            ? 840 + ((i * 19) % 150)
            : 440 + ((i * 23) % 360);
      const my =
        zone === 0
          ? 490 + ((i * 7) % 35)
          : zone === 1
            ? 550 + ((i * 13) % 80)
            : 710 + ((i * 11) % 130);
      const [wx, wz] = mapToWorld(mx, my);
      bollardPts.push([wx, getTerrainElevation(wx, wz) + 0.45, wz]);
    }
    const bollardInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.9, 6),
      poleMat,
      bollardPts.length
    );
    bollardPts.forEach(([bx, by, bz], idx) => {
      this.dummy.position.set(bx, by, bz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      bollardInst.setMatrixAt(idx, this.dummy.matrix);
    });
    bollardInst.instanceMatrix.needsUpdate = true;
    this.infraGroup.add(bollardInst);

    const signPalette = ['#b45309', '#0e7490', '#9f1239'];
    signPalette.forEach((col, pIdx) => {
      const boxInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.22, 0.92, 0.48),
        new THREE.MeshBasicMaterial({ color: col }),
        11
      );
      for (let k = 0; k < 11; k++) {
        const mx = 755 + k * 56 + pIdx * 17;
        const my = k % 2 === 0 ? 496 : 695 + ((k * 9) % 45);
        const [wx, wz] = mapToWorld(mx, my);
        this.dummy.position.set(wx, getTerrainElevation(wx, wz) + 3.9, wz);
        this.dummy.rotation.set(0, (k % 4) * 0.4, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        boxInst.setMatrixAt(k, this.dummy.matrix);
      }
      boxInst.instanceMatrix.needsUpdate = true;
      this.infraGroup.add(boxInst);
    });

    // 3) 18 座冒着微弱热蒸汽的深夜铸铁井盖
    const steamTex = this.textures.createSoftMistTexture('#cbd5e1');
    const steamMat = new THREE.MeshBasicMaterial({
      map: steamTex,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const coverGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.06, 12);
    const coverMat = new THREE.MeshStandardMaterial({
      color: '#1b202a',
      metalness: 0.78,
      roughness: 0.52
    });
    const steamCoords: Array<[number, number]> = [
      [882, 578],
      [940, 592],
      [840, 508],
      [965, 502],
      [1095, 512],
      [1215, 508],
      [1362, 526],
      [1398, 524],
      [795, 672],
      [720, 610],
      [615, 588],
      [685, 745],
      [560, 795],
      [485, 760],
      [455, 635],
      [1082, 688],
      [1015, 665],
      [875, 445]
    ];
    steamCoords.forEach(([mx, my], idx) => {
      const [wx, wz] = mapToWorld(mx, my);
      const wy = getTerrainElevation(wx, wz);

      const cover = new THREE.Mesh(coverGeo, coverMat);
      cover.position.set(wx, wy + 0.04, wz);
      this.infraGroup.add(cover);

      const plume = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.2), steamMat);
      plume.position.set(wx, wy + 2.1, wz);
      plume.rotation.y = (idx * 0.7) % Math.PI;
      this.infraGroup.add(plume);
      this.steamPlumes.push({
        mesh: plume,
        baseY: wy + 2.1,
        phase: idx * 1.1,
        speed: 0.65 + (idx % 4) * 0.15
      });
    });

    // 4) GPU 驱动动态夜雨雨丝（零每帧 CPU 顶点上传，近景柔和、高空淡出）
    const dropCount = 1500;
    const positions = new Float32Array(dropCount * 2 * 3);
    const seeds = new Float32Array(dropCount * 2);
    for (let i = 0; i < dropCount; i++) {
      const rx = ((i * 73.13) % 150) - 75;
      const ry = ((i * 37.91) % 85);
      const rz = ((i * 119.47) % 150) - 75;
      const seed = ((i * 0.6180339887) % 1);
      const b = i * 6;
      positions[b] = rx;
      positions[b + 1] = ry;
      positions[b + 2] = rz;
      positions[b + 3] = rx + 0.24;
      positions[b + 4] = ry + 1.55;
      positions[b + 5] = rz + 0.12;
      seeds[i * 2] = seed;
      seeds[i * 2 + 1] = seed;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.22 }
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float speed = 34.0 + aSeed * 14.0;
          p.y = mod(p.y - uTime * speed + aSeed * 85.0, 85.0);
          vAlpha = smoothstep(0.0, 6.0, p.y) * smoothstep(85.0, 62.0, p.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(0.76, 0.85, 0.96, uOpacity * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.infraGroup.add(this.rainLines);
  }

  /**
   * 7. 借鉴 `Blue Hour` 都市生态：
   *    - 沿卡戎西南货运铁轨往返驶过的 5 节午夜灯光货运列车
   *    - 140 位持伞/冬装步行行人（基于步行路径分段往返 + 双腿摆动步态）
   */
  private buildFreightTrainAndPedestrians(): void {
    // 1) 5 节午夜货运列车（西区码头 ↔ 废弃工厂 ↔ 盖亚南线）
    if (this.railCurve) {
      const locoMat = new THREE.MeshStandardMaterial({
        color: '#172030',
        metalness: 0.68,
        roughness: 0.36
      });
      const cabGlowMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
      const headMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
      const markerMat = new THREE.MeshBasicMaterial({ color: '#d97706' });
      const freightColors = ['#1f2937', '#3b231e', '#1c2b29', '#27272a'];

      for (let i = 0; i < 5; i++) {
        const car = new THREE.Group();
        if (i === 0) {
          const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 6.2), locoMat);
          chassis.position.y = 1.25;
          chassis.castShadow = true;
          car.add(chassis);

          const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.52, 1.3), cabGlowMat);
          cabGlass.position.set(0, 1.88, 1.85);
          car.add(cabGlass);

          for (const hx of [-0.58, 0.58]) {
            const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.14), headMat);
            hl.position.set(hx, 0.85, 3.12);
            car.add(hl);
          }
        } else {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(1.96, 1.92, 5.7),
            new THREE.MeshStandardMaterial({
              color: freightColors[(i - 1) % freightColors.length],
              metalness: 0.42,
              roughness: 0.62
            })
          );
          box.position.y = 1.1;
          box.castShadow = true;
          car.add(box);

          for (const sx of [-0.99, 0.99]) {
            const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.35), markerMat);
            reflector.position.set(sx, 0.55, 0);
            car.add(reflector);
          }
        }
        this.infraGroup.add(car);
        this.trainCars.push({ mesh: car, offset: i * 0.048 });
      }
    }

    // 2) 140 位沿主要街区人行道行走的冬装撑伞行人
    const routesMap: Array<[number, number, number, number]> = [
      [855, 560, 882, 535],
      [938, 535, 965, 560],
      [965, 610, 938, 635],
      [882, 635, 855, 610],
      [660, 466, 760, 466],
      [660, 480, 760, 480],
      [780, 496, 940, 496],
      [980, 496, 1140, 496],
      [1160, 496, 1330, 496],
      [1352, 526, 1408, 526],
      [1080, 534, 1155, 534],
      [1070, 682, 1120, 712],
      [395, 735, 455, 765],
      [425, 632, 540, 632],
      [645, 715, 735, 715],
      [785, 700, 835, 735]
    ];

    const coatPalette = [
      new THREE.Color('#1e293b'),
      new THREE.Color('#27272a'),
      new THREE.Color('#3b2f26'),
      new THREE.Color('#3b1d28'),
      new THREE.Color('#334155'),
      new THREE.Color('#4b5563')
    ];

    const walkerCount = 140;
    for (let i = 0; i < walkerCount; i++) {
      const r = routesMap[i % routesMap.length];
      const lateral = ((i % 5) - 2) * 2.2;
      const [x0, z0] = mapToWorld(r[0], r[1] + lateral);
      const [x1, z1] = mapToWorld(r[2], r[3] + lateral);
      this.walkers.push({
        x0,
        z0,
        x1,
        z1,
        speed: 0.75 + ((i * 17) % 10) * 0.06,
        phase: (i * 0.37) % 1,
        hasUmbrella: i % 2 === 0,
        hScale: 0.92 + ((i * 13) % 9) * 0.018
      });
    }

    const torsoGeo = new THREE.CylinderGeometry(0.16, 0.21, 0.78, 7);
    const torsoMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 });
    const headGeo = new THREE.SphereGeometry(0.13, 7, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: '#cdb49e', roughness: 0.78 });
    const legGeo = new THREE.BoxGeometry(0.11, 0.70, 0.12);
    const legMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 });
    const umbGeo = new THREE.ConeGeometry(0.56, 0.22, 8);
    const umbMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.32,
      metalness: 0.15
    });

    this.pedTorsoInst = new THREE.InstancedMesh(torsoGeo, torsoMat, walkerCount);
    this.pedHeadInst = new THREE.InstancedMesh(headGeo, headMat, walkerCount);
    this.pedLegLInst = new THREE.InstancedMesh(legGeo, legMat, walkerCount);
    this.pedLegRInst = new THREE.InstancedMesh(legGeo, legMat, walkerCount);
    this.pedUmbrellaInst = new THREE.InstancedMesh(umbGeo, umbMat, walkerCount);

    for (let i = 0; i < walkerCount; i++) {
      this.pedTorsoInst.setColorAt(i, coatPalette[i % coatPalette.length]);
    }
    if (this.pedTorsoInst.instanceColor) {
      this.pedTorsoInst.instanceColor.needsUpdate = true;
    }

    this.pedTorsoInst.frustumCulled = false;
    this.pedHeadInst.frustumCulled = false;
    this.pedLegLInst.frustumCulled = false;
    this.pedLegRInst.frustumCulled = false;
    this.pedUmbrellaInst.frustumCulled = false;

    this.infraGroup.add(
      this.pedTorsoInst,
      this.pedHeadInst,
      this.pedLegLInst,
      this.pedLegRInst,
      this.pedUmbrellaInst
    );
  }

  public update(dt: number, elapsed = 0, cameraPos?: THREE.Vector3): void {
    this.wetUniforms.uTime.value = elapsed;

    // 1) 更新卡戎西南午夜货运列车
    if (this.railCurve && this.trainCars.length > 0) {
      const cycle = (elapsed * 0.022) % 2.0;
      const forward = cycle <= 1.0;
      const linearT = forward ? cycle : 2.0 - cycle;
      const headU = 0.28 + linearT * 0.68;

      this.trainCars.forEach((car) => {
        const u = THREE.MathUtils.clamp(forward ? headU - car.offset : headU + car.offset, 0.02, 0.98);
        this.railCurve!.getPointAt(u, this.tempPos);
        this.railCurve!.getTangentAt(u, this.tempTangent).normalize();
        const dirSign = forward ? 1 : -1;
        car.mesh.position.set(this.tempPos.x, this.tempPos.y + 0.14, this.tempPos.z);
        car.mesh.lookAt(
          this.tempPos.x + this.tempTangent.x * dirSign,
          this.tempPos.y + 0.14,
          this.tempPos.z + this.tempTangent.z * dirSign
        );
      });
    }

    // 2) 更新街道步行行人姿态与雨伞
    if (
      this.walkers.length > 0 &&
      this.pedTorsoInst &&
      this.pedHeadInst &&
      this.pedLegLInst &&
      this.pedLegRInst &&
      this.pedUmbrellaInst
    ) {
      this.dummy.rotation.order = 'YXZ';
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i];
        const segLen = Math.hypot(w.x1 - w.x0, w.z1 - w.z0) || 10;
        const cycle = ((elapsed * w.speed) / segLen + w.phase * 2.0) % 2.0;
        const going = cycle <= 1.0;
        const t = going ? cycle : 2.0 - cycle;
        const wx = THREE.MathUtils.lerp(w.x0, w.x1, t);
        const wz = THREE.MathUtils.lerp(w.z0, w.z1, t);
        const wy = getTerrainElevation(wx, wz);

        const dirX = (going ? 1 : -1) * (w.x1 - w.x0);
        const dirZ = (going ? 1 : -1) * (w.z1 - w.z0);
        const yaw = Math.atan2(dirX, dirZ);
        const stride = elapsed * w.speed * 5.2 + w.phase * 12.0;
        const swing = Math.sin(stride) * 0.44;
        const bob = Math.abs(Math.sin(stride)) * 0.04;
        const sc = w.hScale;

        this.dummy.position.set(wx, wy + (1.08 + bob) * sc, wz);
        this.dummy.rotation.set(0, yaw, 0);
        this.dummy.scale.set(sc, sc, sc);
        this.dummy.updateMatrix();
        this.pedTorsoInst.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(wx, wy + (1.62 + bob) * sc, wz);
        this.dummy.updateMatrix();
        this.pedHeadInst.setMatrixAt(i, this.dummy.matrix);

        const rx = Math.cos(yaw) * 0.085 * sc;
        const rz = -Math.sin(yaw) * 0.085 * sc;

        this.dummy.position.set(wx - rx, wy + 0.38 * sc, wz - rz);
        this.dummy.rotation.set(swing, yaw, 0);
        this.dummy.updateMatrix();
        this.pedLegLInst.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(wx + rx, wy + 0.38 * sc, wz + rz);
        this.dummy.rotation.set(-swing, yaw, 0);
        this.dummy.updateMatrix();
        this.pedLegRInst.setMatrixAt(i, this.dummy.matrix);

        if (w.hasUmbrella) {
          this.dummy.position.set(wx, wy + (1.96 + bob) * sc, wz);
          this.dummy.rotation.set(0, yaw, 0);
          this.dummy.scale.set(sc, sc, sc);
        } else {
          this.dummy.scale.set(0, 0, 0);
        }
        this.dummy.updateMatrix();
        this.pedUmbrellaInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.dummy.rotation.order = 'XYZ';
      this.pedTorsoInst.instanceMatrix.needsUpdate = true;
      this.pedHeadInst.instanceMatrix.needsUpdate = true;
      this.pedLegLInst.instanceMatrix.needsUpdate = true;
      this.pedLegRInst.instanceMatrix.needsUpdate = true;
      this.pedUmbrellaInst.instanceMatrix.needsUpdate = true;
    }

    if (this.rainMat && this.rainLines && cameraPos) {
      this.rainMat.uniforms['uTime'].value = elapsed;
      const rainFade = THREE.MathUtils.clamp(1.0 - (cameraPos.y - 65) / 85, 0.02, 1.0);
      this.rainMat.uniforms['uOpacity'].value = 0.22 * rainFade;
      this.rainLines.position.set(
        Math.floor(cameraPos.x / 25) * 25,
        0,
        Math.floor(cameraPos.z / 25) * 25
      );
    }

    for (const s of this.steamPlumes) {
      const wave = (elapsed * s.speed + s.phase) % 1;
      s.mesh.position.y = s.baseY + wave * 1.45;
      const sc = 0.85 + wave * 0.65;
      s.mesh.scale.set(sc, 0.8 + wave * 0.55, 1);
    }

    if (this.waterNormalMap) {
      this.waterNormalMap.offset.x = (this.waterNormalMap.offset.x + 0.012 * dt) % 1;
      this.waterNormalMap.offset.y = (this.waterNormalMap.offset.y + 0.008 * dt) % 1;
    }

    for (const b of this.nightBoats) {
      b.phase += b.speed * dt;
      const x = b.cx + Math.cos(b.phase) * b.rx;
      const z = b.cz + Math.sin(b.phase) * b.rz;
      const dx = -Math.sin(b.phase) * b.rx * Math.sign(b.speed);
      const dz = Math.cos(b.phase) * b.rz * Math.sign(b.speed);
      b.group.position.set(x, -0.15, z);
      b.group.lookAt(x + dx, -0.15, z + dz);
    }

    if (this.lanes.length === 0) return;

    for (let i = 0; i < this.vehicleCount; i++) {
      const v = this.vehicles[i];
      const lane = this.lanes[v.laneIdx];
      const curveLen = lane.curve.getLength() || 100;

      v.t += ((lane.speed * v.speedScale * lane.direction) / curveLen) * dt;
      if (v.t > 1) v.t -= 1;
      if (v.t < 0) v.t += 1;

      lane.curve.getPointAt(v.t, this.tempPos);
      lane.curve.getTangentAt(v.t, this.tempTangent).normalize();
      this.tempRight.crossVectors(this.tempTangent, this.upVec).normalize();

      const wx = this.tempPos.x + this.tempRight.x * lane.laneOffset;
      const wy = this.tempPos.y + 0.36;
      const wz = this.tempPos.z + this.tempRight.z * lane.laneOffset;

      const fx = this.tempTangent.x * lane.direction;
      const fy = this.tempTangent.y * lane.direction;
      const fz = this.tempTangent.z * lane.direction;

      this.dummy.position.set(wx, wy, wz);
      this.dummy.lookAt(wx + fx, wy + fy, wz + fz);
      this.dummy.scale.set(1, 1, v.lengthScale);
      this.dummy.updateMatrix();
      this.carBodyInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(wx - fx * 0.18, wy + 0.42, wz - fz * 0.18);
      this.dummy.scale.set(1, 1, Math.min(1.25, v.lengthScale));
      this.dummy.updateMatrix();
      this.carCabinInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(
        wx + fx * (1.65 * v.lengthScale),
        wy - 0.04,
        wz + fz * (1.65 * v.lengthScale)
      );
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.headlightInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(
        wx + fx * (4.4 * v.lengthScale),
        wy - 0.22,
        wz + fz * (4.4 * v.lengthScale)
      );
      this.dummy.updateMatrix();
      this.headlightPoolInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(
        wx - fx * (1.72 * v.lengthScale),
        wy - 0.03,
        wz - fz * (1.72 * v.lengthScale)
      );
      this.dummy.updateMatrix();
      this.taillightInst.setMatrixAt(i, this.dummy.matrix);
    }

    this.carBodyInst.instanceMatrix.needsUpdate = true;
    this.carCabinInst.instanceMatrix.needsUpdate = true;
    this.headlightInst.instanceMatrix.needsUpdate = true;
    this.headlightPoolInst.instanceMatrix.needsUpdate = true;
    this.taillightInst.instanceMatrix.needsUpdate = true;
  }

  /**
   * 无边际远景城市星海地平线（仅铺设在北侧与东侧非水域方向，避开西港与南海湾水面）
   */
  private buildEndlessMetropolisHorizon(): void {
    const horizonTex = this.textures.createEndlessCityHorizonTexture();
    const horizonMat = new THREE.MeshStandardMaterial({
      map: horizonTex,
      emissiveMap: horizonTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.95,
      roughness: 0.92,
      metalness: 0.05
    });

    // 北侧远陆延展至地平线 (z: -180 .. -1030)
    const northPlane = new THREE.Mesh(new THREE.PlaneGeometry(2000, 850), horizonMat);
    northPlane.rotation.x = -Math.PI / 2;
    northPlane.position.set(360, 0.68, -605);
    northPlane.receiveShadow = true;
    this.infraGroup.add(northPlane);

    // 东侧远陆延展至地平线 (x: 270 .. 1120)
    const eastPlane = new THREE.Mesh(new THREE.PlaneGeometry(850, 1200), horizonMat);
    eastPlane.rotation.x = -Math.PI / 2;
    eastPlane.position.set(695, 0.68, 220);
    eastPlane.receiveShadow = true;
    this.infraGroup.add(eastPlane);
  }

  /**
   * 滨水护栏珍珠路灯链（卡戎运河两岸 + 南岸防波堤）与暗夜巡航游船
   */
  private buildWaterfrontPromenadeLightsAndBoats(): void {
    const lampPositions: Array<[number, number, number]> = [];

    // 卡戎运河北岸与南岸护栏灯带
    const northBankCurve = new THREE.CatmullRomCurve3(
      [
        [getWestCoastMapX(604), 604],
        [460, 604],
        [776, 636],
        [866, 798],
        [896, getSouthCoastMapY(896) - 12]
      ].map(([mx, my]) => {
        const [wx, wz] = mapToWorld(mx, my);
        return new THREE.Vector3(wx, 1.45, wz);
      })
    );
    const southBankCurve = new THREE.CatmullRomCurve3(
      [
        [getWestCoastMapX(646), 646],
        [460, 646],
        [744, 674],
        [824, 804],
        [854, getSouthCoastMapY(854) - 12]
      ].map(([mx, my]) => {
        const [wx, wz] = mapToWorld(mx, my);
        return new THREE.Vector3(wx, 1.45, wz);
      })
    );

    for (const c of [northBankCurve, southBankCurve]) {
      const steps = Math.max(24, Math.floor(c.getLength() / 7.5));
      for (let i = 1; i < steps; i++) {
        const pt = c.getPointAt(i / steps);
        lampPositions.push([pt.x, pt.y, pt.z]);
      }
    }

    // 南岸海湾防波堤滨水珍珠路灯带
    for (let mx = 260; mx <= 1760; mx += 26) {
      if (mx > 845 && mx < 905) continue;
      const [wx, wz] = mapToWorld(mx, getSouthCoastMapY(mx) - 10);
      lampPositions.push([wx, 1.45, wz]);
    }

    const pearlGeo = new THREE.SphereGeometry(0.22, 6, 6);
    const pearlMat = new THREE.MeshBasicMaterial({ color: '#ffedd5' });
    const pearlInst = new THREE.InstancedMesh(pearlGeo, pearlMat, lampPositions.length);
    const dummy = new THREE.Object3D();
    lampPositions.forEach(([x, y, z], idx) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      pearlInst.setMatrixAt(idx, dummy.matrix);
    });
    pearlInst.instanceMatrix.needsUpdate = true;
    this.infraGroup.add(pearlInst);

    // 南部海湾与西港外海 3 艘夜游船（深色船体 + 双层发光舱室 + 白色半透明 V 形尾迹）
    const boatRoutes: Array<{
      cx: number;
      cz: number;
      rx: number;
      rz: number;
      speed: number;
      phase: number;
      accent: string;
    }> = [
      { cx: 18, cz: 196, rx: 78, rz: 14, speed: 0.085, phase: 0.4, accent: '#fde68a' },
      { cx: 95, cz: 212, rx: 64, rz: 12, speed: -0.07, phase: 2.3, accent: '#7dd3fc' },
      { cx: -252, cz: 25, rx: 14, rz: 66, speed: 0.075, phase: 1.2, accent: '#fde68a' }
    ];

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.4,
      metalness: 0.45
    });
    const wakeMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    for (const r of boatRoutes) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 9.8), hullMat);
      hull.position.y = 0.25;
      boat.add(hull);

      const deck1 = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.7, 6.2),
        new THREE.MeshBasicMaterial({ color: r.accent })
      );
      deck1.position.set(0, 1.15, -0.4);
      boat.add(deck1);

      const deck2 = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.55, 3.8),
        new THREE.MeshBasicMaterial({ color: '#ffffff' })
      );
      deck2.position.set(0, 1.75, -0.6);
      boat.add(deck2);

      const wakeShape = new THREE.Shape();
      wakeShape.moveTo(0, -4.8);
      wakeShape.lineTo(-3.6, -18.0);
      wakeShape.lineTo(3.6, -18.0);
      wakeShape.closePath();
      const wakeGeo = new THREE.ShapeGeometry(wakeShape);
      wakeGeo.rotateX(-Math.PI / 2);
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.position.y = -0.18;
      boat.add(wake);

      this.infraGroup.add(boat);
      this.nightBoats.push({
        group: boat,
        cx: r.cx,
        cz: r.cz,
        rx: r.rx,
        rz: r.rz,
        speed: r.speed,
        phase: r.phase
      });
    }
  }
}
