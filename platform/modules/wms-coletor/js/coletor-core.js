window.getTenantSuffix = function () {
    try {
        const sess = JSON.parse(sessionStorage.getItem('parreira_session') || 'null');
        const tid = sess?.tenant || sess?.tenantId || (window.ParreiraAuth?.getSessao?.()?.tenant) || '';
        if (tid) return '_' + tid.replace('_hml', '');
        return '_centralpecas';
    } catch (e) { return '_centralpecas'; }
};

window.getBranchSuffix = function () {
    const base = window.getTenantSuffix ? window.getTenantSuffix() : '';
    const empSuf = (window.WmsFilial && typeof window.WmsFilial.getEmpSuffix === 'function')
        ? window.WmsFilial.getEmpSuffix()
        : '';
    return base + empSuf;
};

window.getWmsConfig = function () {
    try {
        const suf = window.getTenantSuffix ? window.getTenantSuffix() : '';
        const raw = (suf && localStorage.getItem('wms_config' + suf)) || localStorage.getItem('wms_config');
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
};

window.saveWmsConfig = function (cfg) {
    try {
        const suf = window.getTenantSuffix ? window.getTenantSuffix() : '';
        const val = JSON.stringify(cfg || {});
        if (suf) localStorage.setItem('wms_config' + suf, val);
        localStorage.setItem('wms_config', val);
    } catch (e) {
        console.warn('[WMS Coletor] saveWmsConfig erro:', e);
    }
};
// WMS Coletor Ã¢â‚¬â€ Core Logic
// Navigation, Auth, Scanner, Shared Data Access

// --- Conversão automática para MAIÚSCULAS em todos os campos de texto ---
(function () {
    const SKIP_TYPES = new Set([
        'password', 'email', 'url', 'number', 'date', 'datetime-local',
        'time', 'month', 'week', 'file', 'color', 'range', 'hidden',
        'checkbox', 'radio'
    ]);
    function forceUppercase(el) {
        if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
        if (el.readOnly || el.disabled || el.dataset?.noUppercase === 'true') return;
        const type = (el.type || 'text').toLowerCase();
        if (SKIP_TYPES.has(type)) return;
        const val = el.value;
        if (!val) return;
        const upper = val.toUpperCase();
        if (val === upper) return;
        let start = null, end = null;
        try { start = el.selectionStart; end = el.selectionEnd; } catch (_) { }
        el.value = upper;
        if (start !== null && end !== null) {
            try { el.setSelectionRange(start, end); } catch (_) { }
        }
    }
    document.addEventListener('input', (e) => {
        if (e.isComposing) return;
        forceUppercase(e.target);
    }, true);
    document.addEventListener('compositionend', (e) => forceUppercase(e.target), true);
    document.addEventListener('change', (e) => forceUppercase(e.target), true);
})();

const COLETOR_VERSION = '3.23.33';

// ===== Auth Check =====
document.addEventListener('DOMContentLoaded', async () => {

    // Usa sessão real do ParreiraAuth (compartilhada com o WMS)
    if (typeof ParreiraAuth === 'undefined' || !ParreiraAuth.isLogado()) {
        window.location.href = 'login.html';
        return;
    }

    // Garante inicialização do Firebase App (auth.js usa lazy init) antes de qualquer chamada Auth/Firestore
    try { if (window.ParreiraAuth?.getDB) window.ParreiraAuth.getDB(); } catch (e) { }
    try { if (window.ParreiraAuth?.ensureAuth) await window.ParreiraAuth.ensureAuth(); } catch (e) { }

    // Aguarda Firebase Auth restaurar a sessão anônima do IndexedDB.
    // Sem isso, WmsStore faz chamadas Firestore com request.auth=null
    // e as regras de segurança bloqueiam tudo.
    try {
        await new Promise((resolve) => {
            const unsub = firebase.auth().onAuthStateChanged(user => {
                unsub();
                if (user) {
                    resolve(); // Sessão anônima já ativa
                } else {
                    // Re-autentica anonimamente se a sessão expirou
                    firebase.auth().signInAnonymously()
                        .then(resolve)
                        .catch(resolve); // Continua mesmo em erro (rede offline etc.)
                }
            });
        });
    } catch (e) {
        console.warn('[COLETOR] Firebase Auth wait failed:', e.message);
    }

    const sessao = ParreiraAuth.getSessao();
    const nome = sessao.nome || sessao.login || 'OP';
    const initials = nome.substring(0, 2).toUpperCase();

    const badge = document.getElementById('userBadge');
    if (badge) badge.textContent = initials;

    // Mantém compatibilidade com código legado que lê logged_user
    localStorage.setItem('logged_user', JSON.stringify({
        name: sessao.nome,
        login: sessao.login,
        role: sessao.role,
        pin: sessao.pin || '',
        tenantId: sessao.tenantId
    }));

    // Carrega configuração ERP do Firestore para o Coletor
    try {
        const tenantId = sessao.tenantId || 'centralpecas';
        const _ts = (window.getTenantSuffix ? window.getTenantSuffix() : `_${tenantId}`);
        const db = firebase.firestore();
        const [erpDoc, wmsIntDoc] = await Promise.all([
            db.doc(`tenants/${tenantId}/erp_config/settings`).get().catch(() => null),
            db.collection('tenants').doc(tenantId).collection('wms_config').doc('integration').get().catch(() => null)
        ]);

        let intConfig = null;
        if (wmsIntDoc && wmsIntDoc.exists && wmsIntDoc.data()?.filialAtiva?.empId) {
            // v3.21.139: filial ativa definida pela gerência (WMS → Configurações → Integração) tem prioridade
            const wd = wmsIntDoc.data();
            const fa = wd.filialAtiva;
            intConfig = {
                connectorId: 'maxdata',
                connectorConfig: {
                    baseUrl: wd.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: Number(fa.empId),
                    terminal: fa.terminal || wd.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: Number(fa.conferidorId || 0)
                },
                filialAtiva: fa,
                updatedAt: wd.updatedAt || new Date().toISOString()
            };
        } else if (erpDoc && erpDoc.exists && erpDoc.data()?.enabled) {
            const ed = erpDoc.data();
            intConfig = {
                connectorId: ed.provider || 'maxdata',
                connectorConfig: {
                    baseUrl: ed.apiUrl || ed.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: ed.empId || 1,
                    terminal: ed.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: ed.conferidorId || 0
                },
                updatedAt: ed.updatedAt || new Date().toISOString()
            };
        } else if (wmsIntDoc && wmsIntDoc.exists) {
            const wd = wmsIntDoc.data();
            intConfig = {
                connectorId: wd.connectorId || 'maxdata',
                connectorConfig: {
                    baseUrl: wd.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: wd.empId || 1,
                    terminal: wd.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: wd.conferidorId || 0
                },
                updatedAt: wd.updatedAt || new Date().toISOString()
            };
        } else if (tenantId && tenantId.startsWith('centralpecas')) {
            intConfig = {
                connectorId: 'maxdata',
                connectorConfig: {
                    baseUrl: 'http://rds.skytins.com.br:8720/v2',
                    empId: 1,
                    terminal: '364F64E6539974C1D75C8A46C14B2D3D'
                },
                updatedAt: new Date().toISOString()
            };
        }
        if (intConfig) {
            localStorage.setItem('wms_integration_config' + _ts, JSON.stringify(intConfig));
            console.log('📦 [COLETOR] Configuração ERP inicializada com sucesso:', intConfig.connectorId);
            if (window.WmsFilial) {
                if (typeof window.WmsFilial.resolverFilialDoUsuario === 'function') window.WmsFilial.resolverFilialDoUsuario();
                window.WmsFilial.renderBadge();
            }
        }
    } catch (e) {
        console.warn('⚠️ [COLETOR] Falha ao sincronizar config ERP:', e.message);
    }

    // Carrega configuração ERP do Firestore para o Coletor
    try {
        const tenantId = sessao.tenantId || 'centralpecas';
        const _ts = (window.getTenantSuffix ? window.getTenantSuffix() : `_${tenantId}`);
        const db = firebase.firestore();
        const [erpDoc, wmsIntDoc] = await Promise.all([
            db.doc(`tenants/${tenantId}/erp_config/settings`).get().catch(() => null),
            db.collection('tenants').doc(tenantId).collection('wms_config').doc('integration').get().catch(() => null)
        ]);

        let intConfig = null;
        if (wmsIntDoc && wmsIntDoc.exists && wmsIntDoc.data()?.filialAtiva?.empId) {
            // v3.21.139: filial ativa definida pela gerência (WMS → Configurações → Integração) tem prioridade
            const wd = wmsIntDoc.data();
            const fa = wd.filialAtiva;
            intConfig = {
                connectorId: 'maxdata',
                connectorConfig: {
                    baseUrl: wd.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: Number(fa.empId),
                    terminal: fa.terminal || wd.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: Number(fa.conferidorId || 0)
                },
                filialAtiva: fa,
                updatedAt: wd.updatedAt || new Date().toISOString()
            };
        } else if (erpDoc && erpDoc.exists && erpDoc.data()?.enabled) {
            const ed = erpDoc.data();
            intConfig = {
                connectorId: ed.provider || 'maxdata',
                connectorConfig: {
                    baseUrl: ed.apiUrl || ed.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: ed.empId || 1,
                    terminal: ed.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: ed.conferidorId || 0
                },
                updatedAt: ed.updatedAt || new Date().toISOString()
            };
        } else if (wmsIntDoc && wmsIntDoc.exists) {
            const wd = wmsIntDoc.data();
            intConfig = {
                connectorId: wd.connectorId || 'maxdata',
                connectorConfig: {
                    baseUrl: wd.baseUrl || 'http://rds.skytins.com.br:8720/v2',
                    empId: wd.empId || 1,
                    terminal: wd.terminal || '364F64E6539974C1D75C8A46C14B2D3D',
                    conferidorId: wd.conferidorId || 0
                },
                updatedAt: wd.updatedAt || new Date().toISOString()
            };
        } else if (tenantId && tenantId.startsWith('centralpecas')) {
            intConfig = {
                connectorId: 'maxdata',
                connectorConfig: {
                    baseUrl: 'http://rds.skytins.com.br:8720/v2',
                    empId: 1,
                    terminal: '364F64E6539974C1D75C8A46C14B2D3D'
                },
                updatedAt: new Date().toISOString()
            };
        }
        if (intConfig) {
            localStorage.setItem('wms_integration_config' + _ts, JSON.stringify(intConfig));
            console.log('📦 [COLETOR] Configuração ERP inicializada com sucesso:', intConfig.connectorId);
            if (window.WmsFilial) {
                if (typeof window.WmsFilial.resolverFilialDoUsuario === 'function') window.WmsFilial.resolverFilialDoUsuario();
                window.WmsFilial.renderBadge();
            }
        }
    } catch (e) {
        console.warn('⚠️ [COLETOR] Falha ao sincronizar config ERP:', e.message);
    }

    updateHomeStats();

    // Exibe versão no badge da home (lê do version.json para refletir deploys automaticamente)
    // Exibe versão no badge da home e controla o banner de atualização
    fetch('./version.json?t=' + Date.now())
        .then(r => r.json())
        .then(v => {
            const servVer = v.version || COLETOR_VERSION;
            const el = document.getElementById('coletor-version-badge');
            if (el) el.textContent = `WMS Coletor v${servVer} ⚙️`;
            const banner = document.getElementById('coletor-update-banner');
            if (banner) {
                // Banner só aparece se houver versão mais nova no servidor do que o código em execução
                if (servVer && servVer !== COLETOR_VERSION) {
                    banner.style.display = 'flex';
                    const elTop = document.getElementById('coletor-top-v-badge');
                    if (elTop) elTop.textContent = `v${servVer}`;
                } else {
                    banner.style.display = 'none'; // Já está na versão mais recente!
                }
            }
        })
        .catch(() => {
            const el = document.getElementById('coletor-version-badge');
            if (el) el.textContent = `WMS Coletor v${COLETOR_VERSION} ⚙️`;
            const banner = document.getElementById('coletor-update-banner');
            if (banner) banner.style.display = 'none';
        });

    // Sincroniza endereços e catálogo ERP da filial em background para validações no Coletor
    const _syncColetorBases = async () => {
        try {
            if (window.WmsStore && typeof window.WmsStore.sincronizarEnderecos === 'function') {
                await window.WmsStore.sincronizarEnderecos();
                if (typeof updateHomeStats === 'function') updateHomeStats();
            }
            if (window.WmsErpCatalog && typeof window.WmsErpCatalog.hidratarNuvem === 'function') {
                await window.WmsErpCatalog.hidratarNuvem();
            }
        } catch (_) { }
    };
    setTimeout(_syncColetorBases, 400);
    window.addEventListener('wms-filial-changed', _syncColetorBases);
});


// ===== Navigation =====
let currentScreen = 'home';

window.navigateTo = navigateTo;
function navigateTo(screenId) {
    // Hide all screens
    document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));

    // Show target
    const target = document.getElementById(`screen-${screenId}`);
    if (target) {
        target.classList.add('active');
        currentScreen = screenId;

        // Init custom screens
        if (screenId === 'conferir' && window.initConferirScreen) window.initConferirScreen(target);
        if (screenId === 'config' && window.initConfigScreen) window.initConfigScreen(target);
        if (screenId === 'recebimento' && window.initConferenciaItensScreen) window.initConferenciaItensScreen(target);
        if (screenId === 'armazenar' && window.initArmazenagemScreen) window.initArmazenagemScreen(target);
        if (screenId === 'inventario') {
            if (window.ColetorInventario && window.ColetorInventario.render) {
                window.ColetorInventario.render(target);
            } else if (window.initInventarioScreen) {
                window.initInventarioScreen(target);
            }
        }

        // Inject placeholder content if screen is empty
        if (target.innerHTML.trim() === '' && screenId !== 'home') {
            injectPlaceholder(screenId, target);
        }

        // Update bottom nav
        document.querySelectorAll('.nav-tab').forEach(tab => tab.classList.remove('active'));
        const tabs = document.querySelectorAll('.nav-tab');
        const tabMap = ['home', 'conferir', 'recebimento', 'armazenar', 'separar', 'inventario', 'config'];
        const idx = tabMap.indexOf(screenId);
        if (idx >= 0 && tabs[idx]) tabs[idx].classList.add('active');

        // Update top bar title
        const titles = {
            home: 'WMS Coletor',
            conferir: 'Recebimento Docas',
            recebimento: 'Conferência de Carga',
            armazenar: 'Armazenagem',
            separar: 'Separação',
            inventario: 'Inventário',
            config: 'Parâmetros'
        };
        document.getElementById('screenTitle').textContent = titles[screenId] || 'WMS Coletor';

        // Show/hide scanner bar (hide on home)
        document.getElementById('scannerBar').style.display = screenId === 'home' ? 'none' : 'flex';

        // Focus scanner input automatically
        if (screenId !== 'home') {
            setTimeout(() => {
                const input = document.getElementById('scannerInput');
                if (input) input.focus();
            }, 200);
        }

        // Dispatch Event for modules
        document.dispatchEvent(new CustomEvent('navigateTo', { detail: { screen: screenId } }));
    }
}

