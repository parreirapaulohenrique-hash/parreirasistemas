// =============================================================================
// WMS Coletor — Tela de Armazenagem (Putaway)
// Fluxo: Conferência → PENDENTE → Operador executa → CONCLUÍDO
//
// Modos (controlados por wms_config.putaway.modo):
//   PICKING_DIRETO — vai direto ao endereço de picking sugerido
//   PULMAO         — operador escolhe PICKING ou PULMÃO antes de confirmar
//
// Endereçamento (wms_config.putaway.tipoEnderec):
//   FLUTUANTE — endereço sugerido vem da curva ABCD do SKU
//   FIXO      — endereço sugerido vem da config de endereço fixo do SKU
// =============================================================================

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function _getWmsConfigLocal() {
    if (window.getWmsConfig) return window.getWmsConfig();
    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const raw = (suf && localStorage.getItem('wms_config' + suf)) || localStorage.getItem('wms_config');
    return raw ? JSON.parse(raw) : {};
}

function _getWmsCfgPutaway() {
    const cfg = _getWmsConfigLocal();
    return cfg.putaway || { modo: 'PICKING_DIRETO', tipoEnderec: 'FLUTUANTE' };
}

function _getEnderecoFixo(sku) {
    const cfg = _getWmsConfigLocal();
    return (cfg.enderecoFixo || {})[sku] || null;
}

function _curvaCor(curva) {
    return { A:'#10b981', B:'#0ea5e9', C:'#f59e0b', D:'#64748b' }[curva] || '#64748b';
}

/** Sugestão de endereço real usando cache wms_mock_data + curva ABC */
function _sugerirEndResolvidoColetor(curva, tipo) {
    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const enderecos = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
    let cands = enderecos.filter(e => e.status === 'LIVRE');
    if (cands.length === 0) return null;
    if (tipo && tipo !== 'Picking') {
        const pt = cands.filter(e => e.tipo === tipo);
        if (pt.length > 0) cands = pt;
    }
    const score = e => (parseInt(e.rua)||0)*10000+(parseInt(e.predio)||0)*1000+(parseInt(e.nivel)||0)*10+(parseInt(e.posicao||'0')||0);
    cands.sort((a,b) => score(a)-score(b));
    const total = cands.length;
    let slice;
    if      (curva==='A') slice = cands.slice(0, Math.ceil(total*0.15));
    else if (curva==='B') slice = cands.slice(Math.ceil(total*0.05), Math.ceil(total*0.35));
    else if (curva==='D') { cands.reverse(); slice = cands; }
    else                   slice = cands.slice(Math.floor(total*0.35), Math.floor(total*0.70));
    return (slice.length>0?slice:cands)[0]?.id || null;
}

function _sugerirEndereco(task, cfgPut) {
    // Usa endereço já armazenado na task se for um ID real
    if (task.enderecoSugerido && /^\d+/.test(task.enderecoSugerido)) return task.enderecoSugerido;
    // Tenta pelo algoritmo real
    const real = _sugerirEndResolvidoColetor(task.curva || 'D', task.tipo);
    if (real) return real;
    // Fallback para setores
    if (cfgPut.tipoEnderec === 'FIXO') {
        const ef = _getEnderecoFixo(task.sku);
        if (ef?.endereco) return ef.endereco;
    }
    const curva   = task.curva || 'D';
    const setores  = cfgPut.setores || { A:'PICK-A', B:'PICK-B', C:'PULMAO', D:'FUNDO' };
    return setores[curva] || 'PULMAO';
}

// ─── TELA LISTA DE TAREFAS PENDENTES ─────────────────────────────────────────

