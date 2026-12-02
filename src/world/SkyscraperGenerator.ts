import * as THREE from 'three';
import {
  distToPolyline2D,
  distToSegment2D,
  getTerrainElevation,
  isMapWater,
  MAP_ROADS,
  mapToWorld,
  SHOWCASE_STOPS,
  worldToMap
} from '../data/n109ShowcaseData';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { PhotoFacadeMaterials, PhotoFacadePreset } from '../graphics/PhotoFacadeMaterials';
import { SkyVisibilityMap } from '../graphics/SkyVisibilityMap';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type FloorplanProfile = 'cruciform' | 'octagonal' | 'airfoil' | 'chamfered';

function createExtrudedArchitecturalCore(
  profile: FloorplanProfile,
  width: number,
  depth: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const hd = depth * 0.5;

  if (profile === 'cruciform') {
    const nw = width * 0.18;
    const nd = depth * 0.18;
    shape.moveTo(-hw + nw, -hd);
    shape.lineTo(hw - nw, -hd);
    shape.lineTo(hw - nw, -hd + nd);
    shape.lineTo(hw, -hd + nd);
    shape.lineTo(hw, hd - nd);
    shape.lineTo(hw - nw, hd - nd);
    shape.lineTo(hw - nw, hd);
    shape.lineTo(-hw + nw, hd);
    shape.lineTo(-hw + nw, hd - nd);
    shape.lineTo(-hw, hd - nd);
    shape.lineTo(-hw, -hd + nd);
    shape.lineTo(-hw + nw, -hd + nd);
    shape.closePath();
  } else if (profile === 'octagonal') {
    const cw = width * 0.24;
    const cd = depth * 0.24;
    shape.moveTo(-hw + cw, -hd);
    shape.lineTo(hw - cw, -hd);
    shape.lineTo(hw, -hd + cd);
    shape.lineTo(hw, hd - cd);
    shape.lineTo(hw - cw, hd);
    shape.lineTo(-hw + cw, hd);
    shape.lineTo(-hw, hd - cd);
    shape.lineTo(-hw, -hd + cd);
    shape.closePath();
  } else if (profile === 'chamfered') {
    const cw = width * 0.14;
    const cd = depth * 0.14;
    shape.moveTo(-hw + cw, -hd);
    shape.lineTo(hw - cw, -hd);
    shape.lineTo(hw, -hd + cd);
    shape.lineTo(hw, hd - cd);
    shape.lineTo(hw - cw, hd);
    shape.lineTo(-hw + cw, hd);
    shape.lineTo(-hw, hd - cd);
    shape.lineTo(-hw, -hd + cd);
    shape.closePath();
  } else {
    shape.moveTo(-hw, 0);
    shape.quadraticCurveTo(0, -hd * 1.25, hw, 0);
    shape.quadraticCurveTo(0, hd * 1.25, -hw, 0);
  }

  // 细微倒角：让建筑棱线捕捉月光与霓虹高光，告别“火柴盒”硬边
  const bev = Math.min(0.22, Math.min(width, depth) * 0.012, height * 0.2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bev > 0.02,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 2,
    curveSegments: profile === 'airfoil' ? 16 : 2
  });
  geo.rotateX(-Math.PI / 2);

  // 按真实建筑尺幅映射正交立面（15m 宽 × 22m 高）与无人机航拍屋顶（18m × 18m）
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.6) {
      uv.setXY(i, px / 18 + 0.5, pz / 18 + 0.5);
    } else {
      const horiz = nx > 0.5 ? pz : px;
      uv.setXY(i, horiz / 15, py / 22);
    }
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function nearMapRoad(mx: number, my: number, pad = 18): boolean {
  for (const line of MAP_ROADS.expressway) {
    if (distToPolyline2D(mx, my, line) < pad + 14) return true;
  }
  for (const line of MAP_ROADS.arterials) {
    if (distToPolyline2D(mx, my, line) < pad + 8) return true;
  }
  for (const line of MAP_ROADS.secondary) {
    if (distToPolyline2D(mx, my, line) < pad) return true;
  }
  for (const line of MAP_ROADS.rail) {
    if (distToPolyline2D(mx, my, line) < pad + 4) return true;
  }
  // 索隆中心环岛保护区
  if (Math.hypot(mx - 910, my - 585) < 78) return true;
  return false;
}

