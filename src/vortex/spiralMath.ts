export interface SpiralRig {
  axisX: number;
  axisY: number;
  radius: number;
  angleStep: number;
  depthStep: number;
  z0: number;
  tilt: number;
  theta0: number;
  direction: number;
  fov: number;
}

export const WIDE_RIG: SpiralRig = {
  axisX: 1.6,
  axisY: -0.45,
  radius: 2.8,
  angleStep: 0.8,
  depthStep: 1.35,
  z0: -5.4,
  tilt: 0.86,
  theta0: 2.75,
  direction: -1,
  fov: 50,
};

export const TALL_RIG: SpiralRig = {
  axisX: 0.16,
  axisY: -0.18,
  radius: 1.52,
  angleStep: 0.82,
  depthStep: 1.45,
  z0: -6.5,
  tilt: 0.9,
  theta0: 1.85,
  direction: -1,
  fov: 60,
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function selectRig(width: number, height: number): SpiralRig {
  const aspect = height > 0 ? width / height : 1;
  return aspect < 0.85 ? TALL_RIG : WIDE_RIG;
}

export function computeScrollProgress(
  rectTop: number,
  mainHeight: number,
  pinHeight: number,
  count = 14
): number {
  const span = mainHeight - pinHeight;
  if (span <= 0) return 0;
  return clamp(-rectTop / span, 0, 1) * (count - 1);
}

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function computeCardSlot(index: number, disp: number, count = 14): number {
  let x = mod(index - disp, count);
  if (x > 11.5) x -= count;
  return x;
}

export interface CardPose {
  slot: number;
  angle: number;
  x: number;
  y: number;
  z: number;
  normal: [number, number, number];
  curvature: number;
  alpha: number;
  fog: number;
}

export function computeCardPose(params: {
  index: number;
  disp: number;
  warp: number;
  spin: number;
  hover: number;
  openProgress: number;
  openAmount: number;
  rig: SpiralRig;
  count?: number;
}): CardPose {
  const count = params.count ?? 14;
  const { disp, warp, spin, hover, openProgress, openAmount, rig } = params;
  const X = computeCardSlot(params.index, disp, count);
  const U =
    rig.theta0 +
    rig.direction * X * rig.angleStep * (1 - warp * 0.06) +
    spin;
  const z = rig.z0 - X * rig.depthStep * (1 + warp * 0.2);
  const cosU = Math.cos(U);
  const sinU = Math.sin(U);

  const x = rig.axisX + rig.radius * cosU - cosU * hover * 0.32;
  const y = rig.axisY + rig.radius * sinU - sinU * hover * 0.32;
  const zHover = z + hover * 0.3;

  const nz = rig.tilt * (1 + hover * 0.35);
  const nLen = Math.hypot(-cosU, -sinU, nz) || 1;
  const normal: [number, number, number] = [
    -cosU / nLen,
    -sinU / nLen,
    nz / nLen,
  ];

  const curvature =
    0.42 *
    (1 + warp * 0.9) *
    (1 - hover * 0.25) *
    (1 - smoothstep(0.12, 0.85, openProgress));

  const back = smoothstep(1.5, 11, X);
  const frontFade =
    smoothstep(-0.95, -0.25, X) *
    (1 - back * 0.9) *
    (1 - smoothstep(9.5, 11.3, X));
  const dim = 1 - openAmount * (1 - openProgress) * 0.6;
  const alpha = (frontFade + (1 - frontFade) * openProgress) * dim;
  const fog = Math.min(
    1,
    back * 0.35 * (1 - openProgress) + openAmount * (1 - openProgress) * 0.6
  );

  return {
    slot: X,
    angle: U,
    x,
    y,
    z: zHover,
    normal,
    curvature,
    alpha,
    fog,
  };
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export interface ParsedStat {
  prefix: string;
  target: number;
  decimals: number;
  suffix: string;
  verbatim?: string;
}

export function parseStatValue(raw: string): ParsedStat {
  if (/^[A-Za-z]+\d+$/.test(raw) || /^\d+-[A-Za-z]+$/.test(raw)) {
    return { prefix: '', target: 0, decimals: 0, suffix: '', verbatim: raw };
  }
  const match = raw.match(/^([^0-9.-]*)(-?\d+(?:\.\d+)?)(.*)$/);
  if (!match) {
    return { prefix: '', target: 0, decimals: 0, suffix: '', verbatim: raw };
  }
  const numStr = match[2];
  const dotIdx = numStr.indexOf('.');
  const decimals = dotIdx >= 0 ? numStr.length - dotIdx - 1 : 0;
  return {
    prefix: match[1],
    target: parseFloat(numStr),
    decimals,
    suffix: match[3],
  };
}

export function formatStatAtProgress(parsed: ParsedStat, t: number): string {
  if (parsed.verbatim !== undefined) {
    return parsed.verbatim;
  }
  const eased = easeOutCubic(clamp(t, 0, 1));
  const current = parsed.target * eased;
  const numText =
    parsed.decimals > 0
      ? current.toFixed(parsed.decimals)
      : String(Math.round(current));
  return `${parsed.prefix}${numText}${parsed.suffix}`;
}
