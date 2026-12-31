import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abrir } from './arnes.mjs';

const TERCA_10H = '2026-12-29T10:00:00';

test('o config de exemplo abre e mostra o bloco atual e o seguinte', async () => {
  const app = await abrir({ agora: TERCA_10H });
  assert.equal(app.$('#aviso').innerHTML, '');
  const { atual, prox } = app.ver('blocoAtual()');
  assert.equal(atual.titulo, 'Trabalho profundo');
  assert.equal(prox.titulo, 'Almoço');
});
