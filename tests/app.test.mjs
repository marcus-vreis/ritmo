import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abrir, abrirMini, configCom, EXEMPLO, lerHtml } from './arnes.mjs';

const TERCA_10H = '2026-12-29T10:00:00';
const SEM_SOM = { ultimo: { som: 'nenhum' } };
// Mensagem do Windows, como o lib.rs a repassa.
const ARQUIVO_PRESO = 'O arquivo já está sendo usado por outro processo. (os error 32)';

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

const LIVRE = { ini: '19:00', fim: '21:00', titulo: 'Livre', ctx: 'lazer', lazer: true };
const ALMOCO = { ini: '12:00', fim: '13:00', titulo: 'Almoço', ctx: 'vida' };
const DENTISTA = { data: '2026-12-29', ini: '15:00', fim: '16:00', titulo: 'Dentista', ctx: 'vida' };
const botaoLazer = (app, titulo) => app.$('#hoje').innerHTML.split('<div class="bloco ').find(b => b.includes(`>${titulo}<`)).match(/<button[^>]*data-act="lazer"[^>]*>[^<]*/)[0];
const lazerDaSemana = app => { app.irPara('semana'); return app.$('#semana').innerHTML.match(/Lazer que aconteceu<b>(\d+) \/ 3/)[1] };

test('o lazer marcado continua no mesmo bloco quando entra um evento no dia', async () => {
  const app = await abrir({ agora: TERCA_10H, config: configCom([ALMOCO, LIVRE]) });
  await app.clicar(botaoLazer(app, 'Livre'));
  assert.match(botaoLazer(app, 'Livre'), /aconteceu ✓$/);
  assert.equal(lazerDaSemana(app), '1');

  app.arquivos['config.json'] = configCom([ALMOCO, LIVRE], { eventos: [DENTISTA] });
  await app.clicar('data-act="recarregar"');
  app.irPara('hoje');
  assert.match(botaoLazer(app, 'Livre'), /aconteceu ✓$/);
  assert.equal(lazerDaSemana(app), '1');
});

test('um evento de lazer é marcado sem mexer no bloco de lazer da semana', async () => {
  const show = { ...DENTISTA, titulo: 'Show "ao vivo"', ctx: 'lazer', lazer: true };
  const app = await abrir({ agora: TERCA_10H, config: configCom([ALMOCO, LIVRE], { eventos: [show] }) });
  await app.clicar(botaoLazer(app, 'Show &quot;ao vivo&quot;'));
  assert.match(botaoLazer(app, 'Show &quot;ao vivo&quot;'), /aconteceu ✓$/);
  assert.match(botaoLazer(app, 'Livre'), /aconteceu\?$/);
  assert.equal(lazerDaSemana(app), '1');
  app.irPara('hoje');
  await app.clicar(botaoLazer(app, 'Livre'));
  assert.equal(lazerDaSemana(app), '2');
});

test('blocos fora de ordem no config são tratados em ordem de horário', async () => {
  const cedo = { ini: '07:00', fim: '07:10', titulo: 'Começar o dia', ctx: 'vida' };
  const app = await abrir({ agora: TERCA_10H, config: configCom([LEITURA, LIVRE, REVISAO, ALMOCO, cedo]) });
  assert.deepEqual(app.ver('blocosDe(hoje()).map(x => x.ini)'), ['07:00', '12:00', '19:00', '21:30', '22:00']);
  assert.equal(app.ver('blocoAtual().prox.titulo'), 'Almoço');
  assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
});

test('config.json salvo com BOM (Bloco de Notas, PowerShell) é lido normalmente', async () => {
  const app = await abrir({ agora: TERCA_10H, config: '\uFEFF' + configCom([ALMOCO]) });
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(app.ver('blocosDe(hoje()).map(x => x.titulo)'), ['Almoço']);
});

test('config.json malformado continua avisando e usando o exemplo', async () => {
  const app = await abrir({ agora: TERCA_10H, config: '{ "semana": ' });
  assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro/);
  assert.equal(app.ver('blocoAtual().atual.titulo'), 'Trabalho profundo');
  assert.equal(app.arquivos['config.json'], '{ "semana": ');
});

test('config.json que não dá para ler avisa o motivo e usa o exemplo, sem mexer no arquivo', async () => {
  const ansi = Uint8Array.from([0x7b, 0x22, 0xe3, 0x22, 0x7d]); // {"ã"} gravado em ANSI
  const casos = [
    [{ config: ansi }, /não é um texto UTF-8 válido/],
    [{ config: configCom([ALMOCO]), falhaLeitura: { 'config.json': ARQUIVO_PRESO } }, /\(os error 32\)/],
  ];
  for (const [opcoes, motivo] of casos) {
    const app = await abrir({ agora: TERCA_10H, ...opcoes });
    assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro/);
    assert.match(app.$('#aviso').innerHTML, motivo);
    assert.match(app.$('#hoje').innerHTML, /Trabalho profundo/);
    assert.equal(app.arquivos['config.json'], opcoes.config);
  }

  // O mesmo ao recarregar; corrigido o arquivo, o aviso some.
  const app = await abrir({ agora: TERCA_10H, config: configCom([ALMOCO]) });
  app.arquivos['config.json'] = ansi;
  await app.clicar('data-act="recarregar"');
  assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro.*UTF-8/);
  assert.equal(app.arquivos['config.json'], ansi);
  app.arquivos['config.json'] = configCom([ALMOCO]);
  await app.clicar('data-act="recarregar"');
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(app.ver('blocosDe(hoje()).map(x => x.titulo)'), ['Almoço']);
});

test('sem o preset 25/5 no config, o foco começa com o primeiro que existir', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([], { presets: { '40/8': [40, 8, 20] } }) });
  app.irPara('foco');
  assert.match(app.$('#foco').innerHTML, /data-v="40\/8" class="on"/);
  app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
  app.enviar('#formFoco');
  assert.equal(app.ver('S.timer.duracaoMs') / 60000, 40);
});

test('preset retirado do config durante o bloco não trava o registro', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM });
  app.irPara('foco');
  app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
  app.enviar('#formFoco');
  app.arquivos['config.json'] = configCom([], { presets: { '40/8': [40, 8, 20] } });
  await app.clicar('data-act="recarregar"');
  app.avancar(25);
  app.enviar('#formReg');
  assert.equal(app.ver('S.sessoes.length'), 1);
  assert.equal(app.ver('S.timer.fase'), 'pausa');
  assert.equal(app.ver('S.timer.duracaoMs') / 60000, 8);
});

const tarefa = (texto, dia, extra = {}) => ({ id: texto, texto, ctx: 'vida', dia, feito: false, top: false, migracoes: 0, ...extra });
const textos = app => app.ver('S.tarefas.map(t => t.texto)');
const copias = app => Object.keys(app.arquivos).filter(n => n.startsWith('estado-corrompido-'));
const anotar = (app, texto) => { app.$('#ntTexto').value = texto; app.enviar('#novaTarefa') };

test('estado.json salvo com BOM mantém os dados', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: '\uFEFF' + JSON.stringify({ tarefas: [tarefa('antiga', '2026-12-29')] }) });
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(textos(app), ['antiga']);
  assert.deepEqual(copias(app), []);
});

test('estado.json corrompido é copiado antes de o app salvar por cima, com aviso', async () => {
  // cortado no meio, zerado, JSON de outra coisa e campo com o tipo errado
  for (const original of ['\uFEFF{ "tarefas": [{ "texto": "ant', '', '\0\0\0\0', '[]', '{ "tarefas": "nenhuma" }']) {
    const app = await abrir({ agora: TERCA_10H, estado: original });
    assert.match(app.$('#aviso').innerHTML, /class="aviso"><b>Seu estado\.json tem um erro/);
    const [copia, ...resto] = copias(app);
    assert.deepEqual(resto, []);
    assert.match(copia, /^estado-corrompido-[\d-]+\.json$/); // o formato que o lib.rs aceita
    assert.ok(app.$('#aviso').innerHTML.includes(copia));
    assert.equal(app.arquivos[copia], original);

    anotar(app, 'nova');
    assert.deepEqual(JSON.parse(app.arquivos['estado.json']).tarefas.map(t => t.texto), ['nova']);
    assert.equal(app.arquivos[copia], original);
  }
});

test('estado.json que não é UTF-8 é copiado em bytes antes de o app salvar por cima', async () => {
  const original = Uint8Array.from([0x7b, 0xe3, 0x00, 0xff, 0xfe]);
  const app = await abrir({ agora: TERCA_10H, estado: original });
  const [copia, ...resto] = copias(app);
  assert.deepEqual(resto, []);
  assert.equal(app.arquivos[copia], original);
  assert.match(app.$('#aviso').innerHTML, /começando do zero.*UTF-8/);
  assert.ok(app.$('#aviso').innerHTML.includes(copia));

  anotar(app, 'nova');
  assert.deepEqual(JSON.parse(app.arquivos['estado.json']).tarefas.map(t => t.texto), ['nova']);
  assert.equal(app.arquivos[copia], original);
});

test('o aviso aponta a cópia que o Rust escolheu quando já havia uma igual', async () => {
  const copiaExistente = 'estado-corrompido-2026-12-20-080000-2.json';
  const app = await abrir({ agora: TERCA_10H, estado: '{', copiaExistente });
  assert.ok(app.$('#aviso').innerHTML.includes(`O original está em ${copiaExistente}:`));
  assert.deepEqual(copias(app), []);
});

test('sem conseguir copiar o estado.json corrompido, o app não salva por cima dele', async () => {
  const original = '{ "tarefas": [';
  const app = await abrir({ agora: TERCA_10H, estado: original, recusar: nome => nome !== 'estado.json' && nome !== 'config.json' });
  assert.match(app.$('#aviso').innerHTML, /nada será salvo por enquanto\. Para tentar de novo, saia do app pelo ícone da bandeja e abra outra vez\. Motivo: disco cheio</);
  anotar(app, 'nova');
  assert.equal(app.arquivos['estado.json'], original);
});

test('estado.json que não dá para ler não é sobrescrito', async () => {
  const erro = new Error('stream did not contain valid UTF-8');
  const app = await abrir({ agora: TERCA_10H, estado: erro });
  assert.match(app.$('#aviso').innerHTML, /nada será salvo.*valid UTF-8/);
  anotar(app, 'nova');
  assert.equal(app.arquivos['estado.json'], erro);
});

