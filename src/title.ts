import { CHARGE, type Spell, type Waza } from "./gestures";

/** 溜めている間に1文字ずつ出す言葉と、放った瞬間に出す言葉 */
const SHOUT: Record<Spell, { charge: string; release: string }> = {
  kamehameha: { charge: "かめはめ", release: "波" },
  genkidama: { charge: "元気", release: "玉" },
  reigan: { charge: "霊", release: "丸" },
  chidori: { charge: "雷遁", release: "千鳥" },
};

/** 技の進み具合に合わせて画面に出す文字 */
export function titleOf(waza: Waza, now: number): string {
  const elapsed = "start" in waza ? now - waza.start : 0;

  switch (waza.kind) {
    case "idle":
      return "";
    case "charge": {
      const { charge } = SHOUT[waza.spell];
      return charge.slice(0, 1 + Math.floor((elapsed / CHARGE[waza.spell]) * charge.length));
    }
    case "murasaki":
      return elapsed < 900 ? "虚式" : "茈";
    case "domain":
      if (elapsed < 2200) return "領域展開";
      return elapsed < 5200 ? "無量空処" : "";
    default:
      return SHOUT[waza.kind].release;
  }
}
