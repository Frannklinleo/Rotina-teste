# Rotina Diária de Manutenção — v16 sem fotos (cópia de trabalho, achatada)

## v16-glass — vidro fosco, mesmo modelo

Em 2026-12-04 o Leonardo pediu para manter o modelo dele e só deixar
mais "clean" e bonito, com efeito glass. Nada de estrutura mudou: mesmas
telas, mesma ordem (Hoje, abas Start up / Mecânica / Elétrica, cartões de
área, Anomalias, Admin, Registro de atividades, Preventivas, Dashboard,
menu inferior). O que mudou é só a roupagem:

- Cartões, painéis, modais, barra inferior, menu lateral e cabeçalho fixo
  viraram vidro fosco: fundo translúcido + `backdrop-filter: blur(18px)`
  (cartões) ou `blur(24px)` (modais e barras), com `saturate` para a cor
  não apagar.
- O fundo do app virou um gradiente bem suave (claro e escuro), para o
  vidro ter o que desfocar — sem ele o efeito não aparece.
- Texto continua em cor sólida (secundário levemente mais escuro no claro,
  0,66) para continuar legível sob luz forte; alvos de toque continuam
  ≥ 44 px; estados marcado/pressionado não mudaram.
- Tudo centralizado em `src/design-tokens.js` (PALETA: `superficie`,
  `superficieAlt`, `fundoGradiente`, `fundoTranslucido`, `vidro`,
  `vidroForte`, `sombraSuave/Flutuante/Barra`) e nas classes `.glass` /
  `.glass-strong` de `src/index.css` — nenhuma cor nova espalhada no
  código. O selo "Modo demonstração" continua visível em demo.
- Nenhuma função mudou: sem fotos (zero "foto"/"photo" em `src/`), modo
  demonstração, carrinhos da Área 7, tipos de campo do Admin, biblioteca
  de preventivas, fila offline e login (quando demo desligado) intactos.

Capturas da verificação do vidro em `verification-glass/` (Hoje, Área 7,
Admin).

> **Isto NÃO é a produção.** É a v16 com **todas as funções de foto removidas**,
> achatada na raiz do repositório para a branch `homologacao` (a Vercel compila
> o projeto Vite a partir da raiz). **Nada foi enviado para o GitHub, nada foi
> alterado no Supabase e nada foi publicado.** A v16 original está intacta em
> `~/workspace/your_files/rotina-v16/` e nenhum arquivo original em
> `~/workspace/user/files/` foi modificado. Nenhum segredo (chave, JWT, senha
> ou PIN) está em nenhum arquivo desta pasta.

## Por que esta cópia existe

O modelo aceito pela empresa não tem funções de foto: arquivamento de fotos,
relatórios com foto e salvar atividades com foto foram retirados para não
comprometer a segurança dos dados da empresa. A v16 original ainda trazia
essas funções; nesta cópia **tudo que envolve foto foi removido do código** —
não apenas escondido.

## O que foi removido (tudo, não só os botões)

- **Upload para o Supabase Storage:** `supaUploadFotoArea` (bucket
  `fotos-areas`), `supaUploadFotoAtividade` (bucket `fotos-atividades`),
  `supaUploadAvatar` (bucket `avatars`), `supaAtualizarFotoUrl`,
  `comprimirFotoUpload` (redução de imagem) e o helper genérico de upload.
