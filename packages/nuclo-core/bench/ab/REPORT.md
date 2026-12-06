# nuclo-core: performance, memória e bundle (branch `perf/core-max`)

Base de comparação: `main` em `96b357e` (0.3.51). As mudanças foram feitas na branch `perf/core-max` e entraram na `main` num commit só. A sintaxe pública não mudou: os mesmos builders, `list()`, `when()`, `region()`, `update()` e `forceUpdate()`. Não há compilador; o runtime mantém a mesma arquitetura.

A análise função a função das 550 funções está em [FUNCTIONS.md](FUNCTIONS.md).

## Resumo

| | main 0.3.51 | perf/core-max | Δ |
|---|---|---|---|
| create1k, tempo de script (ms) | 1,55 | 1,32–1,37 | **−12% a −15%** |
| replace1k | 2,74–2,78 | 2,36–2,38 | **−13% a −15%** |
| update10th | 0,125–0,130 | 0,103–0,105 | **−18% a −19%** |
| swap1k | 0,115–0,120 | 0,065 | **−44% a −46%** |
| remove1k | 0,115 | 0,105 | **−9%** |
| create10k | 15,1 | 12,3–12,5 | **−17% a −19%** |
| append1k | 1,55 | 1,28–1,29 | **−17% a −18%** |
| clear1k | 0,97–1,00 | 0,87–0,89 | **−10% a −11%** |
| select1k | 0,070 | 0,060–0,065 | **−7% a −14%** |
| forceUpdate (app stress) | 0,41 | 0,335 | **−18% a −19%** |
| Memória JFB, run1k (KB) | 2 798 | 2 628 | **−171 KB (−6,1%)** |
| Memória JFB, runclear5 (KB) | 1 473 | 1 334 | **−139 KB (−9,4%)** |
| Memória JFB, run10k (KB) | 14 881 | 14 111 | −770 KB (−5,2%) |
| `dist/nuclo.mjs` (min / gzip) | 65 130 / 21 707 | 63 994 / 21 998 | −1,7% / +1,3% |
| Bundle da entrada JFB (min / gzip) | 65 659 / 22 852 | 52 458 / 18 642 | −20% / −18% |

Em negrito: diferença real. Na CPU, p < 0,01 nas duas rodadas, com o mesmo sinal, que é a regra do JFB. Na memória, o JFB rápido confirmou o run1k e o runclear5 (22_run-memory e 25_run-clear-memory, p < 0,01 nas duas rodadas); o run10k não estava nele. As linhas de memória e de bundle da entrada JFB usam a configuração da entrada (`row.id`, `__NUCLO_STYLE__=false`). Com `String(row.id)` e o motor de estilo no bundle, a memória cai menos (run1k −97 KB); ver abaixo. Com o motor de estilo, o `dist` ficou menor em min e maior em gzip; ver Bundle.

- **Testes:** 3 430 passando em 260 arquivos (o `main` tem 3 223), e o typecheck está limpo. 32 arquivos de teste são novos e cobrem as mudanças.
- **Leaks:** nenhum. Em 90 ciclos depois do aquecimento, o app stress cresce 39 KB no perf (445 B por ciclo: o tamanho dos textos, entradas de `LayoutShift` do navegador e código JIT), contra 429 KB no `main`, dos quais 384 KB são a tabela do `WeakSet` de className reativo, que saiu. No app JFB, o perf não cresce mais que o `main`, fora código JIT.
- **JFB rápido:** o geomean do tempo total caiu de 1,092 para 1,061 (−2,8%), e o do tempo de script, de 1,610 para 1,517 (−5,8%). A memória caiu nas duas rodadas: 22_run-memory de −5% a −6% e 25_run-clear-memory −18%. Com 5 execuções por rodada, nenhuma linha de CPU passou sozinha na regra das duas rodadas. O vanillajs continua na frente (1,040): o nuclo perde na criação de linhas e na memória. **O objetivo de ser o melhor framework do JFB não foi alcançado**; ver "JFB rápido" abaixo.

## Como foi medido

Rodadas curtas, como pedido. A suíte JFB completa (~2 h) não foi rodada.

- `bench/ab/build.mjs <core> <out.js> [jfb|jfbnum|stress]` gera o bundle de um app contra qualquer checkout do nuclo-core, com o mesmo esbuild dos dois lados. `NO_STYLE=1` compila com `--define:__NUCLO_STYLE__=false`.
- `bench/ab/run.mjs --a base=a.js --b perf=b.js --n 12 --reps 8` roda os dois lados no Chrome headless, intercalados (ABBA), 96 amostras por lado e por operação. Ele mede o tempo síncrono do `click()`, que é o trabalho de JS + DOM do handler, sem layout e sem paint. Reporta a mediana, a Δ e o p de Mann-Whitney.
  - `--mem N` mede o heap de JS e o heap do DOM depois de um GC forçado, mais `performance.measureUserAgentSpecificMemory()`, que é a métrica de memória do JFB, nos checkpoints do JFB.
  - `--leak K` roda K ciclos de create/update/swap/clear/runlots/append/clear e mede o heap a cada bloco.
- `bench/ab/jfb-protocol.mjs --a base=a.js --b perf=b.js --n 15` segue o protocolo do JFB: uma página nova por amostra, os cliques de aquecimento de cada benchmark e um clique medido. Ele mede código que rodou poucas vezes, como o JFB; o `run.mjs` mede o código já aquecido.
- `bench/ab/leakdiff.mjs <app.js> <jfb|stress> 10 90` tira um snapshot do heap depois de 10 ciclos de aquecimento e outro depois de mais 90, e mostra a diferença por tipo de objeto.
- Apps:
  - `app-jfb.ts`: a tabela do JFB, igual à entrada `nuclo-main`, com `String(row.id)`;
  - `app-jfbnum.ts`: a mesma tabela com `row.id` numérico;
  - `app-stress.ts`: o caminho normal, sem template de linha, mais forceUpdate, when e scope.

Os números abaixo vêm de uma bateria só, rodada em série com a máquina livre, com o código final dos dois lados.

## Resultados

### CPU: app JFB (template de linha)

Rodada 1: `app-jfb` (String(row.id)), perf **com** o motor de estilo.

```
op              base med    perf med   Δmed%     p
create1k       1.545       1.365      -11.7%  0.001*
replace1k      2.735       2.375      -13.2%  <.001*
update10th     0.125       0.103      -18.0%  <.001*
select1k       0.070       0.060      -14.3%  <.001*
swap1k         0.115       0.065      -43.5%  <.001*
remove1k       0.115       0.105       -8.7%  <.001*
create10k     15.055      12.462      -17.2%  <.001*
append1k       1.553       1.285      -17.2%  <.001*
clear1k        0.965       0.870       -9.8%  <.001*
```

Rodada 2: `app-jfbnum` (row.id), perf com `__NUCLO_STYLE__=false`. É a configuração da entrada JFB.

```
op              base med    perf med   Δmed%     p
create1k       1.545       1.320      -14.6%  <.001*
replace1k      2.778       2.360      -15.0%  <.001*
update10th     0.130       0.105      -19.2%  <.001*
select1k       0.070       0.065       -7.1%  <.001*
swap1k         0.120       0.065      -45.8%  <.001*
remove1k       0.115       0.105       -8.7%  <.001*
create10k     15.145      12.285      -18.9%  <.001*
append1k       1.553       1.280      -17.6%  <.001*
clear1k        0.995       0.885      -11.1%  <.001*
```