function nearMapPOI(mx: number, my: number): boolean {
  for (const s of SHOWCASE_STOPS) {
    if (s.category === 'overview') continue;
    const [px, py] = s.mapCoord;
    const r =
      s.id === 'onychinus-base'
        ? 85
        : s.id === 'solon-hotel' || s.id === 'charon-arena' || s.id === 'grand-center'
          ? 78
          : 54;
    if (Math.hypot(mx - px, my - py) < r) return true;

    // 保护每个地标的相机视线走廊，杜绝普通程序化大楼遮挡地标特写镜头
    const [camMx, camMy] = worldToMap(s.cameraPos[0], s.cameraPos[2]);
    if (distToSegment2D(mx, my, camMx, camMy, px, py) < 34) return true;
  }
  return false;
}

export class SkyscraperGenerator {
  public cityGroup = new THREE.Group();
  private curtainMatPool: Array<THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]> = [];
  private charonMatPool: Array<THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]> = [];
  private retailWarmMats!: THREE.MeshStandardMaterial[];
  private retailCyanMats!: THREE.MeshStandardMaterial[];
  private mistPlanes: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];

  private darkAnodizedSteel = new THREE.MeshStandardMaterial({
    color: '#263349',
    metalness: 0.58,
    roughness: 0.34
  });

  private basaltPodiumMat = new THREE.MeshStandardMaterial({
    color: '#1e2636',
    metalness: 0.22,
    roughness: 0.58
  });

  private redBeaconMat = new THREE.MeshBasicMaterial({ color: '#c81e3f' });
  private cyanEdgeMat = new THREE.MeshBasicMaterial({ color: '#0e7490' });
  private violetEdgeMat = new THREE.MeshBasicMaterial({ color: '#5b21b6' });
  private crimsonEdgeMat = new THREE.MeshBasicMaterial({ color: '#9f1239' });
  private goldEdgeMat = new THREE.MeshBasicMaterial({ color: '#b45309' });
  private cobaltLedMat = new THREE.MeshBasicMaterial({ color: '#1d4ed8' });
  private iceWhiteLedMat = new THREE.MeshBasicMaterial({ color: '#64748b' });

  constructor(
    private parentGroup: THREE.Group,
    private textures: ProceduralTextures,
    private photoMats: PhotoFacadeMaterials,
    private skyVis?: SkyVisibilityMap
  ) {
    this.parentGroup.add(this.cityGroup);
    this.initMaterialPools();
  }

  private initMaterialPools(): void {
    // 基于真实正交建筑立面照片 + 派生窗格自发光/粗糙度/法线 + 航拍屋顶材质组
    const presets: Array<[PhotoFacadePreset, number]> = [
      ['glass-blue', 0],
      ['glass-dark', 0],
      ['glass-blue', 1],
      ['solon-gold', 1],
      ['glass-dark', 2],
      ['glass-blue', 2],
      ['solon-gold', 0],
      ['glass-dark', 1]
    ];
    this.curtainMatPool = presets.map(([p, v]) => this.photoMats.getExtrudeMaterials(p, v));

    // 卡戎区：粗犷混凝土工业楼宇正交立面池
    for (let i = 0; i < 3; i++) {
      this.charonMatPool.push(this.photoMats.getExtrudeMaterials('charon-industrial', i));
    }

    this.retailWarmMats = this.photoMats.getBoxMaterials('retail-street', 0);
    this.retailCyanMats = this.photoMats.getBoxMaterials('retail-street', 1);
  }

  private addDarkBasaltPodium(
    parent: THREE.Group,
    width: number,
    depth: number,
    podiumH = 5.4,
    useCyanLobby = false,
    seed = 1
  ): void {
    // 底商裙房：真实高清首层通高沿街橱窗（侧面横向无缝平铺）+ 航拍屋顶帽
    const podiumGeo = new THREE.BoxGeometry(width + 1.8, podiumH, depth + 1.8);
    const pPos = podiumGeo.attributes.position;
    const pNorm = podiumGeo.attributes.normal;
    const pUv = podiumGeo.attributes.uv;
    const uRepX = Math.max(1, Math.round((depth + 1.8) / 7)) * 0.5;
    const uRepZ = Math.max(1, Math.round((width + 1.8) / 7)) * 0.5;
    for (let i = 0; i < pPos.count; i++) {
      const nx = Math.abs(pNorm.getX(i));
      const ny = Math.abs(pNorm.getY(i));
      const u = pUv.getX(i);
      const v = pUv.getY(i);
      if (ny > 0.5) {
        pUv.setXY(i, pPos.getX(i) / 18 + 0.5, pPos.getZ(i) / 18 + 0.5);
      } else if (nx > 0.5) {
        pUv.setXY(i, u * uRepX, v);
      } else {
        pUv.setXY(i, u * uRepZ, v);
      }
    }
    pUv.needsUpdate = true;

    const podium = new THREE.Mesh(
      podiumGeo,
      useCyanLobby ? this.retailCyanMats : this.retailWarmMats
    );
    podium.position.y = podiumH * 0.5;
    podium.castShadow = true;
    podium.receiveShadow = true;
    parent.add(podium);

    // 实体 3D 入口悬挑玻璃钢雨棚与柱廊
    const canopyW = width * 0.68;
    for (const side of [-1, 1]) {
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(canopyW, 0.24, 1.5),
        this.darkAnodizedSteel
      );
      canopy.position.set(0, 3.25, side * (depth * 0.5 + 1.55));
      canopy.castShadow = true;
      parent.add(canopy);

      const soffitGlow = new THREE.Mesh(
        new THREE.BoxGeometry(canopyW * 0.84, 0.08, 0.22),
        useCyanLobby ? this.cyanEdgeMat : this.goldEdgeMat
      );
      soffitGlow.position.set(0, 3.12, side * (depth * 0.5 + 1.7));
      parent.add(soffitGlow);

      for (const px of [-canopyW * 0.44, 0, canopyW * 0.44]) {
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 3.2, 0.28),
          this.darkAnodizedSteel
        );
        pillar.position.set(px, 1.6, side * (depth * 0.5 + 2.15));
        parent.add(pillar);
      }
    }

    // 垂直悬挑发光都会店招
    const signAccent =
      seed % 3 === 0 ? this.cyanEdgeMat : seed % 3 === 1 ? this.crimsonEdgeMat : this.goldEdgeMat;
    const signFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 3.6, 0.95),
      this.darkAnodizedSteel
    );
    signFrame.position.set(width * 0.5 + 1.35, 3.8, depth * 0.34);
    parent.add(signFrame);
    const signGlow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.1, 0.65), signAccent);
    signGlow.position.set(width * 0.5 + 1.35, 3.8, depth * 0.34);
    parent.add(signGlow);

    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.3, 0.45, depth + 2.3),
      this.basaltPodiumMat
    );
    cornice.position.y = podiumH;
    cornice.castShadow = true;
    parent.add(cornice);
  }

  /**
   * 为大楼主体增添真实 3D 实体结构凹凸（挑出式层间腰线与竖向结构角翼）
   */
  private addArchitecturalRelief(
    parent: THREE.Group,
    width: number,
    depth: number,
    startY: number,
    segHeight: number,
    profile: FloorplanProfile
  ): void {
    const beltStep = 18;
    for (let by = startY + beltStep; by < startY + segHeight - 4; by += beltStep) {
      const ledge = new THREE.Mesh(
        createExtrudedArchitecturalCore(profile, width * 1.035, depth * 1.035, 0.62),
        this.darkAnodizedSteel
      );
      ledge.position.y = by;
      ledge.castShadow = true;
      ledge.receiveShadow = true;
      parent.add(ledge);
    }

    if (profile !== 'airfoil' && segHeight > 22) {
      const fx = width * 0.44;
      const fz = depth * 0.44;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, segHeight, 0.42),
            this.darkAnodizedSteel
          );
          fin.position.set(sx * fx, startY + segHeight * 0.5, sz * fz);
          fin.castShadow = true;
          parent.add(fin);
        }
      }
    }
  }

  private addRooftopSpireAndBeacon(
    parent: THREE.Group,
    width: number,
    depth: number,
    roofY: number,
    accentMat: THREE.Material,
    hasSpire = true
  ): void {
    const parapet = new THREE.Mesh(
      createExtrudedArchitecturalCore('octagonal', width * 1.01, depth * 1.01, 0.95),
      this.basaltPodiumMat
    );
    parapet.position.y = roofY;
    parapet.castShadow = true;
    parent.add(parapet);

    const crown = new THREE.Mesh(
      createExtrudedArchitecturalCore('octagonal', width * 0.56, depth * 0.56, 3.4),
      this.darkAnodizedSteel
    );
    crown.position.y = roofY + 0.95;
    crown.castShadow = true;
    parent.add(crown);

    const skylightBand = new THREE.Mesh(
      createExtrudedArchitecturalCore('octagonal', width * 0.58, depth * 0.58, 0.52),
      accentMat
    );
    skylightBand.position.y = roofY + 3.2;
    parent.add(skylightBand);

    const fanR = Math.min(width, depth) * 0.11;
    if (fanR > 0.55) {
      for (const side of [-1, 1]) {
        const hvac = new THREE.Mesh(
          new THREE.CylinderGeometry(fanR, fanR * 1.08, 1.5, 12),
          this.darkAnodizedSteel
        );
        hvac.position.set(width * 0.24, roofY + 1.7, side * fanR * 1.45);
        hvac.castShadow = true;
        parent.add(hvac);
      }
    }

    const trimRing = new THREE.Mesh(
      createExtrudedArchitecturalCore('octagonal', width * 1.02, depth * 1.02, 0.28),
      accentMat
    );
    trimRing.position.y = roofY - 0.35;
    parent.add(trimRing);

    if (hasSpire) {
      const mastH = 7.5 + (width % 5) * 1.8;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.2, mastH, 6),
        this.darkAnodizedSteel
      );
      mast.position.set(0, roofY + 4.5 + mastH * 0.5, 0);
      parent.add(mast);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), this.redBeaconMat);
      beacon.position.set(0, roofY + 4.5 + mastH + 0.2, 0);
      parent.add(beacon);
    }
  }

  /**
   * 打造 wiki_main.jpg 与 IMG_9251.JPG 同款：带竖向冷青/紫红霓虹肋条的流线刀锋/阶梯退台超高层！
   */
  private buildHeroSkyscraper(
    mx: number,
    my: number,
    width: number,
    depth: number,
    height: number,
    style: 'needle-megatower' | 'blade-fin' | 'slash-spire' | 'setback-obsidian',
    matIdx: number,
    accent: 'cyan' | 'violet' | 'crimson' | 'gold'
  ): void {
    const [wx, wz] = mapToWorld(mx, my);
    this.skyVis?.registerBuilding(wx, wz, width, depth, height);
    const g = new THREE.Group();
    g.position.set(wx, getTerrainElevation(wx, wz), wz);

    const mat = this.curtainMatPool[matIdx % this.curtainMatPool.length];
    const edgeMat =
      accent === 'cyan'
        ? this.cyanEdgeMat
        : accent === 'violet'
          ? this.violetEdgeMat
          : accent === 'crimson'
            ? this.crimsonEdgeMat
            : this.goldEdgeMat;

    this.addDarkBasaltPodium(g, width, depth, 6.2, accent === 'cyan', matIdx);

    if (style === 'needle-megatower') {
      const tiers: Array<[number, number]> = [
        [width, height * 0.4],
        [width * 0.8, height * 0.26],
        [width * 0.62, height * 0.2],
        [width * 0.44, height * 0.14]
      ];
      let cy = 6.2;
      tiers.forEach(([tw, th], idx) => {
        const tierProf: FloorplanProfile = idx % 2 === 0 ? 'octagonal' : 'cruciform';
        const seg = new THREE.Mesh(
          createExtrudedArchitecturalCore(tierProf, tw, tw, th),
          mat
        );
        seg.position.y = cy;
        seg.castShadow = true;
        seg.receiveShadow = true;
        g.add(seg);

        this.addArchitecturalRelief(g, tw, tw, cy, th, tierProf);

        const ring = new THREE.Mesh(
          createExtrudedArchitecturalCore('octagonal', tw * 1.035, tw * 1.035, 0.42),
          this.darkAnodizedSteel
        );
        ring.position.y = cy + th - 0.55;
        g.add(ring);

        if (idx >= 2) {
          // 仅保留顶部 2 层檐口克制洗墙暗槽灯圈，避免中低层过亮
          const washRing = new THREE.Mesh(
            createExtrudedArchitecturalCore('octagonal', tw * 1.02, tw * 1.02, 0.24),
            idx % 2 === 0 ? this.iceWhiteLedMat : edgeMat
          );
          washRing.position.y = cy + th - 0.22;
          g.add(washRing);
        }
        cy += th;
      });

      // 四向贯穿竖向霓虹灯肋（复刻 wiki_main.jpg 摩天尖塔高光棱线！）
      for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, height * 0.82, 0.25), edgeMat);
        rib.position.set(
          Math.cos(ang) * (width * 0.36),
          6.2 + height * 0.41,
          Math.sin(ang) * (width * 0.36)
        );
        g.add(rib);
      }

      // 塔顶通透钢构观景灯笼架与多节避雷针天线
      const lanternH = 7.5;
      const lanternCore = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 0.32, width * 0.32, lanternH),
        this.darkAnodizedSteel
      );
      lanternCore.position.y = cy;
      g.add(lanternCore);

      const lanternRing = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 0.35, width * 0.35, 0.35),
        this.cobaltLedMat
      );
      lanternRing.position.y = cy + lanternH - 0.5;
      g.add(lanternRing);

      const spireLower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.82, 16, 8),
        this.darkAnodizedSteel
      );
      spireLower.position.y = cy + lanternH + 8;
      g.add(spireLower);

      const spireUpper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.28, 14, 8),
        this.darkAnodizedSteel
      );
      spireUpper.position.y = cy + lanternH + 23;
      g.add(spireUpper);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), this.redBeaconMat);
      tip.position.y = cy + lanternH + 30.2;
      g.add(tip);
    } else if (style === 'blade-fin') {
      const segs = 4;
      const sh = (height - 6.2) / segs;
      for (let s = 0; s < segs; s++) {
        const sc = 1 - s * 0.12;
        const sy = 6.2 + s * sh;
        const seg = new THREE.Mesh(
          createExtrudedArchitecturalCore('airfoil', width * sc, depth * sc, sh),
          mat
        );
        seg.position.y = sy;
        seg.castShadow = true;
        seg.receiveShadow = true;
        g.add(seg);

        if (s === segs - 1) {
          const coveRing = new THREE.Mesh(
            createExtrudedArchitecturalCore('airfoil', width * sc * 1.02, depth * sc * 1.02, 0.25),
            edgeMat
          );
          coveRing.position.y = sy + sh - 0.22;
          g.add(coveRing);
        }
      }
      for (const side of [-1, 1]) {
        const finH = height * 1.08;
        const fin = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 2.4, finH, 4),
          this.darkAnodizedSteel
        );
        fin.position.set(side * width * 0.34, finH * 0.5, 0);
        fin.scale.set(0.5, 1, 1.6);
        fin.castShadow = true;
        g.add(fin);

        const neon = new THREE.Mesh(new THREE.BoxGeometry(0.16, finH * 0.92, 0.22), edgeMat);
        neon.position.set(side * (width * 0.38), finH * 0.48, 1.1);
        g.add(neon);
      }
    } else if (style === 'slash-spire') {
      const mainH = (height - 6.2) * 0.84;
      const body = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width, depth, mainH),
        mat
      );
      body.position.y = 6.2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      this.addArchitecturalRelief(g, width, depth, 6.2, mainH, 'octagonal');

      const wedgeH = (height - 6.2) * 0.22;
      const wedge = new THREE.Mesh(
        new THREE.CylinderGeometry(width * 0.15, width * 0.48, wedgeH, 4),
        this.darkAnodizedSteel
      );
      wedge.rotation.y = Math.PI * 0.25;
      wedge.position.y = 6.2 + mainH + wedgeH * 0.5;
      wedge.castShadow = true;
      g.add(wedge);

      const shoulderLed = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 1.025, depth * 1.025, 0.32),
        this.iceWhiteLedMat
      );
      shoulderLed.position.y = 6.2 + mainH - 0.3;
      g.add(shoulderLed);

      for (const sx of [-1, 1]) {
        const vLine = new THREE.Mesh(new THREE.BoxGeometry(0.18, mainH, 0.18), edgeMat);
        vLine.position.set(sx * width * 0.49, 6.2 + mainH * 0.5, depth * 0.26);
        g.add(vLine);
      }
      this.addRooftopSpireAndBeacon(g, width * 0.5, depth * 0.5, 6.2 + mainH + wedgeH * 0.65, edgeMat);
    } else {
      const h1 = (height - 6.2) * 0.56;
      const h2 = (height - 6.2) * 0.28;
      const h3 = (height - 6.2) * 0.16;

      const t1 = new THREE.Mesh(
        createExtrudedArchitecturalCore('cruciform', width, depth, h1),
        mat
      );
      t1.position.y = 6.2;
      t1.castShadow = true;
      t1.receiveShadow = true;
      g.add(t1);
      this.addArchitecturalRelief(g, width, depth, 6.2, h1, 'cruciform');

      const r1 = new THREE.Mesh(
        createExtrudedArchitecturalCore('cruciform', width * 1.02, depth * 1.02, 0.26),
        this.cobaltLedMat
      );
      r1.position.y = 6.2 + h1 - 0.25;
      g.add(r1);

      const t2 = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 0.78, depth * 0.78, h2),
        mat
      );
      t2.position.y = 6.2 + h1;
      t2.castShadow = true;
      t2.receiveShadow = true;
      g.add(t2);
      this.addArchitecturalRelief(g, width * 0.78, depth * 0.78, 6.2 + h1, h2, 'octagonal');

      const r2 = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 0.80, depth * 0.80, 0.24),
        edgeMat
      );
      r2.position.y = 6.2 + h1 + h2 - 0.25;
      g.add(r2);

      const t3 = new THREE.Mesh(
        createExtrudedArchitecturalCore('octagonal', width * 0.58, depth * 0.58, h3),
        mat
      );
      t3.position.y = 6.2 + h1 + h2;
      t3.castShadow = true;
      t3.receiveShadow = true;
      g.add(t3);

      this.addRooftopSpireAndBeacon(g, width * 0.58, depth * 0.58, height, edgeMat, height > 95);
    }

    this.cityGroup.add(g);
  }

  /**
   * 严格按 n109_city_map.html 的分区逻辑生成全城建筑肌理与天际线层次
   */
  public populateMetropolisSkyline(): void {
    // 1. 正宗 N109 中心城区 12 座核心摩天塔群（对应 wiki_main.jpg 与 IMG_9250-9263，高质感微缩窗格与退台灯光层次）
    const heroTowers: Array<
      [
        number,
        number,
        number,
        number,
        number,
        'needle-megatower' | 'blade-fin' | 'slash-spire' | 'setback-obsidian',
        number,
        'cyan' | 'violet' | 'crimson' | 'gold'
      ]
    > = [
      // 核心主峰群 + 索隆中心环岛与大中心周边的陪衬高塔
      [970, 420, 19, 19, 182, 'needle-megatower', 0, 'cyan'],
      [1080, 405, 18, 13, 160, 'blade-fin', 1, 'violet'],
      [855, 355, 17, 16, 150, 'slash-spire', 4, 'crimson'],
      [1205, 415, 18, 17, 146, 'setback-obsidian', 0, 'cyan'],
      [715, 555, 17, 16, 134, 'slash-spire', 1, 'cyan'],
      [1205, 590, 18, 16, 140, 'blade-fin', 6, 'gold'],
      [975, 675, 16, 16, 126, 'setback-obsidian', 4, 'crimson'],
      [715, 360, 16, 15, 118, 'setback-obsidian', 2, 'violet'],
      [560, 520, 16, 15, 112, 'setback-obsidian', 5, 'cyan'],
      [1335, 405, 16, 15, 115, 'slash-spire', 4, 'crimson'],
      [1205, 735, 16, 15, 108, 'setback-obsidian', 0, 'cyan'],
      [835, 535, 15, 14, 110, 'setback-obsidian', 3, 'gold']
    ];

    for (const [mx, my, w, d, h, st, mIdx, acc] of heroTowers) {
      if (!isMapWater(mx, my) && !nearMapRoad(mx, my, 12) && !nearMapPOI(mx, my)) {
        this.buildHeroSkyscraper(mx, my, w, d, h, st, mIdx, acc);
      }
    }

    // 2. 1:1 复刻 n109_city_map.html 的四大街区建筑肌理（Central Urban, South-East Urban, Charon SW, North Hills）
    const rng = mulberry32(1092026);
    const zones: Array<{
      x0: number;
      x1: number;
      y0: number;
      y1: number;
      stepX: number;
      stepY: number;
      density: number;
      style: 'urban-core' | 'urban-south' | 'charon' | 'hills';
    }> = [
      { x0: 340, x1: 1550, y0: 340, y1: 605, stepX: 48, stepY: 42, density: 0.76, style: 'urban-core' },
      { x0: 930, x1: 1560, y0: 615, y1: 920, stepX: 52, stepY: 46, density: 0.68, style: 'urban-south' },
      { x0: 270, x1: 815, y0: 660, y1: 1080, stepX: 46, stepY: 42, density: 0.74, style: 'charon' },
      { x0: 310, x1: 1520, y0: 145, y1: 330, stepX: 78, stepY: 66, density: 0.30, style: 'hills' }
    ];

    for (const z of zones) {
      for (let gx = z.x0; gx < z.x1; gx += z.stepX) {
        for (let gy = z.y0; gy < z.y1; gy += z.stepY) {
          if (rng() > z.density) continue;
          const mx = gx + (rng() - 0.5) * 14;
          const my = gy + (rng() - 0.5) * 14;

          if (isMapWater(mx, my) || nearMapRoad(mx, my, 17) || nearMapPOI(mx, my)) continue;
          // 避开已生成的超高层主塔中心
          let tooCloseToHero = false;
          for (const ht of heroTowers) {
            if (Math.hypot(mx - ht[0], my - ht[1]) < 46) {
              tooCloseToHero = true;
              break;
            }
          }
          if (tooCloseToHero) continue;

          const [wx, wz] = mapToWorld(mx, my);
          const wy = getTerrainElevation(wx, wz);

          if (z.style === 'charon') {
            // 卡戎西南区：低中层粗犷工业仓库、错层钢构黑市楼宇与青/橙霓虹灯条 (wiki_Charon_0.jpg)
            const bw = 7.5 + rng() * 6.5;
            const bd = 6.8 + rng() * 6.0;
            const bh = 10.0 + rng() * 22.0;
            this.skyVis?.registerBuilding(wx, wz, bw, bd, bh);
            const bGroup = new THREE.Group();
            bGroup.position.set(wx, wy, wz);
            bGroup.rotation.y = (rng() - 0.5) * 0.16;

            const cMat = this.charonMatPool[Math.floor(rng() * this.charonMatPool.length)];
            const body = new THREE.Mesh(
              createExtrudedArchitecturalCore('chamfered', bw, bd, bh),
              cMat
            );
            body.castShadow = true;
            body.receiveShadow = true;
            bGroup.add(body);

            const cap = new THREE.Mesh(
              new THREE.BoxGeometry(bw * 0.72, 2.2, bd * 0.68),
              this.photoMats.getRooftopMaterial()
            );
            cap.position.y = bh + 1.1;
            bGroup.add(cap);

            if (rng() > 0.52) {
              const strip = new THREE.Mesh(
                new THREE.BoxGeometry(bw * 0.82, 0.18, 0.18),
                rng() > 0.35 ? this.cyanEdgeMat : this.crimsonEdgeMat
              );
              strip.position.set(0, bh - 0.6, bd * 0.5 + 0.1);
              bGroup.add(strip);
            }
            this.cityGroup.add(bGroup);
          } else if (z.style === 'hills') {
            // 北麓高地：稀疏暗黑哥特哨所与盘山私邸别墅
            const bw = 6.5 + rng() * 4.5;
            const bd = 6.0 + rng() * 4.2;
            const bh = 8.5 + rng() * 11.0;
            this.skyVis?.registerBuilding(wx, wz, bw, bd, bh);
            const bGroup = new THREE.Group();
            bGroup.position.set(wx, wy, wz);
            bGroup.rotation.y = (rng() - 0.5) * 0.25;

            const mat = this.curtainMatPool[2];
            const villa = new THREE.Mesh(
              createExtrudedArchitecturalCore('octagonal', bw, bd, bh),
              mat
            );
            villa.castShadow = true;
            villa.receiveShadow = true;
            bGroup.add(villa);

            const pitched = new THREE.Mesh(
              new THREE.ConeGeometry(bw * 0.56, 3.6, 4),
              this.darkAnodizedSteel
            );
            pitched.rotation.y = Math.PI * 0.25;
            pitched.position.y = bh + 1.8;
            bGroup.add(pitched);
            this.cityGroup.add(bGroup);
          } else {
            // 中心城区与东南商业街区：中高密度深黑曜石阶梯玻璃塔楼（由中心向外自然递减高度！）
            const distFromHeart = Math.hypot(mx - 960, my - 520);
            const heightFactor = THREE.MathUtils.clamp(1.25 - distFromHeart / 680, 0.42, 1.15);
            const bw = 8.8 + rng() * 5.6;
            const bd = 8.2 + rng() * 5.2;
            const bh = (28 + rng() * 68) * heightFactor;
            this.skyVis?.registerBuilding(wx, wz, bw, bd, bh);

            const bGroup = new THREE.Group();
            bGroup.position.set(wx, wy, wz);
            bGroup.rotation.y = (rng() - 0.5) * 0.06;

            const mat = this.curtainMatPool[Math.floor(rng() * this.curtainMatPool.length)];
            this.addDarkBasaltPodium(bGroup, bw, bd, 4.6, rng() > 0.5, Math.floor(gx + gy));

            const hMain = Math.max(12, (bh - 4.6) * 0.72);
            const hTop = Math.max(5, (bh - 4.6) * 0.28);
            const prof: FloorplanProfile = rng() > 0.45 ? 'octagonal' : 'cruciform';

            const lower = new THREE.Mesh(
              createExtrudedArchitecturalCore(prof, bw, bd, hMain),
              mat
            );
            lower.position.y = 4.6;
            lower.castShadow = true;
            lower.receiveShadow = true;
            bGroup.add(lower);
            if (hMain > 24) {
              this.addArchitecturalRelief(bGroup, bw, bd, 4.6, hMain, prof);
            }

            const upper = new THREE.Mesh(
              createExtrudedArchitecturalCore('octagonal', bw * 0.76, bd * 0.76, hTop),
              mat
            );
            upper.position.y = 4.6 + hMain;
            upper.castShadow = true;
            upper.receiveShadow = true;
            bGroup.add(upper);

            if (bh > 52) {
              const edgePick =
                rng() > 0.65
                  ? this.cyanEdgeMat
                  : rng() > 0.35
                    ? this.violetEdgeMat
                    : this.crimsonEdgeMat;
              this.addRooftopSpireAndBeacon(
                bGroup,
                bw * 0.76,
                bd * 0.76,
                4.6 + hMain + hTop,
                edgePick,
                bh > 68
              );
            }

            this.cityGroup.add(bGroup);
          }
        }
      }
    }

    // 3. 远景北侧与东侧外环天际线剪影（轻量 InstancedMesh 180 栋，过渡到无边际城市星海地平线！）
    const bgCount = 180;
    const bgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bgNorm = bgGeo.attributes.normal;
    const bgUv = bgGeo.attributes.uv;
    for (let i = 0; i < bgUv.count; i++) {
      if (Math.abs(bgNorm.getY(i)) < 0.5) {
        bgUv.setXY(i, bgUv.getX(i), bgUv.getY(i) * 2.2);
      }
    }
    bgUv.needsUpdate = true;
    const bgMat = this.photoMats.getBoxMaterials('glass-dark', 1);
    const bgInst = new THREE.InstancedMesh(bgGeo, bgMat, bgCount);
    const bgDummy = new THREE.Object3D();
    let bgPlaced = 0;

    for (let i = 0; i < bgCount; i++) {
      const ang = -Math.PI * 0.94 + (i / bgCount) * Math.PI * 1.12;
      const rad = 250 + ((i * 73) % 230);
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad - 25;
      // 避开西港与南部海域方向
      if (bx < -215 || bz > 135) {
        bgDummy.scale.set(0, 0, 0);
      } else {
        const bw = 9 + (i % 5) * 2.2;
        const bd = 8 + ((i * 3) % 5) * 2.0;
        const bh = 22 + ((i * 37) % 68);
        bgDummy.position.set(bx, 0.75 + bh * 0.5, bz);
        bgDummy.rotation.y = (i % 7) * 0.12;
        bgDummy.scale.set(bw, bh, bd);
      }
      bgDummy.updateMatrix();
      bgInst.setMatrixAt(bgPlaced++, bgDummy.matrix);
    }
    bgInst.instanceMatrix.needsUpdate = true;
    this.cityGroup.add(bgInst);

    // 4. 构建摩天楼峡谷与运河海港低空体积光雾层
    this.buildVolumetricCanyonMist();
  }

  /**
   * 复刻 IMG_9250 / IMG_9251 / wiki_Charon_0.jpg 的灵魂氛围：
   * 漂浮在摩天楼底座峡谷、卡戎运河与海港水面的靛紫/冰青/绯红低空轻雾，拉开前景暗剪影与远景高楼的空间景深！
   */
  private buildVolumetricCanyonMist(): void {
    const indigoMistTex = this.textures.createSoftMistTexture('#4338ca');
    const cyanMistTex = this.textures.createSoftMistTexture('#0ea5e9');
    const crimsonMistTex = this.textures.createSoftMistTexture('#be123c');

    const makeMistMat = (tex: THREE.CanvasTexture, opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });

    const mistConfigs: Array<[number, number, number, number, THREE.CanvasTexture, number]> = [
      // [worldX, worldY, worldZ, size, tex, opacity] — 克制低透明度，提供空气透视且杜绝过曝色斑
      [3, 9.5, -5, 155, indigoMistTex, 0.08],
      [68, 11.0, -25, 145, crimsonMistTex, 0.055],
      [-57, 8.5, -38, 135, indigoMistTex, 0.075],
      [-115, 7.5, 58, 160, cyanMistTex, 0.08],
      [-195, 6.0, 65, 150, cyanMistTex, 0.09],
      [25, 8.0, 155, 220, indigoMistTex, 0.08],
      [-142, 22.0, -106, 110, crimsonMistTex, 0.045],
      [142, 20.0, -99, 100, crimsonMistTex, 0.045],
      [3, 98.0, -4.5, 42, cyanMistTex, 0.12]
    ];

    mistConfigs.forEach(([x, y, z, sz, tex, op], idx) => {
      const geo = new THREE.PlaneGeometry(sz, sz);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, makeMistMat(tex, op));
      mesh.position.set(x, y, z);
      this.cityGroup.add(mesh);
      this.mistPlanes.push({ mesh, baseX: x, baseZ: z, phase: idx * 1.3 });
    });
  }

  public update(elapsed: number, _moonDir: THREE.Vector3): void {
    for (const m of this.mistPlanes) {
      m.mesh.position.x = m.baseX + Math.sin(elapsed * 0.18 + m.phase) * 3.5;
      m.mesh.position.z = m.baseZ + Math.cos(elapsed * 0.14 + m.phase) * 2.8;
    }
  }
}
