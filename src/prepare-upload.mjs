// Turns a chosen file into what the game can carry. Browser only.
import { LIMITS, cleanName, gainFor, mediaType, problemWith } from "./media.mjs?v=20270102m";

const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());

// Small pixel art stays exactly as it is; anything else is scaled down and packed until it fits.
export async function preparePicture(file) {
  const source = await bytesOf(file);
  if (!["png", "jpg", "webp"].includes(mediaType(source))) throw Error("只收 PNG、JPG 或 WebP 圖片。");
  const image = new Image(), url = URL.createObjectURL(file);
  await new Promise((ok, no) => { image.onload = ok; image.onerror = () => no(Error("這張圖片讀不出來。")); image.src = url; }).finally(() => setTimeout(() => URL.revokeObjectURL(url)));
  const { naturalWidth: w, naturalHeight: h } = image;
  if (w / h < 1.6) throw Error("請用橫式圖片，寬至少是高的 1.6 倍（最合適是 2.35 倍，例如 960×410）。");
  if (w <= 480 && source.length <= 60_000) return { bytes: source, name: cleanName(file.name), note: w + "×" + h + "，像素圖原樣保留" };
  const scale = Math.min(1, 1280 / w, 640 / h), canvas = Object.assign(document.createElement("canvas"), { width: Math.round(w * scale), height: Math.round(h * scale) }), pen = canvas.getContext("2d");
  pen.fillStyle = "#12171e"; pen.fillRect(0, 0, canvas.width, canvas.height); pen.imageSmoothingQuality = "high"; pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [.86, .75, .62, .5]) {
    let blob = await new Promise(done => canvas.toBlob(done, "image/webp", quality));
    if (blob?.type !== "image/webp") blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", quality));
    const bytes = await bytesOf(blob);
    if (!problemWith("picture", bytes)) return { bytes, name: cleanName(file.name), note: canvas.width + "×" + canvas.height + "，" + Math.round(bytes.length / 1000) + " KB" };
  }
  throw Error("壓縮後仍超過 300 KB，請先縮小圖片。");
}

export async function prepareMusic(file) {
  const bytes = await bytesOf(file), problem = problemWith("music", bytes); if (problem) throw Error(problem);
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buffer = await new Promise((ok, no) => { const p = new Offline(2, 1, 32000).decodeAudioData(bytes.slice().buffer, ok, no); p?.catch?.(no); }).catch(() => { throw Error("這個音檔讀不出來，請重新匯出成 MP3。"); });
  if (buffer.duration > LIMITS.seconds + 1) throw Error("音樂最長 3 分鐘，這首有 " + Math.round(buffer.duration / 60 * 10) / 10 + " 分鐘。遊戲會自動循環，剪短即可。");
  const left = buffer.getChannelData(0), right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left, sec = Math.round(buffer.duration);
  return { bytes, gain: gainFor(left, right, buffer.sampleRate), name: cleanName(file.name), note: Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0") + "，" + (bytes.length / 1e6).toFixed(1) + " MB，音量會自動對齊遊戲" };
}
