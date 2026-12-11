// WMS Addressing (Locations) Logic

let locationsState = {
    gridData: [],
    viewMode: 'table', // 'grid', 'table', 'map', or 'lateral'
    lateralRua: '',
    lateralLado: 'par',
    tablePage: 0,
    gridPage: 0,
    PAGE_SIZE_TABLE: 100,
    PAGE_SIZE_GRID: 200,
    filters: {},
    _filteredCache: []
};
window.locationsState = locationsState;

// --- Dashboard Stats ---
window.updateDashboardStats = function () {
    const data = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const el = (id) => document.getElementById(id);
    if (el('statTotal')) el('statTotal').textContent = data.length;
    if (el('statLivres')) el('statLivres').textContent = data.filter(x => x.status === 'LIVRE').length;
    if (el('statOcupados')) el('statOcupados').textContent = data.filter(x => x.status === 'OCUPADO').length;
    if (el('statBloqueados')) el('statBloqueados').textContent = data.filter(x => x.status === 'BLOQUEADO').length;
}

// Call stats on page load
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(updateDashboardStats, 200);
});

// =============================================================================
// Configuração Dinâmica de Nomenclatura e Campos de Endereçamento
// Padrão Físico Oficial: Rua, Prédio, Apto (com QR Code + ID)
// Permite ao cliente editar títulos e acrescentar campos adicionais personalizados.
// =============================================================================

window.getEnderecamentoConfig = function () {
    try {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const raw = localStorage.getItem('wms_enderecamento_config' + suf);
        if (raw) return JSON.parse(raw);
    } catch (_) { }
    return {
        labels: {
            rua: 'Rua',
            predio: 'Prédio',
            apto: 'Apto'
        },
        separadores: {
            ruaPredio: '.',
            predioApto: '.',
            aptoDeposito: '.'
        },
        camposCustomizados: [
            { id: 'c_deposito', key: 'deposito', label: 'Depósito', tipo: 'text', naTabela: true, naEtiqueta: false },
            { id: 'c_area', key: 'area', label: 'Área', tipo: 'text', naTabela: true, naEtiqueta: false }
        ]
    };
};

function _getSeparadoresConfig(cfg) {
    const fallback = (cfg && cfg.separador !== undefined && cfg.separador !== null) ? String(cfg.separador) : '.';
    const s = (cfg && cfg.separadores) || {};
    return {
        ruaPredio: (s.ruaPredio !== undefined && s.ruaPredio !== null) ? String(s.ruaPredio) : fallback,
        predioApto: (s.predioApto !== undefined && s.predioApto !== null) ? String(s.predioApto) : fallback,
        aptoDeposito: (s.aptoDeposito !== undefined && s.aptoDeposito !== null) ? String(s.aptoDeposito) : fallback
    };
}

window.saveEnderecamentoConfig = function (cfg) {
    try {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        localStorage.setItem('wms_enderecamento_config' + suf, JSON.stringify(cfg));

        // Também salva dentro do wms_config para redundância
        const wmsCfg = JSON.parse(localStorage.getItem('wms_config' + suf) || '{}');
        wmsCfg.enderecamento = cfg;
        localStorage.setItem('wms_config' + suf, JSON.stringify(wmsCfg));

        // Sincronização assíncrona no Firestore
        if (typeof firebase !== 'undefined' && firebase.firestore) {
            const sess = JSON.parse(sessionStorage.getItem('parreira_session') || '{}');
            const tid = sess.tenantId || sess.tenant || 'centralpecas';
            firebase.firestore().collection('tenants').doc(tid).collection('wms_config').doc('enderecamento')
                .set(cfg, { merge: true }).catch(e => console.warn('[WMS] Sync enderecamento erro:', e));
        }
    } catch (e) {
        console.warn('Erro ao salvar enderecamento_config:', e);
    }
};

// --- Modal de Configuração de Nomenclatura e Campos ---
let _tempCamposCustomizados = [];

window.openCamposConfigModal = function () {
    const cfg = window.getEnderecamentoConfig();
    _tempCamposCustomizados = JSON.parse(JSON.stringify(cfg.camposCustomizados || []));

    const inpRua = document.getElementById('cfgInputLabelRua');
    const inpPredio = document.getElementById('cfgInputLabelPredio');
    const inpApto = document.getElementById('cfgInputLabelApto');
    const seps = _getSeparadoresConfig(cfg);
    const inpSepRP = document.getElementById('cfgSepRuaPredio');
    const inpSepPA = document.getElementById('cfgSepPredioApto');
    const inpSepAD = document.getElementById('cfgSepAptoDeposito');

    if (inpRua) inpRua.value = cfg.labels?.rua || 'Rua';
    if (inpPredio) inpPredio.value = cfg.labels?.predio || 'Prédio';
    if (inpApto) inpApto.value = cfg.labels?.apto || 'Apto';
    if (inpSepRP) inpSepRP.value = seps.ruaPredio;
    if (inpSepPA) inpSepPA.value = seps.predioApto;
    if (inpSepAD) inpSepAD.value = seps.aptoDeposito;

    renderCamposCustomizadosTable();
    atualizarPreviaEtiquetaConfig();
    if (window.atualizarPreviaSeparadoresConfig) window.atualizarPreviaSeparadoresConfig();

    const m = document.getElementById('modalCamposConfig');
    if (m) m.style.display = 'flex';
};

window.closeCamposConfigModal = function () {
    const m = document.getElementById('modalCamposConfig');
    if (m) m.style.display = 'none';
};

window.atualizarPreviaEtiquetaConfig = function () {
    const rVal = (document.getElementById('cfgInputLabelRua')?.value || 'Rua').trim();
    const pVal = (document.getElementById('cfgInputLabelPredio')?.value || 'Prédio').trim();
    const aVal = (document.getElementById('cfgInputLabelApto')?.value || 'Apto').trim();

    const elR = document.getElementById('prevEtqRuaLabel');
    const elP = document.getElementById('prevEtqPredioLabel');
    const elA = document.getElementById('prevEtqAptoLabel');

    if (elR) elR.textContent = (rVal || 'Rua').toUpperCase();
    if (elP) elP.textContent = (pVal || 'Prédio').toUpperCase();
    if (elA) elA.textContent = (aVal || 'Apto').toUpperCase();
    if (window.atualizarPreviaSeparadoresConfig) window.atualizarPreviaSeparadoresConfig();
};

window.setSepConfigInput = function (inputId, val) {
    const el = document.getElementById(inputId);
    if (el) {
        el.value = val;
        window.atualizarPreviaSeparadoresConfig();
    }
};

window.atualizarPreviaSeparadoresConfig = function () {
    const sRP = document.getElementById('cfgSepRuaPredio')?.value ?? '.';
    const sPA = document.getElementById('cfgSepPredioApto')?.value ?? '.';
    const sAD = document.getElementById('cfgSepAptoDeposito')?.value ?? '.';
    const rLbl = (document.getElementById('cfgInputLabelRua')?.value || 'Rua').trim();
    const pLbl = (document.getElementById('cfgInputLabelPredio')?.value || 'Prédio').trim();
    const aLbl = (document.getElementById('cfgInputLabelApto')?.value || 'Apto').trim();
    const lbl1 = document.getElementById('cfgSepLbl1');
    const lbl2 = document.getElementById('cfgSepLbl2');
    const lbl3 = document.getElementById('cfgSepLbl3');
    if (lbl1) lbl1.textContent = `${rLbl} → ${pLbl}`;
    if (lbl2) lbl2.textContent = `${pLbl} → ${aLbl}`;
    if (lbl3) lbl3.textContent = `${aLbl} → Depósito`;
    const prev = document.getElementById('cfgSepPreviewCode');
    if (prev) prev.textContent = `1${sRP}1A${sPA}4.4${sAD}RED`;
};

window.renderCamposCustomizadosTable = function () {
    const tbody = document.getElementById('cfgCamposCustomizadosTableBody');
    if (!tbody) return;

    if (_tempCamposCustomizados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:1.25rem;color:var(--text-secondary);font-size:0.78rem;">Nenhum campo personalizado adicionado.</td></tr>';
        return;
    }

    tbody.innerHTML = _tempCamposCustomizados.map((c, idx) => `
        <tr style="border-bottom:1px solid var(--border-color);">
            <td style="padding:0.5rem 0.75rem;font-weight:600;">${c.label}</td>
            <td style="padding:0.5rem;text-align:center;font-family:monospace;font-size:0.75rem;color:var(--text-secondary);">${c.key}</td>
            <td style="padding:0.5rem;text-align:center;font-size:0.75rem;">${c.tipo === 'number' ? 'Número' : 'Texto'}</td>
            <td style="padding:0.5rem;text-align:center;">
                <input type="checkbox" ${c.naTabela !== false ? 'checked' : ''} onchange="_tempCamposCustomizados[${idx}].naTabela = this.checked;">
            </td>
            <td style="padding:0.5rem;text-align:center;">
                <input type="checkbox" ${c.naEtiqueta ? 'checked' : ''} onchange="_tempCamposCustomizados[${idx}].naEtiqueta = this.checked;">
            </td>
            <td style="padding:0.5rem;text-align:center;">
                <button type="button" onclick="removerCampoCustomizado(${idx})" style="background:none;border:none;cursor:pointer;color:#ef4444;" title="Remover Campo">
                    <span class="material-icons-round" style="font-size:1.1rem;">delete</span>
                </button>
            </td>
        </tr>
    `).join('');
};

window.adicionarCampoCustomizado = function () {
    const inpNome = document.getElementById('novoCampoNomeInput');
    const selTipo = document.getElementById('novoCampoTipoSelect');
    if (!inpNome) return;

    const nome = (inpNome.value || '').trim();
    if (!nome) return alert('Por favor, digite o nome do campo.');

    const key = nome.toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '_')
        .replace(/^_+|_+$/g, '');

    if (!key) return alert('Nome de campo inválido.');

    // Verificar duplicação
    if (['id', 'rua', 'predio', 'apto', 'posicao', 'nivel', 'tipo', 'status'].includes(key) ||
        _tempCamposCustomizados.some(c => c.key === key)) {
        return alert(`O campo '${nome}' (${key}) já existe ou é um campo reservado.`);
    }

    _tempCamposCustomizados.push({
        id: 'c_' + Date.now(),
        key,
        label: nome,
        tipo: selTipo ? selTipo.value : 'text',
        naTabela: true,
        naEtiqueta: false
    });

    inpNome.value = '';
    renderCamposCustomizadosTable();
};

window.removerCampoCustomizado = function (idx) {
    if (confirm(`Remover o campo '${_tempCamposCustomizados[idx].label}' da configuração?`)) {
        _tempCamposCustomizados.splice(idx, 1);
        renderCamposCustomizadosTable();
    }
};

window.salvarConfigCamposModal = function () {
    const ruaLbl = (document.getElementById('cfgInputLabelRua')?.value || 'Rua').trim();
    const predioLbl = (document.getElementById('cfgInputLabelPredio')?.value || 'Prédio').trim();
    const aptoLbl = (document.getElementById('cfgInputLabelApto')?.value || 'Apto').trim();
    const sRP = (document.getElementById('cfgSepRuaPredio')?.value ?? '.').trim();
    const sPA = (document.getElementById('cfgSepPredioApto')?.value ?? '.').trim();
    const sAD = (document.getElementById('cfgSepAptoDeposito')?.value ?? '.').trim();

    const novaCfg = {
        labels: {
            rua: ruaLbl || 'Rua',
            predio: predioLbl || 'Prédio',
            apto: aptoLbl || 'Apto'
        },
        separadores: {
            ruaPredio: sRP,
            predioApto: sPA,
            aptoDeposito: sAD
        },
        camposCustomizados: _tempCamposCustomizados
    };

    window.saveEnderecamentoConfig(novaCfg);
    closeCamposConfigModal();

    // Atualiza labels dos filtros se existirem
    const lR = document.getElementById('lblFilterRua');
    const lP = document.getElementById('lblFilterPredio');
    const lA = document.getElementById('lblFilterApto');
    if (lR) lR.textContent = novaCfg.labels.rua;
    if (lP) lP.textContent = novaCfg.labels.predio;
    if (lA) lA.textContent = novaCfg.labels.apto;

    // Atualiza a tabela com os novos títulos e colunas
    filterGrid();
    if (typeof _showToast === 'function') {
        _showToast('Configurações de nomenclatura e campos salvas com sucesso!', 'success');
    } else {
        alert('Configurações de nomenclatura e campos salvas com sucesso!');
    }
};

// --- Modal de Novo / Editar Endereço Individual ---
window.openNovoEnderecoModal = function () {
    const cfg = window.getEnderecamentoConfig();
    const titleEl = document.getElementById('modalEnderecoFormTitle');
    if (titleEl) {
        titleEl.innerHTML = '<span class="material-icons-round" style="color:var(--primary-color);">add_location_alt</span> Cadastrar Novo Endereço';
    }

    document.getElementById('endFormEditId').value = '';
    document.getElementById('endFormRua').value = '';
    document.getElementById('endFormPredio').value = '';
    document.getElementById('endFormApto').value = '';
    document.getElementById('endFormId').value = '';
    document.getElementById('endFormId').readOnly = false;
    document.getElementById('endFormTipo').value = 'Picking';
    document.getElementById('endFormEquipamento').value = 'Prateleira';
    document.getElementById('endFormStatus').value = 'LIVRE';

    // Rótulos dinâmicos
    const lR = document.getElementById('lblFormRua');
    const lP = document.getElementById('lblFormPredio');
    const lA = document.getElementById('lblFormApto');
    if (lR) lR.textContent = (cfg.labels?.rua || 'Rua') + ' *';
    if (lP) lP.textContent = (cfg.labels?.predio || 'Prédio') + ' *';
    if (lA) lA.textContent = (cfg.labels?.apto || 'Apartamento') + ' *';

    // Sugere automaticamente o depósito padrão da filial ativa (ex: .RED) a partir dos endereços existentes
    let defaultDeposito = '';
    const sampleWithDep = (locationsState.gridData || []).find(x => x.deposito || x.filial);
    if (sampleWithDep) {
        defaultDeposito = sampleWithDep.deposito || sampleWithDep.filial || '';
    } else {
        const sampleId = (locationsState.gridData || []).find(x => /\.[A-Z]{2,6}$/i.test(x.id || ''));
        if (sampleId) {
            const m = String(sampleId.id).match(/(\.[A-Z]{2,6})$/i);
            if (m) defaultDeposito = m[1].toUpperCase();
        }
    }

    // Renderizar campos customizados
    renderCamposCustomizadosNoForm(defaultDeposito ? { deposito: defaultDeposito } : {});

    const m = document.getElementById('modalEnderecoForm');
    if (m) m.style.display = 'flex';
};

