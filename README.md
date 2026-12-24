# Guia completo do bot

Este guia explica como instalar, configurar e usar tudo. Há também dois vídeos, que mostram boa parte em uso: [vídeo 1](https://www.youtube.com/watch?v=4LoO0l5A_I4) e [vídeo 2](https://www.youtube.com/watch?v=fYt3j_gZ-nw). O site com tutoriais e a lista de comandos fica em https://newvir.github.io/Guardiao-Bot/.

## Índice

1. [Instalar ou atualizar](#1-instalar-ou-atualizar)
2. [Primeiros passos no servidor](#2-primeiros-passos-no-servidor)
3. [Verificação +18](#3-verificação-18)
4. [Proteção contra golpes, spam e marcações](#4-proteção-contra-golpes-spam-e-marcações)
5. [Contas suspeitas, raids e modo pânico](#5-contas-suspeitas-raids-e-modo-pânico)
6. [Punições e histórico](#6-punições-e-histórico)
7. [Denúncias, limpeza e registros](#7-denúncias-limpeza-e-registros)
8. [Atendimento por mensagem privada](#8-atendimento-por-mensagem-privada)
9. [Permissões, canais e cargos em lote](#9-permissões-canais-e-cargos-em-lote)
10. [Modelos, manutenção, aparência, boas-vindas e aniversários](#10-modelos-manutenção-aparência-boas-vindas-e-aniversários)
11. [Estatísticas, rankings e cargos por atividade](#11-estatísticas-rankings-e-cargos-por-atividade)
12. [Backup e anti-nuke](#12-backup-e-anti-nuke)
13. [Copiar o servidor para outro](#13-copiar-o-servidor-para-outro)
14. [Salvar tudo num arquivo](#14-salvar-tudo-num-arquivo)
15. [Deixar ligado 24 horas](#15-deixar-ligado-24-horas)
16. [Problemas comuns](#16-problemas-comuns)
17. [Todos os comandos](#17-todos-os-comandos)
18. [Todas as opções do /config](#18-todas-as-opções-do-config)

## 1. Instalar ou atualizar

### Atualizar da versão 1 ou 2

1. Feche o bot com **Ctrl+C**.
2. Copie a pasta `dados` para outro lugar, por segurança.
3. Copie os arquivos novos por cima dos antigos. **Não apague `.env` nem `dados`.**
4. Siga os passos 3 a 7 da instalação do zero, abaixo.

Sua verificação +18 continua valendo. Não precisa rodar `/configurar` de novo.

### Instalar do zero

1. Instale o Node.js 22.13 ou mais novo.
2. Crie um aplicativo em https://discord.com/developers/applications. Na aba **Bot**, clique em **Reset Token** e copie o token. Copie `.env.example` para `.env` e cole o token depois de `DISCORD_TOKEN=`.
3. Na aba **Bot**, ligue **Server Members Intent** e **Message Content Intent**. Sem os dois, o bot não conecta.
4. Abra este link, trocando `SEU_ID` pelo Application ID (fica em General Information):

   ```
   https://discord.com/oauth2/authorize?client_id=SEU_ID&permissions=1136191473970935&integration_type=0&scope=bot+applications.commands
   ```

5. No servidor, em Configurações > Cargos, arraste o cargo do bot **acima** dos cargos da staff e do +18 verificado. Ele só mexe em quem está abaixo dele.
6. Na pasta do bot, abra o PowerShell e rode:

   ```
   npm.cmd install
   npm.cmd start
   ```

7. Quando aparecer `Conectado como…`, aperte **Ctrl+R** no Discord para os comandos aparecerem.

**Nunca mostre o token a ninguém.** Se ele vazar, gere outro em Reset Token.

## 2. Primeiros passos no servidor

1. Quer o atendimento em **fórum**? Ative a **Comunidade** em Configurações do servidor antes. Sem ela, o bot usa um canal de texto com tópicos.
2. Digite `/instalar`, leia o que será criado e clique em **Instalar**. Ele cria a categoria privada **Staff**, com `bot-registros`, `bot-alertas` e `atendimento`, e o cargo **Quarentena**.
3. Digite `/config`, escolha **Geral** e depois **Cargos da staff**. Quem tem esses cargos nunca é punido automaticamente.
4. Se quiser, ligue **Só o dono muda configurações**.

**Como usar o `/config`:** o primeiro menu escolhe a parte do bot; o segundo, a opção. Opções de ligar e desligar mudam na hora. Números e textos abrem uma janelinha.

Várias regras têm três modos: **Desligado**, **Só avisar a equipe** e **Agir**. Comece em "Só avisar", veja os alertas por alguns dias e só então mude para "Agir".

**Quem vê os comandos da staff:** quem tem a permissão **Aplicar castigo** no Discord. Para liberar um cargo sem ela, use Configurações do servidor > Integrações.

**Comandos demais?** O `/modulos` escolhe o que aparece em cada servidor. O que você desmarca some da lista do `/`.

- **Estatísticas**, **Cargos por atividade**, **Boas-vindas** e **Aniversários** ligam e desligam de verdade. Os três últimos vêm desligados.
- Nas outras partes, só os comandos somem. Esconder a proteção **não** a desliga.
- **Só o dia a dia** deixa moderação, proteção e atendimento. **Mostrar todos os comandos** traz o resto de volta.

`/ajuda` mostra tudo por assunto, e basta tocar em um comando para usar. Membros comuns só veem os comandos deles.

**Vários servidores:** o mesmo bot funciona em quantos servidores você quiser, com um só programa ligado. Cada um tem sua própria configuração, punições, registros e backups. Use o link de convite em cada servidor e rode `/instalar` lá.

## 3. Verificação +18

**Ligar:** `/configurar`. Escolha o prazo, o que acontece no fim dele e se haverá acesso limitado. O bot mostra uma prévia; clique em **Aplicar**.

> Os membros atuais também perdem o acesso até se verificarem.

**Como funciona para quem entra**

1. A pessoa só vê o canal de boas-vindas e a sala de voz.
2. Ela entra na sala. O Discord confere a idade e barra quem não é adulto.
3. O bot dá o cargo **+18 verificado**, abre o servidor e a tira da chamada.

**Bom saber**

- Quem é arrastado por um moderador, ou vem de outra chamada, não é verificado. Precisa sair e entrar na sala por conta própria.
- Quem está em quarentena não consegue se verificar.
- Se a sala perder a marca de idade, ninguém é verificado e a staff recebe um alerta.
- Dúvida sobre alguém? `/reverificar` tira o cargo e a pessoa refaz.
- `/canal-livre` escolhe o que vê quem optou pelo **Acesso limitado**. Canais +18 não podem ser liberados.
- `/painel-simples` publica dois botões de cargo. É autodeclaração: não prova idade.
- `/remover-verificacao` desfaz tudo e restaura as permissões. Os canais voltam a abrir para todos.

## 4. Proteção contra golpes, spam e marcações

**Golpe da conta invadida.** Se alguém posta a mesma foto, texto ou link em **4 canais em 60 segundos**, o bot:

1. manda uma mensagem privada explicando o motivo, com passos para recuperar a conta e um convite de 1 uso, válido por 7 dias;
2. expulsa a conta;
3. apaga todas as mensagens do golpe.

Se acontecer de novo em 7 dias, a expulsão é sem convite, ou ban, se você preferir. Limite conhecido: imagens bem alteradas de um canal para outro podem escapar.

**@everyone e @here.** De quem não é da staff, a mensagem é apagada e a pessoa recebe um aviso. Use `/marcacoes auditar` para achar cargos que podem marcar todos e corrigir. `/marcacoes desfazer` volta atrás.

**Pontos.** Cada infração soma pontos, que valem 1 dia: 2 = aviso, 4 = silenciar 10 min, 8 = expulsar, 12 = banir.

**Testar sem punir.** `/antispam testar` mostra quais regras pegariam um texto. `/antispam status` mostra o que está ligado e o que falta.

**Exemplos no `/config` > Anti-spam**

- **Palavras proibidas:** uma por linha. Termine com `*` para pegar tudo que começa assim.
- **Links:** escolha "Permitir só os da lista" e preencha a lista de sites. Inclua `tenor.com` para GIFs.
- **Cargos que não podem ser marcados:** por exemplo, o cargo da staff.

## 5. Contas suspeitas, raids e modo pânico

O bot dá pontos a quem entra: conta nova, sem foto, nome ou foto parecidos com os de alguém banido, entrada logo após um ban. Conta nova sozinha **nunca** é punida.

| Pontos | O que acontece |
|---|---|
| 40 ou mais | Alerta para a staff, com botões Liberar, Quarentena, Expulsar e Banir |
| 70 ou mais, com sinal forte | Quarentena automática |

- `/suspeito` mostra a análise de qualquer membro.
- São indícios, não provas. O Discord não informa IP nem aparelho aos bots. O próprio ban do Discord já barra o IP usado na hora, mas VPN ou dados móveis passam por ele.

**Raid:** 10 entradas em 30 segundos geram um alerta com o botão **Ligar modo pânico**.

**Modo pânico** (`/panico ligar`): pausa os convites, sobe o nível de verificação e deixa os canais em modo lento. Desliga sozinho em 30 minutos ou com `/panico desligar`, e tudo volta ao que era.

**Depois do ataque:** `/limpar-raid` mostra quem entrou nos últimos minutos e trata todos juntos. A staff é pulada.

## 6. Punições e histórico

| Quero… | Uso |
|---|---|
| Avisar | `/punir avisar` |
| Impedir de falar | `/punir silenciar` (vazio na duração = permanente) |
| Tirar, mas pode voltar | `/punir expulsar` |
| Banir, até quem já saiu | `/punir banir` |
| Expulsar e apagar as mensagens de 24 h | `/punir softban` |
| Isolar enquanto decide | `/punir quarentena` |
| Voltar atrás | `/perdoar` |

**Durações:** `10m`, `2h`, `7d`, `2sem`, `1a`.

**Avisos somam:** em 30 dias, 3 silenciam por 1 h, 5 expulsam e 7 banem. Mude em `/config` > Moderação > Degraus de avisos.

**Menor de idade:** `/punir menor-de-idade` bane por 1 ano e explica, com respeito, que o servidor é para maiores e que a pessoa não fez nada de errado. O ban sai sozinho na data. Não peça documento e não anote a idade.

**Histórico:** cada punição vira um caso numerado. `/historico` mostra todos os de uma pessoa, `/caso` vê ou corrige um, e `/nota` guarda observações que só a equipe lê.

**A mensagem privada chega sempre?** Não. Só se a pessoa aceitar mensagens de membros do servidor. O registro mostra se foi entregue.

## 7. Denúncias, limpeza e registros

- **Denunciar:** qualquer membro clica com o botão direito numa mensagem ou pessoa > **Apps** > Denunciar. A staff recebe o texto e botões para agir. O denunciado não fica sabendo quem foi.
- **`/limpar canal`:** apaga em lote, com filtros por pessoa, texto, bots, anexos, links e período. O Discord não deixa apagar em massa mensagens com mais de 14 dias.
- **`/limpar usuario`:** apaga as mensagens recentes de alguém em vários canais.
- **`/trancar`:** deixa um canal, categoria ou o servidor só para leitura. `/destrancar` devolve as permissões de antes.
- **`/equipe resumo`:** conta as ações de cada moderador.
- **`/auditoria`:** mostra quem fez o quê, além dos 45 dias que o Discord guarda.

Cada tipo de registro pode ir para um canal próprio, em `/config` > Registros.

## 8. Atendimento por mensagem privada

1. O membro manda uma mensagem privada ao bot.
2. Ela vira um tópico no canal `atendimento`, com os dados da pessoa e o que o bot já enviou a ela.
3. A staff responde **escrevendo no tópico**. ✅ quer dizer que chegou; ⚠️, que falhou.
4. Mensagens que começam com `//` são notas internas.

Os botões do cartão fecham, bloqueiam, mostram o histórico, mandam uma resposta pronta e aceitam ou recusam uma apelação. Para começar você a conversa, use `/atendimento abrir`.

### Quem foi banido pode contestar

O Discord não entrega mensagens entre o bot e alguém que não divide nenhum servidor com ele. Por isso:

1. Crie um segundo servidor, só para apelações, e adicione este mesmo bot.
2. Crie nele um convite que não expira.
3. No servidor principal, o dono usa `/atendimento ligar-apelacao` e informa o servidor e o convite.

A mensagem de banimento passa a levar esse convite.

## 9. Permissões, canais e cargos em lote

### `/permissoes`

1. Escolha os cargos, até 10.
2. Escolha os canais, ou uma categoria para incluir todos os canais dela.
3. Escolha o que fazer, por exemplo **Histórico só para estes cargos** ou **Bloquear criação de threads**.
4. **Ver prévia** e **Aplicar**. **Desfazer última** volta até 10 mudanças.

**Regra do Discord que confunde:** entre cargos, permitir vence negar. Se a pessoa tem outro cargo liberado no canal, continua com acesso.

### `/estrutura`

- **Copiar permissões** de um canal ou cargo para vários.
- **Clonar categoria** com todos os canais.
- **Modelos:** guarde um conjunto de permissões e aplique quando quiser.
- **Auditoria:** acha riscos e corrige o que é seguro.
- **Criar em lote:** cole uma lista, como esta:

```
@ Membro #3498db
@ Staff | cor: vermelho | separado
[Geral]
# avisos | escrever: Staff
# bate-papo | lento: 5s | tópico: Fale de tudo
🔊 Sala 1 | limite: 10
[Clube] | ver: Membro, Staff
# fotos | +18
```

| Símbolo | Cria |
|---|---|
| `@` | cargo |
| `[Nome]` | categoria |
| `#` | canal de texto |
| `🔊` | canal de voz |
| `📢` `💬` `🎭` | anúncios, fórum, palco |
| `//` | comentário, é ignorado |

Depois de `|` vêm os detalhes: `ver:`, `escrever:`, `+18`, `lento:`, `tópico:`, `limite:`, `cor:`, `separado`, `mencionável`.

## 10. Modelos, manutenção, aparência, boas-vindas e aniversários

### Começar por um modelo: `/modelos`

| Modelo | Para quê |
|---|---|
| **Simples** | O básico: avisos, conversa, mídias e voz |
| **Amigos** | Grupo pequeno, com rolês, memes e fotos |
| **Jogos** | Regras, procurando time, dicas e salas por tamanho de grupo |
| **Estudos** | Avisos, dúvidas, materiais, matérias e salas de foco |
| **Comunidade** | Servidor aberto, com regras, sugestões, eventos e suporte |
| **Criador de conteúdo** | Lives, redes sociais, fan-arts e área de apoiadores |

Todos os modelos têm um canal **#comandos**, para os comandos dos bots não atrapalharem a conversa.

1. Escolha o modelo e veja a lista de canais. Nenhum nome tem emoji.
2. **Área da equipe** vem desligada. Ligada, cria o cargo Moderador e canais privados.
3. Diga o que fazer com os canais de hoje:
   - **Manter:** só acrescenta. É o padrão.
   - **Arquivar:** guarda os antigos com o histórico.
   - **Apagar:** começa do zero. Só o dono, digitando o nome do servidor. **As mensagens não voltam.**
4. Clique em **Criar**.

Cargos antigos, canais da equipe, da verificação e os usados pelo bot nunca são apagados. Só administradores escrevem em canais de aviso, ou o Moderador, se a área da equipe estiver ligada.

### Arquivar canais: `/canal`

- `/canal arquivar` move um canal, ou todos os de uma categoria, para **Arquivados**. O histórico fica, e só administradores veem.
- `/canal desarquivar` devolve ao lugar e às permissões de antes.
- `/canal arquivados` mostra a lista.
- Para outros cargos verem os arquivados: `/config` > Modelos, arquivo e manutenção > **Quem vê canais arquivados**.

### Fechar o servidor: `/servidor`

- `/servidor manutencao` esconde todos os canais e deixa só um com o aviso. Com `conversa`, as pessoas podem falar nele. Com `duracao`, reabre sozinho.
- `/servidor arquivar` faz o mesmo, com um aviso de que o servidor foi encerrado.
- `/servidor reabrir` devolve tudo como estava. `/servidor status` mostra a situação.

Administradores continuam vendo tudo. Os cargos da staff veem os canais que já viam. Canais privados em que o bot não entra não podem ser escondidos, e a prévia avisa quais são.

### Promover alguém: `/copiar-cargos`

Escolha **de** quem copiar e **para** quem. A pessoa recebe os mesmos cargos e as permissões pessoais em canais. Com `deixar_igual`, também perde os cargos que a outra não tem. Há prévia, alerta para permissões perigosas e botão **Desfazer**.

O cargo +18 não é copiado: cada pessoa faz a própria verificação. Para copiar permissões de um **cargo** ou **canal**, use `/estrutura`.

### Enfeitar ou limpar nomes: `/decorar`

1. Escolha o que mudar: todos os canais, categorias ou cargos, só alguns, ou os canais de certas categorias.
2. Escolha o estilo. A prévia mostra o antes e depois.
3. Ajuste os botões e clique em **Aplicar**.

| Botão | O que faz |
|---|---|
| **Emoji** | Automático pelo nome (`memes` vira 😂), um só para todos, ou nenhum |
| **Lado** | Começo, fim ou os dois |
| **Letra** | Normal, MAIÚSCULAS, ᴍɪɴɪ ou 𝗻𝗲𝗴𝗿𝗶𝘁𝗼 |
| **Desfazer última** | Volta até 10 mudanças |
| **Nomes originais** | Volta ao nome de antes do primeiro enfeite |

Exemplos: `💬・geral`, `💬┃geral`, `「💬」geral`, `╭・💬・geral`, `─── VOZ ───`, `╭── VOZ ──╮`, `【 VOZ 】`, `[Membro]`, `✦ Membro`. Em **Meu próprio enfeite**, você digita o que vai antes e depois.

**Para limpar:** escolha **Tirar só os emojis** ou **Tirar tudo e deixar simples**. Funciona também com enfeites que não foram feitos pelo bot.

**Bom saber**

- O Discord só deixa trocar o nome de cada canal 2 vezes a cada 10 minutos. Desfazer conta como uma troca. Cargos não têm esse limite.
- Os avisos de nome cortado no PC ou no celular são estimativas. Nomes curtos ficam melhores.
- Canais de texto são sempre em minúsculas. Emojis próprios do servidor não funcionam em nomes.
- Letras ᴍɪɴɪ e 𝗻𝗲𝗴𝗿𝗶𝘁𝗼 perdem acentos, somem da busca por nome e atrapalham quem usa leitor de tela.

### Encurtador de tag: `/tag`

Junta letras em um caractere só para o nome caber na tag. Exemplo: `/tag texto:xibiu` traz `ⅺbiu`, 4 de 4, 98% parecido. Qualquer membro pode usar, e só quem usou vê.

Por padrão, mostra **todas** as combinações: primeiro as que cabem, da mais parecida à mais diferente. Na própria mensagem você muda:

| Menu ou botão | O que faz |
|---|---|
| **Ignorar maiúsculas** | Desligado, `XI` só vira `Ⅺ` |
| **Aceitar parecidos** | Usa símbolos que só lembram as letras, como `ю` = io |
| **Pode repetir letra** | `ⅱ` no lugar de um `i` só |
| **Pode tirar ou trocar letra** | Quando a palavra não cabe, ou só cabe com símbolos feios |
| **Só as que cabem** | Esconde as maiores |
| **Emojis** | O Discord recusa na tag |
| **Símbolos quase ilegíveis** | Como `␆` = ACK |
| **Tamanho** | De 2 a 12 caracteres |
| **Pegar uma para copiar** | Manda a tag sozinha, fácil de copiar no celular |
| **Bloquear símbolo** | Se o Discord recusar um, ele some das suas buscas |
| **Baixar todas** | Lista em `tags.txt` |

A porcentagem compara o desenho do símbolo com o das letras. É uma estimativa: a fonte muda entre aparelhos. O Discord não aceita emojis nem espaços na tag e não publica a lista de símbolos aceitos. A tag do servidor exige 3 impulsos.

### Boas-vindas e despedida: `/boas-vindas`

Ligue em `/modulos` > **Boas-vindas** e abra `/boas-vindas`. No painel você escolhe os canais, escreve os textos e vê como fica antes de valer.

- **Imagem:** um cartão com a foto e o nome de quem entrou. Para usar o seu fundo, envie em `/boas-vindas fundo`. O ideal é 1000 x 340.
- **Nos textos:** `{pessoa}` marca quem entrou, `{nome}`, `{servidor}` e `{membros}`.
- **Mensagem privada:** opcional, só para quem entra.
- **Com a verificação +18 ligada:** use **Avisar só após verificar**.

O bot não dá boas-vindas a quem caiu na quarentena, não se despede de quem foi punido e fica quieto durante uma invasão.

### Aniversários: `/aniversario`

Ligue em `/modulos` > **Aniversários** e escolha o canal em `/config` > **Aniversários**.

- Cada pessoa usa `/aniversario cadastrar`. O ano não é pedido, e a idade não aparece.
- `/aniversario painel` publica um botão para todos se cadastrarem.
- No dia, às 9h por padrão, o bot dá os parabéns com um cartão. Se quiser, dá também um cargo até o dia acabar.
- Cada pessoa corrige a data no primeiro dia. Depois, só um administrador muda, para ninguém fazer aniversário toda semana.

## 11. Estatísticas, rankings e cargos por atividade

O bot conta mensagens e tempo em call assim que liga, sem configurar nada. Ele guarda só números. O texto das mensagens não entra aqui.

### Ver os números

| Comando | O que mostra |
|---|---|
| `/ranking` | Quem mais escreve e fica em call, canais de texto e de voz, emojis, convites e jogos |
| `/stats membro` | Posição, mensagens, tempo em call, como ficou na call, canais preferidos e gráfico |
| `/stats canal` | Movimento de um canal e quem mais usa |
| `/stats servidor` | Movimento geral, horários, dias da semana, dias mais e menos ativos, entradas e saídas, emojis |

Em todos dá para trocar o período: hoje, ontem, esta semana, este mês, este ano, últimos 7, 30 ou 365 dias e **todos os tempos**. A semana começa na segunda, e o dia segue o fuso escolhido no `/config` (Brasília, por padrão).

O tempo em call separa microfone fechado, som desligado, sozinho na sala e canal AFK. No `/config` > **Estatísticas**, você decide o que vale no ranking. Vale também para o tempo já registrado.

### Contar o que veio antes

`/estatisticas importar` lê as mensagens antigas e soma no ranking. Em servidor grande, leva horas, e continua de onde parou se o bot reiniciar. **Tempo em call antigo não dá para recuperar**, porque o Discord não guarda isso. Tempo com o bot desligado também não é contado.

### Cargos por horas: `/cargo-atividade niveis`

Esta parte vem desligada. Ligue em `/modulos` > **Cargos por atividade**. Ao desligar, o bot para de dar e tirar cargos, e as regras ficam guardadas.

Escreva o número e o cargo, separados por vírgula:

```
/cargo-atividade niveis niveis:10h Novato, 50h Viciado, 200h Lenda da Call
```

- Cargo que não existe é criado, sem nenhuma permissão. Para usar um que já existe, escreva o nome igual ou mencione.
- `contar` troca horas em call por **mensagens** ou **dias no servidor**.
- `dias` conta só os últimos dias. Assim, quem para de participar cai de nível.
- `acumular` deixa a pessoa com os cargos anteriores também. Sem ele, fica só o maior.

`/cargo-atividade criar` faz regras avulsas: mensagens **e/ou** horas, só os primeiros do ranking (`top`), cargo `permanente` ou, com `inativos`, um cargo para quem **não** participou. O bot confere a cada 15 minutos e só tira o cargo de quem recebeu dele.

### Ranking automático

No `/config` > **Estatísticas**, escolha o **Canal do ranking automático**. Ele publica o ranking da semana toda segunda, o do mês no dia 1º e o do ano em 1º de janeiro. O diário vem desligado.

`/estatisticas painel` publica uma mensagem que se atualiza sozinha a cada 10 minutos.

### Contadores no nome do canal: `/contador`

`/contador criar texto:Membros: {membros}` cria um canal de voz trancado que mostra o número. Dá para juntar vários no mesmo nome, e `/contador lista` mostra tudo que existe: membros, pessoas em call, mensagens de hoje, top da semana, meta, data e outros. Atualiza a cada 10 minutos, o limite do Discord.

### Quem está parado

`/estatisticas inativos dias:30` lista quem não escreveu nem entrou em call. Nos primeiros dias depois de instalar, a lista sai grande demais, porque o bot ainda não viu ninguém.

### Privacidade e limpeza

Qualquer pessoa pode usar `/privacidade` para sair. Os números dela são apagados. O dono apaga tudo com `/estatisticas zerar`, e `/estatisticas exportar` baixa uma planilha.

### Jogos e pessoas online (opcional)

Precisa de mais uma permissão. No portal do Discord, aba **Bot**, ligue **Presence Intent**. No arquivo `.env`, escreva `PRESENCAS=1` e reinicie. **Ligue no portal primeiro**, senão o bot não conecta.

## 12. Backup e anti-nuke

**Backup.** Guarda canais, cargos, permissões e quem tinha cada cargo. É feito todo dia e 10 minutos depois de mudanças. **Mensagens não entram.**

- `/backup criar` antes de uma reforma grande.
- `/backup restaurar` compara com o servidor atual, recria o que falta e corrige o diferente.
- `/backup baixar` guarda uma cópia fora do bot.

**Anti-nuke.** Protege contra staff mal-intencionada ou conta de administrador invadida. Se alguém apagar 3 canais ou 3 cargos em 1 minuto, o bot tira os cargos com poder da pessoa e avisa, com o botão **Restaurar o que foi apagado**. Em bans, webhooks e bots, ele começa só avisando. O dono ajusta em `/antinuke`.

Limite: o bot não consegue conter o dono nem quem tem cargo acima do dele. Nesses casos, avisa.

## 13. Copiar o servidor para outro

1. No servidor de origem, o dono usa `/replicar painel` e clica em **Exportar servidor**.
2. No outro servidor, adicione este mesmo bot e deixe o cargo dele no topo.
3. Lá, use `/replicar montar` e envie o arquivo, ou clique em **Montar aqui**.
4. Confira a prévia e clique em **Montar**.

| Modo | O que faz |
|---|---|
| **Completar** | Cria só o que falta. É o padrão. |
| **Substituir tudo** | **Apaga canais e cargos atuais**, inclusive as mensagens deles, e monta do zero. Pede o nome do servidor. |

- **Vai no arquivo:** cargos, canais, permissões, AutoMod e as configurações do bot, incluindo a verificação +18.
- **Não vai:** mensagens, membros, punições, convites, webhooks e token.
- **Outros bots:** o Discord não deixa um bot adicionar outro. O relatório traz o link de cada um, e as permissões são aplicadas quando eles entrarem, em até 30 dias.
- **Administrador** vem desligado. Só monte arquivos de quem você confia.
- O bot só copia permissões que ele também tem. Para copiar todas, dê Administrador a ele só durante a montagem.

## 14. Salvar tudo num arquivo

Só o dono usa, e vem **desligado**.

1. `/arquivo ligar` e escolha publicar o aviso aos membros.
2. `/arquivo exportar` quando quiser a cópia. Marque `historico` para incluir mensagens antigas e `imagens` para baixar as fotos.
3. O ZIP chega por mensagem privada, se couber. Se não, o bot diz onde ele ficou.
4. Extraia tudo e abra `index.html`.

Os canais privados da staff ficam de fora por padrão. São baixadas só imagens, não vídeos.

**Cuidado:** são mensagens de outras pessoas (LGPD). Avise os membros, não compartilhe o arquivo e use `/arquivo apagar-dados` quando alguém pedir.

## 15. Deixar ligado 24 horas

O bot só funciona enquanto o programa está aberto. Você pode deixar no seu PC ou usar uma hospedagem de bots.

- Escolha uma que **mantenha a pasta `dados`** e tenha Node.js 22.13 ou mais novo.
- Envie tudo, menos `node_modules`.
- Use `npm start`, ou `node index.js` com a variável `DISCORD_TOKEN` no painel.
- Rode em **um lugar só**. Duas cópias ligadas causam conflito.

Se ele cair, quem não se verificou continua bloqueado, mas ninguém novo consegue se verificar.

## 16. Problemas comuns

| O que aparece | O que fazer |
|---|---|
| `Cannot find module 'discord.js'` | Rode `npm.cmd install` na pasta do bot |
| `Ative "Server Members Intent" e "Message Content Intent"` | Ligue os dois na aba Bot do portal |
| `… e "Presence Intent"` | Ligue também o Presence Intent, ou troque para `PRESENCAS=0` no `.env` |
| `Preencha DISCORD_TOKEN` | Falta o arquivo `.env` com o token |
| Os comandos não aparecem | Aperte Ctrl+R, confira se o bot está online e abra de novo o link de convite |
| "O cargo dessa pessoa está acima do meu" | Suba o cargo do bot |
| Falta uma permissão | Abra de novo o link de convite, ou rode `/instalar`, que lista o que falta |
| A pessoa não recebeu a mensagem privada | Ela não aceita mensagens de membros do servidor |
| Um amigo foi pego por engano | `/perdoar`, e inclua o cargo dele em Cargos sem anti-spam |

**Cuidados que valem sempre**

- A pasta `dados` tem conversas, punições e backups. Faça cópias e não a envie a ninguém.
- Teste mudanças grandes num servidor separado.

## 17. Todos os comandos

"Staff" é quem tem permissão de moderar no Discord ou um dos Cargos da staff. Algumas ações também exigem a permissão específica, como Banir membros.

### Geral

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/config` | Painel com todas as opções do bot | — | administradores |
| `/instalar` | Cria os canais da staff e liga as proteções recomendadas | — | administradores |
| `/ajuda` | Mostra os comandos por assunto, prontos para tocar | — | todos |
| `/modulos` | Liga, desliga e esconde partes do bot | — | administradores |

### Verificação +18

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/configurar` | Analisa o servidor e prepara a verificação +18 | `prazo` (opcional), `acao` (opcional), `acesso_limitado` (opcional) | administradores |
| `/canal-livre` | Libera ou fecha um canal para quem tem Acesso limitado | `canal`, `liberar` | administradores |
| `/reverificar` | Tira a verificação de um membro, que terá de refazê-la | `membro` | administradores |
| `/remover-verificacao` | Apaga a verificação e restaura as permissões | `manter_cargos` (opcional) | administradores |
| `/painel-simples` | Mensagem com dois botões de cargo (autodeclaração) | `cargo_x`, `cargo_y`, `texto` (opcional) | administradores |
| `/status` | Mostra a situação da verificação | — | administradores |

### Anti-spam

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/antispam status` | Mostra as regras ligadas e o que falta | — | staff |
| `/antispam testar` | Mostra quais regras pegariam um texto | `texto` | staff |
| `/marcacoes auditar` | Mostra os problemas e corrige com um clique | — | administradores |
| `/marcacoes desfazer` | Desfaz a última correção | — | administradores |

### Entrada e raids

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/suspeito` | Mostra os sinais de conta falsa ou alternativa de alguém | `membro` | staff |
| `/panico ligar` | Pausa convites e limita os canais | `motivo` (opcional) | staff |
| `/panico desligar` | Restaura tudo o que o modo pânico mudou | — | staff |
| `/panico status` | Mostra a situação atual | — | staff |
| `/limpar-raid` | Trata de uma vez quem entrou nos últimos minutos (pede confirmação) | `minutos`, `acao`, `conta_ate_dias` (opcional) | staff |

### Moderação

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/punir avisar` | Dá um aviso | `usuario`, `motivo` | staff |
| `/punir silenciar` | Impede de falar por um tempo | `usuario`, `motivo`, `duracao` (opcional) | staff |
| `/punir expulsar` | Expulsa; a pessoa pode voltar | `usuario`, `motivo`, `convite` (opcional) | staff |
| `/punir banir` | Bane, mesmo quem já saiu | `usuario`, `motivo`, `duracao` (opcional), `apagar` (opcional) | staff |
| `/punir softban` | Expulsa e apaga as mensagens das últimas 24 h | `usuario`, `motivo`, `convite` (opcional) | staff |
| `/punir quarentena` | Esconde todos os canais até a equipe decidir | `usuario`, `motivo` | staff |
| `/punir menor-de-idade` | Bane com prazo e explica com respeito que o servidor é +18 | `usuario` | staff |
| `/perdoar banimento` | Desbane pelo ID | `id`, `motivo` | staff |
| `/perdoar silenciamento` | Deixa a pessoa falar de novo | `usuario`, `motivo` | staff |
| `/perdoar quarentena` | Tira da quarentena e devolve os cargos | `usuario`, `motivo` | staff |
| `/perdoar caso` | Anula um caso, que deixa de contar | `numero`, `motivo` | staff |
| `/historico` | Casos e notas de uma pessoa | `usuario` | staff |
| `/caso ver` | Mostra um caso | `numero` | staff |
| `/caso editar` | Corrige o motivo | `numero`, `motivo` | staff |
| `/caso anular` | Anula um caso, que deixa de contar | `numero`, `motivo` | staff |
| `/nota adicionar` | Guarda uma nota | `usuario`, `texto` | staff |
| `/nota listar` | Mostra as notas | `usuario` | staff |
| `/nota apagar` | Apaga uma nota | `numero` | staff |
| `/limpar canal` | Apaga mensagens de um canal, com filtros | `quantidade`, `usuario` (opcional), `texto` (opcional), `so_bots` (opcional), `so_anexos` (opcional), `so_links` (opcional), `periodo` (opcional), `incluir_fixadas` (opcional), `canal` (opcional) | staff |
| `/limpar usuario` | Apaga as mensagens recentes de uma pessoa em todos os canais | `usuario`, `periodo` (opcional) | staff |
| `/trancar canal` | Um canal | `motivo`, `canal` (opcional) | staff |
| `/trancar categoria` | Todos os canais de uma categoria | `categoria`, `motivo` | staff |
| `/trancar servidor` | O servidor inteiro | `motivo` | staff |
| `/destrancar canal` | Um canal | `motivo` (opcional), `canal` (opcional) | staff |
| `/destrancar categoria` | Todos os canais de uma categoria | `categoria`, `motivo` (opcional) | staff |
| `/destrancar servidor` | O servidor inteiro | `motivo` (opcional) | staff |
| `/equipe resumo` | Ações por moderador em um período | `periodo` (opcional), `moderador` (opcional) | staff |
| Botão direito > Apps > **Denunciar mensagem** | Manda uma denúncia para a staff | motivo | todos |
| Botão direito > Apps > **Denunciar usuário** | Manda uma denúncia para a staff | motivo | todos |

### Registros

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/auditoria` | Quem fez o quê no servidor, além dos 45 dias do Discord | `moderador` (opcional), `alvo` (opcional), `alvo_id` (opcional), `tipo` (opcional), `periodo` (opcional) | staff |

### Atendimento por DM

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/atendimento abrir` | Inicia uma conversa com alguém | `usuario`, `mensagem` (opcional) | staff |
| `/atendimento fechar` | Fecha uma conversa | `usuario` (opcional) | staff |
| `/atendimento bloquear` | Impede alguém de mandar mensagens à equipe | `usuario`, `motivo` (opcional), `duracao` (opcional) | staff |
| `/atendimento desbloquear` | Libera alguém bloqueado | `usuario` | staff |
| `/atendimento lista` | Conversas abertas e pessoas bloqueadas | — | staff |
| `/atendimento transcricao` | Baixa a conversa inteira | `usuario` (opcional), `formato` (opcional) | staff |
| `/atendimento ligar-apelacao` | Dono: usa outro servidor seu para receber apelações | `servidor`, `convite` (opcional) | só o dono |
| `/atendimento desligar-apelacao` | Dono: desfaz a ligação com o servidor de apelação | — | só o dono |

### Permissões em lote

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/permissoes` | Painel para mudar permissões de vários canais e cargos de uma vez | — | administradores |

### Canais e cargos em lote

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/estrutura` | Copiar permissões, clonar categoria, criar em lote, modelos e auditoria | — | administradores |

### Modelos, arquivo e manutenção

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/modelos` | Monta o servidor a partir de um modelo pronto | — | administradores |
| `/canal arquivar` | Guarda canais numa categoria que só administradores veem | `canal` (opcional), `motivo` (opcional) | administradores |
| `/canal desarquivar` | Devolve canais ao lugar e às permissões de antes | `canal` (opcional) | administradores |
| `/canal arquivados` | Lista os canais arquivados | — | administradores |
| `/servidor manutencao` | Esconde os canais e mostra só um aviso | `mensagem` (opcional), `conversa` (opcional), `duracao` (opcional) | administradores |
| `/servidor arquivar` | Encerra o servidor: esconde tudo e deixa um aviso | `mensagem` (opcional), `conversa` (opcional) | administradores |
| `/servidor reabrir` | Devolve os canais como estavam | — | administradores |
| `/servidor status` | Mostra se o servidor está fechado | — | administradores |
| `/copiar-cargos` | Dá a uma pessoa os mesmos cargos de outra | `de`, `para`, `deixar_igual` (opcional), `canais` (opcional) | administradores |

### Aparência e tags

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/decorar` | Põe ou tira emojis, símbolos e letras diferentes dos nomes de canais, categorias e cargos | — | administradores |
| `/tag` | Mostra todas as formas de encurtar uma palavra com caracteres que juntam letras | `texto`, `limite` (opcional) | todos |

### Estatísticas

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/ranking` | Quem mais escreve e fica em call, e os canais mais usados | `tipo` (opcional), `periodo` (opcional) | todos |
| `/stats membro` | Mensagens, tempo em call e posição de alguém | `pessoa` (opcional), `periodo` (opcional) | todos |
| `/stats canal` | Movimento de um canal e quem mais usa | `canal` (opcional), `periodo` (opcional) | todos |
| `/stats servidor` | Movimento do servidor, horários e membros | `ver` (opcional), `periodo` (opcional) | todos |
| `/privacidade` | Escolhe se você entra nas estatísticas deste servidor | — | todos |
| `/contador criar` | Cria um canal contador | `texto`, `cargo` (opcional), `meta` (opcional) | administradores |
| `/contador lista` | Mostra os contadores e tudo que dá para escrever neles | — | administradores |
| `/contador remover` | Apaga um contador e o canal dele | `canal` | administradores |
| `/cargo-atividade criar` | Cria uma regra | `cargo`, `mensagens` (opcional), `horas` (opcional), `dias` (opcional), `juntar` (opcional), `top` (opcional), `top-de` (opcional), `inativos` (opcional), `permanente` (opcional) | administradores |
| `/cargo-atividade niveis` | Vários cargos em sequência, como 10h Novato, 50h Viciado | `niveis`, `contar` (opcional), `dias` (opcional), `acumular` (opcional) | administradores |
| `/cargo-atividade lista` | Mostra as regras | — | administradores |
| `/cargo-atividade remover` | Apaga uma regra | `numero`, `tirar-cargo` (opcional) | administradores |
| `/estatisticas importar` | Conta as mensagens antigas do servidor, ou mostra o andamento | — | administradores |
| `/estatisticas painel` | Publica um ranking que se atualiza sozinho | `periodo` (opcional), `canal` (opcional) | administradores |
| `/estatisticas inativos` | Mostra quem não escreveu nem entrou em call | `dias` (opcional) | administradores |
| `/estatisticas exportar` | Baixa os números em planilha | `periodo` (opcional) | administradores |
| `/estatisticas zerar` | Dono: apaga a contagem de alguém ou do servidor | `pessoa` (opcional) | só o dono |

### Boas-vindas

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/boas-vindas` | Painel das mensagens de entrada e saída | `fundo` (opcional) | administradores |

### Aniversários

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/aniversario cadastrar` | Cadastra o seu dia. O ano não é pedido | `dia`, `mes`, `pessoa` (opcional) | todos |
| `/aniversario lista` | Mostra os próximos aniversários | — | todos |
| `/aniversario remover` | Apaga a sua data | `pessoa` (opcional) | todos |
| `/aniversario painel` | Administradores: publica aqui um botão para todos se cadastrarem | — | todos |

### Backup da estrutura

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/backup criar` | Cria um backup agora | `nome` (opcional) | administradores |
| `/backup listar` | Mostra os backups guardados | — | administradores |
| `/backup baixar` | Baixa o arquivo (só o dono) | `copia` | só o dono |
| `/backup restaurar` | Compara com o servidor atual e restaura (só o dono) | `copia` | só o dono |
| `/backup importar` | Usa um arquivo de backup, até de outro servidor (só o dono) | `arquivo` | só o dono |
| `/backup apagar` | Apaga um backup (só o dono) | `copia` | só o dono |
| `/replicar painel` | Botões para exportar e montar | `publicar` (opcional) | só o dono |
| `/replicar exportar` | Gera o arquivo deste servidor | — | só o dono |
| `/replicar montar` | Monta aqui a partir de um arquivo | `arquivo` | só o dono |

### Anti-nuke

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/antinuke` | Proteção contra staff ou conta invadida que destrói o servidor (só o dono) | — | só o dono |

### Arquivo do servidor

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/arquivo ligar` | Começa a guardar mensagens, entradas e saídas | — | só o dono |
| `/arquivo desligar` | Para de guardar (não apaga o que já existe) | — | só o dono |
| `/arquivo status` | O que está guardado e as exportações | — | só o dono |
| `/arquivo configurar` | Prazo, canais e pessoas ignorados, limite de imagens | `guardar_por_dias` (opcional), `alternar_canal` (opcional), `alternar_pessoa` (opcional), `ignorar_staff` (opcional), `guardar_bots` (opcional), `limite_imagens_mb` (opcional) | só o dono |
| `/arquivo exportar` | Gera um ZIP com tudo | `inicio` (opcional), `fim` (opcional), `historico` (opcional), `imagens` (opcional) | só o dono |
| `/arquivo apagar-dados` | Apaga o que foi guardado | `usuario` (opcional) | só o dono |

## 18. Todas as opções do /config

O **anti-nuke** e o **arquivo** não aparecem aqui de propósito: só o dono mexe neles, em `/antinuke` e `/arquivo configurar`.

### Geral

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Canal de registros | vazio | — |
| Canal de alertas | vazio | Onde a staff decide casos suspeitos. Vazio usa o de registros. |
| Cargo marcado nos alertas | vazio | — |
| Cargos da staff | vazio | Nunca são punidos automaticamente e podem usar os botões de moderação. |
| Só o dono muda configurações | desligado | Vale para /config, /modulos e /instalar. Só o dono liga e desliga. |

### Anti-spam

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Mesma coisa em vários canais | Agir | Desligado / Só avisar a equipe / Agir. Agir: apaga tudo, expulsa e manda convite para voltar. |
| Em quantos canais (golpe) | 4 canais | 4 = age no quarto canal. Threads contam. |
| Em quanto tempo (golpe) | 60 s | — |
| Se o golpe se repetir | Expulsar sem convite | Expulsar sem convite / Banir |
| Prazo da reincidência | 7 dias | 0 trata toda vez como a primeira. |
| @everyone/@here de quem não é staff | Agir | Desligado / Só avisar a equipe / Agir |
| @everyone demais da staff | Só avisar a equipe | Desligado / Só avisar a equipe / Agir. Agir só apaga a mensagem; a staff nunca é punida. Limite por hora em "Limites finos". |
| Excesso de marcações | Só avisar a equipe | Desligado / Só avisar a equipe / Agir |
| Marcações por mensagem | 8 | Por minuto, o limite é o dobro. |
| Cargos que não podem ser marcados | vazio | A mensagem de quem não tem um cargo liberado é apagada. |
| Cargos liberados para marcar | vazio | Podem marcar os protegidos e, se tiverem a permissão, @everyone. |
| Flood, repetição e anexos em rajada | Só avisar a equipe | Desligado / Só avisar a equipe / Agir |
| Maiúsculas e emojis em excesso | Desligado | Desligado / Só avisar a equipe / Agir |
| Convites de outros servidores | Só avisar a equipe | Desligado / Só avisar a equipe / Agir |
| Convites permitidos | vazio | Código, link do convite ou ID do servidor. |
| Links | Livre | Livre / Bloquear os da lista / Permitir só os da lista |
| Lista de sites | vazio | Um site por linha, vale para subdomínios. No "só os da lista", inclua tenor.com para GIFs. |
| Links de golpe | Só avisar a equipe | Desligado / Só avisar a equipe / Agir. Imitações de Discord e Steam, rastreadores de IP e texto que esconde outro site. |
| Palavras proibidas | vazio | Pega variações. Termine com * para pegar tudo que começa assim. |
| Apps externos e webhooks | Só avisar a equipe | Desligado / Só avisar a equipe / Agir. Spam por app instalado na conta da pessoa e flood de webhook. |
| Várias contas com a mesma mensagem | Só avisar a equipe | Desligado / Só avisar a equipe / Agir. Agir liga o modo pânico. |
| Pontos para cada punição | aviso=2, timeout=4, kick=8, ban=12, duracao=10m, validade=1d | aviso=2, timeout=4, kick=8, ban=12, duracao=10m, validade=1d |
| Limites finos | flood=7, janela=8, repeticao=4, anexos=12, emojis=15, caps=70, usuarios=5, everyonestaff=3, fantasma=60, externos=4, webhook=10 | chave=valor; 0 desliga. "fantasma" são segundos; "caps" é %. |
| Canais sem anti-spam | vazio | — |
| Cargos sem anti-spam | vazio | A staff já é isenta. |

### Entrada e raids

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Analisar quem entra | desligado | — |
| Conta nova: menos de | 7 dias | Conta nova sozinha só gera aviso, nunca punição |
| Suspeita média a partir de | 40 pontos | — |
| Ação na suspeita média | Avisar a staff | Não fazer nada / Avisar a staff / Quarentena / Expulsar com convite de volta |
| Suspeita alta a partir de | 70 pontos | — |
| Ação na suspeita alta | Quarentena | Não fazer nada / Avisar a staff / Quarentena / Expulsar com convite de volta. Só pune com um sinal forte mais outro, ou lista negra |
| Entrada logo após um ban | 60 min | — |
| Comparar com banidos dos últimos | 90 dias | — |
| Exceções (IDs) | vazio | Nunca são tratados como suspeitos |
| Lista negra de IDs | vazio | Vão direto para a suspeita alta |
| Lista negra de nomes | vazio | Trechos de nome com 3 letras ou mais |
| Avisar quando um bot entrar | ligado | — |
| Desafio na quarentena | desligado | Conta simples que libera quem foi parado pela proteção automática |
| Tentativas no desafio | 3 | — |
| Detectar raids | desligado | — |
| Raid: número de entradas | 10 | — |
| Raid: em quantos segundos | 30 s | — |
| Raid: o que fazer | Só avisar | Só avisar / Quarentena em quem entrar / Ligar o modo pânico |
| Raid lenta: contas novas | 15 contas | 0 desliga. Só gera aviso |
| Raid lenta: em quantas horas | 6 h | — |
| Pânico: desligar após | 30 min | 0 = só manualmente |
| Pânico: pausar convites | ligado | — |
| Pânico: subir nível de verificação | ligado | — |
| Pânico: nos canais | Modo lento | Modo lento / Bloquear mensagens de @everyone / Não mexer |
| Pânico: modo lento | 30 s | — |

### Moderação

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Ação automática por avisos | desligado | — |
| Avisos valem por | 30 dias | — |
| Degraus de avisos | 3 = silenciar 1h; 5 = expulsar; 7 = banir | Um por linha: 3 = silenciar 1h, 5 = expulsar, 7 = banir. Passou do último, repete o último. |
| Convite ao expulsar | desligado | Padrão de /punir expulsar e da expulsão por avisos. |
| Cargos da staff punem sem permissão | desligado | Desligado: precisam ter Banir, Expulsar ou Silenciar no Discord. |
| Ban por menor de idade dura | 365 dias | — |
| Texto sobre o servidor (menor de idade) | vazio | Explica o intuito do servidor na mensagem privada. |
| Como contestar (menor de idade) | vazio | Ex.: um link ou o @ de alguém da equipe. |
| Denúncias de membros | ligado | — |
| Denúncias por pessoa por hora | 5 | — |
| Avisar o denunciante no fim | ligado | Mensagem privada sem detalhes. Nunca enviada se o alvo é da equipe. |
| Alerta de moderador fora do normal | ligado | — |
| Punições graves para alertar | 10 | — |
| Em quantos minutos | 10 min | — |
| Avisar no canal ao trancar | ligado | — |
| Canais por limpeza de usuário | 50 | — |

### Registros

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Entradas e saídas | ligado | — |
| Mensagens apagadas | ligado | — |
| Mensagens editadas | ligado | — |
| Apagadas em massa | ligado | — |
| Cargos e apelidos | ligado | — |
| Canais, cargos e servidor | ligado | — |
| Voz | desligado | — |
| Convites | ligado | — |
| Moderação feita na mão | ligado | — |
| Canal: Entradas e saídas | vazio | — |
| Canal: Mensagens apagadas | vazio | — |
| Canal: Mensagens editadas | vazio | — |
| Canal: Apagadas em massa | vazio | — |
| Canal: Cargos e apelidos | vazio | — |
| Canal: Canais, cargos e servidor | vazio | — |
| Canal: Voz | vazio | — |
| Canal: Convites | vazio | — |
| Canal: Moderação feita na mão | vazio | — |
| Canais ignorados | vazio | Mensagens daqui não são registradas. Aceita categorias. |
| Punição feita na mão vira caso | ligado | — |
| Guardar auditoria no banco | ligado | — |
| Guardar auditoria por | 365 dias | O Discord só guarda 45 dias. 0 = para sempre. |

### Atendimento por DM

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Atendimento por DM | desligado | — |
| Fórum da equipe | vazio | Precisa ser privado. Vazio: o bot cria. |
| Abrir tópico por DM automática | Só em punições | Só em punições / Em toda DM do bot / Nunca. O que não abre tópico fica guardado e aparece quando ele existir. |
| Resposta anônima | ligado | Desligado: a pessoa vê o nome de quem respondeu. |
| Nome mostrado | Equipe | — |
| Avisar no canal de alertas | ligado | — |
| Avisar a pessoa ao fechar | ligado | — |
| Confirmação de recebimento | recebemos sua mensagem. A equipe responde por aqui. | — |
| Convite do servidor de apelação | vazio | Vai na DM de quem for banido ou expulso. |
| Respostas prontas | Recebido \| Recebemos sua mensagem e vamos analisar. Pode demorar um pouco.; Mais detalhes \| Pode explicar melhor o que aconteceu? Se tiver prints, mande aqui. | Uma por linha: título \| texto. Use \n para quebrar linha. |
| Limite por pessoa | 10 mensagens/min | — |
| Guardar conversas por | 365 dias | 0 guarda para sempre. |

### Canais e cargos em lote

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Nomes que sugerem canal +18 | +18, 18+, 🔞… | A auditoria avisa se o canal não tiver a marca de idade. |
| Nomes que sugerem canal da staff | staff, admin, adm… | A auditoria avisa se todos puderem ver. |

### Modelos, arquivo e manutenção

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Quem vê canais arquivados | vazio | Além dos administradores. Vale para os próximos canais arquivados. |
| Mensagem de manutenção | Estamos arrumando a casa. Os canais voltam em breve. | — |
| Mensagem de servidor arquivado | Este servidor não está mais ativo. Obrigado a todos que participaram! | — |

### Estatísticas

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Contar estatísticas | ligado | Guarda só números, nunca o texto das mensagens. |
| Fuso horário | Brasília | Brasília / Manaus / Rio Branco / Fernando de Noronha / Lisboa / Açores / Luanda / Maputo / Nova York / UTC. Decide quando começa o dia. |
| Contar call com microfone fechado | ligado | Vale também para o tempo já registrado. |
| Contar call com som desligado | ligado | — |
| Contar call sozinho | ligado | Desligue para ninguém subir no ranking parado numa sala vazia. |
| Contar o canal AFK | desligado | — |
| Espera entre mensagens contadas | 0 s | Mensagens mais rápidas que isso não contam. 0 conta todas. |
| Canais fora da conta | vazio | Uma categoria vale por todos os canais dela. |
| Cargos fora da conta | vazio | — |
| Canal do ranking automático | vazio | — |
| Hora de publicar | 9 h | — |
| Publicar todo dia | desligado | — |
| Publicar toda segunda | ligado | — |
| Publicar todo dia 1º | ligado | — |
| Publicar todo 1º de janeiro | ligado | — |
| Canal que avisa cargos ganhos | vazio | — |

### Aniversários

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Aniversários | desligado | Desligado, o comando some e ninguém recebe parabéns. As datas ficam guardadas. |
| Canal dos parabéns | vazio | — |
| Hora dos parabéns | 9 h | No fuso escolhido em Estatísticas. |
| Mensagem | Hoje é dia de festa! Parabéns, {pessoa}! | Use {pessoa} e {servidor}. |
| Enviar cartão com a foto | ligado | Usa o mesmo fundo das boas-vindas. |
| Cargo do dia | vazio | A pessoa fica com ele até o dia acabar. |

### Backup da estrutura

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Backup automático | ligado | Uma vez por dia, só se algo mudou. |
| Também após mudanças | ligado | 10 minutos depois da última mudança em canais ou cargos. |
| Backups diários guardados | 7 | — |
| Backups após mudança guardados | 8 | — |
| Guardar cargos dos membros | ligado | Permite devolver os cargos se eles forem apagados. |
