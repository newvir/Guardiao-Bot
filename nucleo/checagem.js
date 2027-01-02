// "Testar tudo" do painel. Só confere: não muda nada nos servidores nem manda mensagem.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { randomBytes } = require('node:crypto'); const { DIA, cortar } = require('./util');
const MB = 1048576; const seg = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(ms)} ms`); const ok = (texto) => ({ estado: 'ok', texto }); const aviso = (texto) => ({ estado: 'aviso', texto }); const erro = (texto) => ({ estado: 'erro', texto });
const comPrazo = (p, ms) => { let t; return Promise.race([p, new Promise((_, nao) => { t = setTimeout(() => nao(new Error(`passou de ${seg(ms)} sem resposta`)), ms); })]).finally(() => clearTimeout(t)); };
function apito() { // 1,2 s de som, para testar a conversão de áudio
  const n = 57_600; const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48_000, 24); b.writeUInt32LE(96_000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let k = 0; k < n; k++) b.writeInt16LE(Math.round(Math.sin(k / 17) * 8000), 44 + k * 2); return b;
}

function conferirServidor(ctx, g, falta) {
  if (!g.available) return erro('O Discord diz que este servidor está fora do ar.'); if (ctx.travas.de(g.id)) return aviso('Travado por você: o bot não responde lá.'); const p = []; const f = falta(g); if (f.length) p.push(`Faltam permissões: ${f.join(', ')}. Se convidaram o bot só para um uso, é normal.`);
  const sumidos = []; for (const m of ctx.modulos.values()) { const c = ctx.cfg(g.id, m.nome); for (const x of m.campos ?? []) { const onde = /^cana(l|is)$/.test(x.tipo) ? g.channels.cache : /^cargos?$/.test(x.tipo) ? g.roles.cache : null; if (onde && [c?.[x.chave]].flat().some((id) => typeof id === 'string' && id && !onde.has(id))) sumidos.push(`${m.titulo} > ${x.nome}`); } }
  if (sumidos.length) p.push(`Canal ou cargo apagado no /config: ${sumidos.slice(0, 6).join('; ')}${sumidos.length > 6 ? ` e mais ${sumidos.length - 6}` : ''}.`);
  if (!ctx.db.get('SELECT 1 AS x FROM comandos_servidor WHERE guild = ?', g.id)) p.push('Os comandos não foram registrados: reinicie o bot.');
  const b = ctx.db.get('SELECT MAX(criado_em) AS em FROM backup_copias WHERE guild = ?', g.id).em; if (!b) p.push('Nenhum backup ainda.'); else if (ctx.agora() - b > 8 * DIA) p.push(`Último backup há ${Math.floor((ctx.agora() - b) / DIA)} dias.`);
  return p.length ? aviso(p.join(' ')) : ok('Permissões, canais, cargos, comandos e backup certos.');
}

async function testarTudo(ctx, { falta }) {
  const { client, db, pasta } = ctx; const itens = []; const inicio = Date.now();
  const t = async (grupo, nome, fn, prazo = 30_000) => { const a = performance.now(); let r; try { r = await comPrazo(Promise.resolve().then(fn), prazo); } catch (e) { r = erro(cortar(e.message, 300)); } itens.push({ grupo, nome, ms: Math.round(performance.now() - a), ...r }); };
  const D = 'Discord'; const M = 'Máquina'; const B = 'Partes do bot';
  await t(D, 'Conexão', () => (!client.isReady() ? erro('Desconectado. Se o token foi trocado no portal, coloque o novo na aba "Token e senha".') : client.ws.ping > 400 ? aviso(`Conectado, mas lento: ${client.ws.ping} ms.`) : ok(`Conectado${client.ws.ping >= 0 ? `, resposta em ${client.ws.ping} ms` : ''}.`)));
  if (client.isReady()) await t(D, 'Token e pedidos', async () => { const a = performance.now(); await client.rest.get('/users/@me'); const ms = performance.now() - a; return (ms > 1500 ? aviso : ok)(`O Discord aceitou o token em ${seg(ms)}.`); }, 15_000);
  await t(D, 'Limite de pedidos', () => { const l = ctx.medidas.limites(); return l.n && Date.now() - l.ultimo < 3600e3 ? aviso(`O Discord pediu para esperar ${l.n} vezes desde que o bot ligou. A última: ${l.rota}.`) : ok('Nenhuma espera na última hora.'); });
  await t(M, 'Banco de dados', () => { const f = path.join(pasta, 'bot.db'); const b = [f, `${f}-wal`].reduce((n, x) => n + (fs.statSync(x, { throwIfNoEntry: false })?.size ?? 0), 0); let escreve; db.exec('BEGIN'); try { db.exec('CREATE TABLE painel_teste (x INTEGER)'); db.exec('INSERT INTO painel_teste VALUES (1)'); escreve = true; } finally { db.exec('ROLLBACK'); } if (b > 300 * MB) return aviso(`Grava certo. Pulei a conferência completa: ele tem ${Math.round(b / MB)} MB e o bot pararia durante ela.`); const r = Object.values(db.sql.prepare('PRAGMA quick_check(1)').get())[0]; return r === 'ok' && escreve ? ok(`Inteiro e gravando (${(b / MB).toFixed(1).replace('.', ',')} MB).`) : erro(`O banco está danificado: ${r}. Baixe a última cópia boa em Backups.`); });
  await t(M, 'Pasta de dados', () => { const f = path.join(pasta, `.teste-${randomBytes(4).toString('hex')}`); fs.writeFileSync(f, 'x'); fs.rmSync(f); return ok('Consigo criar e apagar arquivos.'); });
  await t(M, 'Espaço em disco', () => { const d = fs.statfsSync(pasta); const l = d.bavail * d.bsize; const p = l / (d.blocks * d.bsize); const x = `Restam ${(l / 1024 / MB).toFixed(1).replace('.', ',')} GB (${Math.round(p * 100)}%).`; return l < 300 * MB ? erro(x) : p < 0.1 ? aviso(x) : ok(x); });
  await t(M, 'Memória', () => { let livre = os.freemem(); try { livre = Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) * 1024; } catch { /* não é Linux */ } const x = `${Math.round(livre / MB)} MB disponíveis; o bot usa ${Math.round(process.memoryUsage.rss() / MB)} MB.`; return livre < 100 * MB ? erro(x) : livre < 250 * MB ? aviso(x) : ok(x); });
  await t(B, 'Desenhar imagem', async () => { const p = await require('./oficina').desenhar('ranking', { titulo: 'Teste', sub: 'painel', cena: 'nenhuma', tema: 'noite', mascote: false, partes: [{ titulo: 'Mensagens', icone: 'pena', podio: true, maior: 1, itens: [{ pos: 1, nome: 'Teste', usuario: 'teste', valor: '1', v: 1, foto: null, eu: false }] }] }); return p.subarray(1, 4).toString('latin1') === 'PNG' ? ok('Desenhou um ranking de teste.') : erro('A imagem saiu estragada.'); }, 40_000);
  await t(B, 'Converter áudio', async () => { const r = await require('./audio').preparar(apito()); return r.segundos >= 1 ? ok('Converteu um som de teste.') : erro('O áudio saiu vazio.'); }, 40_000);
  await t(B, 'Entrar em call', () => { require('@discordjs/voice'); const s = fs.readdirSync(path.join(__dirname, 'sons')).filter((f) => f.endsWith('.ogg')); return s.length ? ok(`Biblioteca de voz e ${s.length} áudios prontos.`) : erro('Faltam os áudios da pasta nucleo/sons.'); });
  await t(B, 'Tarefas automáticas', () => { const l = ctx.medidas.lista().filter((x) => x.tipo === 'tarefa'); const f = l.filter((x) => x.falhas); return f.length ? aviso(`Já falharam desde que o bot ligou: ${f.map((x) => `${x.nome} (${x.falhas} de ${x.n})`).join(', ')}. Veja Registros.`) : ok(l.length ? `${l.length} rodando sem falha.` : 'O bot acabou de ligar; ainda não rodaram.'); });
  for (const g of client.guilds.cache.values()) await t('Servidores', g.name, () => conferirServidor(ctx, g, falta));
  return { em: inicio, ms: Date.now() - inicio, itens };
}
module.exports = { testarTudo, conferirServidor };
