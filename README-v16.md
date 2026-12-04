# Rotina Diária de Manutenção — v16 (cópia de trabalho)

> **Isto NÃO é a produção.** É uma cópia de trabalho com a análise de
> funções/design e as 2 features pedidas, para testar antes de levar
> qualquer coisa para o ar. **Nada foi enviado para o GitHub, nada foi
> alterado no Supabase e nada foi publicado.** Nenhum arquivo original em
> `~/workspace/user/files/` foi modificado. Nenhum segredo (chave, JWT,
> senha ou PIN) está em nenhum arquivo desta pasta — a verificação usou
> um mock local com valores fictícios (ver "Verificação").
>
> Base: `rotina-v15/` (não o GitHub — o `main` do
> `Frannklinleo/Rotinadiariademanutencao`, head `0dfa064`, está atrás da
> v14). A v15 continua intacta em `~/workspace/your_files/rotina-v15/`.

## O que está nesta pasta

| Arquivo / pasta | O quê |
|---|---|
| `app-vite/` | O app v16, como projeto Vite + React |
| `app-vite/dist/` | Build de produção já gerado (prévia local, modo demonstração) |
| `ANALISE-v16.md` | Análise de funções e design (industrial), com o que foi feito e o que ficou para depois |
| `seguranca-migracao-v15.sql` | Migração da v15 (pendente — a v16 **não** precisa de SQL novo, ver abaixo) |
| `verification/*.png` | Capturas do teste local (Hoje, Área 7, lotes, anomalias, admin, campos novos) |
| `README-v16.md` | Este arquivo |

## 1. O que mudou na v16

### Feature 1 — Admin: escolher o tipo do campo ao criar

Ao criar um campo de inspeção, o admin agora escolhe o tipo de
preenchimento (botões Checkbox / Numérico / Seleção no formulário):

1. **Checkbox** — marcar (Sim/Não / OK). É o comportamento atual dos
   itens de texto; nada muda para os checks existentes.
2. **Numérico com unidade** — valor + unidade. Unidades: `°C`, `bar`,
   `Psi`, `h`, `%`, `mm`, `A`, `V`, `rpm`, `L/min` ou personalizada, com
   valor de referência opcional (ex.: `< 40°C`).
3. **Seleção** — lista suspensa com opções editáveis. Padrão:
   `Operando`, `Parada`, `Manutenção`; o admin pode renomear, adicionar
   e remover opções, na criação e depois.

O admin também **vê o tipo de cada campo** (selo `checkbox`,
`numérico · °C`, `seleção · 4 opções`, `equipamento · N campos`,
`carrinhos 01–62`) e pode **trocar o tipo** de um campo já criado sem
perder o rótulo. Itens antigos continuam iguais: strings seguem
checkbox; equipamentos com `campos[]` seguem iguais; `itemEstaCompleto`
cobre os três tipos novos. O tipo fica guardado no próprio item da
rotina (JSON de `config_rotinas`), do mesmo jeito que os itens atuais
são persistidos — **nenhuma coluna nova no banco**.

> **Suposição — "blockchain":** a mensagem pedia como primeiro tipo
> "blockchain". No contexto (marcar / número / lista) isso é quase
> certamente **"checkbox"**, e foi implementado assim. **Leonardo, se
> você quis dizer outra coisa, me corrija** — o tipo está isolado em
> `src/lib/campos.js` (`TIPOS_CAMPO`).

### Feature 2 — Área 7 (Linha 1): carrinhos da linha de moldes + itens 7.4–7.7

A preventiva P-MEC-SEM-DIA pedia 7.4–7.7 e o app só tinha 7.1–7.3. A
Área 7 agora tem 6 itens (a Mecânica foi de 56 para 59 itens):

- 7.1, 7.2, 7.3 — como estavam;
- **campo interativo "Carrinhos da linha de moldes — rodízios (7.4) e
  autovents (7.6)"** — grade com os 62 carros (01–62), multi-seleção,
  "Todos" / "Limpar", contador, ir para o carro pelo número;
- 7.5 acoplamento do bico Pic Up e 7.7 pré-abridor de moldes — checks
  simples.

**Como funciona o campo de carrinhos** (`src/components/CarrinhosLinha.jsx`):

1. Toque nos carros para selecionar (um carro pode entrar em vários
   lotes — ex.: o 39 pode ter resíduo no rodízio e autovent OK).
2. Escolha **uma** anomalia para o lote (presets: Resíduos travando o
   rodízio, Rodízio com ruído, Rodízio com desgaste, Autovent com
   pequeno vazamento, Autovent com vazamento, Autovent não atua /
   válvula travada, Outro + descrição) ou marque os selecionados como
   **OK — sem anomalia** (OK **não** cria anomalia).
3. **Confirmar anomalia** cria 1 anomalia no quadro (aberta, com os
   carros na observação, responsável = quem registrou), mostra a
   confirmação com os carros e **limpa a seleção** para o próximo lote.
