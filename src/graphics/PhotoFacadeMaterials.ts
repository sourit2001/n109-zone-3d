import * as THREE from 'three';
import { SkyVisibilityMap } from './SkyVisibilityMap';

export type PhotoFacadePreset =
  | 'glass-blue'
  | 'glass-dark'
  | 'solon-gold'
  | 'charon-industrial'
  | 'retail-street';

interface PresetConfig {
  url: string;
  emissiveThreshold: number;
  emissiveGain: number;
  litKeepRatio: number;
  interiorStrength: number;
  roomWidth: number;
  roomHeight: number;
  warmBias: number;
  glassRoughness: number;
  frameRoughness: number;
  metalness: number;
  normalStrength: number;
  fallbackColor: string;
  variants: Array<{ tint: string; emissiveMul: number; roughnessMul: number }>;
}

interface DerivedMaps {
  map: THREE.Texture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const PRESET_CONFIGS: Record<PhotoFacadePreset, PresetConfig> = {
  'glass-blue': {
    url: '/textures/facade_glass_blue.png',
    emissiveThreshold: 0.44,
    emissiveGain: 0.92,
    litKeepRatio: 0.34,
    interiorStrength: 0.85,
    roomWidth: 3.0,
    roomHeight: 3.4,
    warmBias: 0.28,
    glassRoughness: 0.14,
    frameRoughness: 0.62,
    metalness: 0.24,
    normalStrength: 1.65,
    fallbackColor: '#131d2d',
    variants: [
      { tint: '#ffffff', emissiveMul: 1.0, roughnessMul: 1.0 },
      { tint: '#d7e6f7', emissiveMul: 0.9, roughnessMul: 0.94 },
      { tint: '#eef2ff', emissiveMul: 1.08, roughnessMul: 1.05 }
    ]
  },
  'glass-dark': {
    url: '/textures/facade_glass_dark.png',
    emissiveThreshold: 0.40,
    emissiveGain: 0.90,
    litKeepRatio: 0.32,
    interiorStrength: 0.90,
    roomWidth: 3.0,
    roomHeight: 3.4,
    warmBias: 0.72,
    glassRoughness: 0.15,
    frameRoughness: 0.68,
    metalness: 0.22,
    normalStrength: 1.75,
    fallbackColor: '#15171e',
    variants: [
      { tint: '#ffffff', emissiveMul: 1.0, roughnessMul: 1.0 },
      { tint: '#dde5f2', emissiveMul: 0.88, roughnessMul: 0.95 },
      { tint: '#f7ebdd', emissiveMul: 1.08, roughnessMul: 1.04 }
    ]
  },
  'solon-gold': {
    url: '/textures/facade_solon_gold.png',
    emissiveThreshold: 0.42,
    emissiveGain: 1.02,
    litKeepRatio: 0.42,
    interiorStrength: 0.95,
    roomWidth: 3.0,
    roomHeight: 3.5,
    warmBias: 0.88,
    glassRoughness: 0.16,
    frameRoughness: 0.56,
    metalness: 0.34,
    normalStrength: 2.0,
    fallbackColor: '#171512',
    variants: [
      { tint: '#ffffff', emissiveMul: 1.0, roughnessMul: 1.0 },
      { tint: '#f8ecd8', emissiveMul: 1.06, roughnessMul: 0.96 }
    ]
  },
  'charon-industrial': {
    url: '/textures/facade_charon_industrial.png',
    emissiveThreshold: 0.38,
    emissiveGain: 0.96,
    litKeepRatio: 0.44,
    interiorStrength: 0.72,
    roomWidth: 3.4,
    roomHeight: 3.6,
    warmBias: 0.55,
    glassRoughness: 0.24,
    frameRoughness: 0.86,
    metalness: 0.14,
    normalStrength: 2.35,
    fallbackColor: '#1a1c20',
    variants: [
      { tint: '#ffffff', emissiveMul: 1.0, roughnessMul: 1.0 },
      { tint: '#dde6ed', emissiveMul: 0.92, roughnessMul: 1.04 },
      { tint: '#ede2df', emissiveMul: 1.05, roughnessMul: 0.98 }
    ]
  },
  'retail-street': {
    url: '/textures/facade_retail_street.png',
    emissiveThreshold: 0.38,
    emissiveGain: 1.18,
    litKeepRatio: 0.86,
    interiorStrength: 0.55,
    roomWidth: 4.5,
    roomHeight: 0.0,
    warmBias: 0.80,
    glassRoughness: 0.14,
    frameRoughness: 0.66,
    metalness: 0.20,
    normalStrength: 1.85,
    fallbackColor: '#14161b',
    variants: [
      { tint: '#ffffff', emissiveMul: 1.0, roughnessMul: 1.0 },
      { tint: '#e0efff', emissiveMul: 1.04, roughnessMul: 0.96 }
    ]
  }
};

const ROOFTOP_URL = '/textures/rooftop_aerial_real.png';

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(new Error(`Failed to load texture ${url}: ${String(err)}`));
    img.src = url;
  });
}

