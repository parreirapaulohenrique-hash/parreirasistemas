// =============================================================================
// wms-usuarios.js — Gerenciamento de Usuários do WMS (Multi-Tenant)
// Cadastro > Usuários
// =============================================================================

window.WmsUsuarios = (function () {

    // ─── RENDERIZAR VIEW DE USUÁRIOS ─────────────────────────────────────────
    async function renderView(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const sessao = ParreiraAuth.getSessao();
        if (!sessao) return;
        const tenantId = sessao.tenantId;

        container.innerHTML = `
            <div class="card" style="margin-bottom:1.5rem;">
                <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <h3 style="margin:0;">Usuários</h3>
                        <p style="margin:.25rem 0 0;font-size:.8rem;color:var(--text-secondary);">
                            ${sessao.tenantNome} — Gerenciamento de acessos
                        </p>
                    </div>
                    <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
                        <button id="btn-import-users-maxdata" class="btn btn-secondary" onclick="WmsUsuarios.importarMaxdata()">
                            <span class="material-icons-round" style="font-size:1rem;">sync</span>
                            Importar do MaxData
                        </button>
                        <button class="btn btn-primary" onclick="WmsUsuarios.abrirModalNovo()">
                            <span class="material-icons-round" style="font-size:1rem;">person_add</span>
                            Novo Usuário
                        </button>
                    </div>
                </div>
                <div class="card-body">
                    <div id="wms-usuarios-tabela">
                        <div style="text-align:center;padding:2rem;color:var(--text-secondary);">
                            <span class="material-icons-round" style="font-size:2rem;opacity:.4;">hourglass_top</span>
                            <p>Carregando usuários...</p>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Modal Usuário -->
            <div id="modal-usuario" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;
                background:rgba(0,0,0,.6);z-index:9000;align-items:center;justify-content:center;">
                <div class="card" style="width:min(480px,95vw);max-height:90vh;overflow-y:auto;">
                    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                        <h3 id="modal-usuario-titulo" style="margin:0;">Novo Usuário</h3>
                        <span class="material-icons-round" style="cursor:pointer;color:var(--text-secondary);"
                            onclick="WmsUsuarios.fecharModal()">close</span>
                    </div>
                    <div class="card-body" style="display:flex;flex-direction:column;gap:1rem;">
                        <input type="hidden" id="mu-uid">
                        <div>
                            <label class="form-label">Nome Completo *</label>
                            <input type="text" id="mu-nome" class="form-control" placeholder="João da Silva"
                                oninput="WmsUsuarios._autoLogin(this.value)">
                        </div>
                        <div id="mu-login-grupo">
                            <label class="form-label">Login * <span style="font-size:.75rem;color:var(--text-secondary);">(usado para acessar o sistema)</span></label>
                            <input type="text" id="mu-login" class="form-control" placeholder="joao.silva"
                                oninput="this.value=this.value.toLowerCase().replace(/[^a-z0-9._]/g,'')"
                                autocomplete="off" autocorrect="off" autocapitalize="off">
                        </div>
                        <div id="mu-senha-grupo">
                            <label class="form-label" id="mu-senha-label">Senha *</label>
                            <input type="password" id="mu-senha" class="form-control" placeholder="Mínimo 6 caracteres">
                        </div>
                        <div>
                            <label class="form-label">Perfil de Acesso *</label>
                            <select id="mu-role" class="form-control">
                                <option value="operator">Operador — Acesso ao Coletor</option>
                                <option value="supervisor">Supervisor — Coletor + Aprovações</option>
                                <option value="admin">Administrador — Acesso Total ao WMS</option>
                            </select>
                        </div>
                        <div>
                            <label class="form-label">PIN do Coletor <span style="font-size:.75rem;color:var(--text-secondary);">(4-6 dígitos, usado no WMS Coletor)</span></label>
                            <input type="password" id="mu-pin" class="form-control" maxlength="6" placeholder="Ex: 1234"
                                inputmode="numeric" pattern="[0-9]*">
                        </div>
                        <div>
                            <label class="form-label">ID MaxData (Conferente) <span style="font-size:.75rem;color:var(--text-secondary);">(preenchido ao importar do MaxData)</span></label>
                            <input type="number" id="mu-maxdata-id" class="form-control" placeholder="Ex: 12 — opcional">
                        </div>
                        <div>
                            <label class="form-label">Função Operacional (Coletor / Picking)</label>
                            <select id="mu-funcao-op" class="form-control">
                                <option value="geral">Geral (Todas as tarefas)</option>
                                <option value="estoquista">Estoquista (Coleta em Picking)</option>
                                <option value="empilhadeira">Operador de Empilhadeira (Pulmão / Caixa Master)</option>
                            </select>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
                            <div>
                                <label class="form-label">Filial Padrão (ao logar)</label>
                                <select id="mu-filial-padrao" class="form-control">
                                    <option value="">Padrão da Empresa</option>
                                </select>
                            </div>
                            <div>
                                <label class="form-label">Filiais Liberadas <span style="font-size:.7rem;color:var(--text-secondary);">(ex: 1, 5)</span></label>
                                <input type="text" id="mu-filiais-permitidas" class="form-control" placeholder="Vazio = Todas">
                            </div>
                        </div>
                        <div id="mu-ativo-grupo" style="display:flex;align-items:center;gap:.5rem;">
                            <input type="checkbox" id="mu-ativo" checked style="width:16px;height:16px;">
                            <label for="mu-ativo" style="margin:0;cursor:pointer;">Usuário ativo</label>
                        </div>
                        <div id="mu-erro" style="display:none;background:rgba(239,68,68,.1);color:#ef4444;
                            padding:.6rem .85rem;border-radius:6px;font-size:.82rem;"></div>
                        <div style="display:flex;gap:.75rem;justify-content:flex-end;margin-top:.5rem;">
                            <button class="btn btn-secondary" onclick="WmsUsuarios.fecharModal()">Cancelar</button>
                            <button class="btn btn-primary" id="mu-btn-salvar" onclick="WmsUsuarios.salvar()">
                                <span class="material-icons-round" style="font-size:1rem;">save</span> Salvar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        await _carregarTabela(tenantId);
    }

    // ─── TABELA DE USUÁRIOS ──────────────────────────────────────────────────
    async function _carregarTabela(tenantId) {
        const div = document.getElementById('wms-usuarios-tabela');
        if (!div) return;

        try {
            const usuarios = await ParreiraAuth.listarUsuarios(tenantId);
            const roleLabel = { operator: 'Operador', supervisor: 'Supervisor', admin: 'Administrador', master: 'Master' };
            const roleBadge = { operator: '#0ea5e9', supervisor: '#f59e0b', admin: '#10b981', master: '#a855f7' };

            if (usuarios.length === 0) {
                div.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-secondary);">
                    <span class="material-icons-round" style="font-size:2.5rem;opacity:.3;">group</span>
                    <p>Nenhum usuário cadastrado ainda.</p>
                </div>`;
                return;
            }

            div.innerHTML = `
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Nome</th>
                            <th>ID MaxData</th>
                            <th>Perfil</th>
                            <th>Filial</th>
                            <th>Função Op.</th>
                            <th>PIN Coletor</th>
                            <th>Status</th>
                            <th style="text-align:right;">Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${usuarios.map(u => `
                        <tr>
                            <td><strong>${u.nome}</strong></td>
                            <td style="font-family:monospace;font-size:.82rem;">${u.maxdataId ? `<span style="background:rgba(16,185,129,.12);color:#10b981;padding:2px 6px;border-radius:4px;font-weight:700;">#${u.maxdataId}</span>` : '—'}</td>
                            <td>
                                <span style="background:${roleBadge[u.role] || '#888'}22;color:${roleBadge[u.role] || '#888'};
                                    padding:.2rem .55rem;border-radius:4px;font-size:.75rem;font-weight:600;">
                                    ${roleLabel[u.role] || u.role}
                                </span>
                            </td>
                            <td style="font-size:.78rem;">${u.filialPadraoEmpId ? `emp ${u.filialPadraoEmpId}` : 'Empresa'}${Array.isArray(u.filiaisPermitidas) && u.filiaisPermitidas.length ? ` <span style="color:var(--text-secondary);">(${u.filiaisPermitidas.join(',')})</span>` : ''}</td>
                            <td style="font-size:.78rem;">${u.funcaoOperacional === 'empilhadeira' ? '🚜 Empilhadeira' : (u.funcaoOperacional === 'estoquista' ? '📦 Estoquista' : 'Geral')}</td>
                            <td style="font-family:monospace;font-size:.82rem;">${u.pin ? '••••' : '—'}</td>
                            <td>
                                <span style="font-size:.75rem;font-weight:600;color:${u.ativo ? '#10b981' : '#ef4444'};">
                                    ${u.ativo ? '● Ativo' : '● Inativo'}
                                </span>
                            </td>
                            <td style="text-align:right;">
                                <button class="btn btn-sm btn-secondary"
                                    onclick="WmsUsuarios.abrirModalEditar(decodeURIComponent('${encodeURIComponent(JSON.stringify(u))}'))"
                                    style="padding:.25rem .5rem;font-size:.75rem;">
                                    <span class="material-icons-round" style="font-size:.85rem;">edit</span>
                                </button>
                                ${u.ativo ? `<button class="btn btn-sm" onclick="WmsUsuarios.desativar('${u.id || u.login || u.uid}')"
                                    style="padding:.25rem .5rem;font-size:.75rem;background:rgba(239,68,68,.1);color:#ef4444;margin-left:.3rem;">
                                    <span class="material-icons-round" style="font-size:.85rem;">block</span>
                                </button>` : `<button class="btn btn-sm" onclick="WmsUsuarios.reativar('${u.id || u.login || u.uid}')"
                                    style="padding:.25rem .5rem;font-size:.75rem;background:rgba(16,185,129,.1);color:#10b981;margin-left:.3rem;">
                                    <span class="material-icons-round" style="font-size:.85rem;">check_circle</span>
                                </button>`}
                            </td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            `;
        } catch (e) {
            div.innerHTML = `<p style="color:#ef4444;">Erro ao carregar: ${e.message}</p>`;
        }
    }

    function _popularSelectFiliais(selectedEmpId) {
        const sel = document.getElementById('mu-filial-padrao');
        if (!sel) return;
        const filiais = (window.WmsFilial && window.WmsFilial.getFiliaisErp) ? window.WmsFilial.getFiliaisErp() : [];
        sel.innerHTML = `<option value="">Padrão da Empresa</option>` +
            filiais.map(f => `<option value="${f.empIdErp}" ${Number(selectedEmpId) === Number(f.empIdErp) ? 'selected' : ''}>${f.nome || f.codigo} (emp ${f.empIdErp})</option>`).join('');
    }

    // ─── MODAL NOVO ──────────────────────────────────────────────────────────
    function abrirModalNovo() {
        document.getElementById('modal-usuario-titulo').textContent = 'Novo Usuário';
        document.getElementById('mu-uid').value = '';
        document.getElementById('mu-nome').value = '';
        document.getElementById('mu-login').value = '';
        document.getElementById('mu-login').readOnly = false;
        document.getElementById('mu-login-grupo').style.display = 'block';
        document.getElementById('mu-senha').value = '';
        document.getElementById('mu-senha').placeholder = 'Mínimo 6 caracteres';
        const lblSenha = document.getElementById('mu-senha-label');
        if (lblSenha) lblSenha.textContent = 'Senha *';
        document.getElementById('mu-role').value = 'operator';
        document.getElementById('mu-pin').value = '';
        document.getElementById('mu-maxdata-id').value = '';
        if (document.getElementById('mu-funcao-op')) document.getElementById('mu-funcao-op').value = 'geral';
        _popularSelectFiliais('');
        if (document.getElementById('mu-filiais-permitidas')) document.getElementById('mu-filiais-permitidas').value = '';
        document.getElementById('mu-ativo').checked = true;
        document.getElementById('mu-senha-grupo').style.display = 'block';
        document.getElementById('mu-ativo-grupo').style.display = 'none';
        document.getElementById('mu-erro').style.display = 'none';
        document.getElementById('modal-usuario').style.display = 'flex';
    }

    // ─── MODAL EDITAR ────────────────────────────────────────────────────────
    function abrirModalEditar(jsonStr) {
        const u = JSON.parse(jsonStr);
        document.getElementById('modal-usuario-titulo').textContent = 'Editar Usuário';
        document.getElementById('mu-uid').value = u.uid || u.login || u.id;
        document.getElementById('mu-nome').value = u.nome;
        document.getElementById('mu-login').value = u.login || u.uid || u.id;
        document.getElementById('mu-login').readOnly = true; // Login não pode ser alterado
        document.getElementById('mu-login-grupo').style.display = 'block';
        document.getElementById('mu-role').value = u.role;
        document.getElementById('mu-pin').value = u.pin || '';
        document.getElementById('mu-maxdata-id').value = u.maxdataId || '';
        if (document.getElementById('mu-funcao-op')) document.getElementById('mu-funcao-op').value = u.funcaoOperacional || 'geral';
        _popularSelectFiliais(u.filialPadraoEmpId || '');
        if (document.getElementById('mu-filiais-permitidas')) {
            document.getElementById('mu-filiais-permitidas').value = Array.isArray(u.filiaisPermitidas) ? u.filiaisPermitidas.join(', ') : '';
        }
        document.getElementById('mu-ativo').checked = u.ativo;
        document.getElementById('mu-senha').value = '';
        document.getElementById('mu-senha').placeholder = 'Deixe em branco para manter a atual';
        const lblSenha = document.getElementById('mu-senha-label');
        if (lblSenha) lblSenha.textContent = 'Nova Senha (opcional)';
        document.getElementById('mu-senha-grupo').style.display = 'block';
        document.getElementById('mu-ativo-grupo').style.display = 'flex';
        document.getElementById('mu-erro').style.display = 'none';
        document.getElementById('modal-usuario').style.display = 'flex';
    }

    function fecharModal() {
        document.getElementById('modal-usuario').style.display = 'none';
    }

    // ─── Auto-gera login a partir do nome ────────────────────────────────────
    function _autoLogin(nome) {
        const loginEl = document.getElementById('mu-login');
        if (!loginEl || loginEl.readOnly) return;
        // Só preenche automaticamente se o usuário ainda não digitou manualmente
        const gerado = nome.toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // remove acentos
            .replace(/\s+/g, '.')                              // espaço → ponto
            .replace(/[^a-z0-9.]/g, '');                      // só letras/números/ponto
        loginEl.value = gerado;
    }

    // ─── SALVAR ──────────────────────────────────────────────────────────────
    async function salvar() {
        const uid   = document.getElementById('mu-uid').value;
        const nome  = document.getElementById('mu-nome').value.trim();
        const login = document.getElementById('mu-login').value.trim();
        const senha = document.getElementById('mu-senha').value;
        const role  = document.getElementById('mu-role').value;
        const pin   = document.getElementById('mu-pin').value.trim();
        const maxdataId = Number(document.getElementById('mu-maxdata-id')?.value || 0) || null;
        const funcaoOperacional = document.getElementById('mu-funcao-op')?.value || 'geral';
        const filialPadraoEmpId = Number(document.getElementById('mu-filial-padrao')?.value || 0) || null;
        const filiaisPermitidas = String(document.getElementById('mu-filiais-permitidas')?.value || '')
            .split(/[,;\s]+/)
            .map(x => Number(x.trim()))
            .filter(n => n > 0);
        const ativo = document.getElementById('mu-ativo').checked;

        const erroEl = document.getElementById('mu-erro');
        const btn    = document.getElementById('mu-btn-salvar');

        const showErro = (msg) => { erroEl.textContent = msg; erroEl.style.display = 'block'; };

        if (!nome)  return showErro('Informe o nome completo.');
        if (!login) return showErro('Informe o login do usuário.');
        if (!uid && !senha) return showErro('Informe uma senha para o novo usuário.');
        if (!uid && senha.length < 6) return showErro('A senha deve ter ao menos 6 caracteres.');

        btn.disabled = true;
        btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;animation:spin 1s linear infinite;">sync</span> Salvando...';
        erroEl.style.display = 'none';

        try {
            const sessao   = ParreiraAuth.getSessao();
            const tenantId = sessao.tenantId;

            if (!uid) {
                // CRIAR
                await ParreiraAuth.criarUsuario(tenantId, { nome, login, senha, role, pin, modulos: ['wms', 'wms-coletor'] });
                await ParreiraAuth.atualizarUsuario(tenantId, login.toLowerCase(), {
                    funcaoOperacional,
                    filialPadraoEmpId,
                    filiaisPermitidas,
                    modulos: ['wms', 'wms-coletor'],
                    ...(maxdataId ? { maxdataId } : {})
                });
            } else {
                // ATUALIZAR
                await ParreiraAuth.atualizarUsuario(tenantId, uid, {
                    nome, role, pin, ativo, funcaoOperacional,
                    filialPadraoEmpId,
                    filiaisPermitidas,
                    modulos: ['wms', 'wms-coletor'],
                    ...(senha ? { senha } : {}),
                    ...(maxdataId ? { maxdataId } : {})
                });
            }

            fecharModal();
            await _carregarTabela(tenantId);
        } catch (e) {
            showErro(e.message || 'Erro ao salvar usuário.');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;">save</span> Salvar';
        }
    }

    // ─── DESATIVAR / REATIVAR ────────────────────────────────────────────────
    async function desativar(uid) {
        if (!confirm('Desativar este usuário? Ele não conseguirá mais fazer login.')) return;
        const tenantId = ParreiraAuth.getTenantId();
        await ParreiraAuth.atualizarUsuario(tenantId, uid, { ativo: false });
        await _carregarTabela(tenantId);
    }

    async function reativar(uid) {
        const tenantId = ParreiraAuth.getTenantId();
        await ParreiraAuth.atualizarUsuario(tenantId, uid, { ativo: true });
        await _carregarTabela(tenantId);
    }

    /** Importa usuários do MaxData (GET /v2/users) preservando o mesmo ID numérico (maxdataId). */
    async function importarMaxdata() {
        const btn = document.getElementById('btn-import-users-maxdata');
        const origHtml = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons-round" style="font-size:1rem;animation:spin 1s linear infinite;">sync</span> Importando...'; }
        try {
            if (!window.WmsMaxdataAuth || typeof window.WmsMaxdataAuth.fetchUsers !== 'function') {
                throw new Error('Integração MaxData não carregada.');
            }
            const tenantId = ParreiraAuth.getTenantId();
            const [erpUsers, atuais] = await Promise.all([
                window.WmsMaxdataAuth.fetchUsers(),
                ParreiraAuth.listarUsuarios(tenantId)
            ]);
            if (!erpUsers.length) { alert('Nenhum usuário retornado pelo MaxData.'); return; }

            const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
            const mapByLogin = new Map(atuais.map(u => [String(u.login || u.id).toLowerCase(), u]));
            const mapByNome  = new Map(atuais.map(u => [norm(u.nome), u]));
            let novos = 0, atualizados = 0;

            for (const eu of erpUsers) {
                const maxId = Number(eu.id || eu.codigo || 0);
                if (!maxId) continue;
                const nome = String(eu.nome || eu.name || eu.usuario || `Usuário ${maxId}`).trim();
                const rawLogin = String(eu.login || eu.usuario || '').toLowerCase().replace(/[^a-z0-9._]/g, '');
                const login = rawLogin || norm(nome).replace(/\s+/g, '.').replace(/[^a-z0-9.]/g, '') || `user.${maxId}`;

                // Extrai filial padrão e filiais liberadas do MaxData quando presentes na API
                const empPadraoErp = Number(eu.empId ?? eu.empresaId ?? eu.filialId ?? eu.empIdPadrao ?? 0) || null;
                const rawEmpList = eu.empresas || eu.empIds || eu.filiais || eu.empresasPermitidas;
                const filiaisErp = Array.isArray(rawEmpList)
                    ? rawEmpList.map(x => Number(typeof x === 'object' ? (x.empId ?? x.id ?? x.empresaId) : x)).filter(n => n > 0)
                    : (empPadraoErp ? [empPadraoErp] : []);

                const existente = mapByLogin.get(login) || mapByNome.get(norm(nome));
                if (existente) {
                    const key = existente.id || existente.login || existente.uid;
                    const precisaModulo = !Array.isArray(existente.modulos) || !existente.modulos.includes('wms-coletor');
                    const updFilial = (empPadraoErp && !existente.filialPadraoEmpId) ? { filialPadraoEmpId: empPadraoErp } : {};
                    const updPermit = (filiaisErp.length && (!Array.isArray(existente.filiaisPermitidas) || !existente.filiaisPermitidas.length)) ? { filiaisPermitidas: filiaisErp } : {};
                    if (Number(existente.maxdataId || 0) !== maxId || precisaModulo || Object.keys(updFilial).length || Object.keys(updPermit).length) {
                        await ParreiraAuth.atualizarUsuario(tenantId, key, {
                            maxdataId: maxId,
                            modulos: Array.from(new Set([...(existente.modulos || []), 'wms', 'wms-coletor'])),
                            ...updFilial,
                            ...updPermit
                        });
                        atualizados++;
                    }
                } else {
                    const ativo = !(eu.desativado === true || eu.ativo === false);
                    if (!ativo) continue;
                    await ParreiraAuth.criarUsuario(tenantId, {
                        nome,
                        login,
                        senha: `max${maxId}123`,
                        role: 'operator',
                        pin: String(maxId).padStart(4, '0').slice(-4),
                        modulos: ['wms', 'wms-coletor']
                    });
                    await ParreiraAuth.atualizarUsuario(tenantId, login, {
                        maxdataId: maxId,
                        modulos: ['wms', 'wms-coletor'],
                        ...(empPadraoErp ? { filialPadraoEmpId: empPadraoErp } : {}),
                        ...(filiaisErp.length ? { filiaisPermitidas: filiaisErp } : {})
                    });
                    novos++;
                }
            }

            // Salva mapa rápido para lookup de conferidorId no Coletor/WMS
            localStorage.setItem('wms_maxdata_users_' + tenantId, JSON.stringify(
                erpUsers.map(u => ({ id: Number(u.id || u.codigo || 0), nome: u.nome || u.name || u.usuario || '', login: u.login || u.usuario || '' })).filter(u => u.id > 0)
            ));

            await _carregarTabela(tenantId);
            alert(`✅ Usuários MaxData sincronizados!\n• ${novos} novo(s) importado(s) (senha inicial: max<ID>123 / PIN: <ID>)\n• ${atualizados} existente(s) vinculado(s) ao ID do MaxData`);
        } catch (e) {
            alert('❌ Erro ao importar usuários do MaxData: ' + e.message);
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
        }
    }

    return { renderView, abrirModalNovo, abrirModalEditar, fecharModal, salvar, desativar, reativar, importarMaxdata, _autoLogin };
})();