4. O card mostra sempre `N/62 verificados · X OK · Y com anomalia` e a
   lista de lotes do dia. O item só conta como completo quando o técnico
   toca em **"Concluir verificação dos carrinhos"** (pode reabrir) — ou
   quando os 62 foram verificados.

### Design — maturidade industrial (aplicado)

- **Selo de estado por área** no card: `PENDENTE` / `EM ANDAMENTO` /
  `CONCLUÍDA` + contador de anomalias abertas (⚠ n).
- **Busca de áreas** na rotina (por nome ou número).
- **Números em fonte monoespaçada** (progresso do dia, `ÁREA 07`,
  `19/62` dos carrinhos); linha de carrinhos na tela Hoje.
- **Alvos de toque 44 px** nos inputs/selects de campo e nos botões da
  grade de carrinhos (uso com luva).
- **Unidades normalizadas**: `" Bar"` → `bar`, `" Psi"` → `Psi` (10
  ocorrências; valores salvos não mudam).
- **Relatório** passa a incluir os lotes de carrinhos, os carros OK e
  os valores dos campos novos do admin.
- Favicon (`/icon.svg`) para não gerar 404 no console.
- Service worker e manifesto na versão `v16` (cache
  `rotina-manutencao-v16`).

A análise completa — incluindo o que **não** foi feito e por quê — está
em `ANALISE-v16.md` (§1.4 e §2.3).

## 2. SQL — não há migração nova na v16

Os tipos de campo vivem no JSON da config (`config_rotinas`) e as
anomalias de carrinhos usam as colunas existentes de `anomalias`
(`observacao` carrega `"Carrinhos 29, 35, … — Resíduos travando o
rodízio"`). **Nenhuma coluna nova é necessária**, por isso não há
arquivo `migracao-v16*.sql`. O `seguranca-migracao-v15.sql` continua
valendo como migração pendente da v15 (rodar no Supabase antes de
publicar qualquer versão — ver "Ação manual" abaixo).

## 3. Cenário de teste — o relatório de hoje (04/12/2026)

Usado como cenário exato da verificação (não foi salvo no Supabase —
os dados abaixo são o relato do Leonardo, reproduzidos no teste local):

- **Resíduos travando os rodízios:** carros 46, 47, 48, 52, 54, 59, 29,
  35, 36, 39, 42 (11 carros)
- **Rodízio com ruído:** carro 44
- **Autovent OK:** 57, 01, 21, 31, 39, 45 (6 carros — sem anomalia)
- **Autovent com pequeno vazamento:** 15, 51

Resultado esperado e verificado: **3 anomalias** no quadro (11 + 1 + 2
carros), **19/62 verificados · 6 OK · 14 com anomalia**, carro 39 ao
mesmo tempo num lote de anomalia e na lista de OK, seleção limpa após
cada confirmação.

## 4. Verificação (evidência, 2026-12-04)

- **Build:** `cd app-vite && npm install && npm run build` — **passou**
  (`✓ built in ~8 s`, bundle principal 1,52 MB — mesmo aviso de chunk
  grande da v15, ver TODO). O `dist/` entregue é o build limpo em modo
  demonstração (sem `.env`); a verificação abaixo usou um build de
  teste idêntico em código, apontado para um mock local (ver nota).
- **Teste automatizado (Playwright + Chromium, prévia local + mock
  HTTP do Supabase em `http://localhost:54321`, valores fictícios):**
  **34/34 checks passaram** (`/tmp/v16-test/verify-v16.mjs`, mock em
  `/tmp/v16-test/mock-supabase.mjs` — os scripts de teste ficam fora da
  entrega, em `/tmp`, e não fazem parte do app).
  - Hoje: "Olá, Teste", "Faltam 59 de 59 itens hoje", sem erros.
  - Busca filtra áreas ("Linha 1" sim, "Chiller" não).
  - Área 7: modal `ÁREA 07`, grade com 62 botões, 5 verificações
    simples agrupadas, rótulo 7.4/7.6.
  - Lotes: 11 carros resíduos → confirmação com a lista ordenada;
    carro 44 ruído; 15, 51 autovent; 6 carros OK sem anomalia;
    resumo `19/62 · 6 OK · 14 com anomalia`; 3 lotes listados;
    "Verificação dos carrinhos concluída"; lotes persistidos no
    `localStorage` (3 registros, 6 OK, concluído).
  - Quadro de Anomalias: 3 anomalias com os carros, prioridade e
    responsável (vindas do mock via GET, como um backend real).
  - Admin (PIN mockado): criar 1 campo de cada tipo na Linha 1
    (checkbox, numérico `°C` com referência `< 40°C`, seleção com
    4 opções incluindo "Em teste"); trocar tipo checkbox → numérico;
    salvar rascunho.
  - Publicação simulada (rascunho → cache de config publicada →
    recarregar): os 3 campos novos aparecem no checklist; preencher
    `38` no numérico e `Operando` no select (com "Em teste" na
    lista); progresso da Área 7: `3/9`.
  - Sem erros de console / requisições falhadas relevantes.
