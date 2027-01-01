// Processo à parte, sem token: monta o bot da versão nova numa pasta vazia, para saber se ela abre antes de trocar. Uso: node conferir-versao.js <pasta da versão> <pasta temporária>
const path = require('node:path'); const [, , raiz, pasta] = process.argv;
(async () => {
  const { partida } = require(path.join(raiz, 'nucleo/partida.js')); partida(raiz, pasta).confirmar(); for (const f of ['painel', 'manutencao', 'copias', 'atualizar', 'oficina', 'audio']) require(path.join(raiz, 'nucleo', `${f}.js`));
  const bot = require(path.join(raiz, 'index.js')).criarBot({ pasta, tarefas: false }); const n = bot.mods.comandos.size; if (!n) throw new Error('nenhum comando carregado'); await bot.parar(); console.log(`ok ${n}`); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
