import { CHARGE, DURATION, type Hand, isPointing, type Point, type Spell, type Waza } from "./gestures";

type Rgb = `${number},${number},${number}`;

export type Stage = {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  now: number;
  /** 画面の揺れと閃光を抑える（OS の「視差効果を減らす」設定） */
  calm: boolean;
};

const AO: Rgb = "40,110,255";
const AKA: Rgb = "255,45,40";
const MURASAKI: Rgb = "165,60,255";
const KI: Rgb = "110,215,255";
const GENKI: Rgb = "90,170,255";
const REI: Rgb = "40,190,255";
const RAI: Rgb = "120,135,255";
const WHITE: Rgb = "255,255,255";

const TAU = Math.PI * 2;

/** 0〜1 に収まる進み具合 */
const progress = (elapsed: number, from: number, to: number) => Math.min(1, Math.max(0, (elapsed - from) / (to - from)));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeIn = (p: number) => p ** 3;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/** 番号ごとに決まった乱数。粒の状態を持たずに、毎フレーム同じ配置を計算できる。 */
const noise = (seed: number) => {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
};

const onCircle = (center: Point, radius: number, angle: number): Point => ({
  x: center.x + Math.cos(angle) * radius,
  y: center.y + Math.sin(angle) * radius,
});

export function drawWaza(stage: Stage, waza: Waza, hands: Hand[]) {
  const elapsed = "start" in waza ? stage.now - waza.start : 0;

  switch (waza.kind) {
    case "idle":
      return drawFingertipOrbs(stage, hands);
    case "charge":
      return drawCharge[waza.spell](stage, waza.at, waza.size, progress(elapsed, 0, CHARGE[waza.spell]));
    case "kamehameha":
      return drawKamehameha(stage, waza.at, waza.size, elapsed);
    case "genkidama":
      return drawGenkidama(stage, waza.at, waza.size, elapsed);
    case "reigan":
      return drawReigan(stage, waza.at, waza.size, elapsed);
    case "chidori":
      return drawChidori(stage, waza.at, waza.size, elapsed);
    case "murasaki":
      return drawMurasaki(stage, waza.at, waza.size, elapsed);
    case "domain":
      return drawSpace(stage, waza.at, elapsed);
  }
}

/** 画面の揺れ幅（px） */
export function shakeOf(waza: Waza, now: number): number {
  const elapsed = "start" in waza ? now - waza.start : 0;

  switch (waza.kind) {
    case "charge":
      return 4 * progress(elapsed, 0, CHARGE[waza.spell]);
    case "kamehameha":
      return 18 * (1 - progress(elapsed, 1200, DURATION.kamehameha));
    case "genkidama":
      return 20 * progress(elapsed, 0, GENKI_IMPACT) * (1 - progress(elapsed, 1900, DURATION.genkidama));
    case "reigan":
      return elapsed < REIGAN_IMPACT ? 0 : 20 * (1 - progress(elapsed, REIGAN_IMPACT, 1200));
    case "chidori":
      return 20 * (1 - progress(elapsed, 200, 1100));
    case "murasaki":
      return 16 * progress(elapsed, 900, 2000) * (1 - progress(elapsed, 2400, DURATION.murasaki));
    default:
      return 0;
  }
}

function drawFingertipOrbs(stage: Stage, hands: Hand[]) {
  const pointing = hands.filter(isPointing);
  if (pointing.length === 0) return;

  dim(stage, 0.45);

  for (const hand of pointing) {
    const at = { x: hand.indexTip.x, y: hand.indexTip.y - hand.size * 0.35 };
    const radius = hand.size * 0.26;

    // 蒼は引き寄せる力、赫は弾く力なので、粒の流れる向きを逆にする。
    if (hand.side === "left") {
      streaks(stage, at, AO, { count: 46, from: radius * 5, to: radius, speed: 0.9, twist: 2.2 });
      orb(stage, at, radius, AO);
      label(stage, "蒼", at, radius, AO);
    } else {
      streaks(stage, at, AKA, { count: 46, from: radius, to: radius * 5, speed: 1.3, twist: 0.3 });
      orb(stage, at, radius, AKA);
      label(stage, "赫", at, radius, AKA);
    }
  }
}

