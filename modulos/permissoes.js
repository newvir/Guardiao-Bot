// /permissoes (v2) ligado ao núcleo novo.
const { SlashCommandBuilder } = require('discord.js');
const Painel = require('../nucleo/permissoes-painel');
module.exports = {
  nome: 'permissoes', titulo: 'Permissões em lote', descricao: 'Muda vários cargos e canais de uma vez.', prefixo: 'pp',
  comandos: [{ dados: new SlashCommandBuilder().setName('permissoes').setDescription('Painel para mudar permissões de vários canais e cargos de uma vez'), permissao: 'admin', executar: (i) => i.editReply(Painel.abrir(i)) }],
  componente: (i, ctx) => Painel.interagir(i, {
    verif: ctx.verif(i.guildId), fechado: Boolean(ctx.fechado?.(i.guildId)), naoReabrir: ctx.naoReabrir, historico: ctx.historicoPermissoes(i.guildId),
    ocupados: { has: ctx.ocupado, add: (id) => ctx.travar(id, 'mudança de permissões'), delete: ctx.destravar },
  }),
};

