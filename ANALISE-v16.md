# Análise de funções e design — Rotina Diária de Manutenção v16

> Análise feita sobre a cópia de trabalho v15 (`rotina-v15/`, Vite + React,
> `app-vite/src/App.jsx`, `src/components/*`, `src/lib/*`), confrontada com a
> preventiva **P-MEC-SEM-DIA** (`COMPLETA_v14_preventivas_4_rn3g.json`, id 1,
> seção 7). Todos os pontos citam arquivo/função. O que foi corrigido na v16
> está marcado **[v16 — feito]**; o resto vai para "Depois da v16".

## 0. Resumo

O app já é um checklist funcional e, depois da v15, tem base séria (Vite,
offline com fila, tokens de design, tela Hoje, workflow de anomalias). O que
falta para parecer — e se comportar como — uma ferramenta industrial não é
"mais telas", e sim **fidelidade ao procedimento** (a rotina do app divergia
da preventiva), **dados estruturados em vez de texto livre** (o admin só
criava frases) e **leitura rápida do estado** (o que está OK, NOK, pendente
e com anomalia, por área, sem abrir cada card). A v16 fecha as duas lacunas
de função pedidas (tipos de campo no Admin; carrinhos da Linha 1) e aplica
as melhorias de design de maior prioridade e menor risco.

---

## 1. Funções — o que faltava e por quê

### 1.1 Área 7 (Linha 1) incompleta em relação à preventiva — [v16 — feito]

- **Preventiva** (P-MEC-SEM-DIA, id 1, seção 7): 7.1 tensionador, 7.2 Line
  Tracker, 7.3 redutor, **7.4 rodízios dos carrinhos, 7.5 acoplamento do bico
  Pic Up, 7.6 autovents, 7.7 pré-abridor de moldes**.
- **App v15** (`AREAS_MECANICA`, `App.jsx:310`, id 7 "Linha 1"): só 3 itens
  (7.1–7.3). Os itens 7.4–7.7 **não existiam no app** — o técnico podia
  concluir a Linha 1 sem nunca olhar rodízio, Pic Up, autovent ou
  pré-abridor. É divergência entre procedimento e ferramenta: o relatório
  diz "rotina feita" e a preventiva não foi cumprida.
- **v16**: a Área 7 passa a ter 6 itens — 7.1, 7.2, 7.3 (inalterados), um
  campo interativo **"Carrinhos da linha de moldes — rodízios (7.4) e
  autovents (7.6)"** (`tipo: "carrinhos"`, `App.jsx` id 7), **7.5 Pic Up** e
  **7.7 pré-abridor** como checks simples. O total da Mecânica vai de 56
  para 59 itens. Ver §3 para o desenho do campo de carrinhos.

### 1.2 Admin só criava check de texto — [v16 — feito]

- **v15**: `addCheck()` (`App.jsx`, `PaginaAdmin`) fazia só
  `itens.concat([texto])` — um item string, ou seja, um check de marcar.
  Não havia nenhuma forma de criar os outros dois formatos que o app já
  sabia renderizar.
- **Mas o motor já existia**: `CampoInput` (`App.jsx:4706`) renderiza
  `tipo: "number"` (com `unidade` e `recomendado`) e `tipo: "select"` (com
  `opcoes`); `itemEstaCompleto` (`App.jsx:910`) já decidia completude por
  `campos[].id` em `status.valores`. Só que esses campos só existiam
  **fixos** nas definições de `AREAS_MECANICA`/`AREAS_ELETRICA` (Skid de
  TDI, queimadores, vaporeiras, bombas de vácuo, compressores) — o admin
  não os alcançava.
- **Consequência prática**: qualquer leitura nova (temperatura, pressão,
  horímetro) exigia editar código e republicar o app; na prática, o time
  voltava a escrever o valor no campo de observações, em texto livre —
  dado que não entra no relatório estruturado (`formatarValoresArea`,
  `App.jsx:6486`) nem no resumo de IA.
- **v16**: o admin cria três tipos — **checkbox** (string, comportamento
  atual), **numérico com unidade** e **seleção com opções editáveis** — e
  pode ver e trocar o tipo de um campo já criado. O tipo fica no próprio
  item (JSON da config, sem coluna nova no banco); `itemEstaCompleto`
  cobre os três tipos; o relatório inclui os valores novos. Detalhes em
  `README-v16.md`.