const drawCharge: Record<Spell, (stage: Stage, at: Point, size: number, power: number) => void> = {
  kamehameha: chargeKamehameha,
  genkidama: chargeGenkidama,
  reigan: chargeReigan,
  chidori: chargeChidori,
};

function chargeKamehameha(stage: Stage, at: Point, size: number, power: number) {
  const radius = size * mix(0.12, 0.55, power);

  dim(stage, mix(0.3, 0.65, power));
  rays(stage, at, KI, { count: 14, length: size * mix(1, 7, power), alpha: 0.35 * power, spin: 0.25 });
  streaks(stage, at, KI, { count: 70, from: size * 4, to: radius, speed: mix(0.7, 1.8, power), twist: 1 });
  orb(stage, at, radius, KI);
}

function drawKamehameha(stage: Stage, at: Point, size: number, elapsed: number) {
  const reach = Math.max(stage.width, stage.height);
  const fade = 1 - progress(elapsed, 1400, DURATION.kamehameha);
  const pulse = 1 + 0.04 * Math.sin(stage.now / 25);
  const radius = mix(size * 0.55, reach * 0.4, easeOut(progress(elapsed, 0, 320))) * pulse * mix(0.6, 1, fade);

  dim(stage, 0.7 * fade);
  rays(stage, at, KI, { count: 34, length: reach * 1.3, alpha: 0.5 * fade, spin: 0.5 });
  glow(stage, at, radius * 1.9, "30,110,255", 0.9 * fade);

  const { ctx } = stage;
  const beam = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
  beam.addColorStop(0, `rgba(255,255,255,${fade})`);
  beam.addColorStop(0.55, `rgba(240,252,255,${fade})`);
  beam.addColorStop(0.8, `rgba(${KI},${0.85 * fade})`);
  beam.addColorStop(1, `rgba(${KI},0)`);
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, stage.width, stage.height);

  for (let i = 0; i < 4; i++) {
    const phase = (elapsed / 520 + i / 4) % 1;
    ring(stage, at, mix(radius * 0.5, reach, phase), KI, (1 - phase) * 0.8 * fade, size * 0.12 * (1 + phase * 3));
  }

  streaks(stage, at, WHITE, { count: 90, from: radius * 0.6, to: reach, speed: 2.4, twist: 0, alpha: fade });
  flash(stage, 1 - progress(elapsed, 0, 260));
}

/** 元気玉が画面いっぱいになる時刻 */
const GENKI_IMPACT = 1100;

/** 上げた両手の上に、下の端が触れる位置と大きさ */
function genkidamaAbove({ height }: Stage, hands: Point, size: number, power: number) {
  const radius = height * mix(0.08, 0.5, power);

  return { center: { x: hands.x, y: hands.y - size * 0.7 - radius }, radius };
}

function chargeGenkidama(stage: Stage, at: Point, size: number, power: number) {
  const { center, radius } = genkidamaAbove(stage, at, size, power);
  const reach = Math.hypot(stage.width, stage.height);

  dim(stage, mix(0.3, 0.6, power));
  // 世界中から元気が集まる技なので、画面の外から光を寄せる。
  streaks(stage, center, "170,225,255", { count: 150, from: reach * 1.2, to: radius, speed: 0.45, twist: 0.25 });
  genkiBall(stage, center, radius, 1);
}

function drawGenkidama(stage: Stage, at: Point, size: number, elapsed: number) {
  const { width, height } = stage;
  const above = genkidamaAbove(stage, at, size, 1);
  const fall = easeIn(progress(elapsed, 0, GENKI_IMPACT));
  const fade = 1 - progress(elapsed, 1900, DURATION.genkidama);
  const center = { x: mix(above.center.x, width / 2, fall), y: mix(above.center.y, height / 2, fall) };
  const reach = Math.hypot(width, height);

  dim(stage, 0.6 * fade);
  genkiBall(stage, center, mix(above.radius, reach, fall), fade);
  rays(stage, center, WHITE, { count: 30, length: reach, alpha: 0.5 * fall * fade ** 3, spin: 0.3 });
  streaks(stage, center, GENKI, { count: 110, from: 0, to: reach, speed: 1.6, twist: 0, alpha: fall * fade });
}

