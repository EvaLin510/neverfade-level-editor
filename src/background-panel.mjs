// 全部關卡共用 → 背景、背景音樂, and the upload dialog. Everything it needs comes in through `env`:
//   $ esc toast · catalog() tunes() links() set(links) · pictureUrl(background) · usedBy(id) stage names
//   player() · upload(kind, prepared, progress) · remove(kind, id) · password() setPassword(text)
import { CONTROL_STYLES } from "./editor-core.mjs?v=20270103a";
import { FIRST_TUNE, NO_PICTURE, linkOf, setLink, styleName, tuneName } from "./backgrounds.mjs?v=20270103a";
import { LIMITS, cleanName } from "./media.mjs?v=20270103a";
import { prepareMusic, preparePicture } from "./prepare-upload.mjs?v=20270103a";

export function createBackgroundPanel(env) {
  const { $, esc } = env, css = url => url ? ' style="background-image:url(&quot;' + esc(url) + '&quot;)"' : "";
  let sound = { id: null, state: null };
  const rows = () => [...env.catalog(), NO_PICTURE];
  const playButton = tune => { const on = sound.id === tune.id, wait = on && sound.state === "loading"; return '<button type="button" class="btn icon" data-play="' + esc(tune.id) + '" aria-pressed="' + on + '" aria-label="' + (on ? "停止" : "試聽") + esc(tune.name) + '">' + (wait ? "…" : on ? "■" : "▶") + "</button>"; };

  function renderBackgrounds() {
    const host = $("backgroundCatalog"); if (!host) return;
    const reopen = env.rememberOpen(host), tunes = env.tunes(), links = env.links();
    host.innerHTML = rows().map(b => {
      const link = linkOf(links, b.id), url = b === NO_PICTURE ? "" : env.pictureUrl(b), tune = tunes.find(t => t.id === (link.music || FIRST_TUNE)) || { id: link.music, name: "已刪除的音樂" };
      return '<details data-key="bg-' + esc(b.id) + '" class="catalog-card"><summary><span class="bg-mini"' + css(url) + '></span><span class="bg-name">' + esc(b.name) + '</span><span class="sum-meta">' + esc(tuneName(tunes, link.music)) + (link.controls ? "・亮背景版" : "") + "</span></summary>" +
        '<div class="field"><label for="bgm-' + esc(b.id) + '">音樂</label><div class="pick-row"><select id="bgm-' + esc(b.id) + '" data-music="' + esc(b.id) + '">' +
        tunes.map(t => '<option value="' + esc(t.id) + '"' + (t.id === tune.id ? " selected" : "") + ">" + esc(t.name) + (t.file ? "（上傳）" : "") + "</option>").join("") +
        (tunes.some(t => t.id === tune.id) ? "" : '<option value="" selected disabled>' + esc(tune.name) + "</option>") + "</select>" + playButton(tune) + "</div></div>" +
        '<div class="field"><span class="field-name">操作鈕</span><div class="bg-grid ctl-grid" role="group" aria-label="' + esc(b.name) + '的操作鈕">' + CONTROL_STYLES.map(c => '<button type="button" class="bg-choice" data-style="' + c.id + '" data-for="' + esc(b.id) + '" aria-pressed="' + (c.id === link.controls) + '"><span class="ctl-thumb" aria-hidden="true"' + css(url) + '><span class="ctl-key ' + c.id + '">互動</span></span>' + styleName(c.id) + "</button>").join("") + "</div></div>" +
        (b.file ? '<button type="button" class="btn danger" data-remove-picture="' + esc(b.id) + '">刪除這張背景</button>' : "") + "</details>";
    }).join("");
    reopen();
    const change = (id, value, focus) => { env.set(setLink(env.links(), rows().find(b => b.id === id), value)); render(); host.querySelector(focus)?.focus(); };
    host.querySelectorAll("[data-music]").forEach(x => x.onchange = () => change(x.dataset.music, { music: x.value }, "#bgm-" + CSS.escape(x.dataset.music)));
    host.querySelectorAll("[data-style]").forEach(x => x.onclick = () => change(x.dataset.for, { controls: x.dataset.style }, '[data-for="' + CSS.escape(x.dataset.for) + '"][aria-pressed="true"]'));
    host.querySelectorAll("[data-remove-picture]").forEach(x => x.onclick = () => remove("picture", rows().find(b => b.id === x.dataset.removePicture), x));
    wirePlay(host);
  }

  function renderTunes() {
    const host = $("tuneCatalog"); if (!host) return;
    const links = env.links(), all = rows();
    host.innerHTML = env.tunes().map(t => {
      const used = all.filter(b => (linkOf(links, b.id).music || FIRST_TUNE) === t.id).length;
      return '<div class="tune-row">' + playButton(t) + '<span class="bg-name">' + esc(t.name) + '</span><span class="muted">' + (used ? used + " 張背景" : "未使用") + "</span>" + (t.file ? '<button type="button" class="btn danger" data-remove-tune="' + esc(t.id) + '" aria-label="刪除' + esc(t.name) + '">刪除</button>' : "") + "</div>";
    }).join("");
    host.querySelectorAll("[data-remove-tune]").forEach(x => x.onclick = () => remove("music", env.tunes().find(t => t.id === x.dataset.removeTune), x));
    wirePlay(host);
  }

  const wirePlay = host => host.querySelectorAll("[data-play]").forEach(x => x.onclick = async () => {
    const tune = env.tunes().find(t => t.id === x.dataset.play); if (!tune) return;
    const where = '[data-play="' + CSS.escape(tune.id) + '"]', group = x.closest("details") ? x.closest("details").dataset.key : null;
    try { await env.player().toggle(tune); } catch (error) { console.error(error); env.toast("這首播不出來"); }
    (group ? host.querySelector('details[data-key="' + CSS.escape(group) + '"] ' + where) : host.querySelector(where))?.focus();
  });

  async function remove(kind, item, button) {
    const links = env.links(), users = kind === "picture" ? env.usedBy(item.id) : rows().filter(b => linkOf(links, b.id).music === item.id).map(b => b.name);
    if (users.length) return env.toast("還在使用：" + users.slice(0, 3).join("、") + (users.length > 3 ? " 等" : "") + "，先換掉再刪除");
    if (!env.password()) return env.toast("請先在上方輸入發布密碼");
    if (!confirm("刪除「" + item.name + "」？檔案會從線上移除，不能復原。")) return;
    button.disabled = true; button.textContent = "刪除中…";
    try { if (sound.id === item.id) env.player().stop(); await env.remove(kind, item.id); if (kind === "picture") env.set(links.filter(x => x.id !== item.id)); env.toast("已刪除" + item.name); } catch (error) { alert(error.message); }
    render();
  }

  // ---- Upload dialog ----
  let chosen = null, kind = "picture", busy = false, preview = "";
  const say = (text, bad = false) => { $("uploadStatus").textContent = text; $("uploadStatus").classList.toggle("bad", bad); };
  const ready = () => { for (const id of ["uploadFile", "uploadName", "uploadPassword", "uploadCancel"]) $(id).disabled = busy; $("uploadGo").disabled = busy || !chosen || !cleanName($("uploadName").value) || !$("uploadPassword").value.trim(); };
  function reset() { chosen = null; $("uploadFile").value = ""; $("uploadName").value = ""; $("uploadPreview").hidden = true; $("uploadSound").hidden = true; $("uploadSound").removeAttribute("src"); if (preview) URL.revokeObjectURL(preview); preview = ""; $("uploadBar").hidden = true; say(""); ready(); }
  function open(which) {
    kind = which; const music = kind === "music";
    $("uploadTitle").textContent = music ? "上傳背景音樂" : "上傳背景圖片";
    $("uploadFile").accept = music ? ".mp3,.m4a,audio/mpeg,audio/mp4" : "image/png,image/jpeg,image/webp";
    $("uploadRules").textContent = music ? "MP3 或 M4A，3 MB、3 分鐘以內，會自動循環。不能有任何人聲。" : "PNG、JPG 或 WebP 橫圖，最合適 960×410。太大會自動縮小，畫面對齊底部。";
    $("uploadName").maxLength = LIMITS.name; $("uploadPassword").value = env.password(); reset(); $("uploadDialog").showModal(); $("uploadFile").focus();
  }
  function wireDialog() {
    $("addBackground").onclick = () => open("picture"); $("addTune").onclick = () => open("music");
    $("uploadName").oninput = $("uploadPassword").oninput = ready;
    $("uploadFile").onchange = async () => {
      const file = $("uploadFile").files[0]; if (!file) return;
      const typed = $("uploadName").value; chosen = null; ready(); say("讀取中…");
      try {
        const result = await (kind === "music" ? prepareMusic : preparePicture)(file); chosen = result;
        if (preview) URL.revokeObjectURL(preview); preview = URL.createObjectURL(new Blob([result.bytes], { type: kind === "music" ? file.type || "audio/mpeg" : "" }));
        $("uploadPreview").hidden = kind === "music"; $("uploadSound").hidden = kind !== "music";
        if (kind === "music") $("uploadSound").src = preview; else $("uploadPreview").style.backgroundImage = 'url("' + preview + '")';
        if (!typed) $("uploadName").value = result.name; say(result.note);
      } catch (error) { $("uploadPreview").hidden = $("uploadSound").hidden = true; say(error.message, true); }
      ready();
    };
    $("uploadCancel").onclick = () => $("uploadDialog").close();
    $("uploadDialog").oncancel = e => { if (busy) e.preventDefault(); };
    // Chrome lets a second Esc through whatever oncancel says, so a running upload opens its dialog again.
    $("uploadDialog").onclose = () => { $("uploadSound").pause(); if (busy) $("uploadDialog").showModal(); };
    $("uploadGo").onclick = async () => {
      busy = true; ready(); env.setPassword($("uploadPassword").value.trim()); const bar = $("uploadBar"); bar.hidden = false; bar.value = 0;
      const name = cleanName($("uploadName").value), which = kind; say("上傳中，請不要關閉這一頁…");
      try {
        await env.upload(which, { ...chosen, name }, (i, of) => { bar.max = of; bar.value = i; if (i === of) { bar.removeAttribute("value"); say("已送出，線上整理中，約 1 分鐘…"); } });
        busy = false; $("uploadDialog").close(); env.toast("「" + name + "」可以用了"); render();
      } catch (error) { bar.hidden = true; say(error.message, true); }
      busy = false; ready();
    };
  }
  function render() { renderBackgrounds(); renderTunes(); }
  return { render, wireDialog, playing(id, state) { sound = { id, state }; render(); } };
}
