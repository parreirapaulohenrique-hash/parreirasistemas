// WMS Estoque - Stock queries
// est-consulta: Search by SKU/description
// est-endereco: Search by address

window.loadEstoqueView = function (viewId) {
    const container = document.getElementById('view-dynamic');
    if (!container) return;

    if (viewId === 'est-consulta') {
        renderConsultaEstoque(container);
    } else if (viewId === 'est-endereco') {
        renderConsultaEndereco(container);
    } else if (viewId === 'est-kardex') {
        renderKardexView(container);
    } else if (viewId === 'est-reabastecimento') {
        renderReabastecimentoView(container);
    }
};

// --- Stock Manager (Persistence Layer) ---
window.StockManager = {
    getData: function () {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const raw = localStorage.getItem('wms_mock_data' + suf);
        if (!raw) return { addresses: [] };
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return { addresses: parsed };
            }
            if (parsed && Array.isArray(parsed.addresses)) {
                return parsed;
            }
            return { addresses: [] };
        } catch (e) {
            return { addresses: [] };
        }
    },

    saveData: function (data) {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const addrs = Array.isArray(data) ? data : (data && Array.isArray(data.addresses) ? data.addresses : []);
        localStorage.setItem('wms_mock_data' + suf, JSON.stringify(addrs));
    },

    // Log Transaction (Kardex Local + Firestore)
    logTransaction: function (type, sku, qty, doc, reason, endereco = '-') {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const logs = JSON.parse(localStorage.getItem('wms_kardex' + suf) || '[]');
        const user = (typeof ParreiraAuth !== 'undefined' && ParreiraAuth.getSessao) ? ParreiraAuth.getSessao() : JSON.parse(localStorage.getItem('logged_user') || '{"login":"system"}');
        const id = `LOG-${Date.now()}`;
        const entry = {
            id,
            data: new Date().toISOString(),
            tipo: type, // 'ENTRADA', 'SAIDA', 'AJUSTE', 'PICKING', 'REABASTECIMENTO'
            sku: sku,
            qtd: qty,
            endereco: endereco,
            doc: doc || '-',
            motivo: reason || '-',
            usuario: user.nome || user.login || 'system'
        };
        logs.unshift(entry);
        if (logs.length > 1000) logs.pop();
        localStorage.setItem('wms_kardex' + suf, JSON.stringify(logs));

        // Sincronização em nuvem Firestore (resiliente)
        if (window.WmsStore && window.WmsStore.registrarKardex) {
            window.WmsStore.registrarKardex(entry).catch(e => console.warn('[Kardex] Falha ao registrar log no Firestore:', e.message));
        }
    },

    // Add stock to a location (Receiving)
    add: function (sku, qty, locationId, desc = '', unit = 'UN', docRef = '') {
        const data = this.getData();
        const addrIndex = data.addresses.findIndex(a => (a.id || a.address) === locationId);

        if (addrIndex >= 0) {
            const addr = data.addresses[addrIndex];
            // If already occupied by same SKU, add qty
            if (addr.status === 'OCUPADO' && addr.sku === sku) {
                addr.qty = (addr.qty || 0) + qty;
            } else {
                // Overwrite or fill empty
                addr.status = 'OCUPADO';
                addr.sku = sku;
                addr.product = desc; // Store description
                addr.qty = qty;
                addr.unit = unit;
                addr.lote = `L${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(4, '0')}`;
                addr.validade = '';
            }
            this.saveData(data);
            this.logTransaction('ENTRADA', sku, qty, docRef, `Armazenagem em ${locationId}`);
            return true;
        }
        return false;
    },

    // Check available stock (Qty - Reserved)
    getAvailable: function (sku) {
        const data = this.getData();
        return data.addresses
            .filter(a => a.sku === sku && a.status === 'OCUPADO')
            .reduce((sum, a) => sum + (a.qty - (a.reserved || 0)), 0);
    },

    // Reserve stock (Picking)
    reserve: function (sku, qty) {
        const data = this.getData();
        let remaining = qty;

        // Find locations with this SKU, sorted by FIFO or Lote (simplified: just list)
        const candidates = data.addresses.filter(a => a.sku === sku && a.status === 'OCUPADO' && (a.qty - (a.reserved || 0)) > 0);

        for (const addr of candidates) {
            if (remaining <= 0) break;

            const available = addr.qty - (addr.reserved || 0);
            const take = Math.min(available, remaining);

            addr.reserved = (addr.reserved || 0) + take;
            remaining -= take;
        }

        this.saveData(data);
        return remaining === 0; // True if fully reserved
    },

    // Commit stock (Shipment - Decrement)
    commit: function (sku, qty, docRef = '') {
        const data = this.getData();
        let remaining = qty;

        const candidates = data.addresses.filter(a => a.sku === sku && a.status === 'OCUPADO');

        for (const addr of candidates) {
            if (remaining <= 0) break;

            // Prioritize reserved stock
            if (addr.reserved > 0) {
                const take = Math.min(addr.reserved, remaining);
                addr.reserved -= take;
                addr.qty -= take;
                remaining -= take;
            } else if (addr.qty > 0) {
                const take = Math.min(addr.qty, remaining);
                addr.qty -= take;
                remaining -= take;
            }

            // Free up address if empty
            if (addr.qty <= 0) {
                addr.status = 'LIVRE';
                delete addr.sku;
                delete addr.product;
                delete addr.qty;
                delete addr.reserved;
                delete addr.lote;
            }
        }

        this.saveData(data);
        this.logTransaction('SAIDA', sku, qty, docRef || '-', 'Expedição/Picking');

        // Sincroniza baixa atômica no Firestore
        if (window.WmsStore && window.WmsStore.efetivarBaixaEstoque) {
            window.WmsStore.efetivarBaixaEstoque(sku, qty, docRef).catch(() => { });
        }
    },

    // Get aggregated stock for view
    getStockList: function () {
        const data = this.getData();
        const stockMap = {};

        data.addresses.forEach(a => {
            if (a.status === 'OCUPADO' && a.sku) {
                // Aggregated view not used by renderConsultaEstoque anymore, 
                // but useful for API. 
                // However, renderConsultaEstoque expects a flat list of lots/locations.
            }
        });

        // Return flat list of occupied addresses for the table (expande múltiplos SKUs por endereço)
        const rows = [];
        data.addresses.forEach(a => {
            if (a.status !== 'OCUPADO') return;
            const addrId = a.id || a.address;
            const isBloq = !!(a.blocked || a.status === 'BLOQUEADO' || a.status === 'QUARENTENA');
            const lista = (Array.isArray(a.itens) && a.itens.length > 0)
                ? a.itens
                : (a.sku ? [{
                    sku: a.sku,
                    produto: a.product || a.produto || a.descricao || 'Produto Sem Nome',
                    qty: a.qty || 0,
                    unit: a.unit || 'UN',
                    lote: a.lote || '-',
                    validade: a.validade || '',
                    reserved: a.reserved || 0
                }] : []);
            lista.forEach(it => {
                if (!it || !it.sku) return;
                const totalFisico = Number(it.qty || 0);
                const reservado = Number(it.reserved || a.reserved || 0);
                const bloqueado = isBloq ? totalFisico : 0;
                const disponivel = isBloq ? 0 : Math.max(0, totalFisico - reservado);
                rows.push({
                    sku: it.sku,
                    desc: it.produto || it.descricao || it.product || a.product || a.produto || a.descricao || 'Produto Sem Nome',
                    endereco: addrId,
                    saldo: disponivel,
                    disponivel,
                    reservado,
                    bloqueado,
                    unidade: it.unit || a.unit || 'UN',
                    status: a.blocked ? 'BLOQUEADO' : 'DISPONÍVEL',
                    lote: it.lote || a.lote || '-',
                    validade: it.validade || a.validade || ''
                });
            });
        });
        return rows;
    }
};