Todas as operações ficaram mais rápidas nas duas rodadas, com p < 0,01. O select1k (0,06–0,07 ms) está perto da resolução do timer (5 µs).

### CPU: protocolo do JFB (página nova por amostra)

`jfb-protocol.mjs`, 15 amostras por lado, na configuração da entrada (`row.id`, perf sem estilo):

```
               rodada 1            rodada 2
op            Δmed%     p         Δmed%     p
create1k      -15.9%  0.019      -15.8%  <.001*
replace1k      +0.1%  0.330       -1.5%  0.034
update10th    -11.4%  0.034      -10.8%  0.262
select1k       -6.2%  0.234       -5.9%  0.072
swap1k        -19.2%  <.001*     -19.2%  0.002*
remove1k       +7.4%  0.074       +3.6%  0.589
create10k      -6.9%  <.001*     -15.5%  <.001*
append1k       -8.5%  0.002*      -3.5%  0.025
clear1k       -16.2%  <.001*     -18.6%  <.001*
```

Com só 15 amostras, swap1k, create10k e clear1k passam na regra das duas rodadas, e o create1k fica perto (−16% nas duas, p = 0,019 na primeira). Nada fica mais lento: o remove1k (+7% e +4%) não é significativo em nenhuma rodada e, aquecido, é 9% mais rápido.

### CPU: app stress (caminho normal, forceUpdate, when, update)

```
               rodada 1            rodada 2
op            Δmed%     p         Δmed%     p
b-create       -7.5%  <.001*      -8.2%  <.001*
b-update       -4.1%  0.002*      -5.3%  0.007*
b-select       -4.2%  0.006*      -6.7%  0.005*
b-clear        -4.1%  <.001*      -2.8%  0.118
force         -18.3%  <.001*     -18.8%  <.001*
when           -1.6%  0.274       -3.9%  0.021
scoped         +0.0%  0.687       +0.0%  0.696     (0,015 ms: no limite do timer)
noop-update    -3.1%  0.021       -4.1%  0.002*
```

b-clear, when e noop-update ficaram mais rápidos nas duas rodadas, mas não passaram na regra nas duas: ficam como prováveis ganhos. Numa medição anterior, com o código de antes das últimas correções, os três passaram.

### Memória

KB, mediana de 5 páginas novas por lado. "JS + DOM" é o heap depois de um GC forçado; "JFB" é `measureUserAgentSpecificMemory()`.

Configuração da entrada JFB (`row.id`, perf sem estilo):

```
checkpoint      base JS+DOM | JFB     perf JS+DOM | JFB     Δtotal    ΔJFB
ready                 2261 | 1245           2230 | 1204      -31.2   -41.5
run1k                11918 | 2798          11425 | 2628     -493.0  -170.7
update5              13189 | 2769          12695 | 2594     -493.3  -175.5
runclear5             3370 | 1473           3230 | 1334     -140.4  -139.0
run10k               92073 | 14881         88068 | 14111   -4004.2  -770.2
```

Com `String(row.id)` e o motor de estilo no bundle:

```
checkpoint      base JS+DOM | JFB     perf JS+DOM | JFB     Δtotal    ΔJFB
ready                 2261 | 1242           2246 | 1217      -14.6   -25.8
run1k                11914 | 2811          11506 | 2714     -407.3   -96.8
update5              13189 | 2769          12775 | 2685     -414.3   -84.2
runclear5             3372 | 1474           3324 | 1426      -47.7   -47.6
run10k               92073 | 14884         88156 | 14218   -3917.2  -666.7
```

A diferença entre as duas tabelas tem três causas:
- o cache de número→string do V8 (smi_string_cache, 64 KB), que `String(row.id)` enche e `row.id` não enche, porque o Blink converte o número sozinho;
- o código do motor de estilo, que sai do bundle;
- o código compilado que deixa de existir.

App stress (caminho normal):

```
checkpoint      base JS+DOM | JFB     perf JS+DOM | JFB     Δtotal    ΔJFB
ready                 6434 | 2429           6391 | 2389      -42.9   -39.9
b-run                16430 | 4252          16301 | 4112     -128.8  -140.7
b-update5            18547 | 4213          18410 | 4074     -137.4  -139.7
b-clear               7503 | 2640           7417 | 2553      -86.0   -86.7
force5                7551 | 2745           7436 | 2627     -115.6  -117.9
```

### Leaks

`run.mjs --leak 5`: heap de JS + DOM (KB) depois de um GC forçado, a cada bloco de 5 ciclos:

```
app      lado    0 ciclos      5     10     15     20
jfb      base        2261   3478   3453   3456   3476
jfb      perf        2246   3366   3403   3367   3386
stress   base        6434   7680   7669   7697   7685
stress   perf        6391   7204   7499   7532   7214
```

Depois do primeiro bloco, os dois lados ficam estáveis, sem tendência de alta. No stress, o heap do DOM do perf oscila uns 300 KB entre blocos, para cima e para baixo.

`leakdiff.mjs`, 90 ciclos depois de 10 de aquecimento:

```
app      lado    Δ em 90 ciclos   por ciclo   o que cresce
jfb      base         205,0 KB      2 333 B   objetos internos do V8 (~200 KB)
jfb      perf         226,5 KB      2 577 B   os mesmos ~200 KB, mais 29 KB de código JIT
stress   base         429,4 KB      4 886 B   384 KB num array só: a tabela do WeakSet
stress   perf          39,1 KB        445 B   tamanho dos textos, LayoutShift, código JIT
```

- No app JFB, os ~200 KB comuns são objetos internos do V8 (PropertyCell, DescriptorArray, Map, closures), em número idêntico nos dois lados, que têm códigos bem diferentes. Eles vêm do navegador ou do harness, não do nuclo. O que o perf tem a mais é código JIT (InstructionStream, TrustedByteArray), que é limitado pelo número de funções. Fora o código, o perf cresce menos que o `main` (197 KB contra 205 KB).
- No app stress do `main`, 384 KB são o crescimento de um array que já existia: a tabela do `WeakSet` `reactiveClassNameFlags`, que não encolhe. Ele saiu nesta branch. No perf, o número de nós de texto não muda (o tamanho deles cresce igual nos dois lados), e as entradas de `LayoutShift` são do navegador.
- Os testes com GC real da suíte (`test/memory`) cobrem as listas, a delegação, `when()`, `region()` e o `forceUpdate()`.

### A/Bs de decisão

Duas peças opcionais, medidas isoladamente contra a própria branch:

**Atalho de troca de duas linhas (listrt-10): fica.** A branch sem o atalho (`noswap`) contra a branch com ele:

```
               rodada 1             rodada 2
op            Δmed%     p          Δmed%     p
swap1k        +56.3%  <.001*       +43.8%  <.001*
remove1k       -1.9%  0.614         +4.0%  0.037
replace1k      -0.7%  0.219         +0.2%  0.515
update10th     +4.5%  0.009*        +0.0%  0.451
```

Sem o atalho, o swap1k fica 44–56% mais lento, e nada mais muda de forma consistente. Custa 246 B min / 94 B gzip.

**Fábrica filha anexada direto no caminho normal (factory-child-fastpath): não entra.** O critério era ganho de pelo menos 2% no create do caminho normal, nas duas rodadas:

```
               rodada 1             rodada 2
op            Δmed%     p          Δmed%     p
b-create       -5.6%  <.001*        -1.5%  0.010
b-clear        -0.4%  0.785         +1.9%  0.116
force          -0.0%  0.184         -2.1%  0.089
when           +2.5%  0.135         +5.7%  0.002*
```