- **Componentes e interface de foto:** `BotoesFoto`, `GradeFotos`, todos os
  `<input type="file" accept="image/*">` (câmera e galeria), todos os `<img>`
  de foto de usuário/atividade/área, o visualizador de foto em tela cheia
  (`fotoGrande`) e os ícones `Camera`/`ImageIcon` (o ícone do menu "Registro
  de atividades" passou a ser `FileText`).
- **Fotos nas áreas/checklist:** props `fotos`/`onAddFotos`/`onRemoveFoto`/
  `enviandoFoto` do `AreaModal`, selo `fotoCount` no `AreaCard`, estado
  `fotosPorArea` + chave `fotos:` do localStorage, `addFotos`/`removeFoto`/
  `totalFotos` e a seção "Fotos desta área".
- **Registro de atividades com foto:** `fotosAntesNovas`, `gravarFotos`,
  `adicionarFotos`, `excluirFoto`, `trocarFoto`, campos
  `fotos_antes`/`fotos_depois`/`foto_antes`/`foto_depois`, miniaturas nos
  cartões e as linhas de contagem de fotos no texto de compartilhamento.
  O registro de atividades **em texto** continua (título, data, categoria,
  descrições de antes/depois).
- **Relatórios com foto:** `abrirRelatorioFotos` + janela "Relatório de
  fotos", `photoReportOpen`, flag `MOSTRAR_BOTAO_FOTOS` e o botão (apagados,
  não só ocultos), `carregarImagemPdf`, `comprimirImagemPdf`, `fotosGrade`,
  `carregarImagemCors`, `desenharCover`, `canvasParaBlob` e o pipeline de
  relatório em canvas/PNG. Os relatórios passaram a ser **PDF em texto
  (jsPDF)**: `montarPdfAtividades` (compartilhar), `montarPdfRelatorio`
  (semanal/mensal) e o `montarPdf` diário em texto. As opções de formato PNG
  foram removidas dos modais de compartilhamento/relatório.
- **Avatares (`foto_url`):** removido do `select` de usuários, dos objetos de
  usuário (login/cadastro), do drawer/cabeçalho/perfil/dashboard (iniciais
  em todo lugar), do upload de foto do perfil (`handleFoto`, `fileRef`,
  `fotoCarregando`), do modal de edição de usuário e da função
  `usuarioFoto()` (apagada). O esquema do Supabase **não** foi alterado; o
  app apenas não lê mais `foto_url`. Dados de foto já guardados (chaves
  `fotos:` no localStorage, `foto_url` no banco) não são lidos nem apagados
  por esta cópia.

## O que foi mantido

- **Biblioteca de preventivas (texto):** continua — lê a tabela privada
  `preventivas` no Supabase (v15) e, sem Supabase, usa apenas
  `src/data/preventivas.sample.json` (5 itens genéricos de exemplo; **o
  `preventivas.json` real, com os 311 procedimentos, NÃO está nesta cópia**).
- Checklists em texto, valores numéricos e seleções, anomalias em texto
  (quadro + fluxo da v15), tela Hoje, Dashboard, Administração com tipos de
  campo (checkbox / numérico com unidade / seleção — `src/lib/campos.js`),
  seletor de carrinhos da Área 7 (62 carros — `src/components/CarrinhosLinha.jsx`)
  e fila offline (só dados em texto).
- `src/App.jsx`: 8.165 → 7.024 linhas. Só `src/App.jsx` e um comentário em
  `src/index.css` mudaram em relação à v16; `src/lib/`, `src/components/`,
  `package.json` e demais arquivos são idênticos aos da v16.

## Modo demonstração — sem login (só para a homologação)

A prévia da Vercel não tem as variáveis do Supabase, então o login do app
falhava com "Não foi possível conectar ao servidor (Supabase não
configurado…)". Para testar sem login, esta cópia ganhou um **modo
demonstração**, ligado pela variável `VITE_DEMO_MODE=true`:

- **Como ativar (Vercel):** no projeto `rotinadiariademanutencao`, em
  *Settings → Environment Variables*, criar `VITE_DEMO_MODE` = `true`
  **somente para o ambiente Preview** (nunca em Production) e fazer um novo
  deploy da `homologacao`. Localmente: `VITE_DEMO_MODE=true npm run build`
  (ou `.env` com a flag — ver `.env.example`).
- **O que acontece com a flag ligada:** o app abre direto na tela Hoje, sem
  o modal de login; entra como usuário fictício "Teste Demonstração"
  (`DEMO_USUARIO`, em `src/config.js`); o botão "Sair da conta" some do
  menu; e **nenhuma** chamada ao Supabase é feita (o `supaFetch` de
  `src/lib/supabase.js` recusa antes de qualquer `fetch`). Um selo "Modo
  demonstração" aparece no topo do app e no Admin.
