// =============================================================================
// coletor-inventario.js — Mapeamento de Estoque e Inventário no Coletor
// Parreira Sistemas — WMS Coletor
// =============================================================================
// Suporta:
//   1. Endereçamento Fixo vs Dinâmico (Caótico)
//   2. Único Endereço de Picking vs Múltiplos Pickings por Produto
//   3. Validação instantânea das Regras de Armazenagem
// =============================================================================

window.ColetorInventario = (function () {

    let _currentEndereco = null;
    let _tipoEndereco = 'PICKING';
    let _itensNoVao = [];
    let _ultimoProdutoIdentificado = null;
    let _tarefasCache = null;
    let _tarefaAtiva = null;
    let _enviandoLote = false;
    let _enviandoResumo = '';

    function _loteKey() {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        return 'wms_inv_lote' + suf;
    }
    function _getLote() {
        try { return JSON.parse(localStorage.getItem(_loteKey()) || '[]'); } catch (_) { return []; }
    }
    function _saveLote(arr) {
        try { localStorage.setItem(_loteKey(), JSON.stringify(arr || [])); } catch (_) { }
    }

    async function _carregarTarefas() {
        if (window.WmsStore && typeof window.WmsStore.listarTarefasInventario === 'function') {
            _tarefasCache = await window.WmsStore.listarTarefasInventario().catch(() => []);
        } else {
            _tarefasCache = [];
        }
        render();
    }

    function _getRegras() {
        if (window.WmsStore && window.WmsStore.getRegrasArmazenagem) {
            return window.WmsStore.getRegrasArmazenagem();
        }
        try {
            const raw = localStorage.getItem('wms_config' + (window.getTenantSuffix ? window.getTenantSuffix() : ''));
            const cfg = raw ? JSON.parse(raw) : {};
            return {
                tipoEnderec: cfg.putaway?.tipoEnderec || 'FLUTUANTE',
                limitePickingPorSku: cfg.putaway?.limitePickingPorSku || 'UNICO',
                acaoDivergencia: cfg.putaway?.acaoDivergencia || 'ALERTAR',
                permiteMisturaSku: cfg.putaway?.permiteMisturaSku !== false,
                enderecosFixos: cfg.enderecoFixo || {}
            };
        } catch (_) {
            return { tipoEnderec: 'FLUTUANTE', limitePickingPorSku: 'UNICO', acaoDivergencia: 'ALERTAR', permiteMisturaSku: true, enderecosFixos: {} };
        }
    }

    function _detectarTipoEndereco(endStr) {
        const e = (endStr || '').toUpperCase();
        const partes = e.split('-');
        if (partes.length >= 3) {
            const nivel = parseInt(partes[2], 10);
            if (!isNaN(nivel) && nivel >= 3) return 'PULMAO';
        }
        if (e.includes('PUL') || e.includes('RES')) return 'PULMAO';
        return 'PICKING';
    }

    /** Renderiza a tela principal de inventário */
    function render(container) {
        if (!container) container = document.getElementById('screen-inventario');
        if (!container) return;

        const regras = _getRegras();
        const modoFixo = regras.tipoEnderec === 'FIXO';
        const pickingUnico = regras.limitePickingPorSku === 'UNICO';

        container.innerHTML = `
            <!-- Cabeçalho e Regras Ativas -->
            <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #10b981;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div style="font-weight:700;font-size:.9rem;display:flex;align-items:center;gap:.4rem;color:#10b981;">
                        <span class="material-icons-round">inventory_2</span>
                        Inventário & Endereçamento
                    </div>
                    <div style="display:flex;gap:.3rem;">
                        <span class="m-badge ${modoFixo ? 'm-badge-blue' : 'm-badge-green'}" style="font-size:.65rem;" title="Regra de Endereçamento">
                            ${modoFixo ? '📌 FIXO' : '🔄 DINÂMICO'}
                        </span>
                        <span class="m-badge ${pickingUnico ? 'm-badge-purple' : 'm-badge-blue'}" style="font-size:.65rem;" title="Política de Picking">
                            ${pickingUnico ? '🎯 PICKING ÚNICO' : '📦 MULTI-PICK'}
                        </span>
                    </div>
                </div>
            </div>

            ${!_currentEndereco ? _renderTarefasWms() : ''}
            ${!_currentEndereco ? _renderLotePendente() : ''}

            <!-- Card 1: Endereço do Vão -->
            <div class="m-card" style="margin-bottom:.75rem;">
                ${!_currentEndereco ? `
                    <label class="m-label" style="display:flex;justify-content:space-between;">
                        <span>1. Endereço (Câmera ou Digitação)</span>
                        <span style="font-size:.68rem;color:var(--text-secondary);">Ex: P.OA.1.2</span>
                    </label>
                    <button onclick="startCameraScanner('inv-endereco-inp')"
                        style="width:100%;background:linear-gradient(135deg,#0ea5e9,#0284c7);color:white;border:none;padding:.75rem;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.5rem;font-weight:700;font-size:.9rem;margin-bottom:.6rem;box-shadow:0 4px 12px rgba(14,165,233,.3);">
                        <span class="material-icons-round" style="font-size:1.25rem;">photo_camera</span>
                        Bipar Endereço com Câmera
                    </button>
                    <div style="display:flex;gap:.5rem;">
                        <input id="inv-endereco-inp" type="text" class="m-input" 
                            placeholder="Digite o endereço..." 
                            style="flex:1;min-width:0;font-family:monospace;font-weight:700;font-size:.85rem;text-transform:uppercase;"
                            onkeydown="if(event.key==='Enter') window.ColetorInventario.selecionarEnderecoManual()">
                        <button class="m-btn m-btn-secondary" onclick="window.ColetorInventario.selecionarEnderecoManual()"
                            style="padding:0 .85rem;white-space:nowrap;font-size:.8rem;font-weight:700;">
                            OK
                        </button>
                    </div>
                ` : `
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <div style="display:flex;align-items:center;gap:.5rem;">
                            <span class="material-icons-round" style="color:#10b981;font-size:1.6rem;">place</span>
                            <div>
                                <div style="font-size:1.15rem;font-weight:800;font-family:monospace;letter-spacing:1px;color:white;">
                                    ${_currentEndereco}
                                </div>
                                <div style="font-size:.7rem;color:var(--text-secondary);">
                                    Setor / Nível: <strong style="color:${_tipoEndereco === 'PICKING' ? '#38bdf8' : '#f59e0b'};">${_tipoEndereco}</strong>
                                </div>
                            </div>
                        </div>
                        <button onclick="window.ColetorInventario.trocarEndereco()" 
                            style="background:rgba(255,255,255,.1);color:white;border:none;padding:.35rem .65rem;border-radius:6px;font-size:.72rem;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:.25rem;">
                            <span class="material-icons-round" style="font-size:.85rem;">swap_horiz</span> Trocar Endereço
                        </button>
                    </div>
                `}
            </div>

            <!-- Card 2: Bipagem de Peças (habilitado após ter endereço) -->
            ${_currentEndereco ? `
                <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #38bdf8;">
                    <label class="m-label" style="display:flex;justify-content:space-between;">
                        <span>2. Produto / Peça (Câmera ou Digitação)</span>
                        <span style="font-size:.68rem;color:var(--text-secondary);">EAN, Ref ou Cód. Fábrica</span>
                    </label>
                    <button onclick="startCameraScanner('inv-produto-inp')"
                        style="width:100%;background:linear-gradient(135deg,#0ea5e9,#0284c7);color:white;border:none;padding:.75rem;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.5rem;font-weight:700;font-size:.9rem;margin-bottom:.6rem;box-shadow:0 4px 12px rgba(14,165,233,.3);">
                        <span class="material-icons-round" style="font-size:1.25rem;">photo_camera</span>
                        Bipar Produto com Câmera
                    </button>
                    <div style="display:flex;gap:.5rem;">
                        <input id="inv-produto-inp" type="text" class="m-input" 
                            placeholder="Ou digite o código / SKU..." 
                            style="font-size:.85rem;"
                            onkeydown="if(event.key==='Enter') window.ColetorInventario.processarProdutoBipado(this.value)">
                        <button class="m-btn m-btn-secondary" onclick="window.ColetorInventario.processarProdutoBipado(document.getElementById('inv-produto-inp').value)"
                            style="padding:0 .85rem;white-space:nowrap;font-size:.8rem;font-weight:700;">
                            Bipar
                        </button>
                    </div>

                    <!-- Painel de Feedback da Última Peça -->
                    <div id="inv-produto-feedback" style="margin-top:.75rem;display:none;"></div>
                </div>

                <!-- Card 3: Lista de Peças no Vão Atual -->
                <div class="m-card" style="margin-bottom:1rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.6rem;">
                        <span style="font-weight:700;font-size:.82rem;color:var(--text-secondary);">
                            Peças neste Endereço (${_itensNoVao.length})
                        </span>
                        <span style="font-size:.78rem;font-weight:700;color:#10b981;">
                            Total: ${_itensNoVao.reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0)} un
                        </span>
                    </div>

                    <div id="inv-itens-list">
                        ${_itensNoVao.length === 0 ? `
                            <div style="text-align:center;padding:1.2rem;color:var(--text-secondary);font-size:.78rem;">
                                Nenhuma peça adicionada neste endereço ainda.<br>
                                Aponte o leitor para a primeira peça.
                            </div>
                        ` : `
                            <div style="display:flex;flex-direction:column;gap:.45rem;">
                                ${_itensNoVao.map((it, idx) => `
                                    <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,255,255,.04);padding:.55rem .7rem;border-radius:6px;border:1px solid rgba(255,255,255,.06);">
                                        <div style="flex:1;overflow:hidden;padding-right:.5rem;">
                                            <div style="font-weight:700;font-size:.83rem;color:white;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;">
                                                ${it.sku}
                                            </div>
                                            <div style="font-size:.72rem;color:var(--text-secondary);text-overflow:ellipsis;white-space:nowrap;overflow:hidden;">
                                                ${it.descricao || ''} ${it.fabricante ? '• ' + it.fabricante : ''}
                                            </div>
                                        </div>
                                        <div style="display:flex;align-items:center;gap:.6rem;">
                                            <div style="text-align:right;">
                                                <span style="font-size:.95rem;font-weight:800;color:#10b981;">${it.quantidade}</span>
                                                <span style="font-size:.68rem;color:var(--text-secondary);">un</span>
                                            </div>
                                            <button onclick="window.ColetorInventario.removerItem(${idx})" 
                                                style="background:none;border:none;color:#ef4444;cursor:pointer;padding:.2rem;display:flex;align-items:center;">
                                                <span class="material-icons-round" style="font-size:1.1rem;">delete</span>
                                            </button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        `}
                    </div>

                    ${_itensNoVao.length > 0 ? `
                        <div style="margin-top:1rem;display:flex;gap:.5rem;">
                            <button class="m-btn m-btn-success" onclick="window.ColetorInventario.concluirVao()"
                                style="flex:1;font-weight:800;font-size:.85rem;padding:.75rem;">
                                <span class="material-icons-round">check_circle</span> Concluir Endereço e Próximo
                            </button>
                        </div>
                    ` : ''}
                </div>
            ` : ''}

            ${_renderHistoricoRecente()}
        `;

        // Abre câmera automaticamente na captura de Endereço ou do 1º Produto do endereço
        setTimeout(() => {
            if (!_currentEndereco) {
                if (typeof window.autoOpenCamera === 'function') window.autoOpenCamera('inv-endereco-inp', 180);
                else document.getElementById('inv-endereco-inp')?.focus();
            } else if (_itensNoVao.length === 0 && !_ultimoProdutoIdentificado) {
                if (typeof window.autoOpenCamera === 'function') window.autoOpenCamera('inv-produto-inp', 180);
                else document.getElementById('inv-produto-inp')?.focus();
            }
        }, 120);
    }

    function _resolverEnderecoCadastrado(end) {
        const endNorm = (end || '').trim().toUpperCase();
        if (!endNorm) return null;
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const buscarLista = (lista, getId) => {
            if (!Array.isArray(lista)) return null;
            const exact = lista.find(x => String(getId(x) || '').trim().toUpperCase() === endNorm);
            return exact ? String(getId(exact) || '').trim().toUpperCase() : null;
        };
        try {
            const rawMock = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
            const addrs = Array.isArray(rawMock) ? rawMock : (rawMock.addresses || []);
            const found = buscarLista(addrs, a => a.id || a.address || a.codigo);
            if (found) return found;
        } catch (_) { }
        try {
            const cad = JSON.parse(localStorage.getItem('wms_cadastros' + suf) || localStorage.getItem('wms_cadastros') || '{}');
            const ends = cad['enderecos'] || [];
            const found = buscarLista(ends, e => e.codigo || e.id || e.endereco);
            if (found) return found;
        } catch (_) { }
        return null;
    }

    async function selecionarEnderecoManual() {
        const inp = document.getElementById('inv-endereco-inp');
        const end = (inp?.value || '').trim().toUpperCase();
        if (!end) {
            showToast('Informe o endereço', 'warning');
            return;
        }

        // Obriga que o endereço esteja previamente cadastrado no sistema (Rua - Prédio - Apartamento)
        let endResolvido = _resolverEnderecoCadastrado(end);
        if (!endResolvido && window.WmsStore && typeof window.WmsStore.sincronizarEnderecos === 'function') {
            try {
                await window.WmsStore.sincronizarEnderecos();
                endResolvido = _resolverEnderecoCadastrado(end);
            } catch (_) { }
        }
        if (!endResolvido) {
            const pareceEan = /^\d{8,}$/.test(end);
            const prodLocal = _localizarProduto(end);
            let ehProduto = pareceEan || !!prodLocal;
            if (!ehProduto && window.WmsErpCatalog && typeof window.WmsErpCatalog.findByCode === 'function') {
                try {
                    const erp = await window.WmsErpCatalog.findByCode(end);
                    if (erp) ehProduto = true;
                } catch (_) { }
            }
            if (inp) inp.value = '';
            if (window.Feedback) {
                window.Feedback.beep('error');
                window.Feedback.flash('error');
            }
            if (ehProduto) {
                showToast(`⛔ "${end}" é código de PRODUTO, não Endereço! Bipe a etiqueta do endereço.`, 'error');
            } else {
                showToast(`⛔ Endereço "${end}" não cadastrado no WMS! Cadastre os endereços antes de inventariar.`, 'error');
            }
            return;
        }

        _currentEndereco = endResolvido;
        _tipoEndereco = _detectarTipoEndereco(endResolvido);
        _itensNoVao = [];
        if (window.Feedback) window.Feedback.beep('success');
        showToast(`Endereço ${endResolvido} selecionado (${_tipoEndereco})`, 'success');
        render();
    }

    function trocarEndereco() {
        if (_itensNoVao.length > 0) {
            if (!confirm(`Existem ${_itensNoVao.length} itens registrados neste endereço. Deseja salvar antes de trocar?`)) {
                _currentEndereco = null;
                _itensNoVao = [];
                render();
                return;
            }
            concluirVao();
            return;
        }
        _currentEndereco = null;
        render();
    }

    /** Localiza dados do produto no cadastro ou cache */
    function _localizarProduto(codigo) {
        const c = (codigo || '').trim().toUpperCase();
        if (!c) return null;

        // 1. Procurar em produtos de cadastros.js (wms_cadastros)
        try {
            const cadData = JSON.parse(localStorage.getItem('wms_cadastros') || '{}');
            const prods = cadData['produtos'] || [];
            const p = prods.find(x =>
                (x.codigo || '').toUpperCase() === c ||
                (x.codigoFab || '').toUpperCase() === c ||
                (x.barcode || '').toUpperCase() === c ||
                (x.descricao || '').toUpperCase() === c
            );
            if (p) return { sku: p.codigo || p.codigoFab || c, descricao: p.descricao, fabricante: p.fabricante, barcode: p.barcode };
        } catch (_) { }

        // 2. Procurar em wms_produtos
        try {
            const wmsProds = JSON.parse(localStorage.getItem('wms_produtos') || '[]');
            const p = wmsProds.find(x =>
                (x.sku || '').toUpperCase() === c ||
                (x.codigoFab || '').toUpperCase() === c ||
                (x.barcode || '').toUpperCase() === c
            );
            if (p) return { sku: p.sku || c, descricao: p.descricao, fabricante: p.fabricante, barcode: p.barcode };
        } catch (_) { }

        // Não cria produto genérico ("Produto Sem Nome") quando o código não está vinculado
        return null;
    }

    async function processarProdutoBipado(codigo) {
        const rawCode = (codigo || '').trim();
        if (!rawCode) return;

        const inp = document.getElementById('inv-produto-inp');
        if (inp) inp.value = '';

        let produto = _localizarProduto(rawCode);
        if (!produto && window.WmsErpCatalog && typeof window.WmsErpCatalog.findByCode === 'function') {
            try {
                let erpProd = await window.WmsErpCatalog.findByCode(rawCode);
                if (!erpProd && /^0+\d+$/.test(rawCode)) {
                    erpProd = await window.WmsErpCatalog.findByCode(rawCode.replace(/^0+/, ''));
                }
                if (erpProd) {
                    const fator = Number(erpProd._fatorEmbalagem || 1);
                    const embTipo = erpProd._matchedEmbalagem?.tipo || '';
                    produto = {
                        sku: erpProd.sku || rawCode,
                        descricao: erpProd.descricao || '',
                        fabricante: erpProd.fabricante || 'ERP',
                        barcode: erpProd.ean || erpProd.codigoFab || rawCode,
                        fatorEmbalagem: fator,
                        embalagemTipo: embTipo
                    };
                }
            } catch (_) { }
        }
        if (!produto || !produto.descricao) {
            if (window.Feedback) {
                window.Feedback.beep('error');
                window.Feedback.flash('error');
            }
            const fbDiv = document.getElementById('inv-produto-feedback');
            if (fbDiv) {
                fbDiv.style.display = 'block';
                fbDiv.innerHTML = `
                    <div style="background:rgba(239,68,68,.15);border:1px solid #ef4444;border-radius:8px;padding:.75rem;color:#fca5a5;font-size:.8rem;">
                        <div style="font-weight:700;display:flex;align-items:center;gap:.3rem;color:#ef4444;margin-bottom:.25rem;">
                            <span class="material-icons-round">qr_code_2</span> PRODUTO NÃO CADASTRADO / SEM VÍNCULO
                        </div>
                        O código <strong style="font-family:monospace;color:white;">${rawCode}</strong> não está vinculado a nenhum produto cadastrado no sistema. Vincule o código de barras ao produto antes de inventariar.
                    </div>
                `;
            }
            showToast(`⛔ Código "${rawCode}" sem vínculo com produto cadastrado!`, 'error');
            return;
        }

        // 1. Validar Regras de Armazenagem
        let validacao = { valido: true, status: 'OK', mensagem: '' };
        if (window.WmsStore && window.WmsStore.validarAlocacaoArmazenagem) {
            validacao = window.WmsStore.validarAlocacaoArmazenagem(produto.sku, _currentEndereco, _tipoEndereco);
        }

        const fbDiv = document.getElementById('inv-produto-feedback');
        if (!validacao.valido) {
            // BLOQUEADO PELA REGRA
            if (window.Feedback) {
                window.Feedback.beep('error');
                window.Feedback.flash('error');
            }
            if (fbDiv) {
                fbDiv.style.display = 'block';
                fbDiv.innerHTML = `
                    <div style="background:rgba(239,68,68,.15);border:1px solid #ef4444;border-radius:8px;padding:.75rem;color:#fca5a5;font-size:.8rem;">
                        <div style="font-weight:700;display:flex;align-items:center;gap:.3rem;color:#ef4444;margin-bottom:.25rem;">
                            <span class="material-icons-round">block</span> BLOQUEADO POR REGRA
                        </div>
                        ${validacao.mensagem}
                    </div>
                `;
            }
            return;
        }

        // Se houver alerta de divergência ou picking duplicado
        let alertaHtml = '';
        if (validacao.status === 'AVISO_FIXO_DIVERGENTE') {
            alertaHtml = `
                <div style="background:rgba(245,158,11,.15);border:1px solid #f59e0b;border-radius:6px;padding:.5rem .7rem;color:#fde68a;font-size:.75rem;margin-bottom:.5rem;">
                    <strong>Aviso Fixo:</strong> ${validacao.mensagem}
                </div>
            `;
        } else if (validacao.status === 'AVISO_PICKING_DUPLICADO') {
            alertaHtml = `
                <div style="background:rgba(168,85,247,.15);border:1px solid #a855f7;border-radius:6px;padding:.5rem .7rem;color:#e9d5ff;font-size:.75rem;margin-bottom:.5rem;">
                    <strong>Picking Único:</strong> ${validacao.mensagem}
                </div>
            `;
        }

        _ultimoProdutoIdentificado = produto;

        if (fbDiv) {
            fbDiv.style.display = 'block';
            fbDiv.innerHTML = `
                <div style="background:rgba(15,23,42,.8);border:1px solid rgba(56,189,248,.3);border-radius:8px;padding:.75rem;">
                    ${alertaHtml}
                    <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:.5rem;">
                        <div>
                            <div style="font-weight:800;font-size:.92rem;color:#38bdf8;">${produto.sku}${produto.fatorEmbalagem > 1 ? ` <span style="background:rgba(16,185,129,.2);color:#10b981;padding:1px 6px;border-radius:4px;font-size:.7rem;">📦 ${produto.embalagemTipo || 'CX'} = ${produto.fatorEmbalagem} UN</span>` : ''}</div>
                            <div style="font-size:.75rem;color:var(--text-secondary);">${produto.descricao}</div>
                            ${produto.fabricante ? `<div style="font-size:.7rem;color:#94a3b8;">Fab: <strong>${produto.fabricante}</strong></div>` : ''}
                        </div>
                        <span class="m-badge m-badge-green">Identificado</span>
                    </div>

                    <div style="display:flex;align-items:center;gap:.5rem;margin-top:.6rem;">
                        <button onclick="window.ColetorInventario.ajustarQtdConfirm(-1)" style="width:38px;height:38px;border-radius:6px;background:rgba(255,255,255,.1);border:none;color:white;font-size:1.2rem;cursor:pointer;flex-shrink:0;">-</button>
                        <input id="inv-qtd-confirm" type="number" value="${produto.fatorEmbalagem > 1 ? produto.fatorEmbalagem : ''}" placeholder="Qtd" min="1" 
                            style="flex:1;min-width:0;text-align:center;font-size:1.15rem;font-weight:700;padding:.45rem;border-radius:6px;background:#0f172a;color:white;border:1px solid #38bdf8;"
                            onkeydown="if(event.key==='Enter') window.ColetorInventario.confirmarInclusaoItem()">
                        <button onclick="window.ColetorInventario.ajustarQtdConfirm(1)" style="width:38px;height:38px;border-radius:6px;background:rgba(255,255,255,.1);border:none;color:white;font-size:1.2rem;cursor:pointer;flex-shrink:0;">+</button>
                    </div>

                    <div style="display:flex;gap:.35rem;margin-top:.5rem;justify-content:center;">
                        <button onclick="window.ColetorInventario.definirQtdConfirm(5)" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);color:white;border-radius:4px;padding:3px 10px;font-size:.75rem;cursor:pointer;">+5</button>
                        <button onclick="window.ColetorInventario.definirQtdConfirm(10)" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);color:white;border-radius:4px;padding:3px 10px;font-size:.75rem;cursor:pointer;">+10</button>
                        <button onclick="window.ColetorInventario.definirQtdConfirm(50)" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);color:white;border-radius:4px;padding:3px 10px;font-size:.75rem;cursor:pointer;">+50</button>
                    </div>

                    <div style="display:flex;justify-content:center;margin-top:.65rem;">
                        <button class="m-btn m-btn-success" onclick="window.ColetorInventario.confirmarInclusaoItem()"
                            style="width:100%;max-width:260px;height:40px;font-weight:800;font-size:.88rem;display:flex;align-items:center;justify-content:center;gap:.35rem;">
                            <span class="material-icons-round" style="font-size:1.05rem;">check</span> Confirmar
                        </button>
                    </div>
                </div>
            `;
            const qtdInp = document.getElementById('inv-qtd-confirm');
            if (qtdInp) qtdInp.focus();
        }

        if (window.Feedback) window.Feedback.beep('success');
    }

    function ajustarQtdConfirm(delta) {
        const inp = document.getElementById('inv-qtd-confirm');
        if (!inp) return;
        let v = parseInt(inp.value, 10) || 0;
        v = Math.max(1, v + delta);
        inp.value = v;
    }

    function definirQtdConfirm(val) {
        const inp = document.getElementById('inv-qtd-confirm');
        if (!inp) return;
        let v = parseInt(inp.value, 10) || 0;
        inp.value = v + val;
    }

    function confirmarInclusaoItem() {
        if (!_ultimoProdutoIdentificado) return;
        const inp = document.getElementById('inv-qtd-confirm');
        const qtd = parseInt(inp?.value, 10);
        if (!qtd || qtd < 1) {
            showToast('Informe a quantidade contada', 'warning');
            if (inp) inp.focus();
            return;
        }

        const existente = _itensNoVao.find(i => i.sku === _ultimoProdutoIdentificado.sku);
        if (existente) {
            existente.quantidade = (Number(existente.quantidade) || 0) + qtd;
        } else {
            _itensNoVao.push({
                sku: _ultimoProdutoIdentificado.sku,
                descricao: _ultimoProdutoIdentificado.descricao,
                fabricante: _ultimoProdutoIdentificado.fabricante,
                quantidade: qtd
            });
        }

        showToast(`${qtd}x ${_ultimoProdutoIdentificado.sku} adicionado ao endereço`, 'success');
        if (window.Feedback) {
            window.Feedback.beep('success');
            window.Feedback.flash('success');
        }

        _ultimoProdutoIdentificado = null;
        render();
    }

    function removerItem(index) {
        if (index >= 0 && index < _itensNoVao.length) {
            const item = _itensNoVao[index];
            _itensNoVao.splice(index, 1);
            showToast(`${item.sku} removido`, 'info');
            render();
        }
    }

    /** Salva o endereço contado no Lote em Andamento (envia ao WMS ao clicar Finalizar Inventário) */
    function concluirVao() {
        if (!_currentEndereco || _itensNoVao.length === 0) {
            showToast('Nenhum item registrado para salvar', 'warning');
            return;
        }

        const lote = _getLote();
        const idxExist = lote.findIndex(x => x.endereco === _currentEndereco);
        const registro = {
            endereco: _currentEndereco,
            tipo: _tipoEndereco,
            tarefaId: _tarefaAtiva ? _tarefaAtiva.id : null,
            itens: _itensNoVao.map(it => ({ ...it })),
            contadoEm: new Date().toISOString()
        };
        if (idxExist >= 0) {
            // Mescla novos itens com os já existentes nesse endereço no lote (não sobrescreve outros SKUs)
            const prevItens = Array.isArray(lote[idxExist].itens) ? lote[idxExist].itens : [];
            const mapa = new Map();
            prevItens.forEach(it => mapa.set(String(it.sku), { ...it }));
            registro.itens.forEach(it => mapa.set(String(it.sku), { ...it }));
            lote[idxExist] = { ...registro, itens: [...mapa.values()] };
        } else {
            lote.push(registro);
        }
        _saveLote(lote);

        const qtdTotal = _itensNoVao.reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
        showToast(`✔ Endereço ${_currentEndereco} (${qtdTotal} un) adicionado ao inventário! Clique em Finalizar quando concluir.`, 'success');
        if (window.Feedback) window.Feedback.beep('success');

        _currentEndereco = null;
        _itensNoVao = [];
        _ultimoProdutoIdentificado = null;
        render();
    }

    function _renderTarefasWms() {
        if (_tarefasCache === null) {
            setTimeout(_carregarTarefas, 50);
            return '';
        }
        const abertas = (_tarefasCache || []).filter(t => t.status !== 'FINALIZADA');
        if (!abertas.length && !_tarefaAtiva) return '';

        if (_tarefaAtiva) {
            const lote = _getLote();
            const contadosSet = new Set(lote.map(x => String(x.endereco || '').toUpperCase()));
            const ends = _tarefaAtiva.enderecos || [];
            const qtdContados = ends.filter(e => e.status !== 'PENDENTE' || contadosSet.has(String(e.endereco || '').toUpperCase())).length;
            return `
                <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #38bdf8;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.4rem;">
                        <strong style="font-size:.85rem;color:#38bdf8;">📋 ${_tarefaAtiva.titulo}</strong>
                        <button onclick="window.ColetorInventario.sairTarefa()" style="background:rgba(255,255,255,.1);border:none;color:white;padding:.2rem .5rem;border-radius:5px;font-size:.7rem;cursor:pointer;">Sair da Tarefa</button>
                    </div>
                    <div style="font-size:.74rem;color:var(--text-secondary);margin-bottom:.5rem;">
                        Progresso: <strong style="color:white;">${qtdContados} / ${ends.length}</strong> endereços ${_tarefaAtiva.escopoLabel ? `• ${_tarefaAtiva.escopoLabel}` : ''}
                    </div>
                    <div style="max-height:130px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:.3rem;">
                        ${ends.slice(0, 40).map(e => {
                const ok = e.status !== 'PENDENTE' || contadosSet.has(String(e.endereco || '').toUpperCase());
                return `<span onclick="document.getElementById('inv-endereco-inp').value='${e.endereco}';window.ColetorInventario.selecionarEnderecoManual();"
                                style="font-family:monospace;font-size:.7rem;padding:3px 7px;border-radius:5px;cursor:pointer;border:1px solid ${ok ? 'rgba(16,185,129,.4)' : 'rgba(148,163,184,.25)'};background:${ok ? 'rgba(16,185,129,.15)' : 'rgba(255,255,255,.04)'};color:${ok ? '#10b981' : 'var(--text-primary)'};">
                                ${ok ? '✓ ' : ''}${e.endereco}
                            </span>`;
            }).join('')}
                        ${ends.length > 40 ? `<span style="font-size:.7rem;color:var(--text-secondary);">+${ends.length - 40} endereços...</span>` : ''}
                    </div>
                </div>
            `;
        }

        return `
            <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #38bdf8;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem;">
                    <span style="font-weight:700;font-size:.82rem;color:#38bdf8;">📋 Tarefas de Inventário do WMS (${abertas.length})</span>
                    <button onclick="window.ColetorInventario.recarregarTarefas()" style="background:none;border:none;color:#38bdf8;font-size:.72rem;cursor:pointer;">Atualizar</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:.4rem;">
                    ${abertas.slice(0, 5).map(t => `
                        <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,255,255,.04);padding:.5rem .65rem;border-radius:6px;gap:.5rem;">
                            <div style="min-width:0;">
                                <div style="font-weight:700;font-size:.8rem;color:white;">${t.titulo}</div>
                                <div style="font-size:.7rem;color:var(--text-secondary);">${t.escopoLabel || t.tipo} • ${t.contados || 0}/${(t.enderecos || []).length} end.</div>
                            </div>
                            <button onclick="window.ColetorInventario.selecionarTarefa('${t.id}')"
                                style="background:#0ea5e9;border:none;color:white;padding:.35rem .65rem;border-radius:6px;font-size:.72rem;font-weight:700;cursor:pointer;white-space:nowrap;">
                                Iniciar
                            </button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    function _renderLotePendente() {
        const lote = _getLote();
        const bannerEnviando = _enviandoLote ? `
            <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #38bdf8;background:rgba(56,189,248,.1);">
                <div style="display:flex;align-items:center;gap:.5rem;color:#38bdf8;font-weight:700;font-size:.84rem;">
                    <span class="material-icons-round" style="font-size:1.1rem;">cloud_sync</span>
                    <span>Enviando ${_enviandoResumo || 'inventário'} para o WMS...</span>
                </div>
                <div style="font-size:.72rem;color:var(--text-secondary);margin-top:.25rem;">
                    Os endereços enviados já foram removidos da fila. Você pode continuar bipando novos endereços.
                </div>
            </div>
        ` : '';
        if (!lote.length) return bannerEnviando;
        const totalPecas = lote.reduce((s, reg) => s + (reg.itens || []).reduce((a, i) => a + Number(i.quantidade || 0), 0), 0);
        return bannerEnviando + `
            <div class="m-card" style="margin-bottom:.75rem;border-left:3px solid #10b981;background:rgba(16,185,129,.06);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem;">
                    <strong style="font-size:.85rem;color:#10b981;">📦 Inventário em Andamento (${lote.length} end. · ${totalPecas} un)</strong>
                </div>
                <div style="display:flex;flex-direction:column;gap:.35rem;max-height:160px;overflow-y:auto;margin-bottom:.75rem;">
                    ${lote.map((reg, idx) => {
            const resumo = (reg.itens || []).map(i => `${i.sku} (${i.quantidade}un)`).join(', ');
            return `
                            <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(15,23,42,.6);padding:.4rem .6rem;border-radius:6px;gap:.4rem;">
                                <div style="min-width:0;">
                                    <div style="font-family:monospace;font-weight:700;font-size:.78rem;color:white;">📍 ${reg.endereco}</div>
                                    <div style="font-size:.7rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${resumo}</div>
                                </div>
                                <button onclick="window.ColetorInventario.removerDoLote(${idx})" style="background:none;border:none;color:#ef4444;cursor:pointer;padding:.2rem;" title="Remover deste inventário">
                                    <span class="material-icons-round" style="font-size:1rem;">delete</span>
                                </button>
                            </div>
                        `;
        }).join('')}
                </div>
                <button class="m-btn m-btn-success" onclick="window.ColetorInventario.finalizarInventarioCompleto()"
                    style="width:100%;font-weight:800;font-size:.88rem;padding:.75rem;display:flex;align-items:center;justify-content:center;gap:.4rem;">
                    <span class="material-icons-round">cloud_upload</span>
                    Finalizar Inventário e Enviar para o WMS
                </button>
            </div>
        `;
    }

    function removerDoLote(idx) {
        const lote = _getLote();
        if (idx >= 0 && idx < lote.length) {
            if (!confirm(`Remover endereço "${lote[idx].endereco}" deste inventário antes de enviar?`)) return;
            lote.splice(idx, 1);
            _saveLote(lote);
            render();
        }
    }

    async function finalizarInventarioCompleto() {
        if (_enviandoLote) {
            showToast('Envio anterior ainda em andamento, aguarde...', 'info');
            return;
        }
        const lote = _getLote();
        if (!lote.length) {
            showToast('Nenhum endereço contado para finalizar.', 'warning');
            return;
        }
        const totalPecas = lote.reduce((s, r) => s + (r.itens || []).reduce((a, i) => a + Number(i.quantidade || 0), 0), 0);
        if (!confirm(`Confirmar conclusão e envio de ${lote.length} endereço(s) (${totalPecas} un) para o WMS?`)) return;

        const user = JSON.parse(localStorage.getItem('logged_user') || '{"nome":"Operador Coletor"}');
        const opNome = user.nome || user.login || 'Operador';

        // Remove imediatamente os endereços enviados da fila para não reenviar nem duplicar na tela
        const loteParaEnviar = [...lote];
        _saveLote([]);
        _enviandoLote = true;
        _enviandoResumo = `${loteParaEnviar.length} endereço(s) · ${totalPecas} un`;
        render();

        let enviados = 0;
        let erroNuvem = '';
        try {
            if (window.WmsStore && typeof window.WmsStore.salvarLoteInventariado === 'function') {
                const res = await window.WmsStore.salvarLoteInventariado(loteParaEnviar, opNome);
                enviados = (res && res.enviados) || 0;
                if (res && res.cloudSynced === false && res.cloudError) erroNuvem = res.cloudError;
            } else {
                for (const reg of loteParaEnviar) {
                    for (const it of (reg.itens || [])) {
                        if (window.WmsStore && window.WmsStore.salvarItemInventariado) {
                            const res = await window.WmsStore.salvarItemInventariado(reg.endereco, it, it.quantidade, opNome);
                            if (res && res.cloudSynced === false && res.cloudError) erroNuvem = res.cloudError;
                            else enviados++;
                        } else if (window.StockManager) {
                            window.StockManager.add(it.sku, it.quantidade, reg.endereco, it.descricao, 'UN', 'INVENTARIO-WMS');
                            enviados++;
                        }
                    }
                }
            }

            if (_tarefaAtiva && window.WmsStore && window.WmsStore.atualizarTarefaInventario) {
                const contadosSet = new Set(loteParaEnviar.map(x => String(x.endereco || '').toUpperCase()));
                const endsAtualizados = (_tarefaAtiva.enderecos || []).map(e => {
                    if (contadosSet.has(String(e.endereco || '').toUpperCase())) {
                        return { ...e, status: 'CONTADO', contadoEm: new Date().toISOString(), operador: opNome };
                    }
                    return e;
                });
                const totalContados = endsAtualizados.filter(e => e.status !== 'PENDENTE').length;
                const concluiu = totalContados >= endsAtualizados.length;
                await window.WmsStore.atualizarTarefaInventario(_tarefaAtiva.id, {
                    enderecos: endsAtualizados,
                    contados: totalContados,
                    status: concluiu ? 'FINALIZADA' : 'EM_ANDAMENTO',
                    ...(concluiu ? { finalizadoEm: new Date().toISOString(), finalizadoPor: opNome } : {})
                });
                _tarefaAtiva = null;
                _tarefasCache = null;
            }
        } catch (err) {
            erroNuvem = err && err.message ? err.message : 'Erro inesperado ao enviar lote';
        } finally {
            _enviandoLote = false;
            _enviandoResumo = '';
        }

        if (erroNuvem) {
            // Devolve o lote para a fila apenas se falhou a nuvem, preservando eventuais novos endereços bipados
            const atuais = _getLote();
            _saveLote([...loteParaEnviar, ...atuais]);
            showToast(`⚠ Falha ao enviar para a nuvem: ${erroNuvem}`, 'warning');
        } else {
            if (window.Feedback) window.Feedback.beep('success');
            showToast(`✅ Inventário finalizado e enviado ao WMS! (${enviados} item(ns))`, 'success');
        }
        render();
    }

    function selecionarTarefa(id) {
        _tarefaAtiva = (_tarefasCache || []).find(t => t.id === id) || null;
        render();
    }
    function sairTarefa() {
        _tarefaAtiva = null;
        render();
    }
    function recarregarTarefas() {
        _tarefasCache = null;
        _carregarTarefas();
    }

    function _renderHistoricoRecente() {
        try {
            const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
            const rawLogs = JSON.parse(localStorage.getItem('wms_inventario_logs' + suf) || '[]');
            if (!rawLogs.length) return '';
            // Deduplica por endereço + SKU mantendo o mais recente
            const seen = new Set();
            const logs = [];
            for (const l of rawLogs) {
                const k = `${String(l.endereco || '').toUpperCase()}|${String(l.sku || '')}`;
                if (!seen.has(k)) {
                    seen.add(k);
                    logs.push(l);
                }
            }
            if (logs.length !== rawLogs.length) {
                try { localStorage.setItem('wms_inventario_logs' + suf, JSON.stringify(logs)); } catch (_) { }
            }
            const recentes = logs.slice(0, 6);
            return `
                <div class="m-card" style="margin-top:.75rem;border-left:3px solid #f59e0b;">
                    <div style="font-weight:700;font-size:.82rem;color:#f59e0b;margin-bottom:.5rem;display:flex;align-items:center;justify-content:space-between;gap:.35rem;">
                        <span style="display:flex;align-items:center;gap:.35rem;">
                            <span class="material-icons-round" style="font-size:1rem;">history</span>
                            Últimos Endereços (Correção / Estorno)
                        </span>
                        <div style="display:flex;gap:.35rem;align-items:center;">
                            <button onclick="window.ColetorInventario.inspecionarCacheAparelho()"
                                style="background:rgba(148,163,184,.16);border:1px solid rgba(148,163,184,.35);color:#cbd5e1;padding:.25rem .5rem;border-radius:6px;font-size:.68rem;font-weight:700;cursor:pointer;white-space:nowrap;">
                                🔍 Ver Cache
                            </button>
                            <button onclick="window.ColetorInventario.sincronizarNuvem()"
                                style="background:rgba(14,165,233,.18);border:1px solid rgba(14,165,233,.4);color:#38bdf8;padding:.25rem .55rem;border-radius:6px;font-size:.68rem;font-weight:700;cursor:pointer;white-space:nowrap;">
                                ☁ Enviar p/ Nuvem
                            </button>
                        </div>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:.4rem;">
                        ${recentes.map((l, idx) => `
                            <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,255,255,.04);padding:.45rem .6rem;border-radius:6px;border:1px solid rgba(255,255,255,.06);gap:.5rem;">
                                <div style="flex:1;min-width:0;">
                                    <div style="font-family:monospace;font-weight:700;font-size:.78rem;color:#38bdf8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                        📍 ${l.endereco}
                                    </div>
                                    <div style="font-size:.7rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                        ${l.sku} • ${l.quantidade} un
                                    </div>
                                </div>
                                <button onclick="window.ColetorInventario.estornarRegistro(${idx})"
                                    style="background:rgba(239,68,68,.15);border:1px solid rgba(239,68,68,.35);color:#f87171;padding:.3rem .55rem;border-radius:6px;font-size:.7rem;font-weight:700;cursor:pointer;white-space:nowrap;">
                                    Estornar
                                </button>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        } catch (_) {
            return '';
        }
    }

    async function estornarRegistro(idx) {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const logs = JSON.parse(localStorage.getItem('wms_inventario_logs' + suf) || '[]');
        const item = logs[idx];
        if (!item) return;
        if (!confirm(`Estornar inventário do endereço "${item.endereco}" (${item.sku} - ${item.quantidade} un)?`)) return;

        if (window.WmsStore && window.WmsStore.estornarItemInventariado) {
            await window.WmsStore.estornarItemInventariado(item.endereco, item.sku, item.quantidade, item.data);
        } else {
            logs.splice(idx, 1);
            localStorage.setItem('wms_inventario_logs' + suf, JSON.stringify(logs));
        }

        if (window.Feedback) window.Feedback.beep('success');
        showToast(`✔ Inventário em "${item.endereco}" estornado!`, 'success');
        render();
    }

    /** Intercepta bipagens globais quando na tela de inventário */
    function handleScan(code) {
        if (!_currentEndereco) {
            const inp = document.getElementById('inv-endereco-inp');
            if (inp) {
                inp.value = code.trim().toUpperCase();
                selecionarEnderecoManual();
            }
        } else {
            processarProdutoBipado(code);
        }
    }

    async function sincronizarNuvem() {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        const rawLogs = JSON.parse(localStorage.getItem('wms_inventario_logs' + suf) || '[]');
        if (!rawLogs.length) { showToast('Nenhum lançamento local para enviar.', 'info'); return; }
        const seen = new Set();
        const logs = rawLogs.filter(l => {
            const k = `${String(l.endereco || '').toUpperCase()}|${String(l.sku || '')}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
        });
        let ok = 0;
        let erro = '';
        for (const l of logs) {
            if (window.WmsStore && window.WmsStore.salvarItemInventariado) {
                const res = await window.WmsStore.salvarItemInventariado(l.endereco, { sku: l.sku, descricao: l.descricao }, l.quantidade, l.operador || 'Coletor');
                if (res && res.cloudSynced) ok++;
                else if (res && res.cloudError) erro = res.cloudError;
            }
        }
        if (ok > 0) {
            if (window.Feedback) window.Feedback.beep('success');
            showToast(`☁ ${ok} lançamento(s) sincronizado(s) na Nuvem!`, 'success');
        } else {
            showToast(`⚠ Falha ao sincronizar: ${erro || 'sem conexão'}`, 'warning');
        }
        render();
    }

    async function inspecionarCacheAparelho() {
        const resumo = [];
        const itensRecuperaveis = [];
        const porEndSku = new Map();
        const addItem = (end, sku, desc, qty) => {
            const e = String(end || '').trim().toUpperCase();
            const s = String(sku || '').trim();
            const q = Number(qty || 0);
            if (!e || !s || q <= 0) return;
            porEndSku.set(`${e}|${s}`, { endereco: e, sku: s, descricao: desc || s, quantidade: q });
        };

        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            if (!/^(wms_inv_lote|wms_inventario_logs|wms_mock_data|wms_kardex|wms_offline_queue)/i.test(k)) continue;
            try {
                const parsed = JSON.parse(localStorage.getItem(k) || 'null');
                if (k.startsWith('wms_inv_lote') && Array.isArray(parsed)) {
                    let qtdItens = 0;
                    parsed.forEach(reg => (reg.itens || []).forEach(it => {
                        qtdItens++;
                        addItem(reg.endereco, it.sku, it.descricao, it.quantidade);
                    }));
                    resumo.push(`• ${k}: ${parsed.length} end. (${qtdItens} itens)`);
                } else if (k.startsWith('wms_inventario_logs') && Array.isArray(parsed)) {
                    parsed.forEach(l => addItem(l.endereco, l.sku, l.descricao, l.quantidade));
                    resumo.push(`• ${k}: ${parsed.length} lançamento(s)`);
                } else if (k.startsWith('wms_mock_data')) {
                    const arr = Array.isArray(parsed) ? parsed : (parsed?.addresses || []);
                    const ocup = arr.filter(a => a.status === 'OCUPADO');
                    let skuCount = 0;
                    ocup.forEach(a => {
                        if (Array.isArray(a.itens) && a.itens.length) {
                            a.itens.forEach(it => { skuCount++; addItem(a.id || a.address, it.sku, it.produto || it.descricao, it.qty); });
                        } else if (a.sku) {
                            skuCount++;
                            addItem(a.id || a.address, a.sku, a.product || a.produto || a.descricao, a.qty);
                        }
                    });
                    resumo.push(`• ${k}: ${ocup.length} end. ocupados (${skuCount} SKUs)`);
                } else if (k.startsWith('wms_kardex') && Array.isArray(parsed)) {
                    const invs = parsed.filter(x => String(x.doc || '').includes('INVENTARIO'));
                    resumo.push(`• ${k}: ${parsed.length} mov. (${invs.length} inventário)`);
                } else if (k.startsWith('wms_offline_queue') && Array.isArray(parsed)) {
                    resumo.push(`• ${k}: ${parsed.length} na fila offline`);
                }
            } catch (_) { }
        }

        porEndSku.forEach(v => itensRecuperaveis.push(v));
        const msg = `📱 DIAGNÓSTICO DO CACHE DO APARELHO\n\n`
            + (resumo.length ? resumo.join('\n') : 'Nenhuma chave de inventário encontrada no cache local.')
            + `\n\nTotal único encontrado no aparelho: ${itensRecuperaveis.length} item(ns) (Endereço + SKU).\n\nDeseja enviar TODOS esses ${itensRecuperaveis.length} item(ns) do cache deste aparelho para a nuvem do WMS agora?`;

        if (itensRecuperaveis.length === 0) {
            alert(msg.replace(/\n\nDeseja enviar.*$/, ''));
            return;
        }
        if (!confirm(msg)) return;

        // Agrupa por endereço para salvarLoteInventariado
        const porEnd = new Map();
        itensRecuperaveis.forEach(it => {
            if (!porEnd.has(it.endereco)) porEnd.set(it.endereco, []);
            porEnd.get(it.endereco).push({ sku: it.sku, descricao: it.descricao, quantidade: it.quantidade });
        });
        const lote = [...porEnd.entries()].map(([endereco, itens]) => ({ endereco, itens }));

        const user = JSON.parse(localStorage.getItem('logged_user') || '{"nome":"Coletor"}');
        const opNome = user.nome || user.login || 'Coletor';
        if (window.WmsStore && typeof window.WmsStore.salvarLoteInventariado === 'function') {
            const res = await window.WmsStore.salvarLoteInventariado(lote, opNome);
            if (res && res.cloudSynced) {
                if (window.Feedback) window.Feedback.beep('success');
                showToast(`☁ ${res.enviados} item(ns) do cache enviados para o WMS!`, 'success');
            } else {
                showToast(`⚠ Falha ao enviar para a nuvem: ${res?.cloudError || 'sem conexão'}`, 'warning');
            }
        } else {
            showToast('WmsStore indisponível no aparelho. Toque em Atualizar primeiro.', 'error');
        }
        render();
    }

    return {
        render,
        selecionarEnderecoManual,
        trocarEndereco,
        processarProdutoBipado,
        ajustarQtdConfirm,
        definirQtdConfirm,
        confirmarInclusaoItem,
        removerItem,
        concluirVao,
        removerDoLote,
        finalizarInventarioCompleto,
        selecionarTarefa,
        sairTarefa,
        recarregarTarefas,
        estornarRegistro,
        sincronizarNuvem,
        inspecionarCacheAparelho,
        handleScan
    };

})();
