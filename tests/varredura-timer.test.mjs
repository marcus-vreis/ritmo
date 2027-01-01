import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abrir } from './arnes.mjs';
import { CONFIG, montarEstado, situacoesDoTimer, usar, varrer } from './varredura.mjs';

// O foco pausado é o timer de montarEstado(), que varredura-estado.test.mjs percorre.
const SITUACOES = await situacoesDoTimer(await montarEstado());

test('cada situação do timer que o app grava abre sem aviso e todas as telas funcionam', async () => {
  assert.deepEqual(SITUACOES.map(({ estado: { timer } }) => [timer.fase, timer.pausado, 'restante' in timer]),
    [['foco', false, false], ['registro', false, false], ['pausa', false, false], ['pausa', true, true]]);
  for (const { nome, agora, estado } of SITUACOES) {
    const app = await abrir({ agora, config: CONFIG, estado });
    assert.equal(app.$('#aviso').innerHTML, '', nome);
    assert.equal(app.ver('S.timer.fase'), estado.timer.fase, nome);
    await usar(app, 'oracao');
    assert.equal(app.$('#aviso').innerHTML, '', nome);
  }
});

for (const { nome, agora, estado } of SITUACOES) test(`varredura: nenhum valor em nenhum campo do timer salvo em ${nome} derruba uma tela ou gera aviso sem o campo`, async t => {
  await varrer(t, estado, mutante => ({ config: CONFIG, estado: mutante, agora, rotina: 'oracao' }), ([raiz]) => raiz === 'timer');
});
