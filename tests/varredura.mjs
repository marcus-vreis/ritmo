// A parte comum dos varredura-*.test.mjs: vários arquivos porque o runner do Node roda os arquivos em paralelo.
// Varredura de forma: troca cada campo e cada contêiner do config.json e do estado.json por valores hostis,
// abre o app e usa as telas. Campo novo no exemplo, ou que o app passe a gravar, entra sozinho.
import assert from 'node:assert/strict';
import { abrir, abrirMini, EXEMPLO } from './arnes.mjs';

const AUSENTE = Symbol('ausente'); // o campo some do arquivo
// O JSON.parse lê 1e999 como Infinity, e o JSON.stringify não o escreve: a marca vira o número no texto do arquivo.
const ENORMES = ['__1e999__', '__-1e999__'];
const emJson = v => JSON.stringify(v).replace(/"__(-?1e999)__"/g, '$1');
const HOSTIS = [...ENORMES, null, 0, 1, '', 'constructor', [], {}, { toString: 1 }, ['12:00'], -1, 1e9, 1e300, Number.MAX_VALUE, -Number.MAX_VALUE, true, AUSENTE];
export const AGORA = '2026-12-29T10:35:00'; // terça, com o bloco das 9h às 12h em andamento
const ABAS = ['hoje', 'foco', 'semana', 'fechamento', 'sistema', 'ajustes'];

/** O config de exemplo mais o que ele não usa: eventos, contador e lista do dia. */
export function configCompleto() {
  const c = JSON.parse(EXEMPLO);
  c.rotinas.oracao = { nome: 'Oração', minimo: 'Uma frase.', passos: [
    { t: 'contador', rotulo: 'Contas', alvo: 3 },
    { t: 'lista_do_dia', titulo: 'Hoje:', porDia: ['a', 'b', 'a', 'b', 'a', 'b', 'a'], listas: { a: ['um', 'dois'], b: ['três'] } },
  ] };
  c.eventos = [
    { data: '2026-12-29', ini: '15:00', fim: '16:00', titulo: 'Consulta', ctx: 'pessoal', rotina: 'oracao' },
    { data: '2026-12-30', ini: '18:20', fim: '18:50', titulo: 'Show', ctx: 'lazer', lazer: true },
  ];
  return c;
}
export const CONFIG = JSON.stringify(configCompleto());

const GIB = 1024 ** 3;
const LEITURA_SISTEMA = {
  ts: 0, gpuErro: null, cpu: 10, ramUsada: 8 * GIB, ramTotal: 32 * GIB, discos: [{ ponto: 'C:', livre: 25, total: 100 }],
  gpus: [{ nome: 'GPU', uso: 90, usoMemoria: 10, vramUsada: GIB, vramTotal: 16 * GIB, temperatura: 60, potenciaW: 100, limiteW: 180, clockSm: 1000, clockMemoria: 1000, ventoinha: 30, processos: [{ nome: 'treino', pid: 1, vram: GIB }], outrosProcessos: 1 }],
};

