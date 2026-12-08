// WMS Coletor — Inbound
// Fluxo unificado: Receber = Scan NF + Dados de Transporte + Conferência

// === Helper: Docas ===
function _docasHtml() {
    const cfg = window.getWmsConfig ? window.getWmsConfig() : JSON.parse(localStorage.getItem('wms_config') || '{}');
    const docas = cfg.docas || ['DOCA-01', 'DOCA-02', 'DOCA-03'];
    return docas.map(d => `<option value="${d}">${d}</option>`).join('');
}

// ===================================
// 1. TELA RECEBER (conferir screen)
// ===================================


// ===================================
// 2. CONFERÊNCIA FÍSICA
// ===================================

window.initConferirScreen = async function(container) {
    container.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-secondary);"><span class="material-icons-round" style="font-size:2rem;display:block;animation:spin 1s linear infinite;margin-bottom:.4rem;">sync</span><span style="font-size:.82rem;">Carregando dados de recebimento...</span></div>`;
    
    // Busca fila local e NFs pendentes do ERP em paralelo
    const [pending, todosRecebidos, erpNfsRaw] = await Promise.all([
        WmsStore.listarRecebimentos({ status: 'AGUARDANDO_CONFERENCIA' }).catch(() => []),
        WmsStore.listarRecebimentos().catch(() => []),
        (window.WmsProcedures && window.WmsProcedures.proc_listar_nfs_erp ? window.WmsProcedures.proc_listar_nfs_erp() : Promise.resolve([])).catch(() => [])
    ]);
    const recebidosNum = new Set(todosRecebidos.map(r => String(r.nfNumero)));
    const erpNfs = erpNfsRaw.filter(e => !recebidosNum.has(String(e.numero)));
    pending.sort((a, b) => new Date(a.criadoEm||0) - new Date(b.criadoEm||0));

    container.innerHTML = `
        <!-- Card de Busca e Bipagem (Otimizado para Celulares Android e Coletores) -->
        <div class="m-card" style="border-left:3px solid #ec4899;margin-bottom:1rem;background:var(--surface);">
            <div style="font-weight:700;font-size:.92rem;display:flex;align-items:center;gap:.4rem;color:#ec4899;margin-bottom:.65rem;">
                <span class="material-icons-round">qr_code_scanner</span>
                Recebimento de Carga (Doca)
            </div>

            <!-- Botão Grande de Câmera para Celulares Android / Tablets -->
            <button type="button" onclick="startCameraScanner('coletor-busca-nf-input')" 
                style="width:100%;background:linear-gradient(135deg, #ec4899, #be185d);color:white;border:none;padding:.75rem 1rem;border-radius:10px;font-size:.88rem;font-weight:700;display:flex;align-items:center;justify-content:center;gap:.5rem;cursor:pointer;box-shadow:0 4px 14px rgba(236,72,153,.35);margin-bottom:.75rem;">
                <span class="material-icons-round" style="font-size:1.3rem;">photo_camera</span>
                📷 Bipar NF com a Câmera do Celular
            </button>

            <!-- Campo de Chave / Nº com Teclado Numérico Android, Colar e Buscar -->
            <div style="display:flex;gap:.35rem;">
                <input id="coletor-busca-nf-input" type="text" inputmode="numeric" enterkeyhint="search" class="m-input" 
                    placeholder="Chave 44 dígitos ou Nº NF..." 
                    style="font-size:.84rem;padding:.5rem .6rem;flex:1;font-family:monospace;"
                    autocomplete="off"
                    oninput="window.handleChaveNfInputColetor && window.handleChaveNfInputColetor(this.value)"
                    onkeydown="if(event.key==='Enter') window.consultarNfColetorManual()">
                <button type="button" class="m-btn" onclick="window.colarChaveClipboardColetor()" 
                    title="Colar da Área de Transferência"
                    style="padding:.5rem .65rem;font-size:.78rem;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);color:var(--text-primary);display:flex;align-items:center;gap:.25rem;white-space:nowrap;">
                    <span class="material-icons-round" style="font-size:.95rem;color:#38bdf8;">content_paste</span> Colar
                </button>
                <button type="button" class="m-btn m-btn-primary" onclick="window.consultarNfColetorManual()" 
                    style="padding:.5rem .75rem;font-size:.8rem;white-space:nowrap;">
                    <span class="material-icons-round" style="font-size:.95rem;vertical-align:middle;">search</span> Buscar
                </button>
            </div>
            <p style="font-size:.72rem;color:var(--text-secondary);margin-top:.45rem;margin-bottom:0;line-height:1.35;">
                💡 <strong>Compatível com:</strong> Câmera do celular (Código de barras ou QR Code), leitores Bluetooth/USB e coletores Zebra/Honeywell.
            </p>
        </div>

        <!-- Fila WMS em andamento -->
        ${pending.length > 0 ? `
        <div style="font-size:.82rem;font-weight:700;color:var(--text-secondary);margin-bottom:.5rem;display:flex;align-items:center;gap:.4rem;">
            <span class="material-icons-round" style="font-size:.95rem;color:#ec4899;">pending_actions</span>
            NFs na Fila da Doca (${pending.length})
        </div>
        <div style="display:flex;flex-direction:column;gap:.5rem;margin-bottom:1.2rem;">
            ${pending.map(r => `
                <div class="m-card" style="padding:.85rem;cursor:pointer;border-left:3px solid #ec4899;" onclick="iniciarConferenciaFisica('${r.id}')">
                    <div style="display:flex;justify-content:space-between;align-items:start;">
                        <div>
                            <strong style="font-size:.9rem;">NF: ${r.nfNumero}</strong><br>
                            <span style="font-size:.75rem;color:var(--text-secondary);">${r.fornecedor}</span>
                        </div>
                        <span class="m-badge" style="background:rgba(236,72,153,.15);color:#ec4899;">DOCA</span>
                    </div>
                    ${r.doca ? `<div style="margin-top:.4rem;font-size:.73rem;color:var(--text-secondary);">
                        <span class="material-icons-round" style="font-size:.8rem;vertical-align:middle;">local_shipping</span>
                        ${r.doca}${r.placa ? ' • ' + r.placa : ''}</div>` : ''}
                </div>
            `).join('')}
        </div>` : ''}

        <!-- NFs disponíveis no ERP MaxData -->
        <div style="font-size:.82rem;font-weight:700;color:var(--text-secondary);margin-bottom:.5rem;display:flex;justify-content:space-between;align-items:center;">
            <span style="display:flex;align-items:center;gap:.4rem;">
                <span class="material-icons-round" style="font-size:.95rem;color:#0ea5e9;">cloud_download</span>
                NFs Pendentes no ERP (${erpNfs.length})
            </span>
            <button class="m-btn m-btn-outline" onclick="initConferirScreen(document.getElementById('screen-conferir'))" 
                style="font-size:.7rem;padding:.2rem .5rem;">
                <span class="material-icons-round" style="font-size:.8rem;">refresh</span> Atualizar
            </button>
        </div>
        ${erpNfs.length > 0 ? `
        <div style="display:flex;flex-direction:column;gap:.5rem;margin-bottom:2rem;">
            ${erpNfs.map(e => `
                <div class="m-card" style="padding:.85rem;cursor:pointer;border-left:3px solid #0ea5e9;" onclick="window.handleScanConferir('${e.chaveNfe || e.numero}')">
                    <div style="display:flex;justify-content:space-between;align-items:start;">
                        <div>
                            <strong style="font-size:.9rem;color:#0ea5e9;">NF ${e.numero} / Série ${e.serie || '1'}</strong><br>
                            <span style="font-size:.75rem;color:var(--text-primary);font-weight:600;">${e.razaoSocialEmitente || 'Fornecedor'}</span>
                        </div>
                        <span class="m-badge" style="background:rgba(14,165,233,.15);color:#0ea5e9;">ERP</span>
                    </div>
                    <div style="font-size:.72rem;color:var(--text-secondary);margin-top:.4rem;display:flex;gap:.8rem;">
                        ${e.dataEmissao ? `<span><span class="material-icons-round" style="font-size:.75rem;vertical-align:middle;">calendar_today</span> ${e.dataEmissao}</span>` : ''}
                        ${e.volumes ? `<span><span class="material-icons-round" style="font-size:.75rem;vertical-align:middle;">inventory_2</span> ${e.volumes} vol</span>` : ''}
                        <span><span class="material-icons-round" style="font-size:.75rem;vertical-align:middle;">touch_app</span> Clique para Receber</span>
                    </div>
                </div>
            `).join('')}
        </div>` : `
        <div style="text-align:center;padding:1.5rem 1rem;color:var(--text-secondary);font-size:.8rem;">
            <span class="material-icons-round" style="font-size:2.2rem;opacity:.3;">inventory_2</span>
            <p style="margin-top:.4rem;">Nenhuma NF pendente listada no momento no ERP.</p>
        </div>`}
    `;
};

