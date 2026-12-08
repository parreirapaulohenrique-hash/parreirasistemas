// =============================================================
// WmsFilial — Filial ativa do WMS (parâmetro GERENCIAL)
// -------------------------------------------------------------
// • As filiais ficam em Cadastros → Filial (wms_cadastros.filiais),
//   com os campos do ERP: empIdErp, terminalErp, conferidorIdErp.
// • A filial ativa (empId + terminal usados no MaxData) é definida
//   SOMENTE por perfil gerencial (supervisor/admin/master) em
//   Configurações → Integração. Operador e Coletor apenas visualizam
//   (badge somente leitura no cabeçalho).
// • Fonte oficial: Firestore tenants/{t}/wms_config/integration
//   (campo filialAtiva). Um listener em tempo real propaga a troca
//   para todos os computadores e coletores do tenant.
// • Cadastro de filiais espelhado em tenants/{t}/wms_config/filiais.
// Usado pelo WMS Desktop e pelo WMS Coletor.
// =============================================================
window.WmsFilial = (function () {
    'use strict';

    const ROLES_GERENCIAIS = ['supervisor', 'admin', 'master', 'gerente', 'manager'];
    const CAD_KEY          = 'wms_cadastros';
    const DEFAULT_BASE_URL = 'http://rds.skytins.com.br:8720/v2';
    let _unsubInt   = null;
    let _lastPushed = null;

    // ─── Sessão / tenant ────────────────────────────────────────
    function _sessao() {
        try { if (window.ParreiraAuth && ParreiraAuth.getSessao) return ParreiraAuth.getSessao() || {}; } catch (_) {}
        try { return JSON.parse(localStorage.getItem('logged_user') || '{}'); } catch (_) { return {}; }
    }
    function isGerente() {
        return ROLES_GERENCIAIS.includes(String(_sessao().role || '').toLowerCase());
    }
    function _tenantId() {
        const s = _sessao();
        let t = s.tenantId || s.tenant;
        if (!t) {
            try { const p = JSON.parse(sessionStorage.getItem('parreira_session') || 'null'); t = p?.tenantId || p?.tenant; } catch (_) {}
        }
        if (!t) {
            const m = location.pathname.match(/\/wms(?:-coletor)?\/([^\/]+)/);
            if (m && !/\.html?$/i.test(m[1])) t = m[1];
        }
        return t ? String(t).replace('_hml', '') : null;
    }
    function _icKey() {
        if (window.getTenantSuffix && window.getTenantSuffix()) return 'wms_integration_config' + window.getTenantSuffix();
        return 'wms_integration_config_' + (_tenantId() || 'centralpecas');
    }
    function _readIc() {
        try { return JSON.parse(localStorage.getItem(_icKey()) || '{}'); } catch (_) { return {}; }
    }
    function _db() {
        return (typeof firebase !== 'undefined' && firebase.firestore) ? firebase.firestore() : null;
    }
    function _cfgDoc(docId) {
        const db = _db(); const t = _tenantId();
        return (db && t) ? db.collection('tenants').doc(t).collection('wms_config').doc(docId) : null;
    }
    const _esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ─── Filiais (cadastro) ─────────────────────────────────────
    function _readCad() {
        try { return JSON.parse(localStorage.getItem(CAD_KEY) || '{}'); } catch (_) { return {}; }
    }
    function getFiliais() {
        const d = _readCad();
        return Array.isArray(d.filiais) ? d.filiais : [];
    }
    /** Filiais ativas com vínculo ao ERP (empId informado), filtradas pelas filiais liberadas do usuário se houver restrição. */
    function getFiliaisErp() {
        return getFiliais().filter(f => f.ativo !== false && Number(f.empIdErp) > 0);
    }
    function getFiliaisPermitidas() {
        const todas = getFiliaisErp();
        const perm = _sessao().filiaisPermitidas;
        if (Array.isArray(perm) && perm.length > 0) {
            return todas.filter(f => perm.includes(Number(f.empIdErp)));
        }
        return todas;
    }

    /** Espelha o cadastro de filiais no Firestore (chamado por saveCadastroData). */
    async function pushFiliais(items) {
        const list = Array.isArray(items) ? items : getFiliais();
        const json = JSON.stringify(list);
        if (json === _lastPushed) return;
        _lastPushed = json;
        const ref = _cfgDoc('filiais');
        if (!ref) return;
        try {
            await ref.set({ items: JSON.parse(json), updatedAt: new Date().toISOString(), updatedBy: _sessao().nome || _sessao().login || '' });
        } catch (e) {
            _lastPushed = null;
            console.warn('[WmsFilial] Falha ao enviar filiais ao Firestore:', e.message);
        }
    }

    /** Traz o cadastro de filiais do Firestore quando o local está vazio ou desatualizado. */
    async function hidratarFiliais() {
        const ref = _cfgDoc('filiais');
        if (!ref) return false;
        try {
            const snap = await ref.get();
            if (!snap.exists) {
                if (getFiliais().length) pushFiliais(getFiliais()); // primeiro dispositivo: sobe o que tem
                return false;
            }
            const remote = snap.data() || {};
            if (!Array.isArray(remote.items)) return false;
            const metaKey = 'wms_filiais_sync_at_' + (_tenantId() || '');
            const localAt = localStorage.getItem(metaKey) || '';
            const local   = getFiliais();
            if (!local.length || (remote.updatedAt && remote.updatedAt > localAt)) {
                const cad = _readCad();
                cad.filiais = remote.items;
                localStorage.setItem(CAD_KEY, JSON.stringify(cad));
                localStorage.setItem(metaKey, remote.updatedAt || new Date().toISOString());
                _lastPushed = JSON.stringify(remote.items);
                return true;
            }
        } catch (e) {
            console.warn('[WmsFilial] hidratarFiliais falhou:', e.message);
        }
        return false;
    }

    // ─── Filial ativa ───────────────────────────────────────────
    function getAtiva() {
        const ic = _readIc();
        if (ic.filialAtiva && ic.filialAtiva.empId) return ic.filialAtiva;
        const cc = ic.connectorConfig || {};
        if (cc.empId) return { id: null, codigo: '', nome: '', empId: Number(cc.empId), terminal: cc.terminal || '', legado: true };
        return null;
    }
    function rotulo(f) {
        if (!f) return 'Filial não definida';
        const nome = [f.codigo, f.nome].filter(Boolean).join(' - ');
        return nome ? `${nome} (empId ${f.empId})` : `empId ${f.empId} (sem cadastro)`;
    }
    /** Retorna o empId ativo (padrão 1). */
    function getEmpId() {
        const f = getAtiva();
        const n = Number(f?.empId || (_readIc().connectorConfig || {}).empId || 1);
        return n > 0 ? n : 1;
    }
    /** Sufixo por filial: '' para Matriz (empId 1, preserva dados atuais) ou '_empN' para demais filiais. */
    function getEmpSuffix() {
        const id = getEmpId();
        return id > 1 ? `_emp${id}` : '';
    }

    /** Aplica a filial ativa localmente (sem checar perfil) — usado pelo listener/hidratação. */
    function _aplicarLocal(filialAtiva, extra = {}) {
        const ic = _readIc();
        const cc = { ...(ic.connectorConfig || {}) };
        const mudouCredencial = Number(cc.empId) !== Number(filialAtiva.empId) || String(cc.terminal || '') !== String(filialAtiva.terminal || '');
        cc.empId        = Number(filialAtiva.empId);
        cc.terminal     = String(filialAtiva.terminal || cc.terminal || '').trim();
        cc.conferidorId = Number(filialAtiva.conferidorId || 0);
        cc.baseUrl      = extra.baseUrl || cc.baseUrl || DEFAULT_BASE_URL;
        if (mudouCredencial) delete cc._maxdataToken;
        const novo = { ...ic, connectorId: 'maxdata', connectorConfig: cc, filialAtiva, updatedAt: extra.updatedAt || new Date().toISOString() };
        localStorage.setItem(_icKey(), JSON.stringify(novo));
        if (window.WmsIntegration && typeof window.WmsIntegration.init === 'function') {
            try { window.WmsIntegration.init(novo); } catch (_) {}
        }
        renderBadge();
        try { window.dispatchEvent(new CustomEvent('wms-filial-changed', { detail: filialAtiva })); } catch (_) {}
        return mudouCredencial;
    }

    /** Define a filial ativa (SOMENTE perfil gerencial). Se o usuário tem filiais cadastradas na conta, aplica na sessão/estação sem atropelar outra loja. */
    async function aplicar(filialId, opts = {}) {
        if (!isGerente()) throw new Error('Somente Supervisor ou Administrador pode alterar a filial ativa.');
        const permitidas = getFiliaisPermitidas();
        const f = getFiliais().find(x => x.id === filialId);
        if (!f) throw new Error('Filial não encontrada no cadastro.');
        const empId = Number(f.empIdErp);
        if (!empId) throw new Error(`A filial "${f.nome}" não tem o ID Empresa ERP (empId) cadastrado.`);
        if (permitidas.length > 0 && !permitidas.some(p => Number(p.empIdErp) === empId)) {
            throw new Error(`Seu usuário não tem acesso liberado à filial "${f.nome}" (empId ${empId}).`);
        }
        const ccAtual  = _readIc().connectorConfig || {};
        const terminal = String(f.terminalErp || ccAtual.terminal || '').trim();
        if (!terminal) throw new Error(`A filial "${f.nome}" não tem o Terminal MaxData cadastrado.`);

        const s = _sessao();
        const filialAtiva = {
            id: f.id, codigo: f.codigo || '', nome: f.nome || '',
            empId, terminal, conferidorId: Number(f.conferidorIdErp || 0),
            definidoPor: s.nome || s.login || '', definidoEm: new Date().toISOString(),
            origem: opts.apenasLocal ? 'sessao_usuario' : 'gerencial'
        };
        const baseUrl   = ccAtual.baseUrl || DEFAULT_BASE_URL;
        const updatedAt = new Date().toISOString();

        if (!opts.apenasLocal) {
            const ref = _cfgDoc('integration');
            if (ref) {
                await ref.set({
                    connectorId: 'maxdata', baseUrl, empId, terminal,
                    conferidorId: filialAtiva.conferidorId, filialAtiva,
                    updatedAt, updatedBy: filialAtiva.definidoPor
                }, { merge: true });
            }
            const db = _db(); const t = _tenantId();
            if (db && t) {
                db.doc(`tenants/${t}/erp_config/settings`).set({
                    empId, terminal, updatedAt, updatedBy: filialAtiva.definidoPor
                }, { merge: true }).catch(e => console.warn('[WmsFilial] sync erp_config:', e.message));
            }
        }
        const empInp  = document.getElementById('erpEmpId');
        const termInp = document.getElementById('erpTerminal');
        if (empInp)  empInp.value  = empId;
        if (termInp) termInp.value = terminal;
        _aplicarLocal(filialAtiva, { baseUrl, updatedAt });
        return filialAtiva;
    }

    /** Aplica automaticamente a Filial Padrão do usuário logado (se definida), sem sobrescrever outras lojas. */
    function resolverFilialDoUsuario() {
        const s = _sessao();
        const empPref = Number(s?.filialPadraoEmpId || 0)
            || (Array.isArray(s?.filiaisPermitidas) && s.filiaisPermitidas.length === 1 ? Number(s.filiaisPermitidas[0]) : 0);
        if (!empPref) return false;
        const f = getFiliaisErp().find(x => Number(x.empIdErp) === empPref);
        const ccAtual = _readIc().connectorConfig || {};
        const fa = f
            ? {
                id: f.id, codigo: f.codigo || '', nome: f.nome || '',
                empId: empPref,
                terminal: String(f.terminalErp || ccAtual.terminal || '').trim(),
                conferidorId: Number(f.conferidorIdErp || 0),
                definidoPor: s.nome || s.login || 'Usuário',
                definidoEm: new Date().toISOString(),
                origem: 'usuario_padrao'
              }
            : {
                id: null, codigo: '', nome: `Filial ${empPref}`,
                empId: empPref,
                terminal: String(ccAtual.terminal || '364F64E6539974C1D75C8A46C14B2D3D').trim(),
                conferidorId: 0,
                definidoPor: s.nome || s.login || 'Usuário',
                definidoEm: new Date().toISOString(),
                origem: 'usuario_padrao'
              };
        _aplicarLocal(fa);
        return true;
    }

    /** Testa a autenticação MaxData de uma filial do cadastro (não grava token). */
    async function testar(filialId) {
        const f = getFiliais().find(x => x.id === filialId);
        if (!f) throw new Error('Filial não encontrada.');
        if (!window.WmsMaxdataAuth) throw new Error('Integração MaxData não carregada.');
        const empId    = Number(f.empIdErp);
        const terminal = String(f.terminalErp || (_readIc().connectorConfig || {}).terminal || '').trim();
        if (!empId || !terminal) throw new Error('Informe empId e Terminal no cadastro da filial.');
        await window.WmsMaxdataAuth.getToken(false, { empId, terminal });
        return true;
    }

    /** Listener em tempo real: a troca feita pela gerência chega em todos os dispositivos. */
    function ouvir() {
        if (_unsubInt) return;
        const ref = _cfgDoc('integration');
        if (!ref) return;
        _unsubInt = ref.onSnapshot(snap => {
            if (!snap.exists) return;
            // Se o usuário logado possui Filial Padrão própria, ela prevalece sobre a filial global da empresa
            if (_sessao().filialPadraoEmpId) {
                renderBadge();
                return;
            }
            const d  = snap.data() || {};
            const fa = d.filialAtiva;
            if (!fa || !fa.empId) return;
            const atual = _readIc().filialAtiva || {};
            if (atual.id === fa.id && Number(atual.empId) === Number(fa.empId) &&
                String(atual.terminal || '') === String(fa.terminal || '') &&
                Number(atual.conferidorId || 0) === Number(fa.conferidorId || 0)) {
                renderBadge();
                return;
            }
            const mudou = _aplicarLocal(fa, { baseUrl: d.baseUrl, updatedAt: d.updatedAt });
            console.log(`🏢 [WmsFilial] Filial ativa definida pela gerência: ${rotulo(fa)}`);
            if (mudou && window.WmsMaxdataPoller && typeof window.WmsMaxdataPoller.restore === 'function') {
                try { window.WmsMaxdataPoller.restore(); } catch (_) {}
            }
        }, err => console.warn('[WmsFilial] listener integração:', err.message));
    }

    // ─── UI: badge somente leitura ──────────────────────────────
    function renderBadge() {
        const f   = getAtiva();
        const ok  = !!(f && f.empId && !f.legado);
        const txt = f ? (f.nome || f.codigo || `empId ${f.empId}`) : 'Filial não definida';
        const cor = ok ? '#38bdf8' : '#f59e0b';
        const tip = ok
            ? `Filial ativa: ${rotulo(f)} — definida pela gerência${f.definidoPor ? ' (' + f.definidoPor + ')' : ''}`
            : (f ? `empId ${f.empId} em uso, sem filial cadastrada. A gerência deve definir a filial em Configurações → Integração.`
                 : 'A gerência deve definir a filial em Configurações → Integração.');
        const html = `<span class="material-icons-round" style="font-size:.9rem;">store</span><span>${_esc(txt)}</span>${f ? `<span style="opacity:.7;">· emp ${_esc(f.empId)}</span>` : ''}`;
        const style = `display:inline-flex;align-items:center;gap:.3rem;font-size:.72rem;font-weight:600;padding:3px 9px;border-radius:12px;white-space:nowrap;cursor:default;user-select:none;color:${cor};background:${ok ? 'rgba(14,165,233,.12)' : 'rgba(245,158,11,.12)'};border:1px solid ${ok ? 'rgba(14,165,233,.35)' : 'rgba(245,158,11,.4)'};`;

        let el = document.getElementById('wms-filial-badge');
        if (!el) {
            const syncEl = document.getElementById('wms-sync-status');           // WMS Desktop
            const colEl  = document.querySelector('.top-bar-right');             // WMS Coletor
            if (!syncEl && !colEl) return;
            el = document.createElement('div');
            el.id = 'wms-filial-badge';
            if (syncEl) { syncEl.parentNode.insertBefore(el, syncEl); el.style.marginLeft = 'auto'; syncEl.style.marginLeft = '0'; }
            else colEl.insertBefore(el, colEl.firstChild);
        }
        el.setAttribute('style', style + (el.id && document.getElementById('wms-sync-status') ? 'margin-left:auto;' : ''));
        el.title = tip;
        el.innerHTML = html;
    }

    // ─── UI: painel gerencial (Configurações → Integração) ─────
    function painelHtml() {
        const atual   = getAtiva();
        const filiais = getFiliaisErp();
        const ger     = isGerente();
        const linhas  = filiais.map(f => `
            <tr>
                <td>${_esc(f.codigo)}</td>
                <td>${_esc(f.nome)}</td>
                <td style="text-align:center;font-weight:600;">${_esc(f.empIdErp)}</td>
                <td style="font-family:monospace;font-size:.75rem;">${f.terminalErp ? _esc(String(f.terminalErp).slice(0, 8)) + '…' : '<span style="color:#f59e0b;">padrão</span>'}</td>
                <td style="text-align:center;">${atual && atual.id === f.id ? '<span style="color:#10b981;font-weight:700;">● ATIVA</span>' : '—'}</td>
                <td id="wmsfil-test-${_esc(f.id)}" style="font-size:.75rem;">—</td>
            </tr>`).join('');

        return `
        <div class="card" id="wms-filial-panel" style="margin-bottom:1.5rem;border:1px solid rgba(14,165,233,.35);">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h3 style="font-size:.95rem;font-weight:600;margin:0;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">store</span>
                    Filial Ativa — Parâmetro Gerencial
                </h3>
                <span style="font-size:.75rem;color:${ger ? '#10b981' : '#f59e0b'};font-weight:600;">
                    ${ger ? '🔓 Perfil gerencial' : '🔒 Somente leitura'}
                </span>
            </div>
            <div style="padding:1.25rem;">
                <div style="font-size:.85rem;margin-bottom:1rem;">
                    Filial em uso pelo WMS e por todos os coletores:
                    <strong style="color:${atual && !atual.legado ? '#38bdf8' : '#f59e0b'};">${_esc(rotulo(atual))}</strong>
                    ${atual && atual.definidoPor ? `<span style="color:var(--text-secondary);font-size:.78rem;"> — definida por ${_esc(atual.definidoPor)} em ${new Date(atual.definidoEm).toLocaleString('pt-BR')}</span>` : ''}
                </div>
                ${filiais.length === 0 ? `
                <div style="padding:.85rem;border-radius:8px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.35);font-size:.82rem;display:flex;justify-content:space-between;align-items:center;gap:.75rem;flex-wrap:wrap;">
                    <span>Nenhuma filial com vínculo ERP. Cadastre em <strong>Cadastros → Gerais → Filial</strong> os campos <strong>ID Empresa ERP (empId)</strong> e <strong>Terminal MaxData</strong>.</span>
                    ${ger && typeof window.switchView === 'function' ? `<button class="btn btn-primary" style="white-space:nowrap;" onclick="switchView('cad-filial')"><span class="material-icons-round" style="font-size:1rem;">store</span> Cadastrar Filiais</button>` : ''}
                </div>` : `
                <div style="overflow-x:auto;margin-bottom:1rem;">
                    <table class="data-table" style="width:100%;font-size:.8rem;">
                        <thead><tr><th>Código</th><th>Filial</th><th style="text-align:center;">empId</th><th>Terminal</th><th style="text-align:center;">Status</th><th>Teste MaxData</th></tr></thead>
                        <tbody>${linhas}</tbody>
                    </table>
                </div>
                ${ger ? `
                <div style="display:flex;gap:.75rem;flex-wrap:wrap;align-items:center;">
                    <select id="wmsFilialSel" class="form-input" style="flex:1;min-width:220px;">
                        ${filiais.map(f => `<option value="${_esc(f.id)}" ${atual && atual.id === f.id ? 'selected' : ''}>${_esc([f.codigo, f.nome].filter(Boolean).join(' - '))} — empId ${_esc(f.empIdErp)}</option>`).join('')}
                    </select>
                    <button class="btn btn-secondary" onclick="WmsFilial.uiTestarTodas()">
                        <span class="material-icons-round" style="font-size:1rem;">wifi</span> Testar Filiais
                    </button>
                    <button class="btn btn-primary" onclick="WmsFilial.uiAplicar()">
                        <span class="material-icons-round" style="font-size:1rem;">check_circle</span> Definir como Filial Ativa
                    </button>
                    ${typeof window.switchView === 'function' ? `<button class="btn btn-secondary" onclick="switchView('cad-filial')" title="Editar cadastro de filiais"><span class="material-icons-round" style="font-size:1rem;">edit</span> Filiais</button>` : ''}
                </div>
                <div style="font-size:.75rem;color:var(--text-secondary);margin-top:.6rem;">
                    A troca vale para todos os computadores e coletores do WMS. Operadores não conseguem alterar.
                </div>` : `
                <div style="font-size:.8rem;color:var(--text-secondary);">
                    🔒 Apenas Supervisor ou Administrador pode alterar a filial ativa.
                </div>`}`}
                ${window.WmsMaxdataPoller && typeof window.WmsMaxdataPoller.getIntervals === 'function' ? (() => {
                    const iv = window.WmsMaxdataPoller.getIntervals();
                    return `
                    <div style="margin-top:1.1rem;padding-top:1rem;border-top:1px solid var(--border-color);">
                        <div style="font-size:.83rem;font-weight:700;margin-bottom:.6rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.5rem;">
                            <span>⏱️ Sincronização Automática por Setor (MaxData)</span>
                            <span style="font-size:.72rem;color:#10b981;">${window.WmsMaxdataPoller.isActive() ? '● Ativo' : '○ Pausado'}</span>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:.65rem;align-items:end;">
                            <div>
                                <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:3px;">Recebimento NF-e (min)</label>
                                <input id="syncSetorEntMin" type="number" min="1" class="form-input" value="${Math.round(iv.entradaSeg / 60)}" ${ger ? '' : 'disabled'}>
                            </div>
                            <div>
                                <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:3px;">Expedição / Pedidos (seg)</label>
                                <input id="syncSetorSaiSeg" type="number" min="5" class="form-input" value="${iv.saidaSeg}" ${ger ? '' : 'disabled'}>
                            </div>
                            <div>
                                <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:3px;">Caixa / Retorno NF-e (seg)</label>
                                <input id="syncSetorFisSeg" type="number" min="5" class="form-input" value="${iv.fiscalSeg}" ${ger ? '' : 'disabled'}>
                            </div>
                            ${ger ? `<button class="btn btn-secondary" onclick="WmsFilial.uiSalvarSyncSetores()">💾 Salvar Frequências</button>` : ''}
                        </div>
                    </div>`;
                })() : ''}
            </div>
        </div>`;
    }

    function uiSalvarSyncSetores() {
        if (!isGerente() || !window.WmsMaxdataPoller) return;
        const entradaSeg = Math.max(1, Number(document.getElementById('syncSetorEntMin')?.value || 5)) * 60;
        const saidaSeg   = Math.max(5, Number(document.getElementById('syncSetorSaiSeg')?.value || 15));
        const fiscalSeg  = Math.max(5, Number(document.getElementById('syncSetorFisSeg')?.value || 15));
        window.WmsMaxdataPoller.setIntervals({ entradaSeg, saidaSeg, fiscalSeg });
        alert(`✅ Frequências salvas!\n• Recebimento: ${Math.round(entradaSeg / 60)} min\n• Expedição/Pedidos: ${saidaSeg}s\n• Caixa/NF-e: ${fiscalSeg}s`);
        renderPainel();
    }

    async function uiTestarTodas() {
        for (const f of getFiliaisErp()) {
            const cell = document.getElementById('wmsfil-test-' + f.id);
            if (cell) cell.innerHTML = '<span style="color:var(--text-secondary);">testando...</span>';
            try {
                await testar(f.id);
                if (cell) cell.innerHTML = '<span style="color:#10b981;font-weight:600;">✅ OK</span>';
            } catch (e) {
                const msg = /403/.test(e.message) ? 'Terminal não cadastrado nesta filial' : e.message;
                if (cell) { cell.innerHTML = `<span style="color:#ef4444;font-weight:600;">❌ ${_esc(msg).slice(0, 80)}</span>`; cell.title = e.message; }
            }
        }
    }

    async function uiAplicar() {
        const sel = document.getElementById('wmsFilialSel');
        if (!sel || !sel.value) return;
        const f = getFiliais().find(x => x.id === sel.value);
        if (!f) return;
        if (!confirm(`Definir "${f.nome}" (empId ${f.empIdErp}) como filial ativa do WMS?\n\nA troca vale para TODOS os computadores e coletores.`)) return;
        try {
            try { await testar(f.id); }
            catch (e) {
                if (!confirm(`⚠️ O teste de conexão com o MaxData falhou para esta filial:\n${e.message}\n\nDefinir mesmo assim?`)) return;
            }
            await aplicar(f.id);
            alert(`✅ Filial ativa: ${rotulo(getAtiva())}`);
            renderPainel();
            if (typeof window.renderCfgIntegracao === 'function') window.renderCfgIntegracao(document.getElementById('view-dynamic'));
        } catch (e) {
            alert('❌ ' + e.message);
        }
    }

    /** Renderiza o painel de Filial Ativa dentro da tela real de Integrações (#view-cfg-integracao) e trava o formulário ERP para não gerentes. */
    function renderPainel() {
        const host = document.getElementById('wms-filial-container');
        if (host) host.innerHTML = painelHtml();
        if (!isGerente()) {
            const erpBox = document.getElementById('erp-config-container');
            if (erpBox) {
                erpBox.querySelectorAll('#erpProvider, #erpApiUrl, #erpEmpId, #erpTerminal, #erpAutoSync, #erpSyncInterval').forEach(el => {
                    el.disabled = true;
                });
                const btnSave = document.getElementById('btnSaveErpConfig');
                if (btnSave) btnSave.style.display = 'none';
            }
        }
    }

    // ─── Inicialização ──────────────────────────────────────────
    let _tentativas = 0;
    async function init() {
        resolverFilialDoUsuario();
        renderBadge();
        renderPainel();
        if (!_db() || !_tenantId()) {
            if (++_tentativas <= 10) setTimeout(init, 2000);
            return;
        }
        if (await hidratarFiliais()) {
            resolverFilialDoUsuario();
            renderBadge();
            renderPainel();
        }
        ouvir();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 1500));
    else setTimeout(init, 1500);

    return {
        isGerente, getFiliais, getFiliaisErp, getFiliaisPermitidas, getAtiva, rotulo, getEmpId, getEmpSuffix,
        aplicar, resolverFilialDoUsuario, testar, pushFiliais, hidratarFiliais, ouvir,
        renderBadge, renderPainel, painelHtml, uiTestarTodas, uiAplicar, uiSalvarSyncSetores, init
    };
})();
