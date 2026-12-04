// ---------------------------------------------------------------------------
// v15 — Design tokens: ÚNICA fonte de verdade visual do app.
// Antes (v14): cores fixas espalhadas pelo código (ex.: #FFFFFF 65x, #DC2626
// 17x, #14171C, #D97B29...), sem escala de tipo e sem raio/espaçamento padrão.
// Agora: todo componente novo usa TOKENS. O App.jsx foi migrado para usar
// TOKENS.colors nas ocorrências citadas como string ("#...") e PALETA abaixo.
// Restam ocorrências em templates de impressão/PDF (texto de documento, não
// UI) — ver README-v16.md, TODO.
//
// v16-glass — vidro fosco (glassmorphism) sobre o modelo do usuário: as
// superfícies viraram translúcidas (superficie / superficieAlt) e ganham
// desfoque via `vidro` / `vidroForte` (backdrop-filter). O fundo virou um
// gradiente suave (fundoGradiente) para o vidro ter o que desfocar, e o
// `fundo` sólido continua existindo para bordas e telas de espera.
// Regra de legibilidade: texto sempre em cor sólida sobre o vidro; o
// desfoque nunca é aplicado a texto, só a cartões, painéis e barras.
// ---------------------------------------------------------------------------

// GLASS — valores de vidro. Cartão comum: vidro (18px). Modal, barra
// inferior e cabeçalho fixo: vidroForte (24px). O saturate compensa o
// "apagamento" que o blur causa nas cores.
export const GLASS = {
  blurCard: 'blur(18px) saturate(1.4)',
  blurStrong: 'blur(24px) saturate(1.6)',
};
export const TOKENS = {
  colors: {
    ink900: '#0E1116',
    ink800: '#14171C',
    ink700: '#12151A',
    paper: '#F7F7F5',
    paperAlt: '#EFEFEC',
    surface: '#FFFFFF',
    surfaceAlt: '#F2F2EF',
    text: '#171717',
    // v15: texto terciário com contraste elevado (antes: 40% de opacidade,
    // abaixo do mínimo legível). Claro 0,62 / escuro 0,65.
    // v16-glass: 0,66 no claro — o texto secundário precisa de um pouco mais
    // de corpo por cima do vidro fosco.
    textSecondary: 'rgba(23,23,23,0.66)',
    textTertiary: 'rgba(23,23,23,0.62)',
    textTertiaryDark: 'rgba(255,255,255,0.65)',
    textSecondaryDark: 'rgba(255,255,255,0.72)',
    accentMecanica: '#D97B29',
    accentMecanicaDark: '#C2622B',
    accentEletrica: '#3B82F6',
    accentEletricaDark: '#2563EB',
    accentStartup: '#2DD4BF',
    accentStartupDark: '#14B8A6',
    success: '#16A34A',
    successDark: '#3DDC84',
    danger: '#DC2626',
    dangerSoft: '#E24B4A',
    warning: '#D97706',
    focus: '#2563EB',
  },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
  radius: { sm: 8, md: 12, lg: 16, xl: 24, full: 9999 },
  // Escala de tipo (px): nada abaixo de 12px para texto de leitura.
  type: {
    caption: 12,
    body: 14,
    bodyLarge: 15,
    title: 18,
    display: 22,
  },
  touch: {
    // Alvo mínimo de toque (WCAG / uso com luva no chão de fábrica).
    min: 44,
  },
  focus: {
    outline: '2px solid #2563EB',
    offset: '2px',
  },
};

