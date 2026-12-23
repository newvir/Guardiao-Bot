# Discord falso

Servidor local (REST + gateway) para rodar o bot de verdade, com o discord.js de verdade, sem internet.

```js
const { montar, textoDe } = require('./discord-falso');
const m = await montar({ guild: { comunidade: true }, antes: (d, g, pessoa) => ({ vip: d.criarCargo(g, { nome: 'VIP' }) }) });
const { d, g, admin, ana, geral } = m;               // d = Discord falso, g = servidor (estado cru da API)
const r = await d.usarComando(admin, geral, 'config');
await d.escolher(admin, r, 'cfg:mod', 'geral');      // menus; d.clicar() para botões; d.enviarModal(admin, r, { campo: 'texto' })
r.texto; r.efemera; r.modal; r.falhou;
await m.fechar();
```

- **Pessoas:** `entrarMembro`, `sairMembro`, `enviarMensagem` (com `anexos`), `editarMensagem`, `enviarDM`, `reagir`, `entrarVoz`, `moverVoz`, `sairVoz`, `criarThreadComo`, `usarComando('cmd sub', opcoes, { alvo })`, `autocompletar`, `adicionarBot`. Lançam `ErroUsuario` quando o Discord não deixaria.
- **Admins:** `apagarCanalComo`, `banirComo`, `darCargoComo`..., ou `d.como(pessoa, 'PATCH', '/guilds/...', corpo)` para qualquer rota, com as permissões da pessoa.
- **Conferir:** `d.msgsDe(canal)`, `d.caixaDeEntrada(pessoa)`, `mensagem._pingou`, `d.tem(g, id, 'ViewChannel', canal)`, `g.bans`, `g.auditoria`, `d.requisicoes`, `d.erros`, `d.semResposta`, `d.avisos`, `d.naoImplementadas`, `m.errosDoBot()`.
- **Sem permissão:** `d.forjar(pessoa, mensagem, componente)` clica no que a pessoa não deveria alcançar.
- **Anexos:** os links são de `cdn.discordapp.com`, vencem em 24 h e são servidos localmente.
- **Tempo:** `d.avancar(ms)` muda o `Date` do processo; `m.rodarTarefas()` executa as tarefas periódicas; `m.reiniciar()` religa o bot com os mesmos dados. `setTimeout` continua em tempo real.
- **Falhas:** `d.falharProximas({ metodo, rota: /re/, status, code, mensagem, vezes })` (429 também), `d.derrubarConexao()`, `montar({ servidor: { intentsNegadas, atrasoGateway } })`.
- `MODULOS=geral,verificacao node --test ...` carrega só esses módulos.

Não simula: limites de requisição reais (use `falharProximas`), áudio, enquetes, figurinhas, eventos agendados, palco, integração/boas-vindas, vários shards. O AutoMod guarda e valida regras, mas só age com `d.acionarAutomod`.