window.handleChaveNfInputColetor = function(val) {
    const raw = (val || '').trim();
    const match44 = raw.match(/\d{44}/);
    const clean = match44 ? match44[0] : raw.replace(/\D/g, '');
    if (clean.length === 44) {
        window.handleScanConferir(clean);
    }
};

window.colarChaveClipboardColetor = async function() {
    try {
        let texto = '';
        if (navigator.clipboard && navigator.clipboard.readText) {
            texto = await navigator.clipboard.readText();
        } else {
            texto = prompt('Cole aqui a Chave da NF-e (44 dígitos):');
        }
        if (texto) {
            const m = texto.match(/\d{44}/);
            const limpa = m ? m[0] : texto.trim();
            const inp = document.getElementById('coletor-busca-nf-input');
            if (inp) inp.value = limpa;
            window.handleScanConferir(limpa);
        }
    } catch(_) {
        const manual = prompt('Cole aqui a Chave da NF-e (44 dígitos):');
        if (manual) {
            const m = manual.match(/\d{44}/);
            const limpa = m ? m[0] : manual.trim();
            const inp = document.getElementById('coletor-busca-nf-input');
            if (inp) inp.value = limpa;
            window.handleScanConferir(limpa);
        }
    }
};

window.consultarNfColetorManual = function() {
    const input = document.getElementById('coletor-busca-nf-input');
    const val = input ? input.value.trim() : '';
    if (!val) { showToast('Digite a chave ou número da NF', 'warning'); return; }
    window.handleScanConferir(val);
};

window.handleScanConferir = async function(code) {
    let clean = (code || '').trim();
    // Extrai os 44 dígitos se vier dentro de uma URL completa da SEFAZ ou código de barras com caracteres extras
    const match44 = clean.match(/\d{44}/);
    if (match44) {
        clean = match44[0];
    } else {
        clean = clean.replace(/\D/g, '');
    }
    if (!clean) return;

    try {
        const lista = await WmsStore.listarRecebimentos({ status: 'AGUARDANDO_CONFERENCIA' }).catch(() => []);
        const target = lista.find(r =>
            (clean.length === 44 && (r.chaveNfe||'').replace(/\D/g,'') === clean) ||
            (clean.length < 44  && String(r.nfNumero) === clean)
        );
        if (target) { iniciarConferenciaFisica(target.id); return; }

        const dup = await WmsStore.verificarNfDuplicada(clean).catch(() => null);
        if (dup) { Feedback.beep('error'); showToast(`NF ${dup.nfNumero} já foi recebida (${dup.status}).`, 'warning'); return; }
        
        // Se chave 44 dígitos ou número de NF informado, busca no ERP
        await _exibirFormNovoRecebimento(clean);
    } catch(e) { showToast('Erro: ' + e.message, 'danger'); }
};

