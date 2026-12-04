import { TOKENS } from '../design-tokens.js';
import { contarAnomaliasAbertas, isAnomaliaAtrasada, ANOMALIA_STATUS } from '../lib/anomalias.js';
import { carrosVerificados, normalizarCarrinhos, TOTAL_CARRINHOS } from '../lib/carrinhos.js';
import OnlineIndicator from './OnlineIndicator.jsx';

// ---------------------------------------------------------------------------
// v15 — Tela "Hoje" (Correção 5).
// Antes (v14): não havia visão do dia — o usuário abria o checklist sem
// saber o que faltava, quem já fez o quê, nem o que estava atrasado.
// Agora: progresso do dia, áreas que faltam, quem já registrou hoje e
// anomalias abertas/atrasadas, com atalhos para Checklist e Anomalias.
// Props vêm do MaintenanceApp (que já tem status/progresso do dia).
// ---------------------------------------------------------------------------
export default function TodayScreen({
  p,
  tema,
  usuario,
  today,
  overallProgress = 0,
  totalChecked = 0,
  totalItens = 0,
  areasSalvas = 0,
  totalAreas = 0,
  registrosHoje = [],
  anomalias = [],
  carrinhosHoje = null,
  onIrParaChecklist,
  onIrParaAnomalias,
  onIrParaDashboard,
}) {
  const abertas = contarAnomaliasAbertas(anomalias);
  const atrasadas = anomalias.filter(isAnomaliaAtrasada);
  const faltam = Math.max(0, totalItens - totalChecked);
  const quemFez = [...new Set((registrosHoje || []).map((r) => r.usuario_nome).filter(Boolean))];
  // v16 — resumo dos carrinhos da Linha 1 (só Mecânica).
  const carrinhos = carrinhosHoje ? normalizarCarrinhos(carrinhosHoje) : null;
  const carrosVerif = carrinhos ? carrosVerificados(carrinhos).size : 0;
  const dataLonga = today
    ? today.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    : '';

  // v16-glass — cartão de vidro fosco (o fundo translúcido vem de PALETA).
  const card = {
    background: p.superficie,
    border: `1px solid ${p.borda}`,
    borderRadius: TOKENS.radius.lg,
    backdropFilter: p.vidro,
    WebkitBackdropFilter: p.vidro,
  };

  return (
    <main role="main" aria-label="Hoje" className="flex flex-col gap-3 pb-24">
      <OnlineIndicator p={p} />

      <div className="rounded-2xl p-4" style={card}>
        <p className="text-[12px] font-medium uppercase tracking-wide" style={{ color: tema.accent }}>
          {dataLonga}
        </p>
        <h2 className="mt-1 text-[20px] font-bold leading-tight" style={{ color: p.texto }}>
          Olá, {usuario ? usuario.nome : 'equipe'}
        </h2>
        <p className="mt-1 text-[13px]" style={{ color: p.textoSecundario }}>
          {faltam === 0 && totalItens > 0
            ? 'Rotina de hoje concluída. Bom trabalho.'
            : `Faltam ${faltam} de ${totalItens} itens hoje.`}
        </p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full" style={{ background: p.superficieAlt }} role="progressbar" aria-valuenow={overallProgress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso de hoje">
          <div className="h-full rounded-full" style={{ width: `${overallProgress}%`, background: tema.accent }} />
        </div>
        <p className="mt-2 font-mono text-[12px] tabular-nums" style={{ color: p.textoSecundario }}>
          {totalChecked}/{totalItens} itens · {areasSalvas}/{totalAreas} áreas concluídas
        </p>
        {carrinhos && (carrosVerif > 0 || carrinhos.registros.length > 0) && (
          <p className="mt-1 font-mono text-[12px] tabular-nums" style={{ color: p.textoSecundario }}>
            Carrinhos Linha 1: {carrosVerif}/{TOTAL_CARRINHOS} verificados · {carrinhos.ok.length} OK · {carrinhos.registros.length} anomalia(s)
          </p>
        )}
        <button
          type="button"
          onClick={onIrParaChecklist}
          className="btn-touch mt-3 w-full rounded-xl text-[14px] font-semibold"
          style={{ background: tema.gradient, color: '#FFFFFF' }}
        >
          Continuar checklist de hoje
        </button>
      </div>

      <div className="rounded-2xl p-4" style={card}>
        <h3 className="text-[14px] font-semibold" style={{ color: p.texto }}>
          Anomalias
        </h3>
        <p className="mt-1 text-[13px]" style={{ color: p.textoSecundario }}>
          {abertas === 0
            ? 'Nenhuma anomalia aberta.'
            : `${abertas} aberta(s)${atrasadas.length > 0 ? ` — ${atrasadas.length} atrasada(s)` : ''}.`}
        </p>
        {(anomalias || []).slice(0, 3).map((a) => (
          <div key={a.id || a.area_nome} className="mt-2 rounded-xl p-2.5" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}30` }}>
            <span className="text-[12px] font-medium" style={{ color: p.alerta }}>
              {a.area_nome} — {ANOMALIA_STATUS[a.status || 'aberta']?.label || 'Aberta'}
            </span>
            {a.observacao && (
              <p className="text-[12px]" style={{ color: p.textoSecundario }}>{a.observacao}</p>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={onIrParaAnomalias}
          className="btn-touch mt-3 w-full rounded-xl py-3 text-[13px] font-semibold"
          style={{ background: p.superficieAlt, color: p.texto }}
        >
          Ver quadro de anomalias
        </button>
      </div>

      <div className="rounded-2xl p-4" style={card}>
        <h3 className="text-[14px] font-semibold" style={{ color: p.texto }}>
          Quem já registrou hoje
        </h3>
        {quemFez.length === 0 ? (
          <p className="mt-1 text-[13px]" style={{ color: p.textoSecundario }}>
            Ninguém registrou ainda hoje.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {quemFez.map((nome) => (
              <li key={nome} className="text-[13px]" style={{ color: p.textoSecundario }}>• {nome}</li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={onIrParaDashboard}
          className="btn-touch mt-3 w-full rounded-xl py-3 text-[13px] font-medium"
          style={{ background: p.superficieAlt, color: p.textoSecundario }}
        >
          Ver dashboard completo
        </button>
      </div>
    </main>
  );
}