O ganho no b-create não se confirmou na segunda rodada, e o `when` ficou mais lento nela. O patch fica fora (+75 B).

### Bundle

| Bundle | main | perf | Δ |
|---|---|---|---|
| `dist/nuclo.mjs` (tsdown/oxc), min / gzip / brotli | 65 130 / 21 707 / 19 595 | 63 994 / 21 998 / 20 073 | −1 136 / +291 / +478 |
| App JFB (`String(row.id)`, esbuild a partir de `src`), min / gzip | 66 645 / 23 122 | 65 493 / 23 539 | −1,7% / +1,8% |
| App JFB (`row.id`) com `__NUCLO_STYLE__=false` | 66 637 / 23 124 | 53 363 / 18 967 | −19,9% / −18,0% |
| App stress | 65 453 / 22 879 | 64 301 / 23 292 | −1,8% / +1,8% |
| Entrada JFB `nuclo-perf` vs `nuclo-base051` (esbuild a partir do `dist`) | 65 659 / 22 852 | 52 458 / 18 642 | −20,1% / −18,4% |

Com o motor de estilo, o bundle ficou menor em min e maior em gzip: +1,3% no `dist` e +1,8% num app. O código apagado era repetitivo e comprimia bem; o código novo comprime menos. A maior parte é a delegação: sem a parte dela no runtime (`delegate`, `dispatchHost`, `dispatchRow` e o listener por evento), o mesmo bundle teria ~2,0 KB min e ~0,8 KB gzip a menos e ficaria abaixo do `main` também em gzip. Na primeira medição desta branch, antes das duas rodadas de verificação, o `dist` tinha 61 400 / 21 166: o desenho final da delegação e as correções das verificações somaram ~2,6 KB min e ~0,8 KB gzip. Sem o estilo (`__NUCLO_STYLE__=false`), que é como a entrada JFB é compilada, o bundle cai 18% a 20%.

O `dist` também ficou 100% ASCII (conferido de novo no build final). O `main` tinha 1 byte não-ASCII (uma reticência numa mensagem), o que faz o V8 guardar o fonte inteiro como string de dois bytes.

### JFB rápido

Duas rodadas de 5 execuções por entrada (`--count 5`), nos benchmarks de CPU 01 a 09 e nos de memória 22 e 25, com a máquina livre. A primeira rodada foi na ordem base, perf, vanillajs, e a segunda na ordem inversa. Todas passaram no PlausibilityCheck. Os JSON e o `comparison.txt` estão em `nuclo-specs/benchmark-history/2026-12-05_final`, fora do repositório do nuclo.

Média das 10 execuções; entre parênteses, o fator contra o mais rápido da linha:

```
benchmark                  nuclo perf      main 0.3.51     vanillajs
01_run1k                  20.78 (1.08)    20.99 (1.09)    19.26 (1.00)
02_replace1k              21.93 (1.11)    21.84 (1.11)    19.73 (1.00)
03_update10th1k_x16       11.79 (1.00)    13.20 (1.12)    13.54 (1.15)
04_select1k                5.46 (1.17)     6.24 (1.34)     4.67 (1.00)
05_swap1k                 17.84 (1.09)    18.45 (1.13)    16.38 (1.00)
06_remove-one-1k          10.77 (1.04)    10.39 (1.00)    11.20 (1.08)
07_create10k             203.80 (1.07)   208.15 (1.09)   190.15 (1.00)
08_create1k-after1k_x2    24.56 (1.07)    24.30 (1.06)    22.97 (1.00)
09_clear1k_x8              9.28 (1.00)    10.10 (1.09)    10.32 (1.11)
geomean, tempo total            1.061           1.092           1.040
geomean, tempo de script        1.517           1.610           1.010
22_run-memory (MB)               2.20            2.33            1.84
25_run-clear-memory (MB)         0.84            1.02            0.65
```

- **Contra o `main`:** o geomean do tempo total cai 2,8% (−4,1% na primeira rodada, −1,5% na segunda), e o do tempo de script, 5,8%. Com 5 execuções por rodada, nenhuma linha de CPU passou na regra das duas rodadas. As maiores quedas no tempo de script foram swap1k (−41% e −57%), clear1k (−20% e −13%) e create10k (−10% e −14%). A memória caiu de verdade: 22_run-memory −6,3% e −4,8%, 25_run-clear-memory −17,8% e −18,0%.
- **Contra o vanillajs:** o nuclo perf fica 2% atrás no geomean (1,061 contra 1,040). Nas médias, é mais rápido no update10th, no remove e no clear, sem diferença real. É mais lento na criação de linhas, e essas diferenças passaram na regra: replace1k (+10% e +12%), create10k (+7% nas duas) e create1k-after1k (+6% e +8%). No tempo de script, criar 1 000 linhas custa quase o dobro (2,95 ms contra 1,54). A memória é 19% a 31% maior.
- Um JFB rápido anterior, com uma versão intermediária desta branch, deu 1,128 → 1,080 (−4,3%), com o vanillajs em 1,010. A ordem das três entradas foi a mesma; a diferença entre as duas execuções mostra o ruído de 5 execuções por rodada.

O objetivo de ser o melhor framework do JFB não foi alcançado. A distância para o vanillajs está na criação de linhas: cada linha ainda roda a função de linha do usuário, que monta a árvore de fábricas inteira (~1,15 KB alocados por linha) só para o template ler as folhas. É o item 2 dos próximos passos. Nesta rodada só entraram o vanillajs, o `main` e esta branch; a posição contra os outros frameworks precisa do JFB completo com eles.

## O que mudou, por área

### Lista e template: criação de linhas

- **A primeira linha também passa pelo template** (P1, M7). Antes ela era montada pelo caminho normal, registrada nos registries globais e depois "adotada" por um segundo percurso, `adoptTemplateLeaves` + `adoptMergedClass` (~1,7 KB min). Esse percurso foi apagado. O esqueleto sai sempre de `buildStaticRow`.
- **As folhas de cada linha ficam em posições fixas** (P2). `openLeaves` aloca um array do tamanho exato, e cada folha tem índice fixo. Saíram o cursor global `leafPos`, `leafCursor`, `restoreLeafCursor` e o try/finally por linha.
- **O patch não visita nós que não têm o que escrever** (M23, `inert`/`lastDom`). Cada `firstChild`/`nextSibling` é um getter do Blink que cria um wrapper JS. Na linha do JFB, 2 dos 9 getters por linha sumiram. No A/B isolado: create10k −4,8%, p < 0,001.
- **Atributo estático igual ao do clone:** é uma comparação e um `break`, sem nenhuma escrita (tpl-static-attr-fastpath).
- **Texto numérico:** `nodeValue = número`, sem `String()` (M2). Isso deixa o cache de número→string do V8 vazio quando o app passa `row.id`. A SSR (`NucloText`) converte com `String()` sozinha.
- **Records são o próprio snapshot dos itens** (listrt-02). Saiu a cópia `items.slice()` a cada sync. `lastSyncedItems` só existe quando algum item não gerou linha.
- **Sem época de flush nem FinalizationRegistry na lista** (listrt-01, listrt-06). O registro da lista é só um WeakRef no conjunto do scope.
- **Diff:**
  - o passo de linhas fixas e o mapa de duplicadas viraram um passo só, em ordem reversa (listrt-04);
  - `merged` é escrito direto, sem `windowRecords` (listrt-09);
  - o diff geral foi para `diffWindow` (M6), que nunca chega a ser compilado em listas que só fazem append ou clear. Código que nunca roda não ocupa heap.