> **Suposição registrada — "blockchain":** a mensagem do Leonardo pedia
> como primeiro tipo "blockchain". No contexto (tipos de preenchimento de
> um campo: marcar / número / lista) isso é quase certamente **"checkbox"**
> (marcar). A v16 implementa o primeiro tipo como **checkbox** (Sim/Não /
> OK, o comportamento atual dos itens string). **Leonardo, se você quis
> dizer outra coisa, me corrija** — o tipo está isolado em
> `src/lib/campos.js` (`TIPOS_CAMPO`) e dá para renomear/trocar sem tocar
> no resto.

### 1.3 Unidades e opções fixas — [v16 — parcialmente feito]

Contagem exata no código v15 (`App.jsx`, `unidade: "..."`):

| Unidade | Ocorrências | Onde |
|---|---|---|
| `°C` | 18 | temperaturas (skid TDI, queimadores, secador, etc.) |
| `h` | 16 | horímetros / horas em carga |
| ` Bar` (**com espaço à esquerda**) | 8 | pressões das 4 vaporeiras (×2 definições: mecânica e elétrica) |
| ` Psi` (**com espaço à esquerda**) | 2 | pressão do manômetro de linha (×2) |
| **Total de campos numéricos** | **44** | |

- **Inconsistência**: `" Bar"` e `" Psi"` têm um espaço à esquerda (o
  sufixo aparecia como `"38 Bar"` com espaço duplo depois do valor, e o
  relatório concatenava `valor + unidade` do mesmo jeito). **[v16 —
  feito]**: normalizado para `"bar"` e `"Psi"` nas 10 ocorrências
  (`sed` + conferência por `grep`); valores salvos não mudam (o banco
  guarda só o número).
- **Opções de seleção**: os 24 campos `tipo: "select"` do app usam
  **sempre e só** `["Operando", "Parada", "Manutenção"]` — sem variação e
  sem edição. **[v16 — feito]**: o admin cria seleções com essas 3 opções
  como padrão, mas pode renomear, adicionar e remover opções por campo
  (`src/lib/campos.js`, `OPCOES_SELECT_PADRAO`).
- **Unidades novas na v16** (só no seletor do admin, sem tocar nos 44
  campos existentes): `%`, `mm`, `A`, `V`, `rpm`, `L/min` + unidade
  personalizada. Nenhum campo existente mudou de unidade.

### 1.4 O que ainda falta em funções (não feito na v16)

1. **Evidência obrigatória na anomalia.** Hoje a anomalia nasce de um
   texto (`changeAnomalia`, `App.jsx:6380`, e `registrarAnomaliaCarrinhos`
   na v16) sem foto obrigatória. Em indústria, anomalia sem evidência
   volta como "não reproduzido". Falta: exigir ao menos 1 foto (o app já
   tem upload de fotos por área) ou justificar "sem foto".
2. **Histórico de transições de anomalia.** O SQL v15 criou `historico`
   (jsonb) em `anomalias`, mas o app não o escreve (`README-v15.md`,
   TODO). Hoje não dá para saber quem moveu "aberta → em andamento →
   resolvida" nem quando.
3. **Vínculo preventiva ↔ check.** `carregarPreventivas`
   (`src/lib/preventivas.js`) lê a tabela `preventivas`, mas a tela
   Preventivas só exibe; não há vínculo entre um check da rotina e a
   preventiva que o originou (ex.: item 7.4 ↔ P-MEC-SEM-DIA §7.4). A
   divergência do §1.1 só foi achada por leitura manual — deveria ser
   verificável pelo app.
4. **Turno / equipe.** Não existe contexto de turno no app: dois técnicos
   no mesmo dia sobrescrevem o mesmo `rotina:<tipo>:<data>` por usuário,
   mas não há "turno A/B" nem passagem de turno. O relatório não diz em
   que turno a anomalia foi achada.
5. **Priorização por criticidade.** Anomalias nascem sempre com
   `prioridade: "media"` (`changeAnomalia`; v16 usa a prioridade do preset
   de carrinhos). Não há regra do tipo "vazamento de TDI = crítica".

---

## 2. Design — genérico ou industrial?

### 2.1 O que já era industrial na v15 (não mexido)

- Tokens centralizados (`src/design-tokens.js`), alvo de toque 44 px
  (`.btn-touch`), foco visível, zoom permitido, contraste corrigido.
- Sub-cards por grupo de equipamentos (`SubCardGrupo`, `App.jsx:4761`)
  com resumo Operando/Parada/Manutenção — o melhor padrão do app.
