// Carrega o src/app.js de verdade num contexto isolado, com DOM, relógio e Tauri de mentira.
// Assim a lógica é testada sem mudar o app nem abrir janela.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ler = nome => readFileSync(new URL(`../src/${nome}`, import.meta.url), 'utf8');
const HTML = ler('index.html');
// Compilados uma vez só: a varredura abre o app milhares de vezes.
const APP = new vm.Script(ler('app.js'), { filename: 'app.js' }), MINI = new vm.Script(ler('mini.js'), { filename: 'mini.js' });
// Num contexto do vm, cada uso de um nome global passa por um interceptador lento. Declarados assim, não passam.
const GLOBAIS = new vm.Script('const { Array, Date, JSON, Math, Number, Object, String, document } = globalThis;');
export const EXEMPLO = ler('config.exemplo.json');
// O app reconhece este erro pelo texto: sai do próprio lib.rs, para os dois lados não se separarem.
const ERRO_NAO_UTF8 = ler('../src-tauri/src/lib.rs').match(/const ERRO_NAO_UTF8: &str = "([^"]+)"/)[1];

const desescapar = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));

/** Separa um HTML como o navegador faria: as tags, com os nomes dos atributos, e os valores
    (atributos e textos) já sem escape. Um valor que escape do lugar dele muda a lista de tags. */
