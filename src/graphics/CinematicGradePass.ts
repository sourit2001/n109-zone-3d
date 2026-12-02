import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export function createCinematicGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uSaturation: { value: 0.89 },
      uVignette: { value: 0.22 },
      uGrain: { value: 0.015 },
      uChroma: { value: 0.00075 },
      uAnamorphic: { value: 0.14 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uSaturation;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uChroma;
      uniform float uAnamorphic;
      varying vec2 vUv;

      float filmHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float brightStreakSample(vec2 uv) {
        vec3 s = texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        return smoothstep(0.76, 1.0, lum);
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered);
        vec2 radialDir = dist > 1e-4 ? centered / dist : vec2(0.0);
        float chromaAmt = pow(dist, 2.0) * uChroma;

        vec4 baseSample = texture2D(tDiffuse, vUv);
        float r = texture2D(tDiffuse, vUv + radialDir * chromaAmt).r;
        float g = baseSample.g;
        float b = texture2D(tDiffuse, vUv - radialDir * chromaAmt).b;
        vec3 col = vec3(r, g, b);

        // 1. 轻度横向变形宽银幕冷蓝眩光 (Blue Hour anamorphic streak)
        float flare =
          brightStreakSample(vUv - vec2(0.022, 0.0)) * 0.18 +
          brightStreakSample(vUv - vec2(0.010, 0.0)) * 0.28 +
          brightStreakSample(vUv) * 0.16 +
          brightStreakSample(vUv + vec2(0.010, 0.0)) * 0.28 +
          brightStreakSample(vUv + vec2(0.022, 0.0)) * 0.18;
        col += vec3(0.32, 0.55, 0.95) * flare * uAnamorphic;

        // 2. 轻微压低过饱和荧光感
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum), col, uSaturation);

        // 3. Blue Hour 冷靛暗部 + #ffb066 琥珀暖金高光分离色调
        vec3 shadowTint = vec3(0.92, 0.96, 1.06);
        vec3 highlightTint = vec3(1.04, 0.99, 0.93);
        float hlMask = smoothstep(0.22, 0.84, lum);
        col *= mix(shadowTint, highlightTint, hlMask);

        // 4. 柔和 S 型电影对比曲线
        vec3 sCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, sCurve, 0.15);

        // 5. 边角暗角与细腻动态胶片颗粒
        float vig = 1.0 - smoothstep(0.36, 0.92, dist) * uVignette;
        col *= vig;

        float grain = (filmHash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 71.0) - 0.5) * uGrain;
        col = clamp(col + grain, 0.0, 1.0);

        gl_FragColor = vec4(col, baseSample.a);
      }
    `
  });
}
