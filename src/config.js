// ---------------------------------------------------------------------------
// v15 — Configuração do Supabase SEM segredo embutido.
// Correção 1: o v14 tinha a URL e a chave anon JWT escritas no index.html.
// Aqui elas vêm SOMENTE de variáveis de ambiente (Vite: import.meta.env).
// Em desenvolvimento: copie .env.example para .env e preencha.
// Em produção: configure as variáveis no provedor de hospedagem.
// Sem .env, o app abre em modo demonstração local (checklist local, dados
// de exemplo) e avisa na tela Hoje — nunca trava com chave inválida.
// NUNCA commite .env e NUNCA cole a chave antiga do v14 aqui: ela deve ser
// rotacionada no Supabase (ver README-v16.md).
// ---------------------------------------------------------------------------
export const SUPA_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// ---------------------------------------------------------------------------
// v16-homologacao — Modo demonstração (VITE_DEMO_MODE=true).
// Só para teste na prévia da homologação: o app abre direto, sem login,
// com dados só locais (localStorage / IndexedDB) e sem nenhuma chamada ao
// Supabase. NUNCA ative em produção: ele desliga o login (login + PIN de
// 4 dígitos) e o desbloqueio do Admin por PIN. Sem a flag (ou com 'false'),
// o comportamento de login é EXATAMENTE o de antes.
// Ativação: variável de ambiente VITE_DEMO_MODE=true na Vercel, SOMENTE no
// ambiente Preview (nunca em Production).
// ---------------------------------------------------------------------------
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

// Usuário fictício do modo demonstração. role "admin" para permitir testar
// o painel Administração (criação de campos) na prévia, sem backend.
export const DEMO_USUARIO = {
  id: 'demo',
  nome: 'Teste',
  sobrenome: 'Demonstração',
  login: 'demo',
  email: null,
  role: 'admin',
};

export const isSupabaseConfigured = Boolean(SUPA_URL && SUPA_KEY);

if (!isSupabaseConfigured && typeof console !== 'undefined') {
  console.warn(
    '[v16] Supabase não configurado (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes). ' +
      'O app abre em modo local/demonstração; sincronização desativada.'
  );
}

export const supaHeaders = {
  'Content-Type': 'application/json',
  ...(SUPA_KEY ? { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` } : {}),
  Prefer: 'return=representation',
};
