// O que pessoas fazem no Discord: entrar, escrever, usar comandos, clicar. Lança ErroUsuario quando o cliente real não deixaria.
const R = require('./permissoes');
const { DiscordFalso, copia } = require('./servidor');
const { tratar, criarMensagem, mudarVoz, remover, podeEscrever, limparConvites, anunciar } = require('./rotas');
const { tam } = require('./validacao');

const { P } = R;
class ErroUsuario extends Error {}
const nao = (m) => { throw new ErroUsuario(m); };
const idDe = (x) => x?.id ?? x;

// O que a pessoa vê depois de usar um comando ou componente.
class Resposta {
  constructor(d, i) { this._d = d; this._i = i; }
  get tipo() { return this._i.tipoResposta ?? null; } // 4 responder, 5 pensando, 6/7 atualizar, 8 autocompletar, 9 modal
  get falhou() { return !this._i.tipoResposta || this._i.pensando; } // sem resposta, ou "pensando" para sempre
  get modal() { return this._i.modal ?? null; }
  get escolhas() { return this._i.escolhas ?? null; }
  get mensagem() { return this._i.original ?? null; }
  get seguintes() { return this._i.seguintes; }
  get efemera() { return Boolean(this.mensagem?.flags & 64); }
  get texto() { return [this.mensagem, ...this.seguintes].filter(Boolean).map(textoDe).join('\n'); }
}
// Todo o texto visível de uma mensagem, inclusive embeds e componentes.
function textoDe(m) {
  const l = [m.content];
  for (const e of m.embeds ?? []) l.push(e.author?.name, e.title, e.description, ...(e.fields ?? []).flatMap((f) => [f.name, f.value]), e.footer?.text);
  for (const c of componentes(m)) l.push(c.label, c.content, c.placeholder);
  return l.filter(Boolean).join('\n');
}
const componentes = (m) => { const l = []; const f = (c) => { if (!c) return; l.push(c); c.components?.forEach(f); f(c.accessory); f(c.component); }; (m?.components ?? []).forEach(f); return l; };

