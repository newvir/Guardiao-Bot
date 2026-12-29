// Limpeza diária dos arquivos da máquina do bot.
const { test, describe } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { usar, limpo } = require('./apoio-e2e'); const DIA = 864e5;
const L = (m) => m.bot.mods.mapa.get('limpeza');
const por = (m, rel, dias = 0, n = 5000) => { const f = path.join(m.ctx.pasta, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.alloc(n, 1)); const t = Date.now() / 1000 - dias * 86400; fs.utimesSync(f, t, t); return f; };
const ha = (...l) => l.map((f) => fs.existsSync(f)); const passar = async (m, dias) => { m.d.avancar(dias * DIA); await L(m).diaria(m.ctx); await m.d.quieto(); };
const exportacao = (m, g, resultado, estado = 'pronta') => Number(m.bot.db.run('INSERT INTO arquivo_exportacoes (guild, autor, estado, resultado, criado_em) VALUES (?, ?, ?, ?, 0)', g, m.dono.id, estado, resultado).lastInsertRowid);

describe('limpeza automática', () => {
  test('exportações: 7 dias se foi por DM, 30 se é a única cópia; a que roda não é tocada; avisa nos registros', usar({}, async (m) => {
    const { g } = m; m.cfg('geral', { canalLogs: m.canais[0].id }); const [a, b, c, r] = [exportacao(m, g.id, 'x. Enviada na sua DM. y'), exportacao(m, g.id, 'Grande demais para enviar por DM.'), exportacao(m, g.id, 'Enviada na sua DM.'), exportacao(m, g.id, '', 'pausada')]; const nome = (id) => `exportacoes/${g.id}/servidor-${g.id}-20260101-0000-${id}.zip`;
    const [fa, fb, fc] = [por(m, nome(a), 8), por(m, nome(b), 8), por(m, nome(c), -5)]; const alheio = por(m, `exportacoes/${g.id}/meu-arquivo.txt`, 400); const and = por(m, `exportacoes/${g.id}/em-andamento-${r}/dados/x.json`, 1); m.bot.db.run("UPDATE arquivo_exportacoes SET estado = 'rodando' WHERE id = ?", r); fs.utimesSync(path.dirname(path.dirname(and)), 1, 1);
    await L(m).varrer(m.ctx); assert.deepEqual(ha(fa, fb, fc), [true, true, true], 'apagou antes do prazo contado da atualização'); await passar(m, 8); assert.deepEqual(ha(fa, fb, fc, alheio, and), [false, true, true, true, true]); assert.match((await m.logs()).join(), /1 exportação antiga/);
    m.bot.db.run("UPDATE arquivo_exportacoes SET estado = 'erro' WHERE id = ?", r); fs.utimesSync(fb, 1, 1); await passar(m, 30); assert.deepEqual(ha(fb, and, alheio), [false, false, true]); assert.match(m.ctx.prazoExportacao(g.id, false), /30 dias.*outro lugar/); assert.match(m.ctx.prazoExportacao(g.id, true), /7 dias/); m.cfg('limpeza', { ativo: false }); assert.equal(m.ctx.prazoExportacao(g.id, true), ''); limpo(m);
  }));
  test('fundo de perfil: fica com quem está, sai 30 dias depois de quem saiu, volta zera a conta, e sem resposta do Discord nada some', usar({}, async (m) => {
    const { d, g, ana } = m; const u = m.pessoa('foi'); const w = m.pessoa('voltou'); const [fa, fu, fw] = [ana, u, w].map((x) => por(m, `perfil-${g.id}-${x.id}.png`)); const bruto = [u, w]; for (const x of bruto) await d.sairMembro(g, x); await passar(m, 1); await passar(m, 28); assert.deepEqual(ha(fa, fu, fw), [true, true, true]); await d.entrarMembro(g, w); await passar(m, 1); 
    const guild = m.gd(); const certo = guild.members.fetch; guild.members.fetch = async () => { throw new Error('fora do ar'); }; await passar(m, 5); assert.deepEqual(ha(fa, fu, fw), [true, true, true]); guild.members.fetch = certo; await passar(m, 1); assert.deepEqual(ha(fa, fu, fw), [true, false, true]); limpo(m);
  }));
  test('servidor que tirou o bot, sobras, uma vez por dia, desligada', usar({}, async (m) => {
    const { g } = m; const outro = '999999999999999999'; const l = [por(m, `perfil-${outro}-1.png`), por(m, `fundo-${outro}.png`), por(m, `recepcao/${outro}.ogg`), por(m, `exportacoes/${outro}/servidor-${outro}-20260101-0000-9.zip`)]; const meu = [por(m, `recepcao/${g.id}.ogg`, 900), por(m, `fundo-${g.id}.png`, 900)]; const sobra = [por(m, 'x.json.tmp', 2), por(m, 'anuncio-77', 2), por(m, 'recepcao/1.ogg.novo', 2)]; const nova = por(m, 'y.json.tmp', -0.5);
    await passar(m, 1); assert.deepEqual(ha(...l, ...meu, ...sobra, nova), [true, true, true, true, true, true, false, false, false, true]); const t = por(m, 'z.json.tmp', 2); await L(m).diaria(m.ctx); assert.ok(fs.existsSync(t), 'rodou duas vezes no mesmo dia'); m.ctx.salvarCfg(outro, 'limpeza', { ativo: false }); await passar(m, 40); assert.ok(ha(...l).every(Boolean)); m.ctx.salvarCfg(outro, 'limpeza', { ativo: true }); await passar(m, 31); assert.ok(ha(...l).some((x) => !x)); assert.ok(ha(...meu).every(Boolean)); limpo(m);
  }));
  test('banco: devolve o espaço só quando sobra bastante, sem perder dados', usar({}, async (m) => {
    const { db } = m.bot; const M = L(m); M.limites.livre = 1e6; db.exec('CREATE TABLE teste (id INTEGER PRIMARY KEY, x TEXT)'); db.transacao(() => { for (let k = 0; k < 6000; k++) db.run('INSERT INTO teste VALUES (?, ?)', k, 'a'.repeat(1000)); }); assert.equal(M.compactar(m.ctx), 0); db.run('DELETE FROM teste WHERE id > 10'); assert.ok(M.compactar(m.ctx) > 4e6); assert.equal(db.get('SELECT COUNT(*) AS n FROM teste').n, 11); assert.equal(db.get('PRAGMA integrity_check').integrity_check, 'ok'); M.limites.livre = 20e6; limpo(m);
  }));
});
