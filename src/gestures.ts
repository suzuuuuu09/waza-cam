import type { HandLandmarkerResult, Landmark } from "@mediapipe/tasks-vision";

export type Point = { x: number; y: number };
export type Pose = "open" | "down" | "point" | "gun" | "crossed" | "other";

export type Hand = {
  pose: Pose;
  side: "left" | "right";
  palm: Point;
  indexTip: Point;
  /** 手首から中指の付け根までの長さ（px）。カメラに近づくほど大きくなる。 */
  size: number;
  /** 手のひらの高さ。画面の上端が 0、下端が 1。 */
  level: number;
};

type Grip = { at: Point; size: number };

/** 構えて溜めてから放つ技 */
export type Spell = "kamehameha" | "genkidama" | "reigan" | "chidori";

type Charge = Grip & { kind: "charge"; spell: Spell; start: number; lastSeen: number; restSize: number };

export type Waza =
  | { kind: "idle"; crossedSince?: number }
  | Charge
  | (Grip & { kind: Spell | "murasaki"; start: number })
  | { kind: "domain"; start: number; at: Point };

// カメラの画角や手の大きさで変わる値。反応が悪いときはここを調整する。
export const TUNING = {
  /** 両手がこの距離（手の大きさの倍数）まで近づいたら、かめはめ波を溜め始める */
  chargeDistance: 1.7,
  /** 溜め始めより手がこの倍率まで大きく映ったら「突き出した」とみなす */
  thrustRatio: 1.3,
  /** 両手がこの高さ（画面の上端が 0、下端が 1）より上にあれば、元気玉を溜める */
  raisedLevel: 0.45,
  /** 両手がこの高さより下に来たら、元気玉を「振り下ろした」とみなす */
  loweredLevel: 0.6,
  /** 指先どうしがこの距離（手の大きさの倍数）まで近づいたら蒼と赫を合体させる */
  mergeDistance: 0.9,
  /** 指を交差させ続ける時間 */
  crossHoldMs: 400,
  /** 重なった手や速く動く手は検出が途切れやすいので、この時間までは溜めを続ける */
  lostGraceMs: 600,
};

/** 放てるようになるまでの時間 */
export const CHARGE: Record<Spell, number> = {
  kamehameha: 1600,
  genkidama: 3000,
  reigan: 1000,
  chidori: 1200,
};

/** 発動した技が続く時間 */
export const DURATION = {
  kamehameha: 2000,
  genkidama: 2800,
  reigan: 1500,
  chidori: 1500,
  murasaki: 3000,
  domain: 10000,
};

const WRIST = 0;
const INDEX = 5;
const MIDDLE = 9;
const RING = 13;
const PINKY = 17;

type Vector = [number, number, number];

const between = (from: Landmark, to: Landmark): Vector => [to.x - from.x, to.y - from.y, to.z - from.z];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** 1 に近いほど指がまっすぐ。base は指の付け根の番号。 */
export function straightness(hand: Landmark[], base: number): number {
  const root = between(hand[base]!, hand[base + 1]!);
  const end = between(hand[base + 1]!, hand[base + 3]!);

  return dot(root, end) / (Math.hypot(...root) * Math.hypot(...end));
}

/** 人差し指から小指への向きに測った、中指先と人差し指先のずれ。付け根のずれを 1 とし、交差すると 0 付近か負になる。 */
export function fingertipSpread(hand: Landmark[]): number {
  const across = between(hand[INDEX]!, hand[PINKY]!);
  const roots = dot(between(hand[INDEX]!, hand[MIDDLE]!), across);
  const tips = dot(between(hand[INDEX + 3]!, hand[MIDDLE + 3]!), across);

  return tips / roots;
}

/** from から to への向き。真上が -1、水平が 0、真下が 1。 */
function downwardness(hand: Landmark[], from: number, to: number): number {
  const direction = between(hand[from]!, hand[to]!);

  return direction[1] / Math.hypot(...direction);
}

export function classify(hand: Landmark[]): Pose {
  const index = straightness(hand, INDEX);
  const middle = straightness(hand, MIDDLE);
  const others = [middle, straightness(hand, RING), straightness(hand, PINKY)];

  // 交差中は薬指と小指が伸びて検出されることがあるので、ほかの形より先に、指先のずれだけで判定する。
  if (index > 0.6 && middle > 0.6 && fingertipSpread(hand) < 0.2) return "crossed";
  if (index > 0.6 && others.every((finger) => finger > 0.6)) return downwardness(hand, WRIST, MIDDLE) > 0.6 ? "down" : "open";

  // 指をさすとき、ほかの指は緩く握ることが多い。曲げきっていなくても、人差し指だけがはっきり伸びていればよい。
  if (index > 0.6 && others.every((finger) => finger < index - 0.15)) {
    return downwardness(hand, INDEX, INDEX + 3) < -0.7 ? "point" : "gun";
  }

  return "other";
}