function genkiBall(stage: Stage, at: Point, radius: number, alpha: number) {
  const { ctx, now } = stage;

  glow(stage, at, radius * 1.9, GENKI, 0.9 * alpha);

  const body = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
  body.addColorStop(0, `rgba(255,255,255,${alpha})`);
  body.addColorStop(0.55, `rgba(225,244,255,${0.97 * alpha})`);
  body.addColorStop(0.88, `rgba(130,205,255,${0.95 * alpha})`);
  body.addColorStop(1, `rgba(60,140,255,${0.9 * alpha})`);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineWidth = radius * 0.02;
  ctx.strokeStyle = `rgba(255,255,255,${0.55 * alpha})`;
  for (let i = 0; i < 9; i++) {
    const start = now / (500 + i * 70) + noise(i) * TAU;
    ctx.beginPath();
    ctx.ellipse(at.x, at.y, radius * mix(0.7, 0.97, noise(i + 5)), radius * mix(0.25, 0.9, noise(i + 9)), noise(i + 4) * TAU, start, start + 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

/** 霊丸がカメラに当たる時刻 */
const REIGAN_IMPACT = 380;

function chargeReigan(stage: Stage, at: Point, size: number, power: number) {
  const radius = size * mix(0.08, 0.34, power);

  dim(stage, mix(0.3, 0.6, power));
  streaks(stage, at, REI, { count: 60, from: size * 3, to: radius, speed: 1.5, twist: 0.6 });
  orb(stage, at, radius, REI);
  if (power === 1) ring(stage, at, radius * (1.6 + 0.25 * Math.sin(stage.now / 60)), REI, 0.8, size * 0.03);
}

function drawReigan(stage: Stage, at: Point, size: number, elapsed: number) {
  const reach = Math.hypot(stage.width, stage.height);
  const flight = easeIn(progress(elapsed, 0, REIGAN_IMPACT));
  const after = progress(elapsed, REIGAN_IMPACT, DURATION.reigan);

  dim(stage, 0.7 * (1 - after));
  rays(stage, at, REI, { count: 40, length: reach, alpha: 0.7 * (1 - after) ** 3, spin: 0.2 });

  if (after === 0) return orb(stage, at, mix(size * 0.34, reach * 0.8, flight), REI);

  // 弾はカメラを通り抜けたので、あとには衝撃波だけを残す。
  for (const delay of [0, 0.14, 0.3]) {
    const phase = easeOut(progress(after, delay, delay + 0.6));
    ring(stage, at, reach * phase, REI, (1 - phase) * 0.9, size * mix(0.7, 0.1, phase));
  }
  streaks(stage, at, REI, { count: 80, from: size, to: reach, speed: 2.2, twist: 0, alpha: 1 - after });
  flash(stage, 1 - progress(elapsed, REIGAN_IMPACT, REIGAN_IMPACT + 260));
}

function chargeChidori(stage: Stage, at: Point, size: number, power: number) {
  dim(stage, mix(0.4, 0.72, power));
  lightning(stage, at, RAI, { count: Math.round(mix(8, 26, power)), length: size * mix(1.2, 4, power), alpha: 1 });
  streaks(stage, at, RAI, { count: 40, from: size * 0.3, to: size * mix(1.5, 4, power), speed: 2.2, twist: 0.6 });
  orb(stage, at, size * mix(0.14, 0.34, power), RAI);
}

function drawChidori(stage: Stage, at: Point, size: number, elapsed: number) {
  const reach = Math.hypot(stage.width, stage.height);
  const fade = 1 - progress(elapsed, 900, DURATION.chidori);
  const burst = easeOut(progress(elapsed, 0, 260));

  dim(stage, 0.8 * fade);
  glow(stage, at, reach * 0.8 * burst, RAI, 0.8 * fade);
  lightning(stage, at, RAI, { count: 16, length: reach * 0.3 * burst, alpha: fade });
  lightning(stage, at, RAI, { count: 14, length: reach * burst, alpha: fade });
  streaks(stage, at, WHITE, { count: 90, from: size * 0.5, to: reach, speed: 2.8, twist: 0, alpha: fade });
  orb(stage, at, size * mix(0.34, 1, burst), RAI, fade);
  flash(stage, 1 - progress(elapsed, 0, 220));
}

function drawMurasaki(stage: Stage, at: Point, size: number, elapsed: number) {
  const reach = Math.max(stage.width, stage.height);
  const fade = 1 - progress(elapsed, 2400, DURATION.murasaki);

  dim(stage, 0.8 * fade);

  if (elapsed < 900) {
    const p = progress(elapsed, 0, 900);
    const spread = size * 1.1 * (1 - easeIn(p));
    const angle = Math.PI + easeIn(p) * TAU * 2;

    streaks(stage, at, MURASAKI, { count: 50, from: size * 4, to: size * 0.2, speed: 1.6, twist: 2.5, alpha: p });
    orb(stage, onCircle(at, spread, angle), size * 0.3, AO);
    orb(stage, onCircle(at, spread, angle + Math.PI), size * 0.3, AKA);
    return;
  }

  const gather = easeOut(progress(elapsed, 900, 1300));
  const fire = easeIn(progress(elapsed, 1600, 2400));
  const radius = mix(size * 0.2, size * 0.75, gather) + fire * reach;

  rays(stage, at, MURASAKI, { count: 22, length: reach, alpha: 0.4 * gather * fade, spin: -0.4 });
  streaks(stage, at, MURASAKI, { count: 80, from: radius, to: radius + size * 5, speed: 1.8, twist: 0.8, alpha: fade });
  orb(stage, at, radius, MURASAKI, fade);
  bolts(stage, at, radius * 1.7, 9, fade);
  flash(stage, 1 - progress(elapsed, 900, 1150));
}

function drawSpace(stage: Stage, from: Point, elapsed: number) {
  const { ctx, width, height, now } = stage;
  const reach = Math.hypot(width, height);
  const open = easeIn(progress(elapsed, 0, 900));
  const fade = 1 - progress(elapsed, DURATION.domain - 700, DURATION.domain);
  // カメラの前の人は中央に映るので、頭の後ろから輪がはみ出す大きさにする。
  const hole = { x: width / 2, y: height * 0.42 };
  const radius = height * 0.32;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.beginPath();
  ctx.arc(from.x, from.y, open * reach, 0, TAU);
  ctx.clip();

  ctx.fillStyle = "#01020a";
  ctx.fillRect(0, 0, width, height);

  ctx.translate(hole.x, hole.y);
  ctx.rotate(now / 60000);
  ctx.drawImage(starfield(), -reach, -reach, reach * 2, reach * 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  glow(stage, { x: width * 0.16, y: height * 0.7 }, height * 0.8, "40,50,190", 0.5 * fade);
  glow(stage, { x: width * 0.86, y: height * 0.24 }, height * 0.75, "120,40,190", 0.45 * fade);

  // 無量空処は情報が際限なく流れ込む技なので、白い線を中心から手前へ走らせ続ける。
  streaks(stage, hole, "215,230,255", { count: 130, from: radius * 1.1, to: reach, speed: 0.55, twist: 0.12, alpha: fade });

  blackHole(stage, hole, radius, fade);
  ctx.restore();

  if (open < 1) ring(stage, from, open * reach, "190,210,255", 1, height * 0.012);
}

function blackHole(stage: Stage, at: Point, radius: number, alpha: number) {
  const { ctx } = stage;

  glow(stage, at, radius * 2.8, "120,160,255", 0.7 * alpha);
  ring(stage, at, radius * 1.06, WHITE, alpha, radius * 0.09);

  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(at.x, at.y);
  ctx.rotate(-0.16);
  ctx.scale(1, 0.13);
  for (const [scale, rgb, strength] of [[3.1, "70,90,255", 0.5], [2.5, "150,180,255", 0.7], [1.9, WHITE, 0.95]] as const) {
    const disk = ctx.createRadialGradient(0, 0, radius * 0.7, 0, 0, radius * scale);
    disk.addColorStop(0, `rgba(${rgb},${strength * alpha})`);
    disk.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(0, 0, radius * scale, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

let stars: HTMLCanvasElement | undefined;

function starfield(): HTMLCanvasElement {
  if (stars) return stars;

  stars = document.createElement("canvas");
  stars.width = stars.height = 2048;
  const ctx = stars.getContext("2d")!;

  for (let i = 0; i < 2600; i++) {
    const size = 0.5 + noise(i + 0.3) ** 8 * 3.2;
    ctx.fillStyle = `hsla(${mix(200, 285, noise(i + 0.7))},80%,88%,${mix(0.25, 1, noise(i + 0.9))})`;
    ctx.beginPath();
    ctx.arc(noise(i) * 2048, noise(i + 0.5) * 2048, size, 0, TAU);
    ctx.fill();
  }

  return stars;
}

function dim({ ctx, width, height }: Stage, alpha: number) {
  ctx.fillStyle = `rgba(3,5,18,${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

function flash({ ctx, width, height, calm }: Stage, alpha: number) {
  ctx.fillStyle = `rgba(255,255,255,${calm ? 0 : alpha})`;
  ctx.fillRect(0, 0, width, height);
}

function glow({ ctx }: Stage, at: Point, radius: number, rgb: Rgb, alpha: number) {
  const light = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
  light.addColorStop(0, `rgba(${rgb},${alpha})`);
  light.addColorStop(0.4, `rgba(${rgb},${alpha * 0.35})`);
  light.addColorStop(1, `rgba(${rgb},0)`);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = light;
  ctx.fillRect(at.x - radius, at.y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function orb(stage: Stage, at: Point, radius: number, rgb: Rgb, alpha = 1) {
  const { ctx, now } = stage;
  const flicker = 1 + 0.05 * Math.sin(now / 37) + 0.03 * Math.sin(now / 13);

  glow(stage, at, radius * 4.5 * flicker, rgb, 0.55 * alpha);

  const core = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius * 1.15 * flicker);
  core.addColorStop(0, `rgba(255,255,255,${alpha})`);
  core.addColorStop(0.35, `rgba(255,255,255,${0.95 * alpha})`);
  core.addColorStop(0.7, `rgba(${rgb},${0.95 * alpha})`);
  core.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius * 1.15 * flicker, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const start = now / (170 + i * 40) + noise(i) * TAU;
    ctx.strokeStyle = `rgba(${rgb},${0.8 * alpha})`;
    ctx.lineWidth = radius * 0.05;
    ctx.beginPath();
    ctx.ellipse(at.x, at.y, radius * (1.1 + i * 0.13), radius * (0.5 + noise(i + 9) * 0.6), noise(i + 4) * TAU, start, start + 1.7);
    ctx.stroke();
  }
  ctx.restore();
}

type Flow = { count: number; from: number; to: number; speed: number; twist: number; alpha?: number };

/** 中心からの距離 from から to へ流れ続ける光の筋 */
function streaks({ ctx, now, height }: Stage, center: Point, rgb: Rgb, { count, from, to, speed, twist, alpha = 1 }: Flow) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";

  for (let i = 0; i < count; i++) {
    const phase = ((now / 1000) * speed * mix(0.6, 1.3, noise(i + 0.1)) + noise(i)) % 1;
    const tail = Math.max(0, phase - 0.09);
    const angle = noise(i + 0.4) * TAU;

    const head = onCircle(center, mix(from, to, phase), angle + phase * twist);
    const end = onCircle(center, mix(from, to, tail), angle + tail * twist);

    ctx.strokeStyle = `rgba(${rgb},${Math.sin(phase * Math.PI) * alpha})`;
    ctx.lineWidth = (height / 720) * mix(1, 3.5, noise(i + 0.8));
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();
  }

  ctx.restore();
}

type Rays = { count: number; length: number; alpha: number; spin: number };

function rays({ ctx, now }: Stage, center: Point, rgb: Rgb, { count, length, alpha, spin }: Rays) {
  const light = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, length);
  light.addColorStop(0, `rgba(${rgb},${alpha})`);
  light.addColorStop(1, `rgba(${rgb},0)`);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = light;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const angle = noise(i + 0.2) * TAU + (now / 1000) * spin * mix(0.5, 1.5, noise(i + 0.6));
    const width = mix(0.01, 0.07, noise(i + 0.35));
    const left = onCircle(center, length, angle - width);
    const right = onCircle(center, length, angle + width);

    ctx.moveTo(center.x, center.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
  }
  ctx.fill();
  ctx.restore();
}

function ring({ ctx }: Stage, at: Point, radius: number, rgb: Rgb, alpha: number, lineWidth: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = `rgba(${rgb},${alpha})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function bolts({ ctx, now }: Stage, at: Point, reach: number, count: number, alpha: number) {
  const beat = Math.floor(now / 70);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";
  for (let i = 0; i < count; i++) {
    const seed = beat * 31 + i * 7;
    const angle = noise(seed) * TAU;

    ctx.beginPath();
    for (let joint = 0; joint <= 6; joint++) {
      const sway = (noise(seed + joint + 0.5) - 0.5) * 0.5;
      const point = onCircle(at, mix(reach * 0.45, reach * 1.25, joint / 6), angle + sway);
      ctx.lineTo(point.x, point.y);
    }

    ctx.strokeStyle = `rgba(${MURASAKI},${0.7 * alpha})`;
    ctx.lineWidth = reach * 0.035;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,240,255,${alpha})`;
    ctx.lineWidth = reach * 0.01;
    ctx.stroke();
  }
  ctx.restore();
}

type Lightning = { count: number; length: number; alpha: number };

/** 中心から四方へ伸びて、途中で枝分かれする稲妻 */
function lightning({ ctx, now, height }: Stage, center: Point, rgb: Rgb, { count, length, alpha }: Lightning) {
  const beat = Math.floor(now / 60);

  const trace = (from: Point, angle: number, reach: number, seed: number) => {
    const joints = Array.from({ length: 9 }, (_, i): Point => {
      const along = onCircle(from, (reach * i) / 8, angle);
      const sway = i === 0 ? 0 : (noise(seed + i * 1.7) - 0.5) * reach * 0.2;
      return onCircle(along, sway, angle + Math.PI / 2);
    });

    ctx.moveTo(from.x, from.y);
    for (const joint of joints) ctx.lineTo(joint.x, joint.y);

    return joints;
  };

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const seed = beat * 31 + i * 7;
    const angle = noise(seed) * TAU;
    const reach = length * mix(0.35, 1, noise(seed + 0.3));

    const trunk = trace(center, angle, reach, seed + 0.5);
    trace(trunk[4]!, angle + (noise(seed + 0.6) - 0.5) * 1.8, reach * 0.4, seed + 0.8);
  }

  for (const [width, color] of [[0.02, `rgba(${rgb},${0.3 * alpha})`], [0.008, `rgba(${rgb},${0.8 * alpha})`], [0.003, `rgba(255,255,255,${alpha})`]] as const) {
    ctx.lineWidth = height * width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.restore();
}

function label({ ctx }: Stage, text: string, orbAt: Point, radius: number, rgb: Rgb) {
  ctx.save();
  ctx.font = `800 ${radius * 2.2}px "Shippori Mincho B1", serif`;
  ctx.textAlign = "center";
  ctx.lineWidth = radius * 0.3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = `rgb(${rgb})`;
  ctx.fillStyle = "#fff";
  ctx.strokeText(text, orbAt.x, orbAt.y - radius * 2.2);
  ctx.fillText(text, orbAt.x, orbAt.y - radius * 2.2);
  ctx.restore();
}