// --- Mock stock data (Replaced by Real Data) ---
function getMockStock() {
    // Seed initial data if empty
    const stock = window.StockManager.getStockList();
    if (stock.length === 0) {
        // Optional: seed some random data one time if needed, 
        // but better to start clean or let Inbound populate it.
        // For now, return empty to respect "Real Mode".
        return [];
    }
    return stock;
}

// --- CONSULTA DE ESTOQUE (by SKU) ---
function renderConsultaEstoque(container) {
    const stock = getMockStock();
    const skusUnicos = new Set(stock.map(p => p.sku)).size;

    // Se a tabela já está montada na tela, atualiza apenas dados e cards sem reconstruir o HTML (evita piscadas)
    if (container && container.querySelector('#est-table') && container.querySelector('#est-tbody')) {
        const lbl = document.getElementById('est-count-label');
        const cSkus = document.getElementById('est-card-skus');
        const cSaldo = document.getElementById('est-card-saldo');
        const cDisp = document.getElementById('est-card-disp');
        const cQuar = document.getElementById('est-card-quar');
        const cBloq = document.getElementById('est-card-bloq');
        if (lbl) lbl.textContent = `${stock.length} registros`;
        if (cSkus) cSkus.textContent = skusUnicos;
        if (cSaldo) cSaldo.textContent = stock.reduce((s, p) => s + p.saldo, 0).toLocaleString('pt-BR');
        if (cDisp) cDisp.textContent = stock.filter(p => p.status === 'DISPONÍVEL').length;
        if (cQuar) cQuar.textContent = stock.filter(p => p.status === 'QUARENTENA').length;
        if (cBloq) cBloq.textContent = stock.filter(p => p.status === 'BLOQUEADO').length;
        if (window.WmsErpCatalog) {
            _enriquecerEstoqueComErp(stock);
        } else {
            window._estoqueData = stock;
            filterEstoque();
        }
        return;
    }

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">search</span>
                    Consulta de Estoque
                </h3>
                <div style="display:flex; align-items:center; gap:.75rem;">
                    <button id="est-btn-recuperar-multi" class="btn btn-secondary" onclick="recuperarMultiSkuInventario()" style="font-size:.8rem; padding:.35rem .8rem;"
                        title="Recupera SKUs que dividiam o mesmo endereço a partir do histórico de inventários na nuvem">
                        <span class="material-icons-round" style="font-size:1rem;">history</span> Recuperar Multi-SKUs
                    </button>
                    <button id="est-btn-carga-erp" class="btn btn-primary" onclick="cargaInicialSaldoErp()" style="display:none; font-size:.8rem; padding:.35rem .8rem;"
                        title="Cria o saldo SEM ENDEREÇO a partir do saldo do ERP, para distribuir pelos endereços">
                        <span class="material-icons-round" style="font-size:1rem;">move_to_inbox</span> Carga inicial do saldo ERP
                    </button>
                    <span id="est-count-label" style="font-size:0.75rem; color:var(--text-secondary);">Total: ${stock.length} registros</span>
                </div>
            </div>
            <div style="padding:1rem 1.5rem; display:flex; gap:1rem; flex-wrap:wrap; align-items:center; border-bottom:1px solid var(--border-color);">
                <input id="est-search-sku" type="text" placeholder="Buscar por SKU ou Descrição..."
                    style="flex:1; min-width:250px; padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; outline:none;"
                    oninput="filterEstoque()">
                <select id="est-filter-status" onchange="filterEstoque()"
                    style="padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; outline:none;">
                    <option value="">Todos Status</option>
                    <option value="DISPONÍVEL">Disponível</option>
                    <option value="A ENDEREÇAR">A endereçar (sem endereço)</option>
                    <option value="QUARENTENA">Quarentena</option>
                    <option value="BLOQUEADO">Bloqueado</option>
                </select>
                <button onclick="filterEstoque()" style="padding:0.6rem 1.2rem; background:var(--primary-color); color:white;
                    border:none; border-radius:var(--radius-md); cursor:pointer; font-size:0.85rem; font-weight:500;">
                    <span class="material-icons-round" style="font-size:1rem; vertical-align:middle;">search</span> Buscar
                </button>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table" id="est-table">
                    <thead>
                        <tr>
                            <th style="min-width:85px; white-space:nowrap;">SKU</th>
                            <th style="min-width:260px; white-space:nowrap;">Descrição</th>
                            <th style="min-width:120px; white-space:nowrap;">Endereço</th>
                            <th style="text-align:right; min-width:95px; white-space:nowrap;" title="Saldo disponível no endereço WMS (descontando bloqueados e reservados)">Disp. WMS</th>
                            <th style="text-align:right; min-width:90px; white-space:nowrap;" title="Saldo disponível do produto no ERP">Disp. ERP</th>
                            <th style="text-align:right; min-width:90px; white-space:nowrap;" title="Diferença de disponíveis: Total Disp. WMS − Disp. ERP">Dif. Disp.</th>
                            <th style="text-align:right; min-width:90px; white-space:nowrap;" title="Quantidade reservada no endereço WMS">Res. WMS</th>
                            <th style="text-align:right; min-width:88px; white-space:nowrap;" title="Quantidade reservada no ERP">Res. ERP</th>
                            <th style="text-align:right; min-width:88px; white-space:nowrap;" title="Diferença de reservados: Total Res. WMS − Res. ERP">Dif. Res.</th>
                            <th style="text-align:right; min-width:92px; white-space:nowrap;" title="Quantidade bloqueada / quarentena no WMS">Bloq. WMS</th>
                            <th style="text-align:right; min-width:90px; white-space:nowrap;" title="Quantidade bloqueada no ERP">Bloq. ERP</th>
                            <th style="text-align:right; min-width:90px; white-space:nowrap;" title="Diferença de bloqueados: Total Bloq. WMS − Bloq. ERP">Dif. Bloq.</th>
                            <th style="min-width:60px; white-space:nowrap;">UN</th>
                            <th style="min-width:95px; white-space:nowrap;">Lote</th>
                            <th style="min-width:90px; white-space:nowrap;">Validade</th>
                            <th style="min-width:110px; white-space:nowrap;">Status</th>
                            <th style="width:90px; text-align:center; white-space:nowrap;">Ação</th>
                        </tr>
                    </thead>
                    <tbody id="est-tbody"></tbody>
                </table>
            </div>
        </div>

        <!-- Summary Cards -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:1rem;">
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Total SKUs</div>
                <div id="est-card-skus" style="font-size:1.3rem; font-weight:700;">${skusUnicos}</div>
            </div>
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Saldo Total</div>
                <div id="est-card-saldo" style="font-size:1.3rem; font-weight:700;">${stock.reduce((s, p) => s + p.saldo, 0).toLocaleString('pt-BR')}</div>
            </div>
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Disponíveis</div>
                <div id="est-card-disp" style="font-size:1.3rem; font-weight:700; color:#10b981;">${stock.filter(p => p.status === 'DISPONÍVEL').length}</div>
            </div>
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">A endereçar</div>
                <div id="est-card-aend" style="font-size:1.3rem; font-weight:700; color:#3b82f6;">0</div>
            </div>
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Quarentena</div>
                <div id="est-card-quar" style="font-size:1.3rem; font-weight:700; color:#f59e0b;">${stock.filter(p => p.status === 'QUARENTENA').length}</div>
            </div>
            <div class="card" style="padding:1rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Bloqueados</div>
                <div id="est-card-bloq" style="font-size:1.3rem; font-weight:700; color:#ef4444;">${stock.filter(p => p.status === 'BLOQUEADO').length}</div>
            </div>
        </div>
    `;

    // Store for filtering
    window._estoqueData = stock;
    if (window.WmsGridFilters && window.WmsGridFilters.enhanceTable) {
        const tbl = document.getElementById('est-table');
        if (tbl) window.WmsGridFilters.enhanceTable(tbl);
    }
    if (window.WmsErpCatalog) {
        if (window._erpSaldoCache && window._erpSaldoCache.n > 0) {
            _aplicarDadosErpSincrono(stock, window._erpSaldoCache);
            if (Date.now() - window._erpSaldoCache.ts > 30000) {
                _enriquecerEstoqueComErp(stock, true);
            }
        } else {
            const tb = document.getElementById('est-tbody');
            if (tb) {
                tb.innerHTML = '<tr><td colspan="17" style="text-align:center; padding:1.5rem; color:var(--text-secondary); font-size:0.85rem;">Carregando saldos WMS + ERP...</td></tr>';
            }
            _enriquecerEstoqueComErp(stock, false);
        }
    } else {
        filterEstoque();
    }
}

function _aplicarDadosErpSincrono(stockEnderecado, cache) {
    const { n, saldos, semEnd } = cache;
    const btn = document.getElementById('est-btn-carga-erp');
    if (btn) btn.style.display = n > 0 ? 'inline-flex' : 'none';
    if (!n) {
        window._estoqueData = stockEnderecado;
        filterEstoque();
        return;
    }
    window._estoqueErpInfo = { comSaldo: [...saldos.values()].filter(s => s.saldoErp > 0).length };
    const linhasSem = semEnd.map(s => ({
        sku: s.sku, desc: s.descricao || 'Produto', endereco: window.WmsErpCatalog.SEM_ENDERECO,
        saldo: Number(s.qtd || 0), disponivel: Number(s.qtd || 0), reservado: 0, bloqueado: 0,
        unidade: s.unidade || 'UN', status: 'A ENDEREÇAR', lote: '-', validade: ''
    }));
    const endDispPorSku = {};
    const endResPorSku = {};
    const endBloqPorSku = {};
    stockEnderecado.forEach(r => {
        const k = String(r.sku || '');
        endDispPorSku[k] = (endDispPorSku[k] || 0) + (Number(r.disponivel ?? r.saldo) || 0);
        endResPorSku[k] = (endResPorSku[k] || 0) + (Number(r.reservado) || 0);
        endBloqPorSku[k] = (endBloqPorSku[k] || 0) + (Number(r.bloqueado) || 0);
    });
    const todas = [...stockEnderecado, ...linhasSem].map(r => {
        const erp = saldos.get(String(r.sku));
        const saldoErp = erp ? erp.saldoErp : null;
        const reservadoErp = erp ? Number(erp.reservadoErp || 0) : null;
        const bloqueadoErp = erp ? Number(erp.bloqueadoErp || 0) : null;
        const totDisp = endDispPorSku[String(r.sku)] || 0;
        const totRes = endResPorSku[String(r.sku)] || 0;
        const totBloq = endBloqPorSku[String(r.sku)] || 0;
        return {
            ...r,
            saldoErp,
            reservadoErp,
            bloqueadoErp,
            diferencaErp: saldoErp == null ? null : (totDisp - Number(saldoErp)),
            diferencaResErp: reservadoErp == null ? null : (totRes - reservadoErp),
            diferencaBloqErp: bloqueadoErp == null ? null : (totBloq - bloqueadoErp),
            desc: (r.desc === 'Produto Sem Nome' && erp) ? erp.descricao : r.desc
        };
    });
    window._estoqueData = todas;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('est-card-skus', new Set(todas.map(p => p.sku)).size.toLocaleString('pt-BR'));
    set('est-card-saldo', todas.reduce((s, p) => s + (Number(p.saldo) || 0), 0).toLocaleString('pt-BR'));
    set('est-card-disp', todas.filter(p => p.status === 'DISPONÍVEL').length.toLocaleString('pt-BR'));
    set('est-card-aend', linhasSem.length.toLocaleString('pt-BR'));
    set('est-count-label', `Total: ${todas.length.toLocaleString('pt-BR')} registros`);
    filterEstoque();
}

// Pré-aquece o cache do catálogo ERP em memória logo após abrir o WMS (abertura instantânea em 0ms)
async function _preaquecerCacheErp() {
    if (!window.WmsErpCatalog) return null;
    const n = await window.WmsErpCatalog.count();
    if (!n) {
        window._erpSaldoCache = { n: 0, saldos: new Map(), semEnd: [], ts: Date.now() };
        return window._erpSaldoCache;
    }
    const [saldos, semEnd] = await Promise.all([window.WmsErpCatalog.saldoMap(), window.WmsErpCatalog.listSemEndereco()]);
    window._erpSaldoCache = { n, saldos, semEnd, ts: Date.now() };
    return window._erpSaldoCache;
}
if (typeof document !== 'undefined') {
    setTimeout(() => { _preaquecerCacheErp().catch(() => { }); }, 350);
}

// Junta o saldo SEM ENDEREÇO e o Saldo ERP (catálogo WmsErpCatalog) às linhas endereçadas do WMS
async function _enriquecerEstoqueComErp(stockEnderecado, silentIfCached = false) {
    if (!window.WmsErpCatalog) { filterEstoque(); return; }
    try {
        const prevSig = window._erpSaldoCache ? `${window._erpSaldoCache.n}|${window._erpSaldoCache.semEnd.length}` : '';
        const cache = await _preaquecerCacheErp();
        if (!cache) {
            window._estoqueData = stockEnderecado;
            filterEstoque();
            return;
        }
        const newSig = `${cache.n}|${cache.semEnd.length}`;
        if (!silentIfCached || newSig !== prevSig) {
            _aplicarDadosErpSincrono(stockEnderecado, cache);
        }
    } catch (e) {
        console.warn('[Estoque] Falha ao carregar dados do ERP:', e.message);
        if (!silentIfCached) {
            window._estoqueData = stockEnderecado;
            filterEstoque();
        }
    }
}

// Carga inicial: saldo SEM ENDEREÇO = saldo ERP − saldo já endereçado no WMS
window.cargaInicialSaldoErp = async function () {
    if (!window.WmsErpCatalog || !window.StockManager) return;
    try {
        const jaTem = (await window.WmsErpCatalog.listSemEndereco()).length;
        const msg = jaTem
            ? `Já existe saldo SEM ENDEREÇO para ${jaTem} produto(s).\n\nRecalcular agora? Cada produto passa a ter: saldo do ERP − saldo já endereçado no WMS.`
            : `Criar o saldo inicial SEM ENDEREÇO a partir do saldo do ERP?\n\nCada produto com saldo positivo no ERP entra como SEM ENDEREÇO (descontando o que já estiver endereçado no WMS).\nDepois, distribua pelos endereços em Estoque → Transferência de Endereço, com origem "SEM ENDEREÇO".`;
        if (!confirm(msg)) return;

        const enderecado = {};
        window.StockManager.getStockList().forEach(r => { enderecado[r.sku] = (enderecado[r.sku] || 0) + (Number(r.saldo) || 0); });
        const r = await window.WmsErpCatalog.carregarSaldoInicial({ saldoEnderecado: enderecado });
        window.StockManager.logTransaction('AJUSTE', '*', r.qtdTotal, 'CARGA-INICIAL-ERP',
            `Carga inicial do saldo ERP: ${r.linhas} produto(s) SEM ENDEREÇO`, window.WmsErpCatalog.SEM_ENDERECO);
        alert(`✅ Saldo inicial carregado: ${r.linhas.toLocaleString('pt-BR')} produto(s), ${r.qtdTotal.toLocaleString('pt-BR')} unidade(s) SEM ENDEREÇO.`);
        renderConsultaEstoque(document.getElementById('view-dynamic'));
    } catch (e) {
        alert('Falha na carga inicial: ' + e.message);
    }
};

window.recuperarMultiSkuInventario = async function () {
    if (!window.WmsStore || typeof window.WmsStore.reconstruirMultiSkuDoHistorico !== 'function') {
        return alert('Módulo WmsStore indisponível.');
    }
    if (!confirm('Restaurar múltiplos SKUs por endereço a partir do histórico de inventários gravado na nuvem?')) return;
    try {
        const res = await window.WmsStore.reconstruirMultiSkuDoHistorico();
        alert(`✅ Recuperação concluída!\n\nEndereços atualizados agora: ${res.enderecosAtualizados}\nItens restaurados agora: ${res.totalItens}\n\n📊 Diagnóstico da Nuvem (Filial atual):\n• Total de lançamentos na nuvem: ${res.totalLogsNuvem} (esta filial: ${res.logsDaFilial}, outras filiais: ${res.logsOutrasFiliais})\n• Lançamentos recuperados do tenant parreira (esta filial): ${res.logsParreiraEmp || 0}\n• Endereços distintos com histórico: ${res.enderecosComHistorico}\n• SKUs distintos por endereço nesta filial: ${res.totalItensUnicosFilial}`);
        renderConsultaEstoque(document.getElementById('view-dynamic'));
    } catch (e) {
        alert('Erro ao recuperar Multi-SKUs: ' + (e.message || e));
    }
};

window.filterEstoque = function () {
    const search = (document.getElementById('est-search-sku')?.value || '').toLowerCase();
    const statusFilter = document.getElementById('est-filter-status')?.value || '';
    const stock = window._estoqueData || [];
    const tbody = document.getElementById('est-tbody');
    if (!tbody) return;

    const filtered = stock.filter(p => {
        const matchSearch = !search || String(p.sku).toLowerCase().includes(search) || String(p.desc).toLowerCase().includes(search);
        const matchStatus = !statusFilter || p.status === statusFilter;
        return matchSearch && matchStatus;
    });

    const estCountEl = document.getElementById('est-count-label');
    if (estCountEl) {
        const temFiltroTopo = !!(search || statusFilter);
        estCountEl.textContent = temFiltroTopo
            ? `Filtrados: ${filtered.length.toLocaleString('pt-BR')} | Total: ${stock.length.toLocaleString('pt-BR')} registros`
            : `Total: ${stock.length.toLocaleString('pt-BR')} registros`;
    }
    const LIMITE = 2000;  // permite filtrar todos os registros nas colunas sem perder itens após a linha 300
    const cores = {
        'DISPONÍVEL': ['#10b981', 'rgba(16,185,129,0.12)'],
        'A ENDEREÇAR': ['#3b82f6', 'rgba(59,130,246,0.12)'],
        'QUARENTENA': ['#f59e0b', 'rgba(245,158,11,0.12)']
    };
    const fmtDifCell = (val) => {
        const cor = val == null ? 'var(--text-secondary)' : val === 0 ? '#10b981' : val > 0 ? '#f59e0b' : '#ef4444';
        const txt = val == null ? '-' : val === 0 ? '0 ✔' : (val > 0 ? '+' : '') + Number(val).toLocaleString('pt-BR');
        return `<td style="text-align:right; font-size:0.8rem; font-weight:700; color:${cor};">${txt}</td>`;
    };
    tbody.innerHTML = filtered.slice(0, LIMITE).map(p => {
        const [statusColor, statusBg] = cores[p.status] || ['#ef4444', 'rgba(239,68,68,0.12)'];
        const semEnd = p.status === 'A ENDEREÇAR';
        return `
            <tr>
                <td style="font-weight:600; font-family:monospace;">${p.sku}</td>
                <td>${p.desc}</td>
                <td style="font-family:monospace; font-size:0.8rem; white-space:nowrap;${semEnd ? ' color:#3b82f6; font-weight:600;' : ''}">${p.endereco}</td>
                <td style="text-align:right; font-weight:600; color:#10b981;">${Number(p.disponivel ?? p.saldo ?? 0).toLocaleString('pt-BR')}</td>
                <td style="text-align:right; font-size:0.8rem; color:var(--text-secondary);">${p.saldoErp == null ? '-' : Number(p.saldoErp).toLocaleString('pt-BR')}</td>
                ${fmtDifCell(p.diferencaErp)}
                <td style="text-align:right; font-size:0.8rem; color:#f59e0b;">${Number(p.reservado || 0).toLocaleString('pt-BR')}</td>
                <td style="text-align:right; font-size:0.8rem; color:var(--text-secondary);">${p.reservadoErp == null ? '-' : Number(p.reservadoErp).toLocaleString('pt-BR')}</td>
                ${fmtDifCell(p.diferencaResErp)}
                <td style="text-align:right; font-size:0.8rem; color:#ef4444;">${Number(p.bloqueado || 0).toLocaleString('pt-BR')}</td>
                <td style="text-align:right; font-size:0.8rem; color:var(--text-secondary);">${p.bloqueadoErp == null ? '-' : Number(p.bloqueadoErp).toLocaleString('pt-BR')}</td>
                ${fmtDifCell(p.diferencaBloqErp)}
                <td>${p.unidade}</td>
                <td style="font-size:0.8rem;">${p.lote}</td>
                <td style="font-size:0.8rem;">${p.validade || '-'}</td>
                <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                    background:${statusBg}; color:${statusColor};">${p.status}</span></td>
                <td style="text-align:center;">
                    <button class="btn btn-secondary" style="padding:.2rem .5rem; font-size:.72rem;"
                        onclick="abrirTransferenciaDoEstoque('${String(p.sku).replace(/'/g, "\\'")}', '${String(p.endereco).replace(/'/g, "\\'")}', ${Number(p.saldo || 1)})"
                        title="Endereçar / Transferir este item">
                        <span class="material-icons-round" style="font-size:.9rem; vertical-align:middle;">swap_horiz</span>
                    </button>
                </td>
            </tr>`;
    }).join('');

    if (filtered.length > LIMITE) {
        tbody.innerHTML += `<tr><td colspan="17" style="text-align:center; padding:1rem; color:var(--text-secondary); font-size:.8rem;">
            Mostrando ${LIMITE} de ${filtered.length.toLocaleString('pt-BR')} registros — refine a busca por SKU ou descrição.</td></tr>`;
    }
    if (filtered.length === 0) {
        const info = window._estoqueErpInfo;
        const estoqueVazio = (window._estoqueData || []).length === 0;
        tbody.innerHTML = (estoqueVazio && info && info.comSaldo > 0)
            ? `<tr><td colspan="17" style="text-align:center; padding:2rem;">
                   <div style="color:var(--text-secondary); margin-bottom:.85rem; font-size:.85rem;">
                       O estoque endereçado do WMS está vazio. O ERP tem saldo em <strong style="color:var(--text-primary);">${info.comSaldo.toLocaleString('pt-BR')}</strong> produto(s).
                   </div>
                   <button class="btn btn-primary" onclick="cargaInicialSaldoErp()">
                       <span class="material-icons-round" style="font-size:1rem;">move_to_inbox</span> Carga inicial do saldo ERP
                   </button>
                   <div style="color:var(--text-secondary); margin-top:.6rem; font-size:.75rem;">Os produtos entram como SEM ENDEREÇO; depois distribua pela Transferência de Endereço.</div>
               </td></tr>`
            : `<tr><td colspan="17" style="text-align:center; padding:2rem; color:var(--text-secondary);">Nenhum produto encontrado.</td></tr>`;
    }
};

window.abrirTransferenciaDoEstoque = function (sku, origem, qtd) {
    window._trfPrefill = { sku: String(sku || ''), origem: String(origem || ''), qtd: Number(qtd || 1) };
    if (typeof window.switchView === 'function') window.switchView('est-transferencia');
};

// --- CONSULTA POR ENDEREÇO ---
function renderConsultaEndereco(container) {
    const addresses = window.StockManager ? window.StockManager.getData().addresses : [];
    const stock = getMockStock();

    const _parseEnd = (addrId, a = {}) => {
        const parts = String(addrId || '').split(/[-.]+/).filter(Boolean);
        const rua = a.street || a.rua || parts[0] || '-';
        const predio = a.building || a.predio || parts[1] || '-';
        const apartamento = a.apartamento || a.apto || a.level || a.andar || (parts.length >= 4 ? parts.slice(2).join('.') : parts[2]) || '-';
        return { rua, predio, apartamento };
    };

    // Get unique streets
    const streets = [...new Set(addresses.map(a => _parseEnd(a.id || a.address || '', a).rua))].filter(s => s && s !== '-').sort();

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">location_on</span>
                    Consulta por Endereço
                </h3>
                <span id="end-count-label" style="font-size:0.75rem; color:var(--text-secondary);">Total: ${addresses.length} endereços</span>
            </div>
            <div style="padding:1rem 1.5rem; display:flex; gap:1rem; flex-wrap:wrap; align-items:center; border-bottom:1px solid var(--border-color);">
                <input id="end-search" type="text" placeholder="Buscar por endereço (ex: 01-01-0101)..."
                    style="flex:1; min-width:250px; padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; outline:none;"
                    oninput="filterEnderecos()">
                <select id="end-filter-rua" onchange="filterEnderecos()"
                    style="padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; outline:none;">
                    <option value="">Todas as Ruas</option>
                    ${streets.map(s => `<option value="${s}">Rua ${s}</option>`).join('')}
                </select>
                <select id="end-filter-status" onchange="filterEnderecos()"
                    style="padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; outline:none;">
                    <option value="">Todos Status</option>
                    <option value="LIVRE">Livre</option>
                    <option value="OCUPADO">Ocupado</option>
                    <option value="BLOQUEADO">Bloqueado</option>
                </select>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table" id="end-table">
                    <thead>
                        <tr>
                            <th>Endereço</th>
                            <th>Rua</th>
                            <th>Prédio</th>
                            <th>Apartamento</th>
                            <th>Status</th>
                            <th>SKU</th>
                            <th>Produto</th>
                            <th style="text-align:right;">Qtd</th>
                        </tr>
                    </thead>
                    <tbody id="end-tbody"></tbody>
                </table>
            </div>
        </div>
    `;

    // Enrich addresses with stock data
    window._enderecoData = addresses.map(a => {
        const addrId = a.id || a.address || `${a.street || a.rua}-${a.building || a.predio}-${a.apartamento || a.apto || a.level || a.andar}${a.position || a.posicao || ''}`;
        const stockItems = stock.filter(s => String(s.endereco || '').toUpperCase() === String(addrId).toUpperCase());
        const pEnd = _parseEnd(addrId, a);
        const skuTxt = stockItems.length > 1
            ? stockItems.map(s => s.sku).join(', ')
            : (stockItems[0] ? stockItems[0].sku : (a.sku || '-'));
        const prodTxt = stockItems.length > 1
            ? stockItems.map(s => `${s.sku}: ${s.desc} (${s.saldo})`).join(' | ')
            : (stockItems[0] ? stockItems[0].desc : (a.product || a.produto || a.descricao || '-'));
        const qtdTot = stockItems.length > 0
            ? stockItems.reduce((sum, s) => sum + Number(s.saldo || 0), 0)
            : Number(a.qty || 0);
        return {
            id: addrId,
            rua: pEnd.rua,
            predio: pEnd.predio,
            apartamento: pEnd.apartamento,
            status: a.status || 'LIVRE',
            sku: skuTxt,
            produto: prodTxt,
            qtd: qtdTot
        };
    });

    // If no addresses from storage, show sample
    if (window._enderecoData.length === 0) {
        window._enderecoData = stock.map(s => {
            const pEnd = _parseEnd(s.endereco, {});
            return {
                id: s.endereco,
                rua: pEnd.rua,
                predio: pEnd.predio,
                apartamento: pEnd.apartamento,
                status: 'OCUPADO',
                sku: s.sku,
                produto: s.desc,
                qtd: s.saldo
            };
        });
    }

    if (window.WmsGridFilters && window.WmsGridFilters.enhanceTable) {
        const tbl = document.getElementById('end-table');
        if (tbl) window.WmsGridFilters.enhanceTable(tbl);
    }
    filterEnderecos();
    _enriquecerEnderecosComErp();
}