window.openEditarEnderecoModal = function (id) {
    const loc = locationsState.gridData.find(x => x.id === id);
    if (!loc) return alert('Endereço não localizado.');

    const cfg = window.getEnderecamentoConfig();
    const titleEl = document.getElementById('modalEnderecoFormTitle');
    if (titleEl) {
        titleEl.innerHTML = `<span class="material-icons-round" style="color:#38bdf8;">edit</span> Editar Endereço [${loc.id}]`;
    }

    document.getElementById('endFormEditId').value = loc.id;
    document.getElementById('endFormRua').value = loc.rua || '';
    document.getElementById('endFormPredio').value = loc.predio || '';
    document.getElementById('endFormApto').value = loc.apto || loc.posicao || '';
    document.getElementById('endFormId').value = loc.id;
    document.getElementById('endFormId').readOnly = true;
    document.getElementById('endFormTipo').value = loc.tipo || 'Picking';
    document.getElementById('endFormEquipamento').value = loc.equipamento || 'Prateleira';
    document.getElementById('endFormStatus').value = loc.status || 'LIVRE';

    // Rótulos dinâmicos
    const lR = document.getElementById('lblFormRua');
    const lP = document.getElementById('lblFormPredio');
    const lA = document.getElementById('lblFormApto');
    if (lR) lR.textContent = (cfg.labels?.rua || 'Rua') + ' *';
    if (lP) lP.textContent = (cfg.labels?.predio || 'Prédio') + ' *';
    if (lA) lA.textContent = (cfg.labels?.apto || 'Apartamento') + ' *';

    // Renderizar campos customizados com os valores existentes
    renderCamposCustomizadosNoForm(loc);

    const m = document.getElementById('modalEnderecoForm');
    if (m) m.style.display = 'flex';
};

window.closeEnderecoFormModal = function () {
    const m = document.getElementById('modalEnderecoForm');
    if (m) m.style.display = 'none';
};

function renderCamposCustomizadosNoForm(dadosLoc) {
    const cfg = window.getEnderecamentoConfig();
    const area = document.getElementById('endFormCamposCustomizadosArea');
    const grid = document.getElementById('endFormCamposCustomizadosGrid');
    if (!area || !grid) return;

    const campos = cfg.camposCustomizados || [];
    if (campos.length === 0) {
        area.style.display = 'none';
        grid.innerHTML = '';
        return;
    }

    area.style.display = 'block';
    grid.innerHTML = campos.map(c => {
        const val = dadosLoc[c.key] != null ? dadosLoc[c.key] : '';
        const onInp = (c.key === 'deposito' || c.key === 'filial') ? ' oninput="calcularIdEnderecoAuto()"' : '';
        return `
            <div>
                <label style="font-size:0.73rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.25rem;text-transform:uppercase;">${c.label}</label>
                <input type="${c.tipo === 'number' ? 'number' : 'text'}" id="custom_fld_${c.key}" class="form-input" style="width:100%;font-size:0.85rem;" value="${val}"${onInp}>
            </div>
        `;
    }).join('');
}

window.calcularIdEnderecoAuto = function (forcar = false) {
    const editId = document.getElementById('endFormEditId')?.value;
    if (editId && !forcar) return; // Não altera ID de endereço já existente a menos que clique em auto

    const r = (document.getElementById('endFormRua')?.value || '').trim().toUpperCase();
    const p = (document.getElementById('endFormPredio')?.value || '').trim().toUpperCase();
    const a = (document.getElementById('endFormApto')?.value || '').trim().toUpperCase();
    const dep = (document.getElementById('custom_fld_deposito')?.value || '').trim().toUpperCase();

    if (r && p && a) {
        const cfg = window.getEnderecamentoConfig();
        const seps = _getSeparadoresConfig(cfg);
        const joinPair = (left, sep, right) => {
            if (!right) return left;
            if (!sep) return left + right;
            const esc = sep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const lClean = left.replace(new RegExp(esc + '+$'), '');
            const rClean = right.replace(new RegExp('^' + esc + '+'), '');
            return lClean + sep + rClean;
        };
        let res = joinPair(r, seps.ruaPredio, p);
        res = joinPair(res, seps.predioApto, a);
        if (dep) res = joinPair(res, seps.aptoDeposito, dep);
        document.getElementById('endFormId').value = res;
    }
};

window.salvarEnderecoFormModal = function () {
    const editId = (document.getElementById('endFormEditId')?.value || '').trim();
    const rua = (document.getElementById('endFormRua')?.value || '').trim();
    const predio = (document.getElementById('endFormPredio')?.value || '').trim();
    const apto = (document.getElementById('endFormApto')?.value || '').trim();
    let id = (document.getElementById('endFormId')?.value || '').trim().toUpperCase();
    const tipo = document.getElementById('endFormTipo')?.value || 'Picking';
    const equipamento = document.getElementById('endFormEquipamento')?.value || 'Prateleira';
    const status = document.getElementById('endFormStatus')?.value || 'LIVRE';

    if (!rua || !predio || !apto) {
        return alert('Por favor, preencha os campos obrigatórios (Rua, Prédio e Apto).');
    }
    if (!id) {
        const rPad = rua.length === 1 ? '0' + rua : rua;
        const pPad = predio.length === 1 ? '0' + predio : predio;
        id = `${rPad}-${pPad}-${apto}`;
    }

    const cfg = window.getEnderecamentoConfig();
    const extraData = {};
    (cfg.camposCustomizados || []).forEach(c => {
        const inp = document.getElementById(`custom_fld_${c.key}`);
        if (inp) extraData[c.key] = inp.value.trim();
    });

    const key = 'wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
    let data = JSON.parse(localStorage.getItem(key) || '[]');

    if (editId) {
        // Atualizar endereço existente
        const idx = data.findIndex(x => x.id === editId);
        if (idx !== -1) {
            data[idx] = {
                ...data[idx],
                rua,
                predio,
                apto,
                posicao: apto,
                tipo,
                equipamento,
                status,
                ...extraData
            };
            if (window.WmsStore) WmsStore.atualizarEndereco(editId, data[idx]).catch(e => console.warn('[Sync]', e));
        }
    } else {
        // Novo endereço
        if (data.some(x => x.id === id)) {
            return alert(`O endereço com código ${id} já existe no cadastro.`);
        }
        const novoItem = {
            id,
            rua,
            predio,
            apto,
            posicao: apto,
            nivel: (apto && apto.length >= 2) ? apto.substring(0, 1) : '1',
            tipo,
            equipamento,
            status,
            ...extraData
        };
        data.push(novoItem);
        if (window.WmsStore) WmsStore.salvarEnderecosBatch([novoItem]).catch(e => console.warn('[Sync]', e));
    }

    localStorage.setItem(key, JSON.stringify(data));
    locationsState.gridData = data;
    closeEnderecoFormModal();
    filterGrid();
    if (window.updateDashboardStats) window.updateDashboardStats();

    const msg = editId ? `Endereço ${editId} atualizado!` : `Endereço ${id} cadastrado com sucesso!`;
    if (typeof _showToast === 'function') _showToast(msg, 'success');
    else alert(msg);
};