function configureTexture(tex: THREE.Texture, isColor: boolean): void {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
}

/**
 * 借鉴 new-york-unreal `Glass.ush` & `Far.ush`：
 * 1. 基于世界坐标房间网格对原本过亮的窗灯做稀疏深夜熄灯遮罩，熄灭窗格退化为深邃反光夜玻璃；
 * 2. 对亮灯窗格执行 Ray-Box AABB 室内射线求交，实时渲染纵深天花板格栅/吊灯/桌面景深视差；
 * 3. 在极斜视角略微抬高最小粗糙度，抑制远景与低角度高频高光闪烁。
 */
function applyInteriorParallaxShader(
  mat: THREE.MeshStandardMaterial,
  opts: {
    litKeepRatio: number;
    interiorStrength: number;
    roomWidth: number;
    roomHeight: number;
    warmBias: number;
    skyVisTex: THREE.DataTexture;
    skyVisBounds: THREE.Vector4;
  }
): void {
  mat.customProgramCacheKey = () =>
    `n109_interior_${opts.litKeepRatio.toFixed(2)}_${opts.roomWidth.toFixed(1)}_${opts.roomHeight.toFixed(1)}_${opts.warmBias.toFixed(2)}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uLitKeep'] = { value: opts.litKeepRatio };
    shader.uniforms['uInteriorStrength'] = { value: opts.interiorStrength };
    shader.uniforms['uRoomWidth'] = { value: Math.max(1.0, opts.roomWidth) };
    shader.uniforms['uRoomHeight'] = { value: opts.roomHeight };
    shader.uniforms['uWarmBias'] = { value: opts.warmBias };
    shader.uniforms['uSkyVisTex'] = { value: opts.skyVisTex };
    shader.uniforms['uSkyVisBounds'] = { value: opts.skyVisBounds };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vN109WorldPos;
        varying vec3 vN109WorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wpN109 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpN109 = instanceMatrix * wpN109;
        #endif
        wpN109 = modelMatrix * wpN109;
        vN109WorldPos = wpN109.xyz;
        vec3 wnN109 = objectNormal;
        #ifdef USE_INSTANCING
          wnN109 = mat3(instanceMatrix) * wnN109;
        #endif
        vN109WorldNormal = normalize(mat3(modelMatrix) * wnN109);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uLitKeep;
        uniform float uInteriorStrength;
        uniform float uRoomWidth;
        uniform float uRoomHeight;
        uniform float uWarmBias;
        uniform sampler2D uSkyVisTex;
        uniform vec4 uSkyVisBounds;
        varying vec3 vN109WorldPos;
        varying vec3 vN109WorldNormal;

        float n109Hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        // Ray-Box 假 3D 室内视差（Glass.ush AABB 交点算法）
        vec3 n109RayBoxRoom(vec2 uv, vec3 rd, float seed, float warmBias) {
          vec3 bmin = vec3(-0.08, -0.05, 0.0);
          vec3 bmax = vec3(1.08, 1.05, 1.42);
          vec3 p = vec3(uv, 0.0);
          vec3 dd = vec3(
            abs(rd.x) < 1e-4 ? 1e-4 : rd.x,
            abs(rd.y) < 1e-4 ? 1e-4 : rd.y,
            max(rd.z, 0.04)
          );
          vec3 invD = 1.0 / dd;
          vec3 tm = mix(bmin - p, bmax - p, step(vec3(0.0), dd)) * invD;
          float t = min(tm.x, min(tm.y, tm.z));
          vec3 q = p + dd * t;

          float r0 = n109Hash21(vec2(seed, 3.1));
          float r1 = n109Hash21(vec2(seed * 1.7 + 5.0, 9.7));
          vec3 warmCol = vec3(1.0, 0.72, 0.40);
          vec3 coolCol = vec3(0.76, 0.90, 1.0);
          vec3 lampCol = mix(coolCol, warmCol, step(1.0 - warmBias, r0));
          float intensity = 0.62 + 0.45 * r1;

          vec3 roomColor = vec3(0.10, 0.11, 0.14);
          if (t == tm.y && dd.y > 0.0) {
            // 天花板格栅办公灯带或暖色吸顶灯
            vec2 ceilCell = abs(fract(vec2(q.x * 2.0, q.z * 1.6)) - 0.5);
            float panel = step(ceilCell.x, 0.34) * step(ceilCell.y, 0.14);
            roomColor = mix(vec3(0.18, 0.19, 0.22), lampCol * 1.28, panel);
          } else if (t == tm.y) {
            // 深色木地板/地毯
            roomColor = mix(vec3(0.05, 0.04, 0.04), vec3(0.12, 0.09, 0.07), r1) * lampCol;
          } else if (t == tm.z) {
            // 后墙与家具/窗帘暗部剪影
            float desk = step(q.y, 0.34) * 0.55;
            float gradient = mix(0.65, 1.05, q.y);
            roomColor = mix(vec3(0.24, 0.23, 0.22), lampCol * 0.62, 0.55) * gradient * (1.0 - desk);
          } else {
            // 左右侧墙纵深渐变
            float depthFade = exp(-q.z * 0.55);
            roomColor = mix(vec3(0.16, 0.16, 0.19), lampCol * 0.55, 0.45) * depthFade;
          }
          return roomColor * intensity;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float winLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float winMask = smoothstep(0.42, 0.62, winLuma);
        float safeRoomH = max(uRoomHeight, 3.0);
        vec2 bldgId = floor(vN109WorldPos.xz / 16.0);
        float floorId = floor(vN109WorldPos.y / safeRoomH);
        float bayId = floor((vN109WorldPos.x + vN109WorldPos.z) / uRoomWidth);
        float floorActive = step(0.20, n109Hash21(vec2(floorId, dot(bldgId, vec2(12.7, 31.1)))));
        float roomActive = step(1.0 - uLitKeep, n109Hash21(vec2(bayId + bldgId.x * 5.0, floorId + bldgId.y * 7.0)));
        float n109LitGate = mix(1.0, floorActive * roomActive, step(0.5, uRoomHeight));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.048, 0.076), winMask * (1.0 - n109LitGate));
        vec2 svUvFac = clamp((vN109WorldPos.xz - uSkyVisBounds.xy) / uSkyVisBounds.zw, 0.0, 1.0);
        float skyVisFac = texture2D(uSkyVisTex, svUvFac).r;
        float canyonAO = mix(mix(0.50, 1.0, skyVisFac), 1.0, smoothstep(4.0, 44.0, vN109WorldPos.y));
        diffuseColor.rgb *= canyonAO;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 n109ViewW = normalize(cameraPosition - vN109WorldPos);
        vec3 n109SafeN = normalize(vN109WorldNormal);
        float n109GrazeRaw = abs(dot(n109ViewW, n109SafeN));
        roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.34), smoothstep(0.22, 0.04, n109GrazeRaw));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= mix(1.0, n109LitGate, winMask);
        if (abs(n109SafeN.y) < 0.72 && winMask * n109LitGate > 0.05) {
          vec3 n109RefN = abs(n109SafeN.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : n109SafeN;
          vec3 n109Tan = normalize(cross(vec3(0.0, 1.0, 0.0), n109RefN));
          float horizCoord = dot(vN109WorldPos, n109Tan);
          vec2 roomUV = vec2(fract(horizCoord / uRoomWidth), fract(vN109WorldPos.y / safeRoomH));
          vec3 rayDirW = normalize(vN109WorldPos - cameraPosition);
          vec3 rdRoom = vec3(dot(rayDirW, n109Tan), rayDirW.y, max(dot(rayDirW, -n109RefN), 0.04));
          float roomSeed = n109Hash21(vec2(floor(horizCoord / uRoomWidth) + bldgId.x * 11.0, floorId + bldgId.y * 17.0));
          vec3 roomRad = n109RayBoxRoom(roomUV, rdRoom, roomSeed, uWarmBias);
          float grazeFres = smoothstep(0.14, 0.42, n109GrazeRaw);
          totalEmissiveRadiance = mix(
            totalEmissiveRadiance,
            totalEmissiveRadiance * 0.45 + roomRad * 0.95,
            winMask * n109LitGate * uInteriorStrength * grazeFres
          );
        }`
      );
  };
}