async function _enriquecerEnderecosComErp() {
    if (!window.WmsErpCatalog || !Array.isArray(window._enderecoData)) return;
    try {
        const saldos = await window.WmsErpCatalog.saldoMap();
        let changed = false;
        window._enderecoData.forEach(e => {
            if (!e.sku || e.sku === '-') return;
            if (!e.produto || e.produto === '-' || e.produto === 'Produto Sem Nome') {
                const erp = saldos.get(String(e.sku));
                if (erp && erp.descricao) {
                    e.produto = erp.descricao;
                    changed = true;
                }
            }
        });
        if (changed) filterEnderecos();
    } catch (err) {
        console.warn('[Enderecos] Falha ao enriquecer descrição do ERP:', err.message);
    }
}

window.filterEnderecos = function () {
    const search = (document.getElementById('end-search')?.value || '').toLowerCase();
    const ruaFilter = document.getElementById('end-filter-rua')?.value || '';
    const statusFilter = document.getElementById('end-filter-status')?.value || '';
    const data = window._enderecoData || [];
    const tbody = document.getElementById('end-tbody');
    if (!tbody) return;

    const filtered = data.filter(e => {
        const matchSearch = !search || e.id.toLowerCase().includes(search);
        const matchRua = !ruaFilter || e.rua === ruaFilter;
        const matchStatus = !statusFilter || e.status === statusFilter;
        return matchSearch && matchRua && matchStatus;
    });

    const endCountEl = document.getElementById('end-count-label');
    if (endCountEl) {
        const temFiltroTopo = !!(search || ruaFilter || statusFilter);
        endCountEl.textContent = temFiltroTopo
            ? `Filtrados: ${filtered.length.toLocaleString('pt-BR')} | Total: ${data.length.toLocaleString('pt-BR')} endereços`
            : `Total: ${data.length.toLocaleString('pt-BR')} endereços`;
    }

    tbody.innerHTML = filtered.map(e => {
        const statusColor = e.status === 'LIVRE' ? '#10b981' : e.status === 'OCUPADO' ? '#3b82f6' : '#ef4444';
        const statusBg = e.status === 'LIVRE' ? 'rgba(16,185,129,0.12)' : e.status === 'OCUPADO' ? 'rgba(59,130,246,0.12)' : 'rgba(239,68,68,0.12)';
        return `
            <tr>
                <td style="font-weight:600; font-family:monospace; white-space:nowrap;">${e.id}</td>
                <td>${e.rua !== '-' ? 'Rua ' + e.rua : '-'}</td>
                <td>${e.predio !== '-' ? 'Prédio ' + e.predio : '-'}</td>
                <td>${e.apartamento !== '-' ? 'Apto ' + e.apartamento : '-'}</td>
                <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                    background:${statusBg}; color:${statusColor};">${e.status}</span></td>
                <td style="font-family:monospace; font-size:0.8rem;">${e.sku}</td>
                <td>${e.produto}</td>
                <td style="text-align:right; font-weight:600;">${e.qtd > 0 ? e.qtd.toLocaleString('pt-BR') : '-'}</td>
            </tr>`;
    }).join('');

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-secondary);">Nenhum endereço encontrado.</td></tr>`;
    }
};

