const Utils = {
    // Armazenamento em memória para dados grandes (>localStorage quota)
    _memStore: {},

    // Chaves sensíveis ao tenant — isoladas por prefixo no localStorage
    _TENANT_KEYS: ['freight_tables', 'carrier_list', 'carrier_configs', 'company_data', 'app_users',
        'carrier_info_v2', 'invoice_history', 'app_sellers', 'app_settings', 'app_romaneios',
        'delivery_history', 'dispatches', 'clients'],

    // Retorna a chave com prefixo de tenant quando aplicável
    _storageKey(key) {
        const tenantId = (Utils.Cloud && Utils.Cloud.tenantId)
            || localStorage.getItem('app_tenant_id');
        if (tenantId && tenantId !== 'null' && tenantId !== 'undefined'
                && Utils._TENANT_KEYS.includes(key)) {
            return `tenant_${tenantId}_${key}`;
        }
        return key;
    },
    formatCurrency: (value) => {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
    },

    parseCurrency: (str) => {
        if (!str) return 0;
        if (typeof str === 'number') return str;
        return parseFloat(str.replace('R$', '').replace(/\./g, '').replace(',', '.').trim());
    },

    // Normalização de strings (remove acentos, converte para maiúsculas)
    normalizeString: (str) => {
        if (!str) return '';
        return str.toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
    },

    getStorage: (key) => {
        // Verifica memória primeiro (para dados grandes como clients)
        if (Utils._memStore[key] !== undefined) return Utils._memStore[key];
        try {
            const storageKey = Utils._storageKey(key);
            const data = localStorage.getItem(storageKey);
            if (!data) return [];
            try {
                const parsed = JSON.parse(data);
                return Array.isArray(parsed) ? parsed : (typeof parsed === 'object' && parsed !== null ? parsed : []);
            } catch (e) { return []; }
        } catch (e) {
            console.error('Error reading storage', e);
            return [];
        }
    },

    // Timestamp da última escrita local (Echo suppression) - PERSISTIDO no localStorage
    // Sobrevive a refreshes de página para evitar rollback do Firestore
    lastWriteTime: (() => {
        try {
            const raw = localStorage.getItem('_lwt_cache');
            return raw ? JSON.parse(raw) : {};
        } catch(e) { return {}; }
    })(),

    _persistLastWriteTime() {
        try {
            // Guarda apenas os últimos 5 minutos (evita crescer indefinidamente)
            const now = Date.now();
            const pruned = {};
            for (const [k, v] of Object.entries(Utils.lastWriteTime)) {
                if (now - v < 300000) pruned[k] = v; // 5 min
            }
            Utils.lastWriteTime = pruned;
            localStorage.setItem('_lwt_cache', JSON.stringify(pruned));
        } catch(e) {}
    },

    // Mantém o cache operacional de 'dispatches' enxuto (~350 mais recentes + 100% dos Pendente Despacho),
    // pois o histórico completo (4.100+ itens) vive na coleção dispatches_db e em Utils._fullDispatchesHistoryCache.
    _compactDispatchesForLocal(list) {
        if (!Array.isArray(list) || list.length <= 500) return list;
        const pending = [];
        const others = [];
        for (const d of list) {
            if (!d) continue;
            if (d.status === 'Pendente Despacho' || d.status === 'pendente') {
                pending.push(d);
            } else {
                others.push(d);
            }
        }
        others.sort((a, b) => {
            const da = Number(a.id) || (a.date ? new Date(a.date).getTime() : 0);
            const db2 = Number(b.id) || (b.date ? new Date(b.date).getTime() : 0);
            return db2 - da;
        });
        return [...pending, ...others.slice(0, 350)];
    },

    saveRaw: (key, stringData) => {
        try {
            let data = null;
            try { data = JSON.parse(stringData); } catch (e) {}

            // v3.25.7 FIX DEFINITIVO: app_romaneios NUNCA vai para localStorage (nem via saveRaw)
            if (key === 'app_romaneios') {
                try { localStorage.removeItem(Utils._storageKey('app_romaneios')); } catch (_) {}
                if (data !== null) Utils._memStore[key] = data;
                Utils.lastWriteTime[key] = Date.now();
                Utils._persistLastWriteTime();
                if (Utils.Cloud && Array.isArray(data) && data.length > 0) {
                    if (!window.db || typeof firebase === 'undefined') {
                        Utils._pendingSync = Utils._pendingSync || {};
                        Utils._pendingSync[key] = data;
                        Utils.Cloud._showOfflineBadge();
                    } else {
                        Utils.Cloud.save(key, data);
                    }
                }
                return;
            }

            // Se 'dispatches' estiver inflado com o histórico completo do dispatches_db (>500 itens),
            // preserva no histórico completo em memória e compacta a versão operacional para localStorage/legacy_store
            if (key === 'dispatches' && Array.isArray(data)) {
                if (Array.isArray(Utils._fullDispatchesHistoryCache) && Utils._fullDispatchesHistoryCache.length > 0) {
                    const fullMap = new Map();
                    Utils._fullDispatchesHistoryCache.forEach(d => { if (d) fullMap.set(String(d.id || d.codigo), d); });
                    data.forEach(d => { if (d) fullMap.set(String(d.id || d.codigo), d); });
                    Utils._fullDispatchesHistoryCache = Array.from(fullMap.values());
                }
                if (data.length > 500) {
                    data = Utils._compactDispatchesForLocal(data);
                    stringData = JSON.stringify(data);
                }
            }

            if (data !== null) {
                Utils._memStore[key] = data; // Keep memory store in sync!
            }

            try {
                localStorage.setItem(Utils._storageKey(key), stringData);
            } catch (quotaErr) {
                if (quotaErr.name === 'QuotaExceededError' || quotaErr.code === 22) {
                    console.warn(`⚠️ [saveRaw/Quota] localStorage cheio ao salvar '${key}'. Liberando espaço...`);
                    Utils._freeStorageSpace(key);
                    try {
                        localStorage.setItem(Utils._storageKey(key), stringData);
                    } catch (e2) {
                        console.warn(`⚠️ [saveRaw/Quota] '${key}' mantido em memória (_memStore) sem interromper operação.`);
                    }
                }
            }

            Utils.lastWriteTime[key] = Date.now();
            Utils._persistLastWriteTime(); // FIX v3.11.64: persiste para sobreviver a refreshes

            if (Utils.Cloud && data !== null) {
                // PROTEÇÃO: Não enviar arrays vazios para a nuvem
                if (Array.isArray(data) && data.length === 0) {
                    console.warn(`⚠️ [Proteção] saveRaw: Não enviando array vazio para nuvem: ${key}`);
                } else {
                    // Se Firebase indisponível, enfileira para sync posterior
                    if (!window.db || typeof firebase === 'undefined') {
                        Utils._pendingSync = Utils._pendingSync || {};
                        Utils._pendingSync[key] = data;
                        Utils.Cloud._showOfflineBadge();
                        console.warn(`⚠️ [saveRaw] Firebase indisponível. ${key} enfileirado para sync.`);
                    } else {
                        Utils.Cloud.save(key, data);
                    }
                }
            }
        } catch (e) { console.error('[saveRaw] Erro:', e); }
    },

    addToStorage: (key, item) => {
        try {
            let list = Utils.getStorage(key);
            if (!Array.isArray(list)) list = [];
            list.push(item);
            Utils.setStorage(key, list);
        } catch (e) { console.error(e); }
    },

    setStorage: (key, data) => {
        try {
            // v3.22.5 FIX DEFINITIVO: app_romaneios NUNCA vai para localStorage.
            // É sempre carregado do Firebase em chunks a cada sessão → caching local só causa QuotaExceededError.
            // Todos os 2070+ itens ficam em _memStore durante a sessão (acesso normal garantido).
            if (key === 'app_romaneios') {
                try { localStorage.removeItem(Utils._storageKey('app_romaneios')); } catch (_) {}
                Utils._memStore[key] = data;
                console.log(`📦 [Quota] app_romaneios: ${Array.isArray(data) ? data.length : '?'} itens em memória (localStorage ignorado).`);
                // Ainda sincroniza com Firebase se necessário, mas não grava no localStorage
                if (Utils.Cloud && Array.isArray(data) && data.length > 0) {
                    Utils.Cloud.save(key, data);
                }
                return;
            }

            if (key === 'dispatches' && Array.isArray(data)) {
                if (Array.isArray(Utils._fullDispatchesHistoryCache) && Utils._fullDispatchesHistoryCache.length > 0) {
                    const fullMap = new Map();
                    Utils._fullDispatchesHistoryCache.forEach(d => { if (d) fullMap.set(String(d.id || d.codigo), d); });
                    data.forEach(d => { if (d) fullMap.set(String(d.id || d.codigo), d); });
                    Utils._fullDispatchesHistoryCache = Array.from(fullMap.values());
                }
                if (data.length > 500) {
                    data = Utils._compactDispatchesForLocal(data);
                }
            }

            const serialized = JSON.stringify(data);
            Utils._memStore[key] = data; // Memória sempre recebe TODOS
            try {
                localStorage.setItem(Utils._storageKey(key), serialized);
            } catch (quotaErr) {
                if (quotaErr.name === 'QuotaExceededError' || quotaErr.code === 22) {
                    // v3.11.74 FIX: localStorage cheio — libera chaves grandes não-críticas e tenta novamente
                    console.warn(`⚠️ [Quota] localStorage cheio ao salvar '${key}'. Liberando espaço...`);
                    Utils._freeStorageSpace(key);
                    try {
                        localStorage.setItem(Utils._storageKey(key), serialized);
                        console.log(`✅ [Quota] '${key}' salvo após liberação de espaço.`);
                    } catch (e2) {
                        // Último recurso: guarda em memória para não perder os dados
                        Utils._memStore[key] = data;
                        console.warn(`⚠️ [Quota] '${key}' salvo em memória (localStorage ainda cheio).`);
                    }
                } else {
                    console.warn(`⚠️ [Quota] Erro ao gravar '${key}' no localStorage:`, quotaErr);
                }
            }
            Utils.lastWriteTime[key] = Date.now();
            Utils._persistLastWriteTime();

            // PROTEÇÃO: Não enviar arrays vazios para a nuvem (evita sobrescrever dados existentes)
            if (Utils.Cloud) {
                if (Array.isArray(data) && data.length === 0) {
                    console.warn(`⚠️ [Proteção] Não enviando array vazio para nuvem: ${key}`);
                } else {
                    Utils.Cloud.save(key, data);
                }
            }
        } catch (e) { console.error(e); }
    },

    // v3.11.74: Libera espaço no localStorage removendo chaves grandes não-críticas
    _freeStorageSpace: (keepKey) => {
        const CRITICAL_KEYS = ['carrier_list', 'carrier_configs', 'freight_tables', 'company_data', 'app_users', 'carrier_info_v2', 'clients'];
        const EVICTABLE = ['delivery_history', 'invoice_history', 'dispatches']; // app_romaneios removido v3.22.5: nunca vai ao localStorage
        const tenantId = Utils.Cloud && Utils.Cloud.tenantId ? Utils.Cloud.tenantId : '';
        let freed = 0;
        // 1. Tenta remover chaves evictable (históricas/grandes) do tenant
        for (const k of EVICTABLE) {
            if (k === keepKey) continue;
            const storageKey = tenantId ? `tenant_${tenantId}_${k}` : k;
            const raw = localStorage.getItem(storageKey) || '';
            const size = raw.length;
            if (size > 0) {
                if (Utils._memStore && !Utils._memStore[k]) {
                    try { Utils._memStore[k] = JSON.parse(raw); } catch(e) {}
                }
                localStorage.removeItem(storageKey);
                freed += size;
                console.warn(`🗑️ [Quota] Removido '${k}' (${size} chars) para liberar espaço (preservado em memória).`);
            }
        }
        // 2. Se ainda não liberou, remove versões sem prefixo de tenant
        if (freed === 0) {
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (!k) continue;
                const isCritical = CRITICAL_KEYS.some(ck => k.includes(ck));
                if (!isCritical && !k.startsWith('_') && k !== 'logged_user' && k !== 'app_tenant_id') {
                    const size = (localStorage.getItem(k) || '').length;
                    localStorage.removeItem(k);
                    freed += size;
                    console.warn(`🗑️ [Quota] Removido '${k}' (${size} chars) para liberar espaço.`);
                    if (freed > 200000) break; // libera ~200KB e para
                }
            }
        }
        console.log(`🗑️ [Quota] Total liberado: ~${Math.round(freed/1024)}KB.`);
    },

    Cloud: {
        // CRÍTICO: Não usar tenant padrão! Cada cliente deve ter seu próprio tenant.
        tenantId: (() => {
            const ls = localStorage.getItem('app_tenant_id');
            if (ls && ls !== 'null' && ls !== 'undefined') return ls;
            try {
                const segs = window.location.pathname.split('/').filter(Boolean);
                const cand = segs[0] ? segs[0].trim().toLowerCase() : '';
                const res = ['modules', 'platform', 'core', 'fix_frete', 'fix_viopex', 'fix_romaneios', 'web', 'homolog'];
                if (cand && !res.includes(cand)) {
                    localStorage.setItem('app_tenant_id', cand);
                    return cand;
                }
            } catch (_) {}
            return null;
        })(),

        _resolveTenantId() {
            if (this.tenantId && this.tenantId !== 'null' && this.tenantId !== 'undefined') {
                return this.tenantId;
            }
            let fallback = localStorage.getItem('app_tenant_id') || window._tenantFromUrl || null;
            if (!fallback || fallback === 'null' || fallback === 'undefined') {
                try {
                    const segs = window.location.pathname.split('/').filter(Boolean);
                    const cand = segs[0] ? segs[0].trim().toLowerCase() : '';
                    const res = ['modules', 'platform', 'core', 'fix_frete', 'fix_viopex', 'fix_romaneios', 'web', 'homolog'];
                    if (cand && !res.includes(cand)) fallback = cand;
                } catch (_) {}
            }
            if (fallback && fallback !== 'null' && fallback !== 'undefined') {
                this.tenantId = fallback;
                try { localStorage.setItem('app_tenant_id', fallback); } catch (_) {}
                return fallback;
            }
            return null;
        },

        setTenantId(id) {
            console.log(`🏢 [Cloud] setTenantId: ${id}`);
            this.tenantId = id;
            localStorage.setItem('app_tenant_id', id);
            window.hasAttachedListeners = false;
        },

        // Verificar se tenant está definido
        hasTenant() {
            return !!this._resolveTenantId();
        },

        // --- SAVE LOGIC (Direct to TenantID) ---
        async save(key, data) {
            this._resolveTenantId();
            // --- FIREBASE MODE ---
            if (typeof firebase !== 'undefined' && window.db && this.hasTenant()) {
                try {
                    const jsonContent = JSON.stringify(data);
                    const size = jsonContent.length;

                    if (size < 1000000) { // Limite de 1MB do Firestore
                        console.log(`[Cloud] Salvando ${key} (${size} bytes)...`);
                        await window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(key).set({
                            content: jsonContent,
                            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                            isChunked: false
                        });
                        console.log(`✅ [Cloud] ${key} salvo com sucesso.`);
                        // Remove da fila pendente se estava lá
                        if (Utils._pendingSync && Utils._pendingSync[key]) {
                            delete Utils._pendingSync[key];
                        }
                        this._hideOfflineBadge();
                        return true;
                    } else {
                        // v3.11.65: Auto-Chunking — divide em pedaços de 800KB e salva separado
                        // FIX v3.14.32: Unifica os dois formatos de chunk (single e double underscore)
                        // para eliminar conflito entre dados da importação Excel e da migração fix_clients.
                        const kb = (size/1024).toFixed(1);
                        console.warn(`⚠️ [Cloud] ${key} grande (${kb}KB). Ativando chunking automático...`);

                        const CHUNK_SIZE = 800000; // 800KB por chunk
                        const items = Array.isArray(data) ? data : [data];
                        const chunks = [];
                        let current = [];
                        let currentSize = 0;

                        for (const item of items) {
                            const itemStr = JSON.stringify(item);
                            if (currentSize + itemStr.length > CHUNK_SIZE && current.length > 0) {
                                chunks.push(current);
                                current = [];
                                currentSize = 0;
                            }
                            current.push(item);
                            currentSize += itemStr.length;
                        }
                        if (current.length > 0) chunks.push(current);

                        console.log(`📦 [Chunk] ${key}: ${items.length} itens → ${chunks.length} chunk(s)`);

                        // Salva cada chunk em AMBOS os formatos (single e double underscore)
                        // para garantir compatibilidade com loadAll e loadChunks.
                        const batch = [];
                        for (let i = 0; i < chunks.length; i++) {
                            const chunkContent = JSON.stringify(chunks[i]);
                            const chunkMeta = {
                                content: chunkContent,
                                chunkIndex: i,
                                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                            };
                            // Formato antigo: key_chunk_N (lido por loadChunks / onSnapshot)
                            batch.push(
                                window.db.collection('tenants').doc(this.tenantId)
                                    .collection('legacy_store').doc(`${key}_chunk_${i}`)
                                    .set(chunkMeta)
                            );
                            // Formato novo: key__N (lido por _loadChunkedKey / loadAll via clients__meta)
                            batch.push(
                                window.db.collection('tenants').doc(this.tenantId)
                                    .collection('legacy_store').doc(`${key}__${i}`)
                                    .set(chunkMeta)
                            );
                        }
                        await Promise.all(batch);

                        // Salva doc principal como referência para onSnapshot (formato antigo)
                        await window.db.collection('tenants').doc(this.tenantId)
                            .collection('legacy_store').doc(key).set({
                                isChunked: true,
                                chunkCount: chunks.length,
                                totalCount: items.length,
                                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                            });

                        // Atualiza clients__meta para loadAll (formato novo) com dados frescos
                        await window.db.collection('tenants').doc(this.tenantId)
                            .collection('legacy_store').doc(`${key}__meta`).set({
                                totalChunks: chunks.length,
                                totalCount: items.length,
                                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                            });

                        console.log(`✅ [Cloud] ${key} salvo em ${chunks.length} chunk(s) (ambos os formatos).`);
                        if (Utils._pendingSync && Utils._pendingSync[key]) delete Utils._pendingSync[key];
                        this._hideOfflineBadge();
                        return true;
                    }
                } catch (e) {
                    console.error('❌ [Cloud] Erro ao salvar no Firestore:', key, e);
                    // CORRIGIDO: Mostrar alerta para QUALQUER chave crítica, não só clients/freight_tables
                    const chavesCriticas = ['dispatches', 'delivery_history', 'clients', 'freight_tables', 'invoice_history'];
                    if (chavesCriticas.includes(key)) {
                        const userMsg = `❌ ERRO DE SINCRONIZAÇÃO\n\nNão foi possível salvar "${key}" no banco de dados.\n\nErro: ${e.message}\n\nOs dados foram salvos localmente. Avise o suporte ou recarregue o sistema.`;
                        console.error(userMsg);
                        // Enfileira para retry
                        Utils._pendingSync = Utils._pendingSync || {};
                        Utils._pendingSync[key] = data;
                        this._showOfflineBadge('ERRO SYNC');
                        // Não usar alert() para não travar o operador — usa toast se disponível
                        if (window.showToast) {
                            window.showToast(`❌ Falha ao sincronizar "${key}" com o banco. Dados salvos localmente.`);
                        } else {
                            alert(userMsg);
                        }
                    }
                    return false;
                }
            }

            // --- LOCAL SIMULATION MODE (Firebase não disponível) ---
            this._showOfflineBadge();
            if (this.hasTenant()) {
                const simKey = `tenant_${this.tenantId}_${key}`;
                try {
                    localStorage.setItem(simKey, JSON.stringify(data));
                    console.warn(`⚠️ [OFFLINE] Salvo localmente (Firebase off): ${simKey}`);
                    // Marca como pendente
                    Utils._pendingSync = Utils._pendingSync || {};
                    Utils._pendingSync[key] = data;
                } catch (e) {
                    console.error('❌ [SimCloud] Erro ao salvar:', e);
                }
            }
        },

        // Mostra badge de OFFLINE no topo da tela
        _offlineBadgeVisible: false,
        _showOfflineBadge(label) {
            label = label || 'OFFLINE - Dados NÃO sincronizados';
            if (!document.getElementById('_cloudStatusBadge')) {
                const badge = document.createElement('div');
                badge.id = '_cloudStatusBadge';
                badge.style.cssText = 'position:fixed;top:0;left:0;width:100%;background:#dc2626;color:#fff;text-align:center;font-size:0.8rem;font-weight:700;padding:6px 12px;z-index:99999;display:flex;justify-content:space-between;align-items:center;box-shadow:0 2px 8px rgba(0,0,0,0.4);';
                badge.innerHTML = `
                    <span>⚠️ ${label} — Firebase não conectado na máquina de <strong>${localStorage.getItem('app_tenant_id')||'?'}</strong></span>
                    <button onclick="Utils.Cloud.forceSyncPending()" style="background:#fff;color:#dc2626;border:none;border-radius:4px;padding:2px 10px;cursor:pointer;font-weight:700;font-size:0.75rem;">🔄 Tentar Sincronizar</button>
                `;
                document.body.insertBefore(badge, document.body.firstChild);
                // Ajusta o body para não sobrepor conteúdo
                document.body.style.paddingTop = ((parseFloat(document.body.style.paddingTop)||0) + 36) + 'px';
            } else {
                const lbl = document.getElementById('_cloudStatusBadge')?.querySelector('span');
                if (lbl) lbl.innerHTML = `⚠️ ${label} — Firebase não conectado`;
            }
            this._offlineBadgeVisible = true;
        },

        _hideOfflineBadge() {
            const badge = document.getElementById('_cloudStatusBadge');
            if (badge) {
                badge.style.background = '#059669';
                badge.innerHTML = '✅ Sincronizado com sucesso! Conectado ao banco de dados.';
                setTimeout(() => { badge.remove(); document.body.style.paddingTop = ''; }, 3000);
            }
            this._offlineBadgeVisible = false;
        },

        // Tenta sincronizar todos os itens pendentes com o Firebase
        async forceSyncPending() {
            const pending = Utils._pendingSync || {};
            const keys = Object.keys(pending);
            if (keys.length === 0) {
                if (window.showToast) window.showToast('✅ Nenhum dado pendente de sincronização.');
                return;
            }

            if (!window.db || typeof firebase === 'undefined') {
                alert('❌ Firebase ainda não está disponível.\n\nVerifique a conexão com a internet e recarregue a página.');
                return;
            }

            if (window.showToast) window.showToast(`🔄 Sincronizando ${keys.length} item(ns) pendente(s)...`);
            let ok = 0, fail = 0;
            for (const key of keys) {
                const result = await this.save(key, pending[key]);
                if (result) ok++; else fail++;
            }

            const msg = `Sincronização concluída: ${ok} ok, ${fail} falhou(aram).`;
            if (window.showToast) window.showToast(msg);
            else alert(msg);
            console.log('[ForceSyncPending]', msg);
        },


        // --- LOAD WITH AUTO-MIGRATION (Copy-On-Read) ---
        
        // --- BACKGROUND SYNC PARA DESPACHOS (QUEUE) ---
        async startBackgroundSync() {
            if (!this.hasTenant()) return;
            
            setInterval(async () => {
                if (typeof firebase === 'undefined' || !window.db) return; // Offline
                
                let dispatches = Utils.getStorage('dispatches') || [];
                if (dispatches.length === 0) return;
                
                let modified = false;
                const now = Date.now();
                const TWELVE_HOURS = 12 * 60 * 60 * 1000;
                
                for (let i = dispatches.length - 1; i >= 0; i--) {
                    const d = dispatches[i];
                    const dTime = d.timestamp || d.createdAt || 0;
                    
                    if ((d.status === 'Despachado' || d.status === 'Cancelado') && (now - dTime > TWELVE_HOURS)) {
                        try {
                            const docId = String(d.id || d.codigo || Date.now() + Math.random().toString().substr(2,5));
                            await window.db.collection('tenants').doc(this.tenantId).collection('dispatches_db').doc(docId).set(d);
                            console.log(`✅ [BackgroundSync] Despacho ${docId} salvo no banco e removido da fila local.`);
                            dispatches.splice(i, 1);
                            modified = true;
                        } catch (e) {
                            console.error(`❌ [BackgroundSync] Erro ao salvar despacho ${d.id}:`, e);
                        }
                    }
                }
                
                if (modified) {
                    localStorage.setItem(`tenant_${this.tenantId}_dispatches`, JSON.stringify(dispatches));
                    Utils.lastWriteTime['dispatches'] = Date.now();
                }
            }, 30000);
        },


        _dispatchesDbCache: null,
        _dispatchesDbCacheTime: 0,
        _dispatchesDbInflight: null,

        // v3.25.12: Atualização incremental do cache (evita re-baixar 4.100+ docs do Firestore a cada carga/onSnapshot)
        upsertDispatchInCache(item) {
            if (!item) return;
            const id = String(item.id || item.codigo || '');
            if (!id) return;
            if (Array.isArray(this._dispatchesDbCache)) {
                const idx = this._dispatchesDbCache.findIndex(d => d && String(d.id || d.codigo) === id);
                if (idx !== -1) this._dispatchesDbCache[idx] = { ...this._dispatchesDbCache[idx], ...item };
                else this._dispatchesDbCache.unshift(item);
                this._dispatchesDbCacheTime = Date.now();
            }
            if (Array.isArray(Utils._fullDispatchesHistoryCache)) {
                const idx2 = Utils._fullDispatchesHistoryCache.findIndex(d => d && String(d.id || d.codigo) === id);
                if (idx2 !== -1) Utils._fullDispatchesHistoryCache[idx2] = { ...Utils._fullDispatchesHistoryCache[idx2], ...item };
                else Utils._fullDispatchesHistoryCache.unshift(item);
            }
        },

        removeDispatchFromCache(id) {
            const sid = String(id || '');
            if (!sid) return;
            if (Array.isArray(this._dispatchesDbCache)) {
                this._dispatchesDbCache = this._dispatchesDbCache.filter(d => d && String(d.id || d.codigo) !== sid);
                this._dispatchesDbCacheTime = Date.now();
            }
            if (Array.isArray(Utils._fullDispatchesHistoryCache)) {
                Utils._fullDispatchesHistoryCache = Utils._fullDispatchesHistoryCache.filter(d => d && String(d.id || d.codigo) !== sid);
            }
        },

        // v3.25.12: Recarrega clientes da melhor fonte do Firestore (Caminho A vs Caminho B) sob demanda
        async reloadClientsFromCloud() {
            this._resolveTenantId();
            if (!this.hasTenant() || !window.db) return Utils.getStorage('clients') || [];
            try {
                let bestArray = [];
                const [doc, metaDoc] = await Promise.all([
                    window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc('clients').get(),
                    window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc('clients__meta').get()
                ]);
                if (doc.exists) {
                    const docData = doc.data();
                    if (docData.isChunked && docData.chunkCount > 0) {
                        const arrayA = await this.loadChunks('clients', docData.chunkCount);
                        if (arrayA.length > bestArray.length) bestArray = arrayA;
                    } else if (docData.content && docData.content.length > 2) {
                        try {
                            const parsedA = JSON.parse(docData.content);
                            if (Array.isArray(parsedA) && parsedA.length > bestArray.length) bestArray = parsedA;
                        } catch (_) {}
                    }
                }
                if (metaDoc.exists) {
                    const meta = metaDoc.data();
                    const totalChunks = meta.totalChunks || 0;
                    const metaCount = meta.totalCount || 0;
                    if (totalChunks > 0 && (bestArray.length === 0 || metaCount > bestArray.length)) {
                        const arrayB = await this._loadChunkedKey('clients', totalChunks);
                        if (arrayB.length > bestArray.length) bestArray = arrayB;
                    }
                }
                if (bestArray.length > 0) {
                    Utils._memStore.clients = bestArray;
                    try { localStorage.setItem(`tenant_${this.tenantId}_clients`, JSON.stringify(bestArray)); } catch (_) {}
                    if (window._refreshClientVars) window._refreshClientVars(bestArray);
                    if (window.renderClientsList) window.renderClientsList();
                    console.log(`🔄 [Cloud] reloadClientsFromCloud recuperou ${bestArray.length} clientes.`);
                }
                return bestArray;
            } catch (e) {
                console.warn('[Cloud] reloadClientsFromCloud falhou:', e);
                return Utils.getStorage('clients') || [];
            }
        },

        async getFullDispatchesHistory(filters = {}, forceRefresh = false) {
            let local = Utils.getStorage('dispatches') || [];
            let cloud = [];

            const now = Date.now();
            // v3.25.12: Cache de 5 minutos (300s) + atualização incremental em memória + deduplicação de chamadas simultâneas
            const CACHE_TTL_MS = 300000;
            const isCacheValid = !forceRefresh && Array.isArray(this._dispatchesDbCache) && this._dispatchesDbCache.length > 0 && (now - this._dispatchesDbCacheTime < CACHE_TTL_MS);

            if (isCacheValid) {
                cloud = this._dispatchesDbCache;
            } else if (this.hasTenant() && window.db) {
                try {
                    if (!forceRefresh && this._dispatchesDbInflight) {
                        cloud = await this._dispatchesDbInflight;
                    } else {
                        const fetchPromise = (async () => {
                            const refDb = window.db.collection('tenants').doc(this.tenantId).collection('dispatches_db');
                            const refLegacy = window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc('dispatches');
                            const [snapshotResult, legacyResult] = await Promise.allSettled([refDb.get(), refLegacy.get()]);

                            if (legacyResult.status === 'fulfilled' && legacyResult.value && legacyResult.value.exists) {
                                const legData = legacyResult.value.data();
                                if (legData && legData.content) {
                                    try {
                                        const parsedLeg = JSON.parse(legData.content);
                                        if (Array.isArray(parsedLeg) && parsedLeg.length > 0) {
                                            const localMap = new Map();
                                            local.forEach(d => { if (d) localMap.set(String(d.id || d.codigo), d); });
                                            parsedLeg.forEach(d => { if (d && !localMap.has(String(d.id || d.codigo))) localMap.set(String(d.id || d.codigo), d); });
                                            local = Array.from(localMap.values());
                                            if (Utils._memStore && (!Array.isArray(Utils._memStore['dispatches']) || Utils._memStore['dispatches'].length < local.length)) {
                                                Utils._memStore['dispatches'] = Utils._compactDispatchesForLocal(local);
                                            }
                                        }
                                    } catch (e) {}
                                }
                            }

                            const fetched = [];
                            if (snapshotResult.status === 'fulfilled' && snapshotResult.value) {
                                snapshotResult.value.forEach(doc => fetched.push(doc.data()));
                                if (fetched.length > 0) {
                                    this._dispatchesDbCache = fetched;
                                    this._dispatchesDbCacheTime = Date.now();
                                }
                                console.log(`[Cloud] ${fetched.length} despachos carregados do Firestore (cache 5min atualizado).`);
                                return fetched;
                            } else if (snapshotResult.status === 'rejected') {
                                console.error("Erro ao buscar dispatches_db:", snapshotResult.reason);
                                return this._dispatchesDbCache || [];
                            }
                            return fetched;
                        })();

                        this._dispatchesDbInflight = fetchPromise;
                        try {
                            cloud = await fetchPromise;
                        } finally {
                            if (this._dispatchesDbInflight === fetchPromise) {
                                this._dispatchesDbInflight = null;
                            }
                        }
                    }
                } catch(e) {
                    console.error("Erro ao buscar histórico do banco:", e);
                    if (this._dispatchesDbCache) cloud = this._dispatchesDbCache;
                }
            }

            // PRIORIDADE: Firestore é a fonte verdadeira
            // Firestore ganha quando há duplicata (o estorno altera lá, e não queremos o local sobrescrevendo)
            const map = new Map();

            // 1. Insere os locais primeiro (menor prioridade)
            local.forEach(d => {
                if (!d) return;
                const id = String(d.id || d.codigo);
                if (!map.has(id)) map.set(id, d);
            });

            // 2. Firestore sobrescreve sempre (maior prioridade)
            cloud.forEach(d => {
                if (!d) return;
                const id = String(d.id || d.codigo);
                map.set(id, d); // <-- sobrescreve o local, garantindo que o Firestore vença
            });

            let all = Array.from(map.values());

            // v3.11.51: Normaliza status legado 'concluido' → 'Despachado' em memória
            // (registros antigos do Firestore não passaram pela migração do localStorage)
            all.forEach(d => {
                if (d.status === 'concluido') d.status = 'Despachado';
                if (d.status === 'pendente')  d.status = 'Pendente Despacho';
                if (d.status === 'cancelado') d.status = 'Cancelado';
            });

            // Ordena em memória: d.id é Date.now() (mais confiável), d.date como fallback
            all.sort((a, b) => {
                const da = Number(a.id) || (a.date ? new Date(a.date).getTime() : 0);
                const db2 = Number(b.id) || (b.date ? new Date(b.date).getTime() : 0);
                return db2 - da;
            });

            // v3.25.7: Salva o histórico completo em cache separado (_fullDispatchesHistoryCache)
            // para NÃO inflar Utils._memStore['dispatches'] nem estourar o localStorage ao gerar romaneio
            if (all.length > 0) {
                Utils._fullDispatchesHistoryCache = all;
            }

            // Aplica filtros de data em memória (sem depender de índice Firestore)
            if (filters.start) all = all.filter(d => (d.date || '') >= new Date(filters.start).toISOString());
            if (filters.end)   all = all.filter(d => (d.date || '') <= new Date(filters.end).toISOString());

            return all;
        },

        async loadAll() {
            console.log(`🔄 [Cloud] loadAll() chamado. TenantId: ${this.tenantId}`);
            if (!this.hasTenant()) return false;

            // v3.11.75: Chaves críticas de transportadora são carregadas em paralelo PRIMEIRO.
            // Isso garante que mesmo se o loadAll geral der timeout, os dados de transportadora
            // (carrier_list, carrier_configs, freight_tables, carrier_info_v2) já estarão salvos.
            const CRITICAL_CARRIER_KEYS = ['freight_tables', 'carrier_list', 'carrier_configs', 'carrier_info_v2'];
            const OTHER_KEYS = ['company_data', 'app_users', 'dispatches', 'clients', 'invoice_history', 'app_sellers', 'app_settings', 'app_romaneios', 'delivery_history'];
            const keys = [...CRITICAL_CARRIER_KEYS, ...OTHER_KEYS];

            // Helper para salvar um doc do Firestore no localStorage
            const _saveDocToLocal = async (key, doc) => {
                if (!doc.exists) return false;
                const data = doc.data();
                const tenantKey = `tenant_${this.tenantId}_${key}`;

                // v3.22.5 FIX DEFINITIVO: app_romaneios NUNCA vai para localStorage.
                // É sempre carregado do Firebase em chunks a cada sessão → caching local só causa QuotaExceededError.
                if (data.isChunked) {
                    if (this.loadChunks) {
                        const fullArray = await this.loadChunks(key, data.chunkCount);
                        if (key === 'app_romaneios') {
                            Utils._memStore['app_romaneios'] = fullArray;
                            console.log(`📦 [Quota] loadAll app_romaneios: ${fullArray.length} itens em memória (localStorage ignorado).`);
                        } else {
                            Utils._memStore[key] = fullArray;
                            try {
                                localStorage.setItem(tenantKey, JSON.stringify(fullArray));
                            } catch (qErr) {
                                Utils._freeStorageSpace(key);
                                try { localStorage.setItem(tenantKey, JSON.stringify(fullArray)); } catch (_) {}
                            }
                            console.log(`[loadAll] ${key} (chunked): ${fullArray.length} itens carregados.`);
                        }
                    }
                } else if (data.content && data.content.length >= 2) {
                    if (key === 'app_romaneios') {
                        // Armazena somente em memória
                        try { Utils._memStore['app_romaneios'] = JSON.parse(data.content); } catch(e) {}
                        console.log(`📦 [Quota] loadAll app_romaneios (non-chunked): em memória (localStorage ignorado).`);
                    } else {
                        try {
                            const parsedContent = JSON.parse(data.content);
                            if (key === 'dispatches' && Array.isArray(Utils._memStore['dispatches']) && Utils._memStore['dispatches'].length > 0 && Array.isArray(parsedContent)) {
                                const mergedMap = new Map();
                                parsedContent.forEach(d => { if (d) mergedMap.set(String(d.id || d.codigo), d); });
                                Utils._memStore['dispatches'].forEach(d => { if (d) mergedMap.set(String(d.id || d.codigo), d); });
                                Utils._memStore['dispatches'] = Array.from(mergedMap.values());
                            } else {
                                Utils._memStore[key] = parsedContent;
                            }
                        } catch (parseErr) {}

                        try {
                            localStorage.setItem(tenantKey, data.content);
                        } catch (quotaErr) {
                            if (quotaErr.name === 'QuotaExceededError' || quotaErr.code === 22) {
                                console.warn(`⚠️ [loadAll/Quota] Sem espaço para '${key}'. Liberando e re-tentando...`);
                                Utils._freeStorageSpace(key);
                                try {
                                    localStorage.setItem(tenantKey, data.content);
                                } catch(e2) {
                                    console.warn(`⚠️ [loadAll/Quota] '${key}' mantido em memória (_memStore).`);
                                }
                            }
                        }
                    }
                    console.log(`[loadAll] ${key}: ${data.content.length} chars carregados do Firestore.`);
                    return true;
                }
                return false;
            };

            // --- FIREBASE MODE ---
            if (typeof firebase !== 'undefined' && window.db) {
                try {
                    // ── FASE 1: Chaves críticas (transportadoras) — paralelo, sem delay ──────
                    console.log(`🚀 [loadAll] Fase 1: carregando chaves críticas de transportadora...`);
                    const criticalPromises = CRITICAL_CARRIER_KEYS.map(key =>
                        window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(key).get()
                    );
                    const criticalDocs = await Promise.all(criticalPromises);
                    for (let i = 0; i < criticalDocs.length; i++) {
                        await _saveDocToLocal(CRITICAL_CARRIER_KEYS[i], criticalDocs[i]);
                    }
                    console.log(`✅ [loadAll] Fase 1 completa. Notificando app...`);
                    // Notifica o app.js para atualizar variáveis de closure com os dados recém-chegados
                    if (window._refreshCarrierVars) window._refreshCarrierVars('loadAll-phase1');

                    // ── FASE 2: Demais chaves — paralelo ────────────────────────────────────
                    const otherPromises = OTHER_KEYS.map(key =>
                        window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(key).get()
                    );
                    const otherDocs = await Promise.all(otherPromises);

                    for (let i = 0; i < otherDocs.length; i++) {
                        const doc = otherDocs[i];
                        const key = OTHER_KEYS[i];

                        // --- CLIENTS: FIX v3.14.32 — prioriza formato mais recente com mais dados ---
                        // Problema original: dois formatos de chunk incompatíveis coexistiam no Firestore.
                        // (1) clients_chunk_N + clients doc (Auto-Chunking via Cloud.save > 1MB)
                        // (2) clients__N + clients__meta (Migração via /fix_clients)
                        // O loadAll verificava apenas (2), ignorando dados novos gravados em (1).
                        // Solução: verifica os dois e usa o que tiver MAIS registros.
                        if (key === 'clients') {
                            try {
                                let bestArray = [];

                                // Caminho A: Auto-Chunking (clients doc + clients_chunk_N ou inline content)
                                if (doc.exists) {
                                    const docData = doc.data();
                                    if (docData.isChunked && docData.chunkCount > 0) {
                                        console.log(`[Cloud] clients auto-chunked: ${docData.chunkCount} chunk(s), ${docData.totalCount} registros.`);
                                        const arrayA = await this.loadChunks('clients', docData.chunkCount);
                                        if (arrayA.length > bestArray.length) bestArray = arrayA;
                                    } else if (docData.content && docData.content.length > 2) {
                                        try {
                                            const parsedA = JSON.parse(docData.content);
                                            if (Array.isArray(parsedA) && parsedA.length > bestArray.length) bestArray = parsedA;
                                        } catch (_) {}
                                    }
                                }

                                // Caminho B: Migração legacy (clients__meta + clients__N)
                                // Otimização v3.25.8: Só baixa chunks do Caminho B se Caminho A veio vazio ou com menos registros que clients__meta
                                const metaDoc = await window.db.collection('tenants').doc(this.tenantId)
                                    .collection('legacy_store').doc('clients__meta').get();
                                if (metaDoc.exists) {
                                    const meta = metaDoc.data();
                                    const totalChunks = meta.totalChunks || 0;
                                    const metaCount = meta.totalCount || 0;
                                    if (totalChunks > 0 && (bestArray.length === 0 || metaCount > bestArray.length)) {
                                        console.log(`[Cloud] clients legacy-chunked: ${totalChunks} chunk(s), ${metaCount} registros.`);
                                        const arrayB = await this._loadChunkedKey('clients', totalChunks);
                                        if (arrayB.length > bestArray.length) bestArray = arrayB;
                                    }
                                }

                                // Auto-Heal v3.25.8: Recupera clientes cadastrados localmente na máquina que não haviam subido
                                // para o Firestore (ex: quando app_tenant_id havia ficado null após logout)
                                let healedLocalClients = false;
                                try {
                                    const tKey = `tenant_${this.tenantId}_clients`;
                                    let localClients = (window._preCleanClientsBackup && Array.isArray(window._preCleanClientsBackup[tKey]))
                                        ? window._preCleanClientsBackup[tKey]
                                        : null;
                                    if (!localClients) {
                                        const rawLocal = localStorage.getItem(tKey);
                                        if (rawLocal && rawLocal.length > 2) {
                                            localClients = JSON.parse(rawLocal);
                                        }
                                    }
                                    const existingCodes = new Set(bestArray.map(c => String(c?.codigo || '').trim().toUpperCase()).filter(Boolean));
                                    if (Array.isArray(localClients) && localClients.length > bestArray.length && bestArray.length > 0) {
                                        for (const lc of localClients) {
                                            const code = String(lc?.codigo || '').trim().toUpperCase();
                                            if (code && !existingCodes.has(code)) {
                                                bestArray.push(lc);
                                                existingCodes.add(code);
                                                healedLocalClients = true;
                                                console.warn(`🛠️ [Auto-Heal Clients] Recuperado cliente local pendente de sync: ${code} - ${lc.nome}`);
                                            }
                                        }
                                    }
                                    // Também verifica audit_log local por CLIENT_CREATE / CLIENT_EDIT recentes desta empresa
                                    const rawAudit = localStorage.getItem('audit_log');
                                    if (rawAudit && rawAudit.length > 2) {
                                        const auditList = JSON.parse(rawAudit);
                                        if (Array.isArray(auditList)) {
                                            const tenantUsers = (Utils.getStorage('app_users') || []).map(u => String(u.name || u.login || '').toUpperCase().trim()).filter(Boolean);
                                            const loggedU = Utils.getStorage('logged_user');
                                            if (loggedU) {
                                                if (loggedU.name) tenantUsers.push(String(loggedU.name).toUpperCase().trim());
                                                if (loggedU.login) tenantUsers.push(String(loggedU.login).toUpperCase().trim());
                                            }
                                            const deletedCodes = new Set();
                                            // auditList está em ordem decrescente (mais recente primeiro)
                                            for (let ai = auditList.length - 1; ai >= 0; ai--) {
                                                const entry = auditList[ai];
                                                if (!entry || !entry.action) continue;
                                                const entryUser = String(entry.user || '').toUpperCase().trim();
                                                const userMatchesTenant = tenantUsers.length === 0 || tenantUsers.some(tu => tu && (entryUser.includes(tu) || tu.includes(entryUser)));
                                                if (!userMatchesTenant) continue;
                                                if (entry.action === 'CLIENT_DELETE' && entry.before?.codigo) {
                                                    deletedCodes.add(String(entry.before.codigo).trim().toUpperCase());
                                                } else if ((entry.action === 'CLIENT_CREATE' || entry.action === 'CLIENT_EDIT') && entry.after?.codigo) {
                                                    const cCode = String(entry.after.codigo).trim().toUpperCase();
                                                    deletedCodes.delete(cCode);
                                                    if (cCode && !existingCodes.has(cCode)) {
                                                        bestArray.push(entry.after);
                                                        existingCodes.add(cCode);
                                                        healedLocalClients = true;
                                                        console.warn(`🛠️ [Auto-Heal AuditLog] Recuperado cliente ${cCode} (${entry.after.nome}) do log local e sincronizando com nuvem!`);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                } catch (healErr) {
                                    console.warn('[Auto-Heal Clients] Aviso:', healErr);
                                }

                                if (bestArray.length > 0) {
                                    Utils._memStore.clients = bestArray;
                                    try { localStorage.setItem(`tenant_${this.tenantId}_clients`, JSON.stringify(bestArray)); } catch (_) {}
                                    console.log(`[Cloud] ✅ clients: ${bestArray.length} registros em memória (melhor fonte).`);
                                    if (window._refreshClientVars) window._refreshClientVars(bestArray);
                                    if (window.renderClientsList) window.renderClientsList();
                                    if (healedLocalClients) {
                                        console.log(`☁️ [Auto-Heal Clients] Enviando lista unificada (${bestArray.length} clientes) para o Firestore...`);
                                        this.save('clients', bestArray);
                                    }
                                    continue;
                                }
                            } catch (chunkErr) {
                                console.warn('[Cloud] Erro ao carregar chunks de clients:', chunkErr);
                            }
                        }

                        if (doc.exists) {
                            await _saveDocToLocal(key, doc);
                        } else if (this.tenantId === 'ltdistribuidora') {
                            console.log(`🕵️ [Migration] ${key} não encontrado em ${this.tenantId}. Buscando em parreiralog...`);
                            try {
                                const oldDoc = await window.db.collection('tenants').doc('parreiralog').collection('legacy_store').doc(key).get();
                                if (oldDoc.exists) {
                                    const oldData = oldDoc.data();
                                    console.log(`📦 [Migration] Conteúdo encontrado em parreiralog. MIGRANDO...`);
                                    window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(key).set(oldData);
                                    if (oldData.isChunked) {
                                        console.warn('Skipping chunked migration auto-copy');
                                    } else {
                                        if (oldData.content) this.processIncomingData(key, oldData.content);
                                    }
                                }
                            } catch (migErr) { console.warn('Migration check failed', migErr); }
                        }
                    }
                    setTimeout(() => { 
                        if (window.renderAppHistory) window.renderAppHistory(); 
                        if (window.renderDashboard) window.renderDashboard();
                    }, 100);
                } catch (error) { console.error('Cloud Load Error', error); }

                this.listen();
                this.startBackgroundSync();
                return true;
            }

            // --- LOCAL SIMULATION MODE (Fallback) ---
            if (!window.db) {
                console.log('⚠️ [Cloud] Sem Firebase. Usando Simulação Local.');

                keys.forEach(key => {
                    const simKey = `tenant_${this.tenantId}_${key}`;
                    const existingData = localStorage.getItem(simKey);

                    if (!existingData) {
                        // Migration Fallback Local: parreiralog → ltdistribuidora
                        if (this.tenantId === 'ltdistribuidora') {
                            const oldKey = `tenant_parreiralog_${key}`;
                            const oldData = localStorage.getItem(oldKey);
                            if (oldData) {
                                console.log(`📦 [LocalMigration] Migrando ${key} para ltdistribuidora`);
                                localStorage.setItem(simKey, oldData);
                            }
                        }
                    }
                });

                setTimeout(() => {
                    if (window.renderUserList) window.renderUserList();
                    if (window.renderClientsList) window.renderClientsList();
                    if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                    if (window.renderRulesList) window.renderRulesList();
                    if (window.renderAppHistory) window.renderAppHistory();
                }, 100);

                this.listen();
                this.startBackgroundSync();
                return true;
            }
            return true;
        },


        // --- HELPER: Puxar partes e remontar ---
        async loadChunks(key, count) {
            console.log(`📥 Baixando ${count} partes de ${key}...`);
            let fullData = [];
            const promises = [];

            for (let i = 0; i < count; i++) {
                promises.push(
                    window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(`${key}_chunk_${i}`).get()
                );
            }

            try {
                const docs = await Promise.all(promises);
                // Ordenar por índice só por garantia (mas Promise.all mantem ordem do array de promises)
                docs.forEach(d => {
                    if (d.exists) {
                        const chunkData = JSON.parse(d.data().content);
                        fullData = fullData.concat(chunkData);
                    }
                });
                console.log(`✅ ${key} reconstruído: ${fullData.length} itens.`);
                return fullData;
            } catch (e) {
                console.error("Erro ao baixar chunks", e);
                return [];
            }
        },

        // --- HELPER: Carrega chunks no formato key__N (double underscore) ---
        async _loadChunkedKey(key, totalChunks) {
            const promises = [];
            for (let i = 0; i < totalChunks; i++) {
                promises.push(
                    window.db.collection('tenants').doc(this.tenantId || Utils.Cloud.tenantId)
                        .collection('legacy_store').doc(`${key}__${i}`).get()
                );
            }
            try {
                const docs = await Promise.all(promises);
                let fullData = [];
                docs.forEach(d => {
                    if (d.exists && d.data().content) {
                        try { fullData = fullData.concat(JSON.parse(d.data().content)); }
                        catch(e) { console.warn('[Cloud] Erro ao parsear chunk:', d.id, e); }
                    }
                });
                console.log(`[Cloud] _loadChunkedKey(${key}): ${fullData.length} itens reconstruídos de ${totalChunks} chunks.`);
                return fullData;
            } catch (e) {
                console.error('[Cloud] Falha ao carregar chunks:', e);
                return [];
            }
        },

        // --- LÓGICA CENTRAL DE RECEBIMENTO DE DADOS ---
        processIncomingData(key, cloudContentString) {
            this._resolveTenantId();
            console.log(`📩 [Cloud] Recebendo ${key}: ${cloudContentString ? cloudContentString.length + ' chars' : 'null'}`);
            const storageKey = `tenant_${this.tenantId}_${key}`;
            const localContent = localStorage.getItem(storageKey);

            // 1. Anti-Echo (60s) - Proteção contra sobrescrita após importação/limpeza
            const lastWrite = Utils.lastWriteTime[key] || 0;
            const timeSinceWrite = Date.now() - lastWrite;
            if (timeSinceWrite < 60000) {
                // v3.11.74 FIX: Se o dado local está VAZIO para chaves críticas, o Anti-Echo
                // NÃO bloqueia — dados da nuvem são aceitos para evitar tela em branco.
                const CRITICAL_KEYS_AE = ['carrier_list', 'carrier_configs', 'carrier_info_v2', 'freight_tables', 'clients'];
                if (CRITICAL_KEYS_AE.includes(key)) {
                    const localVal = localContent;
                    const memEmpty = key === 'clients' && (!Array.isArray(Utils._memStore.clients) || Utils._memStore.clients.length === 0);
                    const localEmpty = memEmpty || !localVal || localVal === '[]' || localVal === '{}' || localVal === 'null';
                    if (localEmpty) {
                        console.log(`🛡️ [Anti-Echo] Chave crítica '${key}' está vazia localmente — aceitando dados da nuvem (ignorando Anti-Echo).`);
                        // Não retorna — deixa o fluxo continuar
                    } else {
                        console.log(`🛡️ [Anti-Echo] Ignorando nuvem para ${key} (escrita há ${Math.round(timeSinceWrite / 1000)}s).`);
                        return;
                    }
                } else {
                    console.log(`🛡️ [Anti-Echo] Ignorando nuvem para ${key} (escrita há ${Math.round(timeSinceWrite / 1000)}s).`);
                    return;
                }
            }

            // 2. Anti-Rollback CRÍTICO para chaves de configuração e clientes (v3.25.12)
            // Se a nuvem trouxer array vazio mas o local/memória tem dados, MANTER o local e RE-HEALAR a nuvem
            const CRITICAL_KEYS = ['carrier_list', 'freight_tables', 'carrier_configs', 'clients'];
            const _hasMemClients = key === 'clients' && Array.isArray(Utils._memStore?.clients) && Utils._memStore.clients.length > 0;
            if (CRITICAL_KEYS.includes(key) && cloudContentString === '[]' && (_hasMemClients || (localContent && localContent !== '[]' && localContent !== 'null'))) {
                console.warn(`🛡️ [Anti-Rollback] Nuvem tem [] para "${key}" mas local tem dados. Mantendo local e re-enviando para nuvem.`);
                try {
                    const localData = JSON.parse(localContent);
                    if (Array.isArray(localData) && localData.length > 0) {
                        // Re-salva dados locais na nuvem para corrigir Firestore corrompido
                        Utils.lastWriteTime[key] = Date.now();
                        this.save(key, localData);
                    }
                } catch(e) { console.warn('[Anti-Rollback] Erro ao re-healar nuvem:', e); }
                return;
            }

            // 3. Anti-Rollback (Tamanho) - Aceita dados válidos da nuvem
            if (cloudContentString && cloudContentString.length >= 2) {
                const memClientsOutdated = key === 'clients' && (!Array.isArray(Utils._memStore.clients) || JSON.stringify(Utils._memStore.clients).length !== cloudContentString.length);
                if (cloudContentString !== localContent || memClientsOutdated) {
                    console.log(`🔄 [SaaS] Atualizando local: ${key}`);

                    // clients vai para memória + localStorage (persistência entre reloads)
                    // v3.25.12 FIX: Proteção contra snapshot vazio ou regressão por formato antigo/chunk parcial
                    if (key === 'clients') {
                        try {
                            const parsed = JSON.parse(cloudContentString);
                            const prevMem = Array.isArray(Utils._memStore?.clients) ? Utils._memStore.clients : [];
                            if (!Array.isArray(parsed) || parsed.length === 0) {
                                if (prevMem.length > 0) {
                                    console.warn(`🛡️ [Anti-Rollback Clients] Ignorado snapshot vazio da nuvem (mantidos ${prevMem.length} clientes em memória).`);
                                    return;
                                }
                            } else if (prevMem.length > 20 && parsed.length < prevMem.length * 0.5) {
                                console.warn(`🛡️ [Anti-Rollback Clients] Ignorado snapshot reduzido (${parsed.length} vs ${prevMem.length} em memória) para evitar apagão de clientes.`);
                                return;
                            }
                            Utils._memStore.clients = parsed;
                            try { localStorage.setItem(storageKey, cloudContentString); } catch(e) {}
                            if (window._refreshClientVars) window._refreshClientVars(parsed);
                            if (window.renderClientsList) window.renderClientsList();
                        } catch(e) { console.warn('[Cloud] Erro ao parsear clients da nuvem:', e); }
                    } else if (key === 'app_romaneios') {
                        // v3.22.5 FIX DEFINITIVO: app_romaneios NUNCA vai para localStorage
                        try {
                            Utils._memStore['app_romaneios'] = JSON.parse(cloudContentString);
                            console.log(`📦 [Quota] onSnapshot app_romaneios: ${Utils._memStore['app_romaneios'].length} itens em memória (localStorage ignorado).`);
                        } catch(e) { console.warn('[Cloud] Erro ao parsear app_romaneios:', e); }
                        if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();
                    } else {
                        try {
                            const parsed = JSON.parse(cloudContentString);
                            if (key === 'dispatches' && Array.isArray(Utils._memStore['dispatches']) && Utils._memStore['dispatches'].length > 0 && Array.isArray(parsed)) {
                                const mergedMap = new Map();
                                parsed.forEach(d => { if (d) mergedMap.set(String(d.id || d.codigo), d); });
                                Utils._memStore['dispatches'].forEach(d => { if (d) mergedMap.set(String(d.id || d.codigo), d); });
                                Utils._memStore['dispatches'] = Array.from(mergedMap.values());
                            } else {
                                Utils._memStore[key] = parsed;
                            }
                        } catch (parseErr) {}

                        try {
                            localStorage.setItem(storageKey, cloudContentString);
                        } catch (quotaErr) {
                            Utils._freeStorageSpace(key);
                            try { localStorage.setItem(storageKey, cloudContentString); } catch (_) {}
                        }

                        // UI Refresh
                        if (key === 'dispatches') {
                            if (window.renderDashboard) window.renderDashboard();
                            if (window.renderAppHistory) window.renderAppHistory();
                            console.log(`📡 [SaaS] Despachos sincronizados de outra máquina: ${(Utils._memStore['dispatches'] || []).length} itens.`);
                        }
                        if (key === 'freight_tables' && window.renderRulesList) window.renderRulesList();
                        if (key === 'carrier_configs' && window.renderCarrierConfigs) window.renderCarrierConfigs();
                        if (key === 'app_users' && window.renderUserList) window.renderUserList();
                        if (key === 'carrier_list') {
                            if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                            if (window.renderDashboard) window.renderDashboard();
                        }
                        // v3.11.75: Notifica app.js para atualizar variáveis de closure quando
                        // dados críticos de transportadora chegam via onSnapshot (sync em tempo real).
                        const CARRIER_REALTIME_KEYS = ['carrier_list', 'carrier_configs', 'freight_tables', 'carrier_info_v2'];
                        if (CARRIER_REALTIME_KEYS.includes(key) && window._refreshCarrierVars) {
                            window._refreshCarrierVars(`onSnapshot:${key}`);
                        }
                        if (key === 'app_sellers' && window.renderSellersList) {
                            window.renderSellersList();
                            if (window.populateSellersSelector) window.populateSellersSelector();
                        }
                        if (key === 'app_settings' && window.loadAppSettings) window.loadAppSettings();
                    }
                }
            } else {
                // Nuvem realmente vazia/nula (menos de 2 chars)
                // Proteção: Só apagar local se realmente quisermos (por enquanto, PROTEÇÃO ATIVA: não apaga)
                if (localContent) {
                    console.warn(`⚠️ [SaaS] Nuvem inválida para ${key}, mas local existe. Mantendo local.`);
                }
            }
        },

        listen() {
            this._resolveTenantId();
            // --- FIREBASE MODE ---
            if (typeof firebase !== 'undefined' && window.db && this.hasTenant() && !window.hasAttachedListeners) {
                window.hasAttachedListeners = true;
                const keys = ['freight_tables', 'carrier_list', 'carrier_configs', 'company_data', 'app_users', 'carrier_info_v2', 'clients', 'invoice_history', 'app_sellers', 'app_settings', 'app_romaneios', 'delivery_history', 'dispatches'];
                console.log(`📡 Iniciando Sync SaaS (Firestore) para: ${this.tenantId}`);

                
                // Real-time listener for dispatches_db (Sync across PCs)
                window.db.collection('tenants').doc(this.tenantId).collection('dispatches_db')
                    .where('status', '==', 'Pendente Despacho')
                    .onSnapshot((snapshot) => {
                        let local = Utils.getStorage('dispatches') || [];
                        if ((!Array.isArray(local) || local.length === 0) && Utils._memStore && Array.isArray(Utils._memStore['dispatches'])) {
                            local = Utils._memStore['dispatches'];
                        }
                        let modified = false;
                        
                        snapshot.forEach(doc => {
                            const data = doc.data();
                            const idx = local.findIndex(d => String(d.id || d.codigo) === String(data.id || data.codigo));
                            if (idx === -1) {
                                local.push(data);
                                modified = true;
                            } else {
                                local[idx] = data;
                                modified = true;
                            }
                        });

                        if (modified) {
                            const storageKey = Utils._storageKey('dispatches');
                            const compacted = Utils._compactDispatchesForLocal ? Utils._compactDispatchesForLocal(local) : local;
                            try {
                                localStorage.setItem(storageKey, JSON.stringify(compacted));
                            } catch (qErr) {
                                Utils._freeStorageSpace('dispatches');
                                try { localStorage.setItem(storageKey, JSON.stringify(compacted)); } catch (_) {}
                            }
                            Utils._memStore['dispatches'] = compacted;
                            // v3.25.12: Atualiza cache incrementalmente em vez de invalidar todos os 4.100+ docs
                            if (Utils.Cloud && typeof Utils.Cloud.upsertDispatchInCache === 'function') {
                                snapshot.forEach(doc => Utils.Cloud.upsertDispatchInCache(doc.data()));
                            }
                            if (window.renderDashboard) window.renderDashboard();
                        }
                    });

                keys.forEach(key => {
                    window.db.collection('tenants').doc(this.tenantId).collection('legacy_store').doc(key).onSnapshot(async (doc) => {
                        if (doc.exists) {
                            const data = doc.data();
                            if (data.isChunked) {
                                console.log(`[onSnapshot] Chunks detectados para ${key}. Carregando...`);
                                const fullArray = await this.loadChunks(key, data.chunkCount);
                                if (fullArray.length > 0) {
                                    this.processIncomingData(key, JSON.stringify(fullArray));
                                }
                            } else {
                                this.processIncomingData(key, data.content);
                            }
                        } else {
                            this.processIncomingData(key, null); // Clear if deleted
                        }
                    });
                });
                return;
            }

            // --- SIMULATED CLOUD MODE ---
            if (!window.db && !window.hasAttachedListeners) {
                window.hasAttachedListeners = true;
                console.log(`📡 Iniciando Sync SaaS (Simulado) para: ${this.tenantId}`);

                window.addEventListener('storage', (e) => {
                    if (e.key && e.key.startsWith(`tenant_${this.tenantId}_`)) {
                        const internalKey = e.key.replace(`tenant_${this.tenantId}_`, '');
                        console.log(`📥 [SimCloud] Update de outra aba: ${internalKey}`);
                        // Dado já está na chave prefixada — apenas atualiza a UI
                        if (internalKey === 'dispatches') {
                            if (window.renderDashboard) window.renderDashboard();
                            if (window.renderAppHistory) window.renderAppHistory();
                        }
                        if (internalKey === 'freight_tables' && window.renderRulesList) window.renderRulesList();
                        if (internalKey === 'carrier_list' && window.renderCarrierConfigs) window.renderCarrierConfigs();
                        if (internalKey === 'app_settings' && window.loadAppSettings) window.loadAppSettings();
                        if (internalKey === 'app_sellers' && window.renderSellersList) window.renderSellersList();
                        if (internalKey === 'app_users' && window.renderUserList) window.renderUserList();
                    }
                });
            }
        },

        listenToCloudChanges: (keys) => { }, // Legacy stub

        normalizeString: (str) => {
            if (!str) return '';
            return str.toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
        }
    }
};

// ----------  UI HELPERS (Mantidos) ----------
// ----------  UI HELPERS (User Management) ----------

window.renderUserList = function () {
    const tbody = document.getElementById('userListBody');
    if (!tbody) {
        console.warn('renderUserList: userListBody not found.');
        return;
    }

    tbody.innerHTML = '';
    let users = Utils.getStorage('app_users') || [];

    // Sort: ADM primeiro, depois Supervisor, depois demais
    users.sort((a, b) => {
        const roles = { 'adm': 0, 'supervisor': 1, 'admin': 1, 'user': 2, 'motoboy': 3, 'motorista': 3 };
        return (roles[a.role] || 9) - (roles[b.role] || 9);
    });

    if (users.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding: 1.5rem; color: var(--text-secondary); font-style: italic;">Nenhum usuário cadastrado.</td></tr>`;
        return;
    }

    users.forEach((u, idx) => {
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid var(--border-color)';

        let roleBadge = '';
        switch (u.role) {
            case 'adm': roleBadge = '<span style="background: rgba(139,92,246,0.12); color: #7c3aed; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">🛡️ ADM</span>'; break;
            case 'supervisor': roleBadge = '<span style="background: rgba(59,130,246,0.1); color: var(--primary-color); padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">Supervisor</span>'; break;
            case 'motoboy': roleBadge = '<span style="background: rgba(245, 158, 11, 0.1); color: #d97706; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">🏍️ Motoboy</span>'; break;
            case 'motorista': roleBadge = '<span style="background: rgba(16, 185, 129, 0.1); color: #059669; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">🚗 Motorista</span>'; break;
            default: roleBadge = '<span style="background: rgba(107, 114, 128, 0.1); color: var(--text-secondary); padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">Operacional</span>';
        }

        const isMe = false; // TODO: Check logged user

        tr.innerHTML = `
            <td style="padding: 0.8rem 0.6rem;">
                <div style="font-weight: 600; color: var(--text-primary); font-size: 0.9rem;">${u.name}</div>
                <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 2px;">Login: <code style="background:rgba(0,0,0,0.05); padding:1px 4px; border-radius:4px;">${u.login}</code></div>
            </td>
            <td style="padding: 0.8rem 0.6rem; vertical-align: middle;">
                ${roleBadge}
            </td>
            <td style="padding: 0.8rem 0.6rem; text-align: center; vertical-align: middle;">
                <div style="display: flex; gap: 4px; justify-content: center;">
                    <button class="btn btn-secondary" onclick="window.openUserEditModal('${u.login}')" title="Editar Usuário" style="padding: 4px 6px; height: 32px; display: flex; align-items: center; gap: 2px;">
                        <span class="material-icons-round" style="font-size: 1rem;">edit</span>
                        <span style="font-size: 0.75rem; font-weight: 600;">Editar</span>
                    </button>
                    ${u.login === 'admin' ? '' : `
                    <button class="btn btn-danger" onclick="window.deleteUser('${u.login}')" title="Excluir Usuário" style="padding: 4px 6px; height: 32px; background: rgba(239, 68, 68, 0.1); color: var(--accent-danger); border: none; display: flex; align-items: center; gap: 2px;">
                        <span class="material-icons-round" style="font-size: 1rem;">delete</span>
                        <span style="font-size: 0.75rem; font-weight: 600;">Excluir</span>
                    </button>`}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.deleteUser = function (userLogin) {
    let users = Utils.getStorage('app_users') || [];
    const idx = users.findIndex(u => u.login === userLogin);
    if (idx < 0) return;
    const user = users[idx];
    if (user && confirm(`Tem certeza que deseja remover o usuário "${user.name}"?`)) {
        users.splice(idx, 1);
        Utils.saveRaw('app_users', JSON.stringify(users));
        window.renderUserList();
        window.showToast('Usuário removido com sucesso.');
    }
};

window.openUserEditModal = function (userLogin) {
    const users = Utils.getStorage('app_users');
    const idx = users.findIndex(u => u.login === userLogin);
    if (idx < 0) return;
    const user = users[idx];

    // Supports new IDs
    const nameEl = document.getElementById('newUserName');
    const loginEl = document.getElementById('newUserLogin');
    const passEl = document.getElementById('newUserPass');
    const roleEl = document.getElementById('newUserRole');

    // Fallback/Legacy IDs just in case
    const nameEl2 = document.getElementById('regUserName');

    const targetName = nameEl || nameEl2;
    const targetLogin = loginEl || document.getElementById('regUserLogin');
    const targetPass = passEl || document.getElementById('regUserPass');
    const targetRole = roleEl || document.getElementById('regUserRole');

    if (targetName) targetName.value = user.name;
    if (targetLogin) targetLogin.value = user.login;
    if (targetPass) targetPass.value = user.pass;
    if (targetRole) targetRole.value = user.role;

    // Save the original login for reference (as index is frail to re-ordering)
    window.__editingUserLogin = user.login;
    window.__editingUserIdx = idx; // Keep for backward compatibility with app.js

    // Change button text
    const form = document.getElementById('formNewUser');
    if (form) {
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
            btn.innerHTML = '<span class="material-icons-round" style="font-size: 1.2rem; margin-right:5px;">save</span> ATUALIZAR USUÁRIO';
            btn.classList.add('btn-warning');
        }
    }

    window.showToast(`✏️ Editando: ${user.name}. Altere os dados no formulário ao lado.`);

    if (targetName) targetName.focus();
    
    // Smooth scroll to the form so the user sees it (helps UX)
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// Handle Form Submit (Call this from app.js or attach here if possible, but app.js usually handles events)
// We will export a handler to be used
window.handleUserFormSubmit = function (e) {
    e.preventDefault();
    const nameEl = document.getElementById('newUserName');
    const loginEl = document.getElementById('newUserLogin');
    const passEl = document.getElementById('newUserPass');
    const roleEl = document.getElementById('newUserRole');

    if (!nameEl || !loginEl || !passEl) return;

    const name = nameEl.value.trim();
    const login = loginEl.value.trim();
    const pass = passEl.value.trim();
    const role = roleEl.value;

    if (!name || !login || !pass) {
        alert('Preencha todos os campos.');
        return;
    }

    let users = Utils.getStorage('app_users') || [];

    const editLogin = window.__editingUserLogin;
    const isEditing = typeof editLogin === 'string' && editLogin.trim() !== '';

    if (isEditing) {
        // Modo Edição
        const realIdx = users.findIndex(u => u.login === editLogin);
        if (realIdx >= 0) {
            // Check if they tried to change their login to an EXISTING one (other than theirs)
            if (login !== editLogin && users.some(u => u.login === login)) {
                alert('Este novo login já está sendo usado por outro usuário.');
                return;
            }
            users[realIdx] = { name, login, pass, role };
        }
        window.__editingUserLogin = null;
        window.__editingUserIdx = -1; // Reset flag
        window.showToast('Usuário atualizado!');

        // Reset Button
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) {
            btn.innerHTML = '<span class="material-icons-round" style="font-size: 1.2rem; margin-right:5px;">person_add</span> CADASTRAR';
            btn.classList.remove('btn-warning');
        }

    } else {
        // Create
        if (users.find(u => u.login === login)) {
            alert('Login já existe. Escolha outro.');
            return;
        }
        users.push({ name, login, pass, role });
        window.showToast('Usuário cadastrado com sucesso!');
    }

    Utils.saveRaw('app_users', JSON.stringify(users));
    window.renderUserList();

    // Clear form
    nameEl.value = '';
    loginEl.value = '';
    passEl.value = '';
    roleEl.value = 'user';
    nameEl.focus();
};

// ═══════════════════════════════════════════════════════════
// AUDIT LOG — Utils.writeLog
// Grava um evento de auditoria no Firestore e no localStorage.
// Retenção: 90 dias. Visibilidade: admin/supervisor.
// ═══════════════════════════════════════════════════════════
Utils.writeLog = async function(action, entity, description, before = null, after = null) {
    try {
        const loggedUser = Utils.getStorage('logged_user');
        const entry = {
            timestamp: new Date().toISOString(),
            user: loggedUser ? (loggedUser.name || loggedUser.login || 'Sistema') : 'Sistema',
            userRole: loggedUser ? (loggedUser.role || 'user') : 'system',
            action,
            entity,
            description,
            before: before ? JSON.parse(JSON.stringify(before)) : null,
            after:  after  ? JSON.parse(JSON.stringify(after))  : null
        };

        // ── 1. Firestore (persistência primária) ──
        if (window.db && Utils.Cloud && Utils.Cloud.hasTenant()) {
            try {
                await window.db
                    .collection('tenants').doc(Utils.Cloud.tenantId)
                    .collection('audit_log').add(entry);
            } catch (e) {
                console.warn('[AuditLog] Falha ao gravar no Firestore:', e.message);
            }
        }

        // ── 2. localStorage (fallback / acesso offline) ──
        const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
        const cutoff = new Date(Date.now() - NINETY_DAYS_MS).toISOString();
        let local = [];
        try { local = Utils.getStorage('audit_log') || []; } catch (_) {}
        local.unshift(entry);
        // Purge entries older than 90 days and cap at 2000
        local = local.filter(e => e.timestamp > cutoff).slice(0, 2000);
        try {
            Utils._memStore['audit_log'] = local;
            localStorage.setItem('audit_log', JSON.stringify(local));
        } catch (_) {}

    } catch (err) {
        console.warn('[AuditLog] Erro inesperado:', err);
    }
};

// ═══════════════════════════════════════════════════════════
// GERADOR NATIVO CODE 128B EM SVG (v3.21.0 - Fase 2)
// Gera códigos de barras 100% vetorizados, sem CDN e sem dependência externa
// ═══════════════════════════════════════════════════════════
Utils.generateBarcode128 = function(text, opts = {}) {
    if (!text) return '';
    const height = opts.height || 38;
    const showText = opts.showText !== false;
    const fontSize = opts.fontSize || 9;
    const barWidth = opts.barWidth || 1.3;

    const PATTERNS = [
        '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
        '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
        '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
        '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
        '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
        '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
        '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
        '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
        '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
        '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
        '114131','311141','411131','211412','211214','211232','2331112'
    ];

    const codes = [104]; // Start B
    const cleanStr = String(text).trim();
    for (let i = 0; i < cleanStr.length; i++) {
        const v = cleanStr.charCodeAt(i) - 32;
        if (v >= 0 && v <= 95) {
            codes.push(v);
        }
    }
    let chk = codes[0];
    for (let i = 1; i < codes.length; i++) {
        chk += codes[i] * i;
    }
    codes.push(chk % 103);
    codes.push(106); // Stop pattern

    let pattern = '';
    for (let i = 0; i < codes.length; i++) {
        pattern += PATTERNS[codes[i]] || '';
    }

    let rects = [];
    let x = 10;
    let isBar = true;
    for (let i = 0; i < pattern.length; i++) {
        const w = parseInt(pattern[i], 10);
        if (isBar) {
            rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`);
        }
        x += w;
        isBar = !isBar;
    }
    x += 10;
    const totalW = x;
    const totalH = showText ? height + 13 : height;
    const svgW = Math.round(totalW * barWidth);

    return `<svg viewBox="0 0 ${totalW} ${totalH}" width="${svgW}px" height="${totalH}px" style="display:inline-block; vertical-align:middle; background:#fff; padding:2px;" xmlns="http://www.w3.org/2000/svg">
        <g>${rects.join('')}</g>
        ${showText ? `<text x="${totalW / 2}" y="${height + 10}" text-anchor="middle" font-family="monospace, Courier, sans-serif" font-size="${fontSize}" fill="#000" font-weight="bold">${cleanStr}</text>` : ''}
    </svg>`;
};

// ═══════════════════════════════════════════════════════════
// BIP SONORO PROFISSIONAL DE EXPEDIÇÃO (Web Audio API nativa)
// ═══════════════════════════════════════════════════════════
Utils.playBeep = function(type = 'success') {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'success') {
            osc.frequency.setValueAtTime(1760, ctx.currentTime);
            gain.gain.setValueAtTime(0.12, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.08);
        } else if (type === 'warn') {
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.12);
        } else {
            osc.frequency.setValueAtTime(330, ctx.currentTime);
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.18);
        }
    } catch (_) {}
};