export function derivePBRMapsFromImage(
  img: HTMLImageElement,
  opts: {
    emissiveThreshold: number;
    emissiveGain: number;
    glassRoughness: number;
    frameRoughness: number;
    normalStrength: number;
  }
): DerivedMaps {
  const albedoTex = new THREE.Texture(img);
  configureTexture(albedoTex, true);

  const w = Math.min(512, img.naturalWidth || img.width || 512);
  const h = Math.min(512, img.naturalHeight || img.height || 512);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) {
    throw new Error('Could not create 2D context for PBR map derivation');
  }
  srcCtx.drawImage(img, 0, 0, w, h);
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const emCtx = emCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const roughCtx = roughCanvas.getContext('2d');

  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const normCtx = normCanvas.getContext('2d');

  if (!emCtx || !roughCtx || !normCtx) {
    throw new Error('Could not create output 2D contexts for PBR map derivation');
  }

  const emImg = emCtx.createImageData(w, h);
  const roughImg = roughCtx.createImageData(w, h);
  const normImg = normCtx.createImageData(w, h);

  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    luma[i] = (0.2126 * srcData[p] + 0.7152 * srcData[p + 1] + 0.0722 * srcData[p + 2]) / 255;
  }

  const invThreshSpan = 1 / 0.24;
  for (let y = 0; y < h; y++) {
    const ym1 = (y - 1 + h) % h;
    const yp1 = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm1 = (x - 1 + w) % w;
      const xp1 = (x + 1) % w;
      const idx = y * w + x;
      const p = idx * 4;

      const lum = luma[idx];

      // 1. 仅亮灯窗格保留自发光通道
      const t = THREE.MathUtils.clamp((lum - opts.emissiveThreshold) * invThreshSpan, 0, 1);
      const mask = t * t * (3 - 2 * t);
      const emBoost = mask * (0.85 + 0.15 * opts.emissiveGain);
      emImg.data[p] = Math.min(255, Math.round(srcData[p] * emBoost));
      emImg.data[p + 1] = Math.min(255, Math.round(srcData[p + 1] * emBoost));
      emImg.data[p + 2] = Math.min(255, Math.round(srcData[p + 2] * emBoost));
      emImg.data[p + 3] = 255;

      // 2. Sobel 梯度提取法线凹凸与玻璃/边框粗糙度分离
      const tl = luma[ym1 * w + xm1];
      const tc = luma[ym1 * w + x];
      const tr = luma[ym1 * w + xp1];
      const ml = luma[y * w + xm1];
      const mr = luma[y * w + xp1];
      const bl = luma[yp1 * w + xm1];
      const bc = luma[yp1 * w + x];
      const br = luma[yp1 * w + xp1];

      const dx = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dy = bl + 2 * bc + br - (tl + 2 * tc + tr);
      const grad = Math.hypot(dx, dy);

      const frameBlend = THREE.MathUtils.clamp(grad * 3.8, 0, 1);
      const targetRough =
        mask > 0.25
          ? opts.glassRoughness + 0.04
          : THREE.MathUtils.lerp(opts.glassRoughness, opts.frameRoughness, frameBlend);
      const roughByte = Math.round(THREE.MathUtils.clamp(targetRough, 0.06, 0.98) * 255);
      roughImg.data[p] = roughByte;
      roughImg.data[p + 1] = roughByte;
      roughImg.data[p + 2] = roughByte;
      roughImg.data[p + 3] = 255;

      let nx = -dx * opts.normalStrength;
      let ny = -dy * opts.normalStrength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      normImg.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normImg.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normImg.data[p + 3] = 255;
    }
  }

  emCtx.putImageData(emImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  normCtx.putImageData(normImg, 0, 0);

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const normalMap = new THREE.CanvasTexture(normCanvas);

  configureTexture(emissiveMap, true);
  configureTexture(roughnessMap, false);
  configureTexture(normalMap, false);

  return { map: albedoTex, emissiveMap, roughnessMap, normalMap };
}