test('falha ao ler o estado.json não é tratada como arquivo corrompido, mesmo que a cópia desse certo', async () => {
  const original = JSON.stringify(backup({ tarefas: [tarefa('antiga', '2026-12-29')] }));
  const app = await abrir({ agora: TERCA_10H, estado: original, falhaLeitura: { 'estado.json': ARQUIVO_PRESO } });
  const aviso = app.$('#aviso').innerHTML;
  assert.match(aviso, /Não consegui ler seu estado\.json.*nada será salvo.*\(os error 32\)/);
  assert.doesNotMatch(aviso, /tem um erro|começando do zero/);
  assert.match(aviso, /Para tentar de novo, saia do app pelo ícone da bandeja e abra outra vez/); // fechar a janela só esconde
  assert.deepEqual(copias(app), []);

  anotar(app, 'nova');
  app.avancar(24 * 60); // a virada do dia também salva
  assert.equal(app.arquivos['estado.json'], original);
});

test('recarregar o config não apaga o aviso do estado.json', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: '{', config: '{' });
  assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro.*Seu estado\.json tem um erro/);
  app.arquivos['config.json'] = configCom([ALMOCO]);
  await app.clicar('data-act="recarregar"');
  assert.doesNotMatch(app.$('#aviso').innerHTML, /config\.json/);
  assert.match(app.$('#aviso').innerHTML, /Seu estado\.json tem um erro/);
});

const FOCO_ATE_10H25 = { fase: 'foco', tarefa: 'escrever', passo: 'abrir', ctx: 'vida', preset: '25/5', som: 'nenhum', iniTs: new Date(TERCA_10H).getTime(), fimTs: new Date(TERCA_10H).getTime() + 25 * 60000, duracaoMs: 25 * 60000, pausado: false };
// Como sai do Exportar dados.
const backup = (extra = {}) => ({ dias: {}, tarefas: [], sessoes: [], inbox: [], youtube: [], timer: null, ultimo: {}, volume: 0.4, lembretes: true, ciclosGpu: [], ...extra });

test('importar dados refaz os lembretes e traz para hoje as tarefas atrasadas', async () => {
  const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO, LEITURA]), estado: { timer: FOCO_ATE_10H25 } });
  assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
  assert.equal(app.alarmes.timer.titulo, 'Bloco de foco concluído');
  app.irPara('ajustes');
  await app.escolherArquivo('#impEstado', JSON.stringify(backup({
    tarefas: [tarefa('atrasada', '2026-12-27')],
    dias: { '2026-12-29': { habitos: { revisao: 'completo' }, campos: {}, lazer: {}, checklist: {}, fechado: false } },
  })));
  assert.deepEqual(app.alertas, []);
  assert.deepEqual(app.ver('S.tarefas.map(t => [t.dia, t.migracoes])'), [['2026-12-29', 1]]);
  assert.equal(app.alarmes.ancora.titulo, 'Ler');
  assert.equal(app.alarmes.timer, undefined);
  assert.deepEqual(JSON.parse(app.arquivos['estado.json']), app.ver('S'));
});

test('importar dados com um bloco de foco em andamento agenda o fim dele', async () => {
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('ajustes');
  await app.escolherArquivo('#impEstado', JSON.stringify(backup({ timer: FOCO_ATE_10H25 })));
  assert.equal(app.alarmes.timer.quandoMs, FOCO_ATE_10H25.fimTs);
});

/** A mensagem do JSON.parse muda entre versões do Node. */
function erroDoJson(texto) { try { JSON.parse(texto) } catch (e) { return e.message } }

test('importar um arquivo que não é backup avisa e não mexe nos dados', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: backup({ tarefas: [tarefa('antiga', '2026-12-29')] }) });
  app.irPara('ajustes');
  const antes = app.ver('S'), salvo = app.arquivos['estado.json'];
  const semCampo = campo => { const b = backup(); delete b[campo]; return JSON.stringify(b) };
  const arquivos = [
    ['{', erroDoJson('{')],
    ['null', 'não é um estado do ritmo'],
    ['5', 'não é um estado do ritmo'],
    ['[]', 'não é um estado do ritmo'],
    ['{}', 'não é um backup do ritmo (falta "dias", "tarefas", "sessoes")'],
    [EXEMPLO, 'não é um backup do ritmo (falta "dias", "tarefas", "sessoes")'],
    [semCampo('dias'), 'não é um backup do ritmo (falta "dias")'],
    [semCampo('sessoes'), 'não é um backup do ritmo (falta "sessoes")'],
    [JSON.stringify(backup({ tarefas: {} })), '"tarefas" não é uma lista'],
    [JSON.stringify(backup({ dias: [] })), '"dias" não é um objeto'],
  ];
  const esperados = [];
  for (const [texto, motivo] of arquivos) {
    await app.escolherArquivo('#impEstado', texto);
    esperados.push('Arquivo inválido: ' + motivo);
    assert.deepEqual(app.alertas, esperados, texto);
    assert.deepEqual(app.ver('S'), antes);
    assert.equal(app.arquivos['estado.json'], salvo);
  }
});

test('importar dados para o som que estiver tocando', async () => {
  for (const som of ['marrom', 'chuva', 'youtube']) {
    const app = await abrir({ agora: TERCA_10H, estado: { ultimo: { som }, youtube: ['aaaaaaaaaaa'] } });
    app.irPara('foco');
    app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
    app.enviar('#formFoco');
    const tocando = () => [...app.tocando, ...(app.$('#yt').innerHTML ? ['youtube'] : [])];
    const antes = ['sino', som === 'youtube' ? 'youtube' : 'ruido'];
    assert.deepEqual(tocando(), antes);

    // Arquivo recusado ou importação cancelada: o bloco segue, com o som.
    app.irPara('ajustes');
    await app.escolherArquivo('#impEstado', '{}');
    app.responder(false);
    await app.escolherArquivo('#impEstado', JSON.stringify(backup()));
    assert.deepEqual(tocando(), antes);

    app.responder(true);
    await app.escolherArquivo('#impEstado', JSON.stringify(backup({ youtube: ['bbbbbbbbbbb'] })));
    assert.deepEqual(tocando(), []);
    assert.equal(app.ver('S.timer'), null);

    // O próximo bloco volta a tocar.
    app.irPara('foco');
    app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
    app.enviar('#formFoco');
    assert.deepEqual(tocando(), antes);
  }
});

const DIA = { habitos: {}, campos: {}, lazer: {}, checklist: {}, fechado: false };
const diaCom = extra => ({ dias: { '2026-12-29': { ...DIA, ...extra } } });
const comecarFoco = app => {
  app.irPara('foco');
  app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
  app.enviar('#formFoco');
};
const SESSAO = { dia: '2026-12-29', ini: 0, minutos: 25, ctx: 'vida', tarefa: 'escrever', passo: 'abrir', resultado: 'ok' };
const CICLO = { inicioMs: 0, fimMs: 1, processos: [] };
const sem = (objeto, campo) => { const o = { ...objeto }; delete o[campo]; return o };

// Cada um destes passava pela checagem e depois quebrava uma tela, mostrava NaN ou perdia o que a pessoa marcasse.
const QUEBRAM = [
  ...[5, 'x', []].map(v => [{ dias: { '2026-12-29': v } }, '"dias.2026-12-29" não é um objeto']),
  [{ dias: { '2026-12-29': {} } }, '"dias.2026-12-29.habitos" não é um objeto'],
  ...['habitos', 'campos', 'lazer', 'checklist'].flatMap(campo => [undefined, null, 5, 'x'].map(v => [diaCom({ [campo]: v }), `"dias.2026-12-29.${campo}" não é um objeto`])),
  ...['habitos', 'campos', 'lazer'].map(campo => [diaCom({ [campo]: [] }), `"dias.2026-12-29.${campo}" não é um objeto`]),
  ...[5, 'x', ''].map(v => [diaCom({ campos: { revisao: v } }), '"dias.2026-12-29.campos.revisao" não é um objeto']),
  ...[{}, [], true].map(v => [diaCom({ campos: { revisao: { 0: 'texto', 1: 2, 2: v } } }), '"dias.2026-12-29.campos.revisao.2" não é um texto nem um número']),
  ...['outro', '', 5, true, {}, ['completo']].map(v => [diaCom({ habitos: { leitura: 'minimo', revisao: v } }), '"dias.2026-12-29.habitos.revisao" não é "completo" nem "minimo"']),
  [{ sessoes: [SESSAO, null] }, '"sessoes[1]" não é um objeto'],
  ...[undefined, '25', 'x', {}].map(v => [{ sessoes: [{ ...SESSAO, minutos: v }] }, '"sessoes[0].minutos" não é um número']),
  ...[['2026-12-29'], {}, { toString: 1 }].map(dia => [{ sessoes: [{ ...SESSAO, dia }] }, '"sessoes[0].dia" não é um texto']),
  ...['ctx', 'tarefa', 'resultado'].map(campo => [{ sessoes: [{ ...SESSAO, [campo]: { toString: 1 } }] }, `"sessoes[0].${campo}" não é um texto`]),
  ...['texto', 'ctx'].map(campo => [{ tarefas: [tarefa('a', '2026-12-29', { [campo]: { toString: 1 } })] }, `"tarefas[0].${campo}" não é um texto`]),
  [{ inbox: [{ texto: { toString: 1 } }] }, '"inbox[0].texto" não é um texto'],
  ...['tarefa', 'ctx', 'preset'].map(campo => [{ ultimo: { [campo]: { toString: 1 } } }, `"ultimo.${campo}" não é um texto`]),
  [{ ultimo: { ciclo: '3' } }, '"ultimo.ciclo" não é um número'],
  [{ ciclosGpu: [5] }, '"ciclosGpu[0]" não é um objeto'],
  [{ ciclosGpu: [{ ...CICLO, processos: ['treino', { toString: 1 }] }] }, '"ciclosGpu[0].processos[1]" não é um texto'],
  ...['tarefa', 'passo', 'ctx', 'preset'].map(campo => [{ timer: { ...FOCO_ATE_10H25, [campo]: ['x'] } }, `"timer.${campo}" não é um texto`]),
  [{ timer: { ...FOCO_ATE_10H25, fimTs: 'x' } }, '"timer.fimTs" não é um número'],
  [{ tarefas: [null] }, '"tarefas[0]" não é um objeto'],
  ...[undefined, 5].map(id => [{ tarefas: [{ ...tarefa('a', '2026-12-29'), id }] }, '"tarefas[0].id" não é um texto']),
  [{ tarefas: [tarefa('a', '2026-12-28', { migracoes: '1' })] }, '"tarefas[0].migracoes" não é um número'],
  ...[['2026-12-01'], {}, { toString: 1 }, 5, true, '', 'amanhã', '01/12/2026', '2026-12-1', '2026-12-01T10:00', '2026-12-01\n'].map(dia => [{ tarefas: [tarefa('a', dia)] }, '"tarefas[0].dia" não é uma data AAAA-MM-DD']),
  [{ inbox: [null] }, '"inbox[0]" não é um objeto'],
  [{ ciclosGpu: [null] }, '"ciclosGpu[0]" não é um objeto'],
  [{ ciclosGpu: [CICLO, sem(CICLO, 'inicioMs')] }, '"ciclosGpu[1].inicioMs" não é um número'],
  [{ ciclosGpu: [sem(CICLO, 'fimMs')] }, '"ciclosGpu[0].fimMs" não é um número'],
  ...[undefined, null, 'x'].map(processos => [{ ciclosGpu: [{ ...CICLO, processos }] }, '"ciclosGpu[0].processos" não é uma lista']),
  ...['0.4', 'alto', null, true, [], -0.1, 1.5].map(volume => [{ volume }, '"volume" não é um número de 0 a 1']),
  [{ timer: sem(FOCO_ATE_10H25, 'iniTs') }, '"timer.iniTs" não é um número'],
  [{ timer: { ...FOCO_ATE_10H25, duracaoMs: 'x' } }, '"timer.duracaoMs" não é um número'],
  [{ timer: { ...FOCO_ATE_10H25, pausado: true } }, '"timer.restante" não é um número'],
  // Número finito, mas que não cabe na data ou na conta em que é usado.
  ...[1e300, -1e300, 8.64e15 + 1].flatMap(v => [
    ...['inicioMs', 'fimMs'].map(campo => [{ ciclosGpu: [{ ...CICLO, [campo]: v }] }, `"ciclosGpu[0].${campo}" não cabe em uma data: número fora do limite`]),
    ...['iniTs', 'fimTs'].map(campo => [{ timer: { ...FOCO_ATE_10H25, [campo]: v } }, `"timer.${campo}" não cabe em uma data: número fora do limite`]),
    [{ timer: { ...FOCO_ATE_10H25, pausado: true, restante: v } }, '"timer.restante" não cabe em uma data: número fora do limite'],
  ]),
  // O restante é uma duração, somada ao agora: o maior instante cabe sozinho em um Date, e como duração não.
  [{ timer: { ...FOCO_ATE_10H25, pausado: true, restante: 8.64e15 } }, '"timer.restante" não cabe em uma data: número fora do limite'],
  [{ sessoes: [SESSAO, { ...SESSAO, minutos: 1e308 }, { ...SESSAO, minutos: 1e308 }] }, '"sessoes" não tem uma soma de minutos finita'],
];

