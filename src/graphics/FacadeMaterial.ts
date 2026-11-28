import * as THREE from 'three';

/**
 * N109 写实建筑立面材质系统
 * ------------------------------------------------------------
 * 基于 MeshStandardMaterial.onBeforeCompile 注入程序化立面：
 *  - 世界真实尺度：层高 ~3.9m / 开间 ~1.6m，不再依赖拉伸 UV 贴图
 *  - 幕墙玻璃按“暗色金属”处理（F0≈8~14%），由 IBL 反射夜空/城市光，掠射角自然变亮（菲涅尔）
 *  - 单元板微倾斜（oil-canning），反射碎成真实的镜面马赛克
 *  - Interior Mapping 室内视差：天花灯盘、后墙、桌面剪影、百叶窗
 *  - 以套间为单位成组亮灯 + 冷暖色温差异 + 亮度层次
 *  - 每 14~21 层一道设备层百叶，基座街灯暖光反射，fwidth 抗锯齿远景平滑
 * 完整保留 Three.js 的阴影、雾、色调映射、GTAO 与 IBL 管线。
 */

export type FacadeStyle = 'curtain' | 'ribbon' | 'punched' | 'retail' | 'diagrid';

export type FacadePreset =
  | 'obsidian-cyan'
  | 'obsidian-crimson'
  | 'obsidian-gold'
  | 'charon-grit'
  | 'bronze-tower'
  | 'teal-ribbon'
  | 'mirror-dark'
  | 'lujiazui-cobalt'
  | 'lujiazui-silver'
  | 'retail-warm'
  | 'retail-cyan';

type RGB = [number, number, number];

export interface FacadeOptions {
  style: FacadeStyle;
  /** 线性空间玻璃反射率色调 */
  glass: RGB;
  /** 线性空间竖梃/窗框颜色 */
  frame: RGB;
  /** 线性空间层间墙/石材颜色 */
  spandrel: RGB;
  floorHeight: number;
  bayWidth: number;
  litRatio: number;
  warmRatio: number;
  accentColor: string;
  accentRatio: number;
  emissiveBoost: number;
  warmColor?: string;
  coolColor?: string;
}

const STYLE_INDEX: Record<FacadeStyle, number> = {
  curtain: 0,
  ribbon: 1,
  punched: 2,
  retail: 3,
  diagrid: 4
};