// --- Main Entry Point ---
window.loadLocationsView = async function () {
    const container = document.getElementById('view-locations');

    if (container.innerHTML.trim() === '') {
        const endCfg = window.getEnderecamentoConfig();
        const lblRua = endCfg.labels?.rua || 'Rua';
        const lblPredio = endCfg.labels?.predio || 'Prédio';
        const lblApto = endCfg.labels?.apto || 'Apto';

        container.innerHTML = `
            <div class="card" style="margin-bottom:1rem;">
                <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
                    <h3>Gestão de Endereços</h3>
                    <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                        <button class="btn btn-secondary" onclick="openCamposConfigModal()" title="Configurar Nomenclatura e Campos de Endereço">
                            <span class="material-icons-round" style="color:#f59e0b;">tune</span> Campos & Nomenclatura
                        </button>
                        <button class="btn btn-secondary" onclick="openNovoEnderecoModal()" title="Cadastrar Novo Endereço Individual">
                            <span class="material-icons-round" style="color:#0ea5e9;">add_location_alt</span> Novo Endereço
                        </button>
                        <button class="btn btn-secondary" onclick="toggleViewMode()" id="btnToggleView" title="Alternar Visualização">
                            <span class="material-icons-round">view_module</span>
                        </button>
                        <button class="btn btn-secondary" id="btnLateralView" onclick="setLateralMode()" title="Visão Lateral 3D">
                            <span class="material-icons-round" style="color:var(--primary-color);">3d_rotation</span>
                        </button>
                        <button class="btn btn-secondary" onclick="loadLocationsData()">
                            <span class="material-icons-round">refresh</span>
                        </button>
                        <button class="btn btn-secondary" onclick="openXlsImport()" title="Importar do Excel">
                            <span class="material-icons-round" style="color:#10b981;">table_view</span> Importar Excel
                        </button>
                        <button class="btn btn-primary" onclick="openGeneratorModal()">
                            <span class="material-icons-round">add_circle</span> Gerar Endereços
                        </button>
                        <button class="btn btn-secondary" style="background:var(--error-color);color:white;border-radius:6px;border:none;" onclick="zerarBaseWMS()" title="Apagar todos os endereços">
                            <span class="material-icons-round">delete_forever</span> Zerar Base
                        </button>
                    </div>
                </div>

            <!-- ═══════════════════════════════════════════════════════════
                 MODAL: CONFIGURAÇÃO DE NOMENCLATURA E CAMPOS
                 ═══════════════════════════════════════════════════════════ -->
            <div id="modalCamposConfig" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.8);z-index:1250;align-items:center;justify-content:center;">
                <div class="card" style="width:100%;max-width:760px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 25px 60px rgba(0,0,0,.7);animation:slideUp .3s ease;">
                    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
                        <h3 style="display:flex;align-items:center;gap:.5rem;margin:0;">
                            <span class="material-icons-round" style="color:#f59e0b;">tune</span>
                            Configuração de Nomenclatura e Campos de Endereço
                        </h3>
                        <span class="material-icons-round" style="cursor:pointer;color:var(--text-secondary);" onclick="closeCamposConfigModal()">close</span>
                    </div>
                    <div style="overflow-y:auto;padding:1.5rem;display:flex;flex-direction:column;gap:1.5rem;">
                        <div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.25);border-radius:8px;padding:1rem;font-size:0.83rem;color:var(--text-primary);line-height:1.45;">
                            <strong style="color:#f59e0b;">📌 Padrão de Identificação Física (Recomendado):</strong><br>
                            Nosso padrão oficial de identificação física no armazém adota <strong>Rua</strong>, <strong>Prédio</strong> e <strong>Apto</strong> com QR Code de alta precisão (conforme etiqueta de vigas).
                            Você pode renomear os títulos dos campos para atender à terminologia da sua empresa ou acrescentar campos exclusivos caso seu armazém utilize um padrão de endereçamento próprio que você não queira abrir mão.
                        </div>

                        <div>
                            <h4 style="font-size:0.9rem;margin-bottom:0.75rem;display:flex;align-items:center;gap:0.4rem;">
                                <span class="material-icons-round" style="font-size:1.1rem;color:var(--primary-color);">badge</span>
                                1. Títulos dos Campos Padrão
                            </h4>
                            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                                <div>
                                    <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Campo 1 (Padrão: Rua)</label>
                                    <input type="text" id="cfgInputLabelRua" class="form-input" style="width:100%;font-weight:700;" placeholder="Rua, Corredor, Bloco..." oninput="atualizarPreviaEtiquetaConfig()">
                                    <span style="font-size:0.7rem;color:var(--text-secondary);margin-top:2px;display:block;">Ex: Rua, Corredor, Ala</span>
                                </div>
                                <div>
                                    <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Campo 2 (Padrão: Prédio)</label>
                                    <input type="text" id="cfgInputLabelPredio" class="form-input" style="width:100%;font-weight:700;" placeholder="Prédio, Coluna, Módulo..." oninput="atualizarPreviaEtiquetaConfig()">
                                    <span style="font-size:0.7rem;color:var(--text-secondary);margin-top:2px;display:block;">Ex: Prédio, Coluna, Módulo</span>
                                </div>
                                <div>
                                    <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Campo 3 (Padrão: Apto)</label>
                                    <input type="text" id="cfgInputLabelApto" class="form-input" style="width:100%;font-weight:700;" placeholder="Apto, Vão, Nível..." oninput="atualizarPreviaEtiquetaConfig()">
                                    <span style="font-size:0.7rem;color:var(--text-secondary);margin-top:2px;display:block;">Ex: Apto, Nível, Vão</span>
                                </div>
                            </div>
                            <div style="margin-top:1rem;background:rgba(255,255,255,0.03);border:1px solid var(--border-color);border-radius:8px;padding:0.9rem;">
                                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
                                    <div>
                                        <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;text-transform:uppercase;">Separadores da Concatenação (entre cada campo)</label>
                                        <span style="font-size:0.72rem;color:var(--text-secondary);">Escolha o caractere entre cada par de campos ou clique em <strong>Sem</strong> para concatenar direto sem separador.</span>
                                    </div>
                                    <div style="font-size:0.78rem;background:rgba(56,189,248,0.1);border:1px solid rgba(56,189,248,0.3);padding:0.3rem 0.65rem;border-radius:6px;color:#38bdf8;">
                                        Prévia: <strong id="cfgSepPreviewCode" style="font-family:monospace;color:white;">1.1A.4.4.RED</strong>
                                    </div>
                                </div>
                                <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:0.75rem;">
                                    <div style="background:rgba(15,23,42,0.45);border:1px solid var(--border-color);border-radius:6px;padding:0.6rem;">
                                        <label id="cfgSepLbl1" style="font-size:0.72rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;">Rua → Prédio</label>
                                        <div style="display:flex;gap:0.3rem;align-items:center;">
                                            <input type="text" id="cfgSepRuaPredio" maxlength="3" class="form-input" style="width:52px;text-align:center;font-weight:800;font-family:monospace;" placeholder="Sem" oninput="atualizarPreviaSeparadoresConfig()">
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepRuaPredio','.')">.</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepRuaPredio','-')">-</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepRuaPredio','/')">/</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.7rem;" onclick="setSepConfigInput('cfgSepRuaPredio','')">Sem</button>
                                        </div>
                                    </div>
                                    <div style="background:rgba(15,23,42,0.45);border:1px solid var(--border-color);border-radius:6px;padding:0.6rem;">
                                        <label id="cfgSepLbl2" style="font-size:0.72rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;">Prédio → Apto</label>
                                        <div style="display:flex;gap:0.3rem;align-items:center;">
                                            <input type="text" id="cfgSepPredioApto" maxlength="3" class="form-input" style="width:52px;text-align:center;font-weight:800;font-family:monospace;" placeholder="Sem" oninput="atualizarPreviaSeparadoresConfig()">
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepPredioApto','.')">.</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepPredioApto','-')">-</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepPredioApto','/')">/</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.7rem;" onclick="setSepConfigInput('cfgSepPredioApto','')">Sem</button>
                                        </div>
                                    </div>
                                    <div style="background:rgba(15,23,42,0.45);border:1px solid var(--border-color);border-radius:6px;padding:0.6rem;">
                                        <label id="cfgSepLbl3" style="font-size:0.72rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;">Apto → Depósito</label>
                                        <div style="display:flex;gap:0.3rem;align-items:center;">
                                            <input type="text" id="cfgSepAptoDeposito" maxlength="3" class="form-input" style="width:52px;text-align:center;font-weight:800;font-family:monospace;" placeholder="Sem" oninput="atualizarPreviaSeparadoresConfig()">
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepAptoDeposito','.')">.</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepAptoDeposito','-')">-</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.75rem;" onclick="setSepConfigInput('cfgSepAptoDeposito','/')">/</button>
                                            <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.45rem;font-size:0.7rem;" onclick="setSepConfigInput('cfgSepAptoDeposito','')">Sem</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <h4 style="font-size:0.9rem;margin-bottom:0.6rem;display:flex;align-items:center;gap:0.4rem;">
                                <span class="material-icons-round" style="font-size:1.1rem;color:#10b981;">photo_camera</span>
                                Prévia em Tempo Real da Etiqueta Física
                            </h4>
                            <div style="background:#f1f5f9;border-radius:10px;padding:1.25rem;display:flex;justify-content:center;align-items:center;">
                                <div style="width:360px;height:120px;background:#fff;border-radius:12px;border:2px solid #cbd5e1;padding:10px 16px;box-shadow:0 4px 15px rgba(0,0,0,0.06);display:flex;align-items:center;justify-content:space-between;box-sizing:border-box;font-family:'Inter', Arial, sans-serif;">
                                    <div style="text-align:center;flex:1;">
                                        <div id="prevEtqRuaLabel" style="font-size:11px;font-weight:800;color:#111;text-transform:uppercase;letter-spacing:0.5px;">RUA</div>
                                        <div style="font-size:40px;font-weight:900;color:#000;line-height:1;margin-top:3px;">5</div>
                                    </div>
                                    <div style="text-align:center;flex:1;">
                                        <div id="prevEtqPredioLabel" style="font-size:11px;font-weight:800;color:#111;text-transform:uppercase;letter-spacing:0.5px;">PRÉDIO</div>
                                        <div style="font-size:40px;font-weight:900;color:#000;line-height:1;margin-top:3px;">2</div>
                                    </div>
                                    <div style="background:#000;color:#fff;border-radius:6px;padding:6px 12px;min-width:85px;height:84px;display:flex;flex-direction:column;justify-content:space-between;align-items:center;box-sizing:border-box;">
                                        <div id="prevEtqAptoLabel" style="width:100%;text-align:right;font-size:10px;font-weight:800;letter-spacing:0.5px;text-transform:uppercase;color:#fff;">APTO</div>
                                        <div style="font-size:36px;font-weight:900;color:#fff;line-height:1;margin:auto 0;">302</div>
                                    </div>
                                    <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;margin-left:10px;">
                                        <img src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=05-02-302" style="width:64px;height:64px;display:block;" alt="QR">
                                        <span style="font-family:'Courier New', monospace;font-size:11px;font-weight:700;color:#222;margin-top:2px;">4940</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <h4 style="font-size:0.9rem;margin-bottom:0.75rem;display:flex;align-items:center;gap:0.4rem;">
                                <span class="material-icons-round" style="font-size:1.1rem;color:#0ea5e9;">playlist_add</span>
                                2. Campos Personalizados de Endereço (Legados / Específicos)
                            </h4>
                            <p style="font-size:0.78rem;color:var(--text-secondary);margin:0 0 0.75rem 0;">
                                Adicione campos extras caso seu armazém já possua subdivisões como <strong>Área</strong>, <strong>Depósito</strong>, <strong>Galpão</strong>, <strong>Mezanino</strong>, <strong>Setor</strong>, etc.
                            </p>
                            <div style="border:1px solid var(--border-color);border-radius:8px;overflow:hidden;margin-bottom:1rem;">
                                <table style="width:100%;border-collapse:collapse;font-size:0.8rem;">
                                    <thead style="background:var(--bg-hover);">
                                        <tr>
                                            <th style="padding:0.5rem 0.75rem;text-align:left;">Nome do Campo</th>
                                            <th style="padding:0.5rem;text-align:center;">Identificador</th>
                                            <th style="padding:0.5rem;text-align:center;">Tipo</th>
                                            <th style="padding:0.5rem;text-align:center;">Exibir na Tabela</th>
                                            <th style="padding:0.5rem;text-align:center;">Exibir na Etiqueta</th>
                                            <th style="padding:0.5rem;text-align:center;width:60px;">Remover</th>
                                        </tr>
                                    </thead>
                                    <tbody id="cfgCamposCustomizadosTableBody"></tbody>
                                </table>
                            </div>
                            <div style="background:rgba(255,255,255,0.03);border:1px dashed var(--border-color);border-radius:8px;padding:0.85rem;display:flex;gap:0.75rem;align-items:flex-end;flex-wrap:wrap;">
                                <div style="flex:2;min-width:180px;">
                                    <label style="font-size:0.73rem;color:var(--text-secondary);display:block;margin-bottom:0.25rem;font-weight:600;">Novo Campo (Rótulo)</label>
                                    <input type="text" id="novoCampoNomeInput" class="form-input" style="width:100%;" placeholder="Ex: Galpão, Setor, Mezanino, Lado...">
                                </div>
                                <div style="flex:1;min-width:120px;">
                                    <label style="font-size:0.73rem;color:var(--text-secondary);display:block;margin-bottom:0.25rem;font-weight:600;">Tipo de Dado</label>
                                    <select id="novoCampoTipoSelect" class="form-input" style="width:100%;">
                                        <option value="text">Texto</option>
                                        <option value="number">Número</option>
                                    </select>
                                </div>
                                <button class="btn btn-primary" onclick="adicionarCampoCustomizado()" style="height:35px;display:flex;align-items:center;gap:0.35rem;white-space:nowrap;">
                                    <span class="material-icons-round" style="font-size:1rem;">add</span> Adicionar Campo
                                </button>
                            </div>
                        </div>
                    </div>
                    <div style="padding:1rem 1.5rem;border-top:1px solid var(--border-color);display:flex;justify-content:flex-end;gap:0.75rem;background:rgba(0,0,0,0.15);flex-shrink:0;">
                        <button class="btn btn-secondary" onclick="closeCamposConfigModal()">Cancelar</button>
                        <button class="btn btn-primary" onclick="salvarConfigCamposModal()" style="display:flex;align-items:center;gap:0.4rem;padding:0 1.5rem;">
                            <span class="material-icons-round" style="font-size:1.1rem;">save</span> Salvar Configurações
                        </button>
                    </div>
                </div>
            </div>

            <!-- ═══════════════════════════════════════════════════════════
                 MODAL: NOVO / EDITAR ENDEREÇO INDIVIDUAL
                 ═══════════════════════════════════════════════════════════ -->
            <div id="modalEnderecoForm" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.8);z-index:1250;align-items:center;justify-content:center;">
                <div class="card" style="width:100%;max-width:680px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 25px 60px rgba(0,0,0,.7);animation:slideUp .3s ease;">
                    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
                        <h3 id="modalEnderecoFormTitle" style="display:flex;align-items:center;gap:.5rem;margin:0;">
                            <span class="material-icons-round" style="color:var(--primary-color);">add_location_alt</span>
                            Cadastrar Novo Endereço
                        </h3>
                        <span class="material-icons-round" style="cursor:pointer;color:var(--text-secondary);" onclick="closeEnderecoFormModal()">close</span>
                    </div>
                    <div style="overflow-y:auto;padding:1.5rem;display:flex;flex-direction:column;gap:1.25rem;">
                        <input type="hidden" id="endFormEditId">
                        
                        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                            <div>
                                <label id="lblFormRua" style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">${lblRua} *</label>
                                <input type="text" id="endFormRua" class="form-input" style="width:100%;font-weight:700;" placeholder="Ex: 5" required oninput="calcularIdEnderecoAuto()">
                            </div>
                            <div>
                                <label id="lblFormPredio" style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">${lblPredio} *</label>
                                <input type="text" id="endFormPredio" class="form-input" style="width:100%;font-weight:700;" placeholder="Ex: 2" required oninput="calcularIdEnderecoAuto()">
                            </div>
                            <div>
                                <label id="lblFormApto" style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">${lblApto} *</label>
                                <input type="text" id="endFormApto" class="form-input" style="width:100%;font-weight:700;" placeholder="Ex: 302" required oninput="calcularIdEnderecoAuto()">
                            </div>
                        </div>

                        <div>
                            <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Identificador / Código do Endereço *</label>
                            <div style="display:flex;gap:0.5rem;align-items:center;">
                                <input type="text" id="endFormId" class="form-input" style="flex:1;font-family:monospace;font-weight:700;font-size:0.95rem;" placeholder="Ex: 05-02-302" required>
                                <button type="button" class="btn btn-secondary" onclick="calcularIdEnderecoAuto(true)" title="Gerar código padrão baseado nos campos">
                                    <span class="material-icons-round" style="font-size:1rem;">auto_fix_normal</span> Auto
                                </button>
                            </div>
                            <span style="font-size:0.7rem;color:var(--text-secondary);margin-top:3px;display:block;">Identificador gravado no QR Code e no leitor de código de barras.</span>
                        </div>

                        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Tipo</label>
                                <select id="endFormTipo" class="form-input" style="width:100%;">
                                    <option value="Picking">Picking</option>
                                    <option value="Pulmão">Pulmão</option>
                                    <option value="Palete">Palete</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Equipamento</label>
                                <select id="endFormEquipamento" class="form-input" style="width:100%;">
                                    <option value="Prateleira">Prateleira</option>
                                    <option value="Porta-Palete">Porta-Palete</option>
                                    <option value="Blocado">Blocado</option>
                                    <option value="Gaveteiro">Gaveteiro</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);display:block;margin-bottom:0.35rem;text-transform:uppercase;">Status</label>
                                <select id="endFormStatus" class="form-input" style="width:100%;">
                                    <option value="LIVRE">LIVRE</option>
                                    <option value="OCUPADO">OCUPADO</option>
                                    <option value="BLOQUEADO">BLOQUEADO</option>
                                </select>
                            </div>
                        </div>

                        <div id="endFormCamposCustomizadosArea" style="display:none;background:rgba(255,255,255,0.02);border:1px solid var(--border-color);border-radius:8px;padding:1rem;">
                            <div style="font-size:0.75rem;font-weight:700;color:var(--primary-color);margin-bottom:0.75rem;text-transform:uppercase;letter-spacing:0.5px;">
                                Campos Personalizados do Cliente
                            </div>
                            <div id="endFormCamposCustomizadosGrid" style="display:grid;grid-template-columns:1fr 1fr;gap:0.85rem;"></div>
                        </div>
                    </div>
                    <div style="padding:1rem 1.5rem;border-top:1px solid var(--border-color);display:flex;justify-content:flex-end;gap:0.75rem;background:rgba(0,0,0,0.15);flex-shrink:0;">
                        <button class="btn btn-secondary" onclick="closeEnderecoFormModal()">Cancelar</button>
                        <button class="btn btn-primary" onclick="salvarEnderecoFormModal()" style="display:flex;align-items:center;gap:0.4rem;padding:0 1.5rem;">
                            <span class="material-icons-round" style="font-size:1.1rem;">save</span> Salvar Endereço
                        </button>
                    </div>
                </div>
            </div>

            <!-- ═══════════════════════════════════════════════════════════
                 MODAL: IMPORTAR DO EXCEL
                 ═══════════════════════════════════════════════════════════ -->
            <div id="modalXlsImport" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;
                background:rgba(0,0,0,.8);z-index:1200;align-items:center;justify-content:center;">
                <div class="card" style="width:100%;max-width:780px;max-height:90vh;display:flex;flex-direction:column;
                    box-shadow:0 20px 60px rgba(0,0,0,.8);animation:slideUp .3s ease;">

                    <!-- Header -->
                    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
                        <h3 style="display:flex;align-items:center;gap:.5rem;">
                            <span class="material-icons-round" style="color:#10b981;">table_view</span>
                            Importar Endereços do Excel
                        </h3>
                        <span class="material-icons-round" style="cursor:pointer;color:var(--text-secondary);"
                            onclick="closeXlsImport()">close</span>
                    </div>

                    <!-- Body (scrollable) -->
                    <div style="overflow-y:auto;padding:1.5rem;display:flex;flex-direction:column;gap:1.25rem;">

                        <!-- Step 1: Drop zone -->
                        <div id="xls-step1">
                            <div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);
                                text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem;">
                                Passo 1 — Selecione o arquivo
                            </div>
                            <div id="xls-drop" onclick="document.getElementById('xls-file-input').click()"
                                style="border:2px dashed var(--border-color);border-radius:12px;padding:2.5rem;
                                text-align:center;cursor:pointer;transition:all .2s;color:var(--text-secondary);"
                                ondragover="event.preventDefault();this.style.borderColor='#10b981';this.style.background='rgba(16,185,129,.06)';"
                                ondragleave="this.style.borderColor='';this.style.background='';"
                                ondrop="xlsDrop(event)">
                                <span class="material-icons-round" style="font-size:3rem;display:block;margin-bottom:.5rem;color:#10b981;opacity:.7;">upload_file</span>
                                <div style="font-size:.9rem;font-weight:600;">Arraste o arquivo aqui ou clique para selecionar</div>
                                <div style="font-size:.75rem;margin-top:.35rem;opacity:.6;">.xlsx · .xls · .csv</div>
                                <input id="xls-file-input" type="file" accept=".xlsx,.xls,.csv" style="display:none;"
                                    onchange="xlsLoadFile(this.files[0])">
                            </div>
                            <div style="font-size:.78rem;color:var(--text-secondary);margin-top:.75rem;background:rgba(16,185,129,.06);
                                border-left:3px solid #10b981;padding:.65rem .85rem;border-radius:6px;">
                                <strong>Formato esperado:</strong> A planilha deve ter as colunas:
                                <code>DEPOSITO</code>, <code>AREA</code>, <code>RUA</code>, <code>PREDIO</code>,
                                <code>NIVEL</code>, <code>APTO</code>, <code>ENDEREÇO</code>, <code>TIPO</code>,
                                <code>EQUIPAMENTO</code>, <code>OPERAÇÃO</code>, <code>PRODUTO VINCULADO</code>,
                                <code>CAPACIDADE</code>. Status é opcional (padrão: LIVRE).
                            </div>
                        </div>

                        <!-- Step 2: Column mapping + preview (hidden until file loaded) -->
                        <div id="xls-step2" style="display:none;">
                            <div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);
                                text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem;">
                                Passo 2 — Mapeamento de Colunas
                            </div>
                            <div id="xls-mapping" style="display:grid;grid-template-columns:repeat(3,1fr);gap:.65rem;margin-bottom:1rem;"></div>

                            <div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);
                                text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">
                                Preview (primeiras 8 linhas)
                            </div>
                            <div id="xls-preview" style="overflow-x:auto;border:1px solid var(--border-color);border-radius:8px;max-height:240px;overflow-y:auto;"></div>

                            <div id="xls-summary" style="margin-top:.75rem;font-size:.82rem;"></div>
                        </div>
                    </div>

                    <!-- Footer -->
                    <div style="padding:1rem 1.5rem;border-top:1px solid var(--border-color);display:flex;
                        justify-content:space-between;align-items:center;flex-shrink:0;">
                        <button class="btn btn-secondary" onclick="closeXlsImport()">Cancelar</button>
                        <button id="xls-btn-import" class="btn btn-primary" style="display:none;" onclick="xlsConfirmImport()">
                            <span class="material-icons-round" style="font-size:1rem;">download_done</span>
                            Importar Endereços
                        </button>
                    </div>
                </div>
            </div>

                <div class="card-body" style="padding:1rem;">
                    <!-- Filters -->
                    <div style="display:flex; gap:0.75rem; margin-bottom:1rem; align-items:end; flex-wrap:wrap;">
                        <div style="width:130px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Área</label>
                            <select id="filterArea" class="form-input" style="font-size:0.85rem;">
                                <option value="ALL">Todas</option>
                                <option value="GERAL">GERAL</option>
                                <option value="FRACIONADOS">FRACIONADOS</option>
                                <option value="CARENAGENS">CARENAGENS</option>
                                <option value="ESCAPAMENTOS">ESCAPAMENTOS</option>
                                <option value="PNEUS">PNEUS</option>
                            </select>
                        </div>
                        <div style="width:70px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Rua</label>
                            <input type="text" id="filterRua" class="form-input" placeholder="Todas" style="font-size:0.85rem;">
                        </div>
                        <div style="width:70px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Prédio</label>
                            <input type="text" id="filterPredio" class="form-input" placeholder="Todos" style="font-size:0.85rem;">
                        </div>
                        <div style="width:90px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Apartamento</label>
                            <input type="text" id="filterNivel" class="form-input" placeholder="Todos" style="font-size:0.85rem;">
                        </div>
                        <div style="width:120px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Tipo</label>
                            <select id="filterTipo" class="form-input" style="font-size:0.85rem;">
                                <option value="ALL">Todos</option>
                                <option value="Picking">Picking</option>
                                <option value="Pulmão">Pulmão</option>
                            </select>
                        </div>
                        <div style="width:140px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Equipamento</label>
                            <select id="filterEquipamento" class="form-input" style="font-size:0.85rem;">
                                <option value="ALL">Todos</option>
                                <option value="Prateleira">Prateleira</option>
                                <option value="Porta-Palete">Porta-Palete</option>
                            </select>
                        </div>
                        <div style="width:120px;">
                            <label class="text-secondary" style="font-size:0.75rem; display:block;">Status</label>
                            <select id="filterStatus" class="form-input" style="font-size:0.85rem;">
                                <option value="ALL">Todos</option>
                                <option value="LIVRE">Livres</option>
                                <option value="OCUPADO">Ocupados</option>
                                <option value="BLOQUEADO">Bloqueados</option>
                            </select>
                        </div>
                        <div style="display:flex; gap:0.5rem; align-items:flex-end;">
                            <button class="btn btn-secondary" onclick="filterGrid()" style="height:34px;">
                                <span class="material-icons-round" style="font-size:1rem;">filter_list</span> Filtrar
                            </button>
                            <button class="btn btn-secondary" onclick="clearFilters()" style="height:34px;" title="Limpar filtros">
                                <span class="material-icons-round" style="font-size:1rem;">clear_all</span>
                            </button>
                        </div>
                        <div style="margin-left:auto; font-size:0.85rem; color:var(--text-secondary);">
                            Exibindo: <strong id="filterCount" style="color:var(--text-primary);">0</strong> endereços
                        </div>
                    </div>

                    <!-- Grid View -->
                    <div id="locationsGrid" style="
                        display: grid; 
                        grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); 
                        gap: 0.5rem; 
                        padding: 0.75rem; 
                        background: var(--bg-dark); 
                        border-radius: 8px;
                        max-height: calc(100vh - 255px);
                        overflow-y: auto;
                    "></div>

                    <!-- Table View (hidden by default) -->
                    <div id="locationsTable" style="display:none; border:1px solid var(--border-color); border-radius:8px;">
                        <div style="max-height:calc(100vh - 255px); overflow:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:0.8rem;">
                            <thead id="locationsTableHead" style="position:sticky; top:0; background:var(--bg-card); z-index:1;">
                                <tr>
                                    <th style="padding:0.6rem; text-align:left; border-bottom:1px solid var(--border-color);">Endereço</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Rua</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Prédio</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Apartamento</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Tipo</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Capacidade</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Status</th>
                                    <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color); width:140px;">Ações</th>
                                </tr>
                            </thead>
                            <tbody id="locationsTableBody"></tbody>
                        </table>
                        </div>
                        <div id="locationsTablePagination" style="display:flex;align-items:center;justify-content:center;gap:.75rem;padding:.6rem 1rem;border-top:1px solid var(--border-color);"></div>
                    </div>

                    <!-- Map View (hidden by default) -->
                    <div id="locationsMap" style="display:none; max-height:55vh; overflow-y:auto;"></div>

                    <!-- Lateral View (NOVO: v1.6) -->
                    <div id="locationsLateral" style="display:none; height:60vh; overflow:hidden; border-radius:12px; background:var(--bg-dark); border:1px solid var(--border-color); position:relative; perspective:1000px;">
                        <!-- Controls for Lateral View -->
                        <div style="position:absolute; top:1rem; left:1rem; z-index:10; display:flex; gap:0.5rem; background:rgba(0,0,0,0.5); padding:0.5rem; border-radius:8px; backdrop-filter:blur(4px);">
                            <select id="latRua" class="form-input" style="width:100px; padding:0.3rem 0.5rem; height:32px;" onchange="updateLateralView()"></select>
                            <div class="btn-group" style="display:flex; border-radius:6px; overflow:hidden;">
                                <button class="btn-lat-lado active" data-lado="par" onclick="setLateralLado('par')" style="padding:0.3rem 0.8rem; border:none; background:rgba(255,255,255,0.1); color:white; cursor:pointer; font-size:0.75rem; font-weight:600;">PAR</button>
                                <button class="btn-lat-lado" data-lado="impar" onclick="setLateralLado('impar')" style="padding:0.3rem 0.8rem; border:none; background:rgba(255,255,255,0.1); color:white; cursor:pointer; font-size:0.75rem; font-weight:600; border-left:1px solid rgba(255,255,255,0.1);">ÍMPAR</button>
                            </div>
                        </div>
                        <!-- Canvas/Container for Racks -->
                        <div id="lateralCanvas" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; overflow:auto; padding:2rem;">
                            <!-- Racks will be injected here -->
                        </div>
                        <!-- Legend -->
                        <div style="position:absolute; bottom:1rem; right:1rem; display:flex; gap:1rem; font-size:0.7rem; color:var(--text-secondary);">
                            <div style="display:flex; align-items:center; gap:0.3rem;"><div style="width:10px; height:10px; background:#10b981; border-radius:2px;"></div> Livre</div>
                            <div style="display:flex; align-items:center; gap:0.3rem;"><div style="width:10px; height:10px; background:#3b82f6; border-radius:2px;"></div> Ocupado</div>
                            <div style="display:flex; align-items:center; gap:0.3rem;"><div style="width:10px; height:10px; background:#f59e0b; border-radius:2px;"></div> Bloqueado</div>
                        </div>
                    </div>

                </div>
            </div>

            <!-- Modal Generator (NOVO: Gerador em Massa v1.5) -->
            <div id="modalGenerator" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:1100; align-items:center; justify-content:center;">
                <div class="card" style="width:100%; max-width:600px; box-shadow: 0 10px 40px rgba(0,0,0,0.7); animation: slideUp 0.3s ease-out;">
                    <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="display:flex; align-items:center; gap:0.5rem;">
                            <span class="material-icons-round" style="color:var(--primary-color);">grid_view</span>
                            Gerador de Endereçamento em Massa
                        </h3>
                        <span class="material-icons-round" style="cursor:pointer; color:var(--text-secondary);" onclick="document.getElementById('modalGenerator').style.display='none'">close</span>
                    </div>
                    <div class="card-body" style="padding:1.5rem;">
                        
                        <!-- Coluna Dupla: Rua -->
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1rem;">
                            <div>
                                <label class="text-secondary" style="font-size:0.75rem; display:block; margin-bottom:0.4rem; font-weight:600; text-transform:uppercase;">Rua Inicial</label>
                                <select id="genRuaIni" class="form-input"></select>
                            </div>
                            <div>
                                <label class="text-secondary" style="font-size:0.75rem; display:block; margin-bottom:0.4rem; font-weight:600; text-transform:uppercase;">Rua Final</label>
                                <select id="genRuaEnd" class="form-input"></select>
                            </div>
                        </div>

                        <!-- Prédio e Nível -->
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:1rem; margin-bottom:1rem;">
                            <div>
                                <label class="text-secondary" style="font-size:0.75rem; display:block; margin-bottom:0.4rem; font-weight:600; text-transform:uppercase;">Prédio (Dê/Até)</label>
                                <div style="display:flex; gap:0.4rem; align-items:center;">
                                    <input type="number" id="genPredioIni" class="form-input" value="1" min="1" style="text-align:center;">
                                    <span style="color:var(--text-secondary);">-</span>
                                    <input type="number" id="genPredioEnd" class="form-input" value="10" min="1" style="text-align:center;">
                                </div>
                            </div>
                            <div>
                                <label class="text-secondary" style="font-size:0.75rem; display:block; margin-bottom:0.4rem; font-weight:600; text-transform:uppercase;">Apartamento (De/Até)</label>
                                <div style="display:flex; gap:0.4rem; align-items:center;">
                                    <input type="number" id="genNivelIni" class="form-input" value="1" min="1" style="text-align:center;">
                                    <span style="color:var(--text-secondary);">-</span>
                                    <input type="number" id="genNivelEnd" class="form-input" value="5" min="1" style="text-align:center;">
                                </div>
                            </div>
                            <div>
                                <label class="text-secondary" style="font-size:0.75rem; display:block; margin-bottom:0.4rem; font-weight:600; text-transform:uppercase;">Apto (Dê/Até)</label>
                                <div style="display:flex; gap:0.4rem; align-items:center;">
                                    <input type="number" id="genAptoIni" class="form-input" value="1" min="1" style="text-align:center;">
                                    <span style="color:var(--text-secondary);">-</span>
                                    <input type="number" id="genAptoEnd" class="form-input" value="1" min="1" style="text-align:center;">
                                </div>
                            </div>
                        </div>

                        <!-- Outras Configurações e Filtros (Botões da Imagem) -->
                        <div style="display:flex; justify-content:space-between; align-items:end; margin-bottom:1rem;">
                            <div style="display:flex; flex-direction:column; gap:0.5rem;">
                                 <label class="text-secondary" style="font-size:0.75rem; display:block; font-weight:600; text-transform:uppercase;">Tipo de Endereço</label>
                                 <select id="genTipoEndereco" class="form-input" style="min-width:160px;">
                                    <option value="Picking">Picking</option>
                                    <option value="Palete">Palete</option>
                                 </select>
                            </div>
                            <div style="display:flex; flex-direction:column; gap:0.5rem; flex:1; margin-left:2rem;">
                                <label class="text-secondary" style="font-size:0.75rem; display:block; font-weight:600; text-transform:uppercase;">Sequenciamento (Prédio)</label>
                                <div class="btn-group" id="genFilterGroup" style="display:flex; border:1px solid var(--border-color); border-radius:8px; overflow:hidden; background:var(--bg-body);">
                                    <button class="btn-filter active" data-type="par" style="flex:1; padding:0.6rem; border:none; background:none; cursor:pointer; font-size:0.85rem; font-weight:600; color:var(--text-secondary);">Par</button>
                                    <button class="btn-filter" data-type="todos" style="flex:1; padding:0.6rem; border:none; background:none; cursor:pointer; font-size:0.85rem; font-weight:600; color:var(--text-secondary); border-left:1px solid var(--border-color); border-right:1px solid var(--border-color);">Todos</button>
                                    <button class="btn-filter" data-type="impar" style="flex:1; padding:0.6rem; border:none; background:none; cursor:pointer; font-size:0.85rem; font-weight:600; color:var(--text-secondary);">Ímpar</button>
                                </div>
                            </div>
                        </div>

                        <div id="genPreviewBox" style="background:rgba(14,165,233,0.1); color:var(--primary-color); padding:1rem; border-radius:8px; font-size:0.85rem; border-left:4px solid var(--primary-color);">
                            <div style="display:flex; justify-content:space-between;">
                                <span>Serão criados: <strong id="genPreviewCount">0</strong> endereços</span>
                                <span>Ex: <code id="genPreviewEx">01-01-0101</code></span>
                            </div>
                        </div>
                    </div>
                    <div style="padding:1.25rem; border-top:1px solid var(--border-color); display:flex; justify-content:flex-end; gap:0.75rem; background:rgba(0,0,0,0.1);">
                        <button class="btn btn-secondary" onclick="document.getElementById('modalGenerator').style.display='none'">Cancelar</button>
                        <button class="btn btn-primary" onclick="generateLocationsMassive()" style="padding:0 1.5rem;">
                            <span class="material-icons-round" style="font-size:1.1rem;">auto_fix_high</span> Criar Endereçamentos
                        </button>
                    </div>
                </div>
            </div>

            <style>
                .btn-filter.active { background: var(--primary-color) !important; color: white !important; }
                @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
            </style>
        `;

        // Popular selects de Rua
        const sIni = document.getElementById('genRuaIni');
        const sEnd = document.getElementById('genRuaEnd');
        for (let i = 1; i <= 99; i++) {
            const val = i.toString().padStart(2, '0');
            sIni.options.add(new Option('Rua ' + val, val));
            sEnd.options.add(new Option('Rua ' + val, val));
        }
        sEnd.value = '01';

        // Popular select de Tipo com os tipos configurados
        const tipoSel = document.getElementById('genTipoEndereco');
        if (tipoSel && window.wms3dGetTiposEndereco) {
            const tipos = wms3dGetTiposEndereco();
            if (tipos.length > 0) {
                tipoSel.innerHTML = tipos.map(t =>
                    `<option value="${t.codigo}">${t.codigo} — ${t.descricao}</option>`
                ).join('');
            }
        }

        // Listeners p/ botões de filtro (Par/Impar/Todos)
        const filterBtns = document.querySelectorAll('.btn-filter');
        filterBtns.forEach(btn => {
            btn.onclick = () => {
                filterBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                updateMassPreview();
            };
        });

        // Listeners for live preview
        ['genRuaIni', 'genRuaEnd', 'genPredioIni', 'genPredioEnd', 'genNivelIni', 'genNivelEnd', 'genAptoIni', 'genAptoEnd', 'genTipoEndereco'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', updateMassPreview);
        });
    }
    loadLocationsData();
}