- **O que funciona (só local, neste aparelho):** checklists (salvos em
  `localStorage`), anomalias (quadro + fluxo), seletor de carrinhos da
  Área 7 (62 carros), Admin (abre **sem PIN** e cria campos dos 3 tipos —
  checkbox, numérico com unidade e seleção — no rascunho local, visível na
  prévia do Admin), Registro de atividades em texto (criar/editar/excluir,
  guardado em `localStorage`, chave `atividades_demo_v1`), Hoje, Dashboard
  e biblioteca de preventivas (exemplo genérico).
- **O que NÃO funciona no modo demo:** login real, sincronização com o
  Supabase, Dashboard com dados de outros usuários (mostra zeros — não há
  servidor), publicação do Admin no servidor (o botão mostra o aviso e o
  rascunho fica só local), histórico do Admin, resumo IA (mostra aviso),
  alteração de PIN e edição de usuários (o PIN do demo não existe no
  servidor). **Nada do que for feito em demo vai para o Supabase nem para
  a produção.**
- **Sem a flag (ou com `VITE_DEMO_MODE=false`):** o login é **exatamente
  como antes** — modal de login + PIN de 4 dígitos via Supabase, Admin com
  desbloqueio por PIN via RPC `admin_verificar`. **Nunca ative a flag em
  produção nem junto com as chaves reais do Supabase** — ela desliga o
  login e o PIN do Admin.
- **Implementação (para revisão):** `src/config.js` (`DEMO_MODE`,
  `DEMO_USUARIO`), `src/lib/supabase.js` (guarda no `supaFetch`),
  `src/App.jsx` (usuário demo, sem tela inicial de login, sem validação de
  sessão, `supaUpsertRegistro`/`supaRegistrarAnomalia`/`atualizarAnomaliaApp`
  sem servidor, atividades em `localStorage`, Admin sem PIN e sem RPCs,
  resumo IA e PIN do Perfil bloqueados em demo, "Sair" escondido) e
  `src/main.jsx` (fila offline não sincroniza em demo).

## Estrutura desta cópia (achatada)

O conteúdo de `app-vite/` está na raiz: `index.html`, `package.json`,
`package-lock.json`, `vite.config.js`, `tailwind.config.js`,
`postcss.config.js`, `src/`, `public/`, `.env.example`, `.gitignore`, mais
`README-v16.md`, `ANALISE-v16.md`, `README-v16-sem-fotos.md` (este arquivo)
e `seguranca-migracao-v15.sql`. Sem `app-vite/`, sem `node_modules/`, sem
`dist/` na origem (o `dist/` só é gerado localmente para verificar o build).

## Atenção: arquivos antigos da branch `homologacao` NÃO são apagados pelo push

O push por snapshot (GitHub) só cria/atualiza arquivos — **não apaga** os que
já estão na branch. Depois do push, estes arquivos antigos continuam na
`homologacao` (vindos da `main`), mas o app **não os lê mais**:

- `preventivas.json` (311 procedimentos, na raiz) — o app lê a tabela
  privada do Supabase / o exemplo genérico, nunca este arquivo.
- `icon-192.png` e `icon-512.png` (raiz, 4,4 MB cada) — ícones antigos; o
  `public/manifest.json` desta cópia ainda referencia `/icon-192.png` e
  `/icon-512.png`, que **não existem em `public/`** (só `icon.svg`). Na
  prévia da Vercel o ícone do PWA ficará ausente até os ícones finais serem
  copiados para `public/` (ação manual pendente desde a v15 — não copiar os
  PNGs antigos de 4,4 MB sem conferir o que são).
- `manifest.json` e `sw.js` da raiz (versão antiga, arquivo único) — o build
  usa `public/manifest.json` e `public/sw.js` desta cópia.
- `README.md` da raiz (22 bytes, antigo) — mantido; os READMEs da v16 estão
  na raiz com nomes próprios.

O `seguranca-migracao-v15.sql` ainda menciona os buckets de foto em
comentários/políticas — os buckets ficam sem uso depois desta remoção; fechar
ou remover as políticas deles é uma ação manual futura, fora desta cópia.

## Verificação (2026-12-04)

### Modo demonstração (novo, 2026-12-04)

- `VITE_DEMO_MODE=true npm run build` → **sucesso** (~7 s; só o aviso
  pré-existente de chunk > 1200 kB). Build sem a flag também passa.
