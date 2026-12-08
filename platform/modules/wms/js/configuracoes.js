// ===========================================
// WMS Configurações
// cfg-geral, cfg-armazenagem, cfg-separacao,
// cfg-etiqueta, cfg-integracao
// ===========================================

window.loadConfigView = function (viewId) {
    const container = document.getElementById('view-dynamic');
    if (!container) return;

    switch (viewId) {
        case 'cfg-geral': renderCfgGeral(container); break;
        case 'cfg-armazenagem': renderCfgArmazenagem(container); break;
        case 'cfg-separacao': renderCfgSeparacao(container); break;
        case 'cfg-etiqueta': renderCfgEtiqueta(container); break;
        case 'cfg-integracao': renderCfgIntegracao(container); break;
        case 'cfg-galpao': renderCfgGalpao(container); break;
    }
};

const WMS_CONFIG_KEY = 'wms_config';
function getWmsConfig() { return JSON.parse(localStorage.getItem(WMS_CONFIG_KEY) || '{}'); }
function saveWmsConfig(cfg) { localStorage.setItem(WMS_CONFIG_KEY, JSON.stringify(cfg)); }

function renderCfgIntegracao(container) {
    if (!container) return;
    container.innerHTML = `
        <div style="padding:1rem;">
            <div id="erp-config-container"></div>
        </div>
    `;
    if (typeof ErpIntegration !== 'undefined') {
        ErpIntegration.initUI('wms');
    }
}