- **Atalho para troca de duas linhas** (listrt-10): o caso swap faz dois `insertBefore` e nenhuma estrutura de chave. No A/B isolado, o swap1k fica 30–36% mais rápido com ele. Quando as duas linhas são vizinhas (uma linha desce uma posição, ou uma lista de dois itens é invertida), o primeiro movimento já põe a outra no lugar, e ela não é movida (a verificação final achou que ela era tirada e reinserida à toa, perdendo o foco).
- `flushRows` sai cedo quando a linha não tem folhas (adv-flush-skip-leafless); `updateListSet` não visita listas criadas no mesmo passe (listrt-16).
- **Erros:**
  - um resolver que lança erro dentro de uma linha agora é logado, como no resto do framework (tpl-flush-error-parity);
  - num erro durante o sync, os handlers das linhas também são liberados (listrt-18);
  - `removeRow` não quebra quando um `onDestroy` já tirou a linha do DOM.
- **O `dyn` de um record nunca é regravado** (fix A). A delegação gravava `record.dyn = null` na limpeza; um campo que só tinha arrays e recebe `null` muda de tipo, e o V8 descarta o código otimizado de `renderRow` para recompilá-lo. A limpeza agora decide pelo `rowShape`, sem tocar no record.
- **`<select>` com `selected` reativo nas opções** (achado na revisão, regressão desta branch): o sync devolvia ao `<select>` o valor antigo depois de as linhas que ficaram atualizarem as folhas, por cima de um `selected` que mudou no mesmo `update()`. O diff agora só devolve quantas linhas ficaram, e o `sync()` restaura o valor antes de atualizá-las.
- **Lista com um item só:** uma lista que só mostra um item (uma página de router, uma view escolhida por identidade) monta essa linha pelo caminho normal até mostrar dois ou mais. O template e a delegação só se pagam com várias linhas.
- **Setters que trocam os filhos ou o próprio elemento** (bugs do `main`): com `text` num `<a>` ou num `<option>`, o `defaultValue` de um `<textarea>`, o `value` de um `<output>` ou `outerHTML`, a linha clonada e corrigida saía diferente da mesma linha montada sozinha. Essas linhas agora vão pelo caminho normal. O `value` de um `<input type="file">` também é tratado como no build normal, e uma propriedade só de leitura (`form`, `list`) vira atributo, como lá.
- **Ordem das folhas no update** (regressão desta branch, achada na verificação): as linhas que ficam depois de um sync rodam as folhas na ordem em que estão na tela, como no `main`. Antes desta correção, a branch usava a ordem antiga.
- **Erro na conversão de uma folha** (bug do `main`): um valor que falha ao virar string (um className sem `toString`, por exemplo) lançava fora do try e apagava as linhas da lista. Agora o erro é logado, e as linhas e as outras folhas ficam.

### Eventos das linhas: delegação (aprovada)

Os handlers `on*` das linhas de template não são mais gravados como `el.onclick` em cada elemento (M1/E7). Cada `el.onclick` do Blink custa ~168 B: o mapa de EventTargetData, o vetor de listeners e o JSEventHandler. Com 2 handlers por linha no JFB, esse custo some na criação, e o clear deixa de ter trabalho por linha para os eventos.

Como funciona (desenho J, a versão final):
- o elemento onde a lista foi montada tem um listener de captura por tipo de evento, um só para todas as listas que delegam nele. Quando um evento passa por ele, `dispatchRow` acha, para cada lista, a linha do alvo e, pela posição na linha, os elementos entre o alvo e a linha que têm handler para aquele tipo. A linha é procurada sob o pai atual dos marcadores da lista, então uma lista cujos nós o app embrulhou (um `wrapInner()`) ou tirou e devolveu continua funcionando. Quando o alvo é conteúdo de outra árvore mostrado por um `<slot>` da linha (shadow DOM), a busca usa o `composedPath()` do evento;
- o handler não roda no pai. `dispatchRow` põe um listener comum no elemento mais fundo, e o handler roda quando o evento chega a esse elemento, onde o `onclick` dele rodaria. Esse listener se tira do elemento, chama o handler e, se o evento não foi parado, passa para o próximo elemento acima que tem handler;
- por isso `this`, `currentTarget`, `eventPhase`, `stopPropagation()`, um erro lançado, `return false` (que chama `preventDefault()`) e a ordem contra os listeners de outros elementos ficam como no `main`. O listener posto para um evento só roda para esse evento: outro evento que passe antes pelo elemento (um `dispatchEvent()` dentro de um handler, por exemplo) não o consome.

Isso substitui o `holdHandlers` que você tinha escolhido antes, que trocava ~3% de memória por tempo de clear. Substitui também o primeiro desenho da delegação desta branch, que rodava os handlers no próprio pai, na fase de captura. Aquele desenho rodava o handler antes dos listeners da linha, então um `stopPropagation()` neles não o impedia mais. Ele também tinha dois bugs que a revisão achou: um `forceUpdate()` dentro de um handler fazia handlers rodarem duas vezes, e o listener do pai sobrevivia à lista. As correções pediam um `WeakRef` e um `holdOff()`. O desenho J não tem esses problemas e é mais simples.

O que ainda difere do `main` (está nos READMEs e na seção `list()` do site de docs):
1. no próprio elemento, o handler roda depois dos listeners que o app pôs nesse elemento (no `main`, o `onclick` gravado na criação rodava antes deles), então um `stopImmediatePropagation()` num deles também impede o handler;
2. `el.onclick` lê `null` nas linhas que delegam, e gravar `null` nele não tira o handler; uma função gravada nele roda no lugar do handler só até `el.onclick` voltar a `null` (no `main`, ela trocava o handler de vez). Para desligar um handler, ele deve olhar uma flag no estado: o `update()` não troca os handlers de uma linha que fica;
3. o elemento de cada handler é achado pelo lugar na linha (em cada nível abaixo da linha, a tag e a posição entre os irmãos com a mesma tag), porque a linha não guarda referência a ele. Mover, pôr ou tirar um elemento à mão pode mudar esses lugares, e cada elemento recebe o handler do lugar que passa a ocupar, na própria linha ou em outra. Um elemento movido para fora das linhas não recebe nenhum, e uma linha que deixa de ser filha direta do elemento que tem os marcadores da lista, ou que sai, sozinha ou com a lista, do elemento onde a lista foi montada (um drag-and-drop que não passa pelo modelo), não roda nenhum dos seus. Guardar o elemento corrigiria isso, mas custa memória por linha, que é o que a delegação economiza;
4. a ordem dos atributos de uma linha de template no `outerHTML` pode diferir da de uma linha montada sozinha.

A verificação final rodou de novo as sondas e os fuzzers dos agentes contra o código corrigido. Fora essas quatro diferenças, os handlers rodam como no `main`. A única outra diferença vem do jsdom: num evento não cancelável (`focus`), um handler que retorna `false` marca `defaultPrevented` no `main`, porque o jsdom liga essa flag sem olhar `cancelable`. A delegação chama `preventDefault()`, que olha `cancelable`, como manda a especificação do DOM.

