// Figuras de emoji para desenhar nas imagens. Arte: Twemoji (CC-BY 4.0). O arquivo só é lido quando alguém usa.
const fs = require('node:fs'); const path = require('node:path');
let indice; let base = 0; let arq;
function abrir() { if (indice) return; arq = fs.readFileSync(path.join(__dirname, 'emojis.bin')); const n = arq.readUInt32BE(0); indice = JSON.parse(arq.toString('utf8', 4, 4 + n)); base = 4 + n; }
/** PNG de 48 x 48 de um emoji comum, ou null. */
function emojiPng(t) { abrir(); const c = [...String(t ?? '').trim()].map((x) => x.codePointAt(0)).filter((x) => x !== 0xfe0f); const k = (l) => l.map((x) => x.toString(16).padStart(4, '0')).join('-'); const e = indice[k(c)] ?? indice[k(c.filter((x) => x < 0x1f3fb || x > 0x1f3ff))]; return e ? Buffer.from(arq.subarray(base + e[0], base + e[0] + e[1])) : null; }
module.exports = { emojiPng };
