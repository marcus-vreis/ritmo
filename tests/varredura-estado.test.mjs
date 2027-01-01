import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abrir, EXEMPLO } from './arnes.mjs';
import { AGORA, CONFIG, ehPai, montarEstado, usar, varrer } from './varredura.mjs';

const ESTADO = await montarEstado();

test('o config de exemplo e o estado que o app grava abrem sem aviso e todas as telas funcionam', async () => {
  // Lista ou objeto vazio aqui seria um campo fora da varredura.
  for (const [campo, v] of Object.entries(ESTADO)) if (ehPai(v)) assert.ok(Object.keys(v).length, campo);
  assert.deepEqual([ESTADO.timer.fase, ESTADO.timer.pausado], ['foco', true]);
  assert.ok(ESTADO.tarefas.some(t => t.migracoes === 3));
  for (const timer of [ESTADO.timer, null]) for (const config of [EXEMPLO, CONFIG]) for (const rotina of Object.keys(JSON.parse(config).rotinas)) {
    const app = await abrir({ agora: AGORA, config, estado: { ...ESTADO, timer } });
    assert.equal(app.$('#aviso').innerHTML, '');
    await usar(app, rotina);
    assert.equal(app.$('#aviso').innerHTML, '');
  }
});

test('varredura: nenhum valor em nenhum campo do estado derruba uma tela ou gera aviso sem o campo', async t => {
  await varrer(t, ESTADO, (estado, caminho) => ({
    config: CONFIG, estado, agora: AGORA, rotina: caminho[2] === 'campos' && caminho[3] || 'oracao',
  }));
});