const PRESETS: Record<FacadePreset, FacadeOptions> = {
  'obsidian-cyan': {
    style: 'curtain',
    glass: [0.075, 0.095, 0.125],
    frame: [0.16, 0.18, 0.21],
    spandrel: [0.035, 0.042, 0.055],
    floorHeight: 3.9,
    bayWidth: 1.55,
    litRatio: 0.3,
    warmRatio: 0.45,
    accentColor: '#5eead4',
    accentRatio: 0.05,
    emissiveBoost: 1.0
  },
  'obsidian-crimson': {
    style: 'ribbon',
    glass: [0.09, 0.075, 0.095],
    frame: [0.13, 0.11, 0.13],
    spandrel: [0.04, 0.035, 0.045],
    floorHeight: 3.8,
    bayWidth: 1.5,
    litRatio: 0.28,
    warmRatio: 0.62,
    accentColor: '#ff4d7a',
    accentRatio: 0.1,
    emissiveBoost: 1.0
  },
  'obsidian-gold': {
    style: 'curtain',
    glass: [0.12, 0.095, 0.065],
    frame: [0.45, 0.33, 0.16],
    spandrel: [0.06, 0.045, 0.03],
    floorHeight: 4.1,
    bayWidth: 1.7,
    litRatio: 0.4,
    warmRatio: 0.9,
    accentColor: '#ffd27a',
    accentRatio: 0.0,
    emissiveBoost: 1.05
  },
  'charon-grit': {
    style: 'punched',
    glass: [0.05, 0.058, 0.068],
    frame: [0.09, 0.09, 0.095],
    spandrel: [0.062, 0.062, 0.066],
    floorHeight: 3.4,
    bayWidth: 2.6,
    litRatio: 0.24,
    warmRatio: 0.55,
    accentColor: '#22d3ee',
    accentRatio: 0.12,
    emissiveBoost: 0.95
  },
  'bronze-tower': {
    style: 'curtain',
    glass: [0.1, 0.085, 0.07],
    frame: [0.2, 0.16, 0.12],
    spandrel: [0.05, 0.04, 0.035],
    floorHeight: 4.0,
    bayWidth: 1.6,
    litRatio: 0.3,
    warmRatio: 0.75,
    accentColor: '#fb7185',
    accentRatio: 0.04,
    emissiveBoost: 1.0
  },
  'teal-ribbon': {
    style: 'ribbon',
    glass: [0.06, 0.09, 0.09],
    frame: [0.12, 0.14, 0.14],
    spandrel: [0.05, 0.055, 0.058],
    floorHeight: 3.7,
    bayWidth: 1.4,
    litRatio: 0.32,
    warmRatio: 0.3,
    accentColor: '#a78bfa',
    accentRatio: 0.06,
    emissiveBoost: 1.0
  },
  'mirror-dark': {
    style: 'curtain',
    glass: [0.13, 0.14, 0.16],
    frame: [0.2, 0.21, 0.23],
    spandrel: [0.09, 0.1, 0.11],
    floorHeight: 4.2,
    bayWidth: 1.8,
    litRatio: 0.2,
    warmRatio: 0.5,
    accentColor: '#f472b6',
    accentRatio: 0.08,
    emissiveBoost: 1.0
  },
  'lujiazui-cobalt': {
    style: 'curtain',
    glass: [0.095, 0.125, 0.17],
    frame: [0.22, 0.25, 0.30],
    spandrel: [0.045, 0.058, 0.082],
    floorHeight: 3.8,
    bayWidth: 1.5,
    litRatio: 0.38,
    warmRatio: 0.32,
    accentColor: '#3b82f6',
    accentRatio: 0.10,
    emissiveBoost: 1.08
  },
  'lujiazui-silver': {
    style: 'diagrid',
    glass: [0.105, 0.125, 0.155],
    frame: [0.24, 0.27, 0.31],
    spandrel: [0.055, 0.068, 0.086],
    floorHeight: 3.9,
    bayWidth: 1.55,
    litRatio: 0.36,
    warmRatio: 0.38,
    accentColor: '#e0f2fe',
    accentRatio: 0.12,
    emissiveBoost: 1.12
  },
  'retail-warm': {
    style: 'retail',
    glass: [0.065, 0.065, 0.072],
    frame: [0.16, 0.16, 0.18],
    spandrel: [0.06, 0.065, 0.078],
    floorHeight: 19.0,
    bayWidth: 7.4,
    litRatio: 1.0,
    warmRatio: 0.9,
    accentColor: '#ffb86b',
    accentRatio: 0.0,
    emissiveBoost: 0.85
  },
  'retail-cyan': {
    style: 'retail',
    glass: [0.065, 0.072, 0.085],
    frame: [0.16, 0.16, 0.18],
    spandrel: [0.06, 0.065, 0.078],
    floorHeight: 19.0,
    bayWidth: 7.4,
    litRatio: 1.0,
    warmRatio: 0.15,
    accentColor: '#8be9ff',
    accentRatio: 0.0,
    emissiveBoost: 0.82
  }
};

const VERTEX_HEADER = /* glsl */ `
varying vec3 vFWorldPos;
varying vec3 vFLocalPos;
varying vec3 vFWorldNormal;
varying float vFObjSeed;
`;

const VERTEX_BODY = /* glsl */ `
#include <project_vertex>
mat4 fModelMat = modelMatrix;
#ifdef USE_INSTANCING
  fModelMat = modelMatrix * instanceMatrix;
#endif
vec4 fWp = fModelMat * vec4(transformed, 1.0);
vFWorldPos = fWp.xyz;
vFLocalPos = fWp.xyz - fModelMat[3].xyz;
vFWorldNormal = normalize(mat3(fModelMat) * objectNormal);
vFObjSeed = fract(sin(dot(floor(fModelMat[3].xz * 0.25), vec2(12.9898, 78.233))) * 43758.5453);
`;

const FRAGMENT_HEADER = /* glsl */ `
uniform vec3 uFGlass;
uniform vec3 uFFrame;
uniform vec3 uFSpandrel;
uniform vec3 uFWarm;
uniform vec3 uFCool;
uniform vec3 uFAccent;
uniform float uFFloorH;
uniform float uFBayW;
uniform float uFLit;
uniform float uFWarmRatio;
uniform float uFAccentRatio;
uniform float uFStyle;
uniform float uFSeed;
uniform float uFBoost;
varying vec3 vFWorldPos;
varying vec3 vFLocalPos;
varying vec3 vFWorldNormal;
varying float vFObjSeed;

float fHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float fNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = fHash3(vec3(i, 1.7));
  float b = fHash3(vec3(i + vec2(1.0, 0.0), 1.7));
  float c = fHash3(vec3(i + vec2(0.0, 1.0), 1.7));
  float d = fHash3(vec3(i + vec2(1.0, 1.0), 1.7));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fBand(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x);
}
`;

