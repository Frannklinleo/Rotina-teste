import { useState, useMemo, useRef, useEffect } from 'react';
import * as LucideIcons from 'lucide-react';
import { jsPDF } from 'jspdf';
import { SUPA_URL, SUPA_KEY, isSupabaseConfigured, DEMO_MODE, DEMO_USUARIO } from './config.js';
import { TOKENS, PALETA, TEMAS } from './design-tokens.js';
import TodayScreen from './components/TodayScreen.jsx';
import AnomalyBoard from './components/AnomalyBoard.jsx';
import CarrinhosLinha from './components/CarrinhosLinha.jsx';
import { enqueueOffline, processOfflineQueue } from './lib/offlineQueue.js';
import { carregarPreventivas } from './lib/preventivas.js';
import { supaFetch, supaAtualizarAnomalia } from './lib/supabase.js';
import { contarAnomaliasAbertas } from './lib/anomalias.js';
import { criarItemCampo, converterItemParaTipo, rotuloTipoItem, tipoDoItem, TIPOS_CAMPO, UNIDADES_CAMPO, OPCOES_SELECT_PADRAO } from './lib/campos.js';
import { estadoInicialCarrinhos, normalizarCarrinhos, carrosVerificados, descricaoAnomaliaCarrinhos, prioridadeAnomaliaCarrinhos, formatarCarros, TOTAL_CARRINHOS } from './lib/carrinhos.js';
// supaGetTodasAnomalias / supaGetRegistrosDia: definições locais originais do v14, mantidas neste arquivo.




// ----------------------------------------------------------------------------
// Ícones — v15: lucide-react (pacote npm), sem o build UMD do lucide.
// makeIcon(name) resolve o componente pelo nome em LucideIcons.
// ----------------------------------------------------------------------------
function makeIcon(name) {
  const Comp = LucideIcons[name] || LucideIcons.Circle;
  return function Icon({ size = 16, strokeWidth = 2, color, style, className }) {
    return <Comp size={size} strokeWidth={strokeWidth} color={color} style={{ display: 'block', ...style }} className={className} />;
  };
}

const Snowflake = makeIcon("Snowflake");
const FlaskConical = makeIcon("FlaskConical");
const GaugeCircle = makeIcon("GaugeCircle");
const Layers = makeIcon("Layers");
const Flame = makeIcon("Flame");
const Factory = makeIcon("Factory");
const Cog = makeIcon("Cog");
const Wrench = makeIcon("Wrench");
const Boxes = makeIcon("Boxes");
const ArrowLeftRight = makeIcon("ArrowLeftRight");
const Cuboid = makeIcon("Box");
const Container = makeIcon("Container");
const Wind = makeIcon("Wind");
const ClipboardList = makeIcon("ClipboardList");
const ChevronLeft = makeIcon("ChevronLeft");
const Check = makeIcon("Check");
const MessageSquarePlus = makeIcon("MessageSquarePlus");
const Save = makeIcon("Save");
const FileText = makeIcon("FileText");
const ChevronRight = makeIcon("ChevronRight");
const Send = makeIcon("Send");
const X = makeIcon("X");
const AlertTriangle = makeIcon("AlertTriangle");
const CheckCircle2 = makeIcon("CheckCircle2");
const Circle = makeIcon("Circle");
const Download = makeIcon("Download");
const Zap = makeIcon("Zap");
const ScanLine = makeIcon("ScanLine");
const AlertOctagon = makeIcon("AlertOctagon");
const AirVent = makeIcon("AirVent");
const Lightbulb = makeIcon("Lightbulb");
const Printer = makeIcon("Printer");
const Settings2 = makeIcon("Settings2");
const Trash2 = makeIcon("Trash2");
const PlusCircleIcon = makeIcon("PlusCircle");





const supaHeaders = {
  "Content-Type": "application/json",
  "apikey": SUPA_KEY,
  "Authorization": `Bearer ${SUPA_KEY}`,
  "Prefer": "return=representation",
};

// supaFetch agora vem de ./lib/supabase.js (v15).

// Busca usuário por nome+sobrenome, retorna null se não existir
async function supaGetUsuario(nome, sobrenome) {
  const rows = await supaFetch(
    `/usuarios?nome=eq.${encodeURIComponent(nome)}&sobrenome=eq.${encodeURIComponent(sobrenome)}&limit=1`
  );
  return rows && rows.length > 0 ? rows[0] : null;
}

// Busca usuário pelo login (case-insensitive) — usado no novo fluxo de entrada
async function supaGetUsuarioPorLogin(login) {
  const rows = await supaFetch(
    `/usuarios?login=ilike.${encodeURIComponent(login.trim())}&limit=1`
  );
  return rows && rows.length > 0 ? rows[0] : null;
}

// Busca usuário pelo e-mail (case-insensitive) — usado na recuperação de senha
async function supaGetUsuarioPorEmail(email) {
  const rows = await supaFetch(
    `/usuarios?email=ilike.${encodeURIComponent(email.trim())}&limit=1`
  );
  return rows && rows.length > 0 ? rows[0] : null;
}

// Verifica se um usuário ainda existe no banco pelo id (usado para detectar
// sessões "órfãs" — quando o banco foi resetado mas o celular ainda guarda o id antigo)
async function supaVerificarUsuarioExiste(id) {
  if (!id) return false;
  try {
    const rows = await supaFetch(`/usuarios?id=eq.${id}&select=id&limit=1`);
    return !!(rows && rows.length > 0);
  } catch (_) {
    return true; // erro de rede: não desloga por precaução, assume que existe
  }
}

// Cria usuário novo, retorna o registro criado
async function supaCreateUsuario(nome, sobrenome, login, senha, email) {
  const rows = await supaFetch("/usuarios", {
    method: "POST",
    body: JSON.stringify({ nome, sobrenome, login, senha, email }),
  });
  return rows && rows.length > 0 ? rows[0] : null;
}

// ── Recuperação de senha via e-mail real (usa o Supabase Auth só para o envio) ──
// Cada usuário do nosso sistema de PIN customizado também ganha uma conta "espelho"
// no Supabase Auth (mesmo e-mail, senha aleatória interna) só para poder receber
// o e-mail de redefinição pronto do Supabase. O PIN do nosso app é sempre o que vale.
async function supaEnviarEmailRecuperacao(email) {
  const res = await fetch(`${SUPA_URL}/auth/v1/recover`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPA_KEY },
    body: JSON.stringify({ email: email.trim() }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Falha ao enviar e-mail (${res.status}): ${err}`);
  }
  return true;
}

// Garante que existe uma conta espelho no Supabase Auth para esse e-mail
// (necessário para o /auth/v1/recover conseguir encontrar alguém a quem mandar o e-mail)
async function supaGarantirContaAuth(email, senhaInterna) {
  try {
    await fetch(`${SUPA_URL}/auth/v1/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": SUPA_KEY },
      body: JSON.stringify({ email: email.trim(), password: senhaInterna }),
    });
  } catch (_) {
    // Falha aqui não deve travar o cadastro principal — a recuperação de senha
    // é um recurso adicional, não o cadastro em si.
  }
}

// Upsert de um registro de área (por usuario_id + tipo_rotina + data + area_id)
// v16-homologacao — modo demonstração: não tenta o servidor; o dado fica só
// local (o estado do checklist já está salvo em localStorage). Retorna [] para
// o chamador seguir como se a sincronização tivesse "ido" — sem banner de erro.
async function supaUpsertRegistro(registro) {
  if (DEMO_MODE) return [];
  const onConflict = "usuario_id,tipo_rotina,data,area_id";
  return supaFetch(`/registros_diarios?on_conflict=${onConflict}`, {
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(registro),
  });
}

// Registra uma anomalia confirmada pelo usuário (pop-up Sim/Não na observação da área)
// v16-homologacao — modo demonstração: a anomalia já está no estado local do
// app (AnomalyBoard / Hoje); não tenta o servidor nem enfileira para envio.
async function supaRegistrarAnomalia(anomalia) {
  if (DEMO_MODE) return [];
  return supaFetch("/anomalias", {
    method: "POST",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify(anomalia),
  });
}