- Tela Hoje com progresso, anomalias e "quem já registrou".

### 2.2 O que ainda parecia checklist genérico — e o que a v16 fez

| # | Problema (v15) | Onde | v16 |
|---|---|---|---|
| 1 | **Sem selo de estado por área.** O card (`AreaCard`, `App.jsx:4592`) mostrava `x/y` e uma barrinha fina — para saber se a área está pendente, em andamento ou concluída era preciso ler número. Em chão de fábrica, estado se lê por cor + palavra. | `AreaCard` | **[feito]** selo `PENDENTE` / `EM ANDAMENTO` / `CONCLUÍDA` + contador de anomalias abertas (⚠ n) no card. |
| 2 | **Sem busca na rotina.** 13 áreas na Mecânica (59 itens) numa lista de rolagem longa; achar "Linha 1" exigia rolar. | página checklist (`App.jsx:7749`) | **[feito]** busca por nome/número da área, com "nenhuma área com esse nome". |
| 3 | **Números sem padrão.** Contagens em fonte proporcional; códigos de área como "ÁREA 7". | `AreaModal`, `TodayScreen`, checklist | **[feito]** números de progresso em `font-mono tabular-nums`; código da área com zero à esquerda (`ÁREA 07`); contagem de carrinhos `19/62` em mono. |
| 4 | **"Hoje" sem o dado do dia.** A tela Hoje não mostrava o andamento dos carrinhos — o item mais trabalhoso da Linha 1. | `TodayScreen.jsx` | **[feito]** linha "Carrinhos Linha 1: 19/62 verificados · 6 OK · 3 anomalia(s)" quando há dado. |
| 5 | **Campos de número/select com 33 px de altura.** `CampoInput` usava `py-2` (~33 px) — abaixo do mínimo de 44 px para luva. | `CampoInput` | **[feito]** `min-h-[44px]` em inputs e selects; botões da grade de carrinhos com 44 px e primários com `py-3`. |
| 6 | **Unidades com espaço** (ver §1.3). | definições de áreas | **[feito]** normalizado. |
| 7 | **Anomalia invisível no card da área.** Uma área com anomalia aberta parecia igual a uma sem. | `AreaCard` | **[feito]** selo vermelho com contagem (vem de `anomaliasHoje`, `App.jsx`). |
| 8 | **Relatório sem os carrinhos.** `formatarValoresArea` só listava `campos[]`; anomalia de carrinho não aparecia no texto do relatório. | `reportText` (`App.jsx:6506`) | **[feito]** lotes e carros OK entram no relatório. |

### 2.3 O que fica para depois (design)

1. **Visão densa por equipamento.** Hoje cada equipamento é um card
   grande; um supervisor quer uma tabela densa (equipamento | leitura |
   referência | estado) numa só tela, sem abrir 13 modais. É o próximo
   passo de design, mas muda a navegação — não cabe numa correção
   pontual.
2. **Foto obrigatória / miniatura da evidência no card de anomalia.**
   Ligado ao item 1 de §1.4.
3. **Modo "lote" para leituras repetidas.** Vaporeiras 1–4 e bombas de
   vácuo 1–5 pedem a mesma leitura 4–5 vezes; um preenchimento em grade
   (uma linha por equipamento, uma coluna por campo) seria mais rápido
   que 5 sub-cards.
4. **Indicador de fila offline além do contador.** O `OnlineIndicator`
   mostra "N pendentes", mas não diz *o quê* está pendente nem permite
   reenviar/apagar um item. Em auditoria, isso importa.
5. **Contraste do selo "EM ANDAMENTO" no tema escuro** e revisão geral de
   contraste após os novos selos (não medido com ferramenta nesta
   entrega — conferência visual apenas).
6. **Code-splitting do bundle (1,49 MB → 1,52 MB na v16).** Herdado da
   v15; `jsPDF`/`html2canvas` continuam no bundle principal. Não piorou
   de forma relevante, mas continua no TODO.

---

## 3. O campo de carrinhos — decisões de desenho (v16)

Implementação: `src/lib/carrinhos.js` (regras) +
`src/components/CarrinhosLinha.jsx` (UI) + item `{ tipo: "carrinhos" }`
na Área 7 + `registrarAnomaliaCarrinhos` / `changeCarrinhos` no
`MaintenanceApp`.

