import { FilesetResolver, HandLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";
import { drawWaza, shakeOf } from "./effects";
import { type Hand, step, toHands, type Waza } from "./gestures";
import { titleOf } from "./title";

// package.json の @mediapipe/tasks-vision と同じ版にする。ずれると読み込みに失敗する。
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const HAND_MODEL = `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;
const PERSON_MODEL = `${MODELS}/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`;

const find = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

const startButton = find<HTMLButtonElement>("#start");
const message = find<HTMLElement>("#message");
const canvas = find<HTMLCanvasElement>("#stage");
const title = find<HTMLElement>("#title");
const ctx = canvas.getContext("2d")!;
const video = document.createElement("video");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

startButton.addEventListener("click", start);

async function start() {
  startButton.disabled = true;
  message.textContent = "カメラと手の検出を準備しています。";

  try {
    await openCamera();
  } catch (error) {
    return fail(cameraMessage(error), error);
  }

  try {
    const [hands, person] = await loadModels();
    document.body.dataset.scene = "stage";
    run(hands, person);
  } catch (error) {
    stopCamera();
    fail("手の検出モデルを読み込めませんでした。ネット接続を確認して、もう一度押してください。", error);
  }
}

function fail(text: string, error: unknown) {
  console.error(error);
  message.textContent = text;
  startButton.disabled = false;
}

function cameraMessage(error: unknown): string {
  switch (error instanceof DOMException && error.name) {
    case "NotAllowedError":
      return "カメラの使用が許可されていません。ブラウザのアドレスバーから許可して、もう一度押してください。";
    case "NotFoundError":
      return "カメラが見つかりません。接続してから、もう一度押してください。";
    case "NotReadableError":
      return "カメラをほかのアプリが使っています。そのアプリを閉じて、もう一度押してください。";
    default:
      return "カメラを開けませんでした。localhost か https で開いているか確認してください。";
  }
}

async function openCamera() {
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.muted = true;
  video.playsInline = true;
  await video.play();
}

function stopCamera() {
  for (const track of (video.srcObject as MediaStream).getTracks()) track.stop();
}

async function loadModels() {
  const files = await FilesetResolver.forVisionTasks(WASM);

  return Promise.all([
    preferGpu((delegate) =>
      HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: "VIDEO",
        numHands: 2,
      }),
    ),
    preferGpu((delegate) =>
      ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: PERSON_MODEL, delegate },
        runningMode: "VIDEO",
      }),
    ),
  ]);
}

const preferGpu = <T>(create: (delegate: "GPU" | "CPU") => Promise<T>) => create("GPU").catch(() => create("CPU"));

function run(landmarker: HandLandmarker, segmenter: ImageSegmenter) {
  const cutout = personCutout(segmenter);
  let waza: Waza = { kind: "idle" };
  let hands: Hand[] = [];
  let lastVideoTime = -1;

  const frame = (now: number) => {
    const { videoWidth: width, videoHeight: height } = video;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });

    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      hands = toHands(landmarker.detectForVideo(video, now), width, height);
    }

    waza = step(waza, hands, now);

    drawMirrored(video, width, height);
    drawWaza({ ctx, width, height, now, calm: calm.matches }, waza, hands);
    if (waza.kind === "domain") drawMirrored(cutout(now, width, height), width, height);

    shake(calm.matches ? 0 : shakeOf(waza, now));
    showTitle(waza, now);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

function drawMirrored(image: CanvasImageSource, width: number, height: number) {
  ctx.save();
  ctx.scale(-1, 1);
  ctx.drawImage(image, -width, 0, width, height);
  ctx.restore();
}

/** 領域展開のとき、背景だけを差し替えるために人物を切り抜く。 */
function personCutout(segmenter: ImageSegmenter) {
  // 切り抜きの輪郭は拡大時にぼかすので、小さい画像で十分。元の大きさだと1フレームごとの転送が重い。
  const small = new OffscreenCanvas(320, 180);
  const smallCtx = small.getContext("2d", { willReadFrequently: true })!;
  const person = document.createElement("canvas");
  const personCtx = person.getContext("2d")!;
  let cutAt = -1;

  return (now: number, width: number, height: number) => {
    // 画面の更新はカメラの映像より速いので、同じ映像なら前回の結果を使う。
    if (video.currentTime === cutAt) return person;
    cutAt = video.currentTime;

    smallCtx.globalCompositeOperation = "copy";
    smallCtx.drawImage(video, 0, 0, small.width, small.height);

    segmenter.segmentForVideo(small, now, ({ confidenceMasks }) => {
      const confidence = confidenceMasks![0]!.getAsFloat32Array();
      const mask = new ImageData(small.width, small.height);
      confidence.forEach((value, i) => {
        mask.data[i * 4 + 3] = value * 255;
      });
      smallCtx.putImageData(mask, 0, 0);
    });

    Object.assign(person, { width, height });
    personCtx.drawImage(small, 0, 0, width, height);
    personCtx.globalCompositeOperation = "source-in";
    personCtx.drawImage(video, 0, 0, width, height);
    personCtx.globalCompositeOperation = "source-atop";
    personCtx.fillStyle = "rgba(40,50,170,.28)";
    personCtx.fillRect(0, 0, width, height);

    return person;
  };
}

function shake(amount: number) {
  const offset = () => `${(Math.random() - 0.5) * 2 * amount}px`;
  canvas.style.transform = amount > 0 ? `translate(${offset()}, ${offset()}) scale(1.04)` : "";
}

function showTitle(waza: Waza, now: number) {
  const text = titleOf(waza, now);
  document.body.dataset.waza = waza.kind === "charge" ? waza.spell : waza.kind;
  document.body.dataset.phase = waza.kind === "charge" ? "charge" : "release";
  if (title.textContent === text) return;

  // 要素ごと差し替えて、文字が変わるたびに登場アニメーションを最初から再生する。
  const letters = document.createElement("span");
  letters.textContent = text;
  title.replaceChildren(letters);
}
