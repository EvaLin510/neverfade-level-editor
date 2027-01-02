// Sends an upload piece by piece and waits until the repository has put it together.
// io: head, file, log, post, wait (see online-sync.mjs) and list(sha, kind) = the published index.
import { CARRIER, uploadDocuments, removeDocument } from "./media.mjs?v=20270103a";

const isCarrier = message => new RegExp("^Publish map: " + CARRIER + "\\b").test(message || "");

async function send(io, documents, progress) {
  for (const [i, document] of documents.entries()) {
    for (let attempt = 0; ; attempt++) {
      try { await io.post(document, false); break; }
      catch (error) { if (attempt === 2 || /密碼/.test(error.message)) throw error; await io.wait(1500 * (attempt + 1)); }
    }
    progress(i + 1, documents.length);
  }
}

// Someone may have published the carrier's own map while the pieces went out: theirs goes back on top.
async function putBack(io, before, sent) {
  const log = await io.log(), at = log.findIndex(entry => entry.sha === before), since = (at < 0 ? log : log.slice(0, at)).filter(entry => isCarrier(entry.message));
  if (since.length <= sent) return;
  for (const entry of since) { const document = await io.file(entry.sha, CARRIER); if (!document.layout?.upload) { await io.post(document, false); return; } }
}

async function settled(io, kind, test, tries = 15) {
  for (let i = 0; i < tries; i++) {
    await io.wait(i ? 9000 : 15000);
    const sha = await io.head(), list = await io.list(sha, kind);
    if (list?.seen?.some(test)) return { sha, list };
  }
  throw Error("檔案已送出，但還沒整理好。過幾分鐘重新整理編輯器就會看到。");
}

export async function uploadMedia(io, upload, progress = () => {}) {
  const sha = await io.head(), documents = uploadDocuments(await io.file(sha, CARRIER), upload);
  await send(io, documents, progress); await putBack(io, sha, documents.length);
  const result = await settled(io, upload.kind, id => id === upload.id);
  return result;
}

export async function removeMedia(io, kind, target) {
  const sha = await io.head(), document = removeDocument(await io.file(sha, CARRIER), kind, target);
  await send(io, [document], () => {}); await putBack(io, sha, 1);
  return settled(io, kind, id => id === document.layout.upload.id);
}