// --- Mass Preview & Logic (v1.5) ---
function updateMassPreview() {
    try {
        const rIni = parseInt(document.getElementById('genRuaIni').value);
        const rEnd = parseInt(document.getElementById('genRuaEnd').value);
        const pIni = parseInt(document.getElementById('genPredioIni').value);
        const pEnd = parseInt(document.getElementById('genPredioEnd').value);
        const nIni = parseInt(document.getElementById('genNivelIni').value);
        const nEnd = parseInt(document.getElementById('genNivelEnd').value);
        const aIni = parseInt(document.getElementById('genAptoIni').value);
        const aEnd = parseInt(document.getElementById('genAptoEnd').value);

        const filterType = document.querySelector('.btn-filter.active')?.getAttribute('data-type') || 'todos';

        let count = 0;
        let example = '';

        for (let r = Math.min(rIni, rEnd); r <= Math.max(rIni, rEnd); r++) {
            for (let p = Math.min(pIni, pEnd); p <= Math.max(pIni, pEnd); p++) {
                // Filtro Par/Impar no Prédio
                if (filterType === 'par' && p % 2 !== 0) continue;
                if (filterType === 'impar' && p % 2 === 0) continue;

                for (let n = Math.min(nIni, nEnd); n <= Math.max(nIni, nEnd); n++) {
                    for (let a = Math.min(aIni, aEnd); a <= Math.max(aIni, aEnd); a++) {
                        count++;
                        if (!example) {
                            const rs = r.toString().padStart(2, '0');
                            const ps = p.toString().padStart(2, '0');
                            const ns = n.toString().padStart(2, '0');
                            const as = a.toString().padStart(2, '0');
                            example = `${rs}-${ps}-${ns}${as}`;
                        }
                    }
                }
            }
        }

        document.getElementById('genPreviewCount').textContent = count;
        document.getElementById('genPreviewEx').textContent = example || '---';
    } catch (e) { console.error(e); }
}

