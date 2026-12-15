// v3.11.71 FIX: Registra _doDispatchLogin NO TOPO DO ARQUIVO, fora do DOMContentLoaded.
// O app.js tem 483KB. O browser exibe o HTML (com o botão visível) ANTES de terminar
// de baixar+executar o app.js. Se o _doDispatchLogin só fosse definido dentro do
// DOMContentLoaded, o usuário que clica cedo receberia o alert 'Sistema ainda carregando'.
// Agora o placeholder fica disponível assim que o script começa a executar.
(function() {
    var _loginQueue = null;
    window._doDispatchLogin = function() {
        var btn = document.getElementById('btnLogin');
        if (window._doDispatchLoginReal) {
            // Handler real já disponível — executa imediatamente
            return window._doDispatchLoginReal();
        }
        // Handler real ainda não carregado — aguarda com polling (máx 15s)
        if (btn) { btn.disabled = true; btn.innerHTML = '\u23F3 Carregando...'; }
        if (_loginQueue) return; // evita duplo click
        _loginQueue = true;
        var t0 = Date.now();
        var id = setInterval(function() {
            if (window._doDispatchLoginReal || (Date.now() - t0) > 15000) {
                clearInterval(id);
                _loginQueue = null;
                if (btn) { btn.disabled = false; btn.innerHTML = 'ACESSAR SISTEMA'; }
                if (window._doDispatchLoginReal) {
                    window._doDispatchLoginReal();
                } else {
                    alert('Erro ao carregar o sistema. Recarregue a p\u00E1gina (Ctrl+Shift+R).');
                }
            }
        }, 100);
    };
})();

// v3.25.9: Helper global para verificacao de transportadora ativa (topo)
window.isCarrierActive = function(name) {
    if (!name) return false;
    const clean = String(name).trim().toUpperCase();
    const info = (typeof carrierInfo !== 'undefined' && carrierInfo && carrierInfo[clean])
        ? carrierInfo[clean]
        : ((typeof Utils !== 'undefined' && Utils.getStorage ? Utils.getStorage('carrier_info_v2') : null) || {})[clean] || {};
    const cfg = (typeof carrierConfigs !== 'undefined' && carrierConfigs && carrierConfigs[clean])
        ? carrierConfigs[clean]
        : ((typeof Utils !== 'undefined' && Utils.getStorage ? Utils.getStorage('carrier_configs') : null) || {})[clean] || {};
    if (info.ativo === false || cfg.ativo === false || info.status === 'inativo') {
        return false;
    }
    return true;
};


// ═══════════════════════════════════════════════════════════════════════════════
//  ErpNFQueue — Fila Universal de NFs do ERP (Maxdata / Acontec / Multi-Tenant)
// ═══════════════════════════════════════════════════════════════════════════════
window.ErpNFQueue = {
    _sales: [],
    _lockedFields: new Set(),

    async init() {
        const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || localStorage.getItem('app_tenant_id') || '';
        if (!tenantId || typeof ErpRegistry === 'undefined') return;
        try {
            const config = await ErpRegistry.getConfig(tenantId);
            if (config && config.enabled && config.provider) {
                const container = document.getElementById('erp-nf-queue');
                if (container) container.style.display = 'block';
                const btnSync = document.getElementById('btnSyncClientsFromERP');
                if (btnSync) btnSync.style.display = 'inline-flex';
                this.refresh();
            }
        } catch (e) {
            console.warn('[ErpNFQueue] Erro no init:', e);
        }
    },

    _getDiscardedIds() {
        const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || localStorage.getItem('app_tenant_id') || '';
        try {
            return JSON.parse(localStorage.getItem(`_discarded_nfs_${tenantId}`) || '[]');
        } catch (_) { return []; }
    },

    _addDiscardedId(saleId) {
        const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || localStorage.getItem('app_tenant_id') || '';
        try {
            const list = this._getDiscardedIds();
            const strId = String(saleId);
            if (!list.includes(strId)) {
                list.push(strId);
                localStorage.setItem(`_discarded_nfs_${tenantId}`, JSON.stringify(list));
            }
        } catch (_) {}
    },

    async refresh() {
        const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || localStorage.getItem('app_tenant_id') || '';
        const loadingEl = document.getElementById('erp-nf-loading');
        const emptyEl = document.getElementById('erp-nf-empty');
        const tbody = document.getElementById('erp-nf-table-body');
        const badge = document.getElementById('erp-nf-badge');

        if (loadingEl) loadingEl.style.display = 'block';
        if (emptyEl) emptyEl.style.display = 'none';

        try {
            const erp = await ErpRegistry.getAdapter(tenantId);
            if (!erp || typeof erp.fetchRecentSales !== 'function') return;
            const sales = await erp.fetchRecentSales({ limit: 50 });
            const discarded = this._getDiscardedIds();
            this._sales = (sales || []).filter(s => !discarded.includes(String(s.id)) && !discarded.includes(String(s.numeroNf)));
            this.render(this._sales);
        } catch (e) {
            console.warn('[ErpNFQueue] Erro ao carregar vendas do ERP:', e.message);
            if (tbody && (!this._sales || this._sales.length === 0)) {
                tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:1.2rem; color:#f87171; font-size:0.8rem;">Erro ao conectar com o ERP: ${e.message}</td></tr>`;
            }
        } finally {
            if (loadingEl) loadingEl.style.display = 'none';
        }
    },

    discardSale(saleId) {
        const sale = this._sales.find(s => String(s.id) === String(saleId));
        const nfNum = sale?.numeroNf || saleId;
        if (!confirm(`Deseja descartar a NF #${nfNum} da fila de cotações?`)) return;

        this._addDiscardedId(saleId);
        this._sales = this._sales.filter(s => String(s.id) !== String(saleId));
        this.render(this._sales);
        if (typeof showToast === 'function') showToast(`🗑️ NF #${nfNum} descartada da fila.`, 'info');

        if (typeof Utils !== 'undefined' && Utils.writeLog) {
            const user = Utils.getStorage('logged_user');
            const login = (Array.isArray(user) ? user[0]?.login : user?.login) || 'operador';
            Utils.writeLog('AUDIT_NF_DISCARD', 'Cotação Despacho', `NF #${nfNum} descartada da fila por ${login}`, { nf: nfNum, user: login }, null);
        }
    },

    render(sales) {
        const tbody = document.getElementById('erp-nf-table-body');
        const emptyEl = document.getElementById('erp-nf-empty');
        const badge = document.getElementById('erp-nf-badge');
        if (!tbody) return;

        if (!sales || sales.length === 0) {
            tbody.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
            if (badge) badge.style.display = 'none';
            return;
        }

        if (emptyEl) emptyEl.style.display = 'none';
        if (badge) {
            badge.textContent = sales.length;
            badge.style.display = 'inline-block';
        }

        tbody.innerHTML = sales.map(s => {
            const valFmt = Number(s.valorTotal || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            const pesoFmt = s.peso ? `${s.peso} kg` : '<span style="color:var(--text-secondary); opacity:0.6;">-</span>';
            const volFmt = s.volumes ? s.volumes : '<span style="color:var(--text-secondary); opacity:0.6;">-</span>';
            const dataFmt = s.dataEmissao ? s.dataEmissao.split('-').reverse().join('/') : '-';
            const horaFmt = s.horaEmissao ? `🕐 ${s.horaEmissao}` : '-';
            const nfDisplay = s.numeroNf ? `<span style="font-weight:700; color:#38bdf8; font-family:monospace;">${s.numeroNf}</span>` : `<span style="color:#94a3b8; font-style:italic; font-size:0.75rem;">Sem NF</span>`;
            const pedidoDisplay = `<span style="font-weight:600; color:#cbd5e1; font-family:monospace;">${s.numeroPedido || s.id}</span>`;

            return `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.05); transition:background 0.15s;" onmouseover="this.style.background='rgba(37,99,235,0.1)'" onmouseout="this.style.background='none'">
                    <td style="padding:0.5rem 0.75rem; white-space:nowrap;">${nfDisplay}</td>
                    <td style="padding:0.5rem 0.75rem; white-space:nowrap;">${pedidoDisplay}</td>
                    <td style="padding:0.5rem 0.75rem; max-width:240px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${s.clienteNome}">
                        <div style="font-weight:600; color:#f1f5f9;">${s.clienteNome}</div>
                        ${s.cpfCnpj ? `<div style="font-size:0.7rem; color:#94a3b8;">${s.cpfCnpj}</div>` : ''}
                    </td>
                    <td style="padding:0.5rem 0.75rem; color:#cbd5e1; font-size:0.8rem; text-align:center; white-space:nowrap;">${dataFmt}</td>
                    <td style="padding:0.5rem 0.75rem; color:#93c5fd; font-size:0.8rem; text-align:center; font-weight:500; white-space:nowrap;">${horaFmt}</td>
                    <td style="padding:0.5rem 0.75rem; text-align:right; font-weight:600; color:#34d399;">${valFmt}</td>
                    <td style="padding:0.5rem 0.75rem; text-align:right; font-size:0.8rem;">${pesoFmt}</td>
                    <td style="padding:0.5rem 0.75rem; text-align:right; font-size:0.8rem;">${volFmt}</td>
                    <td style="padding:0.5rem 0.75rem; color:#94a3b8; font-size:0.75rem;">${s.statusEntrega || s.status || ''}</td>
                    <td style="padding:0.5rem 0.75rem; text-align:center; white-space:nowrap;">
                        <div style="display:inline-flex; gap:0.35rem; align-items:center;">
                            <button type="button" onclick="window.ErpNFQueue.selectSale('${s.id}')" class="btn btn-primary" style="font-size:0.72rem; padding:0.25rem 0.6rem; gap:0.25rem;">
                                <span class="material-icons-round" style="font-size:0.85rem;">input</span> Cotar
                            </button>
                            <button type="button" onclick="window.ErpNFQueue.discardSale('${s.id}')" class="btn btn-secondary" title="Descartar esta NF da fila" style="font-size:0.72rem; padding:0.25rem 0.5rem; gap:0.2rem; color:#ef4444; border-color:rgba(239,68,68,0.3); background:rgba(239,68,68,0.06);">
                                <span class="material-icons-round" style="font-size:0.85rem;">delete_outline</span> Descartar
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    async selectSale(saleId) {
        let sale = this._sales.find(s => String(s.id) === String(saleId));
        const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || localStorage.getItem('app_tenant_id') || '';

        try {
            if (typeof ErpRegistry !== 'undefined') {
                const erp = await ErpRegistry.getAdapter(tenantId);
                if (erp && typeof erp.getSale === 'function') {
                    const fullSale = await erp.getSale(saleId);
                    if (fullSale) sale = fullSale;
                }
            }
        } catch (e) {
            console.warn('[ErpNFQueue] Usando dados resumidos da venda:', e.message);
        }

        if (!sale) {
            if (typeof showToast === 'function') showToast('❌ Dados da NF não encontrados.', 'error');
            return;
        }

        this.fillAndLockQuote(sale);
    },

    fillAndLockQuote(sale) {
        if (typeof window.resetQuote === 'function') window.resetQuote();

        // 1. Número da NF
        const invoiceInp = document.getElementById('inputInvoiceNumber');
        if (invoiceInp) {
            if (sale.numeroNf) {
                invoiceInp.value = sale.numeroNf;
            } else {
                invoiceInp.value = '';
                invoiceInp.placeholder = `Ex: Digite o Nº da NF do Pedido #${sale.numeroPedido || sale.id}`;
            }
        }

        // 2. Data do lançamento
        if (sale.dataEmissao) {
            const el = document.getElementById('inputDate');
            if (el) el.value = sale.dataEmissao;
        }

        // 3. Valor da NF
        if (sale.valorTotal) {
            const el = document.getElementById('inputValue');
            if (el) el.value = sale.valorTotal;
        }

        // 4. Peso
        if (sale.peso && Number(sale.peso) > 0) {
            const el = document.getElementById('inputWeight');
            if (el) el.value = sale.peso;
        }

        // 5. Volume
        if (sale.volumes && Number(sale.volumes) > 0) {
            const el = document.getElementById('inputVolume');
            if (el) el.value = sale.volumes;
        }

        // 6. Observações
        if (sale.observacoes) {
            const notesEl = document.getElementById('inputNotes') || document.getElementById('inputObservations');
            if (notesEl) notesEl.value = sale.observacoes;
        }

        // 7. Cliente
        if (sale.cpfCnpj || sale.clienteId || sale.clienteNome) {
            const allClients = (typeof Utils !== 'undefined' && Utils.getStorage('clients')) || [];
            const foundClient = allClients.find(c =>
                (sale.cpfCnpj && c.cnpj && c.cnpj.replace(/\D/g, '') === sale.cpfCnpj.replace(/\D/g, '')) ||
                (sale.clienteId && String(c.codigo) === String(sale.clienteId)) ||
                (sale.clienteNome && c.nome && c.nome.toUpperCase().trim() === sale.clienteNome.toUpperCase().trim())
            );

            if (foundClient) {
                selectedClient = foundClient;
                const clientInp = document.getElementById('inputClient');
                if (clientInp) clientInp.value = `${foundClient.nome} (${foundClient.codigo || ''})`;

                const clientResult = document.getElementById('clientResult');
                if (clientResult) {
                    clientResult.innerHTML = `
                        <div style="font-weight: 600;" id="resClientName">${foundClient.nome || 'Cliente'}</div>
                        <div style="font-size: 0.85rem; color: var(--text-secondary);">
                            <span id="resCity">${foundClient.cidade || '-'}</span> - <span id="resNeighborhood">${foundClient.bairro || '-'}</span> (${foundClient.uf || ''})
                        </div>
                    `;
                    clientResult.style.display = 'block';
                    clientResult.style.borderLeft = '4px solid var(--accent-success, #10b981)';
                }
            } else {
                const clientInp = document.getElementById('inputClient');
                if (clientInp) clientInp.value = sale.clienteNome;
            }
        }

        this.applyFieldLocks(sale);

        const refText = sale.numeroNf ? `NF #${sale.numeroNf}` : `Pedido #${sale.numeroPedido || sale.id}`;
        if (typeof showToast === 'function') showToast(`📥 Dados do ERP carregados (${refText})!`, 'success');

        const nfInp = document.getElementById('inputInvoiceNumber');
        if (nfInp && !nfInp.readOnly && !nfInp.value) {
            nfInp.focus();
        } else if (sale.peso && Number(sale.peso) > 0 && selectedClient && typeof calculateAndSave === 'function') {
            calculateAndSave();
        } else {
            const weightEl = document.getElementById('inputWeight');
            if (weightEl && !weightEl.readOnly) weightEl.focus();
            else {
                const volEl = document.getElementById('inputVolume');
                if (volEl && !volEl.readOnly) volEl.focus();
            }
        }
    },

    applyFieldLocks(sale) {
        this._lockedFields.clear();

        const lockField = (inputEl, isLocked) => {
            if (!inputEl) return;
            if (isLocked) {
                inputEl.readOnly = true;
                inputEl.classList.add('field-locked-erp');
                inputEl.style.backgroundColor = 'rgba(15, 23, 42, 0.6)';
                inputEl.style.borderColor = 'rgba(59, 130, 246, 0.4)';
                inputEl.style.color = '#93c5fd';
                inputEl.style.cursor = 'not-allowed';
                this._lockedFields.add(inputEl.id);
            } else {
                inputEl.readOnly = false;
                inputEl.classList.remove('field-locked-erp');
                inputEl.style.backgroundColor = '';
                inputEl.style.borderColor = '';
                inputEl.style.color = '';
                inputEl.style.cursor = '';
            }
        };

        lockField(document.getElementById('inputInvoiceNumber'), !!sale.numeroNf);
        lockField(document.getElementById('inputDate'), !!sale.dataEmissao);
        lockField(document.getElementById('inputValue'), !!sale.valorTotal);
        lockField(document.getElementById('inputClient'), !!sale.clienteNome || !!sale.cpfCnpj);

        const btnSearch = document.getElementById('btnSearchClient');
        if (btnSearch) btnSearch.disabled = (!!sale.clienteNome || !!sale.cpfCnpj);

        lockField(document.getElementById('inputWeight'), (sale.peso && Number(sale.peso) > 0));
        lockField(document.getElementById('inputVolume'), (sale.volumes && Number(sale.volumes) > 0));

        const badge = document.getElementById('erpLockBadge');
        const unlockBtn = document.getElementById('btnUnlockErpFields');
        if (badge) badge.style.display = this._lockedFields.size > 0 ? 'inline-flex' : 'none';
        if (unlockBtn) unlockBtn.style.display = this._lockedFields.size > 0 ? 'inline-flex' : 'none';
    },

    unlockAll() {
        const unlockField = (id) => {
            const el = document.getElementById(id);
            if (el) {
                el.readOnly = false;
                el.classList.remove('field-locked-erp');
                el.style.backgroundColor = '';
                el.style.borderColor = '';
                el.style.color = '';
                el.style.cursor = '';
            }
        };

        ['inputInvoiceNumber', 'inputDate', 'inputValue', 'inputClient', 'inputWeight', 'inputVolume'].forEach(unlockField);

        const btnSearch = document.getElementById('btnSearchClient');
        if (btnSearch) btnSearch.disabled = false;

        this._lockedFields.clear();

        const badge = document.getElementById('erpLockBadge');
        const unlockBtn = document.getElementById('btnUnlockErpFields');
        if (badge) badge.style.display = 'none';
        if (unlockBtn) unlockBtn.style.display = 'none';
    },

    onConfirmed(invoice) {
        if (!invoice) return;
        this._addDiscardedId(invoice);
        this._sales = this._sales.filter(s => String(s.numeroNf) !== String(invoice) && String(s.id) !== String(invoice));
        this.render(this._sales);
    },

    onDeleted(invoice) {
        if (!invoice) return;
        this._addDiscardedId(invoice);
        this._sales = this._sales.filter(s => String(s.numeroNf) !== String(invoice) && String(s.id) !== String(invoice));
        this.render(this._sales);
    },

    onReturned(invoices) {
        if (!invoices) return;
        this.refresh();
    }
};
// ═══════════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', async () => {
    // v3.22.18 FIX: Limpeza preventiva de localStorage para evitar QuotaExceededError
    // Os clientes do ERP (860+) podem encher o localStorage (5MB) e impedir qualquer login
    (function _cleanLargeKeys() {
        try {
            // Estima uso atual do localStorage
            let totalBytes = 0;
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                totalBytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
            }
            // Se >3MB, remove as chaves grandes de clientes e histórico
            if (totalBytes > 3 * 1024 * 1024) {
                console.warn(`[LS Cleanup] localStorage com ${(totalBytes/1024/1024).toFixed(1)}MB. Limpando chaves grandes...`);
                const removed = [];
                window._preCleanClientsBackup = window._preCleanClientsBackup || {};
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && (k.includes('_clients') || k.includes('_delivery_history') ||
                              k.includes('_invoice_history') || k.includes('_app_romaneios'))) {
                        if (k.includes('_clients')) {
                            try {
                                const rawC = localStorage.getItem(k);
                                if (rawC && rawC.length > 2) {
                                    window._preCleanClientsBackup[k] = JSON.parse(rawC);
                                }
                            } catch (_) {}
                        }
                        localStorage.removeItem(k);
                        removed.push(k);
                    }
                }
                console.warn(`[LS Cleanup] ${removed.length} chave(s) removida(s) (backup de clientes preservado em memória):`, removed);
            }
        } catch(e) { console.warn('[LS Cleanup] Erro na limpeza:', e.message); }
    })();

    // === SWAP TENANT DETECTED BY URL BEFORE INITIALIZATION (PRECEDENCIA ABSOLUTA) ===
    const segments = window.location.pathname.split("/").filter(Boolean);
    const candidate = segments[0] ? segments[0].trim().toLowerCase() : "";
    const reserved = ["modules", "platform", "core", "fix_frete", "fix_viopex", "fix_romaneios", "web", "homolog"];
    const tenantFromUrl = (candidate && !reserved.includes(candidate)) ? candidate : "";
    window._tenantFromUrl = tenantFromUrl; // Expoe globalmente para checkAuth
    const currentTenant = localStorage.getItem("app_tenant_id");
    
    let _sessaoDivergente = false;
    try {
        const _s = JSON.parse(sessionStorage.getItem("parreira_session") || "null") ||
                   JSON.parse(localStorage.getItem("parreira_session_ls") || "null");
        if (tenantFromUrl && _s && _s.tenantId && _s.tenantId !== tenantFromUrl && !["parreira", "parreira_hml"].includes(_s.tenantId)) {
            _sessaoDivergente = true;
        }
    } catch(_) {}

    if (tenantFromUrl && (tenantFromUrl !== currentTenant || _sessaoDivergente)) {
        console.warn(`[Tenant Switch] URL tenant (${tenantFromUrl}) diferente da sessao/storage (${currentTenant}). Resetando para isolamento absoluto...`);
        sessionStorage.removeItem("parreira_session");
        localStorage.removeItem("parreira_session_ls");
        localStorage.removeItem("logged_user");
        if (currentTenant) {
            ["dispatches", "freight_tables", "carrier_list", "carrier_configs", "company_data", "app_users", "carrier_info_v2", "clients"].forEach(k => {
                localStorage.removeItem(k);
                localStorage.removeItem(`tenant_${currentTenant}_${k}`);
            });
        }
        localStorage.setItem("app_tenant_id", tenantFromUrl);
        if (typeof Utils !== "undefined" && Utils.Cloud) {
            Utils.Cloud.setTenantId(tenantFromUrl);
        }
        if (currentTenant || _sessaoDivergente) {
            location.reload();
            return;
        }
    } else if (tenantFromUrl && typeof Utils !== "undefined" && Utils.Cloud && Utils.Cloud.tenantId !== tenantFromUrl) {
        Utils.Cloud.setTenantId(tenantFromUrl);
    }

    try {
        // GLOBAL UI UTILS
        // showToast — versão unificada (v3.25.5)
        // Suporta: showToast('msg', 'error'), showToast('msg', 5000), showToast('msg', 'error', 6500)
        window.showToast = (message, typeOrDuration, customDuration) => {
            let type = 'success';
            let ms = 3500;

            if (typeof typeOrDuration === 'number' && Number.isFinite(typeOrDuration) && typeOrDuration > 0) {
                ms = typeOrDuration;
            } else if (typeof typeOrDuration === 'string') {
                const t = typeOrDuration.toLowerCase().trim();
                if (t === 'error' || t === 'danger' || t === 'erro') {
                    type = 'error';
                    ms = 6500;
                } else if (t === 'warning' || t === 'warn' || t === 'aviso') {
                    type = 'warning';
                    ms = 5500;
                } else if (t === 'info') {
                    type = 'info';
                    ms = 4500;
                } else {
                    type = 'success';
                    ms = 3500;
                }
            }

            // Auto-detecta erro/aviso pelo prefixo da mensagem quando o tipo não foi informado explicitamente
            const msgStr = String(message || '');
            if (type === 'success' && typeof typeOrDuration !== 'string') {
                if (msgStr.startsWith('❌') || /erro|inválid|incorret|falha/i.test(msgStr)) {
                    type = 'error';
                    if (typeof typeOrDuration !== 'number') ms = 6500;
                } else if (msgStr.startsWith('⚠️') || msgStr.startsWith('⚠')) {
                    type = 'warning';
                    if (typeof typeOrDuration !== 'number') ms = 5500;
                }
            }

            if (typeof customDuration === 'number' && Number.isFinite(customDuration) && customDuration > 0) {
                ms = customDuration;
            }

            const palette = {
                error:   { bg: '#dc2626', border: '1px solid #f87171', icon: 'error_outline' },
                warning: { bg: '#d97706', border: '1px solid #fbbf24', icon: 'warning_amber' },
                info:    { bg: '#2563eb', border: '1px solid #60a5fa', icon: 'info' },
                success: { bg: 'var(--accent-success, #16a34a)', border: '1px solid rgba(255,255,255,0.2)', icon: 'check_circle' }
            };
            const theme = palette[type] || palette.success;

            const toast = document.createElement('div');
            toast.style.position = 'fixed';
            toast.style.bottom = '24px';
            toast.style.right = '24px';
            toast.style.maxWidth = '460px';
            toast.style.backgroundColor = theme.bg;
            toast.style.border = theme.border;
            toast.style.color = 'white';
            toast.style.padding = '14px 20px';
            toast.style.borderRadius = 'var(--radius-md, 10px)';
            toast.style.boxShadow = '0 10px 25px rgba(0,0,0,0.45)';
            toast.style.zIndex = '2000000';
            toast.style.fontWeight = '600';
            toast.style.display = 'flex';
            toast.style.alignItems = 'center';
            toast.style.gap = '10px';
            toast.style.fontSize = '0.92rem';
            toast.style.lineHeight = '1.4';
            toast.style.animation = 'slideIn 0.3s ease-out';
            toast.innerHTML = `
                <span class="material-icons-round" style="font-size:1.3rem;flex-shrink:0;">${theme.icon}</span>
                <span style="flex:1;">${message}</span>
                <button type="button" style="background:none;border:none;color:rgba(255,255,255,0.85);cursor:pointer;font-size:1.2rem;line-height:1;padding:0 0 0 6px;flex-shrink:0;" title="Fechar">&times;</button>
            `;
            const closeBtn = toast.querySelector('button');
            let removed = false;
            const removeToast = () => {
                if (removed) return;
                removed = true;
                toast.style.animation = 'slideOut 0.3s ease-in';
                setTimeout(() => { if (toast.parentNode) toast.remove(); }, 300);
            };
            if (closeBtn) closeBtn.onclick = removeToast;
            document.body.appendChild(toast);
            setTimeout(removeToast, ms);
        };
        if (typeof Utils !== 'undefined') {
            Utils.showToast = window.showToast;
        }

        // Função global para normalizar texto (remover acentos e caracteres corrompidos)
        window.normalizeText = (str) => {
            if (!str) return '';

            // Mapa de substituição para caracteres acentuados (português)
            const accentMap = {
                'á': 'a', 'à': 'a', 'ã': 'a', 'â': 'a', 'ä': 'a',
                'Á': 'A', 'À': 'A', 'Ã': 'A', 'Â': 'A', 'Ä': 'A',
                'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
                'É': 'E', 'È': 'E', 'Ê': 'E', 'Ë': 'E',
                'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
                'Í': 'I', 'Ì': 'I', 'Î': 'I', 'Ï': 'I',
                'ó': 'o', 'ò': 'o', 'õ': 'o', 'ô': 'o', 'ö': 'o',
                'Ó': 'O', 'Ò': 'O', 'Õ': 'O', 'Ô': 'O', 'Ö': 'O',
                'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
                'Ú': 'U', 'Ù': 'U', 'Û': 'U', 'Ü': 'U',
                'ç': 'c', 'Ç': 'C',
                'ñ': 'n', 'Ñ': 'N'
            };

            // Primeiro aplica o mapa de substituição
            let result = '';
            for (let char of String(str)) {
                result += accentMap[char] || char;
            }

            // Depois tenta normalizar acentos que não estavam no mapa
            result = result.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

            // Remove caracteres não-imprimíveis e corrompidos, mas mantém espaços e pontuação básica
            result = result.replace(/[^\x20-\x7E]/g, '');

            return result.trim();
        };

        // _appReady: flag interna para controle de sincronização
        let _appReady = false;

        // SYNC OVERLAY
        const loadingOverlay = document.createElement('div');
        loadingOverlay.id = 'syncOverlay';
        loadingOverlay.style = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(255,255,255,0.95);z-index:9999;display:flex;justify-content:center;align-items:center;flex-direction:column;font-family:sans-serif;";
        loadingOverlay.innerHTML = '<div style="font-size:3rem;">☁️</div><h2 style="margin-top:20px;color:#333;">Sincronizando Dados...</h2><p>Conectando ao Banco de Dados Seguro</p>';
        document.body.appendChild(loadingOverlay);

        // Cloud Sync — com timeout de 8s para não travar o app
        try {
            if (Utils.Cloud) {
                const _syncTimeout = new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('loadAll timeout 8s')), 8000)
                );
                await Promise.race([Utils.Cloud.loadAll(), _syncTimeout]);
            }
        } catch (e) {
            console.warn('[App] Cloud.loadAll falhou ou timeout — continuando offline:', e.message);
        } finally {
            // Remove Overlay e SEMPRE libera _appReady
            _appReady = true;
            if (loadingOverlay.parentNode) loadingOverlay.parentNode.removeChild(loadingOverlay);
        }

        // ── VERIFICAÇÃO DE CONECTIVIDADE FIREBASE ───────────────────────────
        // Se Firebase não inicializou, avisa imediatamente
        setTimeout(() => {
            if (!window.db || typeof firebase === 'undefined') {
                console.error('❌ [App] Firebase NÃO inicializou! Modo offline ativo.');
                if (Utils.Cloud && Utils.Cloud._showOfflineBadge) {
                    Utils.Cloud._showOfflineBadge('FIREBASE NÃO CONECTADO — Dados ficando apenas locais!');
                }
            } else {
                // Firebase OK — verifica tamanho dos dispatches
                const dispatchesRaw = localStorage.getItem(Utils._storageKey('dispatches')) || '[]';
                const dispSize = dispatchesRaw.length;
                if (dispSize > 800000) { // 80% do limite — alerta preventivo
                    const kb = (dispSize/1024).toFixed(0);
                    const msg = `⚠️ ATENÇÃO: Histórico de despachos está grande (${kb}KB de máximo 1000KB).\n\nRecomenda-se arquivar os registros antigos em Relatórios antes de atingir o limite e bloquear o sincronismo.`;
                    console.warn(msg);
                    if (window.showToast) window.showToast(`⚠️ Histórico de despachos grande: ${kb}KB. Arquive os dados antigos.`);
                }
                console.log(`✅ [App] Firebase conectado. Dispatches: ${(dispSize/1024).toFixed(1)}KB`);
            }
        }, 1500);

        // --- DATA MIGRATION ---
        // State
        const migrateData = () => {
            let history = Utils.getStorage('dispatches');
            let modified = false;
            history.forEach(d => {
                // Normal migrations
                if (d.status === 'pendente') { d.status = 'Pendente Despacho'; modified = true; }
                if (d.status === 'concluido') { d.status = 'Despachado'; modified = true; }
                if (d.status === 'cancelado') { d.status = 'Cancelado'; modified = true; }
                if (!d.status) { d.status = 'Pendente Despacho'; modified = true; }
            });
            if (modified) Utils.saveRaw('dispatches', JSON.stringify(history));
        };
        migrateData();

        // State
        // Clients: Load from Storage (Cloud)
        let clients = Utils.getStorage('clients') || [];

        // Fallback: se os clientes sumirem (localStorage limpo), usa data.js APENAS como exibição
        // temporária na closure — NÃO grava no _memStore para não bloquear a carga do Firestore.
        // FIX v3.14.32: Utils.setStorage era chamado aqui, contaminando _memStore com 1.371 clientes
        // sem telefone (data.js), impedindo que os ~1.955 clientes reais (com telefone) do Firestore
        // sobrescrevessem corretamente após os chunks carregarem.
        if (clients.length === 0 && tenantFromUrl === 'ltdistribuidora' && typeof window.initialClientes !== 'undefined') {
            console.log("⚠️ [Fallback] Usando data.js temporariamente enquanto Firestore carrega chunks...");
            clients = window.initialClientes;
            // NÃO chamar Utils.setStorage — Firestore sobrescreve _memStore ao terminar de carregar
        }

        let rules = Utils.getStorage('freight_tables') || [];

        // Removido inicialização automática de dados de exemplo para evitar sobrescrever dados do usuário
        // if (rules.length === 0 && window.initialTabelas) { ... }

        let carrierConfigs = Utils.getStorage('carrier_configs');
        // v3.11.57: fix TypeError — getStorage pode retornar null quando a chave não existe
        if (!carrierConfigs || typeof carrierConfigs !== 'object' || Array.isArray(carrierConfigs) || Object.keys(carrierConfigs).length === 0) {
            // Initial empty state, will be populated based on existing carriers
            carrierConfigs = {};
        }

        // CARRIER LIST - MULTI-TENANT READY (v1.8.21)
        // Load from storage - starts empty for new clients
        let carrierList = Utils.getStorage('carrier_list');

        // CORREÇÃO: Não sobrescrever dados da nuvem
        const carrierListRaw = localStorage.getItem(Utils._storageKey('carrier_list'));
        if (!carrierListRaw || carrierListRaw === 'null' || carrierListRaw === 'undefined') {
            // Cliente NOVO - começa com lista vazia (mas não envia para nuvem!)
            carrierList = [];
            localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));
            console.log('🆕 Novo cliente: carrier_list inicializada vazia.');
        } else if (carrierListRaw === '[]') {
            // Lista vazia no local - mas pode ter dados na nuvem, não sobrescrever
            carrierList = [];
            console.log('📦 carrier_list vazia localmente');
        } else {
            console.log('📦 carrier_list carregada:', carrierList?.length || 0, 'transportadoras');
        }


        let carrierInfo = Utils.getStorage('carrier_info_v2');
        if (Array.isArray(carrierInfo)) carrierInfo = {}; // Ensure it's an object for string keys

        const companyData = Utils.getStorage('company_data'); // Dispatcher data

        let selectedClient = null;

        // Users and Session State
        let users = Utils.getStorage('app_users');
        // v3.16.21 SECURITY: Não mais cria usuário admin/admin automático.
        // Se não há usuários em localStorage, aguarda carregamento do Firestore (feito na tela de login).
        const rawUsers = localStorage.getItem(Utils._storageKey('app_users'));
        if (!rawUsers || rawUsers === 'null' || rawUsers === '[]' || rawUsers === 'undefined') {
            users = Utils.getStorage('app_users') || [];
        }

        // Sellers: Load from Storage
        let sellers = Utils.getStorage('app_sellers') || [];
        console.log(`👤 ${sellers.length} vendedores carregados`);

        // App Settings: Load and Parametrize
        window.loadAppSettings = function() {
            const settings = Utils.getStorage('app_settings') || {
                wa_auto_seller: true,
                wa_auto_client: false
            };
            const chkSeller = document.getElementById('cfg_wa_auto_seller');
            const chkClient = document.getElementById('cfg_wa_auto_client');
            if (chkSeller) chkSeller.checked = settings.wa_auto_seller;
            if (chkClient) chkClient.checked = settings.wa_auto_client;
            window.app_settings = settings;
        };
        window.saveAppSettings = function() {
            const settings = {
                wa_auto_seller: document.getElementById('cfg_wa_auto_seller').checked,
                wa_auto_client: document.getElementById('cfg_wa_auto_client').checked
            };
            Utils.setStorage('app_settings', settings);
            window.app_settings = settings;
            window.showToast('✅ Configurações salvas com sucesso!');
        };
        window.loadAppSettings();

        let currentUser = null; // Default: Require Login

        // --- AUTHENTICATION RECOVERED ---
        const loginOverlay = document.getElementById('loginOverlay');
        const btnLogin = document.getElementById('btnLogin');
        const loginUserSelect = document.getElementById('loginUserSelect');
        const loginPassInput = document.getElementById('loginPassInput');

        if (btnLogin) {
            btnLogin.style.setProperty('pointer-events', 'auto', 'important');
            btnLogin.style.setProperty('cursor', 'pointer', 'important');
        }



        // Define checkAuth function inside scope
        // v3.14.42 FIX: Sessão restaurada diretamente do logged_user.
        // A validação de senha já foi feita no momento do login.
        // NÃO revalidamos contra app_users porque eles ainda não foram
        // carregados da nuvem no início da página (Cloud.loadAll() só roda no login).
        window._updateTopBarUser = (userObj) => {
            const el = document.getElementById('topBarUserName');
            if (!el) return;
            el.textContent = userObj ? (userObj.name || userObj.nome || userObj.login || '') : '';
        };

        window.toggleMobileSidebar = (forceState) => {
            const sidebar = document.querySelector('.sidebar');
            const backdrop = document.getElementById('mobileSidebarBackdrop');
            if (!sidebar) return;
            const shouldOpen = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('open');
            sidebar.classList.toggle('open', shouldOpen);
            if (backdrop) backdrop.classList.toggle('open', shouldOpen);
        };

        document.querySelectorAll('.sidebar .nav-item').forEach(item => {
            item.addEventListener('click', () => {
                if (window.innerWidth <= 768 && window.toggleMobileSidebar) {
                    window.toggleMobileSidebar(false);
                }
            });
        });

        window.checkAuth = () => {
            // v3.21.25 SSO BRIDGE (Modelo A): Aceita sessão centralizada do ParreiraAuth (sessionStorage / localStorage)
            const _parreiraSessao = (() => {
                try {
                    return JSON.parse(sessionStorage.getItem('parreira_session') || 'null') ||
                           JSON.parse(localStorage.getItem('parreira_session_ls') || 'null');
                } catch { return null; }
            })();

            if (_parreiraSessao && _parreiraSessao.login && _parreiraSessao.tenantId &&
                (Date.now() - (_parreiraSessao.ts || 0) < 8 * 3600000)) {

                const urlTenant = window._tenantFromUrl || "";
                const isMasterTenant = ["parreira", "parreira_hml"].includes(_parreiraSessao.tenantId);

                // Bloqueio de vazamento entre tenants: se a URL for de um tenant diferente, nao aceita SSO de outro tenant
                if (urlTenant && _parreiraSessao.tenantId !== urlTenant && !isMasterTenant) {
                    console.warn(`[checkAuth] Sessao de outro tenant (${_parreiraSessao.tenantId}) para URL (${urlTenant}). Ignorando SSO e abrindo login.`);
                    sessionStorage.removeItem("parreira_session");
                    localStorage.removeItem("parreira_session_ls");
                    if (loginOverlay) loginOverlay.style.display = "flex";
                    return;
                }

                // Valida permissao do modulo dispatch
                const isMasterRole = isMasterTenant && ["admin", "master"].includes((_parreiraSessao.role || "").toLowerCase());
                const userModulos = _parreiraSessao.modulos || [];
                const hasDispatch = isMasterRole || userModulos.includes("dispatch") || userModulos.includes("despacho");

                if (hasDispatch) {
                    const effectiveTenant = (urlTenant && isMasterRole)
                        ? urlTenant
                        : _parreiraSessao.tenantId;

                    currentUser = {
                        name:     _parreiraSessao.nome  || _parreiraSessao.login,
                        login:    _parreiraSessao.login,
                        role:     _parreiraSessao.role  || 'supervisor',
                        tenantId: effectiveTenant
                    };
                    if (typeof AppState !== 'undefined') AppState.set('currentUser', currentUser);
                    Utils.setStorage('logged_user', currentUser);
                    Utils.Cloud.setTenantId(effectiveTenant);
                    localStorage.setItem('app_tenant_id', effectiveTenant);

                    if (loginOverlay) loginOverlay.style.display = 'none';
                    window._updateTopBarUser(currentUser);
                    console.log(`[checkAuth] ✅ SSO Ativo (Modelo A): ${currentUser.login} (${currentUser.role}) [tenant=${effectiveTenant}]`);

                    // Carrega dados do tenant na nuvem de forma assíncrona
                    if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                        Utils.Cloud.loadAll().catch(e => console.warn('[checkAuth] loadAll:', e.message));
                    }
                    return;
                } else {
                    console.warn(`[checkAuth] Usuário @${_parreiraSessao.login} não possui permissão para o módulo dispatch.`);
                }
            }

            // Fluxo original: verifica sessão em localStorage
            const storedUser = Utils.getStorage('logged_user');
            if (storedUser && storedUser.login) {
                // v3.18.3 FIX: Re-valida o role do usuário na lista app_users
                // Garante que mudanças de nível feitas pelo admin (ex: operacional→supervisor)
                // sejam aplicadas imediatamente, sem exigir re-login do usuário.
                try {
                    const appUsers = Utils.getStorage('app_users') || [];
                    const norm = s => (s || '').toString().toLowerCase().trim();
                    const freshUser = appUsers.find(u => norm(u.login) === norm(storedUser.login));
                    if (freshUser && freshUser.role && freshUser.role !== storedUser.role) {
                        console.log(`[checkAuth] ⬆️ Role atualizado para ${storedUser.login}: ${storedUser.role} → ${freshUser.role}`);
                        storedUser.role = freshUser.role;
                        Utils.saveRaw('logged_user', JSON.stringify(storedUser));
                    }
                } catch (_e) { console.warn('[checkAuth] Aviso: não foi possível re-validar role:', _e.message); }

                currentUser = storedUser;
                if (typeof AppState !== 'undefined') AppState.set('currentUser', storedUser);
                if (loginOverlay) loginOverlay.style.display = 'none';
                window._updateTopBarUser(storedUser);
                const _latestC = Utils.getStorage('clients');
                if (Array.isArray(_latestC) && _latestC.length > 0) clients = _latestC;
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    Utils.Cloud.listen();
                }
                console.log(`[checkAuth] Sessão restaurada: ${storedUser.login} (${storedUser.role || 'operator'})`.replace(/pass.*/, '[senha omitida]'));;
                return;
            }
            // Sem sessão — exibe overlay de login
            currentUser = null;
            window._updateTopBarUser(null);
            if (typeof AppState !== 'undefined') AppState.set('currentUser', null);
            if (loginOverlay) {
                loginOverlay.style.display = 'flex';
                const _tId = (document.getElementById('loginTenantInput')?.value || window._tenantFromUrl || localStorage.getItem('_last_dispatch_tenant') || '').trim().toLowerCase();
                let _cached = [];
                if (_tId) {
                    try {
                        const raw = localStorage.getItem(`_app_users_${_tId}`) || (_tId.endsWith('_hml') ? localStorage.getItem(`_app_users_${_tId.replace(/_hml$/, '')}`) : null);
                        if (raw) _cached = JSON.parse(raw) || [];
                    } catch (_) {}
                }
                const users = (_cached && _cached.length) ? _cached : (Utils.getStorage('app_users') || []);
                if (loginUserSelect && users.length) {
                    loginUserSelect.innerHTML = users.map(u => `<option value="${u.login}">${u.nome || u.name || u.login} (${u.login})</option>`).join('');
                }
                if (typeof window._reloadLoginUsers === 'function') {
                    window._reloadLoginUsers();
                }
            }
        };

        window.logoutUser = () => {
            if (confirm('Deseja realmente sair do sistema?')) {
                // v3.14.54: Audit Log antes de limpar a sessão
                const _logoutUser = Utils.getStorage('logged_user');
                if (Utils.writeLog && _logoutUser) {
                    Utils.writeLog('USER_LOGOUT', 'Acesso', `Logout: ${_logoutUser.name || _logoutUser.login || '?'}`, _logoutUser, null);
                }
                // Etapa 3: limpa AppState na saída
                if (typeof AppState !== 'undefined') {
                    AppState.set('currentUser', null);
                    AppState.set('appReady', false);
                }
                localStorage.removeItem('logged_user');
                localStorage.removeItem('platform_user_logged');
                localStorage.removeItem('app_tenant_id');
                sessionStorage.removeItem('parreira_session');
                try { localStorage.removeItem('parreira_session_ls'); } catch(_) {}
                sessionStorage.clear();
                location.reload();
            }
        };

        // Helper: Check if current user is supervisor or adm
        window.isSupervisor = () => {
            const storedUser = Utils.getStorage('logged_user');
            const role = (storedUser?.role || '').toString().toLowerCase().trim();
            return !!storedUser && ['supervisor', 'admin', 'master', 'adm', 'gerente', 'diretor', 'direcao'].includes(role);
        };

        // ──────────────────────────────────────────────────────────────────────────────
        // Helper Unificado (v3.25.5): Valida credenciais de Supervisor / Admin / Master
        // Suporta:
        //  1. Usuários locais (app_users e _app_users_{tenantId})
        //  2. Coleção Firestore tenants/{tenantId}/users (Modelo A — SHA-256 senhaHash / pin / pass)
        //  3. Fallback tenant base (_hml -> prod) e credenciais Master (tenants/parreira/users)
        //  4. Roles: supervisor, admin, master, adm, gerente, diretor, direcao (case-insensitive)
        // ──────────────────────────────────────────────────────────────────────────────
        window.verifySupervisorCredentials = async (rawPass) => {
            if (rawPass === undefined || rawPass === null) return null;
            const passRaw = String(rawPass);
            const pass = passRaw.trim();
            if (!pass) return null;

            const ALLOWED_ROLES = ['supervisor', 'admin', 'master', 'adm', 'gerente', 'diretor', 'direcao'];

            let passHash = '';
            let passHashTrimmed = '';
            try {
                const bufRaw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(passRaw));
                passHash = Array.from(new Uint8Array(bufRaw)).map(b => b.toString(16).padStart(2, '0')).join('').toLowerCase();
                if (pass !== passRaw) {
                    const bufTrim = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass));
                    passHashTrimmed = Array.from(new Uint8Array(bufTrim)).map(b => b.toString(16).padStart(2, '0')).join('').toLowerCase();
                } else {
                    passHashTrimmed = passHash;
                }
            } catch (_) {}

            const matchUserInList = (list) => {
                if (!Array.isArray(list)) return null;
                for (const u of list) {
                    if (!u || u.ativo === false) continue;
                    const role = (u.role || '').toString().toLowerCase().trim();
                    if (!ALLOWED_ROLES.includes(role)) continue;

                    const passMatch = (u.pass !== undefined && u.pass !== null && String(u.pass) !== '') &&
                                      (String(u.pass) === passRaw || String(u.pass).trim() === pass);
                    const hashVal = (u.senhaHash || '').toString().toLowerCase().trim();
                    const hashMatch = !!hashVal && (hashVal === passHash || hashVal === passHashTrimmed);
                    const pinVal = (u.pin !== undefined && u.pin !== null) ? String(u.pin).trim() : '';
                    const pinMatch = !!pinVal && pinVal === pass;

                    if (passMatch || hashMatch || pinMatch) {
                        const displayName = u.nome || u.name || u.login || 'Supervisor';
                        return {
                            ...u,
                            name: displayName,
                            nome: displayName,
                            login: u.login || displayName,
                            role: role
                        };
                    }
                }
                return null;
            };

            const tenantId = ((typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || localStorage.getItem('app_tenant_id') || window._tenantFromUrl || '').trim().toLowerCase();
            const baseTenantId = tenantId.endsWith('_hml') ? tenantId.replace(/_hml$/, '') : '';

            // 1. Verifica caches locais primeiro
            const appUsers = Utils.getStorage('app_users') || [];
            let localTenantUsers = [];
            let localBaseUsers = [];
            let localMasterUsers = [];
            try { if (tenantId) localTenantUsers = JSON.parse(localStorage.getItem(`_app_users_${tenantId}`) || '[]'); } catch (_) {}
            try { if (baseTenantId) localBaseUsers = JSON.parse(localStorage.getItem(`_app_users_${baseTenantId}`) || '[]'); } catch (_) {}
            try { localMasterUsers = JSON.parse(localStorage.getItem('_app_users_parreira') || '[]'); } catch (_) {}

            const localFound = matchUserInList([...appUsers, ...localTenantUsers, ...localBaseUsers, ...localMasterUsers]);
            if (localFound) {
                console.log(`✅ [SupervisorAuth] Validado via cache local: ${localFound.name} (${localFound.role})`);
                return localFound;
            }

            // 2. Consulta Firestore ao vivo (essencial quando logado via SSO / Modelo A onde _app_users_ não foi populado no localStorage)
            let db = window.db;
            if (!db && typeof firebase !== 'undefined') {
                try { db = window.db = firebase.firestore(); } catch (_) { db = null; }
            }
            if (!db) return null;

            const fsTimeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

            const fetchUsersFromFirestoreTenant = async (tId) => {
                if (!tId) return [];
                const fetched = [];
                // 2a. Coleção Modelo A: tenants/{tId}/users
                try {
                    const snap = await Promise.race([
                        db.collection('tenants').doc(tId).collection('users').get(),
                        fsTimeout(6000)
                    ]);
                    if (snap && !snap.empty) {
                        snap.docs.forEach(doc => {
                            const d = doc.data() || {};
                            if (d.ativo === false) return;
                            fetched.push({
                                name: d.nome || d.name || doc.id,
                                nome: d.nome || d.name || doc.id,
                                login: d.login || doc.id,
                                pass: d.pass || '',
                                senhaHash: d.senhaHash || '',
                                pin: d.pin || '',
                                role: d.role || 'operator',
                                ativo: d.ativo !== false
                            });
                        });
                    }
                } catch (e) {
                    console.warn(`[SupervisorAuth] Aviso ao ler tenants/${tId}/users:`, e.message);
                }

                // 2b. Coleção Legada: tenants/{tId}/legacy_store/app_users
                try {
                    const legDoc = await Promise.race([
                        db.collection('tenants').doc(tId).collection('legacy_store').doc('app_users').get(),
                        fsTimeout(4000)
                    ]);
                    if (legDoc && legDoc.exists && legDoc.data()?.content) {
                        const legList = JSON.parse(legDoc.data().content);
                        if (Array.isArray(legList)) {
                            legList.forEach(lu => {
                                if (!lu || lu.ativo === false) return;
                                fetched.push({
                                    name: lu.name || lu.nome || lu.login || '',
                                    nome: lu.nome || lu.name || lu.login || '',
                                    login: lu.login || lu.Login || '',
                                    pass: lu.pass || '',
                                    senhaHash: lu.senhaHash || '',
                                    pin: lu.pin || '',
                                    role: lu.role || 'operator',
                                    ativo: lu.ativo !== false
                                });
                            });
                        }
                    }
                } catch (e) {
                    console.warn(`[SupervisorAuth] Aviso ao ler legacy_store/app_users [${tId}]:`, e.message);
                }

                if (fetched.length > 0) {
                    try { localStorage.setItem(`_app_users_${tId}`, JSON.stringify(fetched)); } catch (_) {}
                }
                return fetched;
            };

            const tenantsToCheck = [];
            if (tenantId) tenantsToCheck.push(tenantId);
            if (baseTenantId && !tenantsToCheck.includes(baseTenantId)) tenantsToCheck.push(baseTenantId);
            if (!tenantsToCheck.includes('parreira')) tenantsToCheck.push('parreira');

            for (const tId of tenantsToCheck) {
                const cloudUsers = await fetchUsersFromFirestoreTenant(tId);
                const matched = matchUserInList(cloudUsers);
                if (matched) {
                    console.log(`✅ [SupervisorAuth] Validado no Firestore [${tId}]: ${matched.name} (${matched.role})`);
                    return matched;
                }
            }

            return null;
        };

        // ──────────────────────────────────────────────────────────────────────────────
        // Helper: Modal de senha de supervisor com input mascarado (type=password)
        // Uso: window.requestSupervisorPassword('Título da ação', (supervisor) => { ... })
        // ──────────────────────────────────────────────────────────────────────────────
        window.requestSupervisorPassword = (title, onConfirm) => {
            // Injeta o modal na primeira chamada
            if (!document.getElementById('supPassModal')) {
                const overlay = document.createElement('div');
                overlay.id = 'supPassModal';
                overlay.style.cssText = [
                    'display:none; position:fixed; inset:0; z-index:9999;',
                    'background:rgba(0,0,0,0.65); backdrop-filter:blur(4px);',
                    'align-items:center; justify-content:center;'
                ].join('');
                overlay.innerHTML = `
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:12px;
                                padding:28px 32px; min-width:320px; max-width:420px; width:90%;
                                box-shadow:0 20px 60px rgba(0,0,0,0.5); font-family:inherit;">
                        <div style="display:flex; align-items:center; gap:10px; margin-bottom:18px;">
                            <span style="font-size:1.4rem;">🔐</span>
                            <div>
                                <div style="font-size:0.7rem; color:#ef4444; font-weight:700;
                                            letter-spacing:0.08em; text-transform:uppercase;
                                            margin-bottom:2px;">AÇÃO RESTRITA</div>
                                <div id="supPassTitle" style="font-size:1rem; font-weight:600;
                                            color:#f1f5f9;"></div>
                            </div>
                        </div>
                        <label style="display:block; font-size:0.82rem; color:#94a3b8;
                                     margin-bottom:6px;">Senha de Supervisor / Admin</label>
                        <div style="position:relative;">
                            <input id="supPassInput" type="password" autocomplete="new-password" data-lpignore="true"
                                placeholder="Digite a senha..."
                                style="width:100%; box-sizing:border-box; padding:10px 40px 10px 12px;
                                       background:#0f172a; border:1px solid #475569; border-radius:8px;
                                       color:#f1f5f9; font-size:0.95rem; outline:none;
                                       font-family:inherit; letter-spacing:0.1em;"/>
                            <button id="supPassToggle" type="button"
                                onclick="(function(){var i=document.getElementById('supPassInput');
                                    var b=document.getElementById('supPassToggle');
                                    if(i.type==='password'){i.type='text';b.textContent='🙈';}
                                    else{i.type='password';b.textContent='👁';}})()"
                                style="position:absolute; right:10px; top:50%; transform:translateY(-50%);
                                       background:none; border:none; cursor:pointer; font-size:1rem;
                                       color:#94a3b8; padding:0; line-height:1;">👁</button>
                        </div>
                        <div id="supPassError" style="color:#ef4444; font-size:0.82rem; font-weight:600;
                                     min-height:18px; margin-top:8px;"></div>
                        <div style="display:flex; gap:10px; margin-top:18px; justify-content:flex-end;">
                            <button id="supPassCancel"
                                style="padding:8px 20px; border-radius:8px; border:1px solid #475569;
                                       background:transparent; color:#94a3b8; cursor:pointer;
                                       font-size:0.9rem; font-family:inherit;">
                                Cancelar
                            </button>
                            <button id="supPassConfirm"
                                style="padding:8px 20px; border-radius:8px; border:none;
                                       background:#3b82f6; color:#fff; cursor:pointer;
                                       font-size:0.9rem; font-weight:600; font-family:inherit;">
                                Confirmar
                            </button>
                        </div>
                    </div>`;
                document.body.appendChild(overlay);
            }

            const modal   = document.getElementById('supPassModal');
            const input   = document.getElementById('supPassInput');
            const errEl   = document.getElementById('supPassError');
            const titleEl = document.getElementById('supPassTitle');
            const btnOk   = document.getElementById('supPassConfirm');
            const btnCan  = document.getElementById('supPassCancel');

            // Prepara o modal
            titleEl.textContent = title;
            input.value = '';
            input.type  = 'password';
            document.getElementById('supPassToggle').textContent = '👁';
            errEl.textContent = '';
            modal.style.display = 'flex';
            setTimeout(() => input.focus(), 80);

            const close = () => { modal.style.display = 'none'; };

            // Clona botões para limpar listeners antigos
            const newOk  = btnOk.cloneNode(true);
            const newCan = btnCan.cloneNode(true);
            btnOk.parentNode.replaceChild(newOk, btnOk);
            btnCan.parentNode.replaceChild(newCan, btnCan);

            const doConfirm = async () => {
                const pass = input.value;
                if (!pass) {
                    errEl.textContent = '⚠️ Digite a senha de Supervisor ou Administrador.';
                    input.focus();
                    return;
                }
                const confirmBtn = document.getElementById('supPassConfirm');
                if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = 'Validando...'; }
                let authUser = null;
                try {
                    authUser = await window.verifySupervisorCredentials(pass);
                } finally {
                    if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = 'Confirmar'; }
                }

                if (!authUser) {
                    errEl.textContent = '❌ Senha incorreta ou sem permissão de Administrador/Supervisor.';
                    input.focus();
                    return;
                }
                close();
                onConfirm(authUser);
            };

            document.getElementById('supPassConfirm').addEventListener('click', doConfirm);
            document.getElementById('supPassCancel').addEventListener('click', close);
            input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doConfirm(); });
            modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        };

        // Apply role-based UI restrictions
        window.applyRoleRestrictions = () => {
            // Get logged user - handle both object and array
            let storedUser = Utils.getStorage('logged_user');

            // Utils.getStorage returns array by default, so handle that
            if (Array.isArray(storedUser)) {
                storedUser = storedUser.length > 0 ? storedUser[0] : null;
            }

            const userRole = storedUser ? (storedUser.role || '').toLowerCase().trim() : '';

            console.log('🔐 [Role Check] User:', storedUser);
            console.log('🔐 [Role Check] Role detected:', userRole);

            // 'master' / 'admin' (ParreiraAuth) mapeados para acesso total igual a 'adm'
            const isAdm  = ['adm', 'admin', 'master'].includes(userRole);
            const isSup  = userRole === 'supervisor';
            const isMotoboy   = userRole === 'motoboy';
            const isMotorista = userRole === 'motorista';
            const isDeliveryUser = isMotoboy || isMotorista;

            console.log('🔐 [Role Check] isAdm:', isAdm, '| isSup:', isSup, '| isMotoboy:', isMotoboy, '| isMotorista:', isMotorista);

            // All navigation items
            const allNavItems = {
                dashboard:   document.querySelector('a[href="#dashboard"]'),
                quote:       document.querySelector('a[href="#quote"]'),
                dispatch:    document.querySelector('a[href="#dispatch"]'),
                invoice:     document.querySelector('a[href="#invoice"]'),
                moto:        document.querySelector('a[href="#moto"]'),
                carro:       document.querySelector('a[href="#carro"]'),
                rules:       document.querySelector('a[href="#rules"]'),
                reports:     document.querySelector('a[href="#reports"]'),
                configs:     document.querySelector('a[href="#configs"]'),
                acontec:     document.querySelector('a[href="#acontec"]'),
                system:      document.querySelector('a[href="#system"]'),
                appSettings: document.querySelector('a[href="#app-settings"]'),
                occurrences: document.querySelector('a[href="#occurrences"]'),
                auditLog:    document.querySelector('a[href="#auditLog"]')
            };

            // ── MOTOBOY: apenas Moto Entrega ────────────────────────────────────
            if (isMotoboy) {
                console.log('🏍️ Aplicando restrições de MOTOBOY');
                Object.entries(allNavItems).forEach(([key, el]) => {
                    if (el) el.style.display = (key === 'moto') ? 'flex' : 'none';
                });
                setTimeout(() => window.showSection('moto'), 100);
                document.body.classList.add('is-motoboy', 'is-delivery-user');
                document.body.classList.remove('is-supervisor', 'is-user', 'is-motorista', 'is-adm');
                return;
            }

            // ── MOTORISTA: apenas Carro Entrega ─────────────────────────────────
            if (isMotorista) {
                console.log('🚗 Aplicando restrições de MOTORISTA');
                Object.entries(allNavItems).forEach(([key, el]) => {
                    if (el) el.style.display = (key === 'carro') ? 'flex' : 'none';
                });
                setTimeout(() => window.showSection('carro'), 100);
                document.body.classList.add('is-motorista', 'is-delivery-user');
                document.body.classList.remove('is-supervisor', 'is-user', 'is-motoboy', 'is-adm');
                return;
            }

            // ── ADM: acesso total incluindo Integração ERP ──────────────────────
            if (isAdm) {
                console.log('🛡️ Aplicando permissões de ADM — acesso total');
                Object.values(allNavItems).forEach(el => {
                    if (el) el.style.display = 'flex';
                });
                document.body.classList.add('is-adm', 'is-supervisor');
                document.body.classList.remove('is-user', 'is-motoboy', 'is-motorista', 'is-delivery-user');
                document.querySelectorAll('.admin-only').forEach(el => el.style.display = '');
                return;
            }

            // ── SUPERVISOR: acesso total, EXCETO Integração ERP ─────────────────
            if (isSup) {
                console.log('👔 Aplicando permissões de SUPERVISOR');
                Object.values(allNavItems).forEach(el => {
                    if (el) el.style.display = 'flex';
                });
                // Integração ERP: exclusivo do ADM
                if (allNavItems.acontec) allNavItems.acontec.style.display = 'none';
                document.body.classList.add('is-supervisor');
                document.body.classList.remove('is-user', 'is-motoboy', 'is-motorista', 'is-delivery-user', 'is-adm');
                document.querySelectorAll('.admin-only').forEach(el => el.style.display = '');
                if (allNavItems.occurrences) allNavItems.occurrences.style.display = 'flex';
                if (allNavItems.auditLog)    allNavItems.auditLog.style.display    = 'flex';
                return;
            }

            // ── OPERACIONAL: menus básicos ───────────────────────────────────────
            console.log('👷 Aplicando restrições de OPERACIONAL');
            if (allNavItems.reports)     allNavItems.reports.style.display     = 'none';
            if (allNavItems.configs)     allNavItems.configs.style.display     = 'none';
            if (allNavItems.appSettings) allNavItems.appSettings.style.display = 'none';
            if (allNavItems.system)      allNavItems.system.style.display      = 'flex';
            if (allNavItems.acontec)     allNavItems.acontec.style.display     = 'none';
            if (allNavItems.occurrences) allNavItems.occurrences.style.display = 'none';
            if (allNavItems.auditLog)    allNavItems.auditLog.style.display    = 'none';
            if (allNavItems.moto)        allNavItems.moto.style.display        = 'flex';
            if (allNavItems.carro)       allNavItems.carro.style.display       = 'flex';
            if (allNavItems.dashboard)   allNavItems.dashboard.style.display   = 'flex';
            if (allNavItems.quote)       allNavItems.quote.style.display       = 'flex';
            if (allNavItems.dispatch)    allNavItems.dispatch.style.display    = 'flex';
            if (allNavItems.invoice)     allNavItems.invoice.style.display     = 'flex';
            if (allNavItems.rules)       allNavItems.rules.style.display       = 'flex';

            document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
            document.body.classList.add('is-user');
            document.body.classList.remove('is-supervisor', 'is-adm', 'is-motoboy', 'is-motorista', 'is-delivery-user');
        };



        if (loginPassInput) {
            loginPassInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') btnLogin.click();
            });
        }

        // ═══════════════════════════════════════════════════════════
        // TENANT AUTOMÁTICO PELA URL (v3.13.0)
        // Se a URL for /ltdistribuidora ou /qualquerempresa,
        // o tenant é extraído do path — sem campo visível no login.
        //
        // Exemplos de URL:
        //   parreirasistemas.vercel.app/ltdistribuidora  → tenant=ltdistribuidora
        //   parreirasistemas.vercel.app/cliente2          → tenant=cliente2
        //   parreirasistemas.vercel.app/                  → campo ID visível (fallback)
        // ═══════════════════════════════════════════════════════════
        const _getTenantFromUrl = () => {
            // Pega o primeiro segmento do pathname: /ltdistribuidora → ltdistribuidora
            const segments = window.location.pathname.split('/').filter(Boolean);
            const candidate = segments[0] ? segments[0].trim().toLowerCase() : '';
            // Ignora segmentos que são rotas do sistema (módulos, fix_, etc)
            const reserved = ['modules', 'platform', 'core', 'fix_frete', 'fix_viopex', 'fix_romaneios', 'web', 'homolog', 'login.html', 'index.html', 'setup.html'];
            return (candidate && !reserved.includes(candidate)) ? candidate : '';
        };

        const _tenantFromUrl = _getTenantFromUrl() || (() => {
            try { return (localStorage.getItem('_last_dispatch_tenant') || '').trim().toLowerCase(); } catch(_) { return ''; }
        })();
        const _hasUrlTenant = !!_getTenantFromUrl();
        const tenantInputEl = document.getElementById('loginTenantInput');
        const tenantFormGroup = tenantInputEl ? tenantInputEl.closest('.form-group') : null;

        if (_tenantFromUrl && tenantInputEl) {
            // Pré-preenche com o tenant da URL (ou último tenant usado no modo app)
            tenantInputEl.value = _tenantFromUrl;
            try { localStorage.setItem('_last_dispatch_tenant', _tenantFromUrl); } catch(_) {}
            // Esconde o campo apenas quando veio na URL; no modo PWA sem URL mantém visível preenchido
            if (tenantFormGroup) tenantFormGroup.style.display = _hasUrlTenant ? 'none' : '';
            console.log(`[Login] Tenant detectado: "${_tenantFromUrl}" (url=${_hasUrlTenant}).`);
        }

        // === CARREGAR USUÁRIOS AO DIGITAR TENANT ===
        // Quando o usuário digitar o tenant e sair do campo, busca os usuários desse tenant
        const tenantInput = document.getElementById('loginTenantInput');

        if (tenantInput) {
            // Função auxiliar de fallback offline/cache para preencher o select imediatamente
            const _applyCachedOrDefaultUsers = (tenantId) => {
                if (!loginUserSelect) return false;
                const cachedUsersRaw = localStorage.getItem(`_app_users_${tenantId}`) || (tenantId.endsWith('_hml') ? localStorage.getItem(`_app_users_${tenantId.replace(/_hml$/, '')}`) : null);
                if (cachedUsersRaw) {
                    try {
                        const parsed = JSON.parse(cachedUsersRaw);
                        if (Array.isArray(parsed) && parsed.length > 0) {
                            loginUserSelect.innerHTML = parsed.map(u => `<option value="${u.login}">${u.nome || u.name || u.login} (${u.login})</option>`).join('');
                            return true;
                        }
                    } catch (_) {}
                }
                if (tenantId.startsWith('ltdistribuidora')) {
                    loginUserSelect.innerHTML = '<option value="admin_lt">Administrador LT (admin_lt)</option>';
                } else {
                    loginUserSelect.innerHTML = '<option value="admin">Administrador (admin)</option>';
                }
                return false;
            };

            // Função que busca usuários do tenant no Firestore
            const loadUsersForTenant = async () => {
                const tenantId = tenantInput.value.trim().toLowerCase();
                if (!tenantId) return;

                // Mostra cache imediatamente (se houver) antes de consultar Firestore — evita travar em mobile 4G
                const hadCached = _applyCachedOrDefaultUsers(tenantId);
                if (loginUserSelect && !hadCached) {
                    loginUserSelect.innerHTML = '<option value="">⏳ Carregando usuários...</option>';
                    loginUserSelect.disabled = true;
                }

                // Garantir que window.db está disponível — com retry se Firebase ainda carregando (até 10s no celular)
                let db = window.db;
                if (!db && typeof firebase !== 'undefined') {
                    try { db = window.db = firebase.firestore(); } catch(e) { db = null; }
                }
                if (!db) {
                    if (!(loadUsersForTenant._retries >= 10)) {
                        loadUsersForTenant._retries = (loadUsersForTenant._retries || 0) + 1;
                        console.warn(`[Login] Firebase não disponível ainda. Tentativa ${loadUsersForTenant._retries}/10 em 1s...`);
                        setTimeout(loadUsersForTenant, 1000);
                    } else {
                        console.warn('[Login] Firebase indisponível após 10 tentativas — usando cache/fallback do tenant.');
                        _applyCachedOrDefaultUsers(tenantId);
                        if (loginUserSelect) loginUserSelect.disabled = false;
                    }
                    return;
                }
                loadUsersForTenant._retries = 0; // reset para próxima chamada
                console.log(`👥 [Login] Buscando usuários do tenant: ${tenantId}...`);

                // v3.22.17 FIX: Timeout em cada leitura para evitar travamento indefinido do dropdown
                const _fsTimeout = (ms, label) => new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout Firestore ${label} (${ms}ms)`)), ms));

                // Função auxiliar para buscar usuários de um tenant específico no Firestore
                const _fetchUsersFromTenant = async (tId) => {
                    let result = [];
                    // 1. Sistema novo: tenants/{id}/users — timeout 6s
                    try {
                        const usersSnap = await Promise.race([
                            db.collection('tenants').doc(tId).collection('users').get(),
                            _fsTimeout(6000, 'users')
                        ]);
                        if (!usersSnap.empty) {
                            result = usersSnap.docs
                                .filter(d => {
                                    const u = d.data();
                                    if (u.ativo === false) return false;
                                    // v3.21.25 Modelo A: Exibe apenas usuários com permissão para despacho ou administradores
                                    const uMods = u.modulos || [];
                                    const isAdm = ['admin', 'master', 'supervisor'].includes((u.role || '').toLowerCase());
                                    return isAdm || uMods.includes('dispatch') || uMods.length === 0;
                                })
                                .map(d => {
                                    const u = d.data();
                                    return {
                                        name:      u.nome || u.name || d.id,
                                        login:     u.login || d.id,
                                        senhaHash: u.senhaHash || '',
                                        pin:       u.pin || '',
                                        role:      u.role || 'operator',
                                        modulos:   u.modulos || ['dispatch'],
                                        ativo:     u.ativo !== false
                                    };
                                });
                            console.log(`✅ [Login] ${result.length} usuário(s) carregado(s) do sistema novo [${tId}]`);
                        }
                    } catch (newSysErr) {
                        console.warn(`[Login] Sistema novo falhou ou timeout [${tId}]:`, newSysErr.message);
                    }

                    // 2. Sistema legado: legacy_store/app_users — timeout 4s
                    try {
                        const legacyDoc = await Promise.race([
                            db.collection('tenants').doc(tId).collection('legacy_store').doc('app_users').get(),
                            _fsTimeout(4000, 'legacy_store')
                        ]);
                        if (legacyDoc.exists && legacyDoc.data().content) {
                            const legacyUsers = JSON.parse(legacyDoc.data().content);
                            let mergeCount = 0;
                            legacyUsers.forEach(lu => {
                                const login = lu.login || lu.Login || '';
                                if (login && !result.find(u => u.login === login)) {
                                    result.push({
                                        name:  lu.name || lu.nome || login,
                                        login: login,
                                        pass:  lu.pass || '',
                                        role:  lu.role || 'operator',
                                        ativo: lu.ativo !== false
                                    });
                                    mergeCount++;
                                }
                            });
                            if (mergeCount > 0) console.log(`🔀 [Login] +${mergeCount} usuário(s) mesclado(s) do sistema legado [${tId}]`);
                        }
                    } catch (legacyErr) {
                        console.warn(`[Login] Erro ao ler legacy_store [${tId}] (não crítico):`, legacyErr.message);
                    }
                    return result;
                };

                try {
                    let usersFromCloud = await _fetchUsersFromTenant(tenantId);

                    // v3.21.23 FIX: Fallback para tenant base em homologação se _hml não tiver usuários próprios
                    if (usersFromCloud.length === 0 && tenantId.endsWith('_hml')) {
                        const baseTenantId = tenantId.replace(/_hml$/, '');
                        console.log(`ℹ️ [Login] Tenant HML '${tenantId}' sem usuários no Firestore, buscando do tenant base '${baseTenantId}'...`);
                        usersFromCloud = await _fetchUsersFromTenant(baseTenantId);
                    }

                    // v3.21.0 FIX: Fallback para cache local caso Firestore esteja indisponível ou cota 429
                    if (usersFromCloud.length === 0) {
                        const cachedUsersRaw = localStorage.getItem(`_app_users_${tenantId}`) || (tenantId.endsWith('_hml') ? localStorage.getItem(`_app_users_${tenantId.replace(/_hml$/, '')}`) : null);
                        if (cachedUsersRaw) {
                            try {
                                const parsed = JSON.parse(cachedUsersRaw);
                                if (Array.isArray(parsed) && parsed.length > 0) {
                                    usersFromCloud = parsed;
                                    console.log(`⚡ [Login] Recuperados ${usersFromCloud.length} usuário(s) do cache local [tenant=${tenantId}]`);
                                }
                            } catch (_) {}
                        }
                    }

                    if (usersFromCloud.length > 0) {
                        // v3.11.86 FIX: Salva com namespace de tenant para evitar contaminação cross-tenant
                        // NÃO usar Utils.saveRaw('app_users') sem prefixo — isso vaza para outros tenants
                        localStorage.setItem(`_app_users_${tenantId}`, JSON.stringify(usersFromCloud));
                        loginUserSelect.innerHTML = usersFromCloud.map(u => {
                            // Sistema novo usa 'nome', legado usa 'name' — suportar ambos
                            const displayName = u.nome || u.name || u.login;
                            return `<option value="${u.login}">${displayName} (${u.login})</option>`;
                        }).join('');
                        console.log(`✅ [Login] Dropdown populado com ${usersFromCloud.length} usuário(s) [tenant=${tenantId}]`);
                    } else if (tenantId.startsWith('ltdistribuidora')) {
                        loginUserSelect.innerHTML = '<option value="admin_lt">Administrador LT (admin_lt)</option>';
                        console.log('⚠️ [Login] Usando fallback prioritário para Administrador LT (admin_lt)');
                    } else {
                        loginUserSelect.innerHTML = '<option value="admin">Administrador (admin)</option>';
                        console.log('⚠️ [Login] Nenhum usuário encontrado, usando admin padrão');
                    }
                } catch (error) {
                    console.error('❌ [Login] Erro ao carregar usuários:', error);
                    const cachedUsersRaw = localStorage.getItem(`_app_users_${tenantId}`) || (tenantId.endsWith('_hml') ? localStorage.getItem(`_app_users_${tenantId.replace(/_hml$/, '')}`) : null);
                    let restored = false;
                    if (cachedUsersRaw) {
                        try {
                            const parsed = JSON.parse(cachedUsersRaw);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                loginUserSelect.innerHTML = parsed.map(u => `<option value="${u.login}">${u.nome || u.name || u.login} (${u.login})</option>`).join('');
                                restored = true;
                            }
                        } catch (_) {}
                    }
                    if (!restored) {
                        if (tenantId.startsWith('ltdistribuidora')) {
                            loginUserSelect.innerHTML = '<option value="admin_lt">Administrador LT (admin_lt)</option>';
                        } else {
                            loginUserSelect.innerHTML = '<option value="admin">Administrador (admin)</option>';
                        }
                    }
                } finally {
                    if (loginUserSelect) loginUserSelect.disabled = false;
                }

            };

            // Executar ao sair do campo (blur)
            tenantInput.addEventListener('blur', loadUsersForTenant);

            // Também executar enquanto digita (com debounce de 600ms)
            let _tenantDebounce = null;
            tenantInput.addEventListener('input', () => {
                clearTimeout(_tenantDebounce);
                _tenantDebounce = setTimeout(loadUsersForTenant, 600);
            });

            // Também executar se usuário pressionar Enter no campo de tenant
            tenantInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    clearTimeout(_tenantDebounce);
                    loadUsersForTenant();
                    loginPassInput.focus();
                }
            });

            // Expõe globalmente para checkAuth() poder recarregar quando a tela de login abrir
            window._reloadLoginUsers = loadUsersForTenant;

            // Se já tem valor no campo (ex: value="ltdistribuidora"), carregar imediatamente + retry garantido
            if (tenantInput.value.trim()) {
                loadUsersForTenant();
            }
        }

        if (btnLogin) {

            // v3.11.59: Handler real — substitui o placeholder registrado no início
            window._doDispatchLoginReal = async () => {
            _appReady = true; // libera o placeholder ao entrar no handler real
            window._doDispatchLogin = window._doDispatchLoginReal; // alias para compatibilidade

            // GARANTIA: botão SEMPRE é restaurado ao final (try/finally)
            try {
                const login = loginUserSelect.value;
                const pass = loginPassInput.value;
                const tenantInput = document.getElementById('loginTenantInput');
                const tenantId = tenantInput ? tenantInput.value.trim().toLowerCase() : '';

                if (!tenantId) {
                    alert('Informe o ID da Empresa.');
                    return;
                }

                // Mostrar loading durante validação
                btnLogin.disabled = true;
                btnLogin.innerHTML = '⏳ Verificando empresa...';

                // Security: Valida tenant consultando o Firestore (com timeout de 8s)
                try {
                    if (window.db) {
                        const tenantDoc = await Promise.race([
                            window.db.collection('tenants').doc(tenantId).get(),
                            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))
                        ]);
                        // v3.21.23 FIX: Fallback para tenant base em homologação se o _hml não existir no Firestore
                        if ((!tenantDoc.exists || tenantDoc.data().ativo === false) && tenantId.endsWith('_hml')) {
                            const baseTenantId = tenantId.replace(/_hml$/, '');
                            const baseDoc = await window.db.collection('tenants').doc(baseTenantId).get();
                            if (baseDoc.exists && baseDoc.data().ativo !== false) {
                                tenantDoc = baseDoc;
                                console.log(`ℹ️ [Login] Tenant HML '${tenantId}' validado via tenant base '${baseTenantId}'`);
                            }
                        }
                        if (!tenantDoc.exists || tenantDoc.data().ativo === false) {
                            btnLogin.disabled = false;
                            btnLogin.innerHTML = 'ACESSAR SISTEMA';
                            alert(`A empresa '${tenantId}' não está habilitada no sistema.\n\nVerifique a grafia ou entre em contato com o suporte.`);
                            return;
                        }
                        console.log(`✅ [Login] Tenant validado no Firestore: ${tenantId}`);
                    } else {
                        // Firebase offline: fallback para whitelist local
                        const storedTenants = JSON.parse(localStorage.getItem('platform_tenants_registry') || '[]');
                        const dynamicIds = storedTenants.map(t => t.id);
                        const ALLOWED_TENANTS = ['parreiralog', 'centralpecas', 'ltdistribuidora', 'parreira', 'altafix', 'centralpecas_hml', 'ltdistribuidora_hml', 'parreiralog_hml', 'altafix_hml', 'parreira_hml', ...dynamicIds];
                        if (!ALLOWED_TENANTS.includes(tenantId)) {
                            btnLogin.disabled = false;
                            btnLogin.innerHTML = 'ACESSAR SISTEMA';
                            alert(`A empresa '${tenantId}' não está habilitada.\n\nVerifique a grafia ou contate o suporte.`);
                            return;
                        }
                        console.warn('[Login] Firebase indisponível — validação via whitelist local.');
                    }
                } catch (tenantCheckErr) {
                    console.warn('[Login] Erro ao validar tenant no Firestore:', tenantCheckErr.message);
                    // Em caso de erro de rede, permite continuar (fail-open para não bloquear clientes)
                }

                // Continua o loading para o processo de login
                btnLogin.innerHTML = '⏳ Carregando...';

                // Check if tenant changed
                const currentTenant = localStorage.getItem('app_tenant_id');
                const tenantChanged = currentTenant && currentTenant !== tenantId;

                if (tenantChanged) {
                    if (confirm(`Troca de empresa detectada (de ${currentTenant} para ${tenantId}).\n\nIsso carregará o ambiente da nova empresa e limpará os dados da tela atual.\n\nDeseja continuar?`)) {
                        // Clear Business Data
                        ['dispatches', 'freight_tables', 'carrier_list', 'carrier_configs', 'company_data', 'app_users', 'carrier_info_v2', 'clients'].forEach(k => {
                            localStorage.removeItem(k);
                        });

                        Utils.Cloud.setTenantId(tenantId);
                        localStorage.removeItem('logged_user');
                        location.reload();
                        return;
                    } else {
                        return; // Abort login
                    }
                }

                // CRÍTICO: Definir tenant ANTES de qualquer operação
                const needsSync = !currentTenant || currentTenant !== tenantId;

                if (needsSync) {
                    console.log(`🏢 Configurando tenant: ${tenantId}`);

                    // CRÍTICO: Limpar TODOS os dados locais antes de carregar novo tenant
                    // Isso garante que dados de outro tenant não vazem
                    const keysToClean = ['dispatches', 'freight_tables', 'carrier_list', 'carrier_configs', 'company_data', 'app_users', 'carrier_info_v2', 'clients'];

                    // Definir novo tenant ANTES de usar _storageKey
                    Utils.Cloud.setTenantId(tenantId);
                    localStorage.setItem('app_tenant_id', tenantId);

                    keysToClean.forEach(k => {
                        localStorage.removeItem(k);
                        localStorage.removeItem(Utils._storageKey(k));
                        console.log(`🧹 Limpando local: ${k}`);
                    });

                    // v3.11.84: Resetar Anti-Echo para permitir carga da nuvem no login
                    keysToClean.forEach(k => { delete Utils.lastWriteTime[k]; });
                    localStorage.removeItem('_lwt_persist');
                    console.log('🔓 [Login] Anti-Echo resetado para carga inicial do tenant.');
                } else {
                    // Mesmo tenant — garante que tenant está configurado e reseta Anti-Echo
                    Utils.Cloud.setTenantId(tenantId);
                    localStorage.setItem('app_tenant_id', tenantId);
                    // v3.11.84: Resetar Anti-Echo para garantir leitura atual da nuvem
                    const syncKeys = ['carrier_list', 'carrier_configs', 'carrier_info_v2', 'freight_tables', 'app_users'];
                    syncKeys.forEach(k => { delete Utils.lastWriteTime[k]; });
                    localStorage.removeItem('_lwt_persist');
                }

                // v3.11.75 FIX: loadAll() agora tem Fase 1 (chaves críticas de transportadora)
                // v3.14.42 FIX: Timeout de 10s para evitar travamento indefinido no login
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    console.log(`📥 [Login] Carregando dados frescos do tenant: ${tenantId}...`);
                    btnLogin.innerHTML = '⏳ Carregando dados...';
                    try {
                        await Promise.race([
                            Utils.Cloud.loadAll(),
                            new Promise((_, rej) => setTimeout(() => rej(new Error('loadAll timeout 10s')), 10000))
                        ]);
                    } catch (loadErr) {
                        console.warn('[Login] loadAll falhou ou timeout:', loadErr.message, '— continuando com dados locais.');
                    }
                }

                // Re-read users from storage (agora já com dados do tenant correto)
                users = Utils.getStorage('app_users') || [];

                // v3.11.67: Login — sistema novo (SHA-256) com fallback para legado (texto puro)
                let user = null;

                // Tenta validar direto no Firestore (sistema novo)
                if (window.db) {
                    try {
                        let _uDoc = await window.db.collection('tenants').doc(tenantId).collection('users').doc(login).get();
                        // v3.21.23 FIX: Fallback para usuário do tenant base se _hml não tiver
                        if (!_uDoc.exists && tenantId.endsWith('_hml')) {
                            const baseTenantId = tenantId.replace(/_hml$/, '');
                            _uDoc = await window.db.collection('tenants').doc(baseTenantId).collection('users').doc(login).get();
                        }
                        if (_uDoc.exists && _uDoc.data().ativo !== false) {
                            const _ud = _uDoc.data();
                            // v3.16.12: aceita senhaHash (SHA-256) OU pass (texto puro legado/manual)
                            let _match = false;
                            // 1. Validação por Hash SHA-256
                            if (_ud.senhaHash) {
                                const _hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass));
                                const _hHex = Array.from(new Uint8Array(_hBuf)).map(b => b.toString(16).padStart(2,'0')).join('');
                                _match = (_hHex === _ud.senhaHash);
                            }
                            // 2. Validação por senha texto puro legado
                            if (!_match && _ud.pass) {
                                _match = (pass === _ud.pass);
                            }
                            // 3. Validação por PIN rápido de terminal de expedição (Modelo A)
                            if (!_match && _ud.pin && pass.trim() === _ud.pin.trim()) {
                                _match = true;
                                console.log(`⚡ [Login] Autenticado via PIN de expedição: ${login}`);
                            }
                            if (_match) {
                                user = {
                                    name: _ud.nome || _ud.login || login,
                                    login: _ud.login || login,
                                    role: _ud.role || 'operator',
                                    modulos: _ud.modulos || ['dispatch'],
                                    pin: _ud.pin || ''
                                };
                                console.log(`✅ [Login] Validado no Firestore: ${login}`);
                            }
                        }
                    } catch (_e) { console.warn('[Login] Erro ao validar no Firestore:', _e.message); }
                }

                // Fallback resiliente: validação via cache local do tenant (se Firestore offline ou quota 429)
                if (!user) {
                    const cachedUsersRaw = localStorage.getItem(`_app_users_${tenantId}`) || (tenantId.endsWith('_hml') ? localStorage.getItem(`_app_users_${tenantId.replace(/_hml$/, '')}`) : null);
                    if (cachedUsersRaw) {
                        try {
                            const parsedCached = JSON.parse(cachedUsersRaw);
                            if (Array.isArray(parsedCached)) {
                                const cu = parsedCached.find(u => u.login === login);
                                if (cu) {
                                    let _matchCache = false;
                                    if (cu.senhaHash) {
                                        const _hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass));
                                        const _hHex = Array.from(new Uint8Array(_hBuf)).map(b => b.toString(16).padStart(2,'0')).join('');
                                        _matchCache = (_hHex === cu.senhaHash);
                                    }
                                    if (!_matchCache && cu.pass) {
                                        _matchCache = (pass === cu.pass);
                                    }
                                    if (!_matchCache && cu.pin && pass.trim() === String(cu.pin).trim()) {
                                        _matchCache = true;
                                    }
                                    if (_matchCache) {
                                        user = {
                                            name: cu.nome || cu.name || cu.login || login,
                                            login: cu.login || login,
                                            role: cu.role || 'operator',
                                            modulos: cu.modulos || ['dispatch'],
                                            pin: cu.pin || ''
                                        };
                                        console.log(`⚡ [Login] Validado com resiliência via cache do tenant: ${login}`);
                                    }
                                }
                            }
                        } catch (_) {}
                    }
                }

                // Fallback: sistema legado (senha texto puro em localStorage)
                if (!user) {
                    const _lu = users.find(u => u.login === login);
                    if (_lu && _lu.pass === pass) {
                        user = _lu;
                        console.log(`⚠️ [Login] Validado no sistema legado: ${login}`);
                    }
                }

                // v3.16.21 SECURITY: Fallback admin/admin removido (era backdoor)
                // Acesso só via Firestore (SHA-256) ou sistema legado acima

                if (user) {
                    currentUser = user;
                    Utils.saveRaw('logged_user', JSON.stringify(user));

                    // Etapa 3: sincroniza AppState com usuário logado
                    if (typeof AppState !== 'undefined') AppState.set('currentUser', user);

                    localStorage.setItem('app_tenant_id', tenantId);
                    localStorage.setItem('platform_user_logged', JSON.stringify({
                        name: user.name, login: user.login, role: user.role, tenant: tenantId
                    }));

                    // v3.21.25 Modelo A: Cria sessão unificada ParreiraAuth para acesso seamless ao Hub e módulos
                    const _unifiedSessao = {
                        login:       user.login,
                        nome:        user.name,
                        role:        user.role,
                        pin:         user.pin || '',
                        tenantId:    tenantId,
                        tenantNome:  tenantId,
                        modulos:     user.modulos || ['dispatch'],
                        moduloAtivo: 'dispatch',
                        ts:          Date.now()
                    };
                    sessionStorage.setItem('parreira_session', JSON.stringify(_unifiedSessao));
                    try { localStorage.setItem('parreira_session_ls', JSON.stringify(_unifiedSessao)); } catch(_) {}

                    try { localStorage.setItem('_last_dispatch_tenant', tenantId); } catch(_) {}
                    if (loginOverlay) loginOverlay.style.display = 'none';
                    window._updateTopBarUser(user);
                    showToast(`Bem-vindo, ${user.name}! [${tenantId}]`);

                    // v3.11.72 FIX: Re-ler variáveis de closure do localStorage após loadAll().
                    // renderCarrierConfigs() e outras funções usam as variáveis locais
                    // (carrierList, carrierConfigs, carrierInfo, rules) — não re-lêem do storage.
                    // Sem este bloco, mesmo com loadAll() salvando no localStorage, a UI
                    // continuava mostrando os valores stale lidos na inicialização do app.
                    carrierList = Utils.getStorage('carrier_list') || [];
                    carrierConfigs = Utils.getStorage('carrier_configs') || {};
                    if (!carrierConfigs || typeof carrierConfigs !== 'object' || Array.isArray(carrierConfigs)) carrierConfigs = {};
                    carrierInfo = Utils.getStorage('carrier_info_v2') || {};
                    if (Array.isArray(carrierInfo)) carrierInfo = {};
                    rules = Utils.getStorage('freight_tables') || [];
                    const _loadedClients = Utils.getStorage('clients');
                    if (Array.isArray(_loadedClients) && _loadedClients.length > 0) clients = _loadedClients;
                    console.log(`🔄 [Login] Variáveis recarregadas: ${carrierList.length} transportadoras, ${rules.length} tabelas, ${clients.length} clientes.`);

                    // v3.24.4 AUTO-REBUILD: MERGE transportadoras principais E de redespacho (tabelas + despachos)
                    // Garante que parceiros como EMBARCACAO BOM JESUS apareçam em Cadastro Transportadora
                    {
                        const carriersInTables = rules.length > 0
                            ? [...new Set(rules.map(r => r.transportadora))].filter(c => c)
                            : [];
                        const redespInTables = rules.length > 0
                            ? [...new Set(rules.map(r => r.redespacho))].filter(c => c && c !== '-' && String(c).trim() !== '')
                            : [];
                        const dispatches = Utils.getStorage('dispatches') || [];
                        const redespInDispatches = dispatches
                            .map(d => d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : null))
                            .filter(c => c && String(c).trim() !== '');

                        const defaultKnownRedesp = ['EMBARCACAO BOM JESUS', 'EMBARCACAO RITA HELENA'];
                        const allRedesp = [...new Set([...redespInTables, ...redespInDispatches, ...defaultKnownRedesp])].map(c => String(c).toUpperCase().trim());
                        let infoUpdated = false;
                        allRedesp.forEach(rc => {
                            if (!carrierInfo[rc]) {
                                carrierInfo[rc] = {
                                    cnpj: '-',
                                    ie: '-',
                                    address: '-',
                                    city: '-',
                                    reliability: 3,
                                    isRedespacho: true,
                                    createdAt: new Date().toISOString()
                                };
                                infoUpdated = true;
                            } else if (carrierInfo[rc].isRedespacho !== true) {
                                carrierInfo[rc].isRedespacho = true;
                                infoUpdated = true;
                            }
                        });

                        const carriersInInfo = Object.keys(carrierInfo || {}).filter(c => c);
                        const allKnownCarriers = [...new Set([...carriersInTables, ...allRedesp, ...carriersInInfo])].sort();
                        const missingCarriers = allKnownCarriers.filter(c => !carrierList.includes(c));
                        if (missingCarriers.length > 0 || infoUpdated) {
                            console.warn(`🔧 [Auto-Rebuild v3.24.4] MERGE: adicionando ${missingCarriers.length} carriers ausentes (incluindo redespacho):`, missingCarriers);
                            carrierList = [...new Set([...carrierList, ...allKnownCarriers])].sort();
                            localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));
                            localStorage.setItem(Utils._storageKey('carrier_info_v2'), JSON.stringify(carrierInfo));
                            if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                                Utils.Cloud.save('carrier_list', carrierList);
                                Utils.Cloud.save('carrier_info_v2', carrierInfo);
                            }
                            showToast(`🔧 Lista de transportadoras atualizada (${carrierList.length} transportadoras).`);
                            console.log(`✅ [Auto-Rebuild] carrier_list após merge: ${carrierList.join(', ')}`);
                        }
                    }

                    // Apply role-based UI restrictions
                    if (window.applyRoleRestrictions) window.applyRoleRestrictions();

                    // Iniciar listeners de sync em tempo real
                    if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                        Utils.Cloud.listen();
                    }

                    // Etapa 3: sincroniza AppState completo após loadAll
                    if (typeof AppState !== 'undefined') {
                        AppState.syncFromStorage();
                        AppState.set('appReady', true);
                    }

                    // Force Dashboard Render after Login
                    if (window.showSection) window.showSection('dashboard');
                    else if (window.renderDashboard) window.renderDashboard();

                    // v3.11.84: Render imediato de transportadoras após loadAll
                    const _diag = {
                        carrierListLen: carrierList.length,
                        lsKey: Utils._storageKey('carrier_list'),
                        lsRaw: localStorage.getItem(Utils._storageKey('carrier_list'))
                    };
                    console.log('[Login] Diagnóstico pós-loadAll:', JSON.stringify(_diag));
                    if (carrierList.length === 0) {
                        console.warn('[Login] ⚠️ carrier_list VAZIA após loadAll. Verificar Firestore para tenant:', tenantId);
                        const _lsRaw = localStorage.getItem(`tenant_${tenantId}_carrier_list`);
                        console.warn('[Login] localStorage tenant_'+tenantId+'_carrier_list:', _lsRaw ? _lsRaw.substring(0,200) : 'NULL/VAZIO');
                    }
                    if (window.populateCarrierSelect) window.populateCarrierSelect();
                    if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                    if (window.renderRulesList) window.renderRulesList();
                    console.log('[Login] UI de transportadoras re-renderizada. Lista:', carrierList.length, 'itens.');

                    // v3.11.84: Segundo render delayed para capturar dados que chegam via onSnapshot
                    setTimeout(() => {
                        const _cl2 = Utils.getStorage('carrier_list') || [];
                        console.log('[Login+2s] Re-render transportadoras. Lista agora:', _cl2.length, 'itens.');
                        if (_cl2.length > carrierList.length || carrierList.length === 0) {
                            carrierList = _cl2;
                            if (window.populateCarrierSelect) window.populateCarrierSelect();
                            if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                            if (window.renderRulesList) window.renderRulesList();
                        }
                    }, 2000);

                    // v3.11.84: Diagnóstico final — alerta visual se após 10s ainda não há transportadoras
                    setTimeout(() => {
                        const _cl10 = Utils.getStorage('carrier_list') || [];
                        console.log('[Login+10s] Diagnóstico final. Lista agora:', _cl10.length, 'itens.');
                        if (_cl10.length > 0) {
                            if (_cl10.length > carrierList.length || carrierList.length === 0) {
                                carrierList = _cl10;
                                if (window.populateCarrierSelect) window.populateCarrierSelect();
                                if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                                if (window.renderRulesList) window.renderRulesList();
                            }
                        } else {
                            console.error('[Login+10s] ❌ ZERO transportadoras. Possível problema no Firestore para tenant:', tenantId);
                            showToast('⚠️ Transportadoras não carregadas. Abra F12 e execute diagCarriers() para diagnóstico.', 8000);
                        }
                    }, 10000);

                    // v3.11.84: Função global para recarregar transportadoras manualmente
                    window.reloadCarriers = async () => {
                        showToast('🔄 Recarregando transportadoras da nuvem...');
                        if (window.db && Utils.Cloud && Utils.Cloud.hasTenant()) {
                            try {
                                const tid = Utils.Cloud.tenantId;
                                const doc = await window.db.collection('tenants').doc(tid)
                                    .collection('legacy_store').doc('carrier_list').get();
                                if (doc.exists) {
                                    const d = doc.data();
                                    console.log('[reloadCarriers] Firestore carrier_list campos:', Object.keys(d));
                                    if (d.content && d.content.length >= 2) {
                                        const parsed = JSON.parse(d.content);
                                        carrierList = Array.isArray(parsed) ? parsed : [];
                                        localStorage.setItem(Utils._storageKey('carrier_list'), d.content);
                                        console.log('[reloadCarriers] ✅ carrier_list carregada do Firestore:', carrierList.length, 'itens.');
                                    } else {
                                        console.warn('[reloadCarriers] ⚠️ Doc existe mas sem campo content. Campos:', Object.keys(d));
                                    }
                                } else {
                                    console.warn('[reloadCarriers] ❌ Doc carrier_list NÃO existe no Firestore para tenant:', Utils.Cloud.tenantId);
                                }
                            } catch(e) {
                                console.error('[reloadCarriers] Erro Firestore:', e);
                                await Utils.Cloud.loadAll();
                                carrierList = Utils.getStorage('carrier_list') || [];
                            }
                        } else {
                            await Utils.Cloud.loadAll();
                            carrierList = Utils.getStorage('carrier_list') || [];
                        }
                        if (window.populateCarrierSelect) window.populateCarrierSelect();
                        if (window.renderCarrierConfigs) window.renderCarrierConfigs();
                        if (window.renderRulesList) window.renderRulesList();
                        showToast(`✅ Transportadoras: ${carrierList.length} encontradas.`);
                        console.log('[reloadCarriers] Concluído:', carrierList.length, 'transportadoras.');
                    };

                    // v3.11.84: Diagnóstico completo acessível via console (F12) → diagCarriers()
                    window.diagCarriers = async () => {
                        const tid = (Utils.Cloud && Utils.Cloud.tenantId) || localStorage.getItem('app_tenant_id') || '?';
                        const lsKey = `tenant_${tid}_carrier_list`;
                        const lsVal = localStorage.getItem(lsKey);
                        console.group('🔍 DIAGNÓSTICO TRANSPORTADORAS');
                        console.log('Tenant ID:', tid);
                        console.log('Utils.Cloud.tenantId:', Utils.Cloud && Utils.Cloud.tenantId);
                        console.log('localStorage key:', lsKey);
                        console.log('localStorage value:', lsVal ? lsVal.substring(0, 200) : 'NULL/VAZIO');
                        console.log('carrierList em memória:', carrierList.length, 'itens', carrierList);
                        console.log('Utils.getStorage(carrier_list):', Utils.getStorage('carrier_list'));
                        if (window.db) {
                            try {
                                const doc = await window.db.collection('tenants').doc(tid)
                                    .collection('legacy_store').doc('carrier_list').get();
                                if (doc.exists) {
                                    const d = doc.data();
                                    console.log('✅ Firestore doc EXISTS. Campos:', Object.keys(d));
                                    console.log('Firestore content (200 chars):', d.content ? d.content.substring(0, 200) : 'AUSENTE');
                                    if (d.content) {
                                        try {
                                            const arr = JSON.parse(d.content);
                                            console.log('✅ Parse OK. Array com', arr.length, 'itens:', arr);
                                        } catch(pe) { console.error('❌ Parse falhou:', pe); }
                                    }
                                } else {
                                    console.error('❌ Firestore doc NÃO EXISTE para tenant:', tid);
                                    const col = await window.db.collection('tenants').doc(tid)
                                        .collection('legacy_store').get();
                                    console.log('Docs em legacy_store:', col.docs.map(d => d.id));
                                }
                            } catch(e) { console.error('Erro ao buscar Firestore:', e); }
                        } else {
                            console.warn('Firebase não conectado.');
                        }
                        console.groupEnd();
                        return { tid, lsVal, carrierCount: carrierList.length };
                    };
                    console.log('💡 [v3.11.84] Digite diagCarriers() no console (F12) para diagnóstico completo.');
                    console.log('💡 [v3.11.84] Digite reloadCarriers() no console (F12) para recarregar da nuvem.');

                    // Inicializa módulo de Ocorrências
                    if (window.OcorrenciasModule && window.db && tenantId) {
                        window.OcorrenciasModule.init(window.db, tenantId, user);
                    }

                } else {
                    alert('Credenciais inválidas ou usuário não cadastrado nesta empresa.');
                }
            } catch (loginErr) {
                console.error('[Login] Erro inesperado:', loginErr);
                alert('Erro ao fazer login. Tente novamente.');
            } finally {
                // SEMPRE restaura o botão — independente de sucesso ou falha
                if (btnLogin && loginOverlay && loginOverlay.style.display !== 'none') {
                    btnLogin.disabled = false;
                    btnLogin.innerHTML = 'ACESSAR SISTEMA';
                }
            }
            };

            btnLogin.addEventListener('click', window._doDispatchLogin);
        }

        // Marca app como pronto — libera o placeholder
        _appReady = true;

        // v3.11.75: Callback global para sincronizar variáveis de closure quando dados de
        // transportadora chegam do Firestore (via loadAll Fase 1 ou onSnapshot).
        // Isso garante que carrierList, carrierConfigs, rules e carrierInfo sempre reflitam
        // o que está no localStorage — independentemente de quando o Firestore responde.
        window._refreshCarrierVars = (source) => {
            const prevLen = Array.isArray(carrierList) ? carrierList.length : 0;
            carrierList = Utils.getStorage('carrier_list') || [];
            carrierConfigs = Utils.getStorage('carrier_configs') || {};
            if (!carrierConfigs || typeof carrierConfigs !== 'object' || Array.isArray(carrierConfigs)) carrierConfigs = {};
            carrierInfo = Utils.getStorage('carrier_info_v2') || {};
            if (Array.isArray(carrierInfo)) carrierInfo = {};
            rules = Utils.getStorage('freight_tables') || [];
            const _c = Utils.getStorage('clients');
            if (Array.isArray(_c) && _c.length > 0) clients = _c;
            console.log(`🔄 [_refreshCarrierVars:${source}] carrierList=${carrierList.length}, rules=${rules.length} (era ${prevLen})`);

            // Etapa 3: mantém AppState sincronizado quando Firestore atualiza
            if (typeof AppState !== 'undefined') {
                AppState.set('carrierList',    carrierList);
                AppState.set('carrierConfigs', carrierConfigs);
                AppState.set('carrierInfo',    carrierInfo);
                AppState.set('rules',          rules);
            }

            // Auto-rebuild: se carrier_list ainda vazia mas freight_tables tem dados, reconstrói (inclui redespacho)
            if (carrierList.length === 0 && rules.length > 0) {
                const mainCarriers = rules.map(r => r.transportadora);
                const redespCarriers = rules.map(r => r.redespacho).filter(c => c && c !== '-' && String(c).trim() !== '');
                const carriersInTables = [...new Set([...mainCarriers, ...redespCarriers])].filter(c => c).sort();
                if (carriersInTables.length > 0) {
                    console.warn(`🔧 [_refreshCarrierVars] Auto-rebuild: ${carriersInTables.length} transportadoras de freight_tables.`);
                    carrierList = carriersInTables;
                    localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));
                    if (Utils.Cloud && Utils.Cloud.hasTenant()) Utils.Cloud.save('carrier_list', carrierList);
                    if (typeof AppState !== 'undefined') AppState.set('carrierList', carrierList);
                }
            }
        };

        window._refreshClientVars = (arr) => {
            const latest = Array.isArray(arr) ? arr : Utils.getStorage('clients');
            if (Array.isArray(latest) && latest.length > 0) {
                clients = latest;
            }
        };

        // Elements

        const inputClient = document.getElementById('inputClient');
        const btnSearch = document.getElementById('btnSearchClient');
        const clientResult = document.getElementById('clientResult');

        // Central Normalization Utility
        const norm = (s) => String(s || '')
            .replace(/‚/g, 'Ç')
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toUpperCase()
            .trim();

        const inputValue = document.getElementById('inputValue');
        const inputWeight = document.getElementById('inputWeight');
        const resultsArea = document.getElementById('resultsArea');

        // Init calls moved to the end of the script


        // --- Actions ---

        let focusedClientIndex = -1;
        let currentSearchMatches = [];

        btnSearch.addEventListener('click', () => {
            const term = norm(inputClient.value);
            if (!term) return;

            // Sempre sincroniza com _memStore / localStorage antes da busca para pegar clientes recém-sincronizados da nuvem
            const latestClients = Utils.getStorage('clients');
            if (Array.isArray(latestClients) && latestClients.length > 0) {
                clients = latestClients;
            }

            currentSearchMatches = clients.filter(c => norm(c.codigo) === term || norm(c.nome).includes(term));
            focusedClientIndex = -1;

            clientResult.innerHTML = '';
            clientResult.style.display = 'none';
            selectedClient = null;

            if (currentSearchMatches.length === 0) {
                clientResult.innerHTML = `
                <div style="font-weight: 600; color: var(--accent-danger)">Cliente não encontrado</div>
                <div style="font-size: 0.85rem; color: var(--text-secondary);">Verifique o termo ou carregue o CSV atualizado.</div>
            `;
                clientResult.style.display = 'block';
                clientResult.style.borderLeft = '4px solid var(--accent-danger)';
            } else if (currentSearchMatches.length === 1) {
                selectClient(currentSearchMatches[0]);
                inputValue.focus(); // Go to next field
            } else {
                focusedClientIndex = 0; // Pre-focus first item
                renderClientMatches();
            }
        });

        function renderClientMatches() {
            let html = `<div style="margin-bottom: 0.5rem; font-size: 0.9rem; color: var(--text-primary)">Encontrados ${currentSearchMatches.length} clientes:</div>`;
            html += `<div id="clientSearchList" style="max-height: 200px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem;">`;

            currentSearchMatches.forEach((match, index) => {
                const isFocused = index === focusedClientIndex;
                html += `
            <div class="client-option ${isFocused ? 'focused' : ''}" 
                id="client-opt-${index}"
                style="
                padding: 0.5rem; 
                background: ${isFocused ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.05)'}; 
                border-radius: 4px; 
                cursor: pointer; 
                border: 1px solid ${isFocused ? 'var(--primary-color)' : 'transparent'};
                transition: all 0.2s"
                onclick="selectSearchResult('${match.codigo}')"
            >
                <div style="font-weight: 600; font-size: 0.9rem">${match.nome}</div>
                <div style="font-size: 0.8rem; color: var(--text-secondary)">${match.cidade} - ${match.bairro}</div>
            </div>`;
            });
            html += `</div>`;

            clientResult.innerHTML = html;
            clientResult.style.display = 'block';
            clientResult.style.borderLeft = '4px solid var(--primary-color)';

            if (focusedClientIndex >= 0) {
                const el = document.getElementById(`client-opt-${focusedClientIndex}`);
                if (el) el.scrollIntoView({ block: 'nearest' });
            }
        }

        inputClient.addEventListener('keydown', (e) => {
            // If results are visible and no client is selected yet
            if (currentSearchMatches.length > 1 && clientResult.style.display === 'block' && !selectedClient) {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusedClientIndex = Math.min(focusedClientIndex + 1, currentSearchMatches.length - 1);
                    renderClientMatches();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusedClientIndex = Math.max(focusedClientIndex - 1, 0);
                    renderClientMatches();
                } else if (e.key === 'Enter') {
                    if (focusedClientIndex >= 0) {
                        e.preventDefault();
                        selectClient(currentSearchMatches[focusedClientIndex]);
                        inputValue.focus(); // Focus next field
                    } else {
                        // Try to search if not already searching
                        btnSearch.click();
                    }
                } else if (e.key === 'Escape') {
                    clientResult.style.display = 'none';
                    currentSearchMatches = [];
                }
            } else if (e.key === 'Enter') {
                // Normal search trigger if no list is shown
                if (!selectedClient) {
                    e.preventDefault();
                    btnSearch.click();
                }
            }
        });

        window.selectSearchResult = (code) => {
            const latestClients = Utils.getStorage('clients');
            if (Array.isArray(latestClients) && latestClients.length > 0) clients = latestClients;
            const found = clients.find(c => String(c.codigo) === String(code));
            if (found) selectClient(found);
        };

        // Função auxiliar para verificar cobertura (dentro do escopo para acessar 'rules')
        const checkLogisticsCoverage = (clientCity, clientNeighborhood) => {
            const norm = (s) => String(s || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
            // Remove sufixo de estado entre parênteses: "(PA)", "(MA)" etc.
            const stripUF = (s) => norm(s).replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();
            const targetCity = stripUF(clientCity);
            const n1 = stripUF(clientNeighborhood);

            if (!targetCity) return false;

            // Usa a variável 'rules' do escopo global do init
            if (!rules || rules.length === 0) return false;

            return rules.some(r => {
                const ruleCity = norm(r.cidade);
                const ruleRedespCity = norm(r.cidadeRedespacho || '');

                if (ruleCity === targetCity) return true;

                if (ruleRedespCity) {
                    if (ruleRedespCity === targetCity) return true;
                    if (n1 && ruleRedespCity === n1) return true;
                }
                return false;
            });
        };

        // v3.25.12: Identificação instantânea (cache em memória) do último despacho do cliente sem travar a cotação
        window.lastDispatchForSelectedClient = null;
        window._lastDispatchLookupKey = '';

        window.findLastDispatchForClient = async function (client, fastOnly = false) {
            if (!client) return null;
            try {
                let history = Utils._fullDispatchesHistoryCache || window._dispatchesFullCache || Utils.Cloud?._dispatchesDbCache || null;
                if (!Array.isArray(history) || history.length === 0) {
                    if (fastOnly) {
                        history = Utils.getStorage('dispatches') || [];
                    } else {
                        history = (await Utils.Cloud.getFullDispatchesHistory()) || [];
                    }
                }
                if (!history.length) return null;

                const cNome = norm(client.nome || client.razaoSocial || client.nomeFantasia || '');
                const cCodigo = norm(client.codigo || '');

                const clientDispatches = history.filter(d => {
                    if (d.status === 'Cancelado') return false;
                    const dClient = norm(d.client || '');
                    const dCode = norm(d.clientCode || '');
                    if (cCodigo && dCode && cCodigo === dCode) return true;
                    if (cNome && dClient && (dClient === cNome || dClient.includes(cNome) || cNome.includes(dClient))) return true;
                    return false;
                });

                if (!clientDispatches.length) return null;

                // Ordena por data decrescente (mais recente primeiro)
                clientDispatches.sort((a, b) => {
                    const tA = (a.date ? new Date(a.date).getTime() : 0) || (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                    const tB = (b.date ? new Date(b.date).getTime() : 0) || (b.createdAt ? new Date(b.createdAt).getTime() : 0);
                    return tB - tA;
                });

                return clientDispatches[0];
            } catch (err) {
                console.warn('[findLastDispatchForClient] Erro ao consultar último despacho:', err);
                return null;
            }
        };

        window.toggleLastDispatchPopover = (el) => {
            const wasActive = el.classList.contains('active');
            document.querySelectorAll('.last-dispatch-badge-wrapper.active').forEach(b => b.classList.remove('active'));
            if (!wasActive) {
                el.classList.add('active');
            }
        };

        // Fecha popovers de último envio ao clicar fora
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.last-dispatch-badge-wrapper')) {
                document.querySelectorAll('.last-dispatch-badge-wrapper.active').forEach(b => b.classList.remove('active'));
            }
        });

        function selectClient(client) {
            selectedClient = client;
            focusedClientIndex = -1;
            currentSearchMatches = [];

            // v3.25.12: Consulta em segundo plano (não bloqueante) do último despacho, memorizando por cliente
            const _cKey = norm((client.codigo || '') + '|' + (client.nome || client.razaoSocial || ''));
            window.lastDispatchForSelectedClient = null;
            window._lastDispatchLookupKey = _cKey;
            if (window.findLastDispatchForClient) {
                window.findLastDispatchForClient(client).then(ld => {
                    if (window._lastDispatchLookupKey !== _cKey) return;
                    window.lastDispatchForSelectedClient = ld;
                    if (window.currentOptions && window.currentOptions.length > 0 && typeof window.renderResults === 'function') {
                        window.renderResults(window.currentOptions, window._lastBairroFallback);
                    }
                }).catch(err => {
                    console.warn('[selectClient] Falha ao consultar último despacho:', err);
                });
            }

            // Verificar cobertura logística
            const hasCoverage = checkLogisticsCoverage(client.cidade, client.bairro);

            let statusHtml = '';
            let borderStyle = '';

            if (hasCoverage) {
                statusHtml = `<div style="margin-top: 5px; font-size: 0.75rem; color: var(--accent-success);">✓ Cliente Selecionado</div>`;
                borderStyle = '4px solid var(--accent-success)';
            } else {
                statusHtml = `
                    <div style="margin-top: 8px; padding: 8px; background: rgba(239, 68, 68, 0.1); border-radius: 4px; color: var(--accent-danger);">
                        <div style="display:flex; gap:6px; align-items:center; font-weight:700; margin-bottom:4px;">
                            <span class="material-icons-round" style="font-size: 1.1rem;">warning</span>
                            SEM COBERTURA LOGÍSTICA
                        </div>
                        <div style="font-size: 0.75rem; line-height: 1.3;">
                            Nenhuma transportadora atende <strong>${client.cidade}</strong> ou o bairro <strong>${client.bairro || ''}</strong> (Redespacho).
                            <br>Verifique o cadastro ou cadastre uma nova Rota/Tabela.
                        </div>
                    </div>
                `;
                borderStyle = '4px solid var(--accent-danger)';
                // Opcional: Toast Alert
                window.showToast(`⚠️ Atenção: Cliente sem cobertura de transporte cadastrada!`);
            }

            clientResult.innerHTML = `
            <div style="font-weight: 600;" id="resClientName">${client.nome || client.razaoSocial || client.nomeFantasia || 'Cliente'}</div>
            <div style="font-size: 0.85rem; color: var(--text-secondary);">
                <span id="resCity">${(!client.cidade || client.cidade === 'undefined' || client.cidade === 'null' || String(client.cidade).trim() === '') ? ((!client.city || client.city === 'undefined') ? '-' : client.city) : client.cidade}</span> - <span id="resNeighborhood">${(!client.bairro || client.bairro === 'undefined' || client.bairro === 'null' || String(client.bairro).trim() === '') ? '-' : client.bairro}</span>
            </div>
            ${statusHtml}
        `;
            clientResult.style.display = 'block';
            clientResult.style.borderLeft = borderStyle;


            // Focar no Vendedor após selecionar o cliente (v3.7.1)
            setTimeout(() => {
                const sellerEl = document.getElementById('inputSeller');
                if (sellerEl) sellerEl.focus();
            }, 100);
        }

        window.resetQuote = () => {
            // Clear all inputs
            document.getElementById('inputInvoiceNumber').value = '';
            document.getElementById('inputIsComplement').value = 'nao';
            document.getElementById('inputMainNF').value = '';
            document.getElementById('divMainNF').style.display = 'none';
            document.getElementById('inputClient').value = '';
            document.getElementById('inputSeller').value = '';
            document.getElementById('inputValue').value = '';
            document.getElementById('inputWeight').value = '';
            if (document.getElementById('inputVolume')) {
                document.getElementById('inputVolume').value = '';
            }

            // Reset results area
            document.getElementById('resultsArea').innerHTML = `
            <div style="text-align: center; color: var(--text-secondary); margin-top: 4rem;">
                <span class="material-icons-round" style="font-size: 3rem; opacity: 0.3;">calculate</span>
                <p>Aguardando dados para calcular o frete...</p>
            </div>
        `;

            // Reset state
            selectedClient = null;
            window.lastDispatchForSelectedClient = null;
            window.currentOptions = [];
            clientResult.style.display = 'none';

            // Reset date field to today and hide retroative warning
            const _dateEl = document.getElementById('inputDate');
            const _retWarn = document.getElementById('retroDateWarning');
            if (_dateEl) {
                const _today = new Date();
                _dateEl.value = `${_today.getFullYear()}-${String(_today.getMonth()+1).padStart(2,'0')}-${String(_today.getDate()).padStart(2,'0')}`;
            }
            if (_retWarn) _retWarn.style.display = 'none';

            // Reset lock state if fields were locked from ERP
            if (window.ErpNFQueue && typeof window.ErpNFQueue.unlockAll === 'function') {
                window.ErpNFQueue.unlockAll();
            }

            // Focus first field
            document.getElementById('inputInvoiceNumber').focus();
        };

        // === DATA DO LANÇAMENTO (v3.11.29) ===
        // Retorna 'YYYY-MM-DD' no fuso horário local
        function getTodayLocalStr() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        }

        // Inicializa o campo de data com a data de hoje
        function initDateField() {
            const el = document.getElementById('inputDate');
            if (el && !el.value) el.value = getTodayLocalStr();
        }
        initDateField(); // garante data de hoje no carregamento

        // Exibe / esconde o aviso retroativo ao mudar a data
        window.checkRetroativeDate = function(input) {
            const warn = document.getElementById('retroDateWarning');
            if (!warn) return;
            const today = getTodayLocalStr();
            if (input.value && input.value < today) {
                warn.style.display = 'flex';
            } else {
                warn.style.display = 'none';
            }
        };

        const inputVolume = document.getElementById('inputVolume');

        const triggerCalc = () => {
            const sellerEl = document.getElementById('inputSeller');
            if (selectedClient && inputValue.value && inputWeight.value && inputVolume && inputVolume.value && sellerEl && sellerEl.value) {
                calculateAndSave(true);
            }
        };

        inputValue.addEventListener('input', triggerCalc);
        inputWeight.addEventListener('input', triggerCalc);
        if (inputVolume) inputVolume.addEventListener('input', triggerCalc);
        document.getElementById('inputSeller').addEventListener('change', triggerCalc);

        // Recalcular automaticamente ao mudar cidade manual, tipo complemento ou NF principal
        const _qCityEl = document.getElementById('inputCity');
        if (_qCityEl) _qCityEl.addEventListener('input', triggerCalc);
        const _qComplementEl = document.getElementById('inputIsComplement');
        if (_qComplementEl) _qComplementEl.addEventListener('change', triggerCalc);
        const _qMainNFEl = document.getElementById('inputMainNF');
        if (_qMainNFEl) _qMainNFEl.addEventListener('input', triggerCalc);

        // Expor triggerCalc globalmente para uso no botão Recalcular
        window._triggerQuoteCalc = () => calculateAndSave(false);


        const navItems = document.querySelectorAll('.nav-item');
        const sections = document.querySelectorAll('.view-section');

        window.getDispatchDelayInfo = function(d) {
            if (d.status !== 'Pendente Despacho') return { isLate: false };

            const now = new Date();
            const todayDOW = now.getDay(); // 0=Dom, 1=Seg, ..., 6=Sab
            let horariosStr = '';

            // v3.17.7: Schedule por dia da semana
            if (d.diasHorarios && Array.isArray(d.diasHorarios) && d.diasHorarios.length > 0) {
                const todayEntry = d.diasHorarios.find(e => e.dia === todayDOW);
                if (!todayEntry || !Array.isArray(todayEntry.times) || todayEntry.times.length === 0) {
                    return { isLate: false }; // Transportadora não opera hoje
                }
                horariosStr = todayEntry.times.join(' | ');
            } else if (d.horarios && d.horarios !== '-') {
                horariosStr = d.horarios; // Legado: aplica todos os dias
            } else {
                return { isLate: false };
            }

            const launchDate = new Date(d.date);
            const launchDayStart = new Date(launchDate); launchDayStart.setHours(0, 0, 0, 0);
            const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);

            // 1. Data passada
            if (launchDayStart < todayStart) {
                return { isLate: true, reason: 'Atrasado (Data Passada)' };
            }

            // 2. Mesma data: verifica horários
            if (launchDayStart.getTime() === todayStart.getTime()) {
                const matches = Array.from(horariosStr.matchAll(/(\d{2}):(\d{2})/g));
                if (matches.length > 0) {
                    const times = matches.map(m => {
                        const dl = new Date(now);
                        dl.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
                        return { dl, label: m[0] };
                    }).sort((a, b) => a.dl - b.dl);

                    const eligibleDeadline = times.find(t => launchDate <= t.dl);
                    if (eligibleDeadline && now > eligibleDeadline.dl) {
                        return { isLate: true, reason: `Atrasado (Limite: ${eligibleDeadline.label})` };
                    }
                }
            }
            return { isLate: false };
        };

        // ── SCHEDULE BUILDER ─────────────────────────────────────────────────────
        // Gerencia o estado do widget de dias e horários de coleta
        window._scheduleData = {}; // { 1: ["10:00","14:00"], 3: ["10:00"] }

        window.toggleScheduleDay = (day) => {
            if (window._scheduleData[day]) {
                delete window._scheduleData[day];
            } else {
                window._scheduleData[day] = [''];
            }
            const btn = document.querySelector(`.day-chip-btn[data-day="${day}"]`);
            if (btn) btn.classList.toggle('active', !!window._scheduleData[day]);
            window._renderScheduleRows();
        };

        window.addScheduleTime = (day) => {
            if (!window._scheduleData[day]) return;
            window._scheduleData[day].push('');
            window._renderScheduleRows();
        };

        window.removeScheduleTime = (day, idx) => {
            if (!window._scheduleData[day]) return;
            window._scheduleData[day].splice(idx, 1);
            if (window._scheduleData[day].length === 0) {
                delete window._scheduleData[day];
                const btn = document.querySelector(`.day-chip-btn[data-day="${day}"]`);
                if (btn) btn.classList.remove('active');
            }
            window._renderScheduleRows();
        };

        window.updateScheduleTime = (day, idx, value) => {
            if (window._scheduleData[day]) window._scheduleData[day][idx] = value;
        };

        window._renderScheduleRows = () => {
            const container = document.getElementById('scheduleDayRows');
            const hint = document.getElementById('scheduleBuilderHint');
            if (!container) return;
            const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
            const activeDays = [1, 2, 3, 4, 5, 6].filter(d => window._scheduleData[d]);
            container.innerHTML = activeDays.length === 0 ? '' : activeDays.map(day => {
                const times = window._scheduleData[day] || [''];
                return `<div style="display:flex;align-items:flex-start;gap:8px;padding:8px;background:rgba(var(--primary-rgb),0.06);border-radius:8px;border-left:3px solid var(--primary-color);">
                    <span style="font-weight:700;color:var(--primary-color);min-width:32px;padding-top:6px;font-size:0.85rem;">${dayNames[day]}</span>
                    <div style="display:flex;flex-direction:column;gap:6px;flex:1;">
                        ${times.map((t, idx) => `<div style="display:flex;gap:6px;align-items:center;">
                            <input type="time" value="${t}" onchange="window.updateScheduleTime(${day},${idx},this.value)"
                                style="flex:1;padding:5px 8px;background:var(--input-bg,var(--card-bg));border:1px solid var(--border-color);border-radius:6px;color:var(--text-primary);font-size:0.88rem;font-family:inherit;">
                            <button type="button" onclick="window.removeScheduleTime(${day},${idx})"
                                style="background:none;border:none;cursor:pointer;color:#ef4444;padding:2px;line-height:1;" title="Remover">
                                <span class="material-icons-round" style="font-size:1.1rem;">remove_circle_outline</span>
                            </button>
                        </div>`).join('')}
                    </div>
                    <button type="button" onclick="window.addScheduleTime(${day})"
                        style="background:none;border:none;cursor:pointer;color:var(--primary-color);padding:2px;line-height:1;" title="Add horário">
                        <span class="material-icons-round" style="font-size:1.2rem;">add_circle_outline</span>
                    </button>
                </div>`;
            }).join('');
            if (hint) hint.style.display = activeDays.length === 0 ? 'block' : 'none';
        };

        // Retorna array no formato diasHorarios para salvar na regra
        window._getScheduleAsArray = () => Object.entries(window._scheduleData)
            .map(([d, ts]) => ({ dia: parseInt(d), times: ts.filter(t => t && t.trim()) }))
            .filter(e => e.times.length > 0);

        // Carrega diasHorarios salvo no builder (ex: ao editar regra)
        window._loadScheduleFromData = (diasHorarios) => {
            window._scheduleData = {};
            if (Array.isArray(diasHorarios) && diasHorarios.length > 0) {
                diasHorarios.forEach(e => {
                    if (e.dia !== undefined && Array.isArray(e.times) && e.times.length > 0) {
                        window._scheduleData[e.dia] = [...e.times];
                    }
                });
            }
            [1, 2, 3, 4, 5, 6].forEach(day => {
                const btn = document.querySelector(`.day-chip-btn[data-day="${day}"]`);
                if (btn) btn.classList.toggle('active', !!window._scheduleData[day]);
            });
            window._renderScheduleRows();
        };

        async function checkLateDispatchesAndAlert() {
            const history = await Utils.Cloud.getFullDispatchesHistory();
            const pendingItems = (history || []).filter(d => d.status === 'Pendente Despacho');
            if (!pendingItems.length) return;
            const lateItems = pendingItems.filter(d => window.getDispatchDelayInfo(d).isLate);
            if (!lateItems.length) return;

            // Fingerprint: IDs/NFFs das NFs em atraso (ordernadas) + data do dia
            const today = new Date().toISOString().slice(0, 10);
            const fingerprint = today + ':' + lateItems
                .map(d => d.id || d.notaFiscal || d.nf || '')
                .sort()
                .join(',');

            // Chave por tenant para não misturar alertas de empresas diferentes
            const tenantKey = (ParreiraAuth && ParreiraAuth.getTenantId && ParreiraAuth.getTenantId()) || 'default';
            const storageKey = `dispatch_late_seen_${tenantKey}`;

            // Se o usuário já viu e dispensou para ESTAS mesmas NFs hoje → não mostra
            if (localStorage.getItem(storageKey) === fingerprint) return;

            const existingModal = document.getElementById('dispatchAlertModal');
            if (!existingModal) {
                const modal = document.createElement('div');
                modal.id = 'dispatchAlertModal';
                modal.className = 'login-overlay';
                modal.style.zIndex = '9999';
                modal.innerHTML = `
                <div class="login-card" style="text-align: center; max-width: 400px; animation: fadeIn 0.3s ease; border: 1px solid var(--accent-danger);">
                    <span class="material-icons-round" style="font-size: 3rem; color: var(--accent-danger); margin-bottom: 1rem;">priority_high</span>
                    <h3 style="margin: 0 0 1rem 0; color: var(--accent-danger);">Atenção: Atrasos Detectados</h3>
                    <p style="color: var(--text-secondary); margin-bottom: 1.5rem; line-height: 1.5;">
                        Existem notas fiscais na lista de montagem que <strong>excederam o horário limite</strong> de saída.<br><br>
                        Verifique os itens com ícone <span class="material-icons-round" style="font-size:1.2rem; vertical-align:middle; color:var(--accent-danger);">alarm_off</span> na coluna de Status.
                    </p>
                    <button class="btn btn-primary" id="dispatchAlertOkBtn" style="width: 100%; justify-content: center; background: var(--accent-danger); border-color: var(--accent-danger);">
                        Entendido
                    </button>
                </div>
            `;
                document.body.appendChild(modal);
            } else {
                existingModal.style.display = 'flex';
            }

            // Bind do botão Entendido — armazena fingerprint para não mostrar de novo para as mesmas NFs
            const okBtn = document.getElementById('dispatchAlertOkBtn');
            if (okBtn) {
                okBtn.onclick = () => {
                    localStorage.setItem(storageKey, fingerprint);
                    document.getElementById('dispatchAlertModal').style.display = 'none';
                };
            }
        }

        function showSection(id) {

            navItems.forEach(nav => {
                if (nav.getAttribute('href') === `#${id}`) nav.classList.add('active');
                else nav.classList.remove('active');
            });

            // Update breadcrumb label
            const breadLabel = document.querySelector('.breadcrumb .current');
            if (breadLabel) {
                const labels = {
                    'dashboard': 'Painel',
                    'quote': 'Cotação Rápida',
                    'dispatch': 'Montagem de Carga',
                    'invoice': 'Conferência Fatura',
                    'carrier-switch': 'Análise de Troca de Transportadora',
                    'rules': 'Tabelas de Frete',
                    'reports': 'Relatórios & KPIs',
                    'configs': 'Config. Transportadoras',
                    'system': 'Cadastros',
                    'app-settings': 'Configurações'
                };
                breadLabel.innerText = labels[id] || id;
            }


            sections.forEach(sec => {
                sec.style.display = sec.id === `view-${id}` ? 'block' : 'none';
            });

            if (id === 'dashboard') {
                renderDashboard();
            }
            if (id === 'quote' && window.ErpNFQueue && typeof window.ErpNFQueue.init === 'function') {
                window.ErpNFQueue.init();
            }
            if (id === 'dispatch' && window.renderAppHistory) {
                window.renderAppHistory();
                checkLateDispatchesAndAlert(); // Alert logic linked to this tab
                // Atualizar seletor de motoristas dinamicamente
                if (window.populateDriverSelector) window.populateDriverSelector();
            }
            if (id === 'baixa') {
                if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();
            }
            if (id === 'rules') {
                if (typeof populateCarrierSelect === 'function') populateCarrierSelect();
                renderRulesList();
            }
            if (id === 'configs') {
                if (typeof populateCarrierSelect === 'function') populateCarrierSelect();
                renderCarrierConfigs();
            }
            if (id === 'system') {
                // Renderizar atributos assíncronos pequenos delay para transição visível
                setTimeout(() => {
                    if (window.renderUserList) window.renderUserList();
                    if (window.renderClientsList) window.renderClientsList();
                    if (window.renderSellersList) window.renderSellersList();
                }, 50);
            }
            if (id === 'driver') {
                renderDriverView();
            }
            if (id === 'invoice' && window.initInvoiceSection) {
                window.initInvoiceSection();
            }
            if (id === 'carrier-switch' && window.CarrierSwitchModule) {
                window.CarrierSwitchModule.init();
            }
            if (id === 'occurrences') {
                if (window.OcorrenciasModule) window.OcorrenciasModule.renderView();
            }
        }

        window.showSection = showSection;

        // Preenche o seletor de motoristas no Modal de Despacho
        window.populateDriverSelector = function () {
            const select = document.getElementById('deliveryTypeSelector');
            if (!select) return;

            // Opção padrão (Direto/Próprio)
            // Salva o valor atual caso esteja re-renderizando para não perder seleção
            const currentVal = select.value;

            let optionsHtml = '<option value="direto">📦 Direto (Próprio)</option>';

            const users = Utils.getStorage('app_users') || [];

            // Filtra Motoboys
            users.filter(u => u.role === 'motoboy').forEach(u => {
                optionsHtml += `<option value="moto_${u.login}">🏍️ ${u.name}</option>`;
            });

            // Filtra Motoristas
            users.filter(u => u.role === 'motorista').forEach(u => {
                optionsHtml += `<option value="carro_${u.login}">🚗 ${u.name}</option>`;
            });

            select.innerHTML = optionsHtml;

            // Tenta restaurar
            if (currentVal && (currentVal.startsWith('moto_') || currentVal.startsWith('carro_'))) {
                select.value = currentVal;
            }
        };

        // Driver view rendering (for motoboy / motorista)
        // NOVA LÓGICA: Agrupar por motorista em vez de filtrar
        function renderDriverView() {

            const container = document.getElementById('driverDeliveriesList');
            const history = Utils.getStorage('dispatches');

            // Buscar todas as entregas com deliveryStatus === 'em_entrega'
            const allDeliveries = history.filter(d => d.deliveryStatus === 'em_entrega');

            console.log('📋 [DriverView] Total entregas em_entrega:', allDeliveries.length);

            // --- ESTILOS MOBILE ESPECÍFICOS ---
            const styleId = 'driver-mobile-style';
            if (!document.getElementById(styleId)) {
                const style = document.createElement('style');
                style.id = styleId;
                style.innerHTML = `
                    .driver-mode-container {
                        width: 100% !important;
                        max-width: 100% !important;
                        padding: 0 10px !important;
                        box-sizing: border-box !important;
                    }
                    .driver-section {
                        margin-bottom: 30px;
                        border: 2px solid #e5e7eb;
                        border-radius: 16px;
                        overflow: hidden;
                    }
                    .driver-section-header {
                        background: linear-gradient(135deg, #3b82f6, #1d4ed8);
                        color: white;
                        padding: 15px 20px;
                        font-size: 1.3rem;
                        font-weight: 700;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .driver-section-header .count {
                        background: rgba(255,255,255,0.2);
                        padding: 5px 12px;
                        border-radius: 20px;
                        font-size: 1rem;
                    }
                    .driver-section-body {
                        padding: 15px;
                        background: #f9fafb;
                    }
                    .driver-card {
                        background: #fff;
                        border-radius: 12px;
                        box-shadow: 0 4px 15px rgba(0,0,0,0.08);
                        border: 1px solid #e0e0e0;
                        margin-bottom: 15px;
                        padding: 20px;
                        display: flex;
                        flex-direction: column;
                        gap: 12px;
                    }
                    .driver-client-name {
                        font-size: 1.5rem !important;
                        line-height: 1.2;
                        font-weight: 800;
                        color: #1f2937;
                    }
                    .driver-nf {
                        font-size: 1.3rem !important;
                        color: #2563eb;
                        font-weight: 700;
                        margin-top: 3px;
                    }
                    .driver-address {
                        font-size: 1.1rem !important;
                        color: #4b5563;
                        border-top: 2px solid #f3f4f6;
                        padding-top: 12px;
                        margin-top: 8px;
                    }
                    .driver-btn {
                        width: 100%;
                        padding: 16px !important;
                        font-size: 1.2rem !important;
                        font-weight: 700 !important;
                        border-radius: 12px !important;
                        background: #10b981 !important;
                        color: white !important;
                        border: none !important;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        gap: 10px;
                        text-transform: uppercase;
                        box-shadow: 0 4px 6px rgba(16, 185, 129, 0.3);
                    }
                    .driver-btn:active {
                        transform: scale(0.98);
                    }
                    #view-moto, #view-carro {
                        padding: 10px !important;
                    }
                `;
                document.head.appendChild(style);
            }

            if (allDeliveries.length === 0) {
                container.innerHTML = `<div style="text-align:center;color:var(--text-secondary);padding:3rem;font-size:1.2rem;">
                    <span class="material-icons-round" style="font-size:5rem;color:#e5e7eb;display:block;margin-bottom:1rem;">check_circle</span>
                    <strong style="font-size: 1.5rem; color: #374151;">Nenhuma entrega pendente!</strong>
                </div>`;
                return;
            }

            container.className = 'driver-mode-container';

            // --- AGRUPAR POR MOTORISTA ---
            const grouped = {};
            allDeliveries.forEach(d => {
                const driverKey = d.driverName || 'Não Atribuído';
                if (!grouped[driverKey]) grouped[driverKey] = [];
                grouped[driverKey].push(d);
            });

            let html = '';

            Object.keys(grouped).sort().forEach(driverName => {
                const items = grouped[driverName];
                const icon = items[0]?.deliveryType === 'carro' ? '🚗' : '🏍️';

                html += `
                <div class="driver-section">
                    <div class="driver-section-header">
                        <span>${icon} ${driverName}</span>
                        <span class="count">${items.length} entrega(s)</span>
                    </div>
                    <div class="driver-section-body">
                        ${items.map(d => {
                    const shortId = d.id.toString().slice(-4);
                    return `
                            <div class="driver-card">
                                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                                    <div style="flex: 1;">
                                        <div class="driver-client-name">${d.client}</div>
                                        <div class="driver-nf">NF: ${d.invoice}</div>
                                    </div>
                                    <div style="background: #eff6ff; color: #2563eb; padding: 5px 10px; border-radius: 6px; font-weight: bold; font-size: 1rem;">
                                        #${shortId}
                                    </div>
                                </div>

                                <div class="driver-address">
                                    <span class="material-icons-round" style="vertical-align: bottom; font-size: 1.3rem; color: #ef4444;">location_on</span>
                                    ${d.city}
                                    <div style="font-size: 1rem; color: #6b7280; margin-left: 26px;">
                                        ${d.neighborhood ? d.neighborhood : ''}
                                    </div>
                                </div>

                                <button class="driver-btn" onclick="window.confirmDelivery(${d.id})">
                                    <span class="material-icons-round" style="font-size: 1.6rem;">check_circle</span>    
                                    CONFIRMAR ENTREGA
                                </button>
                            </div>`;
                }).join('')}
                    </div>
                </div>`;
            });

            container.innerHTML = html;

            document.getElementById('driverNameDisplay').innerText = currentUser ? currentUser.name : 'Entregador';
        }

        // Confirm delivery with geolocation
        window.confirmDelivery = (id) => {
            const all = Utils.getStorage('dispatches');
            const idx = all.findIndex(d => d.id === id);

            if (idx === -1) {
                alert('Entrega não encontrada.');
                return;
            }

            if (!navigator.geolocation) {
                alert('Geolocalização não suportada neste dispositivo.');
                return;
            }

            navigator.geolocation.getCurrentPosition(pos => {
                const { latitude, longitude } = pos.coords;

                // Atualizar o item diretamente no array
                all[idx].deliveryStatus = 'entregue';
                all[idx].deliveryCompletedAt = new Date().toISOString();
                all[idx].deliveryLocation = { lat: latitude, lng: longitude };
                all[idx].deliveredBy = currentUser ? currentUser.login : 'desconhecido';

                // Salvar
                Utils.saveRaw('dispatches', JSON.stringify(all));

                showToast('✅ Entrega confirmada!');
                renderDriverView();
                if (window.renderAppHistory) window.renderAppHistory();

            }, err => {
                console.error('Erro geolocalização:', err);
                alert('Não foi possível obter localização. Permita o acesso à localização.');
            });
        };

        navItems.forEach(nav => {
            nav.addEventListener('click', (e) => {
                e.preventDefault();
                const id = nav.getAttribute('href').replace('#', '');
                showSection(id);
            });
        });


        window.showSection = showSection;

        document.getElementById('inputInvoiceNumber').addEventListener('keypress', async (e) => {
            if (e.key === 'Enter') {
                const val = e.target.value.trim();
                if (val && window.ErpNFQueue && !window.ErpNFQueue._lockedFields.has('inputInvoiceNumber')) {
                    const found = window.ErpNFQueue._sales.find(s => String(s.numeroNf) === String(val) || String(s.id) === String(val));
                    if (found) {
                        window.ErpNFQueue.selectSale(found.id);
                        return;
                    }
                }
                inputClient.focus();
            }
        });

        document.getElementById('inputSeller').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                document.getElementById('inputValue').focus();
            }
        });

        // Keyboard handling is now centralized in the 'keydown' listener above

        inputValue.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') inputWeight.focus();
        });

        inputWeight.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const volEl = document.getElementById('inputVolume');
                if (volEl) volEl.focus();
                else calculateAndSave();
            }
        });

        const volEl = document.getElementById('inputVolume');
        if (volEl) {
            volEl.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') calculateAndSave();
            });
        }
        const inputIsComplement = document.getElementById('inputIsComplement');
        const inputMainNF = document.getElementById('inputMainNF');
        const divMainNF = document.getElementById('divMainNF');

        if (inputIsComplement) {
            inputIsComplement.addEventListener('change', () => {
                divMainNF.style.display = inputIsComplement.value === 'sim' ? 'block' : 'none';
                if (inputIsComplement.value === 'nao') inputMainNF.value = '';
                calculateAndSave(true);
            });
        }

        if (inputMainNF) {
            inputMainNF.addEventListener('input', async () => {
                const mainNF = inputMainNF.value.trim();
                if (mainNF) {
                    // Busca no cache local primeiro, depois no Firestore
                    const localHistory = Utils.getStorage('dispatches') || [];
                    let allHistory = window._dispatchesFullCache || localHistory;
                    let originalDispatch = allHistory.find(d => d.invoice === mainNF);

                    // Se não achou e o cache não foi carregado, busca no Firestore
                    if (!originalDispatch && !window._dispatchesFullCache) {
                        try {
                            console.log('[Complemento] NF não encontrada localmente. Buscando no Firestore...');
                            const fullHistory = await Utils.Cloud.getFullDispatchesHistory();
                            window._dispatchesFullCache = fullHistory;
                            originalDispatch = fullHistory.find(d => d.invoice === mainNF);
                        } catch(e) {
                            console.error('[Complemento] Erro ao buscar NF no Firestore:', e);
                        }
                    }

                    if (originalDispatch) {
                        const foundClient = clients.find(c => c.nome === originalDispatch.client);
                        if (foundClient) {
                            selectClient(foundClient);
                        } else {
                            selectClient({
                                nome: originalDispatch.client,
                                cidade: originalDispatch.city,
                                bairro: originalDispatch.neighborhood || '-'
                            });
                        }
                    }
                }
                calculateAndSave(true);
            });
        }

        async function calculateAndSave(silent = false) {
            const sellerId = document.getElementById('inputSeller').value;
            if (!sellerId) {
                if (!silent) {
                    alert('Por favor, selecione o Vendedor Responsável.');
                } else {
                    document.getElementById('resultsArea').innerHTML = `
                        <div style="text-align: center; color: var(--accent-danger); margin-top: 4rem;">
                            <span class="material-icons-round" style="font-size: 3rem; opacity: 0.5;">support_agent</span>
                            <p style="font-weight: 600;">Selecione o Vendedor Responsável para calcular.</p>
                        </div>
                    `;
                }
                return;
            }
            const norm = Utils.normalizeString;
            if (!selectedClient) {
                if (!silent) alert('Por favor, selecione um cliente primeiro.');
                return;
            }

            // v3.25.12: Não bloqueia o cálculo esperando o Firestore; se o cliente ainda não foi consultado, dispara em background
            if (selectedClient && window.findLastDispatchForClient) {
                const _calcKey = norm((selectedClient.codigo || '') + '|' + (selectedClient.nome || selectedClient.razaoSocial || ''));
                if (window._lastDispatchLookupKey !== _calcKey) {
                    window._lastDispatchLookupKey = _calcKey;
                    window.findLastDispatchForClient(selectedClient).then(ld => {
                        if (window._lastDispatchLookupKey !== _calcKey) return;
                        window.lastDispatchForSelectedClient = ld;
                        if (window.currentOptions && window.currentOptions.length > 0 && typeof window.renderResults === 'function') {
                            window.renderResults(window.currentOptions, window._lastBairroFallback);
                        }
                    }).catch(() => {});
                }
            }

            const nfValue = parseFloat(inputValue.value) || 0;
            const weight = parseFloat(inputWeight.value) || 0;
            const volEl = document.getElementById('inputVolume');
            const volume = volEl ? (parseFloat(volEl.value) || 0) : 1;

            if (nfValue <= 0 || weight <= 0 || volume <= 0) {
                if (!silent) alert('Preencha Valor da NF, Peso e Volume (devem ser maiores que zero).');
                else {
                    document.getElementById('resultsArea').innerHTML = `
                        <div style="text-align: center; color: var(--text-secondary); margin-top: 4rem;">
                            <span class="material-icons-round" style="font-size: 3rem; opacity: 0.3;">local_shipping</span>
                            <p>Informe Valor, Peso e Volume maiores que zero para ver as opções.</p>
                        </div>
                    `;
                }
                return;
            }

            const isComplement = document.getElementById('inputIsComplement').value === 'sim';
            const mainNF = document.getElementById('inputMainNF').value.trim();

            let targetCarrier = null;
            if (isComplement) {
                if (!mainNF) {
                    resultsArea.innerHTML = `<div style="text-align: center; color: var(--text-secondary); margin-top: 4rem;">
                    <span class="material-icons-round" style="font-size: 3rem; opacity: 0.3;">link</span>
                    <p>Informe a NF Principal para filtrar a transportadora original.</p>
                </div>`;
                    return;
                }
                // Busca no cache completo (localStorage + Firestore) para encontrar NF principal
                const localHist = Utils.getStorage('dispatches') || [];
                const allHist = window._dispatchesFullCache || localHist;
                const originalDispatch = allHist.find(d => d.invoice === mainNF);

                if (originalDispatch) {
                    targetCarrier = norm(originalDispatch.carrier);

                    // Garante que o cliente do complemento é o mesmo da NF principal
                    const clienteNomeAtual = selectedClient ? (selectedClient.nome || selectedClient.razaoSocial || '') : '';
                    if (norm(clienteNomeAtual) !== norm(originalDispatch.client)) {
                        const foundCorrect = clients.find(c => norm(c.nome) === norm(originalDispatch.client));
                        if (foundCorrect) {
                            selectClient(foundCorrect);
                        } else {
                            selectClient({
                                nome: originalDispatch.client,
                                cidade: originalDispatch.city,
                                bairro: originalDispatch.neighborhood || '-'
                            });
                        }
                    }
                } else {
                    resultsArea.innerHTML = `<div style="text-align: center; color: var(--text-secondary); margin-top: 4rem;">
                    <span class="material-icons-round" style="font-size: 3rem; opacity: 0.3;">search_off</span>
                    <p>NF Principal "${mainNF}" não encontrada. Aguarde o carregamento do histórico ou acesse a aba Montagem de Carga primeiro.</p>
                </div>`;
                    return;
                }
            }

            const cityInput = document.getElementById('inputCity');
            // CORREÇÃO: cityInput é sempre um DOM element (truthy), checar o VALUE também
            const _rawCity = (cityInput && cityInput.value.trim())
                ? cityInput.value
                : (selectedClient ? (selectedClient.cidade || selectedClient.City || selectedClient.city) : '');
            // Remove sufixo de estado "(PA)", "(MA)" etc. que pode vir no campo cidade do cliente
            const city = norm(_rawCity).replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();

            // Bairro do cliente (campo bairro/neighborhood do cadastro)
            const _rawBairro = selectedClient
                ? (selectedClient.bairro || selectedClient.Bairro || selectedClient.neighborhood || selectedClient.Neighborhood || '')
                : '';
            const clientBairro = norm(_rawBairro).replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();

            // ── v3.11.35: nova ordem de busca ─────────────────────────────────────────
            // 1ª: BAIRRO — se bairro do cliente bater com r.cidade de alguma tabela,
            //     usa essas regras (inclui redespacho, pois é busca específica por bairro).
            // 2ª: CIDADE — apenas match direto r.cidade === city.
            //     NÃO usa r.cidadeRedespacho para evitar trazer tabelas de outras cidades
            //     que têm TUCUMA (ou qualquer cidade) apenas como destino de redespacho.
            // ─────────────────────────────────────────────────────────────────────────

            const normH = (s) => norm(s || '').replace(/\s*\([A-Z]{2}\)\s*$/, '').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
            const cityNormH   = normH(city);
            const bairroNormH = normH(clientBairro);
            const _isVal = (v) => v && String(v).trim() !== '' && String(v).trim() !== '-';

            let cityRules = [];
            let usedBairroFallback = false;

            // ── 1ª tentativa: BAIRRO ──────────────────────────────────────────────────
            if (clientBairro) {
                const bairroRules = rules.filter(r => {
                    if (normH(r.cidade) !== bairroNormH) return false;
                    const rcRedesp = _isVal(r.cidadeRedespacho) ? normH(r.cidadeRedespacho) : '';
                    if (rcRedesp && rcRedesp !== bairroNormH && rcRedesp !== cityNormH) return false;
                    return true;
                });
                if (bairroRules.length > 0) {
                    cityRules = bairroRules;
                    usedBairroFallback = true;
                }
            }

            // ── v3.11.39 / v3.25.14: lógica de busca em 3 etapas ─────────────────────
            // 1ª: BAIRRO          → r.cidade === bairroDoCliente (já feito acima)
            // 2ª: CIDADE direta   → r.cidade === city (excluindo regras de hub cuja cidadeRedespacho é outro destino)
            //     Prefere tabelas específicas do bairro ou SEM redespacho (tabela direta da cidade).
            //     Resolve TUCUMA e MARABA: não traz regras de hub de redespacho para outros municípios.
            // 3ª: cidadeRedespacho → r.cidadeRedespacho === city  [SEMPRE, aditivo]
            //     Adiciona transportadoras que servem esta cidade via redespacho de outro hub.
            //     Resolve DOM ELISEU: VIOPEX só tem r.cidade="MARABA" + r.cidadeRedespacho="DOM ELISEU".
            // ─────────────────────────────────────────────────────────────────────────

            // ── 2ª tentativa: CIDADE direta (só executa se bairro não achou nada) ────
            if (cityRules.length === 0) {
                const allCidadeRules = rules.filter(r => {
                    if (normH(r.cidade) !== cityNormH) return false;
                    // Se a regra tem cidadeRedespacho preenchida para OUTRO destino (hub -> outro município/bairro), não pertence a esta cidade
                    const rcRedesp = _isVal(r.cidadeRedespacho) ? normH(r.cidadeRedespacho) : '';
                    if (rcRedesp && rcRedesp !== cityNormH && (!bairroNormH || rcRedesp !== bairroNormH)) {
                        return false;
                    }
                    return true;
                });

                if (allCidadeRules.length > 0) {
                    // Prefere tabelas específicas do bairro ou SEM redespacho por transportadora individual; usa com redespacho se não houver direta para aquela transportadora específica
                    const rulesByCarrier = {};
                    allCidadeRules.forEach(r => {
                        const c = r.transportadora;
                        if (!rulesByCarrier[c]) rulesByCarrier[c] = [];
                        rulesByCarrier[c].push(r);
                    });

                    const filteredRules = [];
                    Object.keys(rulesByCarrier).forEach(c => {
                        const carrierRules = rulesByCarrier[c];
                        const bairroSpecific = bairroNormH
                            ? carrierRules.filter(r => _isVal(r.cidadeRedespacho) && normH(r.cidadeRedespacho) === bairroNormH)
                            : [];
                        const semRedespacho = carrierRules.filter(r => {
                            return !_isVal(r.redespacho) && !_isVal(r.cidadeRedespacho);
                        });
                        if (bairroSpecific.length > 0) {
                            filteredRules.push(...bairroSpecific);
                        } else if (semRedespacho.length > 0) {
                            filteredRules.push(...semRedespacho);
                        } else {
                            filteredRules.push(...carrierRules);
                        }
                    });
                    cityRules = filteredRules;
                }
            }

            // ── 3ª etapa: cidadeRedespacho [SEMPRE aditiva — merge] ───────────────────
            // Transportadoras que atendem esta cidade/bairro via redespacho de outro hub.
            // v3.16.9 FIX: também verifica r.cidadeRedespacho === bairro do cliente.
            //   Ex: cliente BRAGANÇA - VILA EMBORAIZINHO → encontra rota CASTANHAL→VILA EMBORAIZINHO.
            if (!usedBairroFallback) {
                const redespRules = rules.filter(r => {
                    const rCityNorm = _isVal(r.cidadeRedespacho) ? normH(r.cidadeRedespacho) : '';
                    if (rCityNorm === '') return false;
                    // Bate com a cidade OU com o bairro do cliente (v3.16.9)
                    return rCityNorm === cityNormH || (bairroNormH && rCityNorm === bairroNormH);
                });
                redespRules.forEach(r => {
                    if (!cityRules.includes(r)) cityRules.push(r);
                });
            }




            if (targetCarrier) {
                cityRules = cityRules.filter(r => norm(r.transportadora) === targetCarrier);
            }

            // v3.25.9: Desativar transportadoras inativas — não aparecem em cotações
            cityRules = cityRules.filter(r => {
                const c = r.transportadora;
                if (window.isCarrierActive && !window.isCarrierActive(c)) return false;
                if (r.redespacho && r.redespacho !== '-' && r.redespacho !== '') {
                    if (window.isCarrierActive && !window.isCarrierActive(r.redespacho)) return false;
                }
                return true;
            });

            if (cityRules.length === 0) {
                if (!silent) {
                    if (targetCarrier) alert(`A transportadora ${targetCarrier} não possui tabela para a cidade ${city}.`);
                    else alert(`Nenhuma tabela de frete encontrada para ${city}${clientBairro ? ' nem para o bairro ' + clientBairro : ''}.`);
                }
                resultsArea.innerHTML = `<div style="text-align: center; color: var(--text-secondary); margin-top: 4rem;">
                <span class="material-icons-round" style="font-size: 3rem; opacity: 0.3;">error_outline</span>
                <p>${targetCarrier ? `A transportadora ${targetCarrier} (da NF ${mainNF}) não possui tabela para esta cidade.` : `Nenhuma opção de frete para <strong>${city}</strong>${clientBairro ? ` nem para o bairro <strong>${clientBairro}</strong>` : ''}.`}</p>
            </div>`;
                return;
            }

            const _getCarrierCfg = (name) => {
                if (!name) return { taxaFixa: 0, gris: 0, icms: 0, valorVolume: 0 };
                if (carrierConfigs[name]) return carrierConfigs[name];
                const up = String(name).trim().toUpperCase();
                if (carrierConfigs[up]) return carrierConfigs[up];
                const nName = norm(name);
                const foundKey = Object.keys(carrierConfigs).find(k => norm(k) === nName);
                return foundKey ? carrierConfigs[foundKey] : { taxaFixa: 0, gris: 0, icms: 0, valorVolume: 0 };
            };
            const _parseVal = (v) => {
                if (typeof v === 'number') return isNaN(v) ? 0 : v;
                if (v == null || v === '') return 0;
                const n = parseFloat(String(v).replace(',', '.').trim());
                return isNaN(n) ? 0 : n;
            };

            const options = cityRules.map(rule => {
                const carrier = rule.transportadora;
                const config = _getCarrierCfg(carrier);
                const isComplement = document.getElementById('inputIsComplement').value === 'sim';
                const volume = parseInt(document.getElementById('inputVolume').value) || 1;

                // 1. Base Freight (City rules)
                let baseVal = nfValue * (_parseVal(rule.percentual) / 100);
                // Ignore minimum if it's a complement
                const rMinFrete = _parseVal(rule.minimo);
                if (!isComplement && baseVal < rMinFrete) baseVal = rMinFrete;

                // v3.18.0: TDA (fixo por entrega) + Taxa por Volume (multiplicada) — campos independentes
                // Compat legado: regras antigas usam pedagio + taxaFixaPorVolume
                const _taxaTDA    = (rule.taxaTDA    != null) ? _parseVal(rule.taxaTDA)
                                  : (rule.taxaFixaPorVolume ? 0 : _parseVal(rule.pedagio));
                const _taxaVolume = (rule.taxaVolume != null) ? _parseVal(rule.taxaVolume)
                                  : (rule.taxaFixaPorVolume ? _parseVal(rule.pedagio) : 0);
                let tollVal = _taxaTDA + (_taxaVolume * volume);

                // 2. Weight Excess
                let excessCost = 0;
                const rLimitePeso = _parseVal(rule.limitePeso);
                if (rLimitePeso > 0 && weight > rLimitePeso) {
                    const excessKg = weight - rLimitePeso;
                    excessCost = excessKg * _parseVal(rule.valorExcedente);
                }

                // 3. Volume Cost (all volumes)
                let volumeCost = 0;
                const cfgValorVol = _parseVal(config.valorVolume);
                if (volume >= 1 && cfgValorVol > 0) {
                    volumeCost = volume * cfgValorVol;
                }


                // 4. Adicionais (Global)
                const grisVal = nfValue * (_parseVal(config.gris) / 100);

                // 4.1 Redispatch Cost
                let redispatchCost = 0;
                if (_isVal(rule.redespacho)) {
                    let shouldCharge = true;
                    // Check if conditional redispatch applies
                    const rRedespCity = _isVal(rule.cidadeRedespacho) ? normH(rule.cidadeRedespacho) : '';

                    if (rRedespCity) {
                        // Conditional Charge: Only if client matches redispatch city/neighborhood
                        shouldCharge = false;
                        if (rRedespCity === cityNormH) shouldCharge = true;
                        else if (bairroNormH && rRedespCity === bairroNormH) shouldCharge = true;
                        else if (selectedClient) {
                            const n1 = normH(selectedClient.Neighborhood || selectedClient.neighborhood || '');
                            const n2 = normH(selectedClient.Bairro || selectedClient.bairro || '');
                            if (n1 && rRedespCity === n1) shouldCharge = true;
                            if (n2 && rRedespCity === n2) shouldCharge = true;
                        }
                    }

                    if (shouldCharge) {
                        // 1. Ad Valorem (% Redispatch)
                        let rValPercent = 0;
                        const percRedesp = _parseVal(rule.percentualRedespacho);
                        if (percRedesp > 0) {
                            rValPercent = nfValue * (percRedesp / 100);
                        }

                        // 2. Weight/Volume (Carrier Config for Redispatch Carrier)
                        let rValVol = 0;
                        const redespConfig = _getCarrierCfg(rule.redespacho);
                        const redespValorVol = _parseVal(redespConfig.valorVolume);
                        if (redespValorVol > 0 && volume >= 1) {
                            rValVol = volume * redespValorVol;
                        }

                        // 3. Taxa por Volume / TDA da regra de redespacho (v3.21.26)
                        let isRedespVolumeCost = false;
                        if ((_taxaVolume > 0 || _taxaTDA > 0) && percRedesp === 0) {
                            rValVol = Math.max(rValVol, tollVal);
                            isRedespVolumeCost = true;
                        }

                        // Max of both strategies (Percent vs Volume)
                        let rVal = Math.max(rValPercent, rValVol);

                        // Apply minimum redispatch if configured
                        const rMin = _parseVal(rule.minimoRedespacho);
                        if (rVal < rMin) rVal = rMin;

                        redispatchCost = rVal;

                        // Se a taxa de volume/TDA foi alocada ao redespacho, zera do pedagio da principal
                        if (isRedespVolumeCost) {
                            tollVal = 0;
                        }
                    }

                }


                const subtotal = baseVal + _parseVal(config.taxaFixa) + grisVal + excessCost + tollVal + volumeCost + redispatchCost;

                // 5. ICMS (Calculo por dentro)
                const factor = 1 - (_parseVal(config.icms) / 100);
                const total = factor > 0 ? subtotal / factor : subtotal;

                return {
                    carrier: carrier,
                    total: total,
                    details: {
                        base: baseVal,
                        excess: excessCost,
                        volume: volumeCost,
                        fixed: _parseVal(config.taxaFixa),
                        gris: grisVal,
                        toll: tollVal,
                        redispatch: redispatchCost,
                        icms: total - subtotal,
                        ruleUsed: rule
                    }


                };
            });

            let validOptions = options.filter(opt => opt.total > 0);
            
            // v3.7.9 - Sempre mostrar opção FOB como uma das opções de cotação (última)
            if (!validOptions.some(opt => opt.carrier === 'FOB')) {
                validOptions.push({
                    carrier: 'FOB',
                    total: 0,
                    details: {
                        base: 0, excess: 0, volume: 0, fixed: 0, gris: 0, toll: 0, redispatch: 0, icms: 0,
                        ruleUsed: { 
                            percentual: 0, minimo: 0, leadTime: '', horarios: '',
                            transportadora: 'FOB'
                        }
                    }
                });
            }

            validOptions.sort((a, b) => {
                // 1. Preço (Menor é melhor) - Use epsilon for float comparison
                if (Math.abs(a.total - b.total) > 0.01) return a.total - b.total;

                // 2. Confiabilidade (Maior é melhor)
                const relA = (carrierInfo[a.carrier] && carrierInfo[a.carrier].reliability) || 3;
                const relB = (carrierInfo[b.carrier] && carrierInfo[b.carrier].reliability) || 3;
                if (relA !== relB) return relB - relA; // Descending

                // 3. Sem Redespacho (Preferência para quem NÃO tem redespacho)
                const hasRedesA = !!(a.details.ruleUsed.redespacho && String(a.details.ruleUsed.redespacho).trim() !== '-');
                const hasRedesB = !!(b.details.ruleUsed.redespacho && String(b.details.ruleUsed.redespacho).trim() !== '-');
                if (hasRedesA !== hasRedesB) return hasRedesA ? 1 : -1; // Se A tem (true) e B nao (false), A vem depois (1)

                // 4. Prazo (Menor é melhor)
                const leadA = parseInt((a.details.ruleUsed.leadTime || '').replace(/\D/g, '')) || 999;
                const leadB = parseInt((b.details.ruleUsed.leadTime || '').replace(/\D/g, '')) || 999;
                return leadA - leadB;
            });

            // v3.7.9 - Garante que FOB seja sempre a última opção
            const fobIdx = validOptions.findIndex(o => o.carrier === 'FOB');
            if (fobIdx !== -1 && validOptions.length > 1) {
                const fobItem = validOptions.splice(fobIdx, 1)[0];
                validOptions.push(fobItem);
            }

            renderResults(validOptions, usedBairroFallback ? clientBairro : null);
        }

        // --- VAN Calculation Logic ---
        window.calcVanDiff = (index, originalTotal) => {
            const input = document.getElementById(`van-input-${index}`);
            const diffSpan = document.getElementById(`van-diff-${index}`);
            if (!input || !diffSpan) return;

            const val = parseFloat(input.value);
            if (isNaN(val)) {
                diffSpan.innerHTML = '';
                return;
            }

            const diff = originalTotal - val;
            const color = diff >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)';
            const label = diff >= 0 ? 'Economia' : 'Acréscimo';

            diffSpan.innerHTML = `<span style="color: ${color}">${label}: ${Utils.formatCurrency(Math.abs(diff))}</span>`;
        };

        function renderResults(options, bairroFallback) {
            window.currentOptions = options;
            window._lastBairroFallback = bairroFallback;
            window.renderResults = renderResults;

            const fallbackBanner = bairroFallback ? `
                <div style="background: rgba(255,165,0,0.12); border: 1px solid rgba(255,165,0,0.4); border-radius: 8px; padding: 8px 14px; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; font-size: 0.82rem; color: #ffb347;">
                    <span class="material-icons-round" style="font-size: 1rem;">info</span>
                    <span>Nenhuma tabela para a cidade — cotação feita pelo <strong>bairro: ${bairroFallback}</strong></span>
                </div>` : '';

            let lastDispatchAssigned = false;
            const ld = window.lastDispatchForSelectedClient;

            resultsArea.innerHTML = fallbackBanner + options.map((opt, index) => {
                const d = opt.details;
                const rule = d.ruleUsed;
                const isVan = !!(carrierInfo[opt.carrier] && carrierInfo[opt.carrier].freteNegociado === true);

                // Extra variables per rules (NOT global configs)
                const extraParts = [];
                if (d.excess > 0) extraParts.push(`Excedente: ${Utils.formatCurrency(d.excess)}`);
                if (d.toll > 0) extraParts.push(`Pedágio: ${Utils.formatCurrency(d.toll)}`);
                // Redespacho removido do extraParts pois terá destaque próprio

                const extraText = extraParts.length > 0 ? `<div style="color: var(--primary-color); font-weight: 500; margin-top: 4px;">+ ${extraParts.join(' | ')}</div>` : '';

                let cardClass = index === 0 ? 'best-option' : (options.length > 3 && index === options.length - 1 ? 'worst-option' : 'standard-option');

                const redispatchHtml = (rule.redespacho && String(rule.redespacho).trim() !== '-') ? `<div style="margin-top:4px; font-size:0.75rem;"><span style="color:var(--text-secondary)">⚓ Redespacho:</span> <strong style="color: var(--accent-warning);">${rule.redespacho}</strong></div>` : '';

                // Create a line for estimated time and hours
                const timeParts = [];
                if (rule.horarios) timeParts.push(`<span style="color:var(--text-secondary)">🚚 Saídas:</span> <strong style="color: var(--primary-color);">${rule.horarios}</strong>`);
                if (rule.leadTime) timeParts.push(`<span style="color:var(--text-secondary)">🕒 Entrega:</span> <strong style="color: var(--text-primary);">${rule.leadTime}</strong>`);
                const timeInfoHtml = timeParts.length > 0 ? `<div style="margin-top:6px; font-size:0.75rem; display: flex; align-items: center; gap: 12px;">${timeParts.join(' <span style="opacity:0.3">|</span> ')}</div>` : '';

                // v3.23.0: Identificação de Último Envio para este cliente
                let isLastDispatchCard = false;
                if (!lastDispatchAssigned && ld) {
                    const cardCarrier = norm(opt.carrier);
                    const lastCarrier = norm(ld.carrier);
                    const carrierMatches = (cardCarrier && lastCarrier && (cardCarrier === lastCarrier || lastCarrier.includes(cardCarrier) || cardCarrier.includes(lastCarrier)));

                    if (carrierMatches) {
                        const cardRedesp = norm(rule.redespacho || '');
                        const lastRedesp = norm(ld.redespCarrier || (ld.redespacho !== '-' ? ld.redespacho : '') || '');

                        if (lastRedesp) {
                            if (cardRedesp === lastRedesp || cardRedesp.includes(lastRedesp) || lastRedesp.includes(cardRedesp)) {
                                isLastDispatchCard = true;
                            }
                        } else {
                            if (!cardRedesp) {
                                isLastDispatchCard = true;
                            }
                        }
                    }

                    if (isLastDispatchCard) {
                        lastDispatchAssigned = true;
                    }
                }

                let lastDispatchBadgeHtml = '';
                if (isLastDispatchCard && ld) {
                    let ldDateFormatted = '-';
                    if (ld.date) {
                        if (typeof ld.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ld.date)) {
                            const p = ld.date.slice(0, 10).split('-');
                            ldDateFormatted = `${p[2]}/${p[1]}/${p[0]}`;
                        } else {
                            ldDateFormatted = new Date(ld.date).toLocaleDateString('pt-BR');
                        }
                    }
                    const ldRedesp = (ld.redespCarrier && ld.redespCarrier !== '-') ? ld.redespCarrier : (ld.redespacho && ld.redespacho !== '-' ? ld.redespacho : null);
                    const ldVol = ld.volume != null ? `${ld.volume}` : '1';
                    const ldNfVal = Utils.formatCurrency(ld.nfValue || 0);

                    lastDispatchBadgeHtml = `
                        <div class="last-dispatch-badge-wrapper" onclick="event.stopPropagation(); window.toggleLastDispatchPopover(this);" title="Clique ou passe o mouse para ver detalhes do último envio">
                            <div class="last-dispatch-badge">
                                <span class="pulse-dot"></span>
                                <span>ÚLTIMO ENVIO</span>
                            </div>
                            <div class="last-dispatch-popover" onclick="event.stopPropagation();">
                                <div class="popover-header">
                                    <span class="material-icons-round" style="font-size: 1.15rem; color: #10b981;">verified_user</span>
                                    <span>Último envio deste cliente</span>
                                </div>
                                <div class="popover-body">
                                    <div class="popover-row">
                                        <span class="popover-label">Transportadora:</span>
                                        <span class="popover-val" style="color: #ffffff; font-weight: 700;">${ld.carrier}</span>
                                    </div>
                                    ${ldRedesp ? `
                                    <div class="popover-row">
                                        <span class="popover-label">Redespacho:</span>
                                        <span class="popover-val" style="color: #f59e0b; font-weight: 700;">${ldRedesp}</span>
                                    </div>` : ''}
                                    <div class="popover-row-split" style="margin-top: 6px;">
                                        <div>
                                            <span class="popover-label">Data:</span>
                                            <span class="popover-val">${ldDateFormatted}</span>
                                        </div>
                                        <div>
                                            <span class="popover-label">NF:</span>
                                            <span class="popover-val">${ld.invoice || 'S/N'}</span>
                                        </div>
                                    </div>
                                    <div class="popover-row-split">
                                        <div>
                                            <span class="popover-label">Volumes:</span>
                                            <span class="popover-val">${ldVol}</span>
                                        </div>
                                        <div>
                                            <span class="popover-label">Valor NF:</span>
                                            <span class="popover-val" style="color: #10b981; font-weight: 700;">${ldNfVal}</span>
                                        </div>
                                    </div>
                                </div>
                                <div class="popover-arrow"></div>
                            </div>
                        </div>
                    `;
                }

                // VAN Specific Input
                const vanInputHtml = isVan ? `
                <div class="van-adjustment" style="margin-top: 10px; border-top: 1px dashed var(--border-color); padding-top: 8px;" onclick="event.stopPropagation()">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                        <label style="font-size: 0.75rem; color: var(--text-secondary);">Valor Negociado:</label>
                        <span id="van-diff-${index}" style="font-size: 0.75rem; font-weight: bold;"></span>
                    </div>
                    <input type="number" id="van-input-${index}" class="form-input" 
                        style="padding: 4px 8px; font-size: 0.9rem; width: 100%; height: 32px;" 
                        placeholder="Informe valor final..." 
                        oninput="window.calcVanDiff(${index}, ${opt.total})">
                </div>
            ` : '';

                // v3.7.9/v3.8.4 - Seletor de transportadora para FOB com consulta automática de horários
                const isFob = opt.carrier === 'FOB';
                const fobSelectorHtml = isFob ? `
                <div class="fob-carrier-selector" style="margin-top: 10px; border-top: 1px dashed var(--border-color); padding-top: 8px;" onclick="event.stopPropagation()">
                    <label style="font-size: 0.75rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">Transportadora da Coleta:</label>
                    <select id="fob-carrier-${index}" class="form-input" style="padding: 4px 8px; font-size: 0.9rem; width: 100%; height: 32px;" onchange="window.onFobCarrierChange(${index})">
                        <option value="">-- Selecione --</option>
                        ${carrierList.filter(c => !window.isCarrierActive || window.isCarrierActive(c)).sort().map(c => `<option value="${c}">${c}</option>`).join('')}
                    </select>
                    <div id="fob-info-${index}" style="margin-top: 6px; font-size: 0.8rem; padding: 6px 10px; background: rgba(59,130,246,0.07); border-radius: 8px; border: 1px solid rgba(59,130,246,0.15); display: none;">
                        <span id="fob-horario-${index}" style="color: var(--primary-color);"></span>
                        <span id="fob-prazo-${index}" style="color: var(--text-secondary); margin-left: 12px;"></span>
                    </div>
                </div>
            ` : '';

                // Price Breakdown Logic - EXIBIÇÃO SEPARADA TRANSP + REDESPACHO
                let priceHtml;
                if (d.redispatch > 0) {
                    // Calcular proporcionalmente com ICMS
                    const subtotal = d.base + d.fixed + d.gris + d.excess + d.toll + d.volume + d.redispatch;
                    const factor = opt.total > 0 ? subtotal / opt.total : 1;
                    const redespVal = d.redispatch / factor;
                    const transpVal = opt.total - redespVal;

                    priceHtml = `
                     <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
                        <div style="font-size: 0.8rem; display: flex; justify-content: space-between; width: 100%; gap: 8px;">
                            <span style="color: var(--text-secondary);">Transp:</span>
                            <span style="color: var(--text-primary); font-weight: 600;">${Utils.formatCurrency(transpVal)}</span>
                        </div>
                        <div style="font-size: 0.8rem; display: flex; justify-content: space-between; width: 100%; gap: 8px;">
                            <span style="color: var(--accent-warning);">Redesp:</span>
                            <span style="color: var(--accent-warning); font-weight: 600;">${Utils.formatCurrency(redespVal)}</span>
                        </div>
                        <div style="border-top: 2px solid var(--primary-color); padding-top: 4px; margin-top: 4px; width: 100%; display: flex; justify-content: space-between; gap: 8px;">
                            <span style="font-size: 0.8rem; color: var(--text-secondary);">Total:</span>
                            <span class="result-value" style="font-size: 1.3rem; color: var(--primary-color); font-weight: 700;">${Utils.formatCurrency(opt.total)}</span>
                        </div>
                     </div>`;
                } else {
                    priceHtml = `<div class="result-value" style="font-size: 1.5rem; font-weight: 700; color: var(--primary-color);">${Utils.formatCurrency(opt.total)}</div>`;
                }

                return `
            <div class="result-card ${cardClass}" onclick="window.confirmDispatch(${index})">
                <div style="flex: 1;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 3px; padding-right: 8px;">
                        <div class="carrier-name" style="margin-bottom: 0;">${opt.carrier}</div>
                        ${lastDispatchBadgeHtml}
                    </div>
                    <div class="carrier-details">
                        ${rule.percentual.toLocaleString('pt-BR')}% Frete (min. ${Utils.formatCurrency(rule.minimo)})
                        ${extraText}
                    </div>
                    ${timeInfoHtml}
                    ${redispatchHtml}
                    ${vanInputHtml}
                    ${fobSelectorHtml}
                </div>
                <div style="text-align: right; min-width: 120px; display: flex; flex-direction: column; align-items: flex-end; justify-content: flex-start;">
                    ${priceHtml}

                    ${isVan ? '<div style="font-size: 0.7rem; color: var(--text-secondary); margin-top:2px;">(Sugerido)</div>' : ''}
                </div>
            </div>`;
            }).join('');

            // Botão Recalcular — aparece sempre que há resultado na tela
            resultsArea.innerHTML += `
            <div style="margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-color); display: flex; justify-content: center;" onclick="event.stopPropagation()">
                <button id="btnRecalcular" onclick="window._triggerQuoteCalc()" style="
                    display: flex; align-items: center; gap: 8px;
                    background: transparent;
                    color: var(--text-secondary);
                    border: 1px solid var(--border-color);
                    border-radius: 10px;
                    padding: 8px 22px;
                    font-size: 0.85rem;
                    cursor: pointer;
                    transition: all 0.18s ease;
                    font-family: inherit;
                " onmouseover="this.style.color='var(--primary-color)';this.style.borderColor='var(--primary-color)';this.style.background='rgba(var(--primary-rgb,59,130,246),0.07)'"
                   onmouseout="this.style.color='var(--text-secondary)';this.style.borderColor='var(--border-color)';this.style.background='transparent'">
                    <span class="material-icons-round" style="font-size:1.1rem;">refresh</span>
                    Recalcular
                </button>
            </div>`;

            window.currentOptions = options;
        }

        // v3.8.4 - Consulta hor\u00e1rios e prazo da transportadora FOB selecionada
        window.onFobCarrierChange = (index) => {
            const select = document.getElementById(`fob-carrier-${index}`);
            const infoBox = document.getElementById(`fob-info-${index}`);
            const horarioEl = document.getElementById(`fob-horario-${index}`);
            const prazoEl = document.getElementById(`fob-prazo-${index}`);

            if (!select || !infoBox) return;

            const selectedCarrier = String(select.value || '').trim().toUpperCase();
            if (!selectedCarrier) {
                infoBox.style.display = 'none';
                return;
            }

            // Pega a cidade de destino do despacho atual
            const cityEl = document.getElementById('resCity');
            const destCity = String(cityEl ? cityEl.innerText : '').trim().toUpperCase();

            // Consulta a tabela de frete
            const freightRules = Utils.getStorage('freight_tables') || [];
            const rule = freightRules.find(r =>
                String(r.transportadora || '').trim().toUpperCase() === selectedCarrier &&
                String(r.cidade || '').trim().toUpperCase() === destCity
            );

            infoBox.style.display = 'block';
            if (rule) {
                const horario = rule.horarios || rule.horario || '-';
                const prazo = rule.leadTime || rule.prazo || '-';
                if (horarioEl) horarioEl.innerHTML = `🚚 Sa\u00edda: <strong>${horario}</strong>`;
                if (prazoEl) prazoEl.innerHTML = `🕒 Prazo: <strong>${prazo} dias</strong>`;
            } else {
                if (horarioEl) horarioEl.innerHTML = `<span style="color:var(--accent-warning);">⚠️ Sem regra cadastrada para ${selectedCarrier} → ${destCity || 'cidade n\u00e3o informada'}</span>`;
                if (prazoEl) prazoEl.innerHTML = '';
            }
        };

        window.confirmDispatch = async (index) => {
            if (window._isConfirmingDispatch) {
                console.warn('[confirmDispatch] Ação em andamento, ignorando clique duplicado.');
                return;
            }
            window._isConfirmingDispatch = true;
            try {
                const option = window.currentOptions[index];
                if (!option) return;

                // Check for VAN negotiated value
                let finalTotal = option.total;
                let vanDiff = 0;
                let isNegotiated = false;

                const vanInput = document.getElementById(`van-input-${index}`);
                if (vanInput && vanInput.value) {
                    const negociado = parseFloat(vanInput.value);
                    if (!isNaN(negociado) && negociado > 0) {
                        finalTotal = negociado;
                        vanDiff = option.total - finalTotal; // Positive = Saving
                        isNegotiated = true;
                    }
                }

                const msgPrice = isNegotiated
                    ? `${Utils.formatCurrency(finalTotal)} (Negociado) \n[Original: ${Utils.formatCurrency(option.total)}]`
                    : `${Utils.formatCurrency(option.total)}`;

                // v3.7.9 - Validação de transportadora para FOB
                if (option.carrier === 'FOB') {
                    const fobSelect = document.getElementById(`fob-carrier-${index}`);
                    if (!fobSelect || !fobSelect.value) {
                        alert('Por favor, selecione a transportadora que realizará a coleta FOB.');
                        if (fobSelect) fobSelect.focus();
                        return;
                    }
                    option.selectedFobCarrier = fobSelect.value;
                }

                if (!confirm(`Confirmar despacho com ${option.carrier} per ${msgPrice}?`)) return;

                const clientName = document.getElementById('resClientName').innerText;
                // v3.11.33: _sanDom — sanitiza innerText antes de salvar (previne string 'undefined' herdada do DOM)
                const _sanDom = (v, fb) => (!v || v === 'undefined' || v === 'null' || String(v).trim() === '') ? fb : String(v).trim();
                const resCity = _sanDom(document.getElementById('resCity').innerText, '-');
                const resNeighborhood = _sanDom(document.getElementById('resNeighborhood').innerText, '-');
                const val = parseFloat(document.getElementById('inputValue').value) || 0;
                const weight = parseFloat(document.getElementById('inputWeight').value) || 0;
                const volume = parseInt(document.getElementById('inputVolume').value) || 1;
                const invoice = document.getElementById('inputInvoiceNumber').value.trim();
                const isComp = document.getElementById('inputIsComplement').value === 'sim';
                const mainInv = isComp ? document.getElementById('inputMainNF').value.trim() : '';
                const sellerId = document.getElementById('inputSeller').value;

                let sellerName = '-';
                let sellerPhone = '';
                
                if (sellerId) {
                    const sellers = Utils.getStorage('app_sellers') || [];
                    const sObj = sellers.find(s => s.id === sellerId);
                    if (sObj) {
                        sellerName = sObj.name;
                        sellerPhone = sObj.phone;
                    }
                }

                if (!invoice) {
                    alert('Por favor, informe o número da Nota Fiscal para confirmar o despacho.');
                    document.getElementById('inputInvoiceNumber').focus();
                    return;
                }

                if (isComp && !mainInv) {
                    alert('Por favor, informe o número da NF Principal (Paga) para registrar o complemento.');
                    return;
                }

                // Block repeated NF (unless it's a complement or empty)
                // ✅ v3.20.0: Trava definitiva de duplicidade — checagem normalizada imediata (local + nuvem)
                if (invoice && invoice !== 'S/N' && !isComp) {
                    const normInv = (inv) => String(inv || '').trim().replace(/\D/g, '').replace(/^0+/, '');
                    const targetNorm = normInv(invoice);

                    // 1. Checagem em tempo real na fila local / memória
                    const localList = Utils.getStorage('dispatches') || [];
                    let duplicate = localList.find(d => {
                        if (d.isComplement || !d.invoice || d.invoice === 'S/N') return false;
                        if (d.status === 'Cancelado') return false;
                        const dNorm = normInv(d.invoice);
                        return (targetNorm && dNorm === targetNorm) || String(d.invoice).trim().toUpperCase() === invoice.toUpperCase();
                    });

                    // 2. Se não achou na fila local, consulta o histórico completo (cache 5min / nuvem)
                    if (!duplicate && Utils.Cloud && typeof Utils.Cloud.getFullDispatchesHistory === 'function') {
                        try {
                            const fullHistory = (Array.isArray(Utils._fullDispatchesHistoryCache) && Utils._fullDispatchesHistoryCache.length > 0)
                                ? Utils._fullDispatchesHistoryCache
                                : ((await Utils.Cloud.getFullDispatchesHistory()) || []);
                            duplicate = fullHistory.find(d => {
                                if (d.isComplement || !d.invoice || d.invoice === 'S/N') return false;
                                if (d.status === 'Cancelado') return false;
                                const dNorm = normInv(d.invoice);
                                return (targetNorm && dNorm === targetNorm) || String(d.invoice).trim().toUpperCase() === invoice.toUpperCase();
                            });
                        } catch (eHistory) {
                            console.warn('[confirmDispatch] Aviso ao buscar histórico completo:', eHistory);
                        }
                    }

                    if (duplicate) {
                        const dupDate = duplicate.date
                            ? new Date(duplicate.date).toLocaleDateString('pt-BR')
                            : (duplicate.dispatchedAt ? new Date(duplicate.dispatchedAt).toLocaleDateString('pt-BR') : '?');
                        const dupStatus = duplicate.status || 'Despachado';
                        alert(`⚠️ Atenção: A Nota Fiscal nº ${invoice} já está registrada no sistema (${dupStatus}) para o cliente "${duplicate.client}" em ${dupDate}.`);
                        return;
                    }
                }

                const ruleUsed = option.details.ruleUsed;

                // Captura data escolhida pelo operador (pode ser retroativa)
                const _dateInputEl = document.getElementById('inputDate');
                const _todayStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
                const _chosenDateStr = (_dateInputEl && _dateInputEl.value) ? _dateInputEl.value : _todayStr;
                const _isRetroativo = _chosenDateStr < _todayStr;
                const _dispatchDate = new Date(_chosenDateStr + 'T12:00:00').toISOString();

                const dispatch = {
                    id: Date.now(),
                    date: _dispatchDate,
                    isRetroativo: _isRetroativo,
                    registradoEm: new Date().toISOString(), // data/hora real do lançamento
                    client: (clientName && clientName !== 'Name' && clientName !== 'undefined') ? clientName : 'Consumidor',
                    city: resCity || '-',
                    neighborhood: resNeighborhood || '-',
                    carrier: option.selectedFobCarrier ? `FOB - ${option.selectedFobCarrier}` : String(option.carrier || '').trim().toUpperCase(),
                    total: finalTotal, // Use negotiated price if available
                    originalTotal: option.total, // Keep original for records
                    vanDiff: isNegotiated ? vanDiff : 0, // Save difference
                    nfValue: val,
                    weight: weight,
                    volume: volume,
                    invoice: invoice || 'S/N',
                    sellerId: sellerId || null,
                    sellerName: sellerName,
                    sellerPhone: sellerPhone,

                    isComplement: isComp,
                    mainInvoice: mainInv,
                    status: 'Pendente Despacho', // Novo status padrão
                    percentual: ruleUsed.percentual,
                    minimo: ruleUsed.minimo,
                    redespacho: ruleUsed.redespacho || '-',
                    horarios: ruleUsed.horarios || '-',
                    diasHorarios: ruleUsed.diasHorarios || null,
                    leadTime: ruleUsed.leadTime || '-',
                    baseCalculada: option.details.base,
                    excessoCalculado: option.details.excess,
                    pedagio: option.details.toll,
                    gris: option.details.gris,
                    taxaFixa: option.details.fixed,
                    icms: option.details.icms,
                    capturedBy: currentUser ? currentUser.name : 'Sistema',
                    // Redespacho: salva transportadora e valor separados para faturamento correto
                    redespCarrier: (ruleUsed.redespacho && ruleUsed.redespacho !== '-') ? String(ruleUsed.redespacho).toUpperCase().trim() : null,
                    redespTotal: option.details.redispatch || 0,
                    mainTotal: finalTotal - (option.details.redispatch || 0)
                };

                Utils.addToStorage('dispatches', dispatch);

                // v3.22.1: Gravação concorrente imediata em dispatches_db para sync em tempo real em todas as máquinas
                if (window.db && Utils.Cloud && Utils.Cloud.hasTenant()) {
                    try {
                        window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(dispatch.id))
                            .set(dispatch, { merge: true })
                            .catch(e => console.warn('[Quote] Falha ao sincronizar dispatches_db:', e));
                    } catch(errDb) {
                        console.warn('[Quote] Erro ao gravar dispatches_db:', errDb);
                    }
                }

                // v3.25.12: Atualização incremental do cache (Montagem de Carga reconhece em 0ms sem re-baixar 4.100+ docs)
                if (Utils.Cloud && typeof Utils.Cloud.upsertDispatchInCache === 'function') {
                    Utils.Cloud.upsertDispatchInCache(dispatch);
                }
                if (Array.isArray(window._dispatchesFullCache)) {
                    const _ci = window._dispatchesFullCache.findIndex(x => String(x.id) === String(dispatch.id));
                    if (_ci !== -1) window._dispatchesFullCache[_ci] = dispatch;
                    else window._dispatchesFullCache.unshift(dispatch);
                }

                // Atualizar painel de despacho imediatamente
                if (window.renderDashboard) {
                    try { window.renderDashboard(); } catch(eDash) { console.warn(eDash); }
                }

                showToast('✅ Carga montada com sucesso!');

                // ── Notifica ErpNFQueue: NF confirmada → sai da fila ──────────────
                if (window.ErpNFQueue && dispatch.invoice) {
                    window.ErpNFQueue.onConfirmed(dispatch.invoice);
                }

                // ── AUDIT LOG ──
                if (Utils.writeLog) Utils.writeLog(
                    'DISPATCH_CREATE', 'Despacho',
                    `NF ${dispatch.invoice} — ${dispatch.carrier} / ${dispatch.city} — ${Utils.formatCurrency(dispatch.total)}`,
                    null,
                    { invoice: dispatch.invoice, carrier: dispatch.carrier, city: dispatch.city, total: dispatch.total, nfValue: dispatch.nfValue, minimo: dispatch.minimo, baseCalculada: dispatch.baseCalculada }
                );

                // Reset form for next input, but stay on Quote screen
                if (window.resetQuote) {
                    window.resetQuote();
                } else {
                    document.getElementById('inputInvoiceNumber').value = '';
                    document.getElementById('inputWeight').value = '';
                    document.getElementById('inputValue').value = '';
                    document.getElementById('inputVolume').value = '';
                    document.getElementById('inputIsComplement').value = 'nao';
                    document.getElementById('inputClient').value = '';
                    document.getElementById('inputSeller').value = '';
                    const grp = document.getElementById('mainNFGroup');
                    if (grp) grp.style.display = 'none';
                    document.getElementById('inputMainNF').value = '';
                    document.getElementById('resultsArea').innerHTML = '';
                    if(window.selectedClient) window.selectedClient = null;
                    const clientResult = document.getElementById('clientResult');
                    if(clientResult) clientResult.style.display = 'none';
                }

                const resContainer = document.getElementById('quoteResults');
                if (resContainer) resContainer.style.display = 'none';

                // But keeping it might be better for reference. Let's just scroll up.
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } finally {
                window._isConfirmingDispatch = false;
            }
        };

        // showToast — já definida no topo do arquivo (L37, versão unificada v3.12.2)
        // Esta duplicata foi removida na refatoração Etapa 2.
        const showToast = window.showToast;

        // --- GERENCIAMENTO DE TABELAS DE FRETE ---

        let activeCarrier = '';
        window.rulesFilters = { cidade: '', redespacho: '' };

        const renderRulesList = () => {
            // CRÍTICO: Sempre re-ler do storage (pode ter sido atualizado pelo Cloud listener)
            rules = Utils.getStorage('freight_tables') || [];
            populateCityDatalist();
            const body = document.getElementById('rulesListBody');
            const tabContainer = document.getElementById('carrierTabs');
            if (!body || !tabContainer) return;

            // Group by Carrier
            const groups = {};
            rules.forEach(r => {
                if (!groups[r.transportadora]) groups[r.transportadora] = [];
                groups[r.transportadora].push(r);
            });

            // Sorted Carriers
            const carriers = Object.keys(groups).sort((a, b) => a.localeCompare(b));

            if (carriers.length === 0) {
                tabContainer.innerHTML = '';
                body.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 3rem; color: var(--text-secondary);">Nenhuma tabela cadastrada.</td></tr>';
                return;
            }

            // Default to first carrier if activeCarrier is invalid
            if (!activeCarrier || !groups[activeCarrier]) activeCarrier = carriers[0];

            // Render Tabs (v3.25.9: indica visualmente transportadoras inativas)
            tabContainer.innerHTML = carriers.map(c => {
                const isAct = !window.isCarrierActive || window.isCarrierActive(c);
                const inactLabel = !isAct ? ' <span style="color:#ef4444; font-size:0.68rem; font-weight:700;">(INATIVA)</span>' : '';
                return `
            <button class="tab-btn ${c === activeCarrier ? 'active' : ''}" onclick="window.setActiveCarrier('${c}')" ${!isAct ? 'style="opacity: 0.72;"' : ''}>
                ${c}${inactLabel} (${groups[c].length})
            </button>
        `;
            }).join('');

            // Filter and Sort rules of active carrier
            let activeRules = [...groups[activeCarrier]];

            if (window.rulesFilters.cidade) {
                const f = window.rulesFilters.cidade.toLowerCase();
                activeRules = activeRules.filter(r => r.cidade.toLowerCase().includes(f));
            }
            if (window.rulesFilters.cidadeRedespacho) {
                const f = window.rulesFilters.cidadeRedespacho.toLowerCase();
                activeRules = activeRules.filter(r => (r.cidadeRedespacho || '').toLowerCase().includes(f));
            }

            activeRules.sort((a, b) => a.cidade.localeCompare(b.cidade));

            body.innerHTML = activeRules.map((r) => {
                const originalIndex = rules.indexOf(r);
                // v3.18.0: exibe TDA e Taxa/Vol separados — compat legado com pedagio+taxaFixaPorVolume
                const _rTDA = (r.taxaTDA != null) ? r.taxaTDA
                            : (r.taxaFixaPorVolume ? 0 : (r.pedagio || 0));
                const _rVol = (r.taxaVolume != null) ? r.taxaVolume
                            : (r.taxaFixaPorVolume ? (r.pedagio || 0) : 0);
                const taxaFixaDisplay = (_rTDA > 0 || _rVol > 0)
                    ? [
                        _rTDA > 0 ? `<span title="Taxa TDA - Difícil Acesso" style="display:inline-flex;align-items:center;gap:2px;font-size:0.72rem;"><span style="color:#f59e0b;font-weight:700;">TDA</span> ${Utils.formatCurrency(_rTDA)}</span>` : '',
                        _rVol > 0 ? `<span title="Taxa por Volume" style="display:inline-flex;align-items:center;gap:2px;font-size:0.72rem;"><span style="color:#6366f1;font-weight:700;">Vol</span> ${Utils.formatCurrency(_rVol)}/vol</span>` : ''
                      ].filter(Boolean).join('<br>')
                    : '-';
                return `
            <tr>
                <td><strong>${r.cidade}</strong></td>
                <td>${r.percentual}%</td>
                <td>${Utils.formatCurrency(r.minimo)}</td>
                <td>${r.limitePeso > 0 ? r.limitePeso + ' Kg' : '-'}</td>
                <td>${r.limitePeso > 0 ? Utils.formatCurrency(r.valorExcedente) : '-'}</td>
                <td>${r.cidadeRedespacho || '-'}</td>
                <td>${r.redespacho || '-'}</td>
                <td>${r.percentualRedespacho > 0 ? r.percentualRedespacho + '%' : '-'}</td>
                <td>${r.minimoRedespacho > 0 ? Utils.formatCurrency(r.minimoRedespacho) : '-'}</td>
                <td>${taxaFixaDisplay}</td>
                <td style="color: var(--primary-color); font-weight: 500;">${r.leadTime || '-'}</td>
                <td style="font-size: 0.8rem; color: var(--text-secondary);">${r.horarios || '-'}</td>
                <td style="text-align: right; display: flex; justify-content: flex-end; gap: 0.5rem;">
                    <button class="btn btn-secondary" onclick="window.editRule(${originalIndex})" style="padding: 0.3rem; min-width: auto; background: rgba(0,123,255,0.1); color: #007bff; border: none;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">edit</span>
                    </button>
                    <button class="btn btn-secondary btn-delete-rule" onclick="window.deleteRule(${originalIndex})" style="padding: 0.3rem; min-width: auto; background: rgba(255,0,0,0.1); color: var(--accent-danger); border: none;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">delete_outline</span>
                    </button>

                </td>
            </tr>
        `}).join('');

            // Re-apply column visibility
            if (window.hiddenCols && window.hiddenCols.length > 0) {
                window.hiddenCols.forEach(colIndex => window.toggleCol(colIndex, false));
            }
        };

        // Expor globalmente para o Cloud listener (utils.js linha 598) poder chamar após sync do Firestore
        // SEM isso, tabelas de frete nunca aparecem em computadores novos (ex: Altafix)
        window.renderRulesList = renderRulesList;

        // v3.16.20: Helper — verifica se algum despacho atende ao predicado.
        // Usa cache em memória (_dispatchesFullCache) se disponível, senão localStorage.
        // Garante integridade referencial: cadastros usados em despachos não podem ser excluídos.
        window._hasDispatchUsing = function(predicate) {
            const dispatches = window._dispatchesFullCache
                || Utils.getStorage('dispatches')
                || [];
            return dispatches.some(predicate);
        };

        window.removeCarrierCompletely = async (carrierName) => {
            if (!carrierName) return;

            const confirm1 = confirm(`⚠️ REMOVER TRANSPORTADORA: ${carrierName}\n\nIsso vai excluir:\n• A transportadora da lista\n• TODAS as ${rules.filter(r => r.transportadora === carrierName).length} tabelas de frete dela\n\nConfirmar?`);
            if (!confirm1) return;

            try {
                // 1. Remover da lista de transportadoras
                carrierList = carrierList.filter(c => c !== carrierName);

                // 2. Remover todas as regras dessa transportadora
                const beforeCount = rules.length;
                rules = rules.filter(r => r.transportadora !== carrierName);
                const removedCount = beforeCount - rules.length;

                // 3. Marcar timestamps anti-rollback + PERSISTIR (v3.11.64: sobrevive refresh)
                Utils.lastWriteTime['freight_tables'] = Date.now();
                Utils.lastWriteTime['carrier_list'] = Date.now();
                Utils._persistLastWriteTime();

                // 4. Salvar localmente
                localStorage.setItem(Utils._storageKey('freight_tables'), JSON.stringify(rules));
                localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));

                // 5. Forçar envio para nuvem
                if (Utils.Cloud && Utils.Cloud.tenantId) {
                    await Utils.Cloud.save('freight_tables', rules);
                    await Utils.Cloud.save('carrier_list', carrierList);
                }

                // 6. Re-renderizar
                activeCarrier = carrierList[0] || '';
                renderRulesList();
                renderCarrierConfigs();
                populateCarrierSelect();

                showToast(`🗑️ ${carrierName} removida! ${removedCount} tabelas excluídas.`);

            } catch (error) {
                console.error('Erro ao remover transportadora:', error);
                showToast('❌ Erro: ' + error.message);
            }
        };

        // Função para detectar e mesclar transportadoras duplicadas por acento
        window.fixDuplicateCarriers = async () => {
            const normalize = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

            // Agrupar por nome normalizado
            const groups = {};
            carrierList.forEach(c => {
                const key = normalize(c);
                if (!groups[key]) groups[key] = [];
                groups[key].push(c);
            });

            // Encontrar duplicatas
            const duplicates = Object.entries(groups).filter(([key, names]) => names.length > 1);

            if (duplicates.length === 0) {
                showToast('✅ Nenhuma duplicata encontrada!');
                return;
            }

            let message = `🔍 Encontradas ${duplicates.length} duplicatas:\n\n`;
            duplicates.forEach(([key, names]) => {
                message += `• ${names.join(' / ')}\n`;
            });
            message += `\nDeseja mesclar para o primeiro nome de cada grupo?`;

            if (!confirm(message)) return;

            try {
                // Para cada grupo de duplicatas
                for (const [key, names] of duplicates) {
                    const keepName = names[0]; // Manter o primeiro
                    const removeNames = names.slice(1); // Remover os outros

                    // Atualizar regras para usar o nome principal
                    rules.forEach(r => {
                        if (removeNames.includes(r.transportadora)) {
                            r.transportadora = keepName;
                        }
                    });

                    // Remover nomes duplicados da lista
                    removeNames.forEach(n => {
                        const idx = carrierList.indexOf(n);
                        if (idx !== -1) carrierList.splice(idx, 1);
                    });
                }

                // Salvar
                Utils.lastWriteTime['freight_tables'] = Date.now();
                Utils.lastWriteTime['carrier_list'] = Date.now();

                localStorage.setItem(Utils._storageKey('freight_tables'), JSON.stringify(rules));
                localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));

                if (Utils.Cloud && Utils.Cloud.tenantId) {
                    await Utils.Cloud.save('freight_tables', rules);
                    await Utils.Cloud.save('carrier_list', carrierList);
                }

                renderRulesList();
                renderCarrierConfigs();
                populateCarrierSelect();

                showToast(`✅ ${duplicates.length} duplicatas mescladas com sucesso!`);

            } catch (error) {
                console.error('Erro ao mesclar duplicatas:', error);
                showToast('❌ Erro: ' + error.message);
            }
        };

        // Função para reconstruir lista de transportadoras a partir das tabelas de frete
        window.rebuildCarrierList = () => {
            const currentRules = Utils.getStorage('freight_tables') || [];
            const dispatches = Utils.getStorage('dispatches') || [];
            const redespDispatches = dispatches
                .map(d => d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : null))
                .filter(c => c && String(c).trim() !== '');

            if (currentRules.length === 0 && redespDispatches.length === 0) {
                showToast('❌ Nenhuma tabela de frete ou despacho encontrado para extrair transportadoras');
                return;
            }

            const mainCarriers = currentRules.map(r => r.transportadora);
            const redespCarriers = currentRules.map(r => r.redespacho).filter(c => c && c !== '-' && String(c).trim() !== '');
            const allExtracted = [...new Set([...mainCarriers, ...redespCarriers, ...redespDispatches])].filter(c => c).map(c => String(c).toUpperCase().trim()).sort();

            if (allExtracted.length === 0) {
                showToast('❌ Nenhuma transportadora encontrada nas tabelas');
                return;
            }

            if (confirm(`Encontradas ${allExtracted.length} transportadoras (incluindo redespacho):\n\n${allExtracted.join(', ')}\n\nReconstruir a lista?`)) {
                carrierList = allExtracted;
                allExtracted.forEach(c => {
                    const isRedesp = redespCarriers.includes(c) || redespDispatches.includes(c);
                    if (isRedesp) {
                        if (!carrierInfo[c]) {
                            carrierInfo[c] = { cnpj: '-', ie: '-', address: '-', city: '-', reliability: 3, isRedespacho: true, createdAt: new Date().toISOString() };
                        } else {
                            carrierInfo[c].isRedespacho = true;
                        }
                    }
                });
                Utils.lastWriteTime['carrier_list'] = Date.now();
                Utils._persistLastWriteTime(); // v3.11.64: garante sobrevivência ao refresh
                localStorage.setItem(Utils._storageKey('carrier_list'), JSON.stringify(carrierList));
                localStorage.setItem(Utils._storageKey('carrier_info_v2'), JSON.stringify(carrierInfo));

                // Forçar envio para nuvem (bypass da proteção de array vazio)
                if (Utils.Cloud && carrierList.length > 0) {
                    Utils.Cloud.save('carrier_list', carrierList);
                    Utils.Cloud.save('carrier_info_v2', carrierInfo);
                }

                renderCarrierConfigs();
                populateCarrierSelect();
                showToast(`✅ Lista reconstruída com ${allExtracted.length} transportadoras!`);
            }
        };

        // v3.25.9: Helper global para verificação de transportadora ativa
        window.isCarrierActive = function(name) {
            if (!name) return false;
            const clean = String(name).trim().toUpperCase();
            const info = (typeof carrierInfo !== 'undefined' && carrierInfo[clean])
                ? carrierInfo[clean]
                : ((Utils.getStorage('carrier_info_v2') || {})[clean] || {});
            const cfg = (typeof carrierConfigs !== 'undefined' && carrierConfigs[clean])
                ? carrierConfigs[clean]
                : ((Utils.getStorage('carrier_configs') || {})[clean] || {});
            if (info.ativo === false || cfg.ativo === false || info.status === 'inativo') {
                return false;
            }
            return true;
        };

        // v3.25.9: Botão / Chave para Ativar/Desativar transportadora com 1 clique
        window.toggleCarrierStatus = async function(name) {
            if (!name) return;
            const clean = String(name).trim().toUpperCase();

            // Reler storages locais
            carrierInfo = Utils.getStorage('carrier_info_v2') || {};
            if (Array.isArray(carrierInfo)) carrierInfo = {};
            carrierConfigs = Utils.getStorage('carrier_configs') || {};
            if (Array.isArray(carrierConfigs)) carrierConfigs = {};

            const info = carrierInfo[clean] || {};
            const currentActive = (info.ativo !== false);
            const newStatus = !currentActive; // inverte o estado

            if (!carrierInfo[clean]) {
                carrierInfo[clean] = {
                    cnpj: '-',
                    ie: '-',
                    address: '-',
                    city: '-',
                    reliability: 3,
                    isRedespacho: false,
                    freteNegociado: false,
                    createdAt: new Date().toISOString()
                };
            }
            carrierInfo[clean].ativo = newStatus;
            carrierInfo[clean].updatedAt = new Date().toISOString();

            if (!carrierConfigs[clean]) {
                carrierConfigs[clean] = { taxaFixa: 0, gris: 0, icms: 0, valorVolume: 0 };
            }
            carrierConfigs[clean].ativo = newStatus;

            // Salva localmente
            Utils.saveRaw('carrier_info_v2', JSON.stringify(carrierInfo));
            Utils.saveRaw('carrier_configs', JSON.stringify(carrierConfigs));

            // Sincroniza nuvem
            if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                Utils.Cloud.save('carrier_info_v2', carrierInfo);
                Utils.Cloud.save('carrier_configs', carrierConfigs);
            }

            // Atualiza componentes e telas
            renderCarrierConfigs();
            populateCarrierSelect();
            if (typeof renderRulesList === 'function') renderRulesList();
            if (window.CarrierSwitchModule && typeof window.CarrierSwitchModule.init === 'function') {
                window.CarrierSwitchModule.init();
            }

            const msg = newStatus
                ? `✅ Transportadora "${clean}" reativada com sucesso! Ela voltará a aparecer nas cotações.`
                : `⏸️ Transportadora "${clean}" desativada. Ocultada de cotações e seleções.`;
            showToast(msg);

            if (Utils.writeLog) {
                Utils.writeLog(
                    newStatus ? 'CARRIER_ACTIVATE' : 'CARRIER_DEACTIVATE',
                    'Transportadora',
                    `Transportadora ${clean} ${newStatus ? 'ativada' : 'desativada'}`,
                    { carrier: clean, ativo: newStatus },
                    null
                );
            }
        };

        window.renderCarrierConfigs = () => {
            const body = document.getElementById('carrierConfigsBody');
            if (!body) return;

            // v3.11.73 FIX: Reler do storage antes de renderizar.
            // Garante dados frescos mesmo quando os listeners onSnapshot atualizam o
            // localStorage mas não recarregam as variáveis de closure do app.js.
            carrierList = Utils.getStorage('carrier_list') || [];
            if (!Array.isArray(carrierList)) carrierList = [];
            carrierConfigs = Utils.getStorage('carrier_configs') || {};
            if (!carrierConfigs || typeof carrierConfigs !== 'object' || Array.isArray(carrierConfigs)) carrierConfigs = {};
            carrierInfo = Utils.getStorage('carrier_info_v2') || {};
            if (Array.isArray(carrierInfo)) carrierInfo = {};

            // v3.24.4: auto-detecta transportadoras/embarcações de redespacho das tabelas e despachos
            // (ex: EMBARCACAO BOM JESUS para Breves) e assegura presença no carrier_list e carrier_info_v2
            const currentRules = Utils.getStorage('freight_tables') || [];
            const currentDispatches = Utils.getStorage('dispatches') || [];
            const redespFromRules = currentRules
                .map(r => r.redespacho)
                .filter(c => c && c !== '-' && String(c).trim() !== '');
            const redespFromDispatches = currentDispatches
                .map(d => d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : null))
                .filter(c => c && String(c).trim() !== '');
            const defaultKnownRedesp = ['EMBARCACAO BOM JESUS', 'EMBARCACAO RITA HELENA'];
            const extraRedesp = [...new Set([...redespFromRules, ...redespFromDispatches, ...defaultKnownRedesp])].map(c => String(c).toUpperCase().trim());

            let listUpdated = false;
            extraRedesp.forEach(rc => {
                if (rc && !carrierList.includes(rc)) {
                    carrierList.push(rc);
                    listUpdated = true;
                }
                if (rc && !carrierInfo[rc]) {
                    carrierInfo[rc] = {
                        cnpj: '-',
                        ie: '-',
                        address: '-',
                        city: '-',
                        reliability: 3,
                        isRedespacho: true,
                        createdAt: new Date().toISOString()
                    };
                    listUpdated = true;
                } else if (rc && carrierInfo[rc].isRedespacho !== true) {
                    carrierInfo[rc].isRedespacho = true;
                    listUpdated = true;
                }
            });
            if (listUpdated) {
                carrierList.sort();
                Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                Utils.saveRaw('carrier_info_v2', JSON.stringify(carrierInfo));
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    Utils.Cloud.save('carrier_list', carrierList);
                    Utils.Cloud.save('carrier_info_v2', carrierInfo);
                }
            }

            // v3.16.13: union de carrier_list + chaves de carrier_info_v2
            // Garante que cadastros feitos via edição direta (sem tabela de frete)
            // também apareçam, evitando o sumiço de transportadoras como R E A.
            const allSources = [...new Set([...carrierList, ...Object.keys(carrierInfo)])].sort();
            const carriers = allSources;

            // v3.11.84: Estado vazio — mostra aviso com botão de recarga
            if (carriers.length === 0) {
                const tenantId = (Utils.Cloud && Utils.Cloud.tenantId) || localStorage.getItem('app_tenant_id') || '?';
                body.innerHTML = `
                <tr>
                    <td colspan="7" style="padding: 2rem; text-align: center;">
                        <div style="display: flex; flex-direction: column; align-items: center; gap: 1rem; color: var(--text-secondary);">
                            <span class="material-icons-round" style="font-size: 3rem; color: var(--accent-warning, #f59e0b);">local_shipping</span>
                            <div>
                                <div style="font-weight: 600; font-size: 1rem; color: var(--text-primary); margin-bottom: 0.25rem;">Nenhuma transportadora carregada</div>
                                <div style="font-size: 0.8rem;">Empresa: <strong>${tenantId}</strong> &bull; Verifique se há transportadoras cadastradas no sistema.</div>
                            </div>
                            <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; justify-content: center;">
                                <button class="btn btn-primary" onclick="window.reloadCarriers && window.reloadCarriers()" style="display: flex; align-items: center; gap: 0.4rem;">
                                    <span class="material-icons-round" style="font-size: 1.1rem;">refresh</span> Recarregar da Nuvem
                                </button>
                                <button class="btn btn-secondary" onclick="window.rebuildCarrierList && window.rebuildCarrierList()" style="display: flex; align-items: center; gap: 0.4rem;">
                                    <span class="material-icons-round" style="font-size: 1.1rem;">build</span> Reconstruir das Tabelas
                                </button>
                            </div>
                            <div style="font-size: 0.75rem; color: var(--text-secondary); background: rgba(0,0,0,0.1); padding: 0.5rem 1rem; border-radius: 6px;">
                                💡 Dica: Abra o console (F12) e execute <em>diagCarriers()</em> para diagnóstico completo.
                            </div>
                        </div>
                    </td>
                </tr>`;
                return;
            }

            body.innerHTML = carriers.map(c => {
                const config = carrierConfigs[c] || { taxaFixa: 0, gris: 0, icms: 0 };
                const info = carrierInfo[c] || { cnpj: '-', ie: '-', address: '-', city: '-' };
                const safeC = c.replace(/'/g, "\\'");
                const inList = carrierList.includes(c);
                const isActive = window.isCarrierActive(c);

                // v3.16.13: formata data de cadastro
                let dateLabel = '';
                if (info.createdAt) {
                    try {
                        const d = new Date(info.createdAt);
                        dateLabel = `📅 ${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'})}`;
                    } catch(_) { dateLabel = info.createdAt; }
                } else {
                    dateLabel = '<span style="color:var(--accent-warning)">⚠️ sem data de cadastro</span>';
                }

                // Alerta visual se está em carrier_info mas sumiu do carrier_list
                const orphanBadge = !inList
                    ? `<span style="background:rgba(239,68,68,0.15);color:#ef4444;font-size:0.65rem;padding:1px 5px;border-radius:4px;font-weight:700;margin-left:4px;">FORA DA LISTA</span>`
                    : '';

                // Badge de transportadora / embarcação de redespacho (v3.24.4)
                const redespBadge = (info && info.isRedespacho)
                    ? `<span style="background:rgba(245,158,11,0.18);color:#f59e0b;font-size:0.65rem;padding:2px 6px;border-radius:4px;font-weight:700;margin-left:6px;border:1px solid rgba(245,158,11,0.35);" title="Transportadora / Embarcação Fluvial de Redespacho">REDESPACHO</span>`
                    : '';

                // Badge de Status (Ativa / Inativa - v3.25.9)
                const statusBadge = isActive
                    ? `<span class="badge-status-active" style="display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:9999px; font-size:0.72rem; font-weight:700; background:rgba(34,197,94,0.15); color:#22c55e; border:1px solid rgba(34,197,94,0.3);"><span class="material-icons-round" style="font-size:0.9rem;">check_circle</span> ATIVA</span>`
                    : `<span class="badge-status-inactive" style="display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:9999px; font-size:0.72rem; font-weight:700; background:rgba(239,68,68,0.15); color:#ef4444; border:1px solid rgba(239,68,68,0.3);"><span class="material-icons-round" style="font-size:0.9rem;">pause_circle</span> INATIVA</span>`;

                // Botão de Ativar / Desativar com 1 clique (v3.25.9)
                const toggleBtn = isActive
                    ? `<button class="btn btn-secondary" onclick="window.toggleCarrierStatus('${safeC}')" style="padding: 0.35rem 0.65rem; font-size: 0.75rem; background: rgba(239,68,68,0.1); color: #ef4444; border: 1px solid rgba(239,68,68,0.25); display: inline-flex; align-items: center; gap: 4px;" title="Desativar transportadora (não aparecerá em cotações e seleções)">
                        <span class="material-icons-round" style="font-size: 1.05rem;">pause_circle</span> Desativar
                       </button>`
                    : `<button class="btn btn-secondary" onclick="window.toggleCarrierStatus('${safeC}')" style="padding: 0.35rem 0.65rem; font-size: 0.75rem; background: rgba(34,197,94,0.12); color: #22c55e; border: 1px solid rgba(34,197,94,0.3); display: inline-flex; align-items: center; gap: 4px;" title="Reativar transportadora (voltará a aparecer em cotações e seleções)">
                        <span class="material-icons-round" style="font-size: 1.05rem;">play_circle</span> Ativar
                       </button>`;

                const rowStyle = isActive
                    ? 'border-bottom: 2px solid var(--border-color);'
                    : 'border-bottom: 2px solid var(--border-color); background: rgba(148,163,184,0.05); opacity: 0.72;';

                return `
            <tr style="${rowStyle}" data-carrier-name="${safeC}" data-carrier-active="${isActive ? 'true' : 'false'}">
                <td>
                    <div style="font-weight: 700; color: var(--text-primary); display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                        <span>${c}</span>${orphanBadge}${redespBadge}
                    </div>
                    <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">CNPJ: ${info.cnpj}</div>
                    <div style="font-size: 0.7rem; color: var(--text-secondary); margin-top: 1px;">${dateLabel}</div>
                </td>
                <td style="text-align: center;">
                    ${statusBadge}
                </td>
                <td>
                    <input type="number" step="0.01" value="${config.taxaFixa}"
                        id="taxaFixa_${c}" class="form-input" style="padding: 0.4rem; max-width: 100px;">
                </td>
                <td>
                    <input type="number" step="0.01" value="${config.gris}"
                        id="gris_${c}" class="form-input" style="padding: 0.4rem; max-width: 80px;">
                </td>
                <td>
                    <input type="number" step="0.01" value="${config.icms}"
                        id="icms_${c}" class="form-input" style="padding: 0.4rem; max-width: 80px;">
                </td>
                <td>
                    <input type="number" step="0.01" value="${config.valorVolume || 0}"
                        id="valorVolume_${c}" class="form-input" style="padding: 0.4rem; max-width: 80px;">
                </td>
                <td style="text-align: right; display: flex; justify-content: flex-end; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
                    ${toggleBtn}

                    <button class="btn btn-secondary" onclick="window.editCarrier('${safeC}')" style="padding: 0.3rem; min-width: auto; background: rgba(0,123,255,0.1); color: #007bff; border: none;" title="Editar Cadastro">
                        <span class="material-icons-round" style="font-size: 1.2rem;">edit</span>
                    </button>

                    <button class="btn btn-primary" onclick="window.updateCarrierConfig('${safeC}')" style="padding: 0.4rem 0.8rem; font-size: 0.75rem;">
                        SALVAR
                    </button>

                    <button class="btn btn-secondary" onclick="window.removeCarrier('${safeC}')" style="padding: 0.4rem; min-width: auto; background: rgba(255,0,0,0.1); color: var(--accent-danger); border: none;" title="Excluir Definitivamente">
                        <span class="material-icons-round" style="font-size: 1.2rem;">delete_outline</span>
                    </button>
                </td>
            </tr>
            `;
            }).join('');
        };

        // v3.25.9: Filtro de busca na listagem de transportadoras com suporte a Status (Todas/Ativas/Inativas)
        window.filterCarrierConfigs = (q) => {
            const qEl = document.getElementById('searchCarrierConfigs');
            const statusEl = document.getElementById('filterCarrierStatus');
            const term = (q !== undefined && typeof q === 'string' ? q : (qEl ? qEl.value : '')).toUpperCase().trim();
            const statusFilter = statusEl ? statusEl.value : 'all';

            const rows = document.querySelectorAll('#carrierConfigsBody tr');
            rows.forEach(row => {
                const text = row.innerText.toUpperCase();
                const matchesText = !term || text.includes(term);

                const isInactive = row.getAttribute('data-carrier-active') === 'false';
                let matchesStatus = true;
                if (statusFilter === 'active') matchesStatus = !isInactive;
                else if (statusFilter === 'inactive') matchesStatus = isInactive;

                row.style.display = (matchesText && matchesStatus) ? '' : 'none';
            });
        };

        window.removeCarrier = (name) => {
            const hasRules = rules.some(r => r.transportadora === name);
            if (hasRules) {
                alert(`❌ Não é possível excluir "${name}" porque existem tabelas cadastradas para ela. Remova as tabelas primeiro.`);
                return;
            }

            // v3.16.20: Integridade referencial — bloqueia se há despachos com essa transportadora
            if (window._hasDispatchUsing(d => (d.carrier || '') === name)) {
                alert(`❌ Não é possível excluir "${name}": já existem despachos registrados com esta transportadora. O histórico deve ser preservado.`);
                return;
            }

            if (confirm(`Tem certeza que deseja excluir a transportadora "${name}"?`)) {
                // v3.16.14 FIX: remove de TODAS as fontes (carrier_list, configs e info_v2)
                carrierList = carrierList.filter(c => c !== name);
                delete carrierConfigs[name];
                delete carrierInfo[name];   // ← era o que faltava: remove do carrier_info_v2

                // Salva localmente
                Utils.saveRaw('carrier_list',    JSON.stringify(carrierList));
                Utils.saveRaw('carrier_configs', JSON.stringify(carrierConfigs));
                Utils.saveRaw('carrier_info_v2', JSON.stringify(carrierInfo));

                // v3.16.14 FIX: sincroniza com a nuvem — sem isso o carrier voltava após reload
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    Utils.Cloud.save('carrier_list',    carrierList);
                    Utils.Cloud.save('carrier_configs', carrierConfigs);
                    Utils.Cloud.save('carrier_info_v2', carrierInfo);
                }

                renderCarrierConfigs();
                populateCarrierSelect();
                showToast('🗑️ Transportadora removida.');
                if (Utils.writeLog) Utils.writeLog('CARRIER_DELETE', 'Transportadora', `${name} excluída`, { name }, null);
            }
        };


        window.editCarrier = (name) => {
            // Use fallback if info is missing (legacy carriers)
            const info = carrierInfo[name] || {};

            // Populate Form

            document.getElementById('newCarrierName').value = name;
            document.getElementById('newCarrierName').readOnly = true; // Cannot change ID
            document.getElementById('newCarrierCNPJ').value = info.cnpj || '';
            document.getElementById('newCarrierIE').value = info.ie || '';
            document.getElementById('newCarrierAddress').value = info.address || '';
            document.getElementById('newCarrierCity').value = info.city || '';
            document.getElementById('newCarrierReliability').value = info.reliability || '3';
            document.getElementById('newCarrierIsRedespacho').checked = info.isRedespacho === true;
            document.getElementById('newCarrierFreteNegociado').checked = info.freteNegociado === true;
            const ativoEl = document.getElementById('newCarrierAtivo');
            if (ativoEl) ativoEl.checked = (info.ativo !== false);


            // Set Edit Mode
            document.getElementById('editingCarrierMode').value = 'true';

            const btnSubmit = document.getElementById('btnSubmitCarrier');
            btnSubmit.innerHTML = 'ATUALIZAR CADASTRO';
            btnSubmit.classList.remove('btn-primary');
            btnSubmit.classList.add('btn-success');

            document.getElementById('btnCancelEditCarrier').style.display = 'block';

            // Scroll to form
            document.getElementById('formNewCarrier').scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast('✏️ Editando cadastro de transportadora');
        };

        window.resetCarrierForm = () => {
            const form = document.getElementById('formNewCarrier');
            form.reset();
            document.getElementById('newCarrierName').readOnly = false;
            document.getElementById('editingCarrierMode').value = 'false';
            const ativoEl = document.getElementById('newCarrierAtivo');
            if (ativoEl) ativoEl.checked = true;

            const btnSubmit = document.getElementById('btnSubmitCarrier');
            btnSubmit.innerHTML = 'CADASTRAR TRANSPORTADORA';
            btnSubmit.classList.add('btn-primary');
            btnSubmit.classList.remove('btn-success');

            document.getElementById('btnCancelEditCarrier').style.display = 'none';
        }

        function populateCarrierSelect() {
            // v3.24.6: Garante que parceiros de redespacho (como EMBARCACAO BOM JESUS) estejam cadastrados
            const defaultKnownPartners = ['EMBARCACAO BOM JESUS', 'EMBARCACAO RITA HELENA'];
            let partnersUpdated = false;
            defaultKnownPartners.forEach(p => {
                if (!carrierList.includes(p)) {
                    carrierList.push(p);
                    partnersUpdated = true;
                }
                if (!carrierInfo[p]) {
                    carrierInfo[p] = {
                        cnpj: '-',
                        ie: '-',
                        address: 'Trapiche / Porto Fluvial',
                        city: 'BREVES - PA',
                        reliability: 3,
                        isRedespacho: true,
                        freteNegociado: false,
                        createdAt: new Date().toISOString()
                    };
                    partnersUpdated = true;
                } else if (carrierInfo[p].isRedespacho !== true) {
                    carrierInfo[p].isRedespacho = true;
                    partnersUpdated = true;
                }
            });
            if (partnersUpdated) {
                carrierList.sort();
                Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                Utils.saveRaw('carrier_info_v2', JSON.stringify(carrierInfo));
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    Utils.Cloud.save('carrier_list', carrierList);
                    Utils.Cloud.save('carrier_info_v2', carrierInfo);
                }
            }

            // Now populates datalist instead of select
            const datalist = document.getElementById('carrierList');
            const input = document.getElementById('ruleCarrier');
            if (datalist) {
                datalist.innerHTML = carrierList.filter(c => !window.isCarrierActive || window.isCarrierActive(c)).sort().map(c => `<option value="${c}">`).join('');
            }
            populateRedispatchSelect();

            // Add Input Listener for Validation (if not added yet)
            if (input && !input.dataset.validationListener) {
                input.dataset.validationListener = 'true';
                input.addEventListener('input', () => {
                    validateRuleCarrierInput();
                });
                input.addEventListener('blur', () => {
                    validateRuleCarrierInput();
                });
            }
        }
        window.populateCarrierSelect = populateCarrierSelect;
        window.populateRedispatchSelect = populateRedispatchSelect;

        function populateRedispatchSelect() {
            const select = document.getElementById('ruleRedispatch');
            if (!select) return;

            // Save current selection if exists
            const currentVal = select.value;

            // Filter ONLY carriers formally registered with isRedespacho === true and currently active (v3.25.9)
            const redespachoCarriers = carrierList.filter(c => {
                const info = carrierInfo[c];
                const isActive = !window.isCarrierActive || window.isCarrierActive(c);
                return info && info.isRedespacho === true && isActive;
            }).sort();

            let optionsHtml = '<option value="">Sem Redespacho</option>';
            if (redespachoCarriers.length === 0) {
                optionsHtml += '<option value="" disabled>⚠️ Nenhuma transportadora cadastrada com opção "É Transportadora de Redespacho?"</option>';
            } else {
                redespachoCarriers.forEach(c => {
                    optionsHtml += `<option value="${c}">${c}</option>`;
                });
            }

            select.innerHTML = optionsHtml;
            if (currentVal && redespachoCarriers.includes(currentVal)) {
                select.value = currentVal;
            } else {
                select.value = "";
            }
        }


        function validateRuleCarrierInput() {
            const input = document.getElementById('ruleCarrier');
            const errorMsg = document.getElementById('carrierErrorAlert');
            if (!input || !errorMsg) return false;

            const val = input.value.trim().toUpperCase();
            if (!val) {
                errorMsg.style.display = 'none';
                input.setCustomValidity('');
                return false;
            }

            if (carrierList.includes(val)) {
                errorMsg.style.display = 'none';
                input.setCustomValidity(''); // Valid
                return true;
            } else {
                errorMsg.style.display = 'block';
                input.setCustomValidity('Transportadora não cadastrada'); // Prevents submit
                return false;
            }
        }

        function populateCityDatalist() {
            const dl = document.getElementById('cityList');
            if (!dl) return;

            // Extract unique cities from existing rules
            const cities = [...new Set(rules.map(r => r.cidade ? r.cidade.trim().toUpperCase() : ''))].filter(c => c).sort();

            dl.innerHTML = cities.map(city => `<option value="${city}">`).join('');
        }

        const formNewCarrier = document.getElementById('formNewCarrier');
        if (formNewCarrier) {
            const btnCancel = document.getElementById('btnCancelEditCarrier');
            if (btnCancel) {
                btnCancel.addEventListener('click', () => {
                    window.resetCarrierForm();
                });
            }

            // Botão de busca por CNPJ
            const btnSearchCNPJ = document.getElementById('btnSearchCarrierCNPJ');
            if (btnSearchCNPJ && window.CNPJLookup) {
                btnSearchCNPJ.addEventListener('click', () => {
                    const cnpjInput = document.getElementById('newCarrierCNPJ');
                    const cnpj = cnpjInput.value.trim();

                    if (cnpj && window.CNPJLookup.isValidFormat(cnpj)) {
                        // Buscar diretamente se já tem CNPJ válido
                        btnSearchCNPJ.disabled = true;
                        btnSearchCNPJ.innerHTML = '⏳';

                        window.CNPJLookup.lookup(cnpj).then(data => {
                            // Preencher formulário
                            document.getElementById('newCarrierName').value = data.nomeFantasia || data.razaoSocial;
                            document.getElementById('newCarrierCNPJ').value = data.cnpj;
                            document.getElementById('newCarrierAddress').value =
                                `${data.logradouro}${data.numero ? ', ' + data.numero : ''}${data.complemento ? ' - ' + data.complemento : ''} - ${data.bairro}`;
                            document.getElementById('newCarrierCity').value = `${data.cidade} - ${data.uf}`;

                            showToast(`✅ Dados carregados: ${data.nomeFantasia || data.razaoSocial}`);
                        }).catch(err => {
                            showToast(`❌ ${err.message}`);
                        }).finally(() => {
                            btnSearchCNPJ.disabled = false;
                            btnSearchCNPJ.innerHTML = '🔍 Buscar';
                        });
                    } else {
                        // Abrir modal de busca
                        window.CNPJLookup.showLookupModal((data) => {
                            // Preencher formulário com dados selecionados
                            document.getElementById('newCarrierName').value = data.nomeFantasia || data.razaoSocial;
                            document.getElementById('newCarrierCNPJ').value = data.cnpj;
                            document.getElementById('newCarrierAddress').value =
                                `${data.logradouro}${data.numero ? ', ' + data.numero : ''}${data.complemento ? ' - ' + data.complemento : ''} - ${data.bairro}`;
                            document.getElementById('newCarrierCity').value = `${data.cidade} - ${data.uf}`;

                            showToast(`✅ Dados preenchidos: ${data.nomeFantasia || data.razaoSocial}`);
                        }, 'Buscar Transportadora por CNPJ');
                    }
                });
            }

            formNewCarrier.addEventListener('submit', (e) => {
                e.preventDefault();
                const isEditing = document.getElementById('editingCarrierMode').value === 'true';

                const nameInput = document.getElementById('newCarrierName');
                const cnpjInput = document.getElementById('newCarrierCNPJ');
                const ieInput = document.getElementById('newCarrierIE');
                const addrInput = document.getElementById('newCarrierAddress');
                const cityInput = document.getElementById('newCarrierCity');
                const isRedespachoInput = document.getElementById('newCarrierIsRedespacho');
                const reliabilityInput = document.getElementById('newCarrierReliability');

                const name = nameInput.value.trim().toUpperCase();

                if (!name) return;

                if (!isEditing && carrierList.includes(name)) {
                    alert('Esta transportadora já está cadastrada.');
                    return;
                }

                if (!isEditing) {
                    carrierList.push(name);
                }

                const freteNegociadoInput = document.getElementById('newCarrierFreteNegociado');
                const ativoInput = document.getElementById('newCarrierAtivo');
                const isAtivo = ativoInput ? ativoInput.checked : true;

                // v3.16.13: preserva createdAt existente na edição, cria novo timestamp no cadastro
                const existingCreatedAt = (carrierInfo[name] && carrierInfo[name].createdAt) || null;
                carrierInfo[name] = {
                    cnpj: cnpjInput.value.trim() || '-',
                    ie: ieInput.value.trim() || '-',
                    address: addrInput.value.trim() || '-',
                    city: cityInput.value.trim() || '-',
                    reliability: parseInt(reliabilityInput.value) || 3,
                    isRedespacho: isRedespachoInput ? isRedespachoInput.checked : false,
                    freteNegociado: freteNegociadoInput ? freteNegociadoInput.checked : false,
                    ativo: isAtivo,
                    createdAt: existingCreatedAt || new Date().toISOString(),
                    updatedAt: new Date().toISOString()
                };

                if (!carrierConfigs[name]) carrierConfigs[name] = { taxaFixa: 0, gris: 0, icms: 0, valorVolume: 0 };
                carrierConfigs[name].ativo = isAtivo;

                Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                Utils.saveRaw('carrier_info_v2', JSON.stringify(carrierInfo));
                // v3.14.13: Sincroniza carrier_info_v2 na nuvem para que isRedespacho persista entre browsers
                if (Utils.Cloud && Utils.Cloud.hasTenant()) {
                    Utils.Cloud.save('carrier_info_v2', carrierInfo);
                    Utils.Cloud.save('carrier_list', carrierList);
                }

                window.resetCarrierForm();
                renderCarrierConfigs();
                populateCarrierSelect();
                showToast(isEditing ? '✅ Cadastro atualizado!' : '✅ Transportadora cadastrada com sucesso!');
            });
        }



        // --- COMPANY DATA LOGIC ---
        window.toggleCompanyEdit = (enable) => {
            const inputs = ['compName', 'compCNPJ', 'compAddress'];
            inputs.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.disabled = !enable;
            });

            const btnEdit = document.getElementById('btnEditCompany');
            const btnSave = document.getElementById('btnSaveCompany');

            if (enable) {
                if (btnEdit) btnEdit.style.display = 'none';
                if (btnSave) btnSave.style.display = 'block';
            } else {
                if (btnEdit) btnEdit.style.display = 'block';
                if (btnSave) btnSave.style.display = 'none';
            }
        };

        const formCompanyData = document.getElementById('formCompanyData');
        if (formCompanyData) {
            // Load initial
            const currentComp = Utils.getStorage('company_data');
            if (currentComp.name) document.getElementById('compName').value = currentComp.name;
            if (currentComp.cnpj) document.getElementById('compCNPJ').value = currentComp.cnpj;
            if (currentComp.address) document.getElementById('compAddress').value = currentComp.address;

            // If data exists, lock it
            if (currentComp.name && currentComp.name.length > 2) {
                window.toggleCompanyEdit(false);
            } else {
                window.toggleCompanyEdit(true);
            }

            formCompanyData.addEventListener('submit', (e) => {
                e.preventDefault();
                const data = {
                    name: document.getElementById('compName').value.trim(),
                    cnpj: document.getElementById('compCNPJ').value.trim(),
                    address: document.getElementById('compAddress').value.trim(),
                };
                Utils.saveRaw('company_data', JSON.stringify(data));
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('COMPANY_CONFIG_EDIT', 'Config. Empresa', `Dados da empresa atualizados: ${data.name || ''}`, null, data);
                showToast('✅ Dados da empresa salvos!');
                window.toggleCompanyEdit(false); // Lock again
            });
        }

        window.updateCarrierConfig = (carrier) => {
            const taxaFixa = parseFloat(document.getElementById(`taxaFixa_${carrier}`).value) || 0;
            const gris = parseFloat(document.getElementById(`gris_${carrier}`).value) || 0;
            const icms = parseFloat(document.getElementById(`icms_${carrier}`).value) || 0;
            const valorVolume = parseFloat(document.getElementById(`valorVolume_${carrier}`).value) || 0;

            // ── AUDIT LOG: captura estado anterior ──
            const _cfgBefore = carrierConfigs[carrier] ? { ...carrierConfigs[carrier] } : { taxaFixa: 0, gris: 0, icms: 0, valorVolume: 0 };
            const _cfgAfter  = { taxaFixa, gris, icms, valorVolume };

            carrierConfigs[carrier] = _cfgAfter;
            Utils.saveRaw('carrier_configs', JSON.stringify(carrierConfigs));

            // ENSURE carrier is in permanent list (v1.7.1 fix)
            if (!carrierList.includes(carrier)) {
                carrierList.push(carrier);
                carrierList.sort();
                Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                console.log(`✅ Transportadora ${carrier} adicionada permanentemente à lista`);

                // Save to cloud
                if (Utils.Cloud && Utils.Cloud.save) {
                    Utils.Cloud.save('carrier_list', carrierList);
                }
            }

            showToast(`✅ Configuração de ${carrier} salva!`);

            // ── AUDIT LOG ──
            const _cfgDiff = Object.keys(_cfgAfter).filter(k => _cfgAfter[k] !== _cfgBefore[k]).map(k => `${k}: ${_cfgBefore[k]} → ${_cfgAfter[k]}`).join(' | ');
            if (Utils.writeLog) Utils.writeLog(
                'CARRIER_CONFIG_EDIT', 'Config. Transportadora',
                `${carrier}${_cfgDiff ? ' — ' + _cfgDiff : ' — sem alterações'}`,
                _cfgBefore, _cfgAfter
            );
        };


        window.updateRuleFilter = (field, val) => {
            window.rulesFilters[field] = val;
            renderRulesList();
        };

        window.setActiveCarrier = (carrier) => {
            activeCarrier = carrier;
            renderRulesList();
        };

        window.editRule = (index) => {
            const r = rules[index];
            if (!r) {
                console.error('Regra não encontrada para o índice:', index);
                return;
            }

            console.log('Editando regra:', r);

            document.getElementById('editingRuleIndex').value = index;
            document.getElementById('ruleCarrier').value = r.transportadora; // Ensure populates correctly
            // Trigger change event if needed for dependencies, though select usually doesn't need it

            document.getElementById('ruleCity').value = r.cidade;
            document.getElementById('ruleRedispatchCity').value = r.cidadeRedespacho || '';
            document.getElementById('rulePercent').value = r.percentual;

            document.getElementById('ruleMin').value = r.minimo;
            document.getElementById('ruleWeightLimit').value = r.limitePeso;
            document.getElementById('ruleExcess').value = r.valorExcedente;
            // v3.18.0: campos separados TDA e Taxa por Volume (compat legado pedagio+taxaFixaPorVolume)
            const _eTDA = (r.taxaTDA != null) ? r.taxaTDA : (r.taxaFixaPorVolume ? 0 : (r.pedagio || 0));
            const _eVol = (r.taxaVolume != null) ? r.taxaVolume : (r.taxaFixaPorVolume ? (r.pedagio || 0) : 0);
            const elTDA = document.getElementById('ruleTaxaTDA');
            const elVol = document.getElementById('ruleTaxaVolume');
            if (elTDA) elTDA.value = _eTDA || '';
            if (elVol) elVol.value = _eVol || '';
            // v3.24.5: Se a regra possui redespacho que não está no select (pois não foi cadastrado como redespacho):
            const redespSelect = document.getElementById('ruleRedispatch');
            if (r.redespacho && r.redespacho !== '-') {
                const optExists = Array.from(redespSelect.options).some(o => o.value === r.redespacho);
                if (!optExists) {
                    const opt = document.createElement('option');
                    opt.value = r.redespacho;
                    opt.textContent = `⚠️ ${r.redespacho} (SEM CADASTRO DE REDESPACHO)`;
                    opt.style.color = '#ef4444';
                    redespSelect.appendChild(opt);
                }
            }
            redespSelect.value = r.redespacho || '';
            document.getElementById('ruleRedispatchPercent').value = r.percentualRedespacho || '';
            document.getElementById('ruleRedispatchMin').value = r.minimoRedespacho || '';
            document.getElementById('ruleLeadTime').value = (r.leadTime || '').replace(/^D\+/i, '');


            // v3.17.7: Carrega schedule builder com diasHorarios salvo
            window._loadScheduleFromData(r.diasHorarios || []);

            // UI Feedback
            const form = document.getElementById('formNewRule');
            const submitBtn = document.getElementById('btnSubmitRule');
            const cancelBtn = document.getElementById('btnCancelEdit');

            submitBtn.innerHTML = '<span class="material-icons-round">save</span> ATUALIZAR TABELA';
            submitBtn.classList.remove('btn-primary');
            submitBtn.classList.add('btn-success'); // Make it green or distinct

            cancelBtn.style.display = 'block';

            form.style.backgroundColor = 'rgba(var(--primary-rgb), 0.05)';
            form.style.border = '1px dashed var(--primary-color)';
            form.style.padding = '1rem';
            form.style.borderRadius = '8px';

            form.scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast('✏️ Modo de Edição Ativado');
        };

        const btnCancelEdit = document.getElementById('btnCancelEdit');
        if (btnCancelEdit) {
            btnCancelEdit.addEventListener('click', () => resetRuleForm());
        }

        function resetRuleForm() {
            const form = document.getElementById('formNewRule');
            form.reset();
            document.getElementById('editingRuleIndex').value = '-1';

            // Limpa o schedule builder
            window._loadScheduleFromData([]);

            // v3.18.0: limpa campos TDA e Taxa por Volume
            const _rTDAel = document.getElementById('ruleTaxaTDA');
            const _rVOLel = document.getElementById('ruleTaxaVolume');
            if (_rTDAel) _rTDAel.value = '';
            if (_rVOLel) _rVOLel.value = '';

            const submitBtn = document.getElementById('btnSubmitRule');
            submitBtn.innerHTML = 'SALVAR TABELA';
            submitBtn.classList.add('btn-primary');
            submitBtn.classList.remove('btn-success');

            document.getElementById('btnCancelEdit').style.display = 'none';

            // Reset UI styles
            form.style.backgroundColor = 'transparent';
            form.style.border = 'none';
            form.style.padding = '0';
        }

        window.deleteRule = (index) => {
            const rule = rules[index];
            if (!rule) return;

            // v3.16.20: Integridade referencial — bloqueia se há despachos para essa rota
            if (window._hasDispatchUsing(d =>
                (d.carrier || '') === rule.transportadora &&
                (d.city   || '') === rule.cidade
            )) {
                showToast(`❌ Não é possível excluir a tabela ${rule.transportadora} → ${rule.cidade}: já existem despachos registrados para esta rota. O histórico deve ser preservado.`, 'error');
                return;
            }

            if (!confirm('Tem certeza que deseja excluir esta tabela?')) return;
            const _deletedRule = { ...rules[index] };
            rules.splice(index, 1);
            Utils.saveRaw('freight_tables', JSON.stringify(rules));
            renderRulesList();
            showToast('🗑️ Tabela removida com sucesso');

            // ── AUDIT LOG ──
            if (Utils.writeLog) Utils.writeLog(
                'FREIGHT_TABLE_DELETE', 'Tabela de Frete',
                `${_deletedRule.transportadora} / ${_deletedRule.cidade} — Regra excluída (${_deletedRule.percentual}%, mín. ${Utils.formatCurrency(_deletedRule.minimo)})`,
                _deletedRule, null
            );
        };

        // v3.18.0: toggle handler removido (campos TDA e Vol são independentes)

        const formNewRule = document.getElementById('formNewRule');
        if (formNewRule) {
            // --- NEW CITY ALERT LISTENER ---
            const inputRuleCity = document.getElementById('ruleCity');
            const alertNewCity = document.getElementById('cityNewAlert');

            if (inputRuleCity && alertNewCity) {
                inputRuleCity.addEventListener('input', () => {
                    const val = inputRuleCity.value.trim().toUpperCase();
                    const dl = document.getElementById('cityList');
                    if (!dl) return;

                    const options = Array.from(dl.options).map(o => o.value);

                    if (val && !options.includes(val)) {
                        alertNewCity.style.display = 'block';
                        alertNewCity.innerHTML = `<span class="material-icons-round" style="font-size: 0.8rem; vertical-align: middle;">add_circle</span> Nova cidade: <strong>${val}</strong> será cadastrada.`;
                    } else {
                        alertNewCity.style.display = 'none';
                    }
                });
            }

            formNewRule.addEventListener('submit', (e) => {
                if (!validateRuleCarrierInput()) {
                    e.preventDefault();
                    document.getElementById('ruleCarrier').focus();
                    showToast('⚠️ Transportadora inválida!');
                    return;
                }

                // v3.24.5: Validação obrigatória e estrita de Redespacho
                const redespachoVal = window.normalizeText(document.getElementById('ruleRedispatch').value).toUpperCase().trim();
                if (redespachoVal && redespachoVal !== '-' && redespachoVal !== '') {
                    const isRegistered = carrierList.includes(redespachoVal);
                    const isRedespFlagged = carrierInfo[redespachoVal] && carrierInfo[redespachoVal].isRedespacho === true;
                    if (!isRegistered || !isRedespFlagged) {
                        e.preventDefault();
                        document.getElementById('ruleRedispatch').focus();
                        alert(`❌ Não é permitido vincular redespacho sem cadastro prévio!\n\nA transportadora "${redespachoVal}" não pode ser vinculada como redespacho porque não possui cadastro no sistema com a opção "É Transportadora de Redespacho?" ativada.\n\nPor favor, acesse o menu "Cadastro Transportadora", realize o cadastro (ou edite o existente marcando a caixinha "É Transportadora de Redespacho?") para então poder selecioná-la aqui.`);
                        return;
                    }
                }
                e.preventDefault();
                const editIdx = parseInt(document.getElementById('editingRuleIndex').value);
                // ── AUDIT LOG: captura estado anterior ──
                const _ruleBefore = editIdx > -1 ? { ...rules[editIdx] } : null;

                const newRule = {
                    transportadora: window.normalizeText(document.getElementById('ruleCarrier').value).toUpperCase(),
                    cidade: window.normalizeText(document.getElementById('ruleCity').value).toUpperCase(),
                    cidadeRedespacho: window.normalizeText(document.getElementById('ruleRedispatchCity').value).toUpperCase(),
                    percentual: parseFloat(document.getElementById('rulePercent').value),

                    minimo: parseFloat(document.getElementById('ruleMin').value),
                    limitePeso: parseFloat(document.getElementById('ruleWeightLimit').value),
                    valorExcedente: parseFloat(document.getElementById('ruleExcess').value),
                    taxaTDA: parseFloat(document.getElementById('ruleTaxaTDA')?.value) || 0,
                    taxaVolume: parseFloat(document.getElementById('ruleTaxaVolume')?.value) || 0,
                    redespacho: window.normalizeText(document.getElementById('ruleRedispatch').value),
                    percentualRedespacho: parseFloat(document.getElementById('ruleRedispatchPercent').value) || 0,
                    minimoRedespacho: parseFloat(document.getElementById('ruleRedispatchMin').value) || 0,
                    leadTime: (() => {

                        const val = document.getElementById('ruleLeadTime').value.trim();
                        if (!val) return '';
                        return val.toUpperCase().startsWith('D+') ? val.toUpperCase() : 'D+' + val.toUpperCase();
                    })(),
                    // v3.17.7: Lê do schedule builder
                    diasHorarios: (() => {
                        const arr = window._getScheduleAsArray ? window._getScheduleAsArray() : [];
                        return arr.length > 0 ? arr : undefined;
                    })(),
                    horarios: (() => {
                        const arr = window._getScheduleAsArray ? window._getScheduleAsArray() : [];
                        if (arr.length === 0) return '';
                        return [...new Set(arr.flatMap(e => e.times))].sort().join(' | ');
                    })()
                };

                if (editIdx > -1) {
                    rules[editIdx] = newRule;
                    showToast('✅ Tabela atualizada com sucesso!');
                } else {
                    rules.unshift(newRule);
                    showToast('✅ Tabela cadastrada com sucesso!');
                }

                // ── AUDIT LOG ──
                if (Utils.writeLog) {
                    const _isEdit = editIdx > -1;
                    let _desc = `${newRule.transportadora} / ${newRule.cidade}`;
                    if (_isEdit && _ruleBefore) {
                        const _diffs = ['percentual','minimo','pedagio','minimoRedespacho'].filter(k => String(newRule[k]) !== String(_ruleBefore[k])).map(k => `${k}: ${_ruleBefore[k]} → ${newRule[k]}`);
                        _desc += _diffs.length ? ' — ' + _diffs.join(' | ') : ' — sem alterações numéricas';
                    } else {
                        _desc += ` — Nova regra (${newRule.percentual}%, mín. ${Utils.formatCurrency(newRule.minimo)})`;
                    }
                    Utils.writeLog(
                        _isEdit ? 'FREIGHT_TABLE_EDIT' : 'FREIGHT_TABLE_CREATE',
                        'Tabela de Frete', _desc, _ruleBefore, newRule
                    );
                }

                // ENSURE carrier is in permanent list (v1.7.1 fix)
                const carrierName = newRule.transportadora;
                if (!carrierList.includes(carrierName)) {
                    carrierList.push(carrierName);
                    carrierList.sort();
                    Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                    console.log(`✅ Transportadora ${carrierName} adicionada permanentemente à lista (via regra de frete)`);

                    // Save to cloud
                    if (Utils.Cloud && Utils.Cloud.save) {
                        Utils.Cloud.save('carrier_list', carrierList);
                    }
                }

                activeCarrier = newRule.transportadora;
                Utils.saveRaw('freight_tables', JSON.stringify(rules));
                // ── Sync cloud: garante que fix_viopex e outros tools leiam as regras atualizadas ──
                if (Utils.Cloud && Utils.Cloud.save) {
                    Utils.Cloud.save('freight_tables', rules);
                    console.log('☁️ freight_tables sincronizado com cloud (', rules.length, 'regras )');
                }
                renderRulesList();
                resetRuleForm();
            });
        }

        const btnSyncData = document.getElementById('btnSyncData');
        const fileRulesInput = document.getElementById('fileRules');

        if (btnSyncData && fileRulesInput) {
            // Remover handler antigo e resetar input
            fileRulesInput.value = '';

            // Botão Importar abre o seletor de arquivo
            btnSyncData.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                console.log('🔘 Botão Importar clicado');
                fileRulesInput.value = ''; // Limpar seleção anterior
                fileRulesInput.click();
            };

            // Handler para importação de CSV / Excel (.xlsx, .xls)
            fileRulesInput.onchange = (e) => {
                const file = e.target.files[0];
                console.log('📂 Evento change disparado, arquivo:', file);
                if (!file) { console.log('⚠️ Nenhum arquivo na seleção'); return; }

                const isExcel = /\.(xlsx|xls)$/i.test(file.name);

                const reader = new FileReader();
                reader.onload = (event) => {
                    try {
                        let lines = [];
                        let separator = ';';

                        if (isExcel) {
                            // ── Excel: usa biblioteca XLSX ──────────────────────────────────
                            if (typeof XLSX === 'undefined') {
                                showToast('❌ Biblioteca XLSX não carregada. Tente CSV.');
                                return;
                            }
                            const data = new Uint8Array(event.target.result);
                            const workbook = XLSX.read(data, { type: 'array' });
                            const sheet = workbook.Sheets[workbook.SheetNames[0]];
                            // Converte para array de arrays (raw=false → valores formatados como string)
                            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
                            // Serializa como CSV com tab para reuso do restante do código
                            separator = '\t';
                            lines = rows
                                .filter(r => r.some(c => String(c).trim() !== ''))
                                .map(r => r.map(c => String(c ?? '').trim()).join('\t'));
                            console.log(`📊 Excel lido: ${lines.length} linhas, ${rows[0]?.length || 0} colunas`);
                        } else {
                            // ── CSV: lê como texto ──────────────────────────────────────────
                            let csvContent = event.target.result;
                            csvContent = csvContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
                            lines = csvContent.split('\n').filter(l => l.trim());
                            // Detectar separador
                            const firstLine = lines[0] || '';
                            if (firstLine.split(';').length < 3) {
                                if (firstLine.split(',').length >= 3) separator = ',';
                                else if (firstLine.split('\t').length >= 3) separator = '\t';
                            }
                            console.log('📄 CSV - Linhas:', lines.length, '| Separador:', separator === '\t' ? 'TAB' : separator);
                        }

                        const lines_COMPAT = lines; // alias mantido para compatibilidade
                        // separator já definido corretamente no bloco acima (CSV ou Excel)

                        if (lines.length < 2) {
                            showToast('❌ Arquivo vazio ou sem dados válidos (menos de 2 linhas)');
                            return;
                        }

                        // Normalizar headers (remover acentos, BOM, aspas)
                        const normalizeStr = (s) => s.trim()
                            .toLowerCase()
                            .replace(/"/g, '')
                            .replace(/^\ufeff/, '')
                            .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

                        const firstLine = lines[0]; // primeira linha = cabeçalho
                        const headers = firstLine.split(separator).map(normalizeStr);
                        console.log('📥 Headers detectados:', headers);

                        // Função para encontrar coluna
                        const findCol = (...patterns) => {
                            for (const pattern of patterns) {
                                const idx = headers.findIndex(h => h.includes(pattern));
                                if (idx !== -1) return idx;
                            }
                            return -1;
                        };

                        // Mapear índices das colunas — aceita múltiplas variações de cabeçalho
                        // (Ex: 'Mín.', 'Min.', 'Mínimo', 'Frete Min' → tudo mapeia para minimo)
                        const colMap = {
                            transportadora: findCol('transportadora', 'transp'),
                            cidade: headers.findIndex(h =>
                                h.includes('cidade') &&
                                !h.includes('redesp') && !h.includes('bairro')
                            ),
                            percentual: findCol('percentual', 'percentua', '% frete', '% ', 'perc', 'percent'),
                            // ↓ Aceita: 'Mínimo', 'Min.', 'Mín.', 'Frete Min', 'Vlr Min', 'Valor Min'
                            minimo: headers.findIndex(h =>
                                (h.includes('minimo') || h.includes('min.') ||
                                 h.includes('frete min') || h.includes('vlr min') ||
                                 h.includes('vir min') || h.includes('valor min') ||
                                 h === 'min' || h.startsWith('min '))
                                && !h.includes('redesp') && !h.includes('rede')
                            ),
                            // ↓ Aceita: 'Limite Peso', 'Lim. Peso', 'Lim Peso', 'Peso Lim', 'Peso'
                            limitePeso: headers.findIndex(h =>
                                h.includes('limite peso') || h.includes('lim. peso') ||
                                h.includes('lim peso') || h.includes('peso lim') ||
                                (h.includes('peso') && !h.includes('exce'))
                            ),
                            // ↓ Aceita: 'Valor Excedente', 'Vir Exc.', 'Vlr Exc', 'Vir Kg', 'Vlr Kg', 'Excedente'
                            valorExcedente: headers.findIndex(h =>
                                h.includes('valor exce') || h.includes('excedente') ||
                                h.includes('valor kg') || h.includes('vlr kg') ||
                                h.includes('vir kg') || h.includes('vir exc') ||
                                h.includes('vlr exc') || h === 'exc'
                            ),
                            pedagio: findCol('pedagio', 'taxa fixa', 'taxa', 'toll'),
                            cidadeRedespacho: headers.findIndex(h =>
                                h.includes('cidade') && h.includes('redesp')
                            ),
                            redespacho: headers.findIndex(h =>
                                h.includes('transp') && h.includes('redesp')
                            ),
                            percentualRedespacho: findCol('% red', '%red', '% redesp', 'perc red'),
                            minimoRedespacho: findCol('min. rede', 'min rede', 'min. redesp', 'min redesp', 'min red'),
                            leadTime: findCol('prazo', 'lead', 'd+'),
                            horarios: findCol('horarios', 'horario', 'hora')
                        };

                        console.log('📊 Mapeamento de colunas:', colMap);

                        // ── Avisos para colunas críticas não detectadas ───────────────────
                        const unmapped = [];
                        if (colMap.minimo === -1)        unmapped.push('Frete Mínimo ("Mínimo", "Min.", "Frete Min")');
                        if (colMap.percentual === -1)    unmapped.push('% Frete ("Percentual", "% Frete", "Perc")');
                        if (colMap.valorExcedente === -1) unmapped.push('Valor Excedente ("Excedente", "Vir Exc.", "Vlr Kg")');
                        if (unmapped.length > 0) {
                            const msg = '⚠️ Colunas não detectadas — serão importadas como 0:\n' + unmapped.join('\n');
                            console.warn(msg);
                            showToast(`⚠️ Colunas não mapeadas: ${unmapped.join(', ')} — verifique os cabeçalhos do arquivo`);
                        }

                        // Validar colunas essenciais
                        if (colMap.transportadora === -1 || colMap.cidade === -1) {
                            showToast('❌ Colunas "Transportadora" e/ou "Cidade" não encontradas no CSV');
                            console.error('Headers encontrados:', headers);
                            console.log('Primeira linha de dados:', lines[1]);
                            return;
                        }

                        const parseNum = (val) => {
                            if (!val || val === undefined) return 0;
                            const str = String(val).trim();
                            return parseFloat(str.replace(',', '.').replace(/[^\d.-]/g, '')) || 0;
                        };

                        // Função para remover acentos e caracteres corrompidos
                        const removeAccents = (str) => {
                            if (!str) return '';

                            // Mapa de substituição para caracteres acentuados (português)
                            const accentMap = {
                                'á': 'a', 'à': 'a', 'ã': 'a', 'â': 'a', 'ä': 'a',
                                'Á': 'A', 'À': 'A', 'Ã': 'A', 'Â': 'A', 'Ä': 'A',
                                'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
                                'É': 'E', 'È': 'E', 'Ê': 'E', 'Ë': 'E',
                                'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
                                'Í': 'I', 'Ì': 'I', 'Î': 'I', 'Ï': 'I',
                                'ó': 'o', 'ò': 'o', 'õ': 'o', 'ô': 'o', 'ö': 'o',
                                'Ó': 'O', 'Ò': 'O', 'Õ': 'O', 'Ô': 'O', 'Ö': 'O',
                                'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
                                'Ú': 'U', 'Ù': 'U', 'Û': 'U', 'Ü': 'U',
                                'ç': 'c', 'Ç': 'C',
                                'ñ': 'n', 'Ñ': 'N'
                            };

                            // Primeiro aplica o mapa de substituição
                            let result = '';
                            for (let char of str) {
                                result += accentMap[char] || char;
                            }

                            // Depois tenta normalizar acentos que não estavam no mapa
                            result = result.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

                            // Remove caracteres não-imprimíveis e corrompidos, mas mantém espaços e pontuação básica
                            result = result.replace(/[^\x20-\x7E]/g, '');

                            return result.trim();
                        };

                        const getValue = (values, idx) => {
                            if (idx === -1 || idx >= values.length) return '';
                            let val = (values[idx] || '').trim().replace(/"/g, '');
                            // Remover acentos e caracteres corrompidos para padronizar
                            return removeAccents(val);
                        };

                        const newRules = [];
                        const newCarriers = new Set();

                        let skippedRows = 0;
                        for (let i = 1; i < lines.length; i++) {
                            const values = lines[i].split(separator);

                            const transportadora = getValue(values, colMap.transportadora).toUpperCase();
                            const cidade = getValue(values, colMap.cidade).toUpperCase();

                            if (!transportadora || !cidade) {
                                skippedRows++;
                                continue;
                            }

                            newCarriers.add(transportadora);

                            newRules.push({
                                transportadora,
                                cidade,
                                percentual: parseNum(getValue(values, colMap.percentual)),
                                minimo: parseNum(getValue(values, colMap.minimo)),
                                limitePeso: parseNum(getValue(values, colMap.limitePeso)),
                                valorExcedente: parseNum(getValue(values, colMap.valorExcedente)),
                                redespacho: getValue(values, colMap.redespacho),
                                horarios: getValue(values, colMap.horarios),
                                leadTime: getValue(values, colMap.leadTime),
                                percentualRedespacho: parseNum(getValue(values, colMap.percentualRedespacho)),
                                minimoRedespacho: parseNum(getValue(values, colMap.minimoRedespacho)),
                                pedagio: parseNum(getValue(values, colMap.pedagio)),
                                cidadeRedespacho: getValue(values, colMap.cidadeRedespacho)
                            });
                        }

                        console.log(`✅ Processadas ${newRules.length} regras, ${skippedRows} linhas ignoradas`);

                        if (newRules.length === 0) {
                            showToast('❌ Nenhuma tabela válida encontrada no CSV. Verifique o formato.');
                            console.log('Primeira linha de dados:', lines[1]);
                            return;
                        }

                        // v3.24.5: Validação obrigatória de Redespacho na importação
                        const unapprovedRedesp = new Set();
                        newRules.forEach(rule => {
                            if (rule.redespacho && rule.redespacho !== '-' && String(rule.redespacho).trim() !== '') {
                                const rName = String(rule.redespacho).toUpperCase().trim();
                                const isReg = carrierList.includes(rName);
                                const isFlagged = carrierInfo[rName] && carrierInfo[rName].isRedespacho === true;
                                if (!isReg || !isFlagged) {
                                    unapprovedRedesp.add(rName);
                                }
                            }
                        });

                        if (unapprovedRedesp.size > 0) {
                            const listStr = Array.from(unapprovedRedesp).join(', ');
                            alert(`❌ Importação Bloqueada!\n\nAs seguintes transportadoras de redespacho informadas no arquivo NÃO estão cadastradas como Transportadora de Redespacho no sistema:\n\n• ${listStr}\n\nConforme a regra do sistema, não é permitido nomear transportadoras de redespacho sem cadastro prévio.\n\nPor favor, acesse o menu "Cadastro Transportadora", cadastre cada uma delas marcando a opção "É Transportadora de Redespacho?" e repita a importação.`);
                            return;
                        }

                        // Confirmar importação (sem opção de substituir)
                        const existingCount = rules.length;

                        const confirmMsg = existingCount > 0
                            ? `📦 Encontradas ${newRules.length} tabelas de ${newCarriers.size} transportadoras.\n\n` +
                            `Você já tem ${existingCount} tabelas cadastradas.\n\n` +
                            `A importação irá:\n` +
                            `• ADICIONAR novas cidades/transportadoras\n` +
                            `• ATUALIZAR valores de cidades já existentes\n` +
                            `• NÃO EXCLUIR nada (exclusão é manual)\n\n` +
                            `Deseja continuar?`
                            : `Importar ${newRules.length} tabelas de ${newCarriers.size} transportadoras?`;

                        if (!confirm(confirmMsg)) {
                            showToast('❌ Importação cancelada');
                            return;
                        }

                        // Marcar timestamp anti-rollback
                        Utils.lastWriteTime['freight_tables'] = Date.now();
                        Utils.lastWriteTime['carrier_list'] = Date.now();

                        // Sempre usar modo ADICIONAR/ATUALIZAR (nunca substitui tudo)
                        let addedCount = 0;
                        let updatedCount = 0;

                        newRules.forEach(newRule => {
                            // Verificar se já existe uma regra para mesma cidade + transportadora + cidade de redespacho
                            // Isso permite múltiplas linhas para a mesma cidade com diferentes destinos de redespacho
                            const existingIndex = rules.findIndex(r =>
                                r.cidade === newRule.cidade &&
                                r.transportadora === newRule.transportadora &&
                                (r.cidadeRedespacho || '') === (newRule.cidadeRedespacho || '')
                            );

                            if (existingIndex !== -1) {
                                // Atualizar existente
                                rules[existingIndex] = newRule;
                                updatedCount++;
                            } else {
                                // Adicionar nova
                                rules.push(newRule);
                                addedCount++;
                            }
                        });

                        showToast(`✅ Importação concluída: ${addedCount} adicionadas, ${updatedCount} atualizadas`);
                        // v3.14.54: Audit Log
                        if (Utils.writeLog) Utils.writeLog('FREIGHT_TABLE_IMPORT', 'Tabela de Frete', `${addedCount + updatedCount} regras importadas via planilha (${addedCount} novas, ${updatedCount} atualizadas, ${newCarriers.size} transp.)`, null, { total: addedCount + updatedCount, added: addedCount, updated: updatedCount, carriers: newCarriers.size });

                        // Adicionar novas transportadoras à lista
                        newCarriers.forEach(c => {
                            if (!carrierList.includes(c)) {
                                carrierList.push(c);
                            }
                        });
                        carrierList.sort();

                        // Salvar tudo
                        Utils.saveRaw('freight_tables', JSON.stringify(rules));
                        Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                        // ── Sync cloud: garante que fix_viopex e outros tools leiam as regras atualizadas ──
                        if (Utils.Cloud && Utils.Cloud.save) {
                            Utils.Cloud.save('freight_tables', rules);
                            Utils.Cloud.save('carrier_list', carrierList);
                            console.log('☁️ freight_tables + carrier_list sincronizados com cloud após importação (', rules.length, 'regras )');
                        }

                        activeCarrier = '';
                        renderRulesList();
                        renderCarrierConfigs();
                        populateCarrierSelect();

                    } catch (err) {
                        console.error('Erro ao importar CSV:', err);
                        showToast('❌ Erro ao processar CSV: ' + err.message);
                    }
                };

                if (isExcel) {
                    reader.readAsArrayBuffer(file); // XLSX precisa de ArrayBuffer
                } else {
                    reader.readAsText(file, 'windows-1252'); // CSV com encoding do Excel BR
                }
            };

            // Função auxiliar para tentar diferentes codificações
            const tryReadWithEncoding = (file, encodings, callback) => {
                let currentIndex = 0;

                const tryNext = () => {
                    if (currentIndex >= encodings.length) {
                        showToast('❌ Não foi possível ler o arquivo com nenhuma codificação');
                        return;
                    }

                    const encoding = encodings[currentIndex];
                    const reader = new FileReader();

                    reader.onload = (event) => {
                        const content = event.target.result;
                        // Verificar se há muitos caracteres corrompidos (indicador de codificação errada)
                        const corruptedChars = (content.match(/[\uFFFD�]/g) || []).length;
                        const totalChars = content.length;

                        if (corruptedChars > totalChars * 0.01 && currentIndex < encodings.length - 1) {
                            // Mais de 1% de caracteres corrompidos, tentar próxima codificação
                            console.log(`⚠️ Codificação ${encoding} produziu ${corruptedChars} caracteres corrompidos, tentando próxima...`);
                            currentIndex++;
                            tryNext();
                        } else {
                            console.log(`✅ Usando codificação: ${encoding}`);
                            callback(content);
                        }
                    };

                    reader.onerror = () => {
                        currentIndex++;
                        tryNext();
                    };

                    reader.readAsText(file, encoding);
                };

                tryNext();
            };
        }

        // --- EXPORTAR TABELAS ---
        const btnExportTables = document.getElementById('btnExportTables');
        if (btnExportTables) {
            btnExportTables.addEventListener('click', () => {
                if (rules.length === 0) { showToast('❌ Nenhuma tabela para exportar.'); return; }

                const headers = ['Transportadora', 'Cidade', 'Percentual', 'Minimo', 'Limite Peso', 'Valor Excedente', 'Redespacho', 'Horarios', 'LeadTime', '% Redespacho', 'Pedagio'];
                let csv = headers.join(';') + '\n';

                rules.forEach(r => {
                    const row = [
                        r.transportadora,
                        r.cidade,
                        String(r.percentual).replace('.', ','),
                        String(r.minimo).replace('.', ','),
                        String(r.limitePeso).replace('.', ','),
                        String(r.valorExcedente).replace('.', ','),
                        r.redespacho || '',
                        r.horarios || '',
                        r.leadTime || '',
                        String(r.percentualRedespacho || 0).replace('.', ','),
                        String(r.pedagio || 0).replace('.', ',')
                    ];
                    csv += row.join(';') + '\n';
                });

                const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `tabelas_frete_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.csv`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                window.URL.revokeObjectURL(url);
                showToast('📂 Tabelas exportadas!');
            });
        }

        // --- TOGGLE COLUMNS ---
        window.toggleCol = (colIndex, show) => {
            const table = document.getElementById('tableRules');
            if (!table) return;

            // Hide Header
            const th = table.querySelector(`thead tr th:nth-child(${colIndex})`);
            if (th) th.style.display = show ? 'table-cell' : 'none';

            // Hide/Show Cells in Body (we need to re-render or iterate)
            // Since we re-render constantly, better to store this pref or iterate current rows
            // For simplicity, let's iterate current table rows
            const rows = table.querySelectorAll('tbody tr');
            rows.forEach(row => {
                const td = row.querySelector(`td:nth-child(${colIndex})`);
                if (td) td.style.display = show ? 'table-cell' : 'none';
            });

            // Store preference properly if we want persistence, 
            // but for now, we just rely on the immediate action.
            // NOTE: If renderRulesList is called again, these changes are lost!
            // We need to inject this logic into renderRulesList or save state.
            if (!window.hiddenCols) window.hiddenCols = [];
            if (!show) {
                if (!window.hiddenCols.includes(colIndex)) window.hiddenCols.push(colIndex);
            } else {
                window.hiddenCols = window.hiddenCols.filter(c => c !== colIndex);
            }
        };

        const btnExportCSV = document.getElementById('btnExportCSV');
        if (btnExportCSV) {
            btnExportCSV.addEventListener('click', async () => {
                const data = await Utils.Cloud.getFullDispatchesHistory();
                if (data.length === 0) {
                    showToast('❌ Nenhum despacho para exportar.');
                    return;
                }

                // Define columns for export
                const cols    = ['date', 'invoice', 'client', 'city', 'carrier', 'weight', 'volume', 'nfValue', 'total'];
                const headers = ['Data', 'Nota Fiscal', 'Cliente', 'Cidade', 'Transportadora', 'Peso (kg)', 'Volume (cx)', 'Valor NF', 'Frete'];

                let csv = headers.join(';') + '\n';


                data.forEach(item => {
                    const row = [
                        new Date(item.date).toLocaleDateString(),
                        item.invoice,
                        item.client,
                        item.city,
                        item.carrier,
                        (item.weight || '').toString().replace('.', ','),
                        (item.volume || 1).toString(),
                        (item.nfValue || '').toString().replace('.', ','),
                        (item.total || '').toString().replace('.', ',')
                    ];
                    csv += row.join(';') + '\n';
                });

                const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = `despachos_parreiralog_${new Date().toISOString().split('T')[0]}.csv`;
                link.click();
                showToast('📂 Exportação concluída!');
            });
        }


        const columnMap = {
            status: 'Status',
            date: 'Data', invoice: 'NF',
            client: 'Cliente', city: 'Cidade',
            neighborhood: 'Bairro', carrier: 'Transp.', percentual: '%',
            minimo: 'Mín.', redespacho: 'Redesp.', horarios: 'Hora',
            leadTime: 'Prazo',
            nfValue: 'Vlr NF', weight: 'Peso', volume: 'Vol.', total: 'Frete',
            isComplement: 'Comp.', mainInvoice: 'Ref.',
            createdTime: 'Hr Cot.', dispatchedTime: 'Hr Desp.',
            deliveryConfirm: 'Conf. Entrega',
            actions: 'Ações'
        };


        // State for filters
        window.dispatchFilters = {};

        window.renderAppHistory = async () => {
            let list = await Utils.Cloud.getFullDispatchesHistory();
            window._dispatchesFullCache = list; // Cache para busca de complementos
            const container = document.getElementById('dispatchListContainer');
            if (!container) {
                console.error('dispatchListContainer não encontrado no DOM');
                return;
            }
            container.innerHTML = '';


            if (!list || list.length === 0) {
                container.innerHTML = '<div style="text-align: center; color: var(--text-secondary); padding: 3rem;">Nenhum despacho registrado ainda.</div>';
                return;
            }

            const checkboxes = document.querySelectorAll('#columnFilterBody input[type="checkbox"]');
            checkboxes.forEach(cb => {
                if (!cb.dataset.listener) {
                    cb.addEventListener('change', () => window.renderAppHistory());
                    cb.dataset.listener = 'true';
                }
            });
            const activeCols = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.dataset.col);

            // Apply filters
            Object.keys(window.dispatchFilters).forEach(key => {
                const val = window.dispatchFilters[key].toLowerCase();
                if (val) {
                    list = list.filter(item => {
                        let fieldVal = String(item[key] || '').toLowerCase();
                        if (key === 'date') fieldVal = new Date(item.date).toLocaleDateString();
                        return fieldVal.includes(val);
                    });
                }
            });

            // OTIMIZAÇÃO v3.22.5: Ordenação numérica direta com timestamp cacheado (evita dezenas de milhares de new Date)
            list.sort((a, b) => (b._dTs || (b._dTs = (b.date ? new Date(b.date).getTime() : 0))) - (a._dTs || (a._dTs = (a.date ? new Date(a.date).getTime() : 0))));

            // FIX v3.17.5: Filtros ativos mas sem resultados — mantém a barra de pesquisa visível
            if (list.length === 0) {
                const _colStyleMap = {
                    status: 'width:40px;min-width:40px;text-align:center;',
                    invoice: 'width:55px;min-width:50px;',
                    leadTime: 'width:50px;min-width:45px;text-align:center;',
                    total: 'width:75px;min-width:70px;text-align:right;',
                    client: 'width:180px;min-width:140px;max-width:220px;',
                    city: 'min-width:105px;width:115px;max-width:130px;',
                    carrier: 'min-width:100px;width:110px;max-width:130px;',
                    nfValue: 'width:85px;min-width:80px;text-align:right;',
                    weight: 'width:62px;min-width:58px;text-align:right;',
                    volume: 'width:45px;min-width:42px;text-align:center;',
                    createdTime: 'width:50px;min-width:45px;text-align:center;',
                    dispatchedTime: 'width:50px;min-width:45px;text-align:center;',
                    actions: 'width:120px;min-width:115px;text-align:center;',
                    deliveryConfirm: 'width:90px;min-width:84px;text-align:center;'
                };
                const noResultsEl = document.createElement('div');
                noResultsEl.style.overflowX = 'auto';
                noResultsEl.innerHTML = `
                    <table class="dispatch-table">
                        <thead>
                            <tr>
                                ${activeCols.map(col => {
                                    const s = 'padding:8px 5px;' + (_colStyleMap[col] || '');
                                    const hasFilter = !['actions', 'deliveryConfirm', 'status'].includes(col);
                                    return `<th style="${s}">
                                        <div style="font-size:0.75rem;color:var(--text-secondary);margin-bottom:4px;">${columnMap[col]}</div>
                                        ${hasFilter ? `<input type="text" class="filter-input" placeholder="🔎"
                                            value="${window.dispatchFilters[col] || ''}"
                                            onkeyup="window.updateDispatchFilter('${col}', this.value)"
                                            autocomplete="off"
                                            style="width:100%;">` : '<div style="height:26px;"></div>'}
                                    </th>`;
                                }).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td colspan="${activeCols.length}" style="text-align:center;padding:2.5rem 1rem;color:var(--text-secondary);">
                                    <span class="material-icons-round" style="font-size:2.5rem;display:block;margin-bottom:0.5rem;opacity:0.4;">search_off</span>
                                    <div style="font-weight:600;font-size:1rem;margin-bottom:0.4rem;color:var(--text-primary);">Nenhum resultado encontrado</div>
                                    <div style="font-size:0.85rem;margin-bottom:1.2rem;">Modifique os campos acima ou limpe os filtros para ver todos os despachos.</div>
                                    <button onclick="window.clearDispatchFilters()" class="btn btn-secondary" style="font-size:0.85rem;padding:0.4rem 1.2rem;display:inline-flex;align-items:center;gap:0.4rem;">
                                        <span class="material-icons-round" style="font-size:1rem;">filter_alt_off</span>
                                        Limpar Filtros
                                    </button>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                `;
                container.appendChild(noResultsEl);
                return;
            }

            // v3.22.5: Função para renderizar o HTML da tabela sob demanda (Lazy Loading)
            const buildDayTableHtml = (dItems, cols) => {
                return `
                <table class="dispatch-table">
                    <thead>
                        <tr>
                            ${cols.map(col => {
                                let style = 'padding: 8px 5px;';
                                if (col === 'status') style += 'width: 40px; min-width: 40px; text-align: center;';
                                else if (col === 'invoice') style += 'width: 55px; min-width: 50px;';
                                else if (col === 'leadTime') style += 'width: 50px; min-width: 45px; text-align: center;';
                                else if (col === 'total') style += 'width: 75px; min-width: 70px; text-align: right;';
                                else if (col === 'client') style += 'width: 180px; min-width: 140px; max-width: 220px;';
                                else if (col === 'city') style += 'min-width: 105px; width: 115px; max-width: 130px;';
                                else if (col === 'carrier') style += 'min-width: 100px; width: 110px; max-width: 130px;';
                                else if (col === 'nfValue') style += 'width: 85px; min-width: 80px; text-align: right;';
                                else if (col === 'weight') style += 'width: 62px; min-width: 58px; text-align: right;';
                                else if (col === 'volume') style += 'width: 45px; min-width: 42px; text-align: center;';
                                else if (col === 'createdTime' || col === 'dispatchedTime') style += 'width: 50px; min-width: 45px; text-align: center;';
                                else if (col === 'actions') style += 'width: 120px; min-width: 115px; text-align: center;';
                                else if (col === 'deliveryConfirm') style += 'width: 90px; min-width: 84px; text-align: center;';

                                const hasFilter = !['actions', 'deliveryConfirm', 'status'].includes(col);
                                return `
                                    <th style="${style}">
                                        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-bottom: 4px;">${columnMap[col]}</div>
                                        ${hasFilter ? `<input type="text" class="filter-input" placeholder="🔎" 
                                            value="${window.dispatchFilters[col] || ''}"
                                            onkeyup="window.updateDispatchFilter('${col}', this.value)"
                                            autocomplete="off"
                                            style="width: 100%;">` : '<div style="height:26px;"></div>'}
                                    </th>
                                `;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${dItems.map(d => {
                            try {
                                const _retroStyle = d.isRetroativo ? ' style="background: rgba(245, 158, 11, 0.12); border-left: 3px solid #f59e0b;" title="⚠️ Lançamento retroativo"' : '';
                                return `<tr${_retroStyle}>${cols.map(col => {
                                    if (col === 'status') {
                                        const s = d.status || 'Pendente Despacho';
                                        let icon = 'schedule', cls = 'status-pending', title = 'Pendente Despacho';

                                        if (s === 'Despachado' || s === 'Pago') {
                                            icon = 'check_circle';
                                            cls = 'status-shipped';
                                            title = s;
                                        } else if (s === 'Cancelado') {
                                            icon = 'cancel';
                                            cls = 'status-cancelled';
                                            title = 'Cancelado';
                                        } else if (s === 'Pendente Despacho') {
                                            const delayInfo = window.getDispatchDelayInfo(d);
                                            if (delayInfo.isLate) {
                                                icon = 'alarm_off';
                                                cls = 'status-late';
                                                title = delayInfo.reason;
                                            }
                                        }
                                        return `<td style="text-align: center; width: 40px;" title="${title}"><span class="material-icons-round ${cls}" style="font-size: 1.2rem; vertical-align: middle; color: ${cls === 'status-late' ? 'var(--accent-danger)' : ''}">${icon}</span></td>`;
                                    }
                                    const _rawVal = d[col];
                                    let val = (_rawVal === undefined || _rawVal === null || String(_rawVal).trim() === '' || String(_rawVal).trim() === 'undefined' || String(_rawVal).trim() === 'null') ? '-' : _rawVal;
                                    if (col === 'date') val = new Date(val).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                                    if (['total', 'nfValue', 'minimo'].includes(col)) val = Utils.formatCurrency(val);
                                    if (col === 'percentual' && val !== '-') val = val + '%';
                                    if (col === 'isComplement') val = val === true ? 'Sim' : 'Não';
                                    if (col === 'weight') val = (val !== '-' && val !== 0) ? `${Number(val).toFixed(1)} kg` : '-';
                                    if (col === 'volume') val = d.volume ? `${d.volume} cx` : '1 cx';

                                    if (col === 'createdTime') {
                                        val = d.date ? new Date(d.date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-';
                                    }
                                    if (col === 'dispatchedTime') {
                                        val = d.dispatchedAt ? new Date(d.dispatchedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-';
                                    }
                                    if (col === 'deliveryConfirm') {
                                        if (d.deliveryConfirmed) {
                                            const mIcons = { whatsapp: '💬', presencial: '🤝', audio: '🎙️', telefone: '📞', vendedor: '🧑‍💼' };
                                            const mLabels = { whatsapp: 'WhatsApp', presencial: 'Presencial', audio: 'Áudio', telefone: 'Telefone', vendedor: 'Vendedor' };
                                            const icon  = mIcons[d.deliveryConfirmMethod]  || '✅';
                                            const label = mLabels[d.deliveryConfirmMethod] || d.deliveryConfirmMethod || '';
                                            const at = d.deliveryConfirmedAt ? new Date(d.deliveryConfirmedAt).toLocaleString('pt-BR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
                                            return `<td style="width:90px;min-width:84px;text-align:center;padding:3px 2px;">
                                                <div style="background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.25);border-radius:7px;padding:4px 5px;display:flex;flex-direction:column;align-items:center;gap:1px;">
                                                    <span style="font-size:0.75rem;">${icon} <strong style="color:#22c55e;">${label}</strong></span>
                                                    <span style="font-size:0.63rem;color:var(--text-secondary);max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${d.deliveryConfirmedBy || ''}">${d.deliveryConfirmedBy || ''}</span>
                                                    <span style="font-size:0.58rem;color:var(--text-secondary);">${at}</span>
                                                    <button onclick="window.desfazerConfirmacaoEntrega(${d.id})" title="Desfazer confirmação" style="background:none;border:none;cursor:pointer;color:rgba(239,68,68,0.7);font-size:0.6rem;padding:0;margin-top:1px;display:flex;align-items:center;gap:2px;font-family:inherit;">
                                                        <span class="material-icons-round" style="font-size:0.7rem;">undo</span> Desfazer
                                                    </button>
                                                </div>
                                            </td>`;
                                        }
                                        return `<td style="width:90px;min-width:84px;text-align:center;padding:3px 2px;">
                                            <button class="btn btn-secondary" onclick="window.confirmarEntrega(${d.id})"
                                                style="padding:3px 7px;font-size:0.72rem;color:#22c55e;border-color:rgba(34,197,94,0.35);background:rgba(34,197,94,0.08);display:flex;align-items:center;gap:3px;margin:auto;white-space:nowrap;">
                                                <span class="material-icons-round" style="font-size:0.9rem;">verified</span> Confirmar
                                            </button>
                                        </td>`;
                                    }
                                    if (col === 'actions') {
                                        return `<td style="text-align: center; width: 120px; min-width: 115px;">
                                            <div style="display: flex; justify-content: center; align-items: center; gap: 4px;">
                                                ${d.status === 'Despachado' ? `
                                                <button class="btn btn-secondary whatsapp-btn ${d.waClienteSent ? 'sent' : ''}" onclick="window.sendWhatsApp(${d.id}); this.classList.add('sent')" title="WhatsApp${d.waClienteSent ? ' ✓ Já enviado' : ''}">
                                                    <svg viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                                                </button>
                                                <button class="btn btn-secondary btn-return-dashboard" onclick="window.returnToDashboard(${d.id})" title="Voltar para Painel (Estornar)" style="padding: 0.3rem; min-width: auto; background: var(--primary-color); color: #ffffff; border: 1px solid var(--primary-color);">
                                                    <span class="material-icons-round" style="font-size: 1.1rem; color: #ffffff;">replay</span>
                                                </button>
                                                ${d.sellerPhone ? `
                                                <button class="btn btn-secondary whatsapp-seller-btn ${d.waVendedorSent ? 'sent' : ''}" onclick="window.sendWhatsAppVendedor(${d.id}); this.classList.add('sent')" title="Avisar Vendedor${d.waVendedorSent ? ' ✓ Já enviado' : ''}" style="${d.waVendedorSent ? '' : 'background: rgba(37, 211, 102, 0.18); color: #25D366; border: 1.5px solid rgba(37, 211, 102, 0.65);'} padding: 0.3rem; min-width: auto; border-radius: 4px;">
                                                    <span class="material-icons-round" style="font-size: 1.1rem;">support_agent</span>
                                                </button>` : ''}
                                                ` : ''}
                                                <button class="btn btn-secondary btn-delete-dispatch" onclick="window.removeDispatch(${d.id})" style="padding: 0.3rem; min-width: auto; background: rgba(255,0,0,0.1); color: var(--accent-danger); border: none;" title="Excluir Permanentemente">
                                                    <span class="material-icons-round" style="font-size: 1.1rem;">delete_outline</span>
                                                </button>
                                            </div>
                                        </td>`;
                                    }

                                    if (col === 'total') {
                                        const mainVal = d.mainTotal != null ? d.mainTotal : (d.total - (d.redespTotal || 0));
                                        const redespVal = d.redespTotal || 0;
                                        const redespCN = (d.redespCarrier && d.redespCarrier !== '-') ? d.redespCarrier
                                                       : (d.redespacho && d.redespacho !== '-' ? d.redespacho : null);
                                        if (redespVal > 0 && redespCN) {
                                            const mFmt = Utils.formatCurrency(mainVal);
                                            const rFmt = Utils.formatCurrency(redespVal);
                                            const tFmt = Utils.formatCurrency(d.total);
                                            return `<td style="width:75px;min-width:70px;text-align:right;padding:3px 4px;" title="Total: ${tFmt} | Principal: ${mFmt} | Redesp. ${redespCN}: ${rFmt}">
                                                <div style="font-weight:700;color:var(--accent-success);font-size:0.82rem;">${mFmt}</div>
                                                <div style="font-size:0.63rem;color:#f59e0b;white-space:nowrap;">+${rFmt} ↗${String(redespCN).substring(0,7)}</div>
                                            </td>`;
                                        }
                                        return `<td style="width:75px;min-width:70px;font-weight:600;color:var(--accent-success);text-align:right;" title="${Utils.formatCurrency(d.total)}">${Utils.formatCurrency(d.total)}</td>`;
                                    }

                                    let style = '';
                                    if (col === 'total') style += 'font-weight:600;color:var(--accent-success); text-align: right;';
                                    else if (col === 'invoice') style += 'font-weight:600;';
                                    else if (col === 'capturedBy') style += 'font-size: 0.75rem; color: var(--text-secondary);';

                                    let displayVal = val;
                                    if (col === 'invoice') style += 'width: 55px; min-width: 50px;';
                                    else if (col === 'leadTime') style += 'width: 50px; min-width: 45px; text-align: center;';
                                    else if (col === 'total') style += 'width: 75px; min-width: 70px;';
                                    else if (col === 'nfValue') style += 'width: 85px; min-width: 80px; text-align: right;';
                                    else if (col === 'weight') style += 'width: 62px; min-width: 58px; text-align: right;';
                                    else if (col === 'volume') style += 'width: 45px; min-width: 42px; text-align: center;';
                                    else if (col === 'city') {
                                        style += 'min-width: 105px; width: 115px; max-width: 130px;';
                                        displayVal = `<div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${val}</div>`;
                                    }
                                    else if (col === 'carrier') {
                                        style += 'min-width: 100px; width: 110px; max-width: 130px;';
                                        displayVal = `<div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${val}</div>`;
                                    }
                                    else if (col === 'client') {
                                        style += 'max-width: 220px; min-width: 140px; width: 180px;';
                                        displayVal = `<div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${val}</div>`;
                                    }
                                    else if (col === 'createdTime' || col === 'dispatchedTime') style += 'width: 50px; min-width: 45px; text-align: center;';
                                    else if (col === 'deliveryConfirm') style += 'width: 90px; min-width: 84px; text-align: center;';

                                    return `<td style="${style}" title="${String(val).replace(/"/g, '&quot;')}">${displayVal}</td>`;
                                }).join('')}</tr>`;
                            } catch (err) {
                                console.error('Row render error', err);
                                return '';
                            }
                        }).join('')}
                    </tbody>
                </table>
                `;
            };

            // OTIMIZAÇÃO v3.22.5: Lazy Rendering por dia.
            // Apenas o dia de hoje (ou os dias com resultados de pesquisa) são renderizados no DOM.
            // Os dias anteriores são criados colapsados e seus elementos são gerados sob demanda ao clicar.
            const hasActiveFilters = Object.values(window.dispatchFilters).some(v => v && String(v).trim().length > 0);
            const todayKey = new Date().toLocaleDateString('pt-BR');
            const hasTodayInList = list.some(item => new Date(item.date).toLocaleDateString('pt-BR') === todayKey);
            let hasOpenedAny = false;

            // Group by Month
            const monthlyGroups = {};
            list.forEach(item => {
                const date = new Date(item.date);
                const monthKey = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
                if (!monthlyGroups[monthKey]) monthlyGroups[monthKey] = [];
                monthlyGroups[monthKey].push(item);
            });

            const _parseMoneyVal = (v) => {
                if (v == null || v === '') return 0;
                if (typeof v === 'number') return isNaN(v) ? 0 : v;
                let s = String(v).trim().replace(/[^\d.,-]/g, '');
                if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
                else if (s.includes(',')) s = s.replace(',', '.');
                const n = parseFloat(s);
                return isNaN(n) ? 0 : n;
            };

            Object.keys(monthlyGroups).forEach(month => {
                const mItems = monthlyGroups[month];
                const mTotal = mItems.reduce((acc, curr) => acc + _parseMoneyVal(curr.total), 0);
                const mTotalNf = mItems.reduce((acc, curr) => acc + _parseMoneyVal(curr.nfValue != null ? curr.nfValue : (curr.value != null ? curr.value : curr.valor)), 0);
                const mPercent = mTotalNf > 0 ? ((mTotal / mTotalNf) * 100).toFixed(2) : '0,00';

                const mDiv = document.createElement('div');
                mDiv.className = 'dispatch-month-group';

                // Header for Month
                const mHeader = document.createElement('div');
                mHeader.className = 'month-header';
                mHeader.innerHTML = `
                    <span class="month-title">${month.charAt(0).toUpperCase() + month.slice(1)}</span>
                    <div class="month-total" style="display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap;">
                        <span style="font-size: 0.85rem; font-weight: 500; color: var(--text-secondary);">Total NFs: <strong style="color: var(--text-primary); font-weight: 700;">${Utils.formatCurrency(mTotalNf)}</strong></span>
                        <span style="font-size: 0.85rem; font-weight: 500; color: var(--text-secondary);">% Média: <strong style="color: #38bdf8; font-weight: 700;">${String(mPercent).replace('.', ',')}%</strong></span>
                        <span style="font-size: 0.9rem; font-weight: 700; color: var(--accent-success);">Total Mensal: ${Utils.formatCurrency(mTotal)}</span>
                    </div>
                `;
                mDiv.appendChild(mHeader);

                const mContent = document.createElement('div');
                mContent.className = 'month-content';

                // Group by Day within Month
                const dailyGroups = {};
                mItems.forEach(item => {
                    const dayKey = new Date(item.date).toLocaleDateString('pt-BR');
                    if (!dailyGroups[dayKey]) dailyGroups[dayKey] = [];
                    dailyGroups[dayKey].push(item);
                });

                Object.keys(dailyGroups).forEach(day => {
                    const dItems = dailyGroups[day];
                    const dTotal = dItems.reduce((acc, curr) => acc + _parseMoneyVal(curr.total), 0);
                    const dTotalNf = dItems.reduce((acc, curr) => acc + _parseMoneyVal(curr.nfValue != null ? curr.nfValue : (curr.value != null ? curr.value : curr.valor)), 0);
                    const dPercent = dTotalNf > 0 ? ((dTotal / dTotalNf) * 100).toFixed(2) : '0,00';

                    // Define se o dia deve iniciar aberto:
                    let shouldOpen = false;
                    if (hasActiveFilters) {
                        shouldOpen = true;
                    } else if (hasTodayInList) {
                        shouldOpen = (day === todayKey);
                    } else if (!hasOpenedAny) {
                        shouldOpen = true;
                        hasOpenedAny = true;
                    }

                    const dDiv = document.createElement('div');
                    dDiv.className = 'day-group';

                    const dHeader = document.createElement('div');
                    dHeader.className = 'day-header';
                    dHeader.style.cursor = 'pointer';
                    dHeader.title = 'Clique para expandir/recolher os despachos deste dia';
                    dHeader.onclick = () => {
                        const tbl = dDiv.querySelector('.day-table-container');
                        if (tbl) {
                            if (tbl.dataset.rendered !== 'true') {
                                tbl.innerHTML = buildDayTableHtml(dItems, activeCols);
                                tbl.dataset.rendered = 'true';
                            }
                            tbl.hidden = !tbl.hidden;
                        }
                    };
                    dHeader.innerHTML = `
                        <div class="day-title" style="display:flex;align-items:center;gap:6px;">
                            <span class="material-icons-round" style="font-size:1.1rem;color:var(--text-secondary);opacity:0.7;">calendar_today</span>
                            <span>${day} (${dItems.length} despachos)</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 1.2rem; flex-wrap: wrap;">
                            <span style="font-size: 0.8rem; color: var(--text-secondary);">Total NFs: <strong style="color: var(--text-primary); font-weight: 600;">${Utils.formatCurrency(dTotalNf)}</strong></span>
                            <span style="font-size: 0.8rem; color: var(--text-secondary);">% Média: <strong style="color: #38bdf8; font-weight: 600;">${String(dPercent).replace('.', ',')}%</strong></span>
                            <span style="font-size: 0.8rem; font-weight: 600; color: var(--accent-success);">Subtotal: ${Utils.formatCurrency(dTotal)}</span>
                        </div>
                    `;
                    dDiv.appendChild(dHeader);

                    const dTableContainer = document.createElement('div');
                    dTableContainer.className = 'day-table-container';
                    dTableContainer.style.overflowX = 'auto';

                    if (shouldOpen) {
                        dTableContainer.hidden = false;
                        dTableContainer.dataset.rendered = 'true';
                        dTableContainer.innerHTML = buildDayTableHtml(dItems, activeCols);
                    } else {
                        dTableContainer.hidden = true;
                        dTableContainer.dataset.rendered = 'false';
                        dTableContainer.innerHTML = '';
                    }

                    dDiv.appendChild(dTableContainer);
                    mContent.appendChild(dDiv);
                });

                mDiv.appendChild(mContent);
                container.appendChild(mDiv);
            });
        };

        window.updateDispatchFilter = (col, val) => {
            window.dispatchFilters[col] = val;
            // Debounce render
            if (window.filterTimeout) clearTimeout(window.filterTimeout);
            window.filterTimeout = setTimeout(() => window.renderAppHistory(), 400);
        };

        // FIX v3.17.5: Limpa todos os filtros e re-renderiza
        window.clearDispatchFilters = () => {
            window.dispatchFilters = {};
            window.renderAppHistory();
        };

        // ==========================================
        // CONFERÊNCIA DE FATURA - INVOICE CHECK
        // ==========================================

        // v3.11.30 — Parser robusto de datas para todos os formatos do banco
        // Suporta: Firestore Timestamp, timestamp numérico ms, string ISO, fallback pelo id
        window._parseDispatchDate = (d) => {
            const candidates = [d.dispatchedAt, d.date, d.createdAt, d.timestamp];
            for (const raw of candidates) {
                if (raw == null) continue;
                let dt;
                if (typeof raw === 'number') {
                    dt = new Date(raw);
                } else if (typeof raw === 'object' && typeof raw.toDate === 'function') {
                    // Firestore Timestamp
                    dt = raw.toDate();
                } else if (typeof raw === 'object' && raw.seconds) {
                    // Firestore Timestamp serializado: {seconds, nanoseconds}
                    dt = new Date(raw.seconds * 1000);
                } else {
                    dt = new Date(raw);
                }
                if (dt && !isNaN(dt.getTime())) return dt;
            }
            // Fallback: extrai data do id (Date.now() em ms)
            if (d.id && String(d.id).length >= 13) {
                const dt = new Date(Number(String(d.id).substring(0, 13)));
                if (!isNaN(dt.getTime())) return dt;
            }
            return null;
        };

        // State for invoice check
        // v3.11.30: Map<id, invoiceValue> para cálculo correto por transportadora (evita usar d.total bruto)
        window.invoiceSelectedNFs = new Map();
        window.invoiceCurrentCarrier = '';

        // === MULTI-MONTH PICKER HELPERS v3.11.48 ===
        // Helper: posiciona o dropdown com position:fixed para escapar de overflow:hidden
        const _positionMonthDropdown = () => {
            const trigger  = document.getElementById('invoiceMonthTrigger');
            const dropdown = document.getElementById('invoiceMonthOptions');
            if (!trigger || !dropdown) return;
            const r = trigger.getBoundingClientRect();
            dropdown.style.top   = `${r.bottom + 4}px`;
            dropdown.style.left  = `${r.left}px`;
            dropdown.style.width = `${r.width}px`;
        };

        window.toggleMonthDropdown = () => {
            const trigger  = document.getElementById('invoiceMonthTrigger');
            const dropdown = document.getElementById('invoiceMonthOptions');
            if (!trigger || !dropdown) return;
            const isOpen = dropdown.classList.contains('open');
            if (!isOpen) {
                _positionMonthDropdown(); // calcula coords antes de mostrar
                dropdown.classList.add('open');
                trigger.classList.add('open');
            } else {
                dropdown.classList.remove('open');
                trigger.classList.remove('open');
            }
        };

        // Fecha ao clicar fora
        document.addEventListener('click', (e) => {
            const trigger  = document.getElementById('invoiceMonthTrigger');
            const dropdown = document.getElementById('invoiceMonthOptions');
            if (!trigger || !dropdown) return;
            if (!trigger.contains(e.target) && !dropdown.contains(e.target)) {
                dropdown.classList.remove('open');
                trigger.classList.remove('open');
            }
        }, true); // capture=true para pegar antes de toggleMonthDropdown

        // Reposiciona ao rolar / redimensionar (o dropdown segue o trigger)
        const _closeMonthDropdown = () => {
            document.getElementById('invoiceMonthOptions')?.classList.remove('open');
            document.getElementById('invoiceMonthTrigger')?.classList.remove('open');
        };
        window.addEventListener('scroll', _closeMonthDropdown, true);
        window.addEventListener('resize', _closeMonthDropdown);
        // Retorna array de strings "YYYY-MM" dos meses individualmente selecionados.
        // Array vazio = "Todos os meses" (sem filtro).
        window.getSelectedInvoiceMonths = () => {
            const allCb = document.getElementById('invoiceMonthAll');
            if (allCb && allCb.checked) return [];
            return Array.from(
                document.querySelectorAll('#invoiceMonthOptions input[type="checkbox"]:not(#invoiceMonthAll):checked')
            ).map(cb => cb.value);
        };
        window.updateMonthDropdownLabel = () => {
            const label = document.getElementById('invoiceMonthLabel');
            if (!label) return;
            const sel = window.getSelectedInvoiceMonths();
            if (!sel.length) {
                label.textContent = 'Todos os meses';
            } else if (sel.length === 1) {
                const [y, m] = sel[0].split('-');
                const s = new Date(Number(y), Number(m) - 1, 1)
                    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
                label.textContent = s.charAt(0).toUpperCase() + s.slice(1);
            } else {
                label.textContent = `${sel.length} meses selecionados`;
            }
        };
        // Clique no checkbox "Todos os meses"
        window.toggleAllMonths = (checked) => {
            const allCb = document.getElementById('invoiceMonthAll');
            if (checked) {
                // Desmarca todos os individuais; mantém "Todos" marcado
                document.querySelectorAll('#invoiceMonthOptions input[type="checkbox"]:not(#invoiceMonthAll)')
                    .forEach(cb => { cb.checked = false; });
                if (allCb) allCb.checked = true;
            }
            window.updateMonthDropdownLabel();
            window.filterInvoiceByCarrier();
        };
        // Clique em qualquer mês individual
        window.onMonthOptionChange = () => {
            const allCb = document.getElementById('invoiceMonthAll');
            const cbs = Array.from(
                document.querySelectorAll('#invoiceMonthOptions input[type="checkbox"]:not(#invoiceMonthAll)')
            );
            if (allCb) {
                // "Todos" fica marcado SOMENTE quando nenhum mês individual está selecionado
                allCb.checked = cbs.every(c => !c.checked);
            }
            window.updateMonthDropdownLabel();
            window.filterInvoiceByCarrier();
        };
        // Reconstrói as opções do dropdown com os meses presentes em `dispatches`.
        // `reset=true` limpa a seleção (muda de transportadora).
        window.populateMonthDropdown = (dispatches, reset) => {
            const dropdown = document.getElementById('invoiceMonthOptions');
            if (!dropdown) return;
            const prevSelected = new Set(reset ? [] : window.getSelectedInvoiceMonths());
            const monthsSet = new Set();
            dispatches.forEach(d => {
                // v3.11.52: usa _parseDispatchDate que suporta todos os formatos
                // (ISO, Firestore Timestamp, {seconds}, número, fallback d.id)
                const dt = window._parseDispatchDate ? window._parseDispatchDate(d) : null;
                if (!dt || isNaN(dt.getTime())) return;
                monthsSet.add(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
            });
            const months = [...monthsSet].sort().reverse(); // mais recente primeiro
            const noneSelected = prevSelected.size === 0;
            dropdown.innerHTML =
                `<label class="month-multi-option all-option"><input type="checkbox" id="invoiceMonthAll" ${noneSelected ? 'checked' : ''} onchange="window.toggleAllMonths(this.checked)">Todos os meses</label>` +
                (months.length === 0
                    ? `<div style="padding:0.6rem 0.75rem;font-size:0.82rem;color:var(--text-secondary);">Nenhum mês disponível</div>`
                    : months.map(key => {
                        const [y, m] = key.split('-');
                        const s = new Date(Number(y), Number(m) - 1, 1)
                            .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
                        const lbl = s.charAt(0).toUpperCase() + s.slice(1);
                        const chk = prevSelected.has(key) ? ' checked' : '';
                        return `<label class="month-multi-option"><input type="checkbox" value="${key}"${chk} onchange="window.onMonthOptionChange(this)">${lbl}</label>`;
                    }).join(''));
            console.log(`[MonthDropdown v3.11.47] ${months.length} meses populados. Reset=${reset}`, months);
            window.updateMonthDropdownLabel();
        };

        // Initialize invoice section when shown
        window.initInvoiceSection = async () => {
            const select = document.getElementById('invoiceCarrierFilter');
            if (!select) return;

            // v3.11.30: inclui transportadoras de NFs PAGAS também (evita sumiço de registros antigos)
            const dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];
            const VALID_STATUSES = ['Despachado', 'Pago', 'concluido']; // v3.11.51: inclui legado Firestore


            // Coleta transportadoras principais
            const mainCarriers = dispatches
                .filter(d => VALID_STATUSES.includes(d.status) && d.carrier)
                .map(d => d.carrier.toUpperCase().trim());

            // Coleta transportadoras de redespacho (v3.21.26: inclui com ou sem redespTotal pre-calculado)
            const redespCarriers = dispatches
                .filter(d => VALID_STATUSES.includes(d.status) && d.redespCarrier)
                .map(d => d.redespCarrier.toUpperCase().trim());

            // Suporte ao campo legado d.redespacho (NFs antigas sem redespCarrier)
            const legacyRedespCarriers = dispatches
                .filter(d => VALID_STATUSES.includes(d.status) && d.redespacho && d.redespacho !== '-' && d.redespacho !== '' && !d.redespCarrier)
                .map(d => d.redespacho.toUpperCase().trim());

            // v3.21.26: Garante inclusao de transportadoras cadastradas como redespacho ou presentes nas regras
            const registeredRedesp = (carrierList || []).filter(c => {
                const info = (typeof carrierInfo !== 'undefined' && carrierInfo[c]) ? carrierInfo[c] : null;
                return info && info.isRedespacho === true;
            }).map(c => c.toUpperCase().trim());

            const freightRules = Utils.getStorage('freight_tables') || [];
            const ruleRedesp = freightRules
                .filter(r => r.redespacho && r.redespacho !== '-' && r.redespacho !== '')
                .map(r => r.redespacho.toUpperCase().trim());

            const allCarriers = [...new Set([...mainCarriers, ...redespCarriers, ...legacyRedespCarriers, ...registeredRedesp, ...ruleRedesp])].sort();

            select.innerHTML = '<option value="">-- Selecione --</option>';
            allCarriers.forEach(carrier => {
                select.innerHTML += `<option value="${carrier}">${carrier}</option>`;
            });

            // Clear state
            window.invoiceSelectedNFs = new Map();
            window.invoiceCurrentCarrier = '';
            window.updateInvoiceComparison();
            // v3.16.7: datas iniciam VAZIAS — sem filtro de data por padrão
            // (equivalente ao antigo "Todos os meses"). O usuário preenche se quiser restringir.
        };

        // Filter NFs by carrier
        window.filterInvoiceByCarrier = async (carrier) => {
            if (typeof carrier === 'undefined' || carrier instanceof Event) {
                carrier = document.getElementById('invoiceCarrierFilter') ? document.getElementById('invoiceCarrierFilter').value : '';
            }
            // v3.11.46: detecta troca de transportadora para resetar seleção de meses
            const _carrierChanged = carrier !== window.invoiceCurrentCarrier;
            window.invoiceCurrentCarrier = carrier;
            window.invoiceSelectedNFs = new Map();

            const tbody = document.getElementById('invoiceNFsBody');
            if (!tbody) return;
            


            if (!carrier) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 2rem; color: var(--text-secondary);">Selecione uma transportadora para ver as NFs disponíveis.</td></tr>`;
                document.getElementById('invoiceNFsCount').textContent = '0 notas';
                window.updateInvoiceComparison();
                return;
            }

            // v3.11.30: inclui Despachado E Pago — NFs já pagas não somem mais da conferência
            const dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];
            const carrierNorm = carrier.toUpperCase().trim();
            const carrierNormNoSpace = carrierNorm.replace(/\s+/g, ''); // v3.11.54: sem espaços para fuzzy match
            const VALID_STATUSES_FILTER = ['Despachado', 'Pago', 'concluido'];

            // v3.11.54: helper de comparação — remove espaços de ambos os lados antes de comparar
            // Resolve: "RA" (dropdown) !== "R A TRANSPORTES" (Firestore) → agora bate "RA" === "RATRANSPORTES".startsWith("RA") ✓
            const _carrierMatch = (nfCarrier) => {
                if (!nfCarrier) return false;
                const n = nfCarrier.toUpperCase().trim();
                const nNoSpace = n.replace(/\s+/g, '');
                return n === carrierNorm || nNoSpace === carrierNormNoSpace ||
                       nNoSpace.startsWith(carrierNormNoSpace) || carrierNormNoSpace.startsWith(nNoSpace);
            };

            console.log(`[InvoiceFilter v3.11.54] Buscando NFs para ${carrierNorm} (semEspaço: ${carrierNormNoSpace}). Total despachos: ${dispatches.length}`);

            // v3.16.8: Conferir Fatura mostra APENAS NFs ainda não pagas/faturadas.
            // - Principal: exclui status 'Pago' (invoiceRef confirmado)
            // - Redespacho: exclui onde redespPago === true
            // NFs pagas migram para 'Análise de Faturas' (expandidas dentro da fatura).
            let filtered = dispatches
                .filter(d => {
                    const hasBase = ['Despachado', 'Pago', 'concluido'].includes(d.status);
                    if (!hasBase) return false;
                    // Principal não paga
                    const mainOk  = _carrierMatch(d.carrier) && d.status !== 'Pago';
                    // Redespacho novo não pago
                    const rdNew   = _carrierMatch(d.redespCarrier) && !d.redespPago;
                    // Redespacho legado não pago
                    const rdLeg   = _carrierMatch(d.redespacho) && !d.redespCarrier
                                    && d.redespacho && d.redespacho !== '-' && !d.redespPago;
                    return mainOk || rdNew || rdLeg;
                })
                .map(d => {
                    // v3.11.62: detecta redespacho tanto pelo campo novo quanto pelo legado
                    const isRedespNew = _carrierMatch(d.redespCarrier) && !_carrierMatch(d.carrier);
                    const isRedespLegacy = !d.redespCarrier && _carrierMatch(d.redespacho) && !_carrierMatch(d.carrier)
                                         && d.redespacho && d.redespacho !== '-';
                    const isRedesp = isRedespNew || isRedespLegacy;
                    // Calcula o valor correto para esta transportadora
                    let invoiceValue;
                    if (isRedespNew || isRedespLegacy) {
                        invoiceValue = d.redespTotal || 0;
                        
                        // v3.21.26: Se redespTotal esta 0 ou ausente, busca na regra de frete (incluindo taxa de volume e TDA)
                        if (!invoiceValue) {
                            const freightRules = Utils.getStorage('freight_tables') || [];
                            const dCarrier = String(d.carrier || '').trim().toUpperCase();
                            const dCity = String(d.city || '').trim().toUpperCase();
                            const dNeighb = String(d.neighborhood || '').trim().toUpperCase();

                            const rule = freightRules.find(r =>
                                String(r.transportadora || '').trim().toUpperCase() === dCarrier &&
                                String(r.cidade || '').trim().toUpperCase() === dCity &&
                                (String(r.redespacho || '').trim().toUpperCase() === carrierNorm || _carrierMatch(r.redespacho)) &&
                                (
                                    !dNeighb || !r.cidadeRedespacho ||
                                    String(r.cidadeRedespacho || '').trim().toUpperCase() === dNeighb ||
                                    dNeighb.includes(String(r.cidadeRedespacho || '').trim().toUpperCase())
                                )
                            ) || freightRules.find(r =>
                                String(r.transportadora || '').trim().toUpperCase() === dCarrier &&
                                String(r.cidade || '').trim().toUpperCase() === dCity &&
                                (String(r.redespacho || '').trim().toUpperCase() === carrierNorm || _carrierMatch(r.redespacho))
                            );

                            if (rule) {
                                let rValPercent = 0;
                                if (rule.percentualRedespacho > 0 && d.nfValue) {
                                    rValPercent = d.nfValue * (rule.percentualRedespacho / 100);
                                }
                                const vol = parseInt(d.volume) || 1;
                                const rTaxaVol = (rule.taxaVolume != null ? rule.taxaVolume : (rule.taxaFixaPorVolume ? (rule.pedagio || 0) : 0)) * vol;
                                const rTaxaTDA = rule.taxaTDA != null ? rule.taxaTDA : 0;
                                const rValVol = rTaxaVol + rTaxaTDA;

                                let rVal = Math.max(rValPercent, rValVol);
                                const rMin = rule.minimoRedespacho || 0;
                                if (rVal < rMin) rVal = rMin;
                                if (rVal > 0) invoiceValue = Math.round(rVal * 100) / 100;
                            }

                            // Se ainda for 0 e a NF tiver pedagio gravado correspondente a taxa de volume do redespacho, usa d.pedagio
                            if (!invoiceValue && d.pedagio && Number(d.pedagio) > 0) {
                                invoiceValue = Math.round(Number(d.pedagio) * 100) / 100;
                            }

                            // Como recurso secundario, se houver diferenca entre originalTotal e total
                            if (!invoiceValue && d.originalTotal && d.total && d.originalTotal > d.total) {
                                invoiceValue = Math.round((d.originalTotal - d.total) * 100) / 100;
                            }

                            // Se ainda for 0, aproxima subtraindo os custos operacionais da principal do total
                            if (!invoiceValue && d.total) {
                                const mainCosts = (d.baseCalculada || d.minimo || 0) + (d.gris || 0) + (d.taxaFixa || 0) + (d.excessoCalculado || 0);
                                const estimatedRedesp = d.total - mainCosts;
                                if (estimatedRedesp > 0) {
                                    invoiceValue = Math.round(estimatedRedesp * 100) / 100;
                                }
                            }
                        }
                    } else {
                        // Principal: usa o total menos o redespacho (evita pagar redespacho a transportadora principal)
                        let redespVal = d.redespTotal || 0;
                        // v3.21.26: se redespTotal for 0 mas a NF possui transportadora de redespacho e pedagio/taxa de volume
                        if (!redespVal && d.redespCarrier && d.pedagio && Number(d.pedagio) > 0) {
                            redespVal = Number(d.pedagio);
                        }
                        const raw = (d.mainTotal != null && d.mainTotal !== d.total)
                            ? d.mainTotal
                            : (d.total - redespVal);
                        invoiceValue = Math.round(raw * 100) / 100;
                    }
                    // v3.14.56: _isPago diferenciado por tipo de carrier
                    // Redespacho: usa d.redespPago (novo campo); Principal: usa d.status === 'Pago'
                    const _isPago = isRedesp ? (d.redespPago === true) : (d.status === 'Pago');
                    return { ...d, _invoiceValue: invoiceValue, _isRedesp: isRedesp, _isPago };
                });

            console.log(`[InvoiceFilter v3.11.46] Antes do filtro de mês: ${filtered.length} NFs (Despachadas + Pagas)`);

            // v3.16.5: Aplica filtro de período (data inicial e final)
            const _dateStartVal = document.getElementById('invoiceDateStart')?.value || '';
            const _dateEndVal   = document.getElementById('invoiceDateEnd')?.value   || '';
            const _dateStart = _dateStartVal ? new Date(_dateStartVal + 'T00:00:00') : null;
            const _dateEnd   = _dateEndVal   ? new Date(_dateEndVal   + 'T23:59:59') : null;

            if (_dateStart || _dateEnd) {
                filtered = filtered.filter(d => {
                    const dispatchDate = window._parseDispatchDate(d);
                    if (!dispatchDate || isNaN(dispatchDate.getTime())) return true; // mantém se sem data
                    if (_dateStart && dispatchDate < _dateStart) return false;
                    if (_dateEnd   && dispatchDate > _dateEnd)   return false;
                    return true;
                });
                const _rangeLabel = [_dateStartVal, _dateEndVal].filter(Boolean).join(' → ');
                console.log(`[InvoiceFilter v3.16.5] Após filtro período [${_rangeLabel}]: ${filtered.length} NFs para ${carrierNorm}`);
            }

            if (filtered.length === 0) {
                const _rangeDesc = [_dateStartVal, _dateEndVal].filter(Boolean).join(' a ');
                tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 2rem; color: var(--text-secondary);">Nenhuma NF encontrada para esta transportadora${_rangeDesc ? ` no período ${_rangeDesc}` : ''}.</td></tr>`;
                document.getElementById('invoiceNFsCount').textContent = '0 notas';
                window.updateInvoiceComparison();
                return;
            }

            // ✅ FIX v3.11.44: helper que prioriza d.date (data retroativa/intencional)
            // em vez de dispatchedAt (timestamp real do registro) para exibir mês correto
            const _getEffectiveDate = (d) => {
                if (d.date) {
                    const dt = new Date(d.date);
                    if (!isNaN(dt.getTime())) return dt;
                }
                return window._parseDispatchDate(d) || new Date();
            };

            // Sort by effective dispatch date (most recent first)
            filtered.sort((a, b) => {
                const da = _getEffectiveDate(a);
                const db2 = _getEffectiveDate(b);
                return (db2 ? db2.getTime() : 0) - (da ? da.getTime() : 0);
            });


            // v3.19.5: Detecta "frete negociado" — exibe campo editável de valor real na conferência
            const _carrierInfoAll = Utils.getStorage('carrier_info_v2') || {};
            // Busca pela chave exata OU pela comparação normalizada
            const _hasFreteNegociado = Object.entries(_carrierInfoAll).some(([k, v]) =>
                k.toUpperCase().trim() === carrier.toUpperCase().trim() && v.freteNegociado === true
            );
            if (!window.invoiceVanOriginalValues) window.invoiceVanOriginalValues = new Map();

            tbody.innerHTML = filtered.map(d => {
                const dispatchDate = _getEffectiveDate(d);
                const invoiceValue = d._invoiceValue != null ? d._invoiceValue : (d.total || 0);
                const redespBadge = d._isRedesp ? `<span style="font-size:0.65rem;background:var(--accent-warning,#f59e0b);color:#000;border-radius:4px;padding:1px 4px;margin-left:4px;">REDESP</span>` : '';
                const pagoBadge = d._isPago ? `<span style="font-size:0.62rem;background:rgba(16,185,129,0.18);color:#10b981;border:1px solid rgba(16,185,129,0.35);border-radius:4px;padding:1px 5px;margin-left:4px;font-weight:600;">PAGO</span>` : '';
                const rowStyle = d._isPago ? ' style="opacity:0.7;background:rgba(16,185,129,0.04);"' : '';

                // v3.19.5: Coluna de frete — editável se freteNegociado, estático caso contrário
                const freightCell = _hasFreteNegociado && !d._isRedesp
                    ? `<td style="text-align:right;padding:4px 8px;">
                            <div style="font-size:0.68rem;color:var(--text-secondary);white-space:nowrap;">Sugerido: ${Utils.formatCurrency(invoiceValue)}</div>
                            <input type="number" class="van-acerto-input" 
                                   data-id="${d.id}" data-suggested="${invoiceValue}"
                                   value="${invoiceValue.toFixed(2)}"
                                   step="0.01" min="0"
                                   style="width:90px;text-align:right;padding:3px 6px;font-size:0.85rem;margin-top:2px;background:var(--bg-secondary);border:1px solid var(--border-color);border-radius:4px;color:var(--accent-success);font-weight:600;"
                                   oninput="window.onVanFreteAcerto('${d.id}', this)"
                                   title="Digite o valor real cobrado/pago pela VAN">
                       </td>`
                    : `<td style="text-align: right; font-weight: 600; color: var(--accent-success);">${Utils.formatCurrency(invoiceValue)}</td>`;

                const nfValueFormatted = Utils.formatCurrency(d.nfValue || d.value || d.valor || 0);

                return `
                    <tr data-id="${d.id}"${rowStyle}>
                        <td style="text-align: center;">
                            <input type="checkbox" class="invoice-nf-checkbox" data-id="${d.id}" data-value="${invoiceValue}" onchange="window.toggleInvoiceNF('${d.id}', this.checked, ${invoiceValue})"${d._isPago ? ' title="NF já paga — marque apenas para reconferência"' : ''}>
                        </td>
                        <td style="font-weight: 600;">${d.invoice || '-'}${redespBadge}${pagoBadge}</td>
                        <td><div style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${d.client || ''}">${d.client || '-'}</div></td>
                        <td>${d.city || '-'}</td>
                        <td>${dispatchDate.toLocaleDateString('pt-BR')}</td>
                        <td style="text-align: right; color: var(--text-primary); font-size: 0.88rem;">${nfValueFormatted}</td>
                        ${freightCell}
                    </tr>
                `;
            }).join('');

            const total = filtered.length;
            const pagas = filtered.filter(d => d._isPago).length;
            document.getElementById('invoiceNFsCount').textContent = pagas > 0
                ? `${total} notas (${pagas} já pagas)`
                : `${total} notas`;
            window.updateInvoiceComparison();
        };

        // v3.8.6 - Filtros por coluna na tabela de NFs da Conferência Fatura
        window.applyInvoiceColumnFilters = () => {
            const fNf      = (document.getElementById('invF_nf')?.value      || '').toLowerCase();
            const fClient  = (document.getElementById('invF_client')?.value  || '').toLowerCase();
            const fCity    = (document.getElementById('invF_city')?.value    || '').toLowerCase();
            const fDate    = (document.getElementById('invF_date')?.value    || '').toLowerCase();
            const fValorNf = (document.getElementById('invF_valornf')?.value || '').toLowerCase();
            const fFrete   = (document.getElementById('invF_frete')?.value   || '').toLowerCase();

            const rows = document.querySelectorAll('#invoiceNFsBody tr[data-id]');
            let visible = 0;
            rows.forEach(row => {
                const cells = row.querySelectorAll('td');
                if (cells.length < 7) { row.style.display = ''; return; }
                const nf      = (cells[1].textContent || '').toLowerCase();
                const cli     = (cells[2].textContent || '').toLowerCase();
                const city    = (cells[3].textContent || '').toLowerCase();
                const date    = (cells[4].textContent || '').toLowerCase();
                const valornf = (cells[5].textContent || '').toLowerCase();
                const frete   = (cells[6].textContent || '').toLowerCase();

                const match =
                    (!fNf      || nf.includes(fNf))          &&
                    (!fClient  || cli.includes(fClient))     &&
                    (!fCity    || city.includes(fCity))      &&
                    (!fDate    || date.includes(fDate))      &&
                    (!fValorNf || valornf.includes(fValorNf))&&
                    (!fFrete   || frete.includes(fFrete));

                row.style.display = match ? '' : 'none';
                if (match) visible++;
            });

            // Atualiza contador de notas visíveis
            const countEl = document.getElementById('invoiceNFsCount');
            if (countEl) {
                const total = rows.length;
                countEl.textContent = visible < total ? `${visible} de ${total} notas` : `${total} notas`;
            }
        };

        // ── Enter rápido nos filtros da Conferência de Fatura (v3.14.3) ──────────
        // Se após filtrar restar 1 NF visível, pressionar Enter a seleciona
        // automaticamente, limpa o filtro e foca no mesmo campo para a próxima busca.
        (() => {
            const FILTER_IDS = ['invF_nf', 'invF_client', 'invF_city', 'invF_date', 'invF_frete'];
            FILTER_IDS.forEach(fid => {
                const el = document.getElementById(fid);
                if (!el) return;
                el.addEventListener('keydown', (e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();

                    // Garante filtro aplicado
                    window.applyInvoiceColumnFilters();

                    // Linhas visíveis (não separador, não ocultas)
                    const visibleRows = Array.from(
                        document.querySelectorAll('#invoiceNFsBody tr[data-id]')
                    ).filter(r => r.style.display !== 'none');

                    if (visibleRows.length !== 1) {
                        // Mais de 1 resultado: pisca o campo para indicar ambiguidade
                        el.style.outline = '2px solid #f59e0b';
                        setTimeout(() => { el.style.outline = ''; }, 600);
                        return;
                    }

                    const row = visibleRows[0];
                    const cb  = row.querySelector('.invoice-nf-checkbox');
                    if (!cb) return;

                    // Alterna: se já marcada, desmarca; senão, marca
                    const newState = !cb.checked;
                    cb.checked = newState;
                    const nfId    = String(cb.dataset.id);
                    const nfValue = parseFloat(cb.dataset.value || 0) || 0;
                    window.toggleInvoiceNF(nfId, newState, nfValue);

                    // Feedback visual rápido na linha
                    row.style.transition = 'outline 0.15s';
                    row.style.outline = newState ? '2px solid #22c55e' : '2px solid #ef4444';
                    setTimeout(() => { row.style.outline = ''; }, 400);

                    // Limpa todos os filtros para a próxima busca
                    FILTER_IDS.forEach(id => {
                        const fi = document.getElementById(id);
                        if (fi) fi.value = '';
                    });
                    window.applyInvoiceColumnFilters();

                    // Foca no campo que disparou para continuar digitando
                    el.focus();
                });
            });
        })();

        // ── Agrupa NFs selecionadas no topo da tabela (v3.14.2) ──────────────────
        window._sortInvoiceRows = () => {
            const tbody = document.getElementById('invoiceNFsBody');
            if (!tbody) return;

            const rows = Array.from(tbody.querySelectorAll('tr[data-id]'));
            if (!rows.length) return;

            // Remove separador anterior (se houver)
            const oldSep = tbody.querySelector('tr.invoice-separator');
            if (oldSep) oldSep.remove();

            const selected   = rows.filter(r => r.querySelector('.invoice-nf-checkbox')?.checked);
            const unselected = rows.filter(r => !r.querySelector('.invoice-nf-checkbox')?.checked);

            // Aplica estilo de destaque nas selecionadas
            selected.forEach(r => {
                r.style.background = 'rgba(34,197,94,0.10)';
                r.style.borderLeft = '3px solid #22c55e';
            });
            unselected.forEach(r => {
                r.style.background = '';
                r.style.borderLeft = '';
            });

            // Reordena o DOM
            selected.forEach(r => tbody.appendChild(r));

            if (selected.length > 0 && unselected.length > 0) {
                const sep = document.createElement('tr');
                sep.className = 'invoice-separator';
                sep.innerHTML = `<td colspan="7" style="padding:4px 12px;background:rgba(255,255,255,0.04);border-top:1px dashed rgba(255,255,255,0.15);border-bottom:1px dashed rgba(255,255,255,0.15);font-size:0.72rem;color:#64748b;font-weight:600;letter-spacing:.04em;">── ${unselected.length} NF${unselected.length !== 1 ? 's' : ''} disponíveis ──</td>`;
                tbody.appendChild(sep);
            }

            unselected.forEach(r => tbody.appendChild(r));

            // Scroll suave até o topo do bloco de selecionadas
            if (selected.length > 0) {
                selected[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        };

        // Toggle single NF selection
        // v3.11.30: armazena o invoiceValue (valor por transportadora) junto com o ID
        // v3.19.5: para freteNegociado, lê o valor real do input na linha em vez de usar data-value estático
        window.toggleInvoiceNF = (id, checked, value) => {
            const sId = String(id);
            if (checked) {
                const row = document.querySelector(`tr[data-id="${id}"]`);
                const vanInput = row?.querySelector('.van-acerto-input');
                if (vanInput) {
                    // Frete negociado: usar valor digitado no input (pode diferir do sugerido)
                    const realVal = parseFloat(String(vanInput.value).replace(',', '.')) || value;
                    const suggestedVal = parseFloat(vanInput.dataset.suggested || value) || value;
                    if (!window.invoiceVanOriginalValues) window.invoiceVanOriginalValues = new Map();
                    window.invoiceVanOriginalValues.set(sId, suggestedVal);
                    window.invoiceSelectedNFs.set(sId, realVal);
                } else {
                    window.invoiceSelectedNFs.set(sId, value || 0);
                }
            } else {
                window.invoiceSelectedNFs.delete(sId);
                if (window.invoiceVanOriginalValues) window.invoiceVanOriginalValues.delete(sId);
            }
            window.updateInvoiceComparison();
            window._sortInvoiceRows(); // ← agrupa selecionadas no topo
        };

        // Select/deselect all NFs
        // v3.11.30: armazena invoiceValue de cada NF ao selecionar todas
        window.selectAllInvoiceNFs = (selectAll) => {
            const checkboxes = document.querySelectorAll('.invoice-nf-checkbox');
            if (!selectAll) {
                window.invoiceSelectedNFs = new Map();
            }
            checkboxes.forEach(cb => {
                cb.checked = selectAll;
                const id = String(cb.dataset.id);
                if (selectAll) {
                    window.invoiceSelectedNFs.set(id, parseFloat(cb.dataset.value || 0) || 0);
                }
            });
            window._sortInvoiceRows(); // ← agrupa/desagrupa ao selecionar todas

            const selectAllCb = document.getElementById('invoiceSelectAll');
            if (selectAllCb) selectAllCb.checked = selectAll;

            window.updateInvoiceComparison();
        };

        // Update comparison display
        // v3.11.30: usa Map<id,invoiceValue> para total correto por transportadora (sem dupla contagem de redespacho)
        window.updateInvoiceComparison = async () => {
            // Calculate selected total direto do Map — sem precisar recarregar dispatches
            let selectedTotal = 0;
            window.invoiceSelectedNFs.forEach((value, id) => {
                selectedTotal += (value || 0);
            });

            // Parse invoice value
            const invoiceInput = document.getElementById('invoiceValue');
            let invoiceValue = 0;
            if (invoiceInput && invoiceInput.value) {
                invoiceValue = parseFloat(invoiceInput.value.replace(/[^\d,.-]/g, '').replace(',', '.')) || 0;
            }

            // Update displays
            document.getElementById('invoiceSelectedCount').textContent = window.invoiceSelectedNFs.size || 0;
            document.getElementById('invoiceCalculatedTotal').textContent = Utils.formatCurrency(selectedTotal);
            document.getElementById('invoiceValueDisplay').textContent = Utils.formatCurrency(invoiceValue);

            // Calculate difference
            // ✅ FIX v3.11.43: arredondar antes de comparar para evitar float fantasma
            // Ex: 134.77000000000001 - 134.77 = 0.0000000001 → aparecia como "+R$ 0,00" vermelho
            const selRounded = Math.round(selectedTotal * 100) / 100;
            const invRounded = Math.round(invoiceValue  * 100) / 100;
            const difference = selRounded - invRounded;
            const diffEl = document.getElementById('invoiceDifference');
            const diffCard = document.getElementById('invoiceDifferenceCard');

            if (Math.abs(difference) < 0.01 && window.invoiceSelectedNFs.size > 0 && invoiceValue > 0) {
                diffEl.textContent = '✅ OK';
                diffEl.style.color = '#10b981';
                diffCard.style.background = 'rgba(16, 185, 129, 0.1)';
                diffCard.style.borderColor = 'rgba(16, 185, 129, 0.3)';
            } else if (Math.abs(difference) >= 0.01 && window.invoiceSelectedNFs.size > 0 && invoiceValue > 0) {
                const sign = difference > 0 ? '+' : '';
                diffEl.textContent = `${sign}${Utils.formatCurrency(difference)}`;
                diffEl.style.color = '#ef4444';
                diffCard.style.background = 'rgba(239, 68, 68, 0.1)';
                diffCard.style.borderColor = 'rgba(239, 68, 68, 0.3)';
            } else {
                diffEl.textContent = 'R$ 0,00';
                diffEl.style.color = 'var(--text-secondary)';
                diffCard.style.background = 'rgba(107, 114, 128, 0.1)';
                diffCard.style.borderColor = 'rgba(107, 114, 128, 0.3)';
            }

            // Enable/disable confirm button
            const btnConfirm = document.getElementById('btnConfirmInvoice');
            if (btnConfirm) {
                btnConfirm.disabled = !((window.invoiceSelectedNFs.size || 0) > 0 && invoiceValue > 0);
            }
        };

        // Clear form
        window.clearInvoiceForm = () => {
            document.getElementById('invoiceCarrierFilter').value = '';
            document.getElementById('invoiceValue').value = '';
            document.getElementById('invoiceRef').value = '';
            window.invoiceSelectedNFs = new Map();
            window.invoiceVanOriginalValues = new Map(); // v3.19.5
            window.invoiceCurrentCarrier = '';
            window.filterInvoiceByCarrier('');
        };

        // v3.19.5 — Acerto de Frete VAN: atualiza valor real em tempo real ao digitar
        window.onVanFreteAcerto = (id, inputEl) => {
            const sId = String(id);
            const rawVal = String(inputEl.value || '').replace(',', '.');
            const realVal = parseFloat(rawVal) || 0;
            const suggestedVal = parseFloat(inputEl.dataset.suggested || 0) || 0;

            // Sempre guarda o valor sugerido original para o processInvoicePayment
            if (!window.invoiceVanOriginalValues) window.invoiceVanOriginalValues = new Map();
            window.invoiceVanOriginalValues.set(sId, suggestedVal);

            // Atualiza o total apenas se a NF estiver marcada
            if (window.invoiceSelectedNFs.has(sId)) {
                window.invoiceSelectedNFs.set(sId, realVal);
                window.updateInvoiceComparison();
            }
        };

        // v3.19.3 — ↻ Atualizar Valores: re-busca NFs do Firestore mantendo seleções, filtros e campos preenchidos
        window.refreshInvoiceValues = async () => {
            const btn = document.getElementById('btnRefreshInvoice');
            const currentCarrier = document.getElementById('invoiceCarrierFilter')?.value || '';

            if (!currentCarrier) {
                showToast('⚠️ Selecione uma transportadora antes de atualizar.', 'warning');
                return;
            }

            // 1. Salva IDs das NFs marcadas (a Map é resetada pelo filterInvoiceByCarrier)
            const savedIds = new Set(window.invoiceSelectedNFs ? window.invoiceSelectedNFs.keys() : []);

            // 2. Feedback visual no botão
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="material-icons-round" style="font-size:1.1rem;animation:spin 1s linear infinite;">sync</span> Atualizando...';
            }

            try {
                // 3. Re-executa o filtro com a mesma transportadora
                //    → busca getFullDispatchesHistory() novamente (dados frescos)
                //    → recalcula _invoiceValue de cada NF
                //    → rebuild completo do tbody
                await window.filterInvoiceByCarrier(currentCarrier);

                // 4. Restaura checkboxes marcados — com os NOVOS valores do data-value
                //    (se o frete foi recalculado, o valor novo será usado no total)
                let restored = 0;
                document.querySelectorAll('.invoice-nf-checkbox').forEach(cb => {
                    const id = String(cb.dataset.id);
                    if (savedIds.has(id)) {
                        cb.checked = true;
                        const newVal = parseFloat(cb.dataset.value || 0) || 0;
                        window.invoiceSelectedNFs.set(id, newVal);
                        restored++;
                    }
                });

                // 5. Reagrupa selecionadas no topo e recalcula total/diferença
                window._sortInvoiceRows?.();
                window.updateInvoiceComparison();

                const msg = restored > 0
                    ? `✅ Valores atualizados! ${restored} NF${restored !== 1 ? 's' : ''} restaurada${restored !== 1 ? 's' : ''}.`
                    : '✅ Valores atualizados do Firestore!';
                showToast(msg);

            } catch (err) {
                console.error('[refreshInvoiceValues]', err);
                showToast('❌ Erro ao atualizar valores. Tente novamente.', 'error');
            } finally {
                // 6. Restaura botão
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<span class="material-icons-round" style="font-size:1.1rem;">sync</span> Atualizar Valores';
                }
            }
        };

        // === v3.11.49: Validação de campos obrigatórios da Conferência ===
        const _invoiceFields = () => [
            {
                id: 'invFieldCarrier',
                valid: () => {
                    const v = document.getElementById('invoiceCarrierFilter')?.value || '';
                    return v.trim() !== '';
                }
            },
            {
                id: 'invFieldMonth',
                valid: () => {
                    // válido: "Todos os meses" marcado OU ao menos um mês específico selecionado
                    const allCb = document.getElementById('invoiceMonthAll');
                    if (allCb && allCb.checked) return true;
                    const any = document.querySelectorAll('#invoiceMonthOptions input[type="checkbox"]:not(#invoiceMonthAll):checked');
                    return any.length > 0;
                }
            },
            {
                id: 'invFieldValue',
                valid: () => {
                    const raw = document.getElementById('invoiceValue')?.value || '';
                    const num = parseFloat(raw.replace(/[^\d,.-]/g, '').replace(',', '.'));
                    return !isNaN(num) && num > 0;
                }
            },
            {
                id: 'invFieldRef',
                valid: () => {
                    const v = document.getElementById('invoiceRef')?.value || '';
                    return v.trim() !== '';
                }
            }
        ];

        window._validateInvoiceFields = () => {
            let ok = true;
            _invoiceFields().forEach(f => {
                const el = document.getElementById(f.id);
                if (!el) return;
                if (f.valid()) {
                    el.classList.remove('invoice-field-error');
                } else {
                    el.classList.add('invoice-field-error');
                    ok = false;
                }
            });
            return ok;
        };

        // Limpa erro de cada campo quando o usuário interage com ele
        (() => {
            const clearErr = (fieldId) => {
                document.getElementById(fieldId)?.classList.remove('invoice-field-error');
            };
            document.getElementById('invoiceCarrierFilter')?.addEventListener('change', () => clearErr('invFieldCarrier'));
            document.getElementById('invoiceValue')?.addEventListener('input', () => clearErr('invFieldValue'));
            document.getElementById('invoiceRef')?.addEventListener('input', () => clearErr('invFieldRef'));
            // Mês: limpa ao fechar o dropdown
            document.getElementById('invoiceMonthTrigger')?.addEventListener('click', () => {
                setTimeout(() => {
                    if (_invoiceFields()[1].valid()) clearErr('invFieldMonth');
                }, 200);
            });
        })();

        // Confirm payment
        // v3.11.30: usa valores do Map (por transportadora) para cálculo correto
        window.confirmInvoicePayment = async () => {
            // v3.11.49: Valida campos obrigatórios antes de prosseguir
            if (!window._validateInvoiceFields()) {
                Utils.showToast('Preencha todos os campos obrigatórios (marcados com *)', 'error');
                return;
            }

            const dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];

            // Calculate totals usando valores armazenados no Map (invoiceValue por transportadora)
            let selectedTotal = 0;
            window.invoiceSelectedNFs.forEach((value, id) => {
                selectedTotal += (value || 0);
            });

            const invoiceValue = parseFloat(document.getElementById('invoiceValue').value.replace(/[^\d,.-]/g, '').replace(',', '.')) || 0;

            // ✅ FIX v3.11.42: Arredondar para 2 casas decimais antes de comparar.
            // A soma de floats pode gerar imprecisão (ex: 134.77000000001 vs 134.77)
            // que aparece como R$ 0,00 na tela mas !== 0 na comparação exata.
            const selectedTotalRounded = Math.round(selectedTotal * 100) / 100;
            const invoiceValueRounded  = Math.round(invoiceValue  * 100) / 100;
            const difference = selectedTotalRounded - invoiceValueRounded;

            // Tolerância: só exige supervisor se diferença >= R$ 0,01
            if (Math.abs(difference) >= 0.01) {
                // Show supervisor modal
                const modal = document.getElementById('invoiceSupervisorModal');
                const details = document.getElementById('invoiceDiffDetails');
                details.innerHTML = `
                    <div style="font-size: 0.9rem;">
                        <div>Total NFs: <strong>${Utils.formatCurrency(selectedTotal)}</strong></div>
                        <div>Valor Fatura: <strong>${Utils.formatCurrency(invoiceValue)}</strong></div>
                        <div style="margin-top: 0.5rem; font-size: 1.2rem; color: #ef4444;">
                            Diferença: <strong>${difference > 0 ? '+' : ''}${Utils.formatCurrency(difference)}</strong>
                        </div>
                    </div>
                `;
                const passEl = document.getElementById('invoiceSupervisorPass');
                const justEl = document.getElementById('invoiceJustification');
                const errEl  = document.getElementById('invoiceSupervisorError');
                const btnForce = document.getElementById('btnForceInvoiceConfirm') || document.querySelector('#invoiceSupervisorModal .btn-primary');
                if (passEl) passEl.value = '';
                if (justEl) justEl.value = '';
                if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
                if (btnForce) { btnForce.disabled = false; btnForce.innerHTML = 'Confirmar'; }
                modal.style.display = 'flex';
                setTimeout(() => { if (passEl) passEl.focus(); }, 80);
                return;
            }

            // No difference - proceed directly
            window.processInvoicePayment();
        };

        // Force payment with supervisor/admin password (v3.25.5)
        window.forceInvoicePayment = async () => {
            const passEl = document.getElementById('invoiceSupervisorPass');
            const justEl = document.getElementById('invoiceJustification');
            const errEl  = document.getElementById('invoiceSupervisorError');
            const btnForce = document.getElementById('btnForceInvoiceConfirm') || document.querySelector('#invoiceSupervisorModal .btn-primary');

            const pass = passEl ? passEl.value : '';
            const justification = justEl ? justEl.value.trim() : '';

            const showModalError = (msg) => {
                if (errEl) {
                    errEl.textContent = msg;
                    errEl.style.display = 'block';
                }
                showToast(msg, 'error', 6500);
            };

            if (!pass || !pass.trim()) {
                showModalError('⚠️ Por favor, informe a senha do Supervisor ou Administrador.');
                if (passEl) passEl.focus();
                return;
            }

            if (!justification) {
                showModalError('⚠️ Por favor, informe a justificativa da divergência.');
                if (justEl) justEl.focus();
                return;
            }

            if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
            if (btnForce) { btnForce.disabled = true; btnForce.innerHTML = '⏳ Validando...'; }

            let supervisor = null;
            try {
                supervisor = await window.verifySupervisorCredentials(pass);
            } catch (err) {
                console.error('[Invoice] Erro ao validar credenciais de supervisor:', err);
            } finally {
                if (btnForce) { btnForce.disabled = false; btnForce.innerHTML = 'Confirmar'; }
            }

            if (!supervisor) {
                showModalError('❌ Senha incorreta ou usuário sem permissão de Supervisor/Administrador.');
                console.log('❌ [Invoice] Supervisor/Admin não encontrado ou senha incorreta');
                if (passEl) {
                    passEl.select();
                    passEl.focus();
                }
                return;
            }

            console.log('✅ [Invoice] Autorizado por:', supervisor.name, `(${supervisor.role})`);
            document.getElementById('invoiceSupervisorModal').style.display = 'none';
            await window.processInvoicePayment(justification, supervisor.name || supervisor.login);
        };

        // Process the payment (mark NFs as paid) — v3.25.11: batch atômico (dispatches_db + invoice_history_db), try/finally e timeout
        window.processInvoicePayment = async (justification = '', authorizedBy = '') => {
            // v3.16.22: Proteção contra duplo clique — evita duplicação no histórico e log
            if (window._invoicePaymentInProgress) {
                console.warn('[Invoice] Pagamento já em andamento. Duplo clique ignorado.');
                return;
            }
            window._invoicePaymentInProgress = true;

            const _withTimeout = (promise, ms, label) => Promise.race([
                promise,
                new Promise((_, reject) => setTimeout(() => reject(new Error(`Tempo esgotado (${Math.round(ms / 1000)}s) em: ${label}`)), ms))
            ]);

            // Desabilita botões durante o processamento
            const _btnConfirm = document.getElementById('btnConfirmInvoice');
            const _btnForce   = document.getElementById('btnForceInvoiceConfirm') || document.querySelector('#invoiceSupervisorModal .btn-primary');
            if (_btnConfirm) { _btnConfirm.disabled = true; _btnConfirm.innerHTML = '⏳ Processando...'; }
            if (_btnForce)   { _btnForce.disabled   = true; }

            try {
                console.log('💳 [Invoice] Iniciando processamento de pagamento...');
                console.log('💳 [Invoice] NFs selecionadas:', [...window.invoiceSelectedNFs]);

                const selectedIds = [...window.invoiceSelectedNFs.keys()];
                if (selectedIds.length === 0) {
                    showToast('⚠️ Nenhuma NF selecionada para conferência.', 'warning');
                    return;
                }

                // Carrega NFs selecionadas em paralelo com timeout individual (10s) e fallback local/cache
                const localSnapshot = Utils.getStorage('dispatches') || [];
                const fullSnapshot  = window._dispatchesFullCache || Utils._fullDispatchesHistoryCache || [];
                const loadedList = await Promise.all(selectedIds.map(async (id) => {
                    let d = null;
                    if (window.db && Utils.Cloud && Utils.Cloud.tenantId) {
                        try {
                            const doc = await _withTimeout(
                                window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                                    .collection('dispatches_db').doc(String(id)).get(),
                                10000,
                                `carregar NF ${id}`
                            );
                            if (doc.exists) {
                                d = { id: doc.id, ...doc.data() };
                            }
                        } catch (e) {
                            console.warn(`[Invoice] Fallback local para NF ID ${id} (${e.message})`);
                        }
                    }
                    if (!d) d = localSnapshot.find(x => String(x.id) === String(id));
                    if (!d) d = fullSnapshot.find(x => String(x.id) === String(id));
                    if (!d) console.warn(`[Invoice] NF com ID ${id} selecionada mas não encontrada no banco ou cache local.`);
                    return d ? { ...d } : null;
                }));
                const dispatches = loadedList.filter(Boolean);
                console.log('💳 [Invoice] Total de despachos selecionados carregados:', dispatches.length);

                if (dispatches.length === 0) {
                    throw new Error('Não foi possível carregar os dados das NFs selecionadas. Recarregue a página e tente novamente.');
                }

                const invoiceRef = document.getElementById('invoiceRef').value.trim() || 'N/A';
                const invoiceValue = parseFloat(document.getElementById('invoiceValue').value.replace(/[^\d,.-]/g, '').replace(',', '.')) || 0;
                const carrier = window.invoiceCurrentCarrier;
                const loggedUser = Utils.getStorage('logged_user');
                const userName = loggedUser ? (loggedUser.name || loggedUser.login) : 'Sistema';

                // v3.14.56: helper para detectar se o pagamento é para transportadora de redespacho
                const _carrierNorm2 = (s) => s ? s.toUpperCase().trim().replace(/\s+/g, '') : '';
                const _carrierN2 = _carrierNorm2(carrier);
                const _isRedespPayment = (d) => {
                    const mainN = _carrierNorm2(d.carrier);
                    const mainMatch = mainN === _carrierN2 || mainN.startsWith(_carrierN2) || _carrierN2.startsWith(mainN);
                    const newRedespN = _carrierNorm2(d.redespCarrier);
                    const newRedesp = d.redespCarrier && (newRedespN === _carrierN2 || newRedespN.startsWith(_carrierN2) || _carrierN2.startsWith(newRedespN));
                    const legRedespN = _carrierNorm2(d.redespacho);
                    const legRedesp = !d.redespCarrier && d.redespacho && d.redespacho !== '-' && (legRedespN === _carrierN2 || legRedespN.startsWith(_carrierN2) || _carrierN2.startsWith(legRedespN));
                    return (newRedesp || legRedesp) && !mainMatch;
                };

                // Mark selected NFs as paid
                let paidCount = 0;
                let totalPaid = 0;
                const paidNFs = [];
                const nowIso = new Date().toISOString();

                // Update para transportadora PRINCIPAL
                const paidUpdate = {
                    status: 'Pago',
                    paidAt: nowIso,
                    invoiceRef: invoiceRef,
                    paidBy: userName,
                    ...(justification ? { paymentNote: justification } : {}),
                    ...(authorizedBy ? { authorizedBy: authorizedBy } : {})
                };

                // v3.14.56: Update SEPARADO para redespacho — não altera `status`
                const redespUpdate = {
                    redespPago: true,
                    redespPaidAt: nowIso,
                    redespInvoiceRef: invoiceRef,
                    redespPaidBy: userName,
                    ...(justification ? { redespPaymentNote: justification } : {}),
                    ...(authorizedBy ? { redespAuthorizedBy: authorizedBy } : {})
                };

                dispatches.forEach(d => {
                    const sId = String(d.id);
                    if (window.invoiceSelectedNFs.has(sId)) {
                        const invoiceVal = window.invoiceSelectedNFs.get(sId) || 0;
                        const isRedesp = _isRedespPayment(d);
                        console.log(`💳 [Invoice] NF ${d.invoice} (ID: ${d.id}) - ${isRedesp ? '🔄 REDESPACHO' : '⭐ PRINCIPAL'} - valor: ${invoiceVal}`);
                        Object.assign(d, isRedesp ? redespUpdate : paidUpdate);

                        // v3.19.5: Acerto VAN — grava valor real negociado e vanDiff no despacho
                        if (!isRedesp && window.invoiceVanOriginalValues?.has(sId)) {
                            const suggestedVal = window.invoiceVanOriginalValues.get(sId);
                            const realVal = invoiceVal;
                            const vDiff = Math.round((suggestedVal - realVal) * 100) / 100;
                            Object.assign(d, {
                                originalTotal: suggestedVal,
                                total: realVal,
                                vanDiff: vDiff,
                                vanAcertado: true,
                                vanAcertadoAt: nowIso,
                                vanAcertadoPor: userName
                            });
                            console.log(`💳 [VAN Acerto] NF ${d.invoice} — Sugerido: ${suggestedVal} | Real: ${realVal} | Diff: ${vDiff}`);
                        }

                        paidCount++;
                        totalPaid += invoiceVal;
                        paidNFs.push(d.invoice);
                    }
                });

                console.log(`💳 [Invoice] NFs marcadas como pagas: ${paidCount}`);

                // Prepara o registro do histórico ANTES do commit para gravar TUDO atomicamente no mesmo batch
                const newHistoryEntry = {
                    id: Date.now(),
                    date: nowIso,
                    carrier: carrier,
                    invoiceRef: invoiceRef,
                    invoiceValue: invoiceValue,
                    calculatedValue: Math.round(totalPaid * 100) / 100,
                    difference: Math.round((totalPaid - invoiceValue) * 100) / 100,
                    nfCount: paidCount,
                    nfList: paidNFs,
                    confirmedBy: userName,
                    authorizedBy: authorizedBy || null,
                    justification: justification || null
                };

                // 1. Firestore — COMMIT ATÔMICO de dispatches_db + invoice_history_db juntos!
                if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                    const tenantRef = window.db.collection('tenants').doc(Utils.Cloud.tenantId);
                    const toCommit  = dispatches.filter(d => window.invoiceSelectedNFs.has(String(d.id)));
                    const BATCH_LIMIT = 440;
                    const totalChunks = Math.max(1, Math.ceil(toCommit.length / BATCH_LIMIT));

                    for (let c = 0; c < totalChunks; c++) {
                        const chunk = toCommit.slice(c * BATCH_LIMIT, (c + 1) * BATCH_LIMIT);
                        const batch = window.db.batch();
                        chunk.forEach(d => {
                            const docRef = tenantRef.collection('dispatches_db').doc(String(d.id));
                            batch.set(docRef, { ...d }, { merge: true });
                        });
                        if (c === totalChunks - 1) {
                            const histRef = tenantRef.collection('invoice_history_db').doc(String(newHistoryEntry.id));
                            batch.set(histRef, newHistoryEntry);
                        }
                        await _withTimeout(
                            batch.commit(),
                            20000,
                            `gravar conferência no servidor (lote ${c + 1}/${totalChunks})`
                        );
                    }
                    console.log(`💳 [Invoice] ${toCommit.length} NF(s) + histórico #${newHistoryEntry.id} persistidos atomicamente no Firestore!`);
                }

                // 2. localStorage (atualiza apenas após commit bem-sucedido no servidor)
                const localDispatches = Utils.getStorage('dispatches') || [];
                dispatches.forEach(d => {
                    const idx = localDispatches.findIndex(x => String(x.id) === String(d.id));
                    if (idx !== -1) localDispatches[idx] = d;
                    else localDispatches.push(d);
                });
                Utils.setStorage('dispatches', localDispatches);

                // 3. Caches em memória (usa objeto completo `d`, preservando redespUpdate vs paidUpdate)
                [window._dispatchesFullCache, Utils._fullDispatchesHistoryCache].forEach(cacheArr => {
                    if (!Array.isArray(cacheArr)) return;
                    dispatches.forEach(d => {
                        const sId = String(d.id);
                        if (window.invoiceSelectedNFs.has(sId)) {
                            const ci = cacheArr.findIndex(x => String(x.id) === sId);
                            if (ci !== -1) Object.assign(cacheArr[ci], d);
                            else cacheArr.push(d);
                        }
                    });
                });

                // 4. Salva histórico no localStorage
                const invoiceHistory = Utils.getStorage('invoice_history') || [];
                invoiceHistory.push(newHistoryEntry);
                Utils.setStorage('invoice_history', invoiceHistory);

                // Limpa os Maps após pagamento confirmado
                window.invoiceSelectedNFs = new Map();
                window.invoiceVanOriginalValues = new Map();

                showToast(`✅ ${paidCount} NF(s) conferida(s) e fatura ${invoiceRef} registrada!`, 'success');

                // ── AUDIT LOG (não bloqueia finalização) ──
                if (Utils.writeLog) {
                    Utils.writeLog(
                        'INVOICE_PAYMENT', 'Conferência de Fatura',
                        `${carrier} — ${paidNFs.join(', ')} — ${Utils.formatCurrency(totalPaid)} (Ref: ${invoiceRef})`,
                        null,
                        { carrier, paidNFs, totalPaid, invoiceRef, invoiceValue, authorizedBy: authorizedBy || null }
                    );
                }

                // Clear form and refresh
                window.clearInvoiceForm();
                window.initInvoiceSection();

                // Atualizar também a tabela de Montagem de Carga se estiver visível
                if (window.renderAppHistory) {
                    window.renderAppHistory();
                }

                console.log('💳 [Invoice] Processamento concluído!');
            } catch (err) {
                console.error('❌ [Invoice] Erro ao processar conferência de fatura:', err);
                showToast(`❌ Não foi possível concluir a conferência: ${err.message}. Tente novamente.`, 'error', 8000);
            } finally {
                // SEMPRE libera a trava e restaura os botões — nunca mais trava em "Processando..."
                window._invoicePaymentInProgress = false;
                const _btnConfirmEnd = document.getElementById('btnConfirmInvoice');
                const _btnForceEnd   = document.getElementById('btnForceInvoiceConfirm') || document.querySelector('#invoiceSupervisorModal .btn-primary');
                if (_btnConfirmEnd) {
                    _btnConfirmEnd.disabled = false;
                    _btnConfirmEnd.innerHTML = '<span class="material-icons-round" style="font-size:1.1rem">check_circle</span> CONFIRMAR CONFERÊNCIA';
                }
                if (_btnForceEnd) {
                    _btnForceEnd.disabled = false;
                    _btnForceEnd.innerHTML = 'Confirmar';
                }
            }
        };
        // ==========================================
        // ANÁLISE DE FATURAS CONFERIDAS - v3.11.20
        // ==========================================

        // Alterna entre sub-abas da seção de Conferência de Fatura
        window.showInvoiceTab = (tab) => {
            const tabConferir = document.getElementById('invoice-tab-conferir');
            const tabAnalysis = document.getElementById('invoice-tab-analysis');
            const btnConferir = document.getElementById('btnTabConferir');
            const btnAnalysis = document.getElementById('btnTabAnalysis');

            if (tab === 'conferir') {
                if (tabConferir) tabConferir.style.display = '';
                if (tabAnalysis) tabAnalysis.style.display = 'none';
                if (btnConferir) {
                    btnConferir.style.borderBottom = '2.5px solid var(--primary-color)';
                    btnConferir.style.color = 'var(--primary-color)';
                    btnConferir.style.background = 'rgba(59,130,246,0.08)';
                }
                if (btnAnalysis) {
                    btnAnalysis.style.borderBottom = '2.5px solid transparent';
                    btnAnalysis.style.color = 'var(--text-secondary)';
                    btnAnalysis.style.background = 'transparent';
                }
            } else {
                if (tabConferir) tabConferir.style.display = 'none';
                if (tabAnalysis) tabAnalysis.style.display = '';
                if (btnAnalysis) {
                    btnAnalysis.style.borderBottom = '2.5px solid var(--primary-color)';
                    btnAnalysis.style.color = 'var(--primary-color)';
                    btnAnalysis.style.background = 'rgba(59,130,246,0.08)';
                }
                if (btnConferir) {
                    btnConferir.style.borderBottom = '2.5px solid transparent';
                    btnConferir.style.color = 'var(--text-secondary)';
                    btnConferir.style.background = 'transparent';
                }
                window.renderInvoiceAnalysis();
            }
        };

        // Carrega dados e popula os filtros da aba de análise
        window.renderInvoiceAnalysis = async () => {
            // Sempre tenta sincronizar do Firestore antes de renderizar
            if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                try {
                    const snap = await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('invoice_history_db').get();
                    if (!snap.empty) {
                        const fsHistory = snap.docs.map(d => d.data());
                        // v3.16.17 FIX: MERGE em vez de SUBSTITUIR.
                        // Se o save no Firestore falhou (silencioso), a entrada ficou só no
                        // localStorage. Ao substituir, ela sumia. Agora fazemos union por ID.
                        const localHistory = Utils.getStorage('invoice_history') || [];
                        const merged = [...fsHistory];
                        localHistory.forEach(lh => {
                            if (lh.id && !merged.find(fh => String(fh.id) === String(lh.id))) {
                                merged.push(lh);
                                // Tenta salvar no Firestore os que estavam só locais
                                if (window.db) {
                                    window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                                        .collection('invoice_history_db').doc(String(lh.id))
                                        .set(lh)
                                        .then(() => console.log(`🔄 [InvoiceAnalysis] Entrada local ${lh.id} sincronizada para Firestore.`))
                                        .catch(e => console.warn('[InvoiceAnalysis] Falha ao re-salvar entrada local:', e));
                                }
                            }
                        });
                        Utils.setStorage('invoice_history', merged);
                        console.log(`🔄 [Invoice Analysis] invoice_history mesclado: ${merged.length} registros (FS:${fsHistory.length} + local extras:${merged.length - fsHistory.length})`);
                    }
                } catch (e) {
                    console.warn('[Invoice Analysis] Falha ao sincronizar do Firestore:', e);
                }
            }


            const history = Utils.getStorage('invoice_history') || [];

            // Popula o select de transportadoras com base no histórico
            const carriers = [...new Set(history.map(h => h.carrier).filter(Boolean))].sort();
            const carrierFilter = document.getElementById('analysisCarrierFilter');
            if (carrierFilter) {
                const currentVal = carrierFilter.value;
                carrierFilter.innerHTML = '<option value="">Todas</option>';
                carriers.forEach(c => {
                    carrierFilter.innerHTML += `<option value="${c}"${currentVal === c ? ' selected' : ''}>${c}</option>`;
                });
            }

            window.filterInvoiceAnalysis();
        };

        // v3.25.11: Recupera conferências perdidas a partir de DUAS fontes:
        // (1) Log de Auditoria (audit_log) e (2) NFs já marcadas como Pagas em dispatches_db
        // nos últimos 90 dias que ficaram órfãs sem registro correspondente em invoice_history_db.
        window.recoverInvoiceFromAuditLog = async () => {
            if (!window.db || !Utils.Cloud || !Utils.Cloud.hasTenant()) {
                showToast('❌ Conexão com servidor não disponível.', 'error'); return;
            }
            showToast('🔍 Buscando conferências perdidas no Auditoria e NFs pagas órfãs...');

            try {
                const tenantRef = window.db.collection('tenants').doc(Utils.Cloud.tenantId);
                const normStr = (s) => String(s || '').toUpperCase().trim().replace(/\s+/g, '');

                // 1. Carrega audit_log, invoice_history_db e NFs pagas em paralelo
                const [auditSnap, histSnap, paidSnap, redespPaidSnap] = await Promise.all([
                    tenantRef.collection('audit_log').where('action', '==', 'INVOICE_PAYMENT').get().catch(() => ({ empty: true, docs: [] })),
                    tenantRef.collection('invoice_history_db').get(),
                    tenantRef.collection('dispatches_db').where('status', '==', 'Pago').get().catch(() => ({ empty: true, docs: [] })),
                    tenantRef.collection('dispatches_db').where('redespPago', '==', true).get().catch(() => ({ empty: true, docs: [] }))
                ]);

                const existingHistory = histSnap.docs.map(d => d.data());

                const _existsIn = (list, carrier, ref) => {
                    const cN = normStr(carrier);
                    const rN = normStr(ref);
                    return list.some(h => normStr(h.carrier) === cN && normStr(h.invoiceRef) === rN);
                };

                const toRecreate = [];

                // 2. Fonte A — Log de Auditoria (INVOICE_PAYMENT)
                (auditSnap.docs || []).forEach(doc => {
                    const entry = doc.data();
                    const after = entry.after || {};
                    if (!after.carrier || !after.invoiceRef) return;
                    if (_existsIn(existingHistory, after.carrier, after.invoiceRef)) return;
                    if (_existsIn(toRecreate, after.carrier, after.invoiceRef)) return;

                    const calcVal = Math.round(Number(after.totalPaid || 0) * 100) / 100;
                    const invVal  = Math.round(Number(after.invoiceValue || calcVal) * 100) / 100;
                    toRecreate.push({
                        id:              new Date(entry.timestamp).getTime() || Date.now() + toRecreate.length,
                        date:            entry.timestamp || new Date().toISOString(),
                        carrier:         after.carrier,
                        invoiceRef:      String(after.invoiceRef).trim(),
                        invoiceValue:    invVal,
                        calculatedValue: calcVal,
                        difference:      Math.round((calcVal - invVal) * 100) / 100,
                        nfCount:         (after.paidNFs || []).length,
                        nfList:          after.paidNFs || [],
                        confirmedBy:     entry.user || 'Recuperado',
                        authorizedBy:    after.authorizedBy || null,
                        justification:   null,
                        _recoveredFromAudit: true
                    });
                });

                // 3. Fonte B — NFs pagas órfãs em dispatches_db (últimos 90 dias) sem fatura em invoice_history_db
                const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
                const orphanGroups = new Map();

                const _addOrphan = (carrier, ref, paidAt, paidBy, authBy, note, nfNum, valor) => {
                    if (!carrier || !ref || String(ref).trim() === 'N/A') return;
                    const ts = paidAt ? new Date(paidAt).getTime() : 0;
                    if (!ts || isNaN(ts) || ts < cutoffMs) return;
                    if (_existsIn(existingHistory, carrier, ref)) return;
                    if (_existsIn(toRecreate, carrier, ref)) return;

                    const key = `${normStr(carrier)}||${normStr(ref)}`;
                    if (!orphanGroups.has(key)) {
                        orphanGroups.set(key, {
                            id:              ts + orphanGroups.size,
                            date:            paidAt,
                            carrier:         carrier,
                            invoiceRef:      String(ref).trim(),
                            calculatedValue: 0,
                            nfList:          [],
                            confirmedBy:     paidBy || 'Recuperado',
                            authorizedBy:    authBy || null,
                            justification:   note || null,
                            _recoveredFromDispatches: true
                        });
                    }
                    const grp = orphanGroups.get(key);
                    if (nfNum && !grp.nfList.includes(nfNum)) grp.nfList.push(nfNum);
                    grp.calculatedValue = Math.round((grp.calculatedValue + (Number(valor) || 0)) * 100) / 100;
                    if (ts > new Date(grp.date).getTime()) grp.date = paidAt;
                };

                (paidSnap.docs || []).forEach(doc => {
                    const d = doc.data();
                    if (!d || d.status !== 'Pago' || !d.invoiceRef) return;
                    const redespVal = d.redespTotal || ((!d.redespTotal && d.redespCarrier && d.pedagio) ? Number(d.pedagio) : 0);
                    const mainVal = (d.mainTotal != null && d.mainTotal !== d.total)
                        ? Number(d.mainTotal)
                        : Math.max(0, Number(d.total || 0) - Number(redespVal || 0));
                    _addOrphan(d.carrier, d.invoiceRef, d.paidAt, d.paidBy, d.authorizedBy, d.paymentNote, d.invoice, mainVal);
                });

                (redespPaidSnap.docs || []).forEach(doc => {
                    const d = doc.data();
                    if (!d || !d.redespPago || !d.redespInvoiceRef) return;
                    const rCarrier = d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : '');
                    const rVal = Number(d.redespTotal || d.pedagio || 0);
                    _addOrphan(rCarrier, d.redespInvoiceRef, d.redespPaidAt, d.redespPaidBy, d.redespAuthorizedBy, d.redespPaymentNote, d.invoice, rVal);
                });

                orphanGroups.forEach(grp => {
                    grp.invoiceValue = grp.calculatedValue;
                    grp.difference   = 0;
                    grp.nfCount      = grp.nfList.length;
                    toRecreate.push(grp);
                });

                if (toRecreate.length === 0) {
                    showToast('✅ Nenhuma conferência perdida ou NF órfã encontrada. Análise está completa!', 'success');
                    return;
                }

                // Ordena da mais recente para a mais antiga
                toRecreate.sort((a, b) => new Date(b.date) - new Date(a.date));

                // 4. Mostra resumo e pede confirmação
                const summary = toRecreate.slice(0, 15).map(m =>
                    `• ${m.carrier} — Fatura: ${m.invoiceRef} — NFs: ${(m.nfList || []).join(', ')} — ${Utils.formatCurrency(m.calculatedValue || 0)} (${new Date(m.date).toLocaleDateString('pt-BR')})`
                ).join('\n') + (toRecreate.length > 15 ? `\n... e mais ${toRecreate.length - 15} fatura(s)` : '');

                if (!confirm(`${toRecreate.length} conferência(s) perdida(s) encontrada(s):\n\n${summary}\n\nRecriar na Análise de Faturas?`)) return;

                // 5. Recria as entradas no Firestore + localStorage
                const localHistory = Utils.getStorage('invoice_history') || [];
                let recovered = 0;

                for (const newEntry of toRecreate) {
                    await tenantRef.collection('invoice_history_db').doc(String(newEntry.id)).set(newEntry);
                    if (!localHistory.find(h => String(h.id) === String(newEntry.id))) {
                        localHistory.push(newEntry);
                    }
                    recovered++;
                }

                Utils.setStorage('invoice_history', localHistory);
                showToast(`✅ ${recovered} conferência(s) recuperada(s) com sucesso!`, 'success');

                // Atualiza a tela
                await window.renderInvoiceAnalysis();

            } catch (e) {
                console.error('[RecoverInvoice] Erro:', e);
                showToast('❌ Erro ao recuperar: ' + e.message, 'error');
            }
        };
        // Aplica filtros e renderiza todas as seções da aba de análise
        window.filterInvoiceAnalysis = () => {
            const history = Utils.getStorage('invoice_history') || [];

            const carrierVal = document.getElementById('analysisCarrierFilter')?.value || '';
            const monthVal   = document.getElementById('analysisMonthFilter')?.value   || '';
            const statusVal  = document.getElementById('analysisStatusFilter')?.value  || '';
            // v3.19.2: filtro por número de NF — busca em todas as faturas pagas
            const nfVal      = (document.getElementById('analysisNfFilter')?.value || '').trim();

            // Filtra o histórico
            let filtered = history.filter(h => {
                if (carrierVal && h.carrier !== carrierVal) return false;
                if (monthVal) {
                    const [yr, mo] = monthVal.split('-');
                    const d = new Date(h.date);
                    if (d.getFullYear().toString() !== yr ||
                        (d.getMonth() + 1).toString().padStart(2, '0') !== mo) return false;
                }
                if (statusVal === 'conforme'     && Math.abs(h.difference || 0) >= 0.01) return false;
                if (statusVal === 'nao-conforme' && Math.abs(h.difference || 0)  < 0.01) return false;
                // v3.19.2: filtra faturas que contêm a NF buscada
                if (nfVal) {
                    const nfListStr = (h.nfList || []).map(n => String(n));
                    if (!nfListStr.some(n => n.includes(nfVal))) return false;
                }
                return true;
            });

            // Ordena por data decrescente
            filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

            // ── CARDS DE RESUMO ──────────────────────────────
            const total        = filtered.length;
            const conformes    = filtered.filter(h => Math.abs(h.difference || 0) < 0.01).length;
            const naoConformes = total - conformes;
            const divTot       = filtered
                .filter(h => Math.abs(h.difference || 0) >= 0.01)
                .reduce((s, h) => s + Math.abs(h.difference || 0), 0);

            const safeSet = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            safeSet('analysisCardTotal',           total);
            safeSet('analysisCardConformes',       conformes);
            safeSet('analysisCardConformesPct',    total > 0 ? `${Math.round(conformes    / total * 100)}% do total` : '—');
            safeSet('analysisCardNaoConformes',    naoConformes);
            safeSet('analysisCardNaoConformesPct', total > 0 ? `${Math.round(naoConformes / total * 100)}% do total` : '—');
            safeSet('analysisCardDivergencia',     Utils.formatCurrency(divTot));

            const countEl = document.getElementById('analysisInvoiceCount');
            if (countEl) countEl.textContent = `${total} fatura${total !== 1 ? 's' : ''}`;

            // ── TABELA DE FATURAS CONFERIDAS (com NFs expandíveis) ─────────────────
            const tbody = document.getElementById('analysisInvoiceBody');
            if (tbody) {
                if (filtered.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:2rem;color:var(--text-secondary);">Nenhuma fatura encontrada com os filtros selecionados.</td></tr>`;
                } else {
                    // Carrega dispatches do localStorage para montar os detalhes das NFs
                    const _allDispatches = Utils.getStorage('dispatches') || [];

                    tbody.innerHTML = filtered.map(h => {
                        const isConf    = Math.abs(h.difference || 0) < 0.01; // v3.17.8 FIX: tolerância sub-centavo
                        const diffAbs   = Math.abs(h.difference || 0);
                        const diffColor = isConf ? '#10b981' : (h.difference < 0 ? '#ef4444' : '#3b82f6');
                        const diffSign  = (h.difference || 0) > 0 ? '+' : '';
                        const badge     = isConf
                            ? `<span style="background:rgba(16,185,129,0.12);color:#10b981;border:1px solid rgba(16,185,129,0.3);border-radius:5px;padding:2px 9px;font-size:0.73rem;font-weight:700;white-space:nowrap;">\u2705 Conforme</span>`
                            : `<span style="background:rgba(239,68,68,0.1);color:#ef4444;border:1px solid rgba(239,68,68,0.3);border-radius:5px;padding:2px 9px;font-size:0.73rem;font-weight:700;white-space:nowrap;">\u26a0\ufe0f N\u00e3o Conforme</span>`;
                        const authInfo  = h.authorizedBy
                            ? `<br><span style="font-size:0.7rem;color:var(--accent-warning);">Auth: ${h.authorizedBy}</span>` : '';
                        const justTitle = h.justification ? ` title="Justif.: ${h.justification}"` : '';

                        // v3.16.6: monta linhas das NFs recolhidas nesta fatura
                        const nfNums = h.nfList || [];
                        const nfCount = nfNums.length || h.nfCount || 0;
                        let nfDetailRows = '';
                        if (nfNums.length > 0) {
                            nfDetailRows = nfNums.map(nfNum => {
                                const d = _allDispatches.find(x =>
                                    String(x.invoice) === String(nfNum) &&
                                    (x.invoiceRef === h.invoiceRef || x.redespInvoiceRef === h.invoiceRef)
                                );
                                const depDate = d && d.date ? new Date(d.date).toLocaleDateString('pt-BR') : '—';
                                const city    = d ? `${d.city || ''}${d.neighborhood ? ' / ' + d.neighborhood : ''}` : '—';
                                const client  = d ? (d.client || '—') : '—';
                                const val     = d ? Utils.formatCurrency(d.total || 0) : '—';
                                return `<tr style="background:rgba(255,255,255,0.02);">
                                    <td style="padding:5px 10px;font-weight:600;font-size:0.79rem;">${nfNum}</td>
                                    <td style="padding:5px 10px;font-size:0.79rem;">${client}</td>
                                    <td style="padding:5px 10px;font-size:0.79rem;">${city}</td>
                                    <td style="padding:5px 10px;text-align:center;font-size:0.79rem;">${depDate}</td>
                                    <td style="padding:5px 10px;text-align:right;font-weight:600;font-size:0.79rem;color:#10b981;">${val}</td>
                                </tr>`;
                            }).join('');
                        } else {
                            nfDetailRows = `<tr><td colspan="5" style="padding:8px 10px;text-align:center;font-size:0.79rem;color:var(--text-secondary);">Detalhes das NFs n\u00e3o dispon\u00edveis</td></tr>`;
                        }

                        const subTable = `
                            <tr id="nfs-expand-${h.id}" style="display:none;">
                                <td colspan="10" style="padding:0;">
                                    <div style="margin:0 0 0.5rem 2.5rem;border-left:3px solid rgba(99,102,241,0.4);">
                                        <table style="width:100%;border-collapse:collapse;font-size:0.79rem;">
                                            <thead>
                                                <tr style="background:rgba(99,102,241,0.08);">
                                                    <th style="padding:6px 10px;text-align:left;color:var(--text-secondary);font-weight:600;">NF</th>
                                                    <th style="padding:6px 10px;text-align:left;color:var(--text-secondary);font-weight:600;">Cliente</th>
                                                    <th style="padding:6px 10px;text-align:left;color:var(--text-secondary);font-weight:600;">Cidade / Bairro</th>
                                                    <th style="padding:6px 10px;text-align:center;color:var(--text-secondary);font-weight:600;">Data Desp.</th>
                                                    <th style="padding:6px 10px;text-align:right;color:var(--text-secondary);font-weight:600;">Valor Frete</th>
                                                </tr>
                                            </thead>
                                            <tbody>${nfDetailRows}</tbody>
                                        </table>
                                    </div>
                                </td>
                            </tr>`;

                        return `
                            <tr${justTitle} style="cursor:pointer;" onclick="window.toggleAnalysisNFs('${h.id}')">
                                <td style="font-size:0.82rem;">${new Date(h.date).toLocaleDateString('pt-BR')}</td>
                                <td style="font-weight:600;">${h.carrier || '\u2014'}</td>
                                <td style="font-size:0.82rem;">${h.invoiceRef || '\u2014'}</td>
                                <td style="text-align:center;">
                                    <span style="display:inline-flex;align-items:center;gap:4px;">
                                        <span class="material-icons-round" id="expand-icon-${h.id}" style="font-size:0.9rem;color:var(--accent-primary);transition:transform 0.2s;">expand_more</span>
                                        ${nfCount}
                                    </span>
                                </td>
                                <td style="text-align:right;font-weight:600;color:#10b981;">${Utils.formatCurrency(h.calculatedValue || 0)}</td>
                                <td style="text-align:right;font-weight:600;color:#f59e0b;">${Utils.formatCurrency(h.invoiceValue || 0)}</td>
                                <td style="text-align:right;font-weight:700;color:${diffColor};">${isConf ? '\u2014' : diffSign + Utils.formatCurrency(diffAbs)}</td>
                                <td style="text-align:center;">${badge}</td>
                                <td style="font-size:0.8rem;">${h.confirmedBy || '\u2014'}${authInfo}</td>
                                <td style="text-align:center;" onclick="event.stopPropagation()">
                                    <div style="display:flex;flex-direction:column;gap:3px;align-items:center;">
                                        <button class="btn-imprimir" onclick="window.printInvoiceReport('${h.id}')" style="background:none;border:1px solid rgba(99,102,241,0.4);border-radius:6px;padding:2px 6px;cursor:pointer;color:var(--accent-primary);font-size:0.72rem;font-family:inherit;display:inline-flex;align-items:center;gap:2px;white-space:nowrap;">
                                            <span class="material-icons-round" style="font-size:0.85rem;">print</span>Imprimir
                                        </button>
                                        <button class="btn-estornar" onclick="event.stopPropagation(); window.showEstornoModal('${h.id}')" data-hid="${h.id}" style="background:none;border:1px solid rgba(239,68,68,0.4);border-radius:6px;padding:2px 6px;cursor:pointer;color:#ef4444;font-size:0.72rem;font-family:inherit;display:inline-flex;align-items:center;gap:2px;white-space:nowrap;">
                                            <span class="material-icons-round" style="font-size:0.85rem;">undo</span>Estornar
                                        </button>
                                    </div>
                                </td>
                            </tr>
                            ${subTable}`;
                    }).join('');

                    // v3.19.2: se há filtro de NF, auto-expande as faturas e destaca a NF buscada
                    if (nfVal) {
                        filtered.forEach(h => {
                            const row = document.getElementById(`nfs-expand-${h.id}`);
                            const icon = document.getElementById(`expand-icon-${h.id}`);
                            if (row) { row.style.display = ''; }
                            if (icon) icon.style.transform = 'rotate(180deg)';
                            // Destaca em amarelo a linha da NF buscada dentro da sub-tabela
                            if (row) {
                                row.querySelectorAll('tbody tr').forEach(tr => {
                                    const nfCell = tr.querySelector('td:first-child');
                                    if (nfCell && String(nfCell.textContent || '').includes(nfVal)) {
                                        tr.style.background = 'rgba(251,191,36,0.18)';
                                        tr.style.outline = '1px solid rgba(251,191,36,0.5)';
                                    }
                                });
                            }
                        });
                    }

                    // v3.16.6: toggle expand por fatura
                    window.toggleAnalysisNFs = (hid) => {
                        const row  = document.getElementById(`nfs-expand-${hid}`);
                        const icon = document.getElementById(`expand-icon-${hid}`);
                        if (!row) return;
                        const isOpen = row.style.display !== 'none';
                        row.style.display  = isOpen ? 'none' : '';
                        if (icon) icon.style.transform = isOpen ? '' : 'rotate(180deg)';
                    };

                    // FIX v3.17.5: event delegation mantida como fallback, mas o onclick inline no botão
                    // é o handler primário (stopPropagation no <td> pai bloqueava a delegação antes)
                    tbody.addEventListener('click', function estornoDelegate(e) {
                        const btn = e.target.closest('.btn-estornar');
                        if (!btn) return;
                        const hid = btn.getAttribute('data-hid');
                        if (hid) window.showEstornoModal(hid);
                    });
                }
            }

            // ── RELATÓRIO DE DIVERGÊNCIA POR TRANSPORTADORA ──
            const naoConformesArr = filtered.filter(h => Math.abs(h.difference || 0) >= 0.01);
            const divSection = document.getElementById('analysisDivergenceSection');
            if (divSection) divSection.style.display = naoConformesArr.length > 0 ? '' : 'none';

            // Agrupa não-conformes filtrados por transportadora
            const byCarrier = {};
            naoConformesArr.forEach(h => {
                const c = h.carrier || 'Sem transportadora';
                if (!byCarrier[c]) {
                    byCarrier[c] = { carrier: c, count: 0, totalDiff: 0, maxDiff: 0, faturas: [] };
                }
                byCarrier[c].count++;
                byCarrier[c].totalDiff += (h.difference || 0);
                byCarrier[c].maxDiff    = Math.max(byCarrier[c].maxDiff, Math.abs(h.difference || 0));
                byCarrier[c].faturas.push(h);
            });

            // Conta o total de faturas por transportadora no histórico completo (para o %)
            const totalByCarrier = {};
            history.forEach(h => {
                const c = h.carrier || 'Sem transportadora';
                totalByCarrier[c] = (totalByCarrier[c] || 0) + 1;
            });

            const divBody = document.getElementById('analysisDivergenceBody');
            if (divBody) {
                const rows = Object.values(byCarrier).sort((a, b) => Math.abs(b.totalDiff) - Math.abs(a.totalDiff));

                divBody.innerHTML = rows.map((r, idx) => {
                    const totalFat  = totalByCarrier[r.carrier] || r.count;
                    const pct       = Math.round(r.count / totalFat * 100);
                    const diffColor = r.totalDiff > 0 ? '#3b82f6' : '#ef4444';
                    const diffLabel = r.totalDiff > 0 ? '🔵 Cobrado a menos' : '🔴 Cobrado a mais';
                    const diffSign  = r.totalDiff > 0 ? '+' : '';
                    const pctColor  = pct >= 50 ? '#ef4444' : (pct >= 25 ? '#f59e0b' : '#10b981');

                    // Linhas de detalhe (faturas individuais desta transportadora)
                    const detailRows = r.faturas.map(f => `
                        <tr style="border-top:1px solid rgba(255,255,255,0.05);">
                            <td style="padding:5px 10px;font-size:0.79rem;">${new Date(f.date).toLocaleDateString('pt-BR')}</td>
                            <td style="padding:5px 10px;font-size:0.79rem;">${f.invoiceRef || '—'}</td>
                            <td style="padding:5px 10px;text-align:center;font-size:0.79rem;">${f.nfCount || 0}</td>
                            <td style="padding:5px 10px;text-align:right;color:#10b981;font-size:0.79rem;">${Utils.formatCurrency(f.calculatedValue || 0)}</td>
                            <td style="padding:5px 10px;text-align:right;color:#f59e0b;font-size:0.79rem;">${Utils.formatCurrency(f.invoiceValue || 0)}</td>
                            <td style="padding:5px 10px;text-align:right;font-weight:700;font-size:0.79rem;color:${(f.difference||0) < 0 ? '#ef4444' : '#3b82f6'};">  ${(f.difference||0) > 0 ? '+' : ''}${Utils.formatCurrency(f.difference || 0)}</td>
                            <td style="padding:5px 10px;font-size:0.75rem;color:var(--text-secondary);" title="${f.justification || ''}">${f.justification ? f.justification.substring(0, 40) + (f.justification.length > 40 ? '…' : '') : '—'}</td>
                        </tr>`).join('');

                    return `
                        <tr>
                            <td style="font-weight:700;font-size:0.95rem;">${r.carrier}</td>
                            <td style="text-align:center;">
                                <span style="font-size:1.1rem;font-weight:700;color:#ef4444;">${r.count}</span>
                                <span style="font-size:0.75rem;color:var(--text-secondary);"> / ${totalFat}</span>
                            </td>
                            <td style="text-align:right;font-weight:700;color:${diffColor};">${diffSign}${Utils.formatCurrency(r.totalDiff)}</td>
                            <td style="text-align:right;color:var(--text-secondary);">${Utils.formatCurrency(r.maxDiff)}</td>
                            <td style="text-align:center;">
                                <span style="display:inline-block;background:rgba(239,68,68,0.1);border-radius:20px;padding:2px 12px;font-size:0.82rem;color:${pctColor};font-weight:700;">${pct}%</span>
                            </td>
                            <td style="text-align:center;font-size:0.82rem;color:${diffColor};font-weight:600;">${diffLabel}</td>
                            <td style="text-align:center;">
                                <button id="btnDetail_${idx}" onclick="window.toggleCarrierDetail(${idx})"
                                    style="background:none;border:1px solid var(--border-color);border-radius:6px;padding:3px 10px;cursor:pointer;color:var(--text-secondary);font-size:0.78rem;font-family:inherit;display:inline-flex;align-items:center;gap:3px;transition:all 0.15s;">
                                    <span class="material-icons-round" style="font-size:0.95rem;">expand_more</span>Ver
                                </button>
                            </td>
                        </tr>
                        <tr id="carrierDetail_${idx}" style="display:none;">
                            <td colspan="7" style="padding:0;">
                                <div style="background:rgba(0,0,0,0.2);border-left:3px solid ${diffColor};padding:0.4rem 0;">
                                    <table style="width:100%;border-collapse:collapse;">
                                        <thead>
                                            <tr style="color:var(--text-secondary);font-size:0.75rem;">
                                                <th style="padding:4px 10px;text-align:left;font-weight:500;">Data</th>
                                                <th style="padding:4px 10px;text-align:left;font-weight:500;">Ref. Fatura</th>
                                                <th style="padding:4px 10px;text-align:center;font-weight:500;">NFs</th>
                                                <th style="padding:4px 10px;text-align:right;font-weight:500;">Calculado</th>
                                                <th style="padding:4px 10px;text-align:right;font-weight:500;">Fatura</th>
                                                <th style="padding:4px 10px;text-align:right;font-weight:500;">Diferença</th>
                                                <th style="padding:4px 10px;text-align:left;font-weight:500;">Justificativa</th>
                                            </tr>
                                        </thead>
                                        <tbody>${detailRows}</tbody>
                                    </table>
                                </div>
                            </td>
                        </tr>`;
                }).join('');
            }
        };

        // Expande/recolhe o detalhe de uma transportadora no relatório
        window.toggleCarrierDetail = (idx) => {
            const detail = document.getElementById(`carrierDetail_${idx}`);
            const btn    = document.getElementById(`btnDetail_${idx}`);
            if (!detail) return;
            const isOpen = detail.style.display !== 'none';
            detail.style.display = isOpen ? 'none' : '';
            if (btn) {
                const icon = btn.querySelector('.material-icons-round');
                if (icon) icon.textContent = isOpen ? 'expand_more' : 'expand_less';
                btn.style.color           = isOpen ? 'var(--text-secondary)' : 'var(--primary-color)';
                btn.style.borderColor     = isOpen ? 'var(--border-color)'   : 'var(--primary-color)';
            }
        };

        // ── ESTORNO DE FATURA ─────────────────────────────
        // Referência do histórico que será estornado (salvo entre modal open → confirm)
        let _pendingEstornoId = null;

        window.showEstornoModal = async (historyId) => {
            let history = [];
            if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                try {
                    const snap = await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('invoice_history_db').get();
                    if (!snap.empty) {
                        history = snap.docs.map(d => d.data());
                        Utils.setStorage('invoice_history', history);
                    }
                } catch (e) {
                    console.warn('[Estorno Modal] Falha ao carregar do Firestore, usando localStorage:', e);
                }
            }
            if (history.length === 0) {
                history = Utils.getStorage('invoice_history') || [];
            }
            // Compara como string pois o id pode ser número (Date.now())
            const entry = history.find(h => String(h.id) === String(historyId));
            if (!entry) {
                showToast('❌ Fatura não encontrada no histórico.');
                return;
            }

            _pendingEstornoId = historyId;

            const details = document.getElementById('estornoDetails');
            if (details) {
                details.innerHTML = `
                    <table style="width:100%;border-collapse:collapse;">
                        <tr><td style="color:var(--text-secondary);padding:2px 0;width:140px;">Transportadora:</td><td style="font-weight:700;">${entry.carrier || '—'}</td></tr>
                        <tr><td style="color:var(--text-secondary);padding:2px 0;">Ref. Fatura:</td><td style="font-weight:600;">${entry.invoiceRef || '—'}</td></tr>
                        <tr><td style="color:var(--text-secondary);padding:2px 0;">Data Conferência:</td><td>${new Date(entry.date).toLocaleDateString('pt-BR')}</td></tr>
                        <tr><td style="color:var(--text-secondary);padding:2px 0;">Qtd de NFs:</td><td>${entry.nfCount || 0} NFs</td></tr>
                        <tr><td style="color:var(--text-secondary);padding:2px 0;">Valor Fatura:</td><td style="color:#f59e0b;font-weight:700;">${Utils.formatCurrency(entry.invoiceValue || 0)}</td></tr>
                        <tr><td style="color:var(--text-secondary);padding:2px 0;">Conferido por:</td><td>${entry.confirmedBy || '—'}</td></tr>
                    </table>`;
            }

            const justEl = document.getElementById('estornoJustification');
            const passEl = document.getElementById('estornoSupervisorPass');
            const errEl  = document.getElementById('invoiceEstornoError');
            const btnEst = document.getElementById('btnConfirmEstornoModal');
            if (justEl) justEl.value = '';
            if (passEl) passEl.value = '';
            if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
            if (btnEst) { btnEst.disabled = false; btnEst.innerHTML = 'Confirmar Estorno'; }

            document.getElementById('invoiceEstornoModal').style.display = 'flex';
            setTimeout(() => { if (justEl) justEl.focus(); }, 100);
        };

        window.closeEstornoModal = () => {
            document.getElementById('invoiceEstornoModal').style.display = 'none';
            _pendingEstornoId = null;
        };

        window.confirmEstorno = async () => {
            const justEl = document.getElementById('estornoJustification');
            const passEl = document.getElementById('estornoSupervisorPass');
            const errEl  = document.getElementById('invoiceEstornoError');
            const btnEst = document.getElementById('btnConfirmEstornoModal');

            const justification = justEl?.value?.trim();
            const supervisorPass = passEl?.value;

            const showEstornoError = (msg) => {
                if (errEl) {
                    errEl.textContent = msg;
                    errEl.style.display = 'block';
                }
                showToast(msg, 'error', 6500);
            };

            if (!justification) {
                showEstornoError('⚠️ Informe o motivo do estorno.');
                if (justEl) justEl.focus();
                return;
            }

            if (!supervisorPass || !supervisorPass.trim()) {
                showEstornoError('⚠️ Informe a senha do Supervisor ou Administrador.');
                if (passEl) passEl.focus();
                return;
            }

            if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
            if (btnEst) { btnEst.disabled = true; btnEst.innerHTML = '⏳ Validando...'; }

            let supervisor = null;
            try {
                supervisor = await window.verifySupervisorCredentials(supervisorPass);
            } catch (err) {
                console.error('[Estorno] Erro ao validar credenciais de supervisor:', err);
            } finally {
                if (btnEst) { btnEst.disabled = false; btnEst.innerHTML = 'Confirmar Estorno'; }
            }

            if (!supervisor) {
                showEstornoError('❌ Senha incorreta ou usuário sem permissão de Supervisor/Administrador.');
                if (passEl) {
                    passEl.select();
                    passEl.focus();
                }
                return;
            }

            await window.processEstornoInvoice(_pendingEstornoId, justification, supervisor.name || supervisor.login);
        };

        window.processEstornoInvoice = async (historyId, justification, supervisorName) => {
            // 1. Carrega histórico — tenta Firestore primeiro (fonte verdadeira)
            let history = [];
            let historyFromFirestore = false;
            if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                try {
                    const snap = await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('invoice_history_db').get();
                    if (!snap.empty) {
                        history = snap.docs.map(d => d.data());
                        historyFromFirestore = true;
                        console.log(`🔄 [Estorno] invoice_history carregado do Firestore: ${history.length} registros`);
                    }
                } catch (e) {
                    console.warn('[Estorno] Falha ao carregar invoice_history do Firestore, usando localStorage:', e);
                }
            }
            if (!historyFromFirestore) {
                history = Utils.getStorage('invoice_history') || [];
            }
            const entry = history.find(h => String(h.id) === String(historyId));
            if (!entry) {
                showToast('❌ Registro não encontrado. Tente recarregar a página.');
                return;
            }

            // 2. Identifica quais NFs/despachos reverter
            const nfList = Array.isArray(entry.nfList) ? entry.nfList : [];

            // CRÍTICO: carrega do Firebase (fonte verdadeira), não do localStorage
            // O processInvoicePayment salva no Firebase; o localStorage pode estar desatualizado
            let dispatches = [];
            try {
                dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];
                console.log(`🔄 [Estorno] Carregados ${dispatches.length} despachos do Firebase`);
            } catch (e) {
                console.warn('[Estorno] Falha ao carregar do Firebase, usando localStorage:', e);
                dispatches = Utils.getStorage('dispatches') || [];
            }

            // Campos a remover no estorno
            const revertFirestoreFields = {
                status: 'Despachado',
                paidAt:               firebase.firestore.FieldValue.delete(),
                invoiceRef:           firebase.firestore.FieldValue.delete(),
                paidBy:               firebase.firestore.FieldValue.delete(),
                paymentNote:          firebase.firestore.FieldValue.delete(),
                authorizedBy:         firebase.firestore.FieldValue.delete(),
                invoiceConfirmedAt:   firebase.firestore.FieldValue.delete()
            };

            let revertedCount = 0;
            const idsToRevert = []; // IDs dos despachos a reverter no Firestore

            // 2a. Coleta IDs para reverter e prepara versão local atualizada
            // v3.16.19 FIX: também reverte NFs de redespacho (redespPago:true).
            // Antes só verificava status==='Pago', ignorando redespacho cuja principal
            // permanece 'Despachado' mas tem redespPago:true.
            const updatedDispatches = dispatches.map(d => {
                const nfMatch = nfList.length > 0
                    ? nfList.includes(d.invoice)
                    : (d.carrier === entry.carrier && d.invoiceRef === entry.invoiceRef);

                const isMainPaid   = nfMatch && d.status === 'Pago';
                const isRedespPaid = nfMatch && d.redespPago === true;

                if (isMainPaid) {
                    revertedCount++;
                    idsToRevert.push({ id: d.id, type: 'main' });
                    const updated = { ...d, status: 'Despachado' };
                    delete updated.paidAt;
                    delete updated.invoiceRef;
                    delete updated.paidBy;
                    delete updated.paymentNote;
                    delete updated.authorizedBy;
                    delete updated.invoiceConfirmedAt;
                    return updated;
                }
                if (isRedespPaid) {
                    revertedCount++;
                    idsToRevert.push({ id: d.id, type: 'redesp' });
                    const updated = { ...d };
                    delete updated.redespPago;
                    delete updated.redespInvoiceRef;
                    delete updated.redespPaidAt;
                    return updated;
                }
                return d;
            });

            console.log(`🔄 [Estorno] ${revertedCount} NFs encontradas. IDs: ${idsToRevert.map(x=>x.id).join(', ')}`);

            // Atualiza localStorage com a lista completa e corrigida
            try {
                const storageKey = Utils._storageKey('dispatches');
                localStorage.setItem(storageKey, JSON.stringify(updatedDispatches));
                Utils.lastWriteTime['dispatches'] = Date.now();
            } catch (e) {
                console.warn('[Estorno] Não foi possível atualizar localStorage de dispatches:', e);
            }

            // 2b. Persiste no Firestore (trata main e redespacho separadamente)
            if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                for (const { id: did, type } of idsToRevert) {
                    try {
                        const fields = type === 'redesp'
                            ? {
                                redespPago:       firebase.firestore.FieldValue.delete(),
                                redespInvoiceRef: firebase.firestore.FieldValue.delete(),
                                redespPaidAt:     firebase.firestore.FieldValue.delete()
                              }
                            : revertFirestoreFields;
                        await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(did))
                            .update(fields);
                        console.log(`🔄 [Estorno] Firestore OK: despacho ${did} → ${type === 'redesp' ? 'redesp revertido' : 'Despachado'}`);
                    } catch (e) {
                        console.warn(`[Estorno] Firestore erro (despacho ${did}):`, e);
                    }
                }
            } else {
                console.warn('[Estorno] Firebase indisponível — alteração apenas no localStorage.');
            }

            // 2c. Atualiza cache em memória (_dispatchesFullCache)
            if (window._dispatchesFullCache) {
                window._dispatchesFullCache = window._dispatchesFullCache.map(d => {
                    const found = idsToRevert.find(x => x.id === d.id);
                    if (!found) return d;
                    if (found.type === 'redesp') {
                        const updated = { ...d };
                        delete updated.redespPago;
                        delete updated.redespInvoiceRef;
                        delete updated.redespPaidAt;
                        return updated;
                    }
                    const updated = { ...d, status: 'Despachado' };
                    delete updated.paidAt;
                    delete updated.invoiceRef;
                    delete updated.paidBy;
                    delete updated.paymentNote;
                    delete updated.authorizedBy;
                    delete updated.invoiceConfirmedAt;
                    return updated;
                });
            }

            // 3. Remove entrada do histórico
            history = history.filter(h => String(h.id) !== String(historyId));
            Utils.setStorage('invoice_history', history);

            // Remove também do Firestore
            if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                try {
                    await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('invoice_history_db').doc(String(historyId)).delete();
                    console.log(`🔄 [Estorno] invoice_history_db/${historyId} removido do Firestore`);
                } catch (e) {
                    console.warn('[Estorno] Falha ao remover histórico do Firestore:', e);
                }
            }

            // 4. Registra log do estorno
            const estornoLog = Utils.getStorage('estorno_log') || [];
            estornoLog.push({
                date: new Date().toISOString(),
                historyId,
                carrier: entry.carrier,
                invoiceRef: entry.invoiceRef,
                invoiceValue: entry.invoiceValue,
                nfCount: entry.nfCount,
                originalConfirmedBy: entry.confirmedBy,
                reversedBy: supervisorName,
                justification,
                revertedCount
            });
            Utils.setStorage('estorno_log', estornoLog);
            // v3.14.54: Audit Log
            if (Utils.writeLog) Utils.writeLog('DISPATCH_REVERSE', 'Estorno Fatura', `${entry.carrier} — Fatura ${entry.invoiceRef} — ${entry.nfCount} NF(s) revertidas por ${supervisorName} (motivo: ${justification})`, { status: 'Pago', invoiceRef: entry.invoiceRef, carrier: entry.carrier, nfCount: entry.nfCount }, { status: 'Despachado', reversedBy: supervisorName });

            // 5. Fecha modal e atualiza a tela
            window.closeEstornoModal();

            showToast(`✅ Estorno concluído! ${revertedCount} NF${revertedCount !== 1 ? 's' : ''} revertida${revertedCount !== 1 ? 's' : ''} para "Despachado".`);

            // Recarrega a tela de análise e a tabela principal de despachos
            window.filterInvoiceAnalysis();
            if (typeof window.loadDispatches === 'function') window.loadDispatches();
            if (typeof window.updateInvoiceComparison === 'function') window.updateInvoiceComparison();

            console.log(`🔄 [Estorno] Fatura ${entry.invoiceRef} estornada por ${supervisorName}. ${revertedCount} NFs revertidas.`);
        };

        // Show invoice history modal
        window.showInvoiceHistory = () => {
            const history = Utils.getStorage('invoice_history') || [];
            const tbody = document.getElementById('invoiceHistoryBody');

            if (history.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 2rem; color: var(--text-secondary);">Nenhuma fatura conferida ainda.</td></tr>`;
            } else {
                history.sort((a, b) => new Date(b.date) - new Date(a.date));
                tbody.innerHTML = history.map(h => {
                    const date = new Date(h.date);
                    const hasJustification = h.justification ? `<span title="${h.justification}" style="color: var(--accent-warning);">⚠️</span>` : '';
                    return `
                        <tr>
                            <td>${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</td>
                            <td>${h.carrier}</td>
                            <td>${h.invoiceRef} ${hasJustification}</td>
                            <td>${h.nfCount}</td>
                            <td style="text-align: right; font-weight: 600;">${Utils.formatCurrency(h.invoiceValue)}</td>
                            <td>${h.confirmedBy}${h.authorizedBy ? ` (${h.authorizedBy})` : ''}</td>
                            <td style="text-align: center;">
                                <button onclick="window.printInvoiceReport('${h.id}')" class="btn btn-secondary" style="padding: 0.2rem 0.5rem; min-width: auto; display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem;">
                                    <span class="material-icons-round" style="font-size: 0.9rem;">print</span> Imprimir
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
            }

            document.getElementById('invoiceHistoryModal').style.display = 'flex';
        };

        // window.printInvoiceReport - Gera layout profissional de conferência de fatura confirmada para impressão
        // window.printInvoiceReport - Gera layout profissional de conferência de fatura confirmada para impressão
        window.printInvoiceReport = (historyId) => {
            const history = Utils.getStorage('invoice_history') || [];
            const entry = history.find(h => String(h.id) === String(historyId));
            if (!entry) {
                alert('Fatura não encontrada no histórico.');
                return;
            }

            const carrierNorm = String(entry.carrier).trim().toUpperCase();
            const _carrierMatch = (name) => String(name || '').trim().toUpperCase() === carrierNorm;

            // Abre a janela imediatamente para o navegador não bloquear o popup
            const printWindow = window.open('', '_blank', 'width=900,height=700');
            printWindow.document.write('<html><head><meta charset="UTF-8"></head><body style="display:flex;align-items:center;justify-content:center;height:80vh;margin:0;"><div style="font-family:sans-serif;font-size:1.1rem;color:#64748b;display:flex;align-items:center;gap:10px;"><span>⏳ Carregando relatório de conferência...</span></div></body></html>');
            printWindow.document.close();

            // Função auxiliar de extração de valores do frete conforme lógica da conferência
            const getNFVal = (d) => {
                const isRedespNew = _carrierMatch(d.redespCarrier) && !_carrierMatch(d.carrier);
                const isRedespLegacy = !d.redespCarrier && _carrierMatch(d.redespacho) && !_carrierMatch(d.carrier)
                                     && d.redespacho && d.redespacho !== '-';
                
                let val = 0;
                if (isRedespNew) {
                    val = d.redespTotal || 0;
                    if (!val) {
                        const freightRules = Utils.getStorage('freight_tables') || [];
                        const dCarrier = String(d.carrier || '').trim().toUpperCase();
                        const dCity = String(d.city || '').trim().toUpperCase();
                        const rule = freightRules.find(r =>
                            String(r.transportadora || '').trim().toUpperCase() === dCarrier &&
                            String(r.cidade || '').trim().toUpperCase() === dCity &&
                            String(r.redespacho || '').trim().toUpperCase() === carrierNorm
                        );
                        if (rule && d.nfValue) {
                            let rVal = 0;
                            if (rule.percentualRedespacho > 0) rVal = d.nfValue * (rule.percentualRedespacho / 100);
                            const rMin = rule.minimoRedespacho || 0;
                            if (rVal < rMin) rVal = rMin;
                            val = Math.round(rVal * 100) / 100;
                        }
                    }
                    if (!val && d.originalTotal && d.total && d.originalTotal > d.total) {
                        val = Math.round((d.originalTotal - d.total) * 100) / 100;
                    }
                    if (!val && d.total) {
                        const mainCosts = (d.baseCalculada || d.minimo || 0) + (d.pedagio || 0) + (d.gris || 0) + (d.taxaFixa || 0) + (d.excessoCalculado || 0);
                        const estimatedRedesp = d.total - mainCosts;
                        if (estimatedRedesp > 0) val = Math.round(estimatedRedesp * 100) / 100;
                    }
                } else if (isRedespLegacy) {
                    val = d.redespTotal || 0;
                    if (!val && d.percentualRedespacho && d.nfValue) {
                        val = Math.round(d.nfValue * (d.percentualRedespacho / 100) * 100) / 100;
                    }
                    if (!val) {
                        const freightRules = Utils.getStorage('freight_tables') || [];
                        const dCarrier = String(d.carrier || '').trim().toUpperCase();
                        const dCity = String(d.city || '').trim().toUpperCase();
                        const rule = freightRules.find(r =>
                            String(r.transportadora || '').trim().toUpperCase() === dCarrier &&
                            String(r.cidade || '').trim().toUpperCase() === dCity &&
                            String(r.redespacho || '').trim().toUpperCase() === carrierNorm
                        );
                        if (rule && d.nfValue) {
                            let rVal = 0;
                            if (rule.percentualRedespacho > 0) rVal = d.nfValue * (rule.percentualRedespacho / 100);
                            const rMin = rule.minimoRedespacho || 0;
                            if (rVal < rMin) rVal = rMin;
                            val = Math.round(rVal * 100) / 100;
                        }
                    }
                    if (!val && d.originalTotal && d.total && d.originalTotal > d.total) {
                        val = Math.round((d.originalTotal - d.total) * 100) / 100;
                    }
                    if (!val && d.total) {
                        const mainCosts = (d.baseCalculada || d.minimo || 0) + (d.pedagio || 0) + (d.gris || 0) + (d.taxaFixa || 0) + (d.excessoCalculado || 0);
                        const estimatedRedesp = d.total - mainCosts;
                        if (estimatedRedesp > 0) val = Math.round(estimatedRedesp * 100) / 100;
                    }
                } else {
                    const raw = d.mainTotal != null ? d.mainTotal : (d.total - (d.redespTotal || 0));
                    val = Math.round(raw * 100) / 100;
                }
                return val;
            };

            // Executa a busca assíncrona em background
            (async () => {
                let dispatches = [];
                
                // 1. Tenta carregar do Firestore dispatches_db
                if (window.db && Utils.Cloud && Utils.Cloud.tenantId) {
                    try {
                        // Busca por invoiceRef (transportadora principal)
                        const snap = await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db')
                            .where('invoiceRef', '==', entry.invoiceRef)
                            .get();
                        snap.forEach(doc => {
                            dispatches.push({ id: doc.id, ...doc.data() });
                        });

                        // v3.16.4 FIX: também busca por redespInvoiceRef (transportadora de redespacho)
                        // Quando a fatura é de redespacho (ex: SF Transportes), o campo salvo é
                        // redespInvoiceRef, não invoiceRef — sem isso a tabela de NFs ficava vazia.
                        const snapRedesp = await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db')
                            .where('redespInvoiceRef', '==', entry.invoiceRef)
                            .get();
                        snapRedesp.forEach(doc => {
                            const alreadyIn = dispatches.some(d => d.id === doc.id);
                            if (!alreadyIn) dispatches.push({ id: doc.id, ...doc.data() });
                        });

                        console.log(`[Print] ${dispatches.length} NFs carregadas do Firestore para a fatura ${entry.invoiceRef}`);
                    } catch (e) {
                        console.error('[Print] Falha ao carregar do Firestore dispatches_db:', e);
                    }
                }

                // 2. Fallback para o localStorage se a busca na nuvem veio vazia ou falhou
                if (dispatches.length === 0) {
                    const localDispatches = Utils.getStorage('dispatches') || [];
                    // v3.16.4 FIX: verifica invoiceRef E redespInvoiceRef
                    dispatches = localDispatches.filter(d =>
                        d.invoiceRef === entry.invoiceRef ||
                        d.redespInvoiceRef === entry.invoiceRef
                    );
                }

                // 3. Filtra apenas os dispatches relacionados da fatura
                const relatedNFs = dispatches.filter(d => {
                    if (entry.nfList && entry.nfList.length > 0) {
                        return entry.nfList.includes(String(d.invoice));
                    }
                    const isMain = _carrierMatch(d.carrier);
                    const isRedesp = _carrierMatch(d.redespCarrier) || (_carrierMatch(d.redespacho) && !d.redespCarrier);
                    return (isMain || isRedesp);
                });

                relatedNFs.sort((a, b) => String(a.invoice || '').localeCompare(String(b.invoice || '')));

                let rowsHtml = '';
                let totNfValue = 0;
                let totFreteBase = 0;
                let totAdicionais = 0;
                let totFreteGeral = 0;

                relatedNFs.forEach(nf => {
                    const nfVal = getNFVal(nf);
                    const nfDocVal = Number(nf.nfValue || nf.value || nf.valor || 0) || 0;
                    totNfValue += nfDocVal;
                    totFreteGeral += nfVal;

                    const depDate = nf.date ? new Date(nf.date).toLocaleDateString('pt-BR') : '-';
                    const clientName = nf.client || 'N/A';
                    const cityBairro = `${nf.city || ''}${nf.neighborhood ? ` / ${nf.neighborhood}` : ''}`;
                    const sellerStr = nf.sellerName && nf.sellerName !== '-' ? nf.sellerName : '-';

                    // v3.21.51: Distinção precisa entre Transportadora Principal e de Redespacho no relatório
                    const isRedespNew = _carrierMatch(nf.redespCarrier) && !_carrierMatch(nf.carrier);
                    const isRedespLegacy = !nf.redespCarrier && _carrierMatch(nf.redespacho) && !_carrierMatch(nf.carrier)
                                         && nf.redespacho && nf.redespacho !== '-';
                    const isRedesp = isRedespNew || isRedespLegacy;

                    let baseNum = 0;
                    let adicNum = 0;

                    if (isRedesp) {
                        // Transportadora de Redespacho: o frete base é o frete real cobrado pelo redespacho (nfVal).
                        // Se houver taxa TDA/adicional na regra do redespacho, separa; senão todo o valor é frete base.
                        const freightRules = Utils.getStorage('freight_tables') || [];
                        const dCarrier = String(nf.carrier || '').trim().toUpperCase();
                        const dCity = String(nf.city || '').trim().toUpperCase();
                        const rule = freightRules.find(r =>
                            String(r.transportadora || '').trim().toUpperCase() === dCarrier &&
                            String(r.cidade || '').trim().toUpperCase() === dCity &&
                            (String(r.redespacho || '').trim().toUpperCase() === carrierNorm || _carrierMatch(r.redespacho))
                        );
                        if (rule && rule.taxaTDA && Number(rule.taxaTDA) > 0 && nfVal > Number(rule.taxaTDA)) {
                            adicNum = Number(rule.taxaTDA);
                            baseNum = Math.round((nfVal - adicNum) * 100) / 100;
                        } else {
                            baseNum = nfVal;
                            adicNum = 0;
                        }
                    } else {
                        // Transportadora Principal: usa baseCalculada + excessoCalculado da principal
                        const hasBreakdown = nf.baseCalculada != null;
                        if (hasBreakdown) {
                            baseNum = (nf.baseCalculada || 0) + (nf.excessoCalculado || 0);
                            adicNum = Math.max(0, Math.round((nfVal - baseNum) * 100) / 100);
                        } else {
                            baseNum = nfVal;
                            adicNum = 0;
                        }
                    }

                    totFreteBase += baseNum;
                    totAdicionais += adicNum;

                    const freteBase  = Utils.formatCurrency(baseNum);
                    const adicionais = adicNum > 0 ? Utils.formatCurrency(adicNum) : Utils.formatCurrency(0);

                    rowsHtml += `
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:8px; font-weight:bold;">${nf.invoice || '#'+nf.id}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px;">${clientName}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px;">${cityBairro}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; font-size:0.8em; color:#475569;">${sellerStr}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; text-align:center;">${depDate}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; text-align:right;">${Utils.formatCurrency(nfDocVal)}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; text-align:right;">${freteBase}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; text-align:right; color:#6366f1;">${adicionais}</td>
                            <td style="border:1px solid #cbd5e1; padding:8px; text-align:right; font-weight:600;">${Utils.formatCurrency(nfVal)}</td>
                        </tr>
                    `;
                });

                const diffLabel = entry.difference > 0 ? 'Acréscimo' : (entry.difference < 0 ? 'Desconto' : 'Diferença');
                const diffColor = entry.difference > 0 ? '#ef4444' : (entry.difference < 0 ? '#10b981' : '#334155');
                const dateStr = new Date(entry.date).toLocaleString('pt-BR');
                const currentTenant = localStorage.getItem('app_tenant_id') || '';

                const htmlContent = `
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <meta charset="UTF-8">
                        <title>Relatório de Conferência - Fatura ${entry.invoiceRef}</title>
                        <style>
                            body { font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; color:#333; padding:20px; line-height:1.4; }
                            .header { border-bottom:2px solid #333; padding-bottom:15px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:flex-end; }
                            .header h1 { margin:0; font-size:1.6rem; text-transform:uppercase; color:#1e293b; }
                            .header p { margin:3px 0 0; font-size:0.9rem; color:#64748b; }
                            .details-grid { display:grid; grid-template-columns:1fr 1fr; gap:15px; margin-bottom:20px; background:#f8fafc; border:1px solid #e2e8f0; padding:15px; border-radius:8px; }
                            .detail-item { font-size:0.9rem; }
                            .detail-item p { margin: 4px 0; }
                            .detail-item strong { color:#1e293b; }
                            table { width:100%; border-collapse:collapse; margin-bottom:30px; font-size:0.85rem; }
                            th { background:#f1f5f9; text-align:left; border:1px solid #cbd5e1; padding:10px; font-weight:700; color:#334155; }
                            td { border:1px solid #cbd5e1; padding:8px; }
                            .footer { display:flex; justify-content:space-between; margin-top:60px; font-size:0.9rem; }
                            .sig-box { width:240px; border-top:1px solid #000; text-align:center; padding-top:5px; margin-top:40px; }
                            @media print {
                                body { padding:0; }
                                .no-print { display:none; }
                                .details-grid { background:none !important; border:1px solid #000 !important; }
                                th { background:#f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                            }
                        </style>
                    </head>
                    <body>
                        <div class="no-print" style="margin-bottom:20px; display:flex; gap:10px;">
                            <button onclick="window.print()" style="padding:8px 16px; background:#0ea5e9; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">🖨️ Imprimir Relatório</button>
                            <button onclick="window.close()" style="padding:8px 16px; background:#64748b; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Fechar Janela</button>
                        </div>
                        
                        <div class="header">
                            <div>
                                <h1>Relatório de Conferência</h1>
                                <p>Tenant: ${String(currentTenant).toUpperCase()}</p>
                            </div>
                            <div style="text-align:right;">
                                <p><strong>Fatura Ref: ${entry.invoiceRef}</strong></p>
                                <p style="font-size:0.8rem; color:#64748b;">Confirmada em: ${dateStr}</p>
                            </div>
                        </div>

                        <div class="details-grid">
                            <div class="detail-item">
                                <p><strong>Transportadora:</strong> ${entry.carrier}</p>
                                <p><strong>Conferido por:</strong> ${entry.confirmedBy}</p>
                                ${entry.authorizedBy ? `<p><strong>Autorizado por:</strong> ${entry.authorizedBy}</p>` : ''}
                            </div>
                            <div class="detail-item" style="text-align:right;">
                                <p><strong>Qtd de Notas Fiscais:</strong> ${entry.nfCount}</p>
                                <p><strong>Valor da Fatura:</strong> ${Utils.formatCurrency(entry.invoiceValue)}</p>
                                <p><strong>Total Calculado (NFs):</strong> ${Utils.formatCurrency(entry.calculatedValue)}</p>
                                <p><strong>${diffLabel}:</strong> <span style="color:${diffColor}; font-weight:bold;">${Utils.formatCurrency(Math.abs(entry.difference))}</span></p>
                            </div>
                        </div>

                        ${entry.justification ? `
                        <div style="margin-bottom:20px; border:1px solid #fcd34d; background:#fffbeb; padding:12px; border-radius:8px; font-size:0.9rem;">
                            <strong>Justificativa de Diferença:</strong> ${entry.justification}
                        </div>` : ''}

                        <table>
                            <thead>
                                <tr>
                                    <th style="width:100px;">NF</th>
                                    <th>Cliente</th>
                                    <th>Cidade / Bairro</th>
                                    <th style="width:90px;">Vendedor</th>
                                    <th style="width:100px; text-align:center;">Data Desp.</th>
                                    <th style="width:110px; text-align:right;">Valor NF</th>
                                    <th style="width:110px; text-align:right;">Frete Base</th>
                                    <th style="width:100px; text-align:right;">Adicionais</th>
                                    <th style="width:110px; text-align:right;">Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rowsHtml}
                            </tbody>
                            <tfoot>
                                <tr style="background:#f8fafc; font-weight:bold;">
                                    <td colspan="5" style="border:1px solid #cbd5e1; padding:8px; text-align:right;">Totais:</td>
                                    <td style="border:1px solid #cbd5e1; padding:8px; text-align:right; color:#0f172a;">${Utils.formatCurrency(totNfValue)}</td>
                                    <td style="border:1px solid #cbd5e1; padding:8px; text-align:right;">${totFreteBase > 0 ? Utils.formatCurrency(totFreteBase) : '-'}</td>
                                    <td style="border:1px solid #cbd5e1; padding:8px; text-align:right; color:#6366f1;">${totAdicionais > 0 ? Utils.formatCurrency(totAdicionais) : '-'}</td>
                                    <td style="border:1px solid #cbd5e1; padding:8px; text-align:right; color:#10b981; font-weight:700;">${Utils.formatCurrency(totFreteGeral)}</td>
                                </tr>
                            </tfoot>
                        </table>

                        <div class="footer">
                            <div class="sig-box">
                                Conferido por
                            </div>
                            <div class="sig-box">
                                Supervisor / Gerência
                            </div>
                        </div>
                    </body>
                    </html>
                `;

                printWindow.document.open();
                printWindow.document.write(htmlContent);
                printWindow.document.close();
            })();
        };

        // window.sendWhatsApp — versão completa definida em linha ~8023 (usa _dispatchesFullCache + painel WA)
        // Esta versão simplificada foi removida na refatoração Etapa 2 para evitar sobrescrita silenciosa.

        window.printDayManifest = (day) => {
            const list = Utils.getStorage('dispatches');
            let updated = false;

            // Filter items for the day (Use pt-BR to match UI keys)
            const dayItems = list.filter(item => new Date(item.date).toLocaleDateString('pt-BR') === day);

            if (dayItems.length === 0) return;

            // Auto-dispatch logic
            let dispatchCount = 0;
            dayItems.forEach(item => {
                let changed = false;
                if (item.status !== 'Despachado') {
                    item.status = 'Despachado';
                    changed = true;
                }
                if (!item.dispatchedAt) {
                    item.dispatchedAt = new Date().toISOString();
                    changed = true;
                }

                if (changed) {
                    updated = true;
                    dispatchCount++;
                }
            });

            if (updated) {
                Utils.saveRaw('dispatches', JSON.stringify(list));
                renderAppHistory();
                if (dispatchCount > 0) showToast(`✅ ${dispatchCount} pedidos marcados como despachados!`);
            }

            const printArea = document.getElementById('print-area');
            printArea.innerHTML = '';

            const totalWeight = dayItems.reduce((acc, curr) => acc + (parseFloat(curr.weight) || 0), 0);
            const totalFreight = dayItems.reduce((acc, curr) => acc + (parseFloat(curr.total) || 0), 0);

            // Create 2 copies com aproveitamento total da folha
            const isDayCompact = dayItems.length <= 6;
            for (let i = 0; i < 2; i++) {
                const page = document.createElement('div');
                page.className = 'manifest-page' + (isDayCompact && i === 0 ? ' manifest-page-split' : '') + (!isDayCompact ? ' page-break-after' : (i === 1 ? ' page-break-after' : ''));
                page.style.cssText = 'page-break-inside: avoid; break-inside: avoid;' + (isDayCompact ? ' margin-bottom: 10px;' : ' margin-bottom: 0;');
                const cellStyle = 'border: 1px solid #777; padding: 3px 4px; font-size: 10px; color: #000;';
                const headStyle = 'border: 1px solid #777; padding: 4px; font-size: 10px; background: #e0e0e0; font-weight: bold; text-align: center; color: #000;';

                page.innerHTML = `
                <div class="manifest-header" style="border: 2px solid #000; padding: 8px 10px; margin-bottom: 8px; font-family: Arial, sans-serif; text-align: center;">
                    <h2 style="margin:0; font-size: 15px; font-weight: bold; text-transform: uppercase;">Relatório Geral de Despacho</h2>
                    <div style="font-size: 11px; margin-top: 3px;">DATA: <strong>${day}</strong></div>
                    <div style="font-size: 9px;">Emissão: ${new Date().toLocaleString()} | Via ${i + 1}</div>
                </div>

                <table class="manifest-table" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; margin-bottom: 10px;">
                    <thead>
                        <tr style="background: #e0e0e0;">
                            <th style="${headStyle} width: 70px;">NF</th>
                            <th style="${headStyle}">Cliente</th>
                            <th style="${headStyle}">Destino / Bairro</th>
                            <th style="${headStyle}">Transp.</th>
                            <th style="${headStyle} width: 60px;">Peso (kg)</th>
                            <th style="${headStyle} width: 70px;">Valor (R$)</th>
                            <th style="${headStyle} width: 100px;">Assinatura</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${dayItems.map(item => `
                            <tr>
                                <td style="${cellStyle} text-align: center; font-weight: bold;">${item.invoice}</td>
                                <td style="${cellStyle}">${item.client}</td>
                                <td style="${cellStyle}">${item.city} ${item.neighborhood ? '/ ' + item.neighborhood : ''}</td>
                                <td style="${cellStyle} font-size: 9px;">${item.carrier}</td>
                                <td style="${cellStyle} text-align: right;">${parseFloat(item.weight).toFixed(2)}</td>
                                <td style="${cellStyle} text-align: right;">${Utils.formatCurrency(item.total)}</td>
                                <td style="${cellStyle}"></td>
                            </tr>
                        `).join('')}
                    </tbody>
                    <tfoot>
                        <tr style="background: #f9f9f9; font-weight: bold;">
                            <td colspan="4" style="${cellStyle} text-align: right;">TOTAIS:</td>
                            <td style="${cellStyle} text-align: right;">${totalWeight.toFixed(2)}</td>
                            <td style="${cellStyle} text-align: right;">${Utils.formatCurrency(totalFreight)}</td>
                            <td style="${cellStyle}"></td>
                        </tr>
                    </tfoot>
                </table>

                <div class="signature-row" style="margin-top: 2cm !important; display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 40px; font-family: Arial, sans-serif;">
                    <div class="sig-box" style="border-top: 1px solid #000; padding-top: 5px; text-align: center; font-size: 0.8rem; font-weight: bold;">
                        Responsável Expedição
                    </div>
                    <div class="sig-box" style="border-top: 1px solid #000; padding-top: 5px; text-align: center; font-size: 0.8rem; font-weight: bold;">
                        Motorista / Conferente
                    </div>
                </div>
                ${isDayCompact && i === 0 ? '<div style="margin-top: 6mm; text-align: center; font-size: 8px; color: #555; letter-spacing: 2px;">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - ✂</div>' : ''}
            `;
                printArea.appendChild(page);
            }

            setTimeout(() => window.print(), 1000); // Wait for UI update if any
        };

        setTimeout(() => {
            const filters = document.querySelectorAll('#columnFilterBody input');
            filters.forEach(i => i.addEventListener('change', () => window.renderAppHistory()));
        }, 1000);

        // --- EXPORTAR TABELAS (CSV) ---
        const btnDownloadFreightTable = document.getElementById('btnDownloadFreightTable');
        if (btnDownloadFreightTable) {
            btnDownloadFreightTable.addEventListener('click', () => {
                const rules = Utils.getStorage('freight_tables') || [];
                // NEW ORDER (Matches Grid): 
                // 0:Transp, 1:Cidade, 2:Percentual, 3:Minimo, 4:LimPeso, 5:Excedente, 6:Redespacho, 7:%Red, 8:Pedagio, 9:LeadTime, 10:Horarios
                const headers = ['Transportadora', 'Cidade', 'Percentual', 'Minimo', 'Limite Peso', 'Valor Excedente', 'Redespacho', '% Redespacho', 'Pedagio', 'LeadTime', 'Horarios'];
                let csv = headers.join(';') + '\n';

                rules.forEach(r => {
                    const row = [
                        r.transportadora,
                        r.cidade,
                        String(r.percentual).replace('.', ','),
                        String(r.minimo).replace('.', ','),
                        String(r.limitePeso).replace('.', ','),
                        String(r.valorExcedente).replace('.', ','),
                        r.redespacho || '',
                        String(r.percentualRedespacho || 0).replace('.', ','), // Now at index 7
                        String(r.pedagio || 0).replace('.', ','),             // Now at index 8
                        r.leadTime || '',                                     // Now at index 9
                        r.horarios || ''                                      // Now at index 10
                    ];
                    csv += row.join(';') + '\n';
                });

                // ... (blob logic remains same)
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const link = document.createElement("a");
                const url = URL.createObjectURL(blob);
                link.setAttribute("href", url);
                link.setAttribute("download", `tabelas_frete_${new Date().toISOString().split('T')[0]}.csv`);
                document.body.appendChild(link); // Required for FF
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
            });
        }

        // --- IMPORT BUTTON CLICK HANDLER ---
        // --- IMPORT BUTTON CLICK HANDLER ---
        const btnImportTrigger = document.getElementById('btnSyncData');
        const fileImportInput = document.getElementById('fileRules');
        if (btnImportTrigger && fileImportInput) {
            btnImportTrigger.addEventListener('click', () => {
                console.log('Import button clicked, opening file dialog...');
                fileImportInput.click();
            });
        }

        // Import CSV de Tabelas de Frete (DINÂMICO v2) — REMOVIDO na refatoração Etapa 2.
        // O handler principal (com detecção automática de encoding windows-1252/UTF-8)
        // já está registrado acima (~L3370). Ter dois handlers no mesmo evento causava
        // importação dupla de regras. Apenas o handler original (L3370) permanece ativo.
        // document.getElementById('fileRules').addEventListener('change', (e) => { ... });
        if (false) { // bloco desativado — mantido para referência até próxima limpeza
        document.getElementById('fileRules').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader(); // UTF-8 Default
            reader.onload = (evt) => {
                const text = evt.target.result;
                const lines = text.split(/\r\n|\n/);

                if (lines.length < 2) {
                    showToast('⚠️ Arquivo vazio ou sem cabeçalho.');
                    return;
                }

                // Detect Separator based on header
                let separator = ';';
                if (lines[0].indexOf(',') > -1 && lines[0].indexOf(';') === -1) separator = ',';

                // Parse Headers
                const headers = lines[0].toUpperCase().replace(/"/g, '').split(separator).map(h => h.trim());
                console.log('📋 Cabeçalhos:', headers);

                // Map Indices Dynamically
                const idx = {
                    transp: headers.findIndex(h => h.includes('TRANSPORTA') || h.includes('CARRIER')),
                    cidade: headers.findIndex(h => h === 'CIDADE' || h === 'CITY' || h === 'DESTINO'),
                    pct: headers.findIndex(h => h === 'PERCENTUAL' || h === '%' || h.includes('AD VALOREM')),
                    min: headers.findIndex(h => h === 'MINIMO' || h === 'MÍNIMO'),
                    peso: headers.findIndex(h => h.includes('LIMITE') || h.includes('PESO')),
                    exce: headers.findIndex(h => h.includes('EXCED') || h.includes('KG EX')),
                    ped: headers.findIndex(h => h.includes('PEDAGI') || h.includes('PEDÁGI')),
                    prazo: headers.findIndex(h => h.includes('PRAZO') || h.includes('LEAD') || h.includes('TIME')),
                    hora: headers.findIndex(h => h.includes('HORA') || h.includes('HORÁRI')),

                    // Redespacho Specifics
                    red_nome: headers.findIndex(h => h === 'REDESPACHO' || h === 'RED' || h.includes('NOME RED')),
                    red_pct: headers.findIndex(h => h.includes('% RED') || h.includes('PERCENTUAL RED')),
                    red_min: headers.findIndex(h => h.includes('MIN. RED') || h.includes('MINIMO RED'))
                };

                // Fallback for messy headers
                if (idx.transp === -1) idx.transp = 0;
                if (idx.cidade === -1) idx.cidade = 1;
                // If specific Redispatch Name column not found, but we see column 8 (generic common pos), careful not to force it

                console.log('📌 Índices mapeados:', idx);

                let added = 0;
                let updated = 0;

                lines.forEach((line, index) => {
                    if (index === 0 || !line.trim()) return;
                    const cols = line.replace(/"/g, '').split(separator);

                    const getVal = (i) => (i > -1 && cols[i]) ? cols[i].trim() : '';

                    const getNum = (i) => {
                        let val = getVal(i);
                        if (!val || val === '-') return 0;
                        val = val.replace('R$', '').replace('%', '').trim();
                        // Handle formatting: 1.200,50 (BR) vs 1200.50 (US)
                        if (val.includes(',') && val.includes('.')) {
                            // Complex case: assume . is thousands separador if comes before ,
                            if (val.indexOf('.') < val.indexOf(',')) {
                                val = val.replace(/\./g, '').replace(',', '.');
                            }
                        } else if (val.includes(',')) {
                            val = val.replace(',', '.');
                        }
                        return parseFloat(val) || 0;
                    };

                    const carrier = getVal(idx.transp).toUpperCase();
                    const city = getVal(idx.cidade).toUpperCase();

                    if (!carrier || !city) return;

                    const newRule = {
                        transportadora: carrier,
                        cidade: city,
                        percentual: getNum(idx.pct),
                        minimo: getNum(idx.min),
                        limitePeso: getNum(idx.peso),
                        valorExcedente: getNum(idx.exce),
                        pedagio: getNum(idx.ped),
                        leadTime: getVal(idx.prazo) || 'D+0',
                        horarios: getVal(idx.hora),

                        // Redespacho
                        redespacho: getVal(idx.red_nome),
                        percentualRedespacho: getNum(idx.red_pct),
                        minimoRedespacho: getNum(idx.red_min)
                    };

                    // Find existing rule
                    const existingIdx = rules.findIndex(r =>
                        r.transportadora === carrier && r.cidade === city
                    );

                    if (existingIdx > -1) {
                        // Merge com dados existentes para não perder campos não mapeados? 
                        // Não, CSV deve ser autoridade. Mas cuidado com campos opcionais.
                        rules[existingIdx] = { ...rules[existingIdx], ...newRule };
                        updated++;
                    } else {
                        rules.push(newRule);
                        added++;
                    }
                });

                if (added > 0 || updated > 0) {
                    Utils.saveRaw('freight_tables', JSON.stringify(rules));

                    // Update Carrier List
                    const importedCarriers = [...new Set(rules.map(r => r.transportadora))];
                    let listChanged = false;
                    importedCarriers.forEach(c => {
                        if (!carrierList.includes(c)) {
                            carrierList.push(c);
                            listChanged = true;
                        }
                    });
                    if (listChanged) {
                        carrierList.sort();
                        Utils.saveRaw('carrier_list', JSON.stringify(carrierList));
                        populateCarrierSelect();
                    }

                    renderRulesList();
                    showToast(`✅ Importação: ${added} novas, ${updated} atualizadas.`);
                } else {
                    showToast('⚠️ Nenhuma regra válida processada.');
                }

                e.target.value = ''; // Reset input
            };
            // Read as UTF-8 default (removes explicit ISO-8859-1)
            reader.readAsText(file);
        }); } // fim bloco desativado (CSV v2 duplicado)

        document.getElementById('fileClient').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data = new Uint8Array(evt.target.result);
                    // Processa Excel (.xlsx, .xls) e CSV de forma unificada
                    const workbook = XLSX.read(data, {type: 'array'});
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    
                    // Transforma em Matriz 2D de linhas/colunas
                    const lines = XLSX.utils.sheet_to_json(worksheet, {header: 1, raw: false, defval: ''});

                    if (lines.length === 0) {
                        alert('⚠️ Arquivo vazio ou inválido.');
                        return;
                    }

                    // Detecta cabeçalhos (Linha 0)
                    const headers = (lines[0] || []).map(h => String(h).trim().toUpperCase());
                    const findIdx = (keywords) => headers.findIndex(h => keywords.some(k => String(h).includes(k)));

                    let idxCode = findIdx(['CODIGO', 'CÓDIGO', 'COD']);
                    let idxName = findIdx(['NOME', 'RAZAO', 'RAZÃO', 'CLIENTE', 'SOCIAL']);
                    let idxPhone = findIdx(['TELEFON', 'CELULAR', 'FONE', 'WHATS', 'TEL']);
                    let idxCity = findIdx(['CIDADE', 'MUNICÍPIO', 'MUNICIPIO', 'MUN']);
                    let idxNeigh = findIdx(['BAIRRO', 'ENDERECO', 'ENDEREÇO', 'BAI']);

                    if (idxCode === -1) idxCode = 0;
                    if (idxName === -1) idxName = 1;

                    let clients = Utils.getStorage('clients') || [];
                    const formatType = file.name.endsWith('.csv') ? 'CSV' : 'Excel';
                    let count = 0;

                    lines.forEach((cols, index) => {
                        // Ignora cabeçalho e linhas vazias
                        if (index === 0 || !cols || cols.length < 2) return; 

                        const getVal = (idx) => (idx > -1 && cols[idx]) ? String(cols[idx]).trim().toUpperCase() : '';

                        let phone = getVal(idxPhone).replace(/\D/g, '');
                        let city = getVal(idxCity) || 'N/I';
                        let neighborhood = getVal(idxNeigh) || '-';
                        let code = getVal(idxCode);
                        let name = getVal(idxName);
                        
                        if (!name) return; // Se não tem nome, ignora a linha

                        const client = {
                            codigo: code,
                            nome: name,
                            cidade: city,
                            bairro: neighborhood,
                            telefone: phone
                        };

                        const lineUpper = Object.values(cols).join(' ').toUpperCase();
                        
                        if (client.cidade === 'N/I') {
                            if (lineUpper.includes('REDENCAO')) client.cidade = 'REDENCAO';
                            else if (lineUpper.includes('XINGUARA')) client.cidade = 'XINGUARA';
                            else if (lineUpper.includes('ALTAMIRA')) client.cidade = 'ALTAMIRA';
                            else if (lineUpper.includes('MARABA')) client.cidade = 'MARABA';
                        }

                        // Evita duplicatas, atualizando existente
                        const existingIdx = clients.findIndex(c => c.codigo === client.codigo);
                        if (existingIdx >= 0) clients[existingIdx] = client;
                        else clients.push(client);

                        count++;
                    });

                    Utils.saveRaw('clients', JSON.stringify(clients));

                    if (count > 0) {
                        const msg = `✅ Sucesso! ${count} clientes importados.\n(Formato: ${formatType})`;
                        if (typeof Utils.Cloud !== 'undefined' && Utils.Cloud.save) {
                            Utils.Cloud.save('clients', clients).then(success => {
                                if(success) {
                                    alert(msg + "\n\n✅ Sincronizado com a nuvem com sucesso!");
                                } else {
                                    alert(msg + "\n\n⚠️ Atenção: Falha ao subir para a nuvem. Verifique o limite de 1MB.");
                                }
                            });
                        } else {
                            alert(msg);
                        }
                    } else {
                        alert('⚠️ Nenhum cliente válido encontrado.\nVerifique se a planilha tem as colunas corretas.');
                    }
                } catch(error) {
                    console.error('Erro ao processar arquivo:', error);
                    alert('❌ Erro crítico ao processar o arquivo. Verifique se o arquivo não está corrompido e é um Excel/CSV válido.');
                }
                
                e.target.value = ''; // Limpa o input
            };
            
            // ArrayBuffer lê o binário do Excel perfeitamente
            reader.readAsArrayBuffer(file);
        });

        const dispatchTab = document.querySelector('a[href="#dispatch"]');
        if (dispatchTab) {
            dispatchTab.addEventListener('click', () => {
                if (window.renderAppHistory) window.renderAppHistory();
            });
        }

        // --- SISTEMA: BACKUP & RESTAURAR ---
        const btnDownloadBackup = document.getElementById('btnDownloadBackup');
        if (btnDownloadBackup) {
            btnDownloadBackup.addEventListener('click', () => {
                try {
                    // Gather ALL relevant data keys
                    const backup = {
                        dispatches: Utils.getStorage('dispatches'),
                        freight_tables: Utils.getStorage('freight_tables'),
                        carrier_list: Utils.getStorage('carrier_list'),
                        carrier_configs: Utils.getStorage('carrier_configs'),
                        carrier_info_v2: Utils.getStorage('carrier_info_v2'),
                        app_users: Utils.getStorage('app_users'),
                        company_data: Utils.getStorage('company_data'),
                        version: '1.2',
                        createdAt: new Date().toISOString()
                    };

                    const jsonStr = JSON.stringify(backup, null, 2);
                    const blob = new Blob([jsonStr], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);

                    const link = document.createElement('a');
                    link.href = url;
                    // Format filename: backup_parreiralog_YYYY-MM-DD.json
                    const dateStr = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
                    link.download = `backup_parreiralog_${dateStr}.json`;

                    // Append to body is required for Firefox
                    document.body.appendChild(link);
                    link.click();

                    // Cleanup
                    document.body.removeChild(link);
                    window.URL.revokeObjectURL(url);

                    showToast('✅ Backup completo gerado com sucesso!');
                } catch (err) {
                    console.error('Falha no backup:', err);
                    alert('Erro ao gerar arquivo de backup: ' + err.message);
                }
            });
        }

        const btnTriggerRestore = document.getElementById('btnTriggerRestore');
        const fileRestore = document.getElementById('fileRestore');
        if (btnTriggerRestore && fileRestore) {
            btnTriggerRestore.addEventListener('click', () => fileRestore.click());
            fileRestore.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (evt) => {
                    try {
                        const data = JSON.parse(evt.target.result);
                        if (!data.dispatches || !data.freight_tables) {
                            throw new Error('Arquivo de backup inválido.');
                        }
                        if (confirm('Atenção! Isso substituirá todos os seus dados atuais. Deseja continuar?')) {
                            // v3.14.54: Audit Log antes de restaurar
                            if (Utils.writeLog) Utils.writeLog('BACKUP_RESTORE', 'Sistema', `Restauração de backup: ${file.name}`, null, { file: file.name, dispatches: data.dispatches?.length, freightTables: data.freight_tables?.length });
                            Utils.saveRaw('dispatches', JSON.stringify(data.dispatches));
                            Utils.saveRaw('freight_tables', JSON.stringify(data.freight_tables));
                            showToast('🔄 Dados restaurados! Recarregando...');
                            setTimeout(() => location.reload(), 2000);
                        }
                    } catch (err) {
                        alert('Erro ao restaurar: ' + err.message);
                    }
                };
                reader.readAsText(file);
            });
        }

        function checkAuth() {
            // Bypassed
        }

        // --- LOGIN & AUTH ---
        // v3.16.21 SECURITY: Brute-force protection — bloqueia após 5 tentativas por 5 minutos
        const _BF_KEY = 'login_attempts';
        function _checkBruteForce() {
            const bf = JSON.parse(sessionStorage.getItem(_BF_KEY) || '{"count":0,"until":0}');
            if (bf.until && Date.now() < bf.until) {
                const mins = Math.ceil((bf.until - Date.now()) / 60000);
                showToast(`❌ Login bloqueado por muitas tentativas. Aguarde ${mins} minuto(s).`, 'error');
                return false;
            }
            return true;
        }
        function _registerFailedAttempt() {
            const bf = JSON.parse(sessionStorage.getItem(_BF_KEY) || '{"count":0,"until":0}');
            bf.count = (bf.count || 0) + 1;
            if (bf.count >= 5) {
                bf.until = Date.now() + 5 * 60 * 1000; // 5 minutos
                bf.count = 0;
                showToast('⚠️ 5 tentativas incorretas. Login bloqueado por 5 minutos.', 'error');
            }
            sessionStorage.setItem(_BF_KEY, JSON.stringify(bf));
        }
        function _clearBruteForce() {
            sessionStorage.removeItem(_BF_KEY);
        }

        window.handleLogin = (e) => {
            if (e) e.preventDefault();
            if (!_checkBruteForce()) return;

            const loginInput = document.getElementById('loginUser');
            const passInput = document.getElementById('loginPass');

            if (!loginInput || !passInput) return;

            const login = loginInput.value.trim().toLowerCase();
            const pass = passInput.value.trim();

            // v3.16.21 SECURITY: Backdoor admin/admin removido.
            // Autenticação somente via lista de usuários carregada do Firestore.
            const user = users.find(u => u.login && u.login.toLowerCase() === login && u.pass === pass);
            if (user) {
                _clearBruteForce();
                currentUser = user;
                sessionStorage.setItem('logged_user', JSON.stringify({ name: user.name, login: user.login, role: user.role }));
                checkAuth();
                showSection('quote');
                showToast(`Bem-vindo, ${user.name}!`);
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('USER_LOGIN', 'Acesso', `Login: ${user.name || user.login} (${user.role || 'user'})`, null, { login: user.login, role: user.role });
            } else {
                _registerFailedAttempt();
                alert('Usuário ou senha incorretos.');
            }
        };

        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.onsubmit = window.handleLogin;
        }

        window.logout = () => {
            if (confirm('Deseja sair do sistema?')) {
                currentUser = null;
                sessionStorage.removeItem('logged_user');
                checkAuth();
            }
        };

        // v3.16.21 SECURITY: emergencyReset com PIN público '9999' removido por risco crítico.
        // Recuperação de acesso: use o painel admin (/admin) ou o Firebase Console.

        // --- USER MANAGEMENT foi migrado unicamente para o utils.js ---

        // Update delete logic with supervisor password
        window.removeDispatch = (id) => {
            window.requestSupervisorPassword('Excluir Lançamento', async () => {
                const numId = Number(id);

                // 1. Remove do localStorage
                let history = Utils.getStorage('dispatches') || [];
                history = history.filter(d => Number(d.id) !== numId);
                Utils.saveRaw('dispatches', JSON.stringify(history));

                // 2. Remove do Firestore (se existir lá)
                if (Utils.Cloud.hasTenant() && window.db) {
                    try {
                        await window.db
                            .collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(numId))
                            .delete();
                        console.log(`🗑️ [RemoveDispatch] Despacho ${numId} excluído do Firestore.`);
                    } catch(e) {
                        console.warn('[RemoveDispatch] Erro ao excluir do Firestore:', e);
                    }
                }

                // 3. Remove do cache e invalida cache de 60s
                if (window._dispatchesFullCache) {
                    window._dispatchesFullCache = window._dispatchesFullCache.filter(d => Number(d.id) !== numId);
                }
                if (Utils.Cloud && typeof Utils.Cloud.removeDispatchFromCache === 'function') {
                    Utils.Cloud.removeDispatchFromCache(numId);
                } else if (Utils.Cloud) {
                    Utils.Cloud._dispatchesDbCache = null;
                }

                // Limpa filtros residuais caso algum tenha sido preenchido indevidamente
                window.dispatchFilters = {};

                // v3.14.54: Audit Log
                const _dispRemoved = history.find ? null : null; // já removido do array
                if (Utils.writeLog) Utils.writeLog('DISPATCH_DELETE', 'Despacho', `Lançamento #${numId} excluído permanentemente`, { id: numId }, null);

                await window.renderAppHistory();
                if (window.renderDashboard) window.renderDashboard();
                showToast('🗑️ Lançamento excluído com sucesso.');

                // ── Notifica ErpNFQueue: NF excluída → não volta para a fila ──
                const removedDispatch = (Utils.getStorage('dispatches') || []).find(d => Number(d.id) === numId);
                const removedInvoice  = removedDispatch ? removedDispatch.invoice : null;
                if (window.ErpNFQueue && removedInvoice) {
                    window.ErpNFQueue.onDeleted(removedInvoice);
                }
            });
        };

        // ─── CONFIRMAÇÃO DE ENTREGA AO CLIENTE (v3.11.16) ──────────────────────────
        window.confirmarEntrega = (id) => {
            // Injeta o modal apenas uma vez no DOM
            if (!document.getElementById('delivConfirmModal')) {
                const overlay = document.createElement('div');
                overlay.id = 'delivConfirmModal';
                overlay.style.cssText = 'display:none;position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,0.65);backdrop-filter:blur(4px);align-items:center;justify-content:center;';
                overlay.innerHTML = `
                    <div id="delivConfirmCard" style="background:#1e293b;border:1px solid #334155;border-radius:14px;padding:28px 30px;min-width:340px;max-width:450px;width:92%;box-shadow:0 24px 64px rgba(0,0,0,0.55);font-family:inherit;">
                        <div style="display:flex;align-items:center;gap:12px;margin-bottom:22px;">
                            <span style="font-size:1.8rem;">📦</span>
                            <div>
                                <div style="font-size:0.68rem;color:#22c55e;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;margin-bottom:3px;">CONFIRMAÇÃO DE ENTREGA</div>
                                <div style="font-size:1rem;font-weight:600;color:#f1f5f9;">Mercadoria chegou ao cliente?</div>
                            </div>
                        </div>
                        <input type="hidden" id="delivConfirmId">

                        <div style="margin-bottom:18px;">
                            <label style="display:block;font-size:0.82rem;color:#94a3b8;margin-bottom:10px;font-weight:500;">Como foi confirmada a entrega?</label>
                            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
                                <div class="deliv-method-opt" data-val="whatsapp"
                                    style="border:2px solid #334155;border-radius:9px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.18s;color:#94a3b8;font-size:0.8rem;user-select:none;">
                                    💬<br><span style="margin-top:3px;display:block;">WhatsApp</span>
                                </div>
                                <div class="deliv-method-opt" data-val="presencial"
                                    style="border:2px solid #334155;border-radius:9px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.18s;color:#94a3b8;font-size:0.8rem;user-select:none;">
                                    🤝<br><span style="margin-top:3px;display:block;">Presencial</span>
                                </div>
                                <div class="deliv-method-opt" data-val="audio"
                                    style="border:2px solid #334155;border-radius:9px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.18s;color:#94a3b8;font-size:0.8rem;user-select:none;">
                                    🎙️<br><span style="margin-top:3px;display:block;">Áudio</span>
                                </div>
                                <div class="deliv-method-opt" data-val="telefone"
                                    style="border:2px solid #334155;border-radius:9px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.18s;color:#94a3b8;font-size:0.8rem;user-select:none;">
                                    📞<br><span style="margin-top:3px;display:block;">Telefone</span>
                                </div>
                                <div class="deliv-method-opt" data-val="vendedor"
                                    style="border:2px solid #334155;border-radius:9px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.18s;color:#94a3b8;font-size:0.8rem;user-select:none;">
                                    🧑‍💼<br><span style="margin-top:3px;display:block;">Vendedor</span>
                                </div>
                            </div>
                        </div>

                        <div style="margin-bottom:4px;">
                            <label style="display:block;font-size:0.82rem;color:#94a3b8;margin-bottom:6px;font-weight:500;">Quem confirmou?</label>
                            <input id="delivConfirmedBy" type="text" placeholder="Nome do responsável..." autocomplete="off"
                                style="width:100%;box-sizing:border-box;padding:10px 13px;background:#0f172a;border:1px solid #475569;border-radius:8px;color:#f1f5f9;font-size:0.9rem;outline:none;font-family:inherit;transition:border-color 0.15s;">
                        </div>
                        <div id="delivConfirmError" style="color:#ef4444;font-size:0.78rem;min-height:18px;margin-top:5px;"></div>

                        <div style="display:flex;gap:10px;margin-top:22px;justify-content:flex-end;">
                            <button id="delivConfirmCancel"
                                style="padding:9px 22px;border-radius:8px;border:1px solid #475569;background:transparent;color:#94a3b8;cursor:pointer;font-size:0.9rem;font-family:inherit;">
                                Cancelar
                            </button>
                            <button id="delivConfirmOk"
                                style="padding:9px 22px;border-radius:8px;border:none;background:#22c55e;color:#fff;cursor:pointer;font-size:0.9rem;font-weight:700;font-family:inherit;display:flex;align-items:center;gap:6px;">
                                <span class="material-icons-round" style="font-size:1.05rem;">check_circle</span> Confirmar
                            </button>
                        </div>
                    </div>`;
                document.body.appendChild(overlay);

                // Seleção visual dos métodos
                overlay.addEventListener('click', (e) => {
                    const opt = e.target.closest('.deliv-method-opt');
                    if (opt) {
                        overlay.querySelectorAll('.deliv-method-opt').forEach(b => {
                            b.style.borderColor = '#334155';
                            b.style.color = '#94a3b8';
                            b.style.background = 'transparent';
                        });
                        opt.style.borderColor = '#22c55e';
                        opt.style.color = '#22c55e';
                        opt.style.background = 'rgba(34,197,94,0.1)';
                        overlay.dataset.selectedMethod = opt.dataset.val;
                    }
                    if (e.target === overlay) overlay.style.display = 'none';
                });

                // Fechar com Escape
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && document.getElementById('delivConfirmModal')?.style.display === 'flex')
                        document.getElementById('delivConfirmModal').style.display = 'none';
                });
            }

            const modal = document.getElementById('delivConfirmModal');

            // Resetar estado
            modal.querySelectorAll('.deliv-method-opt').forEach(b => {
                b.style.borderColor = '#334155';
                b.style.color = '#94a3b8';
                b.style.background = 'transparent';
            });
            delete modal.dataset.selectedMethod;
            document.getElementById('delivConfirmError').textContent = '';
            document.getElementById('delivConfirmId').value = id;

            // Pré-preencher com o nome real do usuário logado
            let _delivUserName = '';
            if (currentUser && currentUser.name) {
                _delivUserName = currentUser.name;
            } else if (currentUser && currentUser.login) {
                _delivUserName = currentUser.login;
            } else {
                try {
                    const _sess = JSON.parse(sessionStorage.getItem('logged_user') || 'null');
                    if (_sess && _sess.name) _delivUserName = _sess.name;
                    else if (_sess && _sess.login) _delivUserName = _sess.login;
                } catch(e) {}
            }
            document.getElementById('delivConfirmedBy').value = _delivUserName;

            modal.style.display = 'flex';
            setTimeout(() => document.getElementById('delivConfirmedBy').focus(), 80);

            // Substituir botões para limpar listeners antigos
            ['delivConfirmOk','delivConfirmCancel'].forEach(bid => {
                const el = document.getElementById(bid);
                const clone = el.cloneNode(true);
                el.parentNode.replaceChild(clone, el);
            });

            document.getElementById('delivConfirmCancel').addEventListener('click', () => {
                modal.style.display = 'none';
            });

            document.getElementById('delivConfirmOk').addEventListener('click', async () => {
                const method      = modal.dataset.selectedMethod;
                const confirmedBy = document.getElementById('delivConfirmedBy').value.trim();
                const errEl       = document.getElementById('delivConfirmError');

                if (!method)      { errEl.textContent = '❌ Selecione a forma de confirmação.'; return; }
                if (!confirmedBy) { errEl.textContent = '❌ Informe quem confirmou a entrega.'; return; }

                const numId = Number(document.getElementById('delivConfirmId').value);
                const now   = new Date().toISOString();
                const update = {
                    deliveryConfirmed: true,
                    deliveryConfirmedAt: now,
                    deliveryConfirmMethod: method,
                    deliveryConfirmedBy: confirmedBy
                };

                // 1. localStorage
                let dispatches = Utils.getStorage('dispatches') || [];
                const idx = dispatches.findIndex(d => Number(d.id) === numId);
                if (idx !== -1) { Object.assign(dispatches[idx], update); Utils.setStorage('dispatches', dispatches); }

                // 2. Firestore
                if (Utils.Cloud.hasTenant() && window.db) {
                    try {
                        await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(numId)).update(update);
                    } catch(e) { console.warn('[ConfirmarEntrega] Firestore:', e); }
                }

                // 3. Cache em memória
                if (window._dispatchesFullCache) {
                    const ci = window._dispatchesFullCache.findIndex(d => Number(d.id) === numId);
                    if (ci !== -1) Object.assign(window._dispatchesFullCache[ci], update);
                }

                modal.style.display = 'none';
                showToast('✅ Entrega confirmada com sucesso!');
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('DELIVERY_CONFIRM', 'Entrega', `NF #${numId} entrega confirmada por "${confirmedBy}" via ${method}`, null, { id: numId, confirmedBy, method, confirmedAt: now });
                window.renderAppHistory();
            });
        };

        window.desfazerConfirmacaoEntrega = (id) => {
            window.requestSupervisorPassword('Desfazer Confirmação de Entrega', async () => {
                const numId = Number(id);

                // 1. localStorage
                let dispatches = Utils.getStorage('dispatches') || [];
                const idx = dispatches.findIndex(d => Number(d.id) === numId);
                if (idx !== -1) {
                    delete dispatches[idx].deliveryConfirmed;
                    delete dispatches[idx].deliveryConfirmedAt;
                    delete dispatches[idx].deliveryConfirmMethod;
                    delete dispatches[idx].deliveryConfirmedBy;
                    Utils.setStorage('dispatches', dispatches);
                }

                // 2. Firestore
                if (Utils.Cloud.hasTenant() && window.db) {
                    try {
                        const fv = firebase.firestore.FieldValue.delete;
                        await window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(numId))
                            .update({
                                deliveryConfirmed:     firebase.firestore.FieldValue.delete(),
                                deliveryConfirmedAt:   firebase.firestore.FieldValue.delete(),
                                deliveryConfirmMethod: firebase.firestore.FieldValue.delete(),
                                deliveryConfirmedBy:   firebase.firestore.FieldValue.delete()
                            });
                    } catch(e) { console.warn('[DesfazerConfirmacao] Firestore:', e); }
                }

                // 3. Cache em memória
                if (window._dispatchesFullCache) {
                    const ci = window._dispatchesFullCache.findIndex(d => Number(d.id) === numId);
                    if (ci !== -1) {
                        const c = window._dispatchesFullCache[ci];
                        delete c.deliveryConfirmed;
                        delete c.deliveryConfirmedAt;
                        delete c.deliveryConfirmMethod;
                        delete c.deliveryConfirmedBy;
                    }
                }

                showToast('↩️ Confirmação de entrega desfeita.');
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('DELIVERY_UNDO', 'Entrega', `NF #${numId} — confirmação de entrega desfeita`, { deliveryConfirmed: true }, { deliveryConfirmed: false });
                window.renderAppHistory();
            });
        };
        // ───────────────────────────────────────────────────────────────────────────
        // DASHBOARD LOGIC — Etapa 4: Movido para dispatch-dashboard.js (v3.12.5)
        // Funções: renderDashboard, openShipmentModal, toggleNFSelection,
        //          undoDispatch, generateRomaneioAction
        // O arquivo dispatch-dashboard.js é carregado antes de app.js (ver index.html)
        // ───────────────────────────────────────────────────────────────────────────

        // Render inicial do dashboard (dispatch-dashboard.js também tem DOMContentLoaded,
        // mas esta chamada garante render após o login completar o loadAll)
        if (window.renderDashboard) window.renderDashboard();


        window.printSpecificRomaneio = (carrierName, items, romaneioId = null) => {
            try {

                const carrierInfo = Utils.getStorage('carrier_info_v2') || {};
                // v3.11.33: protege company_data nulo — evita crash se empresa não configurada
                const _companyRaw = Utils.getStorage('company_data');
                const company = (_companyRaw && typeof _companyRaw === 'object') ? _companyRaw : {};
                const cleanName = String(carrierName || '').trim().toUpperCase();
                const cInfo = carrierInfo[cleanName] || { cnpj: '-', address: '-', city: '-' };

                // Motorista / Entregador atribuído (se houver)
                const assignedDriver = (items && items.find(it => it.driverName || it.deliveryPerson))?.driverName 
                    || (items && items.find(it => it.driverName || it.deliveryPerson))?.deliveryPerson 
                    || '';

                // v3.21.0 - Fase 2: ID e Código de Barras no Romaneio
                const cleanRomaneioId = romaneioId || (items && items[0] && items[0].romaneioId) || ('ROM-' + Date.now().toString().slice(-6));
                const barcodeSvg = (typeof Utils !== 'undefined' && Utils.generateBarcode128)
                    ? Utils.generateBarcode128(cleanRomaneioId, { height: 32, barWidth: 1.15, fontSize: 8 })
                    : '';
                
                const printArea = document.getElementById('print-area');
                printArea.innerHTML = '';

                const totalWeight = items.reduce((acc, curr) => acc + (parseFloat(curr.weight) || 0), 0);
                // v3.14.48: usa mainTotal (frete da transp. principal, sem redespacho)
                const totalFreight = items.reduce((acc, curr) => {
                    const mv = curr.mainTotal != null ? curr.mainTotal : (curr.total - (curr.redespTotal || 0));
                    return acc + (parseFloat(mv) || parseFloat(curr.total) || 0);
                }, 0);

                // Ajustamos as celulas para caber em Retrato (A4 normal) usando fonte menor e padding restrito, 
                // para que não falte espaço e não quebre a palavra verticalmente.
                const cellStyle = 'border: 1px solid #000; padding: 2px; font-size: 10px; color: #000; font-family: Arial, sans-serif; font-weight: bold; text-align: left; white-space: nowrap;';

                // Create 2 copies com aproveitamento total da folha A4
                const isCompact = items.length <= 5;
                for (let i = 0; i < 2; i++) {
                    const page = document.createElement('div');
                    page.className = 'manifest-page' + (isCompact && i === 0 ? ' manifest-page-split' : '') + (!isCompact ? ' page-break-after' : (i === 1 ? ' page-break-after' : ''));
                    page.style.cssText = 'page-break-inside: avoid; break-inside: avoid;' + (isCompact ? ' margin-bottom: 10px;' : ' margin-bottom: 0;');
                    
                    page.innerHTML = `
            <div class="manifest-header" style="display: grid !important; grid-template-columns: 1fr 1fr !important; border: 2px solid #000; padding: 6px 10px; margin-bottom: 8px;">
                <div>
                    <h3 style="margin:0; font-size: 0.95rem;">DESPACHANTE (REMETENTE)</h3>
                    <div style="font-size: 0.85rem; font-weight: bold; margin-top: 3px;">${company.name || 'EMPRESA NÃO CONFIGURADA'}</div>
                    <div style="font-size: 0.75rem;">CNPJ: ${company.cnpj || '-'}</div>
                    <div style="font-size: 0.75rem;">END: ${company.address || '-'}</div>
                </div>
                <div style="border-left: 2px solid #000; padding-left: 12px;">
                    <h3 style="margin:0; font-size: 0.95rem;">TRANSPORTADORA</h3>
                    <div style="font-size: 0.85rem; font-weight: bold; margin-top: 3px;">${cleanName}</div>
                    <div style="font-size: 0.75rem;">CNPJ: ${cInfo.cnpj}</div>
                    <div style="font-size: 0.75rem;">END: ${cInfo.address}</div>
                </div>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 8px;">
                <div style="text-align: left;">
                    <h2 style="margin:0; font-size: 1.1rem; text-decoration: underline;">ROMANEIO DE ENTREGA</h2>
                    <div style="font-size: 0.82rem; font-weight: bold; margin-top: 2px;">CÓDIGO: <span style="font-family: monospace;">${cleanRomaneioId}</span></div>
                    <div style="font-size: 0.72rem; color: #333;">Emissão: ${new Date().toLocaleString('pt-BR')} | Via ${i + 1}</div>
                </div>
                <div style="text-align: right;">
                    ${barcodeSvg}
                </div>
            </div>

            <table class="manifest-table" style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: Arial, sans-serif; font-size: 9px; color: #000; margin-bottom: 10px; font-weight: bold;">
                <colgroup>
                    <col style="width: 7%;" />   <!-- Nº NF -->
                    <col style="width: 20%;" />  <!-- CLIENTE -->
                    <col style="width: 11%;" />  <!-- TELEFONE -->
                    <col style="width: 16%;" />  <!-- CIDADE -->
                    <col style="width: 5%;" />   <!-- RED. -->
                    <col style="width: 11%;" />  <!-- TRANSP. REDESP. -->
                    <col style="width: 5%;" />   <!-- COMPL. -->
                    <col style="width: 6%;" />   <!-- PESO -->
                    <col style="width: 6%;" />   <!-- QTD VOL. -->
                    <col style="width: 7%;" />   <!-- VALOR NF -->
                    <col style="width: 6%;" />   <!-- FRETE -->
                </colgroup>
                <thead>
                    <tr style="background: #f0f0f0;">
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">N&#xBA; NF</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">CLIENTE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">TELEFONE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">CIDADE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">RED.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">TRANSP. REDESP.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">COMPL.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">PESO</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">QTD VOL.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: right; overflow: hidden;">VALOR NF</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: right; overflow: hidden;">FRETE</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(item => {
                        // v3.11.33: sanitização on-the-fly
                        const _s = (v, fb) => (!v || v === 'undefined' || v === 'null' || String(v).trim() === '') ? fb : String(v);
                        item.client       = _s(item.client,       'N&#xC3;O INFORMADO');
                        item.city         = _s(item.city,         'N&#xC3;O INFORMADO');
                        item.carrier      = _s(item.carrier,      carrierName || 'N&#xC3;O INFORMADO');
                        item.invoice      = _s(item.invoice,      'S/N');
                        item.neighborhood = _s(item.neighborhood, '-');
                        item.redespacho   = _s(item.redespacho,   '-');
                        if (item.total  == null || isNaN(item.total))   item.total   = 0;
                        if (item.nfValue == null || isNaN(item.nfValue)) item.nfValue = 0;
                        if (item.weight == null || isNaN(item.weight))   item.weight  = 0;
                        const cList = Utils.getStorage('clients') || [];
                        const norm = (s) => s ? s.toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() : '';
                        const clientObj = cList.find(c => norm(c.nome) === norm(item.client));
                        let rawPhone = clientObj && clientObj.telefone ? clientObj.telefone.replace(/\D/g,'') : '';
                        let phone = rawPhone || '';
                        if (phone.length > 20) phone = phone.substring(0, 20);
                        const hasRedesp = item.redespacho !== '-';
                        const redespLabel = hasRedesp ? 'SIM' : 'N&#xC3;O';
                        const redespNF = hasRedesp ? item.redespacho.toUpperCase() : '';
                        const isCompl = item.isComplement ? 'SIM' : 'N&#xC3;O';
                        const pesoValue = parseFloat(item.weight) || 0;
                        const pesoDisplay = pesoValue % 1 === 0 ? pesoValue.toString() : pesoValue.toFixed(2);
                        const nfValueDisplay = parseFloat(item.nfValue) > 0 ? parseFloat(item.nfValue).toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) : 'R$ 0,00';
                        const _mainVal = item.mainTotal != null ? item.mainTotal : (item.total - (item.redespTotal || 0));
                        const _hasRedespRow = (item.redespTotal || 0) > 0 && (item.redespCarrier || (item.redespacho && item.redespacho !== '-'));
                        const _redespRowCarrier = item.redespCarrier || (item.redespacho !== '-' ? item.redespacho : '');
                        const valorDisplay = parseFloat(_mainVal || item.total) > 0 ? parseFloat(_hasRedespRow ? _mainVal : item.total).toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) : 'R$ 0,00';
                        const td = 'border: 1px solid #000; padding: 2px; font-size: 9px; font-weight: bold; overflow: hidden; word-break: break-word;';
                        return `
                        <tr>
                            <td style="${td} text-align: center;">${item.invoice}</td>
                            <td style="${td} text-align: left;">${item.client}</td>
                            <td style="${td} text-align: left;">${phone}</td>
                            <td style="${td} text-align: left;">${item.city}</td>
                            <td style="${td} text-align: center;">${redespLabel}</td>
                            <td style="${td} text-align: left;">${redespNF}</td>
                            <td style="${td} text-align: center;">${isCompl}</td>
                            <td style="${td} text-align: center;">${pesoDisplay}</td>
                            <td style="${td} text-align: center;">${item.volume || 1}</td>
                            <td style="${td} text-align: right;">${nfValueDisplay}</td>
                            <td style="${td} text-align: right;">${valorDisplay}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
                <tfoot>
                    <tr style="background: #f0f0f0; font-weight: bold;">
                        <td colspan="7" style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px;">TOTAIS</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: center; font-size: 9px;">${totalWeight % 1 === 0 ? totalWeight.toString() : totalWeight.toFixed(2)}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: center; font-size: 9px;">${items.reduce((acc, curr) => acc + (parseInt(curr.volume) || 1), 0)}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px; white-space: nowrap;">${items.reduce((acc, curr) => acc + (parseFloat(curr.nfValue) || 0), 0).toLocaleString('pt-BR', {style:'currency', currency:'BRL'})}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px; white-space: nowrap;">${totalFreight > 0 ? totalFreight.toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) : 'R$ 0,00'}</td>
                    </tr>
                </tfoot>
            </table>

            <div class="signature-row" style="margin-top: 2cm !important; display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 40px;">
                <div class="sig-box" style="border-top: 1px solid #000; text-align: center; padding-top: 5px; font-size: 0.8rem; font-weight: bold; font-family: Arial, sans-serif;">
                    Responsável Expedição
                </div>
                <div class="sig-box" style="border-top: 1px solid #000; text-align: center; padding-top: 5px; font-size: 0.8rem; font-weight: bold; font-family: Arial, sans-serif;">
                    Motorista / Conferente${assignedDriver && assignedDriver !== '-' ? `<div style="font-size: 0.72rem; font-weight: normal; margin-top: 2px;">(${assignedDriver})</div>` : ''}
                </div>
            </div>
            ${isCompact && i === 0 ? '<div style="margin-top: 6mm; text-align: center; font-size: 8px; color: #555; letter-spacing: 2px;">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - ✂</div>' : ''}
        `;
                    printArea.appendChild(page);
                }

                // v3.14.48: Gera romaneios de redespacho automaticamente (um por transp. redespacho)
                const redespGroups = {};
                items.forEach(it => {
                    const rc = it.redespCarrier || (it.redespacho && it.redespacho !== '-' ? it.redespacho : null);
                    if (rc && (it.redespTotal || 0) > 0) {
                        const key = String(rc).toUpperCase().trim();
                        if (!redespGroups[key]) redespGroups[key] = [];
                        redespGroups[key].push(it);
                    }
                });

                Object.entries(redespGroups).forEach(([rcName, rcItems]) => {
                    const rcInfo = (Utils.getStorage('carrier_info_v2') || {})[rcName] || { cnpj: '-', address: '-' };
                    const rcFreightTotal = rcItems.reduce((a, c) => a + (parseFloat(c.redespTotal) || 0), 0);
                    const rcWeightTotal  = rcItems.reduce((a, c) => a + (parseFloat(c.weight)     || 0), 0);
                    const isRcCompact    = rcItems.length <= 5;

                    for (let ri = 0; ri < 2; ri++) {
                        const rPage = document.createElement('div');
                        rPage.className = 'manifest-page' + (isRcCompact && ri === 0 ? ' manifest-page-split' : '') + (!isRcCompact ? ' page-break-after' : (ri === 1 ? ' page-break-after' : ''));
                        rPage.style.cssText = (ri === 0 ? 'page-break-before: always; break-before: page; ' : '') + 'page-break-inside: avoid; break-inside: avoid;' + (isRcCompact ? ' margin-bottom: 10px;' : ' margin-bottom: 0;');
                        rPage.innerHTML = `
            <div class="manifest-header" style="display: grid !important; grid-template-columns: 1fr 1fr !important; border: 2px solid #000; padding: 6px 10px; margin-bottom: 8px;">
                <div>
                    <h3 style="margin:0; font-size: 0.95rem;">REMETENTE (ENTREGA PARA REDESPACHO)</h3>
                    <div style="font-size: 0.85rem; font-weight: bold; margin-top: 3px;">${company.name || 'EMPRESA NÃO CONFIGURADA'}</div>
                    <div style="font-size: 0.75rem;">CNPJ: ${company.cnpj || '-'}</div>
                    <div style="font-size: 0.75rem;">END: ${company.address || '-'}</div>
                    <div style="font-size: 0.75rem; margin-top:2px; color:#333;">Transportadora Principal: ${cleanName}</div>
                </div>
                <div style="border-left: 2px solid #000; padding-left: 12px;">
                    <h3 style="margin:0; font-size: 0.95rem;">TRANSPORTADORA REDESPACHO</h3>
                    <div style="font-size: 0.85rem; font-weight: bold; margin-top: 3px;">${rcName}</div>
                    <div style="font-size: 0.75rem;">CNPJ: ${rcInfo.cnpj}</div>
                    <div style="font-size: 0.75rem;">END: ${rcInfo.address}</div>
                </div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 8px;">
                <div style="text-align: left;">
                    <h2 style="margin:0; font-size: 1.1rem; text-decoration: underline;">ROMANEIO DE REDESPACHO</h2>
                    <div style="font-size: 0.82rem; font-weight: bold; margin-top: 2px;">CÓDIGO: <span style="font-family: monospace;">${cleanRomaneioId}-RED</span></div>
                    <div style="font-size: 0.72rem; color: #333;">Emissão: ${new Date().toLocaleString('pt-BR')} | Via ${ri + 1}</div>
                </div>
                <div style="text-align: right;">
                    ${(typeof Utils !== 'undefined' && Utils.generateBarcode128) ? Utils.generateBarcode128(cleanRomaneioId + '-RED', { height: 32, barWidth: 1.15, fontSize: 8 }) : ''}
                </div>
            </div>
            <table class="manifest-table" style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: Arial, sans-serif; font-weight: bold; font-size: 9px; color: #000; margin-bottom: 10px;">
                <colgroup>
                    <col style="width: 7%;" />
                    <col style="width: 20%;" />
                    <col style="width: 11%;" />
                    <col style="width: 16%;" />
                    <col style="width: 14%;" />
                    <col style="width: 6%;" />
                    <col style="width: 5%;" />
                    <col style="width: 9%;" />
                    <col style="width: 6%;" />
                    <col style="width: 6%;" />
                </colgroup>
                <thead>
                    <tr style="background: #f0f0f0;">
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">N&#xBA; NF</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">CLIENTE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">TELEFONE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">CIDADE</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: left; overflow: hidden;">TRANSP. PRINCIPAL</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">PESO</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: center; overflow: hidden;">VOL.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: right; overflow: hidden;">VALOR NF</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: right; overflow: hidden;">FR. PRINC.</th>
                        <th style="border: 1px solid #000; padding: 3px 2px; text-align: right; overflow: hidden;">FR. REDESP.</th>
                    </tr>
                </thead>
                <tbody>
                    ${rcItems.map(it => {
                        const cList2 = Utils.getStorage('clients') || [];
                        const norm2 = s => s ? s.toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase() : '';
                        const cObj2 = cList2.find(c => norm2(c.nome) === norm2(it.client));
                        let ph2 = cObj2 && cObj2.telefone ? cObj2.telefone.replace(/[^0-9]/g,'') : '';
                        if (ph2.length > 20) ph2 = ph2.substring(0,20);
                        const nfFmt2   = parseFloat(it.nfValue||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
                        const mainFmt2 = parseFloat(it.mainTotal != null ? it.mainTotal : (it.total-(it.redespTotal||0))).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
                        const redFmt2  = parseFloat(it.redespTotal||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
                        const pw2 = parseFloat(it.weight)||0;
                        const pwDisp2 = pw2%1===0?pw2.toString():pw2.toFixed(2);
                        const rtd = 'border: 1px solid #000; padding: 2px; font-size: 9px; font-weight: bold; overflow: hidden; word-break: break-word;';
                        return `
                        <tr>
                            <td style="${rtd} text-align: center;">${it.invoice||'S/N'}</td>
                            <td style="${rtd} text-align: left;">${it.client||'-'}</td>
                            <td style="${rtd} text-align: left;">${ph2}</td>
                            <td style="${rtd} text-align: left;">${it.city||'-'}</td>
                            <td style="${rtd} text-align: left;">${cleanName}</td>
                            <td style="${rtd} text-align: center;">${pwDisp2}</td>
                            <td style="${rtd} text-align: center;">${it.volume||1}</td>
                            <td style="${rtd} text-align: right;">${nfFmt2}</td>
                            <td style="${rtd} text-align: right;">${mainFmt2}</td>
                            <td style="${rtd} text-align: right; font-weight: bold;">${redFmt2}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
                <tfoot>
                    <tr style="background: #f0f0f0; font-weight: bold;">
                        <td colspan="5" style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px;">TOTAIS</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: center; font-size: 9px;">${rcWeightTotal%1===0?rcWeightTotal.toString():rcWeightTotal.toFixed(2)}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: center; font-size: 9px;">${rcItems.reduce((a,c)=>a+(parseInt(c.volume)||1),0)}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px;">${rcItems.reduce((a,c)=>a+(parseFloat(c.nfValue)||0),0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px;">-</td>
                        <td style="border: 1px solid #000; padding: 2px; text-align: right; font-size: 9px; font-weight: bold;">${rcFreightTotal>0?rcFreightTotal.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'R$ 0,00'}</td>
                    </tr>
                </tfoot>
            </table>
            <div class="signature-row" style="margin-top: 2cm !important; display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 40px;">
                <div class="sig-box" style="border-top: 1px solid #000; text-align: center; padding-top: 5px; font-size: 0.8rem; font-weight: bold; font-family: Arial, sans-serif;">Responsável Expedição</div>
                <div class="sig-box" style="border-top: 1px solid #000; text-align: center; padding-top: 5px; font-size: 0.8rem; font-weight: bold; font-family: Arial, sans-serif;">Conferente / Redespacho</div>
            </div>
            ${isRcCompact && ri === 0 ? '<div style="margin-top: 6mm; text-align: center; font-size: 8px; color: #555; letter-spacing: 2px;">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - ✂</div>' : ''}
        `;
                        printArea.appendChild(rPage);
                    }
                });

                // v3.18.5 FIX: Limpa pixels do Canvas (Chart.js BI) antes de imprimir.
                // O Chromium captura o buffer de pixels do canvas mesmo com display:none no CSS.
                // A única solução confiável é apagar os pixels via clearRect() + ocultar inline
                // antes de window.print() e restaurar depois (evento afterprint).
                requestAnimationFrame(() => {
                    setTimeout(() => {
                        const allCanvases = document.querySelectorAll('canvas');
                        // Salva estado e limpa cada canvas
                        allCanvases.forEach(c => {
                            try {
                                const ctx = c.getContext('2d');
                                if (ctx) ctx.clearRect(0, 0, c.width, c.height);
                            } catch(_) {}
                            c.dataset._printDisplay = c.style.display || '';
                            c.style.setProperty('display', 'none', 'important');
                            c.style.setProperty('visibility', 'hidden', 'important');
                            c.style.setProperty('width', '0', 'important');
                            c.style.setProperty('height', '0', 'important');
                        });
                        // Restaura canvas após impressão
                        window.addEventListener('afterprint', () => {
                            allCanvases.forEach(c => {
                                c.style.display = c.dataset._printDisplay || '';
                                c.style.visibility = '';
                                c.style.width = '';
                                c.style.height = '';
                                delete c.dataset._printDisplay;
                            });
                        }, { once: true });
                        window.print();
                    }, 300);
                });
            } catch (err) {
                console.error('Erro ao gerar romaneio:', err);
                alert('Falha ao gerar impressão: ' + err.message);
            }
        };


        // ─── HELPER UNIFICADO: reverte despachos de um romaneio para um status ───────
        window._reverterDespachosDoRomaneio = async (items, novoStatus) => {
            if (!items || !items.length) return 0;
            const idsParaReverter = items.map(item => Number(item.id));
            let history = Utils.getStorage('dispatches') || [];
            let revertidos = 0;

            for (const dispId of idsParaReverter) {
                let idx = history.findIndex(d => Number(d.id) === dispId);
                if (idx !== -1) {
                    history[idx].status = novoStatus;
                    if (novoStatus === 'Pendente Despacho') {
                        delete history[idx].dispatchedAt; delete history[idx].deliveryType;
                        delete history[idx].deliveryStatus; delete history[idx].deliveryPerson;
                    }
                    delete history[idx].paidAt; delete history[idx].invoiceRef;
                    delete history[idx].paidBy; delete history[idx].paymentNote;
                    delete history[idx].authorizedBy;
                    revertidos++;
                } else {
                    // ── Dispatch não está no localStorage (possivelmente arquivada pelo BackgroundSync) ──
                    // Tentativa 1: _dispatchesFullCache (histórico em memória)
                    const allHistory = window._dispatchesFullCache || [];
                    const cachedDispatch = allHistory.find(d => Number(d.id) === dispId);
                    if (cachedDispatch) {
                        const reverted = { ...cachedDispatch, status: novoStatus };
                        if (novoStatus === 'Pendente Despacho') {
                            delete reverted.dispatchedAt; delete reverted.deliveryType;
                            delete reverted.deliveryStatus; delete reverted.deliveryPerson;
                        }
                        delete reverted.paidAt; delete reverted.invoiceRef;
                        delete reverted.paidBy; delete reverted.paymentNote;
                        delete reverted.authorizedBy;
                        history.push(reverted);
                        if (window._dispatchesFullCache) {
                            const ci = window._dispatchesFullCache.findIndex(d => Number(d.id) === dispId);
                            if (ci !== -1) window._dispatchesFullCache[ci].status = novoStatus;
                        }
                        revertidos++;
                        console.log(`[Extorno] Dispatch ${dispId} restaurada do _dispatchesFullCache`);
                    } else if (Utils.Cloud.hasTenant() && window.db) {
                        // ✅ FIX v3.11.41: Tentativa 2 — buscar direto do Firestore dispatches_db
                        // Isso resolve o caso onde a NF foi arquivada pelo BackgroundSync (>12h)
                        // e removida do localStorage, mas ainda existe no Firestore.
                        try {
                            const snap = await window.db
                                .collection('tenants').doc(Utils.Cloud.tenantId)
                                .collection('dispatches_db').doc(String(dispId))
                                .get();
                            if (snap.exists) {
                                const firestoreDispatch = snap.data();
                                const reverted = { ...firestoreDispatch, status: novoStatus };
                                if (novoStatus === 'Pendente Despacho') {
                                    delete reverted.dispatchedAt; delete reverted.deliveryType;
                                    delete reverted.deliveryStatus; delete reverted.deliveryPerson;
                                }
                                delete reverted.paidAt; delete reverted.invoiceRef;
                                delete reverted.paidBy; delete reverted.paymentNote;
                                delete reverted.authorizedBy;
                                history.push(reverted);
                                revertidos++;
                                console.log(`[Extorno] ✅ Dispatch ${dispId} (NF ${firestoreDispatch.invoice}) resgatada do Firestore dispatches_db`);
                            } else {
                                console.warn(`[Extorno] Dispatch ${dispId} não encontrada em nenhuma fonte (local, cache ou Firestore)`);
                            }
                        } catch(fetchErr) {
                            console.warn(`[Extorno] Falha ao buscar dispatch ${dispId} do Firestore:`, fetchErr);
                        }
                    }
                }

            }

            // ✅ FIX v3.11.40: Usar saveRaw em vez de localStorage.setItem direto.
            // O setItem direto não atualizava Utils.lastWriteTime['dispatches'], causando
            // o listener do Firestore (processIncomingData) sobrescrever o status revertido
            // em milissegundos (anti-echo de 60s não era ativado). saveRaw corrige isso.
            Utils.saveRaw('dispatches', JSON.stringify(history));

            // Auto-limpa invoice_history vinculados às NFs revertidas
            if (novoStatus === 'Pendente Despacho') {
                const nfsAfetadas = items.map(item => item.invoice).filter(Boolean);
                if (nfsAfetadas.length > 0) {
                    let invoiceHist = Utils.getStorage('invoice_history') || [];
                    const antesLen = invoiceHist.length;
                    invoiceHist = invoiceHist.filter(h => {
                        const nfList = h.nfList || [];
                        return !nfList.some(nf => nfsAfetadas.includes(nf));
                    });
                    if (invoiceHist.length < antesLen) {
                        Utils.setStorage('invoice_history', invoiceHist);
                        console.log(`[Extorno] ${antesLen - invoiceHist.length} lançamento(s) de fatura removido(s) automaticamente.`);
                    }
                }
            }

            // Firestore sync
            if (Utils.Cloud.hasTenant() && window.db) {
                for (const dispId of idsParaReverter) {
                    try {
                        await window.db
                            .collection('tenants').doc(Utils.Cloud.tenantId)
                            .collection('dispatches_db').doc(String(dispId))
                            .update({ status: novoStatus });
                    } catch(e) {
                        console.warn('[_reverterDespachosDoRomaneio] Firestore erro para dispatch', dispId, e);
                    }
                }
            }
            return revertidos;
        };
        // ─────────────────────────────────────────────────────────────────────────────

        window.returnToDashboard = async (id) => {
            const numId = Number(id);

            // Localiza o romaneio que contém este despacho
            let romaneios = Utils.getStorage('app_romaneios') || [];
            const romaneioIdx = romaneios.findIndex(r => r.items && r.items.some(item => Number(item.id) === numId));
            const romaneioAfetado = romaneioIdx !== -1 ? romaneios[romaneioIdx] : null;
            const idsNoRomaneio = romaneioAfetado ? romaneioAfetado.items : [{ id: numId }];
            const qtd = idsNoRomaneio.length;

            // ✅ v3.11.40: Lista as NFs afetadas no diálogo para evitar confusão
            const nfList = idsNoRomaneio.map(i => 'NF ' + (i.invoice || ('#' + i.id))).join(', ');
            const msg = romaneioAfetado
                ? `Deseja retornar para o Painel de Pendências?\n\nRomaneio: ${romaneioAfetado.id}\nNFs afetadas (${qtd}): ${nfList}\n\nTodos voltarão para \'Pendente Despacho\'.`
                : `Deseja retornar este despacho para o Painel de Pendências?\n\n${nfList}`;

            if (!confirm(msg)) return;

            // Remove o romaneio vinculado
            if (romaneioAfetado) {
                romaneios.splice(romaneioIdx, 1);
                Utils.saveRaw('app_romaneios', JSON.stringify(romaneios));
            }

            // Reverte TODOS os despachos do romaneio (ou só este, se não havia romaneio)
            const revertidos = await window._reverterDespachosDoRomaneio(idsNoRomaneio, 'Pendente Despacho');

            showToast(`✅ ${revertidos} despacho(s) devolvido(s) para o painel de pendências!`);
            // v3.14.54: Audit Log
            if (Utils.writeLog) Utils.writeLog('DISPATCH_UNDISPATCH', 'Romaneio', `Romaneio ${romaneioAfetado ? romaneioAfetado.id : '#'+numId} devolvido ao painel — ${revertidos} despacho(s) revertidos`, romaneioAfetado ? { id: romaneioAfetado.id, items: romaneioAfetado.items?.length } : null, { status: 'Pendente Despacho' });

            if (window.renderAppHistory) window.renderAppHistory();
            if (window.renderDashboard) window.renderDashboard();
            if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();

            // ── Notifica ErpNFQueue: NFs extornadas → voltam para a fila ────────
            if (window.ErpNFQueue && idsNoRomaneio.length > 0) {
                const nfsAfetadas = idsNoRomaneio.map(i => i.invoice).filter(Boolean);
                if (nfsAfetadas.length > 0) window.ErpNFQueue.onReturned(nfsAfetadas);
            }


            if (confirm('Ir para o Painel agora?')) {
                if (window.showSection) window.showSection('dashboard');
            }
        };


        // --- REPORTS LOGIC ---
        window.showReportDetail = (reportType) => {
            const menu = document.getElementById('reports-menu');
            const container = document.getElementById('report-detail-container');
            const content = document.getElementById('report-content-area');

            if (reportType === 'bi-logistica') {
                if (typeof window.openBiLogisticaModal === 'function') {
                    window.openBiLogisticaModal();
                }
                return;
            } else if (reportType === 'van-performance') {
                renderVanPerformanceReport(content);
            } else if (reportType === 'late-dispatches') {
                renderLateDispatchesReport(content);
            } else if (reportType === 'delivery-report') {
                renderDeliveryReport(content);
            } else if (reportType === 'freight-by-client') {
                renderFreightByClientReport(content);
            }
            // Add other reports here

            menu.style.display = 'none';
            container.style.display = 'block';
        };

        window.closeReportDetail = () => {
            const menu = document.getElementById('reports-menu');
            const container = document.getElementById('report-detail-container');
            menu.style.display = 'grid'; // Restore grid
            container.style.display = 'none';
        };

        // --- FUNÇÕES UTILITÁRIAS DE EXPORTAÇÃO ---

        // Exportar tabela para Excel (CSV)
        window.exportReportToExcel = (tableId, filename) => {
            const table = document.getElementById(tableId);
            if (!table) {
                showToast('❌ Tabela não encontrada para exportação.');
                return;
            }

            let csv = [];
            const rows = table.querySelectorAll('tr');

            rows.forEach(row => {
                const cols = row.querySelectorAll('th, td');
                const rowData = [];
                cols.forEach(col => {
                    // Limpar texto e escapar aspas
                    let text = col.innerText.replace(/"/g, '""').trim();
                    rowData.push(`"${text}"`);
                });
                csv.push(rowData.join(';'));
            });

            const csvContent = csv.join('\n');
            const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement('a');
            const url = URL.createObjectURL(blob);
            link.setAttribute('href', url);
            link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);

            showToast('📥 Arquivo Excel gerado com sucesso!');
        };

        // Imprimir relatório
        window.printReport = (containerId, title) => {
            const container = document.getElementById(containerId) || document.getElementById('report-content-area');
            if (!container) {
                showToast('❌ Conteúdo não encontrado para impressão.');
                return;
            }

            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>${title}</title>
                    <style>
                        body { font-family: Arial, sans-serif; padding: 20px; }
                        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                        th { background: #f5f5f5; font-weight: bold; }
                        h1, h2, h3 { color: #333; }
                        .card { border: 1px solid #ddd; margin: 15px 0; padding: 15px; border-radius: 8px; }
                        .card-header { font-weight: bold; margin-bottom: 10px; }
                        .no-print { display: none !important; }
                        @media print {
                            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                        }
                    </style>
                </head>
                <body>
                    <h1>${title}</h1>
                    <p>Gerado em: ${new Date().toLocaleString('pt-BR')}</p>
                    <hr>
                    ${container.innerHTML}
                </body>
                </html>
            `);
            printWindow.document.close();
            printWindow.focus();
            setTimeout(() => {
                printWindow.print();
            }, 500);
        };

        // Gera botões de ação para relatórios
        window.getReportActionButtons = (tableId, reportName) => {
            return `
                <div style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-bottom: 1rem;" class="no-print">
                    <button class="btn btn-secondary" onclick="window.exportReportToExcel('${tableId}', '${reportName}')" style="display: flex; align-items: center; gap: 0.5rem;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">download</span>
                        Baixar Excel
                    </button>
                    <button class="btn btn-secondary" onclick="window.printReport(null, '${reportName}')" style="display: flex; align-items: center; gap: 0.5rem;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">print</span>
                        Imprimir
                    </button>
                </div>
            `;
        };

        async function renderLateDispatchesReport(container) {
            const history = await Utils.Cloud.getFullDispatchesHistory();
            const lateItems = [];
            const now = new Date();

            history.forEach(d => {
                // Must have defined schedule
                if (!d.horarios || d.horarios === '-') return;

                const timeMatch = d.horarios.match(/(\d{2}):(\d{2})/);
                if (!timeMatch) return;

                const [_, h, m] = timeMatch;

                // Deadline based on Planned Date (Creation Date)
                // Fix timezone issue: Parse YYYY-MM-DD to Local Time explicitly
                const ymd = d.date.split('T')[0].split('-');
                const deadline = new Date(parseInt(ymd[0]), parseInt(ymd[1]) - 1, parseInt(ymd[2]), parseInt(h), parseInt(m), 0);


                if (d.status === 'Pendente Despacho') {
                    // Late Logic for Active Items: Is it late NOW?
                    const dDateStart = new Date(d.date); dDateStart.setHours(0, 0, 0, 0);
                    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

                    if (dDateStart < todayStart) {
                        lateItems.push({ ...d, reason: 'Pendente (Data Passada)' });
                    } else if (now > deadline) {
                        lateItems.push({ ...d, reason: `Pendente (Estourado ${h}:${m})` });
                    }
                } else if (d.status === 'Despachado' && d.dispatchedAt) {
                    // Late Logic for History: Was it late THEN?
                    const dispatchedTime = new Date(d.dispatchedAt);
                    // Calculate delay
                    const diffMs = dispatchedTime - deadline;
                    // Only consider significant delays (> 5 mins tolerance)
                    if (diffMs > 300000) {
                        const diffMin = Math.floor(diffMs / 60000);
                        lateItems.push({ ...d, reason: `Despachado (+${diffMin}min)` });
                    }
                }
            });

            if (lateItems.length === 0) {
                container.innerHTML = `
            <div style="text-align: center; padding: 3rem;">
                <span class="material-icons-round" style="font-size: 4rem; color: var(--accent-success);">check_circle</span>
                <h3 style="margin-top: 1rem; color: var(--text-primary);">Tudo no Prazo!</h3>
                <p style="color: var(--text-secondary);">Nenhum despacho pendente perdeu o horário de corte.</p>
            </div>
        `;
                return;
            }

            container.innerHTML = `
        <div class="welcome-banner" style="background: rgba(239, 68, 68, 0.1); border: 1px solid var(--accent-danger);">
            <div style="display: flex; align-items: center; gap: 1rem;">
                <span class="material-icons-round" style="font-size: 2rem; color: var(--accent-danger);">warning</span>
                <div>
                    <h2 style="color: var(--accent-danger);">Despachos Atrasados</h2>
                    <p style="color: var(--text-secondary);">Foram encontrados <strong>${lateItems.length}</strong> despachos que excederam o horário limite de saída.</p>
                </div>
            </div>
        </div>

        <div style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-bottom: 1rem;" class="no-print">
            <button class="btn btn-secondary" onclick="window.exportReportToExcel('lateDispatchesTable', 'Relatorio_Atrasos')" style="display: flex; align-items: center; gap: 0.5rem;">
                <span class="material-icons-round" style="font-size: 1.2rem;">download</span>
                Baixar Excel
            </button>
            <button class="btn btn-secondary" onclick="window.printReport(null, 'Relatório de Atrasos')" style="display: flex; align-items: center; gap: 0.5rem;">
                <span class="material-icons-round" style="font-size: 1.2rem;">print</span>
                Imprimir
            </button>
        </div>

        <div class="card" style="margin-top: 1rem;">
            <div class="card-body" style="padding: 0; overflow-x: auto;">
                <table class="dispatch-table" id="lateDispatchesTable">
                    <thead>
                        <tr>
                            <th>Data</th>
                            <th>NF</th>
                            <th>Cliente</th>
                            <th>Transportadora</th>
                            <th>Horário Saída</th>
                            <th>Motivo Atraso</th>
                            <th style="text-align: right;">Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${lateItems.map(d => `
                            <tr>
                                <td>${new Date(d.date).toLocaleDateString()}</td>
                                <td style="font-weight: bold;">${d.invoice}</td>
                                <td>${d.client}</td>
                                <td>${d.carrier}</td>
                                <td>${d.horarios}</td>
                                <td style="color: var(--accent-danger); font-weight: bold;">${d.reason}</td>
                                <td style="text-align: right;">
                                    <button class="btn btn-secondary" onclick="window.sendWhatsApp(${d.id}); this.classList.add('sent')" title="Alertar Supervisor" style="padding: 4px;">
                                        <span class="material-icons-round" style="font-size: 1rem;">share</span>
                                    </button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
        }

        // v3.19.3: Relatório Performance VAN — filtros, 6 KPIs, tabela expandida, resumo por transportadora
        async function renderVanPerformanceReport(container) {
            const history = await Utils.Cloud.getFullDispatchesHistory();

            const allVanItems = history.filter(d =>
                (d.carrier && d.carrier.toUpperCase().includes('VAN')) &&
                ['Despachado', 'concluido', 'Pago'].includes(d.status)
            );

            if (allVanItems.length === 0) {
                container.innerHTML = `<div style="padding:2rem;text-align:center;color:var(--text-secondary);">Nenhum despacho via VAN encontrado no histórico.</div>`;
                return;
            }

            const vanCarriers = [...new Set(allVanItems.map(d => d.carrier))].sort();
            window._vanAllItems = allVanItems;

            window.applyVanFilters = () => {
                // Helper: garante número mesmo quando o campo está gravado como string
                const _n = v => parseFloat(v) || 0;

                const fStart   = document.getElementById('vanDateStart')?.value  || '';
                const fEnd     = document.getElementById('vanDateEnd')?.value    || '';
                const fCarrier = document.getElementById('vanCarrierFilter')?.value || '';
                const fResult  = document.getElementById('vanResultFilter')?.value  || '';
                const fSearch  = (document.getElementById('vanSearch')?.value || '').toLowerCase();

                let items = (window._vanAllItems || []).filter(d => {
                    const dt = new Date(d.date);
                    if (fStart && dt < new Date(fStart + 'T00:00:00')) return false;
                    if (fEnd   && dt > new Date(fEnd   + 'T23:59:59')) return false;
                    if (fCarrier && d.carrier !== fCarrier) return false;
                    if (fSearch) {
                        const hay = `${d.invoice||''} ${d.client||''} ${d.city||''} ${d.carrier||''}`.toLowerCase();
                        if (!hay.includes(fSearch)) return false;
                    }
                    if (fResult) {
                        const orig = _n(d.originalTotal) || _n(d.total);
                        const diff = (d.vanDiff !== undefined) ? _n(d.vanDiff) : (orig - _n(d.total));
                        if (fResult === 'economia' && diff <= 0.01) return false;
                        if (fResult === 'extra'    && diff >= -0.01) return false;
                        if (fResult === 'sem-dif'  && Math.abs(diff) > 0.01) return false;
                    }
                    return true;
                });

                items.sort((a, b) => new Date(b.date) - new Date(a.date));

                // ── KPI Totals ──────────────────────────────────────────
                let totSavings = 0, totExtra = 0, totOriginal = 0, totFinal = 0, totNfValue = 0;
                items.forEach(d => {
                    const orig = _n(d.originalTotal) || _n(d.total);
                    const diff = (d.vanDiff !== undefined) ? _n(d.vanDiff) : (orig - _n(d.total));
                    totOriginal += orig;
                    totFinal    += _n(d.total);
                    totNfValue  += _n(d.nfValue);
                    if (diff > 0) totSavings += diff;
                    else if (diff < 0) totExtra += Math.abs(diff);
                });

                const netResult = totSavings - totExtra;
                const pctEco    = totOriginal > 0 ? ((totSavings / totOriginal) * 100).toFixed(1) : '0.0';
                const netColor  = netResult >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)';

                const kpiEl = document.getElementById('vanKpiCards');
                if (kpiEl) kpiEl.innerHTML = `
                    <div class="card" style="padding:1.2rem;text-align:center;">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Total de NFs</div>
                        <div style="font-size:1.6rem;font-weight:700;color:var(--accent-primary);margin-top:0.3rem;">${items.length}</div>
                    </div>
                    <div class="card" style="padding:1.2rem;text-align:center;">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Economia Gerada</div>
                        <div style="font-size:1.4rem;font-weight:700;color:var(--accent-success);margin-top:0.3rem;">${Utils.formatCurrency(totSavings)}</div>
                        <div style="font-size:0.72rem;color:var(--accent-success);margin-top:2px;">${pctEco}% sobre tabela</div>
                    </div>
                    <div class="card" style="padding:1.2rem;text-align:center;">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Custo Extra</div>
                        <div style="font-size:1.4rem;font-weight:700;color:var(--accent-danger);margin-top:0.3rem;">${Utils.formatCurrency(totExtra)}</div>
                    </div>
                    <div class="card" style="padding:1.2rem;text-align:center;border:1px solid ${netColor};">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Saldo Líquido</div>
                        <div style="font-size:1.4rem;font-weight:700;color:${netColor};margin-top:0.3rem;">${Utils.formatCurrency(netResult)}</div>
                    </div>
                    <div class="card" style="padding:1.2rem;text-align:center;">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Total Frete Negociado</div>
                        <div style="font-size:1.4rem;font-weight:700;color:var(--text-primary);margin-top:0.3rem;">${Utils.formatCurrency(totFinal)}</div>
                    </div>
                    <div class="card" style="padding:1.2rem;text-align:center;">
                        <div style="font-size:0.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Total Valor NF</div>
                        <div style="font-size:1.4rem;font-weight:700;color:var(--text-primary);margin-top:0.3rem;">${Utils.formatCurrency(totNfValue)}</div>
                    </div>`;

                const tbodyEl = document.getElementById('vanTableBody');
                const tfootEl = document.getElementById('vanTableFoot');
                if (!tbodyEl) return;

                if (items.length === 0) {
                    tbodyEl.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:2rem;color:var(--text-secondary);">Nenhum resultado com os filtros selecionados.</td></tr>`;
                    if (tfootEl) tfootEl.innerHTML = '';
                    return;
                }

                // ── Tabela ─────────────────────────────────────────────
                tbodyEl.innerHTML = items.map(d => {
                    const orig = _n(d.originalTotal) || _n(d.total);
                    const diff = (d.vanDiff !== undefined) ? _n(d.vanDiff) : (orig - _n(d.total));
                    let resColor = 'var(--text-secondary)', resSign = '';
                    if (diff > 0.01)  { resColor = 'var(--accent-success)'; resSign = '+'; }
                    if (diff < -0.01) { resColor = 'var(--accent-danger)'; }
                    const cityStr = [d.city, d.neighborhood].filter(Boolean).join(' / ') || '—';
                    return `<tr>
                        <td style="white-space:nowrap;">${new Date(d.date).toLocaleDateString('pt-BR')}</td>
                        <td style="font-weight:600;">${d.invoice || '—'}</td>
                        <td style="max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${d.client||''}">${d.client||'—'}</td>
                        <td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${cityStr}">${cityStr}</td>
                        <td>${d.carrier||'—'}</td>
                        <td style="text-align:right;">${_n(d.nfValue) > 0 ? Utils.formatCurrency(_n(d.nfValue)) : '—'}</td>
                        <td style="text-align:right;">${Utils.formatCurrency(orig)}</td>
                        <td style="text-align:right;font-weight:600;">${Utils.formatCurrency(_n(d.total))}</td>
                        <td style="text-align:right;font-weight:700;color:${resColor};">${resSign}${Utils.formatCurrency(diff)}</td>
                    </tr>`;
                }).join('');

                // ── Linha de totais ────────────────────────────────────
                if (tfootEl) tfootEl.innerHTML = `<tr style="background:rgba(99,102,241,0.08);font-weight:700;">
                    <td colspan="5" style="padding:8px 10px;font-size:0.82rem;color:var(--text-secondary);">TOTAIS — ${items.length} NF${items.length !== 1 ? 's' : ''}</td>
                    <td style="text-align:right;padding:8px 6px;">${Utils.formatCurrency(totNfValue)}</td>
                    <td style="text-align:right;padding:8px 6px;">${Utils.formatCurrency(totOriginal)}</td>
                    <td style="text-align:right;padding:8px 6px;">${Utils.formatCurrency(totFinal)}</td>
                    <td style="text-align:right;padding:8px 6px;color:${netColor};">${netResult >= 0 ? '+' : ''}${Utils.formatCurrency(netResult)}</td>
                </tr>`;

                // ── Resumo por transportadora ─────────────────────────
                const sumEl = document.getElementById('vanSummaryBody');
                if (sumEl) {
                    const byC = {};
                    items.forEach(d => {
                        const c = d.carrier || 'Sem Nome';
                        if (!byC[c]) byC[c] = { nfs: 0, savings: 0, extra: 0, orig: 0, total: 0 };
                        const orig = _n(d.originalTotal) || _n(d.total);
                        const diff = (d.vanDiff !== undefined) ? _n(d.vanDiff) : (orig - _n(d.total));
                        byC[c].nfs++;
                        byC[c].orig  += orig;
                        byC[c].total += _n(d.total);
                        if (diff > 0) byC[c].savings += diff;
                        else if (diff < 0) byC[c].extra += Math.abs(diff);
                    });
                    sumEl.innerHTML = Object.entries(byC)
                        .sort((a, b) => (b[1].savings - b[1].extra) - (a[1].savings - a[1].extra))
                        .map(([c, v]) => {
                            const saldo = v.savings - v.extra;
                            const sc = saldo >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)';
                            return `<tr>
                                <td style="font-weight:600;">${c}</td>
                                <td style="text-align:center;">${v.nfs}</td>
                                <td style="text-align:right;">${Utils.formatCurrency(v.orig)}</td>
                                <td style="text-align:right;">${Utils.formatCurrency(v.total)}</td>
                                <td style="text-align:right;color:var(--accent-success);font-weight:600;">${v.savings > 0 ? '+' + Utils.formatCurrency(v.savings) : '—'}</td>
                                <td style="text-align:right;color:var(--accent-danger);font-weight:600;">${v.extra > 0 ? '-' + Utils.formatCurrency(v.extra) : '—'}</td>
                                <td style="text-align:right;font-weight:700;color:${sc};">${saldo >= 0 ? '+' : ''}${Utils.formatCurrency(saldo)}</td>
                            </tr>`;
                        }).join('');
                }
            };


            container.innerHTML = `
                <div class="card no-print" style="margin-bottom:1.5rem;">
                    <div class="card-body" style="padding:1.2rem;">
                        <div style="display:grid;grid-template-columns:1fr 1fr 1.5fr 1.5fr 2fr auto;gap:1rem;align-items:end;">
                            <div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">📅 Data Início</label>
                                <input type="date" id="vanDateStart" class="form-input" oninput="window.applyVanFilters()">
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">📅 Data Fim</label>
                                <input type="date" id="vanDateEnd" class="form-input" oninput="window.applyVanFilters()">
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">🚐 Transportadora VAN</label>
                                <select id="vanCarrierFilter" class="form-input" onchange="window.applyVanFilters()">
                                    <option value="">Todas as VANs</option>
                                    ${vanCarriers.map(c => `<option value="${c}">${c}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">🎯 Resultado</label>
                                <select id="vanResultFilter" class="form-input" onchange="window.applyVanFilters()">
                                    <option value="">Todos</option>
                                    <option value="economia">Somente Economia</option>
                                    <option value="extra">Somente Custo Extra</option>
                                    <option value="sem-dif">Sem Diferença</option>
                                </select>
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">🔍 Busca (NF, Cliente, Cidade)</label>
                                <input type="text" id="vanSearch" class="form-input" placeholder="Digite para filtrar..." oninput="window.applyVanFilters()">
                            </div>
                            <div>
                                <button class="btn btn-secondary" title="Limpar filtros" style="padding:0.6rem;"
                                    onclick="['vanDateStart','vanDateEnd','vanSearch'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});['vanCarrierFilter','vanResultFilter'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});window.applyVanFilters();">
                                    <span class="material-icons-round" style="font-size:1.1rem;">filter_alt_off</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="vanKpiCards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:1rem;margin-bottom:1.5rem;"></div>

                <div style="display:flex;gap:0.5rem;justify-content:flex-end;margin-bottom:1rem;" class="no-print">
                    <button class="btn btn-secondary" onclick="window.exportReportToExcel('vanPerformanceTable','Relatorio_VAN')" style="display:flex;align-items:center;gap:0.5rem;">
                        <span class="material-icons-round" style="font-size:1.1rem;">download</span>Baixar Excel
                    </button>
                    <button class="btn btn-secondary" onclick="window.printReport(null,'Relatório Performance VAN')" style="display:flex;align-items:center;gap:0.5rem;">
                        <span class="material-icons-round" style="font-size:1.1rem;">print</span>Imprimir
                    </button>
                </div>

                <div class="card" style="margin-bottom:1.5rem;">
                    <div class="card-header">
                        <h3 style="margin:0;">Detalhamento de Despachos (VAN)</h3>
                    </div>
                    <div class="card-body" style="padding:0;overflow-x:auto;">
                        <table class="dispatch-table" id="vanPerformanceTable">
                            <thead><tr>
                                <th>Data</th><th>NF</th><th>Cliente</th>
                                <th>Cidade / Bairro</th><th>Transportadora</th>
                                <th style="text-align:right;">Valor NF</th>
                                <th style="text-align:right;">Valor Tabela</th>
                                <th style="text-align:right;">Valor Negociado</th>
                                <th style="text-align:right;">Resultado</th>
                            </tr></thead>
                            <tbody id="vanTableBody"></tbody>
                            <tfoot id="vanTableFoot"></tfoot>
                        </table>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header"><h3 style="margin:0;">Resumo por Transportadora VAN</h3></div>
                    <div class="card-body" style="padding:0;overflow-x:auto;">
                        <table class="dispatch-table">
                            <thead><tr>
                                <th>Transportadora</th>
                                <th style="text-align:center;">NFs</th>
                                <th style="text-align:right;">Total Tabela</th>
                                <th style="text-align:right;">Total Negociado</th>
                                <th style="text-align:right;">Economia</th>
                                <th style="text-align:right;">Custo Extra</th>
                                <th style="text-align:right;">Saldo</th>
                            </tr></thead>
                            <tbody id="vanSummaryBody"></tbody>
                        </table>
                    </div>
                </div>`;

            window.applyVanFilters();
        }

        // --- RELATÓRIO DE ENTREGAS (Motoboy/Motorista) ---
        async function renderDeliveryReport(container) {
            // Buscar histórico de entregas
            const deliveryHistory = Utils.getStorage('delivery_history') || [];
            const dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];

            // Combinar entregas finalizadas (do histórico) e com status intermediários/finais (dos dispatches)
            const allDeliveries = [
                ...deliveryHistory,
                ...dispatches.filter(d => ['entregue', 'devolvido', 'em_transito', 'entregue_parcial', 'retido_fiscal'].includes(d.deliveryStatus))
            ];

            // Obter lista única de entregadores
            const deliveryPersons = [...new Set(allDeliveries.map(d => d.deliveryPerson || d.driverName || 'Não Atribuído'))].sort();

            // Gerar opções de filtro
            const filterOptions = deliveryPersons.map(p => `<option value="${p}">${p}</option>`).join('');

            // HTML do relatório
            container.innerHTML = `
                <div class="welcome-banner" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.1), rgba(217, 119, 6, 0.1)); border: 1px solid #f59e0b;">
                    <div style="display: flex; align-items: center; gap: 1rem;">
                        <span class="material-icons-round" style="font-size: 2rem; color: #f59e0b;">two_wheeler</span>
                        <div>
                            <h2 style="color: var(--text-primary); margin: 0;">Relatório de Entregas</h2>
                            <p style="color: var(--text-secondary); margin: 0.5rem 0 0;">Acompanhe o desempenho dos entregadores (Motoboy e Motorista).</p>
                        </div>
                    </div>
                </div>

                <div class="card" style="margin-top: 1.5rem;">
                    <div class="card-header">
                        <h3 style="margin: 0;">Filtros</h3>
                    </div>
                    <div class="card-body" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem;">
                        <div class="form-group">
                            <label class="form-label">Data Inicial</label>
                            <input type="date" id="deliveryReportStartDate" class="form-input" value="${new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]}">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Data Final</label>
                            <input type="date" id="deliveryReportEndDate" class="form-input" value="${new Date().toISOString().split('T')[0]}">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Entregador</label>
                            <select id="deliveryReportPerson" class="form-input">
                                <option value="">Todos</option>
                                ${filterOptions}
                            </select>
                        </div>
                        <div class="form-group" style="display: flex; align-items: flex-end;">
                            <button class="btn btn-primary" onclick="window.applyDeliveryReportFilter()" style="width: 100%;">
                                <span class="material-icons-round">search</span>
                                Filtrar
                            </button>
                        </div>
                    </div>
                </div>

                <div id="deliveryReportResults" style="margin-top: 1.5rem;">
                    <!-- Resultados serão inseridos aqui -->
                </div>
            `;

            // Aplicar filtro inicial
            window.applyDeliveryReportFilter();
        }

        // Função de filtro do relatório
        window.applyDeliveryReportFilter = async function () {
            const startDate = document.getElementById('deliveryReportStartDate').value;
            const endDate = document.getElementById('deliveryReportEndDate').value;
            const personFilter = document.getElementById('deliveryReportPerson').value;
            const resultsContainer = document.getElementById('deliveryReportResults');

            // Buscar dados
            const deliveryHistory = Utils.getStorage('delivery_history') || [];
            const dispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];

            // Combinar e filtrar
            let allDeliveries = [
                ...deliveryHistory,
                ...dispatches.filter(d => d.deliveryStatus === 'entregue' || d.deliveryStatus === 'devolvido')
            ];

            // Filtrar por data
            if (startDate) {
                const parts = startDate.split('-');
                const start = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
                allDeliveries = allDeliveries.filter(d => {
                    const dDate = new Date(d.deliveryCompletedAt || d.finalizedAt || d.date);
                    return dDate >= start;
                });
            }
            if (endDate) {
                const parts = endDate.split('-');
                const end = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
                allDeliveries = allDeliveries.filter(d => {
                    const dDate = new Date(d.deliveryCompletedAt || d.finalizedAt || d.date);
                    return dDate <= end;
                });
            }

            // Filtrar por entregador
            if (personFilter) {
                allDeliveries = allDeliveries.filter(d =>
                    (d.deliveryPerson || d.driverName || 'Não Atribuído') === personFilter
                );
            }

            // Helper para formatar duração
            const formatDuration = (ms) => {
                if (ms < 0) ms = 0;
                const minutes = Math.floor(ms / 60000);
                const hours = Math.floor(minutes / 60);
                const mins = minutes % 60;
                if (hours > 0) return `${hours}h ${mins}min`;
                return `${mins}min`;
            };

            // Calcular estatísticas por entregador
            const stats = {};

            // 1. Agrupar
            allDeliveries.forEach(d => {
                const person = d.deliveryPerson || d.driverName || 'Não Atribuído';
                if (!stats[person]) {
                    stats[person] = {
                        total: 0,
                        entregues: 0,
                        devolvidas: 0,
                        items: []
                    };
                }
                stats[person].items.push(d);
            });

            // 2. Processar tempos (Ordenação e Cálculo)
            Object.keys(stats).forEach(person => {
                // Ordenar itens cronologicamente pela data de conclusão
                stats[person].items.sort((a, b) => {
                    const dA = new Date(a.deliveryCompletedAt || a.finalizedAt || a.date).getTime();
                    const dB = new Date(b.deliveryCompletedAt || b.finalizedAt || b.date).getTime();
                    return dA - dB;
                });

                // Calcular totais e tempos
                stats[person].items.forEach((item, index) => {
                    stats[person].total++;
                    if (item.deliveryStatus === 'entregue' || item.result === 'entregue') {
                        stats[person].entregues++;
                    } else {
                        stats[person].devolvidas++;
                    }

                    // Lógica de Tempo de Percurso
                    const deliveredTime = new Date(item.deliveryCompletedAt || item.finalizedAt || item.date).getTime();
                    const dispatchTime = new Date(item.deliveryDispatchedAt || item.date).getTime(); // Assumindo item.deliveryDispatchedAt como hora do despacho

                    let startTime = dispatchTime;
                    let originLabel = 'Despacho';

                    // Se não é a primeira entrega do lote...
                    if (index > 0) {
                        const prevItem = stats[person].items[index - 1];
                        const prevDeliveredTime = new Date(prevItem.deliveryCompletedAt || prevItem.finalizedAt || prevItem.date).getTime();

                        // Se o despacho atual foi ANTES da entrega anterior, é mesmo lote
                        if (dispatchTime < prevDeliveredTime) {
                            startTime = prevDeliveredTime;
                            originLabel = 'Entrega Anterior';
                        }
                    }

                    item.calculatedDuration = deliveredTime - startTime;
                    item.durationLabel = formatDuration(item.calculatedDuration);
                    item.timeOrigin = originLabel;
                });
            });

            // Totais gerais
            const totalEntregas = allDeliveries.length;
            const totalEntregues = allDeliveries.filter(d => d.deliveryStatus === 'entregue' || d.result === 'entregue').length;
            const totalDevolvidas = totalEntregas - totalEntregues;
            const taxaSucesso = totalEntregas > 0 ? ((totalEntregues / totalEntregas) * 100).toFixed(1) : 0;

            // Renderizar resultados
            let html = `
                <div style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-bottom: 1rem;" class="no-print">
                    <button class="btn btn-secondary" onclick="window.exportReportToExcel('deliveryReportExportTable', 'Relatorio_Entregas')" style="display: flex; align-items: center; gap: 0.5rem;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">download</span>
                        Baixar Excel
                    </button>
                    <button class="btn btn-secondary" onclick="window.printReport(null, 'Relatório de Entregas')" style="display: flex; align-items: center; gap: 0.5rem;">
                        <span class="material-icons-round" style="font-size: 1.2rem;">print</span>
                        Imprimir
                    </button>
                </div>

                <div class="grid-4-col" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
                    <div class="card" style="padding: 1rem; text-align: center;">
                        <div style="font-size: 0.75rem; color: var(--text-secondary); text-transform: uppercase;">Total</div>
                        <div style="font-size: 1.8rem; font-weight: 700; color: var(--text-primary);">${totalEntregas}</div>
                    </div>
                    <div class="card" style="padding: 1rem; text-align: center;">
                        <div style="font-size: 0.75rem; color: var(--text-secondary); text-transform: uppercase;">Entregues</div>
                        <div style="font-size: 1.8rem; font-weight: 700; color: var(--accent-success);">${totalEntregues}</div>
                    </div>
                    <div class="card" style="padding: 1rem; text-align: center;">
                        <div style="font-size: 0.75rem; color: var(--text-secondary); text-transform: uppercase;">Devolvidas</div>
                        <div style="font-size: 1.8rem; font-weight: 700; color: var(--accent-danger);">${totalDevolvidas}</div>
                    </div>
                    <div class="card" style="padding: 1rem; text-align: center;">
                        <div style="font-size: 0.75rem; color: var(--text-secondary); text-transform: uppercase;">Taxa Sucesso</div>
                        <div style="font-size: 1.8rem; font-weight: 700; color: ${parseFloat(taxaSucesso) >= 90 ? 'var(--accent-success)' : 'var(--accent-warning)'};">${taxaSucesso}%</div>
                    </div>
                </div>
            `;

            if (totalEntregas === 0) {
                html += `
                    <div style="text-align: center; padding: 3rem; color: var(--text-secondary);">
                        <span class="material-icons-round" style="font-size: 4rem; opacity: 0.3;">search_off</span>
                        <h3 style="margin: 1rem 0 0.5rem;">Nenhuma entrega encontrada</h3>
                        <p style="margin: 0;">Ajuste os filtros para ver os resultados.</p>
                    </div>
                `;
            }

            // Cards por entregador
            Object.keys(stats).sort().forEach(person => {
                const s = stats[person];
                const successRate = s.total > 0 ? ((s.entregues / s.total) * 100).toFixed(1) : 0;
                const isMoto = s.items[0]?.deliveryType === 'moto';
                const icon = isMoto ? 'two_wheeler' : 'directions_car';
                const color = isMoto ? '#f59e0b' : '#10b981';

                html += `
                    <div class="card" style="margin-bottom: 2rem; border-left: 4px solid ${color};">
                        <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.5rem;">
                                <span class="material-icons-round" style="color: ${color};">${icon}</span>
                                <div>
                                    <h3 style="margin: 0; font-size: 1.1rem;">${person}</h3>
                                    <div style="font-size: 0.75rem; color: var(--text-secondary); font-weight: normal;">Performance: ${successRate}%</div>
                                </div>
                            </div>
                            <div style="display: flex; gap: 1rem; font-size: 0.9rem;">
                                <div style="text-align: right;">
                                    <div style="font-size: 0.7rem; color: var(--text-secondary);">Entregues</div>
                                    <div style="font-weight: 700; color: var(--accent-success);">${s.entregues}</div>
                                </div>
                                <div style="text-align: right;">
                                    <div style="font-size: 0.7rem; color: var(--text-secondary);">Devoluções</div>
                                    <div style="font-weight: 700; color: var(--accent-danger);">${s.devolvidas}</div>
                                </div>
                            </div>
                        </div>
                        <div class="card-body" style="padding: 0; overflow-x: auto;">
                            <table class="dispatch-table" style="width: 100%;">
                                <thead>
                                    <tr>
                                        <th>Data</th>
                                        <th>NF</th>
                                        <th>Cliente</th>
                                        <th>Bairro</th>
                                        <th style="white-space:nowrap; text-align: center;">H. Despacho</th>
                                        <th style="white-space:nowrap; text-align: center;">H. Baixa</th>
                                        <th style="white-space:nowrap; text-align: center;">Tempo Gasto</th>
                                        <th>Status</th>
                                        <th style="text-align: center;">POD</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${s.items.map(d => {
                    const date = new Date(d.deliveryCompletedAt || d.finalizedAt || d.date);
                    const dispatchDate = new Date(d.deliveryDispatchedAt || d.date);

                    // Mapeamento dinâmico de status intermediários e finais (Fase 4)
                    const rawStatus = (d.deliveryStatus || d.result || 'em_entrega').toLowerCase();
                    let status = 'Em Andamento';
                    let statusBg = 'rgba(59, 130, 246, 0.1)';
                    let statusColor = '#60a5fa';

                    if (rawStatus === 'entregue') {
                        status = 'Entregue';
                        statusBg = 'rgba(39, 174, 96, 0.15)';
                        statusColor = 'var(--accent-success)';
                    } else if (rawStatus === 'devolvido') {
                        status = 'Devolvida';
                        statusBg = 'rgba(231, 76, 60, 0.15)';
                        statusColor = 'var(--accent-danger)';
                    } else if (rawStatus === 'em_transito') {
                        status = 'Em Trânsito';
                        statusBg = 'rgba(14, 165, 233, 0.15)';
                        statusColor = '#38bdf8';
                    } else if (rawStatus === 'entregue_parcial') {
                        status = 'Parcial';
                        statusBg = 'rgba(245, 158, 11, 0.15)';
                        statusColor = '#f59e0b';
                    } else if (rawStatus === 'retido_fiscal') {
                        status = 'Retido Fiscal';
                        statusBg = 'rgba(168, 85, 247, 0.15)';
                        statusColor = '#c084fc';
                    }

                    const formatTime = (dateObj) => dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                    const hasPOD = !!(d.pod && (d.pod.photo || d.pod.signature));

                    return `
                                            <tr>
                                                <td>${date.toLocaleDateString('pt-BR')}</td>
                                                <td style="font-weight: bold;">${d.invoice}</td>
                                                <td>${d.client}</td>
                                                <td>${d.neighborhood || d.bairro || '-'}</td>
                                                <td style="font-family: monospace; color: var(--text-secondary); text-align: center;">${formatTime(dispatchDate)}</td>
                                                <td style="font-family: monospace; font-weight: bold; text-align: center;">${formatTime(date)}</td>
                                                <td style="font-family: monospace; color: var(--primary-color); text-align: center;" title="Contado a partir de: ${d.timeOrigin}">
                                                    ${d.durationLabel}
                                                </td>
                                                <td><span class="status-badge" style="background: ${statusBg}; color: ${statusColor}; font-weight: 600;">${status}</span></td>
                                                <td style="text-align: center;">
                                                    ${hasPOD ? `
                                                        <button class="btn btn-secondary" onclick="DeliveryModule.showPODModal(${d.id})" style="padding: 2px 8px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 2px; color: #38bdf8; border-color: rgba(56, 189, 248, 0.3);">
                                                            <span class="material-icons-round" style="font-size: 0.95rem;">receipt_long</span> POD
                                                        </button>
                                                    ` : '<span style="color:var(--text-secondary); opacity:0.5;">-</span>'}
                                                </td>
                                            </tr>
                                        `;
                }).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `;
            });

            // Tabela consolidada oculta para exportação
            html += `
                <table id="deliveryReportExportTable" style="display: none;">
                    <thead>
                        <tr>
                            <th>Entregador</th>
                            <th>Data</th>
                            <th>NF</th>
                            <th>Cliente</th>
                            <th>Bairro</th>
                            <th>H. Despacho</th>
                            <th>H. Baixa</th>
                            <th>Tempo Gasto</th>
                            <th>Status (Origem Tempo)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${Object.keys(stats).sort().map(person => {
                return stats[person].items.map(d => {
                    const date = new Date(d.deliveryCompletedAt || d.finalizedAt || d.date);
                    const dispatchDate = new Date(d.deliveryDispatchedAt || d.date);
                    const status = (d.deliveryStatus === 'entregue' || d.result === 'entregue') ? 'Entregue' : 'Devolvida';
                    const formatTime = (dateObj) => dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

                    return `
                                <tr>
                                    <td>${person}</td>
                                    <td>${date.toLocaleDateString('pt-BR')}</td>
                                    <td>${d.invoice}</td>
                                    <td>${d.client}</td>
                                    <td>${d.city || '-'} - ${d.neighborhood || d.bairro || '-'}</td>
                                    <td>${formatTime(dispatchDate)}</td>
                                    <td>${formatTime(date)}</td>
                                    <td>${d.durationLabel}</td>
                                    <td>${status} (${d.timeOrigin})</td>
                                </tr>`;
                }).join('');
            }).join('')}
                    </tbody>
                </table>
            `;

            resultsContainer.innerHTML = html;
        };

        // --- RELATÓRIO: ANÁLISE DE FRETE POR CLIENTE (v3.16.23) ---

        function renderFreightByClientReport(container) {
            const now = new Date();
            const fromDefault = new Date(now); fromDefault.setDate(fromDefault.getDate() - 30);
            const pad = n => String(n).padStart(2, '0');
            const toISO = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;

            container.innerHTML = `
                <div class="welcome-banner" style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); border-radius: 12px; padding: 1.5rem; margin-bottom: 1.5rem; display: flex; align-items: center; gap: 1rem;">
                    <span class="material-icons-round" style="font-size: 2.5rem; color: rgba(255,255,255,0.9);">account_balance_wallet</span>
                    <div>
                        <h2 style="margin: 0; color: white; font-size: 1.3rem;">Análise de Frete por Cliente</h2>
                        <p style="margin: 0.25rem 0 0; color: rgba(255,255,255,0.8); font-size: 0.9rem;">Compare a taxa de região (ERP) com o custo efetivo pago (despacho + redespacho)</p>
                    </div>
                </div>

                <div class="card" style="margin-bottom: 1.5rem;">
                    <div class="card-header"><span>🔍 Filtros</span></div>
                    <div class="card-body">
                        <div style="display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-end;">
                            <div>
                                <label style="font-size: 0.8rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">Período de</label>
                                <input type="date" id="frcDateFrom" class="input-field" value="${toISO(fromDefault)}" style="width: 160px;">
                            </div>
                            <div>
                                <label style="font-size: 0.8rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">Até</label>
                                <input type="date" id="frcDateTo" class="input-field" value="${toISO(now)}" style="width: 160px;">
                            </div>
                            <div>
                                <label style="font-size: 0.8rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">Cliente (parcial)</label>
                                <input type="text" id="frcClient" class="input-field" placeholder="Todos" style="width: 200px;">
                            </div>
                            <div>
                                <label style="font-size: 0.8rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">Status</label>
                                <select id="frcStatus" class="input-field" style="width: 160px;">
                                    <option value="">Todos</option>
                                    <option value="Pago">Pago</option>
                                    <option value="Despachado">Despachado</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size: 0.8rem; color: var(--text-secondary); display: block; margin-bottom: 4px;">% Absorvida pela Distribuidora</label>
                                <input type="number" id="frcAbsorvido" class="input-field" value="3" step="0.1" min="0" max="100" style="width: 140px;">
                            </div>
                            <div>
                                <button class="btn btn-primary" onclick="window.applyFreightByClientFilter()" style="display: flex; align-items: center; gap: 0.5rem;">
                                    <span class="material-icons-round" style="font-size: 1rem;">bar_chart</span> Gerar Relatório
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="frcResults"></div>
            `;
        }

        window.applyFreightByClientFilter = async function () {
            const dateFrom      = document.getElementById('frcDateFrom')?.value || '';
            const dateTo        = document.getElementById('frcDateTo')?.value || '';
            const clientFilter  = (document.getElementById('frcClient')?.value || '').trim().toUpperCase();
            const statusFilter  = document.getElementById('frcStatus')?.value || '';
            const percAbsorvido = parseFloat(document.getElementById('frcAbsorvido')?.value) || 0;
            const resultsEl     = document.getElementById('frcResults');
            if (!resultsEl) return;

            resultsEl.innerHTML = '<div style="text-align:center; padding: 2rem; color: var(--text-secondary);">⏳ Carregando dados...</div>';

            try {
                const allDispatches = (await Utils.Cloud.getFullDispatchesHistory()) || [];
                const clients       = Utils.getStorage('clients') || [];

                // Monta mapa nome → cliente (para buscar taxaRegiao do ERP)
                const clientMap = {};
                clients.forEach(c => {
                    if (c.nome) clientMap[c.nome.toUpperCase()] = c;
                });

                // Filtra despachos
                const filtered = allDispatches.filter(d => {
                    const dDate = (d.date || d.registradoEm || '').slice(0, 10);
                    if (dateFrom && dDate < dateFrom) return false;
                    if (dateTo   && dDate > dateTo)   return false;
                    if (statusFilter && d.status !== statusFilter) return false;
                    if (clientFilter && !(d.client || '').toUpperCase().includes(clientFilter)) return false;
                    if (!d.nfValue || d.nfValue <= 0) return false;
                    return true;
                });

                // Agrupa por cliente
                const byClient = {};
                filtered.forEach(d => {
                    const key = (d.client || 'SEM CLIENTE').toUpperCase();
                    if (!byClient[key]) {
                        const cData = clientMap[key] || {};
                        byClient[key] = {
                            nome:        d.client || 'SEM CLIENTE',
                            cidade:      d.city || '',
                            nfs:         [],
                            totalNF:     0,
                            totalFrete:  0,
                            totalRedesp: 0,
                            taxaRegiao:  cData.taxaRegiao != null ? parseFloat(cData.taxaRegiao) : null
                        };
                    }
                    byClient[key].nfs.push(d);
                    byClient[key].totalNF     += d.nfValue     || 0;
                    byClient[key].totalFrete  += d.total       || 0;
                    byClient[key].totalRedesp += d.redespTotal || 0;
                });

                const clientRows = Object.values(byClient);

                if (clientRows.length === 0) {
                    resultsEl.innerHTML = '<div class="card" style="padding:2rem; text-align:center; color: var(--text-secondary);">Nenhum dado encontrado para os filtros selecionados.</div>';
                    return;
                }

                // Calcula métricas por cliente
                let grandTotalNF = 0, grandTotalFrete = 0, grandResultado = 0;
                clientRows.forEach(c => {
                    c._totalFreteTotal = c.totalFrete + c.totalRedesp;
                    c._percEfetivo     = c.totalNF > 0 ? (c._totalFreteTotal / c.totalNF * 100) : 0;
                    c._taxaRef         = (c.taxaRegiao || 0) + percAbsorvido;
                    c._diferenca       = c._percEfetivo - c._taxaRef;
                    c._resultadoR      = c.taxaRegiao != null
                        ? (c.totalNF * c._taxaRef / 100) - c._totalFreteTotal
                        : null;
                    grandTotalNF    += c.totalNF;
                    grandTotalFrete += c._totalFreteTotal;
                    if (c._resultadoR != null) grandResultado += c._resultadoR;
                });

                const grandPerc = grandTotalNF > 0 ? (grandTotalFrete / grandTotalNF * 100) : 0;
                const fmt  = v => Utils.formatCurrency ? Utils.formatCurrency(v) : `R$ ${Number(v).toFixed(2)}`;
                const fmtP = v => `${Number(v).toFixed(2)}%`;
                const fmtDate = s => (s || '').slice(0,10).split('-').reverse().join('/');

                // Ordena: maior déficit primeiro
                clientRows.sort((a, b) => b._diferenca - a._diferenca);

                // Salva para impressão individual
                window._frcClientData    = clientRows;
                window._frcPercAbsorvido = percAbsorvido;
                window._frcFmt           = fmt;
                window._frcFmtP          = fmtP;

                resultsEl.innerHTML = `
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">Clientes</div>
                            <div style="font-size: 2rem; font-weight: 700; color: var(--primary-color);">${clientRows.length}</div>
                        </div>
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">Total NFs</div>
                            <div style="font-size: 2rem; font-weight: 700; color: var(--text-primary);">${filtered.length}</div>
                        </div>
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">Valor Total NFs</div>
                            <div style="font-size: 1.15rem; font-weight: 700; color: var(--text-primary);">${fmt(grandTotalNF)}</div>
                        </div>
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">Frete Total Pago</div>
                            <div style="font-size: 1.15rem; font-weight: 700; color: #f59e0b;">${fmt(grandTotalFrete)}</div>
                        </div>
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">% Efetivo Médio</div>
                            <div style="font-size: 2rem; font-weight: 700; color: #f59e0b;">${fmtP(grandPerc)}</div>
                        </div>
                        <div class="card" style="padding: 1.25rem; text-align: center;">
                            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 0.4rem;">Resultado Global</div>
                            <div style="font-size: 1.15rem; font-weight: 700; color: ${grandResultado >= 0 ? '#10b981' : '#ef4444'};">${fmt(grandResultado)}</div>
                            <div style="font-size: 0.7rem; color: var(--text-secondary);">${grandResultado >= 0 ? '✅ Coberto' : '🔴 Déficit'}</div>
                        </div>
                    </div>

                    <div style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-bottom: 1rem;" class="no-print">
                        <button class="btn btn-secondary" onclick="window.exportReportToExcel('frcTable', 'Analise_Frete_Cliente')" style="display:flex; align-items:center; gap:0.4rem;">
                            <span class="material-icons-round" style="font-size:1rem;">download</span> Excel
                        </button>
                        <button class="btn btn-secondary" onclick="window.printReport(null, 'Análise de Frete por Cliente')" style="display:flex; align-items:center; gap:0.4rem;">
                            <span class="material-icons-round" style="font-size:1rem;">print</span> Imprimir
                        </button>
                    </div>

                    <div class="card">
                        <div class="card-header">
                            <span>📦 Análise por Cliente &nbsp;·&nbsp; % Absorvida: <strong>${percAbsorvido}%</strong></span>
                        </div>
                        <div class="card-body" style="padding: 0; overflow-x: auto;">
                            <table class="dispatch-table" id="frcTable">
                                <thead>
                                    <tr>
                                        <th>Cliente</th>
                                        <th>Cidade</th>
                                        <th style="text-align:center;">NFs</th>
                                        <th style="text-align:right;">Valor NFs</th>
                                        <th style="text-align:right;">Frete Desp.</th>
                                        <th style="text-align:right;">Redespacho</th>
                                        <th style="text-align:right;">Total Frete</th>
                                        <th style="text-align:center;">% Efetivo</th>
                                        <th style="text-align:center;">Taxa Região</th>
                                        <th style="text-align:center;">% Absorv.</th>
                                        <th style="text-align:center;">% Referência</th>
                                        <th style="text-align:center;">Diferença</th>
                                        <th style="text-align:right;">Resultado R$</th>
                                        <th class="no-print" style="text-align:center;">Ações</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${clientRows.map((c, idx) => {
                                        const difColor = c._diferenca > 0.5 ? '#ef4444' : c._diferenca > 0 ? '#f59e0b' : '#10b981';
                                        const difIcon  = c._diferenca > 0.5 ? '🔴' : c._diferenca > 0 ? '🟡' : '✅';
                                        const resColor = (c._resultadoR == null || c._resultadoR >= 0) ? '#10b981' : '#ef4444';
                                        const ni = '<span style="color:#6b7280;font-size:0.8rem;">N/I</span>';
                                        return `
                                        <tr>
                                            <td><strong>${c.nome}</strong></td>
                                            <td style="color:var(--text-secondary);">${c.cidade}</td>
                                            <td style="text-align:center;">${c.nfs.length}</td>
                                            <td style="text-align:right;">${fmt(c.totalNF)}</td>
                                            <td style="text-align:right;">${fmt(c.totalFrete)}</td>
                                            <td style="text-align:right;">${fmt(c.totalRedesp)}</td>
                                            <td style="text-align:right; font-weight:600;">${fmt(c._totalFreteTotal)}</td>
                                            <td style="text-align:center; font-weight:700; color:#f59e0b;">${fmtP(c._percEfetivo)}</td>
                                            <td style="text-align:center;">${c.taxaRegiao != null ? fmtP(c.taxaRegiao) : ni}</td>
                                            <td style="text-align:center;">${fmtP(percAbsorvido)}</td>
                                            <td style="text-align:center; font-weight:600;">${c.taxaRegiao != null ? fmtP(c._taxaRef) : ni}</td>
                                            <td style="text-align:center; font-weight:700; color:${difColor};">${c.taxaRegiao != null ? difIcon+' '+(c._diferenca > 0 ? '+' : '')+fmtP(c._diferenca) : ni}</td>
                                            <td style="text-align:right; font-weight:700; color:${resColor};">${c._resultadoR != null ? fmt(c._resultadoR) : ni}</td>
                                            <td class="no-print" style="text-align:center; white-space:nowrap;">
                                                <button class="btn btn-secondary" title="Ver últimos 3 despachos"
                                                    style="padding:0.2rem 0.5rem; font-size:0.75rem; margin-right:2px;"
                                                    onclick="window.toggleFrcDetail('frcD${idx}')">
                                                    <span class="material-icons-round" style="font-size:0.85rem;">expand_more</span>
                                                </button>
                                                <button class="btn btn-secondary" title="Imprimir extrato do cliente"
                                                    style="padding:0.2rem 0.5rem; font-size:0.75rem;"
                                                    onclick="window.printFrcClient(${idx})">
                                                    <span class="material-icons-round" style="font-size:0.85rem;">print</span>
                                                </button>
                                            </td>
                                        </tr>
                                        <tr id="frcD${idx}" style="display:none;">
                                            <td colspan="14" style="padding:0;">
                                                <div style="background:rgba(0,0,0,0.15); padding:1rem;">
                                                    <div style="font-size:0.82rem; font-weight:600; margin-bottom:0.6rem; color:var(--text-secondary);">📋 Últimos ${Math.min(3, c.nfs.length)} despacho(s) — ${c.nome}</div>
                                                    <table class="dispatch-table" style="font-size:0.8rem;">
                                                        <thead><tr>
                                                            <th>NF</th><th>Data</th>
                                                            <th style="text-align:right;">Valor NF</th>
                                                            <th>Transportadora</th>
                                                            <th style="text-align:right;">Frete</th>
                                                            <th>Redespacho</th>
                                                            <th style="text-align:right;">Frete Redesp.</th>
                                                            <th style="text-align:right;">Total</th>
                                                            <th style="text-align:center;">% Efetivo</th>
                                                            <th>Status</th>
                                                        </tr></thead>
                                                        <tbody>
                                                            ${[...c.nfs]
                                                                .sort((a,b)=>((b.date||'')>(a.date||'')?1:-1))
                                                                .slice(0,3)
                                                                .map(d=>{
                                                                    const tot = (d.total||0)+(d.redespTotal||0);
                                                                    const prc = d.nfValue>0?(tot/d.nfValue*100):0;
                                                                    const pc  = prc > c._taxaRef ? '#ef4444':'#10b981';
                                                                    return `<tr>
                                                                        <td><strong>${d.invoice||'-'}</strong></td>
                                                                        <td>${fmtDate(d.date)}</td>
                                                                        <td style="text-align:right;">${fmt(d.nfValue||0)}</td>
                                                                        <td>${d.carrier||'-'}</td>
                                                                        <td style="text-align:right;">${fmt(d.total||0)}</td>
                                                                        <td>${d.redespCarrier||d.redespacho||'-'}</td>
                                                                        <td style="text-align:right;">${fmt(d.redespTotal||0)}</td>
                                                                        <td style="text-align:right; font-weight:600;">${fmt(tot)}</td>
                                                                        <td style="text-align:center; font-weight:700; color:${pc};">${fmtP(prc)}</td>
                                                                        <td><span style="font-size:0.72rem;">${d.status||'-'}</span></td>
                                                                    </tr>`;
                                                                }).join('')}
                                                        </tbody>
                                                    </table>
                                                    ${c.nfs.length > 3 ? `<div style="text-align:center; margin-top:0.5rem; font-size:0.78rem; color:var(--text-secondary);">... e mais ${c.nfs.length-3} despacho(s) no período</div>` : ''}
                                                </div>
                                            </td>
                                        </tr>`;
                                    }).join('')}
                                </tbody>
                                <tfoot>
                                    <tr style="font-weight:700; border-top:2px solid var(--border-color);">
                                        <td colspan="3"><strong>TOTAL (${clientRows.length} clientes · ${filtered.length} NFs)</strong></td>
                                        <td style="text-align:right;"><strong>${fmt(grandTotalNF)}</strong></td>
                                        <td style="text-align:right;"><strong>${fmt(clientRows.reduce((s,c)=>s+c.totalFrete,0))}</strong></td>
                                        <td style="text-align:right;"><strong>${fmt(clientRows.reduce((s,c)=>s+c.totalRedesp,0))}</strong></td>
                                        <td style="text-align:right;"><strong>${fmt(grandTotalFrete)}</strong></td>
                                        <td style="text-align:center; color:#f59e0b;"><strong>${fmtP(grandPerc)}</strong></td>
                                        <td colspan="4"></td>
                                        <td style="text-align:right; color:${grandResultado>=0?'#10b981':'#ef4444'};"><strong>${fmt(grandResultado)}</strong></td>
                                        <td class="no-print"></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                `;

            } catch (e) {
                resultsEl.innerHTML = `<div class="card" style="padding:2rem; text-align:center; color:#ef4444;">❌ Erro ao carregar dados: ${e.message}</div>`;
                console.error('[FRC Report]', e);
            }
        };

        window.toggleFrcDetail = function(id) {
            const el = document.getElementById(id);
            if (!el) return;
            el.style.display = el.style.display === 'none' ? 'table-row' : 'none';
        };

        window.printFrcClient = function(idx) {
            const c   = window._frcClientData?.[idx];
            if (!c) return;
            const fmt  = window._frcFmt  || (v => `R$ ${Number(v).toFixed(2)}`);
            const fmtP = window._frcFmtP || (v => `${Number(v).toFixed(2)}%`);
            const perc = window._frcPercAbsorvido || 0;
            const fmtD = s => (s||'').slice(0,10).split('-').reverse().join('/');
            const rows = [...c.nfs].sort((a,b)=>((b.date||'')>(a.date||'')?1:-1));
            const win  = window.open('', '_blank', 'width=1000,height=750');
            if (!win) return;
            win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
                <title>Extrato de Frete — ${c.nome}</title>
                <style>
                    body{font-family:Arial,sans-serif;font-size:12px;color:#000;margin:20px;}
                    h1{font-size:16px;margin-bottom:4px;} h2{font-size:13px;color:#555;margin-bottom:16px;}
                    table{width:100%;border-collapse:collapse;margin-top:12px;}
                    th{background:#1e3a5f;color:#fff;padding:6px 8px;font-size:11px;text-align:left;}
                    td{padding:5px 8px;border-bottom:1px solid #e5e7eb;font-size:11px;}
                    tr:nth-child(even) td{background:#f9fafb;}
                    .tfoot td{background:#f0fdf4;font-weight:bold;}
                    .summary{background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;margin:12px 0;}
                    .sg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;}
                    .si{text-align:center;} .sl{font-size:10px;color:#6b7280;text-transform:uppercase;}
                    .sv{font-size:14px;font-weight:bold;}
                    .header{display:flex;justify-content:space-between;margin-bottom:16px;}
                    @media print{button{display:none;}}
                </style></head><body>
                <div class="header">
                    <div><h1>🧭 Despacho Logístico — Demonstrativo de Frete</h1><h2>Cliente: ${c.nome} · Cidade: ${c.cidade}</h2></div>
                    <div style="text-align:right;color:#6b7280;font-size:11px;">
                        Gerado em: ${new Date().toLocaleDateString('pt-BR')}<br>
                        Período: ${rows.length>0?fmtD(rows[rows.length-1].date)+' a '+fmtD(rows[0].date):'-'}
                    </div>
                </div>
                <div class="summary"><strong>Resumo Consolidado</strong>
                    <div class="sg">
                        <div class="si"><div class="sl">Total NFs</div><div class="sv">${c.nfs.length}</div></div>
                        <div class="si"><div class="sl">Valor Total NFs</div><div class="sv">${fmt(c.totalNF)}</div></div>
                        <div class="si"><div class="sl">Frete Total Pago</div><div class="sv">${fmt(c._totalFreteTotal)}</div></div>
                        <div class="si"><div class="sl">% Efetivo</div><div class="sv">${fmtP(c._percEfetivo)}</div></div>
                        <div class="si"><div class="sl">Taxa Região (ERP)</div><div class="sv">${c.taxaRegiao!=null?fmtP(c.taxaRegiao):'N/I'}</div></div>
                        <div class="si"><div class="sl">% Referência (Taxa+Absorv.)</div>
                            <div class="sv" style="color:${c._diferenca>0?'#dc2626':'#059669'}">
                                ${c.taxaRegiao!=null?fmtP(c._taxaRef):'N/I'} &nbsp; ${c._diferenca>0?'🔴 Déficit':'✅ Coberto'}
                            </div>
                        </div>
                    </div>
                </div>
                <table>
                    <thead><tr><th>NF</th><th>Data</th><th>Valor NF</th><th>Transportadora</th><th>Frete</th><th>Redespacho</th><th>Fr. Redesp.</th><th>Total Frete</th><th>% Efetivo</th><th>Status</th></tr></thead>
                    <tbody>
                        ${rows.map(d=>{
                            const tot=(d.total||0)+(d.redespTotal||0);
                            const prc=d.nfValue>0?(tot/d.nfValue*100).toFixed(2):'0.00';
                            return `<tr>
                                <td>${d.invoice||'-'}</td><td>${fmtD(d.date)}</td>
                                <td>${fmt(d.nfValue||0)}</td><td>${d.carrier||'-'}</td>
                                <td>${fmt(d.total||0)}</td><td>${d.redespCarrier||d.redespacho||'-'}</td>
                                <td>${fmt(d.redespTotal||0)}</td>
                                <td><strong>${fmt(tot)}</strong></td>
                                <td><strong>${prc}%</strong></td>
                                <td>${d.status||'-'}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                    <tfoot><tr class="tfoot">
                        <td colspan="2"><strong>TOTAL (${c.nfs.length} NFs)</strong></td>
                        <td><strong>${fmt(c.totalNF)}</strong></td><td></td>
                        <td><strong>${fmt(c.totalFrete)}</strong></td><td></td>
                        <td><strong>${fmt(c.totalRedesp)}</strong></td>
                        <td><strong>${fmt(c._totalFreteTotal)}</strong></td>
                        <td><strong>${fmtP(c._percEfetivo)}</strong></td><td></td>
                    </tr></tfoot>
                </table>
                <div style="margin-top:20px;text-align:center;">
                    <button onclick="window.print()" style="padding:8px 20px;background:#1e3a5f;color:#fff;border:none;border-radius:4px;cursor:pointer;">🖨️ Imprimir / Salvar PDF</button>
                </div>
                <div style="margin-top:24px;font-size:10px;color:#9ca3af;text-align:center;border-top:1px solid #e5e7eb;padding-top:8px;">
                    Despacho Logístico — Gestão Logística Inteligente &bull; ${new Date().toLocaleString('pt-BR')}
                </div>
            </body></html>`);
            win.document.close();
            setTimeout(() => win.print(), 500);
        };

        // --- FINAL INITIALIZATION ---

        populateCarrierSelect();
        if (typeof window.checkAuth === 'function') {
            window.checkAuth();
        }
        // Apply role-based restrictions after auth check
        if (typeof window.applyRoleRestrictions === 'function') {
            window.applyRoleRestrictions();
        }
        // --- WHATSAPP FIX (v1.6.4) ---
        window._showWaPanel = (queue) => {
            const existing = document.getElementById('_waPanelOverlay');
            if (existing) existing.remove();

            if (!queue || queue.length === 0) return;

            const overlay = document.createElement('div');
            overlay.id = '_waPanelOverlay';
            overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.65);z-index:99999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);padding:20px;';

            const panel = document.createElement('div');
            panel.style.cssText = 'background:var(--bg-card,#1e2533);border-radius:16px;padding:28px;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.1);';

            let current = 0;

            const render = () => {
                const total = queue.length;
                const done  = current >= total;
                const item  = done ? null : queue[current];

                const progressPct = Math.round((current / total) * 100);

                panel.innerHTML = done
                    ? `
                        <div style="text-align:center;padding:12px 0;">
                            <div style="font-size:3rem;margin-bottom:12px;">✅</div>
                            <div style="font-weight:700;font-size:1.1rem;margin-bottom:6px;">Todos enviados!</div>
                            <div style="font-size:0.85rem;color:#94a3b8;margin-bottom:20px;">${total} WhatsApp${total !== 1 ? 's' : ''} enviado${total !== 1 ? 's' : ''}</div>
                            <button onclick="document.getElementById('_waPanelOverlay').remove()"
                                style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;border:none;border-radius:10px;padding:12px 28px;font-size:0.9rem;font-weight:700;cursor:pointer;">
                                Fechar
                            </button>
                        </div>`
                    : `
                        <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px;">
                            <span style="font-size:1.8rem;">💬</span>
                            <div style="flex:1;">
                                <div style="font-weight:700;font-size:1rem;">Envio WhatsApp</div>
                                <div style="font-size:0.8rem;color:#94a3b8;">${current + 1} de ${total}</div>
                            </div>
                            <button onclick="document.getElementById('_waPanelOverlay').remove()"
                                style="background:none;border:none;cursor:pointer;color:#94a3b8;font-size:1.2rem;padding:4px;">✕</button>
                        </div>

                        <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px;margin-bottom:20px;">
                            <div style="font-size:0.75rem;color:#94a3b8;margin-bottom:4px;text-transform:uppercase;letter-spacing:.05em;">Contato</div>
                            <div style="font-weight:600;font-size:1rem;">${item.label}</div>
                        </div>

                        <div style="margin-bottom:20px;">
                            <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#94a3b8;margin-bottom:6px;">
                                <span>Progresso</span><span>${current}/${total} enviados</span>
                            </div>
                            <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;">
                                <div style="height:100%;width:${progressPct}%;background:linear-gradient(90deg,#25D366,#128C7E);border-radius:3px;transition:width .3s;"></div>
                            </div>
                        </div>

                        <button id="_waOpenBtn"
                            style="width:100%;background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;border:none;border-radius:12px;padding:14px;font-size:0.95rem;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:10px;">
                            📲 Abrir WhatsApp${current + 1 < total ? ' e Avançar →' : ' e Finalizar ✓'}
                        </button>
                        ${current + 1 < total
                            ? `<button id="_waSkipBtn"
                                style="width:100%;background:transparent;color:#94a3b8;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:10px;font-size:0.82rem;cursor:pointer;">
                                Pular este contato →
                               </button>`
                            : ''}
                        <div style="margin-top:10px;font-size:0.72rem;color:#64748b;text-align:center;">
                            💡 Clique em "Abrir WhatsApp" para abrir a aba e avançar para o próximo
                        </div>`;

                // Botão principal: abre o WA e avança
                const openBtn = panel.querySelector('#_waOpenBtn');
                if (openBtn) {
                    openBtn.addEventListener('click', () => {
                        window.open(item.url, '_blank');  // gesto direto → nunca bloqueado
                        current++;
                        render();
                    });
                }

                // Botão pular
                const skipBtn = panel.querySelector('#_waSkipBtn');
                if (skipBtn) {
                    skipBtn.addEventListener('click', () => {
                        current++;
                        render();
                    });
                }
            };

            render();
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        };


        window.sendWhatsApp = (id, silent = false) => {
            const numId = Number(id);
            const localHistory = Utils.getStorage('dispatches') || [];
            const allHistory = window._dispatchesFullCache || localHistory;
            const d = allHistory.find(item => Number(item.id) === numId);
            if (!d) {
                if (!silent) alert('Despacho não encontrado. Abra a aba "Montagem de Carga" primeiro.');
                return;
            }

            let phone = '';
            const cList = Utils.getStorage('clients');
            const norm = (s) => s ? s.toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() : '';

            const clientObj = cList.find(c => norm(c.nome) === norm(d.client));

            if (clientObj && clientObj.telefone) {
                phone = clientObj.telefone.replace(/\D/g, '');
            }

            const ignoredNames = ['DIVERSOS', 'CONSUMIDOR FINAL'];
            if (ignoredNames.includes(norm(d.client))) {
                if(!silent) alert('Cliente genérico selecionado. Não é possível enviar WhatsApp Automático.');
                return;
            }

            if (!phone || phone.length < 10) {
                if (!silent) {
                    alert('Telefone do cliente não encontrado para envio do WhatsApp.\nVerifique o cadastro do cliente.');
                } else {
                    console.warn(`[WA Auto] Telefone inválido/inexistente para o cliente ${d.client} da NF ${d.invoice}`);
                }
                return;
            }

            const rawLead = (d.leadTime || '').replace(/\D/g, '');
            let fullName = d.client || 'Cliente';
            if (typeof clientObj !== 'undefined' && clientObj && clientObj.nome) fullName = clientObj.nome;

            // v3.18.2 FIX: preserva texto original. Redespacho acrescenta apenas uma linha extra.
            const redespC = d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : null);
            const redespLine = redespC ? `\n📦 Entrega final via redespacho: ${redespC}` : '';
            const msg = `Olá ${fullName}!\nInformamos que seu pedido NF: ${d.invoice} foi despachado via ${d.carrier}.${redespLine}\nPrevisão de Entrega: D+${rawLead} dias.\nLT Distribuidora agradece!\nQualquer dúvida, estamos à disposição!`;
            const url = `https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`;
            window.open(url, '_blank');

            // v3.18.7 FIX: Persiste o estado de envio para sobreviver ao reload da página.
            // Salva waClienteSent:true no registro do despacho em localStorage e Firestore.
            try {
                const history = Utils.getStorage('dispatches') || [];
                const idx = history.findIndex(i => Number(i.id) === numId);
                if (idx !== -1) {
                    history[idx].waClienteSent = true;
                    Utils.saveRaw('dispatches', JSON.stringify(history));
                }
                // Atualiza cache em memória
                if (window._dispatchesFullCache) {
                    const ci = window._dispatchesFullCache.findIndex(i => Number(i.id) === numId);
                    if (ci !== -1) window._dispatchesFullCache[ci].waClienteSent = true;
                }
                // Sync Firestore (best-effort, não bloqueia)
                if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                    window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('dispatches_db').doc(String(numId))
                        .update({ waClienteSent: true })
                        .catch(e => console.warn('[sendWhatsApp] Firestore update erro:', e));
                }
            } catch(e) { console.warn('[sendWhatsApp] Erro ao salvar estado sent:', e); }
        };

        if (window.renderDashboard) window.renderDashboard();


        const vEl = document.getElementById('systemVersion');
        if (vEl) {
            // FORCE NO CACHE - Tenta caminho absoluto do módulo primeiro, depois raiz
            const loadVersion = async () => {
                try {
                    let r = await fetch('/platform/modules/dispatch/version.json?t=' + Date.now());
                    if (!r.ok) r = await fetch('/version.json?t=' + Date.now());
                    if (!r.ok) r = await fetch('version.json?t=' + Date.now());
                    const data = await r.json();
                    console.log('✅ SYSTEM VERSION:', data.version);
                    const rawDate = data.date || data.lastUpdate || '';
                    let dateFormatted = rawDate;
                    if (rawDate && rawDate.includes('-')) {
                        const dateParts = rawDate.split('-');
                        dateFormatted = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`;
                    }
                    vEl.innerText = `v${data.version}${dateFormatted ? ' • ' + dateFormatted : ''}`;
                } catch (e) {
                    console.error('Erro ao carregar versão:', e);
                    vEl.innerText = 'v3.22.29 • 29/08/2026';
                }
            };
            loadVersion();
        }






































        // --- GESTÃO DE USUÁRIOS (Lógica) ---
        // --- GESTÃO DE USUÁRIOS (Lógica) ---
        window.saveUserAction = async () => {
            const name = document.getElementById('regUserName').value.trim();
            const login = document.getElementById('regUserLogin').value.trim();
            const pass = document.getElementById('regUserPass').value.trim();
            const role = document.getElementById('regUserRole').value;

            if (!name || !login || !pass) {
                alert('Preencha todos os campos obrigatórios.');
                return;
            }

            let users = Utils.getStorage('app_users');
            if (!Array.isArray(users)) users = [];

            // Edit by login instead of index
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
                window.__editingUserIdx = -1; // Reset legacy flag
            } else {
                // Modo Novo Cadastro
                // Verificar duplicidade de login
                if (users.some(u => u.login === login)) {
                    alert('Este login já está em uso por outro usuário.');
                    return;
                }
                users.push({ name, login, pass, role });

                // v3.11.67: Sincroniza para o sistema novo (Firestore tenants/users)
                if (window.db && Utils.Cloud && Utils.Cloud.tenantId) {
                    try {
                        const _hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass));
                        const _hHex = Array.from(new Uint8Array(_hBuf)).map(b => b.toString(16).padStart(2,'0')).join('');
                        const _tid  = Utils.Cloud.tenantId;
                        await window.db.collection('tenants').doc(_tid).collection('users').doc(login).set({
                            nome: name, login, senhaHash: _hHex, role,
                            ativo: true, criadoEm: new Date().toISOString(), modulos: []
                        });
                        await window.db.collection('users_index').doc(login).set({ tenantId: _tid });
                        console.log(`✅ [saveUser] Sincronizado para sistema novo: ${login}`);
                    } catch (_e) {
                        console.warn('[saveUser] Falha ao sincronizar para sistema novo:', _e.message);
                    }
                }
            }

            Utils.saveRaw('app_users', JSON.stringify(users));
            window.clearUserForm();

            // v3.14.54: Audit Log
            if (Utils.writeLog) {
                const _uDesc = isEditing
                    ? `${name} (${login}) — editado (perfil: ${role})`
                    : `${name} (${login}) — novo usuário (perfil: ${role})`;
                Utils.writeLog(
                    isEditing ? 'USER_MANAGE_EDIT' : 'USER_MANAGE_CREATE',
                    'Usuário', _uDesc,
                    isEditing ? { login: editLogin } : null,
                    { name, login, role }
                );
            }

            // Atualiza UI
            if (window.renderUserList) window.renderUserList();

            showToast(isEditing ? '✅ Usuário atualizado!' : '✅ Usuário cadastrado!');
        };

        window.clearUserForm = () => {
            document.getElementById('formNewUser').reset();
            window.__editingUserIdx = -1;
            window.__editingUserLogin = null;
            const btn = document.getElementById('btnSaveUser');
            if (btn) {
                btn.innerHTML = '<span class="material-icons-round">save</span> Salvar Usuário';
                btn.classList.remove('btn-warning');
            }
        };

        // ========== GERENCIAMENTO DE CLIENTES ==========

        // Renderizar lista de clientes
        window.renderClientsList = (filterParam = '') => {
            const tbody = document.getElementById('clientListBody');
            const countSpan = document.getElementById('clientCount');
            const searchInput = document.getElementById('searchClientInput');
            const noCoverageCheck = document.getElementById('filterNoCoverage');

            if (!tbody) return;

            // v3.25.12 FIX: Só atualiza a lista se o storage/memória trouxer registros (evita sobrescrever com [] truthy)
            const latestClientsStore = Utils.getStorage('clients');
            if (Array.isArray(latestClientsStore) && latestClientsStore.length > 0) {
                clients = latestClientsStore;
            }
            // Se ainda estiver vazio mas há conexão com Firestore, recarrega automaticamente da nuvem (sem precisar dar F5)
            if ((!Array.isArray(clients) || clients.length === 0) && Utils.Cloud && typeof Utils.Cloud.reloadClientsFromCloud === 'function' && !window._reloadingClientsFromCloud) {
                window._reloadingClientsFromCloud = true;
                tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-secondary);">🔄 Carregando cadastro de clientes...</td></tr>';
                Utils.Cloud.reloadClientsFromCloud().finally(() => { window._reloadingClientsFromCloud = false; });
                return;
            }

            // Se filterParam for um evento (onchange do checkbox), ignora e pega do input
            let term = (typeof filterParam === 'string' ? filterParam : (searchInput?.value || '')).toLowerCase();
            const onlyNoCoverage = noCoverageCheck ? noCoverageCheck.checked : false;

            let filteredClients = clients.filter(c => {
                // Filtro de Texto
                const matchesText = !term || (
                    (c.nome || '').toLowerCase().includes(term) ||
                    (c.codigo || '').toLowerCase().includes(term) ||
                    (c.cidade || '').toLowerCase().includes(term)
                );

                if (!matchesText) return false;

                // Filtro de Cobertura
                if (onlyNoCoverage) {
                    const hasCoverage = typeof checkLogisticsCoverage === 'function' ? checkLogisticsCoverage(c.cidade, c.bairro) : true;
                    if (hasCoverage) return false; // Se tem cobertura, esconde
                }

                return true;
            });

            if (countSpan) {
                countSpan.textContent = `(${filteredClients.length} de ${clients.length})`;
            }

            if (filteredClients.length === 0) {
                tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-secondary);">
                    ${term || onlyNoCoverage ? 'Nenhum cliente encontrado para essa busca.' : 'Nenhum cliente cadastrado.'}
                </td>
            </tr>
        `;
                return;
            }

            tbody.innerHTML = filteredClients.slice(0, 100).map((c, idx) => {
                // Verifica cobertura 
                const hasCoverage = typeof checkLogisticsCoverage === 'function' ? checkLogisticsCoverage(c.cidade, c.bairro) : true;

                // Botão de Alerta na coluna de Ações
                const alertBtn = !hasCoverage ? `
            <button onclick="window.goToTableRegistration('${(c.cidade || '').replace(/'/g, "\\'")}')" 
                class="btn" 
                style="padding: 0.25rem 0.5rem; font-size: 0.75rem; margin-right: 4px; background: rgba(239, 68, 68, 0.1); color: var(--accent-danger); border: 1px solid var(--accent-danger);" 
                title="SEM COBERTURA: Clique para cadastrar rota para ${c.cidade}">
                ⚠️ Rota
            </button>
        ` : '';

                return `
        <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 0.6rem;">${c.codigo || '-'}</td>
            <td style="padding: 0.6rem; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${c.nome}">${c.nome || '-'}</td>
            <td style="padding: 0.6rem;">${c.cidade || '-'}</td>
            <td style="padding: 0.6rem; text-align: center;">
                ${c.taxaRegiao != null
                    ? `<span style="font-weight:600; color:#10b981;">${Number(c.taxaRegiao).toFixed(2)}%</span>`
                    : `<span style="color:#6b7280; font-size:0.8rem;">N/I</span>`}
            </td>
            <td style="padding: 0.6rem; text-align: center;">
                <div style="display: flex; justify-content: center; align-items: center;">
                    ${alertBtn}
                    <button onclick="window.editClient(${clients.indexOf(c)})" class="btn btn-secondary" 
                        style="padding: 0.25rem 0.5rem; font-size: 0.75rem; margin-right: 4px;" title="Editar">✏️</button>
                    <button onclick="window.deleteClient(${clients.indexOf(c)})" class="btn btn-danger" 
                        style="padding: 0.25rem 0.5rem; font-size: 0.75rem;" title="Excluir">🗑️</button>
                </div>
            </td>
        </tr>
    `}).join('');

            if (filteredClients.length > 100) {
                tbody.innerHTML += `
            <tr>
                <td colspan="4" style="text-align: center; padding: 0.5rem; color: var(--text-secondary); font-size: 0.8rem;">
                    ... e mais ${filteredClients.length - 100} clientes. Use a busca para filtrar.
                </td>
            </tr>
        `;
            }
        };

        window.goToTableRegistration = (city) => {
            if (!city) return;

            // Navegar para aba de regras
            window.showSection('rules');

            // Preencher campo cidade e focar
            setTimeout(() => {
                const cityInput = document.getElementById('ruleCity');
                if (cityInput) {
                    cityInput.value = city;
                    cityInput.focus();
                    window.showToast(`📍 Preenchendo cadastro para: ${city}`);

                    // Opcional: Filtrar a lista de tabelas para mostrar se já existe algo parcial
                    if (window.updateRuleFilter) {
                        const searchInput = document.querySelector('#tableRules .filter-input');
                        if (searchInput) searchInput.value = city;
                        window.updateRuleFilter('cidade', city);
                    }
                }
            }, 300); // Delay para garantir transição da aba
        };

        // Editar cliente
        window.editClient = (idx) => {
            const latestClients = Utils.getStorage('clients');
            if (Array.isArray(latestClients) && latestClients.length >= clients.length) clients = latestClients;
            const client = clients[idx];
            if (!client) return;

            document.getElementById('newClientCNPJ').value = client.cnpj || '';
            document.getElementById('newClientName').value = client.nome || '';
            document.getElementById('newClientCode').value = client.codigo || '';
            document.getElementById('newClientCity').value = client.cidade || '';
            document.getElementById('newClientNeighborhood').value = client.bairro || '';
            document.getElementById('newClientAddress').value = client.endereco || '';
            document.getElementById('newClientPhone').value = client.telefone || '';
            document.getElementById('newClientTaxaRegiao').value = client.taxaRegiao != null ? client.taxaRegiao : '';
            document.getElementById('editingClientMode').value = 'true';
            document.getElementById('editingClientId').value = idx;

            const btnSubmit = document.getElementById('btnSubmitClient');
            btnSubmit.innerHTML = 'ATUALIZAR';
            document.getElementById('btnCancelEditClient').style.display = 'block';

            document.getElementById('formNewClient').scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast('✏️ Editando cliente');
        };

        // Excluir cliente
        window.deleteClient = (idx) => {
            const latestClients = Utils.getStorage('clients');
            if (Array.isArray(latestClients) && latestClients.length >= clients.length) clients = latestClients;
            const client = clients[idx];
            if (!client) return;

            // v3.16.20: Integridade referencial — bloqueia se há despachos para este cliente
            if (window._hasDispatchUsing(d => d.client === client.nome)) {
                showToast(`❌ Não é possível excluir "${client.nome}": já existem despachos registrados para este cliente. O histórico deve ser preservado.`, 'error');
                return;
            }

            if (confirm(`Tem certeza que deseja excluir o cliente "${client.nome}"?`)) {
                const _deletedClient = { ...client };
                clients.splice(idx, 1);

                // 1. Salvar local + sincronizar com Firestore (setStorage já aciona Utils.Cloud.save)
                Utils.setStorage('clients', clients);

                // 2. v3.14.53: Audit Log
                if (Utils.writeLog) {
                    Utils.writeLog(
                        'CLIENT_DELETE',
                        'Cadastro Cliente',
                        `${_deletedClient.nome} — cidade: ${_deletedClient.cidade || ''}`,
                        _deletedClient, null
                    );
                }

                window.renderClientsList();
                showToast('🗑️ Cliente excluído');
            }
        };

        // Resetar formulário de cliente
        window.resetClientForm = () => {
            document.getElementById('formNewClient').reset();
            document.getElementById('editingClientMode').value = 'false';
            document.getElementById('editingClientId').value = '';
            const btnSubmit = document.getElementById('btnSubmitClient');
            btnSubmit.innerHTML = '<span class="material-icons-round" style="font-size: 1.2rem;">add_business</span> CADASTRAR';
            document.getElementById('btnCancelEditClient').style.display = 'none';
        };

        // ── Exportar Cadastro de Clientes para Excel (.xlsx) — v3.25.13 ──
        window.exportClientsToExcel = () => {
            try {
                const latestStore = Utils.getStorage('clients');
                const baseClients = (Array.isArray(latestStore) && latestStore.length > 0)
                    ? latestStore
                    : (Array.isArray(clients) ? clients : []);

                if (baseClients.length === 0) {
                    if (typeof showToast === 'function') showToast('⚠️ Nenhum cliente cadastrado para exportar.', 'warning');
                    else alert('Nenhum cliente cadastrado para exportar.');
                    return;
                }

                // Respeita filtros ativos na tela (busca + checkbox Sem Cobertura)
                const searchInput = document.getElementById('searchClientInput');
                const noCoverageCheck = document.getElementById('filterNoCoverage');
                const term = (searchInput?.value || '').trim().toLowerCase();
                const onlyNoCoverage = !!(noCoverageCheck && noCoverageCheck.checked);

                const listToExport = baseClients.filter(c => {
                    const matchesText = !term || (
                        (c.nome || '').toLowerCase().includes(term) ||
                        (c.codigo || '').toLowerCase().includes(term) ||
                        (c.cidade || '').toLowerCase().includes(term)
                    );
                    if (!matchesText) return false;
                    if (onlyNoCoverage) {
                        const hasCov = typeof checkLogisticsCoverage === 'function'
                            ? checkLogisticsCoverage(c.cidade, c.bairro)
                            : true;
                        if (hasCov) return false;
                    }
                    return true;
                });

                if (listToExport.length === 0) {
                    if (typeof showToast === 'function') showToast('⚠️ Nenhum cliente encontrado com os filtros atuais.', 'warning');
                    return;
                }

                // Ordena por nome para facilitar leitura na planilha
                const sorted = [...listToExport].sort((a, b) =>
                    String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')
                );

                const rows = sorted.map(c => {
                    const hasCov = typeof checkLogisticsCoverage === 'function'
                        ? checkLogisticsCoverage(c.cidade, c.bairro)
                        : true;
                    const taxaVal = (c.taxaRegiao !== null && c.taxaRegiao !== undefined && c.taxaRegiao !== '' && !isNaN(Number(c.taxaRegiao)))
                        ? Number(Number(c.taxaRegiao).toFixed(2))
                        : '';
                    return {
                        'Código': c.codigo || '',
                        'Nome / Razão Social': c.nome || '',
                        'CNPJ / CPF': c.cnpj || '',
                        'Cidade / UF': c.cidade || '',
                        'Bairro': c.bairro || '',
                        'Endereço': c.endereco || '',
                        'Telefone': c.telefone || '',
                        'Taxa Região (%)': taxaVal,
                        'Cobertura Logística': hasCov ? 'COM COBERTURA' : 'SEM COBERTURA'
                    };
                });

                const today = new Date();
                const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                const suffix = onlyNoCoverage ? '_sem_cobertura' : (term ? '_filtrado' : '');
                const baseFilename = `cadastro_clientes${suffix}_${dateStr}`;

                if (typeof XLSX !== 'undefined' && XLSX.utils && XLSX.writeFile) {
                    const ws = XLSX.utils.json_to_sheet(rows);
                    ws['!cols'] = [
                        { wch: 12 }, // Código
                        { wch: 42 }, // Nome / Razão Social
                        { wch: 20 }, // CNPJ / CPF
                        { wch: 26 }, // Cidade / UF
                        { wch: 22 }, // Bairro
                        { wch: 36 }, // Endereço
                        { wch: 18 }, // Telefone
                        { wch: 16 }, // Taxa Região (%)
                        { wch: 18 }  // Cobertura Logística
                    ];
                    ws['!autofilter'] = { ref: `A1:I${rows.length + 1}` };
                    const wb = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
                    XLSX.writeFile(wb, `${baseFilename}.xlsx`);
                } else {
                    // Fallback CSV UTF-8 com BOM caso a lib XLSX esteja indisponível
                    const headers = Object.keys(rows[0]);
                    const csvLines = [
                        headers.join(';'),
                        ...rows.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(';'))
                    ];
                    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${baseFilename}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                }

                const filterNote = (onlyNoCoverage || term) ? ` (filtro ativo)` : '';
                if (typeof showToast === 'function') {
                    showToast(`📊 ${rows.length} clientes exportados para Excel${filterNote}!`, 'success');
                }
            } catch (err) {
                console.error('[exportClientsToExcel] Erro:', err);
                if (typeof showToast === 'function') {
                    showToast('❌ Erro ao exportar clientes para Excel.', 'error');
                } else {
                    alert('Erro ao exportar clientes para Excel: ' + (err.message || err));
                }
            }
        };

        // ── Importar Clientes do ERP (Maxdata) ────────────────────────────
        window.importClientsFromERP = async () => {
            const btn = document.getElementById('btnSyncClientsFromERP');
            if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem; animation:spin 1s linear infinite;">sync</span> Sincronizando...'; }

            try {
                const tenantId = (typeof Utils !== 'undefined' && Utils.Cloud?.tenantId) || _parreiraSessao?.tenant || '';
                if (!tenantId || typeof ErpRegistry === 'undefined') throw new Error('ERP não configurado.');

                const erp = await Promise.race([
                    ErpRegistry.getAdapter(tenantId),
                    new Promise((_, r) => setTimeout(() => r(new Error('Timeout ao conectar ao ERP (8s)')), 8000))
                ]);
                if (!erp) throw new Error('Integração ERP não configurada. Acesse Integração ERP e salve as configurações.');

                showToast('🔄 Sincronizando clientes do ERP...', 'info');

                // v3.22.19 FIX: Substituição em vez de merge.
                // Antes do sync, salva taxaMap das taxas customizadas pelo usuário
                // e LIMPA o storage para garantir que só entrem clientes do Maxdata.
                const existing = Utils.getStorage('clients') || [];
                const taxaMap = {};
                existing.forEach(c => { if (c.codigo && c.taxaRegiao) taxaMap[c.codigo] = c.taxaRegiao; });

                // Limpa clientes antes do sync para evitar merge com dados antigos
                try { Utils.saveRaw('clients', '[]'); } catch (_) {}
                try { sessionStorage.removeItem('_erp_clients_maxdata'); } catch (_) {}

                // syncClients() busca todos os clientes paginados e salva no storage do tenant
                const result = await Promise.race([
                    erp.syncClients(),
                    new Promise((_, r) => setTimeout(() => r(new Error('Timeout na sincronização (90s)')), 90000))
                ]);

                // Após sync: lê clientes Maxdata, reaplica taxa de região onde havia customização
                const synced = Utils.getStorage('clients') || [];
                // Garantia extra: filtra apenas clientes vindos do Maxdata
                const maxdataOnly = synced.filter(c => c._source === 'maxdata' || c.codigo);
                const final = maxdataOnly.map(c => ({
                    ...c,
                    taxaRegiao: taxaMap[c.codigo] ?? c.taxaRegiao ?? ''
                }));

                // Salva resultado final
                Utils.saveRaw('clients', JSON.stringify(final));

                // Atualiza variável local e re-renderiza a lista
                clients = final;
                window.renderClientsList();

                const added   = result?.added   ?? maxdataOnly.length;
                const total   = final.length;
                showToast(`✅ ERP sincronizado — ${total} clientes Maxdata importados`);

                if (Utils.writeLog) Utils.writeLog('ERP_SYNC_CLIENTS', 'Integração ERP', `Sync Maxdata: ${total} clientes`, { added, total }, null);

            } catch (e) {
                console.error('[importClientsFromERP]', e);
                showToast(`❌ Falha ao sincronizar: ${e.message}`, 'error');
            } finally {
                if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;">sync</span> Sincronizar ERP'; }
            }
        };

        // ── FILA DE NFs DO ERP & BLOQUEIO INTELIGENTE (ErpNFQueue unificado no topo do script) ───────────

        // Event listener do botão de desbloqueio com Senha ADM
        const btnUnlockErp = document.getElementById('btnUnlockErpFields');
        if (btnUnlockErp) {
            btnUnlockErp.addEventListener('click', () => {
                window.requestSupervisorPassword('🔒 Desbloquear Campos do ERP (Senha ADM)', (authUser) => {
                    window.ErpNFQueue.unlockAll();
                    showToast(`🔓 Campos liberados para edição por ${authUser.name || authUser.login}!`, 'success');
                    if (Utils.writeLog) {
                        const nfNum = document.getElementById('inputInvoiceNumber')?.value || '';
                        Utils.writeLog('AUDIT_NF_UNLOCK', 'Cotação Despacho', `Desbloqueio manual dos campos da NF #${nfNum} pelo ADM/Supervisor ${authUser.login}`, { nfNum, user: authUser.login }, null);
                    }
                });
            });
        }

        // Inicializa Fila de NFs do ERP no startup
        setTimeout(() => {
            if (window.ErpNFQueue && typeof window.ErpNFQueue.init === 'function') {
                window.ErpNFQueue.init();
            }
        }, 500);

        // Formulário de cliente
        const formNewClient = document.getElementById('formNewClient');
        if (formNewClient) {
            // Cancelar edição
            document.getElementById('btnCancelEditClient').addEventListener('click', window.resetClientForm);

            // Buscar por CNPJ
            const btnSearchClientCNPJ = document.getElementById('btnSearchClientCNPJ');
            if (btnSearchClientCNPJ && window.CNPJLookup) {
                btnSearchClientCNPJ.addEventListener('click', () => {
                    const cnpjInput = document.getElementById('newClientCNPJ');
                    const cnpj = cnpjInput.value.trim();

                    if (cnpj && window.CNPJLookup.isValidFormat(cnpj)) {
                        // Buscar diretamente
                        btnSearchClientCNPJ.disabled = true;
                        btnSearchClientCNPJ.innerHTML = '⏳';

                        window.CNPJLookup.lookup(cnpj).then(data => {
                            document.getElementById('newClientName').value = data.nomeFantasia || data.razaoSocial;
                            document.getElementById('newClientCNPJ').value = data.cnpj;
                            document.getElementById('newClientCity').value = data.cidade;
                            document.getElementById('newClientNeighborhood').value = data.bairro || '';
                            document.getElementById('newClientAddress').value =
                                `${data.logradouro}${data.numero ? ', ' + data.numero : ''}`;
                            document.getElementById('newClientPhone').value = data.telefone || '';

                            showToast(`✅ Dados carregados: ${data.nomeFantasia || data.razaoSocial}`);
                        }).catch(err => {
                            showToast(`❌ ${err.message}`);
                        }).finally(() => {
                            btnSearchClientCNPJ.disabled = false;
                            btnSearchClientCNPJ.innerHTML = '🔍';
                        });
                    } else {
                        // Abrir modal
                        window.CNPJLookup.showLookupModal((data) => {
                            document.getElementById('newClientName').value = data.nomeFantasia || data.razaoSocial;
                            document.getElementById('newClientCNPJ').value = data.cnpj;
                            document.getElementById('newClientCity').value = data.cidade;
                            document.getElementById('newClientNeighborhood').value = data.bairro || '';
                            document.getElementById('newClientAddress').value =
                                `${data.logradouro}${data.numero ? ', ' + data.numero : ''}`;
                            document.getElementById('newClientPhone').value = data.telefone || '';

                            showToast(`✅ Dados preenchidos: ${data.nomeFantasia || data.razaoSocial || 'CPF inserido'}`);
                        }, 'Buscar Cliente por CNPJ/CPF');
                    }
                });
            }

            // Busca de clientes na lista
            const searchClientInput = document.getElementById('searchClientInput');
            if (searchClientInput) {
                searchClientInput.addEventListener('input', (e) => {
                    window.renderClientsList(e.target.value);
                });
            }

            // Submit do formulário
            formNewClient.addEventListener('submit', (e) => {
                e.preventDefault();

                // Garante que estamos operando sobre a lista mais recente (incluindo chunks do Firestore)
                const latestClients = Utils.getStorage('clients');
                if (Array.isArray(latestClients) && latestClients.length >= clients.length) {
                    clients = latestClients;
                }

                const isEditing = document.getElementById('editingClientMode').value === 'true';
                const editIdx = parseInt(document.getElementById('editingClientId').value) || -1;

                const nome = document.getElementById('newClientName').value.trim();
                if (!nome) {
                    showToast('❌ Nome é obrigatório');
                    return;
                }

                const clientData = {
                    cnpj:       document.getElementById('newClientCNPJ').value.trim(),
                    nome:       nome.toUpperCase(),
                    codigo:     document.getElementById('newClientCode').value.trim().toUpperCase() ||
                        nome.substring(0, 10).toUpperCase().replace(/\s+/g, ''),
                    cidade:     document.getElementById('newClientCity').value.trim().toUpperCase(),
                    bairro:     document.getElementById('newClientNeighborhood').value.trim().toUpperCase(),
                    endereco:   document.getElementById('newClientAddress').value.trim(),
                    telefone:   document.getElementById('newClientPhone').value.trim(),
                    taxaRegiao: (() => {
                        const v = parseFloat(document.getElementById('newClientTaxaRegiao')?.value);
                        return isNaN(v) ? null : v;
                    })()
                };

                const _clientBefore = (isEditing && editIdx >= 0) ? { ...clients[editIdx] } : null;

                if (isEditing && editIdx >= 0) {
                    clients[editIdx] = { ...clients[editIdx], ...clientData };
                    showToast('✅ Cliente atualizado!');
                } else {
                    // Verificar duplicado
                    const exists = clients.find(c => c.codigo === clientData.codigo ||
                        (clientData.cnpj && c.cnpj === clientData.cnpj));
                    if (exists) {
                        if (!confirm('Já existe um cliente com esse código ou CNPJ. Cadastrar mesmo assim?')) {
                            return;
                        }
                    }
                    clients.push(clientData);
                    showToast('✅ Cliente cadastrado!');
                }

                // 1. Salvar local + sincronizar com Firestore (setStorage já aciona Utils.Cloud.save)
                Utils.setStorage('clients', clients);

                // 2. v3.14.52: Audit Log
                if (Utils.writeLog) {
                    const _isEdit = isEditing && editIdx >= 0;
                    let _desc = clientData.nome;
                    if (_isEdit && _clientBefore) {
                        const _diffs = ['nome', 'cidade', 'bairro', 'endereco', 'telefone', 'cnpj', 'codigo', 'taxaRegiao']
                            .filter(k => String(clientData[k] || '') !== String(_clientBefore[k] || ''))
                            .map(k => `${k}: ${_clientBefore[k] || '(vazio)'} → ${clientData[k] || '(vazio)'}`);
                        _desc += _diffs.length ? ' — ' + _diffs.join(' | ') : ' — sem alterações';
                    } else {
                        _desc += ` — Novo cliente (cidade: ${clientData.cidade})`;
                    }
                    Utils.writeLog(
                        _isEdit ? 'CLIENT_EDIT' : 'CLIENT_CREATE',
                        'Cadastro Cliente', _desc, _clientBefore, clientData
                    );
                }

                window.resetClientForm();
                window.renderClientsList();
            });
        }

        // Renderizar clientes na abertura da seção system
        if (document.getElementById('clientListBody')) {
            window.renderClientsList();
        }

        // --- FUNÇÕES DE BAIXA DE ROMANEIO ---
        window.reimprimirRomaneio = async (romaneioId) => {
            const romaneios = Utils.getStorage('app_romaneios') || [];
            const manifest = romaneios.find(r => r.id === romaneioId);
            if(!manifest) {
                alert('Romaneio não encontrado.');
                return;
            }

            const manifestItemIds = [...new Set(manifest.items.map(item => item.id))];
            const expectedCount = manifestItemIds.length;
            const dispatches = Utils.getStorage('dispatches') || [];
            let localItems = dispatches.filter(d => manifestItemIds.includes(d.id));

            const missingIds = manifestItemIds.filter(id => !localItems.find(d => d.id === id));
            let fullItems = [...localItems];

            if (missingIds.length > 0) {
                try {
                    console.log(`[Reimprimir] ${missingIds.length} NF(s) não encontradas no localStorage. Buscando no Firestore...`, missingIds);
                    const history = await Utils.Cloud.getFullDispatchesHistory();
                    const firestoreItems = history.filter(d => missingIds.includes(d.id));
                    fullItems = [...localItems, ...firestoreItems];
                    if (firestoreItems.length > 0) {
                        console.log(`[Reimprimir] ✅ ${firestoreItems.length} NF(s) recuperadas do Firestore. Total: ${fullItems.length}/${expectedCount}`);
                    } else {
                        console.warn(`[Reimprimir] ⚠️ NFs não encontradas no Firestore também:`, missingIds);
                    }
                } catch(e) {
                    console.error('[Reimprimir] Erro ao buscar no Firestore:', e);
                }
            }

            // 3. Fallback final: usa dados salvos dentro do próprio romaneio
            if(fullItems.length === 0 && manifest.items && manifest.items.length > 0) {
                console.warn(`[Reimprimir] Usando dados internos do romaneio ${romaneioId}.`);
                fullItems = manifest.items;
            }

            // 4. Se ainda faltar alguma, usa os dados do manifest como fallback parcial
            if (fullItems.length < expectedCount && manifest.items && manifest.items.length > 0) {
                const stillMissing = manifestItemIds.filter(id => !fullItems.find(d => d.id === id));
                const fromManifest = manifest.items.filter(item => stillMissing.includes(item.id));
                if (fromManifest.length > 0) {
                    console.warn(`[Reimprimir] Usando ${fromManifest.length} item(s) do snapshot do romaneio como fallback.`);
                    fullItems = [...fullItems, ...fromManifest];
                }
            }

            if(fullItems.length === 0) {
                alert('Erro: Notas do romaneio não encontradas no histórico para impressão.');
                return;
            }

            if (fullItems.length < expectedCount) {
                console.warn(`[Reimprimir] ⚠️ Imprimindo com ${fullItems.length} de ${expectedCount} NFs. Algumas podem estar faltando.`);
            }

            if(window.printSpecificRomaneio) {
                window.printSpecificRomaneio(manifest.carrier, fullItems);
            } else {
                alert('Erro: Função de impressão não carregada.');
            }
        };


        window.renderBaixaRomaneios = () => {
            const pendentesBody = document.getElementById('romaneioBaixaBody');
            const arquivadosBody = document.getElementById('romaneioArquivadoBody');
            const countPendentes = document.getElementById('countPendentesBaixa');
            if(!pendentesBody) return;

            let romaneios = Utils.getStorage('app_romaneios') || [];
            
            // OTIMIZAÇÃO v3.22.5: Coleta pendentes e os 50 arquivados mais recentes de trás para frente.
            // Elimina sort pesado com mais de 50.000 instâncias de new Date() sobre 2.500+ romaneios.
            const pendentes = [];
            const arquivados = [];
            for (let i = romaneios.length - 1; i >= 0; i--) {
                const r = romaneios[i];
                if (r.status === 'em_rota') {
                    pendentes.push(r);
                } else if (r.status === 'baixado' && arquivados.length < 50) {
                    arquivados.push(r);
                }
            }
            if (pendentes.length > 1) {
                pendentes.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            }

            if(countPendentes) countPendentes.innerText = pendentes.length;

            if(pendentes.length === 0) {
                pendentesBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 2rem; color:var(--text-secondary);">Nenhum romaneio pendente de baixa.</td></tr>`;
            } else {
                pendentesBody.innerHTML = pendentes.map(r => `
                    <tr style="border-bottom: 1px solid var(--border-color);">
                        <td style="padding: 1rem; font-weight: 600;">${r.id}</td>
                        <td style="padding: 1rem;">${new Date(r.createdAt).toLocaleString('pt-BR')}</td>
                        <td style="padding: 1rem;">
                            <strong>${r.carrier}</strong>
                            ${r.driverName && r.driverName !== '-' ? `<br><small style="color:var(--text-secondary);">Motorista: ${r.driverName}</small>` : ''}
                        </td>
                        <td style="padding: 1rem; text-align: center;"><span style="background: rgba(59,130,246,0.1); color: var(--primary-color); padding: 4px 10px; border-radius: 12px; font-weight: bold;">${r.invoiceCount} NFs</span></td>
                        <td style="padding: 1rem; text-align: center;">
                            <div style="display: flex; gap: 6px; justify-content: center; flex-wrap: wrap;">
                                <button class="btn btn-secondary" onclick="window.reimprimirRomaneio('${r.id}')" title="Reimprimir Romaneio" style="padding: 6px 10px;">
                                    <span class="material-icons-round">print</span>
                                </button>
                                <button class="btn btn-primary" onclick="window.confirmarBaixaRomaneio('${r.id}')" style="background: var(--accent-success); border-color: var(--accent-success); display: flex; align-items: center; gap: 5px;">
                                    <span class="material-icons-round">check_circle</span>
                                    Arquivar / Baixa
                                </button>
                                <button class="btn btn-secondary" onclick="window.cancelarRomaneio('${r.id}')" title="Estornar / Cancelar este romaneio" style="padding: 6px 10px; display:flex; align-items:center; gap:4px; background: rgba(234,179,8,0.12); color: #d97706; border-color: rgba(234,179,8,0.3);">
                                    <span class="material-icons-round" style="font-size:1rem;">undo</span> Estornar
                                </button>
                            </div>
                        </td>
                    </tr>
                `).join('');
            }

            if(arquivados.length === 0) {
                arquivadosBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 2rem; color:var(--text-secondary);">Nenhum histórico recente.</td></tr>`;
            } else {
                arquivadosBody.innerHTML = arquivados.map(r => `
                    <tr style="border-bottom: 1px solid var(--border-color);">
                        <td style="padding: 1rem; font-weight: 600;">${r.id}</td>
                        <td style="padding: 1rem; color: var(--accent-success); font-weight: 500;">
                            ${new Date(r.baixadoAt).toLocaleString('pt-BR')}
                            <br><small style="color:var(--text-secondary);">Emissão: ${new Date(r.createdAt).toLocaleDateString('pt-BR')}</small>
                        </td>
                        <td style="padding: 1rem;">
                            <strong>${r.carrier}</strong>
                            ${r.driverName && r.driverName !== '-' ? `<br><small style="color:var(--text-secondary);">Motorista: ${r.driverName}</small>` : ''}
                        </td>
                        <td style="padding: 1rem; text-align: center;"><span style="background: rgba(107,114,128,0.1); color: var(--text-secondary); padding: 4px 10px; border-radius: 12px; font-weight: bold;">${r.invoiceCount} NFs</span></td>
                        <td style="padding: 1rem; text-align: center;">
                            <span style="color: var(--accent-success); display: flex; align-items: center; justify-content: center; gap: 5px; font-weight: 600;">
                                <span class="material-icons-round" style="font-size: 1.2rem;">done_all</span> Arquivado
                            </span>
                        </td>
                        <td style="padding: 1rem; text-align: center;">
                            <div style="display: flex; gap: 6px; justify-content: center; flex-wrap: wrap;">
                                <button class="btn btn-secondary" onclick="window.reimprimirRomaneio('${r.id}')" title="Reimprimir Romaneio" style="padding: 6px 10px; display:flex; align-items:center; gap:4px;">
                                    <span class="material-icons-round" style="font-size:1rem;">print</span> Reimprimir
                                </button>
                                <button class="btn btn-secondary" onclick="window.estornarBaixaRomaneio('${r.id}')" title="Estornar: Devolver para Em Rota" style="padding: 6px 10px; display:flex; align-items:center; gap:4px; background: rgba(234,179,8,0.12); color: #d97706; border-color: rgba(234,179,8,0.3);">
                                    <span class="material-icons-round" style="font-size:1rem;">undo</span> Estornar
                                </button>
                            </div>
                        </td>
                    </tr>
                `).join('');
            }
        };

        window.confirmarBaixaRomaneio = (romaneioId) => {
            if(!confirm(`Tem certeza que o canhoto/romaneio físico do código ${romaneioId} retornou e deseja arquivá-lo no sistema?`)) return;

            let romaneios = Utils.getStorage('app_romaneios') || [];
            const idx = romaneios.findIndex(r => r.id === romaneioId);
            if(idx !== -1) {
                romaneios[idx].status = 'baixado';
                romaneios[idx].baixadoAt = new Date().toISOString();
                Utils.saveRaw('app_romaneios', JSON.stringify(romaneios));
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('ROMANEIO_BAIXA', 'Romaneio', `Romaneio ${romaneioId} baixado e arquivado`, { status: 'em_rota', id: romaneioId }, { status: 'baixado', baixadoAt: romaneios[idx].baixadoAt });
                showToast('✅ Romaneio baixado e arquivado com sucesso!');
                if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();
            }
        };

        window.estornarBaixaRomaneio = (romaneioId) => {
            window.requestSupervisorPassword(`Estornar Romaneio ${romaneioId}`, () => {
                if (!confirm(`Confirma o ESTORNO do romaneio ${romaneioId}?\n\nEle voltará para status "Em Rota" e poderá ser baixado novamente.`)) return;

                let romaneios = Utils.getStorage('app_romaneios') || [];
                const idx = romaneios.findIndex(r => r.id === romaneioId);
                if (idx !== -1) {
                    romaneios[idx].status = 'em_rota';
                    delete romaneios[idx].baixadoAt;
                    Utils.saveRaw('app_romaneios', JSON.stringify(romaneios));
                    showToast('↩️ Romaneio estornado! Voltou para "Em Rota".');
                    // v3.14.54: Audit Log
                    if (Utils.writeLog) Utils.writeLog('ROMANEIO_ESTORNO', 'Romaneio', `Romaneio ${romaneioId} estornado — voltou para "Em Rota"`, { status: 'baixado', id: romaneioId }, { status: 'em_rota' });
                    if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();
                } else {
                    alert('❌ Romaneio não encontrado.');
                }
            });
        };

        window.cancelarRomaneio = (romaneioId) => {
            window.requestSupervisorPassword(`Cancelar Romaneio ${romaneioId}`, () => {
                let romaneios = Utils.getStorage('app_romaneios') || [];
                const romaneio = romaneios.find(r => r.id === romaneioId);
                if (!romaneio) { alert('❌ Romaneio não encontrado.'); return; }

                const qtd = romaneio.items ? romaneio.items.length : 0;
                if (!confirm(`Confirma o CANCELAMENTO do romaneio ${romaneioId}?\n\n${qtd} despacho(s) voltarão para "Pendente Despacho" automaticamente.`)) return;

                // Remove o romaneio
                Utils.saveRaw('app_romaneios', JSON.stringify(romaneios.filter(r => r.id !== romaneioId)));

                // Reverte os despachos para Pendente
                const items = romaneio.items || [];
                window._reverterDespachosDoRomaneio(items, 'Pendente Despacho').then(revertidos => {
                    showToast(`↩️ Romaneio cancelado! ${revertidos} despacho(s) voltaram para pendentes.`);
                    // v3.14.54: Audit Log
                    if (Utils.writeLog) Utils.writeLog('ROMANEIO_CANCEL', 'Romaneio', `Romaneio ${romaneioId} cancelado — ${revertidos} despacho(s) revertidos`, { status: 'em_rota', id: romaneioId, items: items.length }, { status: 'cancelado' });
                    if (window.renderBaixaRomaneios) window.renderBaixaRomaneios();
                    if (window.renderDashboard) window.renderDashboard();
                    if (window.renderAppHistory) window.renderAppHistory();
                });
            });
        };

        // ═══════════════════════════════════════════════════════════
        // BIPAGEM ÓPTICA DE ROMANEIO (v3.21.0 - Fase 2)
        // Permite dar baixa ou localizar romaneio físico bipando o código impresso
        // ═══════════════════════════════════════════════════════════
        window.biparRomaneioBaixa = (codeRaw) => {
            const clean = String(codeRaw || '').trim().toUpperCase();
            const scanInput = document.getElementById('scanRomaneioInput');
            if (!clean) return;

            let romaneios = Utils.getStorage('app_romaneios') || [];
            // Busca por ID exato ou contendo código (ex: ROM-XXXXXX)
            const target = romaneios.find(r => r.id && (r.id.toUpperCase() === clean || r.id.toUpperCase().includes(clean) || clean.includes(r.id.toUpperCase())));

            if (!target) {
                if (Utils.playBeep) Utils.playBeep('error');
                alert(`Romaneio "${clean}" não encontrado no sistema.`);
                if (scanInput) { scanInput.value = ''; scanInput.focus(); }
                return;
            }

            if (target.status === 'baixado') {
                if (Utils.playBeep) Utils.playBeep('warn');
                alert(`O Romaneio ${target.id} já foi baixado e arquivado em ${new Date(target.baixadoAt).toLocaleString('pt-BR')}.`);
                if (scanInput) { scanInput.value = ''; scanInput.focus(); }
                return;
            }

            // Se estiver em rota, aciona confirmação de baixa
            if (Utils.playBeep) Utils.playBeep('success');
            if (scanInput) scanInput.value = '';
            window.confirmarBaixaRomaneio(target.id);
        };

        // ═══════════════════════════════════════════════════════════
        // CALCULADORA DE CUBAGEM (v3.21.0 - Fase 2)
        // Cálculo ABNT/ANTT de cubagem volumétrica e aplicação automática no frete
        // ═══════════════════════════════════════════════════════════
        window.toggleCubagemCalc = (forceOpen = null) => {
            const panel = document.getElementById('cubagemPanel');
            const chevron = document.getElementById('cubagemIconChevron');
            if (!panel) return;
            const shouldOpen = forceOpen !== null ? forceOpen : (panel.style.display === 'none' || !panel.style.display);
            panel.style.display = shouldOpen ? 'block' : 'none';
            if (chevron) chevron.style.transform = shouldOpen ? 'rotate(180deg)' : 'rotate(0deg)';
            if (shouldOpen) {
                const volInput = document.getElementById('inputVolume');
                const cubQtd = document.getElementById('cubagemQtd');
                if (volInput && cubQtd) {
                    cubQtd.value = Math.max(1, parseInt(volInput.value, 10) || 1);
                }
                window.calculateCubagem();
                const cComp = document.getElementById('cubagemComp');
                if (cComp) cComp.focus();
            }
        };

        window.calculateCubagem = () => {
            const comp = parseFloat(document.getElementById('cubagemComp')?.value) || 0;
            const larg = parseFloat(document.getElementById('cubagemLarg')?.value) || 0;
            const alt  = parseFloat(document.getElementById('cubagemAlt')?.value) || 0;
            const qtd  = parseInt(document.getElementById('cubagemQtd')?.value, 10) || 1;
            const fator = parseFloat(document.getElementById('cubagemFator')?.value) || 300;

            // Fórmula: Volume em m³ = (C * L * A / 1.000.000) * Qtd
            // Peso Cubado em kg = Volume (m³) * Fator
            const m3 = ((comp * larg * alt) / 1000000) * Math.max(1, qtd);
            const pesoCubado = m3 * fator;

            const resM3El = document.getElementById('resCubagemM3');
            const resKgEl = document.getElementById('resCubagemKg');
            const badgeEl = document.getElementById('cubagemComparisonBadge');

            if (resM3El) resM3El.innerText = `${m3.toFixed(3)} m³`;
            if (resKgEl) resKgEl.innerText = `${pesoCubado.toFixed(2)} kg`;

            const realWeight = parseFloat(document.getElementById('inputWeight')?.value) || 0;
            if (badgeEl) {
                if (comp > 0 && larg > 0 && alt > 0) {
                    if (pesoCubado > realWeight) {
                        const diff = (pesoCubado - realWeight).toFixed(2);
                        badgeEl.innerHTML = `<span style="color: #f59e0b; font-weight: 600;">⚠️ Carga Volumosa: Frete tarifará pelo Peso Cubado (+${diff} kg acima do peso bruto).</span>`;
                    } else if (realWeight > 0) {
                        badgeEl.innerHTML = `<span style="color: #10b981; font-weight: 600;">✓ Carga Densa: Frete tarifará pelo Peso Bruto real (${realWeight.toFixed(2)} kg).</span>`;
                    } else {
                        badgeEl.innerHTML = `<span style="color: #93c5fd;">Peso cubado estimado em ${pesoCubado.toFixed(2)} kg.</span>`;
                    }
                } else {
                    badgeEl.innerText = 'Preencha as dimensões acima para calcular a cubagem.';
                }
            }

            return { m3, pesoCubado };
        };

        window.applyCubagemWeight = () => {
            const calc = window.calculateCubagem();
            if (!calc || calc.pesoCubado <= 0) {
                alert('Informe as dimensões (Comprimento, Largura e Altura) para calcular o peso cubado.');
                return;
            }
            const inputWeight = document.getElementById('inputWeight');
            const inputVolume = document.getElementById('inputVolume');
            const cubQtd = parseInt(document.getElementById('cubagemQtd')?.value, 10) || 1;

            if (inputWeight) {
                inputWeight.value = calc.pesoCubado.toFixed(2);
                inputWeight.dispatchEvent(new Event('input', { bubbles: true }));
                inputWeight.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (inputVolume && cubQtd > 1) {
                inputVolume.value = cubQtd;
                inputVolume.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (Utils.playBeep) Utils.playBeep('success');
            showToast(`📐 Peso cubado aplicado: ${calc.pesoCubado.toFixed(2)} kg (${calc.m3.toFixed(3)} m³)`);

            window.toggleCubagemCalc(false);
        };

        window.clearCubagem = () => {
            ['cubagemComp', 'cubagemLarg', 'cubagemAlt'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            window.calculateCubagem();
        };

        // ─── ESTORNO DE PAGAMENTO DE FATURA ───────────────────────────────────────────
        window.estornarPagamentoFatura = (invoiceHistoryId) => {
            window.requestSupervisorPassword('Estornar Pagamento de Fatura', () => {
                let invoiceHistory = Utils.getStorage('invoice_history') || [];
                const registro = invoiceHistory.find(h => String(h.id) === String(invoiceHistoryId));
                if (!registro) { alert('❌ Lançamento de fatura não encontrado.'); return; }

                if (!confirm(`Confirma o ESTORNO do lançamento de fatura "${registro.invoiceRef}" (${registro.carrier})?\n\n${registro.nfCount} NF(s) voltarão para status "Despachado".`)) return;

                // Remove o registro do histórico de faturas
                invoiceHistory = invoiceHistory.filter(h => String(h.id) !== String(invoiceHistoryId));
                Utils.setStorage('invoice_history', invoiceHistory);

                // Reverte os despachos (por número de NF) de 'Pago' para 'Despachado'
                let dispatches = Utils.getStorage('dispatches') || [];
                const nfList = registro.nfList || [];
                let revertidos = 0;
                dispatches.forEach(d => {
                    if (nfList.includes(d.invoice) && d.status === 'Pago') {
                        d.status = 'Despachado';
                        delete d.paidAt; delete d.invoiceRef;
                        delete d.paidBy; delete d.paymentNote;
                        delete d.authorizedBy;
                        revertidos++;
                    }
                });
                Utils.setStorage('dispatches', dispatches);

                showToast(`↩️ Fatura estornada! ${revertidos} NF(s) voltaram para "Despachado".`);
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('INVOICE_REVERSE', 'Pagamento', `Fatura ${registro.invoiceRef} (${registro.carrier}) estornada — ${revertidos} NF(s) revertidas para "Despachado"`, { status: 'Pago', invoiceRef: registro.invoiceRef, carrier: registro.carrier, nfCount: registro.nfCount }, { status: 'Despachado', revertidos });
                if (window.showInvoiceHistory) window.showInvoiceHistory();
                if (window.renderAppHistory) window.renderAppHistory();
            });
        };
        // ─────────────────────────────────────────────────────────────────────────────


        // --- FUNÇÕES DE VENDEDORES (v3.6) ---
        window.renderSellersList = function () {
            const tbody = document.getElementById('sellerListBody');
            if (!tbody) return;
            tbody.innerHTML = '';
            let sellers = Utils.getStorage('app_sellers') || [];
            
            if (sellers.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding: 1.5rem; color: var(--text-secondary); font-style: italic;">Nenhum vendedor cadastrado.</td></tr>`;
                return;
            }

            // Exibir em ordem alfabética
            sellers.sort((a,b) => a.name.localeCompare(b.name)).forEach((s) => {
                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid var(--border-color)';
                tr.innerHTML = `
                    <td style="padding: 0.8rem 0.6rem; font-weight: 500; color: var(--text-secondary);">${s.id || '-'}</td>
                    <td style="padding: 0.8rem 0.6rem; font-weight: 600; color: var(--text-primary); text-transform: uppercase;">${s.name}</td>
                    <td style="padding: 0.8rem 0.6rem; font-family: monospace; font-size: 0.9rem;">${s.phone}</td>
                    <td style="padding: 0.8rem 0.6rem; text-align: center; vertical-align: middle;">
                        <div style="display: flex; gap: 4px; justify-content: center;">
                            <button class="btn btn-secondary" onclick="window.openEditSellerModal('${s.id}')" title="Editar Vendedor" style="padding: 4px 6px; height: 32px; display: flex; align-items: center; gap: 2px;">
                                <span class="material-icons-round" style="font-size: 1rem;">edit</span>
                                <span style="font-size: 0.75rem; font-weight: 600;">Editar</span>
                            </button>
                            <button class="btn btn-danger" onclick="window.deleteSeller('${s.id}')" title="Excluir Vendedor" style="padding: 4px 6px; height: 32px; background: rgba(239, 68, 68, 0.1); color: var(--accent-danger); border: none; display: flex; align-items: center; gap: 2px;">
                                <span class="material-icons-round" style="font-size: 1rem;">delete</span>
                                <span style="font-size: 0.75rem; font-weight: 600;">Excluir</span>
                            </button>
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        };

        window.openNewSellerModal = function () {
            document.getElementById('sellerModalTitle').innerHTML = '<span class="material-icons-round" style="color: var(--primary-color);">support_agent</span><span>Novo Vendedor</span>';
            document.getElementById('sellerEditId').value = '';
            document.getElementById('sellerName').value = '';
            document.getElementById('sellerPhone').value = '';
            document.getElementById('sellerModal').style.display = 'flex';
        };

        window.openEditSellerModal = function (id) {
            let sellers = Utils.getStorage('app_sellers') || [];
            const seller = sellers.find(s => s.id === id);
            if (!seller) return;

            document.getElementById('sellerModalTitle').innerHTML = '<span class="material-icons-round" style="color: var(--primary-color);">edit</span><span>Editar Vendedor</span>';
            document.getElementById('sellerEditId').value = seller.id;
            document.getElementById('sellerName').value = seller.name;
            document.getElementById('sellerPhone').value = seller.phone;
            document.getElementById('sellerModal').style.display = 'flex';
        };

        window.saveSellerAction = function () {
            const idInput = document.getElementById('sellerEditId').value;
            const name = document.getElementById('sellerName').value.trim().toUpperCase();
            const phone = document.getElementById('sellerPhone').value.trim().replace(/\D/g, '');

            if (!name || !phone) {
                window.showToast('❌ Nome e WhatsApp são obrigatórios!');
                return;
            }
            if (phone.length < 10) {
                window.showToast('❌ O WhatsApp precisa DDD e Número válidos!');
                return;
            }

            let sellers = Utils.getStorage('app_sellers') || [];

            if (idInput) {
                // Modo Edição
                const idx = sellers.findIndex(s => s.id === idInput);
                if (idx > -1) {
                    sellers[idx].name = name;
                    sellers[idx].phone = phone;
                    window.showToast('✅ Vendedor atualizado!');
                }
            } else {
                // Modo Criação
                const newId = 'V' + Date.now().toString().substring(7); // ID Curto
                sellers.push({ id: newId, name, phone });
                window.showToast('✅ Novo Vendedor cadastrado!');
            }

            Utils.setStorage('app_sellers', sellers);
            // v3.14.54: Audit Log
            if (Utils.writeLog) Utils.writeLog(
                idInput ? 'SELLER_EDIT' : 'SELLER_CREATE',
                'Vendedor',
                idInput ? `${name} — editado` : `${name} — novo vendedor`,
                idInput ? { id: idInput } : null,
                { name, phone }
            );
            document.getElementById('sellerModal').style.display = 'none';
            if (window.renderSellersList) window.renderSellersList();
            if (window.populateSellersSelector) window.populateSellersSelector(); // Refresca dropdown da Cotação
        };

        window.deleteSeller = function (id) {
            let sellers = Utils.getStorage('app_sellers') || [];
            const seller = sellers.find(s => s.id === id);
            if (!seller) return;

            // v3.16.20: Integridade referencial — bloqueia se há despachos com este vendedor
            if (window._hasDispatchUsing(d => d.sellerId === id || d.sellerName === seller.name)) {
                window.showToast(`❌ Não é possível excluir "${seller.name}": já existem despachos registrados com este vendedor. O histórico deve ser preservado.`, 'error');
                return;
            }

            if (confirm(`Tem certeza que deseja remover o vendedor "${seller.name}"?`)) {
                sellers = sellers.filter(s => s.id !== id);
                Utils.setStorage('app_sellers', sellers);
                // v3.14.54: Audit Log
                if (Utils.writeLog) Utils.writeLog('SELLER_DELETE', 'Vendedor', `${seller.name} excluído`, seller, null);
                if (window.renderSellersList) window.renderSellersList();
                if (window.populateSellersSelector) window.populateSellersSelector();
                window.showToast('🗑️ Vendedor removido.');
            }
        };

        window.populateSellersSelector = function () {
            const select = document.getElementById('inputSeller');
            if (!select) return;

            const sellers = Utils.getStorage('app_sellers') || [];
            const currentVal = select.value;

            select.innerHTML = '<option value="">-- Selecione o Vendedor --</option>';
            sellers.sort((a,b) => a.name.localeCompare(b.name)).forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.innerText = s.name;
                select.appendChild(opt);
            });

            if (currentVal) select.value = currentVal;
        };

        // ─── Mensagem do WhatsApp do Vendedor — personalizada por tenant ───────────────────
        // Para adicionar um novo tenant, basta incluir um novo `case` abaixo.
        window._buildVendorWAMsg = function (d, dispatchDate) {
            const tenant = (Utils.Cloud && Utils.Cloud.tenantId) || localStorage.getItem('app_tenant_id') || '';
            const sellerName  = d.sellerName  || 'Vendedor';
            const client      = d.client      || '';
            const invoice     = d.invoice     || '';
            const volume      = d.volume      || '';
            const nfValue     = Utils.formatCurrency(d.nfValue || 0);
            const carrier     = d.carrier     || '';
            const leadTime    = d.leadTime    || '';
            const date        = dispatchDate  || new Date().toLocaleDateString('pt-BR');

            // v3.18.2 FIX: preserva texto original. Redespacho acrescenta apenas uma linha extra.
            const _redespC = d.redespCarrier || (d.redespacho && d.redespacho !== '-' ? d.redespacho : null);
            const _redespLine = _redespC ? `\n📦 Redespacho (entrega final): ${_redespC}` : '';

            switch (tenant) {
                case 'altafix':
                    return `Olá ${sellerName}!\nInformamos que o pedido do cliente ${client}, com nº de NF: ${invoice}, com ${volume} volumes, no valor de ${nfValue}, foi despachado em ${date} via ${carrier}.${_redespLine}\nPrevisão de entrega: ${leadTime} dias.\nAlta Fix Distribuidora de Peças agradece!\nQualquer dúvida, estamos à disposição.`;

                case 'ltdistribuidora':
                default:
                    return `Olá ${sellerName}!\nInformamos que o pedido do cliente ${client}, com nº de NF: ${invoice}, com ${volume} volumes, no valor de ${nfValue}, foi despachado em ${date} via ${carrier}.${_redespLine}\nPrevisão de entrega: ${leadTime} dias.\nLT Distribuidora agradece!\nQualquer dúvida, estamos à disposição.`;
            }
        };
        // ──────────────────────────────────────────────────────────────────────────────────────

        window.sendWhatsAppVendedor = function (dispatchId, silent = false) {
            const numId = Number(dispatchId);
            const localHistory = Utils.getStorage('dispatches') || [];
            const allHistory = window._dispatchesFullCache || localHistory;
            const d = allHistory.find(item => Number(item.id) === numId);

            if (!d) {
                if (!silent) alert('Nota Fiscal não encontrada! Abra a aba "Montagem de Carga" primeiro.');
                return;
            }

            if (!d.sellerPhone) {
                if (!silent) console.log(`Vendedor sem telefone para NF ${d.invoice}`);
                return;
            }

            const phone = d.sellerPhone.replace(/\D/g, '');
            const dispatchDate = new Date(d.dispatchedAt || d.date || new Date()).toLocaleDateString('pt-BR');
            const msg = window._buildVendorWAMsg(d, dispatchDate);

            const url = `https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`;
            window.open(url, '_blank');

            // v3.18.6 FIX: Persiste o estado de envio para sobreviver ao reload da página.
            // Salva waVendedorSent:true no registro do despacho em localStorage e Firestore.
            try {
                const history = Utils.getStorage('dispatches') || [];
                const idx = history.findIndex(i => Number(i.id) === numId);
                if (idx !== -1) {
                    history[idx].waVendedorSent = true;
                    Utils.saveRaw('dispatches', JSON.stringify(history));
                }
                // Atualiza cache em memória
                if (window._dispatchesFullCache) {
                    const ci = window._dispatchesFullCache.findIndex(i => Number(i.id) === numId);
                    if (ci !== -1) window._dispatchesFullCache[ci].waVendedorSent = true;
                }
                // Sync Firestore (best-effort, não bloqueia)
                if (Utils.Cloud && Utils.Cloud.hasTenant && Utils.Cloud.hasTenant() && window.db) {
                    window.db.collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('dispatches_db').doc(String(numId))
                        .update({ waVendedorSent: true })
                        .catch(e => console.warn('[sendWhatsAppVendedor] Firestore update erro:', e));
                }
            } catch(e) { console.warn('[sendWhatsAppVendedor] Erro ao salvar estado sent:', e); }
        };

        // Hook para popular seletor no carregamento da seção
        const originalShowSection = window.showSection;
        window.showSection = (id) => {
            // Segurança: Bloqueio de acesso via URL/Console para Perfis de Entrega (v3.7.5)
            const storedUser = Utils.getStorage('logged_user');
            const userRole = storedUser ? (storedUser.role || '').toLowerCase().trim() : '';

            if (userRole === 'motoboy' && id !== 'moto') {
                if (originalShowSection) originalShowSection('moto');
                return;
            }
            if (userRole === 'motorista' && id !== 'carro') {
                if (originalShowSection) originalShowSection('carro');
                return;
            }

            if (id === 'system' || id === 'quote') {
                setTimeout(() => {
                    if (window.populateSellersSelector) window.populateSellersSelector();
                    // ── Inicia fila automática de NFs do ERP ──────────────────
                    if (window.ErpNFQueue) window.ErpNFQueue.init();
                }, 100);
            }

            // Bloqueia acesso ao Log para perfis sem permissão
            if (id === 'auditLog') {
                const isSup = ['supervisor', 'admin', 'master'].includes(userRole);
                if (!isSup) {
                    showToast('⛔ Acesso restrito a Administradores e Supervisores.', 'error');
                    return;
                }
            }

            if (originalShowSection) originalShowSection(id);

            // Carrega o Log após a seção ser exibida
            if (id === 'auditLog') {
                setTimeout(() => window.renderAuditLog && window.renderAuditLog(), 50);
            }
        };

        // ═══════════════════════════════════════════════════════════
        // RENDER AUDIT LOG — Log de Auditoria
        // ═══════════════════════════════════════════════════════════
        window.renderAuditLog = async function() {
            const container = document.getElementById('auditLogTableBody');
            const statsEl   = document.getElementById('auditLogStats');
            if (!container) return;

            container.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-secondary)"><span class="material-icons-round" style="animation:spin 1s linear infinite;display:inline-block">sync</span> Carregando log...</td></tr>';

            let entries = [];

            // 1. Firestore (primário)
            if (window.db && Utils.Cloud && Utils.Cloud.tenantId) {
                try {
                    const snap = await window.db
                        .collection('tenants').doc(Utils.Cloud.tenantId)
                        .collection('audit_log')
                        .orderBy('timestamp', 'desc')
                        .limit(500)
                        .get();
                    entries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                } catch (e) {
                    console.warn('[AuditLog] Falha ao carregar do Firestore:', e.message);
                }
            }

            // 2. Fallback localStorage
            if (entries.length === 0) {
                entries = (Utils.getStorage('audit_log') || []).sort((a,b) => b.timestamp.localeCompare(a.timestamp));
            }

            // Filtros
            const fAction = (document.getElementById('auditFilterAction') || {}).value || '';
            const fSearch = ((document.getElementById('auditSearch') || {}).value || '').toLowerCase().trim();
            const fDate   = (document.getElementById('auditFilterDate') || {}).value || '';

            let filtered = entries.filter(e => {
                if (fAction && e.action !== fAction) return false;
                if (fDate && !e.timestamp.startsWith(fDate)) return false;
                if (fSearch && !( (e.description||'').toLowerCase().includes(fSearch) || (e.user||'').toLowerCase().includes(fSearch) )) return false;
                return true;
            });

            if (statsEl) statsEl.textContent = `${filtered.length} evento${filtered.length !== 1 ? 's' : ''}`;

            if (filtered.length === 0) {
                container.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-secondary)">Nenhum evento encontrado.</td></tr>';
                return;
            }

            const ACTION_CONFIG = {
                DISPATCH_CREATE:      { label: 'Despacho',        color: '#22c55e', bg: 'rgba(34,197,94,.12)',   icon: 'local_shipping' },
                FREIGHT_TABLE_CREATE: { label: 'Tabela Nova',     color: '#3b82f6', bg: 'rgba(59,130,246,.12)',  icon: 'add_circle' },
                FREIGHT_TABLE_EDIT:   { label: 'Tabela Edit.',    color: '#f59e0b', bg: 'rgba(245,158,11,.12)',  icon: 'edit' },
                FREIGHT_TABLE_DELETE: { label: 'Tabela Excl.',    color: '#ef4444', bg: 'rgba(239,68,68,.12)',   icon: 'delete' },
                FREIGHT_TABLE_IMPORT: { label: 'Import. Tabela', color: '#8b5cf6', bg: 'rgba(139,92,246,.12)',  icon: 'upload_file' },
                CARRIER_CONFIG_EDIT:  { label: 'Config. Transp.', color: '#a855f7', bg: 'rgba(168,85,247,.12)', icon: 'settings' },
                CARRIER_DELETE:       { label: 'Excl. Transp.',  color: '#ef4444', bg: 'rgba(239,68,68,.12)',   icon: 'cancel' },
                INVOICE_PAYMENT:      { label: 'Pagamento',       color: '#06b6d4', bg: 'rgba(6,182,212,.12)',   icon: 'payments' },
                INVOICE_REVERSE:      { label: 'Est. Pgto.',      color: '#f97316', bg: 'rgba(249,115,22,.12)',  icon: 'money_off' },
                DISPATCH_REVERSE:     { label: 'Estorno Fat.',    color: '#f97316', bg: 'rgba(249,115,22,.12)',  icon: 'undo' },
                DISPATCH_DELETE:      { label: 'Excl. Desp.',     color: '#ef4444', bg: 'rgba(239,68,68,.12)',   icon: 'delete_forever' },
                DISPATCH_UNDISPATCH:  { label: 'Ret. Painel',     color: '#f59e0b', bg: 'rgba(245,158,11,.12)',  icon: 'replay' },
                ROMANEIO_BAIXA:       { label: 'Baixa Roman.',    color: '#22c55e', bg: 'rgba(34,197,94,.12)',   icon: 'check_circle' },
                ROMANEIO_ESTORNO:     { label: 'Est. Roman.',     color: '#f97316', bg: 'rgba(249,115,22,.12)',  icon: 'undo' },
                ROMANEIO_CANCEL:      { label: 'Cancel. Roman.',  color: '#ef4444', bg: 'rgba(239,68,68,.12)',   icon: 'cancel' },
                DELIVERY_CONFIRM:     { label: 'Entrega Conf.',   color: '#22c55e', bg: 'rgba(34,197,94,.12)',   icon: 'done_all' },
                DELIVERY_UNDO:        { label: 'Undo Entrega',    color: '#f59e0b', bg: 'rgba(245,158,11,.12)',  icon: 'undo' },
                BACKUP_RESTORE:       { label: 'Rest. Backup',    color: '#ef4444', bg: 'rgba(239,68,68,.12)',   icon: 'restore' },
                USER_LOGIN:           { label: 'Login',           color: '#22c55e', bg: 'rgba(34,197,94,.12)',   icon: 'login' },
                USER_LOGOUT:          { label: 'Logout',          color: '#6b7280', bg: 'rgba(107,114,128,.12)', icon: 'logout' },
                USER_MANAGE_CREATE:   { label: 'Novo Usuário',    color: '#22c55e', bg: 'rgba(34,197,94,.12)',   icon: 'person_add' },
                USER_MANAGE_EDIT:     { label: 'Edit. Usuário',  color: '#f59e0b', bg: 'rgba(245,158,11,.12)',  icon: 'manage_accounts' },
                COMPANY_CONFIG_EDIT:  { label: 'Config. Empresa', color: '#06b6d4', bg: 'rgba(6,182,212,.12)',  icon: 'business' },
                // v3.14.52: Cadastro de clientes
                CLIENT_CREATE:        { label: 'Cadastro Cli.',   color: '#22c55e', bg: 'rgba(34,197,94,.12)',  icon: 'person_add' },
                CLIENT_EDIT:          { label: 'Edicao Cli.',     color: '#f59e0b', bg: 'rgba(245,158,11,.12)', icon: 'manage_accounts' },
                CLIENT_DELETE:        { label: 'Exclusao Cli.',   color: '#ef4444', bg: 'rgba(239,68,68,.12)',  icon: 'person_remove' },
                // v3.14.54: Vendedores
                SELLER_CREATE:        { label: 'Cadastro Vend.',  color: '#22c55e', bg: 'rgba(34,197,94,.12)',  icon: 'person_add' },
                SELLER_EDIT:          { label: 'Ediçao Vend.',    color: '#f59e0b', bg: 'rgba(245,158,11,.12)', icon: 'edit' },
                SELLER_DELETE:        { label: 'Excl. Vend.',     color: '#ef4444', bg: 'rgba(239,68,68,.12)',  icon: 'person_remove' },
            };

            const fmt = ts => {
                const d = new Date(ts);
                return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            };

            container.innerHTML = filtered.map((e, i) => {
                const cfg = ACTION_CONFIG[e.action] || { label: e.action, color: '#94a3b8', bg: 'rgba(148,163,184,.1)', icon: 'info' };
                const hasDetail = e.before || e.after;
                return `
                <tr style="cursor:${hasDetail?'pointer':'default'};border-bottom:1px solid rgba(255,255,255,0.05);" onclick="${hasDetail ? `document.getElementById('auditDetail_${i}').style.display=document.getElementById('auditDetail_${i}').style.display==='none'?'table-row':'none'` : ''}">
                    <td style="padding:.7rem .8rem;white-space:nowrap;font-size:.78rem;color:var(--text-secondary)">${fmt(e.timestamp)}</td>
                    <td style="padding:.7rem .8rem;">
                        <span style="font-size:.68rem;font-weight:700;background:${cfg.bg};color:${cfg.color};padding:2px 8px;border-radius:6px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap">
                            <span class="material-icons-round" style="font-size:.75rem">${cfg.icon}</span>${cfg.label}
                        </span>
                    </td>
                    <td style="padding:.7rem .8rem;font-size:.8rem">${e.description || ''}</td>
                    <td style="padding:.7rem .8rem;font-size:.78rem;color:var(--text-secondary)">${e.user || 'Sistema'}</td>
                    <td style="padding:.7rem .8rem;text-align:center">${hasDetail ? '<span class="material-icons-round" style="font-size:.9rem;color:var(--text-secondary);vertical-align:middle">unfold_more</span>' : ''}</td>
                </tr>
                ${hasDetail ? `<tr id="auditDetail_${i}" style="display:none;background:rgba(0,0,0,.2)">
                    <td colspan="5" style="padding:1rem 1.5rem">
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;font-size:.75rem;font-family:monospace">
                            ${e.before ? `<div><div style="color:#ef4444;font-weight:700;margin-bottom:.5rem">◀ ANTES</div><pre style="white-space:pre-wrap;word-break:break-all;color:var(--text-secondary);margin:0">${JSON.stringify(e.before, null, 2)}</pre></div>` : '<div></div>'}
                            ${e.after  ? `<div><div style="color:#22c55e;font-weight:700;margin-bottom:.5rem">▶ DEPOIS</div><pre style="white-space:pre-wrap;word-break:break-all;color:var(--text-secondary);margin:0">${JSON.stringify(e.after, null, 2)}</pre></div>` : '<div></div>'}
                        </div>
                    </td>
                </tr>` : ''}`;
            }).join('');
        };

        window.exportAuditLogCSV = function() {
            const entries = (Utils.getStorage('audit_log') || []).sort((a,b) => b.timestamp.localeCompare(a.timestamp));
            const rows = [['Data/Hora','Ação','Entidade','Descrição','Usuário']];
            entries.forEach(e => {
                rows.push([ e.timestamp, e.action, e.entity, (e.description||'').replace(/,/g,';'), e.user||'Sistema' ]);
            });
            const csv = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob(['\ufeff'+csv], { type: 'text/csv;charset=utf-8;' }));
            a.download = 'audit_log_' + new Date().toISOString().slice(0,10) + '.csv';
            a.click();
        };


    } catch (err) {
        // v3.11.58: Exibe erro visível na tela além do console
        console.error("FATAL ERROR IN APP.JS:", err);
        _appReady = true; // libera o placeholder mesmo em caso de erro
        const btnErr = document.getElementById('btnLogin');
        if (btnErr) {
            btnErr.style.background = '#dc2626';
            btnErr.textContent = '⚠ ERRO: ' + (err && err.message ? err.message.substring(0,60) : 'Recarregue a página');
        }
    }
});
