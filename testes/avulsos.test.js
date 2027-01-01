// Num servidor recém-chegado, nenhum comando pode estar escondido, e os da página "Comece aqui" precisam funcionar sozinhos.
const { test } = require('node:test'); const assert = require('node:assert/strict');
const { usar, limpo } = require('./apoio-e2e'); const { AVULSOS } = require('../nucleo/categorias');
const antes = (d, g, pessoa) => ({ alvo: pessoa('alvo'), cargo: d.criarCargo(g, { nome: 'Teste' }) });

test('servidor novo vê todos os comandos', usar({}, async (m) => {
  const vistos = new Set([...m.d.comandos.get(m.g.id).values(), ...m.d.comandos.get('global').values()].map((c) => c.name)); assert.deepEqual([...m.bot.mods.comandos.keys()].filter((n) => !vistos.has(n)), []); limpo(m);
}));
test('comandos do "Comece aqui" funcionam sem configurar nada', usar({ antes }, async (m) => {
  const { d, admin, dono, alvo, cargo, geral, canais } = m; const aj = await d.usarComando(admin, geral, 'ajuda'); assert.match(aj.texto, /Comece aqui/); assert.doesNotMatch((await d.usarComando(alvo, geral, 'ajuda')).texto, /punir|cargo-atividade|painel/);
  const op = { 'lembrete criar': { quando: '2h', texto: 'oi' }, 'aniversario cadastrar': { dia: 1, mes: 1 }, 'info pessoa': {}, tag: { texto: 'teste' }, 'punir avisar': { usuario: alvo, motivo: 'teste' }, 'cargo dar': { usuario: alvo, cargo }, 'limpar canal': { quantidade: 5 }, 'limpar usuario': { usuario: alvo }, 'trancar canal': { motivo: 'teste' }, suspeito: { membro: alvo }, 'nota adicionar': { usuario: alvo, texto: 'nota' }, 'cargo-atividade pronto': { estilo: 'plantao' }, 'destaques configurar': { canal: canais[1] }, 'menu-cargos criar': { titulo: 'Cores' }, 'fixar-aviso criar': { texto: 'Leia as regras' }, 'formulario criar': { nome: 'Equipe' }, 'resposta-automatica criar': { quando: 'oi', responder: 'olá' } };
  for (const nome of AVULSOS) {
    assert.ok(aj.texto.includes(`</${nome}:`), `${nome} fora da ajuda`); d.avancar(10_000); const c = nome === 'trancar canal' ? canais[2] : geral;
    await d.enviarMensagem(alvo, c, 'oi gente'); const r = await d.usarComando(dono, c, nome, op[nome] ?? {}); const t = r.modal ? 'janela' : r.texto || (r.mensagem?.attachments?.length ? 'imagem' : ''); assert.ok(t, `${nome} não respondeu nada`); assert.doesNotMatch(t, /⚠️ (?!São|Quem já tem)|est[áã]o? desligad|ainda não t[eê]m|Ligue|não está configurad/, nome);
  }
  assert.equal(m.cfg('comunidade').canalSugestoes, geral.id); assert.equal(m.cfg('aniversarios').canal, geral.id); limpo(m);
}));
