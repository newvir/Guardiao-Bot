// Perguntas da triagem, respostas guardadas e cargos de cada resposta. Do nascimento só ficam o dia e o mês: o ano serve para conferir a idade e é descartado.
const { ModalBuilder, LabelBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { cortar } = require('./util');

const CAMPOS = { genero: 'Gênero', idade: 'Idade', status: 'Status de relacionamento', dm: 'DM (mensagem privada)', nascimento: 'Data de nascimento', regiao: 'Região' };
const SITUACOES = [['obrigatorio', 'Obrigatório'], ['opcional', 'Opcional'], ['desligado', 'Não perguntar']];
const FAIXAS = [[18, 24], [25, 34], [35, 44], [45, 99]];
const NAO_DIZ = /^prefiro n[ãa]o/i;
const faixaDe = (n) => { const f = FAIXAS.find(([a, b]) => n >= a && n <= b); return !f ? null : f[0] === 45 ? '45 anos ou mais' : `${f[0]} a ${f[1]} anos`; };
const opcoesDe = (c, campo) => [...new Set(c[{ genero: 'generos', status: 'relacoes', dm: 'dms', regiao: 'regioes' }[campo]].map((x) => cortar(x.trim(), 100)).filter(Boolean))].slice(0, 25);

const juntos = (c) => c.idade !== 'desligado' && c.nascimento === 'opcional';

function modal(c, ficha) {
  const m = new ModalBuilder().setCustomId('rc:enviar').setTitle('Triagem'); const n = (k) => c[k]; let quantos = 0;
  const por = (k, dica, comp) => { if (n(k) === 'desligado') return; quantos++; const l = new LabelBuilder().setLabel(cortar(`${CAMPOS[k]}${n(k) === 'opcional' ? ' (opcional)' : ''}`, 45)); if (dica) l.setDescription(cortar(dica, 100)); comp(l); m.addLabelComponents(l); };
  const menu = (k) => (l) => { const s = new StringSelectMenuBuilder().setCustomId(k).setRequired(n(k) === 'obrigatorio').setPlaceholder('Escolha').addOptions(opcoesDe(c, k).map((x) => ({ label: x, value: x, default: ficha?.[k] === x }))); s.setMinValues(n(k) === 'obrigatorio' ? 1 : 0); l.setStringSelectMenuComponent(s); };
  const texto = (k, ph, min, max) => (l) => { const t = new TextInputBuilder().setCustomId(k).setStyle(TextInputStyle.Short).setPlaceholder(ph).setRequired(n(k) === 'obrigatorio').setMaxLength(max); if (min) t.setMinLength(min); l.setTextInputComponent(t); };
  if (opcoesDe(c, 'genero').length) por('genero', null, menu('genero'));
  // O Discord só aceita 5 campos: idade e nascimento dividem um. Com o nascimento obrigatório, a idade sai dele.
  const j = juntos(c); if (j) { quantos++; const obr = c.idade === 'obrigatorio'; m.addLabelComponents(new LabelBuilder().setLabel(`Idade ou data de nascimento${obr ? '' : ' (opcional)'}`).setDescription('Com a data você ganha parabéns no dia. O ano não fica guardado.').setTextInputComponent(new TextInputBuilder().setCustomId('idade').setStyle(TextInputStyle.Short).setPlaceholder('27 ou 25/08/1998').setRequired(obr).setMaxLength(10))); }
  else if (c.nascimento === 'desligado') por('idade', c.maiores ? 'Só números. Aqui é só para maiores de 18.' : 'Só números.', texto('idade', '27', 0, 3)); else por('nascimento', 'Para ganhar parabéns. Só o dia e o mês ficam guardados.', texto('nascimento', 'DD/MM/AAAA', 0, 10));
  if (opcoesDe(c, 'status').length) por('status', null, menu('status')); if (opcoesDe(c, 'dm').length) por('dm', 'As pessoas podem te chamar no privado?', menu('dm')); if (opcoesDe(c, 'regiao').length) por('regiao', 'Onde você mora, sem dizer a cidade.', menu('regiao')); return quantos ? m : null;
}

// Devolve { menor: true } ou as respostas conferidas. hoje: { a, m, d } (mês de 1 a 12).
function ler(c, campo, hoje) {
  const r = { genero: null, idade: null, status: null, dm: null, regiao: null, nasc: null }; let doAno = null; const pede = (k) => c[k] !== 'desligado';
  const exige = (k, v) => { if (!v && c[k] === 'obrigatorio') throw new Error(`Falta responder: ${CAMPOS[k]}.`); return v; };
  let idade = pede('idade') ? campo('idade')?.trim() || null : null; let nasc = pede('nascimento') ? campo('nascimento')?.trim() || null : null;
  if (juntos(c) && idade && !/^\d{1,3}$/.test(idade)) { if (!/\d/.test(idade)) throw new Error('Escreva a idade, como 27, ou a data de nascimento, como 25/08/1998.'); nasc = idade; idade = null; } exige('nascimento', nasc);
  if (nasc) {
    const m = /^(\d{1,2})\s*[/.\- ]\s*(\d{1,2})(?:\s*[/.\- ]\s*(\d{4}))?$/.exec(nasc) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(nasc); if (!m) throw new Error('Escreva a data de nascimento como 25/08/1998.');
    const [dia, mes, ano] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null]; const f = new Date(Date.UTC(ano ?? 2024, mes - 1, dia)); if (mes < 1 || mes > 12 || dia < 1 || f.getUTCMonth() !== mes - 1 || (ano && (ano < hoje.a - 100 || ano > hoje.a))) throw new Error('Essa data de nascimento não existe.');
    if (!ano && c.idade === 'obrigatorio') throw new Error('Escreva a data com o ano, como 25/08/1998. O ano só confere a idade e não fica guardado.');
    r.nasc = { dia, mes }; if (ano) doAno = hoje.a - ano - (hoje.m < mes || (hoje.m === mes && hoje.d < dia) ? 1 : 0);
  }
  if (idade) { if (!/^\d{1,3}$/.test(idade) || Number(idade) < 5 || Number(idade) > 100) throw new Error('Escreva a idade só com números, como 27.'); idade = Number(idade); }
  if (c.maiores && [idade, doAno].some((n) => n != null && n < 18)) return { menor: true };
  if (pede('idade')) r.idade = idade ?? doAno; exige('idade', r.idade);
  for (const k of ['genero', 'status', 'dm', 'regiao']) if (pede(k)) { const v = campo(k); r[k] = opcoesDe(c, k).includes(v) ? v : null; if (opcoesDe(c, k).length) exige(k, r[k]); }
  return r;
}
// Nome do cargo de cada resposta. "Prefiro não dizer" não vira cargo.
const cargosDe = (r) => Object.fromEntries([['genero', r.genero], ['idade', r.idade ? faixaDe(r.idade) : null], ['status', r.status], ['dm', r.dm], ['regiao', r.regiao]].map(([k, v]) => [k, v && !NAO_DIZ.test(v) ? cortar(k === 'dm' ? `DM ${v.charAt(0).toLowerCase()}${v.slice(1)}` : v, 100) : null]));
const resumo = (r) => [['Gênero', r.genero], ['Idade', r.idade], ['Status', r.status], ['DM', r.dm], ['Região', r.regiao]].filter(([, v]) => v).map(([k, v]) => `**${k}:** ${v}`).join('\n');
module.exports = { CAMPOS, SITUACOES, modal, ler, cargosDe, resumo, faixaDe, opcoesDe };