async function _exibirFormNovoRecebimento(chaveNfe) {
    // Resolve dinamicamente o container ativo (screen-conferir ou screen-recebimento)
    const container = (document.getElementById('screen-conferir')?.classList.contains('active') && document.getElementById('screen-conferir'))
                   || (document.getElementById('screen-recebimento')?.classList.contains('active') && document.getElementById('screen-recebimento'))
                   || document.getElementById('screen-conferir')
                   || document.getElementById('screen-recebimento');

    if (!container) return;
    container.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-secondary);"><span class="material-icons-round" style="font-size:2rem;display:block;animation:spin 1s linear infinite;margin-bottom:.4rem;">sync</span><span style="font-size:.82rem;">Consultando ERP...</span></div>`;
    try {
        const res = await WmsProcedures.proc_buscar_nf_destinada(chaveNfe);
        if (!res || !res.found) {
            showToast('NF não localizada no ERP.', 'warning'); Feedback.beep('error');
            initConferirScreen(container); return;
        }
        const nf = res.nf;
        window._recNovaNF = nf; window._recNovaNFChave = chaveNfe; window._confFotosBuffer = [];
        Feedback.beep('success'); Feedback.flash('success');
        container.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
                <strong style="font-size:.95rem;color:#ec4899;">📦 Recebendo NF ${nf.numero}</strong>
                <button class="m-btn m-btn-outline" onclick="initConferirScreen(document.getElementById('screen-conferir') || document.getElementById('screen-recebimento'))" style="font-size:.75rem;padding:.3rem .65rem;">
                    <span class="material-icons-round" style="font-size:.9rem;">arrow_back</span> Voltar</button>
            </div>
            <div style="background:rgba(236,72,153,.07);border:1px solid rgba(236,72,153,.2);border-radius:8px;padding:.85rem;margin-bottom:1rem;">
                <div style="font-size:.82rem;display:flex;flex-direction:column;gap:.3rem;">
                    <div><span style="color:var(--text-secondary);">NF:</span> <strong>${nf.numero} / Série ${nf.serie}</strong></div>
                    <div><span style="color:var(--text-secondary);">Fornecedor:</span> <strong>${nf.razaoSocialEmitente}</strong></div>
                </div>
            </div>
            <div style="background:rgba(14,165,233,.07);border:1px solid rgba(14,165,233,.2);border-radius:8px;padding:.85rem;margin-bottom:1rem;">
                <div style="font-size:.65rem;font-weight:700;color:#0ea5e9;text-transform:uppercase;margin-bottom:.65rem;">🚛 Dados de Transporte</div>
                <div style="display:flex;flex-direction:column;gap:.65rem;">
                    <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Doca *</label><select id="cnov-doca" class="m-input">${_docasHtml()}</select></div>
                    <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Placa do Veículo *</label><input id="cnov-placa" type="text" class="m-input" placeholder="AAA-0000" oninput="this.value=this.value.toUpperCase()"></div>
                    <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Motorista</label><input id="cnov-motorista" type="text" class="m-input" placeholder="Nome do motorista"></div>
                </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:.75rem;margin-bottom:1rem;">
                <div style="display:flex;gap:.5rem;">
                    <div style="flex:1;"><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Vol. NF</label><input type="number" id="cnov-vol-nf" class="m-input" value="${nf.volumes||0}" readonly style="background:rgba(0,0,0,.1);"></div>
                    <div style="flex:1;"><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Vol. Físico *</label><input id="cnov-vol-fis" type="number" class="m-input" min="0" placeholder="0" oninput="checkVolumeDivergencia(${nf.volumes||0},'cnov')"></div>
                </div>
                <div id="cnov-vol-indicator" style="display:none;padding:.5rem .75rem;border-radius:8px;font-size:.82rem;font-weight:600;text-align:center;"></div>
                <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Condição da Carga *</label>
                <select id="cnov-condicao" class="m-input" onchange="toggleDivConf('cnov')">
                    <option value="OK">✅ OK — Carga íntegra</option>
                    <option value="FALTA">⚠️ Falta de Volumes</option>
                    <option value="AVARIA_PARCIAL">⚠️ Avaria Parcial</option>
                    <option value="AVARIA_TOTAL">🚨 Avaria Total</option>
                    <option value="EXCESSO">📦 Excesso de Volumes</option>
                    <option value="LACRE_ROMPIDO">🔓 Lacre Rompido</option>
                </select></div>
            </div>
            <div id="cnov-div-bloco" style="display:none;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.3);border-radius:8px;padding:.85rem;margin-bottom:1rem;">
                <div style="display:flex;gap:.5rem;margin-bottom:.75rem;">
                    <div style="flex:1;"><label style="font-size:.68rem;">Avariados</label><input id="cnov-avariados" type="number" class="m-input" value="0"></div>
                    <div style="flex:1;"><label style="font-size:.68rem;">Faltantes</label><input id="cnov-faltantes" type="number" class="m-input" value="0"></div>
                    <div style="flex:1;"><label style="font-size:.68rem;">Excesso</label><input id="cnov-excesso" type="number" class="m-input" value="0"></div>
                </div>
                <textarea id="cnov-desc" class="m-input" rows="2" placeholder="Descreva a ocorrência..."></textarea>
                <div style="margin-top:.5rem;">
                    <label for="cnov-fotos" style="cursor:pointer;display:inline-flex;align-items:center;padding:.4rem .7rem;border:1px dashed var(--primary);border-radius:6px;font-size:.78rem;color:var(--primary);"><span class="material-icons-round">add_a_photo</span> Adicionar Foto</label>
                    <input id="cnov-fotos" type="file" accept="image/*" capture="environment" multiple style="display:none;" onchange="addFotoConf(this)">
                    <div id="cnov-fotos-preview" style="display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.4rem;"></div>
                </div>
            </div>
            <div style="margin-bottom:1rem;"><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Observações</label><textarea id="cnov-obs" class="m-input" rows="2" placeholder="Informações adicionais..."></textarea></div>

            <!-- Botão Cubômetro myCUBI-50 -->
            <button type="button" class="m-btn m-btn-secondary" onclick="abrirModalCubometro()" style="width:100%; margin-bottom:.75rem; border:1px solid #3b82f6; color:#3b82f6; font-size:.85rem;">
                <span class="material-icons-round" style="font-size:1.1rem; vertical-align:middle;">straighten</span> Cubômetro (myCUBI-50)
            </button>

            <button class="m-btn m-btn-success" id="cnov-btn" onclick="salvarNovoRecebimento()">
                <span class="material-icons-round">check_circle</span> Confirmar Recebimento
            </button>
        `;
    } catch(e) { showToast('Erro ao consultar NF: ' + e.message, 'danger'); initConferirScreen(document.getElementById('screen-conferir')); }
}

// ─── MODAL DE CUBAGEM myCUBI-50 ───────────────────────────────────────────────
window.abrirModalCubometro = function(skuPadrao = '') {
    const existing = document.getElementById('modal-cubometro');
    if (existing) existing.remove();

    const div = document.createElement('div');
    div.id = 'modal-cubometro';
    div.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; padding:1rem; backdrop-filter:blur(4px);';
    div.innerHTML = `
        <div style="background:var(--surface); border:1px solid var(--border); border-radius:14px; width:100%; max-width:380px; padding:1.25rem; box-shadow:0 10px 40px rgba(0,0,0,0.5);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                <div style="display:flex; align-items:center; gap:6px;">
                    <span class="material-icons-round" style="color:#3b82f6; font-size:1.4rem;">straighten</span>
                    <strong style="font-size:1rem; color:var(--text-primary);">Cubômetro myCUBI-50</strong>
                </div>
                <button type="button" onclick="document.getElementById('modal-cubometro').remove()" style="background:transparent; border:none; color:var(--text-secondary); cursor:pointer;">
                    <span class="material-icons-round">close</span>
                </button>
            </div>

            <p style="font-size:.78rem; color:var(--text-secondary); margin-bottom:1rem;">
                Posicione o volume na esteira/balança cubadora para aferir dimensões e peso real:
            </p>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:.6rem; margin-bottom:.8rem;">
                <div>
                    <label style="font-size:.7rem; color:var(--text-secondary);">Comprimento (cm)</label>
                    <input type="number" id="cub-comp" class="m-input" value="40" step="0.5" oninput="calcularCubagemModal()">
                </div>
                <div>
                    <label style="font-size:.7rem; color:var(--text-secondary);">Largura (cm)</label>
                    <input type="number" id="cub-larg" class="m-input" value="30" step="0.5" oninput="calcularCubagemModal()">
                </div>
                <div>
                    <label style="font-size:.7rem; color:var(--text-secondary);">Altura (cm)</label>
                    <input type="number" id="cub-alt" class="m-input" value="25" step="0.5" oninput="calcularCubagemModal()">
                </div>
                <div>
                    <label style="font-size:.7rem; color:var(--text-secondary);">Peso Real (kg)</label>
                    <input type="number" id="cub-peso" class="m-input" value="5.80" step="0.05" oninput="calcularCubagemModal()">
                </div>
            </div>

            <div style="background:rgba(0,0,0,0.3); border:1px solid rgba(255,255,255,0.06); border-radius:10px; padding:.75rem; margin-bottom:1rem;">
                <div style="display:flex; justify-content:space-between; font-size:.8rem; margin-bottom:.3rem;">
                    <span style="color:var(--text-secondary);">Volume Cúbico:</span>
                    <strong id="cub-res-vol" style="color:#38bdf8;">0.0300 m³</strong>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:.8rem; margin-bottom:.3rem;">
                    <span style="color:var(--text-secondary);">Peso Cubado (Fator 300):</span>
                    <strong id="cub-res-cubado" style="color:#f59e0b;">9.00 kg</strong>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:.85rem; font-weight:700;">
                    <span style="color:var(--text-primary);">Peso Cobrado / Frete:</span>
                    <strong id="cub-res-cobrado" style="color:#10b981;">9.00 kg</strong>
                </div>
            </div>

            <div style="display:flex; gap:.6rem;">
                <button type="button" class="m-btn m-btn-secondary" onclick="document.getElementById('modal-cubometro').remove()" style="flex:1;">
                    Cancelar
                </button>
                <button type="button" class="m-btn m-btn-primary" onclick="confirmarCubagemModal('${skuPadrao}')" style="flex:1;">
                    <span class="material-icons-round" style="font-size:1rem;">check</span> Aplicar
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(div);
    calcularCubagemModal();
};