Não delegam: uma lista que ainda não teve dois itens (ver "Lista com um item só" acima), as linhas que o `hydrate()` reaproveita, uma lista montada direto num `DocumentFragment` que não é shadow root (as linhas dela ainda são clones do template; numa shadow root elas delegam), e linhas com um bloco `when()`, um modificador `on()`, uma chave `on*` que o elemento não tem como propriedade (como `onMyEvent`) ou um handler de touch, wheel, mousewheel ou com prefixo webkit. Essas linhas mantêm todos os handlers nos próprios elementos (no touch e no wheel, um listener não passivo no pai faria a rolagem esperar o JS). As linhas que um `forceUpdate()` reconstrói no lugar também voltam a ter os handlers nos próprios elementos. O `router.outlet()` tem uma linha por camada aberta, então a página de uma camada aberta com `push()` pode delegar. Quem decide é a primeira página que o outlet monta tendo duas linhas ou mais (uma página que um `forceUpdate()` reconstrói no lugar não conta): em geral a da primeira camada, mas a página base se o outlet for montado com uma camada já aberta. Se ela couber no template e não estiver nos casos acima, ela delega (uma página com um `list()` ou um `outlet()` dentro não cabe). Depois dela, delegam também as páginas com a mesma estrutura, mesmo uma página base aberta com `go()`. Uma página que não cabe desliga o template, e a primeira página de outra estrutura que o outlet monta depois (uma camada ou uma página base) também; as páginas montadas depois dela não delegam mais, até um `forceUpdate()` refazer a lista.

Memória:
- o pai segura as listas só por `WeakRef`. Uma lista vive enquanto vivem os seus marcadores (um `WeakMap` do marcador de início para a lista), como quando os handlers ficavam nas linhas. Uma lista apagada à mão (`innerHTML = ""` num pai que continua no documento) sai da memória com os seus nós, sem `update()` e sem evento. Na versão anterior, o listener de cada lista a segurava até o próximo evento daquele tipo no pai, o próximo `update()` ou outra lista delegar no mesmo pai (achado F1 da verificação final);
- o listener do pai não sai: é um por tipo de evento por pai, qualquer que seja o número de listas que passaram por ele. As referências mortas saem no próximo evento daquele tipo ou quando outra lista delega no mesmo pai. Uma lista cujo template recusa a primeira linha não põe listener;
- cada evento em andamento tem um registro pequeno (o evento e os handlers da linha), apagado quando o evento termina de passar pela linha. Um evento parado antes de chegar ao elemento da linha (por um listener de captura no caminho) deixa o registro até o próximo evento delegado da lista ou até a lista sair: no máximo um por lista;
- testes com GC real cobrem uma lista apagada à mão, liberada sem evento e sem `update()`, e uma linha clicada, liberada quando sai da lista sem nenhum evento depois; um teste de contagem de listeners confere que nada se acumula num elemento cujos eventos são sempre parados antes.

A busca da linha do evento tenta primeiro a linha do evento anterior (eventos seguidos, como `mousemove`, ficam numa linha só) e sai cedo quando o nó no nível da linha não tem a tag da linha.

Para voltar ao `holdHandlers` antigo: a delegação está contida em `holdHandlers`, `planDomDeep` e no passo de eventos de `instantiateTemplate` (`src/list/template.ts`), e em `delegate`, `dispatchHost`, `undelegate`, `dispatchRow`, `settled` e `forgetWaiting` (`src/list/runtime.ts`). Reverter é voltar essas partes ao `main`; o resto das mudanças da lista não depende delas. Nos A/Bs dos protótipos contra o `main` (E5 e E7), a delegação tirou ~325 KB do heap do DOM no run1k (2 000 handlers × ~165 B) e ~3,3 MB no run10k. Na métrica do JFB, o efeito foi pequeno no run1k (de +9 a −27 KB) e de −695 KB no run10k. Em bytes, a parte da delegação no runtime custa ~2,0 KB min e ~0,8 KB gzip (ver Bundle).

### Elementos, render, hydrate e forceUpdate

- **Builders de tag gravados na hora da carga** (tags-eager, M5, B6): eram globais preguiçosos (`defineLazyGlobal`, com 2 closures, um contexto e um descriptor por tag) e agora são propriedades de dados simples. Isso economiza 10–13 KB de heap ocioso e −279 B min.
- **Bug:** um elemento `<div id="main">` na página (a própria página do JFB tem um) bloqueava o registro de `main()`, por causa do acesso nomeado do `window`. A checagem agora é de propriedade própria (tags-own-guard).
- **Fábricas:**
  - `applyNodeModifier` chama a fábrica de elemento logo depois de ler `FACTORY_TAG` (nodemod-factory-shortcircuit/RH-7);
  - fábricas SVG usam o mesmo metadado (svg-factory-meta-unify), o que apagou `markSvgFactory` e `isSvgFactory`;
  - `applyAttributes` perdeu as flags de merge que todo chamador passava iguais (attr-params);
  - a checagem de objeto só com `className` usa for-in em vez de `Object.keys` (classname-object-check, RH-13).
- **forceUpdate** (−18% a −19%):
  - o claim de elementos pula espaço em branco só quando há texto no cursor (RH-1);
  - a limpeza de não-reclamados sai cedo;
  - o claim de texto puro lê o texto uma vez (RH-6);
  - o registro de raízes usa um slot `COMPONENT` na raiz e um array de WeakRef varrido ao dobrar de tamanho, sem FinalizationRegistry, cujo callback era O(n) por raiz coletada (RH-8);
  - o hydrate/forceUpdate não regrava `src` (exceto o de `<img>`), atributos SVG nem atributos sem propriedade no DOM (`data-*`, `aria-*`) que já têm o mesmo valor, então `src` de iframe e vídeo não recarrega (RH-2);
  - `scope()` não causa mais mutações de classe a cada passe (RH-3, `CLASS_BLIND`);
  - `forceUpdate(App(), parent)` começa na raiz que o `render()` ou o `hydrate()` deixou no pai: uma marca de símbolo na raiz. Com várias raízes no pai, ela só as distingue pela tag e começa na primeira que tem a tag da raiz nova, ou na primeira raiz se nenhuma tem essa tag. Quando a raiz nova sai direto de um builder de tag, um `<script>` ou um header ao lado que não sejam raízes não são mais reescritos (RH-10), e uma raiz única cuja tag mudou é trocada no lugar. Sem raiz marcada (SSR ainda não hidratado), ou quando a função passada não vem direto de um builder de tag (uma raiz de `when()`, `list()`, `region()` ou `into()`, que nunca é marcada, ou um NodeModFn escrito à mão, mesmo com a raiz marcada), o passe começa no primeiro filho que não é espaço em branco, como no `main`. Aí a árvore precisa vir primeiro no pai: um `<script>` ou outra raiz na frente faz o app ser montado de novo (trocando esse nó, se a raiz for um elemento, ou tomando a outra raiz, se ela for do mesmo tipo) e o antigo fica; numa raiz de `into()`, o conteúdo novo só fica até o próximo `update()`. A primeira versão começava no primeiro elemento com a tag da raiz e, quando a tag mudava, pegava um elemento posterior com a tag nova, mesmo de fora do app; a verificação achou isso;
  - um `forceUpdate()` sem argumentos chamado num `onMount` durante outro passe não perde nenhuma raiz (bug do `main`).
- **Lifecycle:**
  - `disposeElementLifecycle` sai na hora quando nada está pendente ou montado (C2, `liveCount`);
  - marcadores de region e into não ligam mais o modo de snapshot da limpeza para sempre (WR2): bastava um `region()` vivo para toda remoção pagar o snapshot.