/** Um botão data-act da tela, como o app o desenhou. */
const botoes = (app, tela, act) => app.$('#' + tela).innerHTML.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`, 'g')) ?? [];
function comecarFoco(app) {
  app.irPara('foco');
  app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo'; app.$('#fCtx').value = 'estudo';
  app.enviar('#formFoco');
}
/** Vai do primeiro passo ao último, usando o que cada um oferece, e conclui. */
async function fazerRoteiro(app, rotina, ver = () => { }, resposta = 'resposta') {
  await app.clicar(`data-act="abrirRotina" data-r="${rotina}"`);
  for (let passo = 0; passo < 20; passo++) {
    const html = ver('#modal') ?? app.$('#modal').innerHTML;
    for (const m of ['timer', 'mais', 'copiar']) if (html.includes(`data-m="${m}"`)) { app.clicarModal(m); ver('#modal') }
    if (app.$('#mCampo')) app.$('#mCampo').value = resposta;
    if (!html.includes('data-m="prox"')) return app.clicarModal('completo');
    app.clicarModal('prox');
  }
}

/** Estado sintético gravado pelo próprio app, com algo em cada lista e um bloco de foco pausado. */
export async function montarEstado() {
  const app = await abrir({ agora: '2026-12-26T10:00:00', config: CONFIG });
  const anotar = texto => { app.irPara('hoje'); app.$('#ntTexto').value = texto; app.$('#ntCtx').value = 'estudo'; app.enviar('#novaTarefa') };
  anotar('adiada');
  for (let i = 0; i < 3; i++) app.avancar(24 * 60); // três adiamentos: a tela pede uma decisão
  anotar('pendente'); anotar('feita');
  await app.clicar(botoes(app, 'hoje', 'top').at(-1));
  await app.clicar(botoes(app, 'hoje', 'feito').at(-1));
  await app.clicar(botoes(app, 'hoje', 'habito').at(-1));
  await app.clicar(botoes(app, 'hoje', 'lazer')[0]);
  for (const r of ['pos_reuniao', 'oracao']) await fazerRoteiro(app, r);
  app.irPara('ajustes');
  app.$('#ytUrl').value = 'https://youtu.be/aB3_-x9ZkQ0'; app.enviar('#formYt');
  app.emitir('gpu-ciclo', { inicioMs: new Date('2026-12-29T07:00:00').getTime(), fimMs: new Date('2026-12-29T09:00:00').getTime(), processos: ['treino'] });
  app.irPara('fechamento');
  await app.clicar(botoes(app, 'fechamento', 'check')[0]);
  app.$('#top0').value = 'de amanhã'; app.enviar('#formTop');
  comecarFoco(app);
  app.$('#dTexto').value = 'lembrete'; app.enviar('#formDistr');
  app.avancar(25);
  app.$('#rTexto').value = 'rascunho'; app.enviar('#formReg'); // pausa
  app.avancar(5);
  comecarFoco(app);
  app.avancar(5);
  await app.clicar('data-act="pausar"');
  return JSON.parse(app.arquivos['estado.json']);
}
/** O mesmo estado em cada situação de timer que não é a de montarEstado(), com a hora em que o app o gravou.
    Parte de um bloco que nunca foi pausado: sem o `restante` que uma pausa deixaria no timer. */
export async function situacoesDoTimer(estado) {
  const app = await abrir({ agora: AGORA, config: CONFIG, estado: { ...estado, timer: null } }), situacoes = [];
  const guardar = nome => situacoes.push({ nome, agora: app.ver('Date.now()'), estado: JSON.parse(app.arquivos['estado.json']) });
  comecarFoco(app); guardar('foco');
  app.avancar(25); guardar('registro');
  app.enviar('#formReg'); guardar('pausa');
  app.emitir('mini-acao', 'pausar'); guardar('pausa pausada'); // a janela não tem este botão na pausa, mas aceita o pedido do widget
  return situacoes;
}
export const ehPai = v => typeof v === 'object' && v !== null;
/** Caminho de todos os campos e contêineres, a partir da raiz. */
function* caminhos(v, ate = []) {
  yield ate;
  if (ehPai(v)) for (const k of Object.keys(v)) yield* caminhos(v[k], [...ate, Array.isArray(v) ? +k : k]);
}
/** O caminho como o app o escreve nos avisos: semana.1[0].ini */
const nomeDe = caminho => caminho.reduce((s, k) => typeof k === 'number' ? `${s}[${k}]` : s ? `${s}.${k}` : k, '');
function trocar(raiz, caminho, valor) {
  if (!caminho.length) return valor;
  const copia = JSON.parse(JSON.stringify(raiz)), alvo = caminho.slice(0, -1).reduce((o, k) => o[k], copia), k = caminho.at(-1);
  if (valor !== AUSENTE) Object.defineProperty(alvo, k, { value: valor, enumerable: true, configurable: true, writable: true });
  else if (Array.isArray(alvo)) alvo.splice(k, 1);
  else delete alvo[k];
  return copia;
}

const desescapar = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const DO_JAVASCRIPT = /undefined|NaN|Infinity|\[object|native code|Invalid Date|\bnull\b/;
const ERRO_CRU = /undefined|\[object|Cannot |is not |convert|reading|Unexpected/;
function semLixo(texto, onde) {
  const achado = texto.match(DO_JAVASCRIPT);
  if (achado) throw new Error(`"${achado[0]}" em ${onde}: ${texto.slice(Math.max(0, achado.index - 60), achado.index + 30)}`);
}

/** O aviso tem de nomear o campo trocado, ou algo dentro dele. */
function conferirAviso(aviso, caminho, valor) {
  if (ERRO_CRU.test(aviso)) throw new Error(`erro cru no aviso: ${aviso}`);
  const nome = nomeDe(caminho), pai = nomeDe(caminho.slice(0, -1)), ultimo = caminho.at(-1);
  const servem = [nome || /não é um (config|estado) do ritmo|falta "contextos"/];
  // Nome que o config não declara: a mensagem cita o bloco e o nome. Um preset é mostrado inteiro.
  if (ultimo === 'ctx') servem.push(`${pai}: contexto "`);
  if (ultimo === 'rotina') servem.push(`${pai}: rotina "`);
  if (valor === AUSENTE && typeof ultimo === 'number') servem.push(pai); // tirado da lista, falta nela
  if (nome === 'timer.pausado') servem.push('"timer.restante" não é um número'); // pausado, o que falta é o restante
  if (caminho[0] === 'presets' && caminho.length === 3) servem.push(pai);
  // Sem os nomes que os blocos usam, quem está errado é o bloco que aponta para o nada.
  if (caminho.length <= 2 && ['contextos', 'rotinas'].includes(caminho[0]) && (valor === AUSENTE || caminho.length === 1)) servem.push(caminho[0] === 'contextos' ? ': contexto "' : ': rotina "');
  const cita = s => s instanceof RegExp ? s.test(aviso) : aviso.split(s).slice(1).some(resto => s.endsWith('"') || !/^\w/.test(resto));
  if (!servem.some(cita)) throw new Error(`o aviso não diz o campo: ${aviso}`);
}