// PALETA — mesma forma usada pelo v14, agora derivada de TOKENS.
// "claro" é o padrão; "escuro" é a opção do Perfil.
export const PALETA = {
  claro: {
    fundo: TOKENS.colors.paper,
    fundoAlt: TOKENS.colors.paperAlt,
    // v16-glass: gradiente suave do fundo (o vidro desfoca sobre ele).
    // Mantido bem discreto para o texto continuar legível sob luz forte.
    fundoGradiente: 'linear-gradient(180deg, #F3F5F2 0%, #F7F7F5 34%, #EFF1EF 68%, #F1EEE8 100%)',
    // v16-glass: fundo translúcido para cabeçalhos fixos (com vidroForte).
    fundoTranslucido: 'rgba(247,247,245,0.78)',
    // v16-glass: cartões translúcidos — o desfoque vem de `vidro`.
    superficie: 'rgba(255,255,255,0.72)',
    superficieAlt: 'rgba(255,255,255,0.55)',
    // v16-glass: desfoque do vidro (usar como backdropFilter).
    vidro: GLASS.blurCard,
    vidroForte: GLASS.blurStrong,
    sombraSuave: '0 2px 8px rgba(23,23,23,0.06)',
    sombraFlutuante: '0 16px 48px rgba(23,23,23,0.18)',
    sombraBarra: '0 -8px 40px rgba(23,23,23,0.16)',
    borda: 'rgba(23,23,23,0.10)',
    bordaForte: 'rgba(23,23,23,0.16)',
    texto: TOKENS.colors.text,
    textoSecundario: TOKENS.colors.textSecondary,
    textoTerciario: TOKENS.colors.textTertiary,
    textoInverso: TOKENS.colors.surface,
    overlay: 'rgba(23,23,23,0.45)',
    sucesso: TOKENS.colors.success,
    sucessoSoft: 'rgba(30,158,90,0.10)',
    alerta: TOKENS.colors.accentMecanicaDark,
    alertaSoft: 'rgba(194,98,43,0.10)',
  },
  escuro: {
    fundo: TOKENS.colors.ink900,
    fundoAlt: TOKENS.colors.ink700,
    // v16-glass: gradiente suave do fundo (o vidro desfoca sobre ele).
    fundoGradiente: 'linear-gradient(180deg, #12161D 0%, #0E1116 40%, #10151B 75%, #121A16 100%)',
    // v16-glass: fundo translúcido para cabeçalhos fixos (com vidroForte).
    fundoTranslucido: 'rgba(14,17,22,0.78)',
    // v16-glass: cartões translúcidos — o desfoque vem de `vidro`.
    superficie: 'rgba(30,35,43,0.72)',
    superficieAlt: 'rgba(255,255,255,0.06)',
    // v16-glass: desfoque do vidro (usar como backdropFilter).
    vidro: GLASS.blurCard,
    vidroForte: GLASS.blurStrong,
    sombraSuave: 'none',
    sombraFlutuante: '0 16px 48px rgba(0,0,0,0.5)',
    sombraBarra: '0 -8px 40px rgba(0,0,0,0.45)',
    borda: 'rgba(255,255,255,0.07)',
    bordaForte: 'rgba(255,255,255,0.12)',
    texto: TOKENS.colors.surface,
    textoSecundario: TOKENS.colors.textSecondaryDark,
    textoTerciario: TOKENS.colors.textTertiaryDark,
    textoInverso: TOKENS.colors.ink900,
    overlay: 'rgba(8,10,13,0.75)',
    sucesso: TOKENS.colors.successDark,
    sucessoSoft: 'rgba(61,220,132,0.10)',
    alerta: '#F0997B',
    alertaSoft: 'rgba(240,153,123,0.10)',
  },
};

export const TEMAS = {
  mecanica: {
    label: 'Mecânica',
    accent: TOKENS.colors.accentMecanica,
    accentSoft: 'rgba(217,123,41,0.12)',
    accentSoft2: 'rgba(217,123,41,0.08)',
    accentBorder: 'rgba(217,123,41,0.35)',
    accentRgbLow: 'rgba(217,123,41,0.15)',
    gradient: `linear-gradient(135deg, ${TOKENS.colors.accentMecanica}, ${TOKENS.colors.accentMecanicaDark})`,
    glow: 'rgba(217,123,41,0.35)',
  },
  eletrica: {
    label: 'Elétrica',
    accent: TOKENS.colors.accentEletrica,
    accentSoft: 'rgba(59,130,246,0.12)',
    accentSoft2: 'rgba(59,130,246,0.08)',
    accentBorder: 'rgba(59,130,246,0.35)',
    accentRgbLow: 'rgba(59,130,246,0.15)',
    gradient: `linear-gradient(135deg, ${TOKENS.colors.accentEletrica}, ${TOKENS.colors.accentEletricaDark})`,
    glow: 'rgba(59,130,246,0.35)',
  },
  startup: {
    label: 'Start up',
    accent: TOKENS.colors.accentStartup,
    accentSoft: 'rgba(45,212,191,0.12)',
    accentSoft2: 'rgba(45,212,191,0.08)',
    accentBorder: 'rgba(45,212,191,0.35)',
    accentRgbLow: 'rgba(45,212,191,0.15)',
    gradient: `linear-gradient(135deg, ${TOKENS.colors.accentStartup}, ${TOKENS.colors.accentStartupDark})`,
    glow: 'rgba(45,212,191,0.35)',
  },
};