- **Classe:**
  - um resolver `css()`/`cx()` usado como className reativo roda uma vez no build, não duas (new-css-class-double-eval);
  - o marcador STALE virou um Set do módulo, então os wrappers não ficam "modificados" para o GC (M12);
  - **saiu o `WeakSet` que marcava todo elemento com className reativo** (`reactiveClassNameFlags`). A tabela de um WeakSet não encolhe quando o GC apaga entradas mortas, então ela crescia com as linhas de vários ciclos entre dois GCs maiores: ~5 KB por ciclo no app stress (ver Leaks). No navegador, "tem className reativo" agora é lido do registro que o elemento já tem (`el[ENTRY]`). Num build de servidor, onde não há registro, uma marca de símbolo no próprio elemento faz esse papel, e o `renderToString()` gera a mesma classe que o `render()` (há testes de paridade nos dois ambientes).
- **`srcdoc` e o `data` de `<object>`** também não são regravados no hydrate/forceUpdate quando o valor é o mesmo. Eles são gravados por propriedade, e a checagem do RH-2 só olhava o caminho do `setAttribute` e o `src`. No `main`, o hydrate regrava todos.
- **Safari:** o `tags-own-guard` usava `Object.hasOwn`, que roda na carga e só existe a partir do Safari 15.4. Agora usa `Object.prototype.hasOwnProperty.call`.
- **`hydrate()` de novo sobre uma árvore viva** (HMR, ilhas que remontam):
  - o claim de texto tenta o texto puro antes do marcador `<!-- text-N -->` em todo passe. O conteúdo que o próprio nuclo montou não tem marcadores, e antes só o `forceUpdate()` tentava o texto puro, então o `hydrate()` não reclamava um ramo de `when()` que o servidor não tinha renderizado (bug do `main`);
  - todo elemento reclamado começa sem os resolvers do build anterior. Um className ou um texto que era reativo e ficou estático não volta mais ao valor antigo no próximo `update()` (bugs do `main`);
  - a marca de className reativo que o servidor grava só é lida no servidor ou dentro de um `renderToString()`. Um `render()` seguido de `hydrate()` no navegador mantém a classe que um modificador escreveu (regressão desta branch, achada na verificação).

### update(), registries e scope

- **Entradas reativas no próprio nó:** `node[ENTRY]`, lido em cada site, em vez de um objeto `entryStore` compartilhado (A-direct-entry/B10). O acesso compartilhado deixava os loads megamórficos, misturando Text e Element.
- **Arrays de resolvers no tamanho exato:** `[record]` em vez de `[]` seguido de push, que alocava um FixedArray de 17 slots (C6A/M8).
- **`update()` não chama passes cujo conjunto global está vazio** (M3). O índice do scope só começa quando existe a primeira raiz de scope, e as regiões só são podadas depois que alguma é registrada (`useRegions()`). Num app que não usa `when()`, `scope()` ou `region()`, esse código nem é compilado (o verificador mediu −40 KB de heap no runclear5).
- **Scope:** os Sets de membros são criados por tipo, só no primeiro membro, e os ids da raiz ficam num array (SCOPE-LAZY-SETS/M9).
- **Atributo reativo:** um só try/catch por atributo e uma só mensagem de erro (C3).

### when() e region()

- **`when()` sem classe** (WR5): o builder é uma função com os grupos em símbolos. O runtime fica no marcador de início (WR4), sem WeakMap e sem FinalizationRegistry (C5/M14).
- **Inserção direta antes do marcador final** (WR10/B9/C1/M18), sem o array `[node]` por item. `insertNodesBefore` e `safeInsertBefore` foram apagadas.
- **Fábricas SVG e `when()` aninhado pulam a inserção com escopo** (WR6, WR7). Um bloco quieto pula a marca de mount e a checagem do marcador final (WR8).
- **Region:** uma lista de views por id, em ordem de chegada (WR3). Saíram o FinalizationRegistry, `takeOrphans`, `pendView`, `unpend`, `showIn`, `waitingView` e `forgetPending` (−1,5 KB min). Também saiu a flag `claiming` (WR11).
- **Um só `removeRange(from, stop)`** em `shared/dom.ts` substitui seis laços iguais (WR13/B8).
- **Limpeza da árvore com uma pilha compartilhada** (C7B/M20), sem NodeList nem array por nó.
- **README:** a descrição de duas regions com o mesmo id estava errada (também no `main`). As views renderizadas depois da segunda region vão para ela, e as que a primeira já mostra ficam nela; o texto agora diz isso, e um teste fixa o comportamento.
- **Bug:** conteúdo que uma region monta durante o hydrate ou o forceUpdate não toma mais o elemento seguinte do servidor (WR1). Antes, esse elemento era reescrito e reconstruído, e perdia foco e estado de formulário.
- **Bug pré-existente no `main`:** quando um `when()` que fecha leva junto uma region e a view dela, a saída da view fazia a region montar o `empty` (ou a view de baixo) na subárvore já destacada, onde nada mais a desmonta. Agora a reconstrução espera o fim da limpeza em curso (`afterCleanup`) e confere de novo se a region ainda está registrada, no documento e vazia. A primeira correção desta branch (`cleanupWillVisit`) pulava a reconstrução. Quando a última view saía durante a remoção de outra parte da árvore, a region ficava vazia, e a busca varria a pilha da limpeza a cada linha removida (O(n²)). A verificação achou os dois problemas.
- **Registro de regions** (também no `main`): as entradas de árvores apagadas à mão só eram liberadas no próximo `update()`. Agora o próprio registro varre as entradas mortas de tempos em tempos: depois de 64 registros novos, e depois de tantos registros quantos estiverem vivos. As entradas de árvores apagadas que o GC ainda não coletou não contam como vivas (uma rajada delas adiaria a varredura seguinte), e uma view apagada para de esperar.
- **Pilha da limpeza:** a pilha compartilhada (C7B/M20) é liberada quando passa de 1 024 posições, então uma árvore grande removida uma vez não deixa uma pilha grande para sempre.

### Achados da verificação final, corrigidos

Uma última rodada de agentes adversariais (delegação, memória da delegação, hydration, regions e sync da lista) achou 14 problemas. Onze foram corrigidos, e o DS-3 em parte (o caso b). Cada correção tem um teste que falha quando ela é desfeita (checado por mutação). A suíte inteira passa: 3 430 testes em 260 arquivos.

| Achado | Gravidade | Correção |
|---|---|---|
| F1: o pai segurava uma lista apagada à mão (linhas, itens, handlers) | média | o pai guarda as listas por `WeakRef`, num listener por tipo de evento (ver Memória acima) |
| F2: uma lista cujos nós o app embrulhou perdia os handlers para sempre | média | a linha é procurada sob o pai atual dos marcadores; nós fora do documento não desligam a delegação |
| DS-1: conteúdo de um `<slot>` numa lista em shadow DOM não rodava os handlers da linha | média | busca pelo `composedPath()` quando a subida pelos pais não chega à lista |
| hydration-F2: `forceUpdate(App(), parent)` duplicava um app cuja raiz é `when()`/`list()`/`region()` quando outra raiz vinha depois | média | uma raiz sem tag começa no primeiro filho que não é espaço em branco, como no `main` |
| hydration-F1: `hydrate()` e `forceUpdate(fn, parent)` lançavam erro com uma função que não devolve raiz | média | `markRoot` aceita `null`/`undefined` |
| list-sync-1: duas linhas vizinhas trocadas moviam as duas e perdiam o foco | média | a segunda não é movida quando já está no lugar |
| DS-2: o mesmo `Event` despachado de novo depois de parado rodava handlers duas vezes | baixa | o despacho descarta as esperas antigas desse evento |
| DS-3b: um handler que tirava a própria linha à mão impedia os outros handlers da linha | baixa | a linha continua quando ainda está nos records da lista |
| F3: um `forceUpdate()` num handler, com o evento parado antes da linha, deixava um listener que segurava a lista antiga | baixa | não põe o listener no próximo elemento depois que a lista deixou de delegar |
| list-sync-2: `className: ""` estático virava `class=""` nas linhas clonadas (bug do `main` que o gate de um item tornava comum) | baixa | o patch tira o atributo, como o build normal |
| regions-1: um `render()` ou `update()` aninhado no `empty` de uma region desligava a region | baixa | o `empty` é montado antes do registro, como no `main` |
| regions-2: uma rajada de árvores apagadas sem `update()` adiava a varredura do registro | baixa | ver "Registro de regions" acima |

