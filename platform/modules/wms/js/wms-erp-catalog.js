// =============================================================
// WmsErpCatalog — produtos, saldos e clientes do ERP dentro do WMS
// -------------------------------------------------------------
// • Produtos do ERP (~19 mil) ficam num catálogo local no navegador
//   (IndexedDB), porque não cabem no localStorage (~5 MB).
//   Alimentado pelo botão "Sincronizar Produtos" (Configurações →
//   Integrações) e lido pelo Cadastro de Produtos e pela Consulta
//   de Estoque.
// • Saldo ERP: o MaxData informa saldo por PRODUTO (sem endereço).
//   - Exibido como "Saldo ERP" informativo.
//   - Carga inicial: vira saldo "SEM ENDEREÇO" (= saldo ERP − saldo
//     já endereçado no WMS), distribuído depois pela Transferência
//     de Endereço com origem "SEM ENDEREÇO".
// • Clientes do ERP → Cadastro de Clientes do WMS (wms_cadastros).
// Edições locais do WMS (curva ABC, lote, validade, EAN...) são
// preservadas: a sincronização só sobrescreve os campos do ERP.
// =============================================================
window.WmsErpCatalog = (function () {
    'use strict';

    const DB_VERSION   = 1;
    const ST_PROD      = 'produtos';
    const ST_SEM       = 'semEndereco';
    const ST_META      = 'meta';
    const SEM_ENDERECO = 'SEM ENDEREÇO';
    const CAD_KEY      = 'wms_cadastros';   // mesma chave usada por cadastros.js

    let _dbPromise = null;
    let _lastDbKey = null;
    let _cache     = null;   // array de produtos em memória (invalidado a cada sync)

    // ─── Infra IndexedDB ─────────────────────────────────────────
    function _empSuf() {
        return (window.WmsFilial && typeof window.WmsFilial.getEmpSuffix === 'function') ? window.WmsFilial.getEmpSuffix() : '';
    }
    function _suffix() {
        if (window.getTenantSuffix && window.getTenantSuffix()) return window.getTenantSuffix();
        try {
            const s = JSON.parse(sessionStorage.getItem('parreira_session') || 'null');
            const t = s?.tenant || s?.tenantId;
            if (t) return '_' + String(t).replace('_hml', '');
        } catch (_) {}
        return '_centralpecas';
    }

    function _open() {
        const dbKey = 'wms_erp_catalog' + _suffix() + _empSuf();
        if (_dbPromise && _lastDbKey === dbKey) return _dbPromise;
        _lastDbKey = dbKey;
        _cache = null;
        _dbPromise = new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) { reject(new Error('IndexedDB indisponível neste navegador.')); return; }
            const req = indexedDB.open(dbKey, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(ST_PROD)) {
                    const s = db.createObjectStore(ST_PROD, { keyPath: 'sku' });
                    s.createIndex('codigoFab', 'codigoFab', { unique: false });
                    s.createIndex('ean', 'ean', { unique: false });
                }
                if (!db.objectStoreNames.contains(ST_SEM))  db.createObjectStore(ST_SEM,  { keyPath: 'sku' });
                if (!db.objectStoreNames.contains(ST_META)) db.createObjectStore(ST_META, { keyPath: 'k' });
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror   = () => { _dbPromise = null; reject(req.error); };
        });
        return _dbPromise;
    }

    const _req  = (r)  => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const _done = (tx) => new Promise((res, rej) => {
        tx.oncomplete = () => res();
        tx.onerror    = () => rej(tx.error);
        tx.onabort    = () => rej(tx.error || new Error('Transação abortada.'));
    });
    const _norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

    // ─── Helpers Nuvem (Firestore em chunks < 1 MB) ───────────────
    let _hydratePromise = null;
    function _tenantId() {
        try {
            if (window.ParreiraAuth && ParreiraAuth.getSessao) {
                const s = ParreiraAuth.getSessao();
                if (s?.tenantId || s?.tenant) return String(s.tenantId || s.tenant).replace('_hml', '');
            }
        } catch (_) {}
        try {
            const p = JSON.parse(sessionStorage.getItem('parreira_session') || 'null');
            if (p?.tenantId || p?.tenant) return String(p.tenantId || p.tenant).replace('_hml', '');
        } catch (_) {}
        const m = (typeof location !== 'undefined' ? location.pathname : '').match(/\/wms(?:-coletor)?\/([^\/]+)/);
        if (m && !/\.html?$/i.test(m[1])) return String(m[1]).replace('_hml', '');
        return 'centralpecas';
    }
    function _db() {
        return (typeof firebase !== 'undefined' && firebase.firestore) ? firebase.firestore() : null;
    }
    async function _writeChunks(colRef, prefix, items, chunkSize, mapFn, extraMeta = {}) {
        const list = Array.isArray(items) ? items : [];
        const chunks = [];
        for (let i = 0; i < list.length; i += chunkSize) {
            chunks.push(list.slice(i, i + chunkSize).map(mapFn));
        }
        const updatedAt = new Date().toISOString();
        const metaRef = colRef.doc(prefix ? `${prefix}_meta` : 'meta');
        const oldMeta = await metaRef.get().catch(() => null);
        const oldChunks = oldMeta?.exists ? Number(oldMeta.data()?.chunks || 0) : 0;

        // Grava em lotes de 4 chunks paralelos para não sobrecarregar o navegador
        for (let i = 0; i < chunks.length; i += 4) {
            await Promise.all(chunks.slice(i, i + 4).map((arr, j) => {
                const idx = i + j;
                const docId = prefix ? `${prefix}_chunk_${idx}` : `chunk_${idx}`;
                return colRef.doc(docId).set({ items: arr, idx, updatedAt });
            }));
        }
        await metaRef.set({ total: list.length, chunks: chunks.length, updatedAt, ...extraMeta });
        // Remove chunks sobressalentes caso a base tenha diminuído
        for (let k = chunks.length; k < oldChunks; k++) {
            const docId = prefix ? `${prefix}_chunk_${k}` : `chunk_${k}`;
            colRef.doc(docId).delete().catch(() => {});
        }
        return { total: list.length, chunks: chunks.length, updatedAt };
    }
    async function _readChunks(colRef, prefix, metaData) {
        const totalChunks = Number(metaData?.chunks || 0);
        if (!totalChunks) return [];
        const all = [];
        for (let i = 0; i < totalChunks; i += 4) {
            const batch = [];
            for (let j = i; j < Math.min(i + 4, totalChunks); j++) {
                const docId = prefix ? `${prefix}_chunk_${j}` : `chunk_${j}`;
                batch.push(colRef.doc(docId).get());
            }
            const snaps = await Promise.all(batch);
            for (const s of snaps) {
                if (s.exists && Array.isArray(s.data()?.items)) all.push(...s.data().items);
            }
        }
        return all;
    }

    async function _getAll(store) {
        const db = await _open();
        return _req(db.transaction(store).objectStore(store).getAll());
    }
    async function _produtos() {
        if (!_cache) _cache = await _getAll(ST_PROD);
        return _cache;
    }
    async function getMeta(k) {
        const db = await _open();
        const r  = await _req(db.transaction(ST_META).objectStore(ST_META).get(k));
        return r ? r.v : null;
    }
    async function _setMeta(k, v) {
        const db = await _open();
        const tx = db.transaction(ST_META, 'readwrite');
        tx.objectStore(ST_META).put({ k, v });
        return _done(tx);
    }

    // ─── Produtos ────────────────────────────────────────────────
    /** GET /v2/product → registro do catálogo. SKU = ID do produto no MaxData (o mesmo usado nas NFs de entrada). */
    function mapProduct(raw, syncId) {
        return {
            sku:            String(raw.id),
            codigoErp:      raw.id,
            descricao:      String(raw.descricao || '').trim(),
            codigoFab:      String(raw.codigoFab || '').trim(),
            grupo:          raw.grupo || '',
            subGrupo:       raw.subGrupo || '',
            fabricante:     raw.fabricante || '',
            unidade:        raw.un || 'UN',
            pesoBruto:      Number(raw.peso || 0),
            pesoLiquido:    Number(raw.pesoLiq || 0),
            altura:         Number(raw.altura || 0),
            largura:        Number(raw.largura || 0),
            profundidade:   Number(raw.comprimento || 0),
            estoqueMinimo:  Number(raw.estoqueMinimo || 0),
            saldoErp:       Number(raw.estoqueDisponivel ?? raw.disponivel ?? raw.estoque ?? 0),
            reservadoErp:   (raw.estoqueReservado ?? raw.reservado ?? raw.qtReservada) != null ? Number(raw.estoqueReservado ?? raw.reservado ?? raw.qtReservada) : null,
            bloqueadoErp:   (raw.estoqueBloqueado ?? raw.bloqueado ?? raw.qtBloqueada) != null ? Number(raw.estoqueBloqueado ?? raw.bloqueado ?? raw.qtBloqueada) : null,
            localizadorErp: raw.localizador || '',
            empIdErp:       raw.empId ?? null,
            ativo:          !(raw.desativado === true || raw.desativado === 'true'),
            _busca:         _norm([raw.id, raw.codigoFab, raw.descricao, raw.fabricante, raw.aplicacao].join(' ')),
            _source:        'maxdata',
            _syncId:        syncId,
            _syncedAt:      new Date().toISOString()
        };
    }

    async function _defaultFetchJson(path, params) {
        if (!window.WmsMaxdataAuth) throw new Error('Integração MaxData não carregada.');
        const r = await window.WmsMaxdataAuth.fetch(window.WmsMaxdataAuth.buildUrl(path, params), {
            method: 'GET', signal: AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined
        });
        if (!r.ok) throw new Error(`GET /${path}: HTTP ${r.status}`);
        return r.json();
    }

    async function _withRetry(fn, tentativas = 3) {
        let ultimo;
        for (let i = 0; i < tentativas; i++) {
            try { return await fn(); } catch (e) { ultimo = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
        }
        throw ultimo;
    }

    /**
     * Baixa todos os produtos do ERP (GET /v2/product paginado) para o catálogo local.
     * opts.fetchJson(path, params) → JSON (padrão: WmsMaxdataAuth). opts.onLog(tipo, msg). opts.onProgress(salvos, total).
     */
    async function syncProducts(opts = {}) {
        const log       = opts.onLog || ((t, m) => console.log('[WmsErpCatalog]', m));
        const fetchJson = opts.fetchJson || _defaultFetchJson;
        const limit     = opts.limit || 500;
        const syncId    = 'S' + Date.now();
        const inicio    = Date.now();
        let page = 1, pages = 1, total = 0, salvos = 0, novos = 0;

        log('info', '📦 Sincronizando produtos do ERP para o catálogo do WMS...');
        while (true) {
            const data  = await _withRetry(() => fetchJson('product', { page, limit }));
            const items = Array.isArray(data) ? data : (data.docs || data.data || []);
            if (page === 1) {
                total = Number(data.total || items.length);
                pages = Math.max(1, Math.ceil(total / limit));
                log('info', `${total.toLocaleString('pt-BR')} produtos no ERP — ${pages} página(s).`);
            }
            if (!items.length) break;

            const db = await _open();
            const tx = db.transaction(ST_PROD, 'readwrite');
            const st = tx.objectStore(ST_PROD);
            for (const raw of items) {
                if (!raw || raw.id == null) continue;
                const rec = mapProduct(raw, syncId);
                const g = st.get(rec.sku);
                g.onsuccess = () => {
                    const prev = g.result;
                    if (!prev) novos++;
                    st.put(prev ? { ...prev, ...rec } : rec);   // preserva campos editados no WMS
                };
            }
            await _done(tx);
            salvos += items.length;

            if (opts.onProgress) { try { opts.onProgress(salvos, total); } catch (_) {} }
            if (page % 5 === 0 || page >= pages) log('info', `Página ${page}/${pages} — ${salvos.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} produtos`);
            if (page >= pages || items.length < limit) break;
            page++;
        }

        // Remove o que sumiu do ERP — só se a sincronização veio completa
        let removidos = 0;
        if (total > 0 && salvos >= total * 0.98) {
            const db  = await _open();
            const tx  = db.transaction(ST_PROD, 'readwrite');
            const cur = tx.objectStore(ST_PROD).openCursor();
            cur.onsuccess = () => {
                const c = cur.result;
                if (!c) return;
                if (c.value._source === 'maxdata' && c.value._syncId !== syncId) { c.delete(); removidos++; }
                c.continue();
            };
            await _done(tx);
        }

        _cache = null;
        await _setMeta('lastSync', { at: new Date().toISOString(), total: salvos });
        const dur = ((Date.now() - inicio) / 1000).toFixed(1);
        log('success', `✅ ${salvos.toLocaleString('pt-BR')} produtos no catálogo do WMS (${novos} novos, ${removidos} removidos) em ${dur}s.`);
        // Publica catálogo na nuvem em chunks para todos os computadores e coletores
        try {
            const pub = await pushCatalogCloud({ onLog: log });
            if (pub) await _setMeta('cloudHydrate', { at: pub.updatedAt, total: pub.total });
        } catch (e) {
            log('warning', `⚠️ Catálogo salvo localmente, mas falha ao publicar na nuvem: ${e.message}`);
        }
        try { window.dispatchEvent(new CustomEvent('wms:catalogo-atualizado', { detail: { total: salvos } })); } catch (_) {}
        return { added: novos, updated: salvos - novos, errors: 0, total: salvos, removed: removidos, duration: dur };
    }

    async function count() {
        const db = await _open();
        return _req(db.transaction(ST_PROD).objectStore(ST_PROD).count());
    }

    async function get(sku) {
        if (sku == null || sku === '') return null;
        const db = await _open();
        return (await _req(db.transaction(ST_PROD).objectStore(ST_PROD).get(String(sku)))) || null;
    }

    /** Busca paginada. Todos os termos precisam aparecer em SKU, ref. fabricante, descrição, fabricante ou aplicação. */
    async function list({ search = '', page = 1, pageSize = 50, somenteComSaldo = false } = {}) {
        const termos = _norm(search).split(/\s+/).filter(Boolean);
        const todos  = await _produtos();
        const filtrados = todos.filter(p =>
            (!somenteComSaldo || Number(p.saldoErp) > 0) &&
            termos.every(t => (p._busca || '').includes(t)));
        filtrados.sort((a, b) => String(a.descricao).localeCompare(String(b.descricao), 'pt-BR'));
        const pages = Math.max(1, Math.ceil(filtrados.length / pageSize));
        const pg    = Math.min(Math.max(1, page), pages);
        return { total: filtrados.length, page: pg, pages, pageSize, items: filtrados.slice((pg - 1) * pageSize, pg * pageSize) };
    }

    /** Map sku → { saldoErp, reservadoErp, bloqueadoErp, descricao, unidade } */
    async function saldoMap() {
        const m = new Map();
        (await _produtos()).forEach(p => m.set(p.sku, {
            saldoErp: Number(p.saldoErp || 0),
            reservadoErp: p.reservadoErp != null ? Number(p.reservadoErp) : null,
            bloqueadoErp: p.bloqueadoErp != null ? Number(p.bloqueadoErp) : null,
            descricao: p.descricao,
            unidade: p.unidade
        }));
        return m;
    }

    /**
     * Identifica um código lido (SKU/ID MaxData, ref. fabricante ou EAN).
     * Procura no catálogo local; se não achar e parecer EAN, consulta GET /v2/product/ean/{ean}.
     */
    async function findByCode(code) {
        const c = String(code || '').trim();
        if (!c) return null;
        try {
            const porSku = await get(c);
            if (porSku) return porSku;
            const db = await _open();
            const st = db.transaction(ST_PROD).objectStore(ST_PROD);
            const porRef = await _req(st.index('codigoFab').get(c));
            if (porRef) return porRef;
            const porEan = await _req(st.index('ean').get(c));
            if (porEan) return porEan;
            // Busca em códigos de barras de embalagens (Caixa Master / Múltiplos)
            const todos = await _produtos();
            const cUpper = c.toUpperCase();
            for (const p of todos) {
                if (Array.isArray(p.embalagens)) {
                    const hit = p.embalagens.find(e => e && e.ean && String(e.ean).trim().toUpperCase() === cUpper);
                    if (hit) {
                        return { ...p, _matchedEmbalagem: hit, _fatorEmbalagem: Math.max(1, Number(hit.fator || 1)) };
                    }
                }
            }
        } catch (_) {}

        if (/^\d{8,14}$/.test(c) && window.WmsMaxdataAuth) {
            try {
                const r = await window.WmsMaxdataAuth.fetch(window.WmsMaxdataAuth.buildUrl(`product/ean/${encodeURIComponent(c)}`), {
                    method: 'GET', signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
                });
                if (r.ok) {
                    const raw = await r.json();
                    const p   = Array.isArray(raw) ? raw[0] : (raw?.docs ? raw.docs[0] : raw);
                    if (p && p.id != null) {
                        const prev = await get(String(p.id));
                        const rec  = { ...(prev || {}), ...mapProduct(p, prev?._syncId || 'EAN'), ean: c };
                        const db = await _open();
                        const tx = db.transaction(ST_PROD, 'readwrite');
                        tx.objectStore(ST_PROD).put(rec);
                        await _done(tx);
                        _cache = null;
                        return rec;
                    }
                }
            } catch (_) {}
        }
        return null;
    }

    // ─── Saldo SEM ENDEREÇO (carga inicial a partir do ERP) ──────
    async function listSemEndereco() { return _getAll(ST_SEM); }

    /**
     * Recalcula o saldo SEM ENDEREÇO: saldo ERP − saldo já endereçado no WMS (por SKU).
     * saldoEnderecado: { [sku]: qtd }
     */
    async function carregarSaldoInicial({ saldoEnderecado = {} } = {}) {
        const prods = await _produtos();
        if (!prods.length) throw new Error('Catálogo vazio. Sincronize os produtos do ERP primeiro (Configurações → Integrações).');
        const agora = new Date().toISOString();
        const db = await _open();
        const tx = db.transaction(ST_SEM, 'readwrite');
        const st = tx.objectStore(ST_SEM);
        st.clear();
        let linhas = 0, qtdTotal = 0;
        for (const p of prods) {
            const qtd = Math.max(0, Number(p.saldoErp || 0) - Number(saldoEnderecado[p.sku] || 0));
            if (qtd > 0) {
                st.put({ sku: p.sku, descricao: p.descricao, unidade: p.unidade || 'UN', qtd, origem: 'CARGA_INICIAL_ERP', data: agora });
                linhas++; qtdTotal += qtd;
            }
        }
        await _done(tx);
        await _setMeta('cargaInicial', { at: agora, linhas, qtdTotal });
        pushSemEnderecoCloud().catch(e => console.warn('[WmsErpCatalog] pushSemEnderecoCloud:', e.message));
        return { linhas, qtdTotal };
    }

    /** Soma (delta > 0) ou baixa (delta < 0) saldo SEM ENDEREÇO de um SKU. Baixa maior que o saldo é recusada. */
    function _ajustarSemEndereco(sku, delta, info = {}) {
        return _open().then(db => new Promise((resolve, reject) => {
            const tx = db.transaction(ST_SEM, 'readwrite');
            const st = tx.objectStore(ST_SEM);
            let erro = null, restante = 0;
            const g = st.get(String(sku));
            g.onsuccess = () => {
                const cur  = g.result;
                const novo = Number(cur?.qtd || 0) + Number(delta);
                if (novo < 0) {
                    erro = new Error(`Saldo ${SEM_ENDERECO} insuficiente para o SKU ${sku} (disponível: ${Number(cur?.qtd || 0)}).`);
                    tx.abort();
                    return;
                }
                restante = novo;
                if (novo > 0) st.put({ ...(cur || { sku: String(sku), origem: 'AJUSTE', data: new Date().toISOString() }), ...info, sku: String(sku), qtd: novo });
                else if (cur) st.delete(String(sku));
            };
            tx.oncomplete = () => {
                pushSemEnderecoCloud().catch(e => console.warn('[WmsErpCatalog] pushSemEnderecoCloud:', e.message));
                resolve({ sku: String(sku), restante });
            };
            tx.onabort = tx.onerror = () => reject(erro || tx.error);
        }));
    }
    const baixarSemEndereco   = (sku, qtd)       => _ajustarSemEndereco(sku, -Math.abs(Number(qtd) || 0));
    const devolverSemEndereco = (sku, qtd, info) => _ajustarSemEndereco(sku,  Math.abs(Number(qtd) || 0), info);

    /**
     * Reconcilia SEM ENDEREÇO de um SKU: saldo ERP − total endereçado no WMS (Picking + todos os Pulmões).
     * Garante que inventariar múltiplos endereços abata o saldo pendente sem duplicar.
     */
    async function reconciliarSkuSemEndereco(sku) {
        const s = String(sku || '').trim();
        if (!s) return null;
        const prod = await get(s).catch(() => null);
        if (!prod) return null;
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const raw = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
        const addrs = Array.isArray(raw) ? raw : (raw.addresses || []);
        const totalEnderecado = addrs
            .filter(a => a.status === 'OCUPADO' && String(a.sku || '') === s)
            .reduce((acc, a) => acc + Math.max(0, Number(a.qty || 0)), 0);
        const novoSemEnd = Math.max(0, Number(prod.saldoErp || 0) - totalEnderecado);

        const db = await _open();
        const tx = db.transaction(ST_SEM, 'readwrite');
        const st = tx.objectStore(ST_SEM);
        if (novoSemEnd > 0) {
            st.put({
                sku: s,
                descricao: prod.descricao || s,
                unidade: prod.unidade || 'UN',
                qtd: novoSemEnd,
                origem: 'RECONCILIACAO_INV',
                data: new Date().toISOString()
            });
        } else {
            st.delete(s);
        }
        await _done(tx);
        pushSemEnderecoCloud().catch(() => {});
        try { window.dispatchEvent(new CustomEvent('wms:sem-endereco-atualizado', { detail: { sku: s, qtd: novoSemEnd } })); } catch (_) {}
        return { sku: s, saldoErp: Number(prod.saldoErp || 0), totalEnderecado, semEndereco: novoSemEnd };
    }

    /** Salva embalagens (UN / Múltiplo / Caixa Master + EANs distintos) no produto e espelha no Firestore. */
    async function setProductEmbalagens(sku, { caixaMaster = 0, embalagens = [] } = {}) {
        const s = String(sku || '').trim();
        if (!s) throw new Error('SKU inválido.');
        const cleanEmb = (embalagens || [])
            .map(e => ({
                tipo: String(e.tipo || 'CX').toUpperCase(),
                fator: Math.max(1, Number(e.fator || 1)),
                ean: String(e.ean || '').trim()
            }))
            .filter(e => e.fator >= 1);
        const mstrItem = cleanEmb.find(e => e.tipo === 'MSTR');
        const mstrQty = Number(caixaMaster || (mstrItem ? mstrItem.fator : 0));

        const db = await _open();
        const prod = await get(s);
        if (!prod) throw new Error('Produto não encontrado no catálogo.');
        prod.caixaMaster = mstrQty > 1 ? mstrQty : 0;
        prod.embalagens = cleanEmb;
        const unitEmb = cleanEmb.find(e => e.tipo === 'UN' && e.ean);
        if (unitEmb) prod.ean = unitEmb.ean;

        const tx = db.transaction(ST_PROD, 'readwrite');
        tx.objectStore(ST_PROD).put(prod);
        await _done(tx);
        _cache = null;

        const fdb = _db();
        if (fdb) {
            await fdb.collection('tenants').doc(_tenantId()).collection('wms_config').doc('produtos_embalagens').set({
                [`items.${s}`]: { caixaMaster: prod.caixaMaster, embalagens: cleanEmb, updatedAt: new Date().toISOString() }
            }, { merge: true }).catch(e => console.warn('[WmsErpCatalog] embalagens Firestore:', e.message));
        }
        return prod;
    }

    async function _aplicarEmbalagensNuvem() {
        const fdb = _db();
        if (!fdb) return;
        const snap = await fdb.collection('tenants').doc(_tenantId()).collection('wms_config').doc('produtos_embalagens').get().catch(() => null);
        if (!snap || !snap.exists) return;
        const itemsMap = snap.data()?.items || {};
        const skus = Object.keys(itemsMap);
        if (!skus.length) return;
        const idb = await _open();
        const tx = idb.transaction(ST_PROD, 'readwrite');
        const st = tx.objectStore(ST_PROD);
        for (const s of skus) {
            const g = st.get(s);
            g.onsuccess = () => {
                const p = g.result;
                if (p) {
                    p.caixaMaster = itemsMap[s].caixaMaster || 0;
                    p.embalagens = itemsMap[s].embalagens || [];
                    st.put(p);
                }
            };
        }
        await _done(tx);
        _cache = null;
    }

    // ─── Clientes → Cadastro de Clientes do WMS ──────────────────
    /** clients: formato do MaxDataAdapter._mapClient ({ codigo, nome, fantasia, cnpj, cidade, uf, telefone, email }). */
    function importClients(clients = []) {
        const data    = JSON.parse(localStorage.getItem(CAD_KEY) || '{}');
        const atuais  = Array.isArray(data.clientes) ? data.clientes : [];
        const manuais = atuais.filter(c => c._source !== 'maxdata');
        const prevMap = new Map(atuais.filter(c => c._source === 'maxdata').map(c => [String(c.codigo), c]));
        const agora   = new Date().toISOString();
        let novos = 0;
        const doErp = (clients || []).filter(c => c && c.codigo).map(c => {
            const prev = prevMap.get(String(c.codigo));
            if (!prev) novos++;
            return {
                ...(prev || {}),
                codigo:      String(c.codigo),
                razaoSocial: c.nome || c.razaoSocial || '',
                fantasia:    c.fantasia || '',
                cnpjCpf:     c.cnpj || c.cpfCnpj || '',
                cidade:      [c.cidade, c.uf].filter(Boolean).join('/'),
                telefone:    c.telefone || '',
                email:       c.email || '',
                _source:     'maxdata',
                _syncedAt:   agora
            };
        });
        data.clientes = [...manuais, ...doErp];
        localStorage.setItem(CAD_KEY, JSON.stringify(data));
        pushClientesCloud(data.clientes).catch(e => console.warn('[WmsErpCatalog] pushClientesCloud:', e.message));
        return { total: doErp.length, novos, manuais: manuais.length };
    }

    // ─── Cloud Sync: Catálogo ERP, SEM ENDEREÇO e Clientes ───────
    async function pushCatalogCloud(opts = {}) {
        const db = _db();
        if (!db) return null;
        const log = opts.onLog || (() => {});
        const prods = await _produtos();
        if (!prods.length) return null;
        log('info', `☁️ Publicando ${prods.length.toLocaleString('pt-BR')} produtos na nuvem para todos os dispositivos...`);
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_catalog_chunks' + _empSuf());
        const res = await _writeChunks(colRef, '', prods, 1200, (p) => {
            const copy = { ...p };
            delete copy._busca; // reconstruído localmente ao hidratar (economiza ~35% do doc)
            return copy;
        });
        log('success', `☁️ Catálogo publicado na nuvem (${res.chunks} lote(s)). Outros PCs e Coletores já receberão automaticamente.`);
        return res;
    }

    async function hidratarCatalogCloud() {
        const db = _db();
        if (!db) return false;
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_catalog_chunks' + _empSuf());
        const metaSnap = await colRef.doc('meta').get().catch(() => null);
        if (!metaSnap || !metaSnap.exists) return false;
        const meta = metaSnap.data() || {};
        const localCount = await count().catch(() => 0);
        const localHyd = await getMeta('cloudHydrate').catch(() => null);
        if (localCount > 0 && localHyd?.at && meta.updatedAt && meta.updatedAt <= localHyd.at) return false;

        const items = await _readChunks(colRef, '', meta);
        if (!items.length) return false;

        const idb = await _open();
        for (let i = 0; i < items.length; i += 2500) {
            const tx = idb.transaction(ST_PROD, 'readwrite');
            const st = tx.objectStore(ST_PROD);
            if (i === 0 && localCount > 0) st.clear();
            for (const p of items.slice(i, i + 2500)) {
                p._busca = _norm([p.sku, p.codigoFab, p.descricao, p.fabricante].join(' '));
                st.put(p);
            }
            await _done(tx);
        }
        _cache = null;
        await _setMeta('cloudHydrate', { at: meta.updatedAt, total: items.length });
        await _setMeta('lastSync', { at: meta.updatedAt, total: items.length });
        console.log(`☁️ [WmsErpCatalog] ${items.length} produto(s) hidratados da nuvem.`);
        try { window.dispatchEvent(new CustomEvent('wms:catalogo-atualizado', { detail: { total: items.length, fromCloud: true } })); } catch (_) {}
        return true;
    }

    async function pushSemEnderecoCloud() {
        const db = _db();
        if (!db) return null;
        const list = await listSemEndereco();
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_config');
        return _writeChunks(colRef, 'sem_endereco' + _empSuf(), list, 1500, x => x);
    }

    async function hidratarSemEnderecoCloud() {
        const db = _db();
        if (!db) return false;
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_config');
        const semPrefix = 'sem_endereco' + _empSuf();
        const metaSnap = await colRef.doc(semPrefix + '_meta').get().catch(() => null);
        if (!metaSnap || !metaSnap.exists) return false;
        const meta = metaSnap.data() || {};
        const local = await listSemEndereco().catch(() => []);
        const localMeta = await getMeta('semEndCloud').catch(() => null);
        if (local.length > 0 && localMeta?.at && meta.updatedAt && meta.updatedAt <= localMeta.at) return false;

        const items = await _readChunks(colRef, semPrefix, meta);
        const idb = await _open();
        const tx = idb.transaction(ST_SEM, 'readwrite');
        const st = tx.objectStore(ST_SEM);
        st.clear();
        for (const it of items) st.put(it);
        await _done(tx);
        await _setMeta('semEndCloud', { at: meta.updatedAt, total: items.length });
        console.log(`☁️ [WmsErpCatalog] ${items.length} saldo(s) SEM ENDEREÇO hidratado(s) da nuvem.`);
        try { window.dispatchEvent(new CustomEvent('wms:sem-endereco-atualizado', { detail: { total: items.length } })); } catch (_) {}
        return true;
    }

    async function pushClientesCloud(clientesList) {
        const db = _db();
        if (!db) return null;
        const list = Array.isArray(clientesList)
            ? clientesList
            : (JSON.parse(localStorage.getItem(CAD_KEY) || '{}').clientes || []);
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_config');
        const res = await _writeChunks(colRef, 'clientes', list, 500, c => ({
            id: c.id || '', codigo: c.codigo || '', razaoSocial: c.razaoSocial || '',
            fantasia: c.fantasia || '', cnpjCpf: c.cnpjCpf || '',
            cidade: c.cidade || '', telefone: c.telefone || '', email: c.email || '',
            _source: c._source || '', _syncedAt: c._syncedAt || ''
        }));
        localStorage.setItem('wms_clientes_sync_at_' + _tenantId(), res.updatedAt);
        return res;
    }

    async function hidratarClientesCloud() {
        const db = _db();
        if (!db) return false;
        const colRef = db.collection('tenants').doc(_tenantId()).collection('wms_config');
        const metaSnap = await colRef.doc('clientes_meta').get().catch(() => null);
        if (!metaSnap || !metaSnap.exists) return false;
        const meta = metaSnap.data() || {};
        const cad = JSON.parse(localStorage.getItem(CAD_KEY) || '{}');
        const local = Array.isArray(cad.clientes) ? cad.clientes : [];
        const localAt = localStorage.getItem('wms_clientes_sync_at_' + _tenantId()) || '';
        if (local.length > 0 && meta.updatedAt && meta.updatedAt <= localAt) return false;

        const items = await _readChunks(colRef, 'clientes', meta);
        if (!items.length && local.length > 0) return false;
        window._wmsHydratingClientes = true;
        try {
            cad.clientes = items;
            localStorage.setItem(CAD_KEY, JSON.stringify(cad));
            localStorage.setItem('wms_clientes_sync_at_' + _tenantId(), meta.updatedAt || new Date().toISOString());
        } finally {
            window._wmsHydratingClientes = false;
        }
        console.log(`☁️ [WmsErpCatalog] ${items.length} cliente(s) hidratado(s) da nuvem.`);
        try { window.dispatchEvent(new CustomEvent('wms:clientes-atualizados', { detail: { total: items.length } })); } catch (_) {}
        return true;
    }

    async function hidratarNuvem() {
        if (_hydratePromise) return _hydratePromise;
        _hydratePromise = (async () => {
            try {
                await Promise.all([
                    hidratarClientesCloud().catch(e => console.warn('[WmsErpCatalog] clientes:', e.message)),
                    hidratarCatalogCloud().catch(e => console.warn('[WmsErpCatalog] catalogo:', e.message)),
                    hidratarSemEnderecoCloud().catch(e => console.warn('[WmsErpCatalog] semEndereco:', e.message))
                ]);
                await _aplicarEmbalagensNuvem().catch(() => {});
            } finally {
                _hydratePromise = null;
            }
        })();
        return _hydratePromise;
    }

    // Auto-hidrata após inicialização do Firebase/Auth
    let _initTries = 0;
    function _autoInit() {
        if (!_db()) {
            if (++_initTries <= 10) setTimeout(_autoInit, 2000);
            return;
        }
        hidratarNuvem();
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(_autoInit, 1800));
        else setTimeout(_autoInit, 1800);
    }

    return {
        SEM_ENDERECO,
        syncProducts, count, get, list, saldoMap, findByCode, getMeta,
        listSemEndereco, carregarSaldoInicial, baixarSemEndereco, devolverSemEndereco, reconciliarSkuSemEndereco,
        setProductEmbalagens, importClients, mapProduct,
        pushCatalogCloud, hidratarCatalogCloud,
        pushSemEnderecoCloud, hidratarSemEnderecoCloud,
        pushClientesCloud, hidratarClientesCloud, hidratarNuvem
    };
})();
