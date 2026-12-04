// ---------------------------------------------------------------------------
// v16 — Tipos de campo de inspeção (Feature 1).
//
// Antes (v15): o admin só criava checks de texto simples (string) — um
// "check de marcar". O componente CampoInput já sabia renderizar campos
// numéricos (tipo "number", com unidade) e de seleção (tipo "select", com
// opcoes), mas só quando vinham fixos nas definições de AREAS_*; o admin
// não conseguia criar nenhum dos dois.
//
// Agora o admin cria três tipos de campo. O tipo fica guardado no próprio
// item da rotina (que já é persistido como JSON em config_rotinas), sem
// nenhuma coluna nova no banco:
//
//   checkbox → string simples, como antes ("Verificar ...").
//   number   → { label, tipo: "number", unidade, recomendado?, campoId }
//   select   → { label, tipo: "select", opcoes: [...], campoId }
//
// campoId é estável ("campo_" + uid do item) para o valor digitado não se
// perder quando o admin reordena ou republica os checks. Itens antigos
// (string ou { label, campos: [...] }) continuam a funcionar sem mudança.
// ---------------------------------------------------------------------------

export const TIPOS_CAMPO = {
  checkbox: { rotulo: 'Checkbox', descricao: 'Marcar — Sim / Não / OK' },
  number: { rotulo: 'Numérico', descricao: 'Valor numérico com unidade' },
  select: { rotulo: 'Seleção', descricao: 'Lista de opções' },
};

// Opções padrão de todo campo de seleção (as mesmas que já existiam fixas
// nas vaporeiras e bombas de vácuo). O admin pode editar a lista por campo.
export const OPCOES_SELECT_PADRAO = ['Operando', 'Parada', 'Manutenção'];

// Unidades já usadas no app (contadas no código v15) + as que fazem sentido
// no chão de fábrica. "bar" e "Psi" apareciam com espaço à esquerda
// (" Bar", " Psi") — normalizado aqui e nas definições de AREAS_*.
export const UNIDADES_CAMPO = [
  '°C',
  'bar',
  'Psi',
  'h',
  '%',
  'mm',
  'A',
  'V',
  'rpm',
  'L/min',
];

// Tipo de um item de checklist, para exibição e para decidir como ele é
// preenchido e quando está completo.
export function tipoDoItem(item) {
  if (typeof item === 'string') return 'checkbox';
  if (Array.isArray(item.campos)) return 'equipamento';
  if (item.tipo === 'carrinhos') return 'carrinhos';
  if (item.tipo === 'number' || item.tipo === 'select') return item.tipo;
  return 'checkbox';
}

// Texto curto para o selo de tipo que o admin vê na lista de checks.
export function rotuloTipoItem(item) {
  const t = tipoDoItem(item);
  if (t === 'checkbox') return 'checkbox';
  if (t === 'number') return `numérico · ${item.unidade || '—'}`;
  if (t === 'select') {
    const n = (item.opcoes || []).length;
    return `seleção · ${n} ${n === 1 ? 'opção' : 'opções'}`;
  }
  if (t === 'equipamento')
    return `equipamento · ${Array.isArray(item.campos) ? item.campos.length : 0} campos`;
  if (t === 'carrinhos') return 'carrinhos 01–62';
  return t;
}

// Cria o item de rotina para o tipo escolhido pelo admin. "uid" é o código
// fixo do item (o mesmo usado em uidsDe / sanitizarStatus); o campoId
// deriva dele e por isso sobrevive a reordenação e republicação.
export function criarItemCampo(tipo, { label, uid, unidade, unidadeCustom, recomendado, opcoes }) {
  const rotulo = (label || '').trim();
  if (tipo === 'number') {
    return {
      label: rotulo,
      tipo: 'number',
      unidade: unidade === '__custom__' ? (unidadeCustom || '').trim() || 'un' : unidade || '°C',
      recomendado: (recomendado || '').trim() || undefined,
      campoId: `campo_${uid}`,
    };
  }
  if (tipo === 'select') {
    const lista = (opcoes || []).map((o) => o.trim()).filter(Boolean);
    return {
      label: rotulo,
      tipo: 'select',
      opcoes: lista.length > 0 ? lista : [...OPCOES_SELECT_PADRAO],
      campoId: `campo_${uid}`,
    };
  }
  return rotulo; // checkbox: string simples, como sempre foi
}

// Converte um item existente para outro tipo, preservando o rótulo.
// Usado pelo admin para corrigir o tipo de um campo já criado.
export function converterItemParaTipo(item, novoTipo, uid, opts = {}) {
  const rotulo = typeof item === 'string' ? item : item.label || '';
  if (novoTipo === 'checkbox') return rotulo;
  const campoId =
    item && typeof item === 'object' && item.campoId ? item.campoId : `campo_${uid}`;
  if (novoTipo === 'number') {
    return {
      label: rotulo,
      tipo: 'number',
      unidade: opts.unidade || (item && item.unidade) || '°C',
      recomendado:
        opts.recomendado !== undefined
          ? opts.recomendado || undefined
          : item && item.recomendado,
      campoId,
    };
  }
  if (novoTipo === 'select') {
    return {
      label: rotulo,
      tipo: 'select',
      opcoes:
        opts.opcoes && opts.opcoes.length > 0
          ? opts.opcoes
          : (item && item.opcoes) || [...OPCOES_SELECT_PADRAO],
      campoId,
    };
  }
  return item;
}