const FRAGMENT_FACADE = /* glsl */ `
vec3 fN = normalize(vFWorldNormal);
float fSeed = fract(vFObjSeed + uFSeed * 0.6180339);
vec3 fT = normalize(vec3(-fN.z, 0.0, fN.x) + vec3(1e-5, 0.0, 0.0));

// 平面立面用线性坐标；曲面（圆柱/流线翼）用弧长坐标，避免窗格扭曲
float fCurv = length(fwidth(fN));
float hFlat = dot(vFLocalPos.xz, fT.xz);
float hArc = atan(vFLocalPos.z, vFLocalPos.x) * length(vFLocalPos.xz);
float hxm = fCurv > 0.002 ? hArc : hFlat;

float floorH = uFFloorH * (0.95 + 0.1 * fSeed);
float bayW = uFBayW * (0.88 + 0.24 * fract(fSeed * 7.31));
vec2 cell = vec2(hxm / bayW, vFWorldPos.y / floorH);
vec2 cid = floor(cell);
vec2 cuv = fract(cell);
vec2 fw = max(fwidth(cell), vec2(1e-4));
float detail = 1.0 - smoothstep(0.3, 0.85, max(fw.x, fw.y));

// ---- 立面构造比例 ----
float mullW = 0.04;
float sill = 0.12;
float head = 0.97;
if (uFStyle > 0.5 && uFStyle < 1.5) { mullW = 0.02; sill = 0.36; head = 0.93; }
else if (uFStyle > 1.5 && uFStyle < 2.5) { mullW = 0.2; sill = 0.3; head = 0.8; }
else if (uFStyle > 2.5 && uFStyle < 3.5) { mullW = 0.035; sill = 0.04; head = 0.86; }
else if (uFStyle > 3.5) { mullW = 0.032; sill = 0.09; head = 0.96; }

float majorBay = step(mod(cid.x, 5.0), 0.5) * step(uFStyle, 0.5);
float leftW = mullW * (1.0 + majorBay * 1.6);
float wx = fBand(cuv.x, leftW, 1.0 - mullW, fw.x * 1.2);
float wy = fBand(cuv.y, sill, head, fw.y * 1.2);
float glassMask = clamp(wx * wy, 0.0, 1.0);
float mullMask = clamp(wy * (1.0 - wx), 0.0, 1.0);

// diagrid 斜交钢构外骨骼幕墙遮罩
float diagMask = 0.0;
if (uFStyle > 3.5) {
  float d1 = abs(fract(cell.x * 0.125 + cell.y * 0.16) - 0.5);
  float d2 = abs(fract(cell.x * 0.125 - cell.y * 0.16) - 0.5);
  float diagW = 0.055 + max(fw.x, fw.y) * 0.06;
  diagMask = clamp(1.0 - smoothstep(0.032, diagW, min(d1, d2)), 0.0, 1.0);
  glassMask *= (1.0 - diagMask * 0.85);
  mullMask = max(mullMask, diagMask * 0.92);
}

float mechCycle = 22.0 + floor(fSeed * 10.0);
float mech = step(mod(cid.y + floor(fSeed * 5.0), mechCycle), 0.5) * step(3.0, cid.y) * (step(uFStyle, 1.5) + step(3.5, uFStyle));

if (uFStyle > 2.5 && uFStyle < 3.5) {
  float groundFloor = step(cid.y, 0.5);
  glassMask *= groundFloor;
  mullMask *= groundFloor;
}
glassMask *= (1.0 - mech);
mullMask *= (1.0 - mech);

// ---- 单元板随机属性 ----
float pr = fHash3(vec3(cid, fSeed * 97.0 + 3.0));
float pr2 = fHash3(vec3(cid.yx, fSeed * 53.0 + 9.0));
float bigVar = fNoise2(vec2(cell.x * 0.07, cell.y * 0.11) + fSeed * 17.0);

vec3 glassCol = uFGlass * (0.8 + 0.35 * pr) * (0.85 + 0.3 * bigVar);
float glassRough = mix(0.035, 0.12, pr2 * pr2);

// 单元板微倾斜 —— 真实幕墙反射的碎镜感
vec3 fTilt = fT * (pr - 0.5) * 0.045 + vec3(0.0, 1.0, 0.0) * (pr2 - 0.5) * 0.03;
vec3 fNPert = normalize(fN + fTilt * glassMask * detail);

// ---- 层间墙 / 竖梃 ----
vec3 spandrelCol = uFSpandrel;
float spMetal = 0.85;
float spRough = 0.28;
if (uFStyle > 1.5) {
  float streak = fNoise2(vec2(hxm * 0.9, vFWorldPos.y * 0.06));
  float grit = fNoise2(vFWorldPos.xz * 2.3 + vFWorldPos.y * 1.7);
  spandrelCol *= (0.7 + 0.35 * streak) * (0.85 + 0.3 * grit);
  spMetal = 0.0;
  spRough = 0.82;
}
if (mech > 0.5) {
  float louver = smoothstep(0.35, 0.65, fract(cell.y * 7.0));
  spandrelCol = mix(uFFrame * 0.55, uFFrame * 0.9, louver * detail + 0.5 * (1.0 - detail));
  spMetal = 0.7;
  spRough = 0.45;
}

vec3 fAlbedo = mix(spandrelCol, uFFrame, mullMask);
float fMetal = mix(spMetal, 0.9, mullMask);
float fRough = mix(spRough, 0.3, mullMask);

fAlbedo = mix(fAlbedo, glassCol, glassMask);
fMetal = mix(fMetal, 1.0, glassMask);
fRough = mix(fRough, glassRough, glassMask);

// ---- 室内灯光（以套间为单位成组点亮） ----
float roomBays = 4.0 + floor(fract(fSeed * 3.7) * 3.0);
float roomId = floor(cid.x / roomBays);
float suite = fHash3(vec3(roomId, cid.y, fSeed * 41.0 + 1.0));
float floorOcc = fHash3(vec3(cid.y, fSeed * 17.0, 7.0));
float occ = suite * 0.6 + floorOcc * 0.4;
float litGroup = smoothstep(1.0 - uFLit - 0.02, 1.0 - uFLit + 0.02, occ);
float cellOn = step(0.16, fHash3(vec3(cid, fSeed * 59.0 + 11.0)));
float lit = litGroup * mix(0.84, cellOn, detail);
if (uFStyle > 2.5 && uFStyle < 3.5) {
  lit = step(cid.y, 0.5) * mix(0.9, 0.6 + 0.4 * cellOn, detail);
}

float tone = fHash3(vec3(roomId, cid.y, fSeed * 7.0 + 2.0));
vec3 roomCol = tone < uFWarmRatio ? uFWarm : uFCool;
if (tone > 1.0 - uFAccentRatio) roomCol = uFAccent;
float bright = 0.35 + 0.95 * pow(fHash3(vec3(roomId, cid.y, fSeed * 3.0 + 5.0)), 1.4);

// ---- Interior Mapping 室内视差 ----
vec3 fV = normalize(vFWorldPos - cameraPosition);
float roomW = roomBays * bayW;
float roomD = floorH * 1.8;
vec3 rd = vec3(dot(fV, fT), fV.y, max(-dot(fV, fN), 0.04));
vec3 rdn = rd / vec3(roomW, floorH, roomD);
if (abs(rdn.x) < 1e-4) rdn.x = 1e-4;
if (abs(rdn.y) < 1e-4) rdn.y = 1e-4;
vec3 ro = vec3((cell.x - roomId * roomBays) / roomBays, cuv.y, 0.0);
vec3 tP = (step(vec3(0.0), rdn) - ro) / rdn;
float tHit = min(min(tP.x, tP.y), tP.z);
vec3 hit = ro + rdn * tHit;

vec3 interior;
if (tHit == tP.y) {
  if (rdn.y > 0.0) {
    float panel = step(0.55, fract(hit.x * roomBays * 0.5 + 0.25)) * step(0.5, fract(hit.z * 3.0));
    interior = vec3(0.55) + vec3(1.6) * panel;
  } else {
    interior = vec3(0.16) * (0.6 + 0.6 * (1.0 - hit.z));
  }
} else if (tHit == tP.z) {
  interior = vec3(0.42) * (0.7 + 0.45 * hit.y);
  float desk = step(hit.y, 0.3) * step(0.45, fract(hit.x * roomBays * 0.7 + fSeed));
  interior *= 1.0 - desk * 0.6;
} else {
  interior = vec3(0.3) * (0.6 + 0.5 * hit.y);
}
interior *= mix(1.0, 0.45, clamp(hit.z, 0.0, 1.0));
interior = mix(vec3(0.5), interior, detail);

// 百叶窗
float hasBlind = step(0.62, fHash3(vec3(roomId, cid.y, fSeed * 23.0)));
float blindDrop = mix(sill, head, 0.25 + 0.6 * fHash3(vec3(cid.x, cid.y, fSeed * 29.0)));
float underBlind = hasBlind * step(blindDrop, cuv.y);
float slats = 0.55 + 0.45 * smoothstep(0.3, 0.7, fract(cuv.y * floorH * 9.0));
interior = mix(interior, vec3(0.32) * mix(1.0, slats, detail), underBlind);

vec3 litEmit = roomCol * interior * bright * lit;
// 未亮灯房间透出柔和的冷蓝微光室内景深 + 掠射角玻璃反射天光微辉，近看绝不发黑死板
vec3 darkEmit = vec3(0.026, 0.036, 0.062) * (0.45 + 0.75 * interior) * (1.0 - lit);
float fresnelGlass = pow(1.0 - clamp(dot(fNPert, -fV), 0.0, 1.0), 3.0);
vec3 skyReflTint = mix(vec3(0.05, 0.075, 0.14), vec3(0.16, 0.07, 0.13), fSeed) * fresnelGlass * (0.65 + 0.35 * pr);
vec3 fEmit = (litEmit * uFBoost + darkEmit + skyReflTint) * glassMask;

// 金属窗框/层间墙柔和城市反光洗墙 + 避难层暗槽灯带 + 高层塔冠冷银蓝洗墙泛光
float baseGlow = exp(-max(vFWorldPos.y - 1.0, 0.0) * 0.11);
float cityWash = exp(-max(vFWorldPos.y - 1.0, 0.0) * 0.014);
vec3 washCol = mix(vec3(0.42, 0.62, 0.96), vec3(0.70, 0.52, 0.88), fSeed);
fEmit += vec3(0.90, 0.58, 0.30) * 0.08 * baseGlow * (1.0 - glassMask * 0.55);
fEmit += washCol * 0.044 * cityWash * (1.0 - glassMask * 0.65);

float mechSlot = mech * smoothstep(0.15, 0.85, fract(cell.y * 4.0));
fEmit += mix(vec3(0.32, 0.62, 1.0), uFAccent, 0.45) * 0.22 * mechSlot;

float crownWash = smoothstep(75.0, 155.0, vFWorldPos.y);
fEmit += mix(vec3(0.20, 0.38, 0.72), vec3(0.45, 0.62, 0.95), fSeed) * 0.085 * crownWash * (1.0 - glassMask * 0.55);
fAlbedo *= mix(0.84, 1.0, smoothstep(0.0, 18.0, vFWorldPos.y));

// ---- 屋顶：深色防水卷材 ----
if (abs(fN.y) > 0.6) {
  float g = fNoise2(vFWorldPos.xz * 1.7);
  fAlbedo = vec3(0.03, 0.033, 0.04) * (0.75 + 0.5 * g);
  fMetal = 0.05;
  fRough = 0.88;
  fEmit = vec3(0.0);
  fNPert = fN;
}

diffuseColor.rgb = fAlbedo;
`;

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * 场景世界单位与真实米数的比例：按 0.25 精细化缩放，使每座超高层呈现
 * 24~32 格细腻开间与 100+ 精密楼层，逼近真实航拍大都会摄影比例。
 */