window.initArmazenagemScreen = async function(container) {
    container.innerHTML = `
        <div style="text-align:center;padding:2rem;color:var(--text-secondary);">
            <span class="material-icons-round" style="font-size:2rem;display:block;margin-bottom:.5rem;opacity:.4;">sync</span>
            <span style="font-size:.82rem;">Carregando tarefas...</span>
        </div>`;

    // Sync de endereços do Firestore para cache local (garante sugestões atualizadas)
    if (window.WmsStore) {
        try { await WmsStore.sincronizarEnderecos(); } catch(e) {}
    }

    let tasks = [];
    try {
        tasks = await WmsStore.listarPutaway({ status: 'PENDENTE' });
    } catch(e) {
        container.innerHTML = `<div class="m-card" style="border-left:3px solid #ef4444;">
            <span style="color:#ef4444;font-size:.85rem;">Erro ao carregar tarefas: ${e.message}</span>
        </div>`;
        return;
    }

    const cfgPut = _getWmsCfgPutaway();
    const modoLabel = cfgPut.modo === 'PULMAO' ? '🏭 Picking + Pulmão' : '⚡ Picking Direto';
    const tipoLabel = cfgPut.tipoEnderec === 'FIXO' ? '📌 Endereço Fixo' : '🌊 Flutuante (Curva ABCD)';

    container.innerHTML = `
        <!-- Modo ativo -->
        <div class="m-card" style="border-left:3px solid #0ea5e9;margin-bottom:1rem;">
            <div style="display:flex;align-items:center;gap:.6rem;">
                <span class="material-icons-round" style="color:#0ea5e9;font-size:1.4rem;">warehouse</span>
                <div>
                    <div style="font-weight:600;font-size:.9rem;color:#0ea5e9;">Armazenagem</div>
                    <div style="font-size:.72rem;color:var(--text-secondary);">${modoLabel} · ${tipoLabel}</div>
                </div>
            </div>
        </div>

        <!-- Contador -->
        <div style="font-size:.82rem;font-weight:600;color:var(--text-secondary);margin-bottom:.65rem;
            display:flex;justify-content:space-between;align-items:center;">
            <span>Tarefas Pendentes</span>
            <span style="background:rgba(14,165,233,.15);color:#0ea5e9;padding:.2rem .55rem;
                border-radius:999px;font-size:.75rem;">${tasks.length}</span>
        </div>

        <!-- Lista -->
        ${tasks.length === 0 ? `
            <div class="m-card" style="text-align:center;padding:2rem;">
                <span class="material-icons-round" style="font-size:2rem;opacity:.3;display:block;margin-bottom:.5rem;">check_circle</span>
                <div style="font-size:.85rem;color:var(--text-secondary);">Nenhuma tarefa pendente 🎉</div>
            </div>` :
        tasks.map(t => {
            const curva = t.curva || 'D';
            const cor   = _curvaCor(curva);
            const end   = t.enderecoSugerido || _sugerirEndereco(t, cfgPut);
            return `
            <div class="m-card" style="padding:.85rem;cursor:pointer;margin-bottom:.6rem;"
                onclick="abrirTarefaPutaway('${t.id}')">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:.45rem;">
                    <div>
                        <strong style="font-size:.92rem;">${t.sku}</strong>
                        <span style="font-size:.65rem;background:${cor}22;color:${cor};
                            border:1px solid ${cor}44;border-radius:4px;padding:.1rem .35rem;
                            margin-left:.4rem;font-weight:700;">Curva ${curva}</span>
                        <br>
                        <span style="font-size:.75rem;color:var(--text-secondary);">${t.desc || '—'}</span>
                    </div>
                    <span class="m-badge" style="background:rgba(245,158,11,.15);color:#f59e0b;white-space:nowrap;">
                        <span class="material-icons-round" style="font-size:.75rem;vertical-align:middle;">inventory_2</span>
                        ARMAZENAR
                    </span>
                </div>
                <div style="font-size:.73rem;color:var(--text-secondary);display:flex;gap:1rem;flex-wrap:wrap;">
                    <span>📦 Qtd: <strong>${t.qty}</strong></span>
                    <span>🗂️ NF: <strong>${t.nf || '—'}</strong></span>
                    <span>📍 Sugerido: <strong style="color:#0ea5e9;">${end}</strong></span>
                </div>
            </div>`;
        }).join('')}
    `;
};

// ─── DETALHE/EXECUÇÃO DA TAREFA ───────────────────────────────────────────────