window.calcularCubagemModal = function() {
    const comp = parseFloat(document.getElementById('cub-comp')?.value) || 0;
    const larg = parseFloat(document.getElementById('cub-larg')?.value) || 0;
    const alt  = parseFloat(document.getElementById('cub-alt')?.value) || 0;
    const peso = parseFloat(document.getElementById('cub-peso')?.value) || 0;

    const vol = +((comp / 100) * (larg / 100) * (alt / 100)).toFixed(4);
    const cubado = +(vol * 300).toFixed(2);
    const cobrado = +(Math.max(peso, cubado)).toFixed(2);

    const elVol = document.getElementById('cub-res-vol');
    const elCub = document.getElementById('cub-res-cubado');
    const elCob = document.getElementById('cub-res-cobrado');

    if (elVol) elVol.textContent = vol.toFixed(4) + ' m³';
    if (elCub) elCub.textContent = cubado.toFixed(2) + ' kg';
    if (elCob) elCob.textContent = cobrado.toFixed(2) + ' kg';
};

window.confirmarCubagemModal = function(sku) {
    const comp = parseFloat(document.getElementById('cub-comp')?.value) || 0;
    const larg = parseFloat(document.getElementById('cub-larg')?.value) || 0;
    const alt  = parseFloat(document.getElementById('cub-alt')?.value) || 0;
    const peso = parseFloat(document.getElementById('cub-peso')?.value) || 0;

    const sessao = (typeof ParreiraAuth !== 'undefined' && ParreiraAuth.getSessao) ? ParreiraAuth.getSessao() : {};
    const operador = sessao.nome || sessao.login || 'Operador';

    const cubData = {
        comprimentoCm: comp,
        larguraCm: larg,
        alturaCm: alt,
        pesoKg: peso,
        operador,
        dispositivo: 'myCUBI-50'
    };

    if (window.WmsOfflineQueue) {
        window.WmsOfflineQueue.enqueue('CUBAGEM', { sku: sku || 'VOLUME-GERAL', dados: cubData });
    } else if (window.WmsStore && window.WmsStore.registrarCubagem) {
        window.WmsStore.registrarCubagem(sku || 'VOLUME-GERAL', cubData).catch(() => {});
    }

    if (window.Feedback) window.Feedback.vibrateSuccess();
    showToast('Dimensões capturadas do myCUBI-50 com sucesso!', 'success');
    document.getElementById('modal-cubometro')?.remove();
};

