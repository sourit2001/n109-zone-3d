import * as THREE from 'three';

export interface WetGroundUniforms {
  uTime: { value: number };
  uWetness: { value: number };
  uRain: { value: number };
  uSkyVisTex: { value: THREE.DataTexture };
  uSkyVisBounds: { value: THREE.Vector4 };
}

export interface WetRainPuddleOptions {
  isRoad: boolean;
  puddleScale: number;
  rippleStrength: number;
  maxGlossRoughness: number;
}

export function enhanceMaterialWithRainPuddles(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  uniforms: WetGroundUniforms,
  opts: WetRainPuddleOptions
): void {
  const isRoadVal = opts.isRoad ? 1.0 : 0.0;
  mat.customProgramCacheKey = () =>
    `n109_wet_rain_${isRoadVal}_${opts.puddleScale.toFixed(2)}_${opts.maxGlossRoughness.toFixed(3)}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = uniforms.uTime;
    shader.uniforms['uWetness'] = uniforms.uWetness;
    shader.uniforms['uRain'] = uniforms.uRain;
    shader.uniforms['uSkyVisTex'] = uniforms.uSkyVisTex;
    shader.uniforms['uSkyVisBounds'] = uniforms.uSkyVisBounds;
    shader.uniforms['uIsRoad'] = { value: isRoadVal };
    shader.uniforms['uPuddleScale'] = { value: opts.puddleScale };
    shader.uniforms['uRippleStrength'] = { value: opts.rippleStrength };
    shader.uniforms['uMaxGloss'] = { value: opts.maxGlossRoughness };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;
        varying vec2 vWetUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wetWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wetWp = instanceMatrix * wetWp;
        #endif
        wetWp = modelMatrix * wetWp;
        vWetWorldPos = wetWp.xyz;
        #ifdef USE_UV
          vWetUv = uv;
        #else
          vWetUv = wetWp.xz * 0.05;
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWetness;
        uniform float uRain;
        uniform sampler2D uSkyVisTex;
        uniform vec4 uSkyVisBounds;
        uniform float uIsRoad;
        uniform float uPuddleScale;
        uniform float uRippleStrength;
        uniform float uMaxGloss;
        varying vec3 vWetWorldPos;
        varying vec2 vWetUv;

        float nycWetHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        vec2 nycWetHash22(vec2 p) {
          vec3 a = fract(p.xyx * vec3(123.34, 234.34, 345.65));
          a += dot(a, a + 34.45);
          return fract(vec2(a.x * a.y, a.y * a.z));
        }

        float nycWetNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = nycWetHash21(i);
          float b = nycWetHash21(i + vec2(1.0, 0.0));
          float c = nycWetHash21(i + vec2(0.0, 1.0));
          float d = nycWetHash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        // 复刻 Ground.ush NycPuddleMask：所有道路与地表共用连续的世界坐标水洼分布场
        float nycPuddleMask(vec2 wpXZ, float gutterBias) {
          float a = nycWetNoise(wpXZ * 0.045);
          float b = nycWetNoise(wpXZ * 0.16 + 3.7);
          float c = nycWetNoise(wpXZ * 0.52 + 7.1);
          float h = a * 0.52 + b * 0.33 + c * 0.15 + gutterBias * 0.32;
          float thr = mix(0.95, 0.55, clamp(uPuddleScale * uWetness, 0.0, 1.0));
          return smoothstep(thr, thr + 0.055, h);
        }

        // 复刻 Ground.ush NycRipples：双层错相雨滴同心波纹法线梯度
        vec2 nycRainRipples(vec2 wpXZ, float t) {
          vec2 grad = vec2(0.0);
          for (int k = 0; k < 2; k++) {
            float scale = k == 0 ? 1.85 : 2.95;
            vec2 p = wpXZ * scale + float(k) * 19.3;
            vec2 cell = floor(p);
            vec2 f = fract(p);
            vec2 rnd = nycWetHash22(cell + float(k) * 41.7);
            vec2 center = 0.25 + 0.5 * rnd;
            float phase = fract(t * (0.85 + 0.25 * rnd.x) + rnd.y * 6.2831);
            vec2 d = f - center;
            float dist = length(d) + 1e-4;
            float rad = phase * 0.48;
            float ring = exp(-abs(dist - rad) * 28.0) * sin((dist - rad) * 42.0) * (1.0 - phase);
            float isDropActive = step(0.42, rnd.x);
            grad += (d / dist) * ring * isDropActive;
          }
          return grad;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 svUvWet = clamp((vWetWorldPos.xz - uSkyVisBounds.xy) / uSkyVisBounds.zw, 0.0, 1.0);
        float skyVisWet = texture2D(uSkyVisTex, svUvWet).r;
        float wetGutter = uIsRoad > 0.5 ? pow(abs(fract(vWetUv.x) * 2.0 - 1.0), 3.0) : 0.0;
        float wetPuddle = nycPuddleMask(vWetWorldPos.xz, wetGutter);
        float wetFilm = clamp(uWetness * (0.72 + 0.28 * nycWetNoise(vWetWorldPos.xz * 0.14)), 0.0, 1.0);
        diffuseColor.rgb *= mix(0.46, 1.14, skyVisWet);
        diffuseColor.rgb *= mix(1.0, 0.64, wetFilm * (0.45 + 0.55 * uIsRoad));
        diffuseColor.rgb *= mix(1.0, 0.72, wetPuddle);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.42, 0.22, uIsRoad), wetFilm * 0.65);
        roughnessFactor = mix(roughnessFactor, max(uMaxGloss, 0.04), wetPuddle);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float camDistWet = length(cameraPosition - vWetWorldPos);
        float rippleFadeWet = smoothstep(160.0, 20.0, camDistWet) * uRain;
        vec2 ripGrad = nycRainRipples(vWetWorldPos.xz, uTime) * rippleFadeWet;
        vec3 upViewWet = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 ripPerturbView = (viewMatrix * vec4(-ripGrad.x * uRippleStrength, 0.0, -ripGrad.y * uRippleStrength, 0.0)).xyz;
        normal = normalize(mix(normal, normalize(upViewWet + ripPerturbView), wetPuddle * 0.85));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uIsRoad > 0.5) {
          vec3 viewDirWet = normalize(cameraPosition - vWetWorldPos);
          float fresWet = pow(1.0 - max(dot(vec3(0.0, 1.0, 0.0), viewDirWet), 0.0), 2.8);
          float glintNoise = nycWetNoise(vec2(vWetWorldPos.x * 0.11, vWetWorldPos.z * 0.11 + uTime * 0.04));
          vec3 cityReflectTint = mix(vec3(0.18, 0.36, 0.58), vec3(0.58, 0.40, 0.22), smoothstep(0.42, 0.72, glintNoise));
          totalEmissiveRadiance += cityReflectTint * wetPuddle * fresWet * (0.28 + 0.18 * uWetness) * mix(0.45, 1.15, skyVisWet);
        }`
      );
  };
}
