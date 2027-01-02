// Uploading pictures and music. The publishing service can only write map files, so a file
// travels in pieces inside one stage file (layout.upload), one publish per piece, and the
// settle workflow (scripts/settle-uploads.mjs) puts it together in published/.
// Pure parts only; the same limits stand in the game repo (scripts/media-files.mjs).
export const LIMITS = { picture: 300_000, music: 3_000_000, seconds: 180, name: 12 };
export const PIECE = 180_000; // base64 characters; small enough for the service's free plan
export const CARRIER = "s4_5"; // the stage file the pieces travel in
export const FOLDERS = { picture: { dir: "backgrounds", list: "backgrounds", types: ["png", "jpg", "webp"] }, music: { dir: "music", list: "tunes", types: ["mp3", "m4a"] } };

export function mediaType(bytes) {
  const at = (from, text) => [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0));
  if (bytes[0] === 0x89 && at(1, "PNG\r\n\x1a\n")) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(0, "ID3") || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return "mp3";
  if (at(4, "ftyp")) return "m4a";
  return null;
}

// Why a file cannot be used, in the words the person sees; "" when it can.
export function problemWith(kind, bytes) {
  const type = mediaType(bytes);
  if (!type || !FOLDERS[kind].types.includes(type)) return kind === "music" ? "只收 MP3 或 M4A 音檔。" : "只收 PNG、JPG 或 WebP 圖片。";
  if (bytes.length > LIMITS[kind]) return (kind === "music" ? "音檔超過 3 MB，請壓到 128 kbps 或剪短。" : "圖片超過 300 KB。");
  return "";
}

export const cleanName = name => [...String(name || "").replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[<>&"'\\\u0000-\u001f]/g, "").trim()].slice(0, LIMITS.name).join("");
export const newUploadId = (now = Date.now(), random = Math.random()) => "up_" + now.toString(36) + Math.floor(random * 46656).toString(36).padStart(3, "0");

export function toBase64(bytes) { let text = ""; for (let i = 0; i < bytes.length; i += 30000) text += String.fromCharCode(...bytes.subarray(i, i + 30000)); return btoa(text); }

// The documents to publish one after the other. `document` is the carrier's newest online version.
export function uploadDocuments(document, { id, kind, name, bytes, gain }, piece = PIECE) {
  const data = toBase64(bytes), of = Math.ceil(data.length / piece), head = { id, kind, name, type: mediaType(bytes), ...(gain ? { gain } : {}) };
  return Array.from({ length: of }, (_, i) => withUpload(document, { ...head, part: i + 1, of, data: data.slice(i * piece, (i + 1) * piece) }));
}
export const removeDocument = (document, kind, target, id = newUploadId()) => withUpload(document, { id, kind, remove: target });
const withUpload = (document, upload) => ({ ...document, layout: { ...document.layout, sharedRevision: Number(document.layout?.sharedRevision) || 1, upload } });

// Mean loudness of a track above 200 Hz, in dB, and how much to turn it so that it sits where the
// game's own tunes do (-24 dB by the same measure).
export const TUNE_LOUDNESS = -24;
export function gainFor(left, right, rate) {
  const k = 1 - Math.exp(-2 * Math.PI * 200 / rate); let low = 0, sum = 0;
  for (let i = 0; i < left.length; i++) { const x = (left[i] + right[i]) / 2; low += (x - low) * k; sum += (x - low) ** 2; }
  const loud = 10 * Math.log10(sum / left.length + 1e-9);
  return Math.round(Math.max(-24, Math.min(12, TUNE_LOUDNESS - loud)) * 10) / 10;
}