- **62 botões, multi-seleção.** Grade 6 colunas, 44 px de altura, número
  em mono (`01`–`62`), `aria-pressed`/`aria-label` por carro. Estados
  visuais: selecionado (accent), OK (verde), com anomalia (vermelho),
  destaque de busca (anel azul). "Todos" / "Limpar" + contador de
  selecionados + **ir para o carro pelo número** (campo + botão Ir, com
  rolagem e destaque temporário).
- **Uma anomalia por lote.** Presets: "Resíduos travando o rodízio",
  "Rodízio com ruído", "Rodízio com desgaste", "Autovent com pequeno
  vazamento", "Autovent com vazamento", "Autovent não atua / válvula
  travada", "Outro (descrever abaixo)" + detalhe livre opcional
  (obrigatório quando "Outro"). Confirmar cria **1 anomalia** no quadro
  (`anomalias`, `status: "aberta"`, responsável = quem registrou,
  prioridade do preset) com observação
  `"Carrinhos 29, 35, … — Resíduos travando o rodízio"`, **limpa a
  seleção** e lista o lote no card. Sem Supabase, a anomalia fica no
  quadro local e o lote persiste no `localStorage` do dia; com Supabase,
  vai por `POST /anomalias` (e para a fila offline se falhar).
- **OK não é anomalia.** "Marcar selecionados como OK — sem anomalia"
  só alimenta a lista `ok`; nenhum registro de anomalia é criado. O
  card mostra `OK hoje: 01, 21, …` separado dos lotes.
- **Mesmo carro em vários lotes.** O estado é por lote
  (`registros: [{ id, tipo, carros, descricao }]`), não por carro — o
  carro 39 pode estar no lote de resíduos e também marcado OK no
  autovent, como no relatório de hoje. "Verificados" = união de OK +
  carros dos lotes.
- **Completude honesta.** O item só conta como completo com o atestado
  **"Concluir verificação dos carrinhos"** (ou com os 62 verificados).
  Marcar 19 carros não finge que os 62 foram vistos — o card mostra
  sempre `N/62 verificados`. Atestado pode ser reaberto ("Reabrir").
- **Sem coluna nova no banco.** A anomalia usa as colunas existentes
  (`area_id`, `area_nome`, `observacao`, `status`, `prioridade`,
  `responsavel`, `prazo`); os carros vão na observação, no mesmo formato
  do relatório do dia. Por isso **não há arquivo SQL novo na v16** —
  nada a migrar. (Uma futura `carrinhos jsonb` em `anomalias` deixaria
  os lotes consultáveis por carro, mas exigiria mudar o POST e a
  migração; não é necessário para o fluxo.)

## 4. Arquivos tocados (v16)

| Arquivo | O quê |
|---|---|
| `app-vite/src/lib/campos.js` | **novo** — tipos de campo, unidades, opções padrão, criação/conversão de itens |
| `app-vite/src/lib/carrinhos.js` | **novo** — 62 carros, presets, formatação, estado do campo |
| `app-vite/src/components/CarrinhosLinha.jsx` | **novo** — grade, lotes, OK, atestado |
| `app-vite/src/App.jsx` | Área 7 (7.4–7.7); `itemEstaCompleto` p/ 3 tipos + carrinhos; `estadoInicial`/`sanitizarStatus` com `carrinhos`; `CampoInput` 44 px + `mostrarRotulo`; `CardCampoUnico`; `AreaModal` classifica 5 tipos de item e mostra `ÁREA 07`; `PaginaAdmin` cria/edita/troca tipos; `AreaCard` com selo + anomalias; busca de áreas; relatório com carrinhos e campos únicos; `registrarAnomaliaCarrinhos`/`changeCarrinhos`; unidades `bar`/`Psi` normalizadas; favicon |
| `app-vite/src/components/TodayScreen.jsx` | linha de carrinhos + números em mono |
| `app-vite/index.html` | `<link rel="icon" href="/icon.svg">` |
| `app-vite/package.json`, `public/sw.js`, `public/manifest.json`, `src/config.js`, `src/main.jsx`, `src/lib/supabase.js`, `src/design-tokens.js` | versão v15 → v16 (cache do SW `v16`); referências a README-v16 |
| `ANALISE-v16.md`, `README-v16.md` | este arquivo e o guia da entrega |
| `verification/*.png` | capturas do teste (Hoje, Área 7, lotes, anomalias, admin, campos novos) |
| `seguranca-migracao-v15.sql` | mantido como está (migração pendente da v15; a v16 não precisa de SQL novo) |
