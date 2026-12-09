// WMS Controle & Auditoria
// aud-inventario: Cyclic inventory
// est-transferencia: Address transfer
// est-bloqueio: Block/quarantine
// aud-contagem, aud-divergencias, aud-rastreio, aud-log: enriched placeholders

window.loadControleView = function (viewId) {
    const container = document.getElementById('view-dynamic');
    if (!container) return;

    switch (viewId) {
        case 'aud-inventario': renderInventarioCiclico(container); break;
        case 'est-inventario': renderInventarioCiclico(container); break;
        case 'est-transferencia': renderTransferencia(container); break;
        case 'est-bloqueio': renderBloqueio(container); break;
        case 'est-ajuste': renderAjusteEstoque(container); break;
        case 'aud-contagem': renderContagemRotativa(container); break;
        case 'aud-divergencias': renderDivergencias(container); break;
        case 'aud-rastreio': renderRastreabilidade(container); break;
        case 'aud-log': renderLogOperacoes(container); break;
    }
};

// ========================
// MOCK DATA
// ========================
function getInventariosMock() {
    const key = 'wms_inventarios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
    let inv = JSON.parse(localStorage.getItem(key) || 'null');
    if (!Array.isArray(inv)) return [];
    const cleaned = inv.filter(i => !((i.id === 'INV-001' || i.id === 'INV-002') && Array.isArray(i.enderecos) && i.enderecos.some(e => e.sku === 'SKU-0001' || e.sku === 'SKU-0006')));
    if (cleaned.length !== inv.length) localStorage.setItem(key, JSON.stringify(cleaned));
    return cleaned;
}

