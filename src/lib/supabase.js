// Cliente leve do Supabase via REST (mesma abordagem do v14, sem SDK),
// agora centralizado aqui em vez de espalhado no App.jsx.
// Todas as chamadas passam por supaFetch, que falha de forma explícita
// quando o Supabase não está configurado — o chamador decide se enfileira
// offline (ver offlineQueue.js) em vez de engolir o erro.
import { SUPA_URL, supaHeaders, isSupabaseConfigured, DEMO_MODE } from '../config.js';

export async function supaFetch(path, opts = {}) {
  // v16-homologacao — modo demonstração: nenhuma chamada ao servidor é feita.
  // (Os fluxos do app desviam antes de chegar aqui; este guarda é a rede de
  // segurança para qualquer caminho que escape.)
  if (DEMO_MODE) {
    throw new Error('Modo demonstração: sem conexão com o servidor (dados só locais).');
  }
  if (!isSupabaseConfigured) {
    throw new Error('Supabase não configurado — configure .env (ver README-v16.md).');
  }
  const res = await fetch(`${SUPA_URL}/rest/v1${path}`, {
    ...opts,
    headers: { ...supaHeaders, ...(opts.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Supabase error ${res.status}: ${err}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function supaGetRegistrosDia(dataISO) {
  return supaFetch(`/registros_diarios?data=eq.${dataISO}&order=usuario_nome.asc,tipo_rotina.asc,area_id.asc`);
}

export async function supaGetTodasAnomalias(diasAtras = 30) {
  const de = new Date();
  de.setDate(de.getDate() - diasAtras);
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return supaFetch(`/anomalias?data=gte.${fmt(de)}&order=criado_em.desc`);
}

export async function supaRegistrarAnomalia(anomalia) {
  return supaFetch('/anomalias', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(anomalia),
  });
}

// v15 — atualização de anomalia (workflow: status / responsável / prazo / prioridade).
// PATCH por id; retorna a linha atualizada.
export async function supaAtualizarAnomalia(id, patch) {
  return supaFetch(`/anomalias?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(patch),
  });
}

export async function supaUpsertRegistro(registro) {
  const onConflict = 'usuario_id,tipo_rotina,data,area_id';
  return supaFetch(`/registros_diarios?on_conflict=${onConflict}`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(registro),
  });
}