// ========================
// 1. CONFIGURAÇÕES GERAIS
// ========================
function renderCfgGeral(container) {
    const cfg = getWmsConfig();
    const g = cfg.geral || {};

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">settings</span>
                    Configurações Gerais
                </h3>
                <button class="btn btn-primary" onclick="salvarCfgGeral()">
                    <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar
                </button>
            </div>
            <div style="padding:1.5rem;">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
                    <div>
                        <label style="display:block; font-size:0.75rem; color:var(--text-secondary); margin-bottom:0.25rem; font-weight:500;">Nome do Armazém</label>
                        <input type="text" id="cfgNomeArmazem" class="form-input" style="width:100%;" value="${g.nomeArmazem || 'CD Parreira'}">
                    </div>
                    <div>
                        <label style="display:block; font-size:0.75rem; color:var(--text-secondary); margin-bottom:0.25rem; font-weight:500;">Código do CD</label>
                        <input type="text" id="cfgCodigoCD" class="form-input" style="width:100%;" value="${g.codigoCD || 'CD-01'}">
                    </div>
                    <div>
                        <label style="display:block; font-size:0.75rem; color:var(--text-secondary); margin-bottom:0.25rem; font-weight:500;">Fuso Horário</label>
                        <select id="cfgFuso" class="form-input" style="width:100%;">
                            <option value="America/Belem" ${g.fuso === 'America/Belem' ? 'selected' : ''}>Belém (GMT-3)</option>
                            <option value="America/Sao_Paulo" ${g.fuso === 'America/Sao_Paulo' ? 'selected' : ''}>São Paulo (GMT-3)</option>
                            <option value="America/Manaus" ${g.fuso === 'America/Manaus' ? 'selected' : ''}>Manaus (GMT-4)</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:0.75rem; color:var(--text-secondary); margin-bottom:0.25rem; font-weight:500;">CNPJ da Filial (Destinatário SEFAZ) *</label>
                        <input type="text" id="cfgCnpjFilial" class="form-input" style="width:100%; font-family:monospace;" placeholder="27.840.027/0001-49" value="${g.cnpjFilial || '27.840.027/0001-49'}">
                    </div>
                    <div>
                        <label style="display:block; font-size:0.75rem; color:var(--text-secondary); margin-bottom:0.25rem; font-weight:500;">Área Total (m²)</label>
                        <input type="number" id="cfgArea" class="form-input" style="width:100%;" value="${g.area || 5000}">
                    </div>
                </div>
                <hr style="border-color:var(--border-color); margin:1.5rem 0;">
                <h4 style="font-size:0.85rem; margin-bottom:1rem;">Opções Operacionais</h4>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
                    ${[
            ['cfgContagemCega', 'Contagem Cega no Recebimento', g.contagemCega !== false],
            ['cfgGerarLPN', 'Gerar LPN Automático', g.gerarLPN !== false],
            ['cfgConfSaidaObrig', 'Conferência de Saída Obrigatória', g.confSaidaObrig !== false],
            ['cfgWavePicking', 'Separação por Ondas', g.wavePicking !== false],
            ['cfgFIFO', 'FIFO na Separação', g.fifo !== false],
            ['cfgCrossDock', 'Permitir Cross-Docking', g.crossDock || false],
            ['cfgNotifEmail', 'Notificações por E-mail', g.notifEmail || false],
            ['cfgLogOperacoes', 'Log de Operações Detalhado', g.logOperacoes !== false]
        ].map(([id, label, checked]) => `
                        <label style="display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-size:0.85rem;">
                            <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--wms-primary);">
                            ${label}
                        </label>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

window.salvarCfgGeral = function () {
    const cfg = getWmsConfig();
    cfg.geral = {
        nomeArmazem: document.getElementById('cfgNomeArmazem').value,
        codigoCD: document.getElementById('cfgCodigoCD').value,
        fuso: document.getElementById('cfgFuso').value,
        cnpjFilial: document.getElementById('cfgCnpjFilial')?.value?.trim() || '',
        area: Number(document.getElementById('cfgArea').value),
        contagemCega: document.getElementById('cfgContagemCega').checked,
        gerarLPN: document.getElementById('cfgGerarLPN').checked,
        confSaidaObrig: document.getElementById('cfgConfSaidaObrig').checked,
        wavePicking: document.getElementById('cfgWavePicking').checked,
        fifo: document.getElementById('cfgFIFO').checked,
        crossDock: document.getElementById('cfgCrossDock').checked,
        notifEmail: document.getElementById('cfgNotifEmail').checked,
        logOperacoes: document.getElementById('cfgLogOperacoes').checked
    };
    saveWmsConfig(cfg);
    alert('✅ Configurações gerais salvas!');
};

// ========================
// 2. PARÂMETROS DE ARMAZENAGEM (PUTAWAY)
// ========================
function renderCfgArmazenagem(container) {
    const cfg = getWmsConfig();
    const p   = cfg.putaway || {};
    const ef  = cfg.enderecoFixo || {};

    const modoAtivo   = p.modo           || 'PICKING_DIRETO';
    const tipoEnd     = p.tipoEnderec    || 'FLUTUANTE';
    const periodo     = p.periodoAnalise || 30;
    const cortes      = p.cortesABC      || { a: 10, b: 30, c: 70 };
    const setores     = p.setores        || { A: 'PICK-A', B: 'PICK-B', C: 'PULMAO', D: 'FUNDO' };

    const _radio = (name, val, cur, label, desc) => `
        <label style="display:flex;align-items:flex-start;gap:.75rem;padding:.85rem;border-radius:10px;cursor:pointer;
            border:2px solid ${cur===val?'var(--wms-primary)':'var(--border-color)'};
            background:${cur===val?'rgba(99,102,241,.08)':'transparent'};transition:all .2s;">
            <input type="radio" name="${name}" value="${val}" ${cur===val?'checked':''} style="margin-top:.2rem;accent-color:var(--wms-primary);">
            <div>
                <div style="font-weight:600;font-size:.87rem;">${label}</div>
                <div style="font-size:.75rem;color:var(--text-secondary);margin-top:.2rem;">${desc}</div>
            </div>
        </label>`;

    const efRows = Object.entries(ef).map(([sku, v], i) => `
        <tr>
            <td><code style="font-size:.8rem;">${sku}</code></td>
            <td><input class="form-input ef-end" data-sku="${sku}" style="width:100%;padding:.3rem .5rem;font-size:.8rem;" value="${v.endereco||''}"></td>
            <td><input class="form-input ef-cap" data-sku="${sku}" type="number" style="width:80px;padding:.3rem .5rem;font-size:.8rem;" value="${v.capacidade||0}"></td>
            <td><input class="form-input ef-rep" data-sku="${sku}" type="number" style="width:80px;padding:.3rem .5rem;font-size:.8rem;" value="${v.pontoReposicao||0}"></td>
            <td><button onclick="cfgRemoverEndFixo('${sku}')" style="background:none;border:none;cursor:pointer;color:#ef4444;">
                <span class="material-icons-round" style="font-size:1rem;">delete</span></button></td>
        </tr>`).join('');

    container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:1.25rem;">

        <!-- Seção 1: Modo de Armazenagem -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">shelves</span>
                    Modo de Armazenagem
                </h3>
                <button class="btn btn-primary" onclick="salvarCfgArmazenagem()">
                    <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar
                </button>
            </div>
            <div style="padding:1.25rem;display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
                ${_radio('cfgModoArm','PICKING_DIRETO',modoAtivo,
                    '⚡ Picking Direto',
                    'Armazena direto no picking, ignorando FIFO/FEFO. Operador confirma ou ajusta o endereço sugerido.')}
                ${_radio('cfgModoArm','PULMAO',modoAtivo,
                    '🏭 Picking + Pulmão',
                    'Operador escolhe: ir para o picking ou para o pulmão (buffer). Sistema sugere o endereço conforme a escolha.')}
            </div>
        </div>

                <!-- Seção 2: Tipo de Endereçamento & Política de Picking -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">location_on</span>
                    Tipo de Endereçamento & Política de Picking
                </h3>
            </div>
            <div style="padding:1.25rem;display:flex;flex-direction:column;gap:1.25rem;">
                <div>
                    <label style="font-size:.82rem;font-weight:700;display:block;margin-bottom:.5rem;color:var(--text-primary);">
                        Modo de Endereçamento:
                    </label>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
                        ${_radio('cfgTipoEnd','FLUTUANTE',tipoEnd,
                            '🔄 Endereço Dinâmico / Caótico',
                            'Produto pode ser guardado livremente em qualquer endereço compatível sugerido pelo sistema.')}
                        ${_radio('cfgTipoEnd','FIXO',tipoEnd,
                            '📌 Endereço Fixo por Produto',
                            'Cada SKU possui endereço(s) pré-determinado(s) vinculados na tabela de endereços fixos.')}
                    </div>
                </div>

                <div style="border-top:1px solid rgba(255,255,255,.07);padding-top:1rem;">
                    <label style="font-size:.82rem;font-weight:700;display:block;margin-bottom:.5rem;color:var(--text-primary);">
                        Política de Picking por Produto:
                    </label>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
                        ${_radio('cfgLimitePicking','UNICO', (cfg.putaway?.limitePickingPorSku || 'UNICO'),
                            '🎯 Apenas 1 Endereço de Picking por Produto',
                            'O produto só pode ter 1 endereço de picking ativo. Qualquer excedente deve ir para o Pulmão.')}
                        ${_radio('cfgLimitePicking','MULTIPLO', (cfg.putaway?.limitePickingPorSku || 'UNICO'),
                            '📦 Múltiplos Endereços de Picking por Produto',
                            'O mesmo produto pode ocupar simultaneamente 2 ou mais endereços de picking (itens de alto giro).')}
                    </div>
                </div>

                <div style="border-top:1px solid rgba(255,255,255,.07);padding-top:1rem;display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                    <div>
                        <label style="font-size:.78rem;font-weight:600;display:block;margin-bottom:.35rem;">Ação em Divergência de Endereço Fixo</label>
                        <select id="cfgAcaoDivergencia" class="form-input" style="width:100%;">
                            <option value="ALERTAR" ${cfg.putaway?.acaoDivergencia === 'ALERTAR' ? 'selected' : ''}>⚠️ Alertar com Confirmação</option>
                            <option value="BLOQUEAR" ${cfg.putaway?.acaoDivergencia === 'BLOQUEAR' ? 'selected' : ''}>🛑 Bloquear Bipagem Fora do Fixo</option>
                            <option value="ATUALIZAR" ${cfg.putaway?.acaoDivergencia === 'ATUALIZAR' ? 'selected' : ''}>✏️ Permitir Atualizar Fixo no Inventário</option>
                        </select>
                    </div>
                    <div style="display:flex;align-items:center;padding-top:1.2rem;">
                        <label style="display:flex;align-items:center;gap:.5rem;font-size:.8rem;cursor:pointer;">
                            <input type="checkbox" id="cfgMisturaSku" ${cfg.putaway?.permiteMisturaSku !== false ? 'checked' : ''}>
                            <span>Permitir múltiplos produtos diferentes no mesmo endereço (vão compartilhado)</span>
                        </label>
                    </div>
                </div>
            </div>
        </div>

        <!-- Seção 3: Curva ABCD (visível sempre, mais relevante no modo FLUTUANTE) -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">bar_chart</span>
                    Configuração da Curva ABCD
                </h3>
                <button class="btn btn-secondary" onclick="cfgRecalcularCurva()">
                    <span class="material-icons-round" style="font-size:.9rem;">refresh</span> Recalcular Curva
                </button>
            </div>
            <div style="padding:1.25rem;display:flex;flex-direction:column;gap:1rem;">

                <p style="font-size:.8rem;color:var(--text-secondary);margin:0;">
                    A curva é calculada pela <strong>frequência de visitas de picking</strong> (nº de vezes que o operador
                    foi ao endereço buscar o produto, independentemente da quantidade coletada).
                </p>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                    <div>
                        <label style="font-size:.75rem;color:var(--text-secondary);display:block;margin-bottom:.3rem;">Período de Análise (dias)</label>
                        <input type="number" id="cfgPeriodo" class="form-input" style="width:100%;" value="${periodo}" min="7" max="365">
                    </div>
                </div>

                <div>
                    <label style="font-size:.8rem;font-weight:600;display:block;margin-bottom:.6rem;">Cortes por % de SKUs (do total)</label>
                    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem;">
                        ${[['A','cfgCorteA',cortes.a,'#10b981'],['B','cfgCorteB',cortes.b,'#0ea5e9'],['C','cfgCorteC',cortes.c,'#f59e0b']].map(([l,id,v,cor])=>`
                        <div>
                            <label style="font-size:.75rem;color:${cor};font-weight:600;display:block;margin-bottom:.3rem;">
                                Curva ${l} — Top ${v}%
                            </label>
                            <input type="number" id="${id}" class="form-input" style="width:100%;border-color:${cor}44;"
                                value="${v}" min="1" max="90" onchange="cfgAtualizarCortes()">
                        </div>`).join('')}
                    </div>
                    <div id="corte-preview" style="margin-top:.65rem;font-size:.75rem;color:var(--text-secondary);"></div>
                </div>

                <div>
                    <label style="font-size:.8rem;font-weight:600;display:block;margin-bottom:.6rem;">Setor Destino por Curva</label>
                    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:.75rem;">
                        ${[['A','#10b981'],['B','#0ea5e9'],['C','#f59e0b'],['D','#64748b']].map(([c,cor])=>`
                        <div>
                            <label style="font-size:.75rem;color:${cor};font-weight:600;display:block;margin-bottom:.3rem;">Curva ${c}</label>
                            <input type="text" id="cfgSetor${c}" class="form-input" style="width:100%;border-color:${cor}44;"
                                value="${setores[c]||''}" placeholder="ex: PICK-${c}">
                        </div>`).join('')}
                    </div>
                </div>

                <!-- Visualização atual da curva -->
                <div id="curva-atual" style="margin-top:.5rem;"></div>
            </div>
        </div>

        <!-- Seção 4: Endereço Fixo por Produto (visível sempre mas mais usada no modo FIXO) -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">inventory_2</span>
                    Endereços Fixos por Produto
                </h3>
                <button class="btn btn-primary" onclick="cfgAddEndFixo()">
                    <span class="material-icons-round" style="font-size:1rem;">add</span> Adicionar SKU
                </button>
            </div>
            <div style="overflow-x:auto;padding:0 1rem 1rem;">
                <table class="data-table" id="ef-table">
                    <thead><tr>
                        <th>SKU</th><th>Endereço</th><th>Capacidade</th><th>Ponto Repos.</th><th></th>
                    </tr></thead>
                    <tbody id="ef-tbody">${efRows || '<tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text-secondary);">Nenhum endereço fixo configurado.</td></tr>'}</tbody>
                </table>
                <button class="btn btn-secondary" style="margin-top:.75rem;" onclick="cfgSalvarEndFixos()">
                    <span class="material-icons-round" style="font-size:.9rem;">save</span> Salvar Endereços
                </button>
            </div>
        </div>
    </div>`;

    cfgAtualizarCortes();
    cfgCarregarCurvaAtual();
}

window.salvarCfgArmazenagem = function () {
    const cfg = getWmsConfig();
    cfg.putaway = {
        modo:          document.querySelector('[name="cfgModoArm"]:checked')?.value || 'PICKING_DIRETO',
        tipoEnderec:   document.querySelector('[name="cfgTipoEnd"]:checked')?.value || 'FLUTUANTE',
        periodoAnalise: Number(document.getElementById('cfgPeriodo')?.value || 30),
        cortesABC: {
            a: Number(document.getElementById('cfgCorteA')?.value || 10),
            b: Number(document.getElementById('cfgCorteB')?.value || 30),
            c: Number(document.getElementById('cfgCorteC')?.value || 70),
        },
        setores: {
            A: document.getElementById('cfgSetorA')?.value || 'PICK-A',
            B: document.getElementById('cfgSetorB')?.value || 'PICK-B',
            C: document.getElementById('cfgSetorC')?.value || 'PULMAO',
            D: document.getElementById('cfgSetorD')?.value || 'FUNDO',
        }
    };
    saveWmsConfig(cfg);
    alert('✅ Parâmetros de armazenagem salvos!');
};

window.cfgAtualizarCortes = function () {
    const a = Number(document.getElementById('cfgCorteA')?.value || 10);
    const b = Number(document.getElementById('cfgCorteB')?.value || 30);
    const c = Number(document.getElementById('cfgCorteC')?.value || 70);
    const d = Math.max(0, 100 - a - b - c);
    const el = document.getElementById('corte-preview');
    if (!el) return;
    el.innerHTML = `
        <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;">
            ${[['A',a,'#10b981'],['B',b,'#0ea5e9'],['C',c,'#f59e0b'],['D',d,'#64748b']].map(([l,v,c])=>`
            <span style="background:${c}22;color:${c};border:1px solid ${c}44;border-radius:4px;padding:.15rem .5rem;font-size:.72rem;font-weight:700;">
                ${l}: ${v}% SKUs
            </span>`).join('')}
            ${a+b+c > 100 ? '<span style="color:#ef4444;font-size:.72rem;">⚠️ Soma ultrapassa 100%</span>' : ''}
        </div>`;
};

window.cfgRecalcularCurva = async function () {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="material-icons-round" style="font-size:.9rem;animation:spin 1s infinite linear;">sync</span> Calculando...';
    try {
        if (!window.WmsStore) throw new Error('WmsStore não disponível');
        const result = await WmsStore.calcularEPersistirCurva();
        alert(`✅ Curva recalculada! ${result.length} SKUs classificados.`);
        cfgCarregarCurvaAtual();
    } catch(e) {
        alert('❌ Erro ao recalcular: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<span class="material-icons-round" style="font-size:.9rem;">refresh</span> Recalcular Curva';
    }
};

window.cfgCarregarCurvaAtual = async function () {
    const el = document.getElementById('curva-atual');
    if (!el) return;
    el.innerHTML = '<div style="font-size:.75rem;color:var(--text-secondary);">Carregando curva atual...</div>';
    try {
        if (!window.WmsStore) { el.innerHTML = ''; return; }
        const acessos = await WmsStore.listarAcessosPicking();
        if (!acessos.length) { el.innerHTML = '<div style="font-size:.75rem;color:var(--text-secondary);">Sem dados de picking ainda.</div>'; return; }
        const contagem = { A:0, B:0, C:0, D:0 };
        acessos.forEach(a => contagem[a.curva || 'D']++);
        el.innerHTML = `
            <div style="font-size:.8rem;font-weight:600;margin-bottom:.5rem;">Classificação Atual (${acessos.length} SKUs)</div>
            <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
                ${[['A','#10b981'],['B','#0ea5e9'],['C','#f59e0b'],['D','#64748b']].map(([c,cor])=>`
                <div style="background:${cor}18;border:1px solid ${cor}33;border-radius:8px;padding:.5rem .85rem;text-align:center;">
                    <div style="color:${cor};font-weight:700;font-size:1.1rem;">${contagem[c]}</div>
                    <div style="font-size:.65rem;color:var(--text-secondary);">Curva ${c}</div>
                </div>`).join('')}
            </div>`;
    } catch(e) { el.innerHTML = ''; }
};

// Endereços Fixos CRUD
window.cfgAddEndFixo = function () {
    const sku = prompt('SKU do produto:')?.trim().toUpperCase();
    if (!sku) return;
    const cfg = getWmsConfig();
    if (!cfg.enderecoFixo) cfg.enderecoFixo = {};
    if (!cfg.enderecoFixo[sku]) cfg.enderecoFixo[sku] = { endereco:'', capacidade:0, pontoReposicao:0 };
    saveWmsConfig(cfg);
    renderCfgArmazenagem(document.getElementById('view-dynamic'));
};

window.cfgRemoverEndFixo = function (sku) {
    if (!confirm(`Remover endereço fixo do SKU ${sku}?`)) return;
    const cfg = getWmsConfig();
    delete (cfg.enderecoFixo || {})[sku];
    saveWmsConfig(cfg);
    renderCfgArmazenagem(document.getElementById('view-dynamic'));
};

window.cfgSalvarEndFixos = function () {
    const cfg = getWmsConfig();
    if (!cfg.enderecoFixo) cfg.enderecoFixo = {};
    document.querySelectorAll('.ef-end').forEach(inp => {
        const sku = inp.dataset.sku;
        if (!cfg.enderecoFixo[sku]) cfg.enderecoFixo[sku] = {};
        cfg.enderecoFixo[sku].endereco = inp.value.trim().toUpperCase();
    });
    document.querySelectorAll('.ef-cap').forEach(inp => {
        const sku = inp.dataset.sku;
        if (!cfg.enderecoFixo[sku]) cfg.enderecoFixo[sku] = {};
        cfg.enderecoFixo[sku].capacidade = Number(inp.value) || 0;
    });
    document.querySelectorAll('.ef-rep').forEach(inp => {
        const sku = inp.dataset.sku;
        if (!cfg.enderecoFixo[sku]) cfg.enderecoFixo[sku] = {};
        cfg.enderecoFixo[sku].pontoReposicao = Number(inp.value) || 0;
    });
    saveWmsConfig(cfg);
    alert('✅ Endereços fixos salvos!');
};

// ========================
// 3. REGRAS DE SEPARAÇÃO
// ========================
function renderCfgSeparacao(container) {
    const cfg = getWmsConfig();
    const sep = cfg.separacao || {};

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">shopping_cart</span>
                    Regras de Separação
                </h3>
                <button class="btn btn-primary" onclick="salvarCfgSep()">
                    <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar
                </button>
            </div>
            <div style="padding:1.5rem; display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
                <div>
                    <label class="form-label-cfg">Método de Separação</label>
                    <select id="cfgMetodoSep" class="form-input" style="width:100%;">
                        ${['Por Onda', 'Por Pedido', 'Por Zona', 'Batch Picking', 'Cluster Picking'].map(m =>
        `<option ${sep.metodo === m ? 'selected' : ''}>${m}</option>`
    ).join('')}
                    </select>
                </div>
                <div>
                    <label class="form-label-cfg">Máx. Pedidos por Onda</label>
                    <input type="number" id="cfgMaxPedOndas" class="form-input" style="width:100%;" value="${sep.maxPedOnda || 20}">
                </div>
                <div>
                    <label class="form-label-cfg">Prioridade de Rota</label>
                    <select id="cfgRotaSep" class="form-input" style="width:100%;">
                        ${['Menor Caminho', 'Serpentina', 'Zona Fixa', 'Prioridade ABC'].map(m =>
        `<option ${sep.rota === m ? 'selected' : ''}>${m}</option>`
    ).join('')}
                    </select>
                </div>
                <div>
                    <label class="form-label-cfg">Reserva Automática</label>
                    <select id="cfgReserva" class="form-input" style="width:100%;">
                        <option ${sep.reserva === 'Imediata' ? 'selected' : ''}>Imediata</option>
                        <option ${sep.reserva === 'Na Formação da Onda' ? 'selected' : ''}>Na Formação da Onda</option>
                        <option ${sep.reserva === 'Manual' ? 'selected' : ''}>Manual</option>
                    </select>
                </div>
            </div>
            <div style="padding:0 1.5rem 1.5rem;">
                <h4 style="font-size:0.85rem; margin-bottom:0.75rem;">Opções & Quebra Picking / Pulmão (Empilhadeira vs Estoquista)</h4>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.65rem; margin-bottom:1rem;">
                    ${[
            ['cfgShortPicking', 'Permitir Short Picking', sep.shortPicking || false],
            ['cfgSubstituicao', 'Sugerir Substituição (falta)', sep.substituicao || false],
            ['cfgRecontagem', 'Recontagem em Divergência', sep.recontagem !== false],
            ['cfgBipObrig', 'Bipagem Obrigatória', sep.bipObrig !== false],
            ['cfgQuebrarSaldo', 'Quebrar Picking → Pulmão quando saldo do Picking for insuficiente', sep.quebrarPorSaldo !== false],
            ['cfgQuebrarMaster', 'Quebrar pedido ≥ Caixa Master (Pulmão fechado + Picking fracionado)', sep.quebrarCaixaMaster !== false],
            ['cfgRotearPerfil', 'Rotear Pulmão → Coletor Empilhadeira e Picking → Estoquista', sep.rotearPorPerfil !== false]
        ].map(([id, label, checked]) => `
                        <label style="display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-size:0.83rem;">
                            <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} style="accent-color:var(--wms-primary);">
                            ${label}
                        </label>
                    `).join('')}
                </div>
                <div style="background:var(--bg-hover);padding:0.85rem 1rem;border-radius:8px;display:flex;align-items:center;gap:1rem;flex-wrap:wrap;">
                    <label style="font-size:0.82rem;font-weight:600;" for="cfgEmpMaxTarefas">
                        Ativar quebra por Caixa Master somente quando fila da Empilhadeira tiver menos de:
                    </label>
                    <input type="number" id="cfgEmpMaxTarefas" class="form-input" min="0" value="${sep.empilhadeiraMaxTarefas ?? 5}" style="width:90px;">
                    <span style="font-size:0.75rem;color:var(--text-secondary);">tarefa(s) pendente(s) (0 = sempre ativa)</span>
                </div>
            </div>
        </div>
    `;
}

window.salvarCfgSep = function () {
    const cfg = getWmsConfig();
    cfg.separacao = {
        metodo: document.getElementById('cfgMetodoSep').value,
        maxPedOnda: Number(document.getElementById('cfgMaxPedOndas').value),
        rota: document.getElementById('cfgRotaSep').value,
        reserva: document.getElementById('cfgReserva').value,
        shortPicking: document.getElementById('cfgShortPicking').checked,
        substituicao: document.getElementById('cfgSubstituicao').checked,
        recontagem: document.getElementById('cfgRecontagem').checked,
        bipObrig: document.getElementById('cfgBipObrig').checked,
        quebrarPorSaldo: document.getElementById('cfgQuebrarSaldo').checked,
        quebrarCaixaMaster: document.getElementById('cfgQuebrarMaster').checked,
        rotearPorPerfil: document.getElementById('cfgRotearPerfil').checked,
        empilhadeiraMaxTarefas: Number(document.getElementById('cfgEmpMaxTarefas').value || 0)
    };
    saveWmsConfig(cfg);
    alert('✅ Regras de separação salvas!');
};

// ========================
// 4. LAYOUT DE ETIQUETA
// ========================
function renderCfgEtiqueta(container) {
    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">label</span>
                    Layout de Etiqueta
                </h3>
            </div>
            <div style="padding:1.5rem;">
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:1rem;">
                    ${[
            ['Endereço', 'qr_code', '100×50mm', 'QR Code + Rua/Prédio/Apto'],
            ['Palete (LPN)', 'qr_code_2', '100×75mm', 'Cód. Barras 128 + SKU + Qtd'],
            ['Produto', 'label', '50×25mm', 'EAN-13 + Descrição curta'],
            ['Volume Expedição', 'package_2', '150×100mm', 'Destino + Peso + Lacre'],
            ['Romaneio', 'receipt_long', 'A4', 'Lista de NFs + Volumes'],
            ['Inventário', 'checklist', '100×50mm', 'Endereço + Último SKU']
        ].map(([nome, icon, tamanho, desc]) => `
                        <div class="card" style="text-align:center; padding:1.5rem; cursor:pointer; transition:border-color 0.2s;" onmouseover="this.style.borderColor='var(--wms-primary)'" onmouseout="this.style.borderColor=''">
                            <span class="material-icons-round" style="font-size:2rem; color:var(--wms-primary); display:block; margin-bottom:0.5rem;">${icon}</span>
                            <strong style="font-size:0.9rem;">${nome}</strong>
                            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:0.25rem;">${tamanho}</div>
                            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:0.25rem;">${desc}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

// ========================
// 5. INTEGRAÇÕES (MULTI-ERP)
// ========================
function renderCfgIntegracao(container) {
    if (!window.WmsIntegration) {
        container.innerHTML = '<div class="card" style="padding:2rem; text-align:center;">Erro: WmsIntegration não carregado.</div>';
        return;
    }

    const status = window.WmsIntegration.getStatus();
    const connectors = window.WmsIntegration.getConnectors();
    const entities = window.WmsIntegration.getEntities();
    const logs = window.WmsIntegration.getSyncLog(10);
    const currentConnector = connectors.find(c => c.id === status.connectorId);

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">hub</span>
                    Configuração de Integração
                </h3>
                <div style="display:flex; align-items:center; gap:0.5rem;">
                    <span class="badge ${status.connectorId === 'standalone' ? 'badge-secondary' : 'badge-success'}">
                        ${status.connectorName} Ativo
                    </span>
                </div>
            </div>
            
            <div style="padding:1.5rem;">
                <!-- Conector Selector -->
                <div style="margin-bottom:1.5rem;">
                    <label class="form-label-cfg">Conector ERP / Integração</label>
                    <div style="display:flex; gap:1rem;">
                        <select id="cfgConnectorId" class="form-input" style="flex:1;" onchange="renderConnectorFields()">
                            ${connectors.map(c => `<option value="${c.id}" ${c.id === status.connectorId ? 'selected' : ''}>${c.name}</option>`).join('')}
                        </select>
                        <button class="btn btn-primary" onclick="salvarCfgIntegracao()">
                            <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar Conexão
                        </button>
                    </div>
                    <div id="connectorDesc" style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.5rem;">
                        ${currentConnector ? currentConnector.description : ''}
                    </div>
                </div>

                <!-- Dynamic Fields -->
                <div id="connectorFields" style="background:var(--bg-hover); padding:1rem; border-radius:8px; margin-bottom:1.5rem; display:${currentConnector && currentConnector.configFields.length > 0 ? 'block' : 'none'};">
                    ${currentConnector ? renderConnectorInputs(currentConnector, status.config) : ''}
                </div>

                <div style="display:flex; gap:1rem;">
                    <button class="btn btn-secondary" onclick="testarConexao()">
                        <span class="material-icons-round" style="font-size:1rem;">wifi</span> Testar Conexão
                    </button>
                    ${status.connectorId !== 'standalone' ? `
                    <button class="btn btn-secondary" onclick="syncAll()">
                        <span class="material-icons-round" style="font-size:1rem;">sync</span> Sincronizar Tudo Agora
                    </button>` : ''}
                </div>
            </div>
        </div>
    `;

    // ─── v3.21.139: Filial ativa (parâmetro gerencial) + bloqueio para não gerentes ───
    if (window.WmsFilial) {
        container.insertAdjacentHTML('afterbegin', window.WmsFilial.painelHtml());
        if (!window.WmsFilial.isGerente()) {
            container.querySelectorAll('.cfg-field, #cfgConnectorId').forEach(el => { el.disabled = true; });
            container.querySelectorAll('button[onclick="salvarCfgIntegracao()"]').forEach(el => { el.style.display = 'none'; });
        }
    }

    // ─── Painel: Sync em Tempo Real (só para conector Maxdata) ───────────────
    if (status.connectorId === 'maxdata') {
        const ic       = JSON.parse(localStorage.getItem('wms_integration_config' + (window.getTenantSuffix ? window.getTenantSuffix() : '')) || '{}');
        const polAtivo = !!ic.pollingAtivo;
        const lastSync = ic.pollingLastSync ? new Date(ic.pollingLastSync).toLocaleTimeString('pt-BR') : '—';
        const nfCount  = ic.pollingNfCount != null ? `${ic.pollingNfCount} NF(s) no Maxdata` : '—';

        container.insertAdjacentHTML('beforeend', `
        <div class="card" style="margin-bottom:1.5rem;border:1px solid ${polAtivo ? '#10b981' : 'var(--border-color)'};
             box-shadow:${polAtivo ? '0 0 0 3px rgba(16,185,129,.1)' : 'none'};transition:all .3s;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:.75rem;">
                    <span class="material-icons-round" style="color:${polAtivo ? '#10b981' : 'var(--text-secondary)'};">${polAtivo ? 'wifi' : 'wifi_off'}</span>
                    <h3 style="font-size:.95rem;font-weight:600;margin:0;">Sync em Tempo Real — Maxdata</h3>
                    ${polAtivo ? `
                    <span style="display:inline-flex;align-items:center;gap:.4rem;
                        background:rgba(16,185,129,.12);color:#10b981;font-size:.72rem;
                        font-weight:700;padding:.15rem .6rem;border-radius:999px;">
                        <span style="width:7px;height:7px;border-radius:50%;background:#10b981;
                            animation:pulse-dot 1.5s infinite;"></span> AO VIVO
                    </span>` : `
                    <span style="font-size:.72rem;color:var(--text-secondary);
                        background:var(--bg-hover);padding:.15rem .6rem;border-radius:999px;">PAUSADO</span>`}
                </div>
                <button id="btn-toggle-maxdata-poll" class="btn ${polAtivo ? 'btn-danger' : 'btn-success'}"
                    onclick="toggleMaxdataPoller()" style="min-width:180px;">
                    <span class="material-icons-round" style="font-size:1rem;">${polAtivo ? 'stop_circle' : 'play_circle'}</span>
                    ${polAtivo ? 'Desativar Sync' : 'Ativar Sync em Tempo Real'}
                </button>
            </div>
            <div style="padding:1rem 1.5rem;display:flex;align-items:center;gap:2rem;flex-wrap:wrap;">
                <div style="display:flex;flex-direction:column;gap:.2rem;">
                    <span style="font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Última Verificação</span>
                    <span id="maxdata-poll-badge" style="font-size:.83rem;font-weight:600;">${polAtivo ? `Última sync: ${lastSync}` : '—'}</span>
                </div>
                <div style="display:flex;flex-direction:column;gap:.2rem;">
                    <span style="font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">NFs no ERP</span>
                    <span id="maxdata-poll-count" style="font-size:.83rem;font-weight:600;">${nfCount}</span>
                </div>
                <div style="display:flex;flex-direction:column;gap:.2rem;">
                    <span style="font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">Intervalo</span>
                    <span style="font-size:.83rem;font-weight:600;">30 segundos</span>
                </div>
                <div style="flex:1;font-size:.78rem;color:var(--text-secondary);line-height:1.5;">
                    ${polAtivo
                        ? 'O WMS está monitorando o Maxdata. Novas NFs são detectadas automaticamente e aparecem na fila de Recebimento do Coletor.'
                        : 'Ative o sync para que o WMS monitore o Maxdata a cada 30s e detecte novas NFs automaticamente.'}
                </div>
            </div>
        </div>
        <style>@keyframes pulse-dot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(1.5)}}</style>
        `);
    }

    // ─── Seção Empresas / CNPJs ───────────────────────────────────────────────
    const cfg = getWmsConfig();
    const empresas = cfg.empresas || [];


    container.insertAdjacentHTML('beforeend', `
        <div class="card" style="margin-bottom:1.5rem;" id="card-empresas">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">business</span>
                    Empresas / CNPJs Destinatários
                </h3>
                <button class="btn btn-primary" onclick="cfgAddEmpresa()" style="font-size:.82rem;">
                    <span class="material-icons-round" style="font-size:.9rem;">add</span> Adicionar CNPJ
                </button>
            </div>
            <div class="card-body" style="padding:1rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:1rem;">
                    Cadastre aqui todos os CNPJs da empresa. O WMS consultará cada um deles ao validar uma NF recebida.
                    O primeiro marcado como <strong>Principal</strong> é usado como padrão.
                </p>
                <div id="cfg-empresas-lista">
                    ${_renderEmpresasLista(empresas)}
                </div>
            </div>
        </div>

        <!-- PIN Supervisor -->
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">lock</span>
                    Segurança — PIN de Supervisor
                </h3>
            </div>
            <div class="card-body" style="padding:1.25rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:1rem;">
                    Este PIN autoriza <strong>Entradas Avulsas</strong> no recebimento — quando uma NF não é localizada no ERP.
                    Use 4 a 6 dígitos numéricos. Toda entrada avulsa é registrada no log de auditoria.
                </p>
                <div style="display:flex;gap:1rem;align-items:flex-end;max-width:420px;">
                    <div style="flex:1;">
                        <label class="form-label">PIN Atual</label>
                        <input id="cfg-pin-atual" type="password" class="form-input" maxlength="6"
                            placeholder="Digite o PIN atual (se existir)" autocomplete="off">
                    </div>
                    <div style="flex:1;">
                        <label class="form-label">Novo PIN (4–6 dígitos)</label>
                        <input id="cfg-pin-novo" type="password" class="form-input" maxlength="6"
                            placeholder="Novo PIN" autocomplete="new-password">
                    </div>
                    <button class="btn btn-primary" onclick="cfgSalvarPin()" style="white-space:nowrap;">
                        <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar PIN
                    </button>
                </div>
                <div id="cfg-pin-feedback" style="margin-top:.5rem;font-size:.8rem;min-height:1rem;"></div>
            </div>
        </div>

        <!-- Email Remetente -->
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">email</span>
                    Email — Relatórios de Divergência
                </h3>
                <button class="btn btn-primary" onclick="cfgSalvarEmail()">
                    <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar
                </button>
            </div>
            <div class="card-body" style="padding:1.25rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:1rem;">
                    Configure o email da distribuidora para envio automático dos relatórios de divergência ao fornecedor.
                    Prioridade: <strong>REST API → EmailJS → mailto: (fallback)</strong>.
                </p>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                    <div>
                        <label class="form-label">Email Remetente (da Distribuidora)</label>
                        <input id="cfg-email-remetente" type="email" class="form-input"
                            placeholder="recebimento@empresa.com.br"
                            value="${(cfg.email?.remetente || '')}">
                    </div>
                    <div>
                        <label class="form-label">Nome do Remetente</label>
                        <input id="cfg-email-nome" type="text" class="form-input"
                            placeholder="WMS Parreira / CD Central"
                            value="${(cfg.email?.nomeRemetente || '')}">
                    </div>
                    <div style="grid-column:1/-1;">
                        <div style="border-top:1px solid var(--border-color);padding-top:1rem;margin-bottom:.5rem;">
                            <span style="font-size:.75rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;">
                                EmailJS (envio automático silencioso — opcional)
                            </span>
                        </div>
                    </div>
                    <div>
                        <label class="form-label">EmailJS Public Key</label>
                        <input id="cfg-emailjs-key" type="password" class="form-input"
                            placeholder="user_xxxxxxxxxxxx"
                            value="${(cfg.email?.emailjsPublicKey || '')}">
                    </div>
                    <div>
                        <label class="form-label">Service ID</label>
                        <input id="cfg-emailjs-service" type="text" class="form-input"
                            placeholder="service_xxxxxxx"
                            value="${(cfg.email?.emailjsServiceId || '')}">
                    </div>
                    <div>
                        <label class="form-label">Template ID</label>
                        <input id="cfg-emailjs-template" type="text" class="form-input"
                            placeholder="template_xxxxxxx"
                            value="${(cfg.email?.emailjsTemplateId || '')}">
                    </div>
                    <div style="display:flex;align-items:flex-end;">
                        <a href="https://www.emailjs.com" target="_blank"
                            style="font-size:.78rem;color:var(--primary-color);text-decoration:none;display:flex;align-items:center;gap:.3rem;">
                            <span class="material-icons-round" style="font-size:.9rem;">open_in_new</span>
                            Criar conta gratuita no EmailJS
                        </a>
                    </div>
                </div>
            </div>
        </div>
    `);

    // Entity Mapping & Sync Status
    container.insertAdjacentHTML('beforeend', `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">Entidades & Log de Sincronização</h3>
                <span class="badge badge-info">Últimas 10 operações</span>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:0;">
                <!-- Entities List -->
                <div style="padding:1rem; border-right:1px solid var(--border-color);">
                    <h4 style="font-size:0.85rem; margin-bottom:1rem; color:var(--text-secondary);">Entidades Sincronizáveis</h4>
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        ${Object.entries(entities).map(([key, ent]) => `
                            <div style="display:flex; align-items:center; justify-content:space-between; padding:0.5rem; background:rgba(255,255,255,0.02); border-radius:6px;">
                                <div style="display:flex; align-items:center; gap:0.75rem;">
                                    <span class="material-icons-round" style="font-size:1.2rem; color:var(--wms-primary);">${ent.icon}</span>
                                    <div>
                                        <div style="font-size:0.85rem; font-weight:600;">${ent.label}</div>
                                        <div style="font-size:0.75rem; color:var(--text-secondary);">${ent.direction === 'erp→wms' ? 'Recebe do ERP' : 'Envia para ERP'}</div>
                                    </div>
                                </div>
                                <div style="display:flex; gap:0.5rem;">
                                    ${ent.direction.includes('erp→wms') && status.connectorId !== 'standalone' ? `
                                    <button class="btn btn-secondary btn-icon" onclick="manualSync('${key}')" title="Sincronizar ${ent.label}" style="padding:0.2rem; width:28px; height:28px;">
                                        <span class="material-icons-round" style="font-size:1rem;">sync</span>
                                    </button>` : ''}
                                    <label class="switch" style="transform:scale(0.8);">
                                        <input type="checkbox" checked disabled title="Sempre ativo no MVP">
                                        <span class="slider round"></span>
                                    </label>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Sync Log -->
                <div style="padding:1rem; max-height:400px; overflow-y:auto;">
                    <h4 style="font-size:0.85rem; margin-bottom:1rem; color:var(--text-secondary);">Log de Operações</h4>
                    ${logs.length === 0 ? '<div style="text-align:center; color:var(--text-secondary); font-size:0.8rem; padding:2rem;">Nenhum log registrado</div>' :
            logs.map(l => `
                        <div style="font-size:0.8rem; margin-bottom:0.75rem; border-left:2px solid ${l.status === 'ok' ? 'var(--success)' : 'var(--danger)'}; padding-left:0.75rem;">
                            <div style="display:flex; justify-content:space-between; margin-bottom:0.1rem;">
                                <strong style="color:var(--text-primary);">${entities[l.entity]?.label || l.entity}</strong>
                                <span style="color:var(--text-secondary); font-size:0.7rem;">${new Date(l.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <div style="color:var(--text-secondary);">${l.direction.toUpperCase()} · ${l.message}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </div>
    `);

    // Inject scripts to handle internal UI updates
    window.renderConnectorFields = function () {
        const id = document.getElementById('cfgConnectorId').value;
        const connectors = window.WmsIntegration.getConnectors();
        const connector = connectors.find(c => c.id === id);
        const descDiv = document.getElementById('connectorDesc');
        const fieldsDiv = document.getElementById('connectorFields');

        if (descDiv) descDiv.innerText = connector ? connector.description : '';
        if (fieldsDiv) {
            if (connector && connector.configFields.length > 0) {
                fieldsDiv.style.display = 'block';
                fieldsDiv.innerHTML = renderConnectorInputs(connector, {}); // clear values on switch for safety or we could retrieve from memory
            } else {
                fieldsDiv.style.display = 'none';
                fieldsDiv.innerHTML = '';
            }
        }
    };

    window.renderConnectorInputs = function (connector, values) {
        return connector.configFields.map(f => {
            if (f.type === 'checkboxes') {
                return `
                    <div style="margin-bottom:1rem;">
                        <label class="form-label-cfg">${f.label}</label>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
                            ${f.options.map(opt => `
                                <label style="display:flex; align-items:center; gap:0.5rem; font-size:0.85rem; cursor:pointer;">
                                    <input type="checkbox" class="cfg-field-array" data-key="${f.key}" value="${opt}" checked style="accent-color:var(--wms-primary);">
                                    ${opt}
                                </label>
                            `).join('')}
                        </div>
                    </div>`;
            }
            return `
                <div style="margin-bottom:1rem;">
                    <label class="form-label-cfg">${f.label}</label>
                    <input type="${f.type}" id="field_${f.key}" class="form-input cfg-field" data-key="${f.key}" 
                        style="width:100%;" placeholder="${f.placeholder || ''}" 
                        value="${values[f.key] || f.value || ''}" ${f.required ? 'required' : ''}>
                </div>`;
        }).join('');
    };
}

window.salvarCfgIntegracao = function () {
    // v3.21.139: integração/filial é parâmetro gerencial
    if (window.WmsFilial && !window.WmsFilial.isGerente()) {
        alert('🔒 Somente Supervisor ou Administrador pode alterar a configuração de integração.');
        return;
    }
    const connectorId = document.getElementById('cfgConnectorId').value;
    const inputs = document.querySelectorAll('.cfg-field');
    const config = {};

    inputs.forEach(inp => {
        config[inp.dataset.key] = inp.value;
    });

    // Special config handling could go here (e.g., checkboxes)

    // v3.21.139: preserva polling e filial ativa (a filial só continua vinculada se empId/terminal não mudaram)
    const _icK = 'wms_integration_config' + (window.getTenantSuffix ? window.getTenantSuffix() : '');
    let _prevIc = {};
    try { _prevIc = JSON.parse(localStorage.getItem(_icK) || '{}'); } catch (_) {}
    window.WmsIntegration.setConnector(connectorId, config);
    try {
        const ic = JSON.parse(localStorage.getItem(_icK) || '{}');
        ['pollingAtivo', 'pollingLastSync', 'pollingNfCount'].forEach(k => { if (_prevIc[k] !== undefined) ic[k] = _prevIc[k]; });
        const fa = _prevIc.filialAtiva;
        if (fa && Number(fa.empId) === Number(config.empId) && String(fa.terminal || '') === String(config.terminal || '')) {
            ic.filialAtiva = { ...fa, conferidorId: Number(config.conferidorId || 0) };
        }
        localStorage.setItem(_icK, JSON.stringify(ic));
        if (connectorId === 'maxdata' && typeof firebase !== 'undefined' && window.ParreiraAuth) {
            const tid = String((ParreiraAuth.getSessao() || {}).tenantId || '').replace('_hml', '');
            if (tid) {
                firebase.firestore().collection('tenants').doc(tid).collection('wms_config').doc('integration').set({
                    connectorId, baseUrl: config.baseUrl || '', empId: Number(config.empId || 0), terminal: config.terminal || '',
                    conferidorId: Number(config.conferidorId || 0), filialAtiva: ic.filialAtiva || null,
                    updatedAt: ic.updatedAt || new Date().toISOString()
                }, { merge: true }).catch(e => console.warn('[WMS] integração → Firestore:', e.message));
            }
        }
        if (window.WmsFilial) window.WmsFilial.renderBadge();
    } catch (e) { console.warn('[WMS] salvarCfgIntegracao pós-processamento:', e.message); }
    alert('✅ Configuração de integração salva!');
    renderCfgIntegracao(document.getElementById('view-dynamic'));
};

window.testarConexao = async function () {
    const btn = event.currentTarget;
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem; animation:spin 1s infinite linear;">sync</span> Testando...';
    btn.disabled = true;

    const res = await window.WmsIntegration.testConnection();

    alert(res.status === 'ok' ? `✅ Sucesso: ${res.message}` : `❌ Falha: ${res.message}`);

    btn.innerHTML = originalText;
    btn.disabled = false;
};

window.manualSync = async function (entity) {
    if (!confirm(`Iniciar sincronização de ${entity}?`)) return;
    const res = await window.WmsIntegration.sync(entity);
    alert(res.status === 'ok' ? `✅ Sincronizado: ${res.message}` : `❌ Erro: ${res.message}`);
    renderCfgIntegracao(document.getElementById('view-dynamic'));
};

window.syncAll = async function () {
    if (!confirm('Isso irá sincronizar todas as entidades habilitadas. Continuar?')) return;
    const entities = Object.keys(window.WmsIntegration.getEntities());
    let count = 0;
    for (const ent of entities) {
        if (window.WmsIntegration.getEntities()[ent].direction === 'erp→wms') {
            await window.WmsIntegration.sync(ent);
            count++;
        }
    }
    alert(`✅ ${count} entidades sincronizadas.`);
    renderCfgIntegracao(document.getElementById('view-dynamic'));
};

window.toggleMaxdataPoller = async function () {
    const btn = document.getElementById('btn-toggle-maxdata-poll');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;animation:spin 1s linear infinite;">sync</span> Aguarde...'; }
    try {
        const ativo = await window.WmsMaxdataPoller.toggle();
        // Re-renderiza a seção de integração para refletir o novo estado
        setTimeout(() => renderCfgIntegracao(document.getElementById('view-dynamic')), 300);
    } catch (e) {
        alert(`❌ Erro ao ${window.WmsMaxdataPoller.isActive() ? 'desativar' : 'ativar'} sync: ${e.message}`);
        if (btn) { btn.disabled = false; }
    }
};


// ─── HELPERS: Empresas / CNPJs ────────────────────────────────────────────────

function _renderEmpresasLista(empresas) {
    if (empresas.length === 0) {
        return `<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);font-size:.85rem;">
            Nenhuma empresa cadastrada. Clique em "Adicionar CNPJ" para começar.
        </div>`;
    }
    return empresas.map((e, i) => `
        <div style="display:flex;align-items:center;gap:.75rem;padding:.75rem;
            background:var(--bg-dark);border-radius:8px;margin-bottom:.5rem;">
            <span class="material-icons-round" style="color:${e.principal?'#10b981':'var(--text-secondary)'};">
                ${e.principal ? 'star' : 'business'}
            </span>
            <div style="flex:1;">
                <div style="font-weight:600;font-size:.85rem;">${e.razaoSocial}</div>
                <div style="font-size:.75rem;color:var(--text-secondary);font-family:monospace;">${e.cnpj}</div>
            </div>
            ${e.principal ? `<span style="font-size:.7rem;background:rgba(16,185,129,.15);color:#10b981;
                padding:.15rem .5rem;border-radius:4px;font-weight:600;">PRINCIPAL</span>` :
            `<button onclick="cfgSetPrincipal(${i})" style="background:none;border:1px solid var(--border-color);
                border-radius:4px;padding:.2rem .5rem;cursor:pointer;font-size:.72rem;color:var(--text-secondary);">
                Tornar principal
            </button>`}
            <button onclick="cfgRemoverEmpresa(${i})" style="background:none;border:none;cursor:pointer;color:#ef4444;">
                <span class="material-icons-round" style="font-size:1rem;">delete</span>
            </button>
        </div>`).join('');
}

window.cfgAddEmpresa = function () {
    const razao = prompt('Razão Social da empresa:');
    if (!razao) return;
    const cnpj = prompt('CNPJ (ex: 12.345.678/0001-90):');
    if (!cnpj) return;
    const cfg = getWmsConfig();
    if (!cfg.empresas) cfg.empresas = [];
    const principal = cfg.empresas.length === 0;
    cfg.empresas.push({ razaoSocial: razao.trim(), cnpj: cnpj.trim(), principal });
    saveWmsConfig(cfg);
    const lista = document.getElementById('cfg-empresas-lista');
    if (lista) lista.innerHTML = _renderEmpresasLista(cfg.empresas);
};

window.cfgRemoverEmpresa = function (idx) {
    if (!confirm('Remover esta empresa?')) return;
    const cfg = getWmsConfig();
    cfg.empresas.splice(idx, 1);
    if (cfg.empresas.length > 0 && !cfg.empresas.some(e => e.principal)) cfg.empresas[0].principal = true;
    saveWmsConfig(cfg);
    const lista = document.getElementById('cfg-empresas-lista');
    if (lista) lista.innerHTML = _renderEmpresasLista(cfg.empresas);
};

window.cfgSetPrincipal = function (idx) {
    const cfg = getWmsConfig();
    cfg.empresas.forEach((e, i) => e.principal = (i === idx));
    saveWmsConfig(cfg);
    const lista = document.getElementById('cfg-empresas-lista');
    if (lista) lista.innerHTML = _renderEmpresasLista(cfg.empresas);
};

// ─── HELPERS: PIN Supervisor ──────────────────────────────────────────────────

window.cfgSalvarPin = function () {
    const pinAtual = (document.getElementById('cfg-pin-atual')?.value || '').trim();
    const pinNovo  = (document.getElementById('cfg-pin-novo')?.value  || '').trim();
    const feedback = document.getElementById('cfg-pin-feedback');

    if (!pinNovo || pinNovo.length < 4) {
        if (feedback) { feedback.style.color = '#ef4444'; feedback.textContent = 'O novo PIN deve ter entre 4 e 6 dígitos.'; }
        return;
    }
    if (!/^\d+$/.test(pinNovo)) {
        if (feedback) { feedback.style.color = '#ef4444'; feedback.textContent = 'O PIN deve conter apenas números.'; }
        return;
    }

    const cfg = getWmsConfig();
    const pinExistente = cfg.seguranca?.pinSupervisor;

    if (pinExistente && pinAtual !== String(pinExistente)) {
        if (feedback) { feedback.style.color = '#ef4444'; feedback.textContent = 'PIN atual incorreto.'; }
        return;
    }

    if (!cfg.seguranca) cfg.seguranca = {};
    cfg.seguranca.pinSupervisor = pinNovo;
    saveWmsConfig(cfg);

    if (feedback) { feedback.style.color = '#10b981'; feedback.textContent = '✅ PIN de supervisor salvo com sucesso.'; }
    document.getElementById('cfg-pin-atual').value = '';
    document.getElementById('cfg-pin-novo').value = '';
};

// ─── HELPERS: Email ───────────────────────────────────────────────────────────

window.cfgSalvarEmail = function () {
    const cfg = getWmsConfig();
    cfg.email = {
        remetente:         (document.getElementById('cfg-email-remetente')?.value   || '').trim(),
        nomeRemetente:     (document.getElementById('cfg-email-nome')?.value        || '').trim(),
        emailjsPublicKey:  (document.getElementById('cfg-emailjs-key')?.value      || '').trim(),
        emailjsServiceId:  (document.getElementById('cfg-emailjs-service')?.value  || '').trim(),
        emailjsTemplateId: (document.getElementById('cfg-emailjs-template')?.value || '').trim()
    };
    saveWmsConfig(cfg);
    alert('✅ Configurações de email salvas!');
};

console.log('⚙️ WMS Configurações carregadas');

// ============================================================
// CONFIGURAÇÃO FÍSICA DO GALPÃO
// Gerencia dimensões das células e corredor que alimentam o 3D
// ============================================================
function renderCfgGalpao(container) {
    const ac = JSON.parse(localStorage.getItem('wms_armazem_config' + (window.getTenantSuffix ? window.getTenantSuffix() : '')) || '{}');
    const ts = window.getTenantSuffix ? window.getTenantSuffix() : '';
    const cadData = JSON.parse(localStorage.getItem('wms_cadastros' + ts) || '{}');
    const tiposCad = cadData.enderecoTipo || [];

    const PW = +(ac.posLargura   || 1.2);
    const PH = +(ac.posAltura    || 2.0);
    const RD = +(ac.profundidade || 0.8);
    const CW = +(ac.corridorWidth|| 2.5);

    container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:1.25rem;">

        <!-- Card 1: Dimensões Físicas Globais -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">straighten</span>
                    Dimensões Físicas Globais do Armazém
                </h3>
                <button class="btn btn-primary" id="btn-salvar-galpao" onclick="salvarCfgGalpao()">
                    <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar e Aplicar ao 3D
                </button>
            </div>
            <div style="padding:1.25rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:1.25rem;line-height:1.6;">
                    Estas dimensões são o <strong>padrão global</strong> aplicado a todos os endereços
                    que não possuem um <strong>Tipo de Endereço</strong> com medidas personalizadas.
                    Alterar aqui atualiza imediatamente a renderização 3D.
                </p>
                <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem;">
                    <div>
                        <label style="font-size:.72rem;color:#6366f1;font-weight:700;display:block;margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.05em;">
                            ↔ Largura da Posição
                        </label>
                        <div style="display:flex;align-items:center;gap:.4rem;">
                            <input type="number" id="cfgGalPW" class="form-input" style="width:100%;" value="${PW}" step="0.1" min="0.5" max="5">
                            <span style="font-size:.75rem;color:var(--text-secondary);white-space:nowrap;">m/pos</span>
                        </div>
                        <div style="font-size:.7rem;color:var(--text-secondary);margin-top:.3rem;">Espaço lateral de cada slot</div>
                    </div>
                    <div>
                        <label style="font-size:.72rem;color:#10b981;font-weight:700;display:block;margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.05em;">
                            ↕ Altura do Nível
                        </label>
                        <div style="display:flex;align-items:center;gap:.4rem;">
                            <input type="number" id="cfgGalPH" class="form-input" style="width:100%;" value="${PH}" step="0.1" min="0.5" max="10">
                            <span style="font-size:.75rem;color:var(--text-secondary);white-space:nowrap;">m/nível</span>
                        </div>
                        <div style="font-size:.7rem;color:var(--text-secondary);margin-top:.3rem;">Altura entre andares</div>
                    </div>
                    <div>
                        <label style="font-size:.72rem;color:#f59e0b;font-weight:700;display:block;margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.05em;">
                            ↔ Profundidade
                        </label>
                        <div style="display:flex;align-items:center;gap:.4rem;">
                            <input type="number" id="cfgGalRD" class="form-input" style="width:100%;" value="${RD}" step="0.1" min="0.3" max="5">
                            <span style="font-size:.75rem;color:var(--text-secondary);white-space:nowrap;">m</span>
                        </div>
                        <div style="font-size:.7rem;color:var(--text-secondary);margin-top:.3rem;">Profundidade da prateleira</div>
                    </div>
                    <div>
                        <label style="font-size:.72rem;color:#ef4444;font-weight:700;display:block;margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.05em;">
                            ↔ Largura do Corredor
                        </label>
                        <div style="display:flex;align-items:center;gap:.4rem;">
                            <input type="number" id="cfgGalCW" class="form-input" style="width:100%;" value="${CW}" step="0.1" min="1" max="10">
                            <span style="font-size:.75rem;color:var(--text-secondary);white-space:nowrap;">m</span>
                        </div>
                        <div style="font-size:.7rem;color:var(--text-secondary);margin-top:.3rem;">Espaço para movimentação</div>
                    </div>
                </div>

                <!-- Preview Canvas -->
                <div>
                    <div style="font-size:.8rem;font-weight:600;margin-bottom:.65rem;display:flex;align-items:center;gap:.5rem;">
                        <span class="material-icons-round" style="font-size:1rem;color:var(--wms-primary);">view_in_ar</span>
                        Prévia do Corredor (Vista Superior)
                    </div>
                    <canvas id="cfgGalpaoPreview" width="700" height="130"
                        style="width:100%;height:auto;border-radius:10px;background:#0f172a;display:block;"></canvas>
                    <div style="font-size:.7rem;color:var(--text-secondary);margin-top:.4rem;text-align:center;">
                        🟣 Prédio ímpar (esquerda) &nbsp;|&nbsp; Corredor central &nbsp;|&nbsp; 🟢 Prédio par (direita)
                    </div>
                </div>
            </div>
        </div>

        <!-- Card 2: Tipos de Endereço cadastrados -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">grid_view</span>
                    Tipos de Endereço — Dimensões Personalizadas
                </h3>
                <button class="btn btn-secondary" onclick="switchView('cad-end-tipo')" style="font-size:.82rem;">
                    <span class="material-icons-round" style="font-size:.9rem;">edit</span> Gerenciar Tipos
                </button>
            </div>
            <div style="padding:1rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:1rem;line-height:1.5;">
                    Tipos cadastrados sobrescrevem as dimensões globais acima para endereços do respectivo tipo,
                    permitindo misturar prateleiras padrão, flow-rack, paletes, etc. no mesmo armazém.
                </p>
                ${tiposCad.length === 0 ? `
                    <div style="text-align:center;padding:1.5rem;color:var(--text-secondary);">
                        <span class="material-icons-round" style="font-size:2rem;opacity:.3;display:block;margin-bottom:.5rem;">grid_off</span>
                        Nenhum tipo cadastrado.
                        <a href="#" onclick="switchView('cad-end-tipo')" style="color:var(--wms-primary);">Cadastrar tipos de endereço →</a>
                    </div>
                ` : `
                    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.75rem;">
                        ${tiposCad.map(t => `
                            <div style="background:var(--bg-hover);border-radius:8px;padding:.9rem;border-left:3px solid var(--wms-primary);">
                                <div style="font-weight:600;font-size:.87rem;margin-bottom:.45rem;">${t.nome || t.codigo}</div>
                                <div style="font-size:.73rem;color:var(--text-secondary);display:flex;flex-direction:column;gap:.2rem;">
                                    <span>📐 ${t.larguraCelula || PW}m × ${t.alturaCelula || PH}m × ${t.profundidadeCelula || RD}m</span>
                                    <span>🏷️ ${t.categoria || t.tipo || '—'}</span>
                                    ${t.capacidadeKg ? `<span>⚖️ ${t.capacidadeKg} kg cap.</span>` : ''}
                                    <span style="font-style:italic;opacity:.7;">Sobrescreve dimensões globais</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                `}
            </div>
        </div>

        <!-- Card 3: Nomenclatura e Campos Customizados de Endereço (RUA / PRÉDIO / APTO) -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:.95rem;font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem;vertical-align:middle;">sell</span>
                    Nomenclatura e Campos Customizados de Endereço
                </h3>
                <button class="btn btn-primary" onclick="switchView('cad-end-cadastro'); setTimeout(() => { if (window.openCamposConfigModal) window.openCamposConfigModal(); }, 350);" style="font-size:.82rem;">
                    <span class="material-icons-round" style="font-size:.9rem;">tune</span> Configurar Nomenclatura & Campos
                </button>
            </div>
            <div style="padding:1rem;">
                <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:.75rem;line-height:1.5;">
                    Padronize a codificação física das vigas e porta-paletes (<strong>RUA</strong>, <strong>PRÉDIO</strong>, <strong>APTO</strong> com destaque em fundo escuro e QR Code/ID) ou personalize os nomes dos campos (ex: Corredor, Bloco, Vão) e acrescente atributos específicos para integrar esquemas de endereçamento legados do cliente.
                </p>
                <div style="display:flex;align-items:center;gap:.75rem;background:var(--bg-hover);padding:.75rem 1rem;border-radius:8px;border:1px dashed var(--border-color);">
                    <span class="material-icons-round" style="color:var(--primary-color,#3b82f6);font-size:1.5rem;">label</span>
                    <div style="font-size:.78rem;color:var(--text-secondary);flex:1;">
                        Rótulos ativos: <strong style="color:var(--text-primary);">${JSON.parse(localStorage.getItem('wms_enderecamento_config' + ts) || '{}').lblRua || 'RUA'}</strong>, 
                        <strong style="color:var(--text-primary);">${JSON.parse(localStorage.getItem('wms_enderecamento_config' + ts) || '{}').lblPredio || 'PRÉDIO'}</strong>, 
                        <strong style="color:var(--text-primary);">${JSON.parse(localStorage.getItem('wms_enderecamento_config' + ts) || '{}').lblApto || 'APTO'}</strong>
                        ${(JSON.parse(localStorage.getItem('wms_enderecamento_config' + ts) || '{}').camposCustomizados || []).length > 0 ? ` &bull; <em>+${(JSON.parse(localStorage.getItem('wms_enderecamento_config' + ts) || '{}').camposCustomizados || []).length} campos customizados</em>` : ''}
                    </div>
                    <button class="btn btn-secondary" onclick="switchView('cad-end-cadastro'); setTimeout(() => { if (window.openCamposConfigModal) window.openCamposConfigModal(); }, 350);" style="padding:.3rem .75rem;font-size:.78rem;">
                        Editar
                    </button>
                </div>
            </div>
        </div>
    </div>`;

    // Draw preview
    _desenharPreviewGalpao(PW, PH, RD, CW);

    // Live preview on input change
    ['cfgGalPW','cfgGalPH','cfgGalRD','cfgGalCW'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            _desenharPreviewGalpao(
                +(document.getElementById('cfgGalPW')?.value || 1.2),
                +(document.getElementById('cfgGalPH')?.value || 2.0),
                +(document.getElementById('cfgGalRD')?.value || 0.8),
                +(document.getElementById('cfgGalCW')?.value || 2.5)
            );
        });
    });
}

function _desenharPreviewGalpao(PW, PH, RD, CW) {
    const canvas = document.getElementById('cfgGalpaoPreview');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    // Scale: fit the layout within the canvas
    const nPos = 5; // number of positions to draw
    const maxW = W - 120;  // reserve space for labels
    const maxH = H - 30;
    const scale = Math.min(maxW / (RD * 2 + CW), maxH / (nPos * PW));
    const rdPx = Math.max(RD * scale, 20);
    const cwPx = Math.max(CW * scale, 30);
    const posPx = Math.max(PW * scale, 10);
    const totalH = nPos * posPx;
    const startX = 60;
    const startY = (H - totalH) / 2;

    // Grid lines (positions)
    for (let i = 0; i <= nPos; i++) {
        const y = startY + i * posPx;
        ctx.beginPath();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.moveTo(startX, y);
        ctx.lineTo(startX + rdPx * 2 + cwPx, y);
        ctx.stroke();
    }

    // Left predio (impar) - purple
    for (let i = 0; i < nPos; i++) {
        const y = startY + i * posPx;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(99,102,241,0.28)' : 'rgba(99,102,241,0.18)';
        ctx.fillRect(startX, y + 1, rdPx - 1, posPx - 2);
    }
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2;
    ctx.strokeRect(startX, startY, rdPx, totalH);

    // Aisle
    ctx.fillStyle = 'rgba(14,165,233,0.06)';
    ctx.fillRect(startX + rdPx, startY, cwPx, totalH);
    ctx.strokeStyle = '#0ea5e933';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(startX + rdPx + cwPx / 2, startY);
    ctx.lineTo(startX + rdPx + cwPx / 2, startY + totalH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Right predio (par) - green
    for (let i = 0; i < nPos; i++) {
        const y = startY + i * posPx;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(16,185,129,0.28)' : 'rgba(16,185,129,0.18)';
        ctx.fillRect(startX + rdPx + cwPx + 1, y + 1, rdPx - 1, posPx - 2);
    }
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.strokeRect(startX + rdPx + cwPx, startY, rdPx, totalH);

    // Labels
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6366f1';
    ctx.fillText('Prédio Ímpar', startX + rdPx / 2, startY - 6);
    ctx.fillStyle = '#10b981';
    ctx.fillText('Prédio Par', startX + rdPx + cwPx + rdPx / 2, startY - 6);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Inter, sans-serif';
    ctx.fillText('CORREDOR', startX + rdPx + cwPx / 2, startY + totalH / 2 + 4);

    // Dimension annotations
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${RD}m`, startX + rdPx / 2, startY + totalH + 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`${CW}m`, startX + rdPx + cwPx / 2, startY + totalH + 14);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(`${RD}m`, startX + rdPx + cwPx + rdPx / 2, startY + totalH + 14);

    // Position width annotation on left
    ctx.fillStyle = '#6366f1';
    ctx.textAlign = 'right';
    ctx.fillText(`${PW}m`, startX - 6, startY + posPx / 2 + 4);
    ctx.beginPath();
    ctx.strokeStyle = '#6366f155';
    ctx.lineWidth = 1;
    ctx.moveTo(startX - 4, startY);
    ctx.lineTo(startX - 4, startY + posPx);
    ctx.stroke();
}

window.salvarCfgGalpao = function() {
    const ac = {
        posLargura:    +(document.getElementById('cfgGalPW')?.value || 1.2),
        posAltura:     +(document.getElementById('cfgGalPH')?.value || 2.0),
        profundidade:  +(document.getElementById('cfgGalRD')?.value || 0.8),
        corridorWidth: +(document.getElementById('cfgGalCW')?.value || 2.5),
    };
    // Merge with existing config (preserve corridors and tiposEndereco)
    const existing = JSON.parse(localStorage.getItem('wms_armazem_config' + (window.getTenantSuffix ? window.getTenantSuffix() : '')) || '{}');
    localStorage.setItem('wms_armazem_config' + (window.getTenantSuffix ? window.getTenantSuffix() : ''), JSON.stringify({ ...existing, ...ac }));

    // Trigger 3D refresh if viewer is active
    const wrap = document.querySelector('#view-dashboard [data-wms3d-wrap]') ||
                 document.querySelector('[data-wms3d-wrap]');
    if (wrap && window.WMS3D) {
        window.WMS3D.destroy();
        window.WMS3D.init(wrap);
    }

    // Visual feedback on button
    const btn = document.getElementById('btn-salvar-galpao');
    if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;">check_circle</span> Salvo! 3D atualizado.';
        btn.style.background = '#10b981';
        setTimeout(() => { btn.innerHTML = orig; btn.style.background = ''; }, 2500);
    }
};

