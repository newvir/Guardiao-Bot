// Entra numa call e toca um áudio já convertido (nucleo/audio.js). A biblioteca só é carregada na primeira call.
const { Readable } = require('node:stream');
const { pacotesDe } = require('./audio');

let V = null;
const lib = () => { if (!V) { try { V = require('@discordjs/voice'); } catch { throw new Error('Falta instalar a parte de voz: rode `npm install` na pasta do bot e ligue de novo.'); } } return V; };

/** Devolve { tocar(ogg, aoFim) -> { segundos() }, parar(), sair() }. aoCair: o bot perdeu a call sem ter pedido. */
async function entrar(canal, aoCair) {
  const L = lib(); const c = L.joinVoiceChannel({ channelId: canal.id, guildId: canal.guild.id, adapterCreator: canal.guild.voiceAdapterCreator, selfDeaf: true, selfMute: false, group: 'recepcao' });
  const p = L.createAudioPlayer({ behaviors: { noSubscriber: L.NoSubscriberBehavior.Play } }); let fora = false; let fim = null;
  const sair = () => { if (fora) return; fora = true; fim = null; p.stop(true); if (c.state.status !== 'destroyed') c.destroy(); };
  c.on('error', (e) => console.error(`[${canal.guild.name}] voz: ${e.message}`)); p.on('error', (e) => console.error(`[${canal.guild.name}] áudio: ${e.message}`));
  try { await L.entersState(c, 'ready', 20_000); } catch { sair(); throw new Error('Não consegui conectar na chamada.'); }
  // Uma queda curta de rede volta sozinha. Sem volta em 5 segundos, acabou.
  c.on('disconnected', async () => { try { await Promise.race([L.entersState(c, 'signalling', 5000), L.entersState(c, 'connecting', 5000)]); } catch { if (!fora) { sair(); aoCair?.(); } } });
  c.on('destroyed', () => { if (!fora) { sair(); aoCair?.(); } });
  c.subscribe(p); p.on('idle', () => { const f = fim; fim = null; f?.(); });
  return {
    tocar(ogg, aoFim) { fim = null; p.stop(true); const r = L.createAudioResource(Readable.from(pacotesDe(ogg).pacotes), { inputType: L.StreamType.Opus }); fim = aoFim; p.play(r); return { segundos: () => r.playbackDuration / 1000 }; },
    parar() { fim = null; p.stop(true); }, sair,
  };
}
module.exports = { entrar };