window.abrirTarefaPutaway = async function(taskId) {
    const container = document.getElementById('screen-armazenagem');
    if (!container) return;

    container.innerHTML = `
        <div style="text-align:center;padding:2rem;color:var(--text-secondary);">
            <span class="material-icons-round" style="font-size:2rem;display:block;opacity:.4;">sync</span>
        </div>`;

    let task;
    try {
        const tasks = await WmsStore.listarPutaway({});
        task = tasks.find(t => t.id === taskId);
        if (!task) throw new Error('Tarefa não encontrada');
    } catch(e) {
        showToast('Erro: ' + e.message, 'danger');
        return;
    }

    const cfgPut   = _getWmsCfgPutaway();
    const curva    = task.curva || 'D';
    const cor      = _curvaCor(curva);
    const endSug   = task.enderecoSugerido || _sugerirEndereco(task, cfgPut);
    const modoPulmao = cfgPut.modo === 'PULMAO';

    // Marca EM_EXECUCAO
    await WmsStore.atualizarPutaway(taskId, {
        status: 'EM_EXECUCAO',
        iniciadoEm: new Date().toISOString()
    }).catch(() => {});

    container.innerHTML = `
        <div style="display:flex;align-items:center;gap:.6rem;margin-bottom:1rem;">
            <button onclick="initArmazenagemScreen(document.getElementById('screen-armazenagem'))"
                style="background:none;border:none;color:var(--text-secondary);cursor:pointer;padding:0;">
                <span class="material-icons-round">arrow_back</span>
            </button>
            <span style="font-weight:600;font-size:.95rem;">Armazenar Item</span>
        </div>

        <!-- Card do produto -->
        <div class="m-card" style="border-left:4px solid ${cor};margin-bottom:1rem;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                <div>
                    <div style="font-weight:700;font-size:1rem;">${task.sku}</div>
                    <div style="font-size:.78rem;color:var(--text-secondary);margin:.2rem 0;">${task.desc || '—'}</div>
                    <div style="font-size:.8rem;">
                        📦 Qtd: <strong>${task.qty}</strong> &nbsp;·&nbsp;
                        🗂️ NF: <strong>${task.nf || '—'}</strong>
                    </div>
                </div>
                <div style="text-align:center;background:${cor}22;border:2px solid ${cor}44;
                    border-radius:10px;padding:.5rem .85rem;">
                    <div style="color:${cor};font-weight:800;font-size:1.4rem;">${curva}</div>
                    <div style="font-size:.6rem;color:var(--text-secondary);">CURVA</div>
                </div>
            </div>
        </div>

        ${modoPulmao ? `
        <!-- Escolha Picking / Pulmão (modo PULMAO) -->
        <div style="font-size:.78rem;font-weight:600;color:var(--text-secondary);
            text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">
            Destino
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-bottom:1rem;">
            <button id="btn-dest-picking" onclick="put_selecionarDestino('PICKING')"
                style="padding:.85rem;border-radius:12px;border:2px solid var(--border-color);
                    background:transparent;color:var(--text-primary);cursor:pointer;
                    font-size:.85rem;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:.3rem;
                    transition:all .2s;">
                <span class="material-icons-round" style="font-size:1.6rem;color:#0ea5e9;">shopping_cart</span>
                PICKING
                <span style="font-size:.68rem;color:var(--text-secondary);">Endereço ativo</span>
            </button>
            <button id="btn-dest-pulmao" onclick="put_selecionarDestino('PULMAO')"
                style="padding:.85rem;border-radius:12px;border:2px solid var(--border-color);
                    background:transparent;color:var(--text-primary);cursor:pointer;
                    font-size:.85rem;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:.3rem;
                    transition:all .2s;">
                <span class="material-icons-round" style="font-size:1.6rem;color:#f59e0b;">warehouse</span>
                PULMÃO
                <span style="font-size:.68rem;color:var(--text-secondary);">Buffer/reserva</span>
            </button>
        </div>` : ''}

        <!-- Endereço sugerido -->
        <div class="m-card" style="margin-bottom:1rem;background:rgba(14,165,233,.06);">
            <div style="font-size:.72rem;color:var(--text-secondary);margin-bottom:.3rem;">Endereço Sugerido</div>
            <div style="font-size:1.1rem;font-weight:700;color:#0ea5e9;font-family:monospace;">${endSug}</div>
        </div>

        <!-- Campo de endereço (Câmera primeiro, digitação secundária) -->
        <div style="font-size:.78rem;font-weight:600;color:var(--text-secondary);
            text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">
            Confirmar Endereço (Câmera ou Digitação)
        </div>
        <button type="button" onclick="startCameraScanner('put-endereco-input')"
            style="width:100%;background:linear-gradient(135deg,#0ea5e9,#0284c7);color:#fff;
                border:none;border-radius:12px;padding:.8rem;font-size:.9rem;font-weight:700;
                cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.5rem;margin-bottom:.6rem;
                box-shadow:0 4px 12px rgba(14,165,233,.3);">
            <span class="material-icons-round">photo_camera</span>
            Bipar Endereço com Câmera
        </button>
        <div style="display:flex;gap:.5rem;margin-bottom:1rem;">
            <input id="put-endereco-input" type="text" placeholder="Ou digite o endereço..."
                style="flex:1;background:var(--bg-card);border:2px solid var(--border-color);
                    border-radius:10px;padding:.65rem .85rem;color:var(--text-primary);
                    font-size:.95rem;font-family:monospace;text-transform:uppercase;"
                oninput="this.value=this.value.toUpperCase()"
                onkeydown="if(event.key==='Enter')put_confirmarEndereco('${taskId}','${task.sku}')"
                value="${endSug}">
            <button onclick="put_usarSugerido('${endSug}')"
                style="background:rgba(14,165,233,.12);border:2px solid rgba(14,165,233,.2);
                    color:#0ea5e9;border-radius:10px;padding:.65rem .85rem;cursor:pointer;font-size:.85rem;">
                ✓ Usar
            </button>
        </div>

        <button id="put-btn-confirmar" onclick="put_confirmarEndereco('${taskId}','${task.sku}')"
            style="width:100%;background:linear-gradient(135deg,#10b981,#059669);color:#fff;
                border:none;border-radius:14px;padding:1rem;font-size:.95rem;font-weight:700;
                cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.5rem;">
            <span class="material-icons-round">check_circle</span>
            Confirmar Armazenagem
        </button>
    `;

    // Abre câmera automaticamente ao entrar na etapa de confirmar endereço
    if (typeof window.autoOpenCamera === 'function') {
        window.autoOpenCamera('put-endereco-input', 220);
    } else {
        setTimeout(() => document.getElementById('put-endereco-input')?.focus(), 200);
    }

    // Se modo PICKING_DIRETO, pré-seleciona PICKING visualmente
    if (!modoPulmao) window._putDestinoAtivo = 'PICKING';
};

