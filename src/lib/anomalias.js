// ---------------------------------------------------------------------------
// v15 — Workflow de anomalias (Correção 5).
// Antes (v14): anomalia era só um registro com usuario, data, área e
// observação — sem status, responsável, prazo ou prioridade, e sem como
// acompanhar ou reabrir.
// Agora: status em aberta → em_andamento → resolvida, com reaberta como
// retorno de resolvida. Campos novos no banco: ver seguranca-migracao-v15.sql
// (status, responsavel, responsavel_id, prazo, prioridade, resolvido_em,
// historico jsonb). Enquanto a migração não roda na produção, os campos
// novos ficam no objeto local e são ignorados pelo banco antigo — o app
// não quebra, mas o workflow completo só vale após rodar o SQL.
// ---------------------------------------------------------------------------
export const ANOMALIA_STATUS = {
  aberta: { label: 'Aberta', cor: '#DC2626' },
  em_andamento: { label: 'Em andamento', cor: '#D97706' },
  resolvida: { label: 'Resolvida', cor: '#16A34A' },
  reaberta: { label: 'Reaberta', cor: '#7C3AED' },
};

export const ANOMALIA_PRIORIDADES = {
  baixa: { label: 'Baixa', cor: '#16A34A' },
  media: { label: 'Média', cor: '#D97706' },
  alta: { label: 'Alta', cor: '#DC2626' },
  critica: { label: 'Crítica', cor: '#7C3AED' },
};

export const STATUS_SEGUINTES = {
  aberta: ['em_andamento', 'resolvida'],
  em_andamento: ['resolvida', 'aberta'],
  resolvida: ['reaberta'],
  reaberta: ['em_andamento', 'resolvida'],
};

export function normalizarAnomalia(a) {
  return {
    ...a,
    status: a.status || 'aberta',
    prioridade: a.prioridade || 'media',
    responsavel: a.responsavel || a.usuario_nome || '',
    prazo: a.prazo || null,
  };
}

export function isAnomaliaAtrasada(a) {
  if (!a.prazo) return false;
  if (a.status === 'resolvida') return false;
  const hoje = new Date().toISOString().slice(0, 10);
  return a.prazo < hoje;
}

export function contarAnomaliasAbertas(anomalias = []) {
  return anomalias.filter((a) => (a.status || 'aberta') !== 'resolvida').length;
}