// =============================================================================
// TELA KARDEX DE AUDITORIA (HISTÓRICO EM NUVEM)
// =============================================================================
window.renderKardexView = async function (container) {
    container.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;height:220px;gap:.75rem;color:var(--text-secondary);">
            <span class="material-icons-round" style="animation:spin 1s linear infinite; font-size:1.6rem;">refresh</span>
            Carregando Kardex de auditoria...
        </div>
    `;

    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    let logs = [];

    // Tenta nuvem primeiro
    try {
        if (window.WmsStore && window.WmsStore.listarKardex) {
            logs = await window.WmsStore.listarKardex({ limite: 200 });
        }
    } catch (_) { }

    // Fallback local
    if (!logs || logs.length === 0) {
        logs = JSON.parse(localStorage.getItem('wms_kardex' + suf) || '[]');
    }

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
                <h3 style="font-size:0.95rem; font-weight:600; margin:0;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle; color:#3b82f6;">history</span>
                    Kardex de Movimentações (Auditoria Multi-Tenant)
                </h3>
                <span style="font-size:0.75rem; color:var(--text-secondary);">${logs.length} registros</span>
            </div>

            <div style="padding:1rem 1.5rem; display:flex; gap:1rem; flex-wrap:wrap; align-items:center; border-bottom:1px solid var(--border-color);">
                <input id="kdx-search" type="text" placeholder="Buscar por SKU, motivo ou usuário..."
                    style="flex:1; min-width:240px; padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem;"
                    oninput="filterKardex()">
                <select id="kdx-filter-tipo" onchange="filterKardex()"
                    style="padding:0.6rem 1rem; border:1px solid var(--border-color); border-radius:var(--radius-md);
                    background:var(--bg-card); color:var(--text-primary); font-size:0.85rem;">
                    <option value="">Todos os Tipos</option>
                    <option value="ENTRADA">Entrada</option>
                    <option value="SAIDA">Saída</option>
                    <option value="AJUSTE">Ajuste / Inventário</option>
                    <option value="PICKING">Picking / Separação</option>
                    <option value="REABASTECIMENTO">Reabastecimento</option>
                </select>
                <button class="btn btn-secondary" onclick="renderKardexView(document.getElementById('view-dynamic'))" style="font-size:.8rem; padding:.5rem .9rem;">
                    <span class="material-icons-round" style="font-size:1rem;">refresh</span>
                </button>
            </div>

            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Data/Hora</th>
                            <th>Tipo</th>
                            <th>SKU</th>
                            <th>Endereço</th>
                            <th style="text-align:right;">Quantidade</th>
                            <th>Documento</th>
                            <th>Motivo</th>
                            <th>Operador</th>
                        </tr>
                    </thead>
                    <tbody id="kdx-tbody"></tbody>
                </table>
            </div>
        </div>
    `;

    window._kardexData = logs;
    filterKardex();
};

