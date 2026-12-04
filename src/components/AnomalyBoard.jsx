import { useMemo, useState } from 'react';
import { TOKENS } from '../design-tokens.js';
import {
  ANOMALIA_STATUS,
  ANOMALIA_PRIORIDADES,
  STATUS_SEGUINTES,
  normalizarAnomalia,
  isAnomaliaAtrasada,
} from '../lib/anomalias.js';

// ---------------------------------------------------------------------------
// v15 — Quadro de anomalias (Correção 5).
// Workflow: aberta → em_andamento → resolvida, com reaberta a partir de
// resolvida. Cada anomalia pode ter responsável, prazo e prioridade.
// onAtualizar(id, patch) é fornecido pelo App: tenta PATCH no Supabase e,
// se estiver offline, enfileira em offlineQueue (anomalia_update).
// Filtros: todas / abertas / atrasadas / resolvidas.
// ---------------------------------------------------------------------------
export default function AnomalyBoard({ p, tema, anomalias = [], usuarios = [], onAtualizar }) {
  const [filtro, setFiltro] = useState('abertas');
  const [editando, setEditando] = useState(null);

  const lista = useMemo(() => {
    const norm = (anomalias || []).map(normalizarAnomalia);
    if (filtro === 'abertas') return norm.filter((a) => a.status !== 'resolvida');
    if (filtro === 'atrasadas') return norm.filter(isAnomaliaAtrasada);
    if (filtro === 'resolvidas') return norm.filter((a) => a.status === 'resolvida');
    return norm;
  }, [anomalias, filtro]);

  // v16-glass — cartão de vidro fosco (o fundo translúcido vem de PALETA).
  const card = {
    background: p.superficie,
    border: `1px solid ${p.borda}`,
    borderRadius: TOKENS.radius.lg,
    backdropFilter: p.vidro,
    WebkitBackdropFilter: p.vidro,
  };

  const filtros = [
    ['abertas', 'Abertas'],
    ['atrasadas', 'Atrasadas'],
    ['resolvidas', 'Resolvidas'],
    ['todas', 'Todas'],
  ];

  return (
    <main role="main" aria-label="Quadro de anomalias" className="flex flex-col gap-3 pb-24">
      <div className="flex gap-2" role="group" aria-label="Filtrar anomalias">
        {filtros.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFiltro(id)}
            aria-pressed={filtro === id}
            className="btn-touch flex-1 rounded-xl px-2 py-2 text-[12px] font-semibold"
            style={{
              background: filtro === id ? tema.gradient : p.superficieAlt,
              color: filtro === id ? '#FFFFFF' : p.textoSecundario,
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="rounded-2xl p-6 text-center" style={card}>
          <p className="text-[13px]" style={{ color: p.textoSecundario }}>
            Nenhuma anomalia neste filtro.
          </p>
        </div>
      ) : (
        lista.map((a) => {
          const status = ANOMALIA_STATUS[a.status] || ANOMALIA_STATUS.aberta;
          const prio = ANOMALIA_PRIORIDADES[a.prioridade] || ANOMALIA_PRIORIDADES.media;
          const atrasada = isAnomaliaAtrasada(a);
          const emEdicao = editando === a.id;
          return (
            <article key={a.id} className="rounded-2xl p-4" style={card} aria-label={`Anomalia em ${a.area_nome}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold" style={{ color: p.texto }}>{a.area_nome}</p>
                  <p className="text-[12px]" style={{ color: p.textoSecundario }}>
                    {a.usuario_nome} · {a.data} · {a.tipo_rotina || ''}
                  </p>
                </div>
                <span className="shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold" style={{ background: `${status.cor}1A`, color: status.cor }}>
                  {status.label}
                </span>
              </div>
              {a.observacao && (
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: p.textoSecundario }}>{a.observacao}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2 text-[12px]" style={{ color: p.textoSecundario }}>
                <span>Prioridade: <strong style={{ color: prio.cor }}>{prio.label}</strong></span>
                {a.responsavel && <span>Responsável: {a.responsavel}</span>}
                {a.prazo && (
                  <span style={{ color: atrasada ? TOKENS.colors.danger : undefined }}>
                    Prazo: {a.prazo}{atrasada ? ' (atrasado)' : ''}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {(STATUS_SEGUINTES[a.status] || []).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onAtualizar && onAtualizar(a.id, { status: s, ...(s === 'resolvida' ? { resolvido_em: new Date().toISOString() } : {}) })}
                    className="btn-touch rounded-xl px-3 py-2 text-[12px] font-semibold"
                    style={{ background: p.superficieAlt, color: p.texto }}
                  >
                    Marcar como {ANOMALIA_STATUS[s].label.toLowerCase()}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setEditando(emEdicao ? null : a.id)}
                  aria-expanded={emEdicao}
                  className="btn-touch rounded-xl px-3 py-2 text-[12px] font-medium"
                  style={{ background: p.superficieAlt, color: p.textoSecundario }}
                >
                  {emEdicao ? 'Fechar edição' : 'Responsável / prazo / prioridade'}
                </button>
              </div>

              {emEdicao && (
                <form
                  className="mt-3 flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    onAtualizar &&
                      onAtualizar(a.id, {
                        responsavel: fd.get('responsavel')?.toString() || null,
                        prazo: fd.get('prazo')?.toString() || null,
                        prioridade: fd.get('prioridade')?.toString() || 'media',
                      });
                    setEditando(null);
                  }}
                >
                  <label className="text-[12px] font-medium" style={{ color: p.textoSecundario }}>
                    Responsável
                    <select name="responsavel" defaultValue={a.responsavel || ''} className="btn-touch mt-1 w-full rounded-xl px-3" style={{ background: p.superficieAlt, color: p.texto }}>
                      <option value="">— sem responsável —</option>
                      {(usuarios || []).map((u) => (
                        <option key={u.id || u.nome} value={`${u.nome || ''} ${u.sobrenome || ''}`.trim()}>
                          {u.nome} {u.sobrenome || ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[12px] font-medium" style={{ color: p.textoSecundario }}>
                    Prazo
                    <input type="date" name="prazo" defaultValue={a.prazo || ''} className="btn-touch mt-1 w-full rounded-xl px-3" style={{ background: p.superficieAlt, color: p.texto }} />
                  </label>
                  <label className="text-[12px] font-medium" style={{ color: p.textoSecundario }}>
                    Prioridade
                    <select name="prioridade" defaultValue={a.prioridade || 'media'} className="btn-touch mt-1 w-full rounded-xl px-3" style={{ background: p.superficieAlt, color: p.texto }}>
                      {Object.entries(ANOMALIA_PRIORIDADES).map(([id, v]) => (
                        <option key={id} value={id}>{v.label}</option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="btn-touch rounded-xl py-3 text-[13px] font-semibold" style={{ background: tema.gradient, color: '#FFFFFF' }}>
                    Salvar
                  </button>
                </form>
              )}
            </article>
          );
        })
      )}
    </main>
  );
}