- **Dois defeitos achados pelo teste e corrigidos:**
  1. Selo de seleção mostrava "opçãoões" (pluralização errada em
     `rotuloTipoItem`, `src/lib/campos.js`) — corrigido e retestado.
  2. O teste inicial com interceptação de rotas do Playwright para um
     host fictício falhava nas requisições após o carregamento
     (`ERR_FAILED` sem chegar ao mock) — **quirk do ambiente de
     teste**, não do app: com um servidor HTTP local real, o mesmo
     fluxo passa 34/34, incluindo o GET do quadro após o POST.
- **Segredos:** varredura em `src/`, `index.html`, `public/`, SQL e
  `dist/` — **nenhum JWT, nenhuma URL real de projeto e nenhum valor
  de teste** (`localhost:54321` não está no `dist/` entregue). O
  `preventivas.json` original **não** foi copiado para esta pasta.
- **Capturas:** `verification/hoje.png`, `area7.png`,
  `area7-lotes.png`, `anomalias.png`, `admin.png`,
  `area7-campos-novos.png`.

### Não verificado / limitado

- O SQL da v15 **não** foi executado em Supabase real (só validado em
  sintaxe na v15). A v16 não acrescenta SQL.
- Login real, sincronização com o Supabase de produção e upload de
  fotos **não** foram testados (exigem as credenciais novas e o SQL
  aplicado). O teste usou sessão local + mock.
- O service worker v16 **não** foi testado neste ciclo (abortado no
  teste para evitar cache entre reloads); o código é o da v15 com a
  versão do cache trocada. Testar offline de novo antes de publicar.
- Os ícones PNG originais (`icon-192.png`, `icon-512.png`) **não**
  foram incluídos (como na v15) — copie-os do backup para
  `app-vite/public/` antes de publicar.
- O banco de fila offline (`rotina-v15-offline`, IndexedDB) manteve o
  nome da v15 de propósito, para não perder itens pendentes de quem
  vem da v15.

## 5. Ação manual — o que o Leonardo precisa fazer (produção NÃO está corrigida)

O que está pronto **nesta cópia** está acima. Isto aqui **ainda precisa
ser feito à mão**, na produção (mesmo que na v15, nada mudou aqui):

1. **Rotacionar a chave anon exposta no v14** (mais urgente): no
   Supabase, Settings → API → gere uma nova chave anon (e, se houver,
   revogue a antiga). **Não** cole a chave antiga no `.env` da v16.
2. **Rodar o SQL:** no Supabase → SQL Editor, cole
   `seguranca-migracao-v15.sql` e execute (ver a consulta de
   verificação no final do arquivo).
3. **Remover o `preventivas.json` do repositório público** e importar
   os 311 procedimentos para a tabela privada `preventivas`.
4. **Criar o `.env`:** em `app-vite/`, copie `.env.example` para
   `.env` e preencha com a **nova** URL e a **nova** chave anon. Nunca
   commite o `.env`.
5. **Copiar os ícones** do backup (`icon-192.png`, `icon-512.png`)
   para `app-vite/public/`.
6. **Confirmar o "checkbox":** se o primeiro tipo de campo que você
   pediu não era "checkbox" (sua mensagem dizia "blockchain"), me
   avise o que era — ver §1.
7. **Migrar senhas/PINs para hash** (não incluído — exige Supabase
   Auth): continua sendo o risco residual mais relevante.

## Como rodar / construir / publicar (esta cópia)

```bash
cd app-vite
cp .env.example .env   # preencha com os valores NOVOS
npm install
npm run build          # gera dist/
npm run preview        # prévia local em http://localhost:4173
# ou, para desenvolvimento:
npm run dev
```

**Publicar (só depois das ações manuais acima):** gere o build e
publique o conteúdo de `dist/` no GitHub Pages (ou na hospedagem que
você usa), com `manifest.json`, `sw.js` e os ícones na raiz. Não
publique a pasta `node_modules/` nem o `.env`. **Não** publique a
pasta `rotina-v16/` inteira — só o `dist/`.

## TODO (não incluído nesta entrega)

- Code-splitting do bundle (1,52 MB) — `dynamic import()` para
  Dashboard / relatórios / jsPDF.
- Foto obrigatória (ou justificativa) ao registrar anomalia; histórico
  de transições de anomalia (`historico` jsonb) preenchido pelo app.
- Vínculo check ↔ preventiva; contexto de turno; criticidade por regra.
- Visão densa por equipamento e preenchimento em grade para leituras
  repetidas (vaporeiras/bombas); detalhe da fila offline.
- Testes automatizados versionados no repo (o script desta entrega
  está em `/tmp/v16-test/` e não foi incluído na cópia).
