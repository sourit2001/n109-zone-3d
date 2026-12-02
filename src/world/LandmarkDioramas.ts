import * as THREE from 'three';
import { getTerrainElevation, mapToWorld } from '../data/n109ShowcaseData';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { PhotoFacadeMaterials, PhotoFacadePreset } from '../graphics/PhotoFacadeMaterials';
import { SkyVisibilityMap } from '../graphics/SkyVisibilityMap';
import { DioramaCutawayId } from '../types';

function createOctagonalExtrusion(
  width: number,
  depth: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const cw = width * 0.22;
  const cd = depth * 0.22;
  shape.moveTo(-hw + cw, -hd);
  shape.lineTo(hw - cw, -hd);
  shape.lineTo(hw, -hd + cd);
  shape.lineTo(hw, hd - cd);
  shape.lineTo(hw - cw, hd);
  shape.lineTo(-hw + cw, hd);
  shape.lineTo(-hw, hd - cd);
  shape.lineTo(-hw, -hd + cd);
  shape.closePath();

  const bev = Math.min(0.2, Math.min(width, depth) * 0.012, height * 0.2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bev > 0.02,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 2
  });
  geo.rotateX(-Math.PI / 2);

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

function createSoftLightCone(
  colorHex: string,
  topR: number,
  botR: number,
  height: number,
  opacity = 0.14
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(topR, botR, height, 24, 1, true);
  const col = new THREE.Color(colorHex);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col },
      uOpacity: { value: opacity }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float fresnel = pow(abs(dot(vNormalView, normalize(vViewPos))), 1.85);
        float vFade = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        gl_FragColor = vec4(uColor, fresnel * vFade * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * 构建 Wiki 卡戎实景图 (wiki_Charon_0.jpg) 同款：3D 立体钢构字母 (C H A R O N) + 顶部猩红霓虹镶边！
 */
function create3DCharonBlockSign(
  bodyMat: THREE.Material,
  redTopMat: THREE.Material
): THREE.Group {
  const root = new THREE.Group();
  // 每个字母用 [rx, ry, rw, rh] 笔画矩形定义 (局部高度 0..3.6m)
  const glyphs: Record<string, Array<[number, number, number, number]>> = {
    C: [
      [-0.85, 1.8, 0.48, 3.6],
      [0.1, 3.36, 1.9, 0.48],
      [0.1, 0.24, 1.9, 0.48]
    ],
    H: [
      [-0.85, 1.8, 0.48, 3.6],
      [0.85, 1.8, 0.48, 3.6],
      [0.0, 1.8, 1.65, 0.48]
    ],
    A: [
      [-0.85, 1.7, 0.48, 3.4],
      [0.85, 1.7, 0.48, 3.4],
      [0.0, 3.36, 2.18, 0.48],
      [0.0, 1.75, 1.65, 0.46]
    ],
    R: [
      [-0.85, 1.8, 0.48, 3.6],
      [0.05, 3.36, 1.85, 0.48],
      [0.82, 2.62, 0.46, 1.55],
      [0.05, 1.9, 1.85, 0.46],
      [0.55, 0.95, 0.48, 1.85]
    ],
    O: [
      [-0.85, 1.8, 0.48, 3.6],
      [0.85, 1.8, 0.48, 3.6],
      [0.0, 3.36, 2.18, 0.48],
      [0.0, 0.24, 2.18, 0.48]
    ],
    N: [
      [-0.85, 1.8, 0.48, 3.6],
      [0.85, 1.8, 0.48, 3.6],
      [0.0, 1.8, 0.48, 3.7]
    ]
  };

  const word = ['C', 'H', 'A', 'R', 'O', 'N'];
  const spacing = 2.75;
  const startX = -((word.length - 1) * spacing) * 0.5;

  word.forEach((ch, idx) => {
    const lg = new THREE.Group();
    lg.position.x = startX + idx * spacing;
    const strokes = glyphs[ch];
    strokes.forEach(([sx, sy, sw, sh], sIdx) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.72), bodyMat);
      box.position.set(sx, sy, 0);
      if (ch === 'N' && sIdx === 2) {
        box.rotation.z = 0.44;
      }
      box.castShadow = true;
      lg.add(box);

      // 字母上沿与前上棱发光猩红灯条 (精准对应 wiki_Charon_0.jpg 红边字效！)
      const capStrip = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.04, 0.14, 0.78), redTopMat);
      capStrip.position.set(sx, sy + sh * 0.5 + 0.05, 0.03);
      if (ch === 'N' && sIdx === 2) {
        capStrip.rotation.z = 0.44;
      }
      lg.add(capStrip);
    });
    root.add(lg);
  });

  // 后方重型交叉钢桁架支撑脚手架
  const totalW = word.length * spacing + 1.5;
  for (const hy of [0.6, 2.1, 3.4]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.16, 0.16), bodyMat);
    beam.position.set(0, hy, -0.55);
    root.add(beam);
  }
  for (let px = -totalW * 0.46; px <= totalW * 0.46; px += 2.8) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.2, 0.16), bodyMat);
    post.position.set(px, 1.8, -0.55);
    root.add(post);

    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.12), bodyMat);
    strut.position.set(px, 1.5, -1.45);
    strut.rotation.x = 0.48;
    root.add(strut);
  }

  return root;
}

function buildVintageCarModel(
  bodyHex: string,
  accentHex: string
): THREE.Group {
  const car = new THREE.Group();
  const bodyPaint = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });
  const trimChrome = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.95,
    roughness: 0.1
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.7 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.56, 4.4), bodyPaint);
  chassis.position.y = 0.46;
  chassis.castShadow = true;
  car.add(chassis);

  // 修长复古前引擎盖与流线翼子板
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.26, 1.7), bodyPaint);
  hood.position.set(0, 0.82, 1.1);
  car.add(hood);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 1.65), glassMat);
  cabin.position.set(0, 0.96, -0.35);
  car.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.5), bodyPaint);
  roof.position.set(0, 1.24, -0.35);
  car.add(roof);

  for (const bz of [-2.22, 2.22]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.16, 0.16), trimChrome);
    bumper.position.set(0, 0.34, bz);
    car.add(bumper);
  }

  for (const wx of [-0.92, 0.92]) {
    for (const wz of [-1.35, 1.38]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14), wheelMat);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(wx, 0.34, wz);
      car.add(wheel);
    }
  }

  for (const hx of [-0.62, 0.62]) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    lamp.position.set(hx, 0.58, 2.21);
    car.add(lamp);
  }

  return car;
}

export class LandmarkDioramas {
  public landmarksGroup = new THREE.Group();
  public cutawayRoot = new THREE.Group();
  public cutawayStages: Record<DioramaCutawayId, THREE.Group>;
  private spinners: Array<{ obj: THREE.Object3D; ry?: number; rz?: number }> = [];
  private solonElevatorCab?: THREE.Mesh;
  private cargoShipGroup?: THREE.Group;
  private craneTrolley?: THREE.Group;
  private craneSpreader?: THREE.Group;
  private liftedContainer?: THREE.Mesh;

  private darkObsidianStone = new THREE.MeshStandardMaterial({
    color: '#141925',
    roughness: 0.55,
    metalness: 0.28
  });

  private blackSteel = new THREE.MeshStandardMaterial({
    color: '#192232',
    metalness: 0.78,
    roughness: 0.32
  });

  private brushedGold = new THREE.MeshStandardMaterial({
    color: '#d4a53e',
    metalness: 0.9,
    roughness: 0.22
  });

  constructor(
    private scene: THREE.Scene,
    private textures: ProceduralTextures,
    private photoMats: PhotoFacadeMaterials,
    private skyVis?: SkyVisibilityMap
  ) {
    this.cutawayRoot.position.set(0, 420, 0);
    this.cutawayRoot.visible = false;
    this.scene.add(this.cutawayRoot);

    this.cutawayStages = {
      'solon-interior': new THREE.Group(),
      'onychinus-interior': new THREE.Group(),
      'parlor-interior': new THREE.Group(),
      'elysium-interior': new THREE.Group(),
      'workshop-interior': new THREE.Group(),
      'vintage-cars-interior': new THREE.Group()
    };
    (Object.keys(this.cutawayStages) as DioramaCutawayId[]).forEach((k) => {
      this.cutawayStages[k].visible = false;
      this.cutawayRoot.add(this.cutawayStages[k]);
    });
  }