// Botões PICKING / PULMÃO
window._putDestinoAtivo = null;
window.put_selecionarDestino = function(tipo) {
    window._putDestinoAtivo = tipo;
    const picking = document.getElementById('btn-dest-picking');
    const pulmao  = document.getElementById('btn-dest-pulmao');
    const cfgPut  = _getWmsCfgPutaway();
    const setores = cfgPut.setores || { A:'PICK-A', B:'PICK-B', C:'PULMAO', D:'FUNDO' };
    const inp     = document.getElementById('put-endereco-input');

    if (picking) picking.style.borderColor = tipo === 'PICKING' ? '#0ea5e9' : 'var(--border-color)';
    if (picking) picking.style.background  = tipo === 'PICKING' ? 'rgba(14,165,233,.1)' : 'transparent';
    if (pulmao)  pulmao.style.borderColor  = tipo === 'PULMAO'  ? '#f59e0b' : 'var(--border-color)';
    if (pulmao)  pulmao.style.background   = tipo === 'PULMAO'  ? 'rgba(245,158,11,.1)' : 'transparent';

    // Atualiza sugestão de endereço conforme escolha
    if (inp) {
        const setor = tipo === 'PICKING' ? (setores.A || 'PICK-A') : (setores.C || 'PULMAO');
        inp.value = setor;
    }
};

window.put_usarSugerido = function(end) {
    const inp = document.getElementById('put-endereco-input');
    if (inp) { inp.value = end; inp.focus(); }
};

// ─── CONFIRMAR ARMAZENAGEM ────────────────────────────────────────────────────

