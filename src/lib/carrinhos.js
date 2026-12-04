// ---------------------------------------------------------------------------
// v16 — Carrinhos da linha de moldes (Feature 2, Área 7 — Linha 1).
//
// A preventiva P-MEC-SEM-DIA (preventivas.json, id 1, seção 7) pede, na
// Linha 1: 7.4 rodízios dos carrinhos, 7.5 acoplamento do bico Pic Up,
// 7.6 autovents e 7.7 pré-abridor de moldes. A v15 só tinha 7.1–7.3.
// Este módulo concentra as regras do campo interativo de carrinhos
// (62 carros, 01–62) para que App.jsx e o componente CarrinhosLinha
// usem exatamente as mesmas definições.
//
// Modelo de estado (guardado em status[areaId].carrinhos e persistido no
// localStorage pelo autosave do dia, como o resto do progresso):
//   { ok: [n...], registros: [{ id, tipo, carros: [n...], descricao, criadoEm }], concluido: bool }
//   ok        → carros verificados e SEM anomalia (não geram anomalia).
//   registros → lotes confirmados de anomalia (cada um vira 1 anomalia no
//               quadro, com os carros listados na observação).
//   concluido → atestado do técnico de que a verificação dos carrinhos
//               terminou (é o que marca o item como completo).
// Um carro pode estar em vários registros (ex.: 39 com resíduo no rodízio
// e também com autovent vazando) — por isso registros são lotes, não um
// estado único por carro.
// ---------------------------------------------------------------------------

export const TOTAL_CARRINHOS = 62;

// Presets de anomalia. "Autovent — OK" NÃO está aqui de propósito: carro OK
// não é anomalia — ele vai para a lista `ok` (botão "Marcar como OK").
export const ANOMALIAS_CARRINHOS = [
  { id: 'residuos', label: 'Resíduos travando o rodízio', prioridade: 'alta' },
  { id: 'ruido', label: 'Rodízio com ruído', prioridade: 'media' },
  { id: 'desgaste', label: 'Rodízio com desgaste', prioridade: 'media' },
  { id: 'autovent_pequeno', label: 'Autovent com pequeno vazamento', prioridade: 'media' },
  { id: 'autovent_vazamento', label: 'Autovent com vazamento', prioridade: 'alta' },
  { id: 'autovent_travada', label: 'Autovent não atua / válvula travada', prioridade: 'alta' },
  { id: 'outro', label: 'Outro (descrever abaixo)', prioridade: 'media' },
];

export function numeroCarro(n) {
  return String(n).padStart(2, '0');
}

export function todosOsCarros() {
  return Array.from({ length: TOTAL_CARRINHOS }, (_, i) => i + 1);
}

// "46, 47, 48, 52, ..." — sempre ordenado, com zero à esquerda.
export function formatarCarros(carros) {
  return [...(carros || [])].sort((a, b) => a - b).map(numeroCarro).join(', ');
}

export function estadoInicialCarrinhos() {
  return { ok: [], registros: [], concluido: false };
}

export function normalizarCarrinhos(raw) {
  const base = estadoInicialCarrinhos();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ok: Array.isArray(raw.ok) ? raw.ok.filter((n) => n >= 1 && n <= TOTAL_CARRINHOS) : [],
    registros: Array.isArray(raw.registros)
      ? raw.registros.map((r) => ({
          id: r.id || `C${Date.now()}`,
          tipo: r.tipo || 'outro',
          carros: Array.isArray(r.carros) ? r.carros : [],
          descricao: r.descricao || '',
          criadoEm: r.criadoEm || Date.now(),
        }))
      : [],
    concluido: !!raw.concluido,
  };
}

// Carros já verificados hoje (OK ou em algum lote de anomalia).
export function carrosVerificados(carrinhos) {
  const c = normalizarCarrinhos(carrinhos);
  const set = new Set(c.ok);
  c.registros.forEach((r) => (r.carros || []).forEach((n) => set.add(n)));
  return set;
}

// Descrição que vai para a observação da anomalia no quadro.
export function descricaoAnomaliaCarrinhos(preset, carros, descricaoLivre) {
  const presetDef = ANOMALIAS_CARRINHOS.find((a) => a.id === preset);
  const base = preset === 'outro' ? (descricaoLivre || '').trim() || 'Outra anomalia' : presetDef ? presetDef.label : preset;
  const extra = preset !== 'outro' && (descricaoLivre || '').trim() ? ` — ${(descricaoLivre || '').trim()}` : '';
  return `Carrinhos ${formatarCarros(carros)} — ${base}${extra}`;
}

export function prioridadeAnomaliaCarrinhos(preset) {
  const def = ANOMALIAS_CARRINHOS.find((a) => a.id === preset);
  return def ? def.prioridade : 'media';
}
