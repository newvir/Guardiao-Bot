// Converte o áudio que a equipe envia para Ogg Opus em pacotes de 20 ms, o único formato que a call aceita. Sem programa externo para mp3, ogg, wav e webm; os outros usam o ffmpeg, se o computador tiver.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const TAXA = 48_000; const QUADRO = 960; const MAX_SEG = 300;
const ERRO_FORMATO = 'Não consigo ler esse arquivo. Envie em mp3, ogg, wav ou webm.';

// ---------- Ogg ----------
const TABELA = Uint32Array.from({ length: 256 }, (_, n) => { let r = n << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0; });
const crc = (b) => { let c = 0; for (const x of b) c = ((c << 8) ^ TABELA[((c >>> 24) ^ x) & 255]) >>> 0; return c; };
// Pacotes de dentro do arquivo, já sem os dois de cabeçalho.
function pacotesDe(b) {
  const r = []; let parte = []; let serie = null;
  for (let o = 0; o + 27 <= b.length;) {
    if (b.toString('latin1', o, o + 4) !== 'OggS') throw new Error(ERRO_FORMATO);
    const n = b[o + 26]; const s = b.readUInt32LE(o + 14); let p = o + 27 + n; serie ??= s;
    for (let k = 0; k < n; k++) { const t = b[o + 27 + k]; if (s === serie) { parte.push(b.subarray(p, p + t)); if (t < 255) { r.push(Buffer.concat(parte)); parte = []; } } p += t; }
    o = p;
  }
  if (r[0]?.toString('latin1', 0, 8) !== 'OpusHead') throw new Error(ERRO_FORMATO); return { salto: r[0].readUInt16LE(10), pacotes: r.slice(2).filter((x) => x.length) };
}
function montarOgg(pacotes) {
  const paginas = []; let seq = 0; const serie = 0x47554152;
  const pagina = (l, pos, tipo) => {
    const tam = l.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]); const c = Buffer.alloc(27 + tam.length); c.write('OggS', 0, 'latin1'); c[5] = tipo; c.writeBigUInt64LE(BigInt(pos), 6); c.writeUInt32LE(serie, 14); c.writeUInt32LE(seq++, 18); c[26] = tam.length; c.set(tam, 27);
    const b = Buffer.concat([c, ...l]); b.writeUInt32LE(crc(b), 22); paginas.push(b);
  };
  const h = Buffer.alloc(19); h.write('OpusHead', 0, 'latin1'); h[8] = 1; h[9] = 2; h.writeUInt16LE(312, 10); h.writeUInt32LE(TAXA, 12); pagina([h], 0, 2);
  const nome = Buffer.from('Guardiao'); const t = Buffer.alloc(8 + 4 + nome.length + 4); t.write('OpusTags', 0, 'latin1'); t.writeUInt32LE(nome.length, 8); nome.copy(t, 12); pagina([t], 0, 0);
  for (let k = 0; k < pacotes.length; k += 40) { const l = pacotes.slice(k, k + 40); pagina(l, (k + l.length) * QUADRO, k + 40 >= pacotes.length ? 4 : 0); }
  return Buffer.concat(paginas);
}

