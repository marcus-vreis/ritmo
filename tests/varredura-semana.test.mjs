import { test } from 'node:test';
import { AGORA, configCompleto, montarEstado, varrer } from './varredura.mjs';

// Com um timer, a aba Hoje esconderia o bloco atual.
const estado = JSON.stringify({ ...await montarEstado(), timer: null });
const original = configCompleto();
const DOMINGO = 27; // de dezembro de 2026

test('varredura: nenhum valor em nenhum campo da semana do config derruba uma tela ou gera aviso sem o campo', async t => {
  await varrer(t, original, (config, [, d, i]) => {
    const bloco = original.semana[d]?.[i];
    if (!bloco) return { config, estado, agora: AGORA };
    // Um minuto antes do bloco trocado, no dia dele: aparece como o próximo e depois como o atual.
    const [h, min] = bloco.ini.split(':');
    return { config, estado, agora: new Date(2026, 11, DOMINGO + +d, +h, +min - 1).getTime() };
  }, ([raiz]) => raiz === 'semana');
});