// ===== Placeholder Injection =====
function injectPlaceholder(screenId, container) {
    const icons = {
        recebimento: 'move_to_inbox',
        armazenar: 'system_update_alt',
        separar: 'shopping_basket',
        inventario: 'inventory_2'
    };
    const labels = {
        recebimento: 'Conferência de Produtos',
        armazenar: 'Armazenagem',
        separar: 'Separação',
        inventario: 'Inventário'
    };

    container.innerHTML = `
        <div class="screen-placeholder">
            <span class="material-icons-round">${icons[screenId] || 'info'}</span>
            <h3 style="margin-bottom:0.5rem;">${labels[screenId] || screenId}</h3>
            <p style="font-size:0.85rem;">Tela vazia (aguardando bip).</p>
        </div>
    `;
}

// ===== Scanner =====
function processScan(overrideCode) {
    const input = document.getElementById('scannerInput');
    let code = (typeof overrideCode === 'string' ? overrideCode : (input ? input.value : '')).trim();
    if (!code) return;

    // Se for URL SEFAZ ou tiver 44 dígitos contínuos, extrai a chave NF-e limpa
    const match44 = code.match(/\d{44}/);
    const clean44 = match44 ? match44[0] : code.replace(/\D/g, '');
    const isChaveNfe = clean44.length === 44;

    console.log(`⚡ [SCAN] Screen: ${currentScreen}, Code: ${code} (isChaveNfe: ${isChaveNfe})`);

    // Dispatch to active screen handler
    switch (currentScreen) {
        case 'conferir':
        case 'recebimento':
            // Se for chave NF de 44 dígitos ou se a conferência de itens não estiver aberta na tela, busca NF
            if (isChaveNfe || (clean44.length >= 1 && clean44.length <= 9 && !window._confRecAtivo && !window._recNovaNF)) {
                if (window.handleScanConferir) {
                    window.handleScanConferir(isChaveNfe ? clean44 : code);
                } else if (window.handleScanRecebimento) {
                    window.handleScanRecebimento(isChaveNfe ? clean44 : code);
                }
            } else {
                // Conferência de itens por SKU/EAN
                if (window.handleScanConferenciaItens) {
                    window.handleScanConferenciaItens(code);
                } else if (window.handleScanConferir) {
                    window.handleScanConferir(code);
                }
            }
            break;
        case 'armazenar':
            if (window.handleScanArmazenar) window.handleScanArmazenar(code);
            break;
        case 'separar':
            if (window.handleScanSeparar) window.handleScanSeparar(code);
            break;
        case 'inventario':
            if (window.handleScanInventario) window.handleScanInventario(code);
            break;
    }

    // Clear input for next scan
    if (input) {
        input.value = '';
        input.focus();
    }
}