- Teste Playwright (Chromium headless, prévia do `dist/` com demo ligado):
  **26/26 checks, 0 erros de página/console** — Hoje abre sem modal de
  login e sem erro de Supabase, selo "Modo demonstração" visível, "Olá,
  Teste", "Faltam 59 de 59 itens hoje"; Área 7 com grade de 62 carrinhos,
  lote de 2 carros (46, 47) com anomalia "Resíduos travando o rodízio"
  confirmada, seleção limpa, 2/62 verificados e a anomalia presente no
  quadro após navegar; Admin abre **sem PIN**, com o aviso do modo demo, e
  cria 1 campo de cada tipo (checkbox, numérico, seleção — a área vai de 6
  para 9 checks); atividade salva só em texto ("Atividade demo teste") e
  aparece na lista; Dashboard abre.
- Com demo **desligado** (build sem a flag): o modal de login aparece
  exatamente como antes ("Bem-vindo de volta", LOGIN, SENHA (4 DÍGITOS),
  Entrar, Primeiro acesso? Cadastrar) e o "Sair da conta" volta ao menu.
- Durante a verificação foram achados e corrigidos 2 defeitos do modo
  demo: (1) o efeito que busca anomalias/registros no servidor ao trocar
  de página apagava as anomalias locais criadas no checklist — agora é
  pulado em demo; (2) o modal de login não era o único caminho para a
  tela de login — o "Sair da conta" também levava a ele, por isso o botão
  fica escondido em demo. O restante das falhas vistas no caminho eram do
  script de teste (seletores), não do app.
- `grep -rniE "foto|photo" src/` continua **zero**. Nenhum segredo
  adicionado; `.env.example` só tem placeholders e a flag documentada.

### Verificação anterior (remoção de fotos)

- `grep -rniE "foto|photo|image|camera|..." src/` → **zero ocorrências**.
  No resto da cópia, "foto" só aparece nos documentos (`ANALISE-v16.md`,
  `README-v16.md`, `seguranca-migracao-v15.sql`) e neste README — nunca no
  código. Os únicos "image" fora de docs/SQL são os MIME types dos ícones
  (`image/png`, `image/svg+xml`) em `index.html` e `public/manifest.json`.
- `npm install && npm run build` na raiz da cópia → **sucesso** (~6,6 s;
  só o aviso pré-existente de chunk > 1200 kB). `dist/` gerado com
  `index.html`, `manifest.json`, `sw.js` e `icon.svg`.
- Teste de renderização local (prévia do `dist/`, Chromium headless): a tela
  de login e a Hoje renderizam, com **0 ocorrências de "foto"**, **0
  `<input type="file">`** e **0 `<img>`** no DOM inicial; "Faltam 59 de 59
  itens hoje" (Mecânica com 59 itens, como na v16). O teste Playwright do
  agente de remoção (23/24 checks, 0 erros de página/console) cobriu Hoje,
  Área 7 (62 carrinhos), Registro de atividades, salvamento de atividade
  só em texto e PDFs em texto — um dos 24 checks não teve o motivo
  registrado, por isso o teste local acima foi refeito como confirmação.
- Admin com tipos de campo não foi exercitado no navegador (PIN via RPC
  `admin_verificar`, precisa de backend real); `PaginaAdmin` e
  `src/lib/campos.js` / `carrinhos.js` / `CarrinhosLinha.jsx` /
  `offlineQueue.js` são **idênticos aos da v16**.
- Não verificado em aparelho real: login/sincronização, offline do service
  worker nesta cópia e PWA. As ações manuais da v15 continuam pendentes
  (rotacionar a chave anon, rodar o SQL v15, `.env` novo, ícones finais).

## Arquivos para o push (branch `homologacao`)

31 arquivos de texto (UTF-8, 520.800 bytes no total), lista em
`/tmp/rotina-v16-sem-fotos-push-paths` (formato NUL). Excluídos do push:
`node_modules/`, `dist/`, `public/icon-192.png` e `public/icon-512.png`
(binários — e os PNGs antigos da branch ficam como estão, ver acima).