test('importar um backup malformado por dentro diz o campo e não mexe nos dados', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: backup({ tarefas: [tarefa('antiga', '2026-12-29')] }) });
  app.irPara('ajustes');
  const antes = app.ver('S'), salvo = app.arquivos['estado.json'], esperados = [];
  for (const [extra, motivo] of QUEBRAM) {
    await app.escolherArquivo('#impEstado', JSON.stringify(backup(extra)));
    esperados.push('Arquivo inválido: ' + motivo);
    assert.deepEqual(app.alertas, esperados, JSON.stringify(extra));
    assert.deepEqual(app.ver('S'), antes);
    assert.equal(app.arquivos['estado.json'], salvo);
  }
});

test('estado.json malformado por dentro é copiado, com o campo no aviso, e o app abre', async () => {
  for (const [extra, motivo] of QUEBRAM) {
    const original = JSON.stringify(extra);
    const app = await abrir({ agora: TERCA_10H, estado: original });
    const aviso = app.$('#aviso').innerHTML.replaceAll('&quot;', '"');
    assert.ok(aviso.includes('começando do zero') && aviso.includes(motivo), `${original}: ${aviso}`);
    assert.equal(app.arquivos[copias(app)[0]], original);
    anotar(app, 'nova');
    assert.deepEqual(JSON.parse(app.arquivos['estado.json']).tarefas.map(t => t.texto), ['nova']);
  }
});

test('o que é estranho mas não quebra continua aceito', async () => {
  const REGISTRO = { ...FOCO_ATE_10H25, fase: 'registro' };
  const casos = [
    { dias: { '2026-12-29': null } }, // dia() recria
    diaCom({ checklist: [true], campos: { revisao: ['texto'], leitura: null }, habitos: { revisao: null, leitura: 'minimo' } }),
    { dias: { '2026-12-29': sem(DIA, 'fechado') } },
    { sessoes: [{}, 5, sem(SESSAO, 'dia'), sem(sem(SESSAO, 'tarefa'), 'resultado')] },
    { sessoes: [{ ...SESSAO, minutos: null }, SESSAO] }, // um NaN antigo é salvo como null
    { tarefas: [{}, 5, { id: 'x', dia: '2026-12-29' }, sem(tarefa('a', '2026-12-29'), 'migracoes')] },
    { tarefas: [tarefa('a', null)] }, // como sem dia: nunca aparece
    { tarefas: [tarefa('a', '2026-02-31'), tarefa('b', 'NaN-NaN-NaN')] }, // a segunda é o que o próprio app grava com um tarefaEmDias que não é número
    { inbox: [{}, 5], youtube: [null, 5] },
    { ciclosGpu: [{ ...CICLO, inicioMs: null }] },
    ...['x', {}, 0].map(timer => ({ timer })), // sai calado na carga
    { timer: sem(FOCO_ATE_10H25, 'fimTs') },
    { timer: sem(REGISTRO, 'fimTs') },
    { timer: { ...sem(FOCO_ATE_10H25, 'iniTs'), fase: 'pausa' } },
  ];
  for (const extra of casos) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO, LIVRE], { habitos: ['revisao'], checklistNoite: ['Alarme'] }), estado: extra });
    app.emitir('sistema', [amostra(16e9, { ponto: 'C:', livre: 25, total: 100 }), false]);
    assert.equal(app.$('#aviso').innerHTML, '', JSON.stringify(extra));
    for (const aba of ['hoje', 'foco', 'semana', 'fechamento', 'sistema', 'ajustes']) {
      app.irPara(aba);
      assert.doesNotMatch(app.$('#' + aba).innerHTML, /NaN|Invalid Date/, `${aba}: ${JSON.stringify(extra)}`);
    }
    await app.escolherArquivo('#impEstado', JSON.stringify(backup(extra)));
    assert.deepEqual(app.alertas, [], JSON.stringify(extra));
  }
});

test('id do YouTube que o app não geraria não vira marcação nem endereço', async () => {
  const bom = 'aB3_-x9ZkQ0';
  const hostis = ['"><img src=x onerror=alert(1)>', '" onload="alert(1)', "'><b>", `${bom}"`, `${bom}?x=`, '../../watch', '//exemplo.test/', `${bom}\n`, 'curto', '', 5, null, [bom], { id: bom }];
  const conferir = app => {
    assert.equal(app.$('#aviso').innerHTML, '');
    assert.deepEqual(app.ver('S.youtube'), [bom]);
    app.irPara('ajustes');
    const lista = app.$('#ajustes').innerHTML.match(/<form id="formYt".*?<\/form>(.*?)<h2>Backup/s)[1];
    assert.equal(lista.match(/data-act="ytDel"/g).length, 1);
    assert.doesNotMatch(lista, /<img|<b>|onload|onerror|exemplo\.test/);
  };
  const youtube = [...hostis, bom, ...hostis];
  conferir(await abrir({ agora: TERCA_10H, estado: { youtube } }));
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('ajustes');
  await app.escolherArquivo('#impEstado', JSON.stringify(backup({ youtube })));
  assert.deepEqual(app.alertas, []);
  conferir(app);

  // Só hostis: o foco começa sem vídeo.
  for (const id of hostis) {
    const app = await abrir({ agora: TERCA_10H, estado: { youtube: [id], ultimo: { som: 'youtube' } } });
    comecarFoco(app);
    assert.equal(app.$('#yt').innerHTML, '', JSON.stringify(id));
  }
});

test('id estranho que chegue à memória sai escapado nos Ajustes e no vídeo', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: { ultimo: { som: 'youtube' } } });
  app.ver(`S.youtube = ['"><img src=x>']`);
  app.irPara('ajustes');
  assert.match(app.$('#ajustes').innerHTML, /&quot;&gt;&lt;img src=x&gt;/);
  comecarFoco(app);
  assert.match(app.$('#yt').innerHTML, /^<iframe src="[^"<>]*" allow="[^"<>]*" referrerpolicy="[^"<>]*"><\/iframe>$/);
});

test('o vídeo sorteado é o da lista', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: { youtube: ['aB3_-x9ZkQ0'], ultimo: { som: 'youtube' } } });
  comecarFoco(app);
  assert.match(app.$('#yt').innerHTML, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/aB3_-x9ZkQ0\?autoplay=1&(amp;)?loop=1&(amp;)?playlist=aB3_-x9ZkQ0&/);
});

test('volume nos extremos do controle é aceito, e sem volume vale o padrão', async () => {
  for (const [extra, esperado] of [[{ volume: 0 }, 0], [{ volume: 1 }, 1], [{}, 0.4]]) {
    const app = await abrir({ agora: TERCA_10H, estado: extra });
    assert.equal(app.$('#aviso').innerHTML, '');
    assert.equal(app.ver('S.volume'), esperado);
  }
  // 1e999 vira Infinity no JSON.parse
  const app = await abrir({ agora: TERCA_10H, estado: '{ "volume": 1e999 }' });
  assert.match(app.$('#aviso').innerHTML, /volume&quot; não é um número de 0 a 1/);
});

test('importar um backup volta a salvar quando o estado.json estava com problema', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: new Error('stream did not contain valid UTF-8') });
  app.irPara('ajustes');
  await app.escolherArquivo('#impEstado', JSON.stringify(backup({ tarefas: [tarefa('do backup', '2026-12-29')] })));
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(JSON.parse(app.arquivos['estado.json']).tarefas.map(t => t.texto), ['do backup']);
});

test('fechamento.rotina que não existe é apontada como erro do config', async () => {
  const app = await abrir({ agora: TERCA_10H, config: configCom([], { fechamento: { rotina: 'revisão' } }) });
  assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro.*fechamento: rotina &quot;revisão&quot; não existe/);
  app.irPara('fechamento');
  assert.match(app.$('#fechamento').innerHTML, /Fechar o dia/);
});

