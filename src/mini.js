'use strict';
/* Widget sempre visível. Recebe o estado da janela principal pelo evento "mini"
   e conta o tempo sozinho, para não depender do ritmo da janela principal escondida. */
const { invoke } = window.__TAURI__.core;
const { listen, emit } = window.__TAURI__.event;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}` };
// A mesma regra de descartarCores() no app.js, que já conferiu: a cor entra no style.
const corSegura = c => typeof c === 'string' && /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(c) ? c : '#9ca3af';
let E = null, G = null; // G: última leitura da GPU 0

const restante = T => T.pausado ? T.restante : T.fimTs - Date.now();
const linhaBloco = (rot, b) => b
  ? `<div class="agenda"><span class="ponto" style="background:${corSegura(b.cor)}"></span><span class="m">${rot}</span><span class="l">${b.ini} ${esc(b.titulo)}</span></div>`
  : '';
const linhaGpu = () => G
  ? `<div class="agenda m" data-tauri-drag-region><span class="ponto" style="background:${G.uso >= 50 ? 'var(--acento)' : 'var(--linha)'}"></span>GPU ${G.uso}% · ${(G.vramUsada / 1024 ** 3).toFixed(1)}/${(G.vramTotal / 1024 ** 3).toFixed(0)} GB${G.temperatura != null ? ` · ${G.temperatura} °C` : ''}${G.processos.length ? ` · ${esc(G.processos[0].nome)}` : ''}</div>`
  : '';
const botoes = extra => `<span class="botoes" data-tauri-drag-region>${extra}<button data-a="abrir" title="Abrir o ritmo">↗</button><button data-a="fechar" title="Ocultar widget">✕</button></span>`;

function render() {
  const raiz = document.getElementById('raiz');
  if (!E) { raiz.innerHTML = `<div class="topo"><span class="m">conectando…</span>${botoes('')}</div>`; return }
  const T = E.timer;
  if (T && (T.fase === 'foco' || T.fase === 'pausa')) {
    const r = restante(T), pct = T.duracaoMs > 0 ? Math.min(100, (1 - r / T.duracaoMs) * 100) : 100;
    raiz.innerHTML = `<div class="topo" data-tauri-drag-region><div class="tempo" data-tauri-drag-region>${mmss(r)}</div>
        <div class="info" data-tauri-drag-region><div class="fase ${T.fase}">${T.fase}${T.pausado ? ' · pausado' : ''}</div>
        <div class="l"><b>${T.fase === 'foco' ? esc(T.tarefa) : 'levante, água, olhe longe'}</b></div></div>
        ${botoes(T.fase === 'foco' ? `<button data-a="pausar" title="${T.pausado ? 'Retomar' : 'Pausar'}">${T.pausado ? '▶' : '❚❚'}</button>` : '')}</div>
      <div class="prog ${T.fase}"><div style="width:${pct}%"></div></div>
      ${T.fase === 'foco' ? `<div class="l m" data-tauri-drag-region>1º passo: ${esc(T.passo)}</div>` : ''}
      ${linhaBloco('depois', E.prox)}${linhaGpu()}`;
  } else if (T && T.fase === 'registro') {
    raiz.innerHTML = `<div class="topo"><div class="info" data-tauri-drag-region><div class="fase">bloco concluído</div>
      <div class="l grande">${esc(T.tarefa)}</div></div>${botoes('')}</div>
      <div class="m">Registre o que saiu na janela principal.</div>${linhaGpu()}`;
  } else {
    const a = E.atual;
    raiz.innerHTML = `<div class="topo" data-tauri-drag-region><div class="info" data-tauri-drag-region><div class="fase">${a ? `agora · até ${a.fim}` : 'livre agora'}</div>
      <div class="l grande">${a ? esc(a.titulo) : '—'}</div></div>${botoes('')}</div>
      ${linhaBloco('depois', E.prox)}${linhaGpu()}`;
  }
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
  if (a === 'abrir') invoke('mostrar_principal');
  else if (a === 'fechar') invoke('widget', { mostrar: false });
  else emit('mini-acao', a);
});
listen('mini', e => { E = e.payload; render() });
listen('sistema', e => { G = e.payload[0].gpus[0] || null; if (!E?.timer || E.timer.pausado) render() });
emit('mini-acao', 'pedir');
render();
setInterval(() => { if (E?.timer && !E.timer.pausado) render() }, 1000);
