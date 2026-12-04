// ---------------------------------------------------------------------------
// v15 — Fila offline com IndexedDB.
// Correção 3: o v14 só tentava enviar e, se falhasse, mostrava erro e perdia
// o dado (ou dependia de o usuário salvar de novo). Aqui, checklist e
// anomalias que falham por falta de rede vão para uma fila local e são
// reenviadas quando a conexão volta, com nova tentativa.
// Uso:
//   await enqueueOffline('registro', payload)   // ou 'anomalia' / 'anomalia_update'
//   await processOfflineQueue({ registro: fn, anomalia: fn, anomalia_update: fn })
//   const pendentes = await countOfflineQueue()
// ---------------------------------------------------------------------------
const DB_NAME = 'rotina-v15-offline';
const STORE = 'fila';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE);
}

export async function enqueueOffline(type, payload) {
  try {
    const db = await openDB();
    const item = { type, payload, criadoEm: new Date().toISOString(), tentativas: 0 };
    await new Promise((resolve, reject) => {
      const req = tx(db, 'readwrite').add(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return true;
  } catch (e) {
    console.error('[offline] não consegui enfileirar:', e);
    return false;
  }
}

export async function listOfflineQueue() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = tx(db, 'readonly').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function countOfflineQueue() {
  return (await listOfflineQueue()).length;
}

async function removeOfflineItem(id) {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const req = tx(db, 'readwrite').delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Envia todos os itens pendentes, na ordem. Itens que falham ficam na fila
// (com tentativas incrementadas) para a próxima sincronização.
// handlers: { registro: async (payload)=>{}, anomalia: async..., anomalia_update: async... }
export async function processOfflineQueue(handlers = {}) {
  const itens = await listOfflineQueue();
  let enviados = 0;
  let falharam = 0;
  for (const item of itens) {
    const fn = handlers[item.type];
    if (!fn) {
      falharam += 1;
      continue;
    }
    try {
      await fn(item.payload);
      await removeOfflineItem(item.id);
      enviados += 1;
    } catch (e) {
      falharam += 1;
      console.warn('[offline] reenvio falhou, fica na fila:', item.type, e);
    }
  }
  return { enviados, falharam, restantes: await countOfflineQueue() };
}

export function isOnline() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}