// ========================
// 1. INVENTÁRIO CÍCLICO
// ========================
function renderInventarioCiclico(container) {
    const inventarios = getInventariosMock();
    const emAndamento = inventarios.filter(i => i.status === 'EM ANDAMENTO');
    const finalizados = inventarios.filter(i => i.status === 'FINALIZADO');

    container.innerHTML = `
        <!-- Summary -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:1rem; margin-bottom:1.5rem;">
            <div class="card" style="padding:1.25rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Em Andamento</div>
                <div style="font-size:1.5rem; font-weight:700; color:#f59e0b;">${emAndamento.length}</div>
            </div>
            <div class="card" style="padding:1.25rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Finalizados</div>
                <div style="font-size:1.5rem; font-weight:700; color:#10b981;">${finalizados.length}</div>
            </div>
            <div class="card" style="padding:1.25rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">End. Contados (Hoje)</div>
                <div style="font-size:1.5rem; font-weight:700;">
                    ${emAndamento.reduce((s, i) => s + i.enderecos.filter(e => e.status !== 'PENDENTE').length, 0)}
                </div>
            </div>
            <div class="card" style="padding:1.25rem; text-align:center;">
                <div style="font-size:0.75rem; color:var(--text-secondary);">Divergências</div>
                <div style="font-size:1.5rem; font-weight:700; color:#ef4444;">
                    ${inventarios.reduce((s, i) => s + i.enderecos.filter(e => e.status === 'DIVERGENTE').length, 0)}
                </div>
            </div>
        </div>

        <!-- Tarefas de Inventário (Coletor / Balanço Geral) -->
        <div class="card" style="margin-bottom:1.5rem; border:1px solid rgba(14,165,233,0.28);">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle; color:#38bdf8;">assignment</span>
                    Tarefas de Inventário / Balanço Geral (WMS ➔ Coletor)
                </h3>
                <button onclick="abrirModalNovaTarefaInv()" class="btn btn-primary" style="padding:0.4rem 1rem; font-size:0.8rem;">
                    <span class="material-icons-round" style="font-size:1rem;">add_task</span> Nova Tarefa / Balanço
                </button>
            </div>
            <div id="wms-tarefas-inv-body" style="padding:1rem 1.5rem; font-size:0.82rem; color:var(--text-secondary);">
                Carregando tarefas na nuvem...
            </div>
        </div>

        <!-- Active inventories -->
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">inventory</span>
                    Inventários em Andamento
                </h3>
                <button onclick="criarInventario()" class="btn btn-primary" style="padding:0.4rem 1rem; font-size:0.8rem;">
                    <span class="material-icons-round" style="font-size:1rem;">add</span> Novo Inventário
                </button>
            </div>

            ${emAndamento.length > 0 ? emAndamento.map(inv => {
        const total = inv.enderecos.length;
        const contados = inv.enderecos.filter(e => e.status !== 'PENDENTE').length;
        const pct = total > 0 ? Math.round((contados / total) * 100) : 0;
        const divergentes = inv.enderecos.filter(e => e.status === 'DIVERGENTE').length;

        return `
                <div style="padding:1.25rem 1.5rem; border-bottom:1px solid var(--border-color);">
                    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:0.75rem;">
                        <div style="display:flex; align-items:center; gap:0.75rem;">
                            <span style="font-weight:700; font-family:monospace;">${inv.id}</span>
                            <span style="font-size:0.8rem; color:var(--text-secondary);">Tipo: ${inv.tipo}</span>
                            <span style="padding:2px 8px; border-radius:12px; font-size:0.65rem; font-weight:600;
                                background:rgba(245,158,11,0.12); color:#f59e0b;">EM ANDAMENTO</span>
                        </div>
                        <span style="font-size:0.8rem; color:var(--text-secondary);">${new Date(inv.data + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                    </div>

                    <!-- Progress -->
                    <div style="display:flex; align-items:center; gap:1rem; margin-bottom:1rem;">
                        <div style="flex:1; background:rgba(255,255,255,0.05); border-radius:4px; height:8px; overflow:hidden;">
                            <div style="width:${pct}%; height:100%; background:${divergentes > 0 ? '#f59e0b' : '#10b981'}; border-radius:4px; transition:width 0.3s;"></div>
                        </div>
                        <span style="font-size:0.8rem; font-weight:600;">${pct}%</span>
                    </div>

                    <!-- Address table -->
                    <table class="data-table" style="margin:-1px;">
                        <thead>
                            <tr>
                                <th>Endereço</th>
                                <th>SKU</th>
                                <th>Descrição</th>
                                <th style="text-align:right;">Saldo Sistema</th>
                                <th style="text-align:right;">Contagem</th>
                                <th>Diff</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${inv.enderecos.map((e, idx) => {
            const diff = e.contagem !== null ? e.contagem - e.saldoSistema : null;
            const diffStr = diff !== null ? (diff === 0 ? '0' : diff > 0 ? `+${diff}` : `${diff}`) : '-';
            const diffColor = diff === null ? '#94a3b8' : diff === 0 ? '#10b981' : '#ef4444';
            const sc = e.status === 'OK' ? '#10b981' : e.status === 'DIVERGENTE' ? '#f59e0b' : '#94a3b8';

            return `<tr>
                                    <td style="font-weight:600; font-family:monospace;">${e.endereco}</td>
                                    <td style="font-family:monospace;">${e.sku}</td>
                                    <td>${e.desc}</td>
                                    <td style="text-align:right; font-weight:600;">${e.saldoSistema}</td>
                                    <td style="text-align:right;">
                                        ${e.contagem !== null ? `<span style="font-weight:600;">${e.contagem}</span>` :
                    `<input type="number" min="0" id="inv-${inv.id}-${idx}" placeholder="Qtd"
                                            style="width:80px; padding:0.3rem 0.5rem; border:1px solid var(--border-color);
                                            border-radius:4px; background:var(--bg-body); color:var(--text-primary);
                                            text-align:right; font-size:0.85rem;">`}
                                    </td>
                                    <td style="font-weight:600; color:${diffColor};">${diffStr}</td>
                                    <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                                        background:${sc}18; color:${sc};">${e.status}</span></td>
                                </tr>`;
        }).join('')}
                        </tbody>
                    </table>

                    <div style="display:flex; gap:0.75rem; margin-top:1rem;">
                        <button onclick="salvarContagem('${inv.id}')" class="btn btn-primary" style="padding:0.4rem 1rem; font-size:0.8rem;">
                            <span class="material-icons-round" style="font-size:0.9rem;">save</span> Salvar Contagem
                        </button>
                        ${contados === total ? `
                        <button onclick="finalizarInventario('${inv.id}')" class="btn btn-secondary" style="padding:0.4rem 1rem; font-size:0.8rem;">
                            <span class="material-icons-round" style="font-size:0.9rem;">check_circle</span> Finalizar
                        </button>` : ''}
                    </div>
                </div>`;
    }).join('') : `
            <div style="padding:3rem; text-align:center; color:var(--text-secondary);">
                <span class="material-icons-round" style="font-size:2rem; opacity:0.3; display:block; margin-bottom:0.5rem;">inventory_2</span>
                Nenhum inventário em andamento. Clique em "Novo Inventário" para iniciar.
            </div>`}
        </div>

        <!-- Completed -->
        ${finalizados.length > 0 ? `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">Inventários Finalizados</h3>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>ID</th><th>Tipo</th><th>Data</th><th>Endereços</th><th>Divergências</th><th>Status</th></tr></thead>
                    <tbody>
                        ${finalizados.map(inv => `<tr style="opacity:0.7;">
                            <td style="font-family:monospace; font-weight:600;">${inv.id}</td>
                            <td>${inv.tipo}</td>
                            <td>${new Date(inv.data + 'T12:00:00').toLocaleDateString('pt-BR')}</td>
                            <td style="text-align:center;">${inv.enderecos.length}</td>
                            <td style="text-align:center; color:${inv.enderecos.some(e => e.status === 'DIVERGENTE') ? '#f59e0b' : '#10b981'};">
                                ${inv.enderecos.filter(e => e.status === 'DIVERGENTE').length}
                            </td>
                            <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                                background:rgba(16,185,129,0.12); color:#10b981;">FINALIZADO</span></td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>
        </div>` : ''}
    `;
    setTimeout(() => { if (typeof window._carregarTarefasInventarioWms === 'function') window._carregarTarefasInventarioWms(); }, 60);
}

window.criarInventario = async function () {
    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const rawMock = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
    const addresses = Array.isArray(rawMock) ? rawMock : (rawMock.addresses || []);

    const modo = (prompt(
        'Escolha o tipo de Inventário:\n' +
        '1 - Implantação: vincular SKU do ERP (SEM ENDEREÇO) a um endereço\n' +
        '2 - Contagem por Rua (endereços ocupados da Rua)',
        '1'
    ) || '').trim();
    if (!modo) return;

    let itensInv = [];
    let tipo = 'IMPLANTAÇÃO';

    if (modo === '1') {
        const codigo = (prompt('Informe o SKU, Ref. Fabricante ou EAN do produto:') || '').trim();
        if (!codigo) return;
        let prod = null;
        if (window.WmsErpCatalog && typeof window.WmsErpCatalog.findByCode === 'function') {
            prod = await window.WmsErpCatalog.findByCode(codigo).catch(() => null);
        }
        const sku = prod ? prod.sku : codigo;
        const desc = prod ? prod.descricao : `SKU ${sku}`;
        const enderecadoAtual = addresses.filter(a => a.status === 'OCUPADO' && String(a.sku || '') === sku)
            .reduce((s, a) => s + Number(a.qty || 0), 0);
        const saldoErp = prod ? Number(prod.saldoErp || 0) : 0;
        const semEnd = Math.max(0, saldoErp - enderecadoAtual);

        const endereco = (prompt(
            `Produto: ${sku} — ${desc}\n` +
            `Saldo ERP: ${saldoErp} | Já Endereçado (Picking + Pulmões): ${enderecadoAtual} | SEM ENDEREÇO: ${semEnd}\n\n` +
            `Informe o Endereço físico onde este lote está (ex: 01-01-0101):`
        ) || '').trim().toUpperCase();
        if (!endereco) return;

        const existingAddr = addresses.find(a => (a.id || a.address || a.codigo || '').toUpperCase() === endereco && String(a.sku || '') === sku);
        const saldoAtualEnd = existingAddr ? Number(existingAddr.qty || 0) : 0;
        itensInv.push({
            endereco,
            sku,
            desc,
            saldoSistema: saldoAtualEnd,
            contagem: null,
            status: 'PENDENTE'
        });
    } else {
        tipo = 'CÍCLICO';
        const rua = (prompt('Informe a Rua para contagem (ou deixe em branco para os primeiros ocupados):') || '').trim().toUpperCase();
        const candidatos = addresses.filter(a =>
            a.status === 'OCUPADO' && a.sku &&
            (!rua || String(a.rua || a.id || a.address || '').toUpperCase().startsWith(rua))
        ).slice(0, 25);
        if (!candidatos.length) {
            alert('Nenhum endereço ocupado encontrado para os critérios informados.');
            return;
        }
        itensInv = candidatos.map(a => ({
            endereco: a.id || a.address || a.codigo,
            sku: a.sku,
            desc: a.product || a.descricao || a.sku,
            saldoSistema: Number(a.qty || 0),
            contagem: null,
            status: 'PENDENTE'
        }));
    }

    const inventarios = getInventariosMock();
    inventarios.unshift({
        id: `INV-${String(inventarios.length + 1).padStart(3, '0')}`,
        tipo,
        data: new Date().toISOString().split('T')[0],
        status: 'EM ANDAMENTO',
        enderecos: itensInv
    });

    localStorage.setItem('wms_inventarios' + suf, JSON.stringify(inventarios));
    renderInventarioCiclico(document.getElementById('view-dynamic'));
};

// ========================
// TAREFAS DE INVENTÁRIO / BALANÇO GERAL (WMS -> COLETOR)
// ========================
window._carregarTarefasInventarioWms = async function () {
    const el = document.getElementById('wms-tarefas-inv-body');
    if (!el) return;
    const tarefas = (window.WmsStore && window.WmsStore.listarTarefasInventario)
        ? await window.WmsStore.listarTarefasInventario()
        : [];
    if (!tarefas.length) {
        el.innerHTML = 'Nenhuma tarefa de inventário criada ainda. Clique em <strong>Nova Tarefa / Balanço</strong> para gerar por grupo de endereços, rua, prédio, tipo ou balanço geral.';
        return;
    }
    el.innerHTML = `
        <div style="overflow-x:auto;">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Título</th>
                        <th>Escopo / Parâmetros</th>
                        <th>Operador</th>
                        <th style="text-align:center;">Progresso</th>
                        <th>Cega</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${tarefas.map(t => {
                        const tot = (t.enderecos || []).length;
                        const cnt = Number(t.contados || 0);
                        const stColor = t.status === 'FINALIZADA' ? '#10b981' : t.status === 'EM_ANDAMENTO' ? '#f59e0b' : '#38bdf8';
                        return `
                            <tr>
                                <td style="font-family:monospace;font-weight:700;">${t.id}</td>
                                <td><strong>${t.titulo || '-'}</strong></td>
                                <td style="font-size:0.78rem;color:var(--text-secondary);">${t.escopoLabel || t.tipo || '-'}</td>
                                <td>${t.operador || 'Todos'}</td>
                                <td style="text-align:center;font-weight:700;">${cnt} / ${tot}</td>
                                <td>${t.contagemCega ? 'Sim' : 'Não'}</td>
                                <td><span style="padding:2px 8px;border-radius:10px;font-size:0.7rem;font-weight:700;background:${stColor}22;color:${stColor};">${t.status}</span></td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
};

window.abrirModalNovaTarefaInv = function () {
    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const rawMock = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
    const addresses = Array.isArray(rawMock) ? rawMock : (rawMock.addresses || []);
    if (!addresses.length) {
        alert('Cadastre os endereços no sistema (Cadastros → Endereçamento) antes de criar uma tarefa de inventário.');
        return;
    }

    const old = document.getElementById('modal-nova-tarefa-inv');
    if (old) old.remove();

    const ruas = [...new Set(addresses.map(a => String(a.rua || a.street || (a.id || '').split(/[-.]+/)[0] || '').trim()).filter(Boolean))].sort();
    const modal = document.createElement('div');
    modal.id = 'modal-nova-tarefa-inv';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:2000;display:flex;align-items:center;justify-content:center;padding:1rem;';
    modal.innerHTML = `
        <div class="card" style="width:100%;max-width:540px;margin:0;">
            <div class="card-header">
                <h3 style="margin:0;font-size:1rem;">Nova Tarefa de Inventário / Balanço</h3>
                <button onclick="document.getElementById('modal-nova-tarefa-inv').remove()" style="background:none;border:none;color:var(--text-secondary);cursor:pointer;font-size:1.2rem;">✕</button>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:0.85rem;">
                <div>
                    <label class="form-label">Título da Tarefa *</label>
                    <input id="tinv-titulo" class="form-input" placeholder="Ex: Balanço Geral Dezembro / Rua 2" value="Balanço Geral">
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
                    <div>
                        <label class="form-label">Escopo / Agrupamento</label>
                        <select id="tinv-escopo" class="form-input" onchange="window._atualizarPreviewTarefaInv()">
                            <option value="GERAL">Balanço Geral (Todos os Endereços)</option>
                            <option value="POR_RUA">Por Rua</option>
                            <option value="POR_TIPO">Por Tipo (Picking / Pulmão)</option>
                            <option value="POR_STATUS">Por Status (Ocupados / Livres)</option>
                        </select>
                    </div>
                    <div>
                        <label class="form-label">Filtro do Escopo</label>
                        <select id="tinv-valor" class="form-input" onchange="window._atualizarPreviewTarefaInv()">
                            <option value="">Todos</option>
                            ${ruas.map(r => `<option value="${r}">Rua ${r}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;align-items:center;">
                    <div>
                        <label class="form-label">Operador (opcional)</label>
                        <input id="tinv-operador" class="form-input" placeholder="Todos os operadores">
                    </div>
                    <label style="display:flex;align-items:center;gap:0.5rem;margin-top:1.2rem;cursor:pointer;font-size:0.85rem;">
                        <input id="tinv-cega" type="checkbox" checked> Contagem Cega (oculta saldo esperado)
                    </label>
                </div>
                <div id="tinv-preview" style="padding:0.65rem 0.9rem;border-radius:8px;background:rgba(14,165,233,0.1);border:1px solid rgba(14,165,233,0.3);font-size:0.82rem;color:#38bdf8;"></div>
                <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.4rem;">
                    <button class="btn btn-secondary" onclick="document.getElementById('modal-nova-tarefa-inv').remove()">Cancelar</button>
                    <button class="btn btn-primary" onclick="window._salvarNovaTarefaInv()">Criar e Enviar p/ Coletor</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    window._filtrarEnderecosTarefa = () => {
        const escopo = document.getElementById('tinv-escopo').value;
        const val = document.getElementById('tinv-valor').value;
        return addresses.filter(a => {
            const id = String(a.id || a.address || a.codigo || '');
            const rua = String(a.rua || a.street || id.split(/[-.]+/)[0] || '').trim();
            if (escopo === 'POR_RUA' && val) return rua === val;
            if (escopo === 'POR_TIPO' && val) return String(a.tipo || '').toUpperCase() === val.toUpperCase();
            if (escopo === 'POR_STATUS' && val) return String(a.status || 'LIVRE').toUpperCase() === val.toUpperCase();
            return true;
        });
    };

    window._atualizarPreviewTarefaInv = () => {
        const escSel = document.getElementById('tinv-escopo');
        const valSel = document.getElementById('tinv-valor');
        if (escSel && valSel && document.activeElement === escSel) {
            if (escSel.value === 'POR_RUA') {
                valSel.innerHTML = `<option value="">Todas</option>` + ruas.map(r => `<option value="${r}">Rua ${r}</option>`).join('');
            } else if (escSel.value === 'POR_TIPO') {
                valSel.innerHTML = `<option value="Picking">Picking</option><option value="Pulmão">Pulmão</option>`;
            } else if (escSel.value === 'POR_STATUS') {
                valSel.innerHTML = `<option value="OCUPADO">Ocupados</option><option value="LIVRE">Livres</option>`;
            } else {
                valSel.innerHTML = `<option value="">Todos os endereços</option>`;
            }
        }
        const matched = window._filtrarEnderecosTarefa();
        const pv = document.getElementById('tinv-preview');
        if (pv) pv.innerHTML = `<strong>${matched.length}</strong> endereço(s) selecionado(s) para esta tarefa.`;
    };

    window._salvarNovaTarefaInv = async () => {
        const titulo = (document.getElementById('tinv-titulo')?.value || '').trim();
        if (!titulo) return alert('Informe um título para a tarefa.');
        const matched = window._filtrarEnderecosTarefa();
        if (!matched.length) return alert('Nenhum endereço encontrado com esses filtros.');
        const escopo = document.getElementById('tinv-escopo').value;
        const val = document.getElementById('tinv-valor').value;
        const escopoLabel = escopo === 'GERAL' ? 'Balanço Geral' : `${escopo.replace('POR_', '')}: ${val || 'Todos'}`;
        const tarefa = {
            titulo,
            tipo: escopo,
            escopoLabel,
            operador: (document.getElementById('tinv-operador')?.value || '').trim(),
            contagemCega: !!document.getElementById('tinv-cega')?.checked,
            enderecos: matched.map(a => ({
                endereco: a.id || a.address || a.codigo,
                skuAtual: a.sku || '',
                qtdSistema: Number(a.qty || 0),
                status: 'PENDENTE'
            })),
            contados: 0,
            status: 'ABERTA'
        };
        if (window.WmsStore && window.WmsStore.criarTarefaInventario) {
            await window.WmsStore.criarTarefaInventario(tarefa);
        }
        document.getElementById('modal-nova-tarefa-inv')?.remove();
        window._carregarTarefasInventarioWms();
    };

    window._atualizarPreviewTarefaInv();
};

setTimeout(() => { if (document.getElementById('wms-tarefas-inv-body')) window._carregarTarefasInventarioWms(); }, 120);

window.salvarContagem = function (invId) {
    const inventarios = getInventariosMock();
    const inv = inventarios.find(i => i.id === invId);
    if (!inv) return;

    let updated = false;
    inv.enderecos.forEach((e, idx) => {
        if (e.status === 'PENDENTE') {
            const input = document.getElementById(`inv-${invId}-${idx}`);
            if (input && input.value !== '') {
                e.contagem = parseInt(input.value, 10);
                e.status = e.contagem === e.saldoSistema ? 'OK' : 'DIVERGENTE';
                updated = true;
            }
        }
    });

    if (updated) {
        const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
        localStorage.setItem('wms_inventarios' + suf, JSON.stringify(inventarios));
        renderInventarioCiclico(document.getElementById('view-dynamic'));
    }
};

window.finalizarInventario = async function (invId) {
    const inventarios = getInventariosMock();
    const inv = inventarios.find(i => i.id === invId);
    if (!inv) return;
    inv.status = 'FINALIZADO';

    const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const rawStock = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
    const isArr = Array.isArray(rawStock);
    const addrsList = isArr ? rawStock : (rawStock.addresses || []);
    const skusAfetados = new Set();

    for (const e of inv.enderecos) {
        if (e.contagem === null || e.contagem === undefined) continue;
        let addr = addrsList.find(a => (a.address || a.id || a.codigo || '').toUpperCase() === String(e.endereco).toUpperCase());
        if (!addr && e.contagem > 0) {
            addr = { id: e.endereco, address: e.endereco, status: 'LIVRE' };
            addrsList.push(addr);
        }
        if (addr) {
            if (e.contagem > 0) {
                addr.status = 'OCUPADO';
                addr.sku = e.sku;
                addr.product = e.desc;
                addr.descricao = e.desc;
                addr.qty = Number(e.contagem);
                addr.unit = addr.unit || 'UN';
            } else {
                addr.status = 'LIVRE';
                delete addr.sku;
                delete addr.product;
                delete addr.descricao;
                addr.qty = 0;
            }
            if (window.WmsStore && window.WmsStore.salvarEndereco) {
                await window.WmsStore.salvarEndereco(addr).catch(() => { });
            }
            skusAfetados.add(e.sku);
        }
    }

    localStorage.setItem('wms_mock_data' + suf, JSON.stringify(isArr ? addrsList : { addresses: addrsList }));
    for (const sku of skusAfetados) {
        if (window.WmsErpCatalog && typeof window.WmsErpCatalog.reconciliarSkuSemEndereco === 'function') {
            await window.WmsErpCatalog.reconciliarSkuSemEndereco(sku).catch(() => { });
        }
    }

    window.dispatchEvent(new CustomEvent('wms-estoque-atualizado'));
    localStorage.setItem('wms_inventarios' + suf, JSON.stringify(inventarios));
    renderInventarioCiclico(document.getElementById('view-dynamic'));

    if (window.onWmsInventarioRealizado) {
        window.onWmsInventarioRealizado(inv);
    }
};

// ========================
// 2. TRANSFERÊNCIA DE ENDEREÇO
// ========================
function renderTransferencia(container) {
    const trfKey = 'wms_transferencias' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
    let transferencias = JSON.parse(localStorage.getItem(trfKey) || '[]');
    // Remove dados simulados antigos (TRF-001/002 de seed) caso ainda estejam no navegador
    const cleaned = transferencias.filter(t => !(
        (t.id === 'TRF-001' && t.sku === 'SKU-0001' && t.desc === 'Parafuso Phillips M6x30') ||
        (t.id === 'TRF-002' && t.sku === 'SKU-0008' && t.desc === "Lixa d'água 220")
    ));
    if (cleaned.length !== transferencias.length) {
        transferencias = cleaned;
        localStorage.setItem(trfKey, JSON.stringify(transferencias));
    }

    const prefill = window._trfPrefill || null;
    window._trfPrefill = null;

    const addrs = window.StockManager ? window.StockManager.getData().addresses : [];
    const ocupados = addrs.filter(a => a.status === 'OCUPADO' && a.sku).slice(0, 200);
    const destinos = addrs.filter(a => a.status !== 'BLOQUEADO' && !a.blocked).slice(0, 300);

    container.innerHTML = `
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">swap_horiz</span>
                    Nova Transferência de Endereço
                </h3>
            </div>
            <div style="padding:1.5rem;">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1rem;">
                    <div class="form-group">
                        <label class="form-label">SKU</label>
                        <input id="trf-sku" class="form-input" placeholder="Código do produto" value="${prefill ? prefill.sku : ''}">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Quantidade</label>
                        <input id="trf-qtd" type="number" class="form-input" min="1" value="${prefill ? prefill.qtd : 1}">
                    </div>
                </div>
                <div style="display:grid; grid-template-columns:1fr auto 1fr; gap:1rem; align-items:end; margin-bottom:1rem;">
                    <div class="form-group">
                        <label class="form-label">Endereço Origem</label>
                        <input id="trf-origem" class="form-input" placeholder="Ex: 01-01-0101 ou SEM ENDEREÇO" style="font-family:monospace;" list="trf-origem-opcoes" value="${prefill ? prefill.origem : ''}">
                        <datalist id="trf-origem-opcoes">
                            <option value="SEM ENDEREÇO"></option>
                            ${ocupados.map(a => `<option value="${a.id || a.address}">${a.sku} (${a.qty || 0})</option>`).join('')}
                        </datalist>
                    </div>
                    <span class="material-icons-round" style="font-size:1.5rem; color:var(--primary-color); padding-bottom:0.6rem;">arrow_forward</span>
                    <div class="form-group">
                        <label class="form-label">Endereço Destino</label>
                        <input id="trf-destino" class="form-input" placeholder="Ex: 02-01-0201" style="font-family:monospace;" list="trf-destino-opcoes">
                        <datalist id="trf-destino-opcoes">
                            ${destinos.map(a => `<option value="${a.id || a.address}">${a.status}${a.sku ? ' · ' + a.sku : ''}</option>`).join('')}
                        </datalist>
                    </div>
                </div>
                <div class="form-group" style="margin-bottom:1rem;">
                    <label class="form-label">Motivo</label>
                    <select id="trf-motivo" class="form-input">
                        <option value="Reorganização">Reorganização</option>
                        <option value="Otimização ABC">Otimização Curva ABC</option>
                        <option value="Avaria no endereço">Avaria no Endereço</option>
                        <option value="Solicitação operacional">Solicitação Operacional</option>
                    </select>
                </div>
                <button onclick="salvarTransferencia()" class="btn btn-primary">
                    <span class="material-icons-round" style="font-size:1rem;">swap_horiz</span> Registrar Transferência
                </button>
                <div style="margin-top:.75rem; font-size:.75rem; color:var(--text-secondary);">
                    Para distribuir a carga inicial do ERP pelos endereços, use a origem <strong>SEM ENDEREÇO</strong>.
                </div>
            </div>
        </div>

        <!-- History -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">Histórico de Transferências</h3>
                <span style="font-size:0.75rem; color:var(--text-secondary);">${transferencias.length} registros</span>
            </div>
            ${transferencias.length > 0 ? `
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr><th>ID</th><th>SKU</th><th>Descrição</th><th style="text-align:right;">Qtd</th><th>Origem</th><th></th><th>Destino</th><th>Motivo</th><th>Data</th></tr>
                    </thead>
                    <tbody>
                        ${transferencias.slice().reverse().map(t => `<tr>
                            <td style="font-family:monospace; font-weight:600;">${t.id}</td>
                            <td style="font-family:monospace;">${t.sku}</td>
                            <td>${t.desc}</td>
                            <td style="text-align:right; font-weight:600;">${t.qtd}</td>
                            <td style="font-family:monospace;">${t.origem}</td>
                            <td style="color:var(--primary-color);">→</td>
                            <td style="font-family:monospace;">${t.destino}</td>
                            <td style="font-size:0.8rem;">${t.motivo}</td>
                            <td style="font-size:0.8rem;">${new Date(t.data).toLocaleDateString('pt-BR')}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>` : `
            <div style="padding:2rem; text-align:center; color:var(--text-secondary);">Nenhuma transferência registrada.</div>`}
        </div>
    `;
}

// Os endereços têm o Firestore (tenants/{t}/enderecos) como fonte oficial: o wms-core regrava o
// wms_mock_data local a partir dele. Toda movimentação precisa ser persistida lá, senão some.
function _trfAcharEndereco(addrs, id) {
    const alvo = String(id || '').trim().toUpperCase();
    return addrs.find(a => String(a.id || a.address || '').trim().toUpperCase() === alvo) || null;
}

function _trfPersistirEndereco(a) {
    if (!a || !window.WmsStore || typeof window.WmsStore.atualizarEndereco !== 'function') return Promise.resolve();
    const id = a.id || a.address;
    const ocupado = a.status === 'OCUPADO' && a.sku && Number(a.qty) > 0;
    const update = ocupado
        ? {
            status: 'OCUPADO', sku: a.sku, product: a.product || '', produto: a.product || '', descricao: a.product || '',
            qty: Number(a.qty), quantidade: Number(a.qty), unit: a.unit || 'UN', lote: a.lote || ''
        }
        : { status: 'LIVRE', sku: null, product: null, produto: null, descricao: null, qty: 0, quantidade: 0, reserved: 0, lote: null };
    return window.WmsStore.atualizarEndereco(id, update);
}

window.salvarTransferencia = async function () {
    const sku = String(document.getElementById('trf-sku').value || '').trim();
    const qtd = parseInt(document.getElementById('trf-qtd').value) || 0;
    const origemIn = String(document.getElementById('trf-origem').value || '').trim();
    const destinoIn = String(document.getElementById('trf-destino').value || '').trim();
    const motivo = document.getElementById('trf-motivo').value;

    if (!sku || qtd <= 0 || !origemIn || !destinoIn) { alert('Informe SKU, quantidade, endereço de origem e endereço de destino.'); return; }
    if (!window.StockManager) { alert('Módulo de estoque indisponível.'); return; }

    const semEndereco = /^\s*SEM[\s\-_]*ENDERE[CÇ]O\s*$/i.test(origemIn);
    const data = window.StockManager.getData();
    const dest = _trfAcharEndereco(data.addresses, destinoIn);

    // Validações do destino (comuns aos dois fluxos)
    if (!dest) { alert(`O endereço de destino ${destinoIn} não existe.`); return; }
    if (dest.status === 'BLOQUEADO' || dest.blocked) { alert(`O endereço ${destinoIn} está bloqueado.`); return; }
    if (dest.status === 'OCUPADO' && dest.sku && String(dest.sku) !== sku) { alert(`O endereço ${destinoIn} já está ocupado pelo SKU ${dest.sku}.`); return; }

    const destinoId = dest.id || dest.address;
    let origemLabel, desc, unidade, lote;

    if (semEndereco) {
        // Distribuição da carga inicial do ERP: SEM ENDEREÇO → endereço real
        if (!window.WmsErpCatalog) { alert('Catálogo do ERP indisponível.'); return; }
        const prod = await window.WmsErpCatalog.get(sku).catch(() => null);
        desc = prod?.descricao || `Produto ${sku}`;
        unidade = prod?.unidade || 'UN';
        try { await window.WmsErpCatalog.baixarSemEndereco(sku, qtd); }
        catch (e) { alert(e.message); return; }
        origemLabel = window.WmsErpCatalog.SEM_ENDERECO;
    } else {
        // Endereço → endereço
        const orig = _trfAcharEndereco(data.addresses, origemIn);
        if (!orig) { alert(`O endereço de origem ${origemIn} não existe.`); return; }
        if (orig === dest) { alert('Origem e destino são o mesmo endereço.'); return; }
        if (orig.status !== 'OCUPADO' || String(orig.sku) !== sku) { alert(`O endereço ${origemIn} não contém o SKU ${sku}.`); return; }
        const disponivel = Number(orig.qty || 0) - Number(orig.reserved || 0);
        if (qtd > disponivel) { alert(`Saldo insuficiente em ${origemIn}: disponível ${disponivel}.`); return; }

        desc = orig.product || `Produto ${sku}`;
        unidade = orig.unit || 'UN';
        lote = orig.lote;
        orig.qty = Number(orig.qty) - qtd;
        if (orig.qty <= 0) {
            orig.status = 'LIVRE';
            delete orig.sku; delete orig.product; delete orig.qty; delete orig.reserved; delete orig.lote;
        }
        origemLabel = orig.id || orig.address;
        _trfPersistirEndereco(orig);
    }

    // Grava no destino
    if (dest.status === 'OCUPADO' && String(dest.sku) === sku) {
        dest.qty = Number(dest.qty || 0) + qtd;
    } else {
        dest.status = 'OCUPADO';
        dest.sku = sku;
        dest.product = desc;
        dest.qty = qtd;
        dest.unit = unidade;
        dest.lote = lote || dest.lote || '';
    }
    window.StockManager.saveData(data);
    await _trfPersistirEndereco(dest);

    const transferencias = JSON.parse(localStorage.getItem('wms_transferencias' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const id = `TRF-${String(transferencias.length + 1).padStart(3, '0')}`;
    transferencias.push({
        id, sku, desc, qtd, origem: origemLabel, destino: destinoId, motivo,
        status: 'CONCLUÍDA', data: new Date().toISOString()
    });
    window.StockManager.logTransaction('TRANSFERENCIA', sku, qtd, id, `${origemLabel} → ${destinoId} (${motivo})`, destinoId);

    localStorage.setItem('wms_transferencias' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(transferencias));
    renderTransferencia(document.getElementById('view-dynamic'));
};

// ========================
// 3. BLOQUEIO / QUARENTENA
// ========================
function renderBloqueio(container) {
    let bloqueios = JSON.parse(localStorage.getItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || 'null');
    if (!bloqueios) {
        bloqueios = [
            { id: 'BLQ-001', tipo: 'ENDEREÇO', ref: '02-01-0201', desc: 'Broca HSS 8mm Bosch', motivo: 'Conferência pendente', status: 'BLOQUEADO', data: new Date().toISOString() },
            { id: 'BLQ-002', tipo: 'SKU', ref: 'SKU-0012', desc: 'Massa Corrida PVA 25kg', motivo: 'Produto vencido', status: 'QUARENTENA', data: new Date(Date.now() - 86400000).toISOString() },
        ];
        localStorage.setItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(bloqueios));
    }

    const ativos = bloqueios.filter(b => b.status !== 'LIBERADO');
    const liberados = bloqueios.filter(b => b.status === 'LIBERADO');

    container.innerHTML = `
        <!-- New block form -->
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">block</span>
                    Novo Bloqueio / Quarentena
                </h3>
            </div>
            <div style="padding:1.5rem;">
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:1rem; margin-bottom:1rem;">
                    <div class="form-group">
                        <label class="form-label">Tipo</label>
                        <select id="blq-tipo" class="form-input">
                            <option value="ENDEREÇO">Endereço</option>
                            <option value="SKU">SKU / Produto</option>
                            <option value="LOTE">Lote</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Referência</label>
                        <input id="blq-ref" class="form-input" placeholder="Endereço, SKU ou Lote" style="font-family:monospace;">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Ação</label>
                        <select id="blq-status" class="form-input">
                            <option value="BLOQUEADO">Bloqueio</option>
                            <option value="QUARENTENA">Quarentena</option>
                        </select>
                    </div>
                </div>
                <div class="form-group" style="margin-bottom:1rem;">
                    <label class="form-label">Motivo</label>
                    <input id="blq-motivo" class="form-input" placeholder="Motivo do bloqueio">
                </div>
                <button onclick="salvarBloqueio()" class="btn btn-primary">
                    <span class="material-icons-round" style="font-size:1rem;">lock</span> Registrar Bloqueio
                </button>
            </div>
        </div>

        <!-- Active blocks -->
        <div class="card" style="margin-bottom:1.5rem;">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">Bloqueios Ativos</h3>
                <span style="font-size:0.75rem; color:var(--text-secondary);">${ativos.length} ativos</span>
            </div>
            ${ativos.length > 0 ? `
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr><th>ID</th><th>Tipo</th><th>Referência</th><th>Descrição</th><th>Motivo</th><th>Status</th><th>Data</th><th>Ação</th></tr>
                    </thead>
                    <tbody>
                        ${ativos.map(b => {
        const sc = b.status === 'BLOQUEADO' ? '#ef4444' : '#f59e0b';
        return `<tr>
                                <td style="font-family:monospace; font-weight:600;">${b.id}</td>
                                <td>${b.tipo}</td>
                                <td style="font-family:monospace; font-weight:600;">${b.ref}</td>
                                <td>${b.desc}</td>
                                <td style="font-size:0.8rem;">${b.motivo}</td>
                                <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                                    background:${sc}18; color:${sc};">${b.status}</span></td>
                                <td style="font-size:0.8rem;">${new Date(b.data).toLocaleDateString('pt-BR')}</td>
                                <td>
                                    <button onclick="liberarBloqueio('${b.id}')" class="btn btn-secondary" style="padding:0.3rem 0.8rem; font-size:0.75rem;">
                                        <span class="material-icons-round" style="font-size:0.9rem;">lock_open</span> Liberar
                                    </button>
                                </td>
                            </tr>`;
    }).join('')}
                    </tbody>
                </table>
            </div>` : `
            <div style="padding:2rem; text-align:center; color:var(--text-secondary);">Nenhum bloqueio ativo.</div>`}
        </div>

        <!-- Released -->
        ${liberados.length > 0 ? `
        <div class="card">
            <div class="card-header"><h3 style="font-size:0.95rem; font-weight:600;">Histórico de Liberações</h3></div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>ID</th><th>Tipo</th><th>Referência</th><th>Motivo</th><th>Data</th><th>Status</th></tr></thead>
                    <tbody>
                        ${liberados.map(b => `<tr style="opacity:0.6;">
                            <td style="font-family:monospace;">${b.id}</td>
                            <td>${b.tipo}</td>
                            <td style="font-family:monospace;">${b.ref}</td>
                            <td style="font-size:0.8rem;">${b.motivo}</td>
                            <td style="font-size:0.8rem;">${new Date(b.data).toLocaleDateString('pt-BR')}</td>
                            <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                                background:rgba(16,185,129,0.12); color:#10b981;">LIBERADO</span></td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>
        </div>` : ''}
    `;
    setTimeout(() => { if (typeof window._carregarTarefasInventarioWms === 'function') window._carregarTarefasInventarioWms(); }, 60);
}

window.salvarBloqueio = function () {
    const tipo = document.getElementById('blq-tipo').value;
    const ref = document.getElementById('blq-ref').value || '-';
    const status = document.getElementById('blq-status').value;
    const motivo = document.getElementById('blq-motivo').value || 'Sem motivo informado';

    const bloqueios = JSON.parse(localStorage.getItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    bloqueios.push({
        id: `BLQ-${String(bloqueios.length + 1).padStart(3, '0')}`,
        tipo, ref, desc: `Ref. ${ref}`, motivo, status,
        data: new Date().toISOString()
    });

    localStorage.setItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(bloqueios));
    renderBloqueio(document.getElementById('view-dynamic'));
};

window.liberarBloqueio = function (blqId) {
    const bloqueios = JSON.parse(localStorage.getItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const blq = bloqueios.find(b => b.id === blqId);
    if (blq) {
        blq.status = 'LIBERADO';
        localStorage.setItem('wms_bloqueios' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(bloqueios));
        renderBloqueio(document.getElementById('view-dynamic'));
    }
};

// ========================
// 4. AJUSTE DE ESTOQUE
// ========================
function renderAjusteEstoque(container) {
    const key = 'wms_ajustes' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
    const ajustes = JSON.parse(localStorage.getItem(key) || '[]');
    const historico = Array.isArray(ajustes) ? ajustes : [];

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;"><span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">tune</span> Ajuste de Estoque</h3>
                <button class="btn btn-primary" onclick="novoAjuste()"><span class="material-icons-round" style="font-size:1rem;">add</span> Novo Ajuste</button>
            </div>
            <div style="padding:0.75rem 1.5rem; background:rgba(14,165,233,0.08); border-bottom:1px solid rgba(14,165,233,0.2); font-size:0.8rem; color:#bae6fd; display:flex; align-items:center; gap:0.5rem;">
                <span class="material-icons-round" style="font-size:1.1rem; color:#38bdf8;">verified_user</span>
                <span><strong>Origem Única de Ajustes (WMS ➔ ERP):</strong> Todos os ajustes positivos ou negativos devem ser lançados aqui informando o endereço físico exato. Ajustes diretos no ERP não alteram endereços físicos e aparecem como divergência na Consulta de Estoque.</span>
            </div>
            ${historico.length === 0 ? `
            <div style="padding:3rem; text-align:center; color:var(--text-secondary);">
                <span class="material-icons-round" style="font-size:2rem; opacity:0.3; display:block; margin-bottom:0.5rem;">tune</span>
                Nenhum ajuste de estoque registrado.<br>
                <span style="font-size:0.8rem;">Clique em <strong>Novo Ajuste</strong> para solicitar correção de saldo (com envio ao MaxData após aprovação gerencial).</span>
            </div>` : `
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>Ajuste</th><th>SKU</th><th>Endereço</th><th>Qtd Ant.</th><th>Qtd Nova</th><th>Diff</th><th>Motivo</th><th>Status</th></tr></thead>
                    <tbody>
                        ${historico.map(a => {
        const diff = a.qtdNova - a.qtdAnterior;
        return `<tr>
                                <td><strong>${a.id}</strong></td>
                                <td>${a.sku}${a.descricao ? `<div style="font-size:0.72rem;color:var(--text-secondary);">${a.descricao}</div>` : ''}</td>
                                <td>${a.endereco}</td>
                                <td style="text-align:center;">${a.qtdAnterior}</td>
                                <td style="text-align:center;">${a.qtdNova}</td>
                                <td style="text-align:center; color:${diff >= 0 ? 'var(--success)' : 'var(--danger)'}; font-weight:bold;">${diff >= 0 ? '+' : ''}${diff}</td>
                                <td>${a.motivo}</td>
                                <td>
                                    ${a.status === 'pendente'
                ? `<button onclick="aprovarAjuste('${a.id}')" class="btn btn-sm btn-success" style="padding:0.2rem 0.5rem; font-size:0.75rem;">Aprovar</button>`
                : `<span class="badge ${a.status === 'aprovado' ? 'badge-success' : 'badge-warning'}">${a.status}</span>${a.maxdataId ? ` <span style="font-size:0.68rem;color:#10b981;">ERP #${a.maxdataId}</span>` : ''}`
            }
                                </td>
                            </tr>`;
    }).join('')}
                    </tbody>
                </table>
            </div>`}
        </div>
    `;
}

window.novoAjuste = async function () {
    const sku = (prompt('Informe o SKU / Código do produto:') || '').trim();
    if (!sku) return;
    const endereco = (prompt('Informe o Endereço físico (ex: 01-01-0101):') || '').trim().toUpperCase();
    if (!endereco) return;

    const rawMock = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '{}');
    const addrs = Array.isArray(rawMock) ? rawMock : (rawMock.addresses || []);
    const addrObj = addrs.find(a =>
        String(a.id || a.address || '').toUpperCase() === endereco || String(a.codigo || '').toUpperCase() === endereco
    );
    if (!addrObj) {
        alert(`⛔ Endereço "${endereco}" não cadastrado no WMS!\nCadastre o endereço (Rua - Prédio - Apartamento) antes de lançar ajustes.`);
        return;
    }
    const qtdAnterior = addrObj && addrObj.status === 'OCUPADO' && String(addrObj.sku) === sku ? Number(addrObj.qty || 0) : 0;

    let descricao = addrObj?.product || '';
    if (!descricao && window.WmsErpCatalog && typeof window.WmsErpCatalog.get === 'function') {
        const p = await window.WmsErpCatalog.get(sku).catch(() => null);
        if (p) descricao = p.descricao || '';
    }

    const qtdNovaStr = prompt(`Saldo atual em ${endereco} para SKU ${sku}: ${qtdAnterior}\n\nInforme a NOVA quantidade física:`, String(qtdAnterior));
    if (qtdNovaStr === null) return;
    const qtdNova = Number(qtdNovaStr);
    if (isNaN(qtdNova) || qtdNova < 0) { alert('Quantidade inválida.'); return; }
    if (qtdNova === qtdAnterior) { alert('A nova quantidade é igual ao saldo atual.'); return; }

    const motivo = (prompt('Motivo do ajuste (ex: Recontagem, Avaria, Quebra):', 'Recontagem') || '').trim() || 'Recontagem';
    const ajustes = JSON.parse(localStorage.getItem('wms_ajustes' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');
    const sess = (window.ParreiraAuth && ParreiraAuth.getSessao) ? ParreiraAuth.getSessao() : {};

    ajustes.unshift({
        id: 'AJ-' + String(ajustes.length + 1).padStart(3, '0'),
        sku,
        descricao: descricao || `SKU ${sku}`,
        endereco,
        qtdAnterior,
        qtdNova,
        motivo,
        usuario: sess?.nome || sess?.login || 'operador',
        data: new Date().toLocaleDateString('pt-BR'),
        status: 'pendente'
    });
    localStorage.setItem('wms_ajustes' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : ''))), JSON.stringify(ajustes));
    renderAjusteEstoque(document.getElementById('view-dynamic'));
};

window.aprovarAjuste = async function (id) {
    if (window.WmsFilial && !window.WmsFilial.isGerente()) {
        alert('🔒 Somente Supervisor ou Administrador pode aprovar ajustes de estoque.');
        return;
    }

    const key = 'wms_ajustes' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')));
    const ajustes = JSON.parse(localStorage.getItem(key) || '[]');
    const ajuste = ajustes.find(a => a.id === id);

    if (ajuste && ajuste.status === 'pendente') {
        const diff = Number(ajuste.qtdNova) - Number(ajuste.qtdAnterior);

        if (window.StockManager) {
            if (diff > 0) {
                window.StockManager.add(ajuste.sku, diff, ajuste.endereco, ajuste.descricao, 'UN');
            } else if (diff < 0) {
                window.StockManager.commit(ajuste.sku, Math.abs(diff), `AJUSTE ${id}`);
            }
        }

        // Persiste endereço atualizado no Firestore (fonte oficial)
        if (window.WmsStore && window.WmsStore.salvarEndereco) {
            try {
                const raw = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '{}');
                const addrs = Array.isArray(raw) ? raw : (raw.addresses || []);
                const addrObj = addrs.find(a => String(a.id || '').toUpperCase() === String(ajuste.endereco).toUpperCase() || String(a.codigo || '').toUpperCase() === String(ajuste.endereco).toUpperCase());
                if (addrObj) await window.WmsStore.salvarEndereco(addrObj);
            } catch (e) { console.warn('[Ajuste] Firestore salvarEndereco:', e.message); }
        }

        ajuste.status = 'aprovado';
        ajuste.aprovadoEm = new Date().toISOString();

        let erpMsg = '';
        if (window.WmsIntegration) {
            const res = await window.WmsIntegration.push('stock-levels', { ...ajuste, diff }).catch(e => ({ status: 'error', message: e.message }));
            if (res && res.status === 'ok') {
                ajuste.maxdataId = res.adjustmentId || true;
                erpMsg = `\n✅ MaxData: ${res.message}`;
            } else if (res && res.message) {
                erpMsg = `\nℹ️ ERP: ${res.message}`;
            }
        }

        localStorage.setItem(key, JSON.stringify(ajustes));

        if (window.onWmsAjusteEstoque) {
            window.onWmsAjusteEstoque(ajuste.sku, diff, ajuste.motivo);
        }

        alert(`Ajuste ${id} aprovado e estoque atualizado!${erpMsg}`);
        renderAjusteEstoque(document.getElementById('view-dynamic'));
    }
};

// ========================
// 5. CONTAGEM ROTATIVA (REAL POR RUA)
// ========================
function renderContagemRotativa(container) {
    const rawMock = JSON.parse(localStorage.getItem('wms_mock_data' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '{}');
    const addrs = Array.isArray(rawMock) ? rawMock : (rawMock.addresses || []);
    const byRua = new Map();
    addrs.forEach(a => {
        const rua = a.rua || String(a.id || '').split('-')[0] || 'Geral';
        if (!byRua.has(rua)) byRua.set(rua, { setor: `Rua ${rua}`, enderecos: 0, contados: 0, divergencias: 0 });
        const st = byRua.get(rua);
        st.enderecos++;
        if (a.status === 'OCUPADO') st.contados++;
    });
    const contagens = Array.from(byRua.values()).slice(0, 20).map(c => ({
        ...c,
        proxima: new Date().toLocaleDateString('pt-BR'),
        status: c.contados === 0 ? 'agendado' : (c.contados >= c.enderecos ? 'concluido' : 'andamento')
    }));

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;"><span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">pin</span> Contagem Rotativa</h3>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>Setor</th><th>Endereços</th><th>Contados</th><th>%</th><th>Diverg.</th><th>Próxima</th><th>Status</th></tr></thead>
                    <tbody>
                        ${contagens.map(c => {
        const pct = c.enderecos > 0 ? Math.round(c.contados / c.enderecos * 100) : 0;
        return `<tr>
                                <td><strong>${c.setor}</strong></td>
                                <td style="text-align:center;">${c.enderecos}</td>
                                <td style="text-align:center;">${c.contados}</td>
                                <td>
                                    <div style="display:flex; align-items:center; gap:0.5rem;">
                                        <div style="flex:1; height:6px; background:var(--bg-hover); border-radius:3px;"><div style="width:${pct}%; height:100%; background:var(--wms-primary); border-radius:3px;"></div></div>
                                        <span style="font-size:0.75rem;">${pct}%</span>
                                    </div>
                                </td>
                                <td style="text-align:center; ${c.divergencias > 0 ? 'color:var(--danger); font-weight:bold;' : ''}">${c.divergencias}</td>
                                <td>${c.proxima}</td>
                                <td><span class="badge ${c.status === 'concluido' ? 'badge-success' : c.status === 'andamento' ? 'badge-info' : 'badge-secondary'}">${c.status}</span></td>
                            </tr>`;
    }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// ========================
// 6. DIVERGÊNCIAS
// ========================
function renderDivergencias(container) {
    const divs = [
        { id: 'DIV-001', data: '12/02', origem: 'Conferência NF', sku: 'SKU-1001', esperado: 100, encontrado: 98, severity: 'baixa', status: 'resolvido' },
        { id: 'DIV-002', data: '12/02', origem: 'Inventário Cíclico', sku: 'SKU-2015', esperado: 120, encontrado: 125, severity: 'media', status: 'pendente' },
        { id: 'DIV-003', data: '11/02', origem: 'Separação', sku: 'SKU-3042', esperado: 50, encontrado: 48, severity: 'baixa', status: 'ajustado' },
        { id: 'DIV-004', data: '11/02', origem: 'Conferência NF', sku: 'SKU-4088', esperado: 200, encontrado: 180, severity: 'alta', status: 'pendente' }
    ];

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;"><span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">difference</span> Divergências</h3>
                <span class="badge badge-warning">${divs.filter(d => d.status === 'pendente').length} pendentes</span>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>ID</th><th>Data</th><th>Origem</th><th>SKU</th><th>Esperado</th><th>Encontrado</th><th>Diff</th><th>Severidade</th><th>Status</th></tr></thead>
                    <tbody>
                        ${divs.map(d => {
        const diff = d.encontrado - d.esperado;
        const sevColor = d.severity === 'alta' ? 'var(--danger)' : d.severity === 'media' ? 'var(--warning)' : 'var(--success)';
        return `<tr>
                                <td><strong>${d.id}</strong></td>
                                <td>${d.data}</td>
                                <td>${d.origem}</td>
                                <td>${d.sku}</td>
                                <td style="text-align:center;">${d.esperado}</td>
                                <td style="text-align:center;">${d.encontrado}</td>
                                <td style="text-align:center; color:${diff >= 0 ? 'var(--success)' : 'var(--danger)'}; font-weight:bold;">${diff >= 0 ? '+' : ''}${diff}</td>
                                <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${sevColor};margin-right:4px;"></span>${d.severity}</td>
                                <td><span class="badge ${d.status === 'resolvido' || d.status === 'ajustado' ? 'badge-success' : 'badge-warning'}">${d.status}</span></td>
                            </tr>`;
    }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// ========================
// 7. RASTREABILIDADE (KARDEX)
// ========================
function renderRastreabilidade(container) {
    const movs = JSON.parse(localStorage.getItem('wms_kardex' + (window.getBranchSuffix ? window.getBranchSuffix() : (window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '')))) || '[]');

    const tipoColor = { 'ENTRADA': 'var(--success)', 'SAIDA': 'var(--wms-primary)', 'AJUSTE': 'var(--warning)', 'SISTEMA': '#6366f1' };

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">
                    <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">history</span>
                    Histórico de Movimentação
                </h3>
                <div style="display:flex; gap:0.5rem;">
                    <button class="btn btn-outline btn-sm" onclick="renderRastreabilidade(document.getElementById('view-dynamic'))">
                        <span class="material-icons-round">refresh</span>
                    </button>
                    <button class="btn btn-outline btn-sm">
                        <span class="material-icons-round">filter_list</span> Filtrar
                    </button>
                    <button class="btn btn-primary btn-sm">
                        <span class="material-icons-round">download</span> Exportar
                    </button>
                </div>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Data/Hora</th>
                            <th>Tipo</th>
                            <th>SKU</th>
                            <th>Documento</th>
                            <th>Motivo/Origem</th>
                            <th style="text-align:right;">Qtd</th>
                            <th>Usuário</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${movs.map(m => {
        const date = new Date(m.data).toLocaleString('pt-BR');
        const color = tipoColor[m.tipo] || 'var(--text-secondary)';
        const bg = color.replace(')', ',0.1)').replace('rgb', 'rgba').replace('#', 'rgba(') + (color.startsWith('#') ? '66,135,245,0.1)' : '');
        // Hacky hex to rgba conversion or just use light bg
        const badgeStyle = `background:${color}20; color:${color}; padding:2px 8px; border-radius:12px; font-weight:600; font-size:0.7rem;`;

        return `<tr>
                                <td style="font-size:0.8rem;">${date}</td>
                                <td><span style="${badgeStyle}">${m.tipo}</span></td>
                                <td style="font-family:monospace; font-weight:600;">${m.sku}</td>
                                <td style="font-size:0.85rem;">${m.doc}</td>
                                <td style="font-size:0.85rem;">${m.motivo}</td>
                                <td style="text-align:right; font-weight:600; color:${m.tipo === 'SAIDA' ? 'var(--danger)' : 'var(--success)'};">
                                    ${m.tipo === 'SAIDA' ? '-' : '+'}${m.qtd}
                                </td>
                                <td style="font-size:0.8rem;">
                                    <div style="display:flex; align-items:center; gap:0.5rem;">
                                        <div style="width:20px; height:20px; border-radius:50%; background:#e2e8f0; display:flex; align-items:center; justify-content:center; font-size:0.6rem; color:#64748b;">
                                            ${m.usuario.substring(0, 2).toUpperCase()}
                                        </div>
                                        ${m.usuario}
                                    </div>
                                </td>
                            </tr>`;
    }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// ========================
// 8. LOG DE OPERAÇÕES
// ========================
function renderLogOperacoes(container) {
    const ts = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const kardex = JSON.parse(localStorage.getItem('wms_kardex' + ts) || '[]');
    const syncLogs = JSON.parse(localStorage.getItem('wms_sync_log' + ts) || '[]');
    const logs = [
        ...kardex.map(k => ({
            hora: k.data ? new Date(k.data).toLocaleTimeString('pt-BR') : '-',
            modulo: k.tipo === 'ENTRADA' ? 'Recebimento' : (k.tipo === 'SAIDA' ? 'Separação' : (k.tipo === 'AJUSTE' ? 'Ajuste' : 'Transferência')),
            acao: `${k.tipo || 'MOV'} SKU ${k.sku || '-'} (${k.qtd || 0}) — ${k.motivo || k.doc || ''}`,
            usuario: k.usuario || 'sistema',
            ip: 'WMS'
        })),
        ...syncLogs.map(s => ({
            hora: s.timestamp ? new Date(s.timestamp).toLocaleTimeString('pt-BR') : '-',
            modulo: 'Integração',
            acao: `${s.entity}: ${s.message || s.status}`,
            usuario: 'MaxData',
            ip: s.direction || 'API'
        }))
    ].slice(0, 60);

    const modColor = { 'Recebimento': '#22c55e', 'Armazenagem': '#3b82f6', 'Separação': '#f59e0b', 'Inventário': '#8b5cf6', 'Transferência': '#6366f1', 'Bloqueio': '#ef4444', 'Expedição': '#06b6d4', 'Ajuste': '#f97316' };

    container.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;"><span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">list_alt</span> Log de Operações</h3>
                <span class="badge badge-info">${new Date().toLocaleDateString('pt-BR')}</span>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead><tr><th>Hora</th><th>Módulo</th><th>Ação</th><th>Usuário</th><th>IP</th></tr></thead>
                    <tbody>
                        ${logs.map(l => `<tr>
                            <td style="font-family:monospace; font-size:0.85rem;">${l.hora}</td>
                            <td><span style="display:inline-flex; align-items:center; gap:4px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${modColor[l.modulo] || 'gray'};"></span>${l.modulo}</span></td>
                            <td>${l.acao}</td>
                            <td>${l.usuario}</td>
                            <td style="font-family:monospace; font-size:0.8rem; color:var(--text-secondary);">${l.ip}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