test('rotina sem passos abre e pode ser concluída', async () => {
  for (const passos of [[], undefined]) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([], { rotinas: { agua: { nome: 'Água', minimo: 'Um gole.', passos } } }) });
    assert.equal(app.$('#aviso').innerHTML, '');
    await app.clicar('data-act="abrirRotina" data-r="agua"');
    assert.match(app.$('#modal').innerHTML, /Água.*Um gole\..*data-m="completo"/s);
    assert.doesNotMatch(app.$('#modal').innerHTML, /data-m="prox"/);
    app.clicarModal('completo');
    assert.equal(app.ver('dia(hoje()).habitos.agua'), 'completo');
  }
});

test('presets vazio usa as durações padrão', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([], { presets: {} }) });
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(await pausas(app, 1), [5]);
});

test('preset sem foco ou sem pausa em minutos é apontado como erro do config', async () => {
  for (const valor of [[], [25], [0, 5], ['x', 5], [25, 'x'], [25, 5, 'x'], null, 25]) {
    const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([], { presets: { '25/5': [25, 5, 15], curto: valor } }) });
    assert.match(app.$('#aviso').innerHTML, /Seu config\.json tem um erro.*presets\.curto: use \[foco, pausa, pausa longa\] em minutos/, JSON.stringify(valor));
    assert.deepEqual(await pausas(app, 1), [5]);
  }
});

test('durações escritas como texto continuam aceitas', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([], { presets: { '25/5': ['25', '5', '15'] } }) });
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.deepEqual(await pausas(app, 4), [5, 5, 5, 15]);
});

const amostra = (vramTotal, disco) => ({
  ts: 0, gpuErro: null, cpu: 10, ramUsada: 8e9, ramTotal: 32e9, discos: [disco],
  gpus: [{ nome: 'GPU', uso: 0, usoMemoria: 0, vramUsada: 0, vramTotal, temperatura: null, potenciaW: null, limiteW: null, clockSm: null, clockMemoria: null, ventoinha: null, processos: [], outrosProcessos: 0 }],
});

test('monitor desenha zero quando a VRAM ou o disco vêm com total 0', async () => {
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('sistema');
  for (let i = 0; i < 2; i++) app.emitir('sistema', [amostra(0, { ponto: 'E:', livre: 0, total: 0 }), false]);
  const html = app.$('#sistema').innerHTML;
  assert.match(html, /data-spark="vram0"/);
  assert.doesNotMatch(html, /NaN|Infinity/);
  assert.match(html, /E:.*?width:0%;background:var\(--acento\)/s);
});

test('monitor mostra quanto do disco está ocupado e destaca o quase cheio', async () => {
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('sistema');
  app.emitir('sistema', [amostra(16e9, { ponto: 'C:', livre: 25, total: 100 }), false]);
  assert.match(app.$('#sistema').innerHTML, /C:.*?width:75%;background:var\(--acento\)/s);
  app.emitir('sistema', [amostra(16e9, { ponto: 'C:', livre: 5, total: 100 }), false]);
  assert.match(app.$('#sistema').innerHTML, /C:.*?width:95%;background:var\(--alerta\)/s);
});

test('monitor desenha zero quando a RAM vem com total 0', async () => {
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('sistema');
  for (const ramUsada of [0, 8e9]) {
    app.emitir('sistema', [{ ...amostra(16e9, { ponto: 'C:', livre: 25, total: 100 }), ramUsada, ramTotal: 0 }, false]);
    const html = app.$('#sistema').innerHTML;
    assert.doesNotMatch(html, /NaN|Infinity/);
    assert.match(html, />RAM<.*?width:0%;background:var\(--acento\)/s);
  }
});

test('ciclo de GPU que termina antes de começar aparece com duração zero', async () => {
  const inicioMs = new Date(TERCA_10H).getTime();
  const app = await abrir({ agora: TERCA_10H });
  app.irPara('sistema');
  app.emitir('sistema', [amostra(16e9, { ponto: 'C:', livre: 25, total: 100 }), false]);
  const duracao = () => app.$('#sistema').innerHTML.match(/Treinos longos detectados.*?· ([^<]*)</s)[1];
  app.emitir('gpu-ciclo', { inicioMs, fimMs: inicioMs - 90 * 60000, processos: [] });
  assert.equal(duracao(), '0 min');
  app.emitir('gpu-ciclo', { inicioMs, fimMs: inicioMs + 90 * 60000, processos: [] });
  assert.equal(duracao(), '1 h 30');
});

test('o preset escolhido vale mesmo sem ser o primeiro da lista', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: { ultimo: { som: 'nenhum', preset: '50/10', ciclo: 2, cicloDia: '2026-12-29' } } });
  for (const pausa of [10, 20]) {
    app.irPara('foco');
    assert.match(app.$('#foco').innerHTML, /data-v="50\/10" class="on"/);
    app.$('#fTarefa').value = 'escrever'; app.$('#fPasso').value = 'abrir o arquivo';
    app.enviar('#formFoco');
    assert.equal(app.ver('S.timer.duracaoMs') / 60000, 50);
    app.avancar(50);
    app.enviar('#formReg');
    assert.equal(app.ver('S.timer.duracaoMs') / 60000, pausa);
    app.avancar(pausa);
  }
});

test('lazer já gravado com chave numérica continua marcado', async () => {
  const dias = { '2026-12-29': { habitos: {}, campos: {}, lazer: { 1: true }, checklist: {}, fechado: false } };
  const app = await abrir({ agora: TERCA_10H, config: configCom([ALMOCO, LIVRE]), estado: { dias } });
  assert.match(botaoLazer(app, 'Livre'), /aconteceu ✓$/);
  assert.equal(lazerDaSemana(app), '1');
  app.irPara('hoje');
  await app.clicar(botaoLazer(app, 'Livre'));
  assert.match(botaoLazer(app, 'Livre'), /aconteceu\?$/);
  assert.equal(lazerDaSemana(app), '0');
});

test('eventos de lazer e blocos da semana nas mesmas posições não se confundem', async () => {
  const semana = ['Um', 'Dois', 'Três', 'Quatro'].map((titulo, i) => ({ ...LIVRE, ini: `${16 + i}:00`, fim: `${17 + i}:00`, titulo }));
  const eventos = ['Show', 'Jogo'].map((titulo, i) => ({ ...DENTISTA, ini: `1${2 + i}:00`, fim: `1${3 + i}:00`, titulo, ctx: 'lazer', lazer: true }));
  const todos = [...semana, ...eventos].map(x => x.titulo);
  for (const marcado of todos) {
    const app = await abrir({ agora: TERCA_10H, config: configCom(semana, { eventos }) });
    await app.clicar(botaoLazer(app, marcado));
    assert.deepEqual(todos.filter(t => /✓$/.test(botaoLazer(app, t))), [marcado]);
    assert.equal(lazerDaSemana(app), '1');
  }
});

// Fecha atributo com qualquer aspa, abre um elemento e traz uma entidade que tem de aparecer como foi escrita.
const HOSTIL = `"'><i data-x=1>&lt;b`;
const INOFENSIVO = 'inofensivo';
/** Com o valor hostil, o HTML tem as mesmas tags e atributos que com um inofensivo, e o valor aparece literal. */
async function naoViraMarcacao(montar) {
  const bom = lerHtml(await montar(INOFENSIVO)), hostil = lerHtml(await montar(HOSTIL));
  assert.ok(bom.valores.some(v => v.includes(INOFENSIVO)), 'o valor não chegou à tela');
  assert.deepEqual(hostil.tags, bom.tags);
  assert.deepEqual(hostil.valores, bom.valores.map(v => v.replaceAll(INOFENSIVO, () => HOSTIL)));
}
/** HTML de cada aba, na ordem pedida. */
const telas = (app, ...abas) => abas.map(aba => { app.irPara(aba); return app.$('#' + aba).innerHTML }).join('');