export class PhotoFacadeMaterials {
  private facadeVariants = new Map<PhotoFacadePreset, THREE.MeshStandardMaterial[]>();
  private rooftopMat: THREE.MeshStandardMaterial;
  public readonly ready: Promise<void>;

  constructor(skyVisMap?: SkyVisibilityMap) {
    const fallbackTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallbackTex.needsUpdate = true;
    const svTex = skyVisMap ? skyVisMap.texture : fallbackTex;
    const svBounds = skyVisMap ? skyVisMap.bounds : new THREE.Vector4(-320, -240, 640, 480);

    this.rooftopMat = new THREE.MeshStandardMaterial({
      color: '#1b2029',
      roughness: 0.85,
      metalness: 0.14
    });

    (Object.keys(PRESET_CONFIGS) as PhotoFacadePreset[]).forEach((preset) => {
      const cfg = PRESET_CONFIGS[preset];
      const mats = cfg.variants.map((v) => {
        const mat = new THREE.MeshStandardMaterial({
          color: cfg.fallbackColor,
          roughness: THREE.MathUtils.clamp(cfg.frameRoughness * v.roughnessMul, 0.2, 0.96),
          metalness: cfg.metalness,
          emissive: new THREE.Color('#000000'),
          emissiveIntensity: 0
        });
        applyInteriorParallaxShader(mat, {
          litKeepRatio: cfg.litKeepRatio,
          interiorStrength: cfg.interiorStrength,
          roomWidth: cfg.roomWidth,
          roomHeight: cfg.roomHeight,
          warmBias: cfg.warmBias,
          skyVisTex: svTex,
          skyVisBounds: svBounds
        });
        return mat;
      });
      this.facadeVariants.set(preset, mats);
    });

    this.ready = this.loadAndDeriveAll();
  }