Ficaram documentados no README, sem correção barata: o caso a do DS-3 e o DS-4 (as diferenças 3 e 2 da delegação, acima) e o hydration-F3 (com várias raízes num pai, uma raiz cuja tag mudou deve ser reconstruída com `forceUpdate()` sem argumentos).

### Estilo e a flag `__NUCLO_STYLE__`

- **`--define:__NUCLO_STYLE__=false`** (F1) faz o bootstrap não instalar os globais de estilo, e o motor inteiro sai do bundle por tree-shaking: −12 KB min / −4,5 KB gzip num app que só faz `import 'nuclo'`. Sem a flag, nada muda. Ela está no README.
- **Motor mais enxuto** (C1: F3–F7, F9–F13, F16, F20, P18b):
  - a adoção das regras do SSR é feita numa passada só, com um Set;
  - a validação do nome de classe é uma regex no `css()`;
  - `getOrCreateGroup` substitui o `createGroup` duplicado;
  - `variants()` tem cache em trie, sem montar string a cada chamada;
  - `cx(r)` com um resultado só devolve o próprio `r`.
- **Bugs:**
  - `getCssText()` escapa `</style` (F19);
  - instâncias de `createCss()` re-registram as telas depois de `resetStyles()` (F16);
  - um `createCss()` com tema, criado depois que a folha já estava ligada, inseria os grupos `@media` na ordem de uso, então `css({lg})` antes de `css({md})` deixava `md` sobrescrever `lg` em telas largas, ao contrário de `getCssText()`. Agora `registerQueries()` cria os grupos na ordem do tema quando a folha está viva (bug pré-existente no `main`);
  - essa correção comparava o `document` da folha com o global sem conferir se ele existe. Num servidor que apaga o `document` global depois de ligar a folha, um `createCss()` com tema lançava `ReferenceError` (regressão desta branch, achada na verificação). Agora a comparação confere antes.

### Código duplicado ou morto removido

Das 45 entradas marcadas como redundantes ou mortas, 37 foram apagadas ou fundidas, 7 ficaram só como visões para testes e saem do bundle por tree-shaking (`entryStore` e `pendingViewCount`), e 1 ficou. Entre as apagadas ou fundidas:
- `classNameOf` (template) e `classNameFn` (modifiers) viraram uma função só, e `trySelectValue` e `isTextMarker` também foram unificados (B13);
- `arraysEqual`, `entryStore` (que ficou só como visão para testes, removida pelo tree-shaking), `WhenBuilderImpl`, `whenRuntimeByMarker`;
- os FinalizationRegistry de lista, when, region e forceUpdate. Fica só o das raízes de `scope()`.

A que ficou são os getters `nextSibling`/`previousSibling` de `NucloText`, só no bundle do polyfill de SSR (~80 B).

## Compilador: é necessário?

Não para estes ganhos. A branch do protótipo de compilador (`nuclo-compiler-poc`, que compila chamadas de tag em templates clonados) mediu cerca de −2,9% no geomean total do JFB contra a 0.3.48. Esta branch, só com runtime, mediu −2,8% contra a 0.3.51 no JFB rápido final (1,092 → 1,061) e −4,3% num anterior (1,128 → 1,080), com a mesma sintaxe e sem etapa de build. O motivo é que o `list()` já clona o esqueleto da linha em runtime: a árvore de fábricas da primeira linha é analisada uma vez (`analyzeFactory`), e cada linha, a primeira também, é um `cloneNode` mais o patch das folhas.

Onde um compilador ainda ganharia:
- cada linha ainda executa a função da linha do usuário, que monta a árvore de fábricas (closures e arrays) só para o template ler as folhas. São ~1,15 KB alocados por linha, iguais nos dois lados, e é a maior fonte de alocação que sobra;
- não teria o custo da primeira análise.

O custo seria uma etapa de build, código gerado por componente (que cresce com o app, contra o requisito de não inchar apps grandes) e dois caminhos para manter. O próximo passo de runtime recomendado (fábricas sem propriedades de símbolo e folhas lidas sem montar a árvore inteira) pega parte desse ganho sem compilador.

## O que não entrou e por quê

| Proposta | Motivo |
|---|---|
| F2: linhas fora do template guardam as próprias folhas reativas | Confirmada como o maior ganho restante, mas o patch proposto tinha duas regressões. A versão refinada do verificador corrige as duas (+717 B min). É o próximo passo recomendado. |
| listrt-15/RH-4: manter as linhas no template depois de hydrate()/forceUpdate() | Hoje as linhas reclamadas ficam no caminho normal até serem substituídas (um degrau de performance). A correção é arriscada: as linhas do SSR têm marcadores `text-N`, então os slots do template não batem. |
| B1/M4: uma entrada separada sem o estilo | A flag F1 dá o mesmo ganho mantendo uma entrada só. |
| B2/listrt-13: mangle de propriedades | A lista proposta quebra usuários: `css()` usa `first`/`last` como chaves. |
| B5: tirar as anotações `/* @__PURE__ */` | Elas são o que faz a F1 funcionar no `dist` publicado. |
| P3: for-in posicional nos atributos | A/B sem ganho significativo (−3,5%, p = 0,12). |
| E4: montar as linhas com o pai destacado | A/B sem ganho. |
| factory-child-fastpath: anexar a fábrica filha direto no caminho normal | O ganho no b-create não se confirmou na segunda rodada (−5,6% e −1,5%), e o `when` ficou 5,7% mais lento nela. |
| M13: entrada de texto como subclasse de WeakRef | Inseguro: prenderia linhas na memória (há um teste novo que pega isso). |
| M9 parte 3: um WeakRef por id de raiz única | +76 B no bundle para ~76 B por id; só vale com ids por linha. |
| WR16: marcadores `when-start` sem número | Muda o markup do cliente; é decisão sua. |
| Regravar o `src` de `<iframe>`/`<video>` no hydrate para o `onLoad` do iframe (ou o `onLoadedData` do vídeo) disparar | Recarregaria o recurso, e um iframe ou um vídeo perderia o estado. A diferença ficou documentada (ver abaixo). |
| Itens refutados na verificação | attr-dash, evattr-name-cache, RH-12, WR9, F15, F18, M10, M19, M22, listrt-17 e outros; ver FUNCTIONS.md. |

### Bugs pré-existentes achados e não corrigidos

