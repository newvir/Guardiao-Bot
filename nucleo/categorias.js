// Categorias de comandos: cada servidor só registra as que estão ligadas, para a lista do "/" ficar curta.
const { createHash } = require('node:crypto');
const { explicar } = require('./util');

const modulo = (nome) => ({ ler: (ctx, g) => ctx.cfg(g, nome).ativo, salvar: (ctx, g, v) => ctx.salvarCfg(g, nome, { ativo: v }) });
// liga: a parte para de funcionar quando desligada. Sem isso, só os comandos somem. diario: fica no botão "Só o dia a dia".
const CATEGORIAS = [
  { id: 'geral', nome: 'Geral', descricao: 'Configurar o bot e ver os comandos.', comandos: ['config', 'modulos', 'instalar', 'ajuda', 'privacidade'] },
  { id: 'estatisticas', nome: 'Estatísticas', descricao: 'Rankings, horas em call, gráficos e contadores.', comandos: ['ranking', 'stats', 'contador', 'estatisticas'], liga: modulo('estatisticas') },
  { id: 'cargos', nome: 'Cargos por atividade', descricao: 'Cargos por horas em call, mensagens ou tempo de casa.', comandos: ['cargo-atividade'], dica: '**Cargos por atividade:** use `/cargo-atividade pronto` para um conjunto pronto, ou `/cargo-atividade niveis` para os seus.',
    liga: { ler: (ctx, g) => { const c = ctx.cfg(g, 'estatisticas'); return c.ativo && (c.cargosAtivos ?? true); }, salvar: (ctx, g, v) => ctx.salvarCfg(g, 'estatisticas', { cargosAtivos: v, ...(v ? { ativo: true } : {}) }) } }, // precisa da contagem ligada
  { id: 'boasvindas', nome: 'Boas-vindas', descricao: 'Mensagem com imagem para quem entra e quem sai.', comandos: ['boas-vindas'], liga: modulo('boasvindas'), dica: '**Boas-vindas:** escolha os canais em `/boas-vindas`.' },
  { id: 'aniversarios', nome: 'Aniversários', descricao: 'Cada um cadastra a data, e o bot dá os parabéns.', comandos: ['aniversario'], liga: modulo('aniversarios'), dica: '**Aniversários:** escolha o canal em `/config` > **Aniversários**.' },
  { id: 'comunidade', nome: 'Comunidade', descricao: 'Anúncios, sugestões, destaques, lembretes, automações e formulários.', comandos: ['anuncio', 'sugestao', 'destaques', 'lembrete', 'aviso-impulso', 'resposta-automatica', 'automacao', 'formulario', 'fixar-aviso'] },
  { id: 'chamar', nome: 'Chamadas', descricao: 'Tags de jogo, call e chat, com tempo de espera.', comandos: ['chamar', 'minhas-tags', 'chamadas'], liga: modulo('chamar'), dica: '**Chamadas:** crie as tags com `/chamadas criar` e publique os botões com `/chamadas painel`.' },
  { id: 'salas', nome: 'Salas temporárias', descricao: 'Cada um cria a própria call, que some quando esvazia.', comandos: ['sala'], liga: modulo('salas'), dica: '**Salas temporárias:** use `/sala configurar`.' },
  { id: 'bump', nome: 'Bump', descricao: 'Lembrete e ranking do /bump do DISBOARD.', comandos: ['bumps'], liga: modulo('bump'), dica: '**Lembrete de bump:** use `/bumps configurar`.' },
  { id: 'eventos', nome: 'Eventos e sorteios', descricao: 'Encontros com lista de presença e sorteios com botão.', comandos: ['evento', 'sorteio'] },
  { id: 'perfil', nome: 'Perfil e informações', descricao: 'Cartão de perfil com imagem, insígnias, fotos e dados.', comandos: ['perfil', 'predefinicao', 'insignia', 'avatar', 'info', 'ping', 'Ver perfil'] },
  { id: 'moderacao', nome: 'Moderação', descricao: 'Punir, limpar mensagens, trancar canais, cargos e voz.', comandos: ['punir', 'perdoar', 'historico', 'caso', 'nota', 'limpar', 'trancar', 'destrancar', 'cargo', 'lento', 'voz', 'apelido', 'banidos', 'punidos', 'equipe', 'auditoria', 'Punir', 'Ver histórico', 'Apagar daqui para baixo', 'Denunciar mensagem', 'Denunciar usuário'], diario: true },
  { id: 'protecao', nome: 'Proteção', descricao: 'Spam, contas suspeitas, raids e anti-nuke.', comandos: ['antispam', 'marcacoes', 'suspeito', 'panico', 'limpar-raid', 'antinuke', 'ataques'], diario: true },
  { id: 'verificacao', nome: 'Verificação +18', descricao: 'Verificação de idade, áudio de boas-vindas e triagem.', comandos: ['verificacao', 'painel-simples', 'recepcao', 'triagem'] },
  { id: 'atendimento', nome: 'Atendimento', descricao: 'Conversas da equipe com membros por mensagem privada.', comandos: ['atendimento', 'falar-com-equipe'], diario: true },
  { id: 'organizar', nome: 'Organizar o servidor', descricao: 'Permissões, canais, cargos, emojis, modelos e manutenção.', comandos: ['montar-servidor', 'permissoes', 'estrutura', 'modelos', 'canal', 'servidor', 'copiar-cargos', 'menu-cargos', 'cargo-automatico', 'emoji', 'meu-modelo'] },
  { id: 'casal', nome: 'Servidor de casal', descricao: 'Modelos e painéis para um servidor só de duas pessoas.', comandos: ['casal'] },
  { id: 'visual', nome: 'Aparência', descricao: 'Enfeitar nomes e encurtar tags.', comandos: ['decorar', 'tag'] },
  { id: 'backup', nome: 'Backup e cópia', descricao: 'Backups, replicar o servidor e salvar conversas.', comandos: ['backup', 'replicar', 'arquivo'] },
];

