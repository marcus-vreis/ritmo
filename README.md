# ritmo

Agenda de rotinas e foco para o desktop (Windows). Leve: feito com [Tauri v2](https://v2.tauri.app), usa o WebView2 do próprio Windows.

O dia é organizado em **blocos ancorados** (acordar, trabalho, almoço, noite). Cada bloco pode ter um **roteiro guiado**, uma **versão mínima** para dias ruins, ou abrir um **bloco de foco**.

## O que faz

- **Hoje**: linha do tempo do dia com o bloco atual em destaque, tarefas com até 3 prioridades (★).
  Uma tarefa não feita passa sozinha para o dia seguinte. Depois de 3 adiamentos, o app pede uma decisão: focar agora, quebrar em partes ou descartar.
- **Foco**: Pomodoro (25/5 ou 50/10) que só começa com *uma tarefa* e *o primeiro passo concreto* escritos.
  Sino de início e fim, ruído marrom ou chuva gerados no próprio app, ou um vídeo sorteado da sua lista do YouTube tocando num canto.
  Distrações são anotadas sem sair do bloco. No fim, uma linha registra o que saiu.
- **Roteiros guiados**: passos com texto, timer, campos de escrita, contador e lista do dia, definidos no config.
- **Semana**: hábitos contados como *x de 7*, não como sequência (o mínimo conta). Horas de foco por contexto contra a meta, lazer que aconteceu.
- **Fechar o dia**: checklist da noite, revisão, pendências, triagem das distrações e as 3 prioridades de amanhã.
- **Widget**: janela pequena sempre por cima, com o timer e os blocos atual e seguinte. Pode ser arrastada.
- **Bandeja e inicialização**: fechar a janela só esconde o app. Opcionalmente abre com o Windows, mostrando só o widget.
- **Sistema**: GPU NVIDIA (uso, VRAM, temperatura, potência, clocks, ventoinha, processos de computação), CPU, RAM e discos, lidos a cada 2 s.
  Avisa quando a GPU passa 10 min ocupada e depois fica 5 min parada (o treino acabou ou caiu). Também avisa se a VRAM está cheia com a GPU parada, e se um bloco de lazer começa com a GPU ocupada.
  O widget mostra a GPU, e a aba Semana mostra as horas de GPU ocupada.
- **Notificações nativas** no fim de cada bloco de foco e no início de cada bloco com roteiro.

## Instalar

Baixe o instalador `.exe` em [Releases](../../releases), ou compile (abaixo).

## Compilar

Requisitos: [Rust](https://rustup.rs), Microsoft C++ Build Tools, Node 18+.

```bash
npm install
npm run dev      # desenvolvimento
npm run build    # instalador em src-tauri/target/release/bundle/nsis/
```

## Testar

```bash
npm test                                              # lógica da janela principal, widget e varredura de forma, com o runner do próprio Node
cargo test --lib --manifest-path src-tauri/Cargo.toml  # detector de treino, leitura e cópia de segurança dos dados (Rust)
```

`npm test` não precisa de `npm install` e não abre janela: carrega o `src/app.js` e o `src/mini.js` com DOM, relógio e Tauri simulados (`tests/arnes.mjs`).
A varredura (`tests/varredura*.mjs`) troca cada campo do config de exemplo e de um estado gravado pelo próprio app por valores errados, um por vez. O valor recusado na carga precisa de um aviso que diga o campo; com o aceito, o app é usado.
Uma troca aceita passa pelas seis abas, por um roteiro guiado, pelo widget e pelas notificações. Nos blocos de `semana`, só pelas abas Hoje e Semana, pelo widget e pelas notificações. Os campos do timer são trocados em cada situação em que ele pode estar salvo: foco rodando ou pausado, registro, pausa rodando ou pausada.
Campo novo que uma tela use entra em `FORMA_CONFIG` ou `FORMA_ESTADO`, no `src/app.js`.

## Configurar a rotina

A rotina fica em `%APPDATA%\ritmo\config.json`, criado na primeira execução a partir de [`src/config.exemplo.json`](src/config.exemplo.json).
Edite e use **Ajustes → Recarregar config**, ou **Ajustes → Importar config…**. Os dados (tarefas, hábitos, sessões) ficam em `estado.json`, na mesma pasta.

| Chave | O que é |
|---|---|
| `contextos` | Áreas da vida, com `nome`, `cor` (hexadecimal, como `#3b82f6`) e, opcionalmente, `metaHoras` (foco por semana) ou `metaBlocos` (lazer por semana). |
| `rotinas` | Roteiros guiados: `nome`, `minimo` e `passos`. |
| `habitos` | Rotinas que aparecem na grade da semana. |
| `semana` | De `"0"` (domingo) a `"6"` (sábado): blocos `{ini, fim, titulo, ctx}` com `rotina`, `foco: true` ou `lazer: true`. |
| `eventos` | Compromissos com data, que entram só naquele dia: `{data: "AAAA-MM-DD", ini, fim, titulo, ctx}`. |
| `presets` | Durações do foco: `[foco, pausa, pausa longa a cada 4]`, em minutos. |
| `checklistNoite`, `fechamento.rotina` | Itens e rotina da aba Fechar o dia. |

Tipos de passo (`t`): `texto` (`titulo`, `corpo`), `timer` (`min`, `dica`), `campo` (`rotulo`; com `tarefaEmDias`, um número, a resposta vira uma tarefa ★), `contador` (`rotulo`, `alvo` inteiro de 1 a 1000; a rotina só fica completa ao bater o alvo), `lista_do_dia` (`porDia` com 7 nomes, de domingo a sábado, e `listas`), `copiar` (copia os campos como texto).

### O que é conferido ao abrir

Ao abrir, recarregar ou importar, o app confere a forma de cada campo que uma tela usa. O aviso traz o caminho do campo e o que se espera dele (no config, até 4 erros por vez; no estado, o primeiro). Número tão grande que a data ou a soma calculada com ele deixe de existir, ou duração tão minúscula que a conta do anel do temporizador deixe de ser finita, também é apontado, assim como o número que o JSON lê como infinito (`1e999`) onde ele apareceria na tela. Exemplos:

```
semana.1[0].ini: use um horário HH:MM
semana.1[0]: contexto "estudos" não existe
rotinas.leitura.passos[0].min: use um número de minutos maior que zero
contextos.vida não é um objeto
```

- **`config.json` com erro**: o app usa o exemplo por enquanto e não mexe no seu arquivo. Só a `cor` inválida é trocada pela padrão, sem descartar o resto.
- **`estado.json` com erro** (`"tarefas[2].dia" não é uma data AAAA-MM-DD`): o arquivo é copiado para `estado-corrompido-<data e hora>.json`, na mesma pasta, e o app começa do zero.
- Campo opcional pode faltar. Num arquivo importado com erro, nada muda.

## Licença

MIT