window.openGeneratorModal = function () {
    document.getElementById('modalGenerator').style.display = 'flex';
    updateMassPreview();
}

window.generateLocationsMassive = async function () {
    try {
        const rIni = parseInt(document.getElementById('genRuaIni').value);
        const rEnd = parseInt(document.getElementById('genRuaEnd').value);
        const pIni = parseInt(document.getElementById('genPredioIni').value);
        const pEnd = parseInt(document.getElementById('genPredioEnd').value);
        const nIni = parseInt(document.getElementById('genNivelIni').value);
        const nEnd = parseInt(document.getElementById('genNivelEnd').value);
        const aIni = parseInt(document.getElementById('genAptoIni').value);
        const aEnd = parseInt(document.getElementById('genAptoEnd').value);
        const tipoSelecionado = document.getElementById('genTipoEndereco')?.value || 'Picking';
        // Get tipo dimensions from config
        const allTipos = (window.wms3dGetTiposEndereco ? wms3dGetTiposEndereco() : []);
        const tipoDim = allTipos.find(t => t.codigo === tipoSelecionado) || null;
        const filterType = document.querySelector('.btn-filter.active')?.getAttribute('data-type') || 'todos';

        let newLocs = [];
        let existing = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
        const existingIds = new Set(existing.map(l => l.id));
        let duplicates = 0;

        for (let r = Math.min(rIni, rEnd); r <= Math.max(rIni, rEnd); r++) {
            const rs = r.toString().padStart(2, '0');

            for (let p = Math.min(pIni, pEnd); p <= Math.max(pIni, pEnd); p++) {
                if (filterType === 'par' && p % 2 !== 0) continue;
                if (filterType === 'impar' && p % 2 === 0) continue;
                const ps = p.toString().padStart(2, '0');

                for (let n = Math.min(nIni, nEnd); n <= Math.max(nIni, nEnd); n++) {
                    const ns = n.toString().padStart(2, '0');

                    for (let a = Math.min(aIni, aEnd); a <= Math.max(aIni, aEnd); a++) {
                        const as = a.toString().padStart(2, '0');
                        const apto = `${ns}${as}`;
                        const fullId = `${rs}-${ps}-${apto}`;

                        if (existingIds.has(fullId)) {
                            duplicates++;
                            continue;
                        }

                        newLocs.push({
                            id: fullId,
                            rua: rs,
                            predio: ps,
                            nivel: ns,
                            posicao: as,
                            apto: apto,
                            status: 'LIVRE',
                            tipo: tipoSelecionado,
                            // Attach tipo dimensions if configured
                            ...(tipoDim ? {
                                largura: tipoDim.largura,
                                profundidade: tipoDim.profundidade,
                                alturaProxNivel: tipoDim.alturaProxNivel,
                                capacidadeKg: tipoDim.capacidadeKg,
                            } : {})
                        });
                    }
                }
            }
        }

        if (newLocs.length === 0) {
            alert('Nenhum novo endereço para gerar.');
            return;
        }

        existing = [...existing, ...newLocs];
        localStorage.setItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(existing));

        // ☁️ Write-through: enviar novos endereços ao Firestore (assíncrono, sem bloquear UI)
        if (window.WmsStore) WmsStore.salvarEnderecosBatch(newLocs).catch(e => console.warn('[Sync]', e));

        locationsState.gridData = existing;
        filterGrid();
        if (window.updateDashboardStats) window.updateDashboardStats();

        document.getElementById('modalGenerator').style.display = 'none';

        let msg = `${newLocs.length} endereços gerados com sucesso!`;
        if (duplicates > 0) msg += `\n(${duplicates} duplicados ignorados)`;
        alert(msg);

    } catch (err) {
        console.error(err);
        alert('Erro ao gerar endereços: ' + err.message);
    }
}

window.loadLocationsData = async function () {
    try {
        const key = 'wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
        let data = JSON.parse(localStorage.getItem(key) || '[]');

        // Se localStorage vazio mas temos dados em memória, usa memória (pós-importação)
        if (data.length === 0 && locationsState.gridData && locationsState.gridData.length > 0) {
            data = locationsState.gridData;
            console.log('[WMS] loadLocationsData: usando dados em memória (' + data.length + ' end.)');
        }

        // Se ainda vazio, tenta buscar do Firestore
        if (data.length === 0 && window.WmsStore) {
            _showToast('Carregando endereços do banco...', 'info');
            try {
                data = await WmsStore.listarEnderecos();
                // Tenta salvar no localStorage para próximas visitas
                if (data.length > 0) {
                    try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { }
                    console.log('[WMS] loadLocationsData: ' + data.length + ' end. carregados do Firestore.');
                }
            } catch (fe) {
                console.warn('[WMS] Firestore fallback falhou:', fe);
            }
        }

        locationsState.gridData = data;
        filterGrid();
        if (window.updateDashboardStats) window.updateDashboardStats();
    } catch (e) {
        console.error("Erro ao carregar endereços:", e);
    }
}

window.toggleViewMode = function () {
    const btn = document.getElementById('btnToggleView');
    if (locationsState.viewMode === 'grid') {
        locationsState.viewMode = 'table';
        btn.innerHTML = '<span class="material-icons-round">grid_view</span>';
    } else if (locationsState.viewMode === 'table') {
        locationsState.viewMode = 'map';
        btn.innerHTML = '<span class="material-icons-round">map</span>';
    } else {
        locationsState.viewMode = 'grid';
        btn.innerHTML = '<span class="material-icons-round">table_rows</span>';
    }
    filterGrid();
}

window.setLateralMode = function () {
    locationsState.viewMode = 'lateral';

    // Usa dados em memória (não relê localStorage)
    const data = locationsState.gridData || [];
    const streets = [...new Set(data.map(l => l.rua))].sort();
    const sel = document.getElementById('latRua');
    if (sel) {
        sel.innerHTML = '';
        streets.forEach(s => sel.add(new Option('Rua ' + s, s)));
        if (streets.length > 0 && !locationsState.lateralRua) {
            locationsState.lateralRua = streets[0];
            sel.value = streets[0];
        } else if (locationsState.lateralRua) {
            sel.value = locationsState.lateralRua;
        }
    }
    filterGrid();
}

window.setLateralLado = function (lado) {
    locationsState.lateralLado = lado;
    document.querySelectorAll('.btn-lat-lado').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-lado') === lado);
    });
    updateLateralView();
}

window.updateLateralView = function () {
    const canvas = document.getElementById('lateralCanvas');
    if (!canvas) return;

    const rua = document.getElementById('latRua')?.value;
    if (!rua) {
        canvas.innerHTML = '<div style="color:var(--text-secondary);">Selecione uma rua para visualizar os racks.</div>';
        return;
    }
    locationsState.lateralRua = rua;
    const lado = locationsState.lateralLado;

    const data = (locationsState.gridData || []).filter(l => l.rua === rua);

    let filtered = data.filter(l => {
        const p = parseInt(l.predio);
        return lado === 'par' ? p % 2 === 0 : p % 2 !== 0;
    });

    if (filtered.length === 0) {
        canvas.innerHTML = `<div style="color:var(--text-secondary); text-align:center;">
            <span class="material-icons-round" style="font-size:3rem; display:block; margin-bottom:1rem; opacity:0.3;">inventory_2</span>
            Nenhum endereço encontrado para Rua ${rua} (Lado ${lado === 'par' ? 'Par' : 'Ímpar'}).
        </div>`;
        return;
    }

    const predios = [...new Set(filtered.map(l => l.predio))].sort((a, b) => parseInt(a) - parseInt(b));
    const niveis = [...new Set(filtered.map(l => l.nivel))].sort((a, b) => parseInt(b) - parseInt(a));

    let html = `<div style="display:flex; gap:3rem; align-items:flex-end; padding:4rem 2rem; min-width:max-content;">`;

    predios.forEach(p => {
        html += `
        <div style="display:flex; flex-direction:column; align-items:center; gap:0.5rem;">
            <div style="font-size:0.75rem; font-weight:800; color:var(--primary-color); background:rgba(0,0,0,0.3); padding:2px 8px; border-radius:4px;">P${p}</div>
            <div style="display:flex; flex-direction:column; gap:8px; background:rgba(255,255,255,0.03); padding:10px; border-radius:4px; border-left:4px solid #475569; border-bottom:8px solid #1e293b; box-shadow: 10px 10px 20px rgba(0,0,0,0.4);">
        `;

        niveis.forEach(n => {
            const loc = filtered.find(l => l.predio === p && l.nivel === n);
            if (loc) {
                const isOccupied = loc.status === 'OCUPADO';
                const color = loc.status === 'LIVRE' ? '#10b981' : isOccupied ? '#3b82f6' : '#f59e0b';
                const shadow = isOccupied ? 'rgba(59, 130, 246, 0.4)' : 'transparent';

                html += `
                <div class="rack-box-3d" onclick="renderLateralDetails('${loc.id}')" title="Endereço: ${loc.id}"
                     style="width:60px; height:45px; background:${color}; border-radius:3px; cursor:pointer; 
                            position:relative; transform: skewY(-8deg); transition: all 0.2s;
                            display:flex; flex-direction:column; align-items:center; justify-content:center;
                            box-shadow: 6px 6px 0 rgba(0,0,0,0.5), 0 0 15px ${shadow}; border:1px solid rgba(255,255,255,0.1);">
                    <span style="font-size:0.6rem; opacity:0.8;">NV</span>
                    <span style="font-size:0.85rem; font-weight:900;">${n}</span>
                    ${isOccupied ? '<div style="width:6px; height:6px; background:white; border-radius:50%; position:absolute; top:4px; right:4px; box-shadow:0 0 5px white;"></div>' : ''}
                </div>`;
            } else {
                html += `<div style="width:60px; height:45px; border:1px dashed rgba(255,255,255,0.05); transform: skewY(-8deg);"></div>`;
            }
        });

        html += `</div></div>`;
    });

    html += `</div>`;
    canvas.innerHTML = html;
}

window.renderLateralDetails = function (id) {
    const loc = (locationsState.gridData || []).find(l => l.id === id);
    if (!loc) return;

    if (loc.status !== 'OCUPADO') {
        alert(`Endereço ${id} está LIVRE.`);
        return;
    }

    let detailModal = document.getElementById('lateralDetailModal');
    if (!detailModal) {
        detailModal = document.createElement('div');
        detailModal.id = 'lateralDetailModal';
        detailModal.style.cssText = `position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.7); z-index:2000; display:none; align-items:center; justify-content:center;`;
        document.body.appendChild(detailModal);
    }

    detailModal.innerHTML = `
        <div class="card" style="width:400px; animation: slideUp 0.3s ease-out;">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
                <h3><span class="material-icons-round" style="vertical-align:middle; color:#3b82f6;">inventory_2</span> Conteúdo do Endereço</h3>
                <span class="material-icons-round" style="cursor:pointer;" onclick="this.closest('#lateralDetailModal').style.display='none'">close</span>
            </div>
            <div class="card-body" style="padding:1.5rem;">
                <div style="font-family:monospace; font-size:1.1rem; font-weight:700; color:var(--primary-color); margin-bottom:1rem; border-bottom:1px solid var(--border-color); padding-bottom:0.5rem;">
                    ${loc.id}
                </div>
                <div style="display:flex; flex-direction:column; gap:1rem;">
                    <div>
                        <label class="text-secondary" style="font-size:0.75rem; text-transform:uppercase; font-weight:600;">Produto / SKU</label>
                        <div style="font-size:0.95rem; font-weight:700; color:var(--text-primary); text-transform:uppercase;">${loc.product || 'N/A'}</div>
                        <div style="font-family:monospace; font-size:0.85rem; color:var(--text-secondary);">${loc.sku || '-'}</div>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
                        <div>
                            <label class="text-secondary" style="font-size:0.75rem; text-transform:uppercase; font-weight:600;">Quantidade</label>
                            <div style="font-size:1.2rem; font-weight:800; color:var(--primary-color);">${loc.qty || 0} ${loc.unit || 'UN'}</div>
                        </div>
                        <div>
                            <label class="text-secondary" style="font-size:0.75rem; text-transform:uppercase; font-weight:600;">Lote</label>
                            <div style="font-size:0.9rem; font-weight:600;">${loc.lote || '-'}</div>
                        </div>
                    </div>
                </div>
            </div>
            <div style="padding:1rem; border-top:1px solid var(--border-color); text-align:right;">
                <button class="btn btn-primary" onclick="document.getElementById('lateralDetailModal').style.display='none'">Fechar</button>
            </div>
        </div>
    `;

    detailModal.style.display = 'flex';
}