// Página "Comece aqui" da /ajuda: funcionam num servidor recém-chegado, sem configurar nada antes. O teste de comandos avulsos confere.
const AVULSOS = ['perfil ver', 'perfil editar', 'ranking', 'stats membro', 'stats servidor', 'lembrete criar', 'aniversario cadastrar', 'avatar', 'info pessoa', 'info servidor', 'tag',
  'punir avisar', 'cargo dar', 'limpar canal', 'limpar usuario', 'trancar canal', 'suspeito', 'nota adicionar', 'apelido corrigir-todos',
  'montar-servidor criar', 'cargo-atividade pronto', 'estatisticas painel', 'anuncio criar', 'sugestao painel', 'aniversario painel', 'destaques configurar', 'boas-vindas', 'menu-cargos criar', 'fixar-aviso criar', 'resposta-automatica criar', 'automacao criar', 'formulario criar', 'backup criar', 'decorar', 'modelos'];

function criarCategorias(ctx, comandos) {
  const dona = new Map(CATEGORIAS.flatMap((c) => c.comandos.map((n) => [n, c.id]))); const faltam = [...comandos.keys()].filter((n) => !dona.has(n)); if (faltam.length) throw new Error(`Comando sem categoria: ${faltam.join(', ')}`);
  ctx.categorias = CATEGORIAS.map((c) => ({ ...c, comandos: c.comandos.map((n) => comandos.get(n)).filter(Boolean) })).filter((c) => c.comandos.length);
  const por = new Map(ctx.categorias.map((c) => [c.id, c]));
  ctx.categoriaLigada = (gid, id) => { const c = por.get(id); if (!c) return false; if (id === 'geral') return true; return c.liga ? Boolean(c.liga.ler(ctx, gid)) : !ctx.cfg(gid, 'geral').escondidas.includes(id); };
  ctx.ligarCategoria = (gid, id, v) => { const c = por.get(id); if (c.liga) c.liga.salvar(ctx, gid, v); else { const l = ctx.cfg(gid, 'geral').escondidas.filter((x) => x !== id); ctx.salvarCfg(gid, 'geral', { escondidas: v ? l : [...l, id] }); } };
  ctx.comandoLigado = (gid, nome) => ctx.categoriaLigada(gid, dona.get(nome));

  let globais = new Map(); const ids = new Map(); const filas = new Map(); const esperas = new Map();
  const mapa = (l) => new Map([...l.values()].map((c) => [c.name, c.id]));
  ctx.idComando = (gid, nome) => ids.get(gid)?.get(nome) ?? globais.get(nome) ?? null;
  // Só fala com o Discord quando a lista muda: há um limite diário de comandos criados por servidor. Devolve o erro, ou null.
  async function sincronizar(guild, forcar) {
    const lista = ctx.categorias.filter((c) => c.id !== 'geral' && ctx.categoriaLigada(guild.id, c.id)).flatMap((c) => c.comandos.map((x) => x.dados.toJSON())); const resumo = createHash('sha1').update(ctx.client.user.id + JSON.stringify(lista)).digest('hex');
    const l = ctx.db.get('SELECT resumo, ids FROM comandos_servidor WHERE guild = ?', guild.id); if (!forcar && l?.resumo === resumo) { ids.set(guild.id, new Map(JSON.parse(l.ids))); return null; }
    try { const m = mapa(await guild.commands.set(lista)); if (ctx.desligado) return null; ids.set(guild.id, m); ctx.db.run('INSERT INTO comandos_servidor VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET resumo = excluded.resumo, ids = excluded.ids', guild.id, resumo, JSON.stringify([...m])); return null; } catch (e) { console.error(`[${guild.name}] comandos não registrados: ${e.message}`); return explicar(e); }
  }
  ctx.sincronizarComandos = (guild, forcar = false) => { const p = (filas.get(guild.id) ?? Promise.resolve()).then(() => sincronizar(guild, forcar)); filas.set(guild.id, p); return p; };
  ctx.registrarComandos = async () => {
    for (const g of ctx.client.guilds.cache.values()) if (g.available) await ctx.sincronizarComandos(g);
    // Por último, para ninguém ficar sem comandos na passagem da versão antiga, em que todos eram globais.
    await ctx.client.application.commands.set(por.get('geral').comandos.map((c) => c.dados.toJSON())).then((l) => { globais = mapa(l); }, (e) => console.error('Comandos não registrados:', e.message));
  };
  ctx.client.on('guildCreate', (g) => { ctx.sincronizarComandos(g, true); });
  ctx.client.on('guildAvailable', (g) => { if (ctx.client.isReady()) ctx.sincronizarComandos(g); });
  ctx.client.on('guildDelete', (g) => { ids.delete(g.id); ctx.db.run('DELETE FROM comandos_servidor WHERE guild = ?', g.id); });
  // Quem liga ou desliga uma parte pelo /config também muda a lista.
  ctx.bus.on('cfgSalva', ({ guildId }) => { if (!ctx.client.isReady() || esperas.has(guildId)) return; esperas.set(guildId, setTimeout(() => { esperas.delete(guildId); const g = ctx.client.guilds.cache.get(guildId); if (g?.available && !ctx.desligado) ctx.sincronizarComandos(g); }, 1500).unref()); });
}
module.exports = { criarCategorias, CATEGORIAS, AVULSOS };
