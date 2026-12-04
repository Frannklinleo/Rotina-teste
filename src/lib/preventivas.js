// ---------------------------------------------------------------------------
// v15 — Preventivas: de arquivo público para tabela privada (Correção 1).
// Antes (v14): fetch("preventivas.json") no GitHub Pages — qualquer pessoa
// baixava os 311 procedimentos da empresa.
// Agora: lê da tabela Supabase `preventivas` (privada, RLS — ver
// seguranca-migracao-v15.sql). Sem Supabase configurado, usa os dados de
// exemplo locais (src/data/preventivas.sample.json, 5 itens genéricos,
// NÃO são os procedimentos da empresa) para a tela continuar funcionando
// em demonstração / offline.
// ---------------------------------------------------------------------------
import { supaFetch } from './supabase.js';
import sample from '../data/preventivas.sample.json';

export function normalizarBusca(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export async function carregarPreventivas() {
  try {
    const rows = await supaFetch('/preventivas?order=titulo.asc&limit=1000');
    if (rows && rows.length > 0) return rows;
  } catch (e) {
    console.warn('[preventivas] tabela privada indisponível, usando exemplo local:', e.message);
  }
  return sample;
}

export function filtrarPreventivas(dados, busca) {
  const termo = normalizarBusca(busca).trim();
  if (!termo) return dados;
  const palavras = termo.split(/\s+/);
  return dados.filter((d) => {
    const texto = normalizarBusca(`${d.titulo || ''} ${d.descricao || ''} ${d.tipo || ''}`);
    return palavras.every((w) => texto.includes(w));
  });
}