const WORLD_SCALE = 0.25;

function toLinearColor(rgb: RGB): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]);
}

export function createFacadeMaterial(opts: FacadeOptions, seed: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0.5,
    envMapIntensity: 1.0
  });

  // 可读性增益：提升玻璃反射率、窗框/层间墙亮度与亮灯比例，避免整体黑成一片
  const glassGain = 1.75;
  const frameGain = 1.7;
  const spandrelGain = 1.9;
  const uniforms: Record<string, THREE.IUniform> = {
    uFGlass: { value: toLinearColor(opts.glass).multiplyScalar(glassGain) },
    uFFrame: { value: toLinearColor(opts.frame).multiplyScalar(frameGain) },
    uFSpandrel: { value: toLinearColor(opts.spandrel).multiplyScalar(spandrelGain) },
    uFWarm: { value: new THREE.Color(opts.warmColor ?? '#ffe3b8') },
    uFCool: { value: new THREE.Color(opts.coolColor ?? '#e4f0ff') },
    uFAccent: { value: new THREE.Color(opts.accentColor) },
    uFFloorH: { value: opts.floorHeight * WORLD_SCALE },
    uFBayW: { value: opts.bayWidth * WORLD_SCALE },
    uFLit: { value: Math.min(1, opts.litRatio * 1.45) },
    uFWarmRatio: { value: opts.warmRatio },
    uFAccentRatio: { value: opts.accentRatio },
    uFStyle: { value: STYLE_INDEX[opts.style] },
    uFSeed: { value: seed },
    uFBoost: { value: opts.emissiveBoost * 1.35 }
  };

  mat.onBeforeCompile = (shader) => {
    try {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTEX_HEADER}`)
        .replace('#include <project_vertex>', VERTEX_BODY);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_HEADER}`)
        .replace('#include <map_fragment>', FRAGMENT_FACADE)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(fNPert, 0.0)).xyz);'
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEmit;'
        );
    } catch (err) {
      console.warn('Facade shader injection failed:', err);
    }
  };
  mat.customProgramCacheKey = () => 'n109-facade-v4';
  mat.userData.facadeUniforms = uniforms;
  return mat;
}

