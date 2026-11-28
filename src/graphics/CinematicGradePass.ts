import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export function createCinematicGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uSaturation: { value: 0.91 },
      uVignette: { value: 0.20 },
      uGrain: { value: 0.015 },
      uChroma: { value: 0.00075 }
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
      varying vec2 vUv;

      float filmHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

        // 1. 轻微降低塑料霓虹过饱和度 (NOTES.md 8.5% 减饱和度经验)
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum), col, uSaturation);

        // 2. 电影级冷青暗部 + 暖香槟高光分离色调
        vec3 shadowTint = vec3(0.95, 0.98, 1.04);
        vec3 highlightTint = vec3(1.03, 1.00, 0.96);
        float hlMask = smoothstep(0.25, 0.85, lum);
        col *= mix(shadowTint, highlightTint, hlMask);

        // 3. 柔和 S 型电影对比曲线
        vec3 sCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, sCurve, 0.14);

        // 4. 边角暗角与低频微胶片颗粒
        float vig = 1.0 - smoothstep(0.38, 0.92, dist) * uVignette;
        col *= vig;

        float grain = (filmHash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 71.0) - 0.5) * uGrain;
        col = clamp(col + grain, 0.0, 1.0);

        gl_FragColor = vec4(col, baseSample.a);
      }
    `
  });
}
