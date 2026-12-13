export const BG_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

export const BG_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec2 uResolution;
  uniform vec2 uCorePixel;
  uniform vec3 uStage;
  uniform vec3 uAccent;
  uniform float uSpin;
  uniform float uDisp;
  uniform float uTravel;
  uniform float uOpen;
  uniform float uTime;
  uniform float uLightMode;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 p = (gl_FragCoord.xy - uCorePixel) / max(uResolution.y, 1.0);
    float r = length(p);
    float a = atan(p.y, p.x);
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    float vignette = smoothstep(1.3, 0.15, length((vUv - 0.5) * vec2(aspect, 1.0)));
    float S = uSpin * 2.0 + uDisp * 0.15;
    float rayWave = (0.5 + 0.5 * sin(9.0 * a + 2.0 * S)) * (0.5 + 0.5 * sin(23.0 * a - 3.0 * S + 1.7));
    float rays = pow(rayWave, 3.0) * exp(-2.4 * r) * smoothstep(0.0, 0.14, r);

    float ringWave = 1.0 - abs(fract(log(r + 0.001) * 2.4 - uTravel) - 0.5) * 2.0;
    float rings = pow(max(ringWave, 0.0), 22.0) * smoothstep(0.06, 0.35, r) * exp(-1.1 * r);

    float halo = exp(-5.2 * r);
    float core = exp(-260.0 * r * r);
    vec3 tint = mix(vec3(1.0, 0.96, 0.95), uAccent, 0.5);

    vec3 col;
    if (uLightMode < 0.5) {
      col = uStage * mix(0.5, 1.0, vignette)
          + tint * (halo * 0.26 + rays * 0.15)
          + vec3(1.0) * rings * 0.04
          + vec3(1.0, 0.97, 0.96) * core * 0.72;
      col *= (1.0 - uOpen * 0.6);
    } else {
      col = uStage * mix(0.9, 1.0, vignette);
      col = mix(col, mix(vec3(1.0), uAccent, 0.2), halo * 0.3);
      col += vec3(1.0) * (rays * 0.09 + core * 0.3);
      col -= vec3(0.025 * rings);
      col = mix(col, vec3(0.955, 0.95, 0.94), uOpen * 0.55);
    }

    float grainAmp = uLightMode < 0.5 ? 0.04 : 0.028;
    float noise = (hash12(gl_FragCoord.xy + fract(uTime) * 137.0) - 0.5) * grainAmp;
    col = clamp(col + noise, 0.0, 1.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const CARD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CARD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform vec3 uCardColor;
  uniform vec3 uStageColor;
  uniform vec3 uCoreWorld;
  uniform vec3 uLitColor;
  uniform float uAlpha;
  uniform float uFog;
  uniform float uGlint;
  uniform float uHover;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 cardCoord = (vUv - 0.5) * vec2(2.5, 1.5625);
    float d = sdRoundBox(cardCoord, vec2(1.25, 0.78125), 0.085);
    float fw = max(fwidth(d), 0.001);
    float cov = 1.0 - smoothstep(-fw * 0.6, fw * 0.6, d);
    if (cov < 0.002) discard;

    vec3 frontCol = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : uCardColor;
    vec3 col = gl_FrontFacing ? frontCol : uCardColor * 0.58;

    vec3 N = normalize(vWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    col *= (0.84 + 0.16 * facing);

    float edgeGlow = smoothstep(-0.05, 0.0, d);
    float fresnel = pow(1.0 - facing, 3.0);
    vec3 L = normalize(uCoreWorld - vWorldPos);
    float lambert = max(dot(N, L), 0.0);
    col += uLitColor * (edgeGlow * 0.3 + fresnel * 0.22) * (0.35 + lambert);

    if (uGlint > -0.4 && uGlint < 1.6) {
      float g = vUv.x * 0.85 + vUv.y * 0.4 - uGlint;
      col += uLitColor * 0.2 * exp(-60.0 * g * g);
    }

    col += uHover * 0.035;
    col = mix(col, uStageColor, uFog);

    gl_FragColor = vec4(col, cov * uAlpha);
  }
`;