// Handle Enter key on scanner input + Escape para fechar camera
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && document.activeElement?.id === 'scannerInput') {
        e.preventDefault();
        processScan();
    }
    if (e.key === 'Escape') {
        const camModal = document.getElementById('cameraScannerModal');
        if (camModal) { e.preventDefault(); window.stopCameraScanner && window.stopCameraScanner(); }
    }
});

// ===== Home Stats =====
function updateHomeStats() {
    const rawLocs = JSON.parse(localStorage.getItem('wms_mock_data' + ((window.getBranchSuffix ? window.getBranchSuffix() : window.getTenantSuffix ? window.getTenantSuffix() : ''))) || '[]');
    const locations = Array.isArray(rawLocs) ? rawLocs : (rawLocs.addresses || []);

    const el = (id) => document.getElementById(id);
    if (el('statEnderecos')) el('statEnderecos').textContent = locations.length;
    if (el('statOcupados')) el('statOcupados').textContent = locations.filter(l => l.status === 'OCUPADO').length;

    // Badges assíncronas do WmsStore (Firestore) com fallback
    if (window.WmsStore && window.WmsStore.listarRecebimentos) {
        WmsStore.listarRecebimentos({ status: 'AGUARDANDO_CONFERENCIA' }).then(recs => {
            const count = recs.length;
            if (el('badgeConferir')) {
                el('badgeConferir').textContent = count;
                el('badgeConferir').style.display = count > 0 ? 'inline-block' : 'none';
            }
        }).catch(() => { });

        WmsStore.listarRecebimentos({ status: 'CONFERENCIA_ITENS_PENDENTE' }).then(confRecs => {
            const count = confRecs.length;
            if (el('badgeReceber')) {
                el('badgeReceber').textContent = count;
                el('badgeReceber').style.display = count > 0 ? 'flex' : 'none';
            }
            if (el('statPendentes')) el('statPendentes').textContent = count;
        }).catch(() => { });

        if (window.WmsStore.listarPutaway) {
            WmsStore.listarPutaway({ status: 'PENDENTE' }).then(tasks => {
                const count = tasks.length;
                if (el('badgeArmazenar')) {
                    el('badgeArmazenar').textContent = count;
                    el('badgeArmazenar').style.display = count > 0 ? 'inline-block' : 'none';
                }
            }).catch(() => { });
        }
    } else {
        const receipts = JSON.parse(localStorage.getItem('wms_receipts') || '[]');
        if (el('statPendentes')) el('statPendentes').textContent = receipts.filter(r => r.status === 'AGUARDANDO').length;

        const confReceipts = JSON.parse(localStorage.getItem('wms_receipts_v2') || '[]');
        const confPending = confReceipts.filter(r => r.status === 'AGUARDANDO_CONFERENCIA').length;
        if (el('badgeConferir')) {
            el('badgeConferir').textContent = confPending;
            el('badgeConferir').style.display = confPending > 0 ? 'inline-block' : 'none';
        }

        const pendingReceipts = receipts.filter(r => r.status === 'AGUARDANDO' || r.status === 'CONFERENCIA').length;
        if (el('badgeReceber')) {
            el('badgeReceber').textContent = pendingReceipts;
            el('badgeReceber').style.display = pendingReceipts > 0 ? 'flex' : 'none';
        }
    }
}

// ===== Shared Data Helpers =====
window.wmsData = {
    getLocations: () => {
        const raw = JSON.parse(localStorage.getItem('wms_mock_data' + ((window.getBranchSuffix ? window.getBranchSuffix() : window.getTenantSuffix ? window.getTenantSuffix() : ''))) || '[]');
        return Array.isArray(raw) ? raw : (raw.addresses || []);
    },
    saveLocations: (data) => {
        const suf = window.getTenantSuffix ? window.getTenantSuffix() : '';
        const addrs = Array.isArray(data) ? data : (data && Array.isArray(data.addresses) ? data.addresses : []);
        localStorage.setItem('wms_mock_data' + suf, JSON.stringify(addrs));
    },
    getReceipts: () => JSON.parse(localStorage.getItem('wms_receipts') || '[]'),
    saveReceipts: (data) => localStorage.setItem('wms_receipts', JSON.stringify(data)),
    findLocation: (id) => {
        const locs = window.wmsData.getLocations();
        return locs.find(l => (l.id || l.address) === id);
    }
};

// ===== Feedback Manager Industrial =====
window.Feedback = {
    audioCtx: null,

    _getAudioCtx: function () {
        if (!this.audioCtx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.audioCtx = new AudioCtx();
        }
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
        }
        return this.audioCtx;
    },

    beep: function (type = 'success') {
        try {
            const ctx = this._getAudioCtx();
            if (!ctx) return;

            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);

            if (type === 'success') {
                // Tom duplo agudo industrial (alta penetração sonora em galpão)
                osc.type = 'sine';
                osc.frequency.setValueAtTime(1400, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + 0.08);
                gain.gain.setValueAtTime(0.25, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.12);
            } else if (type === 'warning') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(800, ctx.currentTime);
                gain.gain.setValueAtTime(0.25, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.18);
            } else {
                // Alerta grave e dissonante de erro / bloqueio
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(280, ctx.currentTime);
                osc.frequency.setValueAtTime(160, ctx.currentTime + 0.12);
                gain.gain.setValueAtTime(0.35, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.35);
            }
        } catch (_) { }
    },

    vibrateSuccess: function () {
        if (navigator.vibrate) navigator.vibrate([80]);
    },

    vibrateWarning: function () {
        if (navigator.vibrate) navigator.vibrate([100, 80, 100]);
    },

    vibrateError: function () {
        if (navigator.vibrate) navigator.vibrate([300, 100, 300, 100, 400]);
    },

    flash: function (type = 'success') {
        const isSuccess = type === 'success';
        const color = isSuccess ? '#10b981' : '#ef4444';

        const div = document.createElement('div');
        div.className = `flash-${type}`;
        div.style.cssText = `position:fixed; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index:99999; box-shadow: inset 0 0 0 8px ${color}; background: ${isSuccess ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.15)'}; transition: opacity 0.3s;`;
        document.body.appendChild(div);
        setTimeout(() => {
            div.style.opacity = '0';
            setTimeout(() => div.remove(), 250);
        }, 200);

        if (isSuccess) this.vibrateSuccess();
        else this.vibrateError();
    }
};

