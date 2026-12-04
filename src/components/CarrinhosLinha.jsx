import { useMemo, useRef, useState } from 'react';
import {
  ANOMALIAS_CARRINHOS,
  TOTAL_CARRINHOS,
  carrosVerificados,
  formatarCarros,
  normalizarCarrinhos,
  numeroCarro,
  todosOsCarros,
} from '../lib/carrinhos.js';
import { TOKENS } from '../design-tokens.js';

// ---------------------------------------------------------------------------
// v16 — Carrinhos da linha de moldes (Feature 2, Área 7 — Linha 1).
//
// Grade com os 62 carrinhos (01–62), multi-seleção, para registrar em lote:
//   * uma anomalia (preset + texto livre) — vira 1 anomalia no quadro, com
//     os carros listados na observação; a seleção é limpa para o próximo lote;
//   * ou "OK" — carro verificado sem anomalia (NÃO cria anomalia).
// O mesmo carro pode entrar em vários lotes (ex.: 39 com resíduo no rodízio
// e também com autovent vazando). O item só conta como completo quando o
// técnico toca em "Concluir verificação" (atestado) — o progresso
// "N/62 verificados" fica sempre visível no card.
// ---------------------------------------------------------------------------
export default function CarrinhosLinha({ carrinhos, onChange, onConfirmarAnomalia, p, tema }) {
  const estado = normalizarCarrinhos(carrinhos);
  const [selecionados, setSelecionados] = useState([]);
  const [preset, setPreset] = useState('residuos');
  const [descricaoLivre, setDescricaoLivre] = useState('');
  const [busca, setBusca] = useState('');
  const [destaque, setDestaque] = useState(null);
  const [ultimaAcao, setUltimaAcao] = useState(null); // { tipo: 'anomalia'|'ok', texto }
  const botoesRef = useRef({});

  const verificados = useMemo(() => carrosVerificados(estado), [estado]);
  const carrosComAnomalia = useMemo(() => {
    const set = new Set();
    estado.registros.forEach((r) => (r.carros || []).forEach((n) => set.add(n)));
    return set;
  }, [estado]);
  const okSet = useMemo(() => new Set(estado.ok), [estado.ok]);
  const selSet = useMemo(() => new Set(selecionados), [selecionados]);

  function toggleCarro(n) {
    setSelecionados((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));
  }

  function selecionarTodos() {
    setSelecionados(todosOsCarros());
  }

  function limparSelecao() {
    setSelecionados([]);
  }

  function irParaCarro() {
    const n = parseInt(busca, 10);
    if (!n || n < 1 || n > TOTAL_CARRINHOS) return;
    setDestaque(n);
    const el = botoesRef.current[n];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setTimeout(() => setDestaque((d) => (d === n ? null : d)), 2500);
  }

  function marcarOk() {
    if (selecionados.length === 0) return;
    const ok = Array.from(new Set([...estado.ok, ...selecionados])).sort((a, b) => a - b);
    onChange({ ...estado, ok });
    setUltimaAcao({ tipo: 'ok', texto: `Carros ${formatarCarros(selecionados)} marcados como OK — sem anomalia.` });
    setSelecionados([]);
  }

  function confirmarAnomalia() {
    if (selecionados.length === 0) return;
    const descricao = preset === 'outro' ? descricaoLivre.trim() : null;
    if (preset === 'outro' && !descricao) return;
    onConfirmarAnomalia({ tipo: preset, carros: [...selecionados].sort((a, b) => a - b), descricao });
    const rotulo = (ANOMALIAS_CARRINHOS.find((a) => a.id === preset) || {}).label || preset;
    setUltimaAcao({
      tipo: 'anomalia',
      texto: `Anomalia registrada — carros ${formatarCarros(selecionados)}: ${preset === 'outro' ? descricao : rotulo}.`,
    });
    setSelecionados([]);
    setDescricaoLivre('');
  }

  const podeConfirmar = selecionados.length > 0 && (preset !== 'outro' || descricaoLivre.trim().length > 0);

  return (
    <div
      className="mb-3 rounded-xl p-3.5"
      style={{
        background: estado.concluido ? p.sucessoSoft : p.superficieAlt,
        border: `1px solid ${estado.concluido ? p.sucesso + '40' : p.borda}`,
        // v16-glass — painel de vidro fosco (o fundo translúcido vem de PALETA).
        backdropFilter: p.vidro,
        WebkitBackdropFilter: p.vidro,
      }}
    >
      {/* Cabeçalho do campo */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[13.5px] font-semibold leading-snug" style={{ color: p.texto }}>
            Carrinhos da linha de moldes
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: p.textoTerciario }}>
            7.4 rodízios · 7.6 autovents — toque nos carros, escolha a anomalia e confirme em lote.
          </p>
        </div>
        <span
          className="shrink-0 rounded-full px-2 py-1 font-mono text-[11px] font-bold tabular-nums"
          style={{
            background: estado.concluido ? p.sucesso : p.superficie,
            color: estado.concluido ? TOKENS.colors.surface : p.textoSecundario,
            border: `1px solid ${estado.concluido ? 'transparent' : p.bordaForte}`,
          }}
        >
          {verificados.size}/{TOTAL_CARRINHOS}
        </span>
      </div>

      {/* Resumo do dia */}
      <p className="mt-2 font-mono text-[11.5px] tabular-nums" style={{ color: p.textoSecundario }}>
        {verificados.size}/{TOTAL_CARRINHOS} verificados · {estado.ok.length} OK · {carrosComAnomalia.size} com anomalia
        {estado.concluido ? ' · verificação concluída' : ''}
      </p>

      {/* Busca / ir para o carro + selecionar todos / limpar */}
      <div className="mt-3 flex gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={TOTAL_CARRINHOS}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') irParaCarro(); }}
            placeholder="Nº do carro"
            aria-label="Ir para o carro pelo número"
            className="min-w-0 w-24 rounded-lg px-2.5 py-2 text-[13px] outline-none"
            style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto }}
          />
          <button
            type="button"
            onClick={irParaCarro}
            className="btn-touch shrink-0 rounded-lg px-3 text-[12.5px] font-semibold"
            style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto }}
          >
            Ir
          </button>
        </div>
        <button
          type="button"
          onClick={selecionarTodos}
          className="btn-touch shrink-0 rounded-lg px-3 text-[12.5px] font-semibold"
          style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto }}
        >
          Todos
        </button>
        <button
          type="button"
          onClick={limparSelecao}
          disabled={selecionados.length === 0}
          className="btn-touch shrink-0 rounded-lg px-3 text-[12.5px] font-semibold"
          style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto, opacity: selecionados.length === 0 ? 0.45 : 1 }}
        >
          Limpar
        </button>
      </div>

      {/* Grade 01–62 */}
      <div className="mt-3 grid grid-cols-6 gap-1.5" role="group" aria-label="Carrinhos da linha de moldes, 01 a 62">
        {todosOsCarros().map((n) => {
          const sel = selSet.has(n);
          const ok = okSet.has(n);
          const anom = carrosComAnomalia.has(n);
          return (
            <button
              key={n}
              type="button"
              ref={(el) => { if (el) botoesRef.current[n] = el; }}
              onClick={() => toggleCarro(n)}
              aria-pressed={sel}
              aria-label={`Carrinho ${numeroCarro(n)}${ok ? ', verificado OK' : ''}${anom ? ', com anomalia registrada' : ''}${sel ? ', selecionado' : ''}`}
              className="flex min-h-[44px] items-center justify-center rounded-lg font-mono text-[13px] font-bold tabular-nums"
              style={{
                background: sel
                  ? tema.accent
                  : anom
                    ? 'rgba(220,38,38,0.14)'
                    : ok
                      ? 'rgba(22,163,74,0.14)'
                      : p.superficie,
                color: sel ? TOKENS.colors.surface : anom ? TOKENS.colors.danger : ok ? p.sucesso : p.texto,
                border: destaque === n
                  ? `2px solid ${TOKENS.colors.focus}`
                  : `1.5px solid ${sel ? tema.accent : anom ? 'rgba(220,38,38,0.45)' : ok ? 'rgba(22,163,74,0.45)' : p.bordaForte}`,
              }}
            >
              {numeroCarro(n)}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11.5px]" style={{ color: p.textoTerciario }}>
        {selecionados.length === 0
          ? 'Toque nos carros para selecionar. Um carro pode entrar em mais de um lote.'
          : `${selecionados.length} carro${selecionados.length === 1 ? '' : 's'} selecionado${selecionados.length === 1 ? '' : 's'}: ${formatarCarros(selecionados)}`}
      </p>

      {/* Anomalia do lote */}
      <div className="mt-3 flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: p.textoTerciario }}>
          Anomalia para os carros selecionados
        </span>
        <div className="flex flex-col gap-1.5" role="group" aria-label="Tipo de anomalia">
          {ANOMALIAS_CARRINHOS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setPreset(a.id)}
              aria-pressed={preset === a.id}
              className="btn-touch flex items-center gap-2.5 rounded-lg px-3 text-left text-[13px]"
              style={{
                background: preset === a.id ? tema.accentSoft : p.superficie,
                border: `1.5px solid ${preset === a.id ? tema.accent : p.borda}`,
                color: p.texto,
              }}
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                style={{ border: `2px solid ${preset === a.id ? tema.accent : p.bordaForte}`, background: preset === a.id ? tema.accent : 'transparent' }}
              >
                {preset === a.id && <span className="h-1.5 w-1.5 rounded-full" style={{ background: TOKENS.colors.surface }} />}
              </span>
              {a.label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={descricaoLivre}
          onChange={(e) => setDescricaoLivre(e.target.value)}
          placeholder={preset === 'outro' ? 'Descreva a anomalia (obrigatório)' : 'Detalhe opcional (ex.: lado direito, roda dianteira)'}
          aria-label="Detalhe da anomalia"
          className="w-full rounded-lg px-3 py-2.5 text-[13px] outline-none"
          style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto }}
        />
      </div>

      {/* Ações do lote */}
      <div className="mt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={confirmarAnomalia}
          disabled={!podeConfirmar}
          className="btn-touch w-full rounded-xl py-3 text-[14px] font-semibold"
          style={{
            background: podeConfirmar ? TOKENS.colors.danger : p.superficieAlt,
            color: podeConfirmar ? TOKENS.colors.surface : p.textoTerciario,
            opacity: podeConfirmar ? 1 : 0.7,
          }}
        >
          Confirmar anomalia ({selecionados.length} carro{selecionados.length === 1 ? '' : 's'})
        </button>
        <button
          type="button"
          onClick={marcarOk}
          disabled={selecionados.length === 0}
          className="btn-touch w-full rounded-xl py-3 text-[14px] font-semibold"
          style={{
            background: selecionados.length > 0 ? p.sucesso : p.superficieAlt,
            color: selecionados.length > 0 ? TOKENS.colors.surface : p.textoTerciario,
            opacity: selecionados.length > 0 ? 1 : 0.7,
          }}
        >
          Marcar selecionados como OK — sem anomalia
        </button>
      </div>

      {/* Confirmação da última ação */}
      {ultimaAcao && (
        <div
          className="mt-3 rounded-lg px-3 py-2.5 text-[12.5px] leading-snug"
          role="status"
          style={{
            background: ultimaAcao.tipo === 'ok' ? p.sucessoSoft : 'rgba(220,38,38,0.10)',
            color: ultimaAcao.tipo === 'ok' ? p.sucesso : TOKENS.colors.danger,
            border: `1px solid ${ultimaAcao.tipo === 'ok' ? p.sucesso + '40' : 'rgba(220,38,38,0.35)'}`,
          }}
        >
          {ultimaAcao.texto}
        </div>
      )}

      {/* Lotes já registrados hoje */}
      {estado.registros.length > 0 && (
        <div className="mt-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: p.textoTerciario }}>
            Anomalias registradas hoje ({estado.registros.length})
          </span>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {[...estado.registros].reverse().map((r) => (
              <div key={r.id} className="rounded-lg px-3 py-2 text-[12.5px] leading-snug" style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.25)' }}>
                <span className="font-mono font-bold tabular-nums" style={{ color: TOKENS.colors.danger }}>
                  {formatarCarros(r.carros)}
                </span>
                <span style={{ color: p.texto }}> — {r.descricao}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {estado.ok.length > 0 && (
        <p className="mt-2 font-mono text-[11.5px] tabular-nums" style={{ color: p.sucesso }}>
          OK hoje: {formatarCarros(estado.ok)}
        </p>
      )}

      {/* Atestado de conclusão */}
      <div className="mt-3">
        {estado.concluido ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold" style={{ color: p.sucesso }}>
              Verificação dos carrinhos concluída.
            </span>
            <button
              type="button"
              onClick={() => onChange({ ...estado, concluido: false })}
              className="btn-touch rounded-lg px-3 text-[12px] font-semibold"
              style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.textoSecundario }}
            >
              Reabrir
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onChange({ ...estado, concluido: true })}
            disabled={verificados.size === 0}
            className="btn-touch w-full rounded-xl py-3 text-[13.5px] font-semibold"
            style={{
              background: verificados.size > 0 ? tema.gradient : p.superficieAlt,
              color: verificados.size > 0 ? TOKENS.colors.surface : p.textoTerciario,
            }}
          >
            Concluir verificação dos carrinhos
          </button>
        )}
      </div>
    </div>
  );
}
