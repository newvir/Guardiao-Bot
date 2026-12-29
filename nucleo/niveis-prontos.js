// Cargos de nível prontos do /cargo-atividade pronto. Cada linha: [mínimo, nome, cor, desenho de nucleo/artes].
const MSGS = [100, 500, 2000, 5000, 15000, 50000];
const HORAS = [5, 25, 75, 200, 500, 1000];
const monta = (minimos, l) => l.map(([nome, cor, arte], k) => ({ min: minimos[k], nome, cor, arte }));
const PRONTOS = {
  plantao: { nome: 'Plantão', msgs: monta(MSGS, [['Papo de Café', 0xb98b6b, 'cafe'], ['Rabisco', 0x9fb3c8, 'pena'], ['Voz da Casa', 0x57c7ff, 'martelo'], ['Veterano do Chat', 0xf08a4b, 'medalha'], ['Joia do Chat', 0xe0408f, 'gema'], ['Realeza do Chat', 0xf0c14b, 'coroa']]),
    voz: monta(HORAS, [['Fone Ligado', 0xd9c65a, 'fone'], ['Luz Acesa', 0xe0795a, 'vela'], ['Coruja da Call', 0x9b8cf0, 'lua'], ['Guarda da Call', 0x4f7fe0, 'escudo'], ['Estrela da Call', 0xffe066, 'estrela'], ['Nunca Dorme', 0xe8433f, 'olho']]) },
  fofo: { nome: 'Fofura', msgs: monta(MSGS, [['Florzinha', 0xf7b7cf, 'flor'], ['Moranguinho', 0xf28aa0, 'morango'], ['Docinho', 0xd9b8f0, 'cupcake'], ['Laço Firme', 0xf59ac0, 'laco'], ['Coração do Chat', 0xf0607f, 'coracao'], ['Realeza Fofa', 0xf5cf6b, 'coroa']]),
    voz: monta(HORAS, [['Hora do Chá', 0xa8d8f0, 'xicara'], ['Patinha', 0xf5c9b8, 'patinha'], ['Soninho', 0xc3b5f5, 'lua'], ['Estrelinha', 0xf8e08a, 'estrela'], ['Voz Querida', 0xf0c850, 'fone'], ['Preciosidade', 0xe860b0, 'gema']]) },
  sombrio: { nome: 'Catacumba', msgs: monta(MSGS, [['Escriba', 0x8a8f9e, 'pena'], ['Teia', 0x7a6f8f, 'aranha'], ['Armadilha', 0xa07a55, 'armadilha'], ['Experimento', 0x8f5fc0, 'pote'], ['Caveira', 0xe0d6b8, 'caveira'], ['Realeza do Abismo', 0xd9a441, 'coroa']]),
    voz: monta(HORAS, [['Vela Acesa', 0xc0453f, 'vela'], ['Morcego', 0x77708a, 'morcego'], ['Meia-noite', 0x6f78c8, 'lua'], ['Caixão', 0x8f6a4a, 'caixao'], ['Olho que Tudo Vê', 0xe8d23f, 'olho'], ['Pacto de Sangue', 0xd02848, 'gema']]) },
};
module.exports = { PRONTOS };