window.salvarNovoRecebimento = async function() {
    const nf = window._recNovaNF;
    if (!nf) { showToast('Dados da NF não encontrados.', 'danger'); return; }
    const doca      = document.getElementById('cnov-doca')?.value;
    const placa     = document.getElementById('cnov-placa')?.value?.trim();
    const motorista = document.getElementById('cnov-motorista')?.value?.trim() || '';
    const volFis    = parseInt(document.getElementById('cnov-vol-fis')?.value);
    const condicao  = document.getElementById('cnov-condicao')?.value || 'OK';
    const obs       = document.getElementById('cnov-obs')?.value?.trim() || '';
    if (!doca)         { showToast('Selecione a Doca', 'warning'); return; }
    if (!placa)        { showToast('Informe a placa do veículo', 'warning'); return; }
    if (isNaN(volFis)) { showToast('Informe os volumes físicos!', 'warning'); return; }
    const btn = document.getElementById('cnov-btn');
    btn.disabled = true; btn.innerHTML = '<span class="material-icons-round" style="animation:spin 1s linear infinite;">sync</span> Salvando...';
    const sessao = (typeof ParreiraAuth !== 'undefined' && ParreiraAuth.getSessao) ? ParreiraAuth.getSessao() : {};
    const id = `REC-${Date.now()}`;
    const divergencia = condicao !== 'OK' ? {
        tipo: condicao,
        avariados: parseInt(document.getElementById('cnov-avariados')?.value)||0,
        faltantes: parseInt(document.getElementById('cnov-faltantes')?.value)||0,
        excesso:   parseInt(document.getElementById('cnov-excesso')?.value)||0,
        desc:      document.getElementById('cnov-desc')?.value || '',
        fotos:     window._confFotosBuffer || []
    } : null;
    const payload = {
        id, chaveNfe: window._recNovaNFChave || '', nfNumero: nf.numero, nfSerie: nf.serie || '1',
        fornecedor: nf.razaoSocialEmitente, cnpjFornecedor: nf.cnpjEmitente || '',
        empresaDestino: '', cnpjDestino: nf.cnpjDestinatario || '',
        doca, placa, motorista,
        volumesNF: nf.volumes || 0, volumesFisicos: volFis,
        condicaoCarga: condicao, observacoes: obs, divergenciaMacro: divergencia,
        itens: window._recNovaNF?.itens || [], pedidoCompra: window._recNovaNF?.pedidoCompra || '', status: 'CONFERENCIA_ITENS_PENDENTE',
        dataCheckin: new Date().toISOString(), dataConferenciaMacro: new Date().toISOString(),
        operadorLogin: sessao.login || '', operadorNome: sessao.nome || 'Operador'
    };
    try {
        await WmsStore.criarRecebimento(payload);
        await WmsProcedures.proc_confirmar_recebimento(payload);
        Feedback.beep('success'); Feedback.flash('success');
        showToast('✅ Recebimento confirmado!', 'success');
        if (window.updateHomeStats) updateHomeStats();
        setTimeout(() => navigateTo('home'), 1200);
    } catch(e) {
        showToast(e.message || 'Erro ao salvar.', 'danger');
        btn.disabled = false; btn.innerHTML = '<span class="material-icons-round">check_circle</span> Confirmar Recebimento';
    }
};

