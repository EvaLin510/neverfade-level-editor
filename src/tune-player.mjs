// Lets the editor play a tune before it is chosen: the game's own scores with the game's own
// instruments (src/game-audio.mjs, loaded on first use), or an uploaded file.
const level = db => 10 ** (db / 20);

export function createTunePlayer({ loadScores, fileUrl, onChange = () => {} }) {
  let ctx = null, now = null, turn = 0, waiting = null; // waiting: the tune still being made or fetched
  const bands = new Map();
  const stop = () => { turn++; waiting = null; if (now) { const { out, timer } = now; clearInterval(timer); out.gain.setTargetAtTime(0, ctx.currentTime, .06); setTimeout(() => out.disconnect(), 500); } now = null; onChange(null); };

  async function band(audio, id, mine) {
    if (bands.has(id)) return bands.get(id);
    const made = new Map();
    for (const voice of audio.MusicScore.bandOf(id)) for (const key of audio.SoundBank.VOICES[voice].keys) {
      const data = audio.SoundBank.render(voice + ":" + key), buffer = ctx.createBuffer(1, data.length, audio.SoundBank.RATE);
      buffer.getChannelData(0).set(data); made.set(voice + ":" + key, buffer);
      await new Promise(done => setTimeout(done)); if (mine !== turn) return null;
    }
    bands.set(id, made); return made;
  }
  function note(buffer, { at, rate = 1, db, pan = 0, loop = false, end = 0 }, out) {
    const source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = buffer; source.loop = loop; source.playbackRate.value = rate; gain.gain.value = level(db);
    source.connect(gain); if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; gain.connect(p).connect(out); } else gain.connect(out);
    source.start(at); if (end) { gain.gain.setValueAtTime(level(db), end); gain.gain.setTargetAtTime(0, end, .12); source.stop(end + .8); }
  }

  async function play(tune) {
    stop(); const mine = ++turn; waiting = tune.id;
    ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
    onChange(tune.id, "loading");
    try {
      const out = ctx.createGain(); out.gain.value = level(-3); let timer = 0;
      if (tune.file) {
        const data = await (await fetch(fileUrl(tune))).arrayBuffer(), buffer = await new Promise((ok, no) => ctx.decodeAudioData(data, ok, no));
        if (mine !== turn) return; out.connect(ctx.destination); note(buffer, { at: ctx.currentTime, db: tune.gain || 0, loop: true }, out);
      } else {
        const audio = await loadScores(), made = await band(audio, tune.id, mine); if (!made || mine !== turn) return;
        const { MusicScore, SoundBank } = audio, sec = MusicScore.barSec(tune.id, "stage"), beat = sec / MusicScore.meter(tune.id), bed = MusicScore.bed(tune.id);
        let bar = tune.id === "hearth" ? 8 : 4, next = ctx.currentTime + .1; // straight to the melody
        out.connect(ctx.destination); if (bed) note(made.get(bed + ":0"), { at: next, db: SoundBank.VOICES[bed].loop - 5, loop: true }, out);
        const ahead = () => { while (next < ctx.currentTime + 1) { for (const n of MusicScore.notes(tune.id, "stage", bar)) {
          const voice = SoundBank.VOICES[n.voice], key = voice.keys.reduce((a, k) => Math.abs(k - n.midi) < Math.abs(a - n.midi) ? k : a), at = next + n.at * beat;
          note(made.get(n.voice + ":" + key), { at, rate: key ? 2 ** ((n.midi - key) / 12) : 1, db: n.db, pan: n.pan, end: voice.hold ? at + n.len * beat * voice.hold : 0 }, out); } next += sec; bar++; } };
        ahead(); timer = setInterval(ahead, 250);
      }
      waiting = null; now = { id: tune.id, out, timer }; onChange(tune.id, "playing");
    } catch (error) { if (mine === turn) { stop(); throw error; } }
  }
  return { toggle: tune => now?.id === tune.id || waiting === tune.id ? stop() : play(tune), stop, get playing() { return now?.id || null; } };
}
