import { describe, expect, test } from "bun:test";
import { CHARGE, classify, DURATION, type Hand, step, TUNING, type Waza } from "./gestures";
// 実際の手の写真を MediaPipe に通して得た、21点の座標（メートル）。
import photos from "./hands.fixture.json";
import { titleOf } from "./title";

const landmarksOf = (name: keyof typeof photos) =>
  photos[name].map(([x, y, z]) => ({ x: x!, y: y!, z: z!, visibility: 1 }));

const hand = (pose: Hand["pose"], x: number, size = 100, level = 0.5): Hand => ({
  pose,
  side: x < 500 ? "left" : "right",
  palm: { x, y: 400 },
  indexTip: { x, y: 200 },
  size,
  level,
});

/** 開始時刻つきの手の並びを順に与え、最後の状態を返す。 */
const play = (...frames: [now: number, hands: Hand[]][]) =>
  frames.reduce<Waza>((waza, [now, hands]) => step(waza, hands, now), { kind: "idle" });

describe("写真の手の形", () => {
  test.each([
    ["crossed", "crossed"],
    ["crossedSideways", "crossed"],
    ["peace", "other"],
    ["point", "point"],
    ["gunSideways", "gun"],
    ["gunAtCamera", "gun"],
    ["gunLooseFist", "gun"],
    ["gunLooserFist", "gun"],
    ["open", "open"],
    ["down", "down"],
    ["fist", "other"],
    ["thumbUp", "other"],
  ] as const)("%s は %s と判定する", (photo, pose) => {
    expect(classify(landmarksOf(photo))).toBe(pose);
  });
});

describe("かめはめ波", () => {
  const cupped = (size = 100) => [hand("open", 450, size), hand("open", 550, size)];

  test("両手を近づけて溜め、突き出すと発射する", () => {
    const waza = play([0, cupped()], [CHARGE.kamehameha, cupped(140)]);
    expect(waza.kind).toBe("kamehameha");
  });

  test("溜まる前に突き出しても発射しない", () => {
    expect(play([0, cupped()], [CHARGE.kamehameha - 1, cupped(140)]).kind).toBe("charge");
  });

  test("突き出さなければ溜め続ける", () => {
    expect(play([0, cupped()], [CHARGE.kamehameha * 3, cupped()]).kind).toBe("charge");
  });

  test("手の検出が一瞬途切れても溜めは続き、長く途切れると消える", () => {
    expect(play([0, cupped()], [TUNING.lostGraceMs - 1, []]).kind).toBe("charge");
    expect(play([0, cupped()], [TUNING.lostGraceMs, []]).kind).toBe("idle");
  });

  test("離れた両手では始まらない", () => {
    expect(play([0, [hand("open", 200), hand("open", 800)]]).kind).toBe("idle");
  });
});

describe("元気玉", () => {
  const raised = [hand("open", 200, 100, 0.3), hand("open", 800, 100, 0.3)];
  const lowered = [hand("other", 200, 100, 0.8), hand("other", 800, 100, 0.8)];

  test("離した両手を上げて溜め、振り下ろすと放つ", () => {
    expect(play([0, raised], [CHARGE.genkidama, lowered]).kind).toBe("genkidama");
  });

  test("溜まる前に手を下ろすと放たずに消える", () => {
    expect(play([0, raised], [CHARGE.genkidama - 1, lowered]).kind).toBe("idle");
  });

  test("片手が画面から外れても、もう片方を上げていれば溜め続ける", () => {
    const oneHand = raised.slice(0, 1);
    expect(play([0, raised], [500, oneHand], [1000, oneHand]).kind).toBe("charge");
  });

  test("上げていない両手では始まらない", () => {
    expect(play([0, [hand("open", 200), hand("open", 800)]]).kind).toBe("idle");
  });
});

describe("霊丸", () => {
  const aimed = [hand("gun", 500)];
  const recoil = [hand("point", 500)];

  test("指鉄砲で溜め、指先を跳ね上げると撃つ", () => {
    expect(play([0, aimed], [CHARGE.reigan, recoil]).kind).toBe("reigan");
  });

  test("溜まる前に跳ね上げても撃たない", () => {
    expect(play([0, aimed], [CHARGE.reigan - 1, recoil]).kind).toBe("idle");
  });

  test("両手で指しているときは、虚式「茈」を優先する", () => {
    expect(play([0, [hand("gun", 300), hand("gun", 700)]]).kind).toBe("idle");
    expect(play([0, [hand("gun", 470), hand("point", 530)]]).kind).toBe("murasaki");
  });
});

describe("千鳥", () => {
  test("指先を下に向けて溜め、突き出すと放つ", () => {
    expect(play([0, [hand("down", 500)]], [CHARGE.chidori, [hand("open", 500, 140)]]).kind).toBe("chidori");
  });

  test("もう片方の手で手首を握っても溜まる", () => {
    expect(play([0, [hand("down", 500), hand("other", 520)]])).toMatchObject({ kind: "charge", spell: "chidori" });
  });

  test("上向きの手を添えると、かめはめ波になる", () => {
    expect(play([0, [hand("down", 500), hand("open", 520)]])).toMatchObject({ kind: "charge", spell: "kamehameha" });
  });
});

describe("虚式「茈」", () => {
  test("人差し指どうしを近づけると合体する", () => {
    expect(play([0, [hand("point", 300), hand("point", 700)]]).kind).toBe("idle");
    expect(play([0, [hand("point", 470), hand("point", 530)]]).kind).toBe("murasaki");
  });
});

describe("無量空処", () => {
  const crossed = [hand("crossed", 500)];

  test("指を交差させ続けると発動し、時間が来ると終わる", () => {
    const active = play([0, crossed], [TUNING.crossHoldMs, crossed]);
    expect(active.kind).toBe("domain");
    expect(step(active, crossed, TUNING.crossHoldMs + DURATION.domain).kind).toBe("idle");
  });

  test("途中で指をほどくと、数え直しになる", () => {
    const again = TUNING.crossHoldMs;
    expect(play([0, crossed], [again / 2, []], [again, crossed]).kind).toBe("idle");
  });
});

test("溜めるほど「かめはめ」の文字が増える", () => {
  const charge = play([0, [hand("open", 450), hand("open", 550)]]);
  const titles = [0, 0.3, 0.6, 0.9, 5].map((ratio) => titleOf(charge, CHARGE.kamehameha * ratio));
  expect(titles).toEqual(["か", "かめ", "かめは", "かめはめ", "かめはめ"]);
});