Os dois existem igual no `main`, e nenhum está no caminho de performance:
- **`<option>` nova com `selected` verdadeiro** (sync F2): quando um `update()` cria uma `<option>` já selecionada (acrescentar um item e selecioná-lo, ou recarregar as opções e mudar a seleção), o `sync()` devolve ao `<select>` o valor anterior. A folha já guardou `true`, então nenhum `update()` seguinte corrige, e o `<select>` mostra o valor antigo. A correção é não restaurar o valor quando uma linha nova está selecionada.
- **Ordem dos grupos `@media` com a folha adotada do SSR** (b-adopted-gap): uma tela do tema sem regras no SSR ganha o grupo depois dos grupos adotados, então `md` pode sobrescrever `lg` em telas largas. A correção é inserir o grupo antes do grupo da próxima tela do tema.

## Mudanças de comportamento (para as release notes)

- A delegação de eventos das linhas, com as quatro diferenças descritas acima. Uma lista que só mostrou um item não usa template nem delegação.
- **Globais de tag:**
  - são dados simples instalados na carga e ganham do acesso nomeado do `window`;
  - `var_` é o mesmo builder que `globalThis.var`;
  - um global não-gravável com o nome de uma tag HTML que já guarda uma função (por exemplo, `main` definido com `writable: false`) agora faz o ESM lançar erro na carga. No `main`, o `Object.defineProperty` trocava esse global pelo builder nos dois builds, e só lançava erro, também nos dois, quando ele não era configurável. No `require('nuclo')` (CJS), que não roda em modo strict, a atribuição falha em silêncio: o global fica com o valor dele, e `main()` não é o builder.
  - um global gravável mas não configurável com o nome de uma tag HTML que já guarda uma função (o que `function main() {}` ou `var main = function () {}` cria num script clássico que roda antes do nuclo) agora é trocado pelo builder em silêncio, nos dois builds, e o código da página que chama `main()` passa a chamar o builder. No `main`, o `Object.defineProperty` lançava erro na carga, nos dois builds.
- **Globais de helper:** o bootstrap agora usa `Object.assign`, então um global não-gravável com o nome de um helper (`update`, `css`...) faz o `require('nuclo')` (CJS) lançar erro. Antes o CJS mantinha o valor dele em silêncio; o ESM já lançava.
- **forceUpdate:**
  - `forceUpdate(App(), parent)` começa na raiz que o `render()` ou o `hydrate()` deixou no pai; sem ela, ou quando a função passada não vem direto de um builder de tag (`when()`, `list()`, `region()`, `into()` ou um NodeModFn escrito à mão, mesmo que chame `div()`), no primeiro filho que não é espaço em branco: aí a árvore precisa ser esse filho, senão o app é montado de novo, o antigo fica e o nó em que ela começa pode ser trocado. O `forceUpdate()` sem argumentos não reconstrói raízes de `when()`, `list()`, `region()` ou `into()`. Com várias raízes no mesmo pai, ela só as distingue pela tag: começa na primeira com a tag da raiz nova, ou na primeira raiz se nenhuma tem essa tag. Então duas raízes com a mesma tag se confundem (a primeira é reconstruída com a árvore da outra), e uma raiz cuja tag mudou pode trocar outra raiz. Reconstrua essas raízes com `forceUpdate()` sem argumentos (montadas com `render(App)`, ou com `hydrate(App)` só a que vem primeiro no pai, porque o `hydrate()` começa no primeiro filho que não é espaço em branco), ou dê a cada uma um pai próprio.
  - Como no `main`, a forma explícita nunca registra uma raiz nem muda um registro, e uma raiz registrada que ela troca (a tag mudou) sai do registro do `forceUpdate()` sem argumentos. O que muda vem do novo ponto de partida: com uma raiz única cuja tag mudou e um `<script>` ou um header antes dela, o `main` reescrevia esse nó, e a raiz continuava registrada (o app aparecia duas vezes); agora ela troca a raiz, que sai do registro.
  - Uma raiz registrada durante um passe de `forceUpdate()` (um `onMount` que chama `render()`) só é reconstruída no passe seguinte.
- **hydrate/forceUpdate:** não regravam `src` (exceto o de `<img>`, que continua sendo regravado para o `onLoad` disparar), `srcdoc`, o `data` de `<object>`, atributos SVG nem atributos sem propriedade de mesmo nome no DOM (`data-*`, `aria-*`) quando eles já têm o mesmo valor. Propriedades como `title` e `value` continuam sendo regravadas. Por isso, um `onLoad` que o `hydrate()` põe num `<iframe>`, `<embed>`, `<object>` ou `<input type="image">`, e um `onLoadedData` ou `onCanPlay` num `<video>` ou `<audio>` com `src` (que nunca disparam `load`), só rodam para eventos que acontecem depois dele: no `main`, o `hydrate()` recarregava o recurso, e esses eventos disparavam de novo. A exceção é o WebKit (Safari): lá, gravar qualquer atributo de um `<embed>`, ou o `type` de um `<object>`, recarrega o recurso, mesmo com o valor igual. Como as propriedades continuam sendo regravadas, um `<embed>` com `type`, `width`, `id` ou outra propriedade, e um `<object>` com `type`, ainda recarregam no hydrate/forceUpdate do Safari, e o `onLoad` deles roda de novo, como no `main`.
- **Caso estreito de className:** um `update()` chamado no meio do build de um elemento (por um resolver, um modificador ou a função de linha de uma lista) poda o registro desse elemento, que ainda está fora do documento. Um className estático aplicado depois, no mesmo build, some quando um className reativo vem em seguida. No `main` ele ficava, porque o `WeakSet` sobrevivia à poda; nos dois, o primeiro className reativo já parava de atualizar com a poda.
- **Estilo:**
  - com `__NUCLO_STYLE__=false`, os globais de estilo não existem;
  - `cx(r)` com um só resultado devolve `r`;
  - `cx()` só memoiza pares de resultados;
  - um nome inválido em `css()` avisa uma vez por chamada;
  - um valor de variante herdado por protótipo é ignorado;
  - `keyframes()` deduplica pelo texto inteiro da regra.
- **Mensagens:**
  - o erro de atributo reativo é `Failed to update reactive attribute: <key>`;
  - os avisos são em ASCII;
  - o aviso de ids de região duplicados mudou de texto.
- **scope:** um app que só usa `update(id)` tem os conjuntos globais varridos apenas pelo `track()`.

## Próximos passos recomendados

1. **F2:** uma lista cujas linhas não usam template (por exemplo, com um modificador próprio, como o app stress) registra cada texto e atributo reativo nos registries globais. Cada registro custa ~75–160 B e ~150 ns a cada `update()`. A proposta guarda esses registros no record da linha, como as linhas de template já fazem. É o maior ganho restante em update e memória fora do template. Depois vem o listrt-15, que mantém as linhas no template depois de hydrate/forceUpdate, se valer o risco.
2. **Alocação das fábricas por linha:** cada linha ainda executa a função de linha do usuário, que monta a árvore de fábricas (closures e arrays) só para o template ler as folhas. São ~1,15 KB alocados por linha, iguais nos dois lados, e é a maior fonte de alocação que sobra no create. Fábricas sem propriedades de símbolo e folhas lidas sem montar a árvore inteira pegam parte do ganho de um compilador, sem etapa de build.
3. **Tamanho com o motor de estilo:** o gzip ficou 1,3% acima do `main`. Com a delegação aprovada, vale uma passada só de tamanho nas partes novas, medida em gzip, com um A/B rápido de CPU para cada mudança.
4. **JFB completo** (2 rodadas, ~2 h) com `nuclo-base051` contra `nuclo-perf` e os frameworks de referência, com a máquina livre.
5. Uma checagem pós-build de que `dist/*.mjs` é só ASCII.