const acoes = {
  // Executa uma rota REST como se fosse a pessoa (dono, admin...), com as permissões dela.
  async como(ator, metodo, rota, corpo = {}, { motivo, esperar = true } = {}) {
    const r = await tratar(this, { metodo, rota, q: new URLSearchParams(), corpo: structuredClone(corpo), arquivos: [], motivo, ator: idDe(ator) });
    if (esperar) await this.quieto();
    return r;
  },
  apagarCanalComo(ator, canal, op) { return this.como(ator, 'DELETE', `/channels/${idDe(canal)}`, {}, op); },
  criarCanalComo(ator, g, corpo, op) { return this.como(ator, 'POST', `/guilds/${g.id}/channels`, corpo, op); },
  apagarCargoComo(ator, g, cargo, op) { return this.como(ator, 'DELETE', `/guilds/${g.id}/roles/${idDe(cargo)}`, {}, op); },
  editarCargoComo(ator, g, cargo, corpo, op) { return this.como(ator, 'PATCH', `/guilds/${g.id}/roles/${idDe(cargo)}`, corpo, op); },
  darCargoComo(ator, g, u, cargo, op) { return this.como(ator, 'PUT', `/guilds/${g.id}/members/${idDe(u)}/roles/${idDe(cargo)}`, {}, op); },
  banirComo(ator, g, u, op) { return this.como(ator, 'PUT', `/guilds/${g.id}/bans/${idDe(u)}`, {}, op); },
  desbanirComo(ator, g, u, op) { return this.como(ator, 'DELETE', `/guilds/${g.id}/bans/${idDe(u)}`, {}, op); },
  expulsarComo(ator, g, u, op) { return this.como(ator, 'DELETE', `/guilds/${g.id}/members/${idDe(u)}`, {}, op); },
  criarWebhookComo(ator, canal, nome, op) { return this.como(ator, 'POST', `/channels/${idDe(canal)}/webhooks`, { name: nome }, op); },
  apagarMensagemComo(ator, m, op) { return this.como(ator, 'DELETE', `/channels/${m.channel_id}/messages/${m.id}`, {}, op); },

  async entrarMembro(g, u, { convite, esperar = true } = {}) {
    if (g.members.has(u.id)) nao('já está no servidor');
    if (g.bans.has(u.id)) nao('banido deste servidor');
    if (convite) {
      const code = String(convite).split('/').pop(); limparConvites(this, g);
      const i = g.invites.get(code) ?? nao('convite inválido');
      if (g.features.includes('INVITES_DISABLED') || Date.parse(g.incidents_data?.invites_disabled_until ?? 0) > this.agora()) nao('convites pausados');
      i.uses++;
      if (i.max_uses && i.uses >= i.max_uses) { g.invites.delete(code); this.emitir('INVITE_DELETE', { guild_id: g.id, channel_id: i.channel_id, code }, { guild: g, canal: g.channels.get(i.channel_id) }); }
    }
    this.porMembro(g, u);
    this.emitir('GUILD_MEMBER_ADD', { guild_id: g.id, ...this.membro(g, u.id) }, { guild: g });
    if (esperar) await this.quieto();
    return this.membro(g, u.id);
  },
  async adicionarBot(ator, g, { nome = 'OutroBot', permissoes = 0n } = {}) {
    if (!this.tem(g, idDe(ator), 'ManageGuild')) nao('sem Gerenciar servidor');
    const b = this.criarUsuario({ nome, bot: true });
    const cargo = this.criarCargo(g, { nome, permissoes, managed: true, tags: { bot_id: b.id } });
    this.emitir('GUILD_ROLE_CREATE', { guild_id: g.id, role: cargo }, { guild: g });
    this.porMembro(g, b, { cargos: [cargo] });
    this.emitir('GUILD_MEMBER_ADD', { guild_id: g.id, ...this.membro(g, b.id) }, { guild: g });
    this.auditar(g, 28, idDe(ator), b.id);
    await this.quieto(); return b;
  },
  async sairMembro(g, u) { remover(this, g, u.id); await this.quieto(); },
  async renomearUsuario(u, mud) { Object.assign(u, mud); for (const g of this.guilds.values()) if (g.members.has(u.id)) this.emitir('GUILD_MEMBER_UPDATE', { guild_id: g.id, ...this.membro(g, u.id) }, { guild: g }); await this.quieto(); },

  // conteudo: texto ou { content, embeds, message_reference... }. anexos: [{ nome, dados: Buffer|string, tipo, largura, altura }]
  async enviarMensagem(u, canal, conteudo, { anexos = [], esperar = true } = {}) {
    const x = this.canal(idDe(canal)) ?? nao('canal não existe');
    const p = typeof conteudo === 'string' ? { content: conteudo } : { ...conteudo };
    if (!u.bot && tam(p.content ?? '') > 2000) nao('mensagem maior que 2000 caracteres');
    if (!p.content?.trim() && !anexos.length && !p.sticker_ids && !p.embeds && !p.message_reference) nao('mensagem vazia');
    if (x.g) {
      if (!x.g.members.has(u.id)) nao('não está no servidor');
      if (!this.tem(x.g, u.id, 'ViewChannel', x.c)) nao('não vê o canal');
      const s = x.c.rate_limit_per_user; const k = `_lento${u.id}`;
      if (s && !this.tem(x.g, u.id, 'ManageMessages', x.c) && !this.tem(x.g, u.id, 'ManageChannels', x.c)) { if (this.agora() - (x.c[k] ?? 0) < s * 1000) nao('modo lento'); x.c[k] = this.agora(); }
    }
    const arquivos = anexos.map((a, n) => ({ n, nome: a.nome ?? 'imagem.png', tipo: a.tipo ?? 'image/png', dados: Buffer.from(a.dados ?? 'png'), largura: a.largura, altura: a.altura }));
    try { podeEscrever(this, x, u.id, { ...p, embeds: u.bot ? p.embeds : [] }, arquivos); } catch (e) { nao(e.message); }
    const ref = p.message_reference && this.msgs(x.c.id).get(p.message_reference.message_id);
    const m = criarMensagem(this, { g: x.g, c: x.c, autor: u, p, arquivos, extra: ref ? { type: 19, message_reference: { type: 0, channel_id: x.c.id, message_id: ref.id, guild_id: x.g?.id }, referenced_message: ref } : p.message_reference?.type === 1 ? { message_reference: p.message_reference, message_snapshots: p.message_snapshots ?? [], flags: 16384 } : {} });
    if (esperar) await this.quieto();
    return m;
  },
  async editarMensagem(u, m, content) { if (m.author.id !== u.id) nao('só o autor edita'); const x = this.canal(m.channel_id); m.content = content; m.edited_timestamp = this.iso(); anunciar(this, x.g, x.c, m, 'MESSAGE_UPDATE'); await this.quieto(); return m; },
  async enviarDM(u, conteudo, op) {
    if (![...this.guilds.values()].some((g) => g.members.has(u.id) && g.members.has(this.bot.id))) nao('sem servidor em comum com o bot');
    const c = await tratar(this, { metodo: 'POST', rota: '/users/@me/channels', q: new URLSearchParams(), corpo: { recipient_id: u.id }, arquivos: [], ator: this.bot.id });
    return this.enviarMensagem(u, c, conteudo, op);
  },
  async criarThreadComo(u, canal, { nome = 'tópico', tipo = 11, mensagem } = {}) {
    const c = this.canal(idDe(canal)).c; const forum = [15, 16].includes(c.type);
    return this.como(u, 'POST', `/channels/${c.id}/threads`, { name: nome, ...(forum ? { message: { content: mensagem ?? nome } } : { type: tipo }) });
  },
  async reagir(u, m, emoji) { return this.como(u, 'PUT', `/channels/${m.channel_id}/messages/${m.id}/reactions/${encodeURIComponent(emoji)}/@me`); },

  async entrarVoz(g, u, canal, { esperar = true } = {}) {
    const c = g.channels.get(idDe(canal));
    if (!R.VOZ.includes(c?.type)) nao('não é canal de voz');
    const p = this.perms(g, u.id, c);
    if (!(p & P.ViewChannel) || !(p & P.Connect)) nao('sem acesso ao canal de voz');
    if (c.nsfw && !u._maior) nao('o Discord pede confirmação de idade');
    if (c.user_limit && [...g.voice.values()].filter((v) => v.channel_id === c.id).length >= c.user_limit && !(p & P.MoveMembers)) nao('canal cheio');
    mudarVoz(this, g, u.id, c.id);
    if (esperar) await this.quieto();
  },
  async sairVoz(g, u) { if (g.voice.has(u.id)) mudarVoz(this, g, u.id, null); await this.quieto(); },
  moverVoz(ator, g, u, canal) { return this.como(ator, 'PATCH', `/guilds/${g.id}/members/${u.id}`, { channel_id: canal ? idDe(canal) : null }); },
  canalDeVoz(g, u) { return g.voice.get(u.id)?.channel_id ?? null; },

  // ---- interações ----
  async _interagir({ u, canal, tipo, dados, msg, comando, esperar = true, autocompletar = false, descricao }) {
    const x = this.canal(idDe(canal)) ?? nao('canal não existe');
    if (x.g) { if (!x.g.members.has(u.id)) nao('não está no servidor'); if (!this.tem(x.g, u.id, 'ViewChannel', x.c)) nao('não vê o canal'); }
    const i = { id: this.id(), token: `aW50${this.id()}`, tipo, usuario: u, g: x.g, c: x.c, msg, comando, criada: this.agora(), inicio: performance.now(), seguintes: [], autocompletar, descricao };
    this.interacoes.set(i.token, i);
    const appPerms = x.g ? this.perms(x.g, this.bot.id, x.c) : R.bits(['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory']);
    this.emitir('INTERACTION_CREATE', {
      id: i.id, application_id: this.bot.id, type: tipo, token: i.token, version: 1, data: dados, channel: { ...x.c, permissions: '0' }, channel_id: x.c.id, app_permissions: String(appPerms), locale: 'pt-BR', entitlements: [], authorizing_integration_owners: { 0: x.g?.id ?? '0' }, context: x.g ? 0 : 1, attachment_size_limit: 10485760,
      ...(msg ? { message: msg } : {}), ...(x.g ? { guild_id: x.g.id, guild: { id: x.g.id, features: x.g.features, locale: 'pt-BR' }, guild_locale: 'pt-BR', member: { ...this.membro(x.g, u.id), permissions: String(this.perms(x.g, u.id, x.c)) } } : { user: u }),
    });
    if (esperar) await this.quieto();
    return new Resposta(this, i);
  },
  comando(g, nome, tipo = 1) { for (const k of [g?.id, 'global']) for (const c of this.comandos.get(k)?.values() ?? []) if (c.name === nome && c.type === tipo) return c; return nao(`comando não registrado: ${nome}`); },
  _resolver(g, canal, valores) {
    const r = { users: {}, members: {}, roles: {}, channels: {}, attachments: {}, messages: {} };
    for (const id of valores) {
      if (g?.roles.has(id)) r.roles[id] = g.roles.get(id);
      else if (g?.channels.has(id)) { const c = g.channels.get(id); r.channels[id] = { ...c, permissions: String(this.tudo ?? 0) }; } else if (this.usuarios.has(id)) { r.users[id] = this.usuarios.get(id); if (g?.members.has(id)) r.members[id] = { ...g.members.get(id), permissions: String(this.perms(g, id, canal)) }; } else nao(`não existe: ${id}`);
    }
    return Object.fromEntries(Object.entries(r).filter(([, v]) => Object.keys(v).length));
  },
  subirEfemero({ nome, dados, tipo }) { const id = this.id(); const cam = `/ephemeral-attachments/${id}/${nome}`; const dd = Buffer.from(dados); this.arquivos.set(cam, { dados: dd, tipo: tipo ?? 'application/octet-stream' }); return { id, filename: nome, size: dd.length, url: this.urlCdn(cam), proxy_url: this.urlCdn(cam), content_type: tipo, ephemeral: true }; },
  // nome aceita subcomando: 'canal bloquear'. opcoes: { nome: valor }; usuários, cargos e canais podem ser o objeto ou o ID.
  async usarComando(u, canal, nome, opcoes = {}, { alvo, foco, esperar = true, forcar = false } = {}) {
    const x = this.canal(idDe(canal)); const g = x.g;
    const partes = nome.split(' '); const tipo = alvo ? (alvo.channel_id ? 3 : 2) : 1;
    const c = tipo === 1 ? this.comando(g, partes[0]) : this.comando(g, nome, tipo);
    const perms = this.perms(g, u.id, x.c);
    if (!forcar && !(perms & P.UseApplicationCommands)) nao('sem permissão de usar comandos');
    if (!forcar && c.default_member_permissions != null && !(perms & P.Administrator) && (perms & BigInt(c.default_member_permissions)) !== BigInt(c.default_member_permissions)) nao(`o comando /${nome} não aparece para esta pessoa`);
    const dados = { id: c.id, name: c.name, type: tipo };
    if (alvo) { dados.target_id = alvo.id; dados.resolved = tipo === 2 ? this._resolver(g, x.c, [alvo.id]) : { messages: { [alvo.id]: alvo } }; } else {
      const resolvidos = []; const anexados = {};
      const montar = (defs, resto) => {
        const sub = defs.find((o) => o.type <= 2);
        if (sub) { const nomeSub = resto.shift(); const s = defs.find((o) => o.name === nomeSub) ?? nao(`subcomando não existe: ${nomeSub}`); return [{ name: s.name, type: s.type, options: montar(s.options ?? [], resto) }]; }
        for (const k of Object.keys(opcoes)) if (!defs.some((o) => o.name === k)) nao(`opção não existe: ${k}`);
        return defs.flatMap((o) => {
          let v = opcoes[o.name];
          if (v === undefined) { if (o.required && foco === undefined) nao(`falta a opção ${o.name}`); return []; }
          if (foco === o.name) return [{ name: o.name, type: o.type, value: v, focused: true }];
          if (o.type === 11) { const x = this.subirEfemero(v); anexados[x.id] = x; v = x.id; } else if ([6, 7, 8, 9].includes(o.type)) {
            v = idDe(v); resolvidos.push(v);
            if (o.type === 7 && o.channel_types?.length && !o.channel_types.includes(g.channels.get(v)?.type)) nao(`tipo de canal não aceito em ${o.name}`);
          } else {
            if (o.choices?.length && !o.choices.some((y) => y.value === v)) nao(`${v} não é uma escolha de ${o.name}`);
            if (o.type === 3) { if (typeof v !== 'string') nao(`${o.name} deve ser texto`); if (tam(v) > (o.max_length ?? 6000) || tam(v) < (o.min_length ?? 0)) nao(`tamanho de ${o.name}`); }
            if ([4, 10].includes(o.type)) { if (typeof v !== 'number' || (o.type === 4 && !Number.isInteger(v))) nao(`${o.name} deve ser número`); if (v < (o.min_value ?? -Infinity) || v > (o.max_value ?? Infinity)) nao(`${o.name} fora do limite`); }
            if (o.type === 5 && typeof v !== 'boolean') nao(`${o.name} deve ser booleano`);
          }
          return [{ name: o.name, type: o.type, value: v }];
        });
      };
      dados.options = montar(c.options ?? [], partes.slice(1));
      const res = this._resolver(g, x.c, resolvidos); if (Object.keys(anexados).length) res.attachments = anexados;
      if (Object.keys(res).length) dados.resolved = res;
    }
    return this._interagir({ u, canal, tipo: foco === undefined ? 2 : 4, dados, comando: nome, esperar, autocompletar: foco !== undefined, descricao: `/${nome}` });
  },
  async autocompletar(u, canal, nome, opcoes, foco) { return (await this.usarComando(u, canal, nome, opcoes, { foco })).escolhas; },
  // Aceita custom_id exato, prefixo ou rótulo. origem: Resposta ou mensagem.
  achar(origem, alvo) {
    const m = origem instanceof Resposta ? origem.mensagem : origem;
    const l = componentes(m).filter((c) => c.custom_id);
    return l.find((c) => c.custom_id === alvo) ?? l.find((c) => c.label === alvo) ?? l.find((c) => c.custom_id.startsWith(alvo)) ?? nao(`componente "${alvo}" não existe. Há: ${l.map((c) => c.custom_id).join(', ') || 'nenhum'}`);
  },
  async _componente(u, origem, alvo, valores, esperar) {
    const m = origem instanceof Resposta ? [origem.mensagem, ...origem.seguintes].find((y) => { try { return this.achar(y, alvo); } catch { return false; } }) ?? origem.mensagem : origem;
    const c = this.achar(m, alvo);
    if (c.disabled) nao(`"${alvo}" está desativado`);
    if (m.flags & 64 && m._dono !== u.id) nao('só quem recebeu vê a mensagem efêmera');
    if (m._apagada || (!(m.flags & 64) && !this.msgs(m.channel_id).has(m.id))) nao('a mensagem foi apagada');
    const dados = { custom_id: c.custom_id, component_type: c.type };
    const { g, c: canal } = this.canal(m.channel_id) ?? nao('o canal foi apagado');
    if (valores) {
      const v = [valores].flat().map(idDe); const [min, max] = [c.min_values ?? 1, c.max_values ?? 1];
      if (c.type === 2) nao('é um botão'); if (v.length < min || v.length > max) nao(`escolha de ${min} a ${max}`);
      if (c.type === 3) { for (const y of v) if (!c.options.some((o) => o.value === y)) nao(`opção não existe: ${y}. Há: ${c.options.map((o) => o.value).join(', ')}`); } else { dados.resolved = this._resolver(g, canal, v); if (c.type === 8 && c.channel_types?.length) for (const y of v) if (!c.channel_types.includes(g.channels.get(y)?.type)) nao('tipo de canal não aceito'); if (c.type === 6 && v.some((y) => !g.roles.has(y))) nao('não é cargo'); }
      dados.values = v;
    } else if (c.type !== 2) nao('é um menu; use escolher()');
    return this._interagir({ u, canal, tipo: 3, dados, msg: m, esperar, descricao: c.custom_id });
  },
  // Clique que o cliente não ofereceria: pessoa sem acesso, ou que perdeu o cargo com o painel ainda aberto.
  forjar(u, m, c, { valores, canal = m.channel_id } = {}) { return this._interagir({ u, canal, tipo: 3, dados: { custom_id: c.custom_id, component_type: c.type, ...(c.type === 2 ? {} : { values: valores ?? c.options?.slice(0, c.min_values || 1).map((o) => o.value) ?? [], resolved: {} }) }, msg: m, descricao: `forjado ${c.custom_id}` }); },
  clicar(u, origem, alvo, { esperar = true } = {}) { return this._componente(u, origem, alvo, null, esperar); },
  escolher(u, origem, alvo, valores, { esperar = true } = {}) { return this._componente(u, origem, alvo, valores, esperar); },
  // campos: { custom_id: valor }. O que não vier usa o valor inicial do modal.
  async enviarModal(u, origem, campos = {}, { esperar = true } = {}) {
    const modal = origem.modal ?? nao('não há modal aberto'); const inputs = componentes(modal).filter((c) => c.custom_id);
    if (origem._i.usuario.id !== u.id) nao('o modal é de outra pessoa');
    for (const k of Object.keys(campos)) if (!inputs.some((c) => c.custom_id === k)) nao(`campo não existe: ${k}. Há: ${inputs.map((c) => c.custom_id)}`);
    const resolvidos = []; const anexados = {};
    const valor = (c) => {
      const v = campos[c.custom_id] ?? (c.type === 4 ? c.value ?? '' : c.options?.filter((o) => o.default).map((o) => o.value) ?? c.default_values?.map((o) => o.id) ?? []);
      if (c.type === 4) { if ((c.required ?? true) && !v) nao(`campo obrigatório: ${c.custom_id}`); if (v && (tam(v) < (c.min_length ?? 0) || tam(v) > (c.max_length ?? 4000))) nao(`tamanho de ${c.custom_id}`); return { type: 4, id: c.id ?? 0, custom_id: c.custom_id, value: v }; }
      if (c.type === 19) { const l = [v].flat().filter(Boolean).map((x) => this.subirEfemero(x)); if ((c.required ?? true) && !l.length) nao(`campo obrigatório: ${c.custom_id}`); for (const x of l) anexados[x.id] = x; return { type: 19, id: c.id ?? 0, custom_id: c.custom_id, values: l.map((x) => x.id) }; }
      const l = [v].flat().map(idDe); if ((c.required ?? true) && !l.length) nao(`campo obrigatório: ${c.custom_id}`); if ([5, 6, 7, 8].includes(c.type)) resolvidos.push(...l);
      return { type: c.type, id: c.id ?? 0, custom_id: c.custom_id, values: l };
    };
    const { g, c: canal } = origem._i;
    const linhas = modal.components.map((l, n) => (l.type === 1 ? { type: 1, id: n, components: l.components.map(valor) } : l.type === 18 ? { type: 18, id: n, component: valor(l.component) } : { type: l.type, id: n }));
    const dados = { custom_id: modal.custom_id, components: linhas }; if (resolvidos.length || Object.keys(anexados).length) dados.resolved = { ...this._resolver(g, canal, resolvidos), attachments: anexados };
    return this._interagir({ u, canal, tipo: 5, dados, msg: origem._i.msg, esperar, descricao: `modal ${modal.custom_id}` });
  },
  async acionarAutomod(g, regra, u, canal, conteudo) { this.emitir('AUTO_MODERATION_ACTION_EXECUTION', { guild_id: g.id, action: regra.actions[0], rule_id: regra.id, rule_trigger_type: regra.trigger_type, user_id: u.id, channel_id: idDe(canal), content: conteudo, matched_keyword: null, matched_content: conteudo }, { guild: g }); await this.quieto(); },
};
Object.assign(DiscordFalso.prototype, acoes);
module.exports = { DiscordFalso, Resposta, ErroUsuario, textoDe, componentes, copia };