test('id de tarefa não vira marcação, e os botões continuam achando a tarefa', async () => {
  const abrirCom = id => abrir({ agora: TERCA_10H, config: configCom([]), estado: { tarefas: [
    tarefa('nova', '2026-12-29', { id: `${id}-a` }), tarefa('adiada', '2026-12-29', { id: `${id}-b`, migracoes: 3 }),
  ] } });
  await naoViraMarcacao(async id => telas(await abrirCom(id), 'hoje', 'fechamento'));

  const app = await abrirCom(HOSTIL);
  const botoes = app.$('#hoje').innerHTML.match(/<button class="caixa[^>]*data-act="feito"[^>]*>/g);
  await app.clicar(botoes[1]);
  assert.deepEqual(app.ver('S.tarefas.map(t => t.feito)'), [false, true]);
});

test('contagem de adiamentos estranha que chegue à memória não vira marcação', async () => {
  await naoViraMarcacao(async migracoes => {
    const app = await abrir({ agora: TERCA_10H, config: configCom([]), estado: { tarefas: [tarefa('antiga', '2026-12-01')] } });
    app.ver(`S.tarefas[0].migracoes = ${JSON.stringify(migracoes)}`);
    return telas(app, 'hoje', 'fechamento');
  });
});

test('estado de hábito estranho que chegue à memória não vira marcação na Semana', async () => {
  await naoViraMarcacao(async valor => {
    const app = await abrir({ agora: TERCA_10H, config: configCom([REVISAO], { habitos: ['revisao'] }), estado: diaCom({}) });
    app.ver(`S.dias['2026-12-29'].habitos.revisao = ${JSON.stringify(valor)}`);
    return telas(app, 'hoje', 'semana');
  });
});

test('texto guardado onde hoje há um contador conta como zero e não vira marcação', async () => {
  // Acontece sem ninguém mexer no estado: basta trocar a ordem dos passos no config.
  const config = configCom([], { rotinas: { oracao: { nome: 'Oração', passos: [{ t: 'contador', rotulo: 'Contas', alvo: 3 }] } } });
  const abrirCom = async valor => {
    const app = await abrir({ agora: TERCA_10H, config, estado: diaCom({ campos: { oracao: { 0: valor } } }) });
    assert.equal(app.$('#aviso').innerHTML, '');
    await app.clicar('data-act="abrirRotina" data-r="oracao"');
    return app;
  };
  const zero = (await abrirCom(0)).$('#modal').innerHTML;
  assert.match(zero, /Contas: 0 de 3/);
  for (const valor of [HOSTIL, 'texto', '5', '', null]) {
    const app = await abrirCom(valor);
    assert.equal(app.$('#modal').innerHTML, zero, String(valor));
    app.clicarModal('mais');
    assert.match(app.$('#modal').innerHTML, /Contas: 1 de 3/, String(valor));
    const outro = await abrirCom(valor);
    outro.clicarModal('completo');
    assert.equal(outro.ver('dia(hoje()).habitos.oracao'), 'minimo', String(valor));
  }
  const cheio = await abrirCom(2);
  cheio.clicarModal('mais');
  assert.match(cheio.$('#modal').innerHTML, /Contas: 3 de 3/);
  cheio.clicarModal('completo');
  assert.equal(cheio.ver('dia(hoje()).habitos.oracao'), 'completo');
});

/** Troca direto na memória o que a carga recusaria no timer. */
const trocarTimer = (app, extra) => app.ver(`Object.assign(S.timer, ${JSON.stringify(extra)})`);

test('fase desconhecida do timer que chegue à memória não vira marcação no Foco', async () => {
  for (const extra of [{ pausado: true, restante: 60000 }, { pausado: false }])
    await naoViraMarcacao(async fase => {
      const app = await abrir({ agora: TERCA_10H, estado: { timer: FOCO_ATE_10H25 } });
      trocarTimer(app, { ...extra, fase });
      return telas(app, 'foco', 'hoje');
    });
});

/** Troca direto na memória o que a carga recusaria nos passos da primeira rotina: o escape da tela é a segunda barreira. */
const trocarPassos = (app, trocas) => app.ver(`Object.entries(${JSON.stringify(trocas)}).forEach(([i, x]) => Object.assign(Object.values(CONFIG.rotinas)[0].passos[i], x))`);

// Config em que toda chave e todo valor que aparece na tela traz `v`. As metas, que são conta, também.
const configCheio = v => configCom([], {
  contextos: { [`${v}-ctx`]: { nome: `${v}-nome`, metaHoras: `${v}-horas` }, [`${v}-lazer`]: { nome: 'Lazer', metaBlocos: `${v}-blocos` } },
  rotinas: { [`${v}-rot`]: { nome: `${v}-rotina`, minimo: `${v}-minimo`, passos: [
    { t: 'timer', titulo: `${v}-timer`, dica: `${v}-dica`, min: 5 },
    { t: 'contador', rotulo: `${v}-contador`, alvo: 3 },
  ] } },
  habitos: [`${v}-rot`], fechamento: { rotina: `${v}-rot` }, checklistNoite: [`${v}-check`],
  presets: { [`${v}-preset`]: [25, 5, 15] },
  semana: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [
    { ini: '09:00', fim: '11:00', titulo: `${v}-foco`, ctx: `${v}-ctx`, foco: true },
    { ini: '12:00', fim: '13:00', titulo: `${v}-roteiro`, ctx: `${v}-ctx`, rotina: `${v}-rot` },
    { ini: '14:00', fim: '15:00', titulo: `${v}-livre`, ctx: `${v}-lazer`, lazer: true },
  ]])),
});

test('chaves, rótulos e números do config não viram marcação', async () => {
  for (const agora of [TERCA_10H, '2026-12-29T12:30:00', '2026-12-29T13:30:00'])
    await naoViraMarcacao(async v => {
      const app = await abrir({ agora, config: configCheio(v), estado: { sessoes: [{ ...SESSAO, ctx: `${v}-ctx` }] } });
      assert.equal(app.$('#aviso').innerHTML, '');
      trocarPassos(app, { 0: { min: `${v}-min` }, 1: { alvo: `${v}-alvo` } });
      let html = telas(app, 'hoje', 'foco', 'semana', 'fechamento');
      await app.clicar(app.$('#fechamento').innerHTML.match(/<button[^>]*data-act="abrirRotina"[^>]*>/)[0]);
      html += app.$('#modal').innerHTML;
      app.clicarModal('prox');
      return html + app.$('#modal').innerHTML;
    });
});