// --- Filter & Render ---
// --- Filter & Render ---
window.filterGrid = function () {
    const fArea = document.getElementById('filterArea')?.value || 'ALL';
    const fRua = (document.getElementById('filterRua')?.value || '').trim();
    const fPredio = (document.getElementById('filterPredio')?.value || '').trim();
    const fNivel = (document.getElementById('filterNivel')?.value || '').trim();
    const fTipo = document.getElementById('filterTipo')?.value || 'ALL';
    const fEquipamento = document.getElementById('filterEquipamento')?.value || 'ALL';
    const fStatus = document.getElementById('filterStatus')?.value || 'ALL';

    let filtered = [...locationsState.gridData];

    if (fArea !== 'ALL') filtered = filtered.filter(x => (x.area || '').toUpperCase() === fArea);
    if (fRua) filtered = filtered.filter(x => String(parseInt(x.rua)) === String(parseInt(fRua)));
    if (fPredio) filtered = filtered.filter(x => String(parseInt(x.predio)) === String(parseInt(fPredio)));
    if (fNivel) filtered = filtered.filter(x => String(parseInt(x.nivel)) === String(parseInt(fNivel)));
    if (fTipo !== 'ALL') filtered = filtered.filter(x => x.tipo === fTipo);
    if (fEquipamento !== 'ALL') filtered = filtered.filter(x => x.equipamento === fEquipamento);
    if (fStatus !== 'ALL') filtered = filtered.filter(x => x.status === fStatus);

    // Sort: Rua > Prédio > Nível > Posição (numericamente)
    filtered.sort((a, b) => {
        const rDiff = parseInt(a.rua) - parseInt(b.rua);
        if (rDiff !== 0) return rDiff;
        const pDiff = parseInt(a.predio) - parseInt(b.predio);
        if (pDiff !== 0) return pDiff;
        const nDiff = parseInt(a.nivel) - parseInt(b.nivel);
        if (nDiff !== 0) return nDiff;
        return String(a.posicao).localeCompare(String(b.posicao));
    });

    const countEl = document.getElementById('filterCount');
    if (countEl) countEl.textContent = filtered.length;

    if (locationsState.viewMode === 'grid') {
        document.getElementById('locationsGrid').style.display = 'grid';
        document.getElementById('locationsTable').style.display = 'none';
        document.getElementById('locationsMap').style.display = 'none';
        renderGridView(filtered);
    } else if (locationsState.viewMode === 'table') {
        document.getElementById('locationsGrid').style.display = 'none';
        document.getElementById('locationsTable').style.display = 'block';
        document.getElementById('locationsMap').style.display = 'none';
        locationsState.tablePage = 0;
        locationsState._filteredCache = filtered;
        renderTableView(filtered);
    } else if (locationsState.viewMode === 'map') {
        document.getElementById('locationsGrid').style.display = 'none';
        document.getElementById('locationsTable').style.display = 'none';
        document.getElementById('locationsMap').style.display = 'block';
        document.getElementById('locationsLateral').style.display = 'none';
        renderMapView(filtered);
    } else if (locationsState.viewMode === 'lateral') {
        document.getElementById('locationsGrid').style.display = 'none';
        document.getElementById('locationsTable').style.display = 'none';
        document.getElementById('locationsMap').style.display = 'none';
        document.getElementById('locationsLateral').style.display = 'block';
        updateLateralView();
    }
}

window.clearFilters = function () {
    const el = id => document.getElementById(id);
    if (el('filterArea')) el('filterArea').value = 'ALL';
    if (el('filterRua')) el('filterRua').value = '';
    if (el('filterPredio')) el('filterPredio').value = '';
    if (el('filterNivel')) el('filterNivel').value = '';
    if (el('filterTipo')) el('filterTipo').value = 'ALL';
    if (el('filterEquipamento')) el('filterEquipamento').value = 'ALL';
    if (el('filterStatus')) el('filterStatus').value = 'ALL';
    filterGrid();
};

// ... (renderGridView and renderTableView remain unchanged) ...

function renderMapView(data) {
    const container = document.getElementById('locationsMap');
    container.innerHTML = '';

    if (data.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding:2rem; color:var(--text-secondary);">Nenhum endereço para exibir no mapa.</div>';
        return;
    }

    // Group by Rua -> Predio
    const hierarchy = {};
    data.forEach(loc => {
        if (!hierarchy[loc.rua]) hierarchy[loc.rua] = {};
        if (!hierarchy[loc.rua][loc.predio]) hierarchy[loc.rua][loc.predio] = [];
        hierarchy[loc.rua][loc.predio].push(loc);
    });

    // Render Streets
    Object.keys(hierarchy).sort().forEach(rua => {
        const ruaDiv = document.createElement('div');
        ruaDiv.className = 'card';
        ruaDiv.style.marginBottom = '1.5rem';
        ruaDiv.style.padding = '1rem';

        ruaDiv.innerHTML = `<h4 style="margin-bottom:1rem; border-bottom:1px solid var(--border-color); padding-bottom:0.5rem;">Rua ${rua}</h4>`;

        const racksContainer = document.createElement('div');
        racksContainer.style.display = 'flex';
        racksContainer.style.gap = '1.5rem';
        racksContainer.style.overflowX = 'auto';
        racksContainer.style.paddingBottom = '0.5rem';

        Object.keys(hierarchy[rua]).sort().forEach(predio => {
            const locs = hierarchy[rua][predio];
            // Find max levels and positions for this rack to build grid
            const maxNivel = Math.max(...locs.map(l => parseInt(l.nivel)));
            const maxPos = Math.max(...locs.map(l => parseInt(l.posicao)));

            const rackDiv = document.createElement('div');
            rackDiv.style.minWidth = 'fit-content';
            rackDiv.style.border = '1px solid var(--border-color)';
            rackDiv.style.borderRadius = '8px';
            rackDiv.style.padding = '0.75rem';
            rackDiv.style.background = 'var(--bg-body)';

            rackDiv.innerHTML = `<div style="text-align:center; font-weight:600; margin-bottom:0.5rem; font-size:0.85rem;">Prédio ${predio}</div>`;

            const grid = document.createElement('div');
            grid.style.display = 'grid';
            // Grid template: rows = levels (reverse), cols = positions
            grid.style.gridTemplateRows = `repeat(${maxNivel}, 1fr)`;
            grid.style.gridTemplateColumns = `repeat(${maxPos}, 24px)`;
            grid.style.gap = '4px';

            // Fill grid
            // We need to render from Top Level (maxNivel) down to 1
            for (let n = maxNivel; n >= 1; n--) {
                for (let p = 1; p <= maxPos; p++) {
                    const loc = locs.find(l => parseInt(l.nivel) === n && parseInt(l.posicao) === p);
                    const cell = document.createElement('div');
                    cell.style.width = '24px';
                    cell.style.height = '24px';
                    cell.style.borderRadius = '3px';
                    cell.style.fontSize = '0.6rem';
                    cell.style.display = 'flex';
                    cell.style.alignItems = 'center';
                    cell.style.justifyContent = 'center';
                    cell.style.cursor = 'pointer';

                    if (loc) {
                        const statusColors = {
                            'LIVRE': '#10b981',
                            'OCUPADO': '#ef4444',
                            'BLOQUEADO': '#f59e0b'
                        };
                        cell.style.background = statusColors[loc.status] || '#94a3b8';
                        cell.title = `End: ${loc.id}\nStatus: ${loc.status}`;
                        cell.onclick = () => showLocationActions(loc.id);
                        // cell.innerText = n; // Optional: show level number
                    } else {
                        cell.style.background = 'transparent';
                        cell.style.border = '1px dashed var(--border-color)';
                    }
                    grid.appendChild(cell);
                }
            }

            rackDiv.appendChild(grid);
            racksContainer.appendChild(rackDiv);
        });

        ruaDiv.appendChild(racksContainer);
        container.appendChild(ruaDiv);
    });
}

function renderGridView(data) {
    const grid = document.getElementById('locationsGrid');
    grid.innerHTML = '';

    if (data.length === 0) {
        grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; color:var(--text-secondary); padding:2rem;">Nenhum endere&ccedil;o encontrado.</div>';
        return;
    }

    const ps = locationsState.PAGE_SIZE_GRID;
    const page = locationsState.gridPage;
    const totalPages = Math.ceil(data.length / ps);
    const slice = data.slice(page * ps, (page + 1) * ps);

    slice.forEach(loc => {
        const card = document.createElement('div');
        card.className = 'location-card';

        const colors = {
            'LIVRE': { bg: 'rgba(16, 185, 129, 0.1)', border: '#10b981', text: '#10b981' },
            'OCUPADO': { bg: 'rgba(239, 68, 68, 0.1)', border: '#ef4444', text: '#ef4444' },
            'BLOQUEADO': { bg: 'rgba(245, 158, 11, 0.1)', border: '#f59e0b', text: '#f59e0b' }
        };
        const c = colors[loc.status] || colors['LIVRE'];

        card.style.cssText = `background:${c.bg};border:1px solid ${c.border};border-radius:6px;padding:0.6rem;text-align:center;cursor:pointer;transition:transform 0.15s;`;
        card.onmouseenter = () => card.style.transform = 'scale(1.05)';
        card.onmouseleave = () => card.style.transform = 'scale(1)';
        card.onclick = () => showLocationActions(loc.id);
        card.innerHTML = `
            <div style="font-size:0.65rem;color:var(--text-secondary);">R${loc.rua} P${loc.predio}</div>
            <div style="font-weight:700;font-size:1rem;margin:0.15rem 0;letter-spacing:0.5px;">${loc.apto}</div>
            <div style="font-size:0.6rem;font-weight:600;color:${c.text};">${loc.status}</div>`;
        grid.appendChild(card);
    });

    // Pagination bar
    if (totalPages > 1) {
        const bar = document.createElement('div');
        bar.style.cssText = 'grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:.5rem;padding:.75rem 0;';
        bar.innerHTML = `
            <button class="btn btn-secondary" style="padding:.3rem .7rem;font-size:.8rem;" ${page === 0 ? 'disabled' : ''}
                onclick="locationsState.gridPage=${page - 1};renderGridView(locationsState._filteredCache)">&laquo; Ant</button>
            <span style="font-size:.8rem;color:var(--text-secondary);">P&aacute;g ${page + 1} / ${totalPages} &bull; ${data.length} end.</span>
            <button class="btn btn-secondary" style="padding:.3rem .7rem;font-size:.8rem;" ${page >= totalPages - 1 ? 'disabled' : ''}
                onclick="locationsState.gridPage=${page + 1};renderGridView(locationsState._filteredCache)">Prox &raquo;</button>`;
        grid.appendChild(bar);
    }
}

function renderTableView(data) {
    const tbody = document.getElementById('locationsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const cfg = (typeof getEnderecamentoConfig === 'function') ? getEnderecamentoConfig() : {
        lblRua: 'RUA', lblPredio: 'PRÉDIO', lblApto: 'APTO', camposCustomizados: []
    };

    const thead = document.getElementById('locationsTableHead');
    const customVisible = (cfg.camposCustomizados || []).filter(c => {
        if (!c || c.exibirTabela === false) return false;
        const lbl = String(c.nome || c.label || c.chave || c.key || '').trim().toLowerCase();
        if (!lbl) return false;
        if (['depósito', 'deposito', 'área', 'area', 'equipamento', 'operação', 'operacao', 'produto v.', 'nivel', 'nível'].includes(lbl)) return false;
        return true;
    });
    if (thead) {
        let customThs = customVisible.map(c => `<th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">${c.nome || c.label}</th>`).join('');
        thead.innerHTML = `
            <tr>
                <th style="padding:0.6rem; text-align:left; border-bottom:1px solid var(--border-color);">Endereço</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">${cfg.lblRua || 'Rua'}</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">${cfg.lblPredio || 'Prédio'}</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">${cfg.lblApto || 'Apartamento'}</th>
                ${customThs}
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Tipo</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Capacidade</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color);">Status</th>
                <th style="padding:0.6rem; text-align:center; border-bottom:1px solid var(--border-color); width:140px;">Ações</th>
            </tr>
        `;
    }

    const totalCols = 8 + customVisible.length;

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${totalCols}" style="text-align:center;padding:2rem;color:var(--text-secondary);">Nenhum endereço encontrado.</td></tr>`;
        return;
    }

    const ps = locationsState.PAGE_SIZE_TABLE;
    const page = locationsState.tablePage;
    const totalPages = Math.ceil(data.length / ps);
    const slice = data.slice(page * ps, (page + 1) * ps);

    const fragment = document.createDocumentFragment();
    slice.forEach(loc => {
        const colors = { 'LIVRE': '#10b981', 'OCUPADO': '#ef4444', 'BLOQUEADO': '#f59e0b' };
        const color = colors[loc.status] || '#94a3b8';

        let customTds = customVisible.map(c => {
            const k = c.chave || c.key;
            const val = (loc[k] !== undefined && loc[k] !== null && loc[k] !== '') ? loc[k] : '-';
            return `<td style="padding:0.5rem;text-align:center;font-size:0.75rem;color:var(--text-secondary);">${val}</td>`;
        }).join('');

        const endParts = String(loc.id || loc.address || '').split(/[-.]+/).filter(Boolean);
        const ruaVal = loc.rua || loc.street || endParts[0] || '-';
        const predioVal = loc.predio || loc.building || endParts[1] || '-';
        const aptoVal = loc.apartamento || loc.apto || loc.posicao || (endParts.length >= 4 ? endParts.slice(2).join('.') : endParts[2]) || '-';

        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid var(--border-color)';
        tr.innerHTML = `
            <td style="padding:0.5rem 0.6rem;font-weight:600;white-space:nowrap;">${loc.id}</td>
            <td style="padding:0.5rem;text-align:center;">${ruaVal}</td>
            <td style="padding:0.5rem;text-align:center;">${predioVal}</td>
            <td style="padding:0.5rem;text-align:center;">${aptoVal}</td>
            ${customTds}
            <td style="padding:0.5rem;text-align:center;"><span style="background:var(--bg-lighter);padding:2px 6px;border-radius:4px;font-size:0.7rem;">${loc.tipo || 'Padrão'}</span></td>
            <td style="padding:0.5rem;text-align:center;font-size:0.75rem;color:var(--text-secondary);">${loc.capacidade || '-'}</td>
            <td style="padding:0.5rem;text-align:center;">
                <span style="background:${color}22;color:${color};padding:0.2rem 0.5rem;border-radius:4px;font-size:0.75rem;font-weight:600;">${loc.status}</span>
            </td>
            <td style="padding:0.5rem;text-align:center;display:flex;align-items:center;justify-content:center;gap:4px;">
                <button onclick="window.openEditarEnderecoModal && window.openEditarEnderecoModal('${loc.id}')" style="background:none;border:none;cursor:pointer;color:var(--primary-color,#3b82f6);" title="Editar Endereço e Campos">
                    <span class="material-icons-round" style="font-size:1.1rem;">edit</span>
                </button>
                <button onclick="window.WmsEtiquetas && WmsEtiquetas.imprimirEtiquetaHtml({ endereco: '${loc.id}', tipo: '${loc.tipo || 'PICKING'}' })" style="background:none;border:none;cursor:pointer;color:var(--primary-color,#3b82f6);" title="Imprimir Etiqueta Térmica / ZPL">
                    <span class="material-icons-round" style="font-size:1.1rem;">qr_code_2</span>
                </button>
                <button onclick="toggleBlock('${loc.id}')" style="background:none;border:none;cursor:pointer;color:${loc.status === 'BLOQUEADO' ? '#10b981' : '#f59e0b'};" title="${loc.status === 'BLOQUEADO' ? 'Desbloquear' : 'Bloquear'}">
                    <span class="material-icons-round" style="font-size:1.1rem;">${loc.status === 'BLOQUEADO' ? 'lock_open' : 'lock'}</span>
                </button>
                <button onclick="deleteLocation('${loc.id}')" style="background:none;border:none;cursor:pointer;color:#ef4444;" title="Excluir">
                    <span class="material-icons-round" style="font-size:1.1rem;">delete</span>
                </button>
            </td>`;
        fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);

    // Pagination bar below table
    const paginationEl = document.getElementById('locationsTablePagination');
    if (paginationEl) {
        if (totalPages > 1) {
            paginationEl.innerHTML = `
                <button class="btn btn-secondary" style="padding:.3rem .7rem;font-size:.8rem;" ${page === 0 ? 'disabled' : ''}
                    onclick="locationsState.tablePage=${page - 1};renderTableView(locationsState._filteredCache)">&laquo; Anterior</button>
                <span style="font-size:.82rem;color:var(--text-secondary);">
                    Pág <strong>${page + 1}</strong> de ${totalPages} &bull; ${data.length.toLocaleString('pt-BR')} endereços
                </span>
                <button class="btn btn-secondary" style="padding:.3rem .7rem;font-size:.8rem;" ${page >= totalPages - 1 ? 'disabled' : ''}
                    onclick="locationsState.tablePage=${page + 1};renderTableView(locationsState._filteredCache)">Próxima &raquo;</button>`;
        } else {
            paginationEl.innerHTML = `<span style="font-size:.82rem;color:var(--text-secondary);">${data.length.toLocaleString('pt-BR')} endereços</span>`;
        }
    }
}

