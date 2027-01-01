import { test } from 'node:test';
import { AGORA, configCompleto, montarEstado, varrer } from './varredura.mjs';

// Com um timer, a aba Hoje esconderia o bloco atual.
const estado = JSON.stringify({ ...await montarEstado(), timer: null });
const original = configCompleto();

test('varredura: nenhum valor em nenhum campo do config derruba uma tela ou gera aviso sem o campo', async t => {
  await varrer(t, original, (config, [raiz, nome]) => ({
    config, estado, rotina: raiz === 'rotinas' && nome || 'oracao',
    // Um minuto antes do evento trocado: aparece como o próximo e depois como o atual.
    agora: raiz === 'eventos' && original.eventos[nome] ? new Date(`${original.eventos[nome].data}T${original.eventos[nome].ini}`).getTime() - 60000 : AGORA,
  }), ([raiz]) => raiz !== 'semana'); // varredura-semana.test.mjs
});