window.put_confirmarEndereco = async function(taskId, sku) {
    const endereco = document.getElementById('put-endereco-input')?.value?.trim().toUpperCase();
    if (!endereco) {
        showToast('Informe o endereço de destino.', 'warning');
        return;
    }

    const btn = document.getElementById('put-btn-confirmar');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons-round" style="animation:spin 1s linear infinite;">sync</span> Confirmando...'; }

    try {
        const sessao = window.ParreiraAuth?.getSessao?.() || {};
        const fim    = new Date().toISOString();
        const suf    = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');

        // 1. Atualiza task no Firestore
        await WmsStore.atualizarPutaway(taskId, {
            status:          'CONCLUIDO',
            tipoDestino:     window._putDestinoAtivo || 'PICKING',
            enderecoEfetivo: endereco,
            enderecoConfirmado: endereco,
            operador:        sessao.nome || sessao.login || 'Operador',
            concluidoEm:     fim
        });

        // 2. Busca dados da task para vincular ao endereço
        let taskData = null;
        try {
            const allTasks = await WmsStore.listarPutaway({});
            taskData = allTasks.find(t => t.id === taskId);
        } catch(_) {}

        const qtd = taskData ? (taskData.qtd || taskData.qty || 0) : 0;
        const taskSku = taskData ? (taskData.sku || sku) : sku;
        const taskDesc = taskData ? (taskData.desc || taskData.descricao || '') : '';
        const taskLote = taskData ? (taskData.lote || '') : '';

        // 3. Marca endereço como OCUPADO e grava SKU/quantidade (localStorage + Firestore)
        try {
            const rawAddrs = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
            const isArr = Array.isArray(rawAddrs);
            const addrs = isArr ? rawAddrs : (rawAddrs.addresses || []);
            const addr  = addrs.find(e => (e.id || e.address || '').trim().toUpperCase() === endereco);
            let novaQtd = qtd;
            if (addr) {
                novaQtd = (Number(addr.qty) || 0) + qtd;
                addr.status = 'OCUPADO';
                addr.sku = taskSku;
                addr.product = taskDesc;
                addr.descricao = taskDesc;
                addr.qty = novaQtd;
                addr.lote = taskLote || addr.lote || '';
                localStorage.setItem('wms_mock_data' + suf, JSON.stringify(isArr ? addrs : { addresses: addrs }));
            }
            if (window.WmsStore && window.WmsStore.atualizarEndereco) {
                await WmsStore.atualizarEndereco(endereco, {
                    status: 'OCUPADO',
                    sku: taskSku,
                    produto: taskDesc,
                    descricao: taskDesc,
                    qty: novaQtd,
                    quantidade: novaQtd,
                    lote: taskLote,
                    armazenadoEm: fim,
                    operador: sessao.nome || sessao.login || 'Operador'
                });
            }
            if (taskSku && window.WmsErpCatalog && typeof window.WmsErpCatalog.reconciliarSkuSemEndereco === 'function') {
                window.WmsErpCatalog.reconciliarSkuSemEndereco(taskSku).catch(() => {});
            }
        } catch(e) { console.warn('[Putaway Coletor] updateAddress:', e); }

        // 4. Atualiza wms_estoque e StockManager
        try {
            if (window.StockManager && taskSku) {
                window.StockManager.add(taskSku, qtd, endereco, taskDesc, 'UN', taskId);
            }
            const estoque = JSON.parse(localStorage.getItem('wms_estoque' + suf) || '[]');
            const existing = estoque.find(e => e.sku === taskSku && (e.endereco || '').toUpperCase() === endereco);
            if (existing) { existing.qtd = (existing.qtd||0) + qtd; }
            else { estoque.push({ sku: taskSku, desc: taskDesc, endereco, qtd, lote: taskLote, status:'NORMAL' }); }
            localStorage.setItem('wms_estoque' + suf, JSON.stringify(estoque));
        } catch(e) { console.warn('[Putaway Coletor] updateEstoque:', e); }

        Feedback.beep('success');
        Feedback.flash('success');
        showToast(`✅ Item armazenado em ${endereco}`, 'success');

        window._putDestinoAtivo = null;

        setTimeout(() => {
            initArmazenagemScreen(document.getElementById('screen-armazenar'));
        }, 1200);

    } catch(e) {
        showToast('Erro ao confirmar: ' + e.message, 'danger');
        if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-icons-round">check_circle</span> Confirmar Armazenagem'; }
    }
};