test('contexto, rotina e preset com nome estranho continuam funcionando pelos botões', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCheio(HOSTIL) });
  const botao = (act, v = '') => app.$('#hoje').innerHTML.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*${v}[^>]*>`))[0];
  await app.clicar(botao('habito', 'data-v="completo"'));
  assert.equal(app.ver('dia(hoje()).habitos')[`${HOSTIL}-rot`], 'completo');
  await app.clicar(botao('focarCtx'));
  assert.equal(app.ver('S.ultimo.ctx'), `${HOSTIL}-ctx`);
  assert.equal(app.ver('formFoco.preset'), `${HOSTIL}-preset`);
  comecarFoco(app);
  assert.equal(app.ver('S.timer.duracaoMs') / 60000, 25);
});

const configComCor = cor => configCom([ALMOCO], { contextos: { vida: { nome: 'Vida', cor } } });
const corDoAlmoco = app => { app.irPara('hoje'); return app.$('#hoje').innerHTML.match(/class="ponto" style="background:([^"]*)"><\/span><\/span>/)[1] };

const CORES_BOAS = ['#3b82f6', '#3B82F6', '#abc', '#abcd', '#3b82f680'];
const CORES_RUINS = [{ toString: 1 }, HOSTIL, '#abc;position:fixed', 'url(//exemplo.test/x)', 'red', 'rgb(1,2,3)', '3b82f6', '#12', '#12345', '#abcdeg', '#3b82f6\n', 5, 0, true, false, {}, ['#3b82f6']];

test('cor em hexadecimal é usada como está, e sem cor vale a padrão', async () => {
  for (const [cor, esperada] of [...CORES_BOAS.map(c => [c, c]), ...[undefined, null, ''].map(c => [c, '#9ca3af'])]) {
    const app = await abrir({ agora: TERCA_10H, config: configComCor(cor) });
    assert.equal(app.$('#aviso').innerHTML, '', String(cor));
    assert.equal(corDoAlmoco(app), esperada);
  }
});

test('cor fora do formato cai na padrão com aviso, sem perder o resto do config nem mexer no arquivo', async () => {
  for (const cor of CORES_RUINS) {
    const config = configComCor(cor), mostrado = typeof cor === 'string' ? `"${cor}"` : JSON.stringify(cor);
    const conferir = app => {
      const { tags, valores } = lerHtml(app.$('#aviso').innerHTML);
      assert.deepEqual(tags, ['div class', 'b', '/b', '/div'], config);
      assert.match(valores.join(''), /Seu config\.json tem um erro, usando a cor padrão.*contextos\.vida\.cor/);
      assert.ok(valores.join('').includes(`contextos.vida.cor: ${mostrado} não é`), config);
      assert.equal(corDoAlmoco(app), '#9ca3af');
      assert.deepEqual(app.ver('blocosDe(hoje()).map(x => x.titulo)'), ['Almoço']); // o config é o da pessoa, não o exemplo
      assert.equal(app.arquivos['config.json'], config);
    };
    conferir(await abrir({ agora: TERCA_10H, config }));

    const app = await abrir({ agora: TERCA_10H });
    app.irPara('ajustes');
    await app.escolherArquivo('#impConfig', config);
    conferir(app);
    app.arquivos['config.json'] = configComCor('#3b82f6');
    await app.clicar('data-act="recarregar"');
    assert.equal(app.$('#aviso').innerHTML, '');
    assert.equal(corDoAlmoco(app), '#3b82f6');
  }
});

test('sem conseguir criar o config de exemplo na primeira execução, o aviso não fala em erro no arquivo', async () => {
  let cheio = true;
  const app = await abrir({ agora: TERCA_10H, config: null, recusar: nome => nome === 'config.json' && cheio });
  const aviso = app.$('#aviso').innerHTML;
  assert.match(aviso, /Não consegui criar o config\.json de exemplo.*usando o padrão em memória.*disco cheio/);
  assert.doesNotMatch(aviso, /tem um erro/);
  assert.equal(app.ver('blocoAtual().atual.titulo'), 'Trabalho profundo');
  assert.equal(app.arquivos['config.json'], null);

  cheio = false;
  await app.clicar('data-act="recarregar"');
  assert.equal(app.$('#aviso').innerHTML, '');
  assert.equal(app.arquivos['config.json'], EXEMPLO);
});

/** Abre o app com um valor de `m(nome)` em cada campo de texto livre do config, do estado e do monitor,
    passa por todas as telas e devolve o HTML de cada uma. `timerEmMemoria` entra só depois da carga, que o recusaria. */
async function percorrer(m, agora, timer, timerEmMemoria) {
  const rotina = {
    nome: m('rotina.nome'), minimo: m('rotina.minimo'), passos: [
      { t: 'texto', titulo: m('texto.titulo'), corpo: m('texto.corpo') },
      { t: 'timer', titulo: m('timer.titulo'), dica: m('timer.dica'), min: 5 },
      { t: 'campo', rotulo: m('campo.rotulo'), tarefaEmDias: 1, prefixoTarefa: m('campo.prefixo'), ctxTarefa: m('campo.ctx') },
      { t: 'contador', rotulo: m('contador.rotulo'), alvo: 3 },
      { t: 'lista_do_dia', titulo: m('lista.titulo'), porDia: Array(7).fill(m('lista.nome')), listas: { [m('lista.nome')]: [m('lista.item')] } },
      { t: 'copiar', titulo: m('copiar.titulo') },
      { t: m('passo.t') },
    ],
  };
  const config = configCom([
    { ini: '09:00', fim: '11:00', titulo: m('foco.titulo'), ctx: m('ctx'), foco: true },
    { ini: '12:00', fim: '13:00', titulo: m('roteiro.titulo'), ctx: m('ctx'), rotina: m('rotina') },
    { ini: '14:00', fim: '15:00', titulo: m('lazer.titulo'), ctx: m('ctxLazer'), lazer: true },
  ], {
    contextos: {
      [m('ctx')]: { nome: m('ctx.nome'), cor: m('ctx.cor'), metaHoras: m('ctx.metaHoras') },
      [m('ctxLazer')]: { nome: m('ctxLazer.nome'), metaBlocos: m('ctxLazer.metaBlocos') },
    },
    rotinas: { [m('rotina')]: rotina }, habitos: [m('rotina')], fechamento: { rotina: m('rotina') },
    presets: { [m('preset')]: [25, 5] }, checklistNoite: [m('checklist')],
    eventos: [{ data: '2026-12-29', ini: '16:00', fim: '17:00', titulo: m('evento.titulo'), ctx: m('ctxLazer'), lazer: true }],
  });
  const estado = backup({
    tarefas: [
      tarefa(m('tarefa.texto'), '2026-12-29', { id: m('tarefa.id'), ctx: m('tarefa.ctx') }),
      tarefa(m('adiada.texto'), '2026-12-29', { id: m('adiada.id'), migracoes: 3 }),
      tarefa(m('migrada.texto'), '2026-12-01', { id: m('migrada.id') }),
      tarefa(m('amanha.texto'), '2026-12-30', { top: true }),
    ],
    sessoes: [{ ...SESSAO, ctx: m('sessao.ctx'), tarefa: m('sessao.tarefa'), passo: m('sessao.passo'), resultado: m('sessao.resultado') }],
    inbox: [{ texto: m('inbox.texto'), ts: m('inbox.ts') }],
    youtube: [m('youtube'), 'aB3_-x9ZkQ0'],
    ultimo: { tarefa: m('ultimo.tarefa'), passo: m('ultimo.passo'), ctx: m('ultimo.ctx'), preset: m('ultimo.preset'), som: 'youtube' },
    ciclosGpu: [{ ...CICLO, processos: [m('ciclo.processo')] }],
    dias: {
      [m('dias.chave')]: DIA,
      '2026-12-29': {
        habitos: { [m('rotina')]: 'minimo' }, lazer: { [m('lazer.chave')]: m('lazer.valor') }, checklist: [m('checklist.valor')], fechado: m('fechado'),
        campos: { [m('rotina')]: { 2: m('campo.valor'), 3: m('contador.valor') } },
      },
    },
    timer: timer && { ...FOCO_ATE_10H25, tarefa: m('timer.tarefa'), passo: m('timer.passo'), ctx: m('timer.ctx'), preset: m('timer.preset'), som: m('timer.som'), ...timer(m) },
  });
  const app = await abrir({ agora, config, estado });
  trocarPassos(app, { 1: { min: m('timer.min') }, 3: { alvo: m('contador.alvo') } });
  if (timerEmMemoria) trocarTimer(app, timerEmMemoria(m));
  app.ver(`S.tarefas[2].migracoes = ${JSON.stringify(m('migrada.migracoes'))}`);
  const gpu = { nome: m('gpu.nome'), uso: 90, processos: [{ nome: m('gpu.processo'), pid: 1, vram: null }] };
  const leitura = amostra(16e9, { ponto: m('disco.ponto'), livre: 25, total: 100 });
  app.emitir('sistema', [{ ...leitura, gpus: [{ ...leitura.gpus[0], ...gpu }] }, false]);

  const vistas = [];
  const ver = sel => vistas.push([sel, app.$(sel).innerHTML]);
  const abas = ['hoje', 'foco', 'semana', 'fechamento', 'sistema', 'ajustes'];
  ver('#aviso');
  for (const aba of abas) { app.irPara(aba); ver('#' + aba) }
  app.irPara('fechamento');
  await app.clicar(app.$('#fechamento').innerHTML.match(/<button[^>]*data-act="abrirRotina"[^>]*>/)[0]);
  for (const passo of rotina.passos) {
    ver('#modal');
    if (passo.t === 'campo') app.$('#mCampo').value = m('campo.digitado');
    app.clicarModal(passo === rotina.passos.at(-1) ? 'completo' : 'prox');
  }
  for (const aba of abas) { app.irPara(aba); ver('#' + aba) } // o que foi digitado virou tarefa
  if (!timer) { comecarFoco(app); ver('#yt'); ver('#foco') }
  app.emitir('sistema', [{ ...leitura, gpus: [], gpuErro: m('gpu.erro') }, false]);
  app.irPara('sistema'); ver('#sistema');

  // Um estado e um config recusados levam o nome do campo para o aviso.
  const recusado = await abrir({ agora, config: configCom([{ ...ALMOCO, ctx: m('recusado.ctx') }]), estado: { dias: { [m('recusado.dia')]: 5 } } });
  vistas.push(['#aviso', recusado.$('#aviso').innerHTML]);
  const passoRecusado = await abrir({ agora, config: configCom([], { rotinas: { [m('recusada.rotina')]: { passos: 5 } } }) });
  vistas.push(['#aviso', passoRecusado.$('#aviso').innerHTML]);
  return vistas;
}

test('varredura: nenhum texto livre do config ou do estado vira marcação em nenhuma tela', async () => {
  const nomes = new Set(), vistos = new Set();
  const hostil = nome => `"'><i data-x=${nome}>&lt;`;
  const marcar = nome => { nomes.add(nome); return hostil(nome) };
  const cenas = [
    [TERCA_10H], ['2026-12-29T12:30:00'], ['2026-12-29T13:30:00'], ['2026-12-29T14:30:00'],
    [TERCA_10H, () => ({})],
    [TERCA_10H, () => ({ pausado: true, restante: 60000 })],
    [TERCA_10H, () => ({ fase: 'pausa' })],
    [TERCA_10H, () => ({ fase: 'registro' })],
    [TERCA_10H, () => ({}), m => ({ fase: m('timer.fase'), pausado: m('timer.pausado'), restante: 60000 })],
  ];
  for (const cena of cenas) {
    const sujas = await percorrer(marcar, ...cena), limpas = await percorrer(nome => `«${nome}»`, ...cena);
    for (const [i, [tela, html]] of sujas.entries()) {
      const onde = `${tela}, cena ${cenas.indexOf(cena)}`, suja = lerHtml(html), limpa = lerHtml(limpas[i][1]);
      assert.doesNotMatch(html, /<i\b|><i data-x/, onde);
      assert.deepEqual(suja.tags, limpa.tags, onde);
      // Cada marcador aparece exatamente onde o texto inofensivo apareceria, como foi escrito.
      assert.deepEqual(suja.valores, limpa.valores.map(v => v.replace(/«([\w.]+)»/g, (_, nome) => hostil(nome))), onde);
      for (const v of suja.valores) for (const [, nome] of v.matchAll(/<i data-x=([\w.]+)>/g)) vistos.add(nome);
    }
  }
  // O que não chega à tela: serve só de chave, comparação ou liga/desliga, ou foi descartado na carga.
  // Se um campo destes passar a aparecer, ou se outro deixar de ser exercitado, esta lista acusa.
  assert.deepEqual([...nomes].filter(n => !vistos.has(n)).sort(), [
    'campo.ctx', 'checklist.valor', 'contador.valor', 'copiar.titulo', 'dias.chave', 'fechado', 'inbox.ts',
    'lazer.chave', 'lazer.valor', 'passo.t', 'sessao.passo', 'tarefa.ctx', 'timer.ctx', 'timer.pausado',
    'timer.preset', 'timer.som', 'ultimo.ctx', 'ultimo.passo', 'ultimo.preset', 'youtube',
  ]);
});

// Nomes que todo objeto comum já herda: usados como chave, encontram o que ninguém escreveu.
const HERDADOS = ['constructor', 'toString', 'hasOwnProperty', '__proto__'];

test('sessão com contexto de nome herdado entra na conta da Semana', async () => {
  for (const ctx of HERDADOS) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([]), estado: { sessoes: [{ ...SESSAO, ctx, minutos: 30 }, { ...SESSAO, ctx, minutos: 60 }] } });
    app.irPara('semana');
    assert.match(app.$('#semana').innerHTML, new RegExp(`</span>${ctx}: 1\\.5 h de foco<`), ctx);
  }
});

test('preset lembrado com nome herdado cai no primeiro do config', async () => {
  for (const preset of HERDADOS) {
    const app = await abrir({ agora: TERCA_10H, estado: { ultimo: { som: 'nenhum', preset } } });
    assert.deepEqual(await pausas(app, 1), [5], preset);
    // Preset do bloco em andamento, que a pausa consulta.
    const outro = await abrir({ agora: TERCA_10H, estado: { ...SEM_SOM, timer: { ...FOCO_ATE_10H25, preset } } });
    outro.avancar(25);
    outro.enviar('#formReg');
    assert.equal(outro.ver('S.timer.duracaoMs') / 60000, 5, preset);
  }
});

test('contexto ou rotina de nome herdado que o config não declara é apontado como erro', async () => {
  for (const nome of HERDADOS) for (const [config, motivo] of [
    [configCom([{ ...ALMOCO, ctx: nome }]), `semana.0[0]: contexto "${nome}" não existe`],
    [configCom([{ ...REVISAO, rotina: nome }]), `semana.0[0]: rotina "${nome}" não existe`],
    [configCom([], { eventos: [{ ...DENTISTA, ctx: nome }] }), `eventos[0]: contexto "${nome}" não existe`],
    [configCom([], { eventos: [{ ...DENTISTA, rotina: nome }] }), `eventos[0]: rotina "${nome}" não existe`],
    [configCom([], { habitos: [nome] }), `hábito "${nome}" não é uma rotina`],
    [configCom([], { fechamento: { rotina: nome } }), `fechamento: rotina "${nome}" não existe`],
  ]) {
    const app = await abrir({ agora: TERCA_10H, config });
    assert.ok(lerHtml(app.$('#aviso').innerHTML).valores.join('').includes(motivo), `${motivo}: ${app.$('#aviso').innerHTML}`);
    assert.equal(app.arquivos['config.json'], config);
  }
});

test('rotina de nome herdado começa o dia sem marca e guarda o que a pessoa fizer', async () => {
  for (const nome of HERDADOS) {
    const config = configCom([{ ...REVISAO, rotina: nome }], {
      rotinas: Object.fromEntries([[nome, { nome: 'Revisão', minimo: 'Uma linha.', passos: [{ t: 'campo', rotulo: 'Como foi?' }] }]]), habitos: [nome],
    });
    const feitos = app => { app.irPara('semana'); return app.$('#semana').innerHTML.match(/<b style="color:var\(--ink\)">(\d)<\/b>\/7/)[1] };
    // Num dia novo e num que já veio do estado.json.
    for (const estado of [null, diaCom({})]) {
      const app = await abrir({ agora: TERCA_10H, config, estado });
      assert.equal(app.alarmes.ancora?.titulo, 'Revisão do dia', nome);
      assert.equal(feitos(app), '0', nome);
      app.irPara('hoje');
      await app.clicar(app.$('#hoje').innerHTML.match(/<button[^>]*data-act="abrirRotina"[^>]*>/)[0]);
      app.$('#mCampo').value = 'bem';
      app.clicarModal('completo');
      assert.equal(feitos(app), '1', nome);
      assert.equal(app.alarmes.ancora, undefined);

      const outro = await abrir({ agora: TERCA_10H, config, estado: app.arquivos['estado.json'] });
      assert.equal(outro.$('#aviso').innerHTML, '');
      assert.equal(feitos(outro), '1', nome);
      await outro.clicar(`data-act="abrirRotina" data-r="${nome}"`);
      assert.match(outro.$('#modal').innerHTML, />bem<\/textarea>/, nome);
    }
  }
});

