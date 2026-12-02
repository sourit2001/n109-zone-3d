import * as THREE from 'three';

export interface PBRMaterialMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

function hash2D(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq, seed + i * 19);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function heightToNormalCanvas(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(width, height);
  const data = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heights[wy * width + wx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ProceduralTextures {
  private cache = new Map<string, PBRMaterialMaps>();
  private singleTexCache = new Map<string, THREE.CanvasTexture>();

  /**
   * 潮湿雨夜柏油与积水石板地面 PBR 贴图组（还原 IMG_9252 / IMG_9253 积水镜面反光）
   */
  public getWetAsphalt(repeatX = 28, repeatY = 28): PBRMaterialMaps {
    const key = `wet-asphalt-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 512;
    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * 7.0;
        const ny = (y / size) * 7.0;

        const puddleNoise = fbm(nx * 0.9, ny * 0.9, 11, 4);
        const grit = hash2D(x, y, 31) * 0.5 + smoothNoise(nx * 20, ny * 20, 47) * 0.5;
        const crack = Math.abs(fbm(nx * 2.5, ny * 2.5, 93, 3) - 0.5);
        const crackFactor = crack < 0.015 ? 0.68 : 1.0;

        const puddleBlend = THREE.MathUtils.smoothstep(puddleNoise, 0.46, 0.58);
        const baseShade = (15 + grit * 20) * crackFactor;

        const r = Math.round(THREE.MathUtils.lerp(baseShade * 0.95, 8, puddleBlend));
        const g = Math.round(THREE.MathUtils.lerp(baseShade * 1.02, 11, puddleBlend));
        const b = Math.round(THREE.MathUtils.lerp(baseShade * 1.18, 18, puddleBlend));

        const roughVal = THREE.MathUtils.lerp(148 + grit * 60, 12, puddleBlend);
        const ripple = Math.sin(x * 0.22) * Math.cos(y * 0.22) * 0.025;
        heights[y * size + x] = THREE.MathUtils.lerp(
          grit * crackFactor,
          0.5 + ripple * puddleBlend,
          puddleBlend * 0.96
        );

        const idx = (y * size + x) * 4;
        aImg.data[idx] = r;
        aImg.data[idx + 1] = g;
        aImg.data[idx + 2] = b;
        aImg.data[idx + 3] = 255;

        const rv = Math.max(8, Math.min(240, Math.round(roughVal)));
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 2.2);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedoCanvas, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(roughCanvas, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 人行道深色花岗岩方砖 + 做旧黄色凹凸盲道砖 PBR（还原 IMG_9252 卡戎街巷细节）
   */
  public getSidewalkWithTactile(repeatX = 1, repeatY = 6): PBRMaterialMaps {
    const key = `sidewalk-tactile-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 512;
    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const wetness = THREE.MathUtils.smoothstep(fbm(u * 5, v * 5, 71, 3), 0.45, 0.64);
        const stoneNoise = fbm(u * 24, v * 24, 15, 3);

        const isTactileBand = u > 0.56 && u < 0.74;
        const tileGridX = Math.abs(((u * 8) % 1) - 0.5);
        const tileGridY = Math.abs(((v * 8) % 1) - 0.5);
        const isMortar = tileGridX > 0.47 || tileGridY > 0.47;

        let r = 30 + stoneNoise * 18;
        let g = 33 + stoneNoise * 18;
        let b = 42 + stoneNoise * 22;
        let h = 0.5 + stoneNoise * 0.2;
        let rough = 150 - wetness * 115;

        if (isTactileBand && !isMortar) {
          const rib = Math.sin(((u - 0.56) / 0.18) * Math.PI * 10);
          const grime = fbm(u * 14, v * 14, 108, 3);
          const wear = THREE.MathUtils.clamp(grime * 0.62, 0.14, 0.62);
          r = THREE.MathUtils.lerp(176, 62, wear);
          g = THREE.MathUtils.lerp(142, 56, wear);
          b = THREE.MathUtils.lerp(38, 36, wear);
          h = 0.64 + (rib > 0 ? 0.25 : -0.05);
          rough = 128 - wetness * 88;
        } else if (isMortar) {
          r *= 0.5;
          g *= 0.5;
          b *= 0.55;
          h = 0.15;
          rough = 205;
        }

        r = THREE.MathUtils.lerp(r, r * 0.55, wetness);
        g = THREE.MathUtils.lerp(g, g * 0.58, wetness);
        b = THREE.MathUtils.lerp(b, b * 0.65, wetness);

        heights[y * size + x] = h;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.round(r);
        aImg.data[idx + 1] = Math.round(g);
        aImg.data[idx + 2] = Math.round(b);
        aImg.data[idx + 3] = 255;

        const rv = Math.max(14, Math.min(245, Math.round(rough)));
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 2.8);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedoCanvas, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(roughCanvas, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 1024x1024 超精细 N109 写实黑曜石/午夜靛蓝玻璃幕墙 PBR 贴图组
   * 对标 IMG_9251 / IMG_9255 / wiki_main.jpg / wiki_Charon_0.jpg：
   * 1. 深黑靛蓝钢化玻璃底色 (#0d1422 ~ #141e32)，绝不发灰发白；
   * 2. 48列 x 64行 微缩写字楼横向流光细窗（~16% 自然连片点亮，含暖钨丝金、冷冰青、暗粉紫与百叶窗剪影）；
   * 3. 玻璃镜面极低粗糙度 (#1c1c1c) + 阳极氧化铝框哑光粗糙度 (#9e9e9e)，配合 MeshPhysicalMaterial clearcoat 产生极其真实的夜空霓虹高光反射！
   */
  public getN109PhotorealCurtainWall(
    seed = 1,
    palette: 'obsidian-cyan' | 'obsidian-crimson' | 'obsidian-gold' | 'charon-grit' = 'obsidian-cyan'
  ): PBRMaterialMaps {
    const key = `n109-curtain-1024-${seed}-${palette}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 1024;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;

    const emissive = document.createElement('canvas');
    emissive.width = size;
    emissive.height = size;
    const eCtx = emissive.getContext('2d')!;

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rCtx = rough.getContext('2d')!;

    const heights = new Float32Array(size * size);
    heights.fill(0.5);

    // 深邃石板靛蓝金属骨架底色（保留充足线性反射率，使月光与 GTAO 能清晰刻画八角切面与退台立体光影，同时维持永夜暗调！）
    aCtx.fillStyle = palette === 'charon-grit' ? '#232c3d' : '#1b263b';
    aCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#8c8c8c';
    rCtx.fillRect(0, 0, size, size);

    const cols = palette === 'charon-grit' ? 24 : 44;
    const rows = palette === 'charon-grit' ? 32 : 64;
    const cw = size / cols;
    const ch = size / rows;

    for (let ry = 0; ry < rows; ry++) {
      // 楼层深钢蓝铝板横梁（勾勒建筑水平层理，拒绝漆黑一团）
      aCtx.fillStyle =
        palette === 'obsidian-crimson'
          ? '#332940'
          : palette === 'obsidian-gold'
            ? '#34303d'
            : '#283852';
      aCtx.fillRect(0, ry * ch, size, 3.2);
      rCtx.fillStyle = '#a2a2a2';
      rCtx.fillRect(0, ry * ch, size, 3.2);

      const isMechFloor = ry % 16 === 0 || ry % 16 === 15;
      const floorActivity = hash2D(ry, seed * 7, seed + 2);
      const floorHasLights = !isMechFloor && floorActivity > 0.36;

      for (let cx = 0; cx < cols; cx++) {
        const wx = cx * cw + 2;
        const wy = ry * ch + 3.5;
        const ww = Math.max(2, cw - 3.5);
        const wh = Math.max(2, ch - 5.0);

        // 钢化玻璃表面光滑如镜，反射夜空与血月边缘高光
        rCtx.fillStyle = isMechFloor ? '#787878' : '#1b1b1b';
        rCtx.fillRect(wx, wy, ww, wh);

        // 连片办公室套间亮灯逻辑（形成真实的横向光带而非杂乱噪点！）
        const suiteIdx = Math.floor(cx / 4);
        const suiteRand = hash2D(suiteIdx + seed * 5, ry, seed + 19);
        const cellRand = hash2D(cx + seed * 13, ry + seed * 11, seed + 5);
        const litThreshold = palette === 'charon-grit' ? 0.72 : 0.66;
        const isLit = floorHasLights && suiteRand > litThreshold && cellRand > 0.26;

        if (isLit) {
          const tone = hash2D(suiteIdx * 3, ry * 2, seed + 53);
          let colTop = '#ffdfa8';
          let colBot = '#b87d3e';

          if (palette === 'obsidian-cyan') {
            if (tone < 0.46) {
              colTop = '#d8f0ff';
              colBot = '#6ea8dc';
            } else if (tone > 0.90) {
              colTop = '#fbcfe8';
              colBot = '#be185d';
            }
          } else if (palette === 'obsidian-crimson') {
            if (tone > 0.64) {
              colTop = '#fecdd3';
              colBot = '#be123c';
            } else if (tone < 0.25) {
              colTop = '#e0e7ff';
              colBot = '#6366f1';
            }
          } else if (palette === 'obsidian-gold') {
            if (tone > 0.30) {
              colTop = '#fef08a';
              colBot = '#ca8a04';
            }
          } else if (palette === 'charon-grit') {
            if (tone < 0.52) {
              colTop = '#a5f3fc';
              colBot = '#0891b2';
            } else {
              colTop = '#fed7aa';
              colBot = '#c2410c';
            }
          }

          // 房间亮度层次变化（部分明亮，部分微弱台灯暗光）
          const intensityScale = 0.45 + 0.55 * hash2D(cx, ry, seed + 91);
          eCtx.save();
          eCtx.globalAlpha = intensityScale;
          const g = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
          g.addColorStop(0, colTop);
          g.addColorStop(1, colBot);
          eCtx.fillStyle = g;
          eCtx.fillRect(wx, wy, ww, wh);
          eCtx.restore();

          aCtx.fillStyle = colBot;
          aCtx.fillRect(wx, wy, ww, wh);

          // 室内半降百叶窗或办公隔断剪影
          if (cellRand > 0.62) {
            const blindH = wh * (0.28 + hash2D(ry, cx, seed + 77) * 0.36);
            eCtx.fillStyle = 'rgba(8, 11, 18, 0.65)';
            aCtx.fillStyle = 'rgba(8, 11, 18, 0.65)';
            eCtx.fillRect(wx, wy, ww, blindH);
            aCtx.fillRect(wx, wy, ww, blindH);
          }
        } else {
          // 未点亮暗窗：深靛蓝钢化玻璃（兼顾夜空冷光漫反射与镜面高光，展现真实建筑体块转折！）
          if (isMechFloor) {
            aCtx.fillStyle = '#141c2c';
          } else {
            aCtx.fillStyle =
              palette === 'obsidian-crimson'
                ? cellRand > 0.5
                  ? '#262038'
                  : '#1e192e'
                : cellRand > 0.5
                  ? '#21304a'
                  : '#1a263d';
          }
          aCtx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    const cwInt = Math.max(4, Math.floor(cw));
    const chInt = Math.max(4, Math.floor(ch));
    for (let y = 0; y < size; y++) {
      const inSlab = y % chInt < 3;
      for (let x = 0; x < size; x++) {
        const inMullion = x % cwInt < 2;
        heights[y * size + x] = inSlab || inMullion ? 0.85 : 0.22;
      }
    }

    const normalCanvas = heightToNormalCanvas(heights, size, size, 1.85);
    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedo, true, 1, 1),
      normalMap: finalizeTexture(normalCanvas, false, 1, 1),
      roughnessMap: finalizeTexture(rough, false, 1, 1),
      emissiveMap: finalizeTexture(emissive, true, 1, 1)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 兼容别名接口，统一转向高精度 N109 写实暗夜幕墙
   */
  public getSVillageNightFacade(
    seed = 1,
    _repeatX = 1,
    _repeatY = 1,
    accentCrimson = false
  ): PBRMaterialMaps {
    return this.getN109PhotorealCurtainWall(
      seed,
      accentCrimson ? 'obsidian-crimson' : 'obsidian-cyan'
    );
  }

  /**
   * 瓦楞集装箱金属板 PBR（用于卡戎街区、西区码头与废弃工厂）
   */
  public getCorrugatedMetal(baseHex: string, repeatX = 2, repeatY = 1): PBRMaterialMaps {
    const key = `corrugated-${baseHex}-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rCtx = rough.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const baseCol = new THREE.Color(baseHex);
    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const wave = Math.sin(u * Math.PI * 28);
        const rust = fbm(u * 9, v * 9, 61, 4);
        const edgeGrime = v < 0.08 || v > 0.92 ? 0.35 : 0;
        const rustMask = THREE.MathUtils.smoothstep(rust + edgeGrime, 0.62, 0.82);

        const shade = 0.82 + wave * 0.14;
        const r = THREE.MathUtils.lerp(baseCol.r * 255 * shade, 86, rustMask);
        const g = THREE.MathUtils.lerp(baseCol.g * 255 * shade, 46, rustMask);
        const b = THREE.MathUtils.lerp(baseCol.b * 255 * shade, 34, rustMask);

        heights[y * size + x] = 0.5 + wave * 0.38 - rustMask * 0.12;
        const rv = Math.round(THREE.MathUtils.lerp(105, 220, rustMask));

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aImg.data[idx + 3] = 255;

        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 3.2);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedo, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(rough, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 菱形拉扣真皮沙发/王座材质（用于秦彻私邸与老大客厅猩红王座）
   */
  public getTuftedLeather(baseHex = '#141519', repeatX = 4, repeatY = 2): PBRMaterialMaps {
    const key = `tufted-${baseHex}-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rCtx = rough.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const col = new THREE.Color(baseHex);
    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * 4;
        const v = (y / size) * 4;
        const du = (((u + v) % 1) + 1) % 1 - 0.5;
        const dv = (((u - v) % 1) + 1) % 1 - 0.5;
        const dist = Math.sqrt(du * du + dv * dv);
        const cushion = Math.cos(Math.min(dist * Math.PI * 1.32, Math.PI * 0.5));
        const grain = smoothNoise((x / size) * 32, (y / size) * 32, 88) * 0.035;
        const h = Math.max(0.08, cushion * 0.86 + grain);
        heights[y * size + x] = h;

        const shade = 0.55 + h * 0.45;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.min(255, Math.round(col.r * 255 * shade));
        aImg.data[idx + 1] = Math.min(255, Math.round(col.g * 255 * shade));
        aImg.data[idx + 2] = Math.min(255, Math.round(col.b * 255 * shade));
        aImg.data[idx + 3] = 255;

        const rv = Math.round(88 + (1 - h) * 62);
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 1.5);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedo, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(rough, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 抛光大理石贴图（索隆酒店大厅与暗点基地）
   */
  public getPolishedMarble(darkMode = false, repeatX = 4, repeatY = 8): PBRMaterialMaps {
    const key = `marble-${darkMode}-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 512;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rCtx = rough.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const warp = fbm(u * 4, v * 4, 21, 4);
        const vein = Math.pow(Math.abs(Math.sin((u * 3 + v * 2 + warp * 2.8) * Math.PI)), 14);
        const subVein = Math.pow(Math.abs(Math.sin((u * 7 - v * 5 + warp * 3.5) * Math.PI)), 20);

        let base = darkMode ? 10 + warp * 8 : 58 + warp * 22;
        base += vein * (darkMode ? 36 : 52) + subVein * (darkMode ? 18 : 28);

        const seam = x % 256 < 2 || y % 256 < 2 ? 0.65 : 1.0;
        base *= seam;

        heights[y * size + x] = seam < 1 ? 0.2 : 0.52;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.min(255, Math.round(base * 0.96));
        aImg.data[idx + 1] = Math.min(255, Math.round(base * 0.99));
        aImg.data[idx + 2] = Math.min(255, Math.round(base * 1.04));
        aImg.data[idx + 3] = 255;

        const rv = seam < 1 ? 160 : 20 + Math.round(warp * 24);
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 1.4);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedo, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(rough, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  /**
   * 老大客厅专属黑白条纹大理石地板贴图（严格还原 wiki__Boss_s_Parlor__1.jpg）
   */
  public createStripedMarbleTexture(repeatX = 3, repeatY = 3): THREE.CanvasTexture {
    const key = `striped-marble-${repeatX}-${repeatY}`;
    const cached = this.singleTexCache.get(key);
    if (cached) return cached;

    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    for (let s = 0; s < 8; s++) {
      const isDark = s % 2 === 0;
      ctx.fillStyle = isDark ? '#0e1118' : '#cbd5e1';
      ctx.fillRect(0, (s * size) / 8, size, size / 8);

      // 天然石材细云纹
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = (s * size) / 8 + size / 16 + Math.sin(x * 0.03 + s) * 10;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    const tex = finalizeTexture(canvas, true, repeatX, repeatY);
    this.singleTexCache.set(key, tex);
    return tex;
  }

  /**
   * 午夜·极速老爷车行入口：布满弹孔的沙漠公路主题彩绘背景墙贴图（严格还原 Wiki 描述！）
   */
  public createDesertHighwayMuralTexture(): THREE.CanvasTexture {
    const key = 'desert-highway-mural';
    const cached = this.singleTexCache.get(key);
    if (cached) return cached;

    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // 暮色沙漠红橙渐变天际
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
    sky.addColorStop(0, '#3b1528');
    sky.addColorStop(0.55, '#9a3412');
    sky.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.58);

    // 落日圆盘与远方平顶红岩台地 (Mesas)
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.58);
    ctx.lineTo(70, h * 0.42);
    ctx.lineTo(145, h * 0.42);
    ctx.lineTo(175, h * 0.58);
    ctx.lineTo(340, h * 0.58);
    ctx.lineTo(370, h * 0.40);
    ctx.lineTo(455, h * 0.40);
    ctx.lineTo(485, h * 0.58);
    ctx.closePath();
    ctx.fill();

    // 戈壁砂土与透视荒漠公路
    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, h * 0.58, w, h * 0.42);

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.58);
    ctx.lineTo(w * 0.54, h * 0.58);
    ctx.lineTo(w * 0.82, h);
    ctx.lineTo(w * 0.18, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.58);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 247, 237, 0.82)';
    ctx.font = '700 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MIDNIGHT // ROUTE N109', w * 0.5, 36);

    // 弹孔痕迹（放射状裂纹与焦黑弹眼）
    for (let i = 0; i < 22; i++) {
      const bx = 45 + hash2D(i, 3, 77) * (w - 90);
      const by = 35 + hash2D(i, 9, 77) * (h - 70);
      const r = 3.2 + hash2D(i, 15, 77) * 3.0;
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.1;
      for (let c = 0; c < 5; c++) {
        const ang = (c / 5) * Math.PI * 2 + i;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang) * (r * 2.8), by + Math.sin(ang) * (r * 2.8));
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.singleTexCache.set(key, tex);
    return tex;
  }

  /**
   * 细腻海湾/运河微风波纹法线贴图（将高楼灯光拉出垂直流动的水面拉丝倒影）
   */
  public createWaterRippleNormalMap(): THREE.CanvasTexture {
    const key = 'water-ripple-normal';
    const cached = this.singleTexCache.get(key);
    if (cached) return cached;

    const size = 256;
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const w1 = Math.sin(u * 3 + v * 2) * 0.25 + Math.cos(u * 5 - v * 4) * 0.18;
        const w2 = Math.sin(u * 9 + v * 7) * 0.12 + Math.cos(u * 13 + v * 11) * 0.08;
        const n = fbm((x / size) * 8, (y / size) * 8, 91, 3) * 0.35;
        heights[y * size + x] = 0.5 + (w1 + w2) * 0.38 + n * 0.24;
      }
    }

    const normalCanvas = heightToNormalCanvas(heights, size, size, 1.45);
    const tex = finalizeTexture(normalCanvas, false, 48, 48);
    this.singleTexCache.set(key, tex);
    return tex;
  }

  /**
   * 无边际暗夜大都会远景星海贴图（放射状干道光丝 + 16,000+ 万家灯火微点）
   */
  public createEndlessCityHorizonTexture(): THREE.CanvasTexture {
    const key = 'endless-city-horizon';
    const cached = this.singleTexCache.get(key);
    if (cached) return cached;

    const size = 2048;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#050914';
    ctx.fillRect(0, 0, size, size);

    // 稀疏暗蓝城市夜雾斑块
    for (let i = 0; i < 40; i++) {
      const mx = hash2D(i, 1, 202) * size;
      const my = hash2D(i, 2, 202) * size;
      const mr = 90 + hash2D(i, 3, 202) * 180;
      const g = ctx.createRadialGradient(mx, my, 10, mx, my, mr);
      g.addColorStop(0, i % 3 === 0 ? 'rgba(30, 58, 138, 0.16)' : 'rgba(15, 23, 42, 0.22)');
      g.addColorStop(1, 'rgba(5, 9, 20, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    // 远景城市主干道微光网格与放射线
    for (let i = 0; i < 48; i++) {
      const isWarm = i % 3 !== 0;
      ctx.strokeStyle = isWarm ? 'rgba(255, 200, 120, 0.14)' : 'rgba(125, 211, 252, 0.12)';
      ctx.lineWidth = 1.2 + (i % 3) * 0.5;
      ctx.beginPath();
      const x1 = hash2D(i, 11, 303) * size;
      const y1 = hash2D(i, 12, 303) * size;
      const ang = hash2D(i, 13, 303) * Math.PI;
      const len = 320 + hash2D(i, 14, 303) * 780;
      ctx.moveTo(x1 - Math.cos(ang) * len, y1 - Math.sin(ang) * len);
      ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      ctx.stroke();
    }

    // 16,500+ 璀璨远景万家灯火微点
    const dotColors = ['#e2f0ff', '#ffd596', '#7dd3fc', '#fde68a', '#c7d2fe'];
    for (let i = 0; i < 16500; i++) {
      const px = hash2D(i, 21, 505) * size;
      const py = hash2D(i, 22, 505) * size;
      const sz = 1.0 + hash2D(i, 23, 505) * 1.6;
      const alpha = 0.28 + hash2D(i, 24, 505) * 0.68;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = dotColors[i % dotColors.length];
      ctx.fillRect(px, py, sz, sz);
    }
    ctx.globalAlpha = 1.0;

    const tex = finalizeTexture(canvas, true, 1, 1);
    this.singleTexCache.set(key, tex);
    return tex;
  }

  /**
   * 摩天楼峡谷低空柔和体积雾贴图（营造 IMG_9250 / IMG_9251 / wiki_Charon_0 的空气透视层次！）
   */
  public createSoftMistTexture(tintHex: string): THREE.CanvasTexture {
    const key = `mist-${tintHex}`;
    const cached = this.singleTexCache.get(key);
    if (cached) return cached;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const col = new THREE.Color(tintHex);
    const cr = Math.round(col.r * 255);
    const cg = Math.round(col.g * 255);
    const cb = Math.round(col.b * 255);

    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.55)`);
    grad.addColorStop(0.45, `rgba(${cr}, ${cg}, ${cb}, 0.22)`);
    grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.singleTexCache.set(key, tex);
    return tex;
  }

  /**
   * 工业粗水泥地面/墙面材质
   */
  public getIndustrialConcrete(repeatX = 6, repeatY = 6): PBRMaterialMaps {
    const key = `concrete-${repeatX}-${repeatY}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const size = 512;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;
    const aImg = aCtx.createImageData(size, size);

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rCtx = rough.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const n1 = fbm(u * 8, v * 8, 40, 4);
        const n2 = hash2D(x, y, 42) * 0.18;
        const oilStain = THREE.MathUtils.smoothstep(fbm(u * 3.5, v * 3.5, 112, 3), 0.58, 0.78);

        const c = (34 + n1 * 28 + n2 * 14) * (1 - oilStain * 0.42);
        heights[y * size + x] = 0.4 + n1 * 0.35 + n2 * 0.25;

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.round(c * 0.98);
        aImg.data[idx + 1] = Math.round(c * 1.0);
        aImg.data[idx + 2] = Math.round(c * 1.06);
        aImg.data[idx + 3] = 255;

        const rv = Math.round(THREE.MathUtils.lerp(180, 62, oilStain));
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normalCanvas = heightToNormalCanvas(heights, size, size, 2.0);

    const maps: PBRMaterialMaps = {
      map: finalizeTexture(albedo, true, repeatX, repeatY),
      normalMap: finalizeTexture(normalCanvas, false, repeatX, repeatY),
      roughnessMap: finalizeTexture(rough, false, repeatX, repeatY)
    };
    this.cache.set(key, maps);
    return maps;
  }

  public createNeonSignTexture(
    mainText: string,
    subText: string,
    glowColor: string,
    bgColor = '#07080c',
    width = 512,
    height = 192
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.48;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.globalAlpha = 1.0;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.floor(height * 0.30)}px "SF Pro Display", "PingFang SC", sans-serif`;
    const maxW = width - 44;
    ctx.fillText(mainText, width / 2, subText ? height * 0.42 : height * 0.52, maxW);

    ctx.shadowBlur = 10;
    ctx.fillStyle = glowColor;
    ctx.fillText(mainText, width / 2, subText ? height * 0.42 : height * 0.52, maxW);

    if (subText) {
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `500 ${Math.floor(height * 0.135)}px "PingFang SC", monospace`;
      ctx.fillText(subText, width / 2, height * 0.76, maxW);
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  public createHologramBillboardTexture(variant: number): THREE.CanvasTexture {
    const w = 384;
    const h = 768;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (variant % 3 === 0) {
      grad.addColorStop(0, '#090d1e');
      grad.addColorStop(0.5, '#3b0764');
      grad.addColorStop(1, '#be123c');
    } else if (variant % 3 === 1) {
      grad.addColorStop(0, '#041b2d');
      grad.addColorStop(0.55, '#1e3a8a');
      grad.addColorStop(1, '#701a75');
    } else {
      grad.addColorStop(0, '#18060c');
      grad.addColorStop(0.5, '#7f1d1d');
      grad.addColorStop(1, '#0f172a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h * 0.46);
    for (let i = 0; i < 18; i++) {
      ctx.rotate((Math.PI * 2) / 18);
      const wingGrad = ctx.createLinearGradient(0, 0, 140, 40);
      wingGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
      wingGrad.addColorStop(
        0.4,
        variant % 2 === 0 ? 'rgba(244,63,94,0.45)' : 'rgba(56,189,248,0.45)'
      );
      wingGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(85, -35, 155, 12);
      ctx.quadraticCurveTo(75, 22, 0, 0);
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '700 26px monospace';
    ctx.textAlign = 'center';
    const titles = ['OASIS // GRAND CENTER', 'CHARON // ZOION HUNT', 'SOLON // MYRIAD NIGHTS'];
    ctx.fillText(titles[variant % titles.length], w / 2, h - 72);
    ctx.font = '400 16px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.fillText('N109 ZONE · LINKON NW', w / 2, h - 40);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createWarningBarrierTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 384;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(24, 12, 28, 0.38)';
    ctx.fillRect(10, 10, w - 20, h - 20);

    ctx.strokeStyle = 'rgba(226, 212, 240, 0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.save();
    ctx.beginPath();
    ctx.rect(180, 24, 70, h - 48);
    ctx.clip();
    ctx.strokeStyle = 'rgba(226, 212, 240, 0.45)';
    ctx.lineWidth = 14;
    for (let i = -200; i < 400; i += 32) {
      ctx.beginPath();
      ctx.moveTo(170, i);
      ctx.lineTo(260, i + 70);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(235, 225, 250, 0.88)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(98, 145, 58, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(245, 238, 255, 0.92)';
    ctx.beginPath();
    ctx.moveTo(72, 168);
    ctx.quadraticCurveTo(88, 118, 118, 110);
    ctx.lineTo(136, 116);
    ctx.lineTo(118, 124);
    ctx.quadraticCurveTo(124, 155, 92, 178);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(226, 212, 240, 0.72)';
    ctx.strokeRect(272, 92, 204, 112);
    ctx.fillStyle = '#f5f3ff';
    ctx.font = '600 68px monospace';
    ctx.fillText('86', 292, 168);
    ctx.font = '400 34px monospace';
    ctx.fillText('/99', 382, 168);

    ctx.font = '500 18px monospace';
    ctx.fillStyle = 'rgba(244, 114, 182, 0.92)';
    ctx.fillText('RESTRICTED // N109 BORDER 81789-128-A78', 56, 326);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createInteriorPaintingTexture(style: 'baroque' | 'crimson-abstract'): THREE.CanvasTexture {
    const w = 384;
    const h = 448;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    if (style === 'baroque') {
      const bg = ctx.createRadialGradient(w * 0.48, h * 0.32, 20, w * 0.5, h * 0.5, w * 0.8);
      bg.addColorStop(0, '#fef3c7');
      bg.addColorStop(0.45, '#d97706');
      bg.addColorStop(0.8, '#7c2d12');
      bg.addColorStop(1, '#29150e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 160; i++) {
        const px = hash2D(i, 1, 7) * w;
        const py = (0.22 + hash2D(i, 2, 9) * 0.72) * h;
        const rad = 8 + hash2D(i, 3, 11) * 28;
        const colors = [
          'rgba(185, 28, 28, 0.36)',
          'rgba(251, 191, 36, 0.32)',
          'rgba(254, 243, 199, 0.28)',
          'rgba(69, 26, 3, 0.42)'
        ];
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
      const flame = ctx.createLinearGradient(0, h, w * 0.65, 0);
      flame.addColorStop(0, '#991b1b');
      flame.addColorStop(0.55, '#dc2626');
      flame.addColorStop(1, '#18181b');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.bezierCurveTo(w * 0.15, h * 0.55, w * 0.55, h * 0.35, w * 0.42, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createNightSkylineWindowTexture(): THREE.CanvasTexture {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#050710');
    skyGrad.addColorStop(0.55, '#101224');
    skyGrad.addColorStop(1, '#1d1020');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const moonGlow = ctx.createRadialGradient(w * 0.72, h * 0.24, 8, w * 0.72, h * 0.24, 150);
    moonGlow.addColorStop(0, 'rgba(244, 63, 94, 0.78)');
    moonGlow.addColorStop(0.3, 'rgba(190, 18, 60, 0.25)');
    moonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#fca5a5';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.24, 22, 0, Math.PI * 2);
    ctx.fill();

    const towers = [
      [30, 140, 82],
      [105, 195, 68],
      [168, 95, 92],
      [255, 165, 74],
      [322, 72, 108],
      [425, 150, 80],
      [498, 112, 95],
      [588, 178, 72],
      [655, 128, 88],
      [738, 86, 102],
      [835, 156, 84],
      [912, 115, 96]
    ];

    for (let t = 0; t < towers.length; t++) {
      const [tx, topY, tw] = towers[t];
      const th = h - topY;
      ctx.fillStyle = t % 2 === 0 ? '#090c15' : '#0d111e';
      ctx.fillRect(tx, topY, tw, th);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
      for (let vx = tx + 6; vx < tx + tw - 4; vx += 12) {
        ctx.fillRect(vx, topY + 6, 2, th - 10);
      }

      for (let wy = topY + 12; wy < h - 16; wy += 9) {
        for (let wx = tx + 6; wx < tx + tw - 10; wx += 10) {
          const r = hash2D(wx, wy, t + 5);
          if (r > 0.78) {
            ctx.fillStyle = r > 0.93 ? '#fda4af' : r > 0.85 ? '#fde68a' : '#93c5fd';
            ctx.fillRect(wx, wy, 5, 3);
          }
        }
      }
    }

    const mist = ctx.createLinearGradient(0, h * 0.68, 0, h);
    mist.addColorStop(0, 'rgba(12, 13, 22, 0)');
    mist.addColorStop(1, 'rgba(12, 13, 22, 0.88)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.68, w, h * 0.32);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