// --- Actions ---
window.showLocationActions = function (id) {
    const loc = locationsState.gridData.find(x => x.id === id);
    if (!loc) return;

    const action = prompt(
        `Endereço: ${loc.id}\nStatus: ${loc.status}\n\nDigite a ação:\n1 - Bloquear/Desbloquear\n2 - Imprimir Etiqueta Térmica/ZPL\n3 - Editar Endereço e Campos\n4 - Excluir\n5 - Cancelar`
    );

    if (action === '1') toggleBlock(id);
    else if (action === '2') {
        if (window.WmsEtiquetas) {
            WmsEtiquetas.imprimirEtiquetaHtml({ endereco: loc.id, tipo: loc.tipo || 'PICKING' });
        } else {
            alert('Módulo de etiquetas indisponível.');
        }
    } else if (action === '3') {
        if (window.openEditarEnderecoModal) {
            window.openEditarEnderecoModal(id);
        }
    } else if (action === '4') deleteLocation(id);
}

window.toggleBlock = function (id) {
    let data = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const loc = data.find(x => x.id === id);
    if (!loc) return;

    if (loc.status === 'BLOQUEADO') {
        loc.status = 'LIVRE';
    } else if (loc.status === 'LIVRE') {
        loc.status = 'BLOQUEADO';
    } else {
        alert('Não é possível bloquear um endereço ocupado.');
        return;
    }

    localStorage.setItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(data));
    // ☁️ Write-through: sincronizar status do endereço no Firestore
    if (window.WmsStore) WmsStore.atualizarEndereco(loc.id, { status: loc.status }).catch(e => console.warn('[Sync]', e));
    locationsState.gridData = data;
    filterGrid();
    updateDashboardStats();
}

window.deleteLocation = function (id) {
    if (!confirm(`Excluir endereço ${id}?`)) return;

    let data = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    data = data.filter(x => x.id !== id);
    localStorage.setItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(data));
    // ☁️ Write-through: remover endereço do Firestore
    if (window.WmsStore) WmsStore.excluirEndereco(id).catch(e => console.warn('[Sync]', e));
    locationsState.gridData = data;
    filterGrid();
    updateDashboardStats();
}

// =============================================================================
// IMPORTAR EXCEL — SheetJS
// =============================================================================

let _xlsRows = [];   // raw rows parsed from file
let _xlsCols = [];   // column headers

const _XLS_FIELD_LABELS = {
    rua: 'Rua',
    predio: 'Prédio',
    apartamento: 'Apartamento',
    filial: 'Filial / Sufixo',
    endereco: 'Endereço Completo',
    tipo: 'Tipo',
    produto_vinculado: 'Produto Vinculado',
    capacidade: 'Capacidade',
    status: 'Status',
};

const _XLS_SYNONYMS = {
    rua: ['rua', 'corredor', 'aisle', 'street'],
    predio: ['prédio', 'predio', 'coluna', 'bay', 'bloco', 'blk', 'column'],
    apartamento: ['apartamento', 'apto', 'apart', 'posição', 'posicao', 'pos', 'position', 'nível', 'nivel', 'andar'],
    filial: ['filial', 'sufixo', 'loja', 'emp', 'deposito', 'depósito'],
    endereco: ['endereço', 'endereco', 'address', 'id', 'end', 'código', 'codigo'],
    tipo: ['tipo', 'type', 'categoria', 'category'],
    produto_vinculado: ['produto', 'produto vinculado', 'item', 'sku', 'material', 'codigo de barras'],
    capacidade: ['capacidade', 'capacity', 'peso maximo', 'kg', 'volume', 'peso'],
    status: ['status', 'situação', 'situacao', 'state'],
};

function _xlsAutoDetect(headers) {
    const map = {};
    headers.forEach(h => {
        const hn = h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (const [field, synonyms] of Object.entries(_XLS_SYNONYMS)) {
            if (!map[field] && synonyms.some(s => hn.includes(s))) {
                map[field] = h;
            }
        }
    });
    return map;
}

// --- Toast notification helper ---
// Inject @keyframes spin if missing
if (!document.getElementById('_wmsSpinStyle')) {
    const s = document.createElement('style');
    s.id = '_wmsSpinStyle';
    s.textContent = '@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}';
    document.head.appendChild(s);
}
function _showToast(msg, type) {
    let toast = document.getElementById('_wmsToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = '_wmsToast';
        toast.style.cssText = [
            'position:fixed;top:1rem;right:1rem;z-index:99999;',
            'padding:.75rem 1.25rem;border-radius:10px;',
            'font-size:.875rem;font-weight:600;',
            'display:flex;align-items:center;gap:.5rem;',
            'box-shadow:0 8px 32px rgba(0,0,0,.4);',
            'transform:translateY(-80px);opacity:0;',
            'transition:all .3s cubic-bezier(.34,1.56,.64,1);',
            'pointer-events:none;'
        ].join('');
        document.body.appendChild(toast);
    }
    const colors = {
        success: { bg: '#10b981', icon: 'check_circle' },
        info: { bg: '#3b82f6', icon: 'info' },
        warn: { bg: '#f59e0b', icon: 'warning' },
        error: { bg: '#ef4444', icon: 'error' }
    };
    const c = colors[type] || colors.info;
    toast.style.background = c.bg;
    toast.style.color = '#fff';
    toast.innerHTML = '<span class="material-icons-round" style="font-size:1.1rem;">' + c.icon + '</span>' + msg;
    // Slide in
    requestAnimationFrame(() => {
        toast.style.transform = 'translateY(0)';
        toast.style.opacity = '1';
    });
    // Slide out after 3s
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
        toast.style.transform = 'translateY(-80px)';
        toast.style.opacity = '0';
    }, 3000);
}
window._showToast = _showToast;

window.openXlsImport = function (triggerBtn) {
    // Ensure SheetJS is loaded
    if (!window.XLSX && !document.querySelector('script[data-sheetjs]')) {
        const sc = document.createElement('script');
        sc.setAttribute('data-sheetjs', '1');
        sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        sc.onload = () => console.log('SheetJS carregado');
        document.head.appendChild(sc);
    }
    // ── Feedback imediato: toast + animação no botão ──────────────────────────
    _showToast('Abrindo importador...', 'info');

    // Animate the trigger button if we can find it
    const _btn = triggerBtn || document.querySelector('[onclick*="openXlsImport"]');
    if (_btn) {
        const _orig = _btn.innerHTML;
        _btn.style.transition = 'all .2s';
        _btn.style.background = '#10b981';
        _btn.style.color = '#fff';
        _btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;animation:spin .8s linear infinite;display:inline-block;">autorenew</span> Abrindo...';
        _btn.disabled = true;
        setTimeout(() => {
            _btn.innerHTML = _orig;
            _btn.style.background = '';
            _btn.style.color = '';
            _btn.disabled = false;
        }, 1500);
    }
    // ─────────────────────────────────────────────────────────────────────────

    _xlsRows = []; _xlsCols = [];


    // Create modal on-demand if it doesn't exist in DOM yet
    if (!document.getElementById('modalXlsImport')) {
        const wrapper = document.createElement('div');
        wrapper.id = 'modalXlsImport';
        wrapper.style.cssText = 'display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.85);z-index:9999;align-items:center;justify-content:center;';
        wrapper.innerHTML = [
            '<div class="card" style="width:100%;max-width:780px;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.9);">',
            '<div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">',
            '<h3 style="display:flex;align-items:center;gap:.5rem;"><span class="material-icons-round" style="color:#10b981;">table_view</span>Importar Endere\u00e7os do Excel</h3>',
            '<span class="material-icons-round" style="cursor:pointer;color:var(--text-secondary);" onclick="closeXlsImport()">close</span>',
            '</div>',
            '<div style="overflow-y:auto;padding:1.5rem;display:flex;flex-direction:column;gap:1.25rem;">',
            '<div id="xls-step1">',
            '<div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem;">Passo 1 \u2014 Selecione o arquivo</div>',
            '<div id="xls-drop" onclick="document.getElementById(\'xls-file-input\').click()" style="border:2px dashed var(--border-color);border-radius:12px;padding:2.5rem;text-align:center;cursor:pointer;transition:all .2s;color:var(--text-secondary);" ondragover="event.preventDefault();this.style.borderColor=\'#10b981\';this.style.background=\'rgba(16,185,129,.06)\';" ondragleave="this.style.borderColor=\'\';this.style.background=\'\';" ondrop="xlsDrop(event)">',
            '<span class="material-icons-round" style="font-size:3rem;display:block;margin-bottom:.5rem;color:#10b981;opacity:.7;">upload_file</span>',
            '<div style="font-size:.9rem;font-weight:600;">Arraste o arquivo aqui ou clique para selecionar</div>',
            '<div style="font-size:.75rem;margin-top:.35rem;opacity:.6;">.xlsx &middot; .xls &middot; .csv</div>',
            '<input id="xls-file-input" type="file" accept=".xlsx,.xls,.csv" style="display:none;" onchange="xlsLoadFile(this.files[0])">',
            '</div>',
            '<div style="font-size:.78rem;color:var(--text-secondary);margin-top:.75rem;background:rgba(16,185,129,.06);border-left:3px solid #10b981;padding:.65rem .85rem;border-radius:6px;">',
            '<strong>Colunas esperadas:</strong> <code>DEPOSITO</code>, <code>AREA</code>, <code>RUA</code>, <code>PREDIO</code>, <code>NIVEL</code>, <code>APTO</code>, <code>ENDERE\u00c7O</code>, <code>TIPO</code>, <code>EQUIPAMENTO</code>, <code>OPERA\u00c7\u00c3O</code>, <code>PRODUTO VINCULADO</code>, <code>CAPACIDADE</code>. Status calculado automaticamente pelo produto vinculado.',
            '</div>',
            '</div>',
            '<div id="xls-step2" style="display:none;">',
            '<div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem;">Passo 2 \u2014 Mapeamento de Colunas</div>',
            '<div id="xls-mapping" style="display:grid;grid-template-columns:repeat(3,1fr);gap:.65rem;margin-bottom:1rem;"></div>',
            '<div style="font-size:.8rem;font-weight:600;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">Preview (primeiras 8 linhas)</div>',
            '<div id="xls-preview" style="overflow-x:auto;border:1px solid var(--border-color);border-radius:8px;max-height:240px;overflow-y:auto;"></div>',
            '<div id="xls-summary" style="margin-top:.75rem;font-size:.82rem;"></div>',
            '</div>',
            '</div>',
            '<div style="padding:1rem 1.5rem;border-top:1px solid var(--border-color);display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">',
            '<button class="btn btn-secondary" onclick="closeXlsImport()">Cancelar</button>',
            '<button id="xls-btn-import" class="btn btn-primary" style="display:none;" onclick="xlsConfirmImport()">',
            '<span class="material-icons-round" style="font-size:1rem;">download_done</span> Importar Endere\u00e7os',
            '</button>',
            '</div>',
            '</div>'
        ].join('');
        document.body.appendChild(wrapper);
    }

    // Reset state
    const step2 = document.getElementById('xls-step2');
    const btnImp = document.getElementById('xls-btn-import');
    const drop = document.getElementById('xls-drop');
    if (step2) step2.style.display = 'none';
    if (btnImp) btnImp.style.display = 'none';

    // Restore drop zone to original state
    if (drop) {
        drop.style.borderColor = '';
        drop.style.background = '';
        drop.innerHTML = [
            '<span class="material-icons-round" style="font-size:3rem;display:block;margin-bottom:.5rem;color:#10b981;opacity:.7;">upload_file</span>',
            '<div style="font-size:.9rem;font-weight:600;">Arraste o arquivo aqui ou clique para selecionar</div>',
            '<div style="font-size:.75rem;margin-top:.35rem;opacity:.6;">.xlsx &middot; .xls &middot; .csv</div>',
            '<input id="xls-file-input" type="file" accept=".xlsx,.xls,.csv" style="display:none;" onchange="xlsLoadFile(this.files[0])">'
        ].join('');
    }

    document.getElementById('modalXlsImport').style.display = 'flex';
};

window.closeXlsImport = function () {
    const modal = document.getElementById('modalXlsImport');
    if (modal) modal.style.display = 'none';
};

window.xlsDrop = function (e) {
    e.preventDefault();
    const drop = document.getElementById('xls-drop');
    if (drop) { drop.style.borderColor = ''; drop.style.background = ''; }
    const file = e.dataTransfer?.files?.[0];
    if (file) xlsLoadFile(file);
};

window.xlsLoadFile = function (file) {
    if (!file) return;

    const drop = document.getElementById('xls-drop');
    if (drop) {
        drop.style.borderColor = '#10b981';
        drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;display:block;margin-bottom:.4rem;color:#10b981;">hourglass_top</span>
            <div style="font-weight:600;color:#10b981;">${file.name}</div>
            <div style="font-size:.75rem;color:var(--text-secondary);margin-top:.2rem;">Aguardando biblioteca... &#9650;</div>`;
    }

    const doRead = () => {
        if (drop) {
            drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;display:block;margin-bottom:.4rem;color:#10b981;">hourglass_top</span>
                <div style="font-weight:600;color:#10b981;">${file.name}</div>
                <div style="font-size:.75rem;color:var(--text-secondary);margin-top:.2rem;">Lendo arquivo...</div>`;
        }
        const reader = new FileReader();
        reader.onload = ev => {
            try {
                const wb = XLSX.read(ev.target.result, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const data = XLSX.utils.sheet_to_json(ws, { defval: '' });

                if (!data || data.length === 0) {
                    if (drop) drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;color:#ef4444;">error</span><div style="color:#ef4444;font-weight:600;">Planilha vazia ou sem dados.</div>`;
                    return;
                }

                // Update drop zone to success state
                if (drop) {
                    drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;display:block;margin-bottom:.4rem;color:#10b981;">check_circle</span>
                        <div style="font-weight:600;color:#10b981;">${file.name}</div>
                        <div style="font-size:.75rem;color:#10b981;margin-top:.2rem;">&#10003; ${data.length.toLocaleString('pt-BR')} linhas carregadas com sucesso</div>`;
                }

                _xlsRows = data;
                _xlsCols = Object.keys(data[0]);
                _xlsRenderMapping(_xlsAutoDetect(_xlsCols));

            } catch (err) {
                if (drop) drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;color:#ef4444;">error</span><div style="color:#ef4444;font-weight:600;">Erro: ${err.message}</div>`;
                console.error('xlsLoadFile error:', err);
            }
        };
        reader.readAsArrayBuffer(file);
    };

    if (window.XLSX) {
        doRead();
    } else {
        // SheetJS not loaded yet — inject and wait
        if (!document.querySelector('script[data-sheetjs]')) {
            const sc = document.createElement('script');
            sc.setAttribute('data-sheetjs', '1');
            sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            sc.onload = () => { console.log('SheetJS carregado'); doRead(); };
            sc.onerror = () => {
                if (drop) drop.innerHTML = `<span class="material-icons-round" style="font-size:2rem;color:#ef4444;">wifi_off</span><div style="color:#ef4444;font-weight:600;">Falha ao carregar biblioteca. Verifique a conexão.</div>`;
            };
            document.head.appendChild(sc);
        } else {
            // Script tag exists but still loading — poll
            const poll = setInterval(() => {
                if (window.XLSX) { clearInterval(poll); doRead(); }
            }, 200);
            setTimeout(() => clearInterval(poll), 15000); // timeout 15s
        }
    }
};