  private async loadAndDeriveAll(): Promise<void> {
    const facadeEntries = (Object.keys(PRESET_CONFIGS) as PhotoFacadePreset[]).map(
      async (preset) => {
        try {
          const cfg = PRESET_CONFIGS[preset];
          const img = await loadHtmlImage(cfg.url);
          const derived = derivePBRMapsFromImage(img, {
            emissiveThreshold: cfg.emissiveThreshold,
            emissiveGain: cfg.emissiveGain,
            glassRoughness: cfg.glassRoughness,
            frameRoughness: cfg.frameRoughness,
            normalStrength: cfg.normalStrength
          });
          const mats = this.facadeVariants.get(preset) ?? [];
          mats.forEach((mat, idx) => {
            const v = cfg.variants[idx] ?? cfg.variants[0];
            mat.color.set(v.tint);
            mat.map = derived.map;
            mat.emissiveMap = derived.emissiveMap;
            mat.emissive.set('#ffffff');
            mat.emissiveIntensity = cfg.emissiveGain * v.emissiveMul;
            mat.roughnessMap = derived.roughnessMap;
            mat.roughness = v.roughnessMul;
            mat.metalness = cfg.metalness;
            mat.normalMap = derived.normalMap;
            mat.normalScale.set(0.65, 0.65);
            mat.needsUpdate = true;
          });
        } catch (err) {
          console.error(`[PhotoFacadeMaterials] Failed preset "${preset}":`, err);
        }
      }
    );

    const roofTask = (async () => {
      try {
        const roofImg = await loadHtmlImage(ROOFTOP_URL);
        const derivedRoof = derivePBRMapsFromImage(roofImg, {
          emissiveThreshold: 0.62,
          emissiveGain: 0.65,
          glassRoughness: 0.42,
          frameRoughness: 0.88,
          normalStrength: 1.9
        });
        this.rooftopMat.color.set('#ffffff');
        this.rooftopMat.map = derivedRoof.map;
        this.rooftopMat.emissiveMap = derivedRoof.emissiveMap;
        this.rooftopMat.emissive.set('#ffffff');
        this.rooftopMat.emissiveIntensity = 0.52;
        this.rooftopMat.roughnessMap = derivedRoof.roughnessMap;
        this.rooftopMat.roughness = 0.94;
        this.rooftopMat.metalness = 0.16;
        this.rooftopMat.normalMap = derivedRoof.normalMap;
        this.rooftopMat.normalScale.set(0.75, 0.75);
        this.rooftopMat.needsUpdate = true;
      } catch (err) {
        console.error('[PhotoFacadeMaterials] Failed rooftop texture:', err);
      }
    })();

    await Promise.all([...facadeEntries, roofTask]);
  }