const configComPasso = (...passos) => configCom([], { rotinas: { oracao: { nome: 'Oração', passos } } });
const abrirRoteiro = async config => {
  const app = await abrir({ agora: TERCA_10H, config });
  assert.equal(app.$('#aviso').innerHTML, '', config);
  await app.clicar('data-act="abrirRotina" data-r="oracao"');
  return app;
};

test('lista do dia com nome herdado que o passo não traz aparece vazia', async () => {
  for (const nome of HERDADOS) {
    const passo = { t: 'lista_do_dia', titulo: 'Hoje:', porDia: Array(7).fill(nome), listas: {} };
    const app = await abrirRoteiro(configComPasso(passo));
    assert.ok(app.$('#modal').innerHTML.includes(`<h4>Hoje: ${nome}</h4><div class="texto-passo"></div>`), nome);
    const comLista = await abrirRoteiro(configComPasso({ ...passo, listas: Object.fromEntries([[nome, ['um', 'dois']]]) }));
    assert.ok(comLista.$('#modal').innerHTML.includes('<div class="texto-passo">1. um\n2. dois</div>'), nome);
  }
});

test('passo de roteiro que não abriria é apontado como erro do config, com o campo', async () => {
  const contador = alvo => ({ t: 'contador', rotulo: 'Contas', alvo }), timer = min => ({ t: 'timer', min });
  const lista = extra => ({ t: 'lista_do_dia', porDia: Array(7).fill('a'), listas: { a: ['um'] }, ...extra });
  const casos = [
    ...[-1, 0, 1.5, '3', 'muitas', null, undefined, true, [3], {}, 1001, 1e9].map(alvo => [contador(alvo), 'alvo: use um número inteiro de 1 a 1000']),
    ...[-5, 0, '', 'vinte', null, undefined, true, [20], {}].map(min => [timer(min), 'min: use um número de minutos maior que zero']),
    ...[undefined, null, 'a', 5].map(porDia => [lista({ porDia }), 'porDia: use uma lista com 7 nomes']),
    ...[undefined, null, 'a', 5].map(listas => [lista({ listas }), 'listas: use um objeto com uma lista para cada nome']),
    ...['um', 5, {}].map(a => [lista({ listas: { a } }), 'listas.a não é uma lista']),
    ...[['a'], Array(6).fill('a'), [], {}].map(porDia => [lista({ porDia }), 'porDia: use uma lista com 7 nomes']),
    ...['amanhã', '1', true, [1], {}, { toString: 1 }].map(tarefaEmDias => [{ t: 'campo', rotulo: 'Entrega', tarefaEmDias }, 'tarefaEmDias: use um número de dias']),
    [lista({ porDia: ['a', { toString: 1 }] }), 'porDia[1] não é um texto'],
    [lista({ listas: { a: ['um', { toString: 1 }] } }), 'listas.a[1] não é um texto'],
    ...['titulo', 'corpo', 'dica', 'rotulo', 'prefixoTarefa', 'ctxTarefa'].map(campo => [{ t: 'texto', [campo]: { toString: 1 } }, `${campo} não é um texto`]),
  ];
  for (const [passo, motivo] of casos) {
    const config = configComPasso({ t: 'texto', corpo: 'Respire.' }, passo), onde = `rotinas.oracao.passos[1].${motivo}`;
    const app = await abrir({ agora: TERCA_10H, config });
    const aviso = lerHtml(app.$('#aviso').innerHTML).valores.join('');
    assert.ok(aviso.includes('usando o exemplo') && aviso.endsWith(onde), `${JSON.stringify(passo)}: ${aviso}`);
    assert.equal(app.arquivos['config.json'], config);

    const outro = await abrir({ agora: TERCA_10H });
    outro.irPara('ajustes');
    await outro.escolherArquivo('#impConfig', config);
    assert.deepEqual(outro.alertas, ['Config inválido: ' + onde]);
    assert.equal(outro.arquivos['config.json'], EXEMPLO);
  }
  for (const [passos, motivo] of [['abc', 'passos não é uma lista'], [{}, 'passos não é uma lista'], [[null], 'passos[0] não é um objeto'], [['Respire.'], 'passos[0] não é um objeto']]) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([], { rotinas: { oracao: { nome: 'Oração', passos } } }) });
    assert.ok(app.$('#aviso').innerHTML.endsWith(`rotinas.oracao.${motivo}</div>`), app.$('#aviso').innerHTML);
  }
});

test('número do config que não cabe em uma data é apontado como erro, com o campo', async () => {
  const fora = 'não cabe em uma data: número fora do limite';
  const casos = [
    ...[1e300, 1e308, '1e300'].map(min => [{ rotinas: { oracao: { nome: 'Oração', passos: [{ t: 'timer', min }] } } }, `rotinas.oracao.passos[0].min ${fora}`]),
    ...[1e300, -1e300, 1e9].map(tarefaEmDias => [{ rotinas: { oracao: { nome: 'Oração', passos: [{ t: 'campo', rotulo: 'Entrega', tarefaEmDias }] } } }, `rotinas.oracao.passos[0].tarefaEmDias ${fora}`]),
    ...[[1e300, 5], [25, 1e300], [25, 5, 1e300], ['1e300', 5]].map(p => [{ presets: { longo: p } }, `presets.longo ${fora}`]),
  ];
  for (const [extra, motivo] of casos) {
    const config = configCom([], extra), app = await abrir({ agora: TERCA_10H, config });
    const aviso = lerHtml(app.$('#aviso').innerHTML).valores.join('');
    assert.ok(aviso.endsWith(`usando o exemplo por enquanto: ${motivo}`), `${motivo}: ${aviso}`);
    assert.equal(app.arquivos['config.json'], config);
  }
});

test('número grande que ainda dá uma data continua aceito, sem faixa de negócio', async () => {
  const config = configCom([], {
    presets: { longo: [1e6, 1e6, 1e6] }, rotinas: { oracao: { nome: 'Oração', passos: [{ t: 'timer', min: 1e6 }, { t: 'campo', rotulo: 'Entrega', tarefaEmDias: 1e6 }] } },
  });
  const app = await abrir({ agora: TERCA_10H, config, estado: { sessoes: [{ ...SESSAO, minutos: 1e300 }], timer: { ...FOCO_ATE_10H25, pausado: true, restante: 1e14 }, ciclosGpu: [{ ...CICLO, fimMs: 8.64e15 }] } });
  assert.equal(app.$('#aviso').innerHTML, '');
});

test('duração positiva e minúscula, que faz a conta do anel deixar de ser finita, é apontada na carga', async () => {
  const fora = 'não cabe na conta do anel: número fora do limite';
  for (const duracaoMs of [5e-324, 1e-300]) for (const pausa of [{}, { pausado: true, restante: 60000 }]) {
    const app = await abrir({ agora: TERCA_10H, estado: { timer: { ...FOCO_ATE_10H25, ...pausa, duracaoMs } } });
    app.irPara('foco');
    assert.doesNotMatch(app.$('#foco').innerHTML, /NaN|Infinity/, String(duracaoMs));
    assert.ok(lerHtml(app.$('#aviso').innerHTML).valores.join('').endsWith(`"timer.duracaoMs" ${fora}`), app.$('#aviso').innerHTML);
  }
  // No preset é o mesmo: a duração do bloco sai dele, e o que o app grava tem de abrir depois.
  for (const p of [[1e-300, 5], [25, 5e-324], [25, 5, '1e-300']]) {
    const config = configCom([], { presets: { curto: p } }), app = await abrir({ agora: TERCA_10H, config });
    const aviso = lerHtml(app.$('#aviso').innerHTML).valores.join('');
    assert.ok(aviso.endsWith(`usando o exemplo por enquanto: presets.curto ${fora}`), aviso);
  }
});

test('campo do config com o tipo errado é apontado pelo caminho, e o arquivo fica como está', async () => {
  const semana = (d, blocos) => ({ semana: { ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(x => [x, []])), [d]: blocos } });
  const casos = [
    ['não é um config do ritmo', null], ['não é um config do ritmo', '[]'],
    ['falta "semana"', { semana: null }], ['falta "contextos", "rotinas"', { contextos: undefined, rotinas: 0 }],
    ['contextos.vida não é um objeto', { contextos: { vida: null } }],
    ['contextos.vida.nome não é um texto', { contextos: { vida: { nome: { toString: 1 } } } }],
    ['contextos.vida.metaHoras não é um texto', { contextos: { vida: { metaHoras: [8] } } }],
    ['rotinas.agua não é um objeto', { rotinas: { agua: 'Água' } }],
    ['rotinas.agua.minimo não é um texto', { rotinas: { agua: { minimo: {} } } }],
    ['semana.3 não é uma lista', semana(3, {})],
    ['semana.3[1] não é um objeto', semana(3, [ALMOCO, null])],
    ['semana.3[0].ini: use um horário HH:MM', semana(3, [{ ...ALMOCO, ini: ['12:00'] }])],
    ['semana.3[0].fim: use um horário HH:MM', semana(3, [{ ...ALMOCO, fim: '13h' }])],
    ['semana.3[0].titulo não é um texto', semana(3, [{ ...ALMOCO, titulo: { toString: 1 } }])],
    ['semana.3[0].ctx: use o nome de um contexto', semana(3, [{ ...ALMOCO, ctx: undefined }])],
    ['semana.3[0].rotina não é um texto', semana(3, [{ ...ALMOCO, rotina: ['revisao'] }])],
    ['habitos não é uma lista', { habitos: 'revisao' }], ['habitos[0] não é um texto', { habitos: [['revisao']] }],
    ['habitos[1]: hábito "outra" não é uma rotina', { habitos: ['revisao', 'outra'] }],
    ['eventos não é uma lista', { eventos: {} }], ['eventos[0] não é um objeto', { eventos: [null] }],
    ['eventos[0].data: use uma data AAAA-MM-DD', { eventos: [{ ...DENTISTA, data: ['2026-12-29'] }] }],
    ['checklistNoite[0] não é um texto', { checklistNoite: [{}] }],
    ['fechamento não é um objeto', { fechamento: 'revisao' }],
    ['presets não é um objeto', { presets: 25 }],
  ];
  for (const [motivo, extra] of casos) {
    const config = ehTextoOuNulo(extra) ? String(extra) : configCom([], extra);
    const app = await abrir({ agora: TERCA_10H, config });
    const aviso = lerHtml(app.$('#aviso').innerHTML).valores.join('');
    assert.ok(aviso.endsWith(`usando o exemplo por enquanto: ${motivo}`), `${motivo}: ${aviso}`);
    assert.equal(app.arquivos['config.json'], config);
  }
});
const ehTextoOuNulo = v => v === null || typeof v === 'string';