window.iniciarConferenciaFisica = async function(id) {
    window._confAtivoId    = id;
    window._confFotosBuffer = [];
    const r = await WmsStore.buscarRecebimento(id).catch(() => null);
    if (!r) { showToast('Recebimento não encontrado.', 'danger'); return; }
    window._confFisicoRec = r; // cache em memória para o formulário

    const container = document.getElementById('screen-conferir');

    const maxH = r.itens && r.itens.length > 3 ? '150px' : 'auto';
    const secaoItens = r.itens && r.itens.length > 0 ? `
        <div style="margin-top:.6rem;max-height:${maxH};overflow:auto;border-top:1px solid rgba(236,72,153,.2);padding-top:.5rem;">
            ${r.itens.map(i => `
            <div style="font-size:.75rem;display:flex;justify-content:space-between;padding:.2rem 0;">
                <span><span style="font-family:monospace;color:var(--text-secondary);">${i.sku}</span> ${i.descricao}</span>
                <strong>${i.quantidade} ${i.unidade || 'UN'}</strong>
            </div>`).join('')}
        </div>` : '';

    container.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
            <strong style="font-size:.95rem;color:#ec4899;">📦 Conferindo NF ${r.nfNumero}</strong>
            <button class="m-btn m-btn-outline" onclick="initConferirScreen(document.getElementById('screen-conferir'))"
                style="font-size:.75rem;padding:.3rem .65rem;">
                <span class="material-icons-round" style="font-size:.9rem;">arrow_back</span> Voltar
            </button>
        </div>

        <div style="background:rgba(236,72,153,.07);border:1px solid rgba(236,72,153,.2);border-radius:8px;padding:.85rem;margin-bottom:.5rem;">
            <div style="font-size:.82rem;display:flex;flex-direction:column;gap:.3rem;">
                <div><span style="color:var(--text-secondary);">Fornecedor:</span> <strong>${r.fornecedor}</strong></div>
            </div>
            ${secaoItens}
        </div>
        <div style="background:rgba(14,165,233,.07);border:1px solid rgba(14,165,233,.2);border-radius:8px;padding:.85rem;margin-bottom:1rem;">
            <div style="font-size:.65rem;font-weight:700;color:#0ea5e9;text-transform:uppercase;margin-bottom:.65rem;">🚛 Dados de Transporte</div>
            <div style="display:flex;flex-direction:column;gap:.5rem;">
                <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.2rem;">Doca *</label><select id="cconf-doca" class="m-input">${_docasHtml()}</select></div>
                <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.2rem;">Placa</label><input id="cconf-placa" class="m-input" value="${r.placa||''}" placeholder="AAA-0000" oninput="this.value=this.value.toUpperCase()"></div>
                <div><label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.2rem;">Motorista</label><input id="cconf-motorista" class="m-input" value="${r.motorista||''}" placeholder="Nome do motorista"></div>
            </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:.75rem;margin-bottom:1rem;">
            <div style="display:flex;gap:.5rem;">
                <div style="flex:1;">
                    <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Vol. NF</label>
                    <input type="number" id="cconf-vol-nf" class="m-input" value="${r.volumesNF || 0}" readonly style="background:rgba(0,0,0,.1);">
                </div>
                <div style="flex:1;">
                    <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Vol. Físico *</label>
                    <input id="cconf-vol-fis" type="number" class="m-input" min="0" placeholder="0" oninput="checkVolumeDivergencia(${r.volumesNF || 0})">
                </div>
            </div>
            <!-- Indicador de comparação de volumes -->
            <div id="cconf-vol-indicator" style="display:none;padding:.5rem .75rem;border-radius:8px;font-size:.82rem;font-weight:600;text-align:center;"></div>
            <div>
                <label style="font-size:.72rem;color:var(--text-secondary);display:block;margin-bottom:.25rem;">Condição da Carga *</label>
                <select id="cconf-condicao" class="m-input" onchange="toggleDivConf()">
                    <option value="OK">✅ OK — Carga íntegra</option>
                    <option value="FALTA">⚠️ Falta de Volumes</option>
                    <option value="AVARIA_PARCIAL">⚠️ Avaria Parcial</option>
                    <option value="AVARIA_TOTAL">🚨 Avaria Total</option>
                    <option value="EXCESSO">📦 Excesso de Volumes</option>
                    <option value="LACRE_ROMPIDO">🔓 Lacre Rompido</option>
                </select>
            </div>
        </div>

        <div id="cconf-div-bloco" style="display:none;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.3);border-radius:8px;padding:.85rem;margin-bottom:1rem;">
            <div style="display:flex;gap:.5rem;margin-bottom:.75rem;">
                <div style="flex:1;"><label style="font-size:.68rem;">Avariados</label><input id="cconf-avariados" type="number" class="m-input" value="0"></div>
                <div style="flex:1;"><label style="font-size:.68rem;">Faltantes</label><input id="cconf-faltantes" type="number" class="m-input" value="0"></div>
                <div style="flex:1;"><label style="font-size:.68rem;">Excesso</label><input id="cconf-excesso" type="number" class="m-input" value="0"></div>
            </div>
            <textarea id="cconf-desc" class="m-input" rows="2" placeholder="Descreva a avaria..."></textarea>
            
            <div style="margin-top:.5rem;">
                <label for="cconf-fotos" style="cursor:pointer;display:inline-flex;align-items:center;padding:.4rem .7rem;border:1px dashed var(--primary);border-radius:6px;font-size:.78rem;color:var(--primary);">
                    <span class="material-icons-round">add_a_photo</span> Adicionar Foto
                </label>
                <input id="cconf-fotos" type="file" accept="image/*" capture="environment" multiple style="display:none;" onchange="addFotoConf(this)">
                <div id="cconf-fotos-preview" style="display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.4rem;"></div>
            </div>
        </div>

        <button class="m-btn m-btn-success" id="cconf-btn" onclick="salvarConferenciaFisica()">
            <span class="material-icons-round">fact_check</span> Finalizar Conferência
        </button>
    `;
    // Pre-select doca if already set
    if (r.doca) {
        const docaSel = document.getElementById('cconf-doca');
        if (docaSel) docaSel.value = r.doca;
    }
};

window.toggleDivConf = function(prefix = 'cconf') {
    const cond = document.getElementById(`${prefix}-condicao`)?.value;
    const blocoDiv = document.getElementById(`${prefix}-div-bloco`);

    // Mostra/oculta o bloco de divergência
    blocoDiv.style.display = cond !== 'OK' ? 'block' : 'none';

    // Redistribuição inteligente de valores entre os campos
    const elFaltantes = document.getElementById(`${prefix}-faltantes`);
    const elAvariados = document.getElementById(`${prefix}-avariados`);
    const elExcesso   = document.getElementById(`${prefix}-excesso`);
    if (!elFaltantes || !elAvariados) return;

    const faltantes = parseInt(elFaltantes.value) || 0;
    const avariados = parseInt(elAvariados.value) || 0;

    if (cond === 'AVARIA_PARCIAL' || cond === 'AVARIA_TOTAL') {
        // Veio de FALTA? Migra faltantes → avariados
        if (faltantes > 0 && avariados === 0) {
            elAvariados.value = faltantes;
            elFaltantes.value = 0;
        }
        // Avaria total: zera excesso (semanticamente não faz sentido)
        if (cond === 'AVARIA_TOTAL' && elExcesso) elExcesso.value = 0;

    } else if (cond === 'FALTA') {
        // Veio de AVARIA? Migra avariados → faltantes
        if (avariados > 0 && faltantes === 0) {
            elFaltantes.value = avariados;
            elAvariados.value = 0;
        }
        if (elExcesso) elExcesso.value = 0;

    } else if (cond === 'EXCESSO') {
        // Excesso: zera faltantes e avariados
        elFaltantes.value = 0;
        elAvariados.value = 0;

    } else if (cond === 'LACRE_ROMPIDO') {
        // Lacre rompido: mantém os valores já preenchidos, não altera nada
    }
};

// v1.1 — Detecção automática de divergência por volume
window.checkVolumeDivergencia = function(volNF, prefix = 'cconf') {
    const input = document.getElementById(`${prefix}-vol-fis`);
    const indicator = document.getElementById(`${prefix}-vol-indicator`);
    const condicao = document.getElementById(`${prefix}-condicao`);
    if (!input || !indicator || !condicao) return;

    const volFis = parseInt(input.value);
    if (isNaN(volFis) || input.value === '') {
        indicator.style.display = 'none';
        return;
    }

    const diff = volFis - volNF;
    indicator.style.display = 'block';

    if (diff === 0) {
        // Volumes conferem
        indicator.style.background = 'rgba(16,185,129,.12)';
        indicator.style.color = '#10b981';
        indicator.style.border = '1px solid rgba(16,185,129,.3)';
        indicator.textContent = `✅ Volumes OK — ${volFis} vol. conferido(s) conforme NF`;
        condicao.value = 'OK';
        document.getElementById(`${prefix}-div-bloco`).style.display = 'none';

    } else if (diff < 0) {
        // Falta volumes
        const faltam = Math.abs(diff);
        indicator.style.background = 'rgba(239,68,68,.1)';
        indicator.style.color = '#ef4444';
        indicator.style.border = '1px solid rgba(239,68,68,.3)';
        indicator.textContent = `⚠️ FALTA — ${volFis} recebido(s) vs ${volNF} esperado(s) · Diferença: -${faltam} vol.`;
        condicao.value = 'FALTA';
        document.getElementById(`${prefix}-div-bloco`).style.display = 'block';
        // Pré-preenche campo Faltantes
        const fEl = document.getElementById(`${prefix}-faltantes`);
        if (fEl) fEl.value = faltam;
        const eEl = document.getElementById(`${prefix}-excesso`);
        if (eEl) eEl.value = 0;

    } else {
        // Excesso de volumes
        indicator.style.background = 'rgba(245,158,11,.1)';
        indicator.style.color = '#f59e0b';
        indicator.style.border = '1px solid rgba(245,158,11,.3)';
        indicator.textContent = `📦 EXCESSO — ${volFis} recebido(s) vs ${volNF} esperado(s) · Excesso: +${diff} vol.`;
        condicao.value = 'EXCESSO';
        document.getElementById(`${prefix}-div-bloco`).style.display = 'block';
        // Pré-preenche campo Excesso
        const eEl = document.getElementById(`${prefix}-excesso`);
        if (eEl) eEl.value = diff;
        const fEl = document.getElementById(`${prefix}-faltantes`);
        if (fEl) fEl.value = 0;
    }
};

window.addFotoConf = function(input) {
    Array.from(input.files).forEach(file => {
        if(window._confFotosBuffer.length >= 4) return;
        const reader = new FileReader();
        reader.onload = e => {
            window._confFotosBuffer.push(e.target.result);
            const div = document.createElement('div');
            div.innerHTML = `<img src="${e.target.result}" style="width:50px;height:50px;object-fit:cover;border-radius:5px;">`;
            document.getElementById('cconf-fotos-preview').appendChild(div);
        };
        reader.readAsDataURL(file);
    });
};

window.salvarConferenciaFisica = async function() {
    const volfis = parseInt(document.getElementById('cconf-vol-fis').value);
    if (isNaN(volfis)) { showToast('Informe os volumes físicos!', 'warning'); return; }

    const docaForm      = document.getElementById('cconf-doca')?.value || '';
    const placaForm     = document.getElementById('cconf-placa')?.value?.trim() || '';
    const motoristaForm = document.getElementById('cconf-motorista')?.value?.trim() || '';

    const update = {
        volumesFisicos:       volfis,
        condicaoCarga:        document.getElementById('cconf-condicao').value,
        dataConferenciaMacro: new Date().toISOString(),
        status:               'CONFERENCIA_ITENS_PENDENTE',
        ...(docaForm      && { doca: docaForm }),
        ...(placaForm     && { placa: placaForm }),
        ...(motoristaForm && { motorista: motoristaForm }),
    };

    if (update.condicaoCarga !== 'OK') {
        update.divergenciaMacro = {
            tipo:     update.condicaoCarga,
            avariados:parseInt(document.getElementById('cconf-avariados').value)||0,
            faltantes:parseInt(document.getElementById('cconf-faltantes').value)||0,
            excesso:  parseInt(document.getElementById('cconf-excesso').value)||0,
            desc:     document.getElementById('cconf-desc').value,
            fotos:    window._confFotosBuffer
        };
    }

    const btn = document.getElementById('cconf-btn');
    btn.disabled = true; btn.innerHTML = 'Processando...';

    try {
        await WmsStore.atualizarRecebimento(window._confAtivoId, update);

        // Notifica o ERP (Check-in/Recebimento de volumes na doca)
        const r = window._confFisicoRec || {};
        const user = JSON.parse(localStorage.getItem('logged_user') || '{}');
        const payload = {
            id:              r.id,
            chaveNfe:        r.chaveNfe || '',
            nfNumero:        r.nfNumero,
            nfSerie:         r.nfSerie || '1',
            fornecedor:      r.fornecedor,
            cnpjFornecedor:  r.cnpjFornecedor || '',
            empresaDestino:  r.empresaDestino || '',
            cnpjDestino:     r.cnpjDestino || '',
            pedidoCompra:    r.pedidoCompra || '',
            valorTotalNF:    r.valorTotalNF || 0,
            transportadora:  r.transportadora || '',
            doca:            docaForm      || r.doca || '',
            placa:           placaForm     || r.placa || '',
            motorista:       motoristaForm || r.motorista || '',
            volumesNF:       r.volumesNF || 0,
            volumesFisicos:  volfis,
            condicaoCarga:   update.condicaoCarga,
            observacoes:     r.observacoes || '',
            emailFornecedor: r.emailFornecedor || '',
            itens:           r.itens || [],
            operador:        user.name || user.login || 'Operador',
            dataConferencia: update.dataConferenciaMacro,
            _maxdataEntryId: r._maxdataEntryId || ''
        };
        await WmsProcedures.proc_confirmar_recebimento(payload);

        Feedback.beep('success'); Feedback.flash('success');
        showToast('Volumes confirmados! Iniciando conferência de itens.', 'success');
        if (window.updateHomeStats) updateHomeStats();
        setTimeout(() => navigateTo('home'), 1000);
    } catch(e) {
        showToast(e.message, 'danger');
        btn.disabled = false; btn.innerHTML = 'Finalizar Conferência';
    }
};

// ===================================
// 3. PARÂMETROS / CONFIGURAÇÕES (MOBILE - SUPERVISOR)
// ===================================

window.initWmsParamsScreen = function(container) {
    const cfg = window.getWmsConfig ? window.getWmsConfig() : JSON.parse(localStorage.getItem('wms_config') || '{}');
    const geral = cfg.geral || {};
    const pinSupervisor = cfg.seguranca?.pinSupervisor;
    
    container.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
            <strong style="font-size:.95rem;color:var(--primary);">⚙️ Parâmetros do WMS</strong>
            <button class="m-btn m-btn-outline" onclick="navigateTo('home')" style="font-size:.75rem;padding:.3rem .65rem;">
                <span class="material-icons-round" style="font-size:.9rem;">arrow_back</span>
            </button>
        </div>

        <div id="cfg-auth-container" style="background:#fff;border-radius:8px;padding:1rem;box-shadow:0 1px 3px rgba(0,0,0,.1);margin-bottom:1rem;">
            <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:.5rem;">Funções restritas. Digite o PIN do supervisor ou clique no botão para desbloquear (se não houver PIN configurado na plataforma).</p>
            <div style="display:flex;gap:.5rem;">
                <input id="cfg-pin-input" type="password" class="m-input" placeholder="PIN" style="flex:1;">
                <button class="m-btn m-btn-primary" onclick="window.unlockConfigMobile()">Desbloquear</button>
            </div>
            <div id="cfg-pin-feedback" style="color:#ef4444;font-size:.75rem;margin-top:.5rem;"></div>
        </div>

        <div id="cfg-panel" style="display:none;background:#fff;border-radius:8px;padding:1rem;box-shadow:0 1px 3px rgba(0,0,0,.1);">
            <div style="font-weight:600;font-size:.85rem;margin-bottom:.8rem;color:var(--text-primary);display:flex;align-items:center;gap:.3rem;">
                <span class="material-icons-round" style="font-size:1rem;color:var(--primary);">visibility_off</span>
                Contagem Cega
            </div>
            <p style="font-size:.75rem;color:var(--text-secondary);margin-bottom:1rem;">
                Se ativado, o operador de conferência não verá a quantidade esperada dos produtos.
            </p>
            
            <label class="switch" style="margin-bottom:1.5rem;display:inline-block;">
                <input id="cfg-blind-toggle" type="checkbox" ${geral.contagemCega !== false ? 'checked' : ''}>
                <span class="slider round"></span>
            </label>

            <button class="m-btn m-btn-success" onclick="window.saveConfigMobile()" style="width:100%;">
                <span class="material-icons-round">save</span> Salvar Alterações
            </button>
        </div>
    `;

    window.unlockConfigMobile = function() {
        const pinDigitado = document.getElementById('cfg-pin-input').value.trim();
        const cfg = window.getWmsConfig ? window.getWmsConfig() : JSON.parse(localStorage.getItem('wms_config') || '{}');
        const pinMaster = cfg.seguranca?.pinSupervisor;
        
        if (pinMaster && pinMaster !== pinDigitado) {
            document.getElementById('cfg-pin-feedback').textContent = 'PIN Incorreto.';
            return;
        }
        
        document.getElementById('cfg-auth-container').style.display = 'none';
        document.getElementById('cfg-panel').style.display = 'block';
    };

    window.saveConfigMobile = function() {
        const blind = document.getElementById('cfg-blind-toggle').checked;
        const cfg = window.getWmsConfig ? window.getWmsConfig() : JSON.parse(localStorage.getItem('wms_config') || '{}');
        if (!cfg.geral) cfg.geral = {};
        cfg.geral.contagemCega = blind;
        if (window.saveWmsConfig) {
            window.saveWmsConfig(cfg);
        } else {
            const suf = window.getBranchSuffix ? window.getBranchSuffix() : (window.getTenantSuffix ? window.getTenantSuffix() : '');
            localStorage.setItem('wms_config' + suf, JSON.stringify(cfg));
            localStorage.setItem('wms_config', JSON.stringify(cfg));
        }
        
        showToast('Configurações salvas.', 'success');
        setTimeout(() => navigateTo('home'), 1000);
    };
};