/** 検出結果を、左右反転して表示する画面の座標に変換する。 */
export function toHands(result: HandLandmarkerResult, width: number, height: number): Hand[] {
  const hands = result.landmarks.map((landmarks, i): Hand => {
    const onScreen = (index: number): Point => ({
      x: (1 - landmarks[index]!.x) * width,
      y: landmarks[index]!.y * height,
    });
    const wrist = onScreen(WRIST);
    const knuckle = onScreen(MIDDLE);
    const palm = midpoint(wrist, knuckle);

    return {
      pose: classify(result.worldLandmarks[i]!),
      side: result.handedness[i]![0]!.categoryName === "Left" ? "left" : "right",
      palm,
      indexTip: onScreen(INDEX + 3),
      size: distance(wrist, knuckle),
      level: palm.y / height,
    };
  });

  // 両手とも同じ側と判定されることがあるので、そのときは画面上の並びで決める。
  const [a, b] = hands;
  if (a && b && a.side === b.side) {
    a.side = a.palm.x < b.palm.x ? "left" : "right";
    b.side = a.side === "left" ? "right" : "left";
  }

  return hands;
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** 指を傾けて寄せることがあるので、両手で指しているときは向きを問わない。 */
export const isPointing = (hand: Hand) => hand.pose === "point" || hand.pose === "gun";

type SpellRule = {
  start: (hands: Hand[]) => Grip | undefined;
  hold: (hands: Hand[], charge: Charge) => Grip | undefined;
  release: (hands: Hand[], charge: Charge) => Grip | undefined;
};

const SPELLS: Record<Spell, SpellRule> = {
  kamehameha: {
    start: (hands) => {
      const opened = hands.some((hand) => hand.pose === "open") || hands.every((hand) => hand.pose === "down");
      return opened ? cupped(hands) : undefined;
    },
    // 両手が重なると片手しか検出されないことがあるので、その間は見えている手を使う。
    hold: (hands) => (hands.length === 1 ? gripOf(hands) : cupped(hands)),
    release: (hands, charge) => thrust(hands.length === 1 ? gripOf(hands) : cupped(hands), charge),
  },
  genkidama: {
    start: (hands) => (hands.every((hand) => hand.pose === "open") && !cupped(hands) ? raised(hands) : undefined),
    hold: (hands, charge) => raised(hands) ?? (hands.length === 1 && isRaised(hands[0]!) ? charge : undefined),
    release: (hands, charge) => (hands.length > 0 && hands.every(isLowered) ? charge : undefined),
  },
  reigan: {
    start: aimed,
    hold: aimed,
    release: (hands, charge) => (hands.some((hand) => hand.pose === "point") ? charge : undefined),
  },
  chidori: {
    start: fingersDown,
    hold: fingersDown,
    // 突き出すと指先がカメラを向いて「下向き」ではなくなるので、手の形は問わない。
    release: (hands, charge) => thrust(gripOf(hands.toSorted((a, b) => b.size - a.size).slice(0, 1)), charge),
  },
};

export function step(waza: Waza, hands: Hand[], now: number): Waza {
  switch (waza.kind) {
    case "idle":
      return startWaza(waza.crossedSince, hands, now);

    case "charge":
      return continueCharge(waza, hands, now);

    default:
      return now - waza.start < DURATION[waza.kind] ? waza : { kind: "idle" };
  }
}

function startWaza(crossedSince: number | undefined, hands: Hand[], now: number): Waza {
  const crossed = hands.find((hand) => hand.pose === "crossed");
  if (crossed) {
    const since = crossedSince ?? now;
    if (now - since >= TUNING.crossHoldMs) return { kind: "domain", start: now, at: crossed.indexTip };

    return { kind: "idle", crossedSince: since };
  }

  const [a, b] = hands;
  if (a && b && isPointing(a) && isPointing(b)) {
    const size = (a.size + b.size) / 2;
    const merged = distance(a.indexTip, b.indexTip) < size * TUNING.mergeDistance;
    return merged ? { kind: "murasaki", start: now, at: midpoint(a.indexTip, b.indexTip), size } : { kind: "idle" };
  }

  for (const spell of Object.keys(SPELLS) as Spell[]) {
    const grip = SPELLS[spell].start(hands);
    if (grip) return { kind: "charge", spell, start: now, lastSeen: now, restSize: grip.size, ...grip };
  }

  return { kind: "idle" };
}

function continueCharge(waza: Charge, hands: Hand[], now: number): Waza {
  const { hold, release } = SPELLS[waza.spell];

  if (now - waza.start >= CHARGE[waza.spell]) {
    const released = release(hands, waza);
    if (released) return { kind: waza.spell, start: now, at: released.at, size: released.size };
  }

  const grip = hold(hands, waza);
  if (!grip) return now - waza.lastSeen < TUNING.lostGraceMs ? waza : { kind: "idle" };

  return { ...waza, at: grip.at, size: grip.size, lastSeen: now, restSize: Math.min(waza.restSize, grip.size) };
}

function gripOf([a, b]: Hand[]): Grip | undefined {
  if (!a) return undefined;

  return b ? { at: midpoint(a.palm, b.palm), size: (a.size + b.size) / 2 } : { at: a.palm, size: a.size };
}

function cupped(hands: Hand[]): Grip | undefined {
  const [a, b] = hands;
  const grip = gripOf(hands);

  return a && b && grip && distance(a.palm, b.palm) < grip.size * TUNING.chargeDistance ? grip : undefined;
}

const isRaised = (hand: Hand) => hand.level < TUNING.raisedLevel;
const isLowered = (hand: Hand) => hand.level > TUNING.loweredLevel;
const raised = (hands: Hand[]) => (hands.length === 2 && hands.every(isRaised) ? gripOf(hands) : undefined);

function aimed(hands: Hand[]): Grip | undefined {
  const [hand, another] = hands.filter(isPointing);

  return hand?.pose === "gun" && !another ? { at: hand.indexTip, size: hand.size } : undefined;
}

/** もう片方の手で手首を握ってもよいように、開いた手がなければ両手が映っていても構えとみなす。 */
function fingersDown(hands: Hand[]): Grip | undefined {
  const [hand, another] = hands.filter((each) => each.pose === "down");

  return hand && !another && !hands.some((each) => each.pose === "open") ? { at: hand.palm, size: hand.size } : undefined;
}

const thrust = (grip: Grip | undefined, charge: Charge) =>
  grip && grip.size > charge.restSize * TUNING.thrustRatio ? grip : undefined;