// v15 — atualização de anomalia (workflow). Offline: enfileira.
// v16-homologacao — modo demonstração: aplica só no estado local, sem servidor
// e sem enfileirar (não há para onde enviar).
async function atualizarAnomaliaApp(id, patch) {
  if (DEMO_MODE) {
    setAnomaliasHoje((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    return null;
  }
  try {
    const rows = await supaAtualizarAnomalia(id, patch);
    setAnomaliasHoje((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    return rows;
  } catch (e) {
    await enqueueOffline("anomalia_update", { id, patch });
    setAnomaliasHoje((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    return null;
  }
}

// Busca a contagem de anomalias de um usuário num período (para o Dashboard pessoal)
async function supaGetAnomaliasUsuario(usuarioId, diasAtras = 30) {
  const de = new Date();
  de.setDate(de.getDate() - diasAtras);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  return supaFetch(`/anomalias?usuario_id=eq.${usuarioId}&data=gte.${fmt(de)}&order=data.desc`);
}

// Busca todas as anomalias de todos os usuários num período (para o Dashboard geral)
async function supaGetTodasAnomalias(diasAtras = 30) {
  const de = new Date();
  de.setDate(de.getDate() - diasAtras);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  return supaFetch(`/anomalias?data=gte.${fmt(de)}&order=criado_em.desc`);
}

async function supaGetRegistrosDia(dataISO) {
  return supaFetch(`/registros_diarios?data=eq.${dataISO}&order=usuario_nome.asc,tipo_rotina.asc,area_id.asc`);
}

// Busca histórico dos últimos N dias (todos os usuários)
async function supaGetHistorico(diasAtras = 30) {
  const ate = new Date();
  const de = new Date();
  de.setDate(de.getDate() - diasAtras);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  return supaFetch(`/registros_diarios?data=gte.${fmt(de)}&data=lte.${fmt(ate)}&order=data.desc,usuario_nome.asc`);
}

// Lista todos os usuários
async function supaGetTodosUsuarios() {
  return supaFetch(`/usuarios?select=id,nome,sobrenome,criado_em,role&order=nome.asc`);
}

// Atualiza senha do usuário
async function supaAtualizarSenha(userId, novaSenha) {
  return supaFetch(`/usuarios?id=eq.${userId}`, {
    method: "PATCH",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({ senha: novaSenha }),
  });
}

// Atualiza nome/sobrenome de um usuário (uso administrativo)
async function supaAtualizarDadosUsuario(userId, nome, sobrenome) {
  return supaFetch(`/usuarios?id=eq.${userId}`, {
    method: "PATCH",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({ nome, sobrenome }),
  });
}

// ----------------------------------------------------------------------------
// DADOS DA ROTINA
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// TEMAS
// ----------------------------------------------------------------------------


// PALETA e TEMAS agora vêm de ./design-tokens.js (v15).

// ----------------------------------------------------------------------------
// DADOS DAS ROTINAS
// ----------------------------------------------------------------------------

const AREAS_MECANICA = [
  {
    id: 1,
    nome: "Área do Chiller",
    icon: Snowflake,
    itens: [
      "Verificar existência de vazamentos de água, funcionamento das bombas e existência de ruídos anormais.",
    ],
  },
  {
    id: 2,
    nome: "Premix",
    icon: FlaskConical,
    itens: [
      "Verificar existência de vazamentos na área dos tank farms, preparação de resinas.",
      "Verificar o funcionamento das bombas e agitadores quanto ao funcionamento e ruídos anormais.",
    ],
  },
  {
    id: 3,
    nome: "Skids e Hold Tanks",
    icon: Container,
    itens: [
      "Verificar existência de vazamentos de resinas e TDI.",
      "Verificar estado dos manômetros e trocá-los se necessário.",
      "Verificar o funcionamento das bombas e agitadores quanto ao funcionamento e ruídos anormais.",
      {
        label: "Skid de TDI",
        campos: [
          { id: "skidtdi_ponto_orvalho", label: "Pto. Orvalho", tipo: "number", unidade: "°C" },
          { id: "skidtdi_temp_ar_seco", label: "Temp. Ar Seco", tipo: "number", unidade: "°C", recomendado: "< 40°C" },
        ],
      },
    ],
  },
  {
    id: 4,
    nome: "Mezanino Linha 1",
    icon: Layers,
    itens: [
      "Verificar existência de vazamentos de resina no skid de Resina A2.",
      "Verificar estado dos manômetros e trocá-los se necessário.",
      "Verificar o funcionamento das bombas e agitadores quanto ao funcionamento e ruídos anormais.",
      "Verificação geral nas unidades hidráulicas DSF e USF à procura de anormalidades e vazamentos.",
      "Funcionamento dos aparelhos de ar condicionado.",
    ],
  },
  {
    id: 6,
    nome: "Queimadores",
    icon: Flame,
    itens: [
      "Verificação geral nos queimadores quanto a vazamento de gás e funcionamento dos motores e estado de suas correias.",
      {
        label: "Queimador 1",
        grupo: "Queimadores",
        campos: [
          { id: "queimador1_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador1_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Queimador 2",
        grupo: "Queimadores",
        campos: [
          { id: "queimador2_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador2_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Queimador 3",
        grupo: "Queimadores",
        campos: [
          { id: "queimador3_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador3_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
    ],
  },
  {
    id: 7,
    nome: "Linha 1",
    icon: Factory,
    itens: [
      "Verificar a pressão do tensionador da corrente da linha se está em 5 bar e se o cilindro de ar de contingência está vazio.",
      "Verificar o funcionamento do Line Tracker e completar o óleo do lubrifil.",
      "Verificar o redutor da linha e circuito de refrigeração quanto ao nível de óleo e vazamentos.",
      // v16 — itens 7.4–7.7 da preventiva P-MEC-SEM-DIA (antes faltavam):
      // 7.4 rodízios e 7.6 autovents vivem no campo interativo de carrinhos
      // (01–62); 7.5 Pic Up e 7.7 pré-abridor são checks simples.
      {
        label: "Carrinhos da linha de moldes — rodízios (7.4) e autovents (7.6)",
        tipo: "carrinhos",
      },
      "Verificar acoplamento do bico da estação de ar Pic Up nos carrinhos.",
      "Verificar o funcionamento do pré-abridor de moldes.",
    ],
  },
  {
    id: 8,
    nome: "Cabine de Injeção Linha 1",
    icon: Cog,
    itens: [
      "Verificar a movimentação dos robôs e estado das mangueiras quanto a vazamentos e desgastes.",
    ],
  },
  {
    id: 9,
    nome: "Produção Linha 1",
    icon: Wrench,
    itens: [
      "Verificar o nível de óleo dos lubrificantes de ar comprimido das rebarbadeiras e nível de cola do retrabalho, completando-o se necessário.",
      "Verificar a pressão do cilindro de compressão do quebra célula de rolos de metal.",
    ],
  },
  {
    id: 10,
    nome: "Mezanino FIP",
    icon: Boxes,
    itens: [
      "Verificar existência de vazamentos nos skids de resina e TDI.",
      "Verificar estado dos manômetros e trocá-los se necessário.",
      "Verificar o funcionamento das bombas e agitadores quanto ao funcionamento e ruídos anormais.",
      "Verificação geral na unidade hidráulica à procura de anormalidades e vazamentos.",
      "Funcionamento dos aparelhos de ar condicionado.",
      {
        label: "Vaporeira 1",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira1_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira1_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 2",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira2_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira2_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 3",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira3_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira3_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 4",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira4_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira4_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
    ],
  },
  {
    id: 11,
    nome: "Linha 2",
    icon: ArrowLeftRight,
    itens: [
      "Verificar o funcionamento do Carrossel quanto a trincas e barulho anormal.",
      "Verificar funcionamento do abridor e fechador de moldes quanto a trincas.",
    ],
  },
  {
    id: 12,
    nome: "Cabine de Injeção Linha 2",
    icon: Cuboid,
    itens: ["Verificar vazamentos nas mangueiras e cabeçote."],
  },
  {
    id: 14,
    nome: "Área de Utilidades",
    icon: Wind,
    itens: [
      "Compressor Atlas Copco — verificar o nível de óleo.",
      "Verificar a leitura no visor.",
      "Verificar se os condensados são descarregados durante o funcionamento (Da).",
      "Drenar os condensados (Dm).",
      "Verificar o indicador de assistência do filtro de ar.",
      "Verificar temperatura de trabalho do compressor SSR 100 Ingersoll Rand na IHM.",
      "Verificar funcionamento dos secadores dos compressores.",
      "Verificar o funcionamento do sistema de drenos.",
      "Verificar o funcionamento do compressor SSR EP10 Ingersoll Rand de ar respirável.",
      "Verificar o funcionamento das bombas de vácuo.",
      "Verificar a existência de vazamentos nos maquinários.",
      {
        label: "Bomba de Vácuo 1",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo1_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo1_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 2",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo2_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo2_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 3",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo3_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo3_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 4",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo4_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo4_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 5",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo5_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo5_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor Ingersoll",
        grupo: "Compressores",
        campos: [
          { id: "compingersoll_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "compingersoll_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor Konffiar (alugado)",
        grupo: "Compressores",
        campos: [
          { id: "compkonffiar_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "compkonffiar_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor ar respirável",
        grupo: "Compressores",
        campos: [
          { id: "comparresp_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "comparresp_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Secador DPR 020",
        grupo: "Secadores",
        campos: [
          { id: "secadordpr020_temp", label: "Temperatura", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Manômetro da linha",
        grupo: "Manômetros",
        campos: [
          { id: "manometrolinha_pressao", label: "Pressão", tipo: "number", unidade: "Psi" },
        ],
      },
    ],
  },
  {
    id: 15,
    nome: "ITS (Inventory Tracking System)",
    icon: ClipboardList,
    itens: [
      'Verificar as preventivas que estão "abertas" no sistema e programar execução antes do vencimento.',
    ],
  },
];

const AREAS_ELETRICA = [
  {
    id: 1,
    nome: "Monitor de ISO",
    icon: ScanLine,
    itens: [
      "Realizar a preventiva diária dos monitores, utilizando o QR code.",
      "Checar os displays LCD / LED sobre possíveis mensagens de erro.",
      "Checar se o Andon apresenta alarme (amarelo) ou falha (vermelho).",
    ],
  },
  {
    id: 2,
    nome: "Área do Chiller",
    icon: Snowflake,
    itens: [
      "Verificar existência de vazamentos de água, alarmes, funcionamento das bombas e existência de ruídos anormais.",
    ],
  },
  {
    id: 3,
    nome: "Premix",
    icon: FlaskConical,
    itens: [
      "Verificar funcionamento do sistema de pesagem, falhas no monitor de TDI e existência de lâmpadas queimadas nos painéis elétricos.",
    ],
  },
  {
    id: 4,
    nome: "Skids e Hold Tanks",
    icon: Container,
    itens: [
      "Verificar funcionamento dos ventiladores dos unidrives.",
      "Verificar funcionamento do ar-condicionado dos painéis dos unidrives e esvaziar a água condensada no reservatório.",
      "Verificar existência de lâmpadas queimadas nos painéis elétricos.",
      {
        label: "Skid de TDI",
        campos: [
          { id: "skidtdi_ponto_orvalho", label: "Pto. Orvalho", tipo: "number", unidade: "°C" },
          { id: "skidtdi_temp_ar_seco", label: "Temp. Ar Seco", tipo: "number", unidade: "°C", recomendado: "< 40°C" },
        ],
      },
    ],
  },
  {
    id: 5,
    nome: "Mezanino Linha 1",
    icon: Layers,
    itens: [
      "Funcionamento dos aparelhos de ar-condicionado e existência de lâmpadas queimadas nos painéis elétricos.",
    ],
  },
  {
    id: 6,
    nome: "Queimadores",
    icon: Flame,
    itens: [
      "Verificação geral quanto ao funcionamento do sistema de chama, servomotor e existência de lâmpadas queimadas nos painéis elétricos.",
      {
        label: "Queimador 1",
        grupo: "Queimadores",
        campos: [
          { id: "queimador1_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador1_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Queimador 2",
        grupo: "Queimadores",
        campos: [
          { id: "queimador2_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador2_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Queimador 3",
        grupo: "Queimadores",
        campos: [
          { id: "queimador3_temp", label: "Temp", tipo: "number", unidade: "°C" },
          { id: "queimador3_setpoint", label: "Set point", tipo: "number", unidade: "°C" },
        ],
      },
    ],
  },
  {
    id: 7,
    nome: "Produção",
    icon: Printer,
    itens: [
      "Verificar existência de falhas nos monitores de TDI linha 1 e APC.",
      "Verificar funcionamento das datadoras e insumos da Zanasi linha 1 e APC.",
    ],
  },
  {
    id: 8,
    nome: "Mezanino FIP",
    icon: Boxes,
    itens: [
      "Funcionamento dos aparelhos de ar-condicionado e existência de lâmpadas queimadas nos painéis elétricos.",
      {
        label: "Vaporeira 1",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira1_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira1_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 2",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira2_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira2_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 3",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira3_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira3_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
      {
        label: "Vaporeira 4",
        grupo: "Vaporeiras",
        campos: [
          { id: "vaporeira4_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "vaporeira4_pressao", label: "Pressão", tipo: "number", unidade: "bar" },
        ],
      },
    ],
  },
  {
    id: 9,
    nome: "Área de Utilidades",
    icon: Wind,
    itens: [
      "Verificar existência de lâmpadas queimadas nos painéis elétricos.",
      "Verificar funcionamento dos compressores.",
      "Verificar funcionamento dos secadores.",
      "Verificar funcionamento das bombas de vácuo.",
      {
        label: "Bomba de Vácuo 1",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo1_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo1_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 2",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo2_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo2_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 3",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo3_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo3_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 4",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo4_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo4_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Bomba de Vácuo 5",
        grupo: "Bombas de Vácuo",
        campos: [
          { id: "bombavacuo5_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "bombavacuo5_horimetro", label: "Horímetro", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor Ingersoll",
        grupo: "Compressores",
        campos: [
          { id: "compingersoll_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "compingersoll_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor Konffiar (alugado)",
        grupo: "Compressores",
        campos: [
          { id: "compkonffiar_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "compkonffiar_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Compressor ar respirável",
        grupo: "Compressores",
        campos: [
          { id: "comparresp_status", label: "Status", tipo: "select", opcoes: ["Operando", "Parada", "Manutenção"] },
          { id: "comparresp_horascarga", label: "Horas em carga", tipo: "number", unidade: "h" },
        ],
      },
      {
        label: "Secador DPR 020",
        grupo: "Secadores",
        campos: [
          { id: "secadordpr020_temp", label: "Temperatura", tipo: "number", unidade: "°C" },
        ],
      },
      {
        label: "Manômetro da linha",
        grupo: "Manômetros",
        campos: [
          { id: "manometrolinha_pressao", label: "Pressão", tipo: "number", unidade: "Psi" },
        ],
      },
    ],
  },
  {
    id: 10,
    nome: "ITS (Inventory Tracking System)",
    icon: ClipboardList,
    itens: [
      'Verificar as preventivas que estão "abertas" no sistema e programar execução antes do vencimento.',
    ],
  },
];

const AREAS_STARTUP = [];

const ROTINAS = {
  startup: {
    label: "Start up",
    areas: AREAS_STARTUP,
    tema: TEMAS.startup,
  },
  mecanica: {
    label: "Mecânica",
    areas: AREAS_MECANICA,
    tema: TEMAS.mecanica,
  },
  eletrica: {
    label: "Elétrica",
    areas: AREAS_ELETRICA,
    tema: TEMAS.eletrica,
  },
};

function totalItensDe(areas) {
  return areas.reduce((acc, a) => acc + a.itens.length, 0);
}

// ── Configuração das rotinas vinda do banco (painel administrador) ──────────
// As áreas ficam no banco como JSON; o ícone é guardado pelo nome.
const REGISTRO_ICONES = { Snowflake, FlaskConical, GaugeCircle, Layers, Flame, Factory, Cog, Wrench, Boxes, ArrowLeftRight, Cuboid, Container, Wind, ClipboardList, Zap, AirVent, Lightbulb, AlertTriangle, ScanLine, Printer, Settings2, FileText, Circle, CheckCircle2 };
function nomeDoIcone(comp) {
  const k = Object.keys(REGISTRO_ICONES).find((n) => REGISTRO_ICONES[n] === comp);
  return k || "ClipboardList";
}
function serializarAreas(areas) {
  return areas.map((a) => ({ ...a, icon: nomeDoIcone(a.icon) }));
}
function hidratarAreas(lista) {
  return lista.map((a) => ({ ...a, icon: REGISTRO_ICONES[a.icon] || ClipboardList }));
}
const CHAVE_CONFIG_CACHE = "config_rotinas_v1";
function lerCacheConfig() {
  try {
    const bruto = localStorage.getItem(CHAVE_CONFIG_CACHE);
    return bruto ? JSON.parse(bruto) : {};
  } catch (e) {
    console.warn("Cache de configuração inválido:", e);
    return {};
  }
}
// Aplica a última configuração publicada que este aparelho já baixou (antes de desenhar o app)
(function aplicarConfigDoCache() {
  const cache = lerCacheConfig();
  Object.keys(cache).forEach((tipo) => {
    const c = cache[tipo];
    if (ROTINAS[tipo] && c && Array.isArray(c.areas) && c.areas.length > 0) {
      ROTINAS[tipo].areas = hidratarAreas(c.areas);
    }
  });
})();
// Baixa a configuração publicada e guarda no aparelho; passa a valer na próxima abertura do app
async function sincronizarConfigRotinas() {
  const linhas = await supaFetch("/config_rotinas?select=tipo_rotina,publicado,versao,publicado_em,publicado_por");
  const cache = {};
  (linhas || []).forEach((l) => {
    if (l.publicado && Array.isArray(l.publicado.areas)) {
      cache[l.tipo_rotina] = { versao: l.versao, areas: l.publicado.areas, publicado_em: l.publicado_em, publicado_por: l.publicado_por };
    }
  });
  localStorage.setItem(CHAVE_CONFIG_CACHE, JSON.stringify(cache));
  return linhas || [];
}
async function adminPublicarConfig(login, pin, tipo, conteudo, nota) {
  return supaFetch("/rpc/admin_publicar_config", {
    method: "POST",
    body: JSON.stringify({ p_login: login, p_pin: pin, p_tipo: tipo, p_conteudo: conteudo, p_nota: nota || null }),
  });
}
async function adminVerificar(login, pin) {
  const r = await supaFetch("/rpc/admin_verificar", { method: "POST", body: JSON.stringify({ p_login: login, p_pin: pin }) });
  return r === true;
}
async function adminSalvarRascunho(login, pin, tipo, conteudo) {
  return supaFetch("/rpc/admin_salvar_rascunho", { method: "POST", body: JSON.stringify({ p_login: login, p_pin: pin, p_tipo: tipo, p_conteudo: conteudo }) });
}
async function adminListarConfig() {
  return supaFetch("/config_rotinas?select=*");
}
async function adminHistorico(tipo) {
  return supaFetch(`/config_historico?tipo_rotina=eq.${tipo}&select=id,versao,conteudo,nota,publicado_por,publicado_em&order=versao.desc&limit=15`);
}

// Um item de checklist pode ser uma string simples (checkbox) ou um objeto
// estruturado { label, campos: [{ id, label, tipo, ... }] } com inputs/selects.
// Esta função decide, para os dois formatos, se o item já está "completo".
// Botão flutuante de "atividade não rotineira" removido (substituído pelo Registro de atividades). Código mantido.
const MOSTRAR_FAB_NAO_ROTINEIRA = false;

function itemEstaCompleto(item, idx, status) {
  if (typeof item === "string") {
    return !!(status && status.checkedItems && status.checkedItems[idx]);
  }
  const valores = (status && status.valores) || {};
  if (Array.isArray(item.campos)) {
    return item.campos.every((c) => (valores[c.id] || "").toString().trim().length > 0);
  }
  // v16 — campo único criado pelo admin (tipo number/select): completo quando
  // há valor no campo identificado por item.campoId.
  if (item.tipo === "number" || item.tipo === "select") {
    const v = valores[item.campoId || `campo_${idx}`];
    return (v || "").toString().trim().length > 0;
  }
  // v16 — carrinhos da Linha 1: completo quando o técnico atesta a
  // conclusão (ou quando os 62 carros já foram verificados).
  if (item.tipo === "carrinhos") {
    const carrinhos = normalizarCarrinhos(status && status.carrinhos);
    if (carrinhos.concluido) return true;
    return carrosVerificados(carrinhos).size >= TOTAL_CARRINHOS;
  }
  return !!(status && status.checkedItems && status.checkedItems[idx]);
}

// ----------------------------------------------------------------------------
// HELPERS
// ----------------------------------------------------------------------------

function formatarDataLonga(d) {
  const dias = [
    "domingo",
    "segunda-feira",
    "terça-feira",
    "quarta-feira",
    "quinta-feira",
    "sexta-feira",
    "sábado",
  ];
  const meses = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  return `${dias[d.getDay()]}, ${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

function formatarDataCurta(d) {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function chaveDoDia(d, tipoRotina) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `rotina:${tipoRotina}:${yyyy}-${mm}-${dd}`;
}

// Atividades não rotineiras são registradas por dia, independente da rotina (mecânica/elétrica) ativa
function chaveAtividades(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `atividades:${yyyy}-${mm}-${dd}`;
}

function uidsDe(a) {
  return Array.isArray(a.uids) && a.uids.length === a.itens.length ? a.uids : a.itens.map((_, i) => "L" + i);
}

function estadoInicial(areas) {
  const initial = {};
  areas.forEach((a) => {
    initial[a.id] = {
      checkedItems: new Array(a.itens.length).fill(false),
      itemUids: uidsDe(a),
      valores: {},
      comentario: "",
      isAnomalia: null, // null = ainda não perguntado, true/false = resposta do usuário
      savedAt: null,
      carrinhos: estadoInicialCarrinhos(), // v16 — só a Área 7 (Linha 1) usa
    };
  });
  return initial;
}

// Garante que todo status carregado do storage tenha exatamente as áreas e o formato
// esperados pela rotina atual, mesmo que os dados salvos sejam de uma versão antiga
// ou de uma rotina com áreas diferentes.
function sanitizarStatus(raw, areas) {
  const base = estadoInicial(areas);
  if (!raw || typeof raw !== "object") return base;
  areas.forEach((a) => {
    const salvo = raw[a.id];
    if (!salvo || typeof salvo !== "object") return;
    const checkedItemsSalvos = Array.isArray(salvo.checkedItems) ? salvo.checkedItems : [];
    // O progresso salvo é remapeado pelo código fixo de cada check (uid), não pela posição
    const uidsSalvos = Array.isArray(salvo.itemUids) && salvo.itemUids.length === checkedItemsSalvos.length
      ? salvo.itemUids
      : checkedItemsSalvos.map((_, i) => "L" + i);
    const mapaMarcados = {};
    uidsSalvos.forEach((u, i) => { mapaMarcados[u] = !!checkedItemsSalvos[i]; });
    const uidsAtuais = uidsDe(a);
    const checkedItems = a.itens.map((_, idx) => !!mapaMarcados[uidsAtuais[idx]]);
    const valoresSalvos = salvo.valores && typeof salvo.valores === "object" ? salvo.valores : {};
    base[a.id] = {
      checkedItems,
      itemUids: uidsAtuais,
      valores: { ...valoresSalvos },
      comentario: typeof salvo.comentario === "string" ? salvo.comentario : "",
      isAnomalia: typeof salvo.isAnomalia === "boolean" ? salvo.isAnomalia : null,
      savedAt: typeof salvo.savedAt === "number" ? salvo.savedAt : null,
      carrinhos: normalizarCarrinhos(salvo.carrinhos), // v16 — Área 7
    };
  });
  return base;
}

// ----------------------------------------------------------------------------
// COMPONENTE: anel de progresso (SVG)
// ----------------------------------------------------------------------------

function ProgressRing({ progress, size = 44, stroke = 4, color = "#F5A623", track = "rgba(255,255,255,0.08)" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - progress * c;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 400ms cubic-bezier(0.4,0,0.2,1)" }}
      />
    </svg>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: card de área (grid principal)
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
// MENU LATERAL
// ----------------------------------------------------------------------------


// ── Registro de atividades (antes/depois) ───────────────────────────────────
const CATEGORIAS_ATV = ["5S", "Kaizen", "Corretiva", "Preventiva", "Preditiva"];
function corCategoria(c) {
  if (c === "5S") return TOKENS.colors.accentEletricaDark;
  if (c === "Kaizen") return TOKENS.colors.success;
  if (c === "Corretiva") return TOKENS.colors.danger;
  if (c === "Preventiva") return TOKENS.colors.accentMecanica;
  if (c === "Preditiva") return "#7C3AED";
  return "#8C8C8C";
}
function tituloComCategoria(a) {
  return (a.categoria ? "[" + a.categoria + "] " : "") + a.titulo;
}
// Uma atividade é considerada "fechada" quando já tem a descrição do "depois" preenchida.
function temDepois(a) { return !!(a.descricao_depois && String(a.descricao_depois).trim()); }
function hojeISOLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}
function isoParaBR(iso) {
  if (!iso) return "";
  const parte = String(iso).slice(0, 10).split("-");
  return parte.length === 3 ? `${parte[2]}/${parte[1]}/${parte[0]}` : iso;
}
// ---------------------------------------------------------------------------
// v16-homologacao — Atividades em modo demonstração: sem servidor, as
// atividades vivem só neste aparelho (localStorage, chave abaixo). O resto do
// app (listar, criar, editar, excluir, PDF de texto) não muda — só a fonte.
// ---------------------------------------------------------------------------
const CHAVE_ATIVIDADES_DEMO = "atividades_demo_v1";
function lerAtividadesDemo() {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_ATIVIDADES_DEMO) || "[]");
    return Array.isArray(lista) ? lista : [];
  } catch (_) {
    return [];
  }
}
function salvarAtividadesDemo(lista) {
  try {
    localStorage.setItem(CHAVE_ATIVIDADES_DEMO, JSON.stringify(lista));
  } catch (_) {}
}
function ordenarAtividadesDemo(lista) {
  return [...lista].sort((a, b) => {
    const d = String(b.data || "").localeCompare(String(a.data || ""));
    if (d !== 0) return d;
    return String(b.criado_em || "").localeCompare(String(a.criado_em || ""));
  });
}
async function supaListarAtividades() {
  if (DEMO_MODE) return ordenarAtividadesDemo(lerAtividadesDemo());
  return supaFetch("/atividades_registro?select=*&order=data.desc,criado_em.desc&limit=300");
}
async function supaCriarAtividade(reg) {
  if (DEMO_MODE) {
    const nova = {
      ...reg,
      id: "demo-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      criado_em: new Date().toISOString(),
    };
    const lista = lerAtividadesDemo();
    lista.unshift(nova);
    salvarAtividadesDemo(lista);
    return nova;
  }
  const r = await supaFetch("/atividades_registro", { method: "POST", body: JSON.stringify(reg) });
  return r && r[0];
}
async function supaAtualizarAtividade(id, campos) {
  if (DEMO_MODE) {
    const lista = lerAtividadesDemo();
    const i = lista.findIndex((a) => a.id === id);
    if (i < 0) return null;
    lista[i] = { ...lista[i], ...campos };
    salvarAtividadesDemo(lista);
    return lista[i];
  }
  const r = await supaFetch(`/atividades_registro?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(campos) });
  return r && r[0];
}
async function supaExcluirAtividade(id) {
  if (DEMO_MODE) {
    salvarAtividadesDemo(lerAtividadesDemo().filter((a) => a.id !== id));
    return true;
  }
  return supaFetch(`/atividades_registro?id=eq.${id}`, { method: "DELETE" });
}


// ── Compartilhar atividades (PDF de texto) ────────────────────────────────────
// PDF de texto (A4) com as atividades selecionadas: título, data, status e
// descrições de antes/depois. Sem anexos.
function montarPdfAtividades(lista, rotuloUsuario) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const PW = 210, PH = 297, M = 14;
  const largUtil = PW - M * 2;
  let y = M;
  function garantirEspaco(h) {
    if (y + h > PH - M) { doc.addPage(); y = M; }
  }
  function texto(str, tamanho, estilo, cor, recuo) {
    doc.setFont("helvetica", estilo || "normal");
    doc.setFontSize(tamanho);
    doc.setTextColor(cor[0], cor[1], cor[2]);
    const linhas = doc.splitTextToSize(String(str), largUtil - (recuo || 0));
    linhas.forEach((ln) => {
      garantirEspaco(tamanho * 0.42 + 1.5);
      doc.text(ln, M + (recuo || 0), y + tamanho * 0.35);
      y += tamanho * 0.42 + 1.2;
    });
  }
  // Cabeçalho
  doc.setFillColor(20, 23, 28);
  doc.rect(0, 0, PW, 26, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Registro de atividades - Antes e Depois", M, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${rotuloUsuario}  |  ${lista.length} atividade(s)`, M, 18);
  y = 33;
  lista.forEach((a) => {
    const fechada = temDepois(a);
    garantirEspaco(18);
    texto(`${tituloComCategoria(a)}  —  ${isoParaBR(a.data)}  —  ${fechada ? "FECHADA" : "ABERTA"}`, 11, "bold", [20, 23, 28], 0);
    [["ANTES", a.descricao_antes], ["DEPOIS", a.descricao_depois]].forEach((lado) => {
      y += 1;
      texto(lado[0], 9, "bold", [217, 123, 41], 2);
      const desc = lado[1] && String(lado[1]).trim() ? String(lado[1]).trim() : "Sem descrição.";
      texto(desc, 9, "normal", [40, 40, 40], 5);
    });
    y += 4;
  });
  const total = doc.getNumberOfPages();
  for (let n = 1; n <= total; n++) {
    doc.setPage(n);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text(`Página ${n}/${total}`, PW / 2, PH - 6, { align: "center" });
  }
  return doc;
}

// ── Relatórios semanal / mensal (PDF de texto) ──────────────────────────────
function dataParaISO(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}
const MESES_PT = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
// tipo: "semanal" | "mensal"; periodo: "atual" | "anterior"
function calcularPeriodo(tipo, periodo) {
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  if (tipo === "semanal") {
    const dow = (hoje.getDay() + 6) % 7; // segunda = 0
    const ini = new Date(hoje);
    ini.setDate(hoje.getDate() - dow - (periodo === "anterior" ? 7 : 0));
    const fim = new Date(ini);
    fim.setDate(ini.getDate() + 6);
    return { inicio: dataParaISO(ini), fim: dataParaISO(fim), rotulo: `Semana de ${isoParaBR(dataParaISO(ini))} a ${isoParaBR(dataParaISO(fim))}` };
  }
  const base = new Date(hoje.getFullYear(), hoje.getMonth() - (periodo === "anterior" ? 1 : 0), 1, 12);
  const ultimo = new Date(base.getFullYear(), base.getMonth() + 1, 0, 12);
  return { inicio: dataParaISO(base), fim: dataParaISO(ultimo), rotulo: `${MESES_PT[base.getMonth()]} de ${base.getFullYear()}` };
}
// PDF de texto (A4 paisagem) do relatório semanal/mensal de atividades.
function montarPdfRelatorio(lista, meta) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const PW = 297, PH = 210, M = 14;
  const largUtil = PW - M * 2;
  let y = M;
  function garantirEspaco(h) {
    if (y + h > PH - M) { doc.addPage([PW, PH], "landscape"); y = M; }
  }
  function texto(str, tamanho, estilo, cor, recuo) {
    doc.setFont("helvetica", estilo || "normal");
    doc.setFontSize(tamanho);
    doc.setTextColor(cor[0], cor[1], cor[2]);
    const linhas = doc.splitTextToSize(String(str), largUtil - (recuo || 0));
    linhas.forEach((ln) => {
      garantirEspaco(tamanho * 0.42 + 1.5);
      doc.text(ln, M + (recuo || 0), y + tamanho * 0.35);
      y += tamanho * 0.42 + 1.2;
    });
  }
  // Cabeçalho
  doc.setFillColor(20, 23, 28);
  doc.rect(0, 0, PW, 26, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(meta.titulo, M, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${meta.periodoRotulo}  |  ${meta.nome}`, M, 18);
  doc.text(`Concluídas: ${meta.concluidas}  |  Ainda abertas: ${meta.abertas}`, M, 23);
  y = 33;
  lista.forEach((a) => {
    const fechada = temDepois(a);
    garantirEspaco(18);
    texto(`${tituloComCategoria(a)}  —  ${isoParaBR(a.data)}  —  ${fechada ? "FECHADA" : "ABERTA"}`, 11, "bold", [20, 23, 28], 0);
    const antes = a.descricao_antes && String(a.descricao_antes).trim() ? String(a.descricao_antes).trim() : "Sem descrição.";
    const depois = a.descricao_depois && String(a.descricao_depois).trim() ? String(a.descricao_depois).trim() : "Sem descrição.";
    texto(`Antes: ${antes}`, 9, "normal", [40, 40, 40], 2);
    texto(`Depois: ${depois}`, 9, "normal", [40, 40, 40], 2);
    y += 3;
  });
  const total = doc.getNumberOfPages();
  for (let n = 1; n <= total; n++) {
    doc.setPage(n);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text(`Página ${n}/${total}`, PW / 2, PH - 6, { align: "center" });
  }
  return doc;
}

function PaginaAtividades({ usuario, p, tema }) {
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [dataAtv, setDataAtv] = useState(hojeISOLocal());
  const [descAntesNova, setDescAntesNova] = useState("");
  const [editando, setEditando] = useState(false);
  const [edTitulo, setEdTitulo] = useState("");
  const [edData, setEdData] = useState("");
  const [edCat, setEdCat] = useState(null);
  const [edDescAntes, setEdDescAntes] = useState("");
  const [edDescDepois, setEdDescDepois] = useState("");
  const [salvandoEd, setSalvandoEd] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [detalheId, setDetalheId] = useState(null);
  const [confirmaExcluir, setConfirmaExcluir] = useState(false);
  const [categoriaNova, setCategoriaNova] = useState(null);
  const [filtroCat, setFiltroCat] = useState("todas"); // todas | 5S | Kaizen | Anomalia | sem
  const [filtroDe, setFiltroDe] = useState("");
  const [filtroAte, setFiltroAte] = useState("");
  const [selecionando, setSelecionando] = useState(false);
  const [selecionados, setSelecionados] = useState([]);
  const [shareAberto, setShareAberto] = useState(false);
  const [shareGerando, setShareGerando] = useState(false);
  const [shareErro, setShareErro] = useState(null);
  const [shareArquivos, setShareArquivos] = useState(null); // [{ blob, nome }]

  const listaFiltrada = lista.filter((a) => {
    const d = String(a.data).slice(0, 10);
    if (filtroDe && d < filtroDe) return false;
    if (filtroAte && d > filtroAte) return false;
    if (filtroCat === "sem") return !a.categoria;
    if (filtroCat !== "todas" && a.categoria !== filtroCat) return false;
    return true;
  });
  const filtrando = filtroCat !== "todas" || !!filtroDe || !!filtroAte;

  function alternarSelecao(id) {
    setSelecionados((ant) => (ant.indexOf(id) >= 0 ? ant.filter((x) => x !== id) : ant.concat([id])));
  }
  function selecionarHoje() {
    const hoje = hojeISOLocal();
    setSelecionados(listaFiltrada.filter((a) => String(a.data).slice(0, 10) === hoje).map((a) => a.id));
    setSelecionando(true);
  }
  function abrirShare(ids) {
    setSelecionados(ids);
    setShareArquivos(null);
    setShareErro(null);
    setShareAberto(true);
  }
  async function gerarShare() {
    const escolhidas = lista.filter((a) => selecionados.indexOf(a.id) >= 0);
    if (escolhidas.length === 0) { setShareErro("Nenhuma atividade selecionada."); return; }
    setShareGerando(true);
    setShareErro(null);
    setShareArquivos(null);
    try {
      const rotulo = `${usuario.nome} ${usuario.sobrenome}`;
      const doc = montarPdfAtividades(escolhidas, rotulo);
      const base = `Atividades_${hojeISOLocal()}`;
      setShareArquivos([{ blob: doc.output("blob"), nome: `${base}.pdf`, tipo: "application/pdf" }]);
    } catch (e) {
      setShareErro(e && e.message ? e.message : "Falha ao gerar o arquivo.");
    }
    setShareGerando(false);
  }

  function baixarShare() {
    if (!shareArquivos) return;
    shareArquivos.forEach((arq, i) => {
      setTimeout(() => {
        const url = URL.createObjectURL(arq.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = arq.nome;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, i * 400);
    });
  }
  const [relAberto, setRelAberto] = useState(false);
  const [relTipo, setRelTipo] = useState("semanal");
  const [relPeriodo, setRelPeriodo] = useState("atual");
  const [relGerando, setRelGerando] = useState(false);
  const [relErro, setRelErro] = useState(null);

  function abrirRelatorios() {
    setRelTipo("semanal");
    setRelPeriodo("atual");
    setRelErro(null);
    setShareArquivos(null);
    setRelAberto(true);
  }
  async function gerarRelatorio() {
    setRelGerando(true);
    setRelErro(null);
    setShareArquivos(null);
    try {
      const per = calcularPeriodo(relTipo, relPeriodo);
      const doUsuario = lista
        .filter((a) => a.usuario_id === usuario.id && String(a.data).slice(0, 10) >= per.inicio && String(a.data).slice(0, 10) <= per.fim)
        .sort((x, y) => (String(x.data) < String(y.data) ? -1 : String(x.data) > String(y.data) ? 1 : 0));
      if (doUsuario.length === 0) throw new Error("Você não tem atividades registradas nesse período.");
      const concluidas = doUsuario.filter((a) => temDepois(a)).length;
      const meta = {
        titulo: relTipo === "semanal" ? "Relatório semanal de atividades" : "Relatório mensal de atividades",
        periodoRotulo: per.rotulo,
        nome: `${usuario.nome} ${usuario.sobrenome}`,
        concluidas: concluidas,
        abertas: doUsuario.length - concluidas,
      };
      const doc = montarPdfRelatorio(doUsuario, meta);
      const base = `Relatorio_${relTipo}_${per.inicio}`;
      setShareArquivos([{ blob: doc.output("blob"), nome: `${base}.pdf`, tipo: "application/pdf" }]);
    } catch (e) {
      setRelErro(e && e.message ? e.message : "Falha ao gerar o relatório.");
    }
    setRelGerando(false);
  }

  async function compartilharShare() {
    if (!shareArquivos) return;
    const files = shareArquivos.map((arq) => new File([arq.blob], arq.nome, { type: arq.tipo }));
    try {
      if (navigator.canShare && navigator.canShare({ files: files })) {
        await navigator.share({ files: files, title: "Registro de atividades" });
        return;
      }
      baixarShare();
    } catch (e) {
      if (e && e.name === "AbortError") return;
      baixarShare();
    }
  }

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await supaListarAtividades();
      setLista(dados || []);
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao carregar atividades.");
    }
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  function abrirNovo() {
    setDescAntesNova("");
    setTitulo("");
    setDataAtv(hojeISOLocal());
    setCategoriaNova(null);
    setErro(null);
    setNovoAberto(true);
  }
  function fecharNovo() {
    setNovoAberto(false);
  }

  async function salvarNovo() {
    if (!titulo.trim()) { setErro("Informe o título da atividade."); return; }
    if (!categoriaNova) { setErro("Selecione a categoria da atividade."); return; }
    if (!usuario || !usuario.id) { setErro("Faça login novamente para salvar."); return; }
    setSalvando(true);
    setErro(null);
    try {
      await supaCriarAtividade({
        usuario_id: usuario.id,
        usuario_nome: `${usuario.nome} ${usuario.sobrenome}`,
        titulo: titulo.trim(),
        categoria: categoriaNova,
        data: dataAtv,
        descricao_antes: descAntesNova.trim() || null,
      });
      fecharNovo();
      await carregar();
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao salvar a atividade.");
    }
    setSalvando(false);
  }

  const detalhe = lista.find((a) => a.id === detalheId);
  const podeEditar = !!(detalhe && usuario && (usuario.id === detalhe.usuario_id || usuario.role === "admin"));
  useEffect(() => { setEditando(false); setConfirmaExcluir(false); }, [detalheId]);

  function iniciarEdicao() {
    setEdTitulo(detalhe.titulo);
    setEdData(String(detalhe.data).slice(0, 10));
    setEdCat(detalhe.categoria || null);
    setEdDescAntes(detalhe.descricao_antes || "");
    setEdDescDepois(detalhe.descricao_depois || "");
    setErro(null);
    setEditando(true);
  }
  async function salvarEdicao() {
    if (!edTitulo.trim()) { setErro("O título não pode ficar vazio."); return; }
    setSalvandoEd(true);
    setErro(null);
    try {
      await supaAtualizarAtividade(detalhe.id, {
        titulo: edTitulo.trim(),
        data: edData,
        categoria: edCat,
        descricao_antes: edDescAntes.trim() || null,
        descricao_depois: edDescDepois.trim() || null,
      });
      await carregar();
      setEditando(false);
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao salvar as alterações.");
    }
    setSalvandoEd(false);
  }
  async function excluirAtividade() {
    if (!detalhe) return;
    setErro(null);
    try {
      await supaExcluirAtividade(detalhe.id);
      setConfirmaExcluir(false);
      setDetalheId(null);
      await carregar();
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao excluir a atividade.");
    }
  }

  const campoEstilo = { background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` };

  return (
    <div className="pb-24">
      <button
        onClick={abrirNovo}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[14px] font-semibold shadow-lg active:scale-[0.98]"
        style={{ background: tema.gradient, color: TOKENS.colors.surface }}
      >
        <PlusCircleIcon size={18} /> Registrar nova atividade
      </button>
      <button
        onClick={abrirRelatorios}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[13px] font-semibold active:scale-[0.98]"
        style={{ background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}
      >
        <ClipboardList size={16} /> Relatórios semanal e mensal
      </button>

      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Registros
        </div>
        {lista.length > 0 && (
          <div className="flex gap-2">
            <button
              onClick={selecionarHoje}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={{ background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}
            >
              Selecionar hoje
            </button>
            <button
              onClick={() => { setSelecionando(!selecionando); setSelecionados([]); }}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={selecionando ? { background: tema.accent, color: TOKENS.colors.surface } : { background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}
            >
              {selecionando ? "Cancelar" : "Selecionar"}
            </button>
          </div>
        )}
      </div>

      <div className="mb-4 rounded-2xl p-3" style={{ background: p.superficieAlt, border: `1px solid ${p.borda}` }}>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {[["todas", "Todas"], ["5S", "5S"], ["Kaizen", "Kaizen"], ["Corretiva", "Corretiva"], ["Preventiva", "Preventiva"], ["Preditiva", "Preditiva"], ["sem", "Sem categoria"]].map((op) => (
            <button
              key={op[0]}
              onClick={() => setFiltroCat(op[0])}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={filtroCat === op[0]
                ? { background: op[0] === "todas" || op[0] === "sem" ? tema.accent : corCategoria(op[0]), color: TOKENS.colors.surface }
                : { background: p.superficie, color: p.texto, border: `1px solid ${p.borda}` }}
            >
              {op[1]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={filtroDe} onChange={(e) => setFiltroDe(e.target.value)} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[12px] outline-none" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }} />
          <span className="text-[11px]" style={{ color: p.textoTerciario }}>até</span>
          <input type="date" value={filtroAte} onChange={(e) => setFiltroAte(e.target.value)} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[12px] outline-none" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }} />
          {filtrando && (
            <button onClick={() => { setFiltroCat("todas"); setFiltroDe(""); setFiltroAte(""); }} className="shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold" style={{ color: tema.accent }}>
              Limpar
            </button>
          )}
        </div>
      </div>

      {erro && !novoAberto && !detalhe && (
        <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>
      )}
      {carregando && <p className="text-[13px]" style={{ color: p.textoSecundario }}>Carregando…</p>}
      {!carregando && lista.length > 0 && listaFiltrada.length === 0 && (
        <p className="text-[13px]" style={{ color: p.textoSecundario }}>Nenhuma atividade encontrada com esses filtros.</p>
      )}
      {!carregando && lista.length === 0 && !erro && (
        <p className="text-[13px]" style={{ color: p.textoSecundario }}>Nenhuma atividade registrada ainda.</p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {listaFiltrada.map((a) => {
          const fechada = temDepois(a);
          return (
            <button key={a.id} onClick={() => { if (selecionando) { alternarSelecao(a.id); } else { setErro(null); setDetalheId(a.id); } }} className="relative text-left active:scale-[0.98]">
              <div className="mb-1 flex items-start justify-between gap-1">
                <span className="line-clamp-2 text-[12px] font-semibold leading-tight" style={{ color: p.texto }}>{a.titulo}</span>
                <span className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px]" style={{ background: p.superficieAlt, color: p.textoSecundario, border: `1px solid ${p.borda}` }}>
                  {isoParaBR(a.data)}
                </span>
              </div>
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold">
                <span style={{ color: fechada ? TOKENS.colors.success : "#EA8A1E" }}>{fechada ? "fechada" : "aberta"}</span>
                {a.categoria && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] text-white" style={{ background: corCategoria(a.categoria) }}>{a.categoria}</span>
                )}
              </div>
              <div className="rounded-2xl p-3" style={{ border: `1px solid ${p.borda}`, background: p.superficieAlt }}>
                {a.descricao_antes ? (
                  <p className="line-clamp-3 text-[12px] leading-snug" style={{ color: p.textoSecundario }}>{a.descricao_antes}</p>
                ) : (
                  <p className="text-[11px]" style={{ color: p.textoTerciario }}>Sem descrição do antes.</p>
                )}
              </div>
              {selecionando && (
                <div
                  className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full"
                  style={{ background: selecionados.indexOf(a.id) >= 0 ? tema.accent : "rgba(0,0,0,0.45)", border: "2px solid #FFFFFF" }}
                >
                  {selecionados.indexOf(a.id) >= 0 && <Check size={15} color={TOKENS.colors.surface} strokeWidth={3} />}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {relAberto && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Relatório de atividades</h3>
              {!relGerando && (
                <button onClick={() => setRelAberto(false)} style={{ color: p.textoSecundario }}><X size={20} /></button>
              )}
            </div>
            {!shareArquivos && (
              <>
                {[
                  { rotulo: "Tipo", valor: relTipo, set: setRelTipo, ops: [["semanal", "Semanal"], ["mensal", "Mensal"]] },
                  { rotulo: "Período", valor: relPeriodo, set: setRelPeriodo, ops: [["atual", relTipo === "semanal" ? "Esta semana" : "Este mês"], ["anterior", relTipo === "semanal" ? "Semana passada" : "Mês passado"]] },
                ].map((grupo) => (
                  <div key={grupo.rotulo} className="mb-3">
                    <div className="mb-1 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>{grupo.rotulo}</div>
                    <div className="flex gap-2">
                      {grupo.ops.map((op) => (
                        <button
                          key={op[0]}
                          onClick={() => grupo.set(op[0])}
                          disabled={relGerando}
                          className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold"
                          style={grupo.valor === op[0] ? { background: tema.accent, color: TOKENS.colors.surface } : { background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}
                        >
                          {op[1]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="mb-3 text-[11px]" style={{ color: p.textoTerciario }}>
                  O relatório inclui apenas as atividades registradas por você.
                </p>
                {relErro && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{relErro}</p>}
                <button
                  onClick={gerarRelatorio}
                  disabled={relGerando}
                  className="w-full rounded-2xl py-3.5 text-[14px] font-semibold"
                  style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: relGerando ? 0.7 : 1 }}
                >
                  {relGerando ? "Gerando…" : "Gerar relatório"}
                </button>
              </>
            )}
            {shareArquivos && (
              <>
                <p className="mb-4 text-[13px]" style={{ color: p.textoSecundario }}>
                  {shareArquivos.length} arquivo(s) pronto(s): {shareArquivos[0].nome}{shareArquivos.length > 1 ? " e outros" : ""}
                </p>
                <div className="flex gap-2">
                  <button onClick={compartilharShare} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-[14px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface }}>
                    <Send size={16} /> Compartilhar
                  </button>
                  <button onClick={baixarShare} className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[14px] font-medium" style={{ background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}>
                    <Download size={16} /> Baixar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {selecionando && selecionados.length > 0 && !shareAberto && (
        <div className="fixed bottom-4 left-0 right-0 z-[60] flex justify-center px-5">
          <button
            onClick={() => abrirShare(selecionados)}
            className="flex w-full max-w-md items-center justify-center gap-2 rounded-2xl py-4 text-[14px] font-semibold shadow-2xl"
            style={{ background: tema.gradient, color: TOKENS.colors.surface }}
          >
            <Send size={17} /> Compartilhar ({selecionados.length})
          </button>
        </div>
      )}

      {shareAberto && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Compartilhar {selecionados.length} atividade(s)</h3>
              {!shareGerando && (
                <button onClick={() => setShareAberto(false)} style={{ color: p.textoSecundario }}><X size={20} /></button>
              )}
            </div>
            {!shareArquivos && (
              <>
                {shareErro && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{shareErro}</p>}
                <button
                  onClick={gerarShare}
                  disabled={shareGerando}
                  className="w-full rounded-2xl py-3.5 text-[14px] font-semibold"
                  style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: shareGerando ? 0.7 : 1 }}
                >
                  {shareGerando ? "Gerando…" : "Gerar arquivo"}
                </button>
              </>
            )}
            {shareArquivos && (
              <>
                <p className="mb-4 text-[13px]" style={{ color: p.textoSecundario }}>
                  {shareArquivos.length} arquivo(s) pronto(s): {shareArquivos[0].nome}{shareArquivos.length > 1 ? " e outros" : ""}
                </p>
                <div className="flex gap-2">
                  <button onClick={compartilharShare} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-[14px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface }}>
                    <Send size={16} /> Compartilhar
                  </button>
                  <button onClick={baixarShare} className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[14px] font-medium" style={{ background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}>
                    <Download size={16} /> Baixar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: nova atividade */}
      {novoAberto && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Nova atividade</h3>
              <button onClick={fecharNovo} style={{ color: p.textoSecundario }}><X size={20} /></button>
            </div>
            <div className="mb-2 flex gap-2">
              <input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Título da atividade"
                className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-[14px] outline-none"
                style={campoEstilo}
              />
              <input
                type="date"
                value={dataAtv}
                onChange={(e) => setDataAtv(e.target.value)}
                className="w-[130px] rounded-xl px-2 py-2.5 text-[13px] outline-none"
                style={campoEstilo}
              />
            </div>
            <div className="mb-1 mt-3 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Categoria</div>
            <div className="mb-1 flex flex-wrap gap-2">
              {CATEGORIAS_ATV.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategoriaNova(c)}
                  className="rounded-xl px-3 py-2 text-[13px] font-semibold"
                  style={categoriaNova === c ? { background: corCategoria(c), color: TOKENS.colors.surface } : campoEstilo}
                >
                  {c}
                </button>
              ))}
            </div>
            <textarea
              value={descAntesNova}
              onChange={(e) => setDescAntesNova(e.target.value)}
              placeholder="Descrição do antes (opcional)"
              rows={3}
              className="mt-3 w-full rounded-xl px-3 py-2.5 text-[14px] outline-none"
              style={campoEstilo}
            />
            {erro && <p className="mt-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>}
            <button
              onClick={salvarNovo}
              disabled={salvando}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[14px] font-semibold"
              style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: salvando ? 0.7 : 1 }}
            >
              <Save size={16} /> {salvando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </div>
      )}

      {/* Modal: detalhe antes/depois */}
      {detalhe && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <div className="mb-1 flex items-start justify-between gap-2">
              {editando ? (
                <input
                  value={edTitulo}
                  onChange={(e) => setEdTitulo(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl px-3 py-2 text-[15px] font-semibold outline-none"
                  style={campoEstilo}
                />
              ) : (
                <h3 className="text-[16px] font-semibold leading-tight">{detalhe.titulo}</h3>
              )}
              <button onClick={() => { setDetalheId(null); setErro(null); }} style={{ color: p.textoSecundario }}><X size={20} /></button>
            </div>

            {!editando && (
              <p className="mb-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px]" style={{ color: p.textoSecundario }}>
                <span>{isoParaBR(detalhe.data)} · {detalhe.usuario_nome} ·</span>
                <span style={{ color: temDepois(detalhe) ? TOKENS.colors.success : "#EA8A1E", fontWeight: 700 }}>{temDepois(detalhe) ? "fechada" : "aberta"}</span>
                {detalhe.categoria && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: corCategoria(detalhe.categoria) }}>{detalhe.categoria}</span>
                )}
              </p>
            )}

            {editando && (
              <>
                <div className="mb-2 mt-2 flex items-center gap-2">
                  <span className="text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Data</span>
                  <input type="date" value={edData} onChange={(e) => setEdData(e.target.value)} className="rounded-xl px-2 py-2 text-[13px] outline-none" style={campoEstilo} />
                </div>
                <div className="mb-1 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Categoria</div>
                <div className="mb-3 flex flex-wrap gap-2">
                  {CATEGORIAS_ATV.map((c) => (
                    <button
                      key={c}
                      onClick={() => setEdCat(c)}
                      className="rounded-xl px-3 py-2 text-[13px] font-semibold"
                      style={edCat === c ? { background: corCategoria(c), color: TOKENS.colors.surface } : campoEstilo}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </>
            )}

            {!editando && (
              <div className="mb-4 flex gap-2">
                <button
                  onClick={() => abrirShare([detalhe.id])}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold"
                  style={{ background: tema.accentSoft, color: tema.accent, border: `1px solid ${tema.accentBorder}` }}
                >
                  <Send size={15} /> Compartilhar
                </button>
                {podeEditar && (
                  <button onClick={iniciarEdicao} className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold" style={campoEstilo}>
                    Editar tudo
                  </button>
                )}
              </div>
            )}

            {[["antes", "ANTES"], ["depois", "DEPOIS"]].map((lado) => {
              const descricao = lado[0] === "antes" ? detalhe.descricao_antes : detalhe.descricao_depois;
              return (
                <div key={lado[0]} className="mb-4">
                  <div className="mb-1 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>
                    {lado[1]}
                  </div>
                  {editando ? (
                    <textarea
                      value={lado[0] === "antes" ? edDescAntes : edDescDepois}
                      onChange={(e) => (lado[0] === "antes" ? setEdDescAntes(e.target.value) : setEdDescDepois(e.target.value))}
                      placeholder={`Descrição do ${lado[0]}`}
                      rows={3}
                      className="mt-2 w-full rounded-xl px-3 py-2.5 text-[14px] outline-none"
                      style={campoEstilo}
                    />
                  ) : descricao ? (
                    <p className="mt-2 text-[14px] leading-relaxed" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{descricao}</p>
                  ) : (
                    <p className="mt-2 text-[12px]" style={{ color: p.textoTerciario }}>Sem descrição.</p>
                  )}
                </div>
              );
            })}

            {erro && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>}

            {editando && (
              <div className="flex gap-2">
                <button
                  onClick={salvarEdicao}
                  disabled={salvandoEd}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-[14px] font-semibold"
                  style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: salvandoEd ? 0.7 : 1 }}
                >
                  <Save size={16} /> {salvandoEd ? "Salvando…" : "Salvar alterações"}
                </button>
                <button onClick={() => { setEditando(false); setErro(null); }} className="rounded-2xl px-4 py-3 text-[14px] font-medium" style={campoEstilo}>
                  Cancelar
                </button>
              </div>
            )}

            {podeEditar && !editando && !confirmaExcluir && (
              <button onClick={() => setConfirmaExcluir(true)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-medium" style={{ color: TOKENS.colors.danger, border: "1px solid rgba(220,38,38,0.35)" }}>
                <Trash2 size={15} /> Excluir atividade
              </button>
            )}
            {podeEditar && !editando && confirmaExcluir && (
              <div className="mt-2 flex gap-2">
                <button onClick={excluirAtividade} className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold" style={{ background: TOKENS.colors.danger, color: TOKENS.colors.surface }}>
                  Confirmar exclusão
                </button>
                <button onClick={() => setConfirmaExcluir(false)} className="flex-1 rounded-xl py-2.5 text-[13px] font-medium" style={campoEstilo}>
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}

// Tela inicial: 2 opções sobre o fundo do app
function TelaInicialModal({ usuario, onRotina, onAtividades, p, tema }) {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-5"
      style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)" }}
    >
      <div
        className="w-full max-w-sm rounded-3xl p-6"
        style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)", backdropFilter: "blur(14px)", boxShadow: "0 24px 64px rgba(0,0,0,0.5)" }}
      >
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}>
            <ClipboardList size={26} color={tema.accent} strokeWidth={2} />
          </div>
          <h2 className="text-[18px] font-bold" style={{ color: TOKENS.colors.surface }}>
            {usuario ? `Olá, ${usuario.nome}!` : "Olá!"}
          </h2>
          <p className="mt-1 text-[13px]" style={{ color: "rgba(255,255,255,0.75)" }}>O que você quer fazer agora?</p>
        </div>
        <button
          onClick={onRotina}
          className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[14px] font-semibold active:scale-[0.98]"
          style={{ background: tema.gradient, color: TOKENS.colors.surface, boxShadow: `0 8px 30px ${tema.glow}` }}
        >
          <ClipboardList size={18} /> Realizar Rotina de Manutenção
        </button>
        <button
          onClick={onAtividades}
          className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[14px] font-semibold active:scale-[0.98]"
          style={{ background: "rgba(255,255,255,0.14)", color: TOKENS.colors.surface, border: "1px solid rgba(255,255,255,0.28)" }}
        >
          <FileText size={18} /> Registrar uma Atividade
        </button>
      </div>
    </div>
  );
}


// ── Biblioteca de manutenções preventivas ───────────────────────────────────
function normalizarBusca(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
// Mostra a descrição preservando quebras de linha; destaca títulos numerados e linhas separadoras
function DescricaoPreventiva({ texto, p, tema }) {
  const linhas = String(texto || "").split("\n");
  return (
    <div style={{ color: p.texto }}>
      {linhas.map((ln, i) => {
        const t = ln.trim();
        if (t === "") return <div key={i} style={{ height: 10 }} />;
        if (/^[=\-_*]{5,}$/.test(t)) return <hr key={i} style={{ border: 0, borderTop: `1px solid ${p.borda}`, margin: "10px 0" }} />;
        const titulo = /^\d+\s+[A-ZÀ-Ú][A-ZÀ-Ú0-9 \/\-\.,()]{2,}$/.test(t);
        return (
          <p
            key={i}
            style={{
              fontSize: titulo ? 17 : 16,
              lineHeight: 1.65,
              fontWeight: titulo ? 700 : 400,
              color: titulo ? tema.accent : p.texto,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              marginTop: titulo ? 8 : 0,
            }}
          >
            {ln}
          </p>
        );
      })}
    </div>
  );
}

function PaginaPreventivas({ p, tema }) {
  const [dados, setDados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState(null);

  useEffect(() => {
    let cancelado = false;
    carregarPreventivas().then((j) => ({ ok: true, json: async () => j }))
      .then((r) => {
        if (!r.ok) throw new Error(`Não foi possível carregar a biblioteca (${r.status}). Confira se a tabela privada preventivas está disponível no Supabase.`);
        return r.json();
      })
      .then((j) => { if (!cancelado) { setDados(j); setCarregando(false); } })
      .catch((e) => { if (!cancelado) { setErro(e && e.message ? e.message : "Falha ao carregar a biblioteca."); setCarregando(false); } });
    return () => { cancelado = true; };
  }, []);

  const termo = normalizarBusca(busca).trim();
  const palavras = termo === "" ? [] : termo.split(/\s+/);
  const filtradas = dados.filter((d) => {
    if (palavras.length === 0) return true;
    const t = normalizarBusca(d.titulo);
    return palavras.every((w) => t.indexOf(w) >= 0);
  });

  return (
    <div className="pb-24">
      <div className="sticky top-0 z-10 -mx-1 px-1 pb-3 pt-1" style={{ background: p.fundoTranslucido, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
        <div className="flex items-center gap-2 rounded-2xl px-3.5 py-3" style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: "0 2px 10px rgba(0,0,0,0.05)", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}>
          <ScanLine size={18} color={tema.accent} />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar preventiva pelo título…"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            style={{ color: p.texto }}
            autoComplete="off"
          />
          {busca !== "" && (
            <button onClick={() => setBusca("")} style={{ color: p.textoSecundario }} aria-label="Limpar busca"><X size={18} /></button>
          )}
        </div>
        {!carregando && !erro && (
          <div className="mt-2 px-1 font-mono text-[11px] uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            {filtradas.length} de {dados.length} preventivas
          </div>
        )}
      </div>

      {carregando && <p className="text-[13px]" style={{ color: p.textoSecundario }}>Carregando biblioteca…</p>}
      {erro && <p className="text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>}
      {!carregando && !erro && filtradas.length === 0 && (
        <p className="py-8 text-center text-[13px]" style={{ color: p.textoSecundario }}>Nenhuma preventiva encontrada para "{busca}".</p>
      )}

      <div className="flex flex-col gap-2">
        {filtradas.map((d) => (
          <button
            key={d.id}
            onClick={() => setAberta(d)}
            className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left active:scale-[0.99]"
            style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold leading-snug" style={{ color: p.texto, overflowWrap: "anywhere" }}>{d.titulo}</div>
              <div className="mt-1 flex items-center gap-2 text-[11px]" style={{ color: p.textoSecundario }}>
                <span>{d.tipo}</span>
                {d.loto && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: TOKENS.colors.danger }}>LOTO</span>
                )}
              </div>
            </div>
            <ChevronRight size={18} color={p.textoTerciario} />
          </button>
        ))}
      </div>

      {aberta && (
        <div className="fixed inset-0 z-[70] flex flex-col" style={{ background: p.fundoGradiente, color: p.texto }}>
          <div className="shrink-0 px-4 pb-3 pt-4" style={{ background: p.superficie, borderBottom: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="rounded px-1.5 py-0.5 font-semibold" style={{ background: tema.accentSoft, color: tema.accent, border: `1px solid ${tema.accentBorder}` }}>{aberta.tipo}</span>
                  <span className="rounded px-1.5 py-0.5 font-bold" style={aberta.loto ? { background: TOKENS.colors.danger, color: TOKENS.colors.surface } : { background: p.superficieAlt, color: p.textoSecundario, border: `1px solid ${p.borda}` }}>
                    LOTO obrigatório: {aberta.loto ? "SIM" : "não"}
                  </span>
                </div>
                <h2 className="text-[14px] font-bold leading-snug" style={{ overflowWrap: "anywhere" }}>{aberta.titulo}</h2>
                <div className="mt-0.5 text-[10px]" style={{ color: p.textoTerciario }}>
                  Modificado por {aberta.por || "—"} · {aberta.data || "—"}
                </div>
              </div>
              <button onClick={() => setAberta(null)} className="shrink-0 rounded-full p-1.5" style={{ background: p.superficieAlt, color: p.texto }} aria-label="Fechar"><X size={20} /></button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>Descrição</div>
            <DescricaoPreventiva texto={aberta.descricao} p={p} tema={tema} />
            <div style={{ height: 40 }} />
          </div>
        </div>
      )}
    </div>
  );
}


// ── Administração: editor de áreas e checks (rascunho -> publicar) ──────────
function novoUid() { return "N" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
function normalizarArea(a) {
  const itens = Array.isArray(a.itens) ? a.itens : [];
  const uids = Array.isArray(a.uids) && a.uids.length === itens.length ? a.uids : itens.map((_, i) => "L" + i);
  return {
    ...a,
    itens: itens,
    uids: uids,
    descricoes: a.descricoes && typeof a.descricoes === "object" ? a.descricoes : {},
    arquivados: Array.isArray(a.arquivados) ? a.arquivados : [],
  };
}
function normalizarConteudo(c) {
  return {
    areas: c && Array.isArray(c.areas) ? c.areas.map(normalizarArea) : [],
    areasArquivadas: c && Array.isArray(c.areasArquivadas) ? c.areasArquivadas.map(normalizarArea) : [],
  };
}
function rotuloItem(it) { return typeof it === "string" ? it : (it && it.label) || ""; }
function trocarRotulo(it, texto) { return typeof it === "string" ? texto : { ...it, label: texto }; }
function mover(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const nova = arr.slice();
  const tmp = nova[i];
  nova[i] = nova[j];
  nova[j] = tmp;
  return nova;
}
function contarChecks(c) {
  return c.areas.reduce((acc, a) => acc + a.itens.length, 0);
}

function PaginaAdmin({ usuario, p, tema }) {
  const [pinDigitado, setPinDigitado] = useState("");
  // v16-homologacao — modo demonstração: o desbloqueio por PIN (RPC no
  // Supabase) é dispensado; o usuário demo já entra como admin.
  const [pinOk, setPinOk] = useState(DEMO_MODE ? "demo" : null);
  const [verificando, setVerificando] = useState(false);
  const [linhas, setLinhas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [msg, setMsg] = useState(null);
  const [tipo, setTipo] = useState("mecanica");
  const [draft, setDraft] = useState(null);
  const [areaSel, setAreaSel] = useState(null);
  const [descAbertas, setDescAbertas] = useState({});
  const [previaAberta, setPreviaAberta] = useState(false);
  const [previaArea, setPreviaArea] = useState(null);
  const [publicarAberto, setPublicarAberto] = useState(false);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [historico, setHistorico] = useState(null);
  const [novaAreaNome, setNovaAreaNome] = useState("");
  const [novoCheck, setNovoCheck] = useState("");
  // v16 — tipo do campo novo (Feature 1): checkbox | number | select.
  const [novoTipo, setNovoTipo] = useState("checkbox");
  const [novaUnidade, setNovaUnidade] = useState("°C");
  const [novaUnidadeCustom, setNovaUnidadeCustom] = useState("");
  const [novoRecomendado, setNovoRecomendado] = useState("");
  const [novasOpcoes, setNovasOpcoes] = useState([...OPCOES_SELECT_PADRAO]);
  const [novaOpcao, setNovaOpcao] = useState("");

  async function carregar() {
    // v16-homologacao — modo demonstração: sem servidor. As linhas ficam
    // vazias e o Admin trabalha sobre as áreas fixas do app (base abaixo);
    // o rascunho criado é guardado só neste aparelho (localStorage).
    if (DEMO_MODE) {
      setLinhas([]);
      setCarregando(false);
      return;
    }
    setCarregando(true);
    setErro(null);
    try {
      await sincronizarConfigRotinas();
      setLinhas(await adminListarConfig());
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao consultar o banco. O SQL das fases 1 e 2 já foi executado?");
    }
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  const linhaTipo = linhas.find((l) => l.tipo_rotina === tipo);
  const base = linhaTipo && linhaTipo.publicado
    ? normalizarConteudo(linhaTipo.publicado)
    : normalizarConteudo({ areas: serializarAreas(ROTINAS[tipo].areas) });

  useEffect(() => {
    let inicial = null;
    try {
      const local = localStorage.getItem("admin_rascunho_" + tipo);
      if (local) inicial = normalizarConteudo(JSON.parse(local));
    } catch (e) {
      console.warn("Rascunho local inválido:", e);
    }
    if (!inicial && linhaTipo && linhaTipo.rascunho) inicial = normalizarConteudo(linhaTipo.rascunho);
    setDraft(inicial || base);
    setAreaSel(null);
    setHistorico(null);
  }, [tipo, linhas]);

  const sujo = !!draft && JSON.stringify(draft) !== JSON.stringify(base);
  useEffect(() => {
    if (!draft) return;
    try {
      if (sujo) localStorage.setItem("admin_rascunho_" + tipo, JSON.stringify(draft));
      else localStorage.removeItem("admin_rascunho_" + tipo);
    } catch (e) {
      console.warn("Não foi possível guardar o rascunho local:", e);
    }
  }, [draft, sujo, tipo]);

  if (!usuario || usuario.role !== "admin") {
    return <p className="text-[13px]" style={{ color: p.textoSecundario }}>Acesso restrito a administradores.</p>;
  }

  const campo = { background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` };
  // v16-glass — cartão de vidro fosco (o fundo translúcido vem de PALETA).
  const cartao = { background: p.superficie, border: `1px solid ${p.borda}`, backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro };

  async function desbloquear() {
    setErro(null);
    if (!/^\d{4}$/.test(pinDigitado)) { setErro("Digite seu PIN de 4 dígitos."); return; }
    setVerificando(true);
    try {
      const ok = await adminVerificar(usuario.login, pinDigitado);
      if (ok) { setPinOk(pinDigitado); setPinDigitado(""); }
      else setErro("PIN incorreto ou usuário sem permissão de administrador.");
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao verificar o PIN. O SQL da Fase 2 já foi executado?");
    }
    setVerificando(false);
  }

  function editarArea(id, fn) {
    setDraft((d) => ({ ...d, areas: d.areas.map((a) => (a.id === id ? fn(a) : a)) }));
  }
  function addArea() {
    const nome = novaAreaNome.trim();
    if (!nome) return;
    const todos = draft.areas.concat(draft.areasArquivadas);
    const novoId = todos.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    setDraft((d) => ({ ...d, areas: d.areas.concat([{ id: novoId, nome: nome, icon: "ClipboardList", itens: [], uids: [], descricoes: {}, arquivados: [] }]) }));
    setNovaAreaNome("");
    setAreaSel(novoId);
  }
  function arquivarArea(id) {
    setDraft((d) => {
      const alvo = d.areas.find((a) => a.id === id);
      return { ...d, areas: d.areas.filter((a) => a.id !== id), areasArquivadas: d.areasArquivadas.concat([alvo]) };
    });
    setAreaSel(null);
  }
  function restaurarArea(id) {
    setDraft((d) => {
      const alvo = d.areasArquivadas.find((a) => a.id === id);
      return { ...d, areasArquivadas: d.areasArquivadas.filter((a) => a.id !== id), areas: d.areas.concat([alvo]) };
    });
  }
  // v16 — cria o check no tipo escolhido (checkbox / numérico / seleção).
  // O tipo fica guardado no próprio item (JSON da config), sem coluna nova.
  function addCheck(areaId) {
    const texto = novoCheck.trim();
    if (!texto) return;
    const uid = novoUid();
    const item = criarItemCampo(novoTipo, {
      label: texto,
      uid,
      unidade: novaUnidade,
      unidadeCustom: novaUnidadeCustom,
      recomendado: novoRecomendado,
      opcoes: novasOpcoes,
    });
    editarArea(areaId, (a) => ({ ...a, itens: a.itens.concat([item]), uids: a.uids.concat([uid]) }));
    setNovoCheck("");
    setNovoRecomendado("");
    setNovaOpcao("");
    if (novoTipo === "select") setNovasOpcoes([...OPCOES_SELECT_PADRAO]);
  }
  // v16 — troca o tipo de um check já criado, preservando o rótulo.
  function trocarTipoCheck(areaId, i, novoTipoCheck) {
    editarArea(areaId, (a) => {
      const uid = a.uids[i];
      const atual = a.itens[i];
      const convertido = converterItemParaTipo(atual, novoTipoCheck, uid);
      return { ...a, itens: a.itens.map((x, k) => (k === i ? convertido : x)) };
    });
  }
  // v16 — edita unidade / valor de referência de um campo numérico já criado.
  function editarCampoNumerico(areaId, i, patch) {
    editarArea(areaId, (a) => {
      const atual = a.itens[i];
      if (typeof atual === "string" || atual.tipo !== "number") return a;
      return { ...a, itens: a.itens.map((x, k) => (k === i ? { ...atual, ...patch } : x)) };
    });
  }
  // v16 — edita as opções de um campo de seleção já criado.
  function editarOpcoesSelect(areaId, i, opcoes) {
    editarArea(areaId, (a) => {
      const atual = a.itens[i];
      if (typeof atual === "string" || atual.tipo !== "select") return a;
      return { ...a, itens: a.itens.map((x, k) => (k === i ? { ...atual, opcoes } : x)) };
    });
  }
  function arquivarCheck(areaId, i) {
    editarArea(areaId, (a) => {
      const uid = a.uids[i];
      return {
        ...a,
        itens: a.itens.filter((_, k) => k !== i),
        uids: a.uids.filter((_, k) => k !== i),
        arquivados: a.arquivados.concat([{ item: a.itens[i], uid: uid, descricao: a.descricoes[uid] || "" }]),
      };
    });
  }
  function restaurarCheck(areaId, j) {
    editarArea(areaId, (a) => {
      const alvo = a.arquivados[j];
      const desc = Object.assign({}, a.descricoes);
      if (alvo.descricao) desc[alvo.uid] = alvo.descricao;
      return { ...a, itens: a.itens.concat([alvo.item]), uids: a.uids.concat([alvo.uid]), descricoes: desc, arquivados: a.arquivados.filter((_, k) => k !== j) };
    });
  }

  async function salvarRascunho() {
    // v16-homologacao — modo demonstração: o rascunho já é guardado
    // automaticamente neste aparelho (localStorage, ver o useEffect do draft).
    if (DEMO_MODE) {
      setErro(null);
      setMsg("Rascunho guardado neste aparelho (modo demonstração). Sem servidor, não há onde salvar na nuvem.");
      return;
    }
    setOcupado(true); setErro(null); setMsg(null);
    try {
      await adminSalvarRascunho(usuario.login, pinOk, tipo, draft);
      setMsg("Rascunho salvo no banco.");
      await carregar();
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao salvar o rascunho.");
    }
    setOcupado(false);
  }
  async function publicar() {
    // v16-homologacao — modo demonstração: publicar precisa do servidor
    // (RPC admin_publicar_config). O rascunho continua guardado localmente.
    if (DEMO_MODE) {
      setErro(null);
      setMsg(null);
      setErro("Publicação indisponível no modo demonstração — sem conexão com o servidor. O rascunho fica guardado neste aparelho e pode ser visto na prévia do Admin.");
      return;
    }
    setOcupado(true); setErro(null); setMsg(null);
    try {
      const versao = await adminPublicarConfig(usuario.login, pinOk, tipo, draft, nota.trim() || "Publicação pelo painel");
      try { localStorage.removeItem("admin_rascunho_" + tipo); } catch (e) { console.warn(e); }
      setPublicarAberto(false);
      setNota("");
      setMsg(`${ROTINAS[tipo].label}: versão ${versao} publicada. Os aparelhos recebem na próxima abertura do app.`);
      await carregar();
    } catch (e) {
      setErro(e && e.message ? e.message : "Falha ao publicar.");
    }
    setOcupado(false);
  }
  async function abrirHistorico() {
    if (DEMO_MODE) {
      setErro("Histórico indisponível no modo demonstração — sem conexão com o servidor.");
      return;
    }
    setErro(null);
    try { setHistorico(await adminHistorico(tipo)); }
    catch (e) { setErro(e && e.message ? e.message : "Falha ao carregar o histórico."); }
  }
  function descartar() {
    try { localStorage.removeItem("admin_rascunho_" + tipo); } catch (e) { console.warn(e); }
    setDraft(base);
    setAreaSel(null);
    setMsg("Alterações descartadas.");
  }

  // ── tela de desbloqueio ──
  if (!pinOk) {
    return (
      <div className="pb-24">
        <p className="mb-4 text-[13px] leading-relaxed" style={{ color: p.textoSecundario }}>
          Área restrita. Confirme seu PIN de administrador para editar as rotinas.
        </p>
        <div className="rounded-2xl p-4" style={cartao}>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinDigitado}
            onChange={(e) => setPinDigitado(e.target.value.replace(/\D/g, ""))}
            placeholder="PIN de 4 dígitos"
            className="mb-3 w-full rounded-xl px-3 py-2.5 text-[15px] tracking-widest outline-none"
            style={campo}
          />
          {erro && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>}
          <button onClick={desbloquear} disabled={verificando} className="w-full rounded-xl py-3 text-[14px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: verificando ? 0.7 : 1 }}>
            {verificando ? "Verificando…" : "Desbloquear"}
          </button>
        </div>
      </div>
    );
  }

  const areaAtual = areaSel !== null && draft ? draft.areas.find((a) => a.id === areaSel) : null;

  return (
    <div className="pb-32">
      {/* v16-homologacao — aviso do modo demonstração */}
      {DEMO_MODE && (
        <div className="mb-3 rounded-xl px-3 py-2" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}>
          <p className="text-[12px] font-medium" style={{ color: tema.accent }}>
            Modo demonstração — sem login e sem servidor. Os campos criados aqui ficam guardados só neste aparelho (rascunho local); a publicação no servidor não está disponível.
          </p>
        </div>
      )}
      {/* seletor de rotina */}
      <div className="mb-3 flex gap-2">
        {["mecanica", "eletrica", "startup"].map((t) => (
          <button
            key={t}
            onClick={() => setTipo(t)}
            className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold"
            style={tipo === t ? { background: tema.accent, color: TOKENS.colors.surface } : campo}
          >
            {ROTINAS[t].label}
          </button>
        ))}
      </div>

      <div className="mb-3 flex items-center justify-between gap-2 text-[11px]" style={{ color: p.textoSecundario }}>
        <span>
          {linhaTipo ? `Publicada: v${linhaTipo.versao} por ${linhaTipo.publicado_por || "—"}` : "Ainda não publicada no banco"}
        </span>
        {sujo && <span className="rounded px-1.5 py-0.5 font-bold" style={{ background: "rgba(234,138,30,0.15)", color: "#EA8A1E" }}>alterações não publicadas</span>}
      </div>

      {erro && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.danger }}>{erro}</p>}
      {msg && <p className="mb-3 text-[13px]" style={{ color: TOKENS.colors.success }}>{msg}</p>}
      {carregando && <p className="mb-3 text-[13px]" style={{ color: p.textoSecundario }}>Consultando o banco…</p>}

      {draft && !areaAtual && (
        <>
          <div className="mb-3 flex gap-2">
            <button onClick={() => { setPreviaArea(null); setPreviaAberta(true); }} className="flex-1 rounded-xl py-2.5 text-[12px] font-semibold" style={campo}>Prévia para o técnico</button>
            <button onClick={abrirHistorico} className="flex-1 rounded-xl py-2.5 text-[12px] font-semibold" style={campo}>Histórico de versões</button>
          </div>

          <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            Áreas ({draft.areas.length}) · {contarChecks(draft)} checks
          </div>
          {draft.areas.length === 0 && (
            <p className="mb-3 text-[13px]" style={{ color: p.textoSecundario }}>Nenhuma área ainda. Crie a primeira abaixo.</p>
          )}
          <div className="mb-4 flex flex-col gap-2">
            {draft.areas.map((a, i) => {
              const Ico = REGISTRO_ICONES[a.icon] || ClipboardList;
              return (
                <div key={a.id} className="flex items-center gap-2 rounded-2xl p-3" style={cartao}>
                  <button onClick={() => setAreaSel(a.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}>
                      <Ico size={18} color={tema.accent} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{a.nome}</span>
                      <span className="block text-[11px]" style={{ color: p.textoSecundario }}>{a.itens.length} checks</span>
                    </span>
                  </button>
                  <button onClick={() => setDraft((d) => ({ ...d, areas: mover(d.areas, i, -1) }))} disabled={i === 0} className="rounded-lg p-2" style={{ ...campo, opacity: i === 0 ? 0.35 : 1 }} aria-label="Subir"><ChevronLeft size={16} style={{ transform: "rotate(90deg)" }} /></button>
                  <button onClick={() => setDraft((d) => ({ ...d, areas: mover(d.areas, i, 1) }))} disabled={i === draft.areas.length - 1} className="rounded-lg p-2" style={{ ...campo, opacity: i === draft.areas.length - 1 ? 0.35 : 1 }} aria-label="Descer"><ChevronRight size={16} style={{ transform: "rotate(90deg)" }} /></button>
                </div>
              );
            })}
          </div>

          <div className="mb-5 flex gap-2">
            <input value={novaAreaNome} onChange={(e) => setNovaAreaNome(e.target.value)} placeholder="Nome da nova área" className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-[14px] outline-none" style={campo} />
            <button onClick={addArea} className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface }}>
              <PlusCircleIcon size={16} /> Criar
            </button>
          </div>

          {draft.areasArquivadas.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>Áreas arquivadas</div>
              {draft.areasArquivadas.map((a) => (
                <div key={a.id} className="mb-2 flex items-center justify-between rounded-xl px-3 py-2.5" style={campo}>
                  <span className="min-w-0 truncate text-[13px]">{a.nome}</span>
                  <button onClick={() => restaurarArea(a.id)} className="text-[12px] font-semibold" style={{ color: tema.accent }}>Restaurar</button>
                </div>
              ))}
            </div>
          )}

          {historico && (
            <div className="mb-4 rounded-2xl p-3" style={cartao}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold">Versões publicadas</span>
                <button onClick={() => setHistorico(null)} style={{ color: p.textoSecundario }}><X size={16} /></button>
              </div>
              {historico.length === 0 && <p className="text-[12px]" style={{ color: p.textoSecundario }}>Nenhuma versão ainda.</p>}
              {historico.map((h) => (
                <div key={h.id} className="mb-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2" style={campo}>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold">v{h.versao} · {isoParaBR(h.publicado_em)}</div>
                    <div className="truncate text-[11px]" style={{ color: p.textoSecundario }}>{h.publicado_por || "—"}{h.nota ? ` · ${h.nota}` : ""}</div>
                  </div>
                  <button
                    onClick={() => { setDraft(normalizarConteudo(h.conteudo)); setHistorico(null); setAreaSel(null); setMsg(`Versão ${h.versao} carregada no rascunho. Revise e publique para aplicar.`); }}
                    className="shrink-0 text-[12px] font-semibold"
                    style={{ color: tema.accent }}
                  >
                    Restaurar
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {draft && areaAtual && (
        <>
          <button onClick={() => setAreaSel(null)} className="mb-3 flex items-center gap-1 text-[13px] font-semibold" style={{ color: tema.accent }}>
            <ChevronLeft size={16} /> Voltar às áreas
          </button>
          <div className="mb-3 rounded-2xl p-4" style={cartao}>
            <div className="mb-1 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Nome da área</div>
            <input value={areaAtual.nome} onChange={(e) => editarArea(areaAtual.id, (a) => ({ ...a, nome: e.target.value }))} className="mb-3 w-full rounded-xl px-3 py-2.5 text-[15px] font-semibold outline-none" style={campo} />
            <div className="mb-1 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Ícone</div>
            <div className="grid grid-cols-6 gap-2">
              {Object.keys(REGISTRO_ICONES).map((nome) => {
                const Ico = REGISTRO_ICONES[nome];
                const ativo = areaAtual.icon === nome;
                return (
                  <button key={nome} onClick={() => editarArea(areaAtual.id, (a) => ({ ...a, icon: nome }))} className="flex aspect-square items-center justify-center rounded-xl" style={ativo ? { background: tema.accent } : campo} aria-label={nome}>
                    <Ico size={18} color={ativo ? TOKENS.colors.surface : p.texto} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            Checks ({areaAtual.itens.length})
          </div>
          <div className="mb-3 flex flex-col gap-2">
            {areaAtual.itens.map((it, i) => {
              const uid = areaAtual.uids[i];
              const equip = typeof it !== "string";
              const aberta = !!descAbertas[uid];
              return (
                <div key={uid} className="rounded-2xl p-3" style={cartao}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums" style={{ background: tema.accentSoft, color: tema.accent }}>{String(i + 1).padStart(2, "0")}</span>
                    {equip ? (
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: p.superficieAlt, color: p.textoSecundario, border: `1px solid ${p.borda}` }}>
                        {rotuloTipoItem(it)}
                      </span>
                    ) : (
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: p.superficieAlt, color: p.textoSecundario, border: `1px solid ${p.borda}` }}>
                        checkbox
                      </span>
                    )}
                    {/* v16 — trocar o tipo do campo (checkbox / numérico / seleção).
                        Equipamentos com vários campos e o campo de carrinhos não
                        mudam de tipo por aqui. */}
                    {tipoDoItem(it) !== "equipamento" && tipoDoItem(it) !== "carrinhos" && (
                      <select
                        value={tipoDoItem(it)}
                        onChange={(e) => trocarTipoCheck(areaAtual.id, i, e.target.value)}
                        aria-label={`Tipo do check ${i + 1}`}
                        className="min-h-[32px] shrink-0 rounded-lg px-2 text-[11px] font-semibold outline-none"
                        style={{ background: p.superficieAlt, border: `1px solid ${p.borda}`, color: tema.accent }}
                      >
                        <option value="checkbox">Checkbox</option>
                        <option value="number">Numérico</option>
                        <option value="select">Seleção</option>
                      </select>
                    )}
                    <span className="flex-1" />
                    <button onClick={() => editarArea(areaAtual.id, (a) => ({ ...a, itens: mover(a.itens, i, -1), uids: mover(a.uids, i, -1) }))} disabled={i === 0} className="rounded-lg p-1.5" style={{ ...campo, opacity: i === 0 ? 0.35 : 1 }} aria-label="Subir"><ChevronLeft size={14} style={{ transform: "rotate(90deg)" }} /></button>
                    <button onClick={() => editarArea(areaAtual.id, (a) => ({ ...a, itens: mover(a.itens, i, 1), uids: mover(a.uids, i, 1) }))} disabled={i === areaAtual.itens.length - 1} className="rounded-lg p-1.5" style={{ ...campo, opacity: i === areaAtual.itens.length - 1 ? 0.35 : 1 }} aria-label="Descer"><ChevronRight size={14} style={{ transform: "rotate(90deg)" }} /></button>
                    <button onClick={() => arquivarCheck(areaAtual.id, i)} className="rounded-lg p-1.5" style={{ background: "rgba(220,38,38,0.1)", color: TOKENS.colors.danger }} aria-label="Arquivar check"><Trash2 size={14} /></button>
                  </div>
                  <textarea
                    value={rotuloItem(it)}
                    onChange={(e) => editarArea(areaAtual.id, (a) => ({ ...a, itens: a.itens.map((x, k) => (k === i ? trocarRotulo(x, e.target.value) : x)) }))}
                    rows={2}
                    className="w-full rounded-xl px-3 py-2 text-[14px] outline-none"
                    style={campo}
                  />
                  {/* v16 — edição do tipo: unidade/referência (numérico) ou opções (seleção) */}
                  {typeof it !== "string" && it.tipo === "number" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <label className="flex items-center gap-1.5 text-[12px]" style={{ color: p.textoSecundario }}>
                        Unidade
                        <select
                          value={UNIDADES_CAMPO.includes(it.unidade) ? it.unidade : "__custom__"}
                          onChange={(e) => editarCampoNumerico(areaAtual.id, i, { unidade: e.target.value === "__custom__" ? (it.unidade || "") : e.target.value })}
                          className="min-h-[36px] rounded-lg px-2 text-[13px] outline-none"
                          style={campo}
                        >
                          {UNIDADES_CAMPO.map((u) => (<option key={u} value={u}>{u}</option>))}
                          <option value="__custom__">Outra…</option>
                        </select>
                      </label>
                      {!UNIDADES_CAMPO.includes(it.unidade) && (
                        <input
                          value={it.unidade || ""}
                          onChange={(e) => editarCampoNumerico(areaAtual.id, i, { unidade: e.target.value })}
                          placeholder="Unidade personalizada"
                          className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none"
                          style={campo}
                        />
                      )}
                      <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px]" style={{ color: p.textoSecundario }}>
                        Referência
                        <input
                          value={it.recomendado || ""}
                          onChange={(e) => editarCampoNumerico(areaAtual.id, i, { recomendado: e.target.value || undefined })}
                          placeholder="ex.: < 40°C (opcional)"
                          className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none"
                          style={campo}
                        />
                      </label>
                    </div>
                  )}
                  {typeof it !== "string" && it.tipo === "select" && (
                    <div className="mt-2">
                      <div className="mb-1.5 text-[12px]" style={{ color: p.textoSecundario }}>Opções da lista</div>
                      <div className="flex flex-col gap-1.5">
                        {(it.opcoes || []).map((op, oi) => (
                          <div key={oi} className="flex items-center gap-2">
                            <input
                              value={op}
                              onChange={(e) => editarOpcoesSelect(areaAtual.id, i, (it.opcoes || []).map((x, k) => (k === oi ? e.target.value : x)))}
                              className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none"
                              style={campo}
                            />
                            <button
                              onClick={() => editarOpcoesSelect(areaAtual.id, i, (it.opcoes || []).filter((_, k) => k !== oi))}
                              disabled={(it.opcoes || []).length <= 1}
                              className="shrink-0 rounded-lg p-2"
                              style={{ background: "rgba(220,38,38,0.1)", color: TOKENS.colors.danger, opacity: (it.opcoes || []).length <= 1 ? 0.35 : 1 }}
                              aria-label={`Remover opção ${op}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                        <button
                          onClick={() => editarOpcoesSelect(areaAtual.id, i, [...(it.opcoes || []), "Nova opção"])}
                          className="w-fit rounded-lg px-3 py-2 text-[12px] font-semibold"
                          style={{ background: p.superficieAlt, color: tema.accent, border: `1px solid ${p.borda}` }}
                        >
                          + Adicionar opção
                        </button>
                      </div>
                    </div>
                  )}
                  <button onClick={() => setDescAbertas((d) => ({ ...d, [uid]: !d[uid] }))} className="mt-2 text-[12px] font-semibold" style={{ color: tema.accent }}>
                    {aberta ? "Ocultar descrição" : (areaAtual.descricoes[uid] ? "Editar descrição / instruções" : "Adicionar descrição / instruções")}
                  </button>
                  {aberta && (
                    <textarea
                      value={areaAtual.descricoes[uid] || ""}
                      onChange={(e) => editarArea(areaAtual.id, (a) => ({ ...a, descricoes: { ...a.descricoes, [uid]: e.target.value } }))}
                      placeholder="O que deve ser feito para concluir este check (aparecerá no botão de informação)"
                      rows={4}
                      className="mt-2 w-full rounded-xl px-3 py-2 text-[14px] outline-none"
                      style={campo}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* v16 — novo check com escolha do tipo de preenchimento */}
          <div className="mb-5 rounded-2xl p-4" style={cartao}>
            <div className="mb-2 text-[12px] font-semibold" style={{ color: p.textoSecundario }}>Novo campo de inspeção</div>
            <input value={novoCheck} onChange={(e) => setNovoCheck(e.target.value)} placeholder="Ex.: Temperatura do óleo do redutor" className="mb-2 w-full rounded-xl px-3 py-2.5 text-[14px] outline-none" style={campo} />
            <div className="mb-2 flex gap-2" role="group" aria-label="Tipo de preenchimento do novo campo">
              {Object.entries(TIPOS_CAMPO).map(([id, def]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNovoTipo(id)}
                  aria-pressed={novoTipo === id}
                  className="btn-touch flex-1 rounded-xl px-2 py-2 text-[12px] font-semibold"
                  style={novoTipo === id ? { background: tema.accent, color: TOKENS.colors.surface } : campo}
                  title={def.descricao}
                >
                  {def.rotulo}
                </button>
              ))}
            </div>
            <p className="mb-2 text-[11.5px]" style={{ color: p.textoTerciario }}>
              {TIPOS_CAMPO[novoTipo].descricao}
              {novoTipo === "checkbox" && " — o técnico marca Sim/Não (OK), como os checks atuais."}
            </p>
            {novoTipo === "number" && (
              <div className="mb-2 flex flex-wrap gap-2">
                <label className="flex items-center gap-1.5 text-[12px]" style={{ color: p.textoSecundario }}>
                  Unidade
                  <select value={novaUnidade} onChange={(e) => setNovaUnidade(e.target.value)} className="min-h-[40px] rounded-lg px-2 text-[13px] outline-none" style={campo}>
                    {UNIDADES_CAMPO.map((u) => (<option key={u} value={u}>{u}</option>))}
                    <option value="__custom__">Outra…</option>
                  </select>
                </label>
                {novaUnidade === "__custom__" && (
                  <input value={novaUnidadeCustom} onChange={(e) => setNovaUnidadeCustom(e.target.value)} placeholder="Unidade personalizada" className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none" style={campo} />
                )}
                <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px]" style={{ color: p.textoSecundario }}>
                  Referência
                  <input value={novoRecomendado} onChange={(e) => setNovoRecomendado(e.target.value)} placeholder="ex.: < 40°C (opcional)" className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none" style={campo} />
                </label>
              </div>
            )}
            {novoTipo === "select" && (
              <div className="mb-2">
                <div className="mb-1.5 text-[12px]" style={{ color: p.textoSecundario }}>Opções da lista (toque para editar)</div>
                <div className="flex flex-col gap-1.5">
                  {novasOpcoes.map((op, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <input
                        value={op}
                        onChange={(e) => setNovasOpcoes(novasOpcoes.map((x, k) => (k === oi ? e.target.value : x)))}
                        className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none"
                        style={campo}
                      />
                      <button
                        onClick={() => setNovasOpcoes(novasOpcoes.filter((_, k) => k !== oi))}
                        disabled={novasOpcoes.length <= 1}
                        className="shrink-0 rounded-lg p-2"
                        style={{ background: "rgba(220,38,38,0.1)", color: TOKENS.colors.danger, opacity: novasOpcoes.length <= 1 ? 0.35 : 1 }}
                        aria-label={`Remover opção ${op}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <input
                      value={novaOpcao}
                      onChange={(e) => setNovaOpcao(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && novaOpcao.trim()) { setNovasOpcoes([...novasOpcoes, novaOpcao.trim()]); setNovaOpcao(""); } }}
                      placeholder="Nova opção…"
                      className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-[13px] outline-none"
                      style={campo}
                    />
                    <button
                      onClick={() => { if (novaOpcao.trim()) { setNovasOpcoes([...novasOpcoes, novaOpcao.trim()]); setNovaOpcao(""); } }}
                      className="shrink-0 rounded-lg px-3 py-2 text-[12px] font-semibold"
                      style={{ background: p.superficieAlt, color: tema.accent, border: `1px solid ${p.borda}` }}
                    >
                      Adicionar
                    </button>
                  </div>
                </div>
              </div>
            )}
            <button onClick={() => addCheck(areaAtual.id)} className="btn-touch flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-[13px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface }}>
              <PlusCircleIcon size={16} /> Adicionar campo ({TIPOS_CAMPO[novoTipo].rotulo.toLowerCase()})
            </button>
          </div>

          {areaAtual.arquivados.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: p.textoTerciario }}>Checks arquivados</div>
              {areaAtual.arquivados.map((x, j) => (
                <div key={x.uid} className="mb-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2.5" style={campo}>
                  <span className="min-w-0 truncate text-[13px]">{rotuloItem(x.item)}</span>
                  <button onClick={() => restaurarCheck(areaAtual.id, j)} className="shrink-0 text-[12px] font-semibold" style={{ color: tema.accent }}>Restaurar</button>
                </div>
              ))}
            </div>
          )}

          <button onClick={() => arquivarArea(areaAtual.id)} className="w-full rounded-xl py-2.5 text-[13px] font-medium" style={{ color: TOKENS.colors.danger, border: "1px solid rgba(220,38,38,0.35)" }}>
            Arquivar esta área
          </button>
        </>
      )}

      {/* barra de ações */}
      {sujo && (
        <div className="fixed bottom-4 left-0 right-0 z-[60] flex justify-center px-5">
          <div className="flex w-full max-w-md gap-2 rounded-2xl p-2 shadow-2xl" style={{ background: p.superficie, border: `1px solid ${p.borda}` }}>
            <button onClick={descartar} disabled={ocupado} className="rounded-xl px-3 py-3 text-[12px] font-semibold" style={campo}>Descartar</button>
            <button onClick={salvarRascunho} disabled={ocupado} className="flex-1 rounded-xl py-3 text-[12px] font-semibold" style={campo}>{ocupado ? "Aguarde…" : "Salvar rascunho"}</button>
            <button onClick={() => setPublicarAberto(true)} disabled={ocupado} className="flex-1 rounded-xl py-3 text-[13px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface }}>Publicar…</button>
          </div>
        </div>
      )}

      {/* confirmação de publicação */}
      {publicarAberto && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <h3 className="mb-2 text-[16px] font-semibold">Publicar {ROTINAS[tipo].label}?</h3>
            <p className="mb-3 text-[13px]" style={{ color: p.textoSecundario }}>
              Áreas: {base.areas.length} → {draft.areas.length} · Checks: {contarChecks(base)} → {contarChecks(draft)}. Todos os aparelhos passam a usar esta versão na próxima abertura do app. Você pode voltar a uma versão anterior pelo histórico.
            </p>
            <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota da versão (opcional)" className="mb-3 w-full rounded-xl px-3 py-2.5 text-[14px] outline-none" style={campo} />
            <div className="flex gap-2">
              <button onClick={publicar} disabled={ocupado} className="flex-1 rounded-2xl py-3 text-[14px] font-semibold" style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Publicando…" : "Confirmar e publicar"}</button>
              <button onClick={() => setPublicarAberto(false)} disabled={ocupado} className="rounded-2xl px-4 py-3 text-[14px] font-medium" style={campo}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* prévia para o técnico */}
      {previaAberta && draft && (
        <div className="fixed inset-0 z-[80] flex flex-col" style={{ background: p.fundoGradiente, color: p.texto }}>
          <div className="flex shrink-0 items-center justify-between px-4 py-3" style={{ background: p.superficie, borderBottom: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}>
            <span className="text-[14px] font-semibold">Prévia · {ROTINAS[tipo].label}</span>
            <button onClick={() => setPreviaAberta(false)} style={{ color: p.textoSecundario }}><X size={20} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {previaArea === null ? (
              <div className="grid grid-cols-2 gap-3">
                {draft.areas.map((a) => {
                  const Ico = REGISTRO_ICONES[a.icon] || ClipboardList;
                  return (
                    <button key={a.id} onClick={() => setPreviaArea(a.id)} className="rounded-2xl p-4 text-left" style={cartao}>
                      <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}><Ico size={18} color={tema.accent} /></span>
                      <span className="block text-[13px] font-semibold leading-tight">{a.nome}</span>
                      <span className="mt-1 block text-[11px]" style={{ color: p.textoSecundario }}>0/{a.itens.length}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              (() => {
                const a = draft.areas.find((x) => x.id === previaArea);
                if (!a) return null;
                return (
                  <div>
                    <button onClick={() => setPreviaArea(null)} className="mb-3 flex items-center gap-1 text-[13px] font-semibold" style={{ color: tema.accent }}><ChevronLeft size={16} /> Áreas</button>
                    <h3 className="mb-3 text-[16px] font-bold">{a.nome}</h3>
                    {a.itens.map((it, i) => (
                      <div key={a.uids[i]} className="mb-2 flex items-start gap-3 rounded-2xl p-3" style={cartao}>
                        <span className="mt-0.5 h-5 w-5 shrink-0 rounded-md" style={{ border: `2px solid ${p.bordaForte}` }} />
                        <span className="text-[13px] leading-snug">{rotuloItem(it)}{typeof it !== "string" ? ` (${rotuloTipoItem(it)})` : ""}</span>
                      </div>
                    ))}
                    {a.itens.length === 0 && <p className="text-[13px]" style={{ color: p.textoSecundario }}>Esta área ainda não tem checks.</p>}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLateral({ aberto, onFechar, paginaAtual, onNavegar, usuario, tema, p, onSair }) {
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);

  const itens = [
    { id: "hoje", icon: CheckCircle2, label: "Hoje" },
    { id: "anomalias", icon: AlertTriangle, label: "Anomalias" },
    { id: "checklist", icon: ClipboardList, label: "Checklist" },
    { id: "perfil",    icon: Settings2,     label: "Meu perfil" },
    { id: "atividades", icon: FileText,     label: "Registro de atividades" },
    { id: "preventivas", icon: FileText,    label: "Preventivas" },
    { id: "dashboard", icon: ScanLine,      label: "Dashboard" },
  ].concat(usuario && usuario.role === "admin" ? [{ id: "admin", icon: Cog, label: "Administração" }] : []);

  return (
    <>
      {/* Overlay */}
      {aberto && (
        <div
          className="fixed inset-0 z-40"
          style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
          onClick={onFechar}
        />
      )}

      {/* Drawer */}
      <div
        className="fixed left-0 top-0 z-50 flex h-full w-72 flex-col"
        style={{
          background: p.superficie,
          borderRight: `1px solid ${p.borda}`,
          backdropFilter: p.vidroForte,
          WebkitBackdropFilter: p.vidroForte,
          transform: aberto ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.28s cubic-bezier(0.4,0,0.2,1)",
          boxShadow: aberto ? (p === PALETA.claro ? "8px 0 40px rgba(23,23,23,0.15)" : "8px 0 40px rgba(0,0,0,0.5)") : "none",
        }}
      >
        {/* Cabeçalho do menu */}
        <div className="flex items-center gap-3 px-5 pb-4 pt-12">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl"
            style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}
          >
            <span className="text-[17px] font-bold" style={{ color: tema.accent }}>
              {usuario ? usuario.nome[0].toUpperCase() : "?"}
            </span>
          </div>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold" style={{ color: p.texto }}>
              {usuario ? `${usuario.nome} ${usuario.sobrenome}` : "Usuário"}
            </p>
            <p className="text-[11px]" style={{ color: p.textoTerciario }}>Manutenção</p>
          </div>
        </div>

        <div className="mx-4 mb-4 h-px" style={{ background: p.borda }} />

        {/* Itens de navegação */}
        <nav role="navigation" aria-label="Menu principal" className="flex flex-1 flex-col gap-1 px-3">
          {itens.map(({ id, icon: Icon, label }) => {
            const ativo = paginaAtual === id;
            return (
              <button
                key={id}
                onClick={() => { onNavegar(id); onFechar(); }}
                className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition-all"
                style={{
                  background: ativo ? tema.accentSoft : "transparent",
                  color: ativo ? tema.accent : p.textoSecundario,
                  fontWeight: ativo ? "600" : "400",
                }}
              >
                <Icon size={18} strokeWidth={ativo ? 2.3 : 2} />
                <span className="text-[14px]">{label}</span>
                {ativo && (
                  <span
                    className="ml-auto h-1.5 w-1.5 rounded-full"
                    style={{ background: tema.accent }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="mx-4 mb-4 h-px" style={{ background: p.borda }} />

        {/* Sair — v16-homologacao: escondido no modo demonstração, porque
            sair mostraria o modal de login (que o modo demo dispensa). */}
        {!DEMO_MODE && (
        <div className="px-3 pb-3">
          {!confirmandoSaida ? (
            <button
              onClick={() => setConfirmandoSaida(true)}
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition-all"
              style={{ color: p.alerta }}
            >
              <X size={18} strokeWidth={2} />
              <span className="text-[14px] font-medium">Sair da conta</span>
            </button>
          ) : (
            <div className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}40` }}>
              <p className="text-[12px]" style={{ color: p.textoSecundario }}>
                Tem certeza? Você precisará digitar o PIN novamente para entrar.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmandoSaida(false)}
                  className="flex-1 rounded-xl py-2 text-[12.5px] font-medium"
                  style={{ background: p.superficieAlt, color: p.textoSecundario }}
                >
                  Cancelar
                </button>
                <button
                  onClick={() => { onSair(); setConfirmandoSaida(false); }}
                  className="flex-1 rounded-xl py-2 text-[12.5px] font-semibold"
                  style={{ background: p.alerta, color: TOKENS.colors.surface }}
                >
                  Sair
                </button>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Versão */}
        <p className="px-5 pb-8 text-[11px]" style={{ color: p.textoTerciario }}>
          Rotina de Manutenção v2.0
        </p>
      </div>
    </>
  );
}

// ----------------------------------------------------------------------------
// TELA DE PERFIL
// ----------------------------------------------------------------------------

function TelaPerfil({ usuario, onAtualizarUsuario, tema, p, modoTema, onMudarModoTema }) {
  const [alterandoSenha, setAlterandoSenha] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState("");
  const [msgSenha, setMsgSenha] = useState(null); // { tipo: "ok"|"erro", texto }
  const [mostrarSenhas, setMostrarSenhas] = useState(false);
  const [metricas, setMetricas] = useState(null);

  // Busca métricas pessoais do usuário (incluindo anomalias registradas)
  useEffect(() => {
    if (!usuario || !usuario.id) return;
    async function carregar() {
      try {
        const dados = await supaGetHistorico(30);
        const meus = (dados || []).filter((r) => r.usuario_id === usuario.id);
        const diasSet = new Set(meus.map((r) => r.data));
        const totalCheck = meus.reduce((a, r) => a + (r.checked_items ? r.checked_items.filter(Boolean).length : 0), 0);
        const totalItens = meus.reduce((a, r) => a + (r.checked_items ? r.checked_items.length : 0), 0);

        let anomalias7 = 0, anomalias30 = 0;
        try {
          const minhasAnomalias = await supaGetAnomaliasUsuario(usuario.id, 30);
          const seteDiasAtras = new Date();
          seteDiasAtras.setDate(seteDiasAtras.getDate() - 7);
          const seteDiasISO = `${seteDiasAtras.getFullYear()}-${String(seteDiasAtras.getMonth()+1).padStart(2,"0")}-${String(seteDiasAtras.getDate()).padStart(2,"0")}`;
          anomalias30 = (minhasAnomalias || []).length;
          anomalias7 = (minhasAnomalias || []).filter((a) => a.data >= seteDiasISO).length;
        } catch (_) {}

        setMetricas({
          diasAtivos: diasSet.size,
          totalCheck,
          totalItens,
          percentual: totalItens ? Math.round((totalCheck / totalItens) * 100) : 0,
          anomalias7,
          anomalias30,
        });
      } catch (_) {}
    }
    carregar();
  }, [usuario]);

  async function handleAlterarSenha() {
    setMsgSenha(null);

    // v16-homologacao — modo demonstração: não há PIN real para alterar
    // (o usuário demo não existe no servidor).
    if (DEMO_MODE) {
      setMsgSenha({ tipo: "erro", texto: "No modo demonstração não há PIN para alterar." });
      return;
    }

    if (novaSenha.length !== 4 || !/^\d{4}$/.test(novaSenha)) {
      setMsgSenha({ tipo: "erro", texto: "Nova senha deve ter 4 dígitos." }); return;
    }
    if (novaSenha !== confirmarNovaSenha) {
      setMsgSenha({ tipo: "erro", texto: "As senhas não coincidem." }); return;
    }

    // Valida a senha atual contra o Supabase (fonte da verdade), com fallback local
    let senhaValida = false;
    try {
      const usuarioDb = await supaGetUsuario(usuario.nome, usuario.sobrenome);
      if (usuarioDb) {
        senhaValida = senhaAtual === usuarioDb.senha;
      } else {
        const salvo = JSON.parse(localStorage.getItem("usuario_rotina") || "null");
        senhaValida = !!salvo && senhaAtual === salvo.senha;
      }
    } catch (_) {
      const salvo = JSON.parse(localStorage.getItem("usuario_rotina") || "null");
      senhaValida = !!salvo && senhaAtual === salvo.senha;
    }

    if (!senhaValida) {
      setMsgSenha({ tipo: "erro", texto: "Senha atual incorreta." }); return;
    }

    try {
      if (usuario.id) await supaAtualizarSenha(usuario.id, novaSenha);
      const salvoAtual = JSON.parse(localStorage.getItem("usuario_rotina") || "null") || { nome: usuario.nome, sobrenome: usuario.sobrenome };
      localStorage.setItem("usuario_rotina", JSON.stringify({ ...salvoAtual, senha: novaSenha }));
      setMsgSenha({ tipo: "ok", texto: "Senha alterada com sucesso!" });
      setSenhaAtual(""); setNovaSenha(""); setConfirmarNovaSenha("");
      setAlterandoSenha(false);
    } catch (_) {
      setMsgSenha({ tipo: "erro", texto: "Erro ao salvar nova senha no servidor. Tente novamente." });
    }
  }

  const inputStyle = {
    background: p.superficieAlt,
    border: `1px solid ${p.bordaForte}`,
    color: p.texto, outline: "none", borderRadius: "12px",
    padding: "10px 14px", fontSize: "14px", width: "100%",
  };

  return (
    <div className="flex flex-col gap-4 pb-8">
      {/* Avatar */}
      <div
        className="flex flex-col items-center gap-3 rounded-3xl p-6"
        style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
      >
        <div className="relative">
          <div
            className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl"
            style={{ background: tema.accentSoft, border: `2px solid ${tema.accentBorder}` }}
          >
            <span className="text-[28px] font-bold" style={{ color: tema.accent }}>
              {(usuario && usuario.nome ? usuario.nome[0].toUpperCase() : "?") || "?"}
            </span>
          </div>
        </div>
        <div className="text-center">
          <h2 className="text-[18px] font-bold" style={{ color: p.texto }}>{usuario ? usuario.nome : ""} {usuario ? usuario.sobrenome : ""}</h2>
          <p className="text-[12px]" style={{ color: p.textoTerciario }}>Equipe de Manutenção</p>
        </div>
      </div>

      {/* Métricas pessoais */}
      {metricas && (
        <div
          className="rounded-3xl p-5"
          style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
        >
          <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            Últimos 30 dias
          </h3>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Dias ativos", valor: metricas.diasAtivos },
              { label: "Itens feitos", valor: metricas.totalCheck },
              { label: "Taxa geral", valor: `${metricas.percentual}%` },
            ].map(({ label, valor }) => (
              <div
                key={label}
                className="flex flex-col items-center gap-1 rounded-2xl py-3"
                style={{ background: p.superficieAlt }}
              >
                <span className="text-[22px] font-bold" style={{ color: tema.accent }}>{valor}</span>
                <span className="text-center text-[10px] leading-tight" style={{ color: p.textoTerciario }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Anomalias identificadas — indicador de atenção durante inspeções, não um ranking */}
      {metricas && (
        <div
          className="rounded-3xl p-5"
          style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
        >
          <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            Anomalias identificadas
          </h3>
          <p className="mb-4 text-[11.5px]" style={{ color: p.textoTerciario }}>
            Observações confirmadas como anomalia durante suas inspeções
          </p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Últimos 7 dias", valor: metricas.anomalias7 },
              { label: "Últimos 30 dias", valor: metricas.anomalias30 },
            ].map(({ label, valor }) => (
              <div
                key={label}
                className="flex flex-col items-center gap-1 rounded-2xl py-3"
                style={{ background: p.alertaSoft }}
              >
                <span className="text-[22px] font-bold" style={{ color: p.alerta }}>{valor}</span>
                <span className="text-center text-[10px] leading-tight" style={{ color: p.textoTerciario }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alterar senha */}
      <div
        className="rounded-3xl p-5"
        style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
            Segurança
          </h3>
          <button
            onClick={() => setAlterandoSenha(!alterandoSenha)}
            className="rounded-xl px-3 py-1.5 text-[12px] font-medium"
            style={{ background: tema.accentSoft, color: tema.accent }}
          >
            {alterandoSenha ? "Cancelar" : "Alterar PIN"}
          </button>
        </div>

        {alterandoSenha && (
          <div className="flex flex-col gap-3">
            {[
              { label: "PIN atual", val: senhaAtual, set: setSenhaAtual },
              { label: "Novo PIN (4 dígitos)", val: novaSenha, set: setNovaSenha },
              { label: "Confirmar novo PIN", val: confirmarNovaSenha, set: setConfirmarNovaSenha },
            ].map(({ label, val, set }) => (
              <div key={label}>
                <label className="mb-1 block text-[11px]" style={{ color: p.textoTerciario }}>{label}</label>
                <div className="relative">
                  <input
                    type={mostrarSenhas ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={4}
                    value={val}
                    onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    style={{ ...inputStyle, paddingRight: "40px" }}
                    placeholder="••••"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenhas(!mostrarSenhas)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium"
                    style={{ color: p.textoTerciario }}
                  >
                    {mostrarSenhas ? "Ocultar" : "Ver"}
                  </button>
                </div>
              </div>
            ))}

            {msgSenha && (
              <p className="text-[12px]" style={{ color: msgSenha.tipo === "ok" ? p.sucesso : p.alerta }}>
                {msgSenha.texto}
              </p>
            )}

            <button
              onClick={handleAlterarSenha}
              className="w-full rounded-2xl py-3 text-[14px] font-semibold"
              style={{ background: tema.gradient, color: TOKENS.colors.surface }}
            >
              Salvar novo PIN
            </button>
          </div>
        )}

        {!alterandoSenha && (
          <p className="text-[13px]" style={{ color: p.textoSecundario }}>
            PIN de 4 dígitos configurado ✓
          </p>
        )}
      </div>

      {/* Aparência */}
      <div
        className="rounded-3xl p-5"
        style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
      >
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Aparência
        </h3>
        <div className="flex rounded-2xl p-1" style={{ background: p.superficieAlt }}>
          {[
            { valor: "claro", label: "Claro" },
            { valor: "escuro", label: "Escuro" },
          ].map(({ valor, label }) => (
            <button
              key={valor}
              onClick={() => onMudarModoTema(valor)}
              className="flex-1 rounded-xl py-2.5 text-[13px] font-medium transition-all"
              style={{
                background: modoTema === valor ? tema.gradient : "transparent",
                color: modoTema === valor ? TOKENS.colors.surface : p.textoTerciario,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODAL: EDITAR USUÁRIO (uso administrativo)
// ----------------------------------------------------------------------------

function ModalEditarUsuario({ usuarioAlvo, onClose, onSalvo, tema, p }) {
  const [nome, setNome] = useState(usuarioAlvo.nome);
  const [sobrenome, setSobrenome] = useState(usuarioAlvo.sobrenome);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  async function handleSalvar() {
    if (!nome.trim() || !sobrenome.trim()) { setErro("Nome e sobrenome não podem ficar vazios."); return; }
    setSalvando(true);
    setErro(null);
    try {
      await supaAtualizarDadosUsuario(usuarioAlvo.id, nome.trim(), sobrenome.trim());
      onSalvo({ ...usuarioAlvo, nome: nome.trim(), sobrenome: sobrenome.trim() });
    } catch (err) {
      setErro(`Erro ao salvar: ${err && err.message ? err.message : "tente novamente"}`);
      setSalvando(false);
    }
  }

  const inputStyle = {
    background: p.superficieAlt, border: `1px solid ${p.bordaForte}`,
    color: p.texto, outline: "none", borderRadius: "12px", padding: "10px 14px",
    fontSize: "14px", width: "100%",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5"
      style={{ background: p.overlay, backdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl p-6"
        style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 16px 48px rgba(23,23,23,0.2)" : "none", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-bold" style={{ color: p.texto }}>Editar usuário</h2>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: p.superficieAlt }}>
            <X size={15} color={p.textoSecundario} />
          </button>
        </div>

        {/* Iniciais do usuário */}
        <div className="mb-5 flex flex-col items-center gap-2">
          <div className="relative">
            <div
              className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl"
              style={{ background: tema.accentSoft, border: `2px solid ${tema.accentBorder}` }}
            >
              <span className="text-[28px] font-bold" style={{ color: tema.accent }}>{nome[0] ? nome[0].toUpperCase() : "?"}</span>
            </div>
          </div>
        </div>

        {/* Campos */}
        <div className="mb-4 flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-[11px]" style={{ color: p.textoTerciario }}>Nome</label>
            <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label className="mb-1 block text-[11px]" style={{ color: p.textoTerciario }}>Sobrenome</label>
            <input type="text" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} style={inputStyle} />
          </div>
        </div>

        {erro && (
          <p className="mb-3 text-[12px]" style={{ color: p.alerta }}>{erro}</p>
        )}

        <button
          onClick={handleSalvar}
          disabled={salvando}
          className="w-full rounded-2xl py-3 text-[14px] font-semibold"
          style={{ background: tema.gradient, color: TOKENS.colors.surface, opacity: salvando ? 0.6 : 1 }}
        >
          {salvando ? "Salvando..." : "Salvar alterações"}
        </button>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// TELA DASHBOARD
// ----------------------------------------------------------------------------

function TelaDashboard({ tema, today, usuario, onEditarUsuario, refreshKey, p }) {
  const ehAdmin = !!(usuario && usuario.role === "admin");
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [periodo, setPeriodo] = useState(7); // 7 ou 30 dias

  useEffect(() => {
    async function carregar() {
      setCarregando(true);
      try {
        const registros = await supaGetHistorico(periodo);
        const usuarios = await supaGetTodosUsuarios();
        const anomalias = await supaGetTodasAnomalias(periodo);
        setDados({ registros: registros || [], usuarios: usuarios || [], anomalias: anomalias || [] });
      } catch (_) {
        setDados({ registros: [], usuarios: [], anomalias: [] });
      }
      setCarregando(false);
    }
    carregar();
  }, [periodo, refreshKey]);

  if (carregando) {
    return (
      <div className="flex flex-col items-center gap-3 py-16">
        <div className="text-[13px]" style={{ color: p.textoTerciario }}>Carregando dados...</div>
      </div>
    );
  }

  const { registros, usuarios, anomalias } = dados;

  // ── Métricas gerais ──────────────────────────────────────────────────────
  const totalChecked = registros.reduce((a, r) => a + (r.checked_items ? r.checked_items.filter(Boolean).length : 0), 0);
  const totalItens   = registros.reduce((a, r) => a + (r.checked_items ? r.checked_items.length : 0), 0);
  const taxaGeral    = totalItens ? Math.round((totalChecked / totalItens) * 100) : 0;
  const diasComDados = new Set(registros.map((r) => r.data)).size;

  // ── Progresso por usuário (hoje) ─────────────────────────────────────────
  const hoje = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  const registrosHoje = registros.filter((r) => r.data === hoje);
  const porUsuarioHoje = {};
  registrosHoje.forEach((r) => {
    if (!porUsuarioHoje[r.usuario_nome]) porUsuarioHoje[r.usuario_nome] = { checked: 0, total: 0, rotinas: new Set() };
    porUsuarioHoje[r.usuario_nome].checked += r.checked_items ? r.checked_items.filter(Boolean).length : 0;
    porUsuarioHoje[r.usuario_nome].total   += r.checked_items ? r.checked_items.length : 0;
    porUsuarioHoje[r.usuario_nome].rotinas.add(r.tipo_rotina);
  });

  // ── Progresso diário (últimos N dias) ────────────────────────────────────
  const porDia = {};
  registros.forEach((r) => {
    if (!porDia[r.data]) porDia[r.data] = { checked: 0, total: 0 };
    porDia[r.data].checked += r.checked_items ? r.checked_items.filter(Boolean).length : 0;
    porDia[r.data].total   += r.checked_items ? r.checked_items.length : 0;
  });
  const diasOrdenados = Object.keys(porDia).sort().slice(-periodo);
  const maxBarDia = Math.max(...diasOrdenados.map((d) => porDia[d].total), 1);

  // ── Indicadores de equipamentos ──────────────────────────────────────────
  const valoresEq = {};
  registros.forEach((r) => {
    const v = r.valores || {};
    Object.entries(v).forEach(([k, val]) => {
      if (!valoresEq[k]) valoresEq[k] = [];
      if (val && val.toString().trim()) valoresEq[k].push({ data: r.data, val: parseFloat(val) || val });
    });
  });

  // Queimadores: temperatura média
  const queimadoresTemp = [1,2,3].map((n) => {
    const chave = `queimador${n}_temp`;
    const leituras = (valoresEq[chave] || []).filter((x) => !isNaN(x.val));
    const media = leituras.length ? Math.round(leituras.reduce((a,x) => a + x.val, 0) / leituras.length) : null;
    return { nome: `Q${n}`, media, leituras };
  });

  // Bombas de vácuo: status mais recente
  const bombasStatus = [1,2,3,4,5].map((n) => {
    const chave = `bombavacuo${n}_status`;
    const leituras = valoresEq[chave] || [];
    const ultimo = leituras.length ? leituras[leituras.length - 1].val : null;
    return { nome: `BV${n}`, status: ultimo };
  });

  const corStatus = (s) => s === "Operando" ? p.sucesso : s === "Manutenção" ? p.alerta : p.textoTerciario;
  const labelRotina = (r) => r === "mecanica" ? "Mecânica" : r === "eletrica" ? "Elétrica" : "Start up";
  const corRotina   = (r) => r === "mecanica" ? TEMAS.mecanica.accent : r === "eletrica" ? TEMAS.eletrica.accent : TEMAS.startup.accent;

  // ── Anomalias agregadas ──────────────────────────────────────────────────
  const anomaliasPorArea = {};
  (anomalias || []).forEach((a) => {
    const chave = a.area_nome;
    anomaliasPorArea[chave] = (anomaliasPorArea[chave] || 0) + 1;
  });
  const rankingAreas = Object.entries(anomaliasPorArea)
    .map(([area, count]) => ({ area, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const anomaliasRecentes = (anomalias || []).slice(0, 10);

  // ── Ranking de usuários (por itens concluídos no período selecionado) ────
  const porUsuarioPeriodo = {};
  registros.forEach((r) => {
    const chave = r.usuario_nome;
    if (!porUsuarioPeriodo[chave]) {
      porUsuarioPeriodo[chave] = { checked: 0, total: 0, dias: new Set(), usuario_id: r.usuario_id };
    }
    porUsuarioPeriodo[chave].checked += r.checked_items ? r.checked_items.filter(Boolean).length : 0;
    porUsuarioPeriodo[chave].total   += r.checked_items ? r.checked_items.length : 0;
    porUsuarioPeriodo[chave].dias.add(r.data);
  });

  const ranking = Object.entries(porUsuarioPeriodo)
    .map(([nome, d]) => ({
      nome,
      checked: d.checked,
      total: d.total,
      dias: d.dias.size,
      pct: d.total ? Math.round((d.checked / d.total) * 100) : 0,
      usuario_id: d.usuario_id,
    }))
    .sort((a, b) => b.checked - a.checked || b.dias - a.dias);

  const medalha = (pos) => pos === 0 ? "🥇" : pos === 1 ? "🥈" : pos === 2 ? "🥉" : null;

  const cardStyle = { background: p.superficie, border: `1px solid ${p.borda}`, borderRadius: "24px", padding: "20px", boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro };

  return (
    <div className="flex flex-col gap-4 pb-8">

      {/* Seletor de período */}
      <div className="flex rounded-2xl p-1" style={{ background: p.superficie, border: `1px solid ${p.borda}` }}>
        {[7, 30].map((periodoOpcao) => (
          <button
            key={periodoOpcao}
            onClick={() => setPeriodo(periodoOpcao)}
            className="flex-1 rounded-xl py-2 text-[13px] font-medium transition-all"
            style={{
              background: periodo === periodoOpcao ? tema.gradient : "transparent",
              color: periodo === periodoOpcao ? TOKENS.colors.surface : p.textoTerciario,
            }}
          >
            {periodoOpcao === 7 ? "Últimos 7 dias" : "Últimos 30 dias"}
          </button>
        ))}
      </div>

      {/* KPIs gerais */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Taxa geral", valor: `${taxaGeral}%`, cor: tema.accent },
          { label: "Dias com dados", valor: diasComDados, cor: p.sucesso },
          { label: "Usuários", valor: usuarios.length, cor: TEMAS.eletrica.accent },
        ].map(({ label, valor, cor }) => (
          <div key={label} style={{ ...cardStyle, padding: "14px", textAlign: "center" }}>
            <p className="text-[22px] font-bold" style={{ color: cor }}>{valor}</p>
            <p className="text-[10px] leading-tight mt-1" style={{ color: p.textoTerciario }}>{label}</p>
          </div>
        ))}
      </div>

      {/* Progresso hoje por usuário */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Hoje — {Object.keys(porUsuarioHoje).length > 0 ? `${Object.keys(porUsuarioHoje).length} usuário(s) ativos` : "nenhum registro ainda"}
        </h3>
        {Object.keys(porUsuarioHoje).length === 0 ? (
          <p className="text-[13px]" style={{ color: p.textoTerciario }}>Nenhum dado registrado hoje ainda.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {Object.entries(porUsuarioHoje).map(([nome, d]) => {
              const pct = d.total ? Math.round((d.checked / d.total) * 100) : 0;
              return (
                <div key={nome}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        className="flex h-7 w-7 items-center justify-center rounded-xl text-[12px] font-bold"
                        style={{ background: tema.accentSoft, color: tema.accent }}
                      >
                        {nome[0]}
                      </div>
                      <span className="text-[13px] font-medium" style={{ color: p.texto }}>{nome}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {[...d.rotinas].map((r) => (
                        <span key={r} className="rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ background: `${corRotina(r)}20`, color: corRotina(r) }}>
                          {labelRotina(r)}
                        </span>
                      ))}
                      <span className="text-[12px] font-semibold" style={{ color: pct === 100 ? p.sucesso : p.textoSecundario }}>{pct}%</span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: p.superficieAlt }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct === 100 ? p.sucesso : tema.accent }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gráfico de barras — progresso diário */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Progresso diário
        </h3>
        {diasOrdenados.length === 0 ? (
          <p className="text-[13px]" style={{ color: p.textoTerciario }}>Sem dados no período.</p>
        ) : (
          <div className="flex items-end gap-1.5" style={{ height: "80px" }}>
            {diasOrdenados.map((dia) => {
              const { checked, total } = porDia[dia];
              const pct = total ? checked / total : 0;
              const alturaMin = 4;
              const altura = alturaMin + pct * (80 - alturaMin);
              const dd = dia.slice(8);
              return (
                <div key={dia} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{ height: `${altura}px`, background: pct > 0.8 ? p.sucesso : pct > 0.5 ? tema.accent : p.superficieAlt }}
                  />
                  <span className="text-[9px]" style={{ color: p.textoTerciario }}>{dd}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Queimadores — temperatura média */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Queimadores — temp. média (°C)
        </h3>
        <div className="flex gap-3">
          {queimadoresTemp.map(({ nome, media }) => (
            <div
              key={nome}
              className="flex flex-1 flex-col items-center gap-1 rounded-2xl py-4"
              style={{ background: p.superficieAlt }}
            >
              <span className="text-[20px] font-bold" style={{ color: media ? p.alerta : p.textoTerciario }}>
                {media !== null ? `${media}°` : "—"}
              </span>
              <span className="text-[11px]" style={{ color: p.textoTerciario }}>{nome}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bombas de vácuo — status atual */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Bombas de vácuo — status
        </h3>
        <div className="flex gap-2 flex-wrap">
          {bombasStatus.map(({ nome, status }) => (
            <div
              key={nome}
              className="flex flex-col items-center gap-1.5 rounded-2xl px-4 py-3"
              style={{ background: p.superficieAlt, minWidth: "56px" }}
            >
              <div className="h-2.5 w-2.5 rounded-full" style={{ background: corStatus(status) }} />
              <span className="text-[11px] font-semibold" style={{ color: p.texto }}>{nome}</span>
              <span className="text-[9px] text-center leading-tight" style={{ color: p.textoTerciario }}>
                {status || "—"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Anomalias — visão agregada de todos os usuários */}
      <div style={cardStyle}>
        <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          ⚠ Anomalias — {periodo === 7 ? "últimos 7 dias" : "últimos 30 dias"}
        </h3>
        <p className="mb-4 text-[11.5px]" style={{ color: p.textoTerciario }}>
          {(anomalias || []).length} ocorrência(s) confirmadas pela equipe
        </p>

        {rankingAreas.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
              Por área
            </p>
            <div className="flex flex-col gap-1.5">
              {rankingAreas.map(({ area, count }) => (
                <div key={area} className="flex items-center gap-2">
                  <span className="w-32 shrink-0 truncate text-[12px]" style={{ color: p.textoSecundario }}>{area}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: p.superficieAlt }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${(count / rankingAreas[0].count) * 100}%`, background: p.alerta }}
                    />
                  </div>
                  <span className="w-5 shrink-0 text-right text-[12px] font-semibold" style={{ color: p.alerta }}>{count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {anomaliasRecentes.length > 0 ? (
          <div>
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
              Mais recentes
            </p>
            <div className="flex flex-col gap-2">
              {anomaliasRecentes.map((a) => (
                <div key={a.id} className="rounded-xl p-2.5" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}30` }}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11.5px] font-medium" style={{ color: p.alerta }}>{a.area_nome}</span>
                    <span className="text-[10px]" style={{ color: p.textoTerciario }}>
                      {a.usuario_nome} · {formatarDataCurta(new Date(a.data + "T00:00:00"))}
                    </span>
                  </div>
                  {a.observacao && (
                    <p className="text-[12px] leading-snug" style={{ color: p.textoSecundario }}>{a.observacao}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[13px]" style={{ color: p.textoTerciario }}>Nenhuma anomalia registrada no período.</p>
        )}
      </div>

      {/* Ranking de usuários */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          🏆 Ranking — {periodo === 7 ? "últimos 7 dias" : "últimos 30 dias"}
        </h3>
        {ranking.length === 0 ? (
          <p className="text-[13px]" style={{ color: p.textoTerciario }}>Sem dados no período.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {ranking.map((r, idx) => {
              const med = medalha(idx);
              return (
                <div
                  key={r.nome}
                  className="flex items-center gap-3 rounded-2xl px-3 py-2.5"
                  style={{ background: idx === 0 ? tema.accentSoft : p.superficieAlt, border: idx === 0 ? `1px solid ${tema.accentBorder}` : "1px solid transparent" }}
                >
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center text-[13px] font-bold" style={{ color: p.textoTerciario }}>
                    {med || `${idx + 1}º`}
                  </div>
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl text-[13px] font-bold"
                    style={{ background: tema.accentSoft, color: tema.accent }}
                  >
                    {r.nome[0].toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium" style={{ color: p.texto }}>{r.nome}</p>
                    <p className="text-[11px]" style={{ color: p.textoTerciario }}>{r.dias} dia(s) ativos</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[15px] font-bold" style={{ color: tema.accent }}>{r.checked}</p>
                    <p className="text-[10px]" style={{ color: p.textoTerciario }}>itens ({r.pct}%)</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista de usuários cadastrados */}
      <div style={cardStyle}>
        <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-wider" style={{ color: p.textoTerciario }}>
          Usuários cadastrados ({usuarios.length})
        </h3>
        <div className="flex flex-col gap-2">
          {usuarios.map((u) => {
            const meusReg = registros.filter((r) => r.usuario_id === u.id);
            const diasComRegistro = new Set(meusReg.map((r) => r.data));
            const diasU = diasComRegistro.size;
            const hoje = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
            const ativoHoje = diasComRegistro.has(hoje);

            // Última atividade real (atualizado_em mais recente entre os registros do usuário)
            const ultimaAtividade = meusReg.reduce((max, r) => {
              const t = r.atualizado_em ? new Date(r.atualizado_em).getTime() : 0;
              return t > max ? t : max;
            }, 0);
            const textoUltimaAtividade = ultimaAtividade
              ? new Date(ultimaAtividade).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
              : "sem registros";

            return (
              <div key={u.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: p.superficieAlt }}>
                <div className="relative shrink-0">
                  <div
                    className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl text-[13px] font-bold"
                    style={{ background: tema.accentSoft, color: tema.accent }}
                  >
                    {u.nome[0].toUpperCase()}
                  </div>
                  {ativoHoje && (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2"
                      style={{ background: p.sucesso, borderColor: p.superficie }}
                      title="Ativo hoje"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium truncate" style={{ color: p.texto }}>
                    {u.nome} {u.sobrenome}
                    {u.role === "admin" && (
                      <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold" style={{ background: tema.accentSoft, color: tema.accent }}>
                        ADMIN
                      </span>
                    )}
                  </p>
                  <p className="text-[11px]" style={{ color: p.textoTerciario }}>
                    {diasU} dia(s) ativos · última vez: {textoUltimaAtividade}
                  </p>
                </div>
                {ehAdmin && (
                  <button
                    onClick={() => onEditarUsuario(u)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: p.superficie, color: p.textoSecundario }}
                  >
                    <Settings2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
          {usuarios.length === 0 && (
            <p className="text-[13px]" style={{ color: p.textoTerciario }}>Nenhum usuário cadastrado ainda.</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// LOGIN MODAL
// ----------------------------------------------------------------------------

function LoginModal({ onLogin, p, tema, precisaRecadastrar }) {
  const [step, setStep] = useState(precisaRecadastrar ? "cadastro" : "login"); // "login" | "cadastro" | "recuperar"
  // Cadastro
  const [nome, setNome] = useState("");
  const [sobrenome, setSobrenome] = useState("");
  const [loginCadastro, setLoginCadastro] = useState("");
  const [emailCadastro, setEmailCadastro] = useState("");
  // Login
  const [loginEntrada, setLoginEntrada] = useState(() => {
    const salvo = JSON.parse(localStorage.getItem("usuario_rotina") || "null");
    return salvo ? salvo.login || "" : "";
  });
  // Recuperação de senha
  const [emailRecuperacao, setEmailRecuperacao] = useState("");
  const [recuperacaoEnviada, setRecuperacaoEnviada] = useState(false);

  const [senha, setSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [salvarSenha, setSalvarSenha] = useState(true);
  const [erro, setErro] = useState("");
  const [animando, setAnimando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const senhaRef = useRef(null);
  const confirmarRef = useRef(null);

  const senhaInputs = [0, 1, 2, 3];

  function confirmar(u) {
    setAnimando(true);
    setTimeout(() => onLogin(u), 350);
  }

  function handleSenhaDigito(idx, val) {
    if (!/^\d?$/.test(val)) return;
    const arr = senha.split("");
    arr[idx] = val;
    const nova = arr.join("").slice(0, 4);
    setSenha(nova);
    if (val && idx < 3) {
      const inputs = senhaRef.current.querySelectorAll("input");
      if (inputs[idx + 1]) inputs[idx + 1].focus();
    }
  }

  function handleConfirmarDigito(idx, val) {
    if (!/^\d?$/.test(val)) return;
    const arr = confirmarSenha.split("");
    arr[idx] = val;
    const nova = arr.join("").slice(0, 4);
    setConfirmarSenha(nova);
    if (val && idx < 3) {
      const inputs = confirmarRef.current.querySelectorAll("input");
      if (inputs[idx + 1]) inputs[idx + 1].focus();
    }
  }

  function handleKeyDownSenha(idx, e) {
    if (e.key === "Backspace" && !senha[idx] && idx > 0) {
      const prev = senhaRef.current.querySelectorAll("input")[idx - 1];
      if (prev) { prev.focus(); const arr = senha.split(""); arr[idx - 1] = ""; setSenha(arr.join("")); }
    }
  }

  function handleKeyDownConfirmar(idx, e) {
    if (e.key === "Backspace" && !confirmarSenha[idx] && idx > 0) {
      const prev = confirmarRef.current.querySelectorAll("input")[idx - 1];
      if (prev) { prev.focus(); const arr = confirmarSenha.split(""); arr[idx - 1] = ""; setConfirmarSenha(arr.join("")); }
    }
  }

  async function entrar() {
    setErro("");
    if (!loginEntrada.trim()) { setErro("Digite seu login."); return; }
    setCarregando(true);
    try {
      let usuarioDb = null;
      let erroBuscaSupabase = null;
      try {
        usuarioDb = await supaGetUsuarioPorLogin(loginEntrada);
      } catch (eBusca) {
        erroBuscaSupabase = eBusca;
        console.error("Falha ao buscar usuário no Supabase:", eBusca);
      }

      if (usuarioDb) {
        if (senha !== usuarioDb.senha) { setErro("Senha incorreta."); setSenha(""); setCarregando(false); return; }
        const dadosUsuario = {
          id: usuarioDb.id, nome: usuarioDb.nome, sobrenome: usuarioDb.sobrenome,
          login: usuarioDb.login, email: usuarioDb.email || null,
          role: usuarioDb.role || "user",
        };
        localStorage.setItem("usuario_rotina", JSON.stringify({ ...dadosUsuario, senha }));
        if (salvarSenha) localStorage.setItem("usuario_sessao", JSON.stringify(dadosUsuario));
        confirmar(dadosUsuario);
      } else if (erroBuscaSupabase) {
        setErro(`Não foi possível conectar ao servidor (${erroBuscaSupabase.message || "erro desconhecido"}). Verifique sua internet e tente novamente.`);
        setCarregando(false);
        return;
      } else {
        setErro("Login não encontrado. Verifique ou faça o cadastro.");
        setCarregando(false);
        return;
      }
    } catch (e) {
      setErro("Erro de conexão. Verifique sua internet.");
    }
    setCarregando(false);
  }

  async function cadastrar() {
    setErro("");
    if (!nome.trim() || !sobrenome.trim()) { setErro("Preencha nome e sobrenome."); return; }
    if (!loginCadastro.trim()) { setErro("Escolha um login."); return; }
    if (!/^[a-zA-Z0-9._-]{3,}$/.test(loginCadastro.trim())) { setErro("O login deve ter ao menos 3 caracteres (letras, números, ponto, hífen)."); return; }
    if (!emailCadastro.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCadastro.trim())) { setErro("Digite um e-mail válido — ele será usado para recuperar sua senha."); return; }
    if (senha.length !== 4) { setErro("A senha deve ter 4 dígitos."); return; }
    if (senha !== confirmarSenha) { setErro("As senhas não coincidem."); return; }
    setCarregando(true);
    try {
      let loginExiste = null;
      try { loginExiste = await supaGetUsuarioPorLogin(loginCadastro.trim()); } catch (eBusca) {
        console.error("Falha ao verificar login existente:", eBusca);
      }
      if (loginExiste) { setErro("Esse login já está em uso. Escolha outro."); setCarregando(false); return; }

      let novoUsuario = null;
      let erroCadastroSupabase = null;
      try {
        novoUsuario = await supaCreateUsuario(nome.trim(), sobrenome.trim(), loginCadastro.trim(), senha, emailCadastro.trim());
      } catch (eCriacao) {
        erroCadastroSupabase = eCriacao;
        console.error("Falha ao criar usuário no Supabase:", eCriacao);
      }

      if (!novoUsuario) {
        const detalhe = erroCadastroSupabase && erroCadastroSupabase.message ? erroCadastroSupabase.message : "erro desconhecido";
        setErro(`Não foi possível salvar seu cadastro no servidor (${detalhe}). Verifique sua internet e tente novamente.`);
        setCarregando(false);
        return;
      }

      // Cria a conta espelho no Supabase Auth para viabilizar a recuperação de senha por e-mail
      // (senha interna aleatória — o PIN do nosso sistema é sempre o que o usuário realmente usa)
      const senhaInternaAuth = `Rm${novoUsuario.id.replace(/-/g, "").slice(0, 20)}!`;
      supaGarantirContaAuth(emailCadastro.trim(), senhaInternaAuth).catch(() => {});

      const dadosUsuario = {
        id: novoUsuario.id, nome: novoUsuario.nome, sobrenome: novoUsuario.sobrenome,
        login: novoUsuario.login, email: novoUsuario.email || null,
        role: novoUsuario.role || "user",
      };
      localStorage.setItem("usuario_rotina", JSON.stringify({ ...dadosUsuario, senha }));
      if (salvarSenha) localStorage.setItem("usuario_sessao", JSON.stringify(dadosUsuario));
      confirmar(dadosUsuario);
    } catch (e) {
      setErro("Erro ao cadastrar. Verifique sua conexão.");
    }
    setCarregando(false);
  }

  async function enviarRecuperacao() {
    setErro("");
    if (!emailRecuperacao.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRecuperacao.trim())) {
      setErro("Digite um e-mail válido.");
      return;
    }
    setCarregando(true);
    try {
      const usuarioDb = await supaGetUsuarioPorEmail(emailRecuperacao.trim());
      if (!usuarioDb) {
        setErro("Não encontramos nenhum cadastro com esse e-mail.");
        setCarregando(false);
        return;
      }
      await supaEnviarEmailRecuperacao(emailRecuperacao.trim());
      setRecuperacaoEnviada(true);
    } catch (e) {
      setErro(`Não foi possível enviar o e-mail (${e && e.message ? e.message : "erro desconhecido"}). Tente novamente.`);
    }
    setCarregando(false);
  }

  const inputStyle = {
    background: p.superficieAlt,
    border: `1px solid ${p.bordaForte}`,
    color: p.texto,
    outline: "none",
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-5"
      style={{ background: p.overlay, backdropFilter: "blur(12px)" }}
    >
      <div
        className="w-full max-w-sm rounded-3xl p-6 transition-all duration-350"
        style={{
          background: p.superficie,
          border: `1px solid ${p.borda}`,
          boxShadow: p === PALETA.claro ? "0 24px 64px rgba(23,23,23,0.22)" : "0 32px 80px rgba(0,0,0,0.6)", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte,
          transform: animando ? "scale(0.92)" : "scale(1)",
          opacity: animando ? 0 : 1,
        }}
      >
        {/* Logo / ícone */}
        <div className="mb-5 flex flex-col items-center gap-2">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}
          >
            <ClipboardList size={26} color={tema.accent} strokeWidth={2} />
          </div>
          <div className="text-center">
            <h2 className="text-[17px] font-bold" style={{ color: p.texto }}>Rotina de Manutenção</h2>
            <p className="text-[12px]" style={{ color: p.textoTerciario }}>
              {step === "login" ? "Bem-vindo de volta" : step === "recuperar" ? "Recuperar senha" : "Crie seu acesso"}
            </p>
          </div>
        </div>

        {/* Aviso cordial de recadastro */}
        {precisaRecadastrar && step === "cadastro" && (
          <div className="mb-4 rounded-xl p-3.5" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}` }}>
            <p className="text-[13px] leading-relaxed" style={{ color: p.texto }}>
              Olá, companheiro(a)! 👋 O nosso app mudou, está de cara nova e com novas funções — por isso
              gostaríamos que atualizasse seus dados cadastrais. É rapidinho!
            </p>
          </div>
        )}

        {/* ── TELA: RECUPERAR SENHA ── */}
        {step === "recuperar" ? (
          <>
            {!recuperacaoEnviada ? (
              <>
                <div className="mb-4">
                  <label className="mb-2 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
                    E-mail cadastrado
                  </label>
                  <input
                    type="email"
                    value={emailRecuperacao}
                    onChange={(e) => setEmailRecuperacao(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className="w-full rounded-xl px-3 py-2.5 text-[14px]"
                    style={inputStyle}
                  />
                </div>

                {erro && (
                  <div className="mb-3 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}40` }}>
                    <AlertTriangle size={13} color={p.alerta} />
                    <p className="text-[12px]" style={{ color: p.alerta }}>{erro}</p>
                  </div>
                )}

                <button
                  onClick={enviarRecuperacao}
                  disabled={carregando}
                  className="mb-3 w-full rounded-2xl py-3.5 text-[14.5px] font-semibold transition-all active:scale-[0.98]"
                  style={{ background: carregando ? tema.accentSoft : tema.gradient, color: TOKENS.colors.surface, opacity: carregando ? 0.8 : 1 }}
                >
                  {carregando ? "Enviando..." : "Enviar e-mail de recuperação"}
                </button>
              </>
            ) : (
              <div className="mb-4 flex flex-col items-center gap-3 rounded-xl p-4 text-center" style={{ background: p.sucessoSoft }}>
                <CheckCircle2 size={28} color={p.sucesso} />
                <p className="text-[13px] leading-relaxed" style={{ color: p.texto }}>
                  Enviamos um e-mail para <strong>{emailRecuperacao}</strong> com as instruções para redefinir sua senha.
                </p>
              </div>
            )}

            <button
              onClick={() => { setStep("login"); setErro(""); setRecuperacaoEnviada(false); }}
              className="w-full py-2 text-[12.5px] text-center transition-colors"
              style={{ color: p.textoTerciario }}
            >
              ← Voltar para o login
            </button>
          </>
        ) : (
        <>
        {step === "cadastro" && (
          <>
            <div className="mb-3 flex gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>Nome</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Leonardo"
                  className="w-full rounded-xl px-3 py-2.5 text-[14px]"
                  style={inputStyle}
                />
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>Sobrenome</label>
                <input
                  type="text"
                  value={sobrenome}
                  onChange={(e) => setSobrenome(e.target.value)}
                  placeholder="Silva"
                  className="w-full rounded-xl px-3 py-2.5 text-[14px]"
                  style={inputStyle}
                />
              </div>
            </div>
            <div className="mb-3">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
                Login (para entrar no app)
              </label>
              <input
                type="text"
                value={loginCadastro}
                onChange={(e) => setLoginCadastro(e.target.value.replace(/\s/g, ""))}
                placeholder="leo.franklin"
                autoCapitalize="none"
                className="w-full rounded-xl px-3 py-2.5 text-[14px]"
                style={inputStyle}
              />
            </div>
            <div className="mb-4">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
                E-mail (para recuperar sua senha)
              </label>
              <input
                type="email"
                value={emailCadastro}
                onChange={(e) => setEmailCadastro(e.target.value)}
                placeholder="seuemail@exemplo.com"
                className="w-full rounded-xl px-3 py-2.5 text-[14px]"
                style={inputStyle}
              />
            </div>
          </>
        )}

        {step === "login" && (
          <div className="mb-4">
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>Login</label>
            <input
              type="text"
              value={loginEntrada}
              onChange={(e) => setLoginEntrada(e.target.value.replace(/\s/g, ""))}
              placeholder="leo.franklin"
              autoCapitalize="none"
              className="w-full rounded-xl px-3 py-2.5 text-[14px]"
              style={inputStyle}
            />
          </div>
        )}

        {/* PIN de senha */}
        <div className="mb-4">
          <label className="mb-2 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
            {step === "cadastro" ? "Criar senha (4 dígitos)" : "Senha (4 dígitos)"}
          </label>
          <div ref={senhaRef} className="flex justify-center gap-3">
            {senhaInputs.map((idx) => (
              <input
                key={idx}
                type="password"
                inputMode="numeric"
                maxLength={1}
                value={senha[idx] || ""}
                onChange={(e) => handleSenhaDigito(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDownSenha(idx, e)}
                className="h-12 w-12 rounded-xl text-center text-[20px] font-bold"
                style={{
                  ...inputStyle,
                  border: senha[idx] ? `1.5px solid ${tema.accent}` : `1px solid ${p.bordaForte}`,
                }}
              />
            ))}
          </div>
          {step === "login" && (
            <button
              onClick={() => { setStep("recuperar"); setErro(""); }}
              className="mt-2 w-full text-center text-[12px] transition-colors"
              style={{ color: tema.accent }}
            >
              Esqueci minha senha
            </button>
          )}
        </div>

        {step === "cadastro" && (
          <div className="mb-4">
            <label className="mb-2 block text-[11px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
              Confirmar senha
            </label>
            <div ref={confirmarRef} className="flex justify-center gap-3">
              {senhaInputs.map((idx) => (
                <input
                  key={idx}
                  type="password"
                  inputMode="numeric"
                  maxLength={1}
                  value={confirmarSenha[idx] || ""}
                  onChange={(e) => handleConfirmarDigito(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDownConfirmar(idx, e)}
                  className="h-12 w-12 rounded-xl text-center text-[20px] font-bold"
                  style={{
                    ...inputStyle,
                    border: confirmarSenha[idx] ? `1.5px solid ${tema.accent}` : `1px solid ${p.bordaForte}`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Salvar senha */}
        <button
          onClick={() => setSalvarSenha(!salvarSenha)}
          className="mb-4 flex w-full items-center gap-2.5"
        >
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors"
            style={{
              background: salvarSenha ? tema.accent : "transparent",
              border: salvarSenha ? "none" : `1.5px solid ${p.bordaForte}`,
            }}
          >
            {salvarSenha && <Check size={13} strokeWidth={3} color={TOKENS.colors.surface} />}
          </span>
          <span className="text-[12.5px]" style={{ color: p.textoSecundario }}>
            Salvar acesso neste dispositivo
          </span>
        </button>

        {erro && (
          <div className="mb-3 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}40` }}>
            <AlertTriangle size={13} color={p.alerta} />
            <p className="text-[12px]" style={{ color: p.alerta }}>{erro}</p>
          </div>
        )}

        <button
          onClick={step === "login" ? entrar : cadastrar}
          disabled={carregando}
          className="mb-3 w-full rounded-2xl py-3.5 text-[14.5px] font-semibold transition-all active:scale-[0.98]"
          style={{
            background: carregando ? tema.accentSoft : tema.gradient,
            color: TOKENS.colors.surface,
            opacity: carregando ? 0.8 : 1,
          }}
        >
          {carregando ? "Aguarde..." : step === "login" ? "Entrar" : "Criar acesso e entrar"}
        </button>

        <button
          onClick={() => { setStep(step === "login" ? "cadastro" : "login"); setErro(""); setSenha(""); setConfirmarSenha(""); }}
          className="w-full py-2 text-[12.5px] text-center transition-colors"
          style={{ color: p.textoTerciario }}
        >
          {step === "login" ? "Primeiro acesso? Cadastrar" : "Já tenho acesso → Entrar"}
        </button>
        </>
        )}
      </div>
    </div>
  );
}

// v16 — selo de estado da área: PENDENTE / EM ANDAMENTO / CONCLUÍDA,
// com contagem de anomalias abertas. Leitura rápida no chão de fábrica.
function AreaCard({ area, status, onOpen, tema, p, anomaliasAbertas = 0 }) {
  const Icon = area.icon;
  const total = area.itens.length;
  const safeStatus = status || { checkedItems: [], valores: {}, comentario: "", savedAt: null };
  const checked = area.itens.filter((item, idx) => itemEstaCompleto(item, idx, safeStatus)).length;
  const isDone = safeStatus.savedAt != null;
  const hasComment = safeStatus.comentario && safeStatus.comentario.trim().length > 0;
  const progress = total > 0 ? checked / total : 0;
  const ehClaro = p === PALETA.claro;
  const corDestaque = isDone ? p.sucesso : tema.accent;
  const selo = checked === 0
    ? { texto: "PENDENTE", fundo: p.superficieAlt, cor: p.textoTerciario }
    : checked >= total
      ? { texto: "CONCLUÍDA", fundo: p.sucessoSoft, cor: p.sucesso }
      : { texto: "EM ANDAMENTO", fundo: tema.accentSoft, cor: tema.accent };

  return (
    <button
      onClick={() => onOpen(area.id)}
      className="group relative flex flex-col overflow-hidden rounded-xl text-left transition-all duration-150 active:scale-[0.98]"
      style={{
        background: p.superficie,
        border: `1px solid ${isDone ? p.sucesso + "50" : p.borda}`,
        boxShadow: ehClaro
          ? "0 1px 2px rgba(23,23,23,0.04), 0 4px 8px rgba(23,23,23,0.07), 0 8px 20px rgba(23,23,23,0.06)"
          : "0 4px 14px rgba(0,0,0,0.28)",
      }}
    >
      <div className="flex items-start justify-between gap-2 px-3 pt-3">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{ background: isDone ? p.sucessoSoft : tema.accentSoft, color: corDestaque }}
        >
          <Icon size={16} strokeWidth={2} />
        </div>
        {isDone && (
          <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full" style={{ background: p.sucesso }}>
            <Check size={10} strokeWidth={3.5} color={TOKENS.colors.surface} />
          </span>
        )}
      </div>

      <h3
        className="px-3 pb-1 pt-2 text-[13.5px] font-semibold leading-snug"
        style={{
          color: p.texto,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
          minHeight: "34px",
        }}
      >
        {area.nome}
      </h3>

      <div className="flex items-center gap-1.5 px-3 pb-1">
        <span className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wide" style={{ background: selo.fundo, color: selo.cor }}>
          {selo.texto}
        </span>
        {anomaliasAbertas > 0 && (
          <span className="flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold tabular-nums" style={{ background: "rgba(220,38,38,0.12)", color: TOKENS.colors.danger }} title={`${anomaliasAbertas} anomalia(s) aberta(s) nesta área`}>
            <AlertTriangle size={9} strokeWidth={2.5} /> {anomaliasAbertas}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
        <span className="text-[11.5px] font-medium tabular-nums" style={{ color: p.textoSecundario }}>
          {checked}/{total}
        </span>
        <div className="flex items-center gap-1">
          {hasComment && (
            <MessageSquarePlus size={12} strokeWidth={2} style={{ color: p.textoTerciario }} />
          )}
        </div>
      </div>

      {/* Barra de progresso linear fina, na base do card */}
      <div className="h-[3px] w-full" style={{ background: ehClaro ? "rgba(23,23,23,0.06)" : "rgba(255,255,255,0.06)" }}>
        <div className="h-full transition-all duration-300" style={{ width: `${progress * 100}%`, background: corDestaque }} />
      </div>
    </button>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: card de um único equipamento estruturado (ex: Skid de TDI)
// ----------------------------------------------------------------------------

function CardEquipamento({ item, valores, onChangeValor, completo, p }) {
  return (
    <div
      className="mb-3 flex flex-col gap-2.5 rounded-xl p-3.5"
      style={{
        background: completo ? p.sucessoSoft : p.superficieAlt,
        border: `1px solid ${completo ? p.sucesso + "40" : p.borda}`,
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
          style={{
            background: completo ? p.sucesso : "transparent",
            border: completo ? "none" : `1.5px solid ${p.bordaForte}`,
          }}
        >
          {completo && <Check size={13} strokeWidth={3} color={p.textoInverso} />}
        </span>
        <span className="text-[13.5px] font-medium leading-snug" style={{ color: p.texto }}>{item.label}</span>
      </div>
      <div className="flex flex-wrap gap-2 pl-7">
        {item.campos.map((campo) => (
          <CampoInput key={campo.id} campo={campo} valor={valores[campo.id]} onChange={(v) => onChangeValor(campo.id, v)} p={p} />
        ))}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: campo de input reutilizável (select de status ou número)
// ----------------------------------------------------------------------------

function CampoInput({ campo, valor, onChange, p, mostrarRotulo = true }) {
  return (
    <div className="flex flex-1 flex-col gap-1" style={{ minWidth: "120px" }}>
      {mostrarRotulo && (
        <label className="text-[10.5px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>
          {campo.label}
        </label>
      )}
      {campo.tipo === "select" ? (
        <select
          value={valor || ""}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[44px] rounded-lg px-2.5 py-2 text-[13px] outline-none"
          style={{ background: p.superficie, border: `1px solid ${p.bordaForte}`, color: p.texto }}
        >
          <option value="" disabled>Selecionar...</option>
          {(campo.opcoes || []).map((op) => (
            <option key={op} value={op}>{op}</option>
          ))}
        </select>
      ) : (
        <>
          <div className="relative flex items-center">
            <input
              type="number"
              inputMode="decimal"
              value={valor || ""}
              onChange={(e) => onChange(e.target.value)}
              placeholder="0"
              className="min-h-[44px] w-full rounded-lg px-2.5 py-2 pr-9 text-[13px] outline-none"
              style={{
                background: p.superficie,
                border: campo.recomendado && valor && parseFloat(valor) >= 40
                  ? `1px solid ${p.alerta}80`
                  : `1px solid ${p.bordaForte}`,
                color: p.texto,
              }}
            />
            {campo.unidade && (
              <span className="pointer-events-none absolute right-2.5 text-[11.5px] font-medium" style={{ color: p.textoTerciario }}>
                {campo.unidade}
              </span>
            )}
          </div>
          {campo.recomendado && (
            <span className="text-[9.5px]" style={{ color: p.textoTerciario }}>Recomendado: {campo.recomendado}</span>
          )}
        </>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// v16 — COMPONENTE: card de um campo único criado pelo admin (numérico ou
// seleção). Reusa CampoInput; o rótulo do item é o título do card e o campo
// em si é renderizado sem rótulo duplicado.
// ----------------------------------------------------------------------------

function CardCampoUnico({ item, valor, onChangeValor, completo, p }) {
  const tipo = item.tipo === "select" ? "select" : "number";
  const campo = {
    id: item.campoId,
    label: item.label,
    tipo,
    unidade: item.unidade,
    recomendado: item.recomendado,
    opcoes: item.opcoes,
  };
  return (
    <div
      className="mb-3 flex flex-col gap-2.5 rounded-xl p-3.5"
      style={{
        background: completo ? p.sucessoSoft : p.superficieAlt,
        border: `1px solid ${completo ? p.sucesso + "40" : p.borda}`,
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
          style={{
            background: completo ? p.sucesso : "transparent",
            border: completo ? "none" : `1.5px solid ${p.bordaForte}`,
          }}
        >
          {completo && <Check size={13} strokeWidth={3} color={p.textoInverso} />}
        </span>
        <span className="flex-1 text-[13.5px] font-medium leading-snug" style={{ color: p.texto }}>{item.label}</span>
        <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold" style={{ background: p.superficie, color: p.textoSecundario, border: `1px solid ${p.borda}` }}>
          {tipo === "number" ? (item.unidade || "valor") : "seleção"}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 pl-7">
        <CampoInput campo={campo} valor={valor} onChange={onChangeValor} p={p} mostrarRotulo={false} />
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: sub-card colapsável para grupo de equipamentos (Bombas, Compressores...)
// ----------------------------------------------------------------------------

function SubCardGrupo({ grupo, itensDoGrupo, status, valores, area, onChangeValor, tema, p }) {
  const [aberto, setAberto] = useState(false);

  const totalGrupo = itensDoGrupo.length;
  const completosGrupo = itensDoGrupo.filter(({ item, idx }) => itemEstaCompleto(item, idx, status)).length;
  const tudoCompleto = completosGrupo === totalGrupo;

  // Resumo de status (Operando/Parada/Manutenção) quando os itens do grupo usam esse padrão
  const resumoStatus = {};
  itensDoGrupo.forEach(({ item }) => {
    const campoStatus = item.campos.find((c) => c.tipo === "select");
    if (campoStatus) {
      const v = valores[campoStatus.id];
      if (v) resumoStatus[v] = (resumoStatus[v] || 0) + 1;
    }
  });

  const corStatus = (s) => s === "Operando" ? p.sucesso : s === "Manutenção" ? p.alerta : p.textoTerciario;

  return (
    <div
      className="mb-3 overflow-hidden rounded-xl"
      style={{
        background: tudoCompleto ? p.sucessoSoft : p.superficieAlt,
        border: `1px solid ${tudoCompleto ? p.sucesso + "35" : p.borda}`,
      }}
    >
      <button onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between gap-3 p-3.5 text-left">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
            style={{ background: tudoCompleto ? p.sucesso : "transparent", border: tudoCompleto ? "none" : `1.5px solid ${p.bordaForte}` }}
          >
            {tudoCompleto && <Check size={13} strokeWidth={3} color={p.textoInverso} />}
          </span>
          <div>
            <p className="text-[13.5px] font-medium" style={{ color: p.texto }}>{grupo}</p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-[11.5px]" style={{ color: p.textoTerciario }}>
                {completosGrupo}/{totalGrupo} preenchidos
              </span>
              {Object.entries(resumoStatus).map(([s, n]) => (
                <span key={s} className="flex items-center gap-1 text-[10.5px]" style={{ color: corStatus(s) }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: corStatus(s) }} />
                  {n} {s.toLowerCase()}
                </span>
              ))}
            </div>
          </div>
        </div>
        <ChevronLeft size={16} color={p.textoTerciario} style={{ transform: aberto ? "rotate(90deg)" : "rotate(-90deg)", transition: "transform 0.2s" }} />
      </button>

      {aberto && (
        <div className="flex flex-col gap-2 px-3.5 pb-3.5">
          {itensDoGrupo.map(({ item, idx }) => {
            const completo = itemEstaCompleto(item, idx, status);
            return (
              <div
                key={idx}
                className="flex flex-col gap-2 rounded-lg p-2.5"
                style={{ background: p.superficie, border: `1px solid ${p.borda}` }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded"
                    style={{ background: completo ? p.sucesso : "transparent", border: completo ? "none" : `1.5px solid ${p.bordaForte}` }}
                  >
                    {completo && <Check size={10} strokeWidth={3} color={p.textoInverso} />}
                  </span>
                  <span className="text-[12.5px] font-medium" style={{ color: p.texto }}>{item.label}</span>
                </div>
                <div className="flex flex-wrap gap-2 pl-6">
                  {item.campos.map((campo) => (
                    <CampoInput key={campo.id} campo={campo} valor={valores[campo.id]} onChange={(v) => onChangeValor(area.id, campo.id, v)} p={p} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: modal de detalhe da área
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// MODAL: ATIVIDADE NÃO ROTINEIRA
// ----------------------------------------------------------------------------

function ModalAtividadeNaoRotineira({ onClose, onConfirmar, tema, p, usuario, atividades }) {
  const [telaAtual, setTelaAtual] = useState("lista"); // "lista" | "formulario"
  const [idEmEdicao, setIdEmEdicao] = useState(null);
  const [descricao, setDescricao] = useState("");
  const [perguntaWhatsappAberta, setPerguntaWhatsappAberta] = useState(false);
  const [isPreventiva, setIsPreventiva] = useState(false);
  const [numeroOS, setNumeroOS] = useState("");
  const [descricaoPreventiva, setDescricaoPreventiva] = useState("");

  // Se não há nenhuma atividade ainda, vai direto para o formulário (não faz sentido mostrar lista vazia)
  useEffect(() => {
    if (!atividades || atividades.length === 0) {
      setTelaAtual("formulario");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function abrirNovaAtividade() {
    setIdEmEdicao(null);
    setDescricao("");
    setIsPreventiva(false);
    setNumeroOS("");
    setDescricaoPreventiva("");
    setTelaAtual("formulario");
  }

  function abrirEdicaoAtividade(atividade) {
    setIdEmEdicao(atividade.id);
    setDescricao(atividade.descricao || "");
    setIsPreventiva(!!atividade.preventiva);
    setNumeroOS(atividade.preventiva ? atividade.preventiva.numeroOS : "");
    setDescricaoPreventiva(atividade.preventiva ? atividade.preventiva.descricao : "");
    setTelaAtual("formulario");
  }

  const podeConfirmar = isPreventiva
    ? numeroOS.trim().length > 0 && descricaoPreventiva.trim().length > 0
    : descricao.trim().length > 0;

  function handleConfirmarClick() {
    if (!podeConfirmar) return;
    // Edições não perguntam sobre WhatsApp — só criações novas fazem esse fluxo
    if (idEmEdicao) {
      finalizar(false);
    } else {
      setPerguntaWhatsappAberta(true);
    }
  }

  function finalizar(divulgarWhatsapp) {
    onConfirmar({
      descricao: descricao.trim(),
      preventiva: isPreventiva ? { numeroOS: numeroOS.trim(), descricao: descricaoPreventiva.trim() } : null,
    }, divulgarWhatsapp, idEmEdicao);
    if (idEmEdicao) {
      onClose();
    }
  }

  const inputStyle = {
    background: p.superficieAlt,
    border: `1px solid ${p.bordaForte}`,
    color: p.texto,
    outline: "none",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
    >
      <div
        className="relative flex flex-col overflow-hidden rounded-3xl"
        style={{
          background: p.superficie,
          border: `1px solid ${p.borda}`,
          boxShadow: p === PALETA.claro ? "0 -8px 40px rgba(23,23,23,0.18)" : "0 -8px 40px rgba(0,0,0,0.45)", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte,
          margin: "auto 12px",
          width: "calc(100% - 24px)",
          maxWidth: "480px",
          maxHeight: "calc(100% - 48px)",
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 px-5 pb-4 pt-5"
          style={{ borderBottom: `1px solid ${p.borda}` }}
        >
          <div className="flex items-center gap-3">
            {telaAtual === "formulario" && atividades && atividades.length > 0 && (
              <button
                onClick={() => setTelaAtual("lista")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                style={{ background: p.superficieAlt, color: p.textoSecundario }}
              >
                <ChevronLeft size={17} />
              </button>
            )}
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              style={{ background: tema.accentSoft, color: tema.accent }}
            >
              <ClipboardList size={20} strokeWidth={2} />
            </div>
            <h2 className="text-[16px] font-semibold leading-tight" style={{ color: p.texto }}>
              {telaAtual === "lista" ? "Atividades não rotineiras" : idEmEdicao ? "Editar atividade" : "Nova atividade"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 transition-colors"
            style={{ background: p.superficieAlt, color: p.textoSecundario }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tela de lista: atividades já registradas no dia */}
        {telaAtual === "lista" && (
          <div
            className="px-5 py-4"
            style={{ flex: "1 1 0%", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", overscrollBehavior: "contain" }}
          >
            <div className="flex flex-col gap-2.5">
              {(atividades || []).map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl p-3.5"
                  style={{ background: p.superficieAlt, border: `1px solid ${p.borda}` }}
                >
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    {a.preventiva ? (
                      <span className="text-[13px] font-semibold" style={{ color: tema.accent }}>
                        Preventiva — O.S. {a.preventiva.numeroOS}
                      </span>
                    ) : (
                      <span className="text-[13px] font-semibold" style={{ color: p.texto }}>
                        Atividade não rotineira
                      </span>
                    )}
                    <button
                      onClick={() => abrirEdicaoAtividade(a)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors"
                      style={{ background: p.superficie, color: p.textoSecundario }}
                      title="Editar"
                    >
                      <Settings2 size={13} />
                    </button>
                  </div>
                  {a.descricao && (
                    <p className="text-[12.5px] leading-snug" style={{ color: p.textoSecundario }}>
                      {"> "}{a.descricao}
                    </p>
                  )}
                  {a.preventiva && a.preventiva.descricao && (
                    <p className="mt-1 text-[12.5px] leading-snug" style={{ color: p.textoSecundario }}>
                      {"> "}Serviço: {a.preventiva.descricao}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Formulário: nova atividade ou edição */}
        {telaAtual === "formulario" && (
        <div
          className="px-5 py-4"
          style={{ flex: "1 1 0%", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", overscrollBehavior: "contain" }}
        >
          {/* Switch: Preventiva */}
          <div className="mb-4 rounded-xl p-3.5" style={{ background: p.superficieAlt, border: `1px solid ${p.borda}` }}>
            <button
              onClick={() => setIsPreventiva(!isPreventiva)}
              className="flex w-full items-center justify-between gap-3"
            >
              <span className="text-[13.5px] font-medium" style={{ color: p.texto }}>
                Preventiva
              </span>
              <span
                className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200"
                style={{ background: isPreventiva ? tema.accent : p.bordaForte }}
              >
                <span
                  className="inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform duration-200"
                  style={{ transform: isPreventiva ? "translateX(22px)" : "translateX(3px)", height: "18px", width: "18px" }}
                />
              </span>
            </button>

            {isPreventiva && (
              <div className="mt-3.5 flex flex-col gap-3">
                <div>
                  <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: p.textoSecundario }}>
                    Número da O.S.
                  </label>
                  <input
                    type="text"
                    value={numeroOS}
                    onChange={(e) => setNumeroOS(e.target.value)}
                    placeholder="Ex: OS-2026-0451"
                    className="w-full rounded-xl px-3 py-2.5 text-[13.5px] outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: p.textoSecundario }}>
                    O que foi feito na preventiva
                  </label>
                  <textarea
                    value={descricaoPreventiva}
                    onChange={(e) => setDescricaoPreventiva(e.target.value)}
                    placeholder="Descreva o serviço realizado na preventiva..."
                    rows={3}
                    className="w-full resize-none rounded-xl p-3 text-[13.5px] leading-relaxed outline-none"
                    style={inputStyle}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Descrição da atividade — some quando Preventiva está ativa, pois os campos acima já cobrem o relato */}
          {!isPreventiva && (
            <>
              <label className="mb-2 block text-[12px] font-medium" style={{ color: p.textoSecundario }}>
                Descrição da atividade
              </label>
              <textarea
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Descreva a atividade realizada durante o dia que não faz parte da rotina padrão..."
                rows={5}
                className="w-full resize-none rounded-xl p-3 text-[13.5px] leading-relaxed outline-none"
                style={inputStyle}
              />
            </>
          )}

        </div>
        )}

        {/* Footer fixo */}
        <div className="shrink-0 px-5 pb-5 pt-3" style={{ borderTop: `1px solid ${p.borda}` }}>
          {telaAtual === "lista" ? (
            <button
              onClick={abrirNovaAtividade}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[14px] font-semibold transition-all active:scale-[0.98]"
              style={{ background: tema.accent, color: TOKENS.colors.surface }}
            >
              <PlusCircleIcon size={16} strokeWidth={2.4} />
              Nova atividade
            </button>
          ) : (
            <button
              onClick={handleConfirmarClick}
              disabled={!podeConfirmar}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[14px] font-semibold transition-all active:scale-[0.98]"
              style={{
                background: podeConfirmar ? tema.accent : p.superficieAlt,
                color: podeConfirmar ? TOKENS.colors.surface : p.textoTerciario,
              }}
            >
              <Check size={16} strokeWidth={2.4} />
              {idEmEdicao ? "Salvar alterações" : "Confirmar atividade"}
            </button>
          )}
        </div>

        {/* Pop-up: divulgar no WhatsApp? */}
        {perguntaWhatsappAberta && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center p-6"
            style={{ background: p.overlay, backdropFilter: "blur(3px)" }}
          >
            <div
              className="w-full max-w-xs rounded-2xl p-5"
              style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 12px 32px rgba(23,23,23,0.18)" : "none", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
            >
              <div className="mb-3 flex justify-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: "rgba(45,196,102,0.14)", color: "#25A855" }}>
                  <Send size={20} />
                </div>
              </div>
              <p className="mb-1 text-center text-[13.5px] font-medium leading-snug" style={{ color: p.texto }}>
                Deseja divulgar essa atividade no WhatsApp?
              </p>
              <p className="mb-4 text-center text-[12px] leading-snug" style={{ color: p.textoTerciario }}>
                Se não, ela será incluída ao final do próximo relatório gerado.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => finalizar(false)}
                  className="flex-1 rounded-xl py-2.5 text-[13px] font-medium"
                  style={{ background: p.superficieAlt, color: p.textoSecundario }}
                >
                  Não
                </button>
                <button
                  onClick={() => finalizar(true)}
                  className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold"
                  style={{ background: "#25A855", color: TOKENS.colors.surface }}
                >
                  Sim
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


function AreaModal({ area, status, onClose, onToggleItem, onChangeValor, onChangeComentario, onSetAnomalia, onSave, tema, p, onChangeCarrinhos, onConfirmarAnomaliaCarrinhos }) {
  const [showComment, setShowComment] = useState(
    status.comentario && status.comentario.trim().length > 0
  );
  const [perguntaAnomaliaAberta, setPerguntaAnomaliaAberta] = useState(false);
  const [justFinished, setJustFinished] = useState(false);
  const textareaRef = useRef(null);
  useEffect(() => {
    if (showComment && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [showComment]);

  if (!area) return null;
  const Icon = area.icon;
  const valores = status.valores || {};
  const total = area.itens.length;
  const checked = area.itens.filter((item, idx) => itemEstaCompleto(item, idx, status)).length;

  // Classifica os itens da área em cinco grupos para a nova experiência:
  // 1) texto simples (checklist rotineiro) -> vira 1 clique só
  // 2) estruturado sem "grupo" (equipamento único, ex: Skid de TDI) -> card avulso
  // 3) estruturado com "grupo" (Bombas de Vácuo, Compressores etc.) -> sub-card colapsável
  // 4) v16 — campo único do admin (numérico/seleção) -> card de campo único
  // 5) v16 — carrinhos da Linha 1 (tipo "carrinhos") -> grade 01–62
  const itensSimples = [];
  const itensSemGrupo = [];
  const itensCampoUnico = [];
  const itensCarrinhos = [];
  const itensPorGrupo = {};
  area.itens.forEach((item, idx) => {
    if (typeof item === "string") {
      itensSimples.push({ texto: item, idx });
    } else if (item.tipo === "carrinhos") {
      itensCarrinhos.push({ item, idx });
    } else if ((item.tipo === "number" || item.tipo === "select") && !Array.isArray(item.campos)) {
      itensCampoUnico.push({ item, idx });
    } else if (item.grupo) {
      if (!itensPorGrupo[item.grupo]) itensPorGrupo[item.grupo] = [];
      itensPorGrupo[item.grupo].push({ item, idx });
    } else {
      itensSemGrupo.push({ item, idx });
    }
  });

  const todosSimplesConcluidos = itensSimples.length > 0 && itensSimples.every(({ idx }) => !!status.checkedItems[idx]);

  const handleToggleTodosSimples = () => {
    const novoValor = !todosSimplesConcluidos;
    itensSimples.forEach(({ idx }) => {
      const jaMarcado = !!status.checkedItems[idx];
      if (jaMarcado !== novoValor) onToggleItem(area.id, idx);
    });
  };

  const handleFinish = () => {
    onSave(area.id);
    setJustFinished(true);
    setTimeout(() => {
      setJustFinished(false);
      onClose();
    }, 500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
    >
      <div
        className="relative flex flex-col overflow-hidden rounded-3xl"
        style={{
          background: p.superficie,
          border: `1px solid ${p.borda}`,
          boxShadow: p === PALETA.claro ? "0 -8px 40px rgba(23,23,23,0.18)" : "0 -8px 40px rgba(0,0,0,0.45)", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte,
          margin: "auto 12px",
          width: "calc(100% - 24px)",
          maxWidth: "480px",
          maxHeight: "calc(100% - 48px)",
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-start justify-between gap-3 px-5 pb-4 pt-5"
          style={{ borderBottom: `1px solid ${p.borda}` }}
        >
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              style={{ background: tema.accentSoft, color: tema.accent }}
            >
              <Icon size={20} strokeWidth={2} />
            </div>
            <div>
              <div
                className="font-mono text-[11px] font-medium tracking-wider"
                style={{ color: p.textoTerciario }}
              >
                ÁREA {String(area.id).padStart(2, "0")}
              </div>
              <h2 className="text-[17px] font-semibold leading-tight" style={{ color: p.texto }}>{area.nome}</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 transition-colors"
            style={{ background: p.superficieAlt, color: p.textoSecundario }}
          >
            <ChevronLeft size={16} />
            <span className="text-[12.5px] font-medium">Voltar</span>
          </button>
        </div>

        {/* Body scrollable */}
        <div
          className="px-5 py-4"
          style={{
            flex: "1 1 0%",
            minHeight: 0,
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            overscrollBehavior: "contain",
          }}
        >
          <div className="mb-4 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: p.superficieAlt }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${total ? (checked / total) * 100 : 0}%`,
                  background: tema.accent,
                }}
              />
            </div>
            <span className="shrink-0 text-[12px] font-medium" style={{ color: p.textoSecundario }}>
              {checked}/{total}
            </span>
          </div>

          {/* Itens de texto simples (checklist rotineiro): 1 clique marca tudo de uma vez */}
          {itensSimples.length > 0 && (
            <button
              onClick={handleToggleTodosSimples}
              className="mb-3 flex w-full items-start gap-3 rounded-xl p-3.5 text-left transition-colors"
              style={{
                background: todosSimplesConcluidos ? p.sucessoSoft : p.superficieAlt,
                border: `1px solid ${todosSimplesConcluidos ? p.sucesso + "40" : p.borda}`,
              }}
            >
              <span
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors"
                style={{
                  background: todosSimplesConcluidos ? p.sucesso : "transparent",
                  border: todosSimplesConcluidos ? "none" : `1.5px solid ${p.bordaForte}`,
                }}
              >
                {todosSimplesConcluidos && <Check size={13} strokeWidth={3} color={p.textoInverso} />}
              </span>
              <div className="flex-1">
                <p
                  className="text-[13.5px] font-medium leading-snug"
                  style={{ color: todosSimplesConcluidos ? p.textoSecundario : p.texto }}
                >
                  Rotina de inspeção visual
                </p>
                <p className="mt-0.5 text-[12px] leading-snug" style={{ color: p.textoTerciario }}>
                  {itensSimples.length === 1 ? itensSimples[0].texto : `${itensSimples.length} verificações — vazamentos, ruídos, fixações e condições gerais`}
                </p>
              </div>
            </button>
          )}

          {/* Itens estruturados sem grupo (equipamento único, ex: Skid de TDI) */}
          {itensSemGrupo.map(({ item, idx }) => (
            <CardEquipamento
              key={idx}
              item={item}
              idx={idx}
              valores={valores}
              onChangeValor={(campoId, v) => onChangeValor(area.id, campoId, v)}
              completo={itemEstaCompleto(item, idx, status)}
              p={p}
            />
          ))}

          {/* v16 — campos únicos criados pelo admin (numérico / seleção) */}
          {itensCampoUnico.map(({ item, idx }) => (
            <CardCampoUnico
              key={idx}
              item={item}
              valor={valores[item.campoId || `campo_${idx}`]}
              onChangeValor={(v) => onChangeValor(area.id, item.campoId || `campo_${idx}`, v)}
              completo={itemEstaCompleto(item, idx, status)}
              p={p}
            />
          ))}

          {/* v16 — carrinhos da Linha 1 (grade 01–62, lotes de anomalia / OK) */}
          {itensCarrinhos.map(({ item, idx }) => (
            <CarrinhosLinha
              key={idx}
              carrinhos={status.carrinhos}
              onChange={(novo) => onChangeCarrinhos && onChangeCarrinhos(area.id, novo)}
              onConfirmarAnomalia={(payload) => onConfirmarAnomaliaCarrinhos && onConfirmarAnomaliaCarrinhos(area.id, payload)}
              p={p}
              tema={tema}
            />
          ))}

          {/* Grupos de equipamentos (Bombas de Vácuo, Compressores, etc.) — sub-cards colapsáveis */}
          {Object.entries(itensPorGrupo).map(([grupo, itensDoGrupo]) => (
            <SubCardGrupo
              key={grupo}
              grupo={grupo}
              itensDoGrupo={itensDoGrupo}
              status={status}
              valores={valores}
              area={area}
              onChangeValor={onChangeValor}
              tema={tema}
              p={p}
            />
          ))}

          {/* Comentários */}
          <div className="mt-5">
            {!showComment ? (
              <button
                onClick={() => setShowComment(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[13px] font-medium transition-colors"
                style={{
                  background: tema.accentSoft2,
                  color: tema.accent,
                  border: `1px dashed ${tema.accentBorder}`,
                }}
              >
                <MessageSquarePlus size={15} />
                Adicionar observações desta área
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <label className="text-[12px] font-medium" style={{ color: p.textoSecundario }}>
                  Observações / comentários
                </label>
                <textarea
                  ref={textareaRef}
                  value={status.comentario || ""}
                  onChange={(e) => onChangeComentario(area.id, e.target.value)}
                  onBlur={() => {
                    const texto = (status.comentario || "").trim();
                    if (texto.length > 0 && status.isAnomalia === null) {
                      setPerguntaAnomaliaAberta(true);
                    }
                  }}
                  placeholder="Descreva o que foi observado nesta área (vazamentos, ruídos, peças a trocar, etc.)"
                  rows={4}
                  className="w-full resize-none rounded-xl p-3 text-[13.5px] leading-relaxed outline-none"
                  style={{
                    background: p.superficieAlt,
                    border: `1px solid ${p.bordaForte}`,
                    color: p.texto,
                  }}
                />
                {status.isAnomalia !== null && (
                  <button
                    onClick={() => setPerguntaAnomaliaAberta(true)}
                    className="flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      background: status.isAnomalia ? p.alertaSoft : p.superficieAlt,
                      color: status.isAnomalia ? p.alerta : p.textoSecundario,
                    }}
                  >
                    {status.isAnomalia ? <AlertTriangle size={11} /> : <CheckCircle2 size={11} />}
                    {status.isAnomalia ? "Marcado como anomalia" : "Marcado como rotineiro"}
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ height: "8px" }} />
        </div>

        {/* Footer fixo */}
        <div className="shrink-0 px-5 pb-5 pt-3" style={{ borderTop: `1px solid ${p.borda}` }}>
          <button
            onClick={handleFinish}
            disabled={justFinished}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[14px] font-semibold transition-all active:scale-[0.98]"
            style={{
              background: justFinished ? p.sucesso : tema.accent,
              color: TOKENS.colors.surface,
            }}
          >
            {justFinished ? (
              <>
                <CheckCircle2 size={17} strokeWidth={2.4} />
                Concluído
              </>
            ) : (
              <>
                <Check size={16} strokeWidth={2.4} />
                Concluir área
              </>
            )}
          </button>
          <p className="mt-2 text-center text-[11px]" style={{ color: p.textoTerciario }}>
            Itens e observações já estão salvos automaticamente
          </p>
        </div>

        {/* Pop-up: essa observação representa uma anomalia? */}
        {perguntaAnomaliaAberta && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center p-6"
            style={{ background: p.overlay, backdropFilter: "blur(3px)" }}
          >
            <div
              className="w-full max-w-xs rounded-2xl p-5"
              style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 12px 32px rgba(23,23,23,0.18)" : "none", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
            >
              <div className="mb-3 flex justify-center">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl"
                  style={{ background: p.alertaSoft, color: p.alerta }}
                >
                  <AlertTriangle size={20} />
                </div>
              </div>
              <p className="mb-4 text-center text-[13.5px] leading-snug" style={{ color: p.texto }}>
                Essa observação representa uma anomalia?
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    onSetAnomalia(area.id, false);
                    setPerguntaAnomaliaAberta(false);
                  }}
                  className="flex-1 rounded-xl py-2.5 text-[13px] font-medium"
                  style={{ background: p.superficieAlt, color: p.textoSecundario }}
                >
                  Não
                </button>
                <button
                  onClick={() => {
                    onSetAnomalia(area.id, true);
                    setPerguntaAnomaliaAberta(false);
                  }}
                  className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold"
                  style={{ background: "#F0997B", color: TOKENS.colors.ink800 }}
                >
                  Sim
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// COMPONENTE: modal do relatório final
// ----------------------------------------------------------------------------

function ReportModal({ open, onClose, reportText, onSendWhatsapp, telefone, setTelefone, titulo = "Relatório da rotina", icone: Icone = FileText, corIcone, p }) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;
  const corIconeFinal = corIcone || p.sucesso;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      // silencioso — clipboard pode não estar disponível
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-w-lg sm:rounded-3xl"
        style={{
          background: p.superficie,
          border: `1px solid ${p.borda}`,
          boxShadow: p === PALETA.claro ? "0 -8px 40px rgba(23,23,23,0.2)" : "0 -8px 40px rgba(0,0,0,0.5)", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte,
        }}
      >
        <div
          className="flex items-center justify-between px-5 pb-4 pt-5"
          style={{ borderBottom: `1px solid ${p.borda}` }}
        >
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ background: `${corIconeFinal}22`, color: corIconeFinal }}
            >
              <Icone size={18} />
            </div>
            <h2 className="text-[16px] font-semibold" style={{ color: p.texto }}>{titulo}</h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full"
            style={{ background: p.superficieAlt, color: p.textoSecundario }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <pre
            className="whitespace-pre-wrap rounded-xl p-4 text-[12.5px] leading-relaxed"
            style={{
              background: p.superficieAlt,
              border: `1px solid ${p.borda}`,
              color: p.textoSecundario,
              fontFamily: "ui-monospace, 'JetBrains Mono', monospace",
            }}
          >
            {reportText}
          </pre>

          <div className="mt-4">
            <label className="mb-1.5 block text-[12px] font-medium" style={{ color: p.textoSecundario }}>
              Número de WhatsApp (opcional — com DDD)
            </label>
            <input
              type="tel"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="Ex: 31999998888"
              className="w-full rounded-xl p-3 text-[13.5px] outline-none"
              style={{
                background: p.superficieAlt,
                border: `1px solid ${p.bordaForte}`,
                color: p.texto,
              }}
            />
            <p className="mt-1.5 text-[11px]" style={{ color: p.textoTerciario }}>
              Deixe vazio para escolher o contato direto no WhatsApp.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 px-5 pb-5 pt-3" style={{ borderTop: `1px solid ${p.borda}` }}>
          <button
            onClick={onSendWhatsapp}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[14px] font-semibold transition-all active:scale-[0.98]"
            style={{ background: p.sucesso, color: TOKENS.colors.surface }}
          >
            <Send size={16} strokeWidth={2.4} />
            Enviar pelo WhatsApp
          </button>
          <button
            onClick={handleCopy}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[13.5px] font-medium transition-all active:scale-[0.98]"
            style={{
              background: p.superficieAlt,
              color: p.textoSecundario,
              border: `1px solid ${p.bordaForte}`,
            }}
          >
            {copied ? <CheckCircle2 size={15} /> : <Download size={15} />}
            {copied ? "Texto copiado" : "Copiar texto do relatório"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODAL: RESUMO COM IA
// ----------------------------------------------------------------------------

function ResumoIaModal({ open, onClose, carregando, erro, texto, onTentarNovamente, telefone, setTelefone, avisoTruncado, p }) {
  if (!open) return null;

  // Enquanto carrega ou se deu erro, mostra um estado próprio (sem o corpo de texto do ReportModal)
  if (carregando || erro || !texto) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
        style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex w-full flex-col overflow-hidden rounded-t-3xl sm:max-w-lg sm:rounded-3xl"
          style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 -8px 40px rgba(23,23,23,0.2)" : "0 -8px 40px rgba(0,0,0,0.5)", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
        >
          <div className="flex items-center justify-between px-5 pb-4 pt-5" style={{ borderBottom: `1px solid ${p.borda}` }}>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: "rgba(45,212,191,0.14)", color: TOKENS.colors.accentStartup }}>
                <Zap size={18} />
              </div>
              <h2 className="text-[16px] font-semibold" style={{ color: p.texto }}>Relatório IA</h2>
            </div>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: p.superficieAlt, color: p.textoSecundario }}>
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            {carregando && (
              <>
                <div
                  className="h-8 w-8 rounded-full border-2 border-t-transparent animate-spin"
                  style={{ borderColor: "rgba(45,212,191,0.25)", borderTopColor: TOKENS.colors.accentStartup }}
                />
                <p className="text-[13px]" style={{ color: p.textoSecundario }}>
                  Analisando os dados da rotina...
                </p>
              </>
            )}
            {!carregando && erro && (
              <>
                <AlertTriangle size={28} color={p.alerta} />
                <p className="text-[13px]" style={{ color: p.alerta }}>{erro}</p>
                <button
                  onClick={onTentarNovamente}
                  className="mt-2 rounded-xl px-4 py-2 text-[13px] font-medium"
                  style={{ background: p.superficieAlt, color: p.textoSecundario }}
                >
                  Tentar novamente
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Texto pronto: reaproveita o ReportModal padrão (copiar + WhatsApp)
  const encoded = encodeURIComponent(texto);
  const enviarWhatsapp = () => {
    const url = telefone
      ? `https://wa.me/55${telefone.replace(/\D/g, "")}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, "_blank");
  };

  return (
    <>
      {avisoTruncado && open && (
        <div
          className="fixed inset-x-0 z-[60] mx-auto flex max-w-lg items-center gap-2 rounded-2xl px-4 py-3"
          style={{ top: "env(safe-area-inset-top, 12px)", left: 0, right: 0, marginTop: "12px", background: p.alerta, color: TOKENS.colors.surface }}
        >
          <AlertTriangle size={16} />
          <span className="text-[12.5px] font-medium">
            O resumo pode ter sido cortado pela IA — revise antes de enviar.
          </span>
        </div>
      )}
      <ReportModal
        p={p}
        open={open}
        onClose={onClose}
        reportText={texto}
        onSendWhatsapp={enviarWhatsapp}
        telefone={telefone}
        setTelefone={setTelefone}
        titulo="Relatório IA"
        icone={Zap}
        corIcone={TOKENS.colors.accentStartup}
      />
    </>
  );
}

// ----------------------------------------------------------------------------
// APP PRINCIPAL
// ----------------------------------------------------------------------------

function MaintenanceApp() {
  const today = useMemo(() => new Date(), []);
  const [tipoRotina, setTipoRotina] = useState("mecanica");
  const rotinaAtual = ROTINAS[tipoRotina];
  const AREAS = rotinaAtual.areas;
  const tema = rotinaAtual.tema;
  const TOTAL_ITENS = useMemo(() => totalItensDe(AREAS), [AREAS]);
  const storageKey = useMemo(() => chaveDoDia(today, tipoRotina), [today, tipoRotina]);

  // ── Tema visual (claro é o padrão; escuro é opcional, salvo no dispositivo) ──
  const [modoTema, setModoTema] = useState(() => {
    const salvo = localStorage.getItem("modo_tema");
    return salvo === "escuro" ? "escuro" : "claro";
  });
  const p = PALETA[modoTema];
  useEffect(() => {
    localStorage.setItem("modo_tema", modoTema);
  }, [modoTema]);

  // ── Navegação ─────────────────────────────────────────────────────────────
  const [pagina, setPagina] = useState("hoje"); // v15: hoje | checklist | perfil | dashboard | atividades | preventivas | admin | anomalias
  // v16-homologacao — modo demonstração: abre direto na Hoje, sem a tela
  // inicial de escolha (que só aparece depois do login normal).
  const [telaInicial, setTelaInicial] = useState(!DEMO_MODE);
  useEffect(() => {
    sincronizarConfigRotinas().catch((e) => {
      console.warn("Configuração das rotinas: mantida a versão já guardada neste aparelho.", e);
    });
  }, []);
  const [menuAberto, setMenuAberto] = useState(false);
  const [usuarioEditando, setUsuarioEditando] = useState(null);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  // v15 — dados da tela Hoje / quadro de anomalias
  const [anomaliasHoje, setAnomaliasHoje] = useState([]);
  const [registrosHoje, setRegistrosHoje] = useState([]);
  const [usuariosLista, setUsuariosLista] = useState([]);
  useEffect(() => {
    if (pagina !== "hoje" && pagina !== "anomalias" && pagina !== "dashboard") return;
    // v16-homologacao — modo demonstração: sem servidor, os dados locais
    // (anomalias criadas no checklist, registros do dia) NÃO podem ser
    // sobrescritos pelo resultado vazio da busca no servidor.
    if (DEMO_MODE) return;
    let cancelado = false;
    (async () => {
      try {
        const [anoms, regs, users] = await Promise.all([
          supaGetTodasAnomalias(30).catch(() => []),
          supaGetRegistrosDia(hojeISOLocal(new Date())).catch(() => []),
          supaGetTodosUsuarios().catch(() => []),
        ]);
        if (!cancelado) {
          setAnomaliasHoje(anoms || []);
          setRegistrosHoje(regs || []);
          setUsuariosLista(users || []);
        }
      } catch (_) { /* offline: Hoje usa o progresso local */ }
    })();
    return () => { cancelado = true; };
  }, [pagina, dashboardRefreshKey]);
  // v15 — sincroniza fila offline quando a rede volta
  useEffect(() => {
    const sync = () =>
      processOfflineQueue({
        registro: (payload) => supaUpsertRegistro(payload),
        anomalia: (payload) => supaRegistrarAnomalia(payload),
        anomalia_update: (payload) => supaAtualizarAnomalia(payload.id, payload.patch),
      }).catch(() => {});
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, []);
  const [usuario, setUsuario] = useState(() => {
    // v16-homologacao — modo demonstração: entra direto como usuário demo,
    // sem modal de login e sem nenhuma chamada ao Supabase. Sem a flag, o
    // login é exatamente como antes (sessão salva ou modal de login + PIN).
    if (DEMO_MODE) return DEMO_USUARIO;
    return JSON.parse(localStorage.getItem("usuario_sessao") || "null");
  });

  // Versão do schema de cadastro: subimos esse número sempre que exigirmos que
  // TODOS os usuários recadastrem (ex: novos campos obrigatórios como login/email).
  // Um usuário com sessão salva de versão anterior é deslogado uma única vez,
  // com aviso cordial, mesmo que a sessão dele ainda "funcione" tecnicamente.
  const VERSAO_CADASTRO_ATUAL = 2;

  // Detecta sessão "órfã" (usuário não existe mais no banco) OU sessão de versão
  // de cadastro antiga (precisa preencher campos novos). Em ambos os casos,
  // desloga e sinaliza recadastro com aviso cordial, em vez de tela de login padrão.
  const [precisaRecadastrar, setPrecisaRecadastrar] = useState(false);
  useEffect(() => {
    // v16-homologacao — modo demonstração: não valida sessão no servidor e
    // nunca desloga o usuário demo.
    if (DEMO_MODE) return;
    const versaoSalva = parseInt(localStorage.getItem("versao_cadastro") || "0", 10);
    if (!usuario) {
      // Sem sessão nenhuma: só marca a versão atual para não pedir recadastro de novo à toa
      localStorage.setItem("versao_cadastro", String(VERSAO_CADASTRO_ATUAL));
      return;
    }
    if (versaoSalva < VERSAO_CADASTRO_ATUAL) {
      localStorage.removeItem("usuario_sessao");
      localStorage.setItem("versao_cadastro", String(VERSAO_CADASTRO_ATUAL));
      setUsuario(null);
      setPrecisaRecadastrar(true);
      return;
    }
    if (!usuario.id) return;
    let cancelado = false;
    supaVerificarUsuarioExiste(usuario.id).then((existe) => {
      if (!existe && !cancelado) {
        localStorage.removeItem("usuario_sessao");
        setUsuario(null);
        setPrecisaRecadastrar(true);
      }
    });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saudacao = useMemo(() => {
    const h = today.getHours();
    if (h < 12) return "Bom dia";
    if (h < 18) return "Boa tarde";
    return "Boa noite";
  }, [today]);

  // Resumo do dia anterior — lê do localStorage pelo par de rotinas
  const resumoDiaAnterior = useMemo(() => {
    const ontem = new Date(today);
    ontem.setDate(ontem.getDate() - 1);
    const yyyy = ontem.getFullYear();
    const mm = String(ontem.getMonth() + 1).padStart(2, "0");
    const dd = String(ontem.getDate()).padStart(2, "0");
    const resumo = {};
    ["mecanica", "eletrica"].forEach((tipo) => {
      const chave = `rotina:${tipo}:${yyyy}-${mm}-${dd}`;
      try {
        const raw = localStorage.getItem(chave);
        if (!raw) return;
        const dados = JSON.parse(raw);
        const areas = ROTINAS[tipo === "mecanica" ? "mecanica" : "eletrica"].areas;
        const total = totalItensDe(areas);
        const concluidos = areas.reduce((acc, a) => {
          const s = dados[a.id];
          if (!s) return acc;
          return acc + a.itens.filter((item, idx) => itemEstaCompleto(item, idx, s)).length;
        }, 0);
        resumo[tipo] = { concluidos, total, percentual: total ? Math.round((concluidos / total) * 100) : 0 };
      } catch (_) {}
    });
    return resumo;
  }, [today]);

  const [status, setStatus] = useState(() => estadoInicial(AREAS));
  const [openAreaId, setOpenAreaId] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [resumoIaOpen, setResumoIaOpen] = useState(false);
  const [resumoIaTexto, setResumoIaTexto] = useState(null);
  const [resumoIaCarregando, setResumoIaCarregando] = useState(false);
  const [resumoIaErro, setResumoIaErro] = useState(null);
  const [resumoIaAvisoTruncado, setResumoIaAvisoTruncado] = useState(false);
  const [reportOntemOpen, setReportOntemOpen] = useState(false);
  const [reportTextOntem, setReportTextOntem] = useState(null);
  const [carregandoOntem, setCarregandoOntem] = useState(false);

  // Busca registros de ontem do Supabase (todos os usuários) quando o app carrega
  useEffect(() => {
    const ontem = new Date(today);
    ontem.setDate(ontem.getDate() - 1);
    const yyyy = ontem.getFullYear();
    const mm = String(ontem.getMonth() + 1).padStart(2, "0");
    const dd = String(ontem.getDate()).padStart(2, "0");
    const dataISO = `${yyyy}-${mm}-${dd}`;

    async function buscarOntem() {
      setCarregandoOntem(true);
      try {
        const registros = await supaGetRegistrosDia(dataISO);
        if (!registros || registros.length === 0) { setReportTextOntem(null); setCarregandoOntem(false); return; }

        // Agrupa por usuário → rotina → áreas
        const porUsuario = {};
        registros.forEach((r) => {
          const chave = r.usuario_nome;
          if (!porUsuario[chave]) porUsuario[chave] = {};
          if (!porUsuario[chave][r.tipo_rotina]) porUsuario[chave][r.tipo_rotina] = [];
          porUsuario[chave][r.tipo_rotina].push(r);
        });

        const linhas = [];
        linhas.push(`RESUMO DO DIA ANTERIOR — ${formatarDataLonga(ontem).toUpperCase()}`);
        linhas.push("");

        Object.entries(porUsuario).forEach(([nomeUsuario, rotinas], uIdx) => {
          if (uIdx > 0) linhas.push("");
          linhas.push(`👤 *${nomeUsuario}*`);

          Object.entries(rotinas).forEach(([rotina, areas]) => {
            const labelRotina = rotina === "mecanica" ? "Mecânica" : rotina === "eletrica" ? "Elétrica" : "Start up";
            const totalItens = areas.reduce((acc, r) => acc + (r.checked_items ? r.checked_items.length : 0), 0);
            const checkedItens = areas.reduce((acc, r) => acc + (r.checked_items ? r.checked_items.filter(Boolean).length : 0), 0);

            linhas.push(`  *${labelRotina}*: "${checkedItens}/${totalItens}"`);

            areas.forEach((r) => {
              // Valores estruturados (queimadores, bombas, etc.)
              const valores = r.valores || {};
              const valoresFmt = Object.entries(valores)
                .filter(([, v]) => v && v.toString().trim())
                .map(([k, v]) => `${k}: ${v}`)
                .join(", ");
              if (valoresFmt) linhas.push(`  > ${r.area_nome}: ${valoresFmt}`);
              if (r.comentario && r.comentario.trim()) linhas.push(`  > ${r.area_nome}: ${r.comentario.trim()}`);
            });
          });
        });

        linhas.push("");
        linhas.push(`Gerado em ${formatarDataCurta(today)}`);
        setReportTextOntem(linhas.join("\n"));
      } catch (_) {
        // Fallback: tenta o localStorage local (apenas do usuário atual)
        const ontemObj = new Date(today);
        ontemObj.setDate(ontemObj.getDate() - 1);
        const yyyy2 = ontemObj.getFullYear();
        const mm2 = String(ontemObj.getMonth() + 1).padStart(2, "0");
        const dd2 = String(ontemObj.getDate()).padStart(2, "0");
        const resumo = {};
        ["mecanica", "eletrica"].forEach((tipo) => {
          try {
            const raw = localStorage.getItem(`rotina:${tipo}:${yyyy2}-${mm2}-${dd2}`);
            if (raw) {
              const dados = JSON.parse(raw);
              const areas = ROTINAS[tipo === "mecanica" ? "mecanica" : "eletrica"].areas;
              const total = totalItensDe(areas);
              const concluidos = areas.reduce((acc, a) => {
                const s = dados[a.id];
                return acc + (s ? a.itens.filter((item, idx) => itemEstaCompleto(item, idx, s)).length : 0);
              }, 0);
              resumo[tipo] = { concluidos, total };
            }
          } catch (_2) {}
        });
        if (Object.keys(resumo).length > 0) {
          const ls = [`RESUMO DE ONTEM (offline) — ${formatarDataLonga(ontem).toUpperCase()}`, ""];
          if (resumo.mecanica) ls.push(`*Mecânica*: "${resumo.mecanica.concluidos}/${resumo.mecanica.total}"`);
          if (resumo.eletrica) ls.push(`*Elétrica*: "${resumo.eletrica.concluidos}/${resumo.eletrica.total}"`);
          setReportTextOntem(ls.join("\n"));
        } else {
          setReportTextOntem(null);
        }
      }
      setCarregandoOntem(false);
    }

    buscarOntem();
  }, [today]);
  const [telefone, setTelefone] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [resetConfirm, setResetConfirm] = useState(false);

  // ── Atividades não rotineiras ────────────────────────────────────────────
  const chaveAtividadesHoje = useMemo(() => chaveAtividades(today), [today]);
  const [atividadesNaoRotineiras, setAtividadesNaoRotineiras] = useState(() => {
    try {
      const raw = localStorage.getItem(chaveAtividadesHoje);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  });
  const [atividadeModalOpen, setAtividadeModalOpen] = useState(false);
  const [fabAtividadeExpandido, setFabAtividadeExpandido] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(chaveAtividadesHoje, JSON.stringify(atividadesNaoRotineiras));
    } catch (_) {}
  }, [atividadesNaoRotineiras, chaveAtividadesHoje]);

  function adicionarAtividadeNaoRotineira(atividade) {
    setAtividadesNaoRotineiras((prev) => [...prev, { ...atividade, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, criadoEm: Date.now() }]);
  }

  function atualizarAtividadeNaoRotineira(id, dadosNovos) {
    setAtividadesNaoRotineiras((prev) => prev.map((a) => (a.id === id ? { ...a, ...dadosNovos } : a)));
  }

  function handleConfirmarAtividade(atividade, divulgarWhatsapp, idEdicao) {
    // Se idEdicao está presente, é uma edição — atualiza a atividade existente em vez de criar uma nova
    if (idEdicao) {
      atualizarAtividadeNaoRotineira(idEdicao, atividade);
    } else {
      // Sempre salva a atividade — mesmo divulgada no WhatsApp, ela deve constar no relatório do dia
      adicionarAtividadeNaoRotineira(atividade);
    }
    setAtividadeModalOpen(false);

    if (divulgarWhatsapp) {
      const linhas = [];
      linhas.push(atividade.preventiva ? "PREVENTIVA REALIZADA" : "ATIVIDADE NÃO ROTINEIRA");
      linhas.push(`Data: ${formatarDataLonga(today)}`);
      if (usuario) linhas.push(`Responsável: ${usuario.nome} ${usuario.sobrenome}`);
      if (atividade.preventiva) linhas.push(`O.S.: ${atividade.preventiva.numeroOS}`);
      linhas.push("");
      if (atividade.descricao) {
        linhas.push(atividade.descricao);
      }
      if (atividade.preventiva && atividade.preventiva.descricao) {
        linhas.push("");
        linhas.push(`Serviço realizado: ${atividade.preventiva.descricao}`);
      }
      const texto = linhas.join("\n");
      const encoded = encodeURIComponent(texto);
      window.open(`https://wa.me/?text=${encoded}`, "_blank");
    }
  }

  // Toda vez que troca o tipo de rotina (ou no carregamento inicial), busca o progresso salvo dessa rotina/dia
  const loadedKeyRef = useRef(null);
  const [loadError, setLoadError] = useState(null);
  const [syncError, setSyncError] = useState(null);

  // Erros de sincronização desaparecem sozinhos depois de um tempo — não devem
  // ficar presos na tela permanentemente, mesmo que o usuário não faça mais nada.
  useEffect(() => {
    if (!syncError) return;
    const t = setTimeout(() => setSyncError(null), 8000);
    return () => clearTimeout(t);
  }, [syncError]);
  useEffect(() => {
    setLoaded(false);
    setLoadError(null);
    setOpenAreaId(null);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        setStatus(sanitizarStatus(JSON.parse(raw), AREAS));
      } else {
        setStatus(estadoInicial(AREAS));
      }
    } catch (e) {
      console.error("Falha ao carregar progresso salvo:", e);
      setStatus(estadoInicial(AREAS));
      setLoadError(String(e && e.message ? e.message : e));
    } finally {
      loadedKeyRef.current = storageKey;
      setLoaded(true);
    }
  }, [storageKey]);

  // Salva automaticamente a cada mudança de status (depois do carregamento inicial da MESMA chave)
  const saveTimeoutRef = useRef(null);
  useEffect(() => {
    if (!loaded || loadedKeyRef.current !== storageKey) return;
    setSaveState("saving");
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(status));
        setSaveState("saved");
      } catch (e) {
        console.error("Falha ao salvar progresso:", e);
        setSaveState("error");
      }
    }, 350);
    return () => clearTimeout(saveTimeoutRef.current);
  }, [status, loaded, storageKey]);

  const isReady = loaded && loadedKeyRef.current === storageKey;

  const totalChecked = useMemo(
    () =>
      AREAS.reduce((acc, a) => {
        const s = status[a.id];
        if (!s) return acc;
        return acc + a.itens.filter((item, idx) => itemEstaCompleto(item, idx, s)).length;
      }, 0),
    [status, AREAS]
  );
  const areasComObservacao = useMemo(
    () => Object.values(status).filter((s) => s && s.comentario && s.comentario.trim().length > 0).length,
    [status]
  );
  const areasSalvas = useMemo(
    () => Object.values(status).filter((s) => s && s.savedAt != null).length,
    [status]
  );

  // v16 — anomalias abertas por área (selo no card) e busca de áreas.
  const anomaliasPorArea = useMemo(() => {
    const mapa = {};
    (anomaliasHoje || []).forEach((a) => {
      if ((a.status || "aberta") === "resolvida") return;
      const chave = a.area_id;
      mapa[chave] = (mapa[chave] || 0) + 1;
    });
    return mapa;
  }, [anomaliasHoje]);
  const [buscaArea, setBuscaArea] = useState("");
  const areasFiltradas = useMemo(() => {
    const q = buscaArea.trim().toLowerCase();
    if (!q) return AREAS;
    return AREAS.filter((a) => a.nome.toLowerCase().includes(q) || String(a.id) === q || `área ${a.id}`.includes(q));
  }, [buscaArea, AREAS]);

  const overallProgress = TOTAL_ITENS ? totalChecked / TOTAL_ITENS : 0;

  function toggleItem(areaId, itemIdx) {
    setStatus((prev) => {
      const areaStatus = prev[areaId] || { checkedItems: [], valores: {}, comentario: "", savedAt: null };
      const newChecked = [...areaStatus.checkedItems];
      newChecked[itemIdx] = !newChecked[itemIdx];
      return { ...prev, [areaId]: { ...areaStatus, checkedItems: newChecked } };
    });
  }

  function changeValor(areaId, campoId, valor) {
    setStatus((prev) => {
      const areaStatus = prev[areaId] || { checkedItems: [], valores: {}, comentario: "", savedAt: null };
      return {
        ...prev,
        [areaId]: { ...areaStatus, valores: { ...(areaStatus.valores || {}), [campoId]: valor } },
      };
    });
  }

  function changeComentario(areaId, texto) {
    setStatus((prev) => ({
      ...prev,
      [areaId]: { ...(prev[areaId] || { checkedItems: [], valores: {}, comentario: "", isAnomalia: null, savedAt: null }), comentario: texto },
    }));
  }

  function changeAnomalia(areaId, isAnomalia) {
    setStatus((prev) => {
      const areaStatus = prev[areaId] || { checkedItems: [], valores: {}, comentario: "", isAnomalia: null, savedAt: null };
      const novo = { ...prev, [areaId]: { ...areaStatus, isAnomalia } };

      // Se confirmado como anomalia e há usuário sincronizado, registra no Supabase
      if (isAnomalia && usuario && usuario.id) {
        const area = AREAS.find((a) => a.id === areaId);
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, "0");
        const dd = String(today.getDate()).padStart(2, "0");
        supaRegistrarAnomalia({
          usuario_id: usuario.id,
          usuario_nome: `${usuario.nome} ${usuario.sobrenome}`,
          tipo_rotina: tipoRotina,
          data: `${yyyy}-${mm}-${dd}`,
          area_id: areaId,
          area_nome: area ? area.nome : String(areaId),
          observacao: areaStatus.comentario || "",
          status: "aberta",
          prioridade: "media",
          responsavel: `${usuario.nome} ${usuario.sobrenome}`,
          prazo: null,
        }).catch(async (e) => {
          console.error("Falha ao registrar anomalia:", e);
          await enqueueOffline("anomalia", {
            usuario_id: usuario.id,
            usuario_nome: `${usuario.nome} ${usuario.sobrenome}`,
            tipo_rotina: tipoRotina,
            data: `${yyyy}-${mm}-${dd}`,
            area_id: areaId,
            area_nome: area ? area.nome : String(areaId),
            observacao: areaStatus.comentario || "",
            status: "aberta",
            prioridade: "media",
            responsavel: `${usuario.nome} ${usuario.sobrenome}`,
            prazo: null,
          });
        });
      }

      return novo;
    });
  }

  // v16 — carrinhos da Linha 1: atualiza o estado do campo (OK / conclusão).
  function changeCarrinhos(areaId, novoCarrinhos) {
    setStatus((prev) => {
      const areaStatus = prev[areaId] || { checkedItems: [], valores: {}, comentario: "", savedAt: null };
      return { ...prev, [areaId]: { ...areaStatus, carrinhos: normalizarCarrinhos(novoCarrinhos) } };
    });
  }

  // v16 — registra um lote de anomalia de carrinhos: (1) guarda o lote no
  // estado do dia (persiste no localStorage pelo autosave) e (2) cria a
  // anomalia no quadro — otimista no local e, havendo usuário, no Supabase
  // (com fila offline em caso de falha, como changeAnomalia).
  async function registrarAnomaliaCarrinhos(areaId, { tipo, carros, descricao }) {
    const area = AREAS.find((a) => a.id === areaId);
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const observacao = descricaoAnomaliaCarrinhos(tipo, carros, descricao);
    const nomeUsuario = usuario ? `${usuario.nome} ${usuario.sobrenome}` : "Colaborador";
    const registro = {
      id: "C" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      tipo,
      carros: [...carros].sort((a, b) => a - b),
      descricao: observacao,
      criadoEm: Date.now(),
    };
    setStatus((prev) => {
      const areaStatus = prev[areaId] || { checkedItems: [], valores: {}, comentario: "", savedAt: null };
      const atual = normalizarCarrinhos(areaStatus.carrinhos);
      return { ...prev, [areaId]: { ...areaStatus, carrinhos: { ...atual, registros: [...atual.registros, registro] } } };
    });
    const anomaliaLocal = {
      id: "local-" + registro.id,
      usuario_id: usuario && usuario.id ? usuario.id : null,
      usuario_nome: nomeUsuario,
      tipo_rotina: tipoRotina,
      data: `${yyyy}-${mm}-${dd}`,
      area_id: areaId,
      area_nome: area ? area.nome : String(areaId),
      observacao,
      status: "aberta",
      prioridade: prioridadeAnomaliaCarrinhos(tipo),
      responsavel: nomeUsuario,
      prazo: null,
    };
    setAnomaliasHoje((prev) => [anomaliaLocal, ...prev]);
    if (usuario && usuario.id) {
      const payload = { ...anomaliaLocal };
      delete payload.id; // o id local não vai para o banco
      try {
        const rows = await supaRegistrarAnomalia(payload);
        const salvo = Array.isArray(rows) && rows[0] ? rows[0] : null;
        if (salvo && salvo.id) {
          setAnomaliasHoje((prev) => prev.map((a) => (a.id === anomaliaLocal.id ? { ...a, ...salvo } : a)));
        }
      } catch (e) {
        console.error("Falha ao registrar anomalia de carrinhos:", e);
        await enqueueOffline("anomalia", payload);
      }
    }
  }

  function saveArea(areaId) {
    setStatus((prev) => {
      const novo = {
        ...prev,
        [areaId]: { ...(prev[areaId] || { checkedItems: [], valores: {}, comentario: "", savedAt: null }), savedAt: Date.now() },
      };
      // Sincroniza com Supabase em background (sem bloquear a UI)
      if (usuario && usuario.id) {
        const s = novo[areaId];
        const area = AREAS.find((a) => a.id === areaId);
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, "0");
        const dd = String(today.getDate()).padStart(2, "0");
        supaUpsertRegistro({
          usuario_id: usuario.id,
          usuario_nome: `${usuario.nome} ${usuario.sobrenome}`,
          tipo_rotina: tipoRotina,
          data: `${yyyy}-${mm}-${dd}`,
          area_id: areaId,
          area_nome: area ? area.nome : String(areaId),
          checked_items: s.checkedItems || [],
          valores: s.valores || {},
          comentario: s.comentario || "",
        }).then(() => {
          setSyncError(null); // sucesso: limpa qualquer erro anterior exibido
        }).catch(async (e) => {
          console.error("Falha ao sincronizar com Supabase:", e);
          setSyncError(String(e && e.message ? e.message : e));
          await enqueueOffline("registro", {
            usuario_id: usuario.id,
            usuario_nome: `${usuario.nome} ${usuario.sobrenome}`,
            tipo_rotina: tipoRotina,
            data: `${yyyy}-${mm}-${dd}`,
            area_id: areaId,
            area_nome: area ? area.nome : String(areaId),
            checked_items: s.checkedItems || [],
            valores: s.valores || {},
            comentario: s.comentario || "",
          });
        });
      }
      return novo;
    });
  }

  function resetarRotina() {
    setStatus(estadoInicial(AREAS));
  }

  const openArea = AREAS.find((a) => a.id === openAreaId);

  // Verdadeiro quando qualquer modal do app está aberto — usado para esconder
  // elementos flutuantes (FAB, badge) que não devem "vazar" por cima de modais.
  const algumModalAberto = !!(
    openAreaId || reportOpen || resumoIaOpen || reportOntemOpen ||
    resetConfirm || usuarioEditando || atividadeModalOpen || pdfModalOpen
  );

  // Formata os campos estruturados preenchidos de uma área (ex: Queimador 1, Bomba de Vácuo 2...)
  // no padrão: "Queimador 1 - Temp: 127°C, Set point: 135°C"
  function formatarValoresArea(area, s) {
    const valores = (s && s.valores) || {};
    const linhas = [];
    area.itens.forEach((item) => {
      if (typeof item === "string") return;
      if (item.tipo === "carrinhos") return; // carrinhos têm linhas próprias no relatório
      // v16 — campo único do admin (numérico / seleção)
      if (!Array.isArray(item.campos)) {
        const v = valores[item.campoId];
        if (v && v.toString().trim()) {
          linhas.push(`${item.label} - ${v}${item.tipo === "number" && item.unidade ? item.unidade : ""}`);
        }
        return;
      }
      const partes = item.campos
        .map((c) => {
          const v = valores[c.id];
          if (!v || !v.toString().trim()) return null;
          const unidade = c.unidade ? c.unidade : "";
          return `${c.label}: ${v}${unidade}`;
        })
        .filter(Boolean);
      if (partes.length > 0) {
        linhas.push(`${item.label} - ${partes.join(", ")}`);
      }
    });
    return linhas;
  }

  const reportText = useMemo(() => {
    const linhas = [];
    linhas.push(`RELATÓRIO DE ROTINA DE MANUTENÇÃO — ${rotinaAtual.label.toUpperCase()}`);
    linhas.push(`Data: ${formatarDataLonga(today)}`);
    linhas.push(`Progresso geral: ${totalChecked}/${TOTAL_ITENS} itens verificados`);
    linhas.push("");

    AREAS.forEach((area, idx) => {
      const s = status[area.id] || { checkedItems: [], valores: {}, comentario: "" };
      const checked = area.itens.filter((item, i) => itemEstaCompleto(item, i, s)).length;

      if (idx > 0) linhas.push("");

      linhas.push(`*${area.nome}*: "${checked}/${area.itens.length}"`);

      const valoresFormatados = formatarValoresArea(area, s);
      valoresFormatados.forEach((linha) => linhas.push(`> ${linha}`));

      // v16 — carrinhos da Linha 1: lotes de anomalia e carros OK no relatório
      const carrinhosArea = normalizarCarrinhos(s.carrinhos);
      carrinhosArea.registros.forEach((r) => linhas.push(`> ${r.descricao}`));
      if (carrinhosArea.ok.length > 0) {
        linhas.push(`> Carrinhos OK (sem anomalia): ${formatarCarros(carrinhosArea.ok)}`);
      }

      if (s.comentario && s.comentario.trim().length > 0) {
        linhas.push(`> ${s.comentario.trim()}`);
      }
    });

    if (atividadesNaoRotineiras.length > 0) {
      linhas.push("");
      linhas.push("—————————-");
      linhas.push("Atividades Não Rotineiras realizadas");
      linhas.push("");
      atividadesNaoRotineiras.forEach((a, idx) => {
        if (idx > 0) linhas.push("");
        if (a.preventiva) {
          linhas.push(`*Preventiva — O.S. ${a.preventiva.numeroOS}*`);
        }
        if (a.descricao) {
          linhas.push(a.descricao);
        }
        if (a.preventiva && a.preventiva.descricao) {
          linhas.push(`Serviço realizado: ${a.preventiva.descricao}`);
        }
      });
    }

    linhas.push("");
    linhas.push(`Fim do relatório — gerado em ${formatarDataCurta(today)}`);
    return linhas.join("\n");
  }, [status, today, totalChecked, AREAS, rotinaAtual, TOTAL_ITENS, atividadesNaoRotineiras]);

  // Envia o relatório bruto para a IA resumir em um texto curto, corrido,
  // destacando o que fugiu do padrão e mencionando o resto de forma breve.
  async function gerarResumoIA() {
    // v16-homologacao — modo demonstração: o resumo IA usa a Edge Function
    // do Supabase, que não existe sem servidor.
    if (DEMO_MODE) {
      setResumoIaOpen(true);
      setResumoIaCarregando(false);
      setResumoIaErro("O resumo IA não funciona no modo demonstração — ele precisa do servidor (Supabase).");
      return;
    }
    setResumoIaOpen(true);
    setResumoIaCarregando(true);
    setResumoIaErro(null);
    setResumoIaTexto(null);
    setResumoIaAvisoTruncado(false);
    try {
      const nomeUsuario = usuario ? `${usuario.nome} ${usuario.sobrenome}` : "Colaborador";

      // Lista de "Área: checked/total" para a IA não precisar recalcular nada — só reproduzir.
      const areasComProgresso = AREAS.map((area) => {
        const s = status[area.id] || { checkedItems: [], valores: {} };
        const checked = area.itens.filter((item, idx) => itemEstaCompleto(item, idx, s)).length;
        return `${area.nome}: ${checked}/${area.itens.length}`;
      }).join("\n");

      const prompt = `Você vai transformar o relatório bruto de uma rotina de manutenção industrial em uma versão curta e objetiva para WhatsApp, seguindo EXATAMENTE esta estrutura, nesta ordem:

Relatório diário de manutenção
${nomeUsuario}

Áreas verificadas:
(uma linha por área, no formato "Nome da área: x/y", reproduzindo exatamente os números abaixo — não recalcule)
${areasComProgresso}

Observações e anomalias:
(texto corrido curto e objetivo — 1 a 3 frases citando especificamente qualquer observação, comentário ou valor fora do padrão presente no relatório bruto: equipamento parado ou em manutenção, temperatura/pressão fora do esperado, vazamento, atividade não rotineira registrada, etc. Se não houver nada digno de nota, escreva apenas: "Nenhuma anomalia identificada.")

Equipamentos verificados:
(uma linha por equipamento que tenha dado numérico ou status registrado no relatório bruto, no formato "→ Nome do equipamento: dado1, dado2". Use exatamente os valores do relatório bruto, sem inventar nada. Se nenhum equipamento tiver dado registrado, omita esta seção inteira, incluindo o título.)

Regras estritas:
- Cabeçalho de "Relatório diário de manutenção" até a lista de áreas deve ser enxuto, sem frases de introdução.
- Não use markdown (sem **negrito**, sem #), não use emojis.
- Cada linha de equipamento DEVE começar com "→ " (seta e espaço), nunca com "-", "*" ou "•".
- Sua resposta deve conter SOMENTE o texto final pronto para copiar e colar — nada de comentários sobre como você seguiu as instruções, nada de explicações extras.

Relatório bruto (fonte de todos os dados, incluindo observações e valores de equipamentos):
${reportText}`;

      const response = await fetch(`${SUPA_URL}/functions/v1/resumo-ia`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPA_KEY,
          "Authorization": `Bearer ${SUPA_KEY}`,
        },
        body: JSON.stringify({ prompt }),
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || `Erro na função (${response.status})`);
      }
      if (!data.texto) throw new Error("Resposta vazia da IA");

      // Limpeza defensiva: remove qualquer resíduo de "raciocínio exposto"
      // que o modelo às vezes devolve antes do texto final (linhas de checklist,
      // markdown de lista, texto entre asteriscos usado como ênfase de regra).
      const limpo = data.texto
        .split("\n")
        .filter((linha) => {
          const l = linha.trim();
          if (!l) return true; // mantém linhas em branco (separam parágrafos)
          if (/^[\*\-•]/.test(l)) return false; // linha de lista/bullet
          if (/^(NO|SIM|YES|OK)\b.*\?/i.test(l)) return false; // linha tipo "NO bullets? Yes."
          return true;
        })
        .join("\n")
        .trim();

      setResumoIaTexto(limpo || data.texto.trim());
      if (data.truncado) {
        setResumoIaAvisoTruncado(true);
      }
    } catch (e) {
      const msg = e && e.message ? e.message : "";
      if (msg.includes("503") || msg.toLowerCase().includes("overloaded") || msg.toLowerCase().includes("high demand")) {
        setResumoIaErro("O serviço de IA está sobrecarregado no momento. Isso é temporário — aguarde alguns segundos e tente novamente.");
      } else {
        setResumoIaErro(msg || "Falha ao gerar resumo. Tente novamente.");
      }
    }
    setResumoIaCarregando(false);
  }

  // ── Relatório geral em PDF (jsPDF) ───────────────────────────────────────
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfGerando, setPdfGerando] = useState(false);
  const [pdfErro, setPdfErro] = useState(null);
  const [pdfResultado, setPdfResultado] = useState(null); // { blob, nome, tamanhoMB }

  function montarPdf() {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const PW = 210, PH = 297, M = 14;
    const largUtil = PW - M * 2;
    let y = M;

    function garantirEspaco(h) {
      if (y + h > PH - M) {
        doc.addPage();
        y = M;
      }
    }
    function texto(str, tamanho, estilo, cor, recuo) {
      doc.setFont("helvetica", estilo || "normal");
      doc.setFontSize(tamanho);
      doc.setTextColor(cor[0], cor[1], cor[2]);
      const linhas = doc.splitTextToSize(String(str), largUtil - (recuo || 0));
      linhas.forEach((ln) => {
        garantirEspaco(tamanho * 0.42 + 1.5);
        doc.text(ln, M + (recuo || 0), y + tamanho * 0.35);
        y += tamanho * 0.42 + 1.2;
      });
    }
    // Cabeçalho
    const nomeUsuario = usuario ? `${usuario.nome} ${usuario.sobrenome}` : "Colaborador";
    doc.setFillColor(20, 23, 28);
    doc.rect(0, 0, PW, 26, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(`Relatório diário de manutenção - ${rotinaAtual.label}`, M, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`${formatarDataLonga(today)}  |  ${nomeUsuario}`, M, 18);
    doc.text(`Progresso geral: ${totalChecked}/${TOTAL_ITENS} itens verificados`, M, 23);
    y = 33;

    // Áreas
    AREAS.forEach((area) => {
      const s = status[area.id] || { checkedItems: [], valores: {}, comentario: "" };
      const checked = area.itens.filter((item, i) => itemEstaCompleto(item, i, s)).length;

      garantirEspaco(18);
      doc.setFillColor(244, 244, 244);
      doc.rect(M, y, largUtil, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(20, 23, 28);
      doc.text(area.nome, M + 2, y + 5);
      doc.text(`${checked}/${area.itens.length}`, M + largUtil - 2, y + 5, { align: "right" });
      y += 10;

      // Itens
      area.itens.forEach((item, i) => {
        const ok = itemEstaCompleto(item, i, s);
        const rotulo = typeof item === "string" ? item : item.label;
        texto(`${ok ? "[x]" : "[  ]"}  ${rotulo}`, 9, "normal", ok ? [40, 40, 40] : [150, 150, 150], 2);
      });

      // Valores dos equipamentos
      const valoresFmt = formatarValoresArea(area, s);
      if (valoresFmt.length > 0) {
        y += 1;
        texto("Valores registrados", 9, "bold", [217, 123, 41], 2);
        valoresFmt.forEach((ln) => texto(ln, 9, "normal", [20, 23, 28], 5));
      }

      // Observação
      if (s.comentario && s.comentario.trim().length > 0) {
        y += 1;
        texto("Observação", 9, "bold", [217, 123, 41], 2);
        texto(s.comentario.trim(), 9, "normal", [20, 23, 28], 5);
      }

      y += 4;
    });

    // Atividades não rotineiras
    if (atividadesNaoRotineiras.length > 0) {
      garantirEspaco(20);
      doc.setFillColor(20, 23, 28);
      doc.rect(M, y, largUtil, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text("Atividades Não Rotineiras realizadas", M + 2, y + 5);
      y += 11;
      atividadesNaoRotineiras.forEach((a, idx) => {
        if (a.preventiva) {
          texto(`Preventiva - O.S. ${a.preventiva.numeroOS}`, 10, "bold", [20, 23, 28], 2);
        }
        if (a.descricao) texto(a.descricao, 9, "normal", [20, 23, 28], 2);
        if (a.preventiva && a.preventiva.descricao) {
          texto(`Serviço realizado: ${a.preventiva.descricao}`, 9, "normal", [20, 23, 28], 2);
        }
        y += 4;
      });
    }

    // Rodapé com paginação
    const total = doc.getNumberOfPages();
    for (let n = 1; n <= total; n++) {
      doc.setPage(n);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(140, 140, 140);
      doc.text(`Página ${n}/${total}  -  gerado em ${formatarDataCurta(today)}`, PW / 2, PH - 6, { align: "center" });
    }
    return doc.output("blob");
  }

  async function gerarRelatorioPDF() {
    setPdfModalOpen(true);
    setPdfGerando(true);
    setPdfErro(null);
    setPdfResultado(null);
    try {
      if (!jsPDF) {
        throw new Error("Biblioteca de PDF não carregou. Verifique a internet e recarregue o app.");
      }
      const blob = montarPdf();
      const nome = `Rotina_${rotinaAtual.label}_${formatarDataCurta(today).replace(/[^0-9]/g, "-")}.pdf`;
      setPdfResultado({ blob, nome, tamanhoMB: (blob.size / (1024 * 1024)).toFixed(2) });
    } catch (e) {
      console.error("Falha ao gerar PDF:", e);
      setPdfErro(e && e.message ? e.message : "Falha ao gerar o PDF.");
    }
    setPdfGerando(false);
  }

  function baixarPdf() {
    if (!pdfResultado) return;
    const url = URL.createObjectURL(pdfResultado.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pdfResultado.nome;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function compartilharPdf() {
    if (!pdfResultado) return;
    const arquivo = new File([pdfResultado.blob], pdfResultado.nome, { type: "application/pdf" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], title: pdfResultado.nome });
        return;
      }
      baixarPdf();
    } catch (e) {
      if (e && e.name === "AbortError") return; // usuário fechou a folha de compartilhamento
      baixarPdf();
    }
  }

  function handleSendWhatsapp() {
    const encoded = encodeURIComponent(reportText);
    const base = telefone.trim()
      ? `https://wa.me/55${telefone.replace(/\D/g, "")}`
      : `https://wa.me/`;
    const url = `${base}?text=${encoded}`;
    window.open(url, "_blank");
  }

  if (!isReady) {
    return (
      <div
        className="flex min-h-full w-full items-center justify-center"
        style={{ background: p.fundo }}
      >
        <div className="flex flex-col items-center gap-3">
          <div
            className="h-8 w-8 animate-spin rounded-full"
            style={{
              border: `3px solid ${tema.accentRgbLow}`,
              borderTopColor: tema.accent,
            }}
          />
          <span className="text-[13px]" style={{ color: p.textoTerciario }}>
            Carregando rotina de hoje...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative min-h-full w-full"
      style={{ background: p.fundoGradiente, fontFamily: "'Inter', -apple-system, sans-serif" }}
    >
      {/* Modal de login */}
      {!usuario && <LoginModal onLogin={(u) => setUsuario(u)} p={p} tema={tema} precisaRecadastrar={precisaRecadastrar} />}

      {/* Tela inicial (2 opções) */}
      {usuario && telaInicial && (
        <TelaInicialModal
          usuario={usuario}
          p={p}
          tema={tema}
          onRotina={() => { setPagina("checklist"); setTelaInicial(false); }}
          onAtividades={() => { setPagina("atividades"); setTelaInicial(false); }}
        />
      )}

      {/* Menu lateral */}
      <MenuLateral
        aberto={menuAberto}
        onFechar={() => setMenuAberto(false)}
        paginaAtual={pagina}
        onNavegar={setPagina}
        usuario={usuario}
        tema={tema}
        p={p}
        onSair={() => {
          localStorage.removeItem("usuario_sessao");
          setUsuario(null);
          setPagina("checklist");
          setTelaInicial(true);
        }}
      />

      {/* Textura sutil de fundo */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.55] transition-opacity duration-300"
        style={{
          background: modoTema === "claro"
            ? `radial-gradient(circle at 12% -5%, ${tema.accentSoft}, transparent 45%), radial-gradient(circle at 90% 15%, ${tema.accentSoft2}, transparent 35%)`
            : `radial-gradient(circle at 15% 0%, ${tema.accentSoft2}, transparent 40%), radial-gradient(circle at 85% 100%, rgba(61,220,132,0.06), transparent 40%)`,
        }}
      />

      <div className="relative mx-auto flex max-w-md flex-col px-4 pb-40 pt-6">
        {/* Seletor de rotina */}
        <div
          className="mb-4 flex rounded-2xl p-1"
          style={{ background: p.superficie, border: `1px solid ${p.borda}` }}
        >
          {Object.entries(ROTINAS).map(([key, r]) => {
            const ativo = key === tipoRotina;
            const Icon = key === "mecanica" ? Wrench : key === "eletrica" ? Zap : Send;
            return (
              <button
                key={key}
                onClick={() => setTipoRotina(key)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold transition-all duration-200"
                style={{
                  background: ativo ? r.tema.gradient : "transparent",
                  color: ativo ? TOKENS.colors.surface : p.textoTerciario,
                }}
              >
                <Icon size={15} strokeWidth={2.3} />
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Header */}
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Botão hambúrguer */}
            <button
              onClick={() => setMenuAberto(true)}
              className="btn-touch flex h-11 w-11 flex-col items-center justify-center gap-1.5 rounded-xl" aria-label="Abrir menu"
              style={{ background: p.superficie, border: `1px solid ${p.borda}` }}
            >
              {[0,1,2].map((i) => (
                <span key={i} className="block h-0.5 w-4 rounded-full" style={{ background: p.textoSecundario }} />
              ))}
            </button>
            <div>
              <div
                className="font-mono text-[11px] font-medium uppercase tracking-wider transition-colors duration-300"
                style={{ color: tema.accent }}
              >
                {pagina === "hoje" ? "Hoje" : pagina === "anomalias" ? "Anomalias" : pagina === "checklist" ? `Rotina — ${rotinaAtual.label}` : pagina === "perfil" ? "Meu perfil" : pagina === "atividades" ? "Registro de atividades" : pagina === "preventivas" ? "Preventivas" : pagina === "admin" ? "Administração" : "Dashboard"}
              </div>
              <h1 className="text-[18px] font-bold leading-tight" style={{ color: p.texto }}>
                {pagina === "checklist"
                  ? (usuario ? `${saudacao}, ${usuario.nome}!` : "Checklist")
                  : pagina === "perfil" ? (usuario ? usuario.nome + " " + usuario.sobrenome : "Perfil")
                  : pagina === "atividades" ? "Biblioteca antes/depois"
                  : pagina === "preventivas" ? "Biblioteca de preventivas"
                  : pagina === "admin" ? "Configuração das rotinas"
                  : pagina === "hoje" ? "Hoje"
                  : pagina === "anomalias" ? "Quadro de anomalias"
                  : "Métricas gerais"}
              </h1>
              <p className="mt-0.5 text-[12px]" style={{ color: p.textoTerciario }}>
                {formatarDataLonga(today)}
              </p>
            </div>
          </div>

          {/* Avatar no topo direito */}
          <button
            onClick={() => setPagina("perfil")}
            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl"
            style={{ background: tema.accentSoft, border: `1.5px solid ${tema.accentBorder}` }}
          >
            <span className="text-[15px] font-bold" style={{ color: tema.accent }}>
              {(usuario && usuario.nome ? usuario.nome[0].toUpperCase() : "?") || "?"}
            </span>
          </button>
        </div>

        {/* Resumo do dia anterior (só no checklist) */}
        {/* v16-homologacao — selo do modo demonstração */}
        {DEMO_MODE && (
          <div className="mb-4 rounded-xl px-3 py-2" style={{ background: tema.accentSoft, border: `1px solid ${tema.accentBorder}`, backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}>
            <p className="text-[12px] font-medium" style={{ color: tema.accent }}>
              Modo demonstração — sem login. Os dados ficam só neste aparelho e não são sincronizados.
            </p>
          </div>
        )}
        {pagina === "checklist" && (resumoDiaAnterior.mecanica || resumoDiaAnterior.eletrica) && (
          <div
            className="mb-4 rounded-xl px-3 py-2"
            style={{ background: p.superficie, border: `1px solid ${p.borda}` }}
          >
            <p className="mb-1 text-[10px] font-medium uppercase tracking-wide" style={{ color: p.textoTerciario }}>Ontem</p>
            <div className="flex flex-col gap-0.5">
              {resumoDiaAnterior.mecanica && (
                <p className="text-[12px]" style={{ color: p.textoSecundario }}>
                  <span style={{ color: TEMAS.mecanica.accent }}>Mecânica</span>{" "}
                  — {resumoDiaAnterior.mecanica.concluidos}/{resumoDiaAnterior.mecanica.total} itens ({resumoDiaAnterior.mecanica.percentual}%)
                </p>
              )}
              {resumoDiaAnterior.eletrica && (
                <p className="text-[12px]" style={{ color: p.textoSecundario }}>
                  <span style={{ color: TEMAS.eletrica.accent }}>Elétrica</span>{" "}
                  — {resumoDiaAnterior.eletrica.concluidos}/{resumoDiaAnterior.eletrica.total} itens ({resumoDiaAnterior.eletrica.percentual}%)
                </p>
              )}
            </div>
          </div>
        )}

        {loadError && pagina === "checklist" && (
          <p className="mb-3 text-[11px] font-medium" style={{ color: p.alerta }}>
            ⚠ Não foi possível carregar o progresso ({loadError}).
          </p>
        )}

        {pagina === "checklist" && usuario && !usuario.id && (
          <div className="mb-3 rounded-xl px-3 py-2" style={{ background: p.alertaSoft, border: `1px solid ${p.alerta}40` }}>
            <p className="text-[11.5px] font-medium" style={{ color: p.alerta }}>
              ⚠ Seu progresso está salvo só neste celular — não aparecerá no Dashboard nem para outros usuários. Saia e entre novamente para sincronizar com a nuvem.
            </p>
          </div>
        )}

        {syncError && pagina === "checklist" && (
          <p className="mb-3 text-[11px] font-medium" style={{ color: p.alerta }}>
            ⚠ Falha ao sincronizar com o servidor ({syncError}). Seus dados estão salvos localmente.
          </p>
        )}

        {/* Telas */}
        {pagina === "admin" && (
          <PaginaAdmin usuario={usuario} p={p} tema={tema} />
        )}

        {pagina === "preventivas" && (
          <PaginaPreventivas p={p} tema={tema} />
        )}

        {pagina === "atividades" && usuario && (
          <PaginaAtividades usuario={usuario} p={p} tema={tema} />
        )}

        {pagina === "perfil" && (
          <TelaPerfil
            usuario={usuario}
            onAtualizarUsuario={setUsuario}
            tema={tema}
            p={p}
            modoTema={modoTema}
            onMudarModoTema={setModoTema}
          />
        )}
        {pagina === "hoje" && (
          <TodayScreen
            p={p}
            tema={tema}
            usuario={usuario}
            today={today}
            overallProgress={overallProgress}
            totalChecked={totalChecked}
            totalItens={TOTAL_ITENS}
            areasSalvas={areasSalvas}
            totalAreas={AREAS.length}
            registrosHoje={registrosHoje}
            anomalias={anomaliasHoje}
            carrinhosHoje={tipoRotina === "mecanica" && status[7] ? status[7].carrinhos : null}
            onIrParaChecklist={() => setPagina("checklist")}
            onIrParaAnomalias={() => setPagina("anomalias")}
            onIrParaDashboard={() => setPagina("dashboard")}
          />
        )}
        {pagina === "anomalias" && (
          <AnomalyBoard
            p={p}
            tema={tema}
            anomalias={anomaliasHoje}
            usuarios={usuariosLista}
            onAtualizar={atualizarAnomaliaApp}
          />
        )}
        {pagina === "dashboard" && (
          <TelaDashboard
            tema={tema}
            today={today}
            usuario={usuario}
            onEditarUsuario={(u) => setUsuarioEditando(u)}
            refreshKey={dashboardRefreshKey}
            p={p}
          />
        )}
        {usuarioEditando && (
          <ModalEditarUsuario
            usuarioAlvo={usuarioEditando}
            onClose={() => setUsuarioEditando(null)}
            onSalvo={(atualizado) => {
              setUsuarioEditando(null);
              // Se o admin editou o próprio usuário, atualiza a sessão local também
              if (usuario && usuario.id === atualizado.id) {
                const novoUsuario = { ...usuario, nome: atualizado.nome, sobrenome: atualizado.sobrenome };
                localStorage.setItem("usuario_sessao", JSON.stringify(novoUsuario));
                setUsuario(novoUsuario);
              }
              setDashboardRefreshKey((k) => k + 1);
            }}
            tema={tema}
            p={p}
          />
        )}
        {pagina === "checklist" && (<>
          {/* Indicador de save + botão reiniciar */}
          <div className="mb-2 flex items-center justify-between">
            <span
              className="flex items-center gap-1.5 text-[10.5px] font-medium"
              style={{
                color: saveState === "error" ? p.alerta : saveState === "saving" ? p.textoTerciario : saveState === "saved" ? p.sucesso : p.textoTerciario,
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: saveState === "error" ? TOKENS.colors.danger : saveState === "saving" ? p.textoTerciario : saveState === "saved" ? p.sucesso : p.textoTerciario }} />
              {saveState === "error" ? "Falha ao salvar" : saveState === "saving" ? "Salvando..." : saveState === "saved" ? "Progresso salvo" : "Pronto"}
            </span>
            <button onClick={() => setResetConfirm(true)} className="text-[10.5px] font-medium underline" style={{ color: p.textoTerciario }}>
              Reiniciar rotina
            </button>
          </div>

          {/* Painel de progresso geral */}
          <div
            className="mb-5 flex items-center gap-4 rounded-2xl p-4"
            style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 2px 8px rgba(23,23,23,0.06)" : "none", backdropFilter: p.vidro, WebkitBackdropFilter: p.vidro }}
          >
            <ProgressRing progress={overallProgress} size={56} stroke={5} color={tema.accent} track={p === PALETA.claro ? "rgba(23,23,23,0.08)" : "rgba(255,255,255,0.08)"} />
            <div className="flex-1">
              <div className="font-mono text-[18px] font-bold tabular-nums" style={{ color: p.texto }}>
                {totalChecked}/{TOTAL_ITENS}
                <span className="ml-1.5 font-sans text-[12px] font-normal" style={{ color: p.textoTerciario }}>itens verificados</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-[11.5px]" style={{ color: p.textoSecundario }}>
                <span className="flex items-center gap-1"><CheckCircle2 size={12} style={{ color: p.sucesso }} />{areasSalvas} áreas concluídas</span>
                <span className="flex items-center gap-1"><MessageSquarePlus size={12} style={{ color: tema.accent }} />{areasComObservacao} c/ observações</span>
                {contarAnomaliasAbertas(anomaliasHoje) > 0 && (
                  <span className="flex items-center gap-1 font-semibold" style={{ color: TOKENS.colors.danger }}><AlertTriangle size={12} />{contarAnomaliasAbertas(anomaliasHoje)} anomalia(s) aberta(s)</span>
                )}
              </div>
            </div>
          </div>

        {/* v16 — busca de áreas na rotina */}
        {AREAS.length > 0 && (
          <div className="mb-3">
            <input
              type="search"
              value={buscaArea}
              onChange={(e) => setBuscaArea(e.target.value)}
              placeholder="Buscar área… (ex.: Linha 1, Chiller)"
              aria-label="Buscar área na rotina"
              className="w-full rounded-xl px-3 py-2.5 text-[14px] outline-none"
              style={{ background: p.superficie, border: `1px solid ${p.borda}`, color: p.texto }}
            />
            {buscaArea.trim() && areasFiltradas.length === 0 && (
              <p className="mt-2 text-[12.5px]" style={{ color: p.textoSecundario }}>Nenhuma área com esse nome.</p>
            )}
          </div>
        )}

        {/* Grid de áreas */}
        {areasFiltradas.length === 0 ? (
          buscaArea.trim() ? null : (
          <div
            className="flex flex-col items-center gap-3 rounded-2xl px-6 py-12 text-center"
            style={{ background: p.superficie, border: `1px dashed ${p.bordaForte}` }}
          >
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl"
              style={{ background: tema.accentSoft, color: tema.accent }}
            >
              <Send size={22} strokeWidth={2} />
            </div>
            <div>
              <h3 className="mb-1 text-[15px] font-semibold" style={{ color: p.texto }}>Checklist em construção</h3>
              <p className="text-[13px]" style={{ color: p.textoSecundario }}>
                A rotina de Start up ainda não tem itens cadastrados. Em breve.
              </p>
            </div>
          </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {areasFiltradas.map((area) => (
              <AreaCard
                key={area.id}
                area={area}
                status={status[area.id]}
                onOpen={setOpenAreaId}
                tema={tema}
                p={p}
                anomaliasAbertas={anomaliasPorArea[area.id] || 0}
              />
            ))}
          </div>
        )}
        </>)}
      </div>

      {/* Botões flutuantes — só no checklist */}
      {pagina === "checklist" && (
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-md flex-col gap-2 px-4 pb-5">

        <div className="flex gap-2">
          <button
            onClick={gerarRelatorioPDF}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-4 text-[14px] font-semibold shadow-2xl transition-all active:scale-[0.98] duration-300"
            style={{
              background: tema.gradient,
              color: TOKENS.colors.surface,
              boxShadow: `0 8px 30px ${tema.glow}`,
            }}
          >
            <FileText size={18} strokeWidth={2.3} />
            Relatório PDF
          </button>

          <button
            onClick={gerarResumoIA}
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-lg transition-all active:scale-[0.98]"
            style={{
              background: "rgba(45,212,191,0.1)",
              color: "#1F9A8A",
              border: "1px solid rgba(45,212,191,0.35)",
            }}
            title="Relatório IA"
          >
            <Zap size={20} strokeWidth={2.3} />
          </button>

        </div>

        {/* Botão "Ontem" — aparece sempre (carregando ou com dados) */}
        {(carregandoOntem || reportTextOntem) && (
          <button
            onClick={() => !carregandoOntem && setReportOntemOpen(true)}
            disabled={carregandoOntem}
            className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[13px] font-medium shadow-lg transition-all active:scale-[0.98]"
            style={{
              background: p.superficie,
              color: carregandoOntem ? p.textoTerciario : p.textoSecundario,
              border: `1px solid ${p.borda}`,
            }}
          >
            <Circle size={13} strokeWidth={2} />
            {carregandoOntem ? "Buscando relatório de ontem..." : "Ver relatório de ontem (todos os usuários)"}
          </button>
        )}
      </div>
      )}

      {/* Botão flutuante (FAB) — Adicionar Atividade não Rotineira */}
      {MOSTRAR_FAB_NAO_ROTINEIRA && pagina === "checklist" && !algumModalAberto && (
        <>
          {/* Overlay invisível: toque fora recolhe o FAB sem abrir o modal */}
          {fabAtividadeExpandido && (
            <div
              className="fixed inset-0 z-40"
              onClick={() => setFabAtividadeExpandido(false)}
            />
          )}
          <button
            onClick={() => {
              if (fabAtividadeExpandido) {
                setAtividadeModalOpen(true);
                setFabAtividadeExpandido(false);
              } else {
                setFabAtividadeExpandido(true);
              }
            }}
            className="fixed z-50 flex items-center gap-2 overflow-hidden rounded-full shadow-2xl transition-all duration-300 ease-out active:scale-[0.96]"
            style={{
              right: "16px",
              bottom: "168px",
              height: "56px",
              width: fabAtividadeExpandido ? "auto" : "56px",
              paddingLeft: fabAtividadeExpandido ? "20px" : "0",
              paddingRight: fabAtividadeExpandido ? "22px" : "0",
              background: "linear-gradient(135deg, #D97706, #B45309)",
              boxShadow: "0 10px 28px rgba(217,119,6,0.45)",
            }}
          >
            <span className="flex h-full shrink-0 items-center justify-center" style={{ width: "56px", marginLeft: fabAtividadeExpandido ? "-20px" : "0" }}>
              <PlusCircleIcon size={24} strokeWidth={2.3} color={TOKENS.colors.surface} />
            </span>
            <span
              className="whitespace-nowrap text-[14px] font-semibold text-white transition-opacity duration-200"
              style={{ opacity: fabAtividadeExpandido ? 1 : 0, display: fabAtividadeExpandido ? "inline" : "none" }}
            >
              Adicionar Atividade não Rotineira
            </span>
          </button>
          {atividadesNaoRotineiras.length > 0 && !fabAtividadeExpandido && (
            <span
              className="fixed flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[12px] font-bold text-white"
              style={{
                right: "12px",
                bottom: "212px",
                zIndex: 60,
                background: TOKENS.colors.danger,
                boxShadow: "0 2px 6px rgba(220,38,38,0.5)",
                border: `2px solid ${p.fundo}`,
                pointerEvents: "none",
              }}
            >
              {atividadesNaoRotineiras.length}
            </span>
          )}
        </>
      )}

      {/* Modais */}
      {openArea && status[openArea.id] && (
        <AreaModal
          area={openArea}
          status={status[openArea.id]}
          onClose={() => setOpenAreaId(null)}
          onToggleItem={toggleItem}
          onChangeValor={changeValor}
          onChangeComentario={changeComentario}
          onSetAnomalia={changeAnomalia}
          onSave={saveArea}
          tema={tema}
          p={p}
          onChangeCarrinhos={changeCarrinhos}
          onConfirmarAnomaliaCarrinhos={registrarAnomaliaCarrinhos}
        />
      )}

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
          style={{ background: "rgba(0,0,0,0.55)" }}
          onClick={() => { if (!pdfGerando) setPdfModalOpen(false); }}
        >
          <div
            className="w-full max-w-md rounded-t-3xl p-6 sm:rounded-3xl"
            style={{ background: p.superficie, color: p.texto, border: `1px solid ${p.borda}`, backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Relatório em PDF</h3>
              {!pdfGerando && (
                <button onClick={() => setPdfModalOpen(false)} style={{ color: p.textoSecundario }}>
                  <X size={20} />
                </button>
              )}
            </div>

            {pdfGerando && (
              <div className="flex flex-col items-center gap-3 py-6">
                <div
                  className="h-8 w-8 animate-spin rounded-full"
                  style={{ border: `3px solid ${tema.accentRgbLow}`, borderTopColor: tema.accent }}
                />
                <p className="text-[13px]" style={{ color: p.textoSecundario }}>
                  Gerando PDF…
                </p>
              </div>
            )}

            {!pdfGerando && pdfErro && (
              <div className="py-2">
                <p className="mb-4 text-[13px]" style={{ color: TOKENS.colors.danger }}>{pdfErro}</p>
                <button
                  onClick={gerarRelatorioPDF}
                  className="w-full rounded-2xl py-3 text-[14px] font-semibold"
                  style={{ background: tema.gradient, color: TOKENS.colors.surface }}
                >
                  Tentar novamente
                </button>
              </div>
            )}

            {!pdfGerando && pdfResultado && (
              <div className="py-2">
                <p className="mb-1 text-[13px] font-medium">{pdfResultado.nome}</p>
                <p className="mb-4 text-[12px]" style={{ color: p.textoSecundario }}>
                  Tamanho: {pdfResultado.tamanhoMB} MB (limite 5 MB)
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={compartilharPdf}
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-[14px] font-semibold"
                    style={{ background: tema.gradient, color: TOKENS.colors.surface }}
                  >
                    <Send size={16} /> Compartilhar
                  </button>
                  <button
                    onClick={baixarPdf}
                    className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[14px] font-medium"
                    style={{ background: p.superficieAlt, color: p.texto, border: `1px solid ${p.borda}` }}
                  >
                    <Download size={16} /> Baixar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        reportText={reportText}
        onSendWhatsapp={handleSendWhatsapp}
        telefone={telefone}
        setTelefone={setTelefone}
        p={p}
      />

      {/* Modal relatório do dia anterior */}
      {reportOntemOpen && reportTextOntem && (
        <ReportModal
          open={reportOntemOpen}
          onClose={() => setReportOntemOpen(false)}
          reportText={reportTextOntem}
          onSendWhatsapp={() => {
            const encoded = encodeURIComponent(reportTextOntem);
            const url = telefone
              ? `https://wa.me/55${telefone.replace(/\D/g, "")}?text=${encoded}`
              : `https://wa.me/?text=${encoded}`;
            window.open(url, "_blank");
          }}
          telefone={telefone}
          setTelefone={setTelefone}
          p={p}
        />
      )}

      {/* Modal resumo com IA */}
      <ResumoIaModal
        open={resumoIaOpen}
        onClose={() => setResumoIaOpen(false)}
        carregando={resumoIaCarregando}
        erro={resumoIaErro}
        texto={resumoIaTexto}
        onTentarNovamente={gerarResumoIA}
        telefone={telefone}
        setTelefone={setTelefone}
        avisoTruncado={resumoIaAvisoTruncado}
        p={p}
      />

      {/* Modal de atividade não rotineira */}
      {atividadeModalOpen && (
        <ModalAtividadeNaoRotineira
          onClose={() => setAtividadeModalOpen(false)}
          onConfirmar={handleConfirmarAtividade}
          tema={tema}
          p={p}
          usuario={usuario}
          atividades={atividadesNaoRotineiras}
        />
      )}

      {resetConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: p.overlay, backdropFilter: "blur(4px)" }}
          onClick={() => setResetConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl p-5"
            style={{ background: p.superficie, border: `1px solid ${p.borda}`, boxShadow: p === PALETA.claro ? "0 16px 48px rgba(23,23,23,0.2)" : "none", backdropFilter: p.vidroForte, WebkitBackdropFilter: p.vidroForte }}
          >
            <div className="mb-3 flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{ background: p.alertaSoft, color: TOKENS.colors.danger }}
              >
                <AlertTriangle size={17} />
              </div>
              <h3 className="text-[15px] font-semibold" style={{ color: p.texto }}>
                Reiniciar rotina {rotinaAtual.label.toLowerCase()} de hoje?
              </h3>
            </div>
            <p className="mb-4 text-[13px] leading-relaxed" style={{ color: p.textoSecundario }}>
              Todos os itens marcados e observações de hoje na rotina <strong>{rotinaAtual.label.toLowerCase()}</strong> serão apagados. A outra rotina não é afetada. Essa ação não pode ser desfeita.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setResetConfirm(false)}
                className="flex-1 rounded-xl py-2.5 text-[13px] font-medium"
                style={{ background: p.superficieAlt, color: p.textoSecundario }}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  resetarRotina();
                  setResetConfirm(false);
                }}
                className="flex-1 rounded-xl py-2.5 text-[13px] font-semibold"
                style={{ background: TOKENS.colors.danger, color: "white" }}
              >
                Reiniciar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MaintenanceApp;