  public getFacadeMaterial(preset: PhotoFacadePreset, variant = 0): THREE.MeshStandardMaterial {
    const list = this.facadeVariants.get(preset);
    if (!list || list.length === 0) {
      return this.rooftopMat;
    }
    return list[Math.abs(variant) % list.length];
  }

  public getRooftopMaterial(): THREE.MeshStandardMaterial {
    return this.rooftopMat;
  }

  /** ExtrudeGeometry groups: [0] = top/bottom caps (roof), [1] = side walls */
  public getExtrudeMaterials(
    preset: PhotoFacadePreset,
    variant = 0
  ): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
    return [this.rooftopMat, this.getFacadeMaterial(preset, variant)];
  }

  /** CylinderGeometry groups: [0] = side walls, [1] = top cap (roof), [2] = bottom cap */
  public getCylinderMaterials(
    preset: PhotoFacadePreset,
    variant = 0
  ): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
    const side = this.getFacadeMaterial(preset, variant);
    return [side, this.rooftopMat, this.rooftopMat];
  }

  /** BoxGeometry groups: [+x, -x, +y roof, -y base, +z, -z] */
  public getBoxMaterials(
    preset: PhotoFacadePreset,
    variant = 0
  ): THREE.MeshStandardMaterial[] {
    const side = this.getFacadeMaterial(preset, variant);
    return [side, side, this.rooftopMat, this.rooftopMat, side, side];
  }
}
