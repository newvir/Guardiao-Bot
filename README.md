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
19. [Painel de controle](#19-painel-de-controle)

## 1. Instalar ou atualizar

### Atualizar da versão 1 ou 2

1. Feche o bot com **Ctrl+C**.
2. Copie a pasta `dados` para outro lugar, por segurança.
3. Copie os arquivos novos por cima dos antigos. **Não apague `.env` nem `dados`.** Rode `npm.cmd install` de novo: esta versão usa bibliotecas novas para tocar áudio.
4. Siga os passos 3 a 7 da instalação do zero, abaixo.

Sua verificação +18 continua valendo. Não precisa rodar `/verificacao configurar` de novo.

### Um convite para cada uso

O bot funciona com menos permissões. Escolha o uso e troque `permissions=` no link pelo número. No painel, **Servidores > Convites** já traz os links prontos para copiar, com a explicação de cada um, e junta dois usos num link só.

| Uso | Para quem | O que não faz | `permissions=` |
|---|---|---|---|
| **Completo** | Quem quer o bot inteiro, com moderação, proteção e organização. | — | `1136192686124791` |
| **Ranking e perfil** | Quem quer números e diversão, sem dar nenhum poder ao bot. | Cargos por atividade e cargo de aniversariante; Contador no nome do canal | `1126174784867392` |
| **Comunidade** | Quem quer movimentar o servidor: tags, calls que se criam, eventos e sorteios. | Punir, expulsar ou banir; Anti-spam e anti-nuke | `1126209431006800` |
| **Moderação e proteção** | Quem já tem outros bots e quer este para cuidar da segurança. | Emojis em pacote | `1127395517263607` |
| **Verificação +18** | Servidor adulto que confere a idade por call, e nada mais. | Punir e anti-spam; Anti-nuke | `1126278156635730` |
| **Montar e organizar** | Quem vai criar ou arrumar o servidor com modelos. | /montar-servidor com as proteções: use o Completo; Punir e anti-spam | `1136071890038386` |
| **Servidor de casal** | Servidor só de duas pessoas. | Moderação e proteção, que não fazem falta a dois | `3386772053683792` |

- Os comandos dos outros usos continuam aparecendo. Esconda em `/modulos`.
- Para mudar depois, abra o link do outro uso e autorize no mesmo servidor, ou edite o cargo do bot.

### Instalar do zero

1. Instale o Node.js 22.13 ou mais novo.
2. Crie um aplicativo em https://discord.com/developers/applications. Na aba **Bot**, clique em **Reset Token** e copie o token. Copie `.env.example` para `.env` e cole o token depois de `DISCORD_TOKEN=`.
3. Na aba **Bot**, ligue **Server Members Intent** e **Message Content Intent**. Sem os dois, o bot não conecta.
4. Abra este link, trocando `SEU_ID` pelo Application ID (fica em General Information):

   ```
   https://discord.com/oauth2/authorize?client_id=SEU_ID&permissions=1136192686124791&integration_type=0&scope=bot+applications.commands
   ```

   Esse link pede tudo. Para usar só uma parte do bot, veja [um convite para cada uso](#um-convite-para-cada-uso).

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

- **Estatísticas**, **Cargos por atividade**, **Boas-vindas** e **Aniversários** ligam e desligam de verdade. Vêm ligados, mas nada é enviado até você escolher um canal ou criar uma regra.
- Nas outras partes, só os comandos somem. Esconder a proteção **não** a desliga.
- **Só o dia a dia** deixa moderação, proteção e atendimento. **Mostrar todos os comandos** traz o resto de volta.

`/ajuda` mostra tudo por assunto, e basta tocar em um comando para usar. Membros comuns só veem os comandos deles.

**Vários servidores:** o mesmo bot funciona em quantos servidores você quiser, com um só programa ligado. Cada um tem sua própria configuração, punições, registros e backups. Use o link de convite em cada servidor e rode `/instalar` lá.

## 3. Verificação +18

**Ligar:** `/verificacao configurar`. Escolha o prazo, o que acontece no fim dele e se haverá acesso limitado. O bot mostra uma prévia; clique em **Aplicar**.

> Os membros atuais também perdem o acesso até se verificarem.

**Como funciona para quem entra**

1. A pessoa só vê o canal de boas-vindas e a sala de voz.
2. Ela entra na sala. O Discord confere a idade e barra quem não é adulto.
3. O bot dá o cargo **+18 verificado**, abre o servidor e a tira da chamada.

**Bom saber**

- Quem é arrastado por um moderador, ou vem de outra chamada, não é verificado. Precisa sair e entrar na sala por conta própria.
- Quem está em quarentena não consegue se verificar.
- Se a sala perder a marca de idade, ninguém é verificado e a staff recebe um alerta.
- Dúvida sobre alguém? `/verificacao reverificar` tira o cargo, avisa a pessoa e recomeça o prazo. A equipe também pode usar.
- **Alguém não consegue entrar na call?** `/verificacao aprovar` libera à mão. Só administradores, com motivo. Fica no registro e no `/verificacao status`. Quem disse ter menos de 18 na triagem ou está em quarentena é recusado.
- `/verificacao canal-livre` escolhe o que vê quem optou pelo **Acesso limitado**. Canais +18 não podem ser liberados.
- **Outros bots (música, enquetes):** bot não se verifica. Quem não vê os canais recebe o cargo **Bots (verificação)**, inclusive bot que entrar depois. `/verificacao bots` mostra o que cada um não consegue fazer, por quê, e tem o botão para liberar. Não mexe no que foi negado de propósito a um bot nem em canal trancado.
- `/painel-simples` publica dois botões de cargo. É autodeclaração: não prova idade.
- `/verificacao remover` desfaz tudo e restaura as permissões. Os canais voltam a abrir para todos.

### Como o bot recebe quem chega

Com a verificação ligada, isto já vem funcionando, sem áudio:

1. **Chegou:** o bot marca a pessoa no canal de verificação, com um cartão, o passo a passo e o botão **Entrar na call e liberar**. **Como funciona?** tira as dúvidas em particular.
2. **Entrou na call:** ganha o acesso na hora e sai da call sozinha. A marcação some, para o canal ficar limpo.
3. **Liberou:** no canal de boas-vindas, o bot dá as boas-vindas, avisa que deu certo e oferece o botão **Fazer a triagem**. O botão some depois da resposta.

Sem canal de boas-vindas, o aviso vai no canal de mensagens do sistema ou no privado. Quem já era do servidor quando a verificação foi ligada não é saudado. Numa invasão (mais de 6 pessoas em 30 segundos), só fica o texto fixo do canal. Texto, cartão e o botão de desligar: `/config` > **Chegada**.

### Áudio de boas-vindas e triagem: `/recepcao` e `/triagem`

**O áudio vem desligado.** A triagem funciona sem ele.

`/recepcao ligar` faz o bot entrar na call de verificação e tocar um áudio para quem chega. Se o servidor não tem a verificação +18, ele cria a call **👋 Recepção**. Essa call só recebe as pessoas: quem confirma a idade é a verificação do `/verificacao configurar`.

1. A pessoa entra e ganha o cargo +18 **na hora**. Pode sair quando quiser.
2. Num certo segundo do áudio, o bot marca a pessoa no chat da call, com o botão **Responder**. O formulário é particular, e a marcação some depois.
3. No fim do áudio, a pessoa e o bot saem da call. Se ela sair antes, o bot sai junto.

**Várias pessoas ao mesmo tempo:** quem entra junto ouve junto. Quem chega no meio já recebe a triagem, e o áudio recomeça para ela quando acaba para os outros. Quem está preenchendo no fim ganha 90 segundos. Um bot só pode estar em uma call por servidor.

**Escolher o áudio:** há dois prontos, com foco em call e com foco em conversa no chat. Para usar o seu, `/recepcao audio` aceita mp3, ogg, wav e webm, até 5 minutos e 25 MB (outros formatos, só com o ffmpeg instalado). Em `triagem_aos`, diga o segundo da marcação. Sem isso, ela acontece aos 20% do áudio.

**Perguntas:** gênero, idade ou data de nascimento, status de relacionamento, DM e região. O formulário do Discord aceita só 5 campos, por isso idade e nascimento dividem um: a pessoa escreve `27` ou `25/08/1998`. Em `/config` > **Recepção**, cada uma pode ser obrigatória, opcional ou desligada, e você muda as opções de resposta. As respostas podem virar cargos, que o bot cria na primeira vez que alguém escolhe.

**Dados:** da data de nascimento ficam só o dia e o mês. Quem responder menos de 18 anos perde o cargo +18, a idade não é guardada, e a equipe é avisada. Se foi engano, qualquer pessoa da equipe libera no botão do aviso, e administradores também com `/recepcao liberar`. As respostas são apagadas quando a pessoa sai do servidor ou toca em **Apagar minhas respostas**.

O chat da call fica com o histórico oculto para os membros. Administradores veem tudo.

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

O bot dá pontos a quem entra: conta nova, sem foto, link no nome, nome ou foto parecidos com os de alguém banido, entrada logo após um ban. Conta nova sozinha **nunca** é punida.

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

**Durações:** `30s`, `10m`, `2h`, `7d`, `2sem`, `1mes`, `1a`. Dá para juntar, como `1d12h`.

**Mais rápido:** clique com o botão direito na pessoa > **Apps** > **Punir** ou **Ver histórico**. No celular, segure o nome dela.

**Avisos somam:** em 30 dias, 3 silenciam por 1 h, 5 expulsam e 7 banem. Mude em `/config` > Moderação > Degraus de avisos.

**Menor de idade:** `/punir menor-de-idade` bane por 1 ano e explica, com respeito, que o servidor é para maiores e que a pessoa não fez nada de errado. O ban sai sozinho na data. Não peça documento e não anote a idade.

**Histórico:** cada punição vira um caso numerado. `/historico` mostra todos os de uma pessoa, `/caso` vê ou corrige um, e `/nota` guarda observações que só a equipe lê.

**A mensagem privada chega sempre?** Não. Só se a pessoa aceitar mensagens de membros do servidor. O registro mostra se foi entregue.

## 7. Denúncias, limpeza e registros

- **Denunciar:** qualquer membro clica com o botão direito numa mensagem ou pessoa > **Apps** > Denunciar. A staff recebe o texto e botões para agir. O denunciado não fica sabendo quem foi.
- **`/limpar canal`:** apaga as últimas mensagens de um canal, ou de até 5 de uma vez. A quantidade vale para cada canal. Tem filtros por pessoa, texto, bots, anexos, links e período.
- **`/limpar usuario`:** apaga as mensagens de alguém. Com `quantidade`, são as últimas dele somando os canais. Escolha `canal` para limpar só em alguns.
- **`/limpar painel`:** escolha até 25 canais ou categorias inteiras, até 10 pessoas e os filtros. O bot conta quantas achou e só apaga depois que você confirma.
- **Apagar daqui para baixo:** botão direito numa mensagem > **Apps**. Apaga ela e tudo que veio depois.
- O Discord não deixa apagar em massa mensagens com mais de 14 dias.
- **`/lento`:** modo lento de um canal, de `1s` a `6h`. Use `0` para desligar.
- **`/voz`:** move uma pessoa ou a sala inteira, desconecta e fecha o microfone.
- **`/trancar`:** deixa um canal, categoria ou o servidor só para leitura. `/destrancar` devolve as permissões de antes. Com `duracao` (`30m`, `2h`), reabre sozinho. `/trancar lista` mostra o que está trancado e até quando.
- **`/punidos`:** quem está silenciado, em quarentena ou banido com prazo agora.
- **`/equipe resumo`:** conta as ações de cada moderador.
- **`/auditoria`:** mostra quem fez o quê, além dos 45 dias que o Discord guarda.

Cada tipo de registro pode ir para um canal próprio, em `/config` > Registros.

## 8. Atendimento por mensagem privada

1. O membro manda uma mensagem privada ao bot.
2. Ela vira um tópico no canal `atendimento`, com os dados da pessoa e o que o bot já enviou a ela.
3. A staff responde **escrevendo no tópico**. ✅ quer dizer que chegou; ⚠️, que falhou.
4. Mensagens que começam com `//` são notas internas.

Os botões do cartão fecham, bloqueiam, mostram o histórico, mandam uma resposta pronta e aceitam ou recusam uma apelação. Para começar você a conversa, use `/atendimento abrir`.

**Pelo servidor:** qualquer pessoa pode usar `/falar-com-equipe`. `/atendimento painel` publica um botão que faz o mesmo. A resposta chega no privado; se ele estiver fechado, a pessoa é avisada.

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

### Cargos no dia a dia

- **`/cargo dar`** e **`/cargo tirar`:** com `duracao`, o cargo sai sozinho no fim do prazo. `/cargo temporarios` mostra os que têm prazo.
- **`/cargo varios`:** dá ou tira um cargo de até 25 pessoas escolhidas, de quem tem outro cargo ou de todos. Mostra a prévia antes.
- **`/cargo-automatico`:** cargos que todos recebem ao entrar, separados para pessoas e bots. Quem cai na quarentena só recebe depois de liberado.
- **`/menu-cargos criar`:** publica um botão em que cada pessoa escolhe os próprios cargos, até 25. Com `um_so`, só dá para ter um, o que serve bem para cores.

Cargos com poder de moderação não entram no menu nem no automático. Com a verificação +18 ligada, cargos com "Ver canais" também não.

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

### Emojis em pacote: `/emoji`

Só o dono. `/emoji enviar` recebe até 5 arquivos de uma vez, ZIP ou imagem, e mostra uma prévia antes de criar.

- **Nome limpo:** `714972-olhinho_128x128.png` vira `olhinho`. Acentos saem, espaços viram `_`. **Mudar nomes** troca vários de uma vez.
- **Imagem:** PNG grande é encolhido sem cortar. JPG, GIF e WebP precisam ter até 256 KB.
- **Repetidos:** pula, troca o antigo ou fica com os dois. Nunca passa do limite do servidor (50 parados e 50 animados sem impulso).
- `/emoji apagar` marca vários num menu, com filtro, **Último envio** e **Marcar todos**. Antes de apagar, entrega um ZIP com a cópia.
- `/emoji trocar` põe outra imagem com o mesmo nome. Nas mensagens antigas, o de antes aparece como apagado: é limite do Discord.
- `/emoji baixar` junta todos num ZIP, que serve para levar a outro servidor.
- Precisa de **Criar expressões** e, para apagar, trocar e renomear, **Gerenciar expressões** no cargo do bot.

### Seu próprio modelo: `/meu-modelo`

Você escreve o servidor num arquivo, e o bot cria. `/meu-modelo exemplo` baixa um ZIP pronto para editar.

1. Edite o `modelo.json`. Ponha as imagens em `emojis` e, se quiser, um `icone.png`.
2. Compacte tudo e envie em `/meu-modelo enviar`. Só o JSON, ou um TXT, também serve.
3. Confira a prévia e toque em **Criar aqui**. O modelo fica guardado em `/meu-modelo usar`, para qualquer servidor seu (até 10).

```json
{
  "nome": "Meu servidor",
  "cargos": [
    {
      "nome": "Moderador",
      "cor": "#E74C3C",
      "separado": true,
      "poder": "moderador"
    },
    {
      "nome": "VIP",
      "cor": "#F1C40F",
      "separado": true
    }
  ],
  "categorias": [
    {
      "nome": "📌 Início",
      "canais": [
        {
          "nome": "regras",
          "escrever": [
            "Moderador"
          ],
          "mensagem": "1. Respeite todo mundo."
        }
      ]
    },
    {
      "nome": "⭐ VIP",
      "ver": [
        "VIP",
        "Moderador"
      ],
      "canais": [
        "sala-vip",
        {
          "nome": "Call VIP",
          "tipo": "voz",
          "limite": 5
        }
      ]
    }
  ]
}
```

- Erro no arquivo? O bot diz a linha ou o canal com problema, e nada é criado.
- Nas mensagens, `:nome:` vira o emoji do servidor com esse nome, inclusive os do ZIP.
- Ele só acrescenta. O que já existe com o mesmo nome fica como está, e um cargo antigo não ganha poder.
- `"poder": "moderador"` dá expulsar, castigar e apagar mensagens. Administrador não entra por arquivo, para um modelo de outra pessoa nunca fazer isso.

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

Abra `/boas-vindas`. No painel você escolhe os canais, escreve os textos e vê como fica antes de valer.

- **Imagem:** um cartão com a foto e o nome de quem entrou. Para usar o seu fundo, envie em `/boas-vindas fundo`. O ideal é 1000 x 340.
- **Nos textos:** `{pessoa}` marca quem entrou, `{nome}`, `{servidor}` e `{membros}`.
- **Mensagem privada:** opcional, só para quem entra.
- **Com a verificação +18 ligada:** use **Avisar só após verificar**.

O bot não dá boas-vindas a quem caiu na quarentena, não se despede de quem foi punido e fica quieto durante uma invasão.

### Arrumar um servidor antigo: `/servidor analisar`

O bot procura permissões erradas e mostra o que achou. **Nada muda antes de você tocar num botão.**

- **Corrige sem perguntar:** o que é perigoso em @everyone, no servidor e nos canais.
- **Pergunta quando tem dúvida.** Ele marca quem usou o comando, com todas as dúvidas de uma vez, num canal que os membros não veem. São estas:
  - canal com nome de equipe ou de registro que todos veem
  - canal aberto dentro de uma categoria fechada
  - regras, avisos ou boas-vindas em que todos escrevem
  - cargo com poder demais, principalmente o que quase todo mundo tem
  - apps externos liberados para todos
  - canal que parece +18 sem a marca de idade
- **Responder:** escolha a dúvida e a resposta nos menus, depois **Aplicar**. O que você deixar como está não é perguntado de novo. Só quem pediu, ou o dono, responde.
- **Configurar automaticamente:** o bot decide o que você não respondeu. Ele nunca abre canal fechado, nunca dá poder a um cargo e nunca apaga nada. No que ainda tiver dúvida, não mexe e avisa.
- **Voltar:** botão **Voltar ao que era** no resultado, ou `/servidor voltar` depois, onde você escolhe qual mudança desfazer. O que alguém mudou nesse meio-tempo fica como está.

### Quem vê cada canal: `/canal acesso`

Escolha canais ou categorias inteiras e diga:

- **Quem vê:** só os cargos escolhidos, todos, ou todos menos os cargos escolhidos.
- **Quem escreve e fala:** todos que veem, só os cargos escolhidos, ou só administradores.

Canal trancado precisa de `/destrancar` antes. Categoria inclui os canais que estão nela. A tela mostra quem vê agora e avisa se um canal fechado vai ficar aberto. Administradores e os bots que já usavam o canal continuam vendo. Também tem botão de voltar.

### Reduzir os canais: `/servidor enxugar`

Olha cada canal, compara com a versão light do seu estilo e sugere o que tirar. **Nada muda antes de Aplicar.**

- **Em cada canal, você vê:** para que serve, a última vez que uma pessoa escreveu (ou entrou na call), o que para no bot se ele sair e a sugestão.
- **Você escolhe:** **Manter**, **Guardar no arquivo** ou **Apagar**. **Anterior** volta uma pergunta. **Sugestões no resto** responde o que falta.
- **As funções não quebram:** boas-vindas, parabéns e níveis passam para o canal geral, e os registros separados passam para o registro geral. O que precisa de canal próprio, como sugestões, destaques e ranking automático, é desligado, e a tela avisa antes.
- **A sugestão é manter** o que foi usado nos últimos 14 dias, o que outro bot usa, contadores e o que o bot não consegue ler.
- **Voltar:** o que foi para o arquivo volta com `/servidor voltar`, já religado. Apagar pede confirmação escrita e não tem volta.

### Limpar: `/servidor limpar`

Tira um modelo montado antes, ou os canais de um servidor já feito.

- **O que sai:** só o que o bot montou, canais que você escolher, ou o servidor inteiro.
- **Guardar no arquivo** (padrão): as mensagens ficam, só administradores veem, e tudo volta com `/servidor voltar`.
- **Apagar de vez:** as mensagens se perdem para sempre, e nem o backup traz. Pede para escrever uma confirmação. O servidor inteiro, só o dono apaga.
- **Cargos:** ficam, a menos que você mude o botão. Cargo da equipe com gente nunca sai. Cargo apagado não volta com `/servidor voltar`.
- **Nunca saem:** registros, denúncias, verificação, quarentena, canais que o Discord exige e o canal onde você usou o comando.
- Antes de começar, o bot guarda um backup. Se o backup falhar, ele não mexe em nada.

### Servidor completo: `/montar-servidor criar`

Mostra uma prévia e, depois de confirmar, cria tudo e já liga cada parte do bot no canal certo. Dá para rodar num servidor novo ou num que já existe: o que você já configurou não muda, e rodar de novo não repete nada.

| Categoria | Quem vê | O que tem |
|---|---|---|
| Comece aqui | todos (só a equipe escreve) | boas-vindas, regras, avisos, menu de cargos |
| Comunidade | todos | geral, mídias, comandos, aniversários, sugestões, destaques, níveis |
| Voz | todos | Conversa, Música, Ausente e as salas do estilo |
| Equipe | Ajudante, Moderador, Administrador | conversa, alertas e denúncias, avisos, atendimento, reunião |
| Administração | Administrador | administração, comandos |
| Registros | Moderador, Administrador (ninguém escreve) | um canal para cada tipo de registro |

- **Estilos:** Interação, Comunidade, Jogos, Estudos e Criador de conteúdo. Menos o Comunidade, todos ganham uma categoria própria.
- **Versão light:** todo estilo tem uma. Toque em **Versão: completa** na prévia, ou use `/montar-servidor criar versao:light`. Fica só o necessário:

  | Estilo | Canais | Além do básico |
  |---|---|---|
  | Comunidade | 7 | — |
  | Criador de conteúdo | 7 | vídeos e lives no lugar de avisos |
  | Jogos | 9 | procurando time e sala Squad |
  | Estudos | 10 | dúvidas, materiais e sala de foco |
  | Interação | 10 | cargos, chamar gente e sala de jogos |

  O básico: regras, avisos, geral, uma call, conversa da equipe, denúncias e um registro só. São 3 cargos (Administrador, Moderador e Membro), e o Interação ganha 3 tags. As boas-vindas saem no geral. Cargos de nível, aniversários, sugestões, destaques e atendimento ficam para depois.
- **Estilo Interação** (conversa, call e jogos entre adultos):
  - **Canais:** `chamar-gente`, `apresente-se` e `jogos`. Um canal só para todos os jogos: um por jogo ficaria vazio.
  - **Calls:** Só ouvindo, Papo a 4, Jogos 1 (5 pessoas), Jogos 2 (10), Festa (16) e ➕ Criar sala, que abre uma sala para quem entra.
  - **Cargos a mais:** Gerente (canais e punições, sem mexer em cargos nem no servidor), Moderador de Call (só voz e castigo) e Anfitrião (puxa conversa, não pune).
  - **13 tags** para cada um escolher em `cargos`, usadas pelo [`/chamar`](#chamar-gente-chamar).
  - A verificação +18 já vem marcada na prévia. Dá para desmarcar.
- **Cargos:** Administrador, Moderador, Ajudante, Membro (automático), Bots (automático), Avisos, Eventos e Sorteios (cada um escolhe), e 12 de nível.
- **Verificação +18:** desligada na prévia. Ligue no botão **Verificação +18**, e ela é montada no fim, com as regras adaptadas para um servidor adulto. Quem já está no servidor também precisa se verificar.
- **Canal novo** criado ou arrastado para uma dessas categorias recebe as permissões dela. Se um canal da equipe ficar aberto a todos, o bot fecha e avisa.
- **Servidor que já tem canais:** o bot reconhece canais, categorias e cargos pelo nome (mesmo enfeitado, como `🛜┃comandos`), por nomes comuns (`bem-vindos`, `rules`, `logs`) e por quem consegue ver. Um canal que todos veem nunca vira canal da equipe.
  - **Conferir canais e cargos** mostra cada item, o que ele faz e o que o bot achou. Em cada um, você escolhe o seu, manda criar um novo ou diz que não quer.
  - **Organizar os outros** sugere uma categoria para os canais que sobraram. Os que já estão numa categoria sua ficam onde estão. Ao mudar de categoria, as permissões não mudam; só fecham se você mandar um canal aberto para a área da equipe.
  - Suas respostas ficam guardadas para a próxima vez.
- **Canais antigos sem função:** ficam, ou vão para o arquivo com o histórico. Nada é apagado.
- **Desfazer:** `/servidor limpar` tira o que o bot criou. Um backup da estrutura é guardado antes.
- **Se o Discord limitar o bot:** o Discord controla o ritmo de criação de canais e cargos, e diz na hora quanto esperar. Pausas de até 90 segundos o bot espera sozinho. Se a pausa for maior (nos cargos, pode passar de um dia), ele:
  1. cria tudo o que ainda dá, e guarda o que falta;
  2. avisa **Trabalho limitado pelo Discord**, com a hora em que libera, para quem usou o comando e no canal `comandos-admin` (sem ele, no de alertas, no de registros ou no privado de quem começou);
  3. quando libera, avisa no mesmo lugar, com o botão **Continuar a montagem**, e repete uma vez no dia seguinte.

  Qualquer administrador pode seguir com `/montar-servidor continuar`, a menos que `/config` esteja só para o dono. Nada se repete. Se o bot for desligado no meio, funciona igual. `/montar-servidor desistir` esquece o que faltou. Enquanto faltar um cargo da equipe, os canais que dependem dele não são criados, para nenhum nascer aberto.

### Servidor só de casal: `/casal`

Para um servidor de duas pessoas, sem equipe, regras nem registros. `/casal montar` mostra a prévia, pergunta quem são os dois e cria tudo. Os canais ficam visíveis só para vocês.

| Modelo | Para quem | Canais | Cargos de "como estou" |
|---|---|---|---|
| **Longe, mas junto** | Namoro à distância, com horários que não batem | conversa, quando-der, como-estou, contagem, planos-da-viagem, filmes-e-séries, música, 🔊 Call, 🔊 Cinema, 🔊 Dormindo | Livre agora, Ocupado, Dormindo |
| **Player 2** | Casal que joga quase toda noite | papo, prints, hoje-à-noite, pra-zerar, música, 🔊 Jogando juntos, 🔊 Cada um no seu, 🔊 Sessão pipoca | Topo competitivo, Jogo calmo, Só companhia |
| **Nossa Casa** | Casal que mora junto e divide a rotina | conversa, mercado, tarefas, contas, planos, cofrinho, música, 🔊 Sala de casa | Em foco, Na rua |
| **Nosso Cantinho** | Namoro recente: carinho sem cobrança | conversa, combinados, nossas-datas, fotos, cartinhas, potinho, música, 🔊 Só nós, 🔊 Sessão | — |
| **Só o Essencial** | Juntos há anos, sem paciência para canal demais | conversa, não-esquecer, guardados, música, 🔊 Juntos | — |
| **Foco a Dois** | Casal que estuda, trabalha e tem metas | conversa, agenda, cofrinho, como-estou, conquistas, música, 🔊 Estudo calado, 🔊 Pausa e papo, canto de cada um | Em foco, Em silêncio |

- **Cargos:** um para cada, com o nome da pessoa, cor própria e os mesmos poderes. Os de "como estou" cada um liga num botão, e somem sozinhos.
- **Painéis:** listas (mercado, filmes, músicas), nossas datas, como estou, pergunta da semana, potinho de momentos e cofrinho. `/casal painel` publica qualquer um em outro canal.
- **Pergunta da semana:** domingo à noite. Ninguém vê a resposta do outro até os dois responderem.
- **Avisos:** só na véspera de uma data. O bot não compara os dois nem diz que alguém sumiu.
- **Música:** este bot não toca música. Quando um bot de música entra, ele ganha acesso só ao canal **música** e às calls. `/casal musica` confere. Não dê Administrador a ele: assim ele leria tudo.
- **Falta alguém?** Monte com uma pessoa e use `/casal pessoas` quando a outra entrar.
- Quem criou o servidor vê todos os canais, inclusive o canto do outro. Quem hospeda o bot tem acesso ao banco, onde ficam as listas e as respostas.

### Registros

Cada tipo pode ter um canal próprio, em `/config` > **Registros**: entradas e saídas, mensagens apagadas (com cópia das imagens, em spoiler) e editadas, foto e nome de perfil (antes e depois), cargos e apelidos, canais e servidor, voz, convites e moderação feita na mão. Mudança feita no `/config` também fica registrada.

### Quando o bot avisa, onde e quando para

Tudo é automático depois de `/instalar` ou `/montar-servidor`.

| Tipo | Onde aparece | Quando para |
|---|---|---|
| Registros (apagou, editou, entrou, saiu, foto, cargo, canal) | o canal de cada tipo, ou o de registros | um aviso por acontecimento; não repete |
| Alertas (denúncia, conta suspeita, golpe, raid, falha do bot) | canal de alertas | um por caso; o mesmo problema espera de 5 minutos a 1 dia para avisar de novo |
| Anti-nuke | canal de alertas e mensagem privada ao dono | um por surto |
| Boas-vindas, impulso, cargo de nível | o canal escolhido | uma vez por pessoa ou nível |
| Aniversário | canal dos parabéns | uma vez por ano |
| Ranking | canal do ranking automático | toda segunda, todo dia 1º e em 1º de janeiro |
| Lembrete | privado ou canal | uma vez, ou todo dia/semana até apagar |

**Contra enxurrada:** os registros saem juntos a cada 1,5 segundo, até 10 por mensagem. Passando de 300 na fila, o bot só diz quantos ficaram de fora. Troca de foto ou nome: até 5 avisos por pessoa a cada 10 minutos. Cópia de imagens apagadas: até 20 por minuto. Mensagens de bots e dos próprios canais de registro não são registradas.

Para desligar um tipo: `/config` > **Registros**.

### Aniversários: `/aniversario`

Use `/aniversario painel` no canal dos parabéns: ele publica o botão de cadastro e já escolhe esse canal. Para trocar: `/config` > **Aniversários**.

- Cada pessoa usa `/aniversario cadastrar`. O ano não é pedido, e a idade não aparece.
- `/aniversario painel` publica um botão para todos se cadastrarem.
- `/aniversario canais` escolhe o canal dos parabéns e o canal onde a equipe vê quem cadastrou, mudou ou apagou a data. Sem canal de avisos, isso vai para o canal de registros.
- **Trocar a data:** livre nas primeiras 24 horas; depois, só passados 180 dias (muda em `/config`). Quem já recebeu parabéns espera cerca de 11 meses. Administradores podem corrigir a qualquer hora.
- No dia, às 9h por padrão, o bot dá os parabéns com um cartão. Se quiser, dá também um cargo até o dia acabar.
- Cada pessoa corrige a data no primeiro dia. Depois, só um administrador muda, para ninguém fazer aniversário toda semana.

### Perfil com imagem: `/perfil`

`/perfil ver` mostra um cartão com foto, nível, cargos, números e atividade. Em `/perfil editar`, cada pessoa muda o seu.

- **Sempre da pessoa:** frase, cargos em destaque e o que aparece.
- **Visual:** 21 predefinições, 16 cenários desenhados, 12 molduras desenhadas, 4 poses da mascote, cores (com código, como `#5865f2`), formato da foto, efeito e painel. Os desenhos ficam em `nucleo/artes`.
- **Quem decide é o dono:** `/predefinicao regras` trava o visual, deixa escolher só entre predefinições (é o padrão) ou libera tudo. Administradores sempre podem mudar tudo.
- **Criar uma predefinição:** monte o visual no seu perfil e use `/predefinicao salvar`. Com `so_do_servidor`, as que vêm com o bot somem.
- **Insígnias:** `/insignia definir` liga um desenho pronto (27, como coroa, morango e caveira), um emoji ou uma imagem a um cargo. Quem tem o cargo mostra no cartão.
- **Nível:** 1 ponto por mensagem e 1 a cada 2 minutos em call. É só visual; para dar cargos, use `/cargo-atividade`.

### Chamar gente: `/chamar`

Cada pessoa escolhe suas tags: um jogo, call ou chat. Ninguém consegue marcar a tag à mão. Só o bot marca, com tempo de espera, para não virar incômodo.

**Ligar:** o estilo Interação do `/montar-servidor` já deixa pronto. Em outro servidor: `/chamadas criar` para cada tag e `/chamadas painel` no canal. Para tirar os comandos, `/modulos` > **Chamadas**.

- **Escolher as tags:** botão **Minhas tags** ou `/minhas-tags`.
- **Quem chama** toca em **Chamar gente** ou usa `/chamar`. Para call e jogo, precisa estar numa call que todos vejam. A mensagem tem até 100 letras, sem link e sem marcação.
- **Quem recebe** toca em **Tô indo**, **Entrar na call**, **Parar de receber** ou **Denunciar**. A chamada fecha quando lota, quando quem chamou encerra ou depois de 1 hora.
- **Limites:** 30 minutos entre as chamadas de cada pessoa, 20 minutos entre as marcações de cada tag, 5 por dia, e só quem está há 24 horas no servidor. Anfitriões e a equipe esperam 10 minutos e não têm limite por dia.
- **De madrugada** (2h às 9h), a chamada sai sem marcar ninguém. A tag **Madrugada** é a exceção.
- **Abuso:** `/chamadas bloquear` tira o `/chamar` de alguém por alguns dias.

O bot marca melhor com a permissão **Mencionar todos**, que já vem no convite. Sem ela, ele abre a tag só durante o envio e fecha em seguida.

### Salas temporárias: `/sala`

Quem entra na call **➕ Criar sala** ganha uma sala própria, que some quando esvazia. Os estilos Interação e Jogos do `/montar-servidor` já criam essa call. Em outro servidor, use `/sala configurar`.

- **Quem manda** muda nome e limite, tranca, libera e tira pessoas, pelos botões no chat da sala ou por `/sala ajustar`. A equipe também pode.
- **Se quem manda sair,** a sala passa para outra pessoa da call.
- **Acesso:** a sala copia as permissões da call que a criou. Quem não vê uma não vê a outra.
- **Bot de música:** se a sala estiver trancada, libere o bot em **Liberar alguém**. Se ela lotar, o bot só entra se tiver **Mover membros**.
- **Nome:** o Discord só deixa mudar 2 vezes a cada 10 minutos.

### Lembrete e ranking de bump: `/bumps`

Funciona com o `/bump` do DISBOARD, que precisa estar no servidor. O bot percebe o bump confirmado, conta para quem usou e avisa 2 horas depois. Ele não pode dar o bump sozinho: o Discord não deixa um bot usar o comando de outro.

- **`/bumps configurar`:** canal, cargo, pessoas marcadas, horário de silêncio e o botão **Testar o aviso**. Sem canal escolhido, o aviso sai onde foi o último bump.
- **`/bumps ranking`:** 7 dias, 30 dias ou desde o começo, em imagem ou texto.
- **`/bumps avisar-me`:** cada um liga ou desliga o próprio aviso.
- **`/bumps importar`:** soma os bumps antigos de um canal (até 5000 mensagens). Rodar de novo não conta em dobro.
- **Acesso:** o DISBOARD e quem dá bump precisam ver o canal.

### Eventos: `/evento`

A equipe e os anfitriões marcam com `/evento criar`. Cada um toca em **Vou**, **Talvez** ou **Não vou**. Quem marcou **Vou** é avisado 15 minutos antes, na hora e se for cancelado.

### Sorteios: `/sorteio`

A equipe cria com `/sorteio criar`: prêmio, prazo, número de ganhadores e, se quiser, um cargo obrigatório. No fim, o bot confere se quem saiu ainda está no servidor e pode ganhar. `/sorteio refazer` tira outra pessoa, sem repetir.

### Radar de ataques: `/ataques`

Reconhece 25 ataques, diz com qual aquilo se parece e por quê. `/ataques ver` mostra a lista, com como cada um funciona, os sinais procurados e o que fazer.

- **Soma sinais.** Um fraco sozinho não basta. Na suspeita, avisa. No provável, age, se a equipe deixou. Quem alerta os outros sobre um golpe não é punido pelo radar.
- **Já começa agindo em:** falsa verificação (ClickFix), QR Code falso, falso Nitro, arquivo com vírus, token ou webhook publicado e webhook com golpe. O resto só avisa. Administradores mudam cada um em `/ataques ver`.
- **Conta da equipe invadida:** junta o que a conta fez em 15 minutos (trouxe bot, criou webhook, baixou a segurança, postou golpe). Só o dono pode deixar o bot agir sozinho, e só ele devolve os cargos.
- **Liga os pontos:** dois ataques diferentes juntos viram **Ataque coordenado**. Três contas com golpe em 1 hora viram **Onda de contas invadidas**.
- **Aprende com a equipe:** **Falso alarme** desfaz a punição e ignora aquele texto. **Apagar e silenciar** ou **Banir** faz reconhecer o mesmo golpe em outra conta.
- **Regras suas:** `/ataques regra-criar` define trechos e o que fazer: avisar, apagar, silenciar, quarentena, expulsar ou banir. A equipe não é afetada. Teste antes com `/ataques testar`.
- **Limites:** são regras, não inteligência artificial. Não lê texto dentro de imagem, não abre arquivo e não vê mensagem privada entre membros. Os canais e cargos isentos do anti-spam também valem aqui, menos para token e webhook publicados.

### Comunidade

- **`/anuncio criar`:** mostra a prévia antes de publicar. Com `quando`, agenda: `2h`, `às 18h`, `amanhã 9h`, `25/12 18:00`. Sem o "às", `9h` quer dizer daqui a 9 horas.
- **`/sugestao`:** escolha o canal em `/config` > **Comunidade**. Os membros votam, e a equipe responde pelo botão.
- **`/destaques configurar`:** mensagens com muitas reações vão para um mural. Canais privados ficam de fora.
- **`/lembrete criar`:** avisa no privado ou no canal, uma vez, todo dia ou toda semana.
- **`/resposta-automatica`** responde sozinha a palavras (`editar` muda uma sem apagar), e **`/fixar-aviso`** mantém um aviso no fim do canal.
- **`/aviso-impulso`** agradece quem impulsiona o servidor.

### Automações: quando algo acontecer, o bot faz

`/automacao criar` abre um painel com menus. Você escolhe **quando** (entrar, sair, mensagem, reação, ganhar ou perder cargo, entrar ou sair de call, um horário), **onde** ou **para quem**, e até 5 coisas que o bot **faz**: mandar mensagem em um canal ou no privado, responder, reagir, abrir tópico, apagar a mensagem, dar ou tirar cargo, avisar a equipe. A opção `pronta` começa de um exemplo.

- Ela só funciona depois do botão **Ligar**. `/automacao lista` mostra quantas vezes cada uma rodou e o que está errado.
- Nos textos, `{pessoa}` marca, `{nome}` só escreve o nome, e também há `{servidor}` e `{canal}`. Nenhuma automação marca @everyone.
- Só dá cargos sem poder: os que mexem no servidor, têm permissão de moderação ou são da verificação são recusados.
- Não roda para bots, para quem está em quarentena nem durante o modo pânico. Mensagem da equipe nunca é apagada.
- Um cargo que uma automação deu ou tirou não dispara outra, para duas regras não brigarem para sempre.
- Com a mesma pessoa, ela espera 1 minuto para repetir. Muda no botão **Nome e espera**.
- Limites: 30 automações por servidor, 30 execuções por minuto em cada uma e 10 mensagens privadas por minuto. O que passar disso é pulado.
- Mudar o começo de uma automação ligada a pausa. Rascunho parado some em 1 dia.

### Formulários com respostas para a equipe

Serve para inscrição na equipe, parceria, sugestão de evento. `/formulario criar` abre o painel: adicione até 5 perguntas (limite do Discord), escolha o canal **da equipe** que recebe as respostas e publique o botão.

- Cada resposta chega com **Aprovar** e **Recusar**. A pessoa é avisada no privado, com o motivo se houver.
- Se escolher um cargo para quem for aprovado, só aprova quem poderia dar esse cargo com `/cargo dar`. Ninguém aprova a própria resposta, a não ser o dono.
- Uma resposta por vez. Depois de uma recusa, a pessoa espera 7 dias (muda em `/config` > **Formulários**).
- O canal das respostas não pode ser visível a todos os membros. Perguntas sobre senha, token, cartão e CPF são recusadas.
- O bot apaga as respostas decididas do banco depois de 180 dias. As mensagens no canal da equipe ficam até alguém apagar.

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

Vem ligado, mas só dá cargos depois que você cria uma regra. Para desligar: `/modulos` > **Cargos por atividade**. Aí o bot para de dar e tirar cargos, e as regras ficam guardadas.

**Jeito rápido:** `/cargo-atividade pronto` cria 6 cargos por mensagens e 6 por tempo em call, com cor e insígnia no `/perfil`. São três estilos: Plantão, Fofura e Catacumba.

| Nível | Mensagens | Tempo em call |
|---|---|---|
| 1 | 100 | 5h |
| 2 | 500 | 25h |
| 3 | 2.000 | 75h |
| 4 | 5.000 | 200h |
| 5 | 15.000 | 500h |
| 6 | 50.000 | 1.000h |

**Para escolher os nomes e os números**, escreva o número e o cargo, separados por vírgula:

```
/cargo-atividade niveis niveis:10h Novato, 50h Viciado, 200h Lenda da Call
```

- Cargo que não existe é criado, sem nenhuma permissão. Para usar um que já existe, escreva o nome igual ou mencione.
- `contar` troca horas em call por **mensagens** ou **dias no servidor**.
- `dias` conta só os últimos dias. Assim, quem para de participar cai de nível.
- `acumular` deixa a pessoa com os cargos anteriores também. Sem ele, fica só o maior.

`/cargo-atividade criar` faz regras avulsas: mensagens **e/ou** horas, só os primeiros do ranking (`top`), cargo `permanente` ou, com `inativos`, um cargo para quem **não** participou. O bot confere a cada 15 minutos e só tira o cargo de quem recebeu dele.

### Imagem ou texto

Estas respostas saem em imagem: `/ranking`, `/stats`, `/info`, `/aniversario lista`, `/cargo-atividade lista`, `/equipe resumo` e `/insignia lista`, além dos avisos de nível novo e de impulso. O texto continua disponível:

- **Para você:** toque em **Ver em texto** na resposta. O bot lembra da escolha nos próximos comandos, até você trocar de novo.
- **Para o servidor inteiro:** `/config` > **Geral** > **Respostas em imagem**.

Moderação, registros e configuração ficam em texto de propósito: ali a equipe precisa copiar IDs, tocar em menções e abrir links.

### Ranking em imagem

`/ranking` mostra um pódio com a foto das pessoas, em mensagens, tempo em call e convites. O painel e as publicações automáticas também. Em `/config` > **Estatísticas**, dá para trocar o **Fundo do ranking** (os mesmos cenários do perfil) ou desligar **Ranking em imagem** e voltar ao texto. Se a imagem falhar, o texto aparece no lugar.

### Ranking automático

No `/config` > **Estatísticas**, escolha o **Canal do ranking automático**. Ele publica o ranking da semana toda segunda, o do mês no dia 1º e o do ano em 1º de janeiro. O diário vem desligado.

`/estatisticas painel` publica uma mensagem que se atualiza sozinha a cada 10 minutos.

### Contadores no nome do canal: `/contador`

`/contador criar texto:Membros: {membros}` cria um canal de voz trancado que mostra o número. Dá para juntar vários no mesmo nome, e `/contador lista` mostra tudo que existe: membros, pessoas em call, mensagens de hoje, top da semana, meta, data e outros. Atualiza a cada 10 minutos, o limite do Discord.

### Quem está parado

`/estatisticas inativos dias:30` lista quem não escreveu nem entrou em call. Nos primeiros dias depois de instalar, a lista sai grande demais, porque o bot ainda não viu ninguém.

### Privacidade e limpeza

Qualquer pessoa pode usar `/privacidade` para sair das estatísticas, **baixar** uma cópia do que o bot guarda sobre ela ou **apagar** tudo de uma vez. Vale para este servidor e funciona mesmo com as estatísticas desligadas.

- **Some:** números, aniversário, respostas e cargos da triagem, cartão de perfil, lembretes, votos, nome no ranking de bump, presença em eventos e sorteios passados, respostas de formulários e conversas encerradas com a equipe. As sugestões ficam, sem o nome.
- **Fica:** punições, notas, denúncias, quarentena, registros de segurança e a conversa ainda aberta com a equipe. As mensagens no Discord e a cópia do `/arquivo`, que é do dono, também não saem por ali.
- **Cópias do banco:** se você guarda cópias da pasta `dados`, elas ainda têm o que foi apagado depois.

O dono apaga todos os números com `/estatisticas zerar`, e `/estatisticas exportar` baixa uma planilha.

### Limpeza automática dos arquivos

Uma vez por dia, o bot apaga da máquina dele o que ninguém usa mais, e conta nos registros o que apagou:

- **Exportações** (`/arquivo exportar`): 7 dias depois. Se o ZIP não coube na DM do dono, fica pelo menos 30 dias, porque é a única cópia. A mensagem da exportação diz o prazo.
- **Fundos de perfil** de quem saiu do servidor: 30 dias depois. Se a pessoa voltar antes, nada some.
- **Arquivos de um servidor que tirou o bot:** 30 dias depois.
- **Sobras** de exportações e gravações interrompidas.
- **Banco de dados:** quando sobra bastante espaço vazio, o arquivo é refeito menor.

Mensagens do Discord e backups não são tocados. Prazos e o botão de desligar: `/config` > **Limpeza**.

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
| `/privacidade` | Mostra o que o bot guarda sobre você e deixa baixar ou apagar | — | todos |
| `/modulos` | Liga, desliga e esconde partes do bot | — | administradores |

### Verificação +18

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/verificacao configurar` | Administradores: prepara a verificação +18 | `prazo` (opcional), `acao` (opcional), `acesso_limitado` (opcional) | administradores |
| `/verificacao status` | Mostra a situação e quem foi aprovado à mão | — | staff |
| `/verificacao aprovar` | Administradores: aprova alguém que não consegue entrar na call | `pessoa`, `motivo` | administradores |
| `/verificacao bots` | Administradores: confere e libera os outros bots, como os de música | — | administradores |
| `/verificacao reverificar` | Tira a verificação de alguém, que terá de refazê-la | `membro` | staff |
| `/verificacao canal-livre` | Administradores: libera ou fecha um canal para quem tem Acesso limitado | `canal`, `liberar` | administradores |
| `/verificacao remover` | Administradores: apaga a verificação e restaura as permissões | `manter_cargos` (opcional) | administradores |
| `/recepcao ligar` | Toca um áudio pronto na call de verificação | `audio` (opcional), `triagem` (opcional) | administradores |
| `/recepcao audio` | Envia o áudio do servidor | `arquivo`, `triagem_aos` (opcional), `triagem` (opcional) | administradores |
| `/recepcao ver` | Mostra a situação e o áudio em uso | | administradores |
| `/recepcao desligar` | Para de tocar o áudio | | administradores |
| `/recepcao ficha` | Mostra as respostas de alguém | `pessoa` | administradores |
| `/recepcao liberar` | Deixa refazer a triagem quem errou a idade | `pessoa` | administradores |
| `/triagem` | Responde ou muda a sua triagem | | todos |
| `/painel-simples` | Mensagem com dois botões de cargo (autodeclaração) | `cargo_x`, `cargo_y`, `texto` (opcional) | administradores |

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
| `/punir silenciar` | Impede de falar. Sem duração, vale até alguém perdoar | `usuario`, `motivo`, `duracao` (opcional) | staff |
| `/punir expulsar` | Expulsa; a pessoa pode voltar | `usuario`, `motivo`, `convite` (opcional) | staff |
| `/punir banir` | Bane, mesmo quem já saiu | `usuario`, `motivo`, `duracao` (opcional), `apagar` (opcional) | staff |
| `/punir softban` | Expulsa e apaga as mensagens das últimas 24 h | `usuario`, `motivo`, `convite` (opcional) | staff |
| `/punir quarentena` | Esconde todos os canais até a equipe decidir | `usuario`, `motivo` | staff |
| `/punir menor-de-idade` | Bane com prazo e explica com respeito que o servidor é +18 | `usuario` | staff |
| `/perdoar banimento` | Desbane pelo ID | `id`, `motivo` | staff |
| `/perdoar silenciamento` | Deixa a pessoa falar de novo | `usuario`, `motivo` | staff |
| `/perdoar quarentena` | Tira da quarentena e devolve os cargos | `usuario`, `motivo` | staff |
| `/historico` | Casos e notas de uma pessoa | `usuario` | staff |
| `/caso ver` | Mostra um caso | `numero` | staff |
| `/caso editar` | Corrige o motivo | `numero`, `motivo` | staff |
| `/caso anular` | Anula um caso, que deixa de contar | `numero`, `motivo` | staff |
| `/nota adicionar` | Guarda uma nota | `usuario`, `texto` | staff |
| `/nota listar` | Mostra as notas | `usuario` | staff |
| `/nota apagar` | Apaga uma nota | `numero` | staff |
| `/limpar canal` | Apaga as últimas mensagens de um canal ou de vários, com filtros | `quantidade`, `usuario` (opcional), `texto` (opcional), `so_bots` (opcional), `so_anexos` (opcional), `so_links` (opcional), `periodo` (opcional), `incluir_fixadas` (opcional), `canal` (opcional), `canal2` a `canal5` (opcional) | staff |
| `/limpar usuario` | Apaga as últimas mensagens de uma pessoa, em todos os canais ou só em alguns | `usuario`, `quantidade` (opcional), `periodo` (opcional), `canal` (opcional), `canal2` a `canal5` (opcional) | staff |
| `/limpar painel` | Escolha até 25 canais, pessoas e filtros, e veja quantas são antes de apagar | — | staff |
| `/trancar canal` | Deixa um canal só para leitura | `motivo`, `canal` (opcional), `duracao` (opcional) | staff |
| `/trancar categoria` | Deixa uma categoria inteira só para leitura | `categoria`, `motivo`, `duracao` (opcional) | staff |
| `/trancar servidor` | Deixa o servidor inteiro só para leitura | `motivo`, `duracao` (opcional) | staff |
| `/trancar lista` | Mostra os canais trancados, por quem e até quando | — | staff |
| `/destrancar canal` | Reabre um canal, com as permissões de antes | `motivo` (opcional), `canal` (opcional) | staff |
| `/destrancar categoria` | Reabre os canais de uma categoria | `categoria`, `motivo` (opcional) | staff |
| `/destrancar servidor` | Reabre o servidor inteiro | `motivo` (opcional) | staff |
| `/cargo dar` | Dá um cargo | `usuario`, `cargo`, `duracao` (opcional), `motivo` (opcional) | staff |
| `/cargo tirar` | Tira um cargo | `usuario`, `cargo`, `motivo` (opcional) | staff |
| `/cargo varios` | Dá ou tira um cargo de várias pessoas, com prévia | `cargo`, `acao`, `com_cargo` (opcional), `todos` (opcional) | staff |
| `/cargo temporarios` | Mostra os cargos com prazo | — | staff |
| `/lento` | Liga, muda ou desliga o modo lento de um canal | `tempo`, `canal` (opcional) | staff |
| `/voz mover` | Leva uma pessoa para outra sala | `usuario`, `para`, `motivo` (opcional) | staff |
| `/voz mover-todos` | Leva todos de uma sala para outra | `de`, `para`, `motivo` (opcional) | staff |
| `/voz desconectar` | Tira uma pessoa da call | `usuario`, `motivo` (opcional) | staff |
| `/voz mutar` | Fecha o microfone de uma pessoa | `usuario`, `motivo` (opcional) | staff |
| `/voz desmutar` | Libera o microfone de uma pessoa | `usuario`, `motivo` (opcional) | staff |
| `/apelido mudar` | Dá um apelido | `usuario`, `apelido` | staff |
| `/apelido limpar` | Volta ao nome normal | `usuario` | staff |
| `/apelido corrigir` | Troca letras enfeitadas por letras comuns | `usuario` | staff |
| `/apelido corrigir-todos` | Acha os nomes difíceis de ler e corrige, com confirmação | — | staff |
| `/banidos` | Lista os banidos, com busca e botão para desbanir | `buscar` (opcional) | staff |
| `/punidos` | Quem está silenciado, em quarentena ou banido com prazo agora | — | staff |
| `/equipe resumo` | Ações por moderador em um período | `periodo` (opcional), `moderador` (opcional) | staff |
| Botão direito > Apps > **Punir** | Avisa, silencia, expulsa, bane ou isola a pessoa | motivo e duração | staff |
| Botão direito > Apps > **Ver histórico** | Casos e notas da pessoa | — | staff |
| Botão direito > Apps > **Apagar daqui para baixo** | Apaga a mensagem e tudo que veio depois, com confirmação | — | staff |
| Botão direito > Apps > **Denunciar mensagem** | Manda uma denúncia para a staff | motivo | todos |
| Botão direito > Apps > **Denunciar usuário** | Manda uma denúncia para a staff | motivo | todos |

### Comunidade

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/anuncio criar` | Escreve, mostra a prévia e publica | `canal` (opcional), `quando` (opcional), `cor` (opcional), `imagem` (opcional), `marcar` (opcional), `link` (opcional), `botao` (opcional) | administradores |
| `/anuncio editar` | Muda o texto de um anúncio | `numero`, `cor` (opcional) | administradores |
| `/anuncio lista` | Mostra os publicados e os agendados | — | administradores |
| `/anuncio cancelar` | Desiste de um anúncio agendado | `numero` | administradores |
| `/sugestao enviar` | Manda uma ideia para votação | — | todos |
| `/sugestao lista` | Mostra as mais votadas | `ver` (opcional) | todos |
| `/sugestao painel` | Administradores: publica aqui um botão para mandar sugestões | — | administradores |
| `/destaques configurar` | Liga o mural ou muda as regras | `canal`, `quantidade` (opcional), `emoji` (opcional) | administradores |
| `/destaques desligar` | Para de publicar | — | administradores |
| `/lembrete criar` | Marca um lembrete | `quando`, `texto`, `repetir` (opcional), `neste_canal` (opcional) | todos |
| `/lembrete lista` | Mostra os seus | — | todos |
| `/lembrete apagar` | Apaga um lembrete seu | `numero` | todos |
| `/aviso-impulso` | Agradece quem impulsiona o servidor | `canal` (opcional), `texto` (opcional), `desligar` (opcional) | administradores |
| `/resposta-automatica criar` | Cria uma resposta | `quando`, `responder`, `modo` (opcional), `canal` (opcional) | administradores |
| `/resposta-automatica editar` | Muda uma resposta. O que ficar vazio não muda | `numero`, `quando` (opcional), `responder` (opcional), `modo` (opcional), `canal` (opcional), `todos_os_canais` (opcional) | administradores |
| `/resposta-automatica lista` | Mostra as respostas | — | administradores |
| `/resposta-automatica apagar` | Apaga uma resposta | `numero` | administradores |
| `/automacao criar` | Abre o painel para montar uma automação | `pronta` (opcional), `nome` (opcional) | administradores |
| `/automacao lista` | Mostra as automações e se estão funcionando | — | administradores |
| `/automacao editar` | Muda, pausa, liga ou apaga uma automação | `numero` | administradores |
| `/formulario criar` | Cria um formulário e abre o painel dele | `nome` | administradores |
| `/formulario editar` | Muda, publica, fecha ou apaga um formulário | `numero` | administradores |
| `/formulario lista` | Mostra os formulários | — | administradores |
| `/formulario respostas` | Mostra quem respondeu | `numero`, `situacao` (opcional), `pessoa` (opcional) | administradores |
| `/fixar-aviso criar` | Cria ou troca o aviso | `texto`, `titulo` (opcional), `canal` (opcional) | administradores |
| `/fixar-aviso remover` | Tira o aviso | `canal` (opcional) | administradores |
| `/fixar-aviso lista` | Mostra os avisos fixos | — | administradores |

### Chamadas

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/chamar` | Chama gente para jogar, conversar ou entrar na call em que você está | `tag`, `mensagem` (opcional), `vagas` (opcional) | todos |
| `/minhas-tags` | Escolhe para o que você quer ser chamado | — | todos |
| `/chamadas ver` | Mostra as tags e os limites | — | equipe |
| `/chamadas criar` | Administradores: cria uma tag nova, como a de um jogo | `nome`, `tipo`, `vagas` (opcional) | administradores |
| `/chamadas adicionar` | Administradores: usa um cargo que já existe como tag | `cargo`, `tipo`, `vagas` (opcional) | administradores |
| `/chamadas remover` | Administradores: deixa de usar um cargo como tag | `cargo` | administradores |
| `/chamadas painel` | Administradores: publica os botões Chamar gente e Minhas tags | `canal` (opcional) | administradores |
| `/chamadas bloquear` | Tira o `/chamar` de quem abusa | `pessoa`, `dias` | equipe |

### Salas temporárias

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/sala ajustar` | Muda nome, limite e quem entra na sua sala | — | todos |
| `/sala configurar` | Administradores: escolhe ou cria a call que abre salas | `canal` (opcional), `categoria` (opcional), `limite` (opcional) | administradores |
| `/sala desligar` | Administradores: para de criar salas | — | administradores |

### Eventos e sorteios

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/evento criar` | Equipe e anfitriões: marca um evento | `titulo`, `quando`, `descricao` (opcional), `local` (opcional), `vagas` (opcional), `duracao` (opcional), `canal` (opcional), `avisar` (opcional) | staff |
| `/evento lista` | Mostra os próximos eventos | — | todos |
| `/evento cancelar` | Equipe e anfitriões: cancela e avisa quem ia | `numero` | staff |
| `/sorteio criar` | Publica um sorteio com botão | `premio`, `duracao`, `ganhadores` (opcional), `cargo` (opcional), `canal` (opcional), `avisar` (opcional) | staff |
| `/sorteio lista` | Mostra os sorteios | — | staff |
| `/sorteio sortear-ja` | Sorteia agora, sem esperar o prazo | `numero` | staff |
| `/sorteio refazer` | Sorteia mais uma pessoa, ou troca quem não apareceu | `numero`, `no_lugar_de` (opcional) | staff |
| `/sorteio cancelar` | Cancela um sorteio aberto | `numero` | staff |
| `/bumps ranking` | Mostra quem mais deu bump | `periodo` (opcional) | todos |
| `/bumps proximo` | Diz quando dá para dar bump de novo | — | todos |
| `/bumps avisar-me` | Liga ou desliga o aviso para você na hora do bump | — | todos |
| `/bumps configurar` | Administradores: canal, cargo e pessoas marcadas no lembrete | — | administradores |
| `/bumps importar` | Administradores: conta os bumps antigos de um canal | `canal` | administradores |

### Perfil e informações

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/perfil ver` | Mostra o cartão | `pessoa` (opcional) | todos |
| `/perfil editar` | Muda cenário, cores, moldura, mascote, efeitos, frase e o que aparece | — | todos |
| `/perfil fundo` | Usa uma imagem sua no fundo | `imagem` | todos |
| `/perfil limpar` | Equipe: tira a frase e a imagem do perfil de alguém | `pessoa` | staff |
| `/predefinicao salvar` | Transforma o visual do seu perfil em predefinição | `nome` | administradores |
| `/predefinicao regras` | Trava ou libera a personalização, e escolhe o visual padrão | `membros` (opcional), `padrao` (opcional), `imagem_propria` (opcional), `so_do_servidor` (opcional) | administradores |
| `/predefinicao lista` | Mostra as predefinições e as regras | — | administradores |
| `/predefinicao apagar` | Apaga uma predefinição do servidor | `nome` | administradores |
| `/insignia definir` | Cria ou muda a insígnia de um cargo | `cargo`, `arte` (opcional), `emoji` (opcional), `imagem` (opcional), `nome` (opcional), `mostrar` (opcional) | administradores |
| `/insignia remover` | Tira a insígnia de um cargo | `cargo` | administradores |
| `/insignia lista` | Mostra as insígnias | — | administradores |
| `/avatar` | Mostra a foto de alguém em tamanho grande | `pessoa` (opcional) | todos |
| `/info pessoa` | Conta, entrada, cargos e poderes | `pessoa` (opcional) | todos |
| `/info servidor` | Membros, canais, dono e impulsos | — | todos |
| `/info cargo` | Cor, pessoas e poderes de um cargo | `cargo` | todos |
| `/ping` | Mostra se o bot está rápido | — | todos |
| Botão direito > Apps > **Ver perfil** | Mostra o cartão da pessoa, só para você | — | todos |

### Registros

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/auditoria` | Quem fez o quê no servidor, além dos 45 dias do Discord | `moderador` (opcional), `alvo` (opcional), `alvo_id` (opcional), `tipo` (opcional), `periodo` (opcional) | staff |

### Atendimento por DM

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/atendimento abrir` | Inicia uma conversa com alguém | `usuario`, `mensagem` (opcional) | staff |
| `/falar-com-equipe` | Manda uma mensagem que só a equipe lê | — | todos |
| `/atendimento fechar` | Fecha uma conversa | `usuario` (opcional) | staff |
| `/atendimento bloquear` | Impede alguém de mandar mensagens à equipe | `usuario`, `motivo` (opcional), `duracao` (opcional) | staff |
| `/atendimento desbloquear` | Libera alguém bloqueado | `usuario` | staff |
| `/atendimento lista` | Conversas abertas e pessoas bloqueadas | — | staff |
| `/atendimento painel` | Administradores: publica aqui o botão Falar com a equipe | — | administradores |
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
| `/montar-servidor criar` | Cria o servidor: canais, cargos, registros e tudo do bot já ligado | `versao` (opcional) | administradores |
| `/montar-servidor continuar` | Termina uma montagem que o Discord limitou no meio | — | administradores |
| `/montar-servidor desistir` | Esquece o que faltou montar | — | administradores |
| `/casal montar` | Mostra os modelos e monta o servidor do casal | `modelo` (opcional) | administradores |
| `/casal pessoas` | Diz quem são os dois e dá o cargo de cada um | `uma`, `outra` | administradores |
| `/casal musica` | Confere e libera os bots de música nas calls de vocês | — | administradores |
| `/casal painel` | Publica um painel neste canal | `qual` | administradores |
| `/emoji enviar` | Dono: cria emojis a partir de ZIPs ou imagens, com os nomes limpos | `arquivo`, `arquivo2` (opcional), `arquivo3` (opcional), `arquivo4` (opcional), `arquivo5` (opcional) | dono |
| `/emoji apagar` | Dono: escolhe vários emojis e apaga de uma vez | `filtro` (opcional) | dono |
| `/emoji trocar` | Dono: põe outra imagem no lugar, com o mesmo nome | `emoji`, `imagem` | dono |
| `/emoji renomear` | Dono: muda o nome de um emoji | `emoji`, `nome` | dono |
| `/emoji lista` | Dono: mostra os emojis e quantas vagas sobram | — | dono |
| `/emoji baixar` | Dono: junta todos os emojis num ZIP | — | dono |
| `/meu-modelo exemplo` | Baixa um ZIP de exemplo, com as instruções | — | administradores |
| `/meu-modelo enviar` | Guarda o seu modelo e mostra a prévia | `arquivo` | administradores |
| `/meu-modelo usar` | Abre um modelo guardado para criar aqui ou apagar | — | administradores |
| `/modelos` | Cria só canais básicos por tema. Para tudo já ligado, use /montar-servidor | — | administradores |
| `/canal acesso` | Escolhe quais cargos veem e escrevem num canal ou categoria | `canal` (opcional) | administradores |
| `/canal arquivar` | Guarda canais numa categoria que só administradores veem | `canal` (opcional), `motivo` (opcional) | administradores |
| `/canal desarquivar` | Devolve canais ao lugar e às permissões de antes | `canal` (opcional) | administradores |
| `/canal arquivados` | Lista os canais arquivados | — | administradores |
| `/servidor analisar` | Acha permissões erradas, corrige e pergunta o que tiver dúvida | — | administradores |
| `/servidor voltar` | Desfaz uma correção, mudança de acesso ou limpeza. Você escolhe qual | — | administradores |
| `/servidor enxugar` | Mostra o que dá para tirar e pergunta canal por canal, sem quebrar o bot | — | administradores |
| `/servidor limpar` | Tira um modelo montado antes, ou os canais de um servidor já feito | — | administradores |
| `/servidor manutencao` | Esconde os canais e mostra só um aviso | `mensagem` (opcional), `conversa` (opcional), `duracao` (opcional) | administradores |
| `/servidor arquivar` | Encerra o servidor: esconde tudo e deixa um aviso | `mensagem` (opcional), `conversa` (opcional) | administradores |
| `/servidor reabrir` | Devolve os canais como estavam | — | administradores |
| `/servidor status` | Mostra se o servidor está fechado | — | administradores |
| `/copiar-cargos` | Dá a uma pessoa os mesmos cargos de outra | `de`, `para`, `deixar_igual` (opcional), `canais` (opcional) | administradores |
| `/menu-cargos criar` | Publica um menu neste canal | `titulo`, `texto` (opcional), `um_so` (opcional) | administradores |
| `/menu-cargos editar` | Muda os cargos, o título ou o texto | `numero`, `titulo` (opcional), `texto` (opcional), `um_so` (opcional) | administradores |
| `/menu-cargos lista` | Mostra os menus | — | administradores |
| `/menu-cargos apagar` | Apaga um menu | `numero` | administradores |
| `/cargo-automatico adicionar` | Passa a dar um cargo a quem entrar | `cargo`, `para` (opcional) | administradores |
| `/cargo-automatico remover` | Para de dar um cargo | `cargo` | administradores |
| `/cargo-automatico lista` | Mostra os cargos automáticos | — | administradores |

### Aparência e tags

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/decorar` | Põe ou tira emojis, símbolos e letras diferentes dos nomes de canais, categorias e cargos | — | administradores |
| `/tag` | Encurta um nome para caber na tag do servidor, com letras que valem por duas | `texto`, `limite` (opcional) | todos |

### Estatísticas

| Comando | O que faz | Opções | Quem usa |
|---|---|---|---|
| `/ranking` | Quem mais escreve e fica em call, e os canais mais usados | `tipo` (opcional), `periodo` (opcional) | todos |
| `/stats membro` | Mensagens, tempo em call e posição de alguém | `pessoa` (opcional), `periodo` (opcional) | todos |
| `/stats canal` | Movimento de um canal e quem mais usa | `canal` (opcional), `periodo` (opcional) | todos |
| `/stats servidor` | Movimento do servidor, horários e membros | `ver` (opcional), `periodo` (opcional) | todos |
| `/contador criar` | Cria um canal contador | `texto`, `cargo` (opcional), `meta` (opcional) | administradores |
| `/contador lista` | Mostra os contadores e tudo que dá para escrever neles | — | administradores |
| `/contador remover` | Apaga um contador e o canal dele | `canal` | administradores |
| `/cargo-atividade criar` | Cria uma regra | `cargo`, `mensagens` (opcional), `horas` (opcional), `dias` (opcional), `juntar` (opcional), `top` (opcional), `top-de` (opcional), `inativos` (opcional), `permanente` (opcional) | administradores |
| `/cargo-atividade niveis` | Vários cargos em sequência, como 10h Novato, 50h Viciado | `niveis`, `contar` (opcional), `dias` (opcional), `acumular` (opcional) | administradores |
| `/cargo-atividade pronto` | Cria cargos de nível prontos, com cor e insígnia | `estilo`, `contar` (opcional), `acumular` (opcional) | administradores |
| `/cargo-atividade lista` | Mostra as regras | — | administradores |
| `/cargo-atividade remover` | Apaga uma regra | `numero`, `tirar-cargo` (opcional), `grupo` (opcional) | administradores |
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
| `/aniversario canais` | Administradores: canal dos parabéns e canal de avisos da equipe | `parabens` (opcional), `avisos` (opcional) | todos |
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
| `/ataques ver` | Lista os ataques, como funcionam e o que o bot faz em cada um | — | staff |
| `/ataques testar` | Diz com qual ataque um texto se parece | `texto` | staff |
| `/ataques historico` | Mostra os últimos ataques e suspeitas | `pessoa` (opcional) | staff |
| `/ataques regra-criar` | Administradores: define algo prejudicial e o que fazer com quem postar | `nome`, `trechos`, `acao`, `minimo` (opcional) | administradores |
| `/ataques regra-lista` | Administradores: mostra e apaga as regras da equipe | — | administradores |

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

### Comunidade

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Canal de sugestões | vazio | — |
| Abrir tópico em cada sugestão | desligado | — |
| Esconder quem sugeriu | desligado | O nome não aparece na mensagem. Vale para as próximas. |
| Avisar quem sugeriu | ligado | Mensagem privada quando a equipe responde. |
| Mural de destaques | vazio | Mensagens com muitas reações aparecem aqui. |
| Reações para ir ao mural | 3 | — |

### Chamadas

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Canal das chamadas | vazio | Onde o bot publica e marca. |
| Espera de cada pessoa | 30 min | 1 a 1440 |
| Espera de cada tag | 20 min | Vale para todos, somando as chamadas de todo mundo. |
| Chamadas por dia, por pessoa | 5 | 1 a 50 |
| Cargos de anfitrião | vazio | Esperam menos e não têm limite por dia. |
| Espera do anfitrião e da equipe | 10 min | 0 a 1440 |
| Tempo de casa para chamar | 24 h | 0 a 720 |
| Silêncio a partir de | 2h | Nesse horário a chamada sai sem marcar. Horas iguais desligam. |
| Silêncio até | 9h | — |

### Salas temporárias

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Call que cria salas | vazio | Quem entra nela ganha uma sala própria. |
| Limite de pessoas ao criar | 0 | 0 é sem limite. Quem manda na sala pode mudar. |
| Salas abertas ao mesmo tempo | 20 | 1 a 50 |

### Eventos

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Canal dos eventos | vazio | Vazio publica no canal em que o comando foi usado. |
| Cargo avisado | vazio | Marcado quando alguém escolhe "avisar". |

### Sorteios

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Cargo avisado | vazio | Marcado quando alguém escolhe "avisar". |

### Avisos automáticos

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Canal que agradece impulsos | vazio | — |
| Texto do impulso | 💜 {pessoa} impulsionou o servidor! Muito obrigado. | Use {pessoa} e {servidor}. |

### Perfil

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| O que os membros mudam no perfil | Só predefinições: cada um escolhe uma | Travado: todos usam o visual do servidor / Só predefinições: cada um escolhe uma / Liberado: cada um muda tudo. Frase, cargos e o que aparece são sempre da pessoa. |
| Imagem própria no fundo | desligado | Só com tudo liberado. A equipe tira com /perfil limpar. |
| Só predefinições deste servidor | desligado | Esconde as que vêm com o bot. |

### Cargos

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Cargos ao entrar | vazio | Quem entra recebe. Cargos com poder de moderação são ignorados. |
| Cargos de bots ao entrar | vazio | — |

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

### Formulários

| Opção | Padrão | Escolhas e dicas |
|---|---|---|
| Dias para responder de novo | 7 | Depois de uma recusa. Entre 0 e 365. |
| Dias guardando as respostas | 180 | Só as já decididas. As mensagens no canal da equipe ficam. Entre 7 e 3650. |

## 19. Painel de controle

Uma página no navegador só para quem hospeda o bot. Roda dentro do próprio programa, sem instalar nada, e vem desligada.

| Parte | O que dá para fazer |
| --- | --- |
| Início | O que precisa de atenção, com o botão que resolve. CPU, memória, disco, versão e reiniciar |
| Servidores | Ver, testar, travar, destravar e remover. Em **Convites**, links por uso, prontos para copiar. Em **Anúncios**, avisar todos ou alguns |
| Cópias | Copiar o banco, baixar, voltar para uma cópia, apagar. Cópia diária. Backup de cada servidor |
| Problemas | **Testar** tudo, **Registros** (com os de antes de reiniciar), **Quedas** e **Lentidão** |
| Ajustes | **Atualizar** o bot, **Espaço** em disco, **Opções**, **Token e senha** e **Histórico** |

### Ligar

1. Na máquina do bot, gere uma senha: `openssl rand -base64 24`.
2. No arquivo `.env`, coloque `PAINEL=1` e a senha em `PAINEL_SENHA=`. Ela precisa de pelo menos 16 caracteres.
3. Reinicie o bot. No registro aparece o endereço do painel.

### Abrir do seu computador

O painel só atende a própria máquina: ninguém chega nele pela internet. Do seu computador, abra um túnel, deixe a janela aberta e entre em http://localhost:3210:

```
ssh -L 3210:127.0.0.1:3210 root@IP_DA_VPS
```

Use a mesma porta dos dois lados. Se mudar `PAINEL_PORTA`, mude as duas.

### Abrir do celular

Precisa de um domínio com HTTPS apontando para a porta 3210. Com o Caddy, o arquivo `/etc/caddy/Caddyfile` fica assim:

```
painel.seudominio.com {
    reverse_proxy 127.0.0.1:3210
}
```

Coloque `PAINEL_ENDERECO=https://painel.seudominio.com` no `.env` e reinicie. Assim a página de senha fica visível na internet: use uma senha longa. Cinco erros seguidos fecham a entrada por 15 minutos.

### Travar e remover

- **Travar:** o bot fica no servidor, mas não responde a comandos, botões nem mensagens. Anti-nuke, anti-spam e verificação **também param**. Punições e trancas com prazo ainda terminam na hora, e os backups continuam. Sair e adicionar o bot de novo não tira a trava. Ao destravar, os prazos da verificação esperam um dia, para ninguém ser expulso de surpresa.
- **Remover:** pede o nome do servidor. Pode avisar o dono e bloquear, para o bot sair sozinho se for adicionado de novo.
- **Restaurar um backup** continua no Discord, com `/backup restaurar`, porque lá dá para ver a prévia.

### Atualizar pelo painel

Em **Ajustes > Atualizar**, ele mostra o que mudou no GitHub e troca a versão sem terminal:

1. Baixa e testa a versão nova ao lado, sem mexer no bot que está rodando. Se ela não abrir, nada muda.
2. Faz uma cópia do banco, troca os arquivos e reinicia.
3. Se o bot não ligar, ou o painel não abrir, volta sozinho para a versão anterior. O Início conta como terminou.

Precisa de: pasta criada com `git clone`, arquivos do usuário que roda o bot, systemd com `Restart=always`, 400 MB livres no disco e uns 220 MB de memória. Recusa se houver arquivo mudado à mão na VPS. Quem controla o seu GitHub controla o bot: ligue a verificação em duas etapas lá.

### Voltar uma cópia do banco

Em **Cópias**, toque em **Voltar para esta**. Pede a senha e a palavra VOLTAR, confere a cópia, guarda o estado atual e reinicia. O que mudou depois da cópia deixa de valer, em todos os servidores. Se o bot não ligar com ela, tudo volta ao que era. Imagens e áudios enviados não fazem parte da cópia.

Ao voltar, a verificação +18 fica um dia sem expulsar ninguém, porque os prazos também voltam no tempo: confira as configurações dela. Lembretes e anúncios agendados daquela época podem sair de novo.

A cópia diária sai de madrugada e guarda as 7 últimas, sem apagar as suas (até 5) nem as feitas antes de uma troca (até 3). Elas ficam na mesma máquina: baixe uma de vez em quando.

### Avisos no seu privado

Em **Ajustes > Opções**, coloque o seu ID. O bot avisa quando o disco ou a memória estão acabando, a cópia falhou, ele caiu e voltou, a máquina pede para reiniciar ou saiu versão nova. Fora do ar, ele não consegue avisar: para isso, use um monitor externo.

### O que continua no terminal

Reiniciar a máquina, atualizar o Ubuntu e mexer no systemd exigem root, e o bot não tem esse poder de propósito. O painel também não aceita comandos livres.

### Testar

**Testar agora** só confere: não muda nada nem manda mensagem. Em cada servidor, procura permissão que falta, canal ou cargo do `/config` que foi apagado, comandos não registrados e backup atrasado. Para testar o envio, abra o servidor e use **Testar neste servidor**: o bot manda, edita e apaga uma mensagem no canal da equipe.

### Trocar o token ou a senha

A troca pede a senha atual do painel e grava no `.env`. O valor guardado nunca aparece na tela. O token novo é conferido com o Discord antes: se for recusado ou for de outro bot, nada muda. Ele passa a valer ao reiniciar o bot. A senha nova vale na hora.

Se o token parar de valer, o bot fica fora do Discord, mas o painel continua aberto para você colocar o novo. O **Client Secret** do portal não é usado por este bot.

Os anúncios vão para o canal de alertas ou de registros da equipe e não marcam ninguém. Sem esses canais, podem ir para o privado do dono do servidor.

## Créditos

Figuras de emoji: [Twemoji](https://github.com/jdecked/twemoji), licença CC-BY 4.0, em tamanho reduzido.