  private getCurtainMat(
    seed: number,
    palette: 'obsidian-cyan' | 'obsidian-crimson' | 'obsidian-gold' | 'charon-grit'
  ): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
    const presetMap: Record<
      'obsidian-cyan' | 'obsidian-crimson' | 'obsidian-gold' | 'charon-grit',
      PhotoFacadePreset
    > = {
      'obsidian-gold': 'solon-gold',
      'obsidian-cyan': 'glass-blue',
      'obsidian-crimson': 'glass-dark',
      'charon-grit': 'charon-industrial'
    };
    return this.photoMats.getExtrudeMaterials(presetMap[palette], seed);
  }

  private placeAtMap(mx: number, my: number): THREE.Group {
    const [wx, wz] = mapToWorld(mx, my);
    const g = new THREE.Group();
    g.position.set(wx, getTerrainElevation(wx, wz), wz);
    this.landmarksGroup.add(g);
    return g;
  }

  public buildAll(): void {
    // 注册主要地标遮挡轮廓至天空可见度遮蔽场 (SkyVisibilityMap)
    if (this.skyVis) {
      const heroMasses: Array<[number, number, number, number, number]> = [
        [910, 585, 22, 22, 92],
        [1125, 515, 28, 22, 34],
        [1380, 505, 28, 23, 22],
        [1095, 695, 18, 16, 22],
        [1330, 825, 24, 22, 26],
        [425, 245, 30, 22, 26],
        [1375, 270, 24, 18, 24],
        [420, 745, 22, 18, 24],
        [815, 725, 20, 18, 24],
        [560, 865, 36, 36, 24],
        [635, 975, 28, 24, 22]
      ];
      for (const [mx, my, bw, bd, bh] of heroMasses) {
        const [wx, wz] = mapToWorld(mx, my);
        this.skyVis.registerBuilding(wx, wz, bw, bd, bh);
      }
    }

    // 1. 中心城区与东区 8 大地标
    this.buildSolonHotelCentral();
    this.buildUmertaStreetBoulevard();
    this.buildOddWorkshopAndDarkAlley();
    this.buildKrisAntiquesShop();
    this.buildGrandCenterComplex();
    this.buildConcertHallDome();
    this.buildElysiumClub();
    this.buildSoutheastFightingArena();

    // 2. 暗点势力北麓双高地（独立分置！）
    this.buildOnychinusBaseNorthwest();
    this.buildBosssParlorNortheast();

    // 3. 西南卡戎区 7 大地标
    this.buildWestDistrictDocks();
    this.buildCharonWestWithGiantSign();
    this.buildCharonEastGateway();
    this.buildCharonArenaColosseum();
    this.buildMidnightVintageCars();
    this.buildAbandonedFactoryTerminus();
    this.buildGaiaResearchHShape();

    // 4. 东南临空高速 86/99 全息警告关卡
    this.buildLinkonBorderGate();

    // 5. 六组 Wiki 精雕室内 3D 微缩剖面沙盘
    this.buildCutawaySolonHall();
    this.buildCutawayOnychinusRoom();
    this.buildCutawayBosssParlor();
    this.buildCutawayElysiumLounge();
    this.buildCutawayOddWorkshop();
    this.buildCutawayVintageCars();
  }

  public setActiveCutaway(id: DioramaCutawayId | null): {
    target: THREE.Vector3;
    camPos: THREE.Vector3;
  } | null {
    if (!id) {
      this.cutawayRoot.visible = false;
      return null;
    }
    this.cutawayRoot.visible = true;
    (Object.keys(this.cutawayStages) as DioramaCutawayId[]).forEach((k) => {
      this.cutawayStages[k].visible = k === id;
    });
    return {
      target: new THREE.Vector3(0, 422.1, 0),
      camPos: new THREE.Vector3(11.2, 428.6, 13.4)
    };
  }

  /**
   * 1. 索隆酒店 (Solon Hotel, map 910, 585)：
   *    坐镇中心环岛的八角黑金新古典摩天塔，带迎宾金柱门廊、"Myriad of Nights" 立牌、
   *    外置近全透明观光电梯（动态升降）以及残留 EVER 实验装置的迷雾天台！
   */
  private buildSolonHotelCentral(): void {
    const g = this.placeAtMap(910, 585);
    const solonCurtain = this.getCurtainMat(104, 'obsidian-gold');

    // 八角大理石环岛中央广场底座 (对应地图半径 34 -> 10.2m)
    const plaza = new THREE.Mesh(createOctagonalExtrusion(21.5, 21.5, 1.1), this.darkObsidianStone);
    plaza.receiveShadow = true;
    g.add(plaza);

    const podium = new THREE.Mesh(createOctagonalExtrusion(18.5, 18.5, 8.2), this.darkObsidianStone);
    podium.position.y = 1.1;
    podium.castShadow = true;
    podium.receiveShadow = true;
    g.add(podium);

    // 三阶八角黑金竖肋摩天主塔 (总高 96m)
    const t1 = new THREE.Mesh(createOctagonalExtrusion(15.6, 15.6, 54), solonCurtain);
    t1.position.y = 9.3;
    t1.castShadow = true;
    t1.receiveShadow = true;
    g.add(t1);

    const t2 = new THREE.Mesh(createOctagonalExtrusion(12.2, 12.2, 26), solonCurtain);
    t2.position.y = 63.3;
    t2.castShadow = true;
    g.add(t2);

    // 8 根贯穿塔身的香槟金古典竖向装饰肋
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.38, 80, 0.55), this.brushedGold);
      rib.position.set(Math.cos(a) * 7.6, 49.0, Math.sin(a) * 7.6);
      rib.rotation.y = -a;
      g.add(rib);
    }

    // 塔身每隔 14m 一道香槟金实体装饰腰线与暖白洗墙灯环
    const warmWashMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
    for (let ly = 23.3; ly < 60; ly += 14) {
      const belt = new THREE.Mesh(createOctagonalExtrusion(16.1, 16.1, 0.45), this.brushedGold);
      belt.position.y = ly;
      g.add(belt);
      const wash = new THREE.Mesh(createOctagonalExtrusion(16.2, 16.2, 0.16), warmWashMat);
      wash.position.y = ly + 0.42;
      g.add(wash);
    }

    // 金色皇冠灯环
    for (const cy of [9.3, 63.3, 89.2]) {
      const w = cy < 20 ? 18.8 : cy < 70 ? 16.0 : 12.6;
      const goldBand = new THREE.Mesh(
        createOctagonalExtrusion(w, w, 0.36),
        new THREE.MeshBasicMaterial({ color: '#fbbf24' })
      );
      goldBand.position.y = cy;
      g.add(goldBand);
    }

    // Wiki 关键细节 1：外侧近乎全透明的玻璃观光电梯井 + 动态升降发光轿厢！
    const shaftGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 82, 2.1),
      new THREE.MeshPhysicalMaterial({
        color: '#bae6fd',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.22,
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.42
      })
    );
    shaftGlass.position.set(0, 50.0, 8.2);
    g.add(shaftGlass);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 2.4, 1.65),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    cab.position.set(0, 28, 8.2);
    g.add(cab);
    this.solonElevatorCab = cab;

    // Wiki 关键细节 2：天台残留灾变前 EVER 实验基地废弃金属铁笼与雷达天线装置！
    const roofY = 89.3;
    const everRig = new THREE.Group();
    everRig.position.y = roofY;
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.2, 5.5, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.85, roughness: 0.4, wireframe: true })
    );
    cage.position.set(-1.5, 2.75, -1.2);
    everRig.add(cage);

    const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 11.5, 8), this.blackSteel);
    dishMast.position.set(2.2, 5.75, -1.5);
    everRig.add(dishMast);

    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide })
    );
    dish.rotation.x = 0.7;
    dish.position.set(2.2, 9.2, -0.8);
    everRig.add(dish);

    const everBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    everBeacon.position.set(2.2, 11.8, -1.5);
    everRig.add(everBeacon);
    g.add(everRig);

    // Wiki 关键细节 3：正门黑金古典柱廊、红地毯与 "Myriad of Nights" 迎宾牌 (wiki_Solon_Hotel_0.jpg)
    for (let cx = -4.5; cx <= 4.5; cx += 3.0) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 12), this.brushedGold);
      col.position.set(cx, 4.2, 9.8);
      g.add(col);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.65, 3.2), this.brushedGold);
    canopy.position.set(0, 7.4, 10.2);
    g.add(canopy);

    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.08, 4.2),
      new THREE.MeshStandardMaterial({ color: '#881337', roughness: 0.8 })
    );
    carpet.position.set(0, 1.15, 10.8);
    g.add(carpet);

    // 正门石砖人行道外缘与黄色盲道引导带
    const tactileCurbMat = new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.72 });
    const brickCurbMat = new THREE.MeshStandardMaterial({ color: '#27242c', roughness: 0.82 });
    const curbApron = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.14, 1.8), brickCurbMat);
    curbApron.position.set(0, 0.22, 12.6);
    curbApron.receiveShadow = true;
    g.add(curbApron);

    const tactileLine = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.04, 0.34), tactileCurbMat);
    tactileLine.position.set(0, 0.31, 13.1);
    g.add(tactileLine);

    const solonSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.75),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          'SOLON HOTEL',
          'MYRIAD OF NIGHTS // AUCTION',
          '#fbbf24',
          '#0d0a06'
        )
      })
    );
    solonSign.position.set(0, 8.7, 11.85);
    g.add(solonSign);

    const pt = new THREE.PointLight('#fbbf24', 14, 38, 1.8);
    pt.position.set(0, 11, 13);
    g.add(pt);
  }

  /**
   * 2. 暗点基地 (Onychinus Base, map 425, 245)：
   *    独立盘踞西北高地，外围设装甲防御围墙，内矗多翼哥特粗野主义主堡、飞扶壁与悬挑停机坪私邸！
   */
  private buildOnychinusBaseNorthwest(): void {
    const g = this.placeAtMap(425, 245);
    const lairCurtain = this.getCurtainMat(666, 'obsidian-crimson');

    // 外围装甲防御围墙与四角哨塔 (对应 n109_city_map.html 外圈防线 146x110 -> 43.8m x 33m)
    const wallW = 42;
    const wallD = 32;
    const wallH = 3.6;
    for (const sz of [-1, 1]) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(wallW, wallH, 0.9),
        this.darkObsidianStone
      );
      seg.position.set(0, wallH * 0.5, sz * wallD * 0.5);
      seg.castShadow = true;
      g.add(seg);
    }
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, wallH, wallD),
        this.darkObsidianStone
      );
      seg.position.set(sx * wallW * 0.5, wallH * 0.5, 0);
      seg.castShadow = true;
      g.add(seg);

      for (const sz of [-1, 1]) {
        const turret = new THREE.Mesh(
          new THREE.CylinderGeometry(1.8, 2.1, 6.4, 8),
          this.darkObsidianStone
        );
        turret.position.set(sx * wallW * 0.5, 3.2, sz * wallD * 0.5);
        g.add(turret);
      }
    }

    // 庄园台基
    const bastion = new THREE.Mesh(createOctagonalExtrusion(33, 24, 2.8), this.darkObsidianStone);
    bastion.position.y = 1.4;
    bastion.receiveShadow = true;
    g.add(bastion);

    // 四阶递进新哥特八角主尖塔 (军火库/宝石库主楼)
    const tiers: Array<[number, number]> = [
      [15.5, 18],
      [12.4, 14],
      [9.4, 11],
      [6.4, 9]
    ];
    let ty = 2.8;
    for (const [tw, th] of tiers) {
      const seg = new THREE.Mesh(createOctagonalExtrusion(tw, tw, th), lairCurtain);
      seg.position.set(-5.5, ty, -2.5);
      seg.castShadow = true;
      seg.receiveShadow = true;
      g.add(seg);

      // 每阶退台边缘细锐暗红/冷银轮廓灯线，强化夜间堡垒立体层次
      const trimRing = new THREE.Mesh(
        createOctagonalExtrusion(tw * 1.03, tw * 1.03, 0.22),
        new THREE.MeshBasicMaterial({ color: tw > 11 ? '#e11d48' : '#cbd5e1' })
      );
      trimRing.position.set(-5.5, ty + th - 0.18, -2.5);
      g.add(trimRing);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.8, 6), this.darkObsidianStone);
          pin.position.set(-5.5 + sx * tw * 0.42, ty + th + 1.9, -2.5 + sz * tw * 0.42);
          g.add(pin);
        }
      }
      ty += th;
    }

    const crownSpire = new THREE.Mesh(new THREE.ConeGeometry(3.0, 13, 8), this.blackSteel);
    crownSpire.position.set(-5.5, ty + 6.5, -2.5);
    g.add(crownSpire);
    const redTip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshBasicMaterial({ color: '#ff244c' })
    );
    redTip.position.set(-5.5, ty + 13.4, -2.5);
    g.add(redTip);

    // 哥特飞扶壁
    for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const fb = new THREE.Group();
      fb.position.set(-5.5, 2.8, -2.5);
      fb.rotation.y = ang;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, 19, 1.5), this.darkObsidianStone);
      pier.position.set(0, 9.5, 10.2);
      fb.add(pier);
      const flyer = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 4.4), this.darkObsidianStone);
      flyer.position.set(0, 15, 8.2);
      flyer.rotation.x = 0.45;
      fb.add(flyer);
      g.add(fb);
    }

    // 秦彻卧室悬挑翼楼 + V型钢斜撑 + 私人停机坪 + 东侧拳击馆/餐厅副翼
    const eastAnnex = new THREE.Mesh(createOctagonalExtrusion(12, 14, 14), lairCurtain);
    eastAnnex.position.set(8.5, 2.8, -2.0);
    eastAnnex.castShadow = true;
    g.add(eastAnnex);

    const cantWing = new THREE.Mesh(createOctagonalExtrusion(22, 11, 8.8), lairCurtain);
    cantWing.position.set(4.5, 17.5, 3.2);
    cantWing.castShadow = true;
    g.add(cantWing);

    const crimsonWindowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(16, 2.8, 0.2),
      new THREE.MeshBasicMaterial({ color: '#e11d48' })
    );
    crimsonWindowStrip.position.set(4.5, 21.8, 8.75);
    g.add(crimsonWindowStrip);

    for (const vx of [1.5, 9.5]) {
      for (const tilt of [-0.34, 0.34]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.75, 15, 0.75), this.blackSteel);
        strut.position.set(vx, 10.2, 3.2);
        strut.rotation.z = tilt;
        g.add(strut);
      }
    }

    const helipad = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 3.8, 0.7, 8), this.blackSteel);
    helipad.position.set(8.5, 26.8, 3.2);
    g.add(helipad);
    const padRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.7, 0.12, 8, 32),
      new THREE.MeshBasicMaterial({ color: '#ff2a4b' })
    );
    padRing.rotation.x = Math.PI / 2;
    padRing.position.set(8.5, 27.2, 3.2);
    g.add(padRing);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 1.9),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '暗点基地 ONYCHINUS',
          'NORTHWEST CITADEL // SYLUS',
          '#ef4444',
          '#090508'
        )
      })
    );
    sign.position.set(0, 5.8, wallD * 0.5 + 0.6);
    g.add(sign);

    for (const sx of [-14, 14]) {
      const cone = createSoftLightCone('#ef4444', 0.3, 4.0, 26, 0.14);
      cone.position.set(sx, 16, 12);
      cone.rotation.z = sx > 0 ? 0.18 : -0.18;
      g.add(cone);
    }

    const pt = new THREE.PointLight('#fb7185', 14, 44, 1.8);
    pt.position.set(2, 20, 16);
    g.add(pt);
  }

  /**
   * 3. 老大客厅 ("Boss's Parlor", map 1375, 270)：
   *    Wiki 明确考据不在暗点基地内！独立坐落于东北高地的新哥特古典会客殿堂，高耸尖拱红窗透出王座厅辉光！
   */
  private buildBosssParlorNortheast(): void {
    const g = this.placeAtMap(1375, 270);
    const parlorCurtain = this.getCurtainMat(688, 'obsidian-crimson');

    // 黑白大理石前庭阶梯底座
    const terrace = new THREE.Mesh(
      createOctagonalExtrusion(25, 19, 2.2),
      new THREE.MeshStandardMaterial({
        map: this.textures.createStripedMarbleTexture(4, 4),
        roughness: 0.25,
        metalness: 0.2
      })
    );
    terrace.position.y = 1.1;
    terrace.receiveShadow = true;
    g.add(terrace);

    // 独立新哥特古典会客大殿主体
    const hall = new THREE.Mesh(createOctagonalExtrusion(20, 14.5, 15.5), parlorCurtain);
    hall.position.y = 2.2;
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // 陡峭折面黑石板屋顶与铁艺山墙尖顶
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 11.8, 6.2, 4), this.blackSteel);
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.set(1.22, 1, 0.92);
    roof.position.y = 20.8;
    roof.castShadow = true;
    g.add(roof);

    // 正立面 5 扇高耸发光哥特尖拱长窗（清晰映出内部猩红与暖金交织的王座厅灯光！）
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: '#fda4af',
      emissive: '#e11d48',
      emissiveIntensity: 1.15,
      roughness: 0.15
    });
    for (let wx = -6.4; wx <= 6.4; wx += 3.2) {
      const lancet = new THREE.Mesh(new THREE.BoxGeometry(1.35, 9.2, 0.28), windowGlowMat);
      lancet.position.set(wx, 9.8, 7.3);
      g.add(lancet);

      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.45, 14.8, 0.65), this.darkObsidianStone);
      pilaster.position.set(wx + 1.6, 9.6, 7.35);
      g.add(pilaster);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 1.8),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '老大客厅 BOSS\'S PARLOR',
          'NE HEIGHTS // STANDALONE HALL',
          '#fb7185',
          '#0b0609'
        )
      })
    );
    sign.position.set(0, 16.5, 7.55);
    g.add(sign);

    const pt = new THREE.PointLight('#fb7185', 26, 48, 1.4);
    pt.position.set(0, 12, 12);
    g.add(pt);
  }

  /**
   * 4. 乌梅尔塔街 (Umerta Street, map 710, 472)：
   *    横贯中心城区的具名霓虹主干道跨街门廊与全息街牌
   */
  private buildUmertaStreetBoulevard(): void {
    const g = this.placeAtMap(710, 472);

    // 跨街赛博黑钢门廊拱架（横跨乌梅尔塔街南北两侧）
    for (const sz of [-5.2, 5.2]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10.5, 1.2), this.blackSteel);
      pylon.position.set(0, 5.25, sz);
      pylon.castShadow = true;
      g.add(pylon);
    }
    const crossArch = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 11.8), this.blackSteel);
    crossArch.position.set(0, 10.2, 0);
    g.add(crossArch);

    for (const dirX of [-0.76, 0.76]) {
      const streetSign = new THREE.Mesh(
        new THREE.PlaneGeometry(8.4, 1.8),
        new THREE.MeshBasicMaterial({
          map: this.textures.createNeonSignTexture(
            '乌梅尔塔街 UMERTA ST.',
            'CENTRAL COMMERCIAL ARTERIAL',
            '#38bdf8',
            '#070c16'
          )
        })
      );
      streetSign.position.set(dirX, 10.2, 0);
      streetSign.rotation.y = dirX > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      g.add(streetSign);
    }

    // 人眼尺度：真实高度抬升的哑光人行斑马线 + 深色砖石人行道护沿 + 黄色盲道条
    const zebraMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.56 });
    const sidewalkBrickMat = new THREE.MeshStandardMaterial({ color: '#24222b', roughness: 0.84 });
    const tactileMat = new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.72 });

    for (let z = -3.1; z <= 3.1; z += 1.02) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.05, 0.46), zebraMat);
      stripe.position.set(4.5, 0.28, z);
      stripe.receiveShadow = true;
      g.add(stripe);
    }

    for (const sz of [-5.2, 5.2]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.22, 2.6), sidewalkBrickMat);
      walk.position.set(2.0, 0.22, sz);
      walk.receiveShadow = true;
      g.add(walk);

      const tactileStrip = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.04, 0.34), tactileMat);
      tactileStrip.position.set(2.0, 0.35, sz + (sz > 0 ? -0.95 : 0.95));
      g.add(tactileStrip);

      const tactileCross = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.34), tactileMat);
      tactileCross.position.set(4.5, 0.35, sz + (sz > 0 ? -1.15 : 1.15));
      g.add(tactileCross);
    }

    const pt = new THREE.PointLight('#38bdf8', 20, 38, 1.4);
    pt.position.set(0, 9, 0);
    g.add(pt);
  }

  /**
   * 5. 奇物工坊 (Odd Workshop, map 615, 395)：
   *    严格复刻 wiki_Odd_Workshop_1.jpg：灾变前机器人公司改造的双层工坊，外立面带标志性冷青白斜向 LED 灯带，
   *    西侧 (dx = -7.5m, 对应地图 x=590) 紧贴完全无照明的幽深暗巷！
   */
  private buildOddWorkshopAndDarkAlley(): void {
    const g = this.placeAtMap(615, 395);
    const labCurtain = this.getCurtainMat(505, 'obsidian-cyan');

    // 1F + 2F 重工业钢混防爆主楼
    const mainLab = new THREE.Mesh(createOctagonalExtrusion(16.5, 13.5, 12.8), labCurtain);
    mainLab.castShadow = true;
    mainLab.receiveShadow = true;
    g.add(mainLab);

    // 2F Philip 稳定器设备突出舱与屋顶冷却机组
    const upperBay = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.6, 9.2), this.blackSteel);
    upperBay.position.set(1.5, 15.1, -0.8);
    upperBay.castShadow = true;
    g.add(upperBay);

    // Wiki 实景图灵魂细节：斜向贯穿重工防爆墙的冰青白发光 LED 灯带！
    const diagStrip = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 0.34, 0.25),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
    );
    diagStrip.position.set(0.5, 7.6, 6.85);
    diagStrip.rotation.z = 0.46;
    g.add(diagStrip);

    const diagGlow = new THREE.Mesh(
      new THREE.BoxGeometry(11.8, 0.75, 0.18),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 })
    );
    diagGlow.position.set(0.5, 7.6, 6.8);
    diagGlow.rotation.z = 0.46;
    g.add(diagGlow);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.65),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '奇物工坊 ODD WORKSHOP',
          'EVOL & PROTOCORE LAB // PHILIP',
          '#38bdf8',
          '#060d16'
        )
      })
    );
    sign.position.set(2.2, 3.8, 6.9);
    g.add(sign);

    // 西侧紧邻的无照明暗巷夹墙（刻意不设任何灯具，形成幽暗盲巷夹缝！）
    const alleyWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 11.5, 14.0),
      new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.88 })
    );
    alleyWall.position.set(-12.2, 5.75, 0);
    alleyWall.castShadow = true;
    alleyWall.receiveShadow = true;
    g.add(alleyWall);

    const pt = new THREE.PointLight('#38bdf8', 22, 36, 1.5);
    pt.position.set(4, 8, 10);
    g.add(pt);
  }

  /**
   * 6. 克里斯古董奇物店 (Kris's Antiques & Oddities, map 820, 420)
   */
  private buildKrisAntiquesShop(): void {
    const g = this.placeAtMap(820, 420);
    const antiqueCurtain = this.getCurtainMat(412, 'obsidian-gold');

    const body = new THREE.Mesh(createOctagonalExtrusion(13.5, 11.5, 15.5), antiqueCurtain);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const mansard = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 8.2, 4.2, 4), this.blackSteel);
    mansard.rotation.y = Math.PI * 0.25;
    mansard.position.y = 17.6;
    g.add(mansard);

    // 双拱暖琥珀古董橱窗与星盘奇物陈列光球
    for (const wx of [-3.0, 3.0]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.4), this.brushedGold);
      frame.position.set(wx, 2.2, 5.8);
      g.add(frame);

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 3.1, 0.45),
        new THREE.MeshStandardMaterial({
          color: '#fef08a',
          emissive: '#d97706',
          emissiveIntensity: 0.95,
          roughness: 0.15
        })
      );
      glass.position.set(wx, 2.2, 5.82);
      g.add(glass);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.6),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '克里斯古董奇物店',
          "KRIS'S ANTIQUES & ODDITIES",
          '#fbbf24',
          '#120d06'
        )
      })
    );
    sign.position.set(0, 5.4, 5.95);
    g.add(sign);

    const pt = new THREE.PointLight('#f59e0b', 18, 32, 1.5);
    pt.position.set(0, 5, 9);
    g.add(pt);
  }

  /**
   * 7. 大中心 (Grand Center, map 1125, 515)：
   *    中心东侧大型商业综合体（融合 OASIS 圆弧黑曜石转角、GLADE 紫晶拱顶长廊与全息蝶翼巨幕，还原 IMG_9253.JPG）
   */
  private buildGrandCenterComplex(): void {
    const g = this.placeAtMap(1125, 515);
    const gcCurtain = this.getCurtainMat(301, 'obsidian-crimson');
    const gcCylinderMats = this.photoMats.getCylinderMaterials('glass-dark', 301);

    const rotunda = new THREE.Mesh(
      new THREE.CylinderGeometry(8.8, 9.2, 13.5, 32),
      gcCylinderMats
    );
    rotunda.position.set(-6.5, 6.75, 4.5);
    rotunda.castShadow = true;
    g.add(rotunda);

    for (const ly of [4.5, 8.8, 13.2]) {
      const louver = new THREE.Mesh(
        new THREE.CylinderGeometry(9.45, 9.45, 0.38, 32),
        this.blackSteel
      );
      louver.position.set(-6.5, ly, 4.5);
      g.add(louver);
    }

    const redRing = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 0.1, 8, 40),
      new THREE.MeshBasicMaterial({ color: '#ff2e54' })
    );
    redRing.rotation.x = Math.PI / 2;
    redRing.position.set(-6.5, 8.6, 4.5);
    g.add(redRing);

    for (const wz of [-5.5, 5.5]) {
      const wing = new THREE.Mesh(createOctagonalExtrusion(18, 5.8, 16.5), gcCurtain);
      wing.position.set(8.5, 0, wz);
      wing.castShadow = true;
      g.add(wing);
    }

    const vault = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.6, 18, 20, 1, false, 0, Math.PI),
      new THREE.MeshPhysicalMaterial({
        color: '#3b0764',
        emissive: '#7e22ce',
        emissiveIntensity: 0.65,
        roughness: 0.1,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.86
      })
    );
    vault.rotation.z = Math.PI * 0.5;
    vault.position.set(8.5, 15.2, 0);
    g.add(vault);

    const oasisSign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 1.65),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          'GRAND CENTER // OASIS',
          'CENTRAL ATRIUM GALLERIA',
          '#fb7185',
          '#09070e'
        )
      })
    );
    oasisSign.position.set(-6.5, 10.2, 14.0);
    g.add(oasisSign);

    for (let k = 0; k < 2; k++) {
      const holo = new THREE.Mesh(
        new THREE.PlaneGeometry(7.8, 17.5),
        new THREE.MeshBasicMaterial({
          map: this.textures.createHologramBillboardTexture(k),
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide
        })
      );
      holo.position.set(k === 0 ? -12 : 15, 22 + k * 4, k === 0 ? -4 : 6);
      holo.rotation.y = k === 0 ? 0.35 : -0.4;
      g.add(holo);
    }

    const pt = new THREE.PointLight('#fb7185', 26, 46, 1.4);
    pt.position.set(2, 11, 8);
    g.add(pt);
  }

  /**
   * 8. 音乐厅 (Concert Hall, map 1380, 505)：
   *    N109 东部文化广场暗黑新古典主义 + Art-Deco 宏伟交响歌剧院（重石柱廊、大台阶、深凹前厅、纵肋折檐金属屋顶与舞台塔楼）
   */
  private buildConcertHallDome(): void {
    const g = this.placeAtMap(1380, 505);

    const roofZincMat = new THREE.MeshStandardMaterial({
      color: '#1b222e',
      metalness: 0.72,
      roughness: 0.36
    });
    const carvedStoneMat = new THREE.MeshStandardMaterial({
      color: '#191d26',
      roughness: 0.78,
      metalness: 0.14
    });

    // 1. 阶梯黑曜石花岗岩底座与正门宏伟宽阔大台阶（朝向 +Z 广场）
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(28.0, 1.6, 23.0), this.darkObsidianStone);
    plinth.position.y = 0.8;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    g.add(plinth);

    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const stepW = 13.0 + s * 0.65;
      const stepD = 1.1;
      const stepH = 1.6 - s * 0.36;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(stepW, stepH, stepD),
        carvedStoneMat
      );
      stepMesh.position.set(0, stepH * 0.5, 11.9 + s * 0.95);
      stepMesh.receiveShadow = true;
      g.add(stepMesh);
    }

    for (const sideX of [-7.6, 7.6]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.85, 4.2), carvedStoneMat);
      cheek.position.set(sideX, 0.92, 13.2);
      cheek.castShadow = true;
      g.add(cheek);

      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.35, 8), this.blackSteel);
      bollard.position.set(sideX, 2.5, 14.6);
      g.add(bollard);

      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.20, 0.36, 8),
        new THREE.MeshBasicMaterial({ color: '#f59e0b' })
      );
      lantern.position.set(sideX, 3.25, 14.6);
      g.add(lantern);
    }

    // 2. 礼仪性 6 柱正立面黑石凹槽柱廊 (Monumental Colonnade Portico)
    const porticoColPositions = [-7.2, -4.3, -1.6, 1.6, 4.3, 7.2];
    for (const cx of porticoColPositions) {
      const colBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.7, 1.45), carvedStoneMat);
      colBase.position.set(cx, 1.95, 10.6);
      g.add(colBase);

      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.54, 10.8, 12),
        carvedStoneMat
      );
      col.position.set(cx, 7.7, 10.6);
      col.castShadow = true;
      col.receiveShadow = true;
      g.add(col);

      const capital = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.55, 1.38), this.brushedGold);
      capital.position.set(cx, 13.35, 10.6);
      g.add(capital);
    }

    // 重檐石质额枋 (Entablature) 与 Art-Deco 阶梯山墙檐冠 (Stepped Pediment)
    const entablature = new THREE.Mesh(
      new THREE.BoxGeometry(17.6, 1.9, 3.6),
      this.darkObsidianStone
    );
    entablature.position.set(0, 14.55, 9.6);
    entablature.castShadow = true;
    g.add(entablature);

    const goldFrieze = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.18, 3.7), this.brushedGold);
    goldFrieze.position.set(0, 13.7, 9.6);
    g.add(goldFrieze);

    const pedimentTiers: Array<[number, number, number]> = [
      [14.4, 1.1, 15.9],
      [10.2, 1.1, 17.0],
      [6.2, 1.2, 18.1]
    ];
    for (const [pw, ph, py] of pedimentTiers) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 2.2), carvedStoneMat);
      ped.position.set(0, py, 9.8);
      ped.castShadow = true;
      g.add(ped);
    }

    // 柱廊后退式奢华门厅（采用沿街照片级橱窗材质 + 悬挑黑钢金边入口雨棚）
    const foyerWall = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 10.8, 1.6),
      this.photoMats.getBoxMaterials('retail-street', 0)
    );
    foyerWall.position.set(0, 7.0, 8.2);
    foyerWall.castShadow = true;
    g.add(foyerWall);

    // 门厅暗槽洗柱暖光灯带
    const soffitBar = new THREE.Mesh(
      new THREE.BoxGeometry(14.8, 0.14, 0.35),
      new THREE.MeshBasicMaterial({ color: '#f6d28b' })
    );
    soffitBar.position.set(0, 13.45, 9.7);
    g.add(soffitBar);

    const marquee = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.48, 3.2), this.blackSteel);
    marquee.position.set(0, 5.2, 10.6);
    marquee.castShadow = true;
    g.add(marquee);

    const marqueeTrim = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.12, 3.3), this.brushedGold);
    marqueeTrim.position.set(0, 5.45, 10.6);
    g.add(marqueeTrim);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.5),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '音乐厅 CONCERT HALL',
          'N109 PHILHARMONIC HOUSE',
          '#f6d28b',
          '#090b10'
        )
      })
    );
    sign.position.set(0, 5.85, 12.22);
    g.add(sign);

    // 额枋内凹铜框玫瑰圆窗浮雕
    const roseRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.14, 8, 24), this.brushedGold);
    roseRing.position.set(0, 15.8, 11.0);
    g.add(roseRing);
    const roseGlass = new THREE.Mesh(
      new THREE.CircleGeometry(1.06, 24),
      new THREE.MeshBasicMaterial({ color: '#b47a32' })
    );
    roseGlass.position.set(0, 15.8, 10.94);
    g.add(roseGlass);

    // 3. 主观演厅殿堂 (Auditorium Nave)：黑金正交照片幕墙 + 真 3D 突柱扶壁阵列
    const naveCurtain = this.photoMats.getExtrudeMaterials('solon-gold', 1);
    const mainHall = new THREE.Mesh(createOctagonalExtrusion(20.6, 15.6, 13.6), naveCurtain);
    mainHall.position.set(0, 1.6, 0.4);
    mainHall.castShadow = true;
    mainHall.receiveShadow = true;
    g.add(mainHall);

    for (let b = -2; b <= 2; b++) {
      const bz = 0.4 + b * 3.1;
      for (const sx of [-10.4, 10.4]) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.95, 14.0, 0.85), carvedStoneMat);
        buttress.position.set(sx, 8.6, bz);
        buttress.castShadow = true;
        g.add(buttress);
      }
    }

    const hallCornice = new THREE.Mesh(
      createOctagonalExtrusion(21.4, 16.4, 0.75),
      this.darkObsidianStone
    );
    hallCornice.position.set(0, 15.1, 0.4);
    g.add(hallCornice);

    // 对称东西侧配楼厢房（暗曜石立面 + 屋檐线脚）
    const wingMats = this.photoMats.getExtrudeMaterials('glass-dark', 0);
    for (const wx of [-12.6, 12.6]) {
      const wing = new THREE.Mesh(createOctagonalExtrusion(4.8, 13.0, 9.4), wingMats);
      wing.position.set(wx, 1.6, 0.2);
      wing.castShadow = true;
      wing.receiveShadow = true;
      g.add(wing);

      const wingCap = new THREE.Mesh(
        createOctagonalExtrusion(5.2, 13.4, 0.55),
        this.darkObsidianStone
      );
      wingCap.position.set(wx, 11.0, 0.2);
      g.add(wingCap);
    }

    // 4. 暗铅锌折檐铜肋屋顶（Stepped Mansard / Ribbed Vault Roof）
    const lowerRoof = new THREE.Mesh(createOctagonalExtrusion(18.2, 13.8, 2.2), roofZincMat);
    lowerRoof.position.set(0, 15.85, 0.4);
    lowerRoof.castShadow = true;
    g.add(lowerRoof);

    const upperVault = new THREE.Mesh(createOctagonalExtrusion(14.2, 11.0, 1.9), roofZincMat);
    upperVault.position.set(0, 18.05, 0.4);
    upperVault.castShadow = true;
    g.add(upperVault);

    for (let r = -3; r <= 3; r++) {
      const rz = 0.4 + r * 1.75;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.32, 0.24), this.brushedGold);
      rib.position.set(0, 19.98, rz);
      g.add(rib);
    }

    // 屋脊低矮暖光采光天窗带
    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.7, 1.8),
      new THREE.MeshStandardMaterial({
        color: '#b47a32',
        emissive: '#92400e',
        emissiveIntensity: 0.55,
        roughness: 0.25
      })
    );
    skylight.position.set(0, 20.25, 0.4);
    g.add(skylight);

    // 5. 后置稳重舞台吊装塔楼 (Monumental Fly-Tower)
    const flyTower = new THREE.Mesh(
      createOctagonalExtrusion(13.8, 7.6, 21.0),
      this.photoMats.getExtrudeMaterials('glass-dark', 1)
    );
    flyTower.position.set(0, 1.6, -5.8);
    flyTower.castShadow = true;
    flyTower.receiveShadow = true;
    g.add(flyTower);

    for (const ly of [17.5, 19.6]) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(14.1, 0.45, 7.9), carvedStoneMat);
      louver.position.set(0, ly, -5.8);
      g.add(louver);
    }
    const flyCap = new THREE.Mesh(
      createOctagonalExtrusion(14.3, 8.1, 0.85),
      this.darkObsidianStone
    );
    flyCap.position.set(0, 22.6, -5.8);
    g.add(flyCap);

    // 6. 门前人行斑马线与黄色盲道引导带
    const concZebraMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.56 });
    for (let cx = -5.4; cx <= 5.4; cx += 1.2) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 2.4), concZebraMat);
      stripe.position.set(cx, 0.16, 17.6);
      g.add(stripe);
    }
    const concTactile = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 0.04, 0.34),
      new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.72 })
    );
    concTactile.position.set(0, 0.16, 15.7);
    g.add(concTactile);

    // 7. 克制的正面柱廊暖金建筑洗墙光
    const pt = new THREE.PointLight('#f5c97b', 18, 38, 1.6);
    pt.position.set(0, 8.5, 12.2);
    g.add(pt);
  }

  /**
   * 9. 极乐酒吧/赌场 (Elysium, map 1095, 695)：
   *    Wiki 细节：每晚 10 PM 营业，Aislinn 经营，昏黄暖光、酒桶雨棚装饰与街头涂鸦墙面
   */
  private buildElysiumClub(): void {
    const g = this.placeAtMap(1095, 695);
    const clubCurtain = this.getCurtainMat(405, 'obsidian-gold');
    const clubTurretMats = this.photoMats.getCylinderMaterials('solon-gold', 405);
    const woodBarrelMat = new THREE.MeshStandardMaterial({ color: '#5c3419', roughness: 0.72 });

    const mainClub = new THREE.Mesh(createOctagonalExtrusion(15.5, 13.5, 19.5), clubCurtain);
    mainClub.castShadow = true;
    mainClub.receiveShadow = true;
    g.add(mainClub);

    const cornerTurret = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 2.9, 22.5, 20),
      clubTurretMats
    );
    cornerTurret.position.set(-6.8, 11.25, 5.8);
    g.add(cornerTurret);

    const cupola = new THREE.Mesh(
      new THREE.SphereGeometry(3.0, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      this.brushedGold
    );
    cupola.position.set(-6.8, 22.5, 5.8);
    g.add(cupola);

    // 入口昏黄雨棚与成排橡木酒桶装饰 (Wiki: wine barrel motifs!)
    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.35, 2.6), this.blackSteel);
    awning.position.set(1.2, 4.2, 7.6);
    g.add(awning);

    for (const bx of [-2.0, 0.2, 2.4, 4.6]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 1.1, 12), woodBarrelMat);
      barrel.rotation.z = Math.PI * 0.5;
      barrel.position.set(bx, 4.75, 8.2);
      g.add(barrel);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.8),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '极乐 ELYSIUM',
          'BAR & CASINO // OPENS 10 PM',
          '#f59e0b',
          '#140905'
        )
      })
    );
    sign.position.set(1.2, 6.8, 7.0);
    g.add(sign);

    const pt = new THREE.PointLight('#f59e0b', 24, 40, 1.4);
    pt.position.set(0, 7, 10);
    g.add(pt);
  }

  /**
   * 10. 东南格斗场 (Fighting Arena, map 1320, 745)：
   *     独立于卡戎竞技场的封闭式椭圆形地下格斗场馆
   */
  private buildSoutheastFightingArena(): void {
    const g = this.placeAtMap(1320, 745);
    g.rotation.y = -0.2;

    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 14.2, 10.5, 24),
      this.darkObsidianStone
    );
    shell.scale.set(1.32, 1, 0.88);
    shell.position.y = 5.25;
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    const roofDome = new THREE.Mesh(
      new THREE.SphereGeometry(11.6, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
      this.blackSteel
    );
    roofDome.scale.set(1.32, 0.7, 0.88);
    roofDome.position.y = 10.4;
    g.add(roofDome);

    for (const ry of [4.2, 8.8]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(12.8, 0.12, 8, 40),
        new THREE.MeshBasicMaterial({ color: '#ef4444' })
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.scale.set(1.32, 0.88, 1);
      ring.position.y = ry;
      g.add(ring);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.6, 1.6),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '格斗场 FIGHTING ARENA',
          'UNDERGROUND RING',
          '#f43f5e',
          '#0c080c'
        )
      })
    );
    sign.position.set(0, 6.5, 13.0);
    g.add(sign);
  }

  /**
   * 11. 西区码头 (West District Docks, map 270, 800)：
   *     紧邻西港四座栈桥：三台深蓝钢铁岸桥龙门吊 + 动态靠泊货轮与抓箱小车 + 浓雾双远光重卡 (IMG_9259)
   */
  private buildWestDistrictDocks(): void {
    const dock = this.placeAtMap(255, 800);

    const craneSteel = new THREE.MeshStandardMaterial({
      color: '#162133',
      metalness: 0.78,
      roughness: 0.32
    });

    // 三台面向西港水域 (-X 方向) 伸出吊臂的大型岸桥龙门吊
    for (const cz of [-15, 0, 15]) {
      const crane = new THREE.Group();
      crane.position.set(-4, 0, cz);
      crane.rotation.y = -Math.PI * 0.5; // 使吊臂朝 -X (西港海面) 伸出！

      for (const lx of [-4.2, 4.2]) {
        for (const lz of [-3.2, 3.2]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 30, 0.9), craneSteel);
          leg.position.set(lx, 15, lz);
          leg.castShadow = true;
          crane.add(leg);
        }
      }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.5, 42), craneSteel);
      boom.position.set(0, 29.8, 9);
      crane.add(boom);

      const mast = new THREE.Mesh(new THREE.BoxGeometry(6.8, 8.5, 1.0), craneSteel);
      mast.position.set(0, 34.2, -2);
      crane.add(mast);

      const lightStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.2, 28),
        new THREE.MeshBasicMaterial({ color: '#7dd3fc' })
      );
      lightStrip.position.set(0, 28.9, 9);
      crane.add(lightStrip);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#ef4444' })
      );
      beacon.position.set(0, 31.2, 29);
      crane.add(beacon);

      dock.add(crane);
    }

    // 集装箱堆场
    const contRed = this.textures.getCorrugatedMetal('#4a1c1c', 2, 1);
    const contBlue = this.textures.getCorrugatedMetal('#172d4a', 2, 1);
    const rMat = new THREE.MeshStandardMaterial({
      map: contRed.map,
      normalMap: contRed.normalMap,
      roughness: 0.48
    });
    const bMat = new THREE.MeshStandardMaterial({
      map: contBlue.map,
      normalMap: contBlue.normalMap,
      roughness: 0.48
    });

    for (let row = 0; row < 4; row++) {
      for (let tier = 0; tier < 3; tier++) {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(7.8, 2.7, 3.0),
          (row + tier) % 2 === 0 ? bMat : rMat
        );
        box.position.set(10, 1.35 + tier * 2.75, -14 + row * 4.2);
        box.castShadow = true;
        dock.add(box);
      }
    }

    // 还原 IMG_9259 浓雾双远光重型半挂卡车
    const truck = new THREE.Group();
    truck.position.set(12, 0, 12);
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 3.3, 3.0),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.3 })
    );
    cab.position.set(0, 1.8, -4.2);
    truck.add(cab);
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.5, 9.6), bMat);
    trailer.position.set(0, 2.1, 2.5);
    truck.add(trailer);

    for (const hx of [-0.9, 0.9]) {
      const cone = createSoftLightCone('#e0f2fe', 0.22, 3.0, 17, 0.24);
      cone.rotation.x = -Math.PI * 0.5;
      cone.position.set(hx, 1.0, -14);
      truck.add(cone);
    }
    dock.add(truck);

    // 停靠在西港栈桥外侧 (x = -28) 的集装箱远洋货轮
    const ship = new THREE.Group();
    ship.position.set(-28, -0.9, 0);
    ship.rotation.y = Math.PI * 0.5;

    const lowerHull = new THREE.Mesh(
      new THREE.BoxGeometry(32, 2.0, 9.8),
      new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.5 })
    );
    lowerHull.position.y = 0.4;
    ship.add(lowerHull);

    const upperHull = new THREE.Mesh(
      new THREE.BoxGeometry(34, 2.8, 10.6),
      new THREE.MeshStandardMaterial({ color: '#16283d', roughness: 0.42, metalness: 0.38 })
    );
    upperHull.position.y = 2.4;
    upperHull.castShadow = true;
    ship.add(upperHull);

    const bridgeHouse = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 6.8, 8.6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 })
    );
    bridgeHouse.position.set(-12.5, 6.8, 0);
    ship.add(bridgeHouse);

    const bridgeWin = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 1.2, 7.2),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    bridgeWin.position.set(-9.4, 8.6, 0);
    ship.add(bridgeWin);

    const deckCols = ['#991b1b', '#1e40af', '#b45309', '#115e59'];
    for (let c = 0; c < 5; c++) {
      for (let r = -1; r <= 1; r++) {
        const cBox = new THREE.Mesh(
          new THREE.BoxGeometry(3.3, 2.1, 2.5),
          new THREE.MeshStandardMaterial({
            color: deckCols[(c + r + 3) % deckCols.length],
            roughness: 0.52
          })
        );
        cBox.position.set(-3.5 + c * 3.7, 4.8, r * 2.9);
        ship.add(cBox);
      }
    }
    dock.add(ship);
    this.cargoShipGroup = ship;

    // 中央岸吊动态抓箱小车（沿 X 轴在货轮 x=-28 与岸上 x=+4 之间循环吊装）
    const trolley = new THREE.Group();
    trolley.position.set(-22, 28.4, 0);
    trolley.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 1.1, 2.8),
        new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.45 })
      )
    );
    const spreader = new THREE.Group();
    spreader.position.set(0, -12, 0);
    spreader.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.4, 3.4),
        new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 })
      )
    );
    const lifted = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 3.3), rMat);
    lifted.position.y = -1.3;
    spreader.add(lifted);
    trolley.add(spreader);
    dock.add(trolley);

    this.craneTrolley = trolley;
    this.craneSpreader = spreader;
    this.liftedContainer = lifted;

    const pt = new THREE.PointLight('#38bdf8', 26, 60, 1.4);
    pt.position.set(-6, 24, 0);
    dock.add(pt);
  }

  /**
   * 12. 卡戎西区 (Charon West, map 455, 735)：
   *     1:1 复刻 wiki_Charon_0.jpg 的屋顶巨型红边【CHARON】立体钢架大字 + IMG_9252.JPG 的 OOOO 四圆环集装箱黑市暗巷！
   */
  private buildCharonWestWithGiantSign(): void {
    const g = this.placeAtMap(455, 735);
    const charonCurtain = this.getCurtainMat(521, 'charon-grit');
    const darkCont = this.textures.getCorrugatedMetal('#141b26', 4, 2);
    const contMat = new THREE.MeshStandardMaterial({
      map: darkCont.map,
      normalMap: darkCont.normalMap,
      metalness: 0.65,
      roughness: 0.45
    });

    // 承载巨型 CHARON 字牌的黑市仓储主楼
    const mainHall = new THREE.Mesh(createOctagonalExtrusion(21, 14, 15.5), charonCurtain);
    mainHall.position.set(0, 0, -2.5);
    mainHall.castShadow = true;
    mainHall.receiveShadow = true;
    g.add(mainHall);

    // 楼顶 3D 立体钢构【C H A R O N】红边巨型字牌！(wiki_Charon_0.jpg)
    const redGlowMat = new THREE.MeshBasicMaterial({ color: '#ff2442' });
    const giantSign = create3DCharonBlockSign(this.blackSteel, redGlowMat);
    giantSign.position.set(0, 15.6, -1.2);
    g.add(giantSign);

    // 前侧错层集装箱暗巷 + OOOO 四圆环门头灯 + 黄色盲道人行道 (IMG_9252.JPG)
    const tactileMaps = this.textures.getSidewalkWithTactile(2, 4);
    const alleyPaving = new THREE.Mesh(
      new THREE.BoxGeometry(18, 0.16, 8.5),
      new THREE.MeshStandardMaterial({
        map: tactileMaps.map,
        normalMap: tactileMaps.normalMap,
        roughnessMap: tactileMaps.roughnessMap,
        roughness: 0.45
      })
    );
    alleyPaving.position.set(0, 0.1, 8.8);
    alleyPaving.receiveShadow = true;
    g.add(alleyPaving);

    for (const [bx, by, bz] of [
      [-5.8, 2.2, 6.2],
      [5.8, 2.2, 6.2],
      [-5.4, 6.4, 5.8],
      [5.5, 6.4, 6.0]
    ]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 5.2), contMat);
      box.position.set(bx, by, bz);
      box.castShadow = true;
      g.add(box);
    }

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.4, 3.2), contMat);
    canopy.position.set(0, 4.6, 8.2);
    g.add(canopy);

    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.76, 0.1, 10, 24),
        i === 0
          ? new THREE.MeshBasicMaterial({ color: '#fef08a' })
          : new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.85, roughness: 0.25 })
      );
      ring.position.set(-3.4 + i * 2.2, 5.65, 9.75);
      g.add(ring);
    }

    const ptRed = new THREE.PointLight('#ff2e54', 14, 38, 1.8);
    ptRed.position.set(0, 19.5, 2);
    const ptAlley = new THREE.PointLight('#fde68a', 10, 24, 1.8);
    ptAlley.position.set(-2, 5.5, 10.5);
    g.add(ptRed, ptAlley);
  }

  /**
   * 13. 卡戎东区 (Charon East, map 725, 745)：
   *     紧贴卡戎运河跨河桥西口的双塔空中连廊交易门户
   */
  private buildCharonEastGateway(): void {
    const g = this.placeAtMap(725, 745);
    const eastMat = this.getCurtainMat(533, 'charon-grit');

    for (const sx of [-6.8, 6.8]) {
      const tower = new THREE.Mesh(createOctagonalExtrusion(8.8, 9.5, 18.5), eastMat);
      tower.position.set(sx, 0, 0);
      tower.castShadow = true;
      g.add(tower);
    }

    const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.4, 5.2), this.blackSteel);
    skyBridge.position.set(0, 11.5, 0);
    g.add(skyBridge);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 1.85),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '卡戎东区 CHARON EAST',
          'CANAL GATEWAY // INTEL BAZAAR',
          '#06b6d4',
          '#061018'
        )
      })
    );
    sign.position.set(0, 11.5, 2.7);
    g.add(sign);

    const pt = new THREE.PointLight('#06b6d4', 22, 40, 1.5);
    pt.position.set(0, 10, 6);
    g.add(pt);
  }

  /**
   * 14. 卡戎竞技场 (Charon Arena, map 560, 875)：
   *     严格复刻 wiki_Zoion_Hunt_0.jpg：16 肋椭圆形粗野主义看台 + 双层猩红 LED 灯环 + 倒锥形悬浮全息投影巨幕！
   */
  private buildCharonArenaColosseum(): void {
    const g = this.placeAtMap(560, 875);
    g.rotation.y = 0.15;

    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(18.5, 14.5, 13.5, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: '#111320',
        roughness: 0.48,
        metalness: 0.45,
        side: THREE.DoubleSide
      })
    );
    bowl.scale.set(1.32, 1, 0.88);
    bowl.position.y = 6.75;
    bowl.castShadow = true;
    g.add(bowl);

    for (let r = 0; r < 16; r++) {
      const a = (r / 16) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.85, 14.5, 1.9), this.darkObsidianStone);
      rib.position.set(Math.cos(a) * 17.5 * 1.32, 7.2, Math.sin(a) * 17.5 * 0.88);
      rib.rotation.y = -a + Math.PI * 0.5;
      rib.rotation.x = -0.2;
      g.add(rib);
    }

    // Wiki 实景图双环猩红 LED 竞技灯带
    for (const ry of [6.2, 10.4, 13.4]) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(17.8, 0.16, 8, 48),
        new THREE.MeshBasicMaterial({ color: '#ff2442' })
      );
      band.rotation.x = Math.PI * 0.5;
      band.scale.set(1.32, 0.88, 1);
      band.position.y = ry;
      g.add(band);
    }

    // 悬浮倒锥形全息投影巨幕 (Inverted-cone Holographic Screen)
    const holoCone = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 7.2, 9.2, 32, 1, true),
      new THREE.MeshBasicMaterial({
        map: this.textures.createHologramBillboardTexture(1),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    holoCone.position.y = 19.2;
    g.add(holoCone);
    this.spinners.push({ obj: holoCone, ry: 0.24 });

    for (let b = 0; b < 4; b++) {
      const a = (b * Math.PI) / 2 + 0.4;
      const beam = createSoftLightCone(b % 2 === 0 ? '#a855f7' : '#38bdf8', 0.35, 3.2, 28, 0.14);
      beam.position.set(Math.cos(a) * 10, 15, Math.sin(a) * 8);
      g.add(beam);
    }

    const pt = new THREE.PointLight('#e879f9', 26, 52, 1.4);
    pt.position.set(0, 18, 0);
    g.add(pt);
  }

  /**
   * 15. 午夜·极速老爷车行 (Midnight - Velocity Vintage Cars, map 725, 900)：
   *     紧邻卡戎竞技场！严格还原 Wiki：入口布满弹孔的沙漠公路主题彩绘背景墙 + 两盏复古暖光街灯 + 古董跑车展厅！
   */
  private buildMidnightVintageCars(): void {
    const g = this.placeAtMap(725, 900);

    // 弧形黑钢工业展厅主体 + 通透落地玻璃橱窗
    const garage = new THREE.Mesh(createOctagonalExtrusion(18.5, 13.5, 9.2), this.darkObsidianStone);
    garage.position.set(0, 0, -2.2);
    garage.castShadow = true;
    garage.receiveShadow = true;
    g.add(garage);

    const barrelRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 6.8, 18.2, 20, 1, false, 0, Math.PI),
      this.blackSteel
    );
    barrelRoof.rotation.z = Math.PI * 0.5;
    barrelRoof.position.set(0, 9.2, -2.2);
    g.add(barrelRoof);

    const showroomGlass = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 5.2, 0.2),
      new THREE.MeshPhysicalMaterial({
        color: '#cbd5e1',
        emissive: '#7e22ce',
        emissiveIntensity: 0.12,
        roughness: 0.06,
        transparent: true,
        opacity: 0.24
      })
    );
    showroomGlass.position.set(0, 2.8, 4.55);
    g.add(showroomGlass);

    const interiorSpot = new THREE.PointLight('#fde68a', 18, 18, 1.4);
    interiorSpot.position.set(0, 4.8, 1.2);
    g.add(interiorSpot);

    // 展厅内清晰可见的两台传奇老爷车：Sylvernos (银黑双拼) 与 Phantom Zero (午夜紫黑)
    const sylvernos = buildVintageCarModel('#cbd5e1', '#f8fafc');
    sylvernos.position.set(-3.8, 0.1, 1.2);
    sylvernos.rotation.y = 0.42;
    g.add(sylvernos);

    const phantomZero = buildVintageCarModel('#3b0764', '#e9d5ff');
    phantomZero.position.set(3.8, 0.1, 1.2);
    phantomZero.rotation.y = -0.38;
    g.add(phantomZero);

    // Wiki 核心考据细节 1：入口处布满弹孔的沙漠公路主题彩绘背景墙！
    const muralWall = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 4.8, 0.42),
      new THREE.MeshStandardMaterial({
        map: this.textures.createDesertHighwayMuralTexture(),
        roughness: 0.55
      })
    );
    muralWall.position.set(0, 2.4, 8.2);
    muralWall.castShadow = true;
    g.add(muralWall);

    // Wiki 核心考据细节 2：入口两侧成对的复古暖黄铁艺街灯！
    for (const lx of [-5.8, 5.8]) {
      const lampPost = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.14, 4.6, 8),
        this.brushedGold
      );
      lampPost.position.set(lx, 2.3, 8.4);
      g.add(lampPost);

      const lantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#fef08a' })
      );
      lantern.position.set(lx, 4.75, 8.4);
      g.add(lantern);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 1.85),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '午夜·极速老爷车行',
          'MIDNIGHT - VELOCITY VINTAGE CARS',
          '#a855f7',
          '#0d0716'
        )
      })
    );
    sign.position.set(0, 7.2, 4.8);
    g.add(sign);

    const pt = new THREE.PointLight('#c084fc', 24, 40, 1.4);
    pt.position.set(0, 7, 7);
    g.add(pt);
  }

  /**
   * 16. 废弃工厂 ("Abandoned Factory", map 385, 1005)：
   *     多跨锯齿屋顶废弃厂房、双化工储罐、红蓝旧集装箱与货运铁轨尽头止挡器 (IMG_9258)
   */
  private buildAbandonedFactoryTerminus(): void {
    const g = this.placeAtMap(385, 1005);
    const rustCont = this.textures.getCorrugatedMetal('#232b38', 4, 2);
    const shedMat = new THREE.MeshStandardMaterial({
      map: rustCont.map,
      normalMap: rustCont.normalMap,
      roughness: 0.62,
      metalness: 0.55
    });

    // 双跨锯齿采光顶厂房 (对应地图 78x44 -> 23.4m x 13.2m)
    const shedBody = new THREE.Mesh(new THREE.BoxGeometry(23.5, 10.5, 13.5), shedMat);
    shedBody.position.y = 5.25;
    shedBody.castShadow = true;
    shedBody.receiveShadow = true;
    g.add(shedBody);

    for (let s = -1; s <= 1; s++) {
      const saw = new THREE.Mesh(
        new THREE.CylinderGeometry(2.8, 2.8, 23.4, 3),
        this.blackSteel
      );
      saw.rotation.z = Math.PI * 0.5;
      saw.position.set(0, 11.6, s * 4.2);
      g.add(saw);
    }

    // 侧翼双圆柱锈蚀储罐
    for (const tx of [-15.5, -15.5]) {
      for (const tz of [-3.6, 3.6]) {
        const tank = new THREE.Mesh(
          new THREE.CylinderGeometry(2.8, 2.8, 12.5, 18),
          this.darkObsidianStone
        );
        tank.position.set(tx, 6.25, tz);
        tank.castShadow = true;
        g.add(tank);
      }
    }

    // 室外龙门吊架与冷白丁达尔探照光锥
    const gantry = new THREE.Mesh(new THREE.BoxGeometry(20, 1.0, 1.0), this.blackSteel);
    gantry.position.set(2, 12.5, 11.5);
    g.add(gantry);
    for (const lx of [-7.5, 11.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 12.5, 0.9), this.blackSteel);
      leg.position.set(lx, 6.25, 11.5);
      g.add(leg);
    }

    const cone = createSoftLightCone('#bae6fd', 0.4, 4.2, 13, 0.2);
    cone.position.set(2, 6.2, 11.5);
    g.add(cone);

    const pt = new THREE.PointLight('#7dd3fc', 20, 42, 1.5);
    pt.position.set(2, 12, 11.5);
    g.add(pt);
  }

  /**
   * 17. 盖亚研究中心 (Gaia Research Center, map 655, 1045)：
   *     1:1 对应 n109_city_map.html lines 860-868 的对称【H 型双翼科研主楼 + 中央高空连廊】+ 院落猩红生化培养舱！
   */
  private buildGaiaResearchHShape(): void {
    const g = this.placeAtMap(655, 1045);
    const gaiaCurtain = this.getCurtainMat(707, 'obsidian-cyan');

    // 东西对称双翼科研主楼 (H 形的左右竖画)
    for (const wx of [-8.2, 8.2]) {
      const wing = new THREE.Mesh(createOctagonalExtrusion(8.2, 16.5, 19.5), gaiaCurtain);
      wing.position.set(wx, 0, 0);
      wing.castShadow = true;
      wing.receiveShadow = true;
      g.add(wing);

      const cyanRim = new THREE.Mesh(
        createOctagonalExtrusion(8.5, 16.8, 0.28),
        new THREE.MeshBasicMaterial({ color: '#22d3ee' })
      );
      cyanRim.position.set(wx, 19.3, 0);
      g.add(cyanRim);
    }

    // 中央双层悬空玻璃科研连廊 (H 形的横画)
    const skyBridge = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 5.2, 6.2),
      new THREE.MeshPhysicalMaterial({
        color: '#0e7490',
        emissive: '#0891b2',
        emissiveIntensity: 0.55,
        roughness: 0.12,
        clearcoat: 1.0
      })
    );
    skyBridge.position.set(0, 11.2, 0);
    skyBridge.castShadow = true;
    g.add(skyBridge);

    // 围合前院内封存的发光猩红生化培养舱阵列
    for (const px of [-2.6, 0, 2.6]) {
      const bioPod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 4.2, 16),
        new THREE.MeshPhysicalMaterial({
          color: '#7f1d1d',
          emissive: '#ef4444',
          emissiveIntensity: 1.35,
          roughness: 0.12,
          clearcoat: 1.0
        })
      );
      bioPod.position.set(px, 2.1, 5.8);
      g.add(bioPod);
    }

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.8, 1.7),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          '盖亚研究中心 GAIA LAB',
          'RESTRICTED BIO-PROTOCORE CAMPUS',
          '#22d3ee',
          '#051017'
        )
      })
    );
    sign.position.set(0, 14.5, 3.25);
    g.add(sign);

    const pt = new THREE.PointLight('#ef4444', 22, 36, 1.5);
    pt.position.set(0, 6, 7);
    g.add(pt);
  }

  /**
   * 18. 东南临空高速 86/99 乌鸦全息警告关卡 (复刻 IMG_9250.JPG 前景经典全息路障牌)
   */
  private buildLinkonBorderGate(): void {
    // 置于东南临空高速近景 (world 192, 13.5, 142)，使 blood-moon-vista (226, 24, 168) 直视前方 86/99 全息牌、斜拉桥与血月摩天群！
    const g = new THREE.Group();
    g.position.set(194, 12.6, 144);
    g.rotation.y = 0.86;

    const holoMat = new THREE.MeshBasicMaterial({
      map: this.textures.createWarningBarrierTexture(),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 9.6), holoMat);
    screen.position.set(0, 5.8, 0);
    g.add(screen);

    for (const sx of [-5.8, 5.8]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.5, 1.1), this.darkObsidianStone);
      col.position.set(sx, 3.75, -1.2);
      g.add(col);
    }
    this.landmarksGroup.add(g);
  }

  // ==================== 六组 Wiki 精雕室内微缩剖面沙盘 ====================

  private createDioramaPlinth(
    stage: THREE.Group,
    w: number,
    d: number,
    floorMat: THREE.Material
  ): void {
    const baseSlab = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.8, 0.9, d + 0.8),
      new THREE.MeshStandardMaterial({ color: '#090b12', roughness: 0.4 })
    );
    baseSlab.position.y = -0.46;
    stage.add(baseSlab);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    stage.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#111420', roughness: 0.55 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, 4.8, 0.35), wallMat);
    backWall.position.set(0, 2.4, -d * 0.5);
    stage.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, d), wallMat);
    leftWall.position.set(-w * 0.5, 2.4, 0);
    stage.add(leftWall);
  }

  /**
   * 剖面 1：索隆酒店黑金芯核拍卖大厅 (严格还原 wiki_Solon_Hotel_0.jpg & 1.jpg)
   */
  private buildCutawaySolonHall(): void {
    const stage = this.cutawayStages['solon-interior'];
    const marble = this.textures.getPolishedMarble(true, 4, 4);
    this.createDioramaPlinth(
      stage,
      12,
      12,
      new THREE.MeshStandardMaterial({ map: marble.map, roughness: 0.16, metalness: 0.3 })
    );

    // 红丝绒地毯与两侧古典金边柱列
    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.05, 10.5),
      new THREE.MeshStandardMaterial({ color: '#881337', roughness: 0.82 })
    );
    carpet.position.set(0, 0.03, 0.2);
    stage.add(carpet);

    for (const cz of [-3.6, 0, 3.6]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.32, 4.6, 14),
        this.brushedGold
      );
      col.position.set(-5.3, 2.3, cz);
      stage.add(col);
    }

    // 三座发光圆柱形芯核展示玻璃罩（紫、冰蓝、琥珀金芯核晶体悬浮其中！）
    const coreColors = ['#a855f7', '#38bdf8', '#fbbf24'];
    coreColors.forEach((hex, idx) => {
      const px = -2.8 + idx * 2.8;
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.65, 1.15, 18),
        this.darkObsidianStone
      );
      ped.position.set(px, 0.58, -1.8);
      stage.add(ped);

      const glassBell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 1.1, 18),
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.05,
          transparent: true,
          opacity: 0.35
        })
      );
      glassBell.position.set(px, 1.7, -1.8);
      stage.add(glassBell);

      const protocore = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: hex })
      );
      protocore.position.set(px, 1.72, -1.8);
      stage.add(protocore);
      this.spinners.push({ obj: protocore, ry: 1.1 + idx * 0.3 });
    });

    // "Myriad of Nights" 黄金画架迎宾牌
    const easel = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.3),
      new THREE.MeshBasicMaterial({
        map: this.textures.createNeonSignTexture(
          'MYRIAD OF NIGHTS',
          'SOLON PROTOCORE GALA',
          '#fbbf24',
          '#120d05'
        )
      })
    );
    easel.position.set(3.4, 1.4, 2.6);
    easel.rotation.y = -0.4;
    stage.add(easel);

    const pt = new THREE.PointLight('#fde68a', 24, 22, 1.4);
    pt.position.set(0, 4.1, 0.5);
    stage.add(pt);
  }

  /**
   * 剖面 2：暗点基地 · 秦彻私邸卧室与军火展示墙
   */
  private buildCutawayOnychinusRoom(): void {
    const stage = this.cutawayStages['onychinus-interior'];
    const marble = this.textures.getPolishedMarble(true, 3, 3);
    this.createDioramaPlinth(
      stage,
      12,
      12,
      new THREE.MeshStandardMaterial({ map: marble.map, roughness: 0.18, metalness: 0.25 })
    );

    const tufted = this.textures.getTuftedLeather('#14151c', 4, 2);
    const leatherMat = new THREE.MeshStandardMaterial({
      map: tufted.map,
      normalMap: tufted.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.45
    });

    const win = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 3.6),
      new THREE.MeshBasicMaterial({ map: this.textures.createNightSkylineWindowTexture() })
    );
    win.position.set(1.2, 2.3, -5.78);
    stage.add(win);

    for (const cx of [-2.5, 4.9]) {
      const curt = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 4.2, 0.3),
        new THREE.MeshStandardMaterial({ color: '#4c0519', roughness: 0.75 })
      );
      curt.position.set(cx, 2.2, -5.65);
      stage.add(curt);
    }

    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.55, 2.8), leatherMat);
    bed.position.set(2.2, 0.45, -3.2);
    stage.add(bed);
    for (const bx of [0.55, 3.85]) {
      for (const bz of [-4.55, -1.85]) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8),
          this.brushedGold
        );
        post.position.set(bx, 1.48, bz);
        stage.add(post);
      }
    }

    for (const gy of [1.5, 2.9]) {
      const gunCase = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 1.05, 3.2),
        new THREE.MeshStandardMaterial({ color: '#3f3f46', metalness: 0.85, roughness: 0.25 })
      );
      gunCase.position.set(-5.72, gy, 1.8);
      stage.add(gunCase);
    }

    const sofa = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.75, 1.1), leatherMat);
    sofa.position.set(-1.5, 0.38, 2.4);
    stage.add(sofa);

    const pt1 = new THREE.PointLight('#fde68a', 20, 20, 1.4);
    pt1.position.set(1.5, 3.8, 1.5);
    const pt2 = new THREE.PointLight('#fb7185', 14, 18, 1.5);
    pt2.position.set(-3, 3.2, -2);
    stage.add(pt1, pt2);
  }

  /**
   * 剖面 3：老大客厅 ("Boss's Parlor" - 1:1 复刻 wiki__Boss_s_Parlor__1.jpg！)
   *         黑白条纹大理石地板 + 三级抬高台阶平台 + 猩红拉扣王座椅 + 酒瓶双杯小圆桌 + 带环行星装饰灯！
   */
  private buildCutawayBosssParlor(): void {
    const stage = this.cutawayStages['parlor-interior'];
    this.createDioramaPlinth(
      stage,
      12,
      12,
      new THREE.MeshStandardMaterial({
        map: this.textures.createStripedMarbleTexture(4, 4),
        roughness: 0.18,
        metalness: 0.24
      })
    );

    // 三级台阶抬高的王座地台 (3-step elevated platform)
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(6.8 - s * 0.9, 0.22, 4.6 - s * 0.6),
        new THREE.MeshStandardMaterial({ color: '#141722', roughness: 0.28, metalness: 0.3 })
      );
      step.position.set(0.4, 0.11 + s * 0.22, -2.6);
      stage.add(step);
    }

    // 秦彻的猩红拉扣高背王座扶手椅 (Crimson tufted throne chair)
    const crimsonTuft = this.textures.getTuftedLeather('#7f1d1d', 3, 2);
    const throneMat = new THREE.MeshStandardMaterial({
      map: crimsonTuft.map,
      normalMap: crimsonTuft.normalMap,
      roughness: 0.38
    });
    const throne = new THREE.Group();
    throne.position.set(0.4, 0.66, -2.7);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.45, 1.35), throneMat);
    seat.position.y = 0.35;
    throne.add(seat);
    const highBack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.85, 0.32), throneMat);
    highBack.position.set(0, 1.28, -0.55);
    throne.add(highBack);
    for (const ax of [-0.78, 0.78]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 1.3), throneMat);
      arm.position.set(ax, 0.68, 0);
      throne.add(arm);
    }
    stage.add(throne);

    // 旁侧小圆桌 + 红酒瓶与双高脚杯 (Side table with bottle & two glasses)
    const sideTable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.48, 0.75, 20),
      this.brushedGold
    );
    sideTable.position.set(2.15, 1.03, -2.4);
    stage.add(sideTable);

    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.09, 0.42, 12),
      new THREE.MeshPhysicalMaterial({ color: '#450a0a', roughness: 0.08, clearcoat: 1.0 })
    );
    bottle.position.set(2.05, 1.62, -2.45);
    stage.add(bottle);

    for (const gx of [2.25, 2.38]) {
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.035, 0.18, 10),
        new THREE.MeshPhysicalMaterial({ color: '#fecdd3', roughness: 0.05, transparent: true, opacity: 0.7 })
      );
      glass.position.set(gx, 1.5, -2.32);
      stage.add(glass);
    }

    // 后方标志性带环行星状装饰灯 (Ringed-planet decorative lamp!)
    const planetGroup = new THREE.Group();
    planetGroup.position.set(-1.6, 2.45, -3.5);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.8, 8), this.brushedGold);
    stand.position.y = -0.9;
    planetGroup.add(stand);

    const planetSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#fde68a' })
    );
    planetGroup.add(planetSphere);

    const saturnRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.045, 10, 36),
      this.brushedGold
    );
    saturnRing.rotation.x = 1.15;
    saturnRing.rotation.y = 0.35;
    planetGroup.add(saturnRing);
    this.spinners.push({ obj: saturnRing, rz: 0.45 });
    stage.add(planetGroup);

    const pt1 = new THREE.PointLight('#fb7185', 22, 20, 1.4);
    pt1.position.set(0.4, 3.8, -1.0);
    const pt2 = new THREE.PointLight('#fde68a', 16, 16, 1.5);
    pt2.position.set(-1.6, 2.6, -3.2);
    stage.add(pt1, pt2);
  }

  /**
   * 剖面 4：极乐赌场与酒吧 (绿绒扑克桌 + 轮盘赌桌 + 巴洛克油画壁炉, wiki_Elysium_1.jpg)
   */
  private buildCutawayElysiumLounge(): void {
    const stage = this.cutawayStages['elysium-interior'];
    this.createDioramaPlinth(
      stage,
      11,
      11,
      new THREE.MeshStandardMaterial({ color: '#1c100b', roughness: 0.28 })
    );

    const mantel = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.35, 0.65),
      new THREE.MeshStandardMaterial({ color: '#0d0f14', roughness: 0.2 })
    );
    mantel.position.set(0, 0.68, -5.1);
    stage.add(mantel);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 0.14), this.brushedGold);
    frame.position.set(0, 2.85, -5.32);
    stage.add(frame);

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 2.3),
      new THREE.MeshBasicMaterial({ map: this.textures.createInteriorPaintingTexture('baroque') })
    );
    art.position.set(0, 2.85, -5.24);
    stage.add(art);

    // 绿绒扑克桌 + 4 把酒红真皮转椅
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: '#5c341f', roughness: 0.3 })
    );
    rim.position.set(-1.5, 0.82, 0.6);
    stage.add(rim);
    const felt = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.18, 0.15, 32),
      new THREE.MeshStandardMaterial({ color: '#155e3c', roughness: 0.85 })
    );
    felt.position.set(-1.5, 0.83, 0.6);
    stage.add(felt);

    const redLeather = new THREE.MeshStandardMaterial({ color: '#78171e', roughness: 0.28 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      const chair = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.65, 18), redLeather);
      chair.position.set(-1.5 + Math.cos(a) * 2.0, 0.5, 0.6 + Math.sin(a) * 2.0);
      stage.add(chair);
    }

    // 旁侧轮盘赌桌 (Roulette table)
    const rouletteTable = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.82, 1.3),
      new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.78 })
    );
    rouletteTable.position.set(2.6, 0.41, 0.8);
    stage.add(rouletteTable);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.12, 24),
      this.brushedGold
    );
    wheel.position.set(2.6, 0.86, 0.4);
    stage.add(wheel);

    const warmPt = new THREE.PointLight('#fde68a', 24, 20, 1.4);
    warmPt.position.set(0, 3.9, 0.4);
    stage.add(warmPt);
  }

  /**
   * 剖面 5：奇物工坊室内 (1:1 复刻 wiki_Odd_Workshop_1.jpg：防爆墙斜向青白灯带 + Evol 共鸣检测椅 + 稳定器机架)
   */
  private buildCutawayOddWorkshop(): void {
    const stage = this.cutawayStages['workshop-interior'];
    const conc = this.textures.getIndustrialConcrete(3, 3);
    this.createDioramaPlinth(
      stage,
      12,
      11,
      new THREE.MeshStandardMaterial({ map: conc.map, roughness: 0.48 })
    );

    // 后方重工防爆墙上的标志性斜向冷青白 LED 灯带 (wiki_Odd_Workshop_1.jpg!)
    const ledSlash = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.22, 0.12),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
    );
    ledSlash.position.set(-1.2, 2.6, -5.3);
    ledSlash.rotation.z = 0.42;
    stage.add(ledSlash);

    // 高耸工业夜景窗
    const indWin = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 3.4),
      new THREE.MeshBasicMaterial({ map: this.textures.createNightSkylineWindowTexture() })
    );
    indWin.position.set(3.6, 2.5, -5.3);
    stage.add(indWin);

    // 1F 主工坊中央：评估 Evol 共鸣链接的椅状科研装置
    const chairRig = new THREE.Group();
    chairRig.position.set(0.2, 0, 0.4);
    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.08, 8, 32),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    baseRing.rotation.x = Math.PI * 0.5;
    baseRing.position.y = 0.08;
    chairRig.add(baseRing);

    const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 1.4), this.blackSteel);
    seatFrame.position.y = 0.65;
    seatFrame.rotation.x = -0.25;
    chairRig.add(seatFrame);

    const haloScanner = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 28),
      this.brushedGold
    );
    haloScanner.position.set(0, 1.65, -0.2);
    chairRig.add(haloScanner);
    this.spinners.push({ obj: haloScanner, ry: 0.8 });
    stage.add(chairRig);

    // 左侧 Philip 的 Evol 稳定器机柜阵列
    for (const sz of [-2.8, -0.8, 1.2]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.9, 1.4), this.blackSteel);
      rack.position.set(-5.1, 1.45, sz);
      stage.add(rack);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.8, 0.9),
        new THREE.MeshBasicMaterial({ color: '#38bdf8' })
      );
      led.position.set(-4.6, 1.6, sz);
      stage.add(led);
    }

    const pt = new THREE.PointLight('#bae6fd', 22, 22, 1.4);
    pt.position.set(0.5, 4.1, 0.5);
    stage.add(pt);
  }

  /**
   * 剖面 6：午夜·极速老爷车行室内 (弹孔沙漠公路墙 + 双复古街灯 + 装饰吧台 + Sylvernos & Phantom Zero 迷宫车阵)
   */
  private buildCutawayVintageCars(): void {
    const stage = this.cutawayStages['vintage-cars-interior'];
    const conc = this.textures.getIndustrialConcrete(3, 3);
    this.createDioramaPlinth(
      stage,
      12.5,
      12,
      new THREE.MeshStandardMaterial({ map: conc.map, roughness: 0.36, metalness: 0.25 })
    );

    // 后墙巨幅弹孔沙漠公路彩绘墙
    const mural = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 3.8),
      new THREE.MeshStandardMaterial({
        map: this.textures.createDesertHighwayMuralTexture(),
        roughness: 0.5
      })
    );
    mural.position.set(0.8, 2.2, -5.78);
    stage.add(mural);

    // 两盏室内复古暖光街灯
    for (const lx of [-3.6, 5.0]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.1, 3.6, 8),
        this.brushedGold
      );
      post.position.set(lx, 1.8, -4.8);
      stage.add(post);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#fef08a' })
      );
      bulb.position.set(lx, 3.7, -4.8);
      stage.add(bulb);
    }

    // 左侧复古装饰木吧台
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.15, 4.4),
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.45 })
    );
    bar.position.set(-5.2, 0.58, 1.2);
    stage.add(bar);

    // 如迷宫般错落停放的三台古董豪车 (Sylvernos, Phantom Zero, Crimson Roadster)
    const car1 = buildVintageCarModel('#e2e8f0', '#ffffff');
    car1.position.set(-1.2, 0, -1.4);
    car1.rotation.y = 0.52;
    stage.add(car1);

    const car2 = buildVintageCarModel('#3b0764', '#e9d5ff');
    car2.position.set(2.6, 0, 1.6);
    car2.rotation.y = -0.65;
    stage.add(car2);

    const car3 = buildVintageCarModel('#7f1d1d', '#fde68a');
    car3.position.set(-1.6, 0, 3.2);
    car3.rotation.y = 1.15;
    stage.add(car3);

    const pt1 = new THREE.PointLight('#fde68a', 22, 22, 1.4);
    pt1.position.set(0.5, 4.2, -1.0);
    const pt2 = new THREE.PointLight('#c084fc', 16, 18, 1.5);
    pt2.position.set(2.5, 3.2, 2.5);
    stage.add(pt1, pt2);
  }

  public update(dt: number, elapsed = 0): void {
    for (const s of this.spinners) {
      if (s.ry) s.obj.rotation.y += s.ry * dt;
      if (s.rz) s.obj.rotation.z += s.rz * dt;
    }

    // 索隆酒店外置透明观光电梯动态升降
    if (this.solonElevatorCab) {
      this.solonElevatorCab.position.y = 48 + Math.sin(elapsed * 0.42) * 36;
    }

    // 西区码头货轮随海浪微幅摇曳
    if (this.cargoShipGroup) {
      this.cargoShipGroup.position.y = -0.9 + Math.sin(elapsed * 1.05) * 0.15;
      this.cargoShipGroup.rotation.x = Math.sin(elapsed * 0.8) * 0.012;
    }

    // 龙门吊小车在西港货轮 (x=-28) 与码头堆场 (x=+4) 之间循环抓箱装卸
    if (this.craneTrolley && this.craneSpreader && this.liftedContainer) {
      const cycle = (elapsed % 16) / 16;
      if (cycle < 0.2) {
        const k = cycle / 0.2;
        this.craneTrolley.position.x = -26;
        this.craneSpreader.position.y = THREE.MathUtils.lerp(-7, -21, k);
        this.liftedContainer.visible = false;
      } else if (cycle < 0.4) {
        const k = (cycle - 0.2) / 0.2;
        this.craneTrolley.position.x = -26;
        this.craneSpreader.position.y = THREE.MathUtils.lerp(-21, -7, k);
        this.liftedContainer.visible = true;
      } else if (cycle < 0.65) {
        const k = (cycle - 0.4) / 0.25;
        this.craneTrolley.position.x = THREE.MathUtils.lerp(-26, 4, k);
        this.craneSpreader.position.y = -7;
        this.liftedContainer.visible = true;
      } else if (cycle < 0.82) {
        const k = (cycle - 0.65) / 0.17;
        this.craneTrolley.position.x = 4;
        this.craneSpreader.position.y = THREE.MathUtils.lerp(-7, -22, k);
        this.liftedContainer.visible = k < 0.88;
      } else {
        const k = (cycle - 0.82) / 0.18;
        this.craneTrolley.position.x = THREE.MathUtils.lerp(4, -26, k);
        this.craneSpreader.position.y = THREE.MathUtils.lerp(-22, -7, k);
        this.liftedContainer.visible = false;
      }
    }
  }
}
