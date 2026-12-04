import { useEffect, useState } from 'react';
import { TOKENS } from '../design-tokens.js';
import { countOfflineQueue } from '../lib/offlineQueue.js';

// v15 — Indicador online/offline + fila pendente (Correção 3).
// Mostra "Online" / "Offline — salvando no aparelho" e quantos itens
// aguardam sincronização. Atualiza ao mudar a rede e a cada 5 s.
export default function OnlineIndicator({ p }) {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendentes, setPendentes] = useState(0);

  useEffect(() => {
    const atualizar = async () => {
      setOnline(navigator.onLine);
      try {
        setPendentes(await countOfflineQueue());
      } catch {
        setPendentes(0);
      }
    };
    atualizar();
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', atualizar);
    const t = setInterval(atualizar, 5000);
    return () => {
      window.removeEventListener('online', atualizar);
      window.removeEventListener('offline', atualizar);
      clearInterval(t);
    };
  }, []);

  const cor = online ? TOKENS.colors.success : TOKENS.colors.danger;
  const texto = online
    ? pendentes > 0
      ? `Online — ${pendentes} item(ns) aguardando sincronização`
      : 'Online'
    : `Offline — salvando no aparelho${pendentes > 0 ? ` (${pendentes} pendente(s))` : ''}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 flex items-center gap-2 rounded-xl px-3 py-2"
      style={{ background: p.superficie, border: `1px solid ${p.borda}`, backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
    >
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ background: cor }}
      />
      <span className="text-[12px] font-medium" style={{ color: p.textoSecundario }}>
        {texto}
      </span>
    </div>
  );
}
