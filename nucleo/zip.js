// Gravador de ZIP em streaming (sem dependências). Lê cada arquivo aos poucos; nada fica inteiro na memória.
const fs = require('node:fs');
const zlib = require('node:zlib');
const { pipeline } = require('node:stream/promises');

const LIMITE = 0xffffffff; // sem ZIP64: 4 GB e 65 mil arquivos
const dataDos = (d) => [((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, (((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff];

async function criarZip(arquivo) {
  const fh = await fs.promises.open(arquivo, 'w', 0o600);
  const entradas = []; let pos = 0;
  const gravar = async (buf) => {
    if (pos + buf.length > LIMITE) throw new Error('O ZIP passaria de 4 GB. Exporte um período menor.');
    let feito = 0;
    while (feito < buf.length) feito += (await fh.write(buf, feito, buf.length - feito, pos + feito)).bytesWritten;
    pos += buf.length;
  };
  const cabecalho = (e, central) => {
    const nome = Buffer.from(e.nome, 'utf8');
    const b = Buffer.alloc(central ? 46 : 30); let o = 0;
    const u16 = (v) => { b.writeUInt16LE(v, o); o += 2; }; const u32 = (v) => { b.writeUInt32LE(v, o); o += 4; };
    u32(central ? 0x02014b50 : 0x04034b50); if (central) u16(20);
    u16(20); u16(0x0800); u16(e.metodo); u16(e.hora); u16(e.dia); u32(e.crc); u32(e.comprimido); u32(e.tamanho); u16(nome.length); u16(0);
    if (central) { u16(0); u16(0); u16(0); u32(0); u32(e.inicio); }
    return Buffer.concat([b, nome]);
  };
  return {
    entradas,
    tamanho: () => pos,
    // origem: caminho de um arquivo, ou Buffer.
    async adicionar(nome, origem, { comprimir = true } = {}) {
      if (/^([/\\]|[a-z]:)|(^|[/\\])\.\.([/\\]|$)/i.test(nome)) throw new Error(`Nome inválido no ZIP: ${nome}`);
      if (entradas.length >= 65_534) throw new Error('Arquivos demais para um ZIP. Exporte um período menor.');
      const [hora, dia] = dataDos(new Date());
      const e = { nome: nome.replaceAll('\\', '/'), metodo: comprimir ? 8 : 0, hora, dia, crc: 0, comprimido: 0, tamanho: 0, inicio: pos };
      await gravar(cabecalho(e));
      const dados = pos;
      await pipeline(
        Buffer.isBuffer(origem) ? [origem] : fs.createReadStream(origem),
        async function* contar(fonte) { for await (const c of fonte) { e.crc = zlib.crc32(c, e.crc); e.tamanho += c.length; yield c; } },
        ...(comprimir ? [zlib.createDeflateRaw({ level: 6 })] : []),
        async (fonte) => { for await (const c of fonte) await gravar(c); },
      );
      if (e.tamanho > LIMITE) throw new Error('Arquivo grande demais para o ZIP.');
      e.comprimido = pos - dados;
      const h = cabecalho(e);
      await fh.write(h, 0, h.length, e.inicio); // agora com CRC e tamanhos reais
      entradas.push(e);
      return e;
    },
    async fechar() {
      const inicio = pos;
      for (const e of entradas) await gravar(cabecalho(e, true));
      const f = Buffer.alloc(22);
      f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(entradas.length, 8); f.writeUInt16LE(entradas.length, 10);
      f.writeUInt32LE(pos - inicio, 12); f.writeUInt32LE(inicio, 16);
      await gravar(f);
      await fh.close();
      return pos;
    },
    abortar: () => fh.close().catch(() => {}),
  };
}

const inflar = require('node:util').promisify(zlib.inflateRaw);
/**
 * Lê um ZIP que já está na memória. quer(nome) diz quais arquivos interessam; os outros nem são abertos.
 * Nada é gravado em disco com o nome que veio no arquivo, e há teto para cada arquivo e para a soma: um ZIP pequeno pode inchar para gigabytes.
 */
async function lerZip(b, { quer = () => true, maxArquivos = 500, maxArquivo = 10e6, maxTotal = 60e6 } = {}) {
  let f = -1; for (let o = b.length - 22; o >= Math.max(0, b.length - 65_557); o--) if (b.readUInt32LE(o) === 0x06054b50) { f = o; break; }
  if (f < 0) throw new Error('Este arquivo não é um ZIP, ou está incompleto.'); const n = b.readUInt16LE(f + 10); let o = b.readUInt32LE(f + 16); if (n === 0xffff || o === 0xffffffff) throw new Error('ZIP grande demais.'); if (n > 5000) throw new Error('O ZIP tem arquivos demais.');
  const l = []; let total = 0; const grandes = [];
  for (let k = 0; k < n; k++) {
    if (o + 46 > b.length || b.readUInt32LE(o) !== 0x02014b50) throw new Error('O ZIP está estragado.'); const sinais = b.readUInt16LE(o + 8); const metodo = b.readUInt16LE(o + 10); const crc = b.readUInt32LE(o + 16); const comp = b.readUInt32LE(o + 20); const tam = b.readUInt32LE(o + 24); const tn = b.readUInt16LE(o + 28); const inicio = b.readUInt32LE(o + 42);
    const nome = b.toString('utf8', o + 46, o + 46 + tn).replaceAll('\\', '/'); o += 46 + tn + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32); if (nome.endsWith('/') || /(^|\/)(__MACOSX\/|\.)/.test(nome) || !quer(nome)) continue;
    if (sinais & 1) throw new Error('O ZIP tem senha. Envie um sem senha.'); if (l.length >= maxArquivos) throw new Error(`O ZIP passa de ${maxArquivos} arquivos.`); if (tam > maxArquivo) { grandes.push(nome); continue; } if (![0, 8].includes(metodo)) throw new Error('O ZIP usa uma compressão que não leio. Compacte de novo, do jeito normal.');
    if (inicio + 30 > b.length || b.readUInt32LE(inicio) !== 0x04034b50) throw new Error('O ZIP está estragado.'); const de = inicio + 30 + b.readUInt16LE(inicio + 26) + b.readUInt16LE(inicio + 28); const cru = b.subarray(de, de + comp); if ((total += tam) > maxTotal) throw new Error(`O conteúdo do ZIP passa de ${Math.round(maxTotal / 1e6)} MB.`);
    let dados; try { dados = metodo ? await inflar(cru, { maxOutputLength: Math.max(1, tam) }) : Buffer.from(cru); } catch { throw new Error(`Não consegui abrir "${nome.slice(-60)}" dentro do ZIP.`); } if (dados.length !== tam || zlib.crc32(dados) !== crc) throw new Error(`"${nome.slice(-60)}" está estragado dentro do ZIP.`); l.push({ nome, dados });
  }
  return { arquivos: l, grandes };
}
module.exports = { criarZip, lerZip };