test('campo opcional vazio vale como ausente, e a semana pode ser uma lista de 7 dias', async () => {
  for (const vazio of [undefined, null, false, 0, '']) {
    const extra = Object.fromEntries(['presets', 'habitos', 'checklistNoite', 'eventos', 'fechamento'].map(c => [c, vazio]));
    const app = await abrir({ agora: TERCA_10H, config: configCom([], { ...extra, semana: Array(7).fill([ALMOCO]), rotinas: { agua: { nome: 'Água', passos: vazio } } }) });
    assert.equal(app.$('#aviso').innerHTML, '', String(vazio));
    assert.match(telas(app, 'hoje', 'foco', 'semana', 'fechamento'), /Almoço/);
  }
});

test('bloco com título em número ou sem título ainda tem lembrete', async () => {
  for (const [titulo, esperado] of [[5, '5'], [null, ''], [undefined, '']]) {
    const app = await abrir({ agora: TERCA_10H, config: configCom([{ ...REVISAO, titulo }]) });
    assert.deepEqual(app.recusas, []);
    assert.equal(app.alarmes.ancora.titulo, esperado);
  }
});

test('bloco de foco salvo sem a tarefa ainda tem a notificação do fim, sem undefined nem null', async () => {
  for (const [timer, esperado] of [[FOCO_ATE_10H25, 'escrever'], [sem(FOCO_ATE_10H25, 'tarefa'), ''], [{ ...FOCO_ATE_10H25, tarefa: null }, '']]) {
    const app = await abrir({ agora: TERCA_10H, estado: { timer } });
    assert.equal(app.$('#aviso').innerHTML, '');
    assert.deepEqual(app.alarmes.timer, { quandoMs: FOCO_ATE_10H25.fimTs, titulo: 'Bloco de foco concluído', corpo: `Registre o que saiu de: ${esperado}` });
  }
});

test('timer salvo sem o horário do fim conta como terminado', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: { timer: sem(FOCO_ATE_10H25, 'fimTs') } });
  assert.deepEqual(app.recusas, []);
  assert.equal(app.ver('S.timer.fase'), 'registro');
});

test('pausa de 0 minuto e meta que não é número não levam NaN para o desenho', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: SEM_SOM, config: configCom([LIVRE], {
    presets: { '25/0': [25, 0] }, contextos: { vida: { nome: 'Vida', metaHoras: 'oito' }, lazer: { nome: 'Lazer', metaBlocos: 'três' } },
  }) });
  comecarFoco(app);
  app.avancar(25);
  app.enviar('#formReg');
  assert.equal(app.ver('S.timer.fase'), 'pausa');
  assert.doesNotMatch(app.$('#foco').innerHTML, /NaN|Infinity/);
  const mini = abrirMini();
  mini.emitir('mini', app.emitidos.mini);
  assert.doesNotMatch(mini.html(), /NaN|Infinity/);
  app.irPara('semana');
  assert.doesNotMatch(app.$('#semana').innerHTML, /NaN/);
});

test('sessão sem contexto ou com minutos nulos não mostra undefined nem null', async () => {
  const app = await abrir({ agora: TERCA_10H, estado: { sessoes: [sem(SESSAO, 'ctx'), { ...SESSAO, ctx: null, minutos: null }] } });
  const html = telas(app, 'foco', 'semana');
  assert.doesNotMatch(html, /undefined|null|NaN/);
  assert.match(html, /0 min · ok/);
});

test('passos dentro da faixa abrem, e minutos em texto continuam aceitos', async () => {
  for (const [passo, esperado] of [
    [{ t: 'contador', rotulo: 'Contas', alvo: 1 }, /Contas: 0 de 1</],
    [{ t: 'contador', rotulo: 'Contas', alvo: 1000 }, /Contas: 0 de 1000<.*(<span class="conta "><\/span>){1000}/],
    [{ t: 'timer', min: 20 }, /20:00/],
    [{ t: 'timer', min: '20' }, /20:00/],
    [{ t: 'timer', min: 0.5 }, /Iniciar 0\.5 min/],
    [{ t: 'lista_do_dia', porDia: Array(7).fill('a'), listas: { _obs: 'nota', a: null } }, /class="texto-passo"><\/div>/],
    [{ t: 'texto', titulo: null, corpo: 5 }, /class="texto-passo">5<\/div>/],
    [{ t: 'outro' }, /Oração/],
  ]) assert.match((await abrirRoteiro(configComPasso(passo))).$('#modal').innerHTML, esperado);
});

test('tarefa com a data que o app gravava quando tarefaEmDias não era número não faz recusar o estado', async () => {
  const config = configComPasso({ t: 'campo', rotulo: 'Entrega', tarefaEmDias: 1 });
  const app = await abrirRoteiro(config);
  trocarPassos(app, { 0: { tarefaEmDias: 'amanhã' } }); // hoje a carga recusa; o estado.json de antes pode trazer a tarefa
  app.$('#mCampo').value = 'relatório';
  app.clicarModal('completo');
  anotar(app, 'nova');
  assert.equal(app.ver('S.tarefas[0].dia'), 'NaN-NaN-NaN');
  const outro = await abrir({ agora: TERCA_10H, config, estado: app.arquivos['estado.json'] });
  assert.equal(outro.$('#aviso').innerHTML, '');
  assert.deepEqual(textos(outro), ['relatório', 'nova']);
});

test('sem conseguir gravar o config.json, importar ou voltar ao exemplo avisa e mantém o config em uso', async () => {
  const atual = configCom([ALMOCO, REVISAO]), novo = configCom([LEITURA]);
  const acoes = [
    app => app.escolherArquivo('#impConfig', novo),
    app => app.clicar('data-act="configExemplo"'),
  ];
  for (const [i, agir] of acoes.entries()) {
    let cheio = true;
    const app = await abrir({ agora: TERCA_10H, config: atual, recusar: nome => nome === 'config.json' && cheio });
    app.irPara('ajustes');
    const tela = app.$('#ajustes').innerHTML, config = app.ver('CONFIG');
    const input = await agir(app);
    assert.deepEqual(app.alertas, ['Não consegui gravar o config.json. O config anterior continua em uso: disco cheio']);
    assert.equal(app.arquivos['config.json'], atual);
    assert.deepEqual(app.ver('CONFIG'), config);
    assert.equal(app.$('#aviso').innerHTML, '');
    assert.equal(app.$('#ajustes').innerHTML, tela);
    assert.equal(app.$('#toast')?.textContent ?? '', '');
    assert.equal(app.alarmes.ancora.titulo, 'Revisão do dia');
    if (input) assert.equal(input.value, ''); // sem isto, escolher o mesmo arquivo de novo não dispara nada

    // Liberado o disco, a mesma ação funciona.
    cheio = false;
    await agir(app);
    assert.equal(app.alertas.length, 1);
    assert.equal(app.arquivos['config.json'], [novo, EXEMPLO][i]);
    assert.equal(app.alarmes.ancora.titulo, ['Ler', 'Preparar a reunião de amanhã'][i]);
  }
});

test('o aviso de erro do config.json continua na tela quando não dá para voltar ao exemplo', async () => {
  const app = await abrir({ agora: TERCA_10H, config: '{', recusar: nome => nome === 'config.json' });
  const aviso = app.$('#aviso').innerHTML;
  assert.match(aviso, /Seu config\.json tem um erro/);
  await app.clicar('data-act="configExemplo"');
  assert.equal(app.alertas.length, 1);
  assert.equal(app.$('#aviso').innerHTML, aviso);
  assert.equal(app.arquivos['config.json'], '{');
});

test('o widget confere a cor de novo, com a mesma regra da janela principal', () => {
  for (const [cor, esperada] of [...CORES_BOAS.map(c => [c, c]), ...[...CORES_RUINS, undefined, null, ''].map(c => [c, '#9ca3af'])]) {
    const mini = abrirMini();
    mini.emitir('mini', { timer: null, atual: null, prox: { ini: '12:00', fim: '13:00', titulo: 'Almoço', cor } });
    assert.match(mini.html(), /12:00 Almoço/);
    assert.equal(mini.html().match(/class="ponto" style="background:(.*?)"><\/span><span class="m">depois/s)[1], esperada, JSON.stringify(cor));
  }
});

test('timer salvo com fase desconhecida é descartado na carga, com aviso, e o resto do estado fica', async () => {
  // Pausado, ou com o fim no futuro, o tique nunca o tiraria dali.
  const casos = [{ toString: 1 }, 'outra', null, 5, ['foco']].flatMap(fase => [
    { ...FOCO_ATE_10H25, fase, pausado: true, restante: 60000 }, { ...FOCO_ATE_10H25, fase }, { fase, pausado: true },
  ]);
  const conferir = (app, onde) => {
    assert.match(app.$('#aviso').innerHTML, /timer.*descartado.*timer\.fase/, onde);
    assert.equal(app.ver('S.timer'), null, onde);
    assert.deepEqual(textos(app), ['antiga'], onde);
    assert.deepEqual(copias(app), [], onde);
    assert.equal(app.alarmes.timer, undefined, onde);
    app.irPara('foco');
    assert.match(app.$('#foco').innerHTML, /id="formFoco"/, onde);
    comecarFoco(app);
    assert.equal(app.ver('S.timer.fase'), 'foco', onde);
  };
  for (const timer of casos) {
    const estado = backup({ tarefas: [tarefa('antiga', '2026-12-29')], ultimo: { som: 'nenhum' }, timer }), onde = JSON.stringify(timer);
    conferir(await abrir({ agora: TERCA_10H, estado }), onde);
    const app = await abrir({ agora: TERCA_10H });
    app.irPara('ajustes');
    await app.escolherArquivo('#impEstado', JSON.stringify(estado));
    assert.deepEqual(app.alertas, [], onde);
    conferir(app, onde);
  }
});