const mini = abrirMini();
/** Passa por todas as telas e faz o básico em cada uma, olhando o que aparece depois de cada passo.
    `soAgenda` fica nas telas e botões que mostram um bloco da semana: são 60 blocos, e o resto não os lê. */
export async function usar(app, rotina, soAgenda) {
  const ver = sel => {
    const html = app.$(sel).innerHTML;
    semLixo(html.replace(/ data-[\w-]+="[^"]*"/g, ''), sel); // data-* só o app lê
    return html;
  };
  const verTudo = (...abas) => {
    for (const aba of abas) { app.irPara(aba); ver('#' + aba) }
    semLixo(app.ver('document.title') ?? '', 'título da janela');
    mini.emitir('mini', app.emitidos.mini); mini.emitir('sistema', [LEITURA_SISTEMA]);
    semLixo(mini.html(), 'widget');
  };
  app.emitir('sistema', [LEITURA_SISTEMA, true]);
  verTudo('hoje');
  app.avancar(1); // o bloco seguinte passa a ser o atual
  if (soAgenda) {
    verTudo('hoje', 'semana');
    app.irPara('hoje');
    for (const act of ['lazer', 'habito', 'focarCtx']) for (const b of botoes(app, 'hoje', act).slice(0, 1)) await app.clicar(b);
    return conferirSaidas(app);
  }
  verTudo(...ABAS);

  app.irPara('hoje');
  for (const act of ['top', 'feito', 'feito', 'lazer', 'habito']) for (const b of botoes(app, 'hoje', act).slice(0, 4)) await app.clicar(b);
  ver('#hoje');
  await fazerRoteiro(app, rotina, ver, 'outra resposta'); // a mesma do estado salvo não viraria outra tarefa

  // O bloco salvo, se houver, termina; depois um novo.
  if (app.ver('S.timer')) {
    app.irPara('foco'); // o pausado volta
    if (app.ver('S.timer.fase === "foco" && !S.timer.pausado')) { await app.clicar(botoes(app, 'foco', 'pausar')[0]); verTudo('foco', 'hoje') }
    while (app.ver('S.timer.fase === "foco" && !!S.timer.pausado')) await app.clicar(botoes(app, 'foco', 'pausar')[0]);
    verTudo('foco', 'hoje');
    for (let i = 0; i < 2 && app.ver('S.timer'); i++) { // fim do foco, fim da pausa
      if (app.ver('S.timer.fase') !== 'registro') app.avancar(Math.max(0, app.ver('restante()')) / 60000); // no registro não há o que esperar
      verTudo('hoje', 'foco');
      if (app.ver('S.timer?.fase') === 'registro') { app.enviar('#formReg'); verTudo('hoje', 'foco') }
    }
    if (app.ver('S.timer')) await encerrarSalvo(app); // uma pausa pausada não termina sozinha
  }
  const tarefa = botoes(app, 'hoje', 'focarTarefa')[0];
  if (tarefa) { app.irPara('hoje'); await app.clicar(tarefa); ver('#foco') }
  comecarFoco(app); verTudo('foco');
  await app.clicar('data-act="pausar"'); verTudo('hoje', 'foco');
  await app.clicar('data-act="pausar"');
  app.avancar(6);
  await app.clicar('data-act="encerrar"');

  app.irPara('fechamento');
  for (const act of ['check', 'inboxTarefa', 'descartar']) for (const b of botoes(app, 'fechamento', act).slice(0, 1)) await app.clicar(b);
  app.$('#top0').value = 'outra de amanhã'; app.enviar('#formTop');
  verTudo('fechamento', 'semana', 'foco');
  conferirSaidas(app);
}
/** Encerra, ou pula, o bloco que veio do arquivo. O registro não tem este botão. */
async function encerrarSalvo(app) {
  app.irPara('foco');
  for (const b of botoes(app, 'foco', 'encerrar')) await app.clicar(b);
  for (const aba of ['foco', 'hoje', 'semana']) { app.irPara(aba); semLixo(app.$('#' + aba).innerHTML.replace(/ data-[\w-]+="[^"]*"/g, ''), '#' + aba) }
  conferirSaidas(app);
}
/** O que sai da janela: notificações, perguntas, texto copiado e o arquivo gravado. */
function conferirSaidas(app) {
  for (const [chave, a] of Object.entries(app.alarmes)) semLixo(`${a.titulo} ${a.corpo}`, `notificação ${chave}`);
  for (const t of [...app.perguntas, ...app.copiados]) semLixo(t, 'pergunta ou texto copiado');
  if (app.recusas.length) throw new Error(app.recusas[0]);
  const sumida = app.arquivos['estado.json']?.match(/"[^"]*NaN[^"]*"/); // uma tarefa sem data válida não aparece em tela nenhuma
  if (sumida) throw new Error(`${sumida[0]} gravado no estado.json`);
  app.ver('interpretarEstado(JSON.stringify(S)) && 0'); // o que ficou gravado abre da próxima vez
}

let aberto = null;
/** O aviso que um config.json dá ao ser recarregado num app já aberto. */
async function recarregar(config) {
  aberto ??= await abrir({ agora: AGORA, config: CONFIG });
  aberto.arquivos['config.json'] = config;
  try { await aberto.clicar('data-act="recarregar"') }
  catch (e) { aberto = null; throw e }
  assert.equal(aberto.arquivos['config.json'], config); // recusado ou não, o arquivo fica como a pessoa escreveu
  return aberto.$('#aviso').innerHTML;
}
/** Um mutante: aceito e usável, ou apontado pelo nome. */
async function provar({ config, estado, agora, rotina, caminho, valor }) {
  // Recarregar usa a mesma conferência da partida e é bem mais rápido: o que é recusado ali nem precisa de outro app.
  const recarregado = config === CONFIG ? '' : desescapar(await recarregar(config));
  if (recarregado.includes('usando o exemplo')) { conferirAviso(recarregado, caminho, valor); return 'recusado' }
  const app = await abrir({ agora, config, estado });
  const aviso = desescapar(app.$('#aviso').innerHTML);
  if (aviso) conferirAviso(aviso, caminho, valor);
  if (aviso.includes('começando do zero')) {
    const copia = Object.keys(app.arquivos).find(n => n.startsWith('estado-corrompido-'));
    assert.equal(app.arquivos[copia], estado);
    return 'recusado';
  }
  await usar(app, rotina, caminho[0] === 'semana');
  if (caminho[0] === 'timer') await encerrarSalvo(await abrir({ agora, config, estado })); // usar() o leva até o fim
  return 'aceito';
}

/** Prova cada campo de `raiz` que passe em `filtro` com cada valor hostil. Junta as falhas, para o teste dizer todas de uma vez. */
export async function varrer(t, raiz, montar, filtro = () => true) {
  const falhas = [], conta = { aceito: 0, recusado: 0 };
  for (const caminho of caminhos(raiz)) if (filtro(caminho)) for (const valor of HOSTIS) {
    if (valor === AUSENTE && !caminho.length) continue; // sem o arquivo: é a primeira execução
    try { conta[await provar({ ...montar(emJson(trocar(raiz, caminho, valor)), caminho), caminho, valor })]++ }
    catch (e) { falhas.push(`${nomeDe(caminho) || '(raiz)'} = ${valor === AUSENTE ? '(ausente)' : emJson(valor)}: ${e?.message ?? e}`) }
  }
  t.diagnostic(`${conta.aceito} aceitos, ${conta.recusado} apontados, ${falhas.length} falhas`);
  assert.equal(falhas.length, 0, `${falhas.length} falhas:\n${falhas.slice(0, 60).join('\n')}`);
}