export function createFacadePreset(preset: FacadePreset, seed: number): THREE.MeshStandardMaterial {
  const key = `${preset}-${seed}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const mat = createFacadeMaterial(PRESETS[preset], seed);
  materialCache.set(key, mat);
  return mat;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * IBL 环境：地平线城市光污染辉光 + 远景天际线剪影与微小窗灯（供玻璃幕墙反射）
 */
export function createEnvSkylineTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable for env skyline');
  const rng = mulberry32(9109);
  const horizonY = 160;

  ctx.clearRect(0, 0, w, h);
  const glow = ctx.createLinearGradient(0, 40, 0, horizonY + 10);
  glow.addColorStop(0, 'rgba(60, 20, 60, 0)');
  glow.addColorStop(0.6, 'rgba(150, 45, 85, 0.35)');
  glow.addColorStop(1, 'rgba(255, 140, 100, 0.75)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 40, w, horizonY - 30);

  ctx.fillStyle = '#04060b';
  ctx.fillRect(0, horizonY + 8, w, h - horizonY - 8);

  let x = 0;
  while (x < w) {
    const bw = 8 + rng() * 30;
    const r = rng();
    const bh = 10 + r * r * 90;
    ctx.fillStyle = '#05070d';
    ctx.fillRect(x, horizonY + 8 - bh, bw, bh + 4);
    for (let wy = horizonY + 10 - bh; wy < horizonY + 6; wy += 3) {
      for (let wxp = x + 1; wxp < x + bw - 1; wxp += 2.5) {
        const p = rng();
        if (p < 0.13) {
          ctx.fillStyle = p < 0.09 ? 'rgba(255, 196, 130, 0.9)' : 'rgba(200, 220, 255, 0.85)';
          ctx.fillRect(wxp, wy, 1.4, 1.1);
        }
      }
    }
    x += bw + rng() * 4;
  }

  for (let i = 0; i < 2600; i++) {
    const px = rng() * w;
    const py = horizonY + 8 + Math.pow(rng(), 1.6) * (h - horizonY - 8);
    const a = 0.35 + rng() * 0.6;
    ctx.fillStyle = rng() < 0.75 ? `rgba(255, 180, 110, ${a})` : `rgba(190, 215, 255, ${a})`;
    ctx.fillRect(px, py, 1.5, 1.2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/**
 * IBL 环境：脚下城市路网与路灯光点（供玻璃下半部反射）
 */
export function createEnvGroundLightsTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable for env ground');
  const rng = mulberry32(4471);

  ctx.fillStyle = '#03050a';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 150, 80, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    if (rng() < 0.5) {
      const y = rng() * size;
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rng() - 0.5) * 80);
    } else {
      const xx = rng() * size;
      ctx.moveTo(xx, 0);
      ctx.lineTo(xx + (rng() - 0.5) * 80, size);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 4200; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const a = 0.25 + rng() * 0.6;
    ctx.fillStyle = rng() < 0.7 ? `rgba(255, 175, 105, ${a})` : `rgba(180, 210, 255, ${a})`;
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
