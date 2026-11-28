import * as THREE from 'three';

/**
 * N109 永夜暗黑阴云 + 猩红血月天空球着色器
 * 对标 wiki_main.jpg 与 IMG_9250.JPG：
 * 深邃靛黑天顶、层叠翻涌的风暴暗云、云隙渗出的暗红血月光晕与地平线紫蓝冷雾过渡
 */
export function createN109SkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-0.76, 0.23, -0.608).normalize() },
      uMoodMix: { value: 0 }
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uMoonDir;
      uniform float uMoodMix;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = p * 2.03 + vec2(17.1, 39.4);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.15, 1.0);

        // 血月夜模式：通透深海蓝黑天顶 -> 深夜钴蓝中空 -> 清澈蓝靛地平线（对标真实陆家嘴蓝调夜空！）
        vec3 zenithA = vec3(0.006, 0.012, 0.028);
        vec3 midA = vec3(0.014, 0.024, 0.052);
        vec3 horizA = vec3(0.028, 0.042, 0.075);

        // 冷雾港模式：极夜深海蓝调
        vec3 zenithB = vec3(0.004, 0.010, 0.024);
        vec3 midB = vec3(0.012, 0.026, 0.052);
        vec3 horizB = vec3(0.024, 0.044, 0.078);

        vec3 zenith = mix(zenithA, zenithB, uMoodMix);
        vec3 midSky = mix(midA, midB, uMoodMix);
        vec3 horiz = mix(horizA, horizB, uMoodMix);

        vec3 col = mix(horiz, midSky, smoothstep(-0.04, 0.24, h));
        col = mix(col, zenith, smoothstep(0.20, 0.82, h));

        // 城市中心地平线微弱的紫红/冰蓝霓虹散射天光
        float horizonGlow = exp(-abs(h - 0.02) * 16.0);
        col += mix(vec3(0.045, 0.016, 0.042), vec3(0.015, 0.038, 0.065), uMoodMix) * horizonGlow;

        // 翻涌的暗夜风暴积雨云
        vec2 cuv = d.xz / (max(h, 0.055) + 0.20);
        float clouds = fbm(cuv * 1.35 + vec2(uTime * 0.006, uTime * 0.003));
        float detailClouds = fbm(cuv * 3.1 - vec2(uTime * 0.004, 0.0));
        float cMask = smoothstep(0.32, 0.80, clouds * 0.78 + detailClouds * 0.22);

        vec3 mDir = normalize(uMoonDir);
        float mDot = max(dot(d, mDir), 0.0);

        vec3 cloudShadow = vec3(0.003, 0.004, 0.009);
        vec3 moonTint = mix(vec3(0.92, 0.12, 0.22), vec3(0.42, 0.68, 0.98), uMoodMix * 0.85);
        // 血月周边的云层边缘被染成克制暗绯红（仅聚拢在月轮附近，保持夜空整体深蓝通透）
        vec3 cloudLitRim = mix(
          vec3(0.016, 0.024, 0.048),
          moonTint * 0.24,
          pow(mDot, 16.0)
        );
        vec3 cloudColor = mix(cloudLitRim, cloudShadow, cMask);
        col = mix(col, cloudColor, smoothstep(0.0, 0.36, max(h, 0.0)) * 0.90);

        // 血月大气散射光晕与清晰月轮表面环形山纹理
        float wideAura = pow(mDot, 36.0);
        float tightHalo = pow(mDot, 88.0);
        col += moonTint * wideAura * (1.0 - cMask * 0.62) * 0.11;
        col += moonTint * tightHalo * (1.0 - cMask * 0.40) * 0.52;

        float disc = smoothstep(0.9980, 0.9986, mDot);
        if (disc > 0.001) {
          float mare = fbm(d.xy * 48.0 + d.zy * 36.0);
          vec3 surface = mix(
            moonTint * 0.65,
            moonTint * 1.65 + vec3(0.28, 0.08, 0.06),
            smoothstep(0.26, 0.74, mare)
          );
          // 缕缕薄云轻掩血月表面，更具电影写实感
          surface *= (1.0 - cMask * 0.32);
          col = mix(col, surface, disc);
        }

        // 云隙稀疏寒星
        float star = hash(floor(d.xz * 540.0 + d.y * 360.0));
        if (star > 0.9985 && h > 0.16 && cMask < 0.38) {
          col += vec3(0.45, 0.56, 0.78) * (1.0 - cMask * 2.0);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}
