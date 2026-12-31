import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abrir, configCom } from './arnes.mjs';

const TERCA_10H = '2026-12-29T10:00:00';
const SEM_SOM = { ultimo: { som: 'nenhum' } };

test('o config de exemplo abre e mostra o bloco atual e o seguinte', async () => {
  const app = await abrir({ agora: TERCA_10H });
  assert.equal(app.$('#aviso').innerHTML, '');
  const { atual, prox } = app.ver('blocoAtual()');
  assert.equal(atual.titulo, 'Trabalho profundo');
  assert.equal(prox.titulo, 'Almoço');
});

test('a cada 4 blocos de foco a pausa é a longa', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM });
  assert.deepEqual(await pausas(app, 5), [5, 5, 5, 15, 5]);
});

test('a contagem até a pausa longa recomeça no dia seguinte', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM });
  assert.deepEqual(await pausas(app, 3), [5, 5, 5]);
  app.avancar(24 * 60);
  assert.deepEqual(await pausas(app, 1), [5]);
});

test('preset sem pausa longa usa a curta no quarto bloco', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([], { presets: { '25/5': [25, 5] } }) });
  assert.deepEqual(await pausas(app, 4), [5, 5, 5, 5]);
});

/** Faz `n` blocos de foco completos, com registro e pausa, e devolve os minutos de cada pausa. */
async function pausas(app, n) {
  const minutos = [];
  for (let i = 0; i < n; i++) {
    app.irPara('foco');
    app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
    app.enviar('#formFoco');
    app.avancar(25);
    assert.equal(app.ver('S.timer.fase'), 'registro');
    app.enviar('#formReg');
    minutos.push(app.ver('S.timer.duracaoMs') / 60000);
    app.avancar(minutos.at(-1));
    assert.equal(app.ver('S.timer'), null);
  }
  return minutos;
}

const REVISAO = { ini: '21:30', fim: '21:45', titulo: 'Revisão do dia', ctx: 'vida', rotina: 'revisao' };
const LEITURA = { ini: '22:00', fim: '22:20', titulo: 'Ler', ctx: 'vida', rotina: 'leitura' };

test('concluir o roteiro antes da hora cancela o lembrete dele', async () => {
  for (const fim of ['completo', 'minimo']) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO, LEITURA]) });
    assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
    await app.clicar('data-act="abrirRotina" data-r="revisao"');
    app.clicarModal(fim);
    assert.equal(app.ver("dia(hoje()).habitos.revisao"), fim);
    assert.equal(app.alarmes.ancora.titulo, 'Ler');
  }
});

test('fechar o dia cancela o lembrete da rotina de fechamento', async () => {
  const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO], { fechamento: { rotina: 'revisao' } }) });
  assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
  app.irPara('fechamento');
  app.enviar('#formTop');
  assert.equal(app.ver("dia(hoje()).habitos.revisao"), 'minimo');
  assert.equal(app.alarmes.ancora, undefined);
});

test('voltar ao config de exemplo refaz o lembrete', async () => {
  const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO]) });
  assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
  await app.clicar('data-act="configExemplo"');
  assert.equal(app.alarmes.ancora.titulo, 'Preparar a reunião de amanhã');
});