function _xlsRenderMapping(autoMap) {
    const step2 = document.getElementById('xls-step2');
    const mapDiv = document.getElementById('xls-mapping');

    const opts = `<option value="">(ignorar)</option>` +
        _xlsCols.map(c => `<option value="${c}">${c}</option>`).join('');

    mapDiv.innerHTML = Object.entries(_XLS_FIELD_LABELS).map(([field, label]) => {
        const sel = autoMap[field] || '';
        return `
        <div>
            <label style="font-size:.73rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;
                font-weight:600;">${label}</label>
            <select id="xls-map-${field}" class="form-input" style="width:100%;font-size:.82rem;"
                onchange="_xlsUpdatePreview()">
                ${opts.replace(`value="${sel}"`, `value="${sel}" selected`)}
            </select>
        </div>`;
    }).join('');

    step2.style.display = 'block';
    _xlsUpdatePreview();
}

window._xlsUpdatePreview = function () {
    const rows = _xlsRows.slice(0, 8);
    const parsed = rows.map(_xlsParseRow).filter(Boolean);

    const preview = document.getElementById('xls-preview');
    const summary = document.getElementById('xls-summary');

    if (parsed.length === 0) {
        preview.innerHTML = '<div style="padding:1rem;text-align:center;color:var(--text-secondary);font-size:.82rem;">Nenhum dado válido com o mapeamento atual.<br><strong style="color:#f59e0b;">⚠ Verifique se a coluna "Endereço Completo" ou "Rua" e "Prédio" estão mapeadas.</strong></div>';
        // Não esconde o botão — mantém visível para o usuário tentar
        const btnImpEl = document.getElementById('xls-btn-import');
        if (btnImpEl) {
            btnImpEl.style.display = 'flex';
            btnImpEl.disabled = true;
            btnImpEl.style.background = '#f59e0b';
            btnImpEl.title = 'Mapeamento inválido — verifique as colunas acima';
            btnImpEl.innerHTML = '<span class="material-icons-round" style="font-size:1rem;">warning</span> Verifique o mapeamento';
        }
        return;
    }

    preview.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:.78rem;">
        <thead>
            <tr style="background:var(--bg-dark);position:sticky;top:0;">
                ${['Endereço', 'Rua', 'Prédio', 'Apartamento', 'Filial', 'Status', 'Tipo', 'Capacidade'].map(h =>
        `<th style="padding:.4rem .6rem;text-align:left;border-bottom:1px solid var(--border-color);color:var(--text-secondary);white-space:nowrap;">${h}</th>`
    ).join('')}
            </tr>
        </thead>
        <tbody>
            ${parsed.map(r => `
            <tr style="border-bottom:1px solid var(--border-color)44;">
                <td style="padding:.35rem .6rem;font-family:monospace;font-weight:700;color:#818cf8;white-space:nowrap;">${r.id}</td>
                <td style="padding:.35rem .6rem;">${r.rua}</td>
                <td style="padding:.35rem .6rem;">${r.predio}</td>
                <td style="padding:.35rem .6rem;">${r.apartamento}</td>
                <td style="padding:.35rem .6rem;">${r.filial || ''}</td>
                <td style="padding:.35rem .6rem;">
                    <span style="background:${{ LIVRE: '#10b98122', OCUPADO: '#3b82f622', BLOQUEADO: '#f59e0b22' }[r.status] || '#94a3b822'};
                        color:${{ LIVRE: '#10b981', OCUPADO: '#3b82f6', BLOQUEADO: '#f59e0b' }[r.status] || '#94a3b8'};
                        border-radius:4px;padding:.1rem .4rem;font-size:.7rem;font-weight:600;">${r.status}</span>
                </td>
                <td style="padding:.35rem .6rem;">${r.tipo}</td>
                <td style="padding:.35rem .6rem;">${r.capacidade}</td>
            </tr>`).join('')}
        </tbody>
    </table>`;

    const totalAll = _xlsRows.map(_xlsParseRow).filter(Boolean).length;
    const existing = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const existingIds = new Set(existing.map(l => l.id));
    const newCount = _xlsRows.map(_xlsParseRow).filter(r => r && !existingIds.has(r.id)).length;
    const dupCount = totalAll - newCount;

    summary.innerHTML = `
    <div style="display:flex;gap:.75rem;flex-wrap:wrap;">
        <span style="background:rgba(16,185,129,.1);color:#10b981;border-radius:6px;padding:.3rem .7rem;">
            ✅ ${totalAll} endereços válidos
        </span>
        <span style="background:rgba(59,130,246,.1);color:#3b82f6;border-radius:6px;padding:.3rem .7rem;">
            🆕 ${newCount} novos
        </span>
        ${dupCount > 0 ? `<span style="background:rgba(59,130,246,.1);color:#3b82f6;border-radius:6px;padding:.3rem .7rem;">
            🔄 ${dupCount} existentes (serão atualizados)</span>` : ''}
        <span style="font-size:.75rem;color:var(--text-secondary);align-self:center;">
            Total na planilha: ${_xlsRows.length} linhas
        </span>
    </div>`;

    const btnEl = document.getElementById('xls-btn-import');
    if (btnEl) {
        btnEl.style.display = 'flex';
        btnEl.disabled = false;
        btnEl.style.background = '';
        btnEl.title = '';
        let btnLabel = 'Confirmar Importação';
        if (newCount > 0 && dupCount > 0) {
            btnLabel = `Importar ${newCount} novos + Atualizar ${dupCount} existentes`;
        } else if (newCount > 0) {
            btnLabel = `Importar ${newCount} endereços`;
        } else if (dupCount > 0) {
            btnLabel = `Atualizar ${dupCount} endereços existentes`;
        }
        btnEl.innerHTML = '<span class="material-icons-round" style="font-size:1rem;">download_done</span> ' + btnLabel;
    }
};

function _xlsParseRow(row) {
    const g = id => {
        const sel = document.getElementById(`xls-map-${id}`);
        if (sel && sel.value && row.hasOwnProperty(sel.value)) {
            const val = row[sel.value];
            return val !== null && val !== undefined ? String(val).trim() : '';
        }
        return '';
    };

    // --- Try to get columns directly by name OR via mapping selects ---
    // Priority: mapped column via select > direct column name fallback
    const getOrFallback = (field, ...fallbackKeys) => {
        const mapped = g(field);
        if (mapped) return String(mapped).trim();
        // try raw row direct key match (case-insensitive)
        for (const k of fallbackKeys) {
            const found = Object.keys(row).find(rk => rk.toUpperCase() === k.toUpperCase());
            if (found && row[found] !== '' && row[found] !== null && row[found] !== undefined)
                return String(row[found]).trim();
        }
        return '';
    };

    // Lê RUA, PREDIO, APARTAMENTO e FILIAL preservando caracteres exatos (ex: 1., 1A, 1.1, .RED)
    let rua = getOrFallback('rua', 'RUA', 'CORREDOR');
    let predio = getOrFallback('predio', 'PREDIO', 'PRÉDIO', 'COLUNA', 'BAY');
    let apartamento = getOrFallback('apartamento', 'APARTAMENTO', 'APTO', 'POSICAO', 'POSIÇÃO', 'NIVEL', 'NÍVEL');
    let filial = getOrFallback('filial', 'FILIAL', 'SUFIXO', 'DEPOSITO', 'DEPÓSITO');
    const endId = getOrFallback('endereco', 'ENDEREÇO', 'ENDERECO', 'ADDRESS');

    let id = '';
    if (endId && (!rua || !predio)) {
        id = endId.trim().toUpperCase();
        const parts = id.split(/[-.]+/).filter(Boolean);
        if (!rua) rua = parts[0] || '';
        if (!predio) predio = parts[1] || '';
        if (!apartamento) apartamento = (parts.length >= 4 ? parts.slice(2).join('.') : parts[2]) || '';
    } else {
        if (!rua || !predio) return null;
        const temFormatoPontoOuLetra = /[.\-A-Za-z]/.test(rua + predio + apartamento + filial);
        if (temFormatoPontoOuLetra) {
            const rSep = (rua && !/[.\-]$/.test(rua)) ? '.' : '';
            const pSep = (predio && apartamento && !/[.\-A-Za-z]$/.test(predio) && !/^[.\-]/.test(apartamento)) ? '.' : '';
            const fSep = (filial && !/^[.\-]/.test(filial)) ? '.' : '';
            id = `${rua}${rSep}${predio}${pSep}${apartamento}${filial ? fSep + filial : ''}`.toUpperCase();
        } else {
            const ruaN = String(rua).padStart(2, '0');
            const predioN = String(predio).padStart(2, '0');
            const aptoN = String(apartamento || '01').padStart(2, '0');
            id = `${ruaN}-${predioN}-${aptoN}`;
        }
    }

    if (!id) return null;

    const ruaClean = String(rua || '').replace(/\.+$/, '');
    const tipo = getOrFallback('tipo', 'TIPO', 'TYPE') || 'Picking';
    const produto_vinculado = getOrFallback('produto_vinculado', 'PRODUTO VINCULADO', 'PRODUTO V.', 'PRODUTO V', 'PRODUTO', 'SKU', 'ITEM', 'MATERIAL');
    const capacidade = getOrFallback('capacidade', 'CAPACIDADE', 'CAPACITY', 'KG', 'PESO');

    // Status: auto-calculado por produto_vinculado
    // Se PRODUTO VINCULADO preenchido → OCUPADO, vazio → LIVRE
    // STATUS=BLOQUEADO na planilha é preservado
    const rawStatus = getOrFallback('status', 'STATUS', 'SITUACAO', 'SITUAÇÃO').toUpperCase();
    let status;
    if (rawStatus === 'BLOQUEADO') {
        status = 'BLOQUEADO';
    } else if (rawStatus === 'OCUPADO') {
        status = 'OCUPADO';
    } else if (produto_vinculado && produto_vinculado !== '' && produto_vinculado !== '0') {
        status = 'OCUPADO';
    } else if (rawStatus === 'LIVRE') {
        status = 'LIVRE';
    } else {
        status = 'LIVRE';
    }

    return {
        id,
        rua: ruaClean, predio, apartamento, apto: apartamento, filial,
        status, tipo, produto_vinculado, capacidade
    };
}

window.xlsConfirmImport = function () {
    const parsed = _xlsRows.map(_xlsParseRow).filter(Boolean);
    if (parsed.length === 0) {
        _showToast('Nenhum dado válido para importar.', 'warn');
        return;
    }

    // ── Feedback imediato no botão ──────────────────────────────────────────
    const btn = document.getElementById('xls-btn-import');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.style.background = '#10b981';
        btn.style.color = '#fff';
        btn.style.opacity = '0.9';
        btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;animation:spin .8s linear infinite;display:inline-block;">autorenew</span> Processando ' + parsed.length.toLocaleString('pt-BR') + ' endereços...';
    }
    _showToast('Processando ' + parsed.length.toLocaleString('pt-BR') + ' endereços...', 'info');
    // ────────────────────────────────────────────────────────────────────────

    // ── Processar de forma assíncrona para UI não travar ─────────────────────
    setTimeout(async () => {
        try {
            // Merge com estado em memória (não depende de localStorage)
            const existingMap = new Map();
            (locationsState.gridData || []).forEach(loc => existingMap.set(loc.id, loc));

            let newCount = 0;
            let updatedCount = 0;

            parsed.forEach(r => {
                if (existingMap.has(r.id)) {
                    const loc = existingMap.get(r.id);
                    const fields = ['tipo', 'status', 'deposito', 'area', 'equipamento', 'operacao', 'produto_vinculado', 'capacidade'];
                    let changed = false;
                    fields.forEach(f => {
                        if (r[f] !== undefined && r[f] !== '' && loc[f] !== r[f]) {
                            loc[f] = r[f]; changed = true;
                        }
                    });
                    if (changed) updatedCount++;
                } else {
                    existingMap.set(r.id, r);
                    newCount++;
                }
            });

            const merged = Array.from(existingMap.values());

            // ── 1. Atualizar UI imediatamente (memória) ───────────────────────
            locationsState.gridData = merged;
            filterGrid();
            if (window.updateDashboardStats) updateDashboardStats();
            closeXlsImport();

            _showToast('Salvando ' + merged.length.toLocaleString('pt-BR') + ' endereços no banco...', 'info');

            // ── 2. Salvar direto no Firestore (fonte primária) ────────────────
            if (!window.WmsStore) {
                throw new Error('WmsStore não disponível. Verifique a conexão com o Firebase.');
            }

            await WmsStore.salvarEnderecosBatch(merged);

            // ── 3. Limpar localStorage (já está no Firestore) ─────────────────
            try {
                const key = 'wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
                localStorage.removeItem(key);
            } catch (e) { /* ignora */ }

            // ── 4. Toast de conclusão ─────────────────────────────────────────
            _showToast(
                '✅ ' + newCount + ' novos · ' + updatedCount + ' atualizados · ' + merged.length.toLocaleString('pt-BR') + ' total',
                'success'
            );

            console.log('[WMS Import] Salvo no Firestore: ' + merged.length + ' endereços.');

            // Reload 3D sempre (está na memória e pode estar visível)
            const wrap3d = document.getElementById('wms3d-canvas-wrap');
            if (wrap3d && window.WMS3D) {
                wrap3d.innerHTML = '';
                WMS3D.init(wrap3d);
                console.log('[WMS] 3D atualizado após importação.');
            }
            // Flag para forçar reinit ao navegar para 3D
            window._wms3dNeedsReload = true;


        } catch (e) {
            console.error('[Import] Erro:', e);
            _showToast('Erro: ' + e.message, 'error');
            if (btn) {
                btn.disabled = false;
                btn.style.background = '';
                btn.style.color = '';
                btn.style.opacity = '';
                btn.innerHTML = origHtml;
            }
        }
    }, 60);
};

window.zerarBaseWMS = async function () {
    if (!confirm("ATENÇÃO: Isso vai APAGAR TODOS os endereços do WMS definitivamente! Deseja continuar?")) return;

    document.body.style.cursor = 'wait';
    try {
        const apagados = await window.WmsStore.excluirTodosEnderecos();
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        localStorage.removeItem('wms_mock_data' + suf);
        alert(`Base limpa com sucesso! ${apagados} endereços removidos.`);
        window.location.reload();
    } catch (e) {
        console.error(e);
        alert("Erro ao limpar base: " + e.message);
    } finally {
        document.body.style.cursor = 'default';
    }
};
