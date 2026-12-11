// WMS Dashboard - KPIs, Occupation Chart, Recent Movements
// Renders into #view-dashboard

window.loadDashboardView = function () {
    const container = document.getElementById('view-dashboard');
    if (!container) return;

    // Data
    const suf      = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
    const tenantSuf = window.getTenantSuffix ? window.getTenantSuffix() : '';
    const receipts  = JSON.parse(localStorage.getItem('wms_receipts' + suf) || localStorage.getItem('wms_receipts' + tenantSuf) || '[]');
    let addresses = [];
    if (window.locationsState && window.locationsState.gridData && window.locationsState.gridData.length > 0) {
        addresses = window.locationsState.gridData;
    } else {
        addresses = JSON.parse(localStorage.getItem('wms_mock_data' + suf) || '[]');
    }
    const estoque   = JSON.parse(localStorage.getItem('wms_estoque'  + suf) || '[]');
    const tarefas   = JSON.parse(localStorage.getItem('wms_tarefas'  + suf) || '[]');
    const stockMap  = {}; estoque.forEach(s => stockMap[s.enderecoId] = s);
    const taskSet   = new Set(tarefas.filter(t => t.status==='pendente').map(t => t.enderecoId));

    // ── 3D Section ────────────────────────────────────────────────────────
    const st = (window.WMS3D && WMS3D.getStats) ? WMS3D.getStats() : {};
    const viewer3dHTML = `
    <div class="card" style="margin-bottom:1.5rem;overflow:hidden;">
        <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
            <h3 style="font-size:.95rem;font-weight:600;display:flex;align-items:center;gap:.5rem;">
                <span class="material-icons-round" style="font-size:1.1rem;color:#818cf8;">view_in_ar</span>
                Visualização 3D do Armázém
            </h3>
            <div style="display:flex;gap:.5rem;align-items:center;">
                <button class="btn btn-secondary" style="font-size:.78rem;padding:.3rem .7rem;"
                    onclick="(function(){var p=document.getElementById('wms3d-cfg-panel');p.style.display='block';if(window.wms3dRenderConfig)wms3dRenderConfig(p);})()">
                    <span class="material-icons-round" style="font-size:.9rem;vertical-align:middle;">tune</span>
                    Configurar Armázém
                </button>
                <button class="btn btn-secondary" style="padding:.3rem .5rem;" title="Atualizar 3D"
                    onclick="const w=document.getElementById('wms3d-canvas-wrap');if(w)WMS3D.init(w);">
                    <span class="material-icons-round" style="font-size:1rem;">refresh</span>
                </button>
            </div>
        </div>
        <!-- Stats bar -->
        <div style="display:flex;gap:0;border-bottom:1px solid var(--border-color);">
            ${[
              {lbl:'Total', val: st.total||0, icon:'warehouse', c:'#818cf8'},
              {lbl:'Livre',  val: st.LIVRE||0, icon:'check_circle', c:'#10b981'},
              {lbl:'Ocupado',val: st.OCUPADO||0, icon:'inventory_2', c:'#3b82f6'},
              {lbl:'Desabastecido',val: st.DESABASTECIDO||0, icon:'warning', c:'#ef4444'},
              {lbl:'Tarefas', val: st.TAREFA||0, icon:'assignment', c:'#f59e0b'},
              {lbl:'Bloqueado',val: st.BLOQUEADO||0, icon:'block', c:'#6b7280'},
            ].map(s => `<div style="flex:1;text-align:center;padding:.4rem .25rem;border-right:1px solid var(--border-color);">
              <div style="font-size:1rem;font-weight:800;color:${s.c}">${s.val.toLocaleString('pt-BR')}</div>
              <div style="font-size:.62rem;color:var(--text-secondary);line-height:1.2">${s.lbl}</div>
            </div>`).join('')}
        </div>
        <div style="font-size:.72rem;color:var(--text-secondary);padding:.3rem 1rem;background:rgba(99,102,241,.05);
            display:flex;gap:1.5rem;border-bottom:1px solid var(--border-color);flex-wrap:wrap;">
            <span>🖱️ <b>Botão Esquerdo</b>: Girar a câmera</span>
            <span>🖱️ <b>Botão Direito</b>: Mover (Pan)</span>
            <span>🔍 <b>Scroll</b>: Zoom</span>
            <span>Passe o mouse para ver detalhes</span>
        </div>
        <!-- Config Panel -->
        <div id="wms3d-cfg-panel" style="display:none;position:absolute;top:0;right:0;width:400px;height:100%;
            background:var(--bg-card);border-left:1px solid var(--border-color);z-index:20;padding:1.25rem;
            overflow-y:auto;box-shadow:-8px 0 32px rgba(0,0,0,.5);"></div>
        <!-- Canvas -->
        <div id="wms3d-canvas-wrap" style="height:520px;position:relative;background:#0f172a;border-radius:0 0 12px 12px;overflow:hidden;">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:1rem;">
                <span class="material-icons-round" style="font-size:3.5rem;color:#1e3a5f;">warehouse</span>
                <div style="color:#64748b;font-size:.85rem;">Visualização 3D não carregada</div>
                <div style="font-size:.75rem;color:#475569;">Clique para carregar o armazém em 3D com ${(st.total||0).toLocaleString('pt-BR')} endereços</div>
                <button class="btn btn-primary" onclick="WMS3D.init(document.getElementById('wms3d-canvas-wrap'))" style="display:flex;align-items:center;gap:.4rem;">
                    <span class="material-icons-round" style="font-size:1.1rem;">view_in_ar</span>
                    Carregar Visualização 3D
                </button>
            </div>
        </div>
    </div>`;

    // ──────────────────────────────────────────────────────────────────────

    // KPIs from merged status (mesma regra para Geral, Resumo e Ocupação por Rua)
    const isAddressOccupied = (a) => {
        if (a.status === 'BLOQUEADO') return false;
        if (stockMap[a.id] && !taskSet.has(a.id)) return true;
        return a.status === 'OCUPADO' && (!!a.sku || Number(a.qty || a.qtd || 0) > 0);
    };
    const totalAddresses   = addresses.length;
    const occupiedAddresses  = addresses.filter(isAddressOccupied).length;
    const blockedAddresses   = addresses.filter(a => a.status === 'BLOQUEADO').length;
    const emptyAddresses     = totalAddresses - occupiedAddresses - blockedAddresses;
    const occupationPct      = totalAddresses > 0 ? Math.round((occupiedAddresses / totalAddresses) * 100) : 0;

    const today = new Date().toLocaleDateString('pt-BR');
    const receiptsToday = receipts.filter(r => {
        const d = new Date(r.date || r.created_at);
        return d.toLocaleDateString('pt-BR') === today;
    }).length;

    // Mock operational data -> REAL DATA
    const ondas = JSON.parse(localStorage.getItem('wms_ondas' + suf) || localStorage.getItem('wms_ondas' + tenantSuf) || '[]');
    const separacoesHoje = ondas.filter(o => {
        const d = new Date(o.created || o.data || new Date().toISOString());
        return d.toLocaleDateString('pt-BR') === today;
    }).length;

    const ajustes = JSON.parse(localStorage.getItem('wms_ajustes' + suf) || localStorage.getItem('wms_ajustes' + tenantSuf) || '[]');
    const divergenciasPendentes = ajustes.filter(a => a.status === 'pendente').length;

    // Calculate occupation by street
    const streetOccupation = {};
    addresses.forEach(a => {
        const street = a.street || a.rua || (a.id ? a.id.split('-')[0] : 'N/A');
        if (!streetOccupation[street]) streetOccupation[street] = { total: 0, occupied: 0 };
        streetOccupation[street].total++;
        if (isAddressOccupied(a)) streetOccupation[street].occupied++;
    });

    // Generate street bars
    const streetBarsHtml = Object.entries(streetOccupation)
        .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
        .slice(0, 10)
        .map(([street, data]) => {
            const pct = data.total > 0 ? Math.round((data.occupied / data.total) * 100) : 0;
            const barColor = pct > 85 ? 'var(--accent-danger)' : pct > 60 ? 'var(--accent-warning)' : 'var(--accent-success)';
            return `
                <div style="display:flex; align-items:center; gap:0.75rem; margin-bottom:0.5rem;">
                    <span style="min-width:60px; white-space:nowrap; font-size:0.8rem; color:var(--text-secondary); text-align:right;">Rua ${street}</span>
                    <div style="flex:1; background:rgba(255,255,255,0.05); border-radius:4px; height:20px; overflow:hidden;">
                        <div style="width:${pct}%; height:100%; background:${barColor}; border-radius:4px; transition:width 0.5s;"></div>
                    </div>
                    <span style="width:40px; font-size:0.8rem; font-weight:600;">${pct}%</span>
                </div>`;
        }).join('');

    // Recent movements (last 10 receipts)
    const recentMovements = receipts.slice(-10).reverse().map(r => {
        const date = new Date(r.date || r.created_at).toLocaleDateString('pt-BR');
        return `
            <tr>
                <td>${r.nfNumber || r.nf || '-'}</td>
                <td>${r.supplier || r.fornecedor || '-'}</td>
                <td>${(r.items || []).length} itens</td>
                <td>${date}</td>
                <td><span style="padding:2px 8px; border-radius:12px; font-size:0.7rem; font-weight:600;
                    background:${r.status === 'CONFERIDO' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)'};
                    color:${r.status === 'CONFERIDO' ? '#10b981' : '#f59e0b'};">${r.status || 'PENDENTE'}</span></td>
            </tr>`;
    }).join('');

    container.innerHTML = viewer3dHTML + `
        <!-- KPI Cards -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:1.5rem; margin-bottom:2rem;">
            <div class="card" style="padding:1.5rem; display:flex; align-items:center; gap:1rem;">
                <div style="width:48px; height:48px; border-radius:12px; background:linear-gradient(135deg,#3b82f6,#2563eb); display:flex; align-items:center; justify-content:center;">
                    <span class="material-icons-round" style="color:white;">warehouse</span>
                </div>
                <div>
                    <div style="font-size:0.8rem; color:var(--text-secondary);">Ocupação Geral</div>
                    <div style="font-size:1.5rem; font-weight:700;">${occupationPct}%</div>
                    <div style="font-size:0.7rem; color:var(--text-secondary);">${occupiedAddresses} / ${totalAddresses} endereços</div>
                </div>
            </div>
            <div class="card" style="padding:1.5rem; display:flex; align-items:center; gap:1rem;">
                <div style="width:48px; height:48px; border-radius:12px; background:linear-gradient(135deg,#10b981,#059669); display:flex; align-items:center; justify-content:center;">
                    <span class="material-icons-round" style="color:white;">move_to_inbox</span>
                </div>
                <div>
                    <div style="font-size:0.8rem; color:var(--text-secondary);">Recebimentos Hoje</div>
                    <div style="font-size:1.5rem; font-weight:700;">${receiptsToday}</div>
                    <div style="font-size:0.7rem; color:var(--text-secondary);">${receipts.length} total</div>
                </div>
            </div>
            <div class="card" style="padding:1.5rem; display:flex; align-items:center; gap:1rem;">
                <div style="width:48px; height:48px; border-radius:12px; background:linear-gradient(135deg,#f59e0b,#d97706); display:flex; align-items:center; justify-content:center;">
                    <span class="material-icons-round" style="color:white;">shopping_basket</span>
                </div>
                <div>
                    <div style="font-size:0.8rem; color:var(--text-secondary);">Separações Hoje</div>
                    <div style="font-size:1.5rem; font-weight:700;">${separacoesHoje}</div>
                    <div style="font-size:0.7rem; color:var(--text-secondary);">em andamento</div>
                </div>
            </div>
            <div class="card" style="padding:1.5rem; display:flex; align-items:center; gap:1rem;">
                <div style="width:48px; height:48px; border-radius:12px; background:linear-gradient(135deg,#ef4444,#dc2626); display:flex; align-items:center; justify-content:center;">
                    <span class="material-icons-round" style="color:white;">warning</span>
                </div>
                <div>
                    <div style="font-size:0.8rem; color:var(--text-secondary);">Divergências</div>
                    <div style="font-size:1.5rem; font-weight:700;">${divergenciasPendentes}</div>
                    <div style="font-size:0.7rem; color:var(--text-secondary);">pendentes</div>
                </div>
            </div>
        </div>

        <!-- Row: Occupation Chart + Summary -->
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1.5rem; margin-bottom:2rem;">
            <!-- Occupation by Street -->
            <div class="card">
                <div class="card-header">
                    <h3 style="font-size:0.95rem; font-weight:600;">Ocupação por Rua</h3>
                </div>
                <div style="padding:1.5rem;">
                    ${streetBarsHtml || '<p style="color:var(--text-secondary); text-align:center; padding:2rem 0;">Nenhum endereço cadastrado. Crie endereços em Cadastros → Endereçamento.</p>'}
                </div>
            </div>
            <!-- Address Summary -->
            <div class="card">
                <div class="card-header">
                    <h3 style="font-size:0.95rem; font-weight:600;">Resumo de Endereços</h3>
                </div>
                <div style="padding:1.5rem;">
                    <div style="display:flex; gap:1rem; margin-bottom:1.5rem;">
                        <div style="flex:1; text-align:center; padding:1rem; background:rgba(16,185,129,0.08); border-radius:8px;">
                            <div style="font-size:1.5rem; font-weight:700; color:#10b981;">${emptyAddresses}</div>
                            <div style="font-size:0.75rem; color:var(--text-secondary);">Vazios</div>
                        </div>
                        <div style="flex:1; text-align:center; padding:1rem; background:rgba(59,130,246,0.08); border-radius:8px;">
                            <div style="font-size:1.5rem; font-weight:700; color:#3b82f6;">${occupiedAddresses}</div>
                            <div style="font-size:0.75rem; color:var(--text-secondary);">Ocupados</div>
                        </div>
                        <div style="flex:1; text-align:center; padding:1rem; background:rgba(239,68,68,0.08); border-radius:8px;">
                            <div style="font-size:1.5rem; font-weight:700; color:#ef4444;">${blockedAddresses}</div>
                            <div style="font-size:0.75rem; color:var(--text-secondary);">Bloqueados</div>
                        </div>
                    </div>
                    <div style="font-size:0.8rem; color:var(--text-secondary); text-align:center;">
                        Total: <strong style="color:var(--text-primary);">${totalAddresses}</strong> endereços cadastrados
                    </div>
                </div>
            </div>
        </div>

        <!-- Recent Movements -->
        <div class="card">
            <div class="card-header">
                <h3 style="font-size:0.95rem; font-weight:600;">Últimos Recebimentos</h3>
                <span style="font-size:0.75rem; color:var(--text-secondary);">Últimos 10</span>
            </div>
            ${receipts.length > 0 ? `
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Nota Fiscal</th>
                            <th>Fornecedor</th>
                            <th>Itens</th>
                            <th>Data</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>${recentMovements}</tbody>
                </table>
            </div>` : `
            <div style="padding:3rem; text-align:center; color:var(--text-secondary);">
                <span class="material-icons-round" style="font-size:2.5rem; opacity:0.3; margin-bottom:0.5rem; display:block;">inbox</span>
                Nenhum recebimento registrado.<br>
                <span style="font-size:0.8rem;">Acesse Entrada de Produtos → Recebimento de NF para começar.</span>
            </div>`}
        </div>
    `;

    // Init Three.js — tenta repetidamente até o container ter dimensões reais
    // (na primeira carga o layout pode ainda não estar calculado quando rAF dispara)
    (function tryInit3D(attempt) {
        const wrap = document.getElementById('wms3d-canvas-wrap');
        if (!wrap || !window.WMS3D) return;
        const w = wrap.clientWidth, h = wrap.clientHeight;
        if (w > 0 && h > 0) {
            WMS3D.init(wrap);
        } else if (attempt < 20) {
            // Dimensões ainda não prontas, tenta novamente
            setTimeout(() => tryInit3D(attempt + 1), 80);
        } else {
            // Fallback: inicializa de qualquer forma após ~1.6s
            WMS3D.init(wrap);
        }
    })(0);
};