window.filterKardex = function () {
    const search = (document.getElementById('kdx-search')?.value || '').toLowerCase();
    const tipo = document.getElementById('kdx-filter-tipo')?.value || '';
    const logs = window._kardexData || [];
    const tbody = document.getElementById('kdx-tbody');
    if (!tbody) return;

    const filtered = logs.filter(l => {
        const mSearch = !search || (l.sku || '').toLowerCase().includes(search) || (l.motivo || '').toLowerCase().includes(search) || (l.usuario || '').toLowerCase().includes(search);
        const mTipo = !tipo || (l.tipo || '').toUpperCase() === tipo.toUpperCase();
        return mSearch && mTipo;
    });

    tbody.innerHTML = filtered.map(l => {
        const t = (l.tipo || 'AJUSTE').toUpperCase();
        const color = t === 'ENTRADA' ? '#10b981' : t === 'SAIDA' ? '#ef4444' : t === 'REABASTECIMENTO' ? '#3b82f6' : '#f59e0b';
        const d = l.data ? new Date(l.data).toLocaleString('pt-BR') : '-';
        return `
            <tr>
                <td style="font-size:0.78rem; font-family:monospace;">${d}</td>
                <td><span style="padding:2px 8px; border-radius:10px; font-size:0.68rem; font-weight:700; background:${color}18; color:${color};">${t}</span></td>
                <td style="font-weight:600; font-family:monospace;">${l.sku}</td>
                <td style="font-family:monospace; font-size:0.8rem;">${l.endereco || '-'}</td>
                <td style="text-align:right; font-weight:700; color:${color};">${t === 'SAIDA' ? '-' : '+'}${Number(l.qtd).toLocaleString('pt-BR')}</td>
                <td style="font-size:0.8rem;">${l.doc || '-'}</td>
                <td style="font-size:0.82rem;">${l.motivo || '-'}</td>
                <td style="font-size:0.78rem; color:var(--text-secondary);">${l.usuario || 'system'}</td>
            </tr>
        `;
    }).join('');

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-secondary);">Nenhum lançamento no Kardex.</td></tr>`;
    }
};