export function lerHtml(html) {
  const tags = [], valores = [];
  let fim = 0;
  const texto = ate => { if (ate > fim) valores.push(desescapar(html.slice(fim, ate))) };
  for (const m of html.matchAll(/<(\/?[a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
    texto(m.index); fim = m.index + m[0].length;
    const atributos = [...m[2].matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)];
    tags.push([m[1], ...atributos.map(a => a[1])].join(' '));
    for (const [, , aspas, apostrofos, solto] of atributos) valores.push(desescapar(aspas ?? apostrofos ?? solto ?? ''));
  }
  texto(html.length);
  return { tags, valores };
}

const formatadores = new Map(); // criar um a cada data, como o toLocaleDateString faz, custa caro
function formatador(idioma, opcoes) {
  const chave = idioma + JSON.stringify(opcoes);
  if (!formatadores.has(chave)) formatadores.set(chave, new Intl.DateTimeFormat(idioma, opcoes));
  return formatadores.get(chave);
}

const ehCru = v => v === null || typeof v === 'string' || v instanceof Error || v instanceof Uint8Array;

function elemento() {
  const ouvintes = {};
  return {
    innerHTML: '', textContent: '', value: '', dataset: {}, style: {}, ouvintes,
    classList: { add() { }, remove() { }, toggle() { } },
    addEventListener(ev, fn) { (ouvintes[ev] ??= []).push(fn) },
    dispatchEvent() { }, setAttribute() { }, focus() { }, matches: () => false, querySelectorAll: () => [],
  };
}

/** AudioContext de mentira: `tocando` guarda as fontes que começaram e ainda não pararam.
    Fechado, não toca mais nada; o de verdade só fica mudo, este lança para o teste ver. */
function audioFalso(tocando) {
  const param = () => ({ value: 0, setValueAtTime() { }, exponentialRampToValueAtTime() { } });
  return class {
    state = 'running'; sampleRate = 10; currentTime = 0; destination = {}; fontes = new Set();
    no(extra) { return { connect: destino => destino, gain: param(), frequency: param(), ...extra } }
    fonte(tipo) {
      if (this.state === 'closed') throw new Error('AudioContext fechado');
      return this.no({
        start: () => { tocando.add(tipo); this.fontes.add(tipo) },
        stop(quando) { if (quando === undefined) tocando.delete(tipo) }, // com hora marcada, ainda está tocando
      });
    }
    createGain() { return this.no() }
    createBiquadFilter() { return this.no() }
    createOscillator() { return this.fonte('sino') }
    createBufferSource() { return this.fonte('ruido') }
    createBuffer(_, n) { const d = new Float32Array(n); return { getChannelData: () => d } }
    async close() { this.state = 'closed'; for (const f of this.fontes) tocando.delete(f) }
  };
}

/** Abre o app em `agora` (ex.: '2026-12-29T10:00:00', hora local) com os arquivos dados.
    `estado` em texto ou em bytes vai como está para o estado.json; um Error faz a leitura e a cópia dele falharem.
    `recusar(nome)` diz quais arquivos não podem ser gravados. `copiaExistente` é o nome que o Rust
    devolve quando já há uma cópia igual do estado.json. `falhaLeitura` diz, por arquivo, o erro com que só a
    leitura dele falha: como no Windows, um arquivo preso pode ser liberado antes da cópia. */
export async function abrir({ agora, config = EXEMPLO, estado = null, recusar = () => false, copiaExistente = null, falhaLeitura = {} }) {
  let relogio = new Date(agora).getTime(), tique;
  const arquivos = { 'config.json': config, 'estado.json': ehCru(estado) ? estado : JSON.stringify(estado) };
  const alarmes = {}, eventos = {}, emitidos = {}, alertas = [], perguntas = [], copiados = [], recusas = [], tocando = new Set(), els = new Map(), doc = elemento();

  // Um id só existe se estiver no index.html ou em algo já renderizado.
  const existe = id => {
    const marca = `id="${id}"`;
    if (HTML.includes(marca)) return true;
    for (const e of els.values()) if (e.innerHTML.includes(marca)) return true;
    return false;
  };
  doc.querySelector = sel => {
    if (!sel.startsWith('#')) return null;
    if (!existe(sel.slice(1))) { els.delete(sel); return null }
    if (!els.has(sel)) els.set(sel, elemento());
    return els.get(sel);
  };

  const comandos = {
    ler_arquivo({ nome }) {
      if (falhaLeitura[nome]) throw falhaLeitura[nome];
      const a = arquivos[nome];
      if (a instanceof Error) throw a;
      if (a instanceof Uint8Array) throw ERRO_NAO_UTF8; // o lib.rs rejeita com texto, não com Error
      return a ?? null;
    },
    // A cópia byte a byte é testada no lib.rs; aqui só importa o contrato: recebe a data e devolve o nome.
    preservar_estado({ quando }) {
      const nome = `estado-corrompido-${quando}.json`;
      if (arquivos['estado.json'] instanceof Error) throw arquivos['estado.json'];
      if (copiaExistente) return copiaExistente;
      if (recusar(nome)) throw new Error('disco cheio');
      arquivos[nome] = arquivos['estado.json'];
      return nome;
    },
    salvar_arquivo({ nome, conteudo }) { if (recusar(nome)) throw new Error('disco cheio'); arquivos[nome] = conteudo },
    // Os tipos da assinatura no lib.rs (u64 e String): o Tauri recusa a chamada com qualquer outro.
    agendar({ chave, ...a }) {
      if (!Number.isSafeInteger(a.quandoMs) || a.quandoMs < 0) throw `agendar: quandoMs ${a.quandoMs} não é um u64`;
      for (const campo of ['titulo', 'corpo']) if (typeof a[campo] !== 'string') throw `agendar: ${campo} não é um texto`;
      alarmes[chave] = a;
    },
    cancelar: ({ chave }) => { delete alarmes[chave] },
  };
  // Quem chama agendar não espera a resposta: a recusa fica anotada em `recusas`, senão sumiria.
  const invocar = async (cmd, args) => {
    try { return await comandos[cmd]?.(args) }
    catch (e) { if (cmd !== 'agendar') throw e; recusas.push(e) }
  };
  let resposta = true;
  class DataFalsa extends Date {
    constructor(...a) { if (a.length) super(...a); else super(relogio) }
    static now() { return relogio }
    toLocaleDateString(...a) { return isNaN(this) ? 'Invalid Date' : formatador(...a).format(this) }
  }
  const ctx = vm.createContext({
    document: doc, Date: DataFalsa, console: { warn() { } }, confirm(msg) { perguntas.push(msg); return resposta }, alert(msg) { alertas.push(msg) },
    AudioContext: audioFalso(tocando),
    fetch: async () => ({ text: async () => EXEMPLO }),
    setTimeout: () => 0, clearTimeout() { }, setInterval: fn => { tique = fn },
    __TAURI__: {
      core: { invoke: invocar },
      // Entre as janelas, os dados passam por JSON.
      event: { emit(ev, dados) { emitidos[ev] = JSON.parse(JSON.stringify(dados)) }, listen(ev, fn) { eventos[ev] = fn } },
    },
    navigator: { clipboard: { writeText: async txt => { copiados.push(txt) } } },
  });
  ctx.window = ctx;
  const assentar = () => new Promise(r => setImmediate(r));
  GLOBAIS.runInContext(ctx);
  await APP.runInContext(ctx); // a última expressão do app.js é a promessa de iniciar(): se a partida falhar, abrir() falha
  await assentar();

  const $ = sel => doc.querySelector(sel);
  const clicarEm = (alvo, ouvintes) => Promise.all(ouvintes.map(fn => fn({ target: alvo, preventDefault() { } })));
  return {
    $, arquivos, alarmes, emitidos, alertas, perguntas, copiados, recusas, tocando,
    /** O que a pessoa responde nas perguntas de confirmação. */
    responder(sim) { resposta = sim },
    /** Avalia uma expressão dentro do app e devolve uma cópia simples do valor. */
    ver(expr) { const v = vm.runInContext(expr, ctx); return v === undefined ? v : JSON.parse(JSON.stringify(v)) },
    irPara: aba => vm.runInContext(`irPara(${JSON.stringify(aba)})`, ctx),
    /** Avança o relógio e roda um tique do app. */
    avancar(min) { relogio += min * 60000; tique() },
    /** Entrega um evento do Rust ao app. */
    emitir: (ev, payload) => eventos[ev]({ payload }),
    /** Escolhe um arquivo com esse texto num <input type="file"> e devolve o input. */
    async escolherArquivo(sel, texto) {
      const target = { value: 'C:\\fakepath\\arquivo.json', files: [{ text: async () => texto }] };
      await $(sel).onchange({ target }); await assentar();
      return target;
    },
    enviar: sel => $(sel).onsubmit({ preventDefault() { } }),
    /** Clica num botão data-act a partir do HTML dele, como o navegador faria. */
    async clicar(html) {
      const dataset = Object.fromEntries([...html.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(m => [m[1], desescapar(m[2])]));
      const el = { dataset, closest: s => s === '[data-act]' ? el : null };
      await clicarEm(el, doc.ouvintes.click); await assentar();
    },
    /** Clica num botão do roteiro guiado. */
    clicarModal(m) { clicarEm({ closest: () => ({ dataset: { m } }) }, $('#modal').ouvintes.click) },
  };
}

/** Abre o widget. `emitir('mini', estado)` entrega o que a janela principal mandaria; `html()` é o que ele desenhou. */
export function abrirMini() {
  const raiz = elemento(), eventos = {}, doc = { ...elemento(), getElementById: id => id === 'raiz' ? raiz : null };
  const ctx = vm.createContext({
    document: doc, setInterval() { },
    __TAURI__: { core: { invoke: async () => { } }, event: { emit() { }, listen(ev, fn) { eventos[ev] = fn } } },
  });
  ctx.window = ctx;
  MINI.runInContext(ctx);
  return { emitir: (ev, payload) => eventos[ev]({ payload }), html: () => raiz.innerHTML };
}

/** Config mínimo válido, com a mesma lista de blocos em todos os dias. */
export const configCom = (blocos, extra = {}) => JSON.stringify({
  contextos: { vida: { nome: 'Vida' }, lazer: { nome: 'Lazer', metaBlocos: 3 } },
  rotinas: { revisao: { nome: 'Revisão', minimo: 'Uma linha.', passos: [{ t: 'texto', corpo: 'Respire.' }] }, leitura: { nome: 'Leitura', passos: [{ t: 'texto', corpo: 'Leia.' }] } },
  semana: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, blocos])),
  ...extra,
});