// ---------- leitura: cada um devolve { taxa, canais: [Float32Array] } ----------
function lerOpus({ salto, pacotes }) {
  const Opus = require('opusscript'); const d = new Opus(TAXA, 2, Opus.Application.AUDIO); const partes = []; let n = 0;
  try { for (const p of pacotes) { let x; try { x = Buffer.from(d.decode(p)); } catch { continue; } partes.push(x); n += x.length / 4; if (n > (MAX_SEG + 2) * TAXA) break; } } finally { d.delete(); } // um pacote estragado não derruba o resto
  const pcm = Buffer.concat(partes); const e = new Float32Array(Math.max(0, n - salto)); const r = new Float32Array(e.length); for (let k = 0; k < e.length; k++) { e[k] = pcm.readInt16LE((k + salto) * 4) / 32768; r[k] = pcm.readInt16LE((k + salto) * 4 + 2) / 32768; } return { taxa: TAXA, canais: [e, r] };
}
// .webm e .weba, comuns em áudio baixado da internet.
async function lerWebm(b) { const { opus } = require('prism-media'); const d = new opus.WebmDemuxer(); const pacotes = []; require('node:stream').Readable.from([b]).pipe(d); await new Promise((sim, nao) => { d.on('data', (p) => pacotes.push(p)); d.on('end', sim); d.on('error', nao); }); return lerOpus({ salto: 312, pacotes: pacotes.filter((p) => p.toString('latin1', 0, 4) !== 'Opus') }); }
async function lerMp3(b) { const { MPEGDecoder } = require('mpg123-decoder'); const d = new MPEGDecoder(); await d.ready; try { const r = d.decode(b); return { taxa: r.sampleRate, canais: r.channelData.map((c) => Float32Array.from(c)) }; } finally { d.free(); } }
function lerWav(b) {
  let f = null; for (let o = 12; o + 8 <= b.length;) {
    const id = b.toString('latin1', o, o + 4); const t = b.readUInt32LE(o + 4); const p = o + 8;
    if (id === 'fmt ') { f = { tipo: b.readUInt16LE(p), n: b.readUInt16LE(p + 2), taxa: b.readUInt32LE(p + 4), bits: b.readUInt16LE(p + 14) }; if (f.tipo === 0xfffe) f.tipo = b.readUInt16LE(p + 24); }
    if (id === 'data') {
      const by = f?.bits / 8; if (!f || !f.n || !f.taxa || !((f.tipo === 1 && [1, 2, 3, 4].includes(by)) || (f.tipo === 3 && by === 4))) throw new Error(ERRO_FORMATO);
      const fim = Math.min(b.length, p + t); const n = Math.floor((fim - p) / (by * f.n)); const le = f.tipo === 3 ? (x) => b.readFloatLE(x) : by === 1 ? (x) => (b[x] - 128) / 128 : (x) => b.readIntLE(x, by) / 2 ** (f.bits - 1);
      return { taxa: f.taxa, canais: Array.from({ length: Math.min(2, f.n) }, (_, c) => { const a = new Float32Array(n); for (let k = 0; k < n; k++) a[k] = le(p + (k * f.n + c) * by); return a; }) };
    }
    o = p + t + (t & 1);
  } throw new Error(ERRO_FORMATO);
}
// Só para o que não sei ler. Passa por arquivo: m4a de celular guarda o índice no fim.
function lerFfmpeg(b) {
  const { spawnSync } = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path'); const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'audio-'));
  try {
    const f = path.join(dir, 'a'); fs.writeFileSync(f, b); const r = spawnSync('ffmpeg', ['-v', 'error', '-protocol_whitelist', 'file', '-i', f, '-vn', '-t', String(MAX_SEG + 2), '-ac', '2', '-ar', String(TAXA), '-f', 'wav', '-c:a', 'pcm_s16le', path.join(dir, 's.wav')], { timeout: 60_000 });
    if (r.error || r.status !== 0) throw new Error(ERRO_FORMATO); return lerWav(fs.readFileSync(path.join(dir, 's.wav')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function tipoDe(b) {
  const i = b.toString('latin1', 0, 4); if (i === 'OggS') return b.subarray(0, 200).includes('OpusHead') ? 'opus' : 'outro'; if (i === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
  if (i.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'mp3'; if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'webm'; return 'outro';
}

async function converter(b) {
  const t = tipoDe(b); let a;
  try { a = t === 'opus' ? lerOpus(pacotesDe(b)) : t === 'webm' ? await lerWebm(b) : t === 'mp3' ? await lerMp3(b) : t === 'wav' ? lerWav(b) : lerFfmpeg(b); } catch (e) { if (t === 'outro') throw e; a = lerFfmpeg(b); }
  const bruto = a.canais[0]?.length ?? 0; const seg = bruto / a.taxa; if (!(seg >= 1)) throw new Error('O áudio está vazio ou tem menos de 1 segundo.'); if (seg > MAX_SEG) throw new Error(`O áudio pode ter até ${MAX_SEG / 60} minutos. O seu tem ${Math.ceil(seg / 60)}.`);
  // Deixa todos os áudios num volume parecido, sem estourar.
  let pico = 0; let soma = 0; let fortes = 0; for (const c of a.canais) for (let k = 0; k < c.length; k++) { const v = Math.abs(c[k]) || 0; if (v > pico) pico = v; if (v > 0.01) { soma += v * v; fortes++; } }
  if (pico < 0.002) throw new Error('O áudio está mudo.'); const ganho = Math.min(0.97 / pico, 0.14 / Math.sqrt(soma / Math.max(1, fortes)), 8);
  const n = Math.floor(seg * TAXA); const passo = a.taxa / TAXA; const [e, d] = [a.canais[0], a.canais[1] ?? a.canais[0]];
  const em = (c, k) => { const x = k * passo; const j = Math.floor(x); const f = x - j; const v = (c[j] ?? 0) + ((c[j + 1] ?? 0) - (c[j] ?? 0)) * f; return Math.max(-32768, Math.min(32767, Math.round((v || 0) * ganho * 32767))); };
  const Opus = require('opusscript'); const enc = new Opus(TAXA, 2, Opus.Application.AUDIO); enc.setBitrate(80_000); const pacotes = []; const pcm = Buffer.alloc(QUADRO * 4);
  try { for (let q = 0; q < n; q += QUADRO) { for (let k = 0; k < QUADRO; k++) { const j = q + k; pcm.writeInt16LE(j < n ? em(e, j) : 0, k * 4); pcm.writeInt16LE(j < n ? em(d, j) : 0, k * 4 + 2); } pacotes.push(Buffer.from(enc.encode(pcm, QUADRO))); } } finally { enc.delete(); }
  return { ogg: montarOgg(pacotes), segundos: pacotes.length * 0.02 };
}

if (!isMainThread && workerData?.audio) converter(Buffer.from(workerData.audio)).then((r) => parentPort.postMessage(r), (e) => parentPort.postMessage({ erro: e.message }));
// Noutra linha de trabalho: um áudio longo leva alguns segundos, e o bot não pode parar.
const preparar = (b) => new Promise((sim, nao) => {
  const w = new Worker(__filename, { workerData: { audio: b } }); const t = setTimeout(() => { w.terminate(); nao(new Error('O áudio demorou demais para converter. Tente um menor.')); }, 90_000);
  w.on('message', (m) => { clearTimeout(t); if (m.erro) nao(new Error(/^[A-ZÀ-Ú].*\.$/.test(m.erro) ? m.erro : ERRO_FORMATO)); else sim({ ogg: Buffer.from(m.ogg), segundos: m.segundos }); w.terminate(); }); w.on('error', () => { clearTimeout(t); nao(new Error(ERRO_FORMATO)); });
});
module.exports = { preparar, converter, pacotesDe, MAX_SEG };