// =============================================================================
// TELA REABASTECIMENTO AUTOMÁTICO (PULMÃO ➔ PICKING)
// =============================================================================
window.renderReabastecimentoView = async function (container) {
    container.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;height:220px;gap:.75rem;color:var(--text-secondary);">
            <span class="material-icons-round" style="animation:spin 1s linear infinite; font-size:1.6rem;">refresh</span>
            Calculando necessidades de reabastecimento...
        </div>
    `;

    let ordens = [];
    if (window.WmsStore) {
        try {
            await window.WmsStore.verificarGatilhosReabastecimento();
            ordens = await window.WmsStore.listarOrdensReabastecimento();
        } catch (_) { }
    }

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <h3 style="font-size:0.95rem; font-weight:600; margin:0;">
                        <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle; color:#f59e0b;">swap_vert</span>
                        Motor de Reabastecimento Contínuo (Pulmão ➔ Picking)
                    </h3>
                    <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">
                        Geração automática de ordens de descida de paletes para empilhadeiristas
                    </div>
                </div>
                <button class="btn btn-primary" onclick="renderReabastecimentoView(document.getElementById('view-dynamic'))" style="font-size:.8rem; padding:.5rem 1rem;">
                    <span class="material-icons-round" style="font-size:1rem;">sync</span> Recalcular Níveis
                </button>
            </div>

            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Ordem</th>
                            <th>SKU</th>
                            <th>Produto</th>
                            <th>Origem (Pulmão)</th>
                            <th>Destino (Picking)</th>
                            <th style="text-align:right;">Qtd Sugerida</th>
                            <th>Prioridade</th>
                            <th>Status</th>
                            <th>Ação</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${ordens.length > 0 ? ordens.map(o => `
                            <tr>
                                <td style="font-weight:700; font-family:monospace;">${o.id}</td>
                                <td style="font-weight:600; font-family:monospace;">${o.sku}</td>
                                <td>${o.produto}</td>
                                <td style="font-family:monospace; color:#3b82f6; font-weight:700;">${o.origemEndereco}</td>
                                <td style="font-family:monospace; color:#10b981; font-weight:700;">${o.destinoEndereco}</td>
                                <td style="text-align:right; font-weight:700;">${o.qtdSugerida} un</td>
                                <td><span style="padding:2px 8px; border-radius:10px; font-size:.7rem; font-weight:700; background:rgba(239,68,68,0.12); color:#ef4444;">${o.prioridade}</span></td>
                                <td><span style="padding:2px 8px; border-radius:10px; font-size:.7rem; font-weight:700; background:rgba(245,158,11,0.12); color:#f59e0b;">${o.status}</span></td>
                                <td>
                                    ${o.status === 'PENDENTE' ? `
                                        <button class="btn btn-secondary" onclick="concluirReabastecimentoManual('${o.id}')" style="font-size:.75rem; padding:.3rem .6rem;">
                                            Concluir
                                        </button>
                                    ` : '<span style="font-size:.75rem; color:#10b981;">Concluído</span>'}
                                </td>
                            </tr>
                        `).join('') : `
                            <tr>
                                <td colspan="9" style="text-align:center; padding:3rem; color:var(--text-secondary);">
                                    <span class="material-icons-round" style="font-size:2rem; opacity:.4; display:block; margin-bottom:.5rem;">check_circle</span>
                                    Todos os endereços de picking operam com saldo acima do estoque mínimo!
                                </td>
                            </tr>
                        `}
                    </tbody>
                </table>
            </div>
        </div>
    `;
};

window.concluirReabastecimentoManual = async function (id) {
    if (!confirm('Confirmar movimentação e conclusão do reabastecimento?')) return;
    if (window.WmsStore && window.WmsStore.atualizarOrdemReabastecimento) {
        await window.WmsStore.atualizarOrdemReabastecimento(id, { status: 'CONCLUIDO', concluidoEm: new Date().toISOString() });
    }
    renderReabastecimentoView(document.getElementById('view-dynamic'));
};