// ===== GS1-128 & Industrial Barcode Parser =====
window.WmsBarcodeParser = {
    parse: function (raw) {
        if (!raw) return { raw: '', sku: '', isGs1: false };
        let str = String(raw).trim();

        // 1. Limpeza de caracteres invisíveis e prefixos de scanner
        str = str.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');

        // 2. Chave NF-e (44 dígitos)
        if (/^\d{44}$/.test(str)) {
            return {
                raw: str,
                tipo: 'NFE_CHAVE',
                chave: str,
                nfNumero: String(parseInt(str.substring(25, 34), 10)),
                isGs1: false
            };
        }

        // 3. GS1-128 com parênteses: (01)07891234567890(10)LOTE123(17)261231(21)SER12345
        const result = {
            raw: str,
            sku: str,
            gtin: null,
            lote: null,
            validade: null,
            serial: null,
            peso: null,
            isGs1: false
        };

        if (str.includes('(') && str.includes(')')) {
            result.isGs1 = true;
            const aiRegex = /\((\d{2,4})\)([^\(]+)/g;
            let match;
            while ((match = aiRegex.exec(str)) !== null) {
                const ai = match[1];
                const val = match[2].trim();
                if (ai === '01') { result.gtin = val; result.sku = val; }
                else if (ai === '10') { result.lote = val; }
                else if (ai === '17') {
                    if (val.length === 6) {
                        result.validade = `20${val.substring(0, 2)}-${val.substring(2, 4)}-${val.substring(4, 6)}`;
                    } else {
                        result.validade = val;
                    }
                }
                else if (ai === '21') { result.serial = val; }
                else if (ai.startsWith('310')) {
                    const decimals = parseInt(ai[3], 10) || 2;
                    result.peso = (parseFloat(val) / Math.pow(10, decimals)).toFixed(2);
                }
            }
            return result;
        }

        // 4. DUN-14 (14 dígitos)
        if (/^\d{14}$/.test(str)) {
            result.isGs1 = true;
            result.gtin = str;
            result.sku = str;
            return result;
        }

        // 5. EAN-13 (13 dígitos)
        if (/^\d{13}$/.test(str)) {
            result.gtin = str;
            result.sku = str;
            return result;
        }

        return result;
    }
};

// ===== Zebra DataWedge & Laser / Bluetooth Fast Cadence Listener =====
(function initLaserCadence() {
    let keyBuffer = '';
    let lastKeyTime = 0;

    window.addEventListener('keydown', function (e) {
        const now = Date.now();
        const interval = now - lastKeyTime;
        lastKeyTime = now;

        if (e.key === 'Enter') {
            // Aceita cadência de coletores industriais e scanners Bluetooth em Android (até 240ms por caractere)
            if (keyBuffer.length >= 3 && interval < 240) {
                const scannedCode = keyBuffer.trim();
                keyBuffer = '';
                console.log(`⚡ [Laser / Bluetooth] Bipagem capturada em cadência: ${scannedCode}`);

                const parsed = window.WmsBarcodeParser.parse(scannedCode);
                if (window.Feedback) {
                    window.Feedback.vibrateSuccess();
                    window.Feedback.beep('success');
                }

                if (typeof window.currentScanCallback === 'function') {
                    window.currentScanCallback(parsed.sku || parsed.raw, parsed);
                } else {
                    const scInput = document.getElementById('scannerInput');
                    if (scInput) scInput.value = parsed.raw || scannedCode;
                    const activeInput = document.activeElement;
                    if (activeInput && activeInput.tagName === 'INPUT' && activeInput.id !== 'scannerInput') {
                        activeInput.value = parsed.raw || scannedCode;
                        activeInput.dispatchEvent(new Event('input', { bubbles: true }));
                        activeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                    } else {
                        processScan(parsed.raw || scannedCode);
                    }
                    window.dispatchEvent(new CustomEvent('wms:barcode-scanned', { detail: parsed }));
                }
            } else {
                keyBuffer = '';
            }
            return;
        }

        if (e.key.length === 1) {
            if (interval > 280) {
                keyBuffer = e.key;
            } else {
                keyBuffer += e.key;
            }
        }
    });

    // Suporte universal a Colar (Paste) em celulares Android e Desktop
    window.addEventListener('paste', function (e) {
        const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        if (!pasted) return;
        const match44 = pasted.match(/\d{44}/);
        if (match44) {
            const chave44 = match44[0];
            console.log('📋 [PASTE] Chave NF-e 44 dígitos detectada via colar:', chave44);
            const buscaInp = document.getElementById('coletor-busca-nf-input');
            if (buscaInp) buscaInp.value = chave44;
            const scInput = document.getElementById('scannerInput');
            if (scInput) scInput.value = chave44;

            if (window.Feedback) {
                window.Feedback.vibrateSuccess();
                window.Feedback.beep('success');
            }

            if (currentScreen === 'conferir' && window.handleScanConferir) {
                window.handleScanConferir(chave44);
            } else if (currentScreen === 'recebimento' && window.handleScanRecebimento) {
                window.handleScanRecebimento(chave44);
            } else {
                processScan(chave44);
            }
        }
    });

    window.addEventListener('message', function (event) {
        if (!event.data) return;
        const data = event.data;
        const barcode = data['com.symbol.datawedge.data_string'] || data.barcode || data.scanData;
        if (barcode) {
            console.log(`🦓 [Zebra DataWedge] Broadcast recebido: ${barcode}`);
            const parsed = window.WmsBarcodeParser.parse(barcode);
            if (window.Feedback) {
                window.Feedback.vibrateSuccess();
                window.Feedback.beep('success');
            }
            if (typeof window.currentScanCallback === 'function') {
                window.currentScanCallback(parsed.sku || parsed.raw, parsed);
            } else {
                const scInput = document.getElementById('scannerInput');
                if (scInput) scInput.value = parsed.raw || barcode;
                const activeInput = document.activeElement;
                if (activeInput && activeInput.tagName === 'INPUT' && activeInput.id !== 'scannerInput') {
                    activeInput.value = parsed.raw || barcode;
                    activeInput.dispatchEvent(new Event('input', { bubbles: true }));
                    activeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                } else {
                    processScan(parsed.raw || barcode);
                }
                window.dispatchEvent(new CustomEvent('wms:barcode-scanned', { detail: parsed }));
            }
        }
    });
})();


// ===================================
// LEITOR DE CÂMERA ROBUSTO (MOBILE / WEBCAM)
// ===================================
window._cameraScannerInstance = null;
window._cameraTargetInputId = null;
window._cameraDevicesList = [];
window._cameraCurrentIndex = 0;

window.startCameraScanner = function (targetInputId = null) {
    if ((!targetInputId || targetInputId === 'scannerInput') && typeof currentScreen !== 'undefined' && currentScreen === 'inventario') {
        if (document.getElementById('inv-endereco-inp')) targetInputId = 'inv-endereco-inp';
        else if (document.getElementById('inv-produto-inp')) targetInputId = 'inv-produto-inp';
    }
    window._cameraTargetInputId = targetInputId;

    // Orientação contextual da câmera (Inventário, Endereço, Produto, Recebimento NF-e)
    const tid = String(targetInputId || '');
    const isInvEnd = tid === 'inv-endereco-inp' || tid === 'put-endereco-input';
    const isInvProd = tid === 'inv-produto-inp' || tid === 'inputScanPicking';
    const isNfe = tid === 'coletor-busca-nf-input' || tid === 'rec-chave-inp';
    const camCtx = isInvEnd
        ? {
            titulo: tid === 'put-endereco-input' ? 'Leitor de Endereço (Armazenagem)' : 'Leitor de Endereço (Inventário)',
            texto: 'Aponte para o <strong>QR Code</strong> ou <strong>Código de Barras</strong> da etiqueta do endereço.',
            dica: '💡 Dica: Bipe a etiqueta do endereço (ex.: P.OA.1.2) ou toque em Digitar.',
            promptMsg: 'Digite o código do endereço (ex: P.OA.1.2):'
        }
        : isInvProd
            ? {
                titulo: tid === 'inputScanPicking' ? 'Leitor de Produto (Separação)' : 'Leitor de Produto (Inventário)',
                texto: 'Aponte para o <strong>Código de Barras (EAN / DUN-14)</strong> ou <strong>QR Code</strong> do produto.',
                dica: '💡 Dica: Aceita código unitário, múltiplo ou Caixa Master cadastrada.',
                promptMsg: 'Digite o SKU, Ref. Fabricante ou código de barras do produto:'
            }
            : isNfe
                ? {
                    titulo: 'Leitor de Código de Barras / NF-e',
                    texto: 'Aponte para o <strong>Código de Barras (44 dígitos)</strong> ou <strong>QR Code da NF-e</strong>.',
                    dica: '💡 Dica: Em celulares, você pode ler tanto o código longo quanto o QR Code da DANFE.',
                    promptMsg: 'Digite ou cole os 44 dígitos da Chave da NF-e ou o número da NF:'
                }
                : {
                    titulo: 'Leitor de Código de Barras / QR Code',
                    texto: 'Aponte para o <strong>Código de Barras</strong> do produto, endereço ou <strong>QR Code</strong>.',
                    dica: '💡 Dica: Posicione o código dentro da área iluminada sobre a linha vermelha.',
                    promptMsg: 'Digite ou cole o código lido (SKU, EAN, endereço ou chave):'
                };
    window._cameraPromptMsg = camCtx.promptMsg;

    // Remove qualquer modal pré-existente para não acumular nem travar
    let existingModal = document.getElementById('cameraScannerModal');
    if (existingModal) {
        try { existingModal.remove(); } catch (_) { }
    }

    let modal = document.getElementById('cameraScannerModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'cameraScannerModal';
        modal.innerHTML = `
            <div style="width:100%;max-width:480px;display:flex;justify-content:space-between;align-items:center;padding:.5rem 0;">
                <span style="font-weight:700;font-size:1rem;display:flex;align-items:center;gap:.4rem;">
                    <span class="material-icons-round" style="color:#0ea5e9;">photo_camera</span>
                    ${camCtx.titulo}
                </span>
                <button onclick="stopCameraScanner()" style="background:rgba(255,255,255,.15);border:none;color:white;width:36px;height:36px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;">
                    <span class="material-icons-round">close</span>
                </button>
            </div>

            <div style="width:100%;max-width:440px;position:relative;border-radius:12px;overflow:hidden;border:2px solid rgba(14,165,233,.6);box-shadow:0 0 30px rgba(14,165,233,.25);background:#000;">
                <div id="cameraScannerReader" style="width:100%;min-height:280px;background:#000;"></div>
                <div style="position:absolute;top:50%;left:4%;right:4%;height:2px;background:#ef4444;box-shadow:0 0 12px #ef4444;z-index:10;pointer-events:none;"></div>
                <div id="cameraStatusBadge" style="position:absolute;bottom:8px;left:8px;right:8px;text-align:center;font-size:.72rem;background:rgba(0,0,0,.65);padding:4px 8px;border-radius:6px;color:#93c5fd;z-index:11;">
                    Iniciando câmera...
                </div>
            </div>

            <div style="width:100%;max-width:480px;text-align:center;padding:.5rem 0;">
                <p style="font-size:.82rem;color:#94a3b8;margin-bottom:1rem;line-height:1.35;">
                    ${camCtx.texto}<br>
                    <span style="font-size:.74rem;color:#38bdf8;">${camCtx.dica}</span>
                </p>
                <div style="display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap;">
                    <button id="btnSwitchCamera" onclick="cycleCameraDevice()" style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);color:white;padding:.55rem .9rem;border-radius:20px;font-size:.8rem;font-weight:600;display:flex;align-items:center;gap:.35rem;cursor:pointer;">
                        <span class="material-icons-round" style="font-size:1.05rem;color:#38bdf8;">cameraswitch</span> Trocar Lente
                    </button>
                    <button id="btnTorchToggle" onclick="toggleCameraTorch()" style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);color:white;padding:.55rem .9rem;border-radius:20px;font-size:.8rem;font-weight:600;display:flex;align-items:center;gap:.35rem;cursor:pointer;">
                        <span class="material-icons-round" style="font-size:1.05rem;color:#f59e0b;">flash_on</span> Lanterna
                    </button>
                    <button onclick="promptManualChaveInput()" style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);color:white;padding:.55rem .9rem;border-radius:20px;font-size:.8rem;font-weight:600;display:flex;align-items:center;gap:.35rem;cursor:pointer;">
                        <span class="material-icons-round" style="font-size:1.05rem;color:#a855f7;">edit</span> Digitar
                    </button>
                    <button onclick="stopCameraScanner()" style="background:#ef4444;border:none;color:white;padding:.55rem 1.1rem;border-radius:20px;font-size:.8rem;font-weight:700;cursor:pointer;">
                        Cancelar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    modal.style.display = 'flex';

    if (typeof Html5Qrcode === 'undefined') {
        _updateCameraStatus('Carregando biblioteca do leitor...');
        _loadScriptWithFallback([
            'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
            'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
        ]).then(() => {
            if (typeof Html5Qrcode !== 'undefined') {
                _initCameraInstance();
            } else {
                _exibirErroPermissao({ name: 'LoadError' });
            }
        }).catch(() => {
            _exibirErroPermissao({ name: 'NetworkError' });
        });
        return;
    }

    _initCameraInstance();
};

function _loadScriptWithFallback(urls) {
    return new Promise((resolve, reject) => {
        let idx = 0;
        function tryNext() {
            if (typeof Html5Qrcode !== 'undefined') { resolve(); return; }
            if (idx >= urls.length) { reject(new Error('Falha ao carregar leitor')); return; }
            const s = document.createElement('script');
            s.src = urls[idx++];
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => tryNext();
            document.head.appendChild(s);
        }
        tryNext();
    });
}

function _updateCameraStatus(text) {
    const b = document.getElementById('cameraStatusBadge');
    if (b) b.textContent = text;
}

async function _initCameraInstance(preferredDeviceId) {
    if (window._cameraInitTimeout) {
        clearTimeout(window._cameraInitTimeout);
        window._cameraInitTimeout = null;
    }
    if (window._nativeBarcodeTimer) {
        clearInterval(window._nativeBarcodeTimer);
        window._nativeBarcodeTimer = null;
    }

    // Aguarda eventual encerramento assíncrono anterior (máx 1.5s) para liberar a câmera no Android
    if (window._cameraStoppingPromise) {
        try {
            await Promise.race([
                window._cameraStoppingPromise,
                new Promise(r => setTimeout(r, 1500))
            ]);
        } catch (_) { }
        window._cameraStoppingPromise = null;
    }

    // Aguarda encerramento de instância anterior antes de abrir novo stream no Android
    if (window._cameraScannerInstance) {
        try {
            if (window._cameraScannerInstance.isScanning) {
                await window._cameraScannerInstance.stop();
            }
            window._cameraScannerInstance.clear();
        } catch (_) { }
        window._cameraScannerInstance = null;
    }

    const readerEl = document.getElementById('cameraScannerReader');
    if (readerEl) {
        readerEl.querySelectorAll('video').forEach(v => {
            try {
                if (v.srcObject && v.srcObject.getTracks) {
                    v.srcObject.getTracks().forEach(t => t.stop());
                }
                v.srcObject = null;
            } catch (_) { }
        });
        readerEl.innerHTML = '';
    }

    const isEnderecoTarget = window._cameraTargetInputId === 'inv-endereco-inp' || window._cameraTargetInputId === 'put-endereco-input';

    // Modo Full-HD Nativo direto para Endereços (evita trava de 640x480 do Html5Qrcode)
    if (isEnderecoTarget && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        _updateCameraStatus('Acessando câmera em Full HD...');
        try {
            const videoConstraints = preferredDeviceId
                ? { deviceId: { exact: preferredDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, focusMode: { ideal: 'continuous' } }
                : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, focusMode: { ideal: 'continuous' } };
            const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });

            if (!document.getElementById('cameraScannerModal')) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }

            const videoElem = document.createElement('video');
            videoElem.id = 'nativeCameraVideo';
            videoElem.setAttribute('autoplay', 'true');
            videoElem.setAttribute('playsinline', 'true');
            videoElem.setAttribute('webkit-playsinline', 'true');
            videoElem.muted = true;
            videoElem.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
            videoElem.srcObject = stream;
            if (readerEl) readerEl.appendChild(videoElem);
            await videoElem.play().catch(() => { });

            // Atualiza lista de câmeras disponíveis para o botão Trocar Lente (prioriza câmeras traseiras)
            navigator.mediaDevices.enumerateDevices().then(all => {
                const vids = all.filter(d => d.kind === 'videoinput').map(d => ({ id: d.deviceId, label: d.label }));
                const rear = vids.filter(d => !/front|frontal|user|selfie/i.test(d.label || ''));
                const ordered = rear.length ? rear : vids;
                if (ordered.length) window._cameraDevicesList = ordered;
            }).catch(() => { });

            _onCameraStartedSuccess();
            return;
        } catch (nativeErr) {
            console.warn('[Camera] Modo HD direto falhou:', nativeErr);
            if (preferredDeviceId && nativeErr?.name !== 'NotAllowedError' && nativeErr?.name !== 'PermissionDeniedError') {
                showToast('Lente indisponível, voltando para câmera padrão...', 'warning');
                _initCameraInstance();
                return;
            }
            if (nativeErr?.name === 'NotAllowedError' || nativeErr?.name === 'PermissionDeniedError') {
                _exibirErroPermissao(nativeErr);
                return;
            }
        }
    }

    if (typeof Html5Qrcode === 'undefined') {
        _exibirErroPermissao({ name: 'LoadError' });
        return;
    }

    const formats1d2d = (typeof Html5QrcodeSupportedFormats !== 'undefined') ? [
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.CODE_93,
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.DATA_MATRIX,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.ITF
    ] : undefined;

    const createScanner = () => {
        const opts = {
            experimentalFeatures: {
                useBarCodeDetectorIfSupported: !isEnderecoTarget
            },
            verbose: false
        };
        if (formats1d2d) opts.formatsToSupport = formats1d2d;
        return new Html5Qrcode("cameraScannerReader", opts);
    };

    const html5QrCode = createScanner();
    window._cameraScannerInstance = html5QrCode;

    const config = {
        fps: 20,
        qrbox: function (viewfinderWidth, viewfinderHeight) {
            const w = isEnderecoTarget
                ? Math.floor(viewfinderWidth * 0.96)
                : Math.floor(Math.min(viewfinderWidth * 0.92, 360));
            const h = isEnderecoTarget
                ? Math.floor(Math.min(viewfinderHeight * 0.36, 130))
                : Math.floor(Math.min(viewfinderHeight * 0.6, 220));
            return { width: Math.max(w, 220), height: Math.max(h, 100) };
        }
    };

    _updateCameraStatus('Acessando câmera...');

    let started = false;
    window._cameraInitTimeout = setTimeout(async () => {
        if (started) return;
        _updateCameraStatus('Câmera demorando, tentando dispositivo direto...');
        try {
            const devs = await Promise.race([
                Html5Qrcode.getCameras(),
                new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout getCameras')), 3500))
            ]);
            if (!started && devs && devs.length) {
                try { if (html5QrCode.isScanning) await html5QrCode.stop(); } catch (_) { }
                try { html5QrCode.clear(); } catch (_) { }
                if (readerEl) readerEl.innerHTML = '';
                const fallbackQr = createScanner();
                window._cameraScannerInstance = fallbackQr;
                const back = devs.find(d => /back|rear|traseira|environment/i.test(d.label)) || devs[devs.length - 1];
                await fallbackQr.start(back.id, config, (txt) => onCameraCodeDetected(txt), () => { });
                started = true;
                _onCameraStartedSuccess();
            }
        } catch (te) {
            if (!started) _exibirErroPermissao(te);
        }
    }, 5500);

    const onDecodedGuard = (decodedText) => {
        const clean = (decodedText || '').trim();
        if (isEnderecoTarget && /^\d{8,}$/.test(clean)) return;
        onCameraCodeDetected(clean);
    };

    try {
        await html5QrCode.start(
            preferredDeviceId ? preferredDeviceId : { facingMode: "environment" },
            config,
            onDecodedGuard,
            () => { }
        );
        started = true;
        clearTimeout(window._cameraInitTimeout);
        _onCameraStartedSuccess();
        Html5Qrcode.getCameras().then(devs => {
            if (devs && devs.length) window._cameraDevicesList = devs;
        }).catch(() => { });
    } catch (err) {
        if (started) return;
        console.warn('[Camera] Falha facingMode environment:', err);
        const errName = err?.name || '';
        if (errName !== 'NotAllowedError' && errName !== 'PermissionDeniedError') {
            _updateCameraStatus('Tentando câmera alternativa...');
            try {
                const devs = await Html5Qrcode.getCameras().catch(() => []);
                const target = (devs && devs.length) ? devs[devs.length - 1].id : { facingMode: "user" };
                await html5QrCode.start(
                    target,
                    config,
                    onDecodedGuard,
                    () => { }
                );
                started = true;
                clearTimeout(window._cameraInitTimeout);
                _onCameraStartedSuccess();
            } catch (e2) {
                clearTimeout(window._cameraInitTimeout);
                _exibirErroPermissao(e2);
            }
        } else {
            clearTimeout(window._cameraInitTimeout);
            _exibirErroPermissao(err);
        }
    }
}

function _exibirErroPermissao(err) {
    const errName = err?.name || '';

    // Fecha o modal IMEDIATAMENTE (sem alert() bloqueante que impedia o X de funcionar)
    stopCameraScanner();

    let msg = 'Nao foi possivel acessar a camera.';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        msg = '\u26a0 Camera bloqueada. Va em Configuracoes do navegador > Permissoes > Camera > Permitir, e tente novamente.';
    } else if (errName) {
        msg = '\u26a0 Erro na camera (' + errName + '). Verifique se outro app esta usando a camera.';
    }

    // Toast nao-bloqueante em vez de alert()
    const t = document.createElement('div');
    t.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#1e293b;color:#f87171;border:1px solid #ef4444;padding:.75rem 1.2rem;border-radius:12px;font-size:.85rem;z-index:999999;max-width:90vw;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.5);line-height:1.4;';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => { try { t.remove(); } catch (_) { } }, 7000);
}

function _startNativeBarcodeLoop(videoElem, isEndereco) {
    if (window._nativeBarcodeTimer) {
        clearInterval(window._nativeBarcodeTimer);
        window._nativeBarcodeTimer = null;
    }
    if (!videoElem) return;

    let detector = null;
    if (typeof window.BarcodeDetector !== 'undefined') {
        try {
            detector = new window.BarcodeDetector({
                formats: ['code_128', 'code_39', 'code_93', 'codabar', 'ean_13', 'ean_8', 'itf', 'qr_code', 'data_matrix']
            });
        } catch (_) {
            try { detector = new window.BarcodeDetector(); } catch (_2) { detector = null; }
        }
    }

    const hasQuagga = typeof window.Quagga !== 'undefined' && typeof window.Quagga.decodeSingle === 'function';
    if (!detector && !hasQuagga) return;

    const offCanvas = document.createElement('canvas');
    const offCtx = offCanvas.getContext('2d');
    let lastQuaggaCode = '';
    let lastQuaggaAt = 0;
    let busy = false;
    let resShown = false;

    window._nativeBarcodeTimer = setInterval(async () => {
        if (busy || !document.getElementById('cameraScannerModal')) return;
        if (videoElem.readyState < 2 || !videoElem.videoWidth || !videoElem.videoHeight) return;
        const hasQuaggaNow = typeof window.Quagga !== 'undefined' && typeof window.Quagga.decodeSingle === 'function';
        if (!resShown && isEndereco) {
            resShown = true;
            _updateCameraStatus(`Centralize o endereço (${videoElem.videoWidth}×${videoElem.videoHeight}${hasQuaggaNow ? ' • Q2' : ''})`);
        }
        busy = true;
        try {
            // 1. Tenta BarcodeDetector nativo (se disponível)
            if (detector) {
                const codes = await detector.detect(videoElem);
                if (codes && codes.length) {
                    const cx = videoElem.videoWidth / 2;
                    const cy = videoElem.videoHeight / 2;
                    const sorted = [...codes].sort((a, b) => {
                        if (isEndereco) {
                            const aEan = /^\d{8,}$/.test((a.rawValue || '').trim()) ? 1 : 0;
                            const bEan = /^\d{8,}$/.test((b.rawValue || '').trim()) ? 1 : 0;
                            if (aEan !== bEan) return aEan - bEan;
                        }
                        const ba = a.boundingBox || { x: cx, y: cy, width: 0, height: 0 };
                        const bb = b.boundingBox || { x: cx, y: cy, width: 0, height: 0 };
                        const da = Math.hypot((ba.x + ba.width / 2) - cx, (ba.y + ba.height / 2) - cy);
                        const db = Math.hypot((bb.x + bb.width / 2) - cx, (bb.y + bb.height / 2) - cy);
                        return da - db;
                    });
                    const pick = sorted.find(c => c.rawValue && (!isEndereco || !/^\d{8,}$/.test(c.rawValue.trim())));
                    if (pick && pick.rawValue) {
                        clearInterval(window._nativeBarcodeTimer);
                        window._nativeBarcodeTimer = null;
                        onCameraCodeDetected(pick.rawValue);
                        return;
                    }
                }
            }

            // 2. Faixa central justa ao redor da linha vermelha (preserva 1080p sem ruído da prateleira)
            if (offCtx && (hasQuaggaNow || typeof Html5Qrcode !== 'undefined')) {
                const vw = videoElem.videoWidth;
                const vh = videoElem.videoHeight;
                const cropY = isEndereco ? Math.floor(vh * 0.34) : Math.floor(vh * 0.15);
                const cropH = isEndereco ? Math.floor(vh * 0.32) : Math.floor(vh * 0.70);
                offCanvas.width = vw;
                offCanvas.height = cropH;
                offCtx.drawImage(videoElem, 0, cropY, vw, cropH, 0, 0, vw, cropH);

                // 2a. ZXing TRY_HARDER via Html5Qrcode.scanFile na faixa 1080p recortada
                if (typeof Html5Qrcode !== 'undefined' && offCanvas.toBlob) {
                    try {
                        if (!window._zxingFileScanner) {
                            let tmpDiv = document.getElementById('zxing-tmp-hidden');
                            if (!tmpDiv) {
                                tmpDiv = document.createElement('div');
                                tmpDiv.id = 'zxing-tmp-hidden';
                                tmpDiv.style.display = 'none';
                                document.body.appendChild(tmpDiv);
                            }
                            window._zxingFileScanner = new Html5Qrcode('zxing-tmp-hidden', {
                                experimentalFeatures: { useBarCodeDetectorIfSupported: false },
                                verbose: false
                            });
                        }
                        const blob = await new Promise(r => offCanvas.toBlob(r, 'image/jpeg', 0.95));
                        if (blob) {
                            const file = new File([blob], 'frame.jpg', { type: 'image/jpeg' });
                            const zCode = await window._zxingFileScanner.scanFile(file, false).catch(() => '');
                            const cleanZ = (zCode || '').trim();
                            if (cleanZ && (!isEndereco || !/^\d{8,}$/.test(cleanZ))) {
                                clearInterval(window._nativeBarcodeTimer);
                                window._nativeBarcodeTimer = null;
                                onCameraCodeDetected(cleanZ);
                                return;
                            }
                        }
                    } catch (_) { }
                }

                // 2b. Quagga2 especialista 1D (Code 128 / Code 39) em resolução total (halfSample: false)
                if (hasQuaggaNow) {
                    const dataUrl = offCanvas.toDataURL('image/jpeg', 0.94);
                    await new Promise(resolve => {
                        window.Quagga.decodeSingle({
                            src: dataUrl,
                            numOfWorkers: 0,
                            locate: true,
                            locator: { patchSize: 'medium', halfSample: false },
                            inputStream: { size: vw },
                            decoder: {
                                readers: isEndereco
                                    ? ['code_128_reader', 'code_39_reader', 'code_93_reader']
                                    : ['ean_reader', 'ean_8_reader', 'code_128_reader', 'code_39_reader', 'i2of5_reader']
                            }
                        }, function (res) {
                            const code = (res && res.codeResult && res.codeResult.code) ? res.codeResult.code.trim() : '';
                            if (code && code.length >= 3 && (!isEndereco || !/^\d{8,}$/.test(code))) {
                                const now = Date.now();
                                const errs = (res.codeResult.decodedCodes || []).filter(d => typeof d.error === 'number').map(d => d.error);
                                const avgErr = errs.length ? errs.reduce((s, e) => s + e, 0) / errs.length : 1;
                                // Exige 2 leituras idênticas seguidas com erro baixo para evitar falsos positivos
                                if (avgErr < 0.15 && code === lastQuaggaCode && (now - lastQuaggaAt) < 1800) {
                                    clearInterval(window._nativeBarcodeTimer);
                                    window._nativeBarcodeTimer = null;
                                    onCameraCodeDetected(code);
                                } else if (avgErr < 0.18) {
                                    lastQuaggaCode = code;
                                    lastQuaggaAt = now;
                                }
                            }
                            resolve();
                        });
                    });
                }
            }
        } catch (_) { }
        finally { busy = false; }
    }, 260);
}

function _onCameraStartedSuccess() {
    const isEndereco = window._cameraTargetInputId === 'inv-endereco-inp' || window._cameraTargetInputId === 'put-endereco-input';
    _updateCameraStatus(isEndereco
        ? 'Centralize a etiqueta do ENDEREÇO na linha vermelha'
        : 'Câmera ativa — centralize o código na linha vermelha');
    // Forçar atributos essenciais de reprodução + foco contínuo HD + leitor nativo paralelo
    setTimeout(() => {
        const videoElem = document.querySelector('#cameraScannerReader video');
        if (videoElem) {
            videoElem.setAttribute('playsinline', 'true');
            videoElem.setAttribute('webkit-playsinline', 'true');
            videoElem.style.width = '100%';
            videoElem.style.height = '100%';
            videoElem.style.objectFit = 'cover';
            videoElem.style.display = 'block';
            videoElem.play().catch(() => { });
            try {
                const track = videoElem.srcObject?.getVideoTracks?.()[0];
                if (track && track.applyConstraints) {
                    track.applyConstraints({
                        width: { ideal: 1280 },
                        height: { ideal: 720 },
                        advanced: [{ focusMode: 'continuous' }]
                    }).catch(() => { });
                }
            } catch (_) { }
            _startNativeBarcodeLoop(videoElem, isEndereco);
        }
    }, 150);
}

window.cycleCameraDevice = async function () {
    if ((!window._cameraDevicesList || window._cameraDevicesList.length <= 1) && navigator.mediaDevices?.enumerateDevices) {
        try {
            const all = await navigator.mediaDevices.enumerateDevices();
            window._cameraDevicesList = all.filter(d => d.kind === 'videoinput').map(d => ({ id: d.deviceId, label: d.label }));
        } catch (_) { }
    }
    if (!window._cameraDevicesList || window._cameraDevicesList.length <= 1) {
        showToast('Este dispositivo possui apenas 1 câmera disponível.', 'info');
        return;
    }
    window._cameraCurrentIndex = ((window._cameraCurrentIndex || 0) + 1) % window._cameraDevicesList.length;
    const nextDev = window._cameraDevicesList[window._cameraCurrentIndex];
    _updateCameraStatus(`Alternando para: ${nextDev.label || 'Lente ' + (window._cameraCurrentIndex + 1)}...`);
    _initCameraInstance(nextDev.id);
};

window.autoOpenCamera = function (targetInputId, delayMs = 220) {
    if (window._skipAutoCam) {
        window._skipAutoCam = false;
        return;
    }
    if (document.getElementById('cameraScannerModal')) return;
    clearTimeout(window._autoCamTimer);
    window._autoCamTimer = setTimeout(() => {
        if (window._skipAutoCam) { window._skipAutoCam = false; return; }
        if (document.getElementById('cameraScannerModal')) return;
        const el = targetInputId ? document.getElementById(targetInputId) : null;
        if (targetInputId && !el) return;
        startCameraScanner(targetInputId || 'scannerInput');
    }, delayMs);
};

window.promptManualChaveInput = function () {
    const tid = window._cameraTargetInputId;
    window._skipAutoCam = true;
    setTimeout(() => { window._skipAutoCam = false; }, 800);
    stopCameraScanner();
    if (tid) {
        setTimeout(() => {
            const inp = document.getElementById(tid);
            if (inp) { inp.focus(); inp.select?.(); }
        }, 120);
        return;
    }
    const raw = prompt(window._cameraPromptMsg || 'Digite ou cole o código:');
    if (raw && raw.trim()) {
        onCameraCodeDetected(raw.trim());
    }
};

window.stopCameraScanner = function () {
    if (window._cameraInitTimeout) {
        clearTimeout(window._cameraInitTimeout);
        window._cameraInitTimeout = null;
    }
    if (window._nativeBarcodeTimer) {
        clearInterval(window._nativeBarcodeTimer);
        window._nativeBarcodeTimer = null;
    }

    // 1. Libera tracks de vídeo imediatamente e fecha o modal (síncrono)
    const modal = document.getElementById('cameraScannerModal');
    if (modal) {
        modal.querySelectorAll('video').forEach(v => {
            try {
                if (v.srcObject && v.srcObject.getTracks) {
                    v.srcObject.getTracks().forEach(t => t.stop());
                }
                v.srcObject = null;
            } catch (_) { }
        });
        modal.classList.add('hidden');
        modal.style.cssText += ';display:none!important;pointer-events:none!important;';
        try { modal.remove(); } catch (_) { }
    }

    // 2. Para o scanner em background e registra promise para próxima abertura aguardar se necessário
    const inst = window._cameraScannerInstance;
    window._cameraScannerInstance = null;
    if (inst) {
        window._cameraStoppingPromise = new Promise(resolve => {
            setTimeout(() => {
                try {
                    if (inst.isScanning) {
                        inst.stop().catch(() => { }).finally(() => {
                            try { inst.clear(); } catch (_) { }
                            resolve();
                        });
                    } else {
                        try { inst.clear(); } catch (_) { }
                        resolve();
                    }
                } catch (_) { resolve(); }
            }, 0);
        });
    }
};

window.onCameraCodeDetected = function (rawCode) {
    if (window.Feedback) {
        window.Feedback.beep('success');
        window.Feedback.flash('success');
    }
    stopCameraScanner();

    let cleanCode = (rawCode || '').trim();

    // 1. Suporte a QR Code da SEFAZ (extrair os 44 dígitos da URL da NF-e) ou código de barras direto
    const match44 = cleanCode.match(/\d{44}/) || cleanCode.match(/\d{44}/);
    if (match44) {
        cleanCode = match44[0];
    } else {
        const numericOnly = cleanCode.replace(/\D/g, '');
        if (numericOnly.length === 44) {
            cleanCode = numericOnly;
        }
    }

    const targetId = window._cameraTargetInputId;
    if (targetId) {
        const inp = document.getElementById(targetId);
        if (inp) {
            inp.value = cleanCode;
            if (targetId === 'rec-chave-inp') {
                if (typeof recMascaraChave === 'function') recMascaraChave(inp);
                if (window.recConsultarChaveManual) window.recConsultarChaveManual();
            } else if (targetId === 'coletor-busca-nf-input') {
                if (window.consultarNfColetorManual) window.consultarNfColetorManual();
            } else if (targetId === 'inputScanPicking' && typeof window.currentScanCallback === 'function') {
                window.currentScanCallback(cleanCode);
            } else if (targetId === 'scannerInput') {
                processScan();
            } else {
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            }
            return;
        }
    }

    const scInput = document.getElementById('scannerInput');
    if (scInput) scInput.value = cleanCode;

    if (currentScreen === 'conferir' && window.handleScanConferir) {
        window.handleScanConferir(cleanCode);
    } else if (currentScreen === 'recebimento' && window.handleScanRecebimento) {
        window.handleScanRecebimento(cleanCode);
    } else {
        processScan();
    }
};

window.toggleCameraTorch = function () {
    try {
        const videoElem = document.querySelector('#cameraScannerReader video');
        const track = videoElem?.srcObject?.getVideoTracks?.()[0]
            || (window._cameraScannerInstance?.getRunningTrack ? window._cameraScannerInstance.getRunningTrack() : null);
        if (track && track.getCapabilities && track.getCapabilities().torch) {
            const current = !!(track.getSettings && track.getSettings().torch);
            track.applyConstraints({ advanced: [{ torch: !current }] }).then(() => {
                const btn = document.getElementById('btnTorchToggle');
                if (btn) btn.style.background = !current ? 'rgba(245,158,11,.35)' : 'rgba(255,255,255,.12)';
            }).catch(() => {
                showToast('Não foi possível acionar a lanterna nesta lente.', 'warning');
            });
        } else {
            showToast('Lanterna não disponível nesta lente. Tente trocar de lente.', 'warning');
        }
    } catch (e) { console.warn('Torch error:', e); }
};

// force deploy


// Alias para garantir que bipagem de câmera ou scanner funcione na conferência
window.handleScanRecebimento = function (code) {
    const raw = (code || '').trim();
    const match44 = raw.match(/\d{44}/);
    if (match44 && !window._confSessao?.ativo && window.handleScanConferir) {
        window.handleScanConferir(match44[0]);
    } else if (window.handleScanConferenciaItens) {
        window.handleScanConferenciaItens(raw);
    } else if (window.handleScanConferir) {
        window.handleScanConferir(raw);
    }
};


window.initInventarioScreen = function (target) {
    const el = target || document.getElementById('screen-inventario');
    if (window.ColetorInventario && window.ColetorInventario.render) {
        window.ColetorInventario.render(el);
    }
};
