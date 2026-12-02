/* demanda-app.js — Controlador Principal | Inteligência de Demanda v1.1.0
 * Parreira Sistemas
 * Fase 2: salvarDemanda, filterDemandas, addItemGrade, clienteDropdown, toast
 */
"use strict";

const DemandaApp = (function () {

    // ── Mapeamento views → nav-item IDs ──────────────────────
    var _VIEWS = {
        // ── 1º GRUPO: COTAÇÕES ──
        captura: "nav-captura",
        lista: "nav-lista",
        pesquisa: "nav-pesquisa",
        concorrente: "nav-concorrente",
        orcamento: "nav-orcamento",

        // ── 2º GRUPO: ANÁLISE ESTOQUE (MaxData) ──
        "estoque-visao": "nav-estoque-visao",
        "estoque-abc": "nav-estoque-abc",
        "estoque-cobertura": "nav-estoque-cobertura",
        "estoque-sazonalidade": "nav-estoque-sazonalidade",
        produtosErp: "nav-produtos-erp",
        base: "nav-base",
        "estoque-import": "nav-estoque-import",

        // ── 3º GRUPO: AÇÕES GERENCIAIS ──
        "acoes-rupturas": "nav-acoes-rupturas",
        "acoes-excesso": "nav-acoes-excesso",
        "acoes-curvax": "nav-acoes-curvax",
        "acoes-devolucoes": "nav-acoes-devolucoes",

        // ── 4º GRUPO: COMPRAS ──
        "compras-start": "nav-compras-start",
        compras: "nav-compras",
        "compras-sugestao": "nav-compras-sugestao",
        "compras-fornecedores": "nav-compras-fornecedores",

        // ── 5º GRUPO: AÇÕES COMERCIAIS ──
        "comercial-positivacao": "nav-comercial-positivacao",
        "comercial-mix": "nav-comercial-mix",
        "comercial-recorrencia": "nav-comercial-recorrencia",
        "comercial-ticket": "nav-comercial-ticket",
        "comercial-churn": "nav-comercial-churn",
        "comercial-reativacao": "nav-comercial-reativacao",
        "comercial-vendedores": "nav-comercial-vendedores",

        // ── LEGADO & SISTEMA ──
        dashboard: "nav-dashboard",
        clientes: "nav-clientes",
        integracaoErp: "nav-integracaoErp"
    };

    // ── Estado global ─────────────────────────────────────────
    var _itens = [];      // Itens da demanda em andamento
    var _clienteAtual = null;
    var _concClientesCache = [];
    var _concClienteSelecionado = null;    // { id, nome, cnpj } | null
    var _sessao = null;    // Cache ParreiraAuth.getSessao()
    var _demandaAtual = null;    // { id, data, itens } — demanda aberta no modal de detalhe
    var _filtroItensDetalhe = "todos"; // filtro ativo na visualização do detalhe
    var _buscaTextoDetalhe = "";      // texto de busca na tabela de itens do detalhe
    var _erpInitialized = false;
    var _searchTimeout = null;
    var _filterAtual = "todas";
    var _filialRelatorio = Number(localStorage.getItem("demanda_filial_relatorio") || 0) || 0; // 0 = todas
    var _clientesCache = [];      // Lista de clientes para o dropdown
    var _importItensTemp = [];      // Itens parsed aguardando conferência
    var _excelItensTemp = [];      // Itens do Excel antes de confirmar

    // ════════════════════════════════════════════════════════
    // NAVEGAÇÃO DE VIEWS
    // ════════════════════════════════════════════════════════

    function switchView(v) {
        if (!_VIEWS[v]) { console.warn("[DemandaApp] View desconhecida:", v); return; }
        document.querySelectorAll("[id^='view-']").forEach(function (el) { el.style.display = "none"; });
        document.querySelectorAll(".nav-item").forEach(function (el) { el.classList.remove("active"); });
        var ve = document.getElementById("view-" + v); if (ve) ve.style.display = "";
        var ne = document.getElementById(_VIEWS[v]); if (ne) ne.classList.add("active");
        if (v === "integracaoErp") _initErpUI();
        if (v === "clientes") _initClientes();
        if (v === "lista") loadDemandasLista(_filterAtual);
        if (v === "dashboard") loadDashboard();
        if (v === "compras") loadFilaCompras();
        if (v === "orcamento") loadOrcamento();
        if (v === "concorrente") loadConcorrente();
        if (v === "produtosErp") loadProdutosErp();
        if (v === "base") loadBaseTecnica();

        // ── Inicializadores Analíticos (Grupos 2, 3, 4) ──
        if (v === "estoque-visao" && typeof initEstoqueVisao === "function") initEstoqueVisao();
        if (v === "estoque-abc" && typeof initEstoqueAbc === "function") initEstoqueAbc();
        if (v === "estoque-cobertura" && typeof initEstoqueCobertura === "function") initEstoqueCobertura();
        if (v === "estoque-sazonalidade" && typeof initEstoqueSazonalidade === "function") initEstoqueSazonalidade();
        if (v === "acoes-rupturas" && typeof initAcoesRupturas === "function") initAcoesRupturas();
        if (v === "acoes-excesso" && typeof initAcoesExcesso === "function") initAcoesExcesso();
        if (v === "acoes-curvax" && typeof initAcoesCurvaX === "function") initAcoesCurvaX();
        if (v === "acoes-devolucoes" && typeof initAcoesDevolucoes === "function") initAcoesDevolucoes();
        if (v === "compras-start" && typeof initComprasStart === "function") initComprasStart();
        if (v === "compras-sugestao" && typeof initComprasSugestao === "function") initComprasSugestao();
        if (v === "compras-fornecedores" && typeof initComprasFornecedores === "function") initComprasFornecedores();

        // ── Inicializadores Comerciais (Grupo 5) ──
        if (v === "comercial-positivacao" && typeof initComercialPositivacao === "function") initComercialPositivacao();
        if (v === "comercial-mix" && typeof initComercialMix === "function") initComercialMix();
        if (v === "comercial-recorrencia" && typeof initComercialRecorrencia === "function") initComercialRecorrencia();
        if (v === "comercial-ticket" && typeof initComercialTicket === "function") initComercialTicket();
        if (v === "comercial-churn" && typeof initComercialChurn === "function") initComercialChurn();
        if (v === "comercial-reativacao" && typeof initComercialReativacao === "function") initComercialReativacao();
        if (v === "comercial-vendedores" && typeof initComercialVendedores === "function") initComercialVendedores();
    }

    // ════════════════════════════════════════════════════════
    // ERP UI (Integração)
    // ════════════════════════════════════════════════════════

    function _initErpUI() {
        if (_erpInitialized) return;
        if (typeof ErpUI === "undefined") {
            var c = document.getElementById("erp-config-container");
            if (c) c.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--text-secondary)'><p>ErpUI nao carregado. Verifique os scripts.</p></div>";
            return;
        }
        ErpUI.init("demanda");
        _erpInitialized = true;
        console.log("[DemandaApp] ErpUI inicializado.");
    }

    function _initClientes() {
        if (typeof DemandaClientes === 'undefined') {
            var c = document.getElementById('view-clientes-content');
            if (c) c.innerHTML = '<p style="color:var(--text-secondary);padding:2rem">Módulo de clientes não carregado.</p>';
            return;
        }
        DemandaClientes.renderView('view-clientes-content');
    }

    // ════════════════════════════════════════════════════════
    // PESQUISA UNIVERSAL (coluna esquerda)
    // ════════════════════════════════════════════════════════

    // PESQUISA UNIVERSAL (coluna esquerda)
    // ════════════════════════════════════════════════════════

    var _ultimosResultadosBusca = [];

    function onSearchInput(value) {
        clearTimeout(_searchTimeout);
        var b = document.getElementById("searchClear");
        if (b) b.style.display = value.length > 0 ? "flex" : "none";
        var r = document.getElementById("searchResults");
        if (!r) return;
        var q = (value || "").trim();
        if (q.length < 2) {
            // Restaura placeholder
            r.innerHTML = "";
            var ph = document.getElementById("searchPlaceholder");
            if (ph) r.appendChild(ph);
            return;
        }
        _searchTimeout = setTimeout(function () {
            executarBuscaManual(q);
        }, 300);
    }

    function executarBuscaManualImediata(value) {
        clearTimeout(_searchTimeout);
        var q = (value || "").trim();
        if (q.length >= 2) {
            executarBuscaManual(q);
        }
    }

    function _badgeFilialHtml(filialNome, filialId) {
        var nome = String(filialNome || (filialId && window.DemandaFilial ? DemandaFilial.nome(filialId) : '') || '').trim();
        if (!nome) return '';
        var up = nome.toUpperCase();
        var cor = '#38bdf8';
        if (up.indexOf('REDEN') >= 0 || Number(filialId) === 5) cor = '#10b981';
        else if (up.indexOf('PALMAS') >= 0 || Number(filialId) === 2) cor = '#a78bfa';
        else if (up.indexOf('PORTO') >= 0 || Number(filialId) === 3) cor = '#f59e0b';
        return "<span style='font-size:.66rem;font-weight:700;padding:1px 6px;border-radius:4px;background:" + cor + "22;color:" + cor + ";border:1px solid " + cor + "55;white-space:nowrap'>🏢 " + _esc(nome) + "</span>";
    }

    function executarBuscaManual(q) {
        var r = document.getElementById("searchResults");
        if (!r) return;

        r.innerHTML = "<div class='search-loading'>" +
            "<span class='material-icons-round spin' style='font-size:1.6rem;color:var(--primary-color)'>sync</span>" +
            "<span>Buscando \"<strong>" + _esc(q) + "</strong>\" em todas as filiais e fornecedores...</span>" +
            "</div>";

        if (typeof DemandaSearch === "undefined" || typeof DemandaSearch.search !== "function") {
            r.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--accent-danger)'>" +
                "<p style='font-weight:600'>Motor de busca DemandaSearch não carregado.</p>" +
                "</div>";
            return;
        }

        var filId = (typeof window !== "undefined" && window.DemandaFilial) ? window.DemandaFilial.atual() : 1;
        DemandaSearch.search(q, { filialId: filId, limit: 60 })
            .then(function (resultados) {
                if (!resultados || resultados.length === 0) {
                    r.innerHTML = "<div style='padding:2.5rem 1.5rem;text-align:center;color:var(--text-secondary)'>" +
                        "<span class='material-icons-round' style='font-size:2.8rem;opacity:.35'>search_off</span>" +
                        "<h4 style='margin-top:.6rem;font-size:1rem;font-weight:600;color:var(--text-primary)'>Nenhum produto encontrado</h4>" +
                        "<p style='font-size:.82rem;opacity:.75;margin-top:.3rem;max-width:320px;margin-left:auto;margin-right:auto;line-height:1.4'>" +
                        "Não encontramos resultados para \"<strong>" + _esc(q) + "</strong>\" no ERP ou catálogo." +
                        "</p>" +
                        "<div style='margin-top:1.2rem;display:flex;justify-content:center;gap:.6rem'>" +
                        "<button type='button' class='btn btn-secondary btn-sm' onclick='DemandaApp.adicionarItemManualBusca(\"" + _esc(q) + "\")'>" +
                        "<span class='material-icons-round' style='font-size:.9rem'>add_shopping_cart</span> " +
                        "Adicionar \"" + _esc(q) + "\" à cotação mesmo assim" +
                        "</button>" +
                        "</div>" +
                        "</div>";
                    return;
                }

                _ultimosResultadosBusca = resultados;

                var countHtml = "<div style='display:flex;justify-content:space-between;align-items:center;padding:.4rem .65rem;margin-bottom:.65rem;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.2);border-radius:6px;font-size:.78rem;color:#60a5fa'>" +
                    "<span><strong style='color:#fff'>" + resultados.length + "</strong> " + (resultados.length === 1 ? "opção encontrada" : "opções encontradas (filiais / fornecedores)") + "</span>" +
                    "<span style='font-size:.72rem;color:var(--text-secondary)'>Escolha a filial e fornecedor desejados</span>" +
                    "</div>";

                var cardsHtml = resultados.map(function (p, idx) {
                    var estq = Number(p.estoqueFilial != null ? p.estoqueFilial : (p.estoque != null ? p.estoque : (p.saldoEstoque || 0)));
                    var prc = Number(p.precoUnitario != null ? p.precoUnitario : (p.preco || p.valorVenda || 0));
                    var prcAtacado = Number(p.valorAtacado || 0);
                    var refP = p.referencia || p.codigoFab || p.erpCodigoFab || p.codigoErp || p.erpProdutoId || "?";
                    var descP = p.erpProdutoDesc || p.descricao || "Sem descrição";
                    var marcaP = p.fornecedor || p.fabricante || p.marca || "";
                    var filBadge = _badgeFilialHtml(p.filialEstoqueNome, p.filialEstoqueId);

                    var badgeEstq = estq > 0
                        ? "<span class='badge badge-stock'>🟢 Em Estoque (" + estq + " " + _esc(p.unidade || "UN") + ")</span>"
                        : "<span class='badge badge-no-stock'>🟡 Sem Estoque (0 " + _esc(p.unidade || "UN") + ")</span>";

                    var matchTxt = (p.tipoMatch === "exato" || p.tipoMatch === "fab_exato" || (p.score && p.score >= 98))
                        ? "✓ Exato"
                        : ((p.tipoMatch === "cross_ref" || p.tipoMatch === "similar") ? "🔄 Similar" : "📝 Catálogo");
                    var badgeMatch = "<span class='badge badge-erp'>" + matchTxt + "</span>";

                    var precoStr = prc > 0 ? "R$ " + prc.toFixed(2).replace(".", ",") : "";
                    var atacadoStr = (prcAtacado > 0 && Math.abs(prcAtacado - prc) > 0.01)
                        ? "<span style='font-size:.68rem;color:var(--text-secondary);display:block'>Atacado: R$ " + prcAtacado.toFixed(2).replace(".", ",") + "</span>"
                        : "";

                    return "<div class='product-card' onclick='DemandaApp.adicionarProdutoDoErp(" + idx + ")' title='Clique para adicionar esta opção à cotação'>" +
                        "<div class='product-thumb'><span class='material-icons-round'>build_circle</span></div>" +
                        "<div class='product-info'>" +
                        "<div class='product-desc' title='" + _esc(descP) + "'>" + _esc(descP) + "</div>" +
                        "<div class='product-meta'>" +
                        "<span class='product-ref'>" + _esc(refP) + "</span>" +
                        (p.codigoErp ? "<span style='font-size:.7rem;color:var(--text-secondary)'>Cód: <strong>" + _esc(p.codigoErp) + "</strong></span>" : "") +
                        (marcaP ? "<span class='product-maker' title='Fornecedor / Marca'>🏷️ " + _esc(marcaP) + "</span>" : "") +
                        "</div>" +
                        "<div class='product-badges' style='display:flex;flex-wrap:wrap;gap:.35rem;align-items:center'>" + filBadge + badgeEstq + badgeMatch + "</div>" +
                        "</div>" +
                        "<div style='display:flex;flex-direction:column;align-items:flex-end;gap:.35rem;flex-shrink:0'>" +
                        (precoStr ? "<span class='product-price'>" + precoStr + "</span>" + atacadoStr : "") +
                        "<button type='button' class='btn-add-item' onclick='event.stopPropagation(); DemandaApp.adicionarProdutoDoErp(" + idx + ")'>" +
                        "<span class='material-icons-round'>add</span> Adicionar" +
                        "</button>" +
                        "</div>" +
                        "</div>";
                }).join("");

                r.innerHTML = countHtml + cardsHtml;
            })
            .catch(function (err) {
                console.error("[DemandaApp] Erro na busca manual:", err);
                r.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--accent-danger)'>" +
                    "<span class='material-icons-round' style='font-size:2rem'>error_outline</span>" +
                    "<p style='margin-top:.5rem;font-size:.85rem'>Erro ao consultar produtos: " + _esc(err.message || String(err)) + "</p>" +
                    "<button type='button' class='btn btn-secondary btn-sm' style='margin-top:.75rem' onclick='DemandaApp.adicionarItemManualBusca(\"" + _esc(q) + "\")'>" +
                    "Adicionar \"" + _esc(q) + "\" manualmente" +
                    "</button>" +
                    "</div>";
            });
    }

    function clearSearch() {
        var i = document.getElementById("searchInput"); if (i) { i.value = ""; i.focus(); }
        var b = document.getElementById("searchClear"); if (b) b.style.display = "none";
        var r = document.getElementById("searchResults");
        if (r) {
            r.innerHTML = "";
            var ph = document.getElementById("searchPlaceholder");
            if (ph) r.appendChild(ph);
        }
    }

    function adicionarProdutoDoErp(idx) {
        if (!_ultimosResultadosBusca || !_ultimosResultadosBusca[idx]) return;
        var p = _ultimosResultadosBusca[idx];
        var estq = Number(p.estoqueFilial != null ? p.estoqueFilial : (p.estoque != null ? p.estoque : (p.saldoEstoque || 0)));
        var prc = Number(p.precoUnitario != null ? p.precoUnitario : (p.preco || p.valorVenda || 0));
        var refP = p.referencia || p.codigoFab || p.erpCodigoFab || p.codigoErp || p.erpProdutoId || "";
        var descP = p.erpProdutoDesc || p.descricao || "";
        var marcaP = p.fabricante || p.marca || "";

        var novoItem = {
            refOriginal: refP,
            descOriginal: descP,
            qtdeSolicitada: 1,
            erpProdutoId: String(p.erpProdutoId || p.codigoErp || ""),
            erpCodigoFab: refP,
            erpProdutoDesc: descP,
            fabricante: marcaP,
            filialEstoqueId: p.filialEstoqueId || (window.DemandaFilial ? DemandaFilial.atual() : 1),
            filialEstoqueNome: p.filialEstoqueNome || (window.DemandaFilial ? DemandaFilial.nome(p.filialEstoqueId || DemandaFilial.atual()) : "1.CTR MATRIZ"),
            _filialManual: !!p.filialEstoqueId,
            estoqueFilial: estq,
            precoUnitario: prc,
            preco: prc,
            status: estq > 0 ? "estoque_disponivel" : "sem_estoque"
        };

        var existente = _itens.find(function (it) {
            return novoItem.erpProdutoId && it.erpProdutoId === novoItem.erpProdutoId &&
                Number(it.filialEstoqueId || 1) === Number(novoItem.filialEstoqueId || 1);
        });

        if (existente) {
            existente.qtdeSolicitada = (existente.qtdeSolicitada || 1) + 1;
            _toast("Quantidade de " + refP + " (" + novoItem.filialEstoqueNome + ") aumentada para " + existente.qtdeSolicitada + "!", "info");
        } else {
            _itens.push(novoItem);
            _toast("Peça " + refP + " (" + novoItem.filialEstoqueNome + ") adicionada à cotação!", "success");
        }
        renderItens();
    }

    function adicionarItemManualBusca(ref) {
        if (!ref || !ref.trim()) return;
        var refTrim = ref.trim();
        _itens.push({
            refOriginal: refTrim,
            descOriginal: "",
            qtdeSolicitada: 1,
            status: "demanda_recebida"
        });
        renderItens();
        _toast("Item " + refTrim + " adicionado à cotação!", "info");
    }

    function selectSearchResult(id) {
        if (!_ultimosResultadosBusca) return;
        var idx = _ultimosResultadosBusca.findIndex(function (p) { return p.erpProdutoId === id || p.codigoErp === id || p.referencia === id; });
        if (idx >= 0) adicionarProdutoDoErp(idx);
    }

    // ════════════════════════════════════════════════════════
    // GRADE DE ENTRADA RÁPIDA (painel direito)
    // ════════════════════════════════════════════════════════

    function addItemGrade() {
        var refEl = document.getElementById("gradeRef");
        var qtdeEl = document.getElementById("gradeQtde");
        if (!refEl || !refEl.value.trim()) { if (refEl) refEl.focus(); return; }

        var ref = refEl.value.trim();
        var qtde = Math.max(1, parseInt((qtdeEl && qtdeEl.value) || "1", 10) || 1);

        _itens.push({ refOriginal: ref, descOriginal: "", qtdeSolicitada: qtde });
        renderItens();

        refEl.value = "";
        if (qtdeEl) qtdeEl.value = "1";
        refEl.focus();
        _toast("Item adicionado", "success");
    }

    function onGradeKeydown(ev) {
        if (ev.key === "Enter") { ev.preventDefault(); addItemGrade(); }
    }

    function removeItem(idx) {
        if (idx < 0 || idx >= _itens.length) return;
        _itens.splice(idx, 1);
        renderItens();
    }

    function renderItens() {
        var tbody = document.getElementById("itensTbody");
        var trEmpty = document.getElementById("trEmptyState");
        var thConc = document.getElementById("thPrecoConc");
        if (!tbody) return;

        var temPrecoConc = !!_concorrenteAtual || _itens.some(function (it) { return it.precoConcorrente != null && it.precoConcorrente > 0; });
        if (thConc) thConc.style.display = temPrecoConc ? "" : "none";

        if (_itens.length === 0) {
            tbody.innerHTML = "";
            if (trEmpty) tbody.appendChild(trEmpty);
            var ct = document.getElementById("demandaCodigoTopbar"); if (ct) ct.textContent = "";
            return;
        }

        var html = _itens.map(function (item, i) {
            var colConc = temPrecoConc
                ? "<td style='text-align:right'>" +
                "<input type='number' step='0.01' min='0' value='" + (item.precoConcorrente != null ? item.precoConcorrente : "") + "' placeholder='0,00' " +
                "style='background:transparent;border:none;border-bottom:1px dashed rgba(245,158,11,.5);color:#f59e0b;font-weight:700;width:75px;text-align:right;font-size:.82rem;padding:0 2px' " +
                "onchange=\"DemandaApp.updateItemPrecoConc(" + i + ", this.value)\" title='Preço Concorrente'>" +
                "</td>"
                : "";

            // v3.4.0: Vínculo e Desvinculação rápida direto na tabela de Cotação
            var refHtml = item.erpCodigoFab
                ? "<div style='display:flex;align-items:center;flex-wrap:wrap;gap:4px;'>" +
                "<span style='color:#10b981;font-weight:700'>" + _esc(item.erpCodigoFab) + "</span>" +
                (item.fabricante ? "<span style='font-size:.66rem;padding:1px 5px;border-radius:3px;background:rgba(148,163,184,.16);color:#cbd5e1;font-weight:600'>" + _esc(item.fabricante) + "</span>" : "") +
                "<button type='button' onclick='DemandaApp.desvincularItemCotacao(" + i + ")' title='Desvincular produto ERP' style='background:rgba(239,68,68,.12);border:none;border-radius:3px;color:#ef4444;cursor:pointer;padding:1px 5px;font-size:.68rem;font-weight:700;display:inline-flex;align-items:center;'>✕</button>" +
                "</div>" +
                (item.refOriginal && item.refOriginal !== item.erpCodigoFab ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary);font-weight:normal'>Orig: " + _esc(item.refOriginal) + "</span>" : "")
                : "<div><span style='font-weight:600'>" + _esc(item.refOriginal || "—") + "</span></div>" +
                "<button type='button' onclick='DemandaApp.buscarErpItemCotacao(" + i + ")' style='background:rgba(59,130,246,.12);border:1px dashed rgba(59,130,246,.4);border-radius:4px;padding:.12rem .4rem;color:#60a5fa;font-size:.68rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;margin-top:2px;'><span class='material-icons-round' style='font-size:.75rem'>search</span> Vincular ERP</button>";

            var descHtml = item.erpProdutoDesc
                ? "<span style='color:var(--text-primary);font-weight:500'>" + _esc(item.erpProdutoDesc) + "</span>" +
                (item.descOriginal && item.descOriginal !== item.erpProdutoDesc ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary)'>Orig: " + _esc(item.descOriginal) + "</span>" : "")
                : (_esc(item.descOriginal) || "—");

            var badgeStatus = "";
            var filCotBadge = (item.erpProdutoId && (item.filialEstoqueNome || item.filialEstoqueId))
                ? "<div style='margin-top:2px'>" + _badgeFilialHtml(item.filialEstoqueNome, item.filialEstoqueId) + "</div>"
                : "";
            if (item.status === "estoque_disponivel") {
                badgeStatus = "<span style='font-size:.72rem;padding:.15rem .5rem;border-radius:10px;background:rgba(16,185,129,.15);color:#10b981;font-weight:700'>🟢 Em Estoque (" + (item.estoqueFilial || 0) + ")</span>" + filCotBadge;
            } else if (item.status === "sem_estoque") {
                badgeStatus = "<span style='font-size:.72rem;padding:.15rem .5rem;border-radius:10px;background:rgba(239,68,68,.15);color:#ef4444;font-weight:700'>🟡 Sem Estoque</span>" + filCotBadge;
            } else {
                badgeStatus = "<span style='font-size:.72rem;padding:.15rem .5rem;border-radius:10px;background:rgba(99,102,241,.15);color:#6366f1'>Recebida</span>";
            }

            return "<tr>" +
                "<td style='color:var(--text-secondary);font-size:.8rem'>" + (i + 1) + "</td>" +
                "<td style='font-size:.83rem'>" + refHtml + "</td>" +
                "<td style='font-size:.8rem;color:var(--text-secondary)'>" + descHtml + "</td>" +
                "<td style='text-align:center;font-weight:700'>" + item.qtdeSolicitada + "</td>" +
                colConc +
                "<td>" + badgeStatus + "</td>" +
                "<td><button onclick='DemandaApp.removeItem(" + i + ")' title='Remover' " +
                "style='background:none;border:none;color:var(--accent-danger);cursor:pointer;padding:.2rem'>" +
                "<span class='material-icons-round' style='font-size:1rem'>close</span></button></td>" +
                "</tr>";
        }).join("");
        tbody.innerHTML = html;

        var ct = document.getElementById("demandaCodigoTopbar");
        if (ct) ct.textContent = "— " + _itens.length + (_itens.length === 1 ? " item" : " itens");
    }

    function updateItemPrecoConc(idx, val) {
        if (!_itens[idx]) return;
        var p = parseFloat(String(val).replace(',', '.'));
        _itens[idx].precoConcorrente = (!isNaN(p) && p > 0) ? p : null;
    }

    function limparDemanda(semConfirmar) {
        if (semConfirmar !== true && _itens.length > 0 && !confirm("Limpar TODA a cotação atual (" + _itens.length + " itens, cliente e concorrente)?")) return;
        _itens = [];
        _importItensTemp = [];
        _clienteAtual = null;
        _concorrenteAtual = null;
        var selC = document.getElementById("selectConcorrente"); if (selC) selC.value = "";
        var cl = document.getElementById("clienteLabel"); if (cl) cl.innerHTML = "Selecionar cliente <span style='color:var(--accent-danger);font-weight:bold;'>*</span>";
        var bxc = document.getElementById("btnClearCliente"); if (bxc) bxc.style.display = "none";
        var si = document.getElementById("selectOrigem"); if (si) si.value = "whatsapp";
        try { if (window.DemandaFilial) DemandaFilial.resetarAtual(); _renderSeletorFilial(); } catch (_) { }
        try { _limparRascunho(); } catch (_) { }
        renderItens();
    }

    // ════════════════════════════════════════════════════════
    // FILIAL DA COTAÇÃO (empresa MaxData)
    // ════════════════════════════════════════════════════════

    function _renderSeletorFilial(destacar) {
        var sel = document.getElementById("selFilialCotacao");
        if (!sel || !window.DemandaFilial) return;
        var escolhida = DemandaFilial.selecionada();
        sel.innerHTML = "<option value=''" + (!escolhida ? " selected" : "") + " disabled>Filial *</option>" +
            DemandaFilial.listar().map(function (f) {
                return "<option style='color:var(--text-primary)' value='" + f.empId + "'" + (f.empId === escolhida ? " selected" : "") + ">" + _esc(f.nome) + "</option>";
            }).join("");
        sel.style.borderColor = destacar ? "var(--accent-danger)" : (escolhida ? "rgba(16,185,129,.4)" : "rgba(239,68,68,.45)");
        sel.style.color = escolhida ? "var(--text-primary)" : "#ef4444";
    }

    function setFilialCotacao(v) {
        if (!window.DemandaFilial) return;
        DemandaFilial.definirAtual(v);
        DemandaFilial.definirPadraoUsuario(v); // última filial usada = padrão do Preço Concorrente
        _renderSeletorFilial();
        _atualizarPrecosItensFilial();
        _toast("Filial da cotação: " + DemandaFilial.nome(v), "info");
    }

    function definirFilialPadrao() {
        if (!window.DemandaFilial) return;
        DemandaFilial.definirPadraoUsuario(DemandaFilial.atual());
        _renderSeletorFilial();
        _toast("Filial padrão definida: " + DemandaFilial.nome(DemandaFilial.atual()), "success");
    }

    // Atualiza preço/estoque dos itens já vinculados conforme a filial da cotação
    function _atualizarPrecosItensFilial() {
        if (!window.DemandaFilial || !DemandaFilial.temDadosPorFilial()) return;
        var mudou = false;
        _itens.forEach(function (it) {
            if (!it.erpProdutoId || it._filialManual) return;
            var pf = DemandaFilial.preco(it.erpProdutoId);
            if (pf.exato && pf.v > 0 && it.precoUnitario !== pf.v) { it.precoUnitario = pf.v; mudou = true; }
            var ef = DemandaFilial.estoque(it.erpProdutoId);
            if (ef !== null && it.estoqueFilial !== ef) { it.estoqueFilial = ef; it.filialEstoqueId = DemandaFilial.atual(); it.filialEstoqueNome = DemandaFilial.nome(it.filialEstoqueId); mudou = true; }
        });
        if (mudou) renderItens();
    }

    // Define a filial pelo cadastro do cliente (1 filial = automático; várias = escolha manual)
    function _aplicarFilialCliente(cli) {
        if (!window.DemandaFilial) return;
        var fs = DemandaFilial.filiaisDoCliente(cli);
        if (fs.length === 1) {
            if (fs[0] !== DemandaFilial.selecionada()) {
                DemandaFilial.definirAtual(fs[0]);
                _renderSeletorFilial();
                _atualizarPrecosItensFilial();
                _toast("Filial definida pelo cadastro do cliente: " + DemandaFilial.nome(fs[0]), "info");
            }
        } else if (fs.length > 1) {
            if (fs.indexOf(DemandaFilial.atual()) < 0) {
                _renderSeletorFilial(true);
            }
            _toast("Cliente com cadastro em " + fs.length + " filiais (" + fs.map(DemandaFilial.nome).join(", ") + "). Confirme a filial da cotação.", "warning");
        }
    }

    // ════════════════════════════════════════════════════════
    // SELEÇÃO E GERENCIAMENTO DE CLIENTES
    // ════════════════════════════════════════════════════════

    var _todosClientesCache = null;   // Cache global normalizado em memória
    var _carregandoClientes = false;  // Flag de requisição assíncrona

    function _extrairClientesLocais() {
        var lista = [];
        var chaves = [
            "_erp_clients_maxdata", // sessionStorage
            "centralpecas_clients", // localStorage
            "clients",              // localStorage / sessionStorage
            "app_clients"
        ];

        // 1. Tenta sessionStorage (onde o MaxData salva)
        for (var i = 0; i < chaves.length; i++) {
            try {
                var s = sessionStorage.getItem(chaves[i]);
                if (s) {
                    var parsedS = JSON.parse(s);
                    if (Array.isArray(parsedS) && parsedS.length > 0) {
                        lista = parsedS;
                        break;
                    }
                }
            } catch (e) { }
        }

        // 2. Se não achou em sessionStorage, tenta localStorage
        if (!lista || lista.length === 0) {
            for (var j = 0; j < chaves.length; j++) {
                try {
                    var l = localStorage.getItem(chaves[j]);
                    if (l) {
                        var parsedL = JSON.parse(l);
                        if (Array.isArray(parsedL) && parsedL.length > 0) {
                            lista = parsedL;
                            break;
                        }
                    }
                } catch (e) { }
            }
        }

        // 3. Fallback para Utils.getStorage se disponível
        if ((!lista || lista.length === 0) && typeof Utils !== "undefined" && Utils.getStorage) {
            try {
                var u = Utils.getStorage("clients");
                if (Array.isArray(u) && u.length > 0) lista = u;
            } catch (e) { }
        }

        return _normalizarListaClientes(lista || []);
    }

    function _normalizarListaClientes(lista) {
        if (!Array.isArray(lista)) return [];
        var map = {};
        var resultado = [];
        for (var i = 0; i < lista.length; i++) {
            var c = lista[i];
            if (!c) continue;
            var nome = (c.nome || c.razaoSocial || c.nomeFantasia || c.cliente || "").toString().trim();
            if (!nome) continue;
            var doc = (c.cnpj || c.cpf || c.documento || "").toString().trim();
            var cod = (c.codigo || c.id || "").toString().trim();
            var chave = (cod ? "C:" + cod : "") + "|" + (doc ? "D:" + doc : "") + "|" + nome.toUpperCase();
            if (map[chave]) continue;
            map[chave] = true;

            resultado.push({
                id: c.id || cod || null,
                codigo: cod,
                nome: nome,
                razaoSocial: c.razaoSocial || nome,
                cnpj: doc,
                cpf: c.cpf || "",
                cidade: (c.cidade || "").toString().trim(),
                estado: (c.estado || c.uf || "").toString().trim(),
                telefone: (c.telefone || c.celular || "").toString().trim(),
                email: (c.email || "").toString().trim()
            });
        }
        return resultado;
    }

    async function _carregarClientesAsync(forcar) {
        if (!forcar && _todosClientesCache && _todosClientesCache.length > 0) {
            return _todosClientesCache;
        }

        // Carrega imediatamente do cache local para resposta instantânea
        var locais = _extrairClientesLocais();
        if (locais.length > 0) {
            _todosClientesCache = locais;
            _atualizarSugestoesClientesConcorrente();
        }

        if (_carregandoClientes) return _todosClientesCache || [];
        _carregandoClientes = true;

        try {
            var tenant = (_sessao && _sessao.tenantId) ? _sessao.tenantId : "centralpecas";
            var carregados = [];

            // A) Tenta DemandaClientes.listar() do Firestore
            if (typeof DemandaClientes !== "undefined" && DemandaClientes.listar) {
                try {
                    var dc = await DemandaClientes.listar(forcar);
                    if (Array.isArray(dc) && dc.length > 0) {
                        carregados = dc;
                    }
                } catch (e) { console.warn("[DemandaApp] DemandaClientes.listar:", e); }
            }

            // B) Tenta Firestore tenants/{tenant}/demanda/data/clientes
            if (carregados.length === 0 && typeof firebase !== "undefined" && firebase.firestore) {
                try {
                    var db = firebase.firestore();
                    var snap = await db.collection("tenants/" + tenant + "/demanda/data/clientes").limit(1000).get();
                    if (!snap.empty) {
                        carregados = snap.docs.map(function (d) {
                            var dt = d.data();
                            dt.id = d.id;
                            return dt;
                        });
                    }
                } catch (e) { console.warn("[DemandaApp] Firestore demanda/clientes:", e); }
            }

            // C) Tenta Firestore tenants/{tenant}/data/clients (chunks salvos pelo Maxdata)
            if (carregados.length === 0 && typeof firebase !== "undefined" && firebase.firestore) {
                try {
                    var db2 = firebase.firestore();
                    var docSnap = await db2.collection("tenants/" + tenant + "/data").doc("clients").get();
                    if (docSnap.exists) {
                        var dt2 = docSnap.data();
                        if (dt2 && Array.isArray(dt2.items) && dt2.items.length > 0) {
                            carregados = dt2.items;
                        }
                    }
                } catch (e) { console.warn("[DemandaApp] Firestore data/clients:", e); }
            }

            if (carregados.length > 0) {
                var normalizados = _normalizarListaClientes(carregados);
                if (normalizados.length > 0) {
                    _todosClientesCache = normalizados;
                    try {
                        sessionStorage.setItem("_erp_clients_maxdata", JSON.stringify(normalizados.slice(0, 1500)));
                        localStorage.setItem("centralpecas_clients", JSON.stringify(normalizados.slice(0, 500)));
                    } catch (e) { }
                }
            }
        } catch (err) {
            console.error("[DemandaApp] Erro ao sincronizar clientes:", err);
        } finally {
            _carregandoClientes = false;
            _atualizarSugestoesClientesConcorrente();
            // Se dropdown de cliente estiver aberto, atualiza lista
            var dd = document.getElementById("clienteDropdown");
            if (dd && dd.style.display === "block") {
                var inp = document.getElementById("clienteSearchInput");
                _renderClienteDropdownList(inp ? inp.value : "");
            }
        }

        return _todosClientesCache || [];
    }

    function toggleClienteDropdown() {
        var dd = document.getElementById("clienteDropdown");
        if (!dd) return;
        var open = dd.style.display === "block";
        dd.style.display = open ? "none" : "block";
        if (!open) {
            var inp = document.getElementById("clienteSearchInput");
            if (inp) { inp.value = ""; inp.focus(); }
            if (!_todosClientesCache || _todosClientesCache.length === 0) {
                _carregarClientesAsync();
            }
            _renderClienteDropdownList("");
        }
    }

    function searchCliente(q) { _renderClienteDropdownList(q); }

    function _renderClienteDropdownList(q) {
        var list = document.getElementById("clienteDropdownList");
        if (!list) return;

        var todos = (_todosClientesCache && _todosClientesCache.length > 0)
            ? _todosClientesCache
            : _extrairClientesLocais();

        if (todos.length === 0 && _carregandoClientes) {
            list.innerHTML = "<div style='padding:.75rem 1rem;color:var(--text-secondary);font-size:.82rem;display:flex;align-items:center;gap:.5rem'>" +
                "<span class='material-icons-round' style='font-size:1rem;animation:spin 1s linear infinite'>sync</span> Buscando clientes na base..." +
                "</div>";
            return;
        }

        var qTerm = (q || "").trim().toLowerCase();
        var filtrados = qTerm.length > 0
            ? todos.filter(function (c) {
                var hay = (c.nome + " " + (c.cnpj || "") + " " + (c.codigo || "") + " " + (c.cidade || "")).toLowerCase();
                return hay.indexOf(qTerm) >= 0;
            }).slice(0, 35)
            : todos.slice(0, 25);

        _clientesCache = filtrados;

        var htmlItens = "";
        if (filtrados.length === 0) {
            var msgVazio = todos.length === 0
                ? "Nenhum cliente sincronizado. <a href='javascript:void(0)' onclick='DemandaApp.switchView(\"integracaoErp\")' style='color:var(--accent-primary)'>Sincronizar no ERP</a>"
                : "Nenhum resultado para \"" + _esc(qTerm) + "\".";
            htmlItens = "<div style='padding:.75rem 1rem;color:var(--text-secondary);font-size:.82rem'>" + msgVazio + "</div>";
        } else {
            htmlItens = filtrados.map(function (c, i) {
                var nome = c.nome || "Cliente " + (i + 1);
                var detalhe = [c.cnpj || c.cpf || "", c.codigo ? "Cód: " + c.codigo : "", c.cidade || ""].filter(Boolean).join(" • ");
                return "<div class='client-dropdown-item' onclick='DemandaApp.selectClienteIdx(" + i + ")'>" +
                    "<strong>" + _esc(nome) + "</strong>" +
                    (detalhe ? "<span>" + _esc(detalhe) + "</span>" : "") +
                    "</div>";
            }).join("");
        }

        if (qTerm.length >= 2) {
            htmlItens += "<div class='client-dropdown-item' style='border-top:1px dashed var(--border-color);background:rgba(59,130,246,.08);color:var(--accent-primary);font-weight:600' onclick='DemandaApp.usarClienteAvulso(\"" + _escAttr(qTerm) + "\")'>" +
                "<span class='material-icons-round' style='font-size:.9rem;vertical-align:middle;margin-right:.3rem'>add_circle_outline</span>" +
                "Usar \"" + _esc(qTerm) + "\" como cliente" +
                "</div>";
        }

        list.innerHTML = htmlItens;
    }

    function selectClienteIdx(i) {
        if (i < 0 || i >= _clientesCache.length) return;
        var c = _clientesCache[i];
        _clienteAtual = { id: c.id || c.codigo || null, codigo: c.codigo || "", nome: c.nome || "", cnpj: c.cnpj || c.cpf || "", cidade: c.cidade || "", filiais: c.filiais || c.empIds || [] };
        var lbl = document.getElementById("clienteLabel");
        var btn = document.getElementById("btnSelectCliente");
        var btnClear = document.getElementById("btnClearCliente");
        if (lbl) lbl.textContent = _clienteAtual.nome;
        if (btn) { btn.classList.add("selected"); btn.style.borderColor = ""; }
        if (btnClear) btnClear.style.display = "inline-flex";
        var dd = document.getElementById("clienteDropdown");
        if (dd) dd.style.display = "none";
        _aplicarFilialCliente(_clienteAtual);
    }

    function usarClienteAvulso(nome) {
        if (!nome || !nome.trim()) return;
        var n = nome.trim();
        _clienteAtual = { id: null, codigo: "", nome: n, cnpj: "", cidade: "", avulso: true };
        var lbl = document.getElementById("clienteLabel");
        var btn = document.getElementById("btnSelectCliente");
        var btnClear = document.getElementById("btnClearCliente");
        if (lbl) lbl.textContent = n;
        if (btn) { btn.classList.add("selected"); btn.style.borderColor = ""; }
        if (btnClear) btnClear.style.display = "inline-flex";
        var dd = document.getElementById("clienteDropdown");
        if (dd) dd.style.display = "none";
    }

    function onClienteSearchEnter(val) {
        if (_clientesCache && _clientesCache.length === 1) {
            selectClienteIdx(0);
        } else if (val && val.trim().length >= 2) {
            var exatoIdx = -1;
            for (var i = 0; i < (_clientesCache || []).length; i++) {
                if ((_clientesCache[i].nome || "").toLowerCase() === val.trim().toLowerCase()) {
                    exatoIdx = i; break;
                }
            }
            if (exatoIdx >= 0) selectClienteIdx(exatoIdx);
            else usarClienteAvulso(val);
        }
    }

    function limparClienteSelecionado(ev) {
        if (ev) ev.stopPropagation();
        _clienteAtual = null;
        var lbl = document.getElementById("clienteLabel");
        var btn = document.getElementById("btnSelectCliente");
        var btnClear = document.getElementById("btnClearCliente");
        if (lbl) lbl.innerHTML = "Selecionar cliente <span style='color:var(--accent-danger);font-weight:bold;'>*</span>";
        if (btn) { btn.classList.remove("selected"); btn.style.borderColor = ""; }
        if (btnClear) btnClear.style.display = "none";
        var dd = document.getElementById("clienteDropdown");
        if (dd) dd.style.display = "none";
    }

    function _getClientesLocalCache() {
        return (_todosClientesCache && _todosClientesCache.length > 0)
            ? _todosClientesCache
            : _extrairClientesLocais();
    }

    // ════════════════════════════════════════════════════════
    // IMPORTAÇÃO
    // ════════════════════════════════════════════════════════

    function _openModal(id) {
        var el = document.getElementById(id);
        if (el) {
            el.style.display = "flex";
            el.classList.add("open");
        }
    }

    function openImportModal(type) {
        if (type === "texto") {
            var ta = document.getElementById("textareaImport");
            if (ta && !ta.value.trim()) ta.value = "";
            _setModoTexto('texto');
            _atualizarContadorLinhasTexto();
            _openModal("modalTexto");
        } else if (type === "excel") {
            var fi = document.getElementById("excelFileInput"); if (fi) fi.value = "";
            var prev = document.getElementById("excelPreviewArea"); if (prev) { prev.style.display = "none"; prev.innerHTML = ""; }
            var btn = document.getElementById("btnConfirmExcel"); if (btn) btn.style.display = "none";
            var up = document.getElementById("excelUploadArea"); if (up) up.style.display = "";
            _openModal("modalExcel");
        } else if (type === "pdf") {
            _abrirImportPDF();
        } else if (type === "foto") {
            _abrirImportFoto();
        } else if (type === "johndeere") {
            var taJD = document.getElementById("jdTextarea"); if (taJD) taJD.value = "";
            var fiJD = document.getElementById("jdFileInput"); if (fiJD) fiJD.value = "";
            _setModoJDTab("upload");
            _openModal("modalJohnDeere");
        }
    }

    // ════════════════════════════════════════════════════════
    // IMPORT PDF (iframe nativo do browser)
    // ════════════════════════════════════════════════════════

    var _pdfBlobUrl = null;
    var _ultimoArquivoImportado = null; // v3.5.3: Preserva arquivo em memória para voltar sem perder dados

    function _setUltimoArquivo(obj) {
        _ultimoArquivoImportado = obj;
        _atualizarBannerArquivoAtivo();
    }

    function _atualizarBannerArquivoAtivo() {
        var el = document.getElementById("bannerArquivoAtivo");
        var nomeEl = document.getElementById("bannerNomeArquivo");
        if (!el) return;
        if (_ultimoArquivoImportado && (_ultimoArquivoImportado.file || _ultimoArquivoImportado.rows)) {
            el.style.display = "flex";
            if (nomeEl) nomeEl.textContent = _ultimoArquivoImportado.nome || "Documento";
        } else {
            el.style.display = "none";
        }
    }

    function retomarUltimoArquivo() {
        if (!_ultimoArquivoImportado) {
            _toast("Nenhum arquivo recente em memória.", "info");
            return;
        }
        var arq = _ultimoArquivoImportado;
        if (arq.rows && window.DemandaMapeador) {
            DemandaMapeador.abrir({
                rows: arq.rows,
                fonte: arq.fonte || "excel",
                nome: arq.nome || "Arquivo",
                file: arq.file,
                dataUrl: arq.dataUrl,
                estadoDemarcador: arq.estadoDemarcador,
                toast: _toast,
                onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); }
            });
        } else if (arq.file) {
            if (arq.fonte === "foto") _abrirImportFoto(arq.file);
            else if (arq.fonte === "pdf") _abrirImportPDF(arq.file);
            else if (arq.fonte === "excel") onExcelFileSelected(arq.file);
        }
    }

    function descartarUltimoArquivo() {
        _ultimoArquivoImportado = null;
        _atualizarBannerArquivoAtivo();
        _toast("Arquivo em memória descartado.", "info");
    }

    function _abrirImportPDF(fileParam) {
        function _processarPDF(file) {
            if (!file) return;

            _setUltimoArquivo({ file: file, nome: file.name || "Cotação PDF", fonte: "pdf" });
            // 1. Prioriza abertura no Demarcador Visual de Colunas (renderiza todas as páginas do PDF em canvas HD contínuo)
            _toast("Renderizando páginas do PDF para demarcação visual...", "info");
            (async function () {
                try {
                    if (window.DemandaImagemDemarcador && typeof DemandaPDF !== 'undefined') {
                        var rend = typeof DemandaPDF.renderizarTodasPaginasComoImagem === 'function'
                            ? await DemandaPDF.renderizarTodasPaginasComoImagem(file, 20)
                            : (typeof DemandaPDF.renderizarPaginaComoImagem === 'function' ? await DemandaPDF.renderizarPaginaComoImagem(file, 1) : null);
                        if (rend && rend.dataUrl) {
                            var paginasInfo = (rend.numPages && rend.numPages > 1) ? " (" + rend.numPages + " páginas)" : "";
                            DemandaImagemDemarcador.abrir({
                                file: file,
                                dataUrl: rend.dataUrl,
                                nome: (file.name || "Cotação PDF") + paginasInfo,
                                toast: _toast,
                                onVoltar: function () { openImportModal("pdf"); },
                                onConfirm: function (grade, estadoDemarcador) {
                                    if (window.DemandaMapeador) {
                                        DemandaMapeador.abrir({
                                            rows: grade,
                                            fonte: "pdf",
                                            _cb: _setUltimoArquivo({ file: file, nome: (file.name || "Cotação PDF") + paginasInfo, fonte: "pdf", rows: grade, estadoDemarcador: estadoDemarcador }),
                                            nome: (file.name || "Cotação PDF") + paginasInfo,
                                            file: file,
                                            dataUrl: rend.dataUrl,
                                            estadoDemarcador: estadoDemarcador,
                                            toast: _toast,
                                            onVoltar: function () {
                                                DemandaImagemDemarcador.abrir({
                                                    file: file,
                                                    dataUrl: rend.dataUrl,
                                                    cortesPct: estadoDemarcador ? estadoDemarcador.cortesPct : null,
                                                    yTopPct: estadoDemarcador ? estadoDemarcador.yTopPct : null,
                                                    yBottomPct: estadoDemarcador ? estadoDemarcador.yBottomPct : null,
                                                    nome: (file.name || "Cotação PDF") + paginasInfo,
                                                    toast: _toast,
                                                    onConfirm: function (novaGrade, novoEstado) {
                                                        DemandaMapeador.abrir({
                                                            rows: novaGrade,
                                                            fonte: "pdf",
                                                            nome: (file.name || "Cotação PDF") + paginasInfo,
                                                            file: file,
                                                            dataUrl: rend.dataUrl,
                                                            estadoDemarcador: novoEstado,
                                                            toast: _toast,
                                                            onConfirm: function (its) { _showConferencia(DemandaImport.validateItens(its)); }
                                                        });
                                                    }
                                                });
                                            },
                                            onConfirm: function (itens) {
                                                _showConferencia(DemandaImport.validateItens(itens));
                                            }
                                        });
                                    }
                                }
                            });
                            return;
                        }
                    }
                } catch (errRender) {
                    console.warn("[DemandaApp] Não foi possível renderizar imagem do PDF, tentando leitura textual:", errRender);
                }

                // 2. Fallback: Leitura tabular estruturada
                try {
                    if (window.DemandaMapeador && typeof DemandaPDF !== 'undefined' && typeof DemandaPDF.extrairGradePDF === 'function') {
                        var grade = await DemandaPDF.extrairGradePDF(file);
                        if (grade && grade.length) {
                            DemandaMapeador.abrir({
                                rows: grade,
                                fonte: "pdf",
                                nome: file.name || "Cotação PDF",
                                toast: _toast,
                                onConfirm: function (itens) {
                                    _showConferencia(DemandaImport.validateItens(itens));
                                },
                                onAutomatico: async function () {
                                    try {
                                        var itens = await DemandaPDF.parseCotacaoPDF(file);
                                        if (Array.isArray(itens) && itens.length > 0) {
                                            _showConferencia(DemandaImport.validateItens(itens));
                                        } else {
                                            _toast("Não foi possível extrair itens automaticamente.", "warning");
                                        }
                                    } catch (e) { _toast("Erro na extração: " + (e.message || e), "error"); }
                                }
                            });
                            return;
                        }
                    } else if (typeof DemandaPDF !== 'undefined' && typeof DemandaPDF.parseCotacaoPDF === 'function') {
                        var itens = await DemandaPDF.parseCotacaoPDF(file);
                        if (Array.isArray(itens) && itens.length > 0) {
                            var validados = typeof DemandaImport !== 'undefined' && typeof DemandaImport.validateItens === 'function'
                                ? DemandaImport.validateItens(itens)
                                : itens;
                            _showConferencia(validados);
                            _toast(itens.length + " item(ns) extraído(s) do PDF com sucesso!", "success");
                            return;
                        }
                    }
                } catch (err) {
                    console.warn("[DemandaApp] Falha na extração automática do PDF:", err);
                }

                // Fallback para PDFs escaneados / sem camada de texto selecionável
                if (_pdfBlobUrl) { try { URL.revokeObjectURL(_pdfBlobUrl); } catch (_) { } }
                _pdfBlobUrl = URL.createObjectURL(file);
                var modal = document.getElementById("modalImportPDF");
                var fname = document.getElementById("pdfFileName");
                var ta = document.getElementById("pdfTextoColar");
                var btn = document.getElementById("btnAbrirPdfNovaAba");
                if (!modal) { _toast("Modal PDF nao encontrado.", "error"); return; }
                if (fname) fname.textContent = file.name;
                if (ta) ta.value = "";
                if (btn) { btn.href = _pdfBlobUrl; }
                modal.style.display = "flex";
            })();
        }

        if (fileParam) {
            _processarPDF(fileParam);
            return;
        }

        var inp = document.createElement("input");
        inp.type = "file";
        inp.accept = ".pdf,application/pdf";
        inp.style.display = "none";
        document.body.appendChild(inp);
        inp.onchange = function () {
            var file = inp.files[0];
            document.body.removeChild(inp);
            _processarPDF(file);
        };
        inp.click();
    }

    function _fecharImportPDF() {
        var modal = document.getElementById("modalImportPDF");
        if (modal) modal.style.display = "none";
    }

    function _copiarDoPDF() {
        var ta = document.getElementById("pdfTextoColar");
        if (!ta || !ta.value.trim()) { _toast("Cole o texto do PDF antes de processar.", "warning"); return; }
        var texto = ta.value.trim();
        _fecharImportPDF();

        // Texto do PDF -> Assistente Texto em Colunas (Excel) / Mapeador
        if (window.DemandaTextoColunas) {
            DemandaTextoColunas.abrir({
                text: texto,
                nome: "Texto extraído do PDF",
                fonte: "pdf",
                toast: _toast,
                onConfirm: function (grade) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        rawText: texto,
                        fonte: "pdf",
                        nome: "Texto extraído do PDF",
                        toast: _toast,
                        onConfirm: function (itens) {
                            _showConferencia(DemandaImport.validateItens(itens));
                        },
                        onAutomatico: function () {
                            var itens = typeof DemandaImport !== 'undefined' && typeof DemandaImport.parseText === 'function'
                                ? DemandaImport.parseText(texto) : [];
                            if (itens && itens.length) _showConferencia(DemandaImport.validateItens(itens));
                        }
                    });
                }
            });
            return;
        }

        if (window.DemandaMapeador && typeof DemandaImport !== 'undefined' && typeof DemandaImport.textoParaGrade === "function") {
            var grade = DemandaImport.textoParaGrade(texto);
            if (grade && grade.length) {
                DemandaMapeador.abrir({
                    rows: grade,
                    rawText: texto,
                    fonte: "pdf",
                    nome: "Texto extraído do PDF",
                    toast: _toast,
                    onConfirm: function (itens) {
                        _showConferencia(DemandaImport.validateItens(itens));
                    },
                    onAutomatico: function () {
                        var itens = typeof DemandaImport !== 'undefined' && typeof DemandaImport.parseText === 'function'
                            ? DemandaImport.parseText(texto) : [];
                        if (itens && itens.length) _showConferencia(DemandaImport.validateItens(itens));
                    }
                });
                return;
            }
        }

        var itens = typeof DemandaImport !== 'undefined' && typeof DemandaImport.parseText === 'function'
            ? DemandaImport.parseText(texto)
            : [];
        if (!itens || itens.length === 0) {
            var taImport = document.getElementById("textareaImport");
            if (taImport) taImport.value = texto;
            _openModal("modalTexto");
            _toast("Texto carregado. Ajuste os dados e processe.", "info");
            return;
        }

        var validados = typeof DemandaImport !== 'undefined' && typeof DemandaImport.validateItens === 'function'
            ? DemandaImport.validateItens(itens)
            : itens;
        _showConferencia(validados);
        _toast(itens.length + " item(ns) identificados a partir do texto do PDF!", "success");
    }


    // ════════════════════════════════════════════════════════
    // IMPORT FOTO / PRINT (camera ou galeria + transcricao)
    // ════════════════════════════════════════════════════════

    function _abrirImportFoto(fileParam) {
        function _processarFoto(file) {
            if (!file) return;
            _setUltimoArquivo({ file: file, nome: file.name || "Foto / Print", fonte: "foto" });

            // Se o Demarcador de Imagem estiver disponível, abre diretamente a imagem para demarcação antes do OCR!
            if (window.DemandaImagemDemarcador) {
                DemandaImagemDemarcador.abrir({
                    file: file,
                    nome: file.name || "Foto / Print",
                    toast: _toast,
                    onVoltar: function () { openImportModal("foto"); },
                    onConfirm: function (grade, estadoDemarcador) {
                        DemandaMapeador.abrir({
                            rows: grade,
                            fonte: "foto",
                            _cb: _setUltimoArquivo({ file: file, nome: file.name || "Foto / Print", fonte: "foto", rows: grade, estadoDemarcador: estadoDemarcador }),
                            nome: file.name || "Foto / Print",
                            file: file,
                            dataUrl: estadoDemarcador ? estadoDemarcador.dataUrl : '',
                            estadoDemarcador: estadoDemarcador,
                            toast: _toast,
                            onVoltar: function () {
                                DemandaImagemDemarcador.abrir({
                                    file: file,
                                    dataUrl: estadoDemarcador ? estadoDemarcador.dataUrl : '',
                                    cortesPct: estadoDemarcador ? estadoDemarcador.cortesPct : null,
                                    yTopPct: estadoDemarcador ? estadoDemarcador.yTopPct : null,
                                    yBottomPct: estadoDemarcador ? estadoDemarcador.yBottomPct : null,
                                    nome: file.name || "Foto / Print",
                                    toast: _toast,
                                    onConfirm: function (novaGrade, novoEstado) {
                                        DemandaMapeador.abrir({
                                            rows: novaGrade,
                                            fonte: "foto",
                                            nome: file.name || "Foto / Print",
                                            file: file,
                                            dataUrl: novoEstado ? novoEstado.dataUrl : '',
                                            estadoDemarcador: novoEstado,
                                            toast: _toast,
                                            onConfirm: function (its) { _showConferencia(DemandaImport.validateItens(its)); }
                                        });
                                    }
                                });
                            },
                            onConfirm: function (itens) {
                                _showConferencia(DemandaImport.validateItens(itens));
                            }
                        });
                    }
                });
                return;
            }

            var modal = document.getElementById("modalImportFoto");
            var imgEl = document.getElementById("fotoPreview");
            var ta = document.getElementById("fotoTranscricao");
            var status = document.getElementById("fotoOcrStatus");
            var msg = document.getElementById("fotoOcrMsg");
            var pct = document.getElementById("fotoOcrPct");
            if (!modal || !imgEl) { _toast("Modal Foto nao encontrado.", "error"); return; }
            if (ta) { ta.value = ""; ta.placeholder = "Aguardando leitura OCR..."; }
            modal.style.display = "flex";
            if (status) { status.style.display = "flex"; }
            if (msg) msg.textContent = "Lendo imagem via OCR...";
            if (pct) pct.textContent = "";

            // Comprime imagem via Canvas (max 1600px / 0.85) para caber no limite da API OCR sem perder nitidez
            var reader = new FileReader();
            reader.onerror = function () { _toast("Erro ao ler arquivo.", "error"); };
            reader.onload = function (ev) {
                var dataUrl = ev.target.result;

                var iniciarOcr = function () {
                    var maxDim = 1600;
                    var w = imgEl.naturalWidth || 1200, h = imgEl.naturalHeight || 800;
                    var ratio = Math.min(maxDim / w, maxDim / h, 1);
                    var cv = document.createElement("canvas");
                    cv.width = Math.round(w * ratio);
                    cv.height = Math.round(h * ratio);
                    var ctx = cv.getContext("2d");
                    ctx.drawImage(imgEl, 0, 0, cv.width, cv.height);
                    var base64 = cv.toDataURL("image/jpeg", 0.85);

                    function tentarReconhecimento(engineTentativa) {
                        return fetch("/api/ocr", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ base64: base64, engine: engineTentativa })
                        }).then(function (r) { return r.json(); });
                    }

                    tentarReconhecimento("1").then(async function (data) {
                        var texto = (data && data.text ? data.text : "").trim();
                        var textoBruto = (data && data.rawText ? data.rawText : "").trim();
                        // Se retornou pouco texto no Engine 1, tenta automaticamente Engine 2
                        if (texto.length < 15) {
                            if (msg) msg.textContent = "Tentando motor OCR de alta sensibilidade...";
                            try {
                                var data2 = await tentarReconhecimento("2");
                                var texto2 = (data2 && data2.text ? data2.text : "").trim();
                                if (texto2.length > texto.length) {
                                    texto = texto2;
                                }
                            } catch (_) { }
                        }

                        if (status) status.style.display = "none";
                        if (ta) { ta.value = texto; }

                        if (texto.length > 5) {
                            // Envia para o Assistente estilo Excel de Texto em Colunas
                            if (window.DemandaTextoColunas) {
                                _fecharImportFoto();
                                DemandaTextoColunas.abrir({
                                    text: texto,
                                    nome: "Foto / Print (OCR)",
                                    fonte: "foto",
                                    toast: _toast,
                                    onConfirm: function (grade) {
                                        DemandaMapeador.abrir({
                                            rows: grade,
                                            rawText: texto,
                                            fonte: "foto",
                                            nome: "Foto / Print (OCR)",
                                            toast: _toast,
                                            onConfirm: function (itens) {
                                                _showConferencia(DemandaImport.validateItens(itens));
                                            },
                                            onAutomatico: function () {
                                                var parsed = DemandaImport.parseText(texto);
                                                var validados = DemandaImport.validateItens(parsed);
                                                if (validados.length === 0 && textoBruto && textoBruto !== texto) {
                                                    validados = DemandaImport.validateItens(DemandaImport.parseText(textoBruto));
                                                }
                                                if (validados.length > 0) {
                                                    _showConferencia(validados);
                                                } else {
                                                    var taImport = document.getElementById("textareaImport");
                                                    if (taImport) taImport.value = texto;
                                                    _openModal("modalTexto");
                                                }
                                            }
                                        });
                                    }
                                });
                                _toast("OCR concluído! Ajuste as colunas na Régua estilo Excel.", "info");
                                return;
                            } else if (window.DemandaMapeador && typeof DemandaImport !== "undefined" && typeof DemandaImport.textoParaGrade === "function") {
                                var grade = DemandaImport.textoParaGrade(texto);
                                if (grade && grade.length) {
                                    _fecharImportFoto();
                                    DemandaMapeador.abrir({
                                        rows: grade,
                                        rawText: texto,
                                        fonte: "foto",
                                        nome: "Foto / Print (OCR)",
                                        toast: _toast,
                                        onConfirm: function (itens) {
                                            _showConferencia(DemandaImport.validateItens(itens));
                                        },
                                        onAutomatico: function () {
                                            var parsed = DemandaImport.parseText(texto);
                                            var validados = DemandaImport.validateItens(parsed);
                                            if (validados.length === 0 && textoBruto && textoBruto !== texto) {
                                                validados = DemandaImport.validateItens(DemandaImport.parseText(textoBruto));
                                            }
                                            if (validados.length > 0) {
                                                _showConferencia(validados);
                                            } else {
                                                var taImport = document.getElementById("textareaImport");
                                                if (taImport) taImport.value = texto;
                                                _openModal("modalTexto");
                                            }
                                        }
                                    });
                                    _toast("OCR concluído! Ajuste as colunas no Mapeador.", "info");
                                    return;
                                }
                            }

                            // Fallback clássico
                            if (typeof DemandaImport !== "undefined") {
                                var parsed = DemandaImport.parseText(texto);
                                var validados = DemandaImport.validateItens(parsed);
                                if (validados.length === 0 && textoBruto && textoBruto !== texto) {
                                    validados = DemandaImport.validateItens(DemandaImport.parseText(textoBruto));
                                }
                                if (validados.length > 0) {
                                    _fecharImportFoto();
                                    _showConferencia(validados);
                                    _toast("\u2713 " + validados.length + " " + (validados.length === 1 ? "item" : "itens") + " reconhecidos do OCR!", "success");
                                    return;
                                }
                            }
                            // Se parser de tabela não achou linhas limpas, coloca no modal de texto com aviso
                            _fecharImportFoto();
                            var taImport = document.getElementById("textareaImport");
                            if (taImport) taImport.value = texto;
                            _openModal("modalTexto");
                            _toast("Texto extraído da foto! Revise as linhas e clique em Processar.", "info");
                        } else {
                            if (ta) { ta.placeholder = "OCR não encontrou texto nesta imagem. Cole ou digite manualmente acima."; }
                            _toast("Pouco texto detectado. Você pode colar ou digitar o texto no campo ao lado.", "warning");
                        }
                    }).catch(function (err) {
                        console.error("[OCR]", err);
                        if (status) status.style.display = "none";
                        if (ta) { ta.placeholder = "Falha no OCR. Cole ou digite o texto manualmente."; }
                        _toast("Falha OCR: " + (err.message || "verifique a conexao"), "error");
                    });
                };

                imgEl.onload = iniciarOcr;
                imgEl.onerror = function () { _toast("Imagem invalida.", "error"); };
                imgEl.src = dataUrl;
                if (imgEl.complete && imgEl.naturalWidth) {
                    iniciarOcr();
                }
            };
            reader.readAsDataURL(file);
        }

        if (fileParam) {
            _processarFoto(fileParam);
            return;
        }

        var inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.style.display = "none";
        document.body.appendChild(inp);
        inp.onchange = function () {
            var file = inp.files[0];
            document.body.removeChild(inp);
            _processarFoto(file);
        };
        inp.click();
    }
    function _fecharImportFoto() {
        var modal = document.getElementById("modalImportFoto");
        var img = document.getElementById("fotoPreview");
        var status = document.getElementById("fotoOcrStatus");
        // Limpa onerror ANTES de apagar src — evita toast falso "Imagem invalida"
        if (img) { img.onerror = null; img.onload = null; try { URL.revokeObjectURL(img.src); } catch (_) { } img.src = ""; }
        if (status) status.style.display = "none";
        if (modal) modal.style.display = "none";
    }

    function _processarFotoTranscricao() {
        var ta = document.getElementById("fotoTranscricao");
        if (!ta || !ta.value.trim()) { _toast("Aguarde o OCR ou edite o texto antes de processar.", "warning"); return; }
        var texto = ta.value.trim();
        _fecharImportFoto();

        // Envia para o Assistente estilo Excel de Texto em Colunas (ou Mapeador)
        if (window.DemandaTextoColunas) {
            DemandaTextoColunas.abrir({
                text: texto,
                nome: "Foto / Print (OCR)",
                fonte: "foto",
                toast: _toast,
                onConfirm: function (grade) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        rawText: texto,
                        fonte: "foto",
                        nome: "Foto / Print (OCR)",
                        toast: _toast,
                        onConfirm: function (itens) {
                            _showConferencia(DemandaImport.validateItens(itens));
                        },
                        onAutomatico: function () {
                            var parsed = DemandaImport.parseText(texto);
                            var validados = DemandaImport.validateItens(parsed);
                            if (validados.length > 0) _showConferencia(validados);
                        }
                    });
                }
            });
            return;
        }

        if (window.DemandaMapeador && typeof DemandaImport !== "undefined" && typeof DemandaImport.textoParaGrade === "function") {
            var grade = DemandaImport.textoParaGrade(texto);
            if (grade && grade.length) {
                DemandaMapeador.abrir({
                    rows: grade,
                    rawText: texto,
                    fonte: "foto",
                    nome: "Foto / Print (OCR)",
                    toast: _toast,
                    onConfirm: function (itens) {
                        _showConferencia(DemandaImport.validateItens(itens));
                    },
                    onAutomatico: function () {
                        var parsed = DemandaImport.parseText(texto);
                        var validados = DemandaImport.validateItens(parsed);
                        if (validados.length > 0) _showConferencia(validados);
                    }
                });
                return;
            }
        }

        if (typeof DemandaImport !== "undefined") {
            var parsed = DemandaImport.parseText(texto);
            var validados = DemandaImport.validateItens(parsed);
            if (validados.length > 0) {
                _showConferencia(validados);
                _toast("\u2713 " + validados.length + " " + (validados.length === 1 ? "item" : "itens") + " encontrados!", "success");
                return;
            }
        }
        // Fallback: abre modal de texto
        var taImport = document.getElementById("textareaImport");
        if (taImport) taImport.value = texto;
        _openModal("modalTexto");
        _toast("Texto carregado! Revise e clique em Processar.", "info");
    }

    // ════════════════════════════════════════════════════════
    // IMPORT JOHN DEERE (Carrinho de compras, Prints, PDF, Texto)
    // ════════════════════════════════════════════════════════
    function _setModoJDTab(tab) {
        var tabUp = document.getElementById("tabBtnJDUpload");
        var tabTx = document.getElementById("tabBtnJDTexto");
        var painelUp = document.getElementById("jdTabUpload");
        var painelTx = document.getElementById("jdTabTexto");
        if (tab === "texto") {
            if (tabUp) { tabUp.style.borderBottom = "2px solid transparent"; tabUp.style.color = "var(--text-secondary)"; tabUp.style.fontWeight = "600"; }
            if (tabTx) { tabTx.style.borderBottom = "2px solid #22c55e"; tabTx.style.color = "#22c55e"; tabTx.style.fontWeight = "700"; }
            if (painelUp) painelUp.style.display = "none";
            if (painelTx) painelTx.style.display = "block";
            var ta = document.getElementById("jdTextarea"); if (ta) ta.focus();
        } else {
            if (tabUp) { tabUp.style.borderBottom = "2px solid #22c55e"; tabUp.style.color = "#22c55e"; tabUp.style.fontWeight = "700"; }
            if (tabTx) { tabTx.style.borderBottom = "2px solid transparent"; tabTx.style.color = "var(--text-secondary)"; tabTx.style.fontWeight = "600"; }
            if (painelUp) painelUp.style.display = "block";
            if (painelTx) painelTx.style.display = "none";
        }
    }

    function onJohnDeereDrop(ev) {
        ev.preventDefault();
        var dt = ev.dataTransfer;
        if (dt && dt.files && dt.files.length) {
            onJohnDeereFileSelected(dt.files[0]);
        }
    }

    function onJohnDeereFileSelected(file) {
        if (!file) return;
        closeModal("modalJohnDeere");
        _setUltimoArquivo({ file: file, nome: file.name || "Carrinho John Deere", fonte: "johndeere" });

        var nomeLow = (file.name || "").toLowerCase();
        var ehImagem = (file.type && file.type.startsWith("image/")) || /\.(png|jpe?g|webp|bmp|gif)$/i.test(nomeLow);
        var ehPdf = file.type === "application/pdf" || nomeLow.endsWith(".pdf");

        // 1. Imagem: abre direto no Demarcador com Modo JD e calibração 78% / 22%
        if (ehImagem && window.DemandaImagemDemarcador) {
            DemandaImagemDemarcador.abrir({
                file: file,
                nome: file.name || "Print Carrinho John Deere",
                modoJD: true,
                cortesPct: [0.78],
                toast: _toast,
                onVoltar: function () { openImportModal("johndeere"); },
                onConfirm: function (grade, estadoDemarcador) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        fonte: "johndeere",
                        nome: file.name || "Carrinho John Deere",
                        file: file,
                        dataUrl: estadoDemarcador ? estadoDemarcador.dataUrl : '',
                        estadoDemarcador: estadoDemarcador,
                        toast: _toast,
                        onVoltar: function () {
                            DemandaImagemDemarcador.abrir({
                                file: file,
                                dataUrl: estadoDemarcador ? estadoDemarcador.dataUrl : '',
                                cortesPct: estadoDemarcador ? estadoDemarcador.cortesPct : [0.78],
                                modoJD: true,
                                yTopPct: estadoDemarcador ? estadoDemarcador.yTopPct : null,
                                yBottomPct: estadoDemarcador ? estadoDemarcador.yBottomPct : null,
                                nome: file.name || "Print Carrinho John Deere",
                                toast: _toast,
                                onConfirm: function (novaGrade, novoEstado) {
                                    DemandaMapeador.abrir({
                                        rows: novaGrade,
                                        fonte: "johndeere",
                                        nome: file.name || "Carrinho John Deere",
                                        file: file,
                                        dataUrl: novoEstado ? novoEstado.dataUrl : '',
                                        estadoDemarcador: novoEstado,
                                        toast: _toast,
                                        onConfirm: function (its) { _showConferencia(DemandaImport.validateItens(its)); }
                                    });
                                }
                            });
                        },
                        onConfirm: function (itens) {
                            _showConferencia(DemandaImport.validateItens(itens));
                        }
                    });
                }
            });
            return;
        }

        // 2. PDF John Deere: processa todas as páginas do PDF
        if (ehPdf) {
            _processarPDFJohnDeere(file);
            return;
        }

        // 3. Arquivo de texto (.txt, .csv) ou outro: tenta ler texto e chamar parseJohnDeere
        var reader = new FileReader();
        reader.onload = function (e) {
            var txt = (e.target.result || "").trim();
            if (txt && window.DemandaImport && typeof DemandaImport.parseJohnDeere === "function") {
                var grade = DemandaImport.parseJohnDeere(txt);
                if (grade && grade.length > 1) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        rawText: txt,
                        fonte: "johndeere",
                        nome: file.name || "Carrinho John Deere",
                        file: file,
                        toast: _toast,
                        onVoltar: function () { openImportModal("johndeere"); },
                        onConfirm: function (itens) {
                            _showConferencia(DemandaImport.validateItens(itens));
                        }
                    });
                    return;
                }
            }
            // Fallback para Excel/CSV padrão
            onExcelFileSelected(file);
        };
        reader.readAsText(file);
    }

    async function _processarPDFJohnDeere(file) {
        if (!file) return;
        closeModal("modalJohnDeere");
        _setUltimoArquivo({ file: file, nome: file.name || "Cotação John Deere PDF", fonte: "johndeere" });
        _toast("Lendo todas as páginas do PDF John Deere...", "info");

        // 1. Prioridade A: Tenta extração de texto nativo de TODAS as páginas
        try {
            if (typeof DemandaPDF !== 'undefined' && typeof DemandaPDF.extrairTextoTodasPaginas === 'function') {
                var res = await DemandaPDF.extrairTextoTodasPaginas(file);
                var fullText = (res && res.fullText ? res.fullText : '').trim();
                var numPages = (res && res.numPages) || 1;

                if (fullText.length > 30 && window.DemandaImport && typeof DemandaImport.parseJohnDeere === 'function') {
                    var grade = DemandaImport.parseJohnDeere(fullText);
                    if (grade && grade.length > 1) {
                        _setUltimoArquivo({
                            file: file,
                            nome: file.name || "Cotação John Deere PDF",
                            fonte: "johndeere",
                            rows: grade,
                            rawText: fullText
                        });
                        DemandaMapeador.abrir({
                            rows: grade,
                            rawText: fullText,
                            fonte: "johndeere",
                            nome: (file.name || "Cotação John Deere") + " (" + numPages + " pág.)",
                            file: file,
                            toast: _toast,
                            onVoltar: function () { openImportModal("johndeere"); },
                            onConfirm: function (itens) {
                                _showConferencia(DemandaImport.validateItens(itens));
                            }
                        });
                        _toast("✓ " + (grade.length - 1) + " produtos identificados em todas as " + numPages + " páginas do PDF!", "success");
                        return;
                    }
                }
            }
        } catch (errTexto) {
            console.warn("[DemandaApp] Falha na extração textual do PDF John Deere:", errTexto);
        }

        // 2. Prioridade B: Se for PDF escaneado (imagens), renderiza TODAS as páginas combinadas verticalmente
        try {
            if (window.DemandaImagemDemarcador && typeof DemandaPDF !== 'undefined' && typeof DemandaPDF.renderizarTodasPaginasComoImagem === 'function') {
                _toast("Renderizando todas as páginas do PDF para demarcação visual...", "info");
                var rend = await DemandaPDF.renderizarTodasPaginasComoImagem(file, 20);
                if (rend && rend.dataUrl) {
                    var paginasInfo = rend.numPages > 1 ? " (" + rend.numPages + " páginas)" : "";
                    DemandaImagemDemarcador.abrir({
                        file: file,
                        dataUrl: rend.dataUrl,
                        nome: (file.name || "PDF John Deere") + paginasInfo,
                        modoJD: true,
                        cortesPct: [0.78],
                        toast: _toast,
                        onVoltar: function () { openImportModal("johndeere"); },
                        onConfirm: function (grade, estadoDemarcador) {
                            DemandaMapeador.abrir({
                                rows: grade,
                                fonte: "johndeere",
                                nome: (file.name || "PDF John Deere") + paginasInfo,
                                file: file,
                                dataUrl: rend.dataUrl,
                                estadoDemarcador: estadoDemarcador,
                                toast: _toast,
                                onVoltar: function () {
                                    DemandaImagemDemarcador.abrir({
                                        file: file,
                                        dataUrl: rend.dataUrl,
                                        cortesPct: estadoDemarcador ? estadoDemarcador.cortesPct : [0.78],
                                        modoJD: true,
                                        yTopPct: estadoDemarcador ? estadoDemarcador.yTopPct : null,
                                        yBottomPct: estadoDemarcador ? estadoDemarcador.yBottomPct : null,
                                        nome: (file.name || "PDF John Deere") + paginasInfo,
                                        toast: _toast,
                                        onConfirm: function (novaGrade, novoEstado) {
                                            DemandaMapeador.abrir({
                                                rows: novaGrade,
                                                fonte: "johndeere",
                                                nome: (file.name || "PDF John Deere") + paginasInfo,
                                                file: file,
                                                dataUrl: novoEstado ? novoEstado.dataUrl : '',
                                                estadoDemarcador: novoEstado,
                                                toast: _toast,
                                                onConfirm: function (its) { _showConferencia(DemandaImport.validateItens(its)); }
                                            });
                                        }
                                    });
                                },
                                onConfirm: function (itens) {
                                    _showConferencia(DemandaImport.validateItens(itens));
                                }
                            });
                        }
                    });
                    return;
                }
            }
        } catch (errVisual) {
            console.warn("[DemandaApp] Falha na renderização visual do PDF John Deere:", errVisual);
        }

        // 3. Fallback genérico caso PDF.js falhe
        _abrirImportPDF(file);
    }

    function processarTextoJohnDeere() {
        var ta = document.getElementById("jdTextarea");
        if (!ta || !ta.value.trim()) {
            _toast("Cole o texto copiado do portal John Deere antes de processar.", "warning");
            return;
        }
        var texto = ta.value.trim();
        closeModal("modalJohnDeere");

        if (window.DemandaImport && typeof DemandaImport.parseJohnDeere === "function") {
            var grade = DemandaImport.parseJohnDeere(texto);
            if (grade && grade.length > 1) {
                _setUltimoArquivo({ nome: "Texto Carrinho John Deere", fonte: "johndeere", rows: grade, rawText: texto });
                DemandaMapeador.abrir({
                    rows: grade,
                    rawText: texto,
                    fonte: "johndeere",
                    nome: "Carrinho John Deere",
                    toast: _toast,
                    onVoltar: function () {
                        openImportModal("johndeere");
                        _setModoJDTab("texto");
                        var ta2 = document.getElementById("jdTextarea");
                        if (ta2) ta2.value = texto;
                    },
                    onConfirm: function (itens) {
                        _showConferencia(DemandaImport.validateItens(itens));
                    }
                });
                _toast((grade.length - 1) + " item(ns) identificados do John Deere! Revise as colunas.", "success");
                return;
            }
        }

        // Fallback: se não estruturou em grade JD, envia para o assistente de texto padrão
        var taTexto = document.getElementById("textareaImport");
        if (taTexto) taTexto.value = texto;
        openImportModal("texto");
        _toast("Não foi possível identificar o formato John Deere. Abrindo em Colar Texto padrão.", "info");
    }

    function closeModal(id) {
        var el = document.getElementById(id);
        if (el) {
            el.style.display = "none";
            el.classList.remove("open");
        }
        if (id === "modalDemandaDetalhe") {
            loadDemandasLista(_filterAtual);
        }
    }
    function addItemFromDetails() { closeModal("modalItemDetalhes"); }

    // ════════════════════════════════════════════════════════
    // IMPORTAÇÃO TEXTO / WHATSAPP (v3.5.6: Organização por Linha e Edição)
    // ════════════════════════════════════════════════════════

    var _modoTextoAtual = 'texto'; // 'texto' | 'linhas'

    function _setModoTexto(modo) {
        _modoTextoAtual = modo;
        var btnTexto = document.getElementById("txtTabModoTexto");
        var btnLinhas = document.getElementById("txtTabModoLinhas");
        var pTexto = document.getElementById("txtPainelTexto");
        var pLinhas = document.getElementById("txtPainelLinhas");

        if (modo === 'linhas') {
            if (btnTexto) { btnTexto.style.background = 'transparent'; btnTexto.style.color = '#94a3b8'; }
            if (btnLinhas) { btnLinhas.style.background = '#2563eb'; btnLinhas.style.color = '#fff'; }
            if (pTexto) pTexto.style.display = 'none';
            if (pLinhas) pLinhas.style.display = 'block';
            _renderizarListaLinhasTexto();
        } else {
            if (btnTexto) { btnTexto.style.background = '#2563eb'; btnTexto.style.color = '#fff'; }
            if (btnLinhas) { btnLinhas.style.background = 'transparent'; btnLinhas.style.color = '#94a3b8'; }
            if (pTexto) pTexto.style.display = 'block';
            if (pLinhas) pLinhas.style.display = 'none';
        }
        _atualizarContadorLinhasTexto();
    }

    function _atualizarContadorLinhasTexto() {
        var ta = document.getElementById("textareaImport");
        var raw = ta ? ta.value : '';
        var linhas = raw.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
        var badge = document.getElementById("txtQtdLinhasBadge");
        if (badge) badge.textContent = linhas.length;
        var info = document.getElementById("txtInfoLinhas");
        if (info) info.innerHTML = '<b style="color:#38bdf8">' + linhas.length + '</b> linha(s) detectada(s)';
    }

    function _renderizarListaLinhasTexto() {
        var container = document.getElementById("txtListaLinhasContainer");
        var ta = document.getElementById("textareaImport");
        if (!container || !ta) return;

        var raw = ta.value;
        var linhas = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

        container.innerHTML = '';
        if (linhas.length === 0) {
            container.innerHTML = '<div style="text-align:center;color:#64748b;padding:2rem;font-size:.85rem">Nenhuma linha de texto encontrada. Digite ou cole o texto acima ou clique em <b>+ Nova Linha</b>.</div>';
            _atualizarContadorLinhasTexto();
            return;
        }

        linhas.forEach(function (linha, idx) {
            var row = document.createElement('div');
            row.className = 'txt-linha-row';
            row.dataset.idx = idx;

            var num = document.createElement('span');
            num.className = 'txt-linha-num';
            num.textContent = '#' + (idx + 1);

            var input = document.createElement('input');
            input.type = 'text';
            input.className = 'txt-linha-input';
            input.value = linha;
            input.placeholder = 'Conteúdo da linha ' + (idx + 1) + '...';
            input.oninput = function () {
                _aoEditarLinhaInput(idx, this.value);
            };

            var btnDel = document.createElement('button');
            btnDel.type = 'button';
            btnDel.className = 'txt-linha-del';
            btnDel.innerHTML = '✕';
            btnDel.title = 'Excluir linha ' + (idx + 1);
            btnDel.onclick = function () {
                _excluirLinhaTexto(idx);
            };

            row.appendChild(num);
            row.appendChild(input);
            row.appendChild(btnDel);
            container.appendChild(row);
        });
        _atualizarContadorLinhasTexto();
    }

    function _aoEditarLinhaInput(idx, novoValor) {
        var ta = document.getElementById("textareaImport");
        if (!ta) return;
        var linhas = ta.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        if (idx >= 0 && idx < linhas.length) {
            linhas[idx] = novoValor;
            ta.value = linhas.join('\n');
            _atualizarContadorLinhasTexto();
        }
    }

    function _excluirLinhaTexto(idx) {
        var ta = document.getElementById("textareaImport");
        if (!ta) return;
        var linhas = ta.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        if (idx >= 0 && idx < linhas.length) {
            linhas.splice(idx, 1);
            ta.value = linhas.join('\n');
            _renderizarListaLinhasTexto();
            _toast('Linha ' + (idx + 1) + ' removida.', 'info');
        }
    }

    function _adicionarLinhaTexto() {
        var ta = document.getElementById("textareaImport");
        if (!ta) return;
        var linhas = ta.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        linhas.push('');
        ta.value = linhas.join('\n');
        _renderizarListaLinhasTexto();
        var container = document.getElementById("txtListaLinhasContainer");
        if (container) {
            var inputs = container.querySelectorAll('.txt-linha-input');
            if (inputs.length) {
                var last = inputs[inputs.length - 1];
                last.focus();
            }
        }
    }

    function _organizarTextoInteligente() {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) {
            _toast("Cole um texto antes de organizar.", "warning");
            return;
        }
        var raw = ta.value;
        var linhas = raw.split(/\r?\n/);
        var linhasTratadas = [];

        var reRuido = /^(bom dia|boa tarde|boa noite|ola|olá|opa|tudo bem|amigo|segue|segue a|segue lista|cotar|cotacao|cotação|favor|por favor|ve pra mim|vê pra mim|orcamento|orçamento|obrigado|valeu|att|grato|aguardo)[\s\.,!?:-]*$/i;
        var reWhatsAppHeader = /^(?:\[\d{1,2}:\d{2}(?::\d{2})?(?:,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]|\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}\s*-\s*)[^:]+:\s*/i;

        linhas.forEach(function (l) {
            var limpa = l.replace(reWhatsAppHeader, '').trim();
            if (!limpa) return;
            if (reRuido.test(limpa.toLowerCase())) return;

            var partes = [];
            if (limpa.includes(' / ') || (limpa.includes('/') && !/\d+\/\d+/.test(limpa))) {
                partes = limpa.split(/\s*\/\s*/);
            } else if (limpa.includes(';')) {
                partes = limpa.split(/\s*;\s*/);
            } else if (limpa.includes(' | ')) {
                partes = limpa.split(/\s*\|\s*/);
            } else if (/[•\*\-]\s+/.test(limpa) && (limpa.match(/[•\*\-]\s+/g) || []).length > 1) {
                partes = limpa.split(/\s*[•\*\-]\s+/);
            } else if (/\b\d+\s*[-–]\s+/.test(limpa) && (limpa.match(/\b\d+\s*[-–]\s+/g) || []).length > 1) {
                partes = limpa.split(/(?=\b\d+\s*[-–]\s+)/);
            } else if (limpa.includes(',') && (limpa.match(/,/g) || []).length >= 2 && /\d+\s+[A-Za-z]+/.test(limpa)) {
                partes = limpa.split(/\s*,\s*/);
            } else {
                partes = [limpa];
            }

            partes.forEach(function (p) {
                var item = p.trim()
                    .replace(/^[•\*\-\+]\s*/, '')
                    .replace(/^\d+[\.\)\-]\s*/, '')
                    .trim();
                if (item && item.length > 1 && !reRuido.test(item.toLowerCase())) {
                    linhasTratadas.push(item);
                }
            });
        });

        if (!linhasTratadas.length) {
            _toast("Nenhum item válido identificado no texto.", "warning");
            return;
        }

        ta.value = linhasTratadas.join('\n');
        _atualizarContadorLinhasTexto();
        if (_modoTextoAtual === 'linhas') _renderizarListaLinhasTexto();
        _toast(linhasTratadas.length + ' linha(s) organizada(s) com sucesso!', 'success');
    }

    function _quebrarTextoPor(sep) {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) return;
        var raw = ta.value;
        var partes = [];
        if (sep === '/') {
            partes = raw.split(/\s*\/\s*/);
        } else if (sep === ';') {
            partes = raw.split(/\s*;\s*/);
        } else if (sep === ',') {
            partes = raw.split(/\s*,\s*/);
        } else {
            partes = raw.split(sep);
        }
        var limpas = partes.map(function (p) { return p.trim(); }).filter(Boolean);
        ta.value = limpas.join('\n');
        _atualizarContadorLinhasTexto();
        if (_modoTextoAtual === 'linhas') _renderizarListaLinhasTexto();
        _toast('Texto quebrado por "' + sep + '" em ' + limpas.length + ' linha(s).', 'info');
    }

    function _limparWhatsAppTexto() {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) return;
        var linhas = ta.value.split(/\r?\n/);
        var reRuido = /^(bom dia|boa tarde|boa noite|ola|olá|opa|tudo bem|amigo|segue|segue a|cotar|favor|por favor|obrigado|valeu|att|grato)[\s\.,!?:-]*$/i;
        var reWhatsAppHeader = /^(?:\[\d{1,2}:\d{2}(?::\d{2})?(?:,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]|\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}\s*-\s*)[^:]+:\s*/i;

        var limpas = [];
        linhas.forEach(function (l) {
            var limpa = l.replace(reWhatsAppHeader, '').trim();
            if (limpa && !reRuido.test(limpa.toLowerCase())) {
                limpas.push(limpa);
            }
        });
        ta.value = limpas.join('\n');
        _atualizarContadorLinhasTexto();
        if (_modoTextoAtual === 'linhas') _renderizarListaLinhasTexto();
        _toast('Cabeçalhos de WhatsApp removidos.', 'info');
    }

    function _removerLinhasVaziasTexto() {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) return;
        var limpas = ta.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        ta.value = limpas.join('\n');
        _atualizarContadorLinhasTexto();
        if (_modoTextoAtual === 'linhas') _renderizarListaLinhasTexto();
        _toast('Linhas vazias removidas.', 'info');
    }

    function processImportTextoMapeador() {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) { _toast("Cole um texto antes de processar.", "error"); return; }
        var texto = ta.value;
        closeModal("modalTexto");
        if (window.DemandaTextoColunas) {
            DemandaTextoColunas.abrir({
                text: texto,
                fonte: "texto",
                nome: "Texto colado",
                toast: _toast,
                onConfirm: function (grade) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        rawText: texto,
                        fonte: "texto",
                        nome: "Texto colado",
                        toast: _toast,
                        onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); }
                    });
                }
            });
        } else if (window.DemandaMapeador) {
            var grade = DemandaImport.textoParaGrade(texto);
            DemandaMapeador.abrir({
                rows: grade,
                rawText: texto,
                fonte: "texto",
                nome: "Texto colado",
                toast: _toast,
                onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); }
            });
        }
    }

    function processImportTexto() {
        var ta = document.getElementById("textareaImport");
        if (!ta || !ta.value.trim()) { _toast("Cole um texto antes de processar.", "error"); return; }
        if (typeof DemandaImport === "undefined") { _toast("DemandaImport não disponível.", "error"); return; }
        var texto = ta.value;

        // 1. Tenta leitura inteligente direta de texto/WhatsApp
        var parsed = DemandaImport.parseText(texto);
        var validados = DemandaImport.validateItens(parsed);
        if (validados && validados.length > 0) {
            closeModal("modalTexto");
            _showConferencia(validados);
            return;
        }

        // 2. Se for texto em colunas tabuladas (ex: copiado de Excel ou grade com 2+ colunas)
        if (window.DemandaMapeador && typeof DemandaImport.textoParaGrade === "function") {
            var grade = DemandaImport.textoParaGrade(texto);
            if (grade.length && grade.some(function (r) { return r.length >= 2; })) {
                closeModal("modalTexto");
                DemandaMapeador.abrir({
                    rows: grade, rawText: texto, fonte: "texto", nome: "Texto colado", toast: _toast,
                    onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); }
                });
                return;
            }
        }

        // 3. Fallback: abre no assistente de colunas de texto
        if (window.DemandaTextoColunas && texto.trim().includes('\n')) {
            closeModal("modalTexto");
            DemandaTextoColunas.abrir({
                text: texto,
                fonte: "texto",
                nome: "Texto colado",
                toast: _toast,
                onConfirm: function (grade) {
                    DemandaMapeador.abrir({
                        rows: grade,
                        rawText: texto,
                        fonte: "texto",
                        nome: "Texto colado",
                        toast: _toast,
                        onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); }
                    });
                }
            });
            return;
        }

        _toast("Nenhum item reconhecido no texto. Use 'Organizar por Linha' ou 'Mapear em Colunas'.", "warning");
    }

    // ════════════════════════════════════════════════════════
    // IMPORTAÇÃO EXCEL / CSV
    // ════════════════════════════════════════════════════════

    function onExcelDrop(ev) {
        ev.preventDefault();
        var area = document.getElementById("excelUploadArea"); if (area) area.style.borderColor = "var(--border)";
        var file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (file) onExcelFileSelected(file);
    }

    function onExcelFileSelected(file) {
        if (!file) return;
        var fi = document.getElementById("excelFileInput");
        if (fi) fi.value = ""; // Limpa para permitir selecionar o mesmo arquivo novamente

        var area = document.getElementById("excelUploadArea");
        var prev = document.getElementById("excelPreviewArea");
        var nomeArq = (file.name || "").toLowerCase();

        // Se for PDF selecionado no modal geral, abre direto no Demarcador Visual de Colunas (independe do SheetJS)
        if (/\.pdf$/i.test(nomeArq)) {
            closeModal("modalExcel");
            if (area) area.style.display = "";
            if (prev) { prev.style.display = "none"; prev.innerHTML = ""; }
            _abrirImportPDF(file);
            return;
        }

        // Se for imagem selecionada no modal geral, abre direto no Demarcador Visual (independe do SheetJS)
        if (/\.(png|jpe?g|webp|bmp)$/i.test(nomeArq)) {
            closeModal("modalExcel");
            if (area) area.style.display = "";
            if (prev) { prev.style.display = "none"; prev.innerHTML = ""; }
            _abrirImportFoto(file);
            return;
        }

        if (typeof DemandaImport === "undefined") {
            _toast("Módulo de importação não carregado. Recarregue a página.", "error");
            return;
        }

        if (area) area.style.display = "none";
        if (prev) {
            prev.style.display = "";
            prev.innerHTML = "<div style='text-align:center;padding:1.5rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2rem'>sync</span>" +
                "<p style='margin-top:.5rem'>Lendo dados da planilha / arquivo...</p></div>";
        }

        _setUltimoArquivo({ file: file, nome: file.name, fonte: "excel" });
        // Excel/CSV/TXT -> Mapeador de Colunas (operador revisa o padrão antes de buscar os itens)
        if (window.DemandaMapeador && typeof DemandaImport.lerGradeArquivo === "function" && /\.(xlsx|xls|csv|txt)$/i.test(nomeArq)) {
            DemandaImport.lerGradeArquivo(file).then(function (rows) {
                closeModal("modalExcel");
                if (area) area.style.display = "";
                if (prev) { prev.style.display = "none"; prev.innerHTML = ""; }
                DemandaMapeador.abrir({
                    rows: rows, fonte: "excel", nome: file.name, file: file, toast: _toast,
                    _cb: _setUltimoArquivo({ file: file, nome: file.name, fonte: "excel", rows: rows }),
                    onVoltar: function () { openImportModal("excel"); },
                    onConfirm: function (itens) { _showConferencia(DemandaImport.validateItens(itens)); },
                    onAutomatico: function () {
                        DemandaImport.parseExcel(file).then(function (r) {
                            var its = (r && r.itens) || [];
                            if (!its.length) { _toast("Leitura automática não encontrou itens.", "warning"); return; }
                            _showConferencia(DemandaImport.validateItens(its));
                        }).catch(function (e) { _toast("Erro: " + (e.message || e), "error"); });
                    }
                });
            }).catch(function (err) {
                var msg = (err && err.message) ? err.message : String(err);
                _toast("Erro ao ler arquivo: " + msg, "error");
                if (prev) {
                    prev.style.display = "";
                    prev.innerHTML = "<div style='color:var(--accent-danger);padding:1rem;text-align:center;font-weight:600'>" +
                        "<span class='material-icons-round' style='vertical-align:middle;margin-right:4px'>error_outline</span>" +
                        _esc(msg) + "</div>";
                }
                if (area) area.style.display = "";
            });
            return;
        }

        if (prev) {
            prev.style.display = "";
            prev.innerHTML = "<div style='text-align:center;padding:1.5rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2rem'>sync</span>" +
                "<p style='margin-top:.5rem'>Extraindo itens do arquivo com inteligência...</p></div>";
        }

        var processPromise = (typeof DemandaImport.parseFile === "function")
            ? DemandaImport.parseFile(file)
            : DemandaImport.parseExcel(file).then(function (r) { return r.itens || []; });

        processPromise.then(function (itensExtraidos) {
            _excelItensTemp = Array.isArray(itensExtraidos) ? itensExtraidos : (itensExtraidos.itens || []);
            var validados = DemandaImport.validateItens(_excelItensTemp);
            var ok = validados.filter(function (i) { return !i._erros || i._erros.length === 0; }).length;
            var err = validados.length - ok;
            if (prev) prev.innerHTML =
                "<div style='padding:.75rem 1rem;background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.2);border-radius:8px;display:flex;gap:.75rem;align-items:center'>" +
                "<span class='material-icons-round' style='color:var(--accent-success);font-size:1.8rem;'>check_circle</span>" +
                "<div><strong>" + validados.length + " itens detectados com sucesso!</strong>" +
                (err > 0 ? " <span style='color:var(--accent-danger)'>(" + err + " requerem atenção)</span>" : "") +
                "<div style='font-size:.78rem;color:var(--text-secondary);margin-top:.15rem'>" + _esc(file.name) + "</div></div></div>";
            var btn = document.getElementById("btnConfirmExcel"); if (btn) btn.style.display = "";
        }).catch(function (err) {
            if (prev) prev.innerHTML = "<div style='color:var(--accent-danger);padding:1rem'>Erro ao extrair: " + _esc(err.message || err) + "</div>";
            var area2 = document.getElementById("excelUploadArea"); if (area2) area2.style.display = "";
        });
    }

    function confirmExcelImport() {
        if (_excelItensTemp.length === 0) { _toast("Nenhum item para importar.", "error"); return; }
        closeModal("modalExcel");
        _showConferencia(DemandaImport.validateItens(_excelItensTemp));
    }

    // ════════════════════════════════════════════════════════
    // MODAL DE CONFERÊNCIA — revisão antes de adicionar
    // ════════════════════════════════════════════════════════

    function _showConferencia(itens) {
        _importItensTemp = itens;
        var tbody = document.getElementById("conferenciaTbody");
        var stats = document.getElementById("conferenciaStats");
        var chkAll = document.getElementById("chkAllConf");
        if (!tbody) return;

        // Detecta se algum item veio com metadados de concorrente, cliente ou orçamento
        var concDetectado = "";
        var cliDetectado = "";
        var orcDetectado = "";
        for (var k = 0; k < itens.length; k++) {
            if (itens[k]._metaConcorrente && !concDetectado) concDetectado = itens[k]._metaConcorrente;
            if (itens[k]._metaCliente && !cliDetectado) cliDetectado = itens[k]._metaCliente;
            if (itens[k]._metaOrcamento && !orcDetectado) orcDetectado = itens[k]._metaOrcamento;
        }

        var selConf = document.getElementById("confSelectConcorrente");
        if (selConf) {
            _popularSelectsConcorrentes();
            if (concDetectado) {
                var exist = (_concorrentesCadastrados || []).find(function (c) {
                    var n1 = (c.nome || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    var n2 = concDetectado.toLowerCase().replace(/[^a-z0-9]/g, '');
                    return n1 === n2 || n1.indexOf(n2) >= 0 || n2.indexOf(n1) >= 0;
                });
                var concFinal = exist ? exist.nome : concDetectado;
                var optJaExiste = Array.from(selConf.options).some(function (o) { return o.value === concFinal; });
                if (!optJaExiste) {
                    var newOpt = document.createElement("option");
                    newOpt.value = concFinal;
                    newOpt.textContent = concFinal;
                    selConf.appendChild(newOpt);
                    var sel1 = document.getElementById("selectConcorrente");
                    if (sel1) {
                        var newOpt1 = document.createElement("option");
                        newOpt1.value = concFinal;
                        newOpt1.textContent = concFinal;
                        sel1.appendChild(newOpt1);
                    }
                }
            }
            // A origem do orçamento abre sempre como Cotação Própria (Central Peças)
            selConf.value = "";
            _concorrenteAtual = null;
            onConfConcorrenteChange("");
        }

        var badgeOrc = document.getElementById("confBadgeOrcamento");
        if (badgeOrc) {
            if (orcDetectado) {
                badgeOrc.style.display = "inline-block";
                badgeOrc.textContent = "Orçamento Concorrente: #" + orcDetectado;
            } else {
                badgeOrc.style.display = "none";
            }
        }

        // Se detectou cliente do cabeçalho do orçamento do concorrente e a cotação atual ainda não tem cliente selecionado
        if (cliDetectado && (!_clienteAtual || !_clienteAtual.nome)) {
            var todos = _getClientesLocalCache();
            var matchCli = todos.find(function (c) {
                return c.nome.toLowerCase().indexOf(cliDetectado.toLowerCase()) >= 0 ||
                    cliDetectado.toLowerCase().indexOf(c.nome.toLowerCase()) >= 0;
            });
            if (matchCli) {
                _clienteAtual = matchCli;
            } else {
                _clienteAtual = { id: null, nome: cliDetectado, cnpj: "" };
            }
            var lbl = document.getElementById("clienteLabel");
            if (lbl) lbl.textContent = _clienteAtual.nome;
            var btn = document.getElementById("btnSelectCliente");
            if (btn) btn.classList.add("selected");
            var btnClear = document.getElementById("btnClearCliente");
            if (btnClear) btnClear.style.display = "inline-block";
        }

    function _renderConfMatchHtml(item, i) {
        var m = item && item._match;
        if (!m) {
            return "<button type='button' onclick='event.stopPropagation(); DemandaApp.buscarErpConferenciaItem(" + i + ")' style='background:rgba(59,130,246,.1);border:1px dashed rgba(59,130,246,.35);border-radius:4px;padding:.12rem .4rem;color:#60a5fa;font-size:.69rem;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;'><span class='material-icons-round' style='font-size:.75rem'>search</span> Vincular Manualmente</button>";
        }

        var tlMap = {
            'cod_fab_exato': 'Exato',
            'cross_ref_exato': 'Cross-Ref',
            'prefixo_oem_removido': 'Prefixo OEM',
            'zeros_removidos': 'Sem Zeros',
            'ocr_letra_o_para_zero': 'OCR Corrigido',
            'ocr_letra_i_para_um': 'OCR Corrigido',
            'ocr_zero_para_c': 'OCR Corrigido',
            'rolamento_normativo': 'Rolamento',
            'cod_cnh_na_descricao': 'CNH Descrição',
            'codigo_na_descricao': 'Cód. Descrição',
            'dimensao_fixador': 'Dimensão',
            'concorrente_map': 'Concorrente',
            'ref_alternativa': 'Substituto',
            'manual_conferencia': 'Manual'
        };
        var matchBadgeTipo = m.tipoMatch ? (" <span style='font-size:.64rem;font-weight:700;padding:1px 5px;border-radius:3px;background:rgba(16,185,129,.22);color:#10b981;margin-left:3px'>[" + (tlMap[m.tipoMatch] || m.tipoMatch) + "]</span>") : "";
        var filBadge = _badgeFilialHtml(m.filialEstoqueNome, m.filialEstoqueId);
        var fornStr = (m.fornecedor || m.fabricante || m.marca) ? (" <span style='font-size:.66rem;padding:1px 5px;border-radius:3px;background:rgba(148,163,184,.18);color:#cbd5e1;font-weight:700'>🏷️ " + _esc(m.fornecedor || m.fabricante || m.marca) + "</span>") : "";

        var headerPill = "<div style='display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;width:100%;font-size:.72rem;background:rgba(16,185,129,.1);border:1px solid rgba(16,185,129,.25);border-radius:4px;padding:.2rem .42rem;color:#10b981'>" +
            "<span class='material-icons-round' style='font-size:.85rem'>" + (m.estoqueFilial > 0 ? "check_circle" : "inventory_2") + "</span>" +
            "<span><strong>" + _esc(m.erpCodigoFab || m.erpProdutoId) + "</strong>" + matchBadgeTipo + fornStr + " " + filBadge + " — " + _esc(m.erpProdutoDesc) + "</span>" +
            "<span style='margin-left:auto;color:" + (m.estoqueFilial > 0 ? "#10b981" : "#f59e0b") + ";font-weight:700;white-space:nowrap'>" +
            (m.estoqueFilial > 0 ? ("Estq: " + m.estoqueFilial + " un") : "Sem Estoque") +
            (m.precoUnitario > 0 ? (" · R$ " + m.precoUnitario.toFixed(2).replace(".", ",")) : "") +
            "</span>" +
            "<button type='button' onclick='event.stopPropagation(); DemandaApp.buscarErpConferenciaItem(" + i + ")' title='Comparar / buscar outra opção no ERP' style='background:rgba(59,130,246,.16);border:none;border-radius:3px;color:#60a5fa;cursor:pointer;padding:1px 5px;font-weight:700;font-size:.68rem;display:inline-flex;align-items:center;gap:2px'><span class='material-icons-round' style='font-size:.78rem'>compare_arrows</span> Outras</button>" +
            "<button type='button' onclick='event.stopPropagation(); DemandaApp.desvincularConferenciaItem(" + i + ")' title='Desvincular produto deste item' style='background:rgba(239,68,68,.15);border:none;border-radius:3px;color:#ef4444;cursor:pointer;padding:1px 5px;font-weight:700;font-size:.72rem;display:inline-flex;align-items:center;'>✕</button>" +
            "</div>";

        var opcoes = Array.isArray(item._matchOpcoes) ? item._matchOpcoes : [];
        var opcoesHtml = "";
        if (opcoes.length > 1) {
            opcoesHtml = "<div style='margin-top:4px;padding:4px 6px;background:rgba(15,23,42,.55);border:1px solid rgba(56,189,248,.22);border-radius:5px;width:100%;box-sizing:border-box'>" +
                "<div style='font-size:.66rem;color:#7dd3fc;font-weight:700;margin-bottom:3px'>⚡ " + opcoes.length + " opções disponíveis (escolha Filial / Fornecedor):</div>" +
                "<div style='display:flex;flex-wrap:wrap;gap:4px'>" +
                opcoes.map(function (op, optIdx) {
                    var ativo = String(op.erpProdutoId) === String(m.erpProdutoId) && Number(op.filialEstoqueId || 1) === Number(m.filialEstoqueId || 1);
                    var estqOp = Number(op.estoqueFilial || 0);
                    var prcOp = Number(op.precoUnitario || op.preco || 0);
                    var fNome = (op.filialCurta || op.filialEstoqueNome || ('Filial ' + (op.filialEstoqueId || 1)));
                    var marcaOp = op.fornecedor || op.fabricante || op.marca || '';
                    return "<button type='button' onclick='event.stopPropagation(); DemandaApp.selecionarOpcaoConferencia(" + i + "," + optIdx + ")' " +
                        "title='" + _esc((op.erpCodigoFab || '') + ' · ' + (op.erpProdutoDesc || '') + ' (' + (op.filialEstoqueNome || fNome) + ')') + "' " +
                        "style='cursor:pointer;border-radius:4px;padding:2px 6px;font-size:.66rem;font-weight:" + (ativo ? "700" : "600") + ";display:inline-flex;align-items:center;gap:4px;" +
                        "background:" + (ativo ? "rgba(16,185,129,.22)" : "rgba(255,255,255,.04)") + ";" +
                        "border:1px solid " + (ativo ? "#10b981" : (estqOp > 0 ? "rgba(148,163,184,.32)" : "rgba(245,158,11,.25)")) + ";" +
                        "color:" + (ativo ? "#ecfdf5" : (estqOp > 0 ? "#e2e8f0" : "#94a3b8")) + "'>" +
                        "<span>" + (ativo ? "●" : "○") + "</span>" +
                        "<span style='color:#7dd3fc'>" + _esc(fNome) + "</span>" +
                        (marcaOp ? "<span style='color:#cbd5e1'>· " + _esc(marcaOp) + "</span>" : "") +
                        "<span style='color:" + (estqOp > 0 ? "#34d399" : "#f59e0b") + "'>· " + (estqOp > 0 ? (estqOp + " un") : "0 un") + "</span>" +
                        (prcOp > 0 ? "<span style='color:#94a3b8'>· R$ " + prcOp.toFixed(2).replace(".", ",") + "</span>" : "") +
                        "</button>";
                }).join("") +
                "</div></div>";
        }
        return headerPill + opcoesHtml;
    }

    function _atualizarConfRowDOM(i) {
        var item = _importItensTemp && _importItensTemp[i];
        if (!item) return;
        var matchEl = document.getElementById("conf-match-" + i);
        var statusEl = document.getElementById("conf-status-" + i);
        var m = item._match;
        if (matchEl) {
            matchEl.style.display = "block";
            matchEl.innerHTML = _renderConfMatchHtml(item, i);
        }
        if (statusEl) {
            if (m) {
                statusEl.style.color = (m.estoqueFilial > 0 ? "var(--accent-success)" : "#f59e0b");
                statusEl.innerHTML = "<span class='material-icons-round' style='font-size:.85rem'>" + (m.estoqueFilial > 0 ? "inventory" : "inventory_2") + "</span> " + (m.estoqueFilial > 0 ? "Em Estoque" : "Sem Estoque");
            } else {
                statusEl.style.color = "var(--text-secondary)";
                statusEl.innerHTML = "<span class='material-icons-round' style='font-size:.85rem'>help_outline</span> Não Vinculado";
            }
        }
    }

    function selecionarOpcaoConferencia(idx, optIdx) {
        var item = _importItensTemp && _importItensTemp[idx];
        if (!item || !Array.isArray(item._matchOpcoes) || !item._matchOpcoes[optIdx]) return;
        var escolhida = Object.assign({}, item._matchOpcoes[optIdx]);
        escolhida._selecionadoManualmente = true;
        item._match = escolhida;
        item._manualUnlinked = false;
        _atualizarConfRowDOM(idx);
        _toast("Opção selecionada: " + (escolhida.fornecedor || escolhida.fabricante || escolhida.erpCodigoFab) + " · " + (escolhida.filialEstoqueNome || ""), "info");
    }

    function _aplicarAutoMatchConf(item, concNome) {
        if (typeof DemandaSearch === 'undefined') return null;
        var filId = (window.DemandaFilial ? DemandaFilial.atual() : 1);
        var payload = {
            refOriginal: item.refOriginal,
            descOriginal: item.descOriginal,
            alternativas: item.alternativas || [],
            precoConcorrente: item.precoConcorrente,
            concorrenteNome: concNome || ''
        };
        if (typeof DemandaSearch.smartMatchAll === 'function') {
            var opcoes = DemandaSearch.smartMatchAll(payload, { filialId: filId });
            item._matchOpcoes = opcoes || [];
            item._match = opcoes && opcoes.length ? Object.assign({}, opcoes[0]) : null;
            return item._match;
        }
        if (typeof DemandaSearch.smartMatch === 'function') {
            var m = DemandaSearch.smartMatch(payload, { filialId: filId });
            item._matchOpcoes = (m && Array.isArray(m.opcoes)) ? m.opcoes : (m ? [m] : []);
            item._match = m || null;
            return item._match;
        }
        return null;
    }
        // Auto-match prévio para conferência contra base de 10.896 SKUs da Central Peças (todas filiais e fornecedores)
        var matchCount = 0;
        var concNomeAtual = (typeof concFinal !== 'undefined' ? concFinal : '') || (_concorrenteAtual ? _concorrenteAtual.nome : '');
        itens.forEach(function (item) {
            if (!item._manualUnlinked) {
                var m = _aplicarAutoMatchConf(item, concNomeAtual);
                if (m) matchCount++;
            }
        });

        var ok = itens.filter(function (i) { return !i._erros || i._erros.length === 0; }).length;
        var err = itens.length - ok;
        if (stats) stats.innerHTML =
            (matchCount > 0 ? "<span style='color:var(--accent-success);font-weight:700'>⚡ " + matchCount + "/" + itens.length + " identificados na Central Peças</span> &nbsp;·&nbsp; " : "") +
            "<span style='color:var(--accent-success)'><strong>" + ok + "</strong> ok</span>" +
            (err > 0 ? " &nbsp;·&nbsp; <span style='color:var(--accent-warning)'><strong>" + err + "</strong> com alerta</span>" : "") +
            " &nbsp;·&nbsp; " + itens.length + " total" +
            "<div style='margin-top:.45rem;display:flex;gap:.45rem;align-items:center;flex-wrap:wrap;'>" +
            "<button type='button' onclick='DemandaApp.reexecutarAutoMatchConferencia()' style='background:rgba(59,130,246,.15);border:1px solid rgba(59,130,246,.35);border-radius:4px;padding:.2rem .55rem;color:#60a5fa;font-size:.72rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;'><span class='material-icons-round' style='font-size:.85rem'>sync</span> Re-executar Auto-Match</button>" +
            "<button type='button' onclick='DemandaApp.desvincularTodosConferencia()' style='background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.25);border-radius:4px;padding:.2rem .55rem;color:#ef4444;font-size:.72rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;'><span class='material-icons-round' style='font-size:.85rem'>link_off</span> Desvincular Todos</button>" +
            "</div>";
        if (chkAll) chkAll.checked = true;

        tbody.innerHTML = itens.map(function (item, i) {
            var hasErr = item._erros && item._erros.length > 0;
            var incert = item.incerteza;
            var rowStyle = hasErr ? "opacity:.75" : "";
            var m = item._match;
            var matchPill = "<div id='conf-match-" + i + "' style='margin-top:.25rem'>" + _renderConfMatchHtml(item, i) + "</div>";

            var statusHtml = m
                ? "<span id='conf-status-" + i + "' style='color:" + (m.estoqueFilial > 0 ? "var(--accent-success)" : "#f59e0b") + ";font-size:.72rem;font-weight:700;display:inline-flex;align-items:center;gap:.2rem'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>" + (m.estoqueFilial > 0 ? "inventory" : "inventory_2") + "</span>" +
                (m.estoqueFilial > 0 ? "Em Estoque" : "Sem Estoque") + "</span>"
                : (hasErr
                    ? "<span id='conf-status-" + i + "' style='color:var(--accent-danger);font-size:.72rem' title='" + _esc((item._erros || []).join(", ")) + "'>&#9888; Alerta</span>"
                    : incert
                        ? "<span id='conf-status-" + i + "' style='color:var(--accent-warning);font-size:.72rem'>? Incerto</span>"
                        : "<span id='conf-status-" + i + "' style='color:var(--accent-success);font-size:.72rem'>&#10003; Ok</span>");

            return "<tr style='" + rowStyle + "'>" +
                "<td><input type='checkbox' class='conf-chk' data-idx='" + i + "' " + (!hasErr ? "checked" : "") + "></td>" +
                "<td style='color:var(--text-secondary);font-size:.78rem'>" + (i + 1) + "</td>" +
                "<td><input type='text' value='" + _esc(item.refOriginal) + "' " +
                "style='background:transparent;border:1px solid var(--border);border-radius:4px;padding:.2rem .5rem;color:var(--text-primary);width:100%;font-size:.82rem' " +
                "onchange=\"DemandaApp.updateConferenciaItem(" + i + ",'ref',this.value)\">" + matchPill + "</td>" +
                "<td><input type='text' value='" + _esc(item.descOriginal) + "' " +
                "style='background:transparent;border:1px solid var(--border);border-radius:4px;padding:.2rem .5rem;color:var(--text-primary);width:100%;font-size:.82rem' " +
                "onchange=\"DemandaApp.updateConferenciaItem(" + i + ",'desc',this.value)\"></td>" +
                "<td style='text-align:center'><input type='number' value='" + (item.qtdeSolicitada || 1) + "' min='1' " +
                "style='background:transparent;border:1px solid var(--border);border-radius:4px;padding:.2rem .4rem;color:var(--text-primary);width:54px;text-align:center;font-size:.82rem' " +
                "onchange=\"DemandaApp.updateConferenciaItem(" + i + ",'qtde',+this.value)\"></td>" +
                "<td style='text-align:right'><input type='number' step='0.01' min='0' value='" + (item.precoConcorrente != null ? item.precoConcorrente : "") + "' placeholder='0,00' " +
                "style='background:transparent;border:1px solid rgba(245,158,11,.4);border-radius:4px;padding:.2rem .4rem;color:#f59e0b;font-weight:700;width:82px;text-align:right;font-size:.82rem' " +
                "onchange=\"DemandaApp.updateConferenciaItem(" + i + ",'precoConcorrente',this.value)\"></td>" +
                "<td style='font-size:.78rem;color:var(--text-secondary)'>" + _esc(item.obs || "") + "</td>" +
                "<td>" + statusHtml + "</td></tr>";
        }).join("");

        _openModal("modalConferencia");
    }

    var _buscaErpConferenciaIdx = null;
    var _buscaErpCotacaoIdx = null; // v3.4.0: Vínculo direto de item da cotação

    function buscarErpItemCotacao(idx) {
        if (!_itens || !_itens[idx]) return;
        _buscaErpCotacaoIdx = idx;
        var it = _itens[idx];
        var query = (it.refOriginal || it.erpCodigoFab || "").trim() || (it.descOriginal || it.erpProdutoDesc || "").trim();
        _abrirBuscaERP(null, query, it.descOriginal || it.erpProdutoDesc || "");
    }

    function desvincularItemCotacao(idx) {
        if (!_itens || !_itens[idx]) return;
        var it = _itens[idx];
        var refRemovida = it.erpCodigoFab || it.refOriginal;
        it.erpProdutoId = null;
        it.erpCodigoFab = '';
        it.erpProdutoDesc = '';
        it.fabricante = '';
        it.estoqueFilial = null;
        it.precoUnitario = null;
        it.status = 'demanda_recebida';
        renderItens();
        _toast("Vínculo do item " + (idx + 1) + " (" + refRemovida + ") desvinculado com sucesso.", "info");
    }

    function reexecutarAutoMatchConferencia() {
        if (!_importItensTemp || !_importItensTemp.length) return;
        var count = 0;
        var concSel = document.getElementById("confSelectConcorrente");
        var concNome = concSel ? (concSel.value || "").trim() : (_concorrenteAtual ? _concorrenteAtual.nome : "");
        _importItensTemp.forEach(function (it) {
            if (_aplicarAutoMatchConf(it, concNome)) {
                it._manualUnlinked = false;
                count++;
            }
        });
        _showConferencia(_importItensTemp);
        _toast("Auto-match re-executado: " + count + "/" + _importItensTemp.length + " identificados na Central Peças!", "success");
    }

    function desvincularTodosConferencia() {
        if (!_importItensTemp || !_importItensTemp.length) return;
        _importItensTemp.forEach(function (it) {
            it._match = null;
            it._opcoesMatch = [];
            it._manualUnlinked = true;
        });
        _showConferencia(_importItensTemp);
        _toast("Todos os vínculos foram limpos na conferência.", "info");
    }

    function desvincularConferenciaItem(idx) {
        if (!_importItensTemp || !_importItensTemp[idx]) return;
        _importItensTemp[idx]._match = null;
        _importItensTemp[idx]._opcoesMatch = [];
        _importItensTemp[idx]._manualUnlinked = true;
        _atualizarConfRowDOM(idx);
    }

    function buscarErpConferenciaItem(idx) {
        if (!_importItensTemp || !_importItensTemp[idx]) return;
        _buscaErpConferenciaIdx = idx;
        var item = _importItensTemp[idx];
        var query = (item.refOriginal || "").trim() || (item.descOriginal || "").trim();
        _abrirBuscaERP(null, query, item.descOriginal || "");
    }

    function updateConferenciaItem(idx, field, value) {
        if (!_importItensTemp[idx]) return;
        if (field === "ref") _importItensTemp[idx].refOriginal = value;
        if (field === "desc") _importItensTemp[idx].descOriginal = value;
        if (field === "qtde") _importItensTemp[idx].qtdeSolicitada = Math.max(1, value || 1);
        if (field === "precoConcorrente") {
            var valP = parseFloat(String(value).replace(',', '.'));
            _importItensTemp[idx].precoConcorrente = (!isNaN(valP) && valP > 0) ? valP : null;
            if (_importItensTemp[idx].precoConcorrente) {
                _importItensTemp[idx].obs = "Preço conc.: R$ " + _importItensTemp[idx].precoConcorrente.toFixed(2).replace('.', ',');
            }
        }

        // Quando referencia ou descricao muda, recalcula auto-match em tempo real
        if (field === "ref" || field === "desc") {
            _importItensTemp[idx]._manualUnlinked = false;
            var concSel = document.getElementById("confSelectConcorrente");
            var concNome = concSel ? (concSel.value || "").trim() : (_concorrenteAtual ? _concorrenteAtual.nome : "");
            _aplicarAutoMatchConf(_importItensTemp[idx], concNome);
            _atualizarConfRowDOM(idx);
        }

        // Quando referencia muda, recalcula incerteza e atualiza badge de status se nao teve match
        if (field === "ref") {
            var temRef = value && value.trim().length > 0;
            _importItensTemp[idx].incerteza = !temRef;
            if (!_importItensTemp[idx]._match) {
                var badge = document.getElementById("conf-status-" + idx);
                if (badge) {
                    if (temRef) {
                        badge.style.color = "var(--accent-success)";
                        badge.textContent = "\u2713 Ok";
                    } else {
                        badge.style.color = "var(--accent-warning)";
                        badge.textContent = "? Incerto";
                    }
                }
            }
            if (temRef) {
                var chk = document.querySelector(".conf-chk[data-idx='" + idx + "']");
                if (chk) chk.checked = true;
            }
        }
    }

    function selectAllConferencia() {
        document.querySelectorAll(".conf-chk").forEach(function (c) { c.checked = true; });
        var chkAll = document.getElementById("chkAllConf"); if (chkAll) chkAll.checked = true;
    }

    function toggleAllConferencia(checked) {
        document.querySelectorAll(".conf-chk").forEach(function (c) { c.checked = checked; });
    }

    function desmarcarIncertosConferencia() {
        var count = 0;
        document.querySelectorAll(".conf-chk").forEach(function (chk) {
            var idx = parseInt(chk.getAttribute("data-idx"), 10);
            if (_importItensTemp[idx] && _importItensTemp[idx].incerteza && !_importItensTemp[idx]._match) {
                chk.checked = false;
                count++;
            }
        });
        _toast(count > 0
            ? count + " incerto" + (count > 1 ? "s" : "") + " desmarcado" + (count > 1 ? "s" : "") + "."
            : "Nenhum item incerto sem identificação encontrado.",
            count > 0 ? "info" : "warning");
    }

    function confirmConferencia() {
        var selecionados = [];
        document.querySelectorAll(".conf-chk").forEach(function (chk) {
            if (chk.checked) {
                var idx = parseInt(chk.getAttribute("data-idx"), 10);
                if (_importItensTemp[idx]) selecionados.push(_importItensTemp[idx]);
            }
        });
        if (selecionados.length === 0) { _toast("Selecione ao menos um item.", "error"); return; }

        var concSel = document.getElementById("confSelectConcorrente");
        var concValor = concSel ? (concSel.value || "").trim() : "";
        if (concValor) {
            onConcorrenteChange(concValor);
            var selPrincipal = document.getElementById("selectConcorrente");
            if (selPrincipal) {
                var optJa = Array.from(selPrincipal.options).some(function (o) { return o.value === concValor; });
                if (!optJa) {
                    var opt = document.createElement("option");
                    opt.value = concValor;
                    opt.textContent = concValor;
                    selPrincipal.appendChild(opt);
                }
                selPrincipal.value = concValor;
            }
        }

        // Evita importar o mesmo orçamento duas vezes: compara com os itens já na cotação
        var _chaveItem = function (it) {
            var r = String(it.refOriginal || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
            return r ? "R:" + r : "D:" + String(it.descOriginal || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        };
        var chavesExistentes = {};
        _itens.forEach(function (it) { chavesExistentes[_chaveItem(it)] = true; });
        var novos = [], repetidos = [];
        selecionados.forEach(function (it) {
            var ch = _chaveItem(it);
            if (chavesExistentes[ch]) repetidos.push(it);
            else novos.push(it);
        });
        if (repetidos.length > 0) {
            var listaRep = repetidos.slice(0, 8).map(function (it) { return "• " + (it.refOriginal || it.descOriginal); }).join("\n") +
                (repetidos.length > 8 ? "\n• ... e mais " + (repetidos.length - 8) : "");
            if (novos.length === 0) {
                closeModal("modalConferencia");
                _importItensTemp = [];
                alert("Este orçamento já foi importado nesta cotação.\n\nTodos os " + repetidos.length + " itens já existem:\n" + listaRep + "\n\nNada foi adicionado.");
                return;
            }
            var addSoNovos = confirm(repetidos.length + " de " + selecionados.length + " itens JÁ EXISTEM nesta cotação:\n" + listaRep +
                "\n\nOK = adicionar somente os " + novos.length + " itens novos\nCancelar = descartar esta importação");
            if (!addSoNovos) {
                closeModal("modalConferencia");
                _importItensTemp = [];
                _toast("Importação descartada. A cotação atual não foi alterada.", "info");
                return;
            }
            selecionados = novos;
        }

        selecionados.forEach(function (item) {
            var m = item._manualUnlinked ? null : item._match;
            if (!m && !item._manualUnlinked) {
                m = _aplicarAutoMatchConf(item, concValor);
            }
            var prc = m ? (m.precoUnitario || m.preco || null) : null;
            var filId = m && m.filialEstoqueId ? Number(m.filialEstoqueId) : null;
            var filNome = m && m.filialEstoqueNome ? m.filialEstoqueNome : (filId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(filId) : null);
            _itens.push({
                refOriginal: item.refOriginal,
                descOriginal: item.descOriginal,
                qtdeSolicitada: item.qtdeSolicitada || 1,
                precoConcorrente: item.precoConcorrente || null,
                _metaConcorrente: item._metaConcorrente || concValor || null,
                erpProdutoId: m ? m.erpProdutoId : null,
                erpCodigoFab: m ? (m.erpCodigoFab || m.referencia) : '',
                erpProdutoDesc: m ? (m.erpProdutoDesc || m.descricao) : '',
                fabricante: m ? (m.fabricante || m.fornecedor || m.marca || '') : '',
                fornecedor: m ? (m.fornecedor || m.fabricante || m.marca || '') : '',
                estoqueFilial: m ? m.estoqueFilial : null,
                filialEstoqueId: filId,
                filialEstoqueNome: filNome,
                _filialManual: Boolean(m && (m._selecionadoManualmente || filId)),
                precoUnitario: prc,
                preco: prc,
                status: m ? (Number(m.estoqueFilial || 0) > 0 ? 'estoque_disponivel' : 'sem_estoque') : 'demanda_recebida'
            });
        });
        renderItens();
        closeModal("modalConferencia");
        _toast(selecionados.length + " " + (selecionados.length === 1 ? "item adicionado" : "itens adicionados") + " à demanda.", "success");
        _importItensTemp = [];
    }

    // ════════════════════════════════════════════════════════
    // SALVAR DEMANDA → FIRESTORE
    // ════════════════════════════════════════════════════════

    function salvarDemanda() {
        if (_itens.length === 0) {
            _toast("Adicione ao menos um item antes de salvar.", "error"); return;
        }
        if (!_clienteAtual || !_clienteAtual.nome || !_clienteAtual.nome.trim()) {
            _toast("Obrigatório selecionar ou informar o cliente antes de salvar a cotação.", "warning");
            var btnCli = document.getElementById("btnSelectCliente");
            if (btnCli) {
                btnCli.style.borderColor = "var(--accent-danger)";
                btnCli.style.animation = "shake 0.4s ease";
                setTimeout(function () { if (btnCli) btnCli.style.animation = ""; }, 500);
            }
            toggleClienteDropdown();
            return;
        }
        if (window.DemandaFilial && !DemandaFilial.selecionada()) {
            _toast("Obrigatório selecionar a FILIAL da cotação antes de salvar.", "warning");
            _renderSeletorFilial(true);
            var selF = document.getElementById("selFilialCotacao");
            if (selF) {
                selF.style.animation = "shake 0.4s ease";
                setTimeout(function () { if (selF) selF.style.animation = ""; }, 500);
                try { selF.focus(); } catch (_) { }
            }
            return;
        }
        if (typeof DemandaDB === "undefined") {
            _toast("Erro: DemandaDB não disponível.", "error"); return;
        }

        var s = _sessao;
        var origemEl = document.getElementById("selectOrigem");

        var concEl = document.getElementById("selectConcorrente");
        var concNome = (concEl && concEl.value) ? concEl.value : (_concorrenteAtual ? _concorrenteAtual.nome : "");
        if (!concNome && _itens && _itens.length > 0) {
            for (var ki = 0; ki < _itens.length; ki++) {
                if (_itens[ki]._metaConcorrente) {
                    concNome = _itens[ki]._metaConcorrente;
                    break;
                }
            }
        }
        if (!concNome && _itens.some(function (it) { return it.precoConcorrente != null && it.precoConcorrente > 0; })) {
            concNome = (_concorrentesCadastrados && _concorrentesCadastrados.length > 0) ? _concorrentesCadastrados[0].nome : "J.A. Agrícola";
        }

        var data = {
            origem: origemEl ? origemEl.value : "manual",
            canalOrigem: origemEl ? origemEl.value : "manual",
            concorrenteNome: concNome || null,
            isConcorrente: !!concNome,
            clienteId: _clienteAtual ? _clienteAtual.id : null,
            clienteNome: _clienteAtual ? _clienteAtual.nome : "",
            clienteCnpj: _clienteAtual ? _clienteAtual.cnpj : "",
            vendedorId: s ? (s.login || s.email || null) : null,
            vendedorNome: s ? (s.nome || s.name || "") : "",
            filialId: (window.DemandaFilial ? DemandaFilial.atual() : (s ? (s.filialId || 1) : 1)),
            filialNome: (window.DemandaFilial ? DemandaFilial.nome(DemandaFilial.atual()) : (s ? (s.filial || s.tenantNome || "") : "")),
            criadoPor: s ? (s.login || s.email || "sistema") : "sistema"
        };

        // Feedback visual: desabilita ambos os botões salvar
        var btnSalvar = document.getElementById("btnSalvarDemanda");
        var btnSalvar2 = document.getElementById("btnSalvarDemandaPanel");
        function _setBtnSaving(saving) {
            [btnSalvar, btnSalvar2].forEach(function (b) {
                if (!b) return;
                b.disabled = saving;
                if (saving) { b.textContent = "Salvando..."; }
                else { b.innerHTML = "<span class='material-icons-round'>save</span> Salvar Cotação"; }
            });
        }
        _setBtnSaving(true);

        // Verifica se já existe cotação salva deste cliente com os mesmos itens (orçamento importado 2x)
        var _chaveIt = function (it) {
            var r = String(it.refOriginal || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
            return r ? "R:" + r : "D:" + String(it.descOriginal || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        };
        var _normCli = function (n) { return String(n || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); };
        var chavesNovas = _itens.map(_chaveIt);
        var verificarDuplicada = DemandaDB.listDemandas({})
            .then(async function (lista) {
                var cliN = _normCli(data.clienteNome);
                var candidatas = (lista || []).filter(function (d) {
                    return d && d.status !== "cancelada" && cliN && _normCli(d.clienteNome) === cliN;
                }).slice(0, 10);
                for (var ci = 0; ci < candidatas.length; ci++) {
                    var its = await (typeof DemandaDB.getItensFor === "function"
                        ? DemandaDB.getItensFor(candidatas[ci])
                        : DemandaDB.getItens(candidatas[ci].id)).catch(function () { return []; });
                    if (!its || its.length === 0) continue;
                    var setExist = {};
                    its.forEach(function (x) { setExist[_chaveIt(x)] = true; });
                    var iguais = chavesNovas.filter(function (k) { return setExist[k]; }).length;
                    if (iguais >= Math.max(2, Math.ceil(chavesNovas.length * 0.8))) {
                        return { demanda: candidatas[ci], iguais: iguais };
                    }
                }
                return null;
            })
            .catch(function () { return null; });

        verificarDuplicada.then(function (dup) {
            if (dup && !confirm("Já existe a cotação " + (dup.demanda.codigo || dup.demanda.id) + " deste cliente com " + dup.iguais + " dos " + chavesNovas.length +
                " itens iguais (orçamento já importado).\n\nOK = salvar mesmo assim como NOVA cotação\nCancelar = descartar e limpar a cotação atual")) {
                _setBtnSaving(false);
                limparDemanda(true);
                _toast("Lançamento duplicado descartado. Cotação atual limpa.", "info");
                return;
            }
            _criarDemandaConfirmada();
        });

        function _criarDemandaConfirmada() {
            DemandaDB.createDemanda(data, _itens.slice())
                .then(function (demandaId) {
                    console.log("[DemandaApp] Demanda criada:", demandaId);
                    if (concNome) {
                        _salvarVinculoConcorrenteAutomatico(concNome, _clienteAtual, _itens.slice(), demandaId);
                    }
                    _toast(concNome ? "Cotação vinculada ao concorrente e salva com sucesso!" : "Cotação salva com sucesso!", "success");
                    limparDemanda(true);
                    setTimeout(function () { switchView("lista"); }, 800);
                })
                .catch(function (err) {
                    console.error("[DemandaApp] Erro ao salvar:", err);
                    _toast("Erro ao salvar: " + (err.message || err), "error");
                })
                .finally(function () { _setBtnSaving(false); });
        }
    }

    // ════════════════════════════════════════════════════════
    // LISTA DE DEMANDAS (view-lista)
    // ════════════════════════════════════════════════════════

    function filterDemandas(filtro, el) {
        _filterAtual = filtro;
        document.querySelectorAll(".filter-chip").forEach(function (c) { c.classList.remove("active"); });
        if (el) el.classList.add("active");
        loadDemandasLista(filtro);
    }

    // ── Filtro de filial (Minhas Cotações + Dashboard) ─────────
    function _popularSelFilialRelatorio(selId) {
        var sel = document.getElementById(selId);
        if (!sel) return;
        var filiais = window.DemandaFilial ? DemandaFilial.listar() : [];
        sel.innerHTML = "<option value='0'>Todas as filiais</option>" + filiais.map(function (f) {
            return "<option value='" + f.empId + "'" + (f.empId === _filialRelatorio ? " selected" : "") + ">" + _esc(f.nome) + "</option>";
        }).join("");
        sel.value = String(_filialRelatorio || 0);
    }

    function filtrarFilialRelatorio(v, origem) {
        _filialRelatorio = Number(v) || 0;
        try { localStorage.setItem("demanda_filial_relatorio", String(_filialRelatorio)); } catch (_) { }
        if (origem === "dashboard") loadDashboard(); else loadDemandasLista(_filterAtual);
    }

    function loadDemandasLista(filtro) {
        var container = document.getElementById("listaDemandasContainer");
        if (!container) return;

        // 1. Renderização Instantânea (0ms) a partir do cache local para que nenhuma cotação fique invisível
        try {
            var rawC = localStorage.getItem("demanda_cache_demandas_" + (window.DemandaDB ? DemandaDB.TENANT_ID : "centralpecas")) ||
                localStorage.getItem("demanda_cache_demandas_centralpecas");
            if (rawC) {
                var cachedArr = JSON.parse(rawC);
                if (Array.isArray(cachedArr) && cachedArr.length > 0) {
                    var fil = (_filialRelatorio && _filialRelatorio > 0)
                        ? cachedArr.filter(function (x) { return Number(x.filialId || 1) === _filialRelatorio; })
                        : cachedArr;
                    if (filtro && filtro !== "todas") {
                        fil = fil.filter(function (x) { return x.status === filtro; });
                    }
                    if (fil.length > 0) {
                        container.innerHTML = "<div style='padding:1rem 1.5rem'>" +
                            fil.map(_renderDemandaCard).join("") + "</div>";
                    }
                }
            }
        } catch (_) { }

        if (!container.innerHTML || container.innerHTML.indexOf("_renderDemandaCard") >= 0 || container.innerHTML.trim() === "") {
            container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:2rem;display:block;animation:spin 1s linear infinite'>sync</span>" +
                "<p style='margin-top:.5rem;font-size:.85rem'>Carregando cotações...</p></div>";
        }

        if (typeof DemandaDB === "undefined") {
            container.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--accent-danger)'>DemandaDB não disponível.</div>";
            return;
        }

        var filters = {};
        if (filtro === "aberta") filters.status = "aberta";
        if (filtro === "em_atendimento") filters.status = "em_atendimento";
        if (filtro === "encerrada") filters.status = "encerrada";
        _popularSelFilialRelatorio("selFilialLista");
        if (_filialRelatorio) filters.filialId = _filialRelatorio;

        DemandaDB.listDemandas(filters)
            .then(function (demandas) {
                if (demandas.length === 0) {
                    container.innerHTML =
                        "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                        "<span class='material-icons-round' style='font-size:3rem;opacity:.3'>inbox</span>" +
                        "<h4 style='margin:.75rem 0 .25rem;color:var(--text-primary)'>Nenhuma cotação encontrada</h4>" +
                        "<p style='font-size:.85rem'>Crie uma nova na Central de Captura.</p>" +
                        "<button class='btn btn-primary btn-sm' style='margin-top:1rem' onclick='DemandaApp.switchView(\"captura\")'>" +
                        "<span class='material-icons-round'>add</span> Nova Demanda</button></div>";
                    return;
                }
                container.innerHTML = "<div style='padding:1rem 1.5rem'>" +
                    demandas.map(_renderDemandaCard).join("") + "</div>";
            })
            .catch(function (err) {
                console.error("[DemandaApp] Erro ao listar:", err);
                if (!container.querySelector("[role='button']")) {
                    container.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--accent-danger)'>" +
                        "<span class='material-icons-round'>error</span><p>Erro ao carregar: " + _esc(err.message || String(err)) + "</p></div>";
                }
            });
    }

    function _renderDemandaCard(d) {
        var STATUS_COLOR = { aberta: "#6366f1", em_atendimento: "#f59e0b", encerrada: "#10b981", cancelada: "#6b7280" };
        var STATUS_LABEL = { aberta: "Aberta", em_atendimento: "Em Atendimento", encerrada: "Encerrada", cancelada: "Cancelada" };
        var cor = STATUS_COLOR[d.status] || "#6366f1";
        var lbl = STATUS_LABEL[d.status] || d.status;
        var dt = "—";
        if (d.criadoEm) {
            if (d.criadoEm.toDate && typeof d.criadoEm.toDate === "function") {
                dt = d.criadoEm.toDate().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
            } else {
                try {
                    var dObj = new Date(d.criadoEm);
                    if (!isNaN(dObj.getTime())) {
                        dt = dObj.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
                    }
                } catch (_) { }
            }
        }

        var totalItens = Number(d.totalItens || 0);
        var totalComEstoque = Number(d.totalComEstoque || 0);
        var totalSemEstoque = Number(d.totalSemEstoque || 0);
        var totalNaoEncontrados = (d.totalNaoEncontrados != null) ? Number(d.totalNaoEncontrados) : Math.max(0, totalItens - totalComEstoque - totalSemEstoque);

        return "<div role='button' tabindex='0' onclick='DemandaApp.abrirDemanda(\"" + _esc(d.id) + "\")'" +
            " onkeydown='if(event.key===\"Enter\") DemandaApp.abrirDemanda(\"" + _esc(d.id) + "\")'" +
            " style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);" +
            "padding:.85rem 1.15rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem;" +
            "cursor:pointer;transition:all var(--transition)'" +
            " onmouseover='this.style.borderColor=\"var(--primary-color)\";this.style.boxShadow=\"0 4px 16px rgba(0,0,0,.25)\"'" +
            " onmouseout='this.style.borderColor=\"var(--border-color)\";this.style.boxShadow=\"none\"'" +
            " title='Clique para abrir e gerenciar a cotação " + _esc(d.codigo || "") + "'>" +
            // Info principal
            "<div style='flex:1;min-width:0'>" +
            "<div style='display:flex;align-items:center;gap:.5rem;margin-bottom:.25rem;flex-wrap:wrap'>" +
            "<span style='font-weight:700;font-size:.9rem'>" + _esc(d.codigo || "—") + "</span>" +
            "<span style='font-size:.7rem;padding:.1rem .5rem;border-radius:10px;background:" + cor + "22;color:" + cor + ";font-weight:600'>" + lbl + "</span>" +
            "<span title='Filial da cotação' style='font-size:.68rem;padding:.1rem .45rem;border-radius:8px;background:rgba(16,185,129,.12);color:#34d399;font-weight:600;display:inline-flex;align-items:center;gap:.25rem;border:1px solid rgba(16,185,129,.3)'><span class='material-icons-round' style='font-size:.75rem'>storefront</span> " +
            _esc(window.DemandaFilial ? DemandaFilial.nome(Number(d.filialId || 1)) : (d.filialNome || ("Filial " + (d.filialId || 1)))) + "</span>" +
            (d.concorrenteNome ? "<span style='font-size:.68rem;padding:.1rem .45rem;border-radius:8px;background:rgba(245,158,11,.15);color:#f59e0b;font-weight:600;display:inline-flex;align-items:center;gap:.25rem;border:1px solid rgba(245,158,11,.3)'><span class='material-icons-round' style='font-size:.75rem'>store</span> " + _esc(d.concorrenteNome) + "</span>" : "") +
            "</div>" +
            "<div style='font-size:.78rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" +
            (d.clienteNome ? "<span style='color:var(--text-primary)'>" + _esc(d.clienteNome) + "</span> · " : "") +
            (d.vendedorNome ? "Vend.: " + _esc(d.vendedorNome) + " · " : "") +
            dt +
            "</div>" +
            "</div>" +
            // Contadores / Totais
            "<div id='card-totais-" + _esc(d.id) + "' style='display:flex;gap:.85rem;text-align:center;flex-shrink:0;align-items:center'>" +
            _miniStat("Itens", totalItens, "var(--text-primary)") +
            _miniStat("Não Encontr.", totalNaoEncontrados, totalNaoEncontrados > 0 ? "#f59e0b" : "var(--text-secondary)") +
            _miniStat("Sem Estoque", totalSemEstoque, totalSemEstoque > 0 ? "var(--accent-danger)" : "var(--text-secondary)") +
            _miniStat("Estoque", totalComEstoque, "var(--accent-success)") +
            "</div>" +
            // Botão Chevron
            "<div style='display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;background:rgba(255,255,255,0.04);border:1px solid var(--border-color);color:var(--text-secondary);flex-shrink:0' title='Abrir cotação'>" +
            "<span class='material-icons-round' style='font-size:1.15rem'>chevron_right</span>" +
            "</div>" +
            "</div>";
    }

    function _miniStat(label, val, color) {
        return "<div style='min-width:44px'>" +
            "<div style='font-size:1rem;font-weight:700;color:" + color + "'>" + val + "</div>" +
            "<div style='font-size:.62rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em;white-space:nowrap'>" + label + "</div>" +
            "</div>";
    }

    function abrirDemanda(id) {
        if (!id) return;
        _filtroItensDetalhe = "todos";
        _buscaTextoDetalhe = "";
        var body = document.getElementById("modalDemandaDetalheBody");
        if (body) body.innerHTML = "<div class='search-loading'><div class='spinner'></div><span>Carregando...</span></div>";
        _openModal("modalDemandaDetalhe");
        if (typeof DemandaDB === "undefined") {
            if (body) body.innerHTML = "<p style='color:var(--accent-danger)'>DemandaDB indisponível.</p>"; return;
        }

        // 1. Renderização Instantânea se já estiver em Cache Local (0ms)
        var dLocal = (typeof DemandaDB.getDemandaLocal === "function") ? DemandaDB.getDemandaLocal(id) : null;
        var itensLocal = (typeof DemandaDB.getItensLocal === "function") ? DemandaDB.getItensLocal(id) : null;
        if (dLocal) {
            _demandaAtual = { id: id, data: dLocal, itens: itensLocal || [] };
            _renderDemandaDetalheBody();
        }

        // 2. Consulta Firestore com timeout protetivo e fallback automático
        Promise.all([
            DemandaDB.getDemanda(id).catch(function (e) {
                console.warn("[abrirDemanda] getDemanda fallback para cache:", e);
                return dLocal;
            }),
            DemandaDB.getItens(id).catch(function (e) {
                console.warn("[abrirDemanda] getItens fallback para cache:", e);
                return itensLocal || [];
            })
        ]).then(function (res) {
            var d = res[0] || dLocal;
            var itens = res[1] || itensLocal || [];

            // Se a demanda não existe ou já foi excluída, não abre modal em branco
            if (!d || (!d.codigo && !d.clienteNome && (!itens || itens.length === 0))) {
                closeModal("modalDemandaDetalhe");
                _toast("Esta cotação não foi encontrada ou já foi excluída.", "warning");
                var cardEl = document.getElementById("card-totais-" + id);
                if (cardEl && cardEl.closest("[role='button']")) {
                    cardEl.closest("[role='button']").remove();
                }
                if (typeof DemandaDB !== "undefined" && typeof DemandaDB.purgeLocalCache === "function") {
                    DemandaDB.purgeLocalCache(id);
                }
                return;
            }

            _demandaAtual = { id: id, data: d, itens: itens };
            _renderDemandaDetalheBody();

            // 3. Sincronização em background assíncrona (não atrasa abertura da modal)
            setTimeout(async function () {
                try {
                    // Se d.totalItens está zerado mas temos itens carregados
                    if ((!d.totalItens || d.totalItens === 0) && itens.length > 0) {
                        DemandaDB.recalcTotals(id).then(function (t) {
                            if (t) Object.assign(d, t);
                        }).catch(function () { });
                    }

                    // Sincronização inteligente com cotacoes_concorrente
                    var precisaConcorrente = !d.concorrenteNome;
                    var precisaPrecoItens = itens.some(function (it) { return it.precoConcorrente == null || it.precoConcorrente <= 0; });

                    if (precisaConcorrente || precisaPrecoItens) {
                        var dbConc = _concColRaw();
                        if (dbConc) {
                            var snapConc = await _getConcSnapCached();
                            var docsConc = (snapConc.docs || []).map(function (docSnap) {
                                var dt = docSnap.data();
                                dt.id = docSnap.id;
                                return dt;
                            });

                            var codDemanda = (d.codigo || "").toUpperCase().trim();
                            var cliDemanda = (d.clienteNome || "").toLowerCase().trim();

                            var concDoc = docsConc.find(function (c) {
                                if (c.status === "cancelada") return false;
                                if (c.demandaOrigemId && (c.demandaOrigemId === id || (codDemanda && String(c.demandaOrigemId).toUpperCase() === codDemanda))) return true;
                                if (c.obs && (c.obs.indexOf(id) >= 0 || (codDemanda && c.obs.toUpperCase().indexOf(codDemanda) >= 0))) return true;
                                return false;
                            });

                            if (!concDoc && cliDemanda) {
                                concDoc = docsConc.find(function (c) {
                                    if (c.status === "cancelada") return false;
                                    var cCli = (c.clienteRef || "").toLowerCase().trim();
                                    if (cCli && (cCli === cliDemanda || cCli.indexOf(cliDemanda) >= 0 || cliDemanda.indexOf(cCli) >= 0)) {
                                        var refsC = (c.itens || []).map(function (it) { return (it.ref || "").toUpperCase().trim(); }).filter(Boolean);
                                        var refsD = itens.map(function (it) { return (it.refOriginal || "").toUpperCase().trim(); }).filter(Boolean);
                                        var emComum = refsD.filter(function (r) { return refsC.indexOf(r) >= 0; }).length;
                                        return (emComum > 0 && emComum >= Math.min(refsD.length, refsC.length) * 0.4);
                                    }
                                    return false;
                                });
                            }

                            if (concDoc) {
                                var atualizouDemanda = false;
                                if (!d.concorrenteNome && concDoc.concorrente) {
                                    d.concorrenteNome = concDoc.concorrente;
                                    d.isConcorrente = true;
                                    atualizouDemanda = true;
                                }

                                if (!concDoc.demandaOrigemId || concDoc.demandaOrigemId !== id) {
                                    _invalidarConcCache();
                                    dbConc.doc(concDoc.id).set({ demandaOrigemId: id }, { merge: true }).catch(function () { });
                                }

                                var itensModificados = [];
                                itens.forEach(function (it, idx) {
                                    var pcAtual = parseFloat(it.precoConcorrente) || 0;
                                    if (pcAtual <= 0) {
                                        var refUpper = (it.refOriginal || "").toUpperCase().trim();
                                        var matchConcIt = (concDoc.itens || []).find(function (ci) {
                                            return (ci.ref || "").toUpperCase().trim() === refUpper;
                                        });
                                        if (!matchConcIt && concDoc.itens && concDoc.itens[idx] && concDoc.itens.length === itens.length) {
                                            matchConcIt = concDoc.itens[idx];
                                        }
                                        if (matchConcIt && parseFloat(matchConcIt.precoConcorrente) > 0) {
                                            it.precoConcorrente = parseFloat(matchConcIt.precoConcorrente);
                                            itensModificados.push(it);
                                        }
                                    }
                                });

                                if (atualizouDemanda && typeof DemandaDB !== "undefined" && typeof DemandaDB.updateDemanda === "function") {
                                    DemandaDB.updateDemanda(id, {
                                        concorrenteNome: d.concorrenteNome,
                                        isConcorrente: true
                                    }).catch(function (e) { console.warn("[DemandaApp] Falha ao persistir concorrente sincronizado:", e); });
                                }

                                if (itensModificados.length > 0 && typeof DemandaDB !== "undefined" && typeof DemandaDB.updateItem === "function") {
                                    itensModificados.forEach(function (itMod) {
                                        DemandaDB.updateItem(id, itMod.id, { precoConcorrente: itMod.precoConcorrente })
                                            .catch(function (e) { console.warn("[DemandaApp] Falha ao persistir precoConcorrente:", e); });
                                    });
                                }
                            }
                        }
                    }
                } catch (eAsync) {
                    console.warn("[abrirDemanda] Sincronização em background falhou:", eAsync);
                }
            }, 60);
        }).catch(function (err) {
            console.error("[abrirDemanda] Erro:", err);
            if (!dLocal && body) {
                body.innerHTML = "<p style='color:var(--accent-danger);padding:1rem'>Erro: " + _esc(err.message || String(err)) + "</p>";
            }
        });
    }

    // ════════════════════════════════════════════════════════
    // DETALHE DA DEMANDA — RENDERIZAÇÃO COM GESTÃO DE ESTADOS, TOTALIZADORES E AÇÕES
    // ════════════════════════════════════════════════════════

    function setFiltroDetalhe(filtro) {
        _filtroItensDetalhe = filtro;
        _renderDemandaDetalheBody();
    }

    function onFiltroTextoChange(val) {
        _buscaTextoDetalhe = (val || "").trim();
        _renderTabelaItensDetalhe();
    }

    function _renderDemandaDetalheBody() {
        if (!_demandaAtual) return;
        var body = document.getElementById("modalDemandaDetalheBody");
        if (!body) return;

        var d = _demandaAtual.data;
        var itens = _demandaAtual.itens || [];
        var SC = { aberta: "#6366f1", em_atendimento: "#f59e0b", encerrada: "#10b981", cancelada: "#6b7280" };
        var SL = { aberta: "Aberta", em_atendimento: "Em Atendimento", encerrada: "Encerrada", cancelada: "Cancelada" };
        var cor = SC[d.status] || "#6366f1";
        var lbl = SL[d.status] || d.status;
        var dt = d.criadoEm && d.criadoEm.toDate ? d.criadoEm.toDate().toLocaleDateString("pt-BR") : "—";

        // Contadores por Status
        var contadores = {
            todos: itens.length,
            nao_cadastrado: 0,
            catalogado: 0,
            nao_encontrado: 0,
            sem_estoque: 0,
            em_estoque: 0,
            compras: 0,
            filiais: 0,
            proposta: 0,
            perdida: 0
        };

        itens.forEach(function (i) {
            var st = i.status || "nao_cadastrado";
            if (st === "nao_cadastrado") {
                contadores.nao_cadastrado++;
            } else if (st === "catalogado") {
                contadores.catalogado++;
            } else if (st === "demanda_recebida" || st === "nao_encontrado" || st === "em_identificacao" || st === "identificado") {
                contadores.nao_encontrado++;
            } else if (st === "sem_estoque") {
                contadores.sem_estoque++;
            } else if (st === "estoque_disponivel" || st === "estoque_parcial") {
                contadores.em_estoque++;
            } else if (st === "encaminhado_compras" || st === "cotacao_fornecedor" || st === "compra_possivel") {
                contadores.compras++;
            } else if (st === "consulta_outras_filiais" || st === "transferencia_possivel") {
                contadores.filiais++;
            } else if (["proposta_enviada", "aguardando_cliente", "venda_aprovada", "venda_parcial", "pedido_criado_erp", "faturado"].indexOf(st) >= 0) {
                contadores.proposta++;
            } else if (st === "venda_perdida" || st === "cancelado") {
                contadores.perdida++;
            } else {
                contadores.nao_cadastrado++;
            }
        });

        // Se os itens ainda não foram baixados por limite de cota, preserva contadores do cabeçalho
        if (itens.length === 0 && (d.totalItens || 0) > 0) {
            contadores.todos = d.totalItens || 0;
            contadores.em_estoque = d.totalComEstoque || 0;
            contadores.sem_estoque = d.totalSemEstoque || 0;
            contadores.nao_encontrado = d.totalNaoEncontrados || 0;
        }

        var terminal = itens.filter(function (i) {
            var s = i.status;
            return s === "faturado" || s === "venda_perdida" || s === "cancelado";
        }).length;
        var pct = itens.length > 0 ? Math.round((terminal / itens.length) * 100) : 0;

        // Lista de Chips de Totalizadores (apenas os com itens ou o selecionado)
        var chipsList = [
            { key: "todos", label: "Todos", count: contadores.todos, color: "var(--text-primary)", icon: "format_list_bulleted" }
        ];

        if (contadores.nao_cadastrado > 0 || _filtroItensDetalhe === "nao_cadastrado") {
            chipsList.push({ key: "nao_cadastrado", label: "Não Cadastrados", count: contadores.nao_cadastrado, color: "#f97316", icon: "error_outline" });
        }
        if (contadores.catalogado > 0 || _filtroItensDetalhe === "catalogado") {
            chipsList.push({ key: "catalogado", label: "Catalogados", count: contadores.catalogado, color: "#3b82f6", icon: "hub" });
        }
        if (contadores.nao_encontrado > 0 || _filtroItensDetalhe === "nao_encontrado") {
            chipsList.push({ key: "nao_encontrado", label: "Não Encontrados", count: contadores.nao_encontrado, color: "#f59e0b", icon: "help_outline" });
        }
        if (contadores.sem_estoque > 0 || _filtroItensDetalhe === "sem_estoque") {
            chipsList.push({ key: "sem_estoque", label: "Sem Estoque", count: contadores.sem_estoque, color: "#ef4444", icon: "inventory_2" });
        }
        if (contadores.em_estoque > 0 || _filtroItensDetalhe === "em_estoque") {
            chipsList.push({ key: "em_estoque", label: "Em Estoque", count: contadores.em_estoque, color: "#10b981", icon: "inventory" });
        }
        if (contadores.compras > 0 || _filtroItensDetalhe === "compras") {
            chipsList.push({ key: "compras", label: "Em Compras", count: contadores.compras, color: "#8b5cf6", icon: "shopping_cart" });
        }
        if (contadores.filiais > 0 || _filtroItensDetalhe === "filiais") {
            chipsList.push({ key: "filiais", label: "Outras Filiais", count: contadores.filiais, color: "#06b6d4", icon: "store" });
        }
        if (contadores.proposta > 0 || _filtroItensDetalhe === "proposta") {
            chipsList.push({ key: "proposta", label: "Proposta/Venda", count: contadores.proposta, color: "#10b981", icon: "request_quote" });
        }
        if (contadores.perdida > 0 || _filtroItensDetalhe === "perdida") {
            chipsList.push({ key: "perdida", label: "Perdida/Cancelada", count: contadores.perdida, color: "#6b7280", icon: "cancel" });
        }

        var chipsHtml = "<div class='no-scrollbar' style='display:flex;gap:.3rem;overflow-x:auto;padding:.1rem 0;scrollbar-width:none;-ms-overflow-style:none;align-items:center'>" +
            chipsList.map(function (c) {
                var isActive = (_filtroItensDetalhe === c.key);
                var activeStyle = isActive
                    ? "background:" + (c.color.startsWith("#") ? c.color + "22" : "rgba(255,255,255,.12)") + ";border-color:" + (c.color.startsWith("#") ? c.color : "var(--primary-color)") + ";box-shadow:0 0 0 1px " + (c.color.startsWith("#") ? c.color : "var(--primary-color)") + ";color:var(--text-primary);"
                    : "background:var(--bg-card);border-color:var(--border-color);color:var(--text-secondary);";
                return "<button type='button' onclick=\"DemandaApp.setFiltroDetalhe('" + c.key + "')\" " +
                    "style='display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;border-radius:14px;font-size:.72rem;cursor:pointer;border:1px solid;transition:all .15s;white-space:nowrap;" + activeStyle + "'>" +
                    "<span class='material-icons-round' style='font-size:.85rem;color:" + c.color + "'>" + c.icon + "</span>" +
                    "<span>" + c.label + "</span>" +
                    "<span style='background:" + (c.color.startsWith("#") ? c.color + "33" : "rgba(255,255,255,.15)") + ";color:" + (c.color.startsWith("#") ? c.color : "var(--text-primary)") + ";padding:.05rem .35rem;border-radius:8px;font-size:.68rem;font-weight:700'>" + c.count + "</span>" +
                    "</button>";
            }).join("") +
            "</div>";

        // Barra de Ações Cabíveis para o Status Selecionado (Compacta)
        var totalFaltam = contadores.nao_cadastrado + contadores.catalogado + contadores.nao_encontrado + contadores.sem_estoque;
        var acoesStatusHtml = "";

        if (_filtroItensDetalhe === "nao_cadastrado" && contadores.nao_cadastrado > 0) {
            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(249,115,22,.08);border:1px solid rgba(249,115,22,.25);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<div style='display:flex;align-items:center;gap:.35rem;font-size:.78rem;color:var(--text-primary)'>" +
                "<span class='material-icons-round' style='color:#f97316;font-size:1rem'>error_outline</span>" +
                "<span><strong>" + contadores.nao_cadastrado + "</strong> " + (contadores.nao_cadastrado === 1 ? "peça sem cadastro no ERP" : "peças sem cadastro no ERP") + "</span>" +
                "</div>" +
                "<div style='display:flex;gap:.4rem;align-items:center'>" +
                "<button onclick=\"DemandaApp.enviarItensParaComprasLote('nao_cadastrado')\" class='btn btn-primary btn-sm' style='background:#8b5cf6;border-color:#8b5cf6;display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Enviar Não Cadastrados p/ Compras</button>" +
                "</div></div>";
        } else if (_filtroItensDetalhe === "catalogado" && contadores.catalogado > 0) {
            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.25);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<div style='display:flex;align-items:center;gap:.35rem;font-size:.78rem;color:var(--text-primary)'>" +
                "<span class='material-icons-round' style='color:#3b82f6;font-size:1rem'>hub</span>" +
                "<span><strong>" + contadores.catalogado + "</strong> " + (contadores.catalogado === 1 ? "peça na Base Técnica / Catálogo" : "peças na Base Técnica / Catálogo") + "</span>" +
                "</div>" +
                "<div style='display:flex;gap:.4rem;align-items:center'>" +
                "<button onclick=\"DemandaApp.enviarItensParaComprasLote('catalogado')\" class='btn btn-primary btn-sm' style='background:#8b5cf6;border-color:#8b5cf6;display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Enviar Catalogados p/ Compras</button>" +
                "</div></div>";
        } else if (_filtroItensDetalhe === "nao_encontrado" && contadores.nao_encontrado > 0) {
            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.25);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<div style='display:flex;align-items:center;gap:.35rem;font-size:.78rem;color:var(--text-primary)'>" +
                "<span class='material-icons-round' style='color:#f59e0b;font-size:1rem'>help_outline</span>" +
                "<span><strong>" + contadores.nao_encontrado + "</strong> " + (contadores.nao_encontrado === 1 ? "peça não encontrada" : "peças não encontradas") + "</span>" +
                "</div>" +
                "<div style='display:flex;gap:.4rem;align-items:center'>" +
                "<button onclick=\"DemandaApp.enviarItensParaComprasLote('nao_encontrado')\" class='btn btn-primary btn-sm' style='background:#8b5cf6;border-color:#8b5cf6;display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Enviar Não Encontrados p/ Compras</button>" +
                "</div></div>";
        } else if (_filtroItensDetalhe === "sem_estoque" && contadores.sem_estoque > 0) {
            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.25);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<div style='display:flex;align-items:center;gap:.35rem;font-size:.78rem;color:var(--text-primary)'>" +
                "<span class='material-icons-round' style='color:#ef4444;font-size:1rem'>inventory_2</span>" +
                "<span><strong>" + contadores.sem_estoque + "</strong> " + (contadores.sem_estoque === 1 ? "peça sem estoque" : "peças sem estoque") + "</span>" +
                "</div>" +
                "<div style='display:flex;gap:.4rem;align-items:center'>" +
                "<button onclick=\"DemandaApp.enviarItensParaComprasLote('sem_estoque')\" class='btn btn-primary btn-sm' style='background:#8b5cf6;border-color:#8b5cf6;display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Enviar Sem Estoque p/ Compras</button>" +
                "<button onclick='DemandaApp.consultarFiliaisLote()' class='btn btn-secondary btn-sm' style='display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>store</span> Consultar Filiais</button>" +
                "</div></div>";
        } else if (_filtroItensDetalhe === "em_estoque" && contadores.em_estoque > 0) {
            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.25);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<div style='display:flex;align-items:center;gap:.35rem;font-size:.78rem;color:var(--text-primary)'>" +
                "<span class='material-icons-round' style='color:#10b981;font-size:1rem'>inventory</span>" +
                "<span><strong>" + contadores.em_estoque + "</strong> peças com estoque disponível</span>" +
                "</div>" +
                "<div style='display:flex;gap:.4rem;align-items:center'>" +
                "<button onclick='DemandaApp.enviarItensParaOrcamentoLote()' class='btn btn-primary btn-sm' style='background:#10b981;border-color:#10b981;display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>request_quote</span> Gerar Proposta com Disponíveis</button>" +
                "</div></div>";
        } else if (_filtroItensDetalhe === "todos") {
            var btns = [];
            if (totalFaltam > 0) {
                btns.push("<button onclick=\"DemandaApp.enviarItensParaComprasLote('todos_faltantes')\" class='btn btn-primary btn-sm' style='background:#8b5cf6;border-color:#8b5cf6;display:inline-flex;align-items:center;gap:.25rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                    "<span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Enviar Faltantes p/ Compras (" + totalFaltam + ")</button>");
            }
            if (contadores.em_estoque > 0) {
                btns.push("<button onclick='DemandaApp.enviarItensParaOrcamentoLote()' class='btn btn-sm' style='background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3);display:inline-flex;align-items:center;gap:.25rem;padding:.2rem .55rem;font-size:.74rem;font-weight:600'>" +
                    "<span class='material-icons-round' style='font-size:.85rem'>request_quote</span> Orçar Disponíveis (" + contadores.em_estoque + ")</button>");
            }
            btns.push("<button onclick=\"DemandaApp.reavaliarEstoque('" + _esc(d.id) + "')\" class='btn btn-secondary btn-sm' style='display:inline-flex;align-items:center;gap:.25rem;padding:.2rem .55rem;font-size:.74rem'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>sync</span> Reavaliar Estoque</button>");

            acoesStatusHtml = "<div style='display:flex;align-items:center;justify-content:space-between;padding:.35rem .65rem;background:rgba(255,255,255,.02);border:1px solid var(--border-color);border-radius:6px;margin-bottom:.5rem;flex-wrap:wrap;gap:.4rem'>" +
                "<span style='font-size:.74rem;color:var(--text-secondary);font-weight:600'>Ações rápidas da cotação:</span>" +
                "<div style='display:flex;gap:.4rem;align-items:center;flex-wrap:wrap'>" + btns.join("") + "</div>" +
                "</div>";
        }

        // Identifica se a cotação possui concorrente vinculado ou itens com preço de concorrente
        var temPrecoConc = !!d.concorrenteNome || itens.some(function (it) {
            return (it.precoConcorrente != null && it.precoConcorrente > 0) || (it.obsCliente && /(?:preço|preco|concorrente|r\$|\$)/i.test(it.obsCliente));
        });

        // Filtro e Busca dos Itens
        var itensFiltrados = _getItensFiltrados(itens);
        var itensHtml = "";
        if (itensFiltrados.length === 0) {
            if (itens.length === 0 && (d.totalItens || 0) > 0) {
                itensHtml = "<tr><td colspan='" + (temPrecoConc ? 7 : 6) + "' style='text-align:center;padding:2.5rem 1rem;color:var(--text-secondary)'>" +
                    "<span class='material-icons-round' style='font-size:2.4rem;color:#f59e0b;display:block;margin-bottom:.5rem'>cloud_off</span>" +
                    "<strong style='color:var(--text-primary);font-size:.92rem;display:block;margin-bottom:.3rem'>Itens aguardando sincronização de rede (" + d.totalItens + " itens registrados)</strong>" +
                    "<span style='font-size:.8rem;line-height:1.45;display:inline-block;max-width:520px;color:var(--text-secondary)'>A cota diária de leitura do banco de dados na nuvem (Google Cloud) foi temporariamente excedida. O cabeçalho e totais desta cotação foram recuperados com sucesso pelo cache local. Os detalhes dos itens serão exibidos assim que a cota do Google Cloud for renovada.</span>" +
                    "</td></tr>";
            } else {
                itensHtml = "<tr><td colspan='" + (temPrecoConc ? 7 : 6) + "' style='text-align:center;padding:2rem;color:var(--text-secondary)'>" +
                    "<span class='material-icons-round' style='font-size:2rem;opacity:.3;display:block;margin-bottom:.4rem'>filter_alt_off</span>" +
                    "Nenhum item encontrado para o status ou busca selecionada." +
                    (_filtroItensDetalhe !== "todos" ? "<br><button class='btn btn-secondary btn-sm' style='margin-top:.6rem;padding:.2rem .6rem;font-size:.74rem' onclick=\"DemandaApp.setFiltroDetalhe('todos')\">Ver Todos os Itens</button>" : "") +
                    "</td></tr>";
            }
        } else {
            itensHtml = itensFiltrados.map(function (item, idx) { return _renderItemRow(item, idx, temPrecoConc); }).join("");
        }

        // Badge de Concorrente e Ação de Vincular
        var concorrenteBadge = "";
        if (d.concorrenteNome) {
            concorrenteBadge = "<span style='display:inline-flex;align-items:center;gap:.3rem;padding:.15rem .5rem;border-radius:10px;background:rgba(245,158,11,.15);color:#f59e0b;font-size:.72rem;font-weight:700;border:1px solid rgba(245,158,11,.3)'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>store</span> Concorrente: " + _esc(d.concorrenteNome) +
                " <button onclick=\"DemandaApp.vincularConcorrenteDemanda('" + _esc(d.id) + "')\" title='Alterar / Re-vincular Concorrente' style='background:none;border:none;color:#f59e0b;cursor:pointer;padding:0;margin-left:.2rem;display:inline-flex;align-items:center'><span class='material-icons-round' style='font-size:.8rem'>edit</span></button></span>";
        } else {
            concorrenteBadge = "<button onclick=\"DemandaApp.vincularConcorrenteDemanda('" + _esc(d.id) + "')\" style='background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.35);border-radius:10px;padding:.15rem .5rem;color:#f59e0b;cursor:pointer;font-size:.72rem;display:inline-flex;align-items:center;gap:.25rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>add_business</span> Vincular Concorrente</button>";
        }

        var colunasTabela = ["#", "Referência", "Descrição", "Qtd"];
        if (temPrecoConc) colunasTabela.push("Preço Conc.");
        colunasTabela.push("Status", "Ações Cabíveis");

        var fId = (d.filialId !== undefined && d.filialId !== null && d.filialId !== "") ? Number(d.filialId) : null;
        var filiaisLista = (window.DemandaFilial && typeof DemandaFilial.listar === "function") ? DemandaFilial.listar() : [
            { empId: 1, nome: "1.CTR MATRIZ" },
            { empId: 2, nome: "2.CTR PALMAS VAREJO" },
            { empId: 3, nome: "4.CTR PORTO" },
            { empId: 5, nome: "5.CTR REDENÇÃO" }
        ];

        // Atualiza título do modal informando a filial e o código da cotação
        var titleEl = document.getElementById("modalDemandaDetalheTitle");
        if (titleEl) {
            var fNomeTitle = fId ? (d.filialNome || (window.DemandaFilial ? DemandaFilial.nome(fId) : ("Filial " + fId))) : null;
            var badgeHeader = fNomeTitle
                ? "<span style='font-size:.72rem;font-weight:700;padding:.12rem .55rem;border-radius:6px;background:rgba(59,130,246,.18);color:#93c5fd;border:1px solid rgba(59,130,246,.35);display:inline-flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.8rem;color:#60a5fa'>store</span> " + _esc(fNomeTitle) + "</span>"
                : "<span style='font-size:.72rem;font-weight:700;padding:.12rem .55rem;border-radius:6px;background:rgba(245,158,11,.18);color:#fbbf24;border:1px solid rgba(245,158,11,.35);display:inline-flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.8rem'>warning</span> Filial Não Informada</span>";
            titleEl.innerHTML = "<span class='material-icons-round'>receipt_long</span> Detalhe da Cotação <strong style='color:var(--text-primary);margin-left:.25rem'>" + _esc(d.codigo || "") + "</strong> " + badgeHeader;
        }

        // Seletor/indicador interativo da Filial para Informar ou Alterar
        var filialBadge = "";
        if (!fId) {
            filialBadge = "<div style='display:inline-flex;align-items:center;gap:.35rem;padding:.15rem .55rem;border-radius:8px;background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.4);color:#f59e0b;font-size:.72rem;font-weight:700'>" +
                "<span class='material-icons-round' style='font-size:.85rem;color:#f59e0b'>warning</span>" +
                "<span>Informar Filial:</span>" +
                "<select onchange=\"DemandaApp.alterarFilialDemanda('" + _esc(d.id) + "', this.value)\" style='background:#1e293b;color:#fbbf24;border:1px solid rgba(245,158,11,.5);border-radius:5px;padding:.1rem .35rem;font-size:.72rem;font-weight:700;cursor:pointer;outline:none'>" +
                "<option value='' selected disabled>⚠️ Selecione a Filial...</option>" +
                filiaisLista.map(function (fl) {
                    return "<option value='" + fl.empId + "' style='background:#0f172a;color:#fff'>" + _esc(fl.nome) + "</option>";
                }).join("") +
                "</select></div>";
        } else {
            var fNomeAtual = d.filialNome || (window.DemandaFilial ? DemandaFilial.nome(fId) : ("Filial " + fId));
            filialBadge = "<div style='display:inline-flex;align-items:center;gap:.3rem;padding:.12rem .5rem;border-radius:8px;background:rgba(59,130,246,.15);border:1px solid rgba(59,130,246,.35);color:#93c5fd;font-size:.72rem;font-weight:700' title='Filial responsável por esta cotação. Clique para alterar'>" +
                "<span class='material-icons-round' style='font-size:.85rem;color:#60a5fa'>store</span>" +
                "<span>Filial:</span>" +
                "<select onchange=\"DemandaApp.alterarFilialDemanda('" + _esc(d.id) + "', this.value)\" style='background:transparent;color:#93c5fd;border:none;border-bottom:1px dashed rgba(147,197,253,.6);padding:.1rem .2rem;font-size:.72rem;font-weight:700;cursor:pointer;outline:none'>" +
                filiaisLista.map(function (fl) {
                    var isSel = (Number(fl.empId) === fId) ? " selected" : "";
                    return "<option value='" + fl.empId + "'" + isSel + " style='background:#0f172a;color:#fff'>" + _esc(fl.nome) + "</option>";
                }).join("") +
                "</select></div>";
        }

        body.innerHTML =
            // Cartão de Controle Superior Unificado e Compacto
            "<div style='background:rgba(255,255,255,.02);border:1px solid var(--border-color);border-radius:8px;padding:.5rem .75rem;margin-bottom:.5rem;display:flex;flex-direction:column;gap:.4rem'>" +
            // Linha 1: Código, Status, Filial, Concorrente, Cliente / Vendedor, Data e Botões de Ação
            "<div style='display:flex;align-items:center;gap:.6rem;flex-wrap:wrap'>" +
            "<span style='font-size:1.05rem;font-weight:800;color:var(--text-primary);letter-spacing:.02em'>" + _esc(d.codigo) + "</span>" +
            "<span style='font-size:.68rem;padding:.15rem .5rem;border-radius:8px;background:" + cor + "22;color:" + cor + ";font-weight:700'>" + lbl + "</span>" +
            filialBadge +
            concorrenteBadge +
            (d.clienteNome ? "<span style='color:var(--text-secondary);font-size:.76rem;margin-left:.3rem'>" +
                "<strong style='color:var(--text-primary)'>Cliente:</strong> " + _esc(d.clienteNome) +
                (d.vendedorNome ? " &nbsp;·&nbsp; <strong style='color:var(--text-primary)'>Vendedor:</strong> " + _esc(d.vendedorNome) : "") +
                "</span>" : "") +
            "<div style='margin-left:auto;display:flex;align-items:center;gap:.35rem'>" +
            "<button onclick=\"DemandaApp.autoMatchDemanda('" + _esc(d.id) + "')\" title='Identificar peças automaticamente usando a base de 10.896 SKUs da Central Peças' style='background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.35);border-radius:5px;padding:.2rem .55rem;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;font-size:.72rem;font-weight:700'><span class='material-icons-round' style='font-size:.85rem'>bolt</span> Auto-Match</button>" +
            "<span style='color:var(--text-secondary);font-size:.73rem;margin-right:.4rem'>" + dt + "</span>" +
            (d.status === "cancelada"
                ? "<button onclick=\"DemandaApp.reabrirDemanda('" + _esc(d.id) + "', '" + _esc(d.codigo || "") + "')\" style='background:rgba(59,130,246,.15);color:#3b82f6;border:1px solid rgba(59,130,246,.3);border-radius:5px;padding:.2rem .55rem;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;font-size:.72rem;font-weight:600'><span class='material-icons-round' style='font-size:.85rem'>restore</span> Reabrir</button>"
                : "<button onclick=\"DemandaApp.estornarDemanda('" + _esc(d.id) + "', '" + _esc(d.codigo || "") + "')\" style='background:rgba(245,158,11,.15);color:#f59e0b;border:1px solid rgba(245,158,11,.3);border-radius:5px;padding:.2rem .55rem;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;font-size:.72rem;font-weight:600'><span class='material-icons-round' style='font-size:.85rem'>undo</span> Estornar</button>"
            ) +
            "<button onclick=\"DemandaApp.excluirDemanda('" + _esc(d.id) + "', '" + _esc(d.codigo || "") + "')\" style='background:rgba(239,68,68,.15);color:#ef4444;border:1px solid rgba(239,68,68,.3);border-radius:5px;padding:.2rem .55rem;cursor:pointer;display:inline-flex;align-items:center;gap:.25rem;font-size:.72rem;font-weight:600'><span class='material-icons-round' style='font-size:.85rem'>delete_forever</span> Excluir</button>" +
            "</div>" +
            "</div>" +
            // Linha 2: Progresso inline + Filtros de Status (chips compactos)
            "<div style='display:flex;align-items:center;gap:.75rem;justify-content:space-between;flex-wrap:wrap'>" +
            (itens.length > 0 ? "<div style='display:flex;align-items:center;gap:.45rem' title='Progresso do atendimento'>" +
                "<span style='font-size:.7rem;color:var(--text-secondary);white-space:nowrap'>Progresso:</span>" +
                "<div style='height:6px;width:75px;background:rgba(255,255,255,.08);border-radius:3px;overflow:hidden'>" +
                "<div style='height:100%;width:" + pct + "%;background:var(--accent-success);transition:width .4s'></div></div>" +
                "<span style='font-size:.7rem;color:var(--text-secondary);font-weight:600;white-space:nowrap'>" + terminal + "/" + itens.length + " (" + pct + "%)</span>" +
                "</div>" : "") +
            "<div class='no-scrollbar' style='display:flex;gap:.3rem;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;align-items:center;flex:1'>" +
            chipsHtml +
            "</div>" +
            "</div>" +
            "</div>" +
            // Ações do status ativo
            acoesStatusHtml +
            // Barra de busca textual rápida nos itens
            "<div style='display:flex;align-items:center;gap:.5rem;margin-bottom:.45rem'>" +
            "<div style='position:relative;flex:1'>" +
            "<span class='material-icons-round' style='position:absolute;left:.55rem;top:50%;transform:translateY(-50%);font-size:.95rem;color:var(--text-secondary)'>search</span>" +
            "<input type='text' id='inpBuscaItensDetalhe' value='" + _esc(_buscaTextoDetalhe) + "' oninput='DemandaApp.onFiltroTextoChange(this.value)' placeholder='Filtrar por código de referência ou descrição...' " +
            "style='width:100%;background:var(--bg-card);border:1px solid var(--border-color);border-radius:6px;padding:.28rem .55rem .28rem 2rem;font-size:.78rem;color:var(--text-primary);box-sizing:border-box'>" +
            "</div>" +
            "<span style='font-size:.72rem;color:var(--text-secondary);white-space:nowrap'>" + itensFiltrados.length + " de " + itens.length + " itens</span>" +
            "</div>" +
            // Tabela de itens com altura estendida e cabeçalho sticky
            "<div style='max-height:calc(92vh - 225px);min-height:280px;overflow-y:auto;overflow-x:auto;border:1px solid var(--border-color);border-radius:8px' class='no-scrollbar-thumb'>" +
            "<table style='width:100%;border-collapse:collapse;font-size:.78rem'>" +
            "<thead style='position:sticky;top:0;background:#131823;z-index:3;box-shadow:0 1px 0 var(--border-color)'><tr style='border-bottom:1px solid var(--border-color)'>" +
            colunasTabela.map(function (h) {
                var align = (h === "#" || h === "Qtd") ? "center" : (h === "Preço Conc." || h === "Ações Cabíveis" ? "right" : "left");
                return "<th style='padding:.35rem .55rem;text-align:" + align + ";color:var(--text-secondary);font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap'>" + h + "</th>";
            }).join("") +
            "</tr></thead><tbody id='detalheItemsTbody'>" + itensHtml + "</tbody></table></div>";
    }

    function _getItensFiltrados(itens) {
        return (itens || []).filter(function (item) {
            var st = item.status || "nao_cadastrado";
            var matchStatus = true;
            if (_filtroItensDetalhe === "nao_cadastrado") {
                matchStatus = (st === "nao_cadastrado");
            } else if (_filtroItensDetalhe === "catalogado") {
                matchStatus = (st === "catalogado");
            } else if (_filtroItensDetalhe === "nao_encontrado") {
                matchStatus = (st === "demanda_recebida" || st === "nao_encontrado" || st === "em_identificacao" || st === "identificado");
            } else if (_filtroItensDetalhe === "sem_estoque") {
                matchStatus = (st === "sem_estoque");
            } else if (_filtroItensDetalhe === "em_estoque") {
                matchStatus = (st === "estoque_disponivel" || st === "estoque_parcial");
            } else if (_filtroItensDetalhe === "compras") {
                matchStatus = (st === "encaminhado_compras" || st === "cotacao_fornecedor" || st === "compra_possivel");
            } else if (_filtroItensDetalhe === "filiais") {
                matchStatus = (st === "consulta_outras_filiais" || st === "transferencia_possivel");
            } else if (_filtroItensDetalhe === "proposta") {
                matchStatus = ["proposta_enviada", "aguardando_cliente", "venda_aprovada", "venda_parcial", "pedido_criado_erp", "faturado"].indexOf(st) >= 0;
            } else if (_filtroItensDetalhe === "perdida") {
                matchStatus = (st === "venda_perdida" || st === "cancelado");
            }

            if (!matchStatus) return false;

            if (_buscaTextoDetalhe) {
                var q = _buscaTextoDetalhe.toLowerCase();
                var ref = (item.refOriginal || item.erpProdutoId || "").toLowerCase();
                var desc = (item.descOriginal || item.erpProdutoDesc || "").toLowerCase();
                return ref.indexOf(q) !== -1 || desc.indexOf(q) !== -1;
            }
            return true;
        });
    }

    function _renderTabelaItensDetalhe() {
        var tbody = document.getElementById("detalheItemsTbody");
        if (!tbody || !_demandaAtual || !_demandaAtual.itens) return;
        var d = _demandaAtual.data || {};
        var temPrecoConc = !!d.concorrenteNome || _demandaAtual.itens.some(function (it) {
            return (it.precoConcorrente != null && it.precoConcorrente > 0) || (it.obsCliente && /(?:preço|preco|concorrente|r\$|\$)/i.test(it.obsCliente));
        });
        var itensFiltrados = _getItensFiltrados(_demandaAtual.itens);
        if (itensFiltrados.length === 0) {
            tbody.innerHTML = "<tr><td colspan='" + (temPrecoConc ? 7 : 6) + "' style='text-align:center;padding:2.5rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:2.2rem;opacity:.3;display:block;margin-bottom:.5rem'>filter_alt_off</span>" +
                "Nenhum item encontrado para o status ou busca selecionada.</td></tr>";
        } else {
            tbody.innerHTML = itensFiltrados.map(function (item, idx) { return _renderItemRow(item, idx, temPrecoConc); }).join("");
        }
    }

    function _renderItemRow(item, i, temPrecoConc) {
        var st = item.status || "nao_cadastrado";
        var sc = (typeof DemandaStates !== "undefined") ? DemandaStates.get(st) : { label: st, color: "#6366f1" };

        // Normalização de rótulos visuais amigáveis
        if (st === "demanda_recebida" || st === "nao_encontrado") {
            sc = { label: "Não Encontrado", color: "#f59e0b", icon: "help_outline" };
        } else if (st === "nao_cadastrado") {
            sc = { label: "Não Cadastrado", color: "#f97316", icon: "error_outline" };
        } else if (st === "catalogado") {
            sc = { label: "Catalogado", color: "#3b82f6", icon: "hub" };
        } else if (st === "estoque_disponivel" || st === "em_estoque") {
            sc = { label: "Em Estoque (" + (item.estoqueFilial != null ? item.estoqueFilial : 0) + " un)", color: "#10b981", icon: "inventory" };
        } else if (st === "sem_estoque") {
            sc = { label: "Sem Estoque (0 un)", color: "#ef4444", icon: "inventory_2" };
        }

        var nexts = (typeof DemandaStates !== "undefined") ? DemandaStates.nextStates(st) : [];
        var isRealEnd = (st === "faturado" || st === "venda_perdida" || st === "cancelado");

        var acoesCabiveis = [];

        // Botões de Ação Direta conforme o Status do Item (Ultra-compactos e horizontais)
        if (st === "nao_cadastrado") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.abrirModalEquivalencias('" + _esc(_demandaAtual ? _demandaAtual.id : '') + "','" + _esc(item.id) + "','" + _esc(item.refOriginal || '') + "','" + _esc(item.descOriginal || '') + "','" + _esc(st) + "')\" title='Ver Equivalências OEM & Similares' style='background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid rgba(56,189,248,.35);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>compare_arrows</span> Equiv. OEM</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','encaminhado_compras')\" title='Encaminhar para Fila de Compras' style='background:rgba(139,92,246,.15);color:#8b5cf6;border:1px solid rgba(139,92,246,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Compras</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp._abrirBuscaERP('" + _esc(item.id) + "','" + _esc(item.refOriginal || "") + "','" + _esc(item.descOriginal || "") + "')\" title='Buscar Peça ou Similares no ERP' style='background:transparent;border:1px solid var(--accent-primary);border-radius:4px;padding:.15rem .45rem;color:var(--accent-primary);font-size:.7rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>search</span> ERP</button>");
        } else if (st === "catalogado") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.abrirModalEquivalencias('" + _esc(_demandaAtual ? _demandaAtual.id : '') + "','" + _esc(item.id) + "','" + _esc(item.refOriginal || item.codigoFab || '') + "','" + _esc(item.descOriginal || item.descricao || '') + "','" + _esc(st) + "')\" title='Ver Equivalências OEM & Similares' style='background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid rgba(56,189,248,.35);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>compare_arrows</span> Equiv. OEM</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','encaminhado_compras')\" title='Encaminhar para Fila de Compras' style='background:rgba(139,92,246,.15);color:#8b5cf6;border:1px solid rgba(139,92,246,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Compras</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp._abrirBuscaERP('" + _esc(item.id) + "','" + _esc(item.refOriginal || "") + "','" + _esc(item.descOriginal || "") + "')\" title='Vincular ao ERP / Similares' style='background:transparent;border:1px solid var(--accent-primary);border-radius:4px;padding:.15rem .45rem;color:var(--accent-primary);font-size:.7rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>search</span> ERP</button>");
        } else if (st === "demanda_recebida" || st === "nao_encontrado" || st === "em_identificacao" || st === "identificado") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.abrirModalEquivalencias('" + _esc(_demandaAtual ? _demandaAtual.id : '') + "','" + _esc(item.id) + "','" + _esc(item.refOriginal || '') + "','" + _esc(item.descOriginal || '') + "','" + _esc(st) + "')\" title='Ver Equivalências OEM & Similares' style='background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid rgba(56,189,248,.35);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>compare_arrows</span> Equiv. OEM</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','encaminhado_compras')\" title='Encaminhar para Fila de Compras' style='background:rgba(139,92,246,.15);color:#8b5cf6;border:1px solid rgba(139,92,246,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Compras</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp._abrirBuscaERP('" + _esc(item.id) + "','" + _esc(item.refOriginal || "") + "','" + _esc(item.descOriginal || "") + "')\" title='Buscar / Identificar Similares no ERP' style='background:transparent;border:1px solid var(--accent-primary);border-radius:4px;padding:.15rem .45rem;color:var(--accent-primary);font-size:.7rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>search</span> ERP</button>");
        } else if (st === "sem_estoque") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.abrirModalEquivalencias('" + _esc(_demandaAtual ? _demandaAtual.id : '') + "','" + _esc(item.id) + "','" + _esc(item.refOriginal || item.codigoFab || '') + "','" + _esc(item.descOriginal || item.descricao || '') + "','" + _esc(st) + "')\" title='Ver Equivalências OEM & Similares' style='background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid rgba(56,189,248,.35);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>compare_arrows</span> Equiv. OEM</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','encaminhado_compras')\" title='Encaminhar para Fila de Compras' style='background:rgba(139,92,246,.15);color:#8b5cf6;border:1px solid rgba(139,92,246,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Compras</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','consulta_outras_filiais')\" title='Consultar Estoque em Outras Filiais' style='background:rgba(6,182,212,.15);color:#06b6d4;border:1px solid rgba(6,182,212,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>store</span> Filiais</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp._confirmarVendaPerdida('" + _esc(item.id) + "','" + _esc(st) + "')\" title='Registrar Ruptura Comercial / Venda Perdida' style='background:rgba(239,68,68,.15);color:#ef4444;border:1px solid rgba(239,68,68,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>report_problem</span> Ruptura</button>");
        } else if (st === "estoque_disponivel" || st === "em_estoque") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','proposta_enviada')\" title='Incluir item na Proposta / Orçamento' style='background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>request_quote</span> Orçar</button>");
        } else if (st === "estoque_parcial") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','proposta_enviada')\" title='Orçar quantidade disponível' style='background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>request_quote</span> Orçar</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','encaminhado_compras')\" title='Comprar saldo faltante' style='background:rgba(139,92,246,.15);color:#8b5cf6;border:1px solid rgba(139,92,246,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>shopping_cart</span> Comprar Saldo</button>");
        } else if (st === "encaminhado_compras" || st === "cotacao_fornecedor") {
            acoesCabiveis.push("<button onclick=\"DemandaApp._abrirDevolutivaCompras('" + _esc(item.id) + "','" + _esc(_demandaAtual.id) + "')\" title='Informar Cotação do Fornecedor' style='background:rgba(249,115,22,.15);color:#f97316;border:1px solid rgba(249,115,22,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>local_shipping</span> Cotar</button>");
        } else if (st === "proposta_enviada" || st === "aguardando_cliente") {
            acoesCabiveis.push("<button onclick=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "','venda_aprovada')\" title='Aprovar Venda' style='background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>check</span> Aprovar</button>");
            acoesCabiveis.push("<button onclick=\"DemandaApp._confirmarVendaPerdida('" + _esc(item.id) + "','" + _esc(st) + "')\" title='Registrar Perda' style='background:rgba(239,68,68,.15);color:#ef4444;border:1px solid rgba(239,68,68,.3);border-radius:4px;padding:.15rem .45rem;cursor:pointer;font-size:.7rem;font-weight:600;display:inline-flex;align-items:center;gap:.2rem;white-space:nowrap;line-height:1.2'><span class='material-icons-round' style='font-size:.85rem'>close</span> Perder</button>");
        }

        // Select dropdown para outras transições
        var selectHtml = "";
        if (isRealEnd) {
            selectHtml = "<span style='font-size:.7rem;color:var(--text-secondary);font-weight:600;padding:0 .2rem'>Concluído</span>";
        } else if (nexts.length > 0) {
            selectHtml = "<select onchange=\"DemandaApp.avancarItemStatus('" + _esc(item.id) + "',this.value,this)\" " +
                "style='background:var(--bg-dark);border:1px solid var(--border-color);border-radius:4px;padding:.1rem .25rem;" +
                "color:var(--text-secondary);font-size:.68rem;cursor:pointer;height:22px;line-height:20px;max-width:85px'>" +
                "<option value=''>Mais...</option>" +
                nexts.map(function (n) { return "<option value='" + n.key + "' style='color:" + n.color + "'>" + n.label + "</option>"; }).join("") +
                "</select>";
        }

        var acaoHtml = "<div style='display:flex;align-items:center;justify-content:flex-end;gap:.25rem;flex-wrap:nowrap'>" +
            acoesCabiveis.join("") + selectHtml + "</div>";

        var tlBtn = "<button id='btnTimeline_" + _esc(item.id) + "' title='Histórico do Item' onclick=\"DemandaApp.toggleItemTimeline('" + _esc(item.id) + "')\" " +
            "style='background:transparent;border:none;color:var(--text-secondary);cursor:pointer;padding:.05rem;vertical-align:middle;display:inline-flex;align-items:center'>" +
            "<span class='material-icons-round' style='font-size:.85rem'>history</span></button>";

        var timelineRow = "<tr id='timeline_" + _esc(item.id) + "' style='display:none'>" +
            "<td colspan='" + (temPrecoConc ? 7 : 6) + "' style='padding:.4rem .6rem .8rem 2.5rem;border-bottom:1px solid rgba(255,255,255,.06);background:rgba(0,0,0,.15)'>" +
            "<div style='font-size:.68rem;font-weight:700;color:var(--text-secondary);margin-bottom:.4rem;text-transform:uppercase;letter-spacing:.05em'>Histórico do Item</div>" +
            _renderTimeline(item) + "</td></tr>";

        var precoConcTd = "";
        if (temPrecoConc) {
            var pc = parseFloat(item.precoConcorrente) || 0;
            if (!pc && item.obsCliente) {
                var m = String(item.obsCliente).match(/(?:preço|preco|concorrente|r\$|\$)\s*:?\s*(\d+[\.,]?\d*)/i);
                if (m) pc = parseFloat(m[1].replace(",", "."));
            }
            var pcTxt = pc > 0 ? "R$ " + pc.toFixed(2).replace(".", ",") : "—";
            precoConcTd = "<td style='padding:.28rem .5rem;text-align:right;font-weight:700;color:#f59e0b;white-space:nowrap;font-size:.78rem'>" + pcTxt + "</td>";
        }

        var refColHtml = item.erpCodigoFab
            ? "<span style='color:#10b981;font-weight:700'>" + _esc(item.erpCodigoFab) + "</span>" +
            (item.refOriginal && item.refOriginal !== item.erpCodigoFab ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary);font-weight:normal'>Orig: " + _esc(item.refOriginal) + "</span>" : "")
            : _esc(item.refOriginal || item.erpProdutoId || "—");

        var descColHtml = item.erpProdutoDesc
            ? "<span style='color:var(--text-primary);font-weight:500'>" + _esc(item.erpProdutoDesc) + "</span>" +
            (item.descOriginal && item.descOriginal !== item.erpProdutoDesc ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary)'>Orig: " + _esc(item.descOriginal) + "</span>" : "")
            : _esc(item.descOriginal || "—");

        var mainRow = "<tr style='border-bottom:1px solid rgba(255,255,255,.04);transition:background .15s' onmouseover=\"this.style.background='rgba(255,255,255,.025)'\" onmouseout=\"this.style.background='transparent'\">" +
            "<td style='color:var(--text-secondary);font-size:.72rem;padding:.28rem .45rem;text-align:center;white-space:nowrap'>" + (i + 1) + " " + tlBtn + "</td>" +
            "<td style='font-weight:700;font-family:monospace;font-size:.79rem;color:var(--text-primary);padding:.28rem .5rem;white-space:nowrap'>" + refColHtml + "</td>" +
            "<td style='font-size:.78rem;color:var(--text-secondary);padding:.28rem .5rem;max-width:340px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' title='" + _esc(item.erpProdutoDesc || item.descOriginal || "") + "'>" +
            descColHtml + "</td>" +
            "<td style='text-align:center;padding:.28rem .45rem;font-weight:700;font-size:.79rem'>" + (item.qtdeSolicitada || 1) + "</td>" +
            precoConcTd +
            "<td style='padding:.28rem .5rem;white-space:nowrap'><span style='font-size:.68rem;padding:.12rem .45rem;border-radius:8px;background:" +
            sc.color + "22;color:" + sc.color + ";font-weight:600;white-space:nowrap;display:inline-flex;align-items:center;gap:.25rem'>" +
            (sc.icon ? "<span class='material-icons-round' style='font-size:.8rem'>" + sc.icon + "</span>" : "") +
            _esc(sc.label) + "</span></td>" +
            "<td style='padding:.28rem .5rem;text-align:right;white-space:nowrap'>" + acaoHtml + "</td>" +
            "</tr>";

        return mainRow + timelineRow;
    }

    // Vinculação de Concorrente direta em Demanda Existente
    async function vincularConcorrenteDemanda(demandaId) {
        var did = demandaId || (_demandaAtual ? _demandaAtual.id : null);
        if (!did) return;
        var concs = (_concorrentesCadastrados || []).map(function (c) { return c.nome; });
        var padrao = (_demandaAtual && _demandaAtual.data && _demandaAtual.data.concorrenteNome) ? _demandaAtual.data.concorrenteNome : (concs[0] || "J.A. Agrícola");
        var msg = "Informe o nome do Concorrente para vincular a esta cotação:\n" + (concs.length > 0 ? "(Sugestões: " + concs.join(", ") + ")" : "");
        var nome = prompt(msg, padrao);
        if (nome === null) return;
        nome = (nome || "").trim();
        if (!nome) {
            _toast("Nome do concorrente inválido.", "warning");
            return;
        }

        try {
            await DemandaDB.updateDemanda(did, {
                concorrenteNome: nome,
                isConcorrente: true
            });

            var itens = (_demandaAtual && _demandaAtual.id === did) ? _demandaAtual.itens : await DemandaDB.getItens(did);
            var cliente = (_demandaAtual && _demandaAtual.id === did)
                ? { nome: _demandaAtual.data.clienteNome, id: _demandaAtual.data.clienteId, cnpj: _demandaAtual.data.clienteCnpj }
                : null;

            _salvarVinculoConcorrenteAutomatico(nome, cliente, itens, did);

            if (_demandaAtual && _demandaAtual.id === did) {
                _demandaAtual.data.concorrenteNome = nome;
                _demandaAtual.data.isConcorrente = true;
                _renderDemandaDetalheBody();
            }
            _toast("Cotação vinculada ao concorrente '" + nome + "' com sucesso!", "success");
        } catch (err) {
            console.error("[DemandaApp] Erro ao vincular concorrente:", err);
            _toast("Erro ao vincular concorrente: " + (err.message || err), "error");
        }
    }

    // Auto-match manual para a demanda aberta
    async function autoMatchDemanda(demandaId) {
        var did = demandaId || (_demandaAtual ? _demandaAtual.id : null);
        if (!did) return;
        var itens = (_demandaAtual && _demandaAtual.id === did) ? _demandaAtual.itens : await DemandaDB.getItens(did);
        var conc = (_demandaAtual && _demandaAtual.data) ? _demandaAtual.data.concorrenteNome : '';

        var total = 0;
        var modificados = [];

        for (var i = 0; i < (itens || []).length; i++) {
            var it = itens[i];
            if (typeof DemandaSearch !== 'undefined' && typeof DemandaSearch.smartMatch === 'function') {
                var m = DemandaSearch.smartMatch({
                    refOriginal: it.refOriginal,
                    descOriginal: it.descOriginal,
                    precoConcorrente: it.precoConcorrente,
                    concorrenteNome: conc
                });
                if (m) {
                    var newSt = (Number(m.estoqueFilial || 0) > 0) ? 'estoque_disponivel' : 'sem_estoque';
                    var upFields = {
                        erpProdutoId: m.erpProdutoId,
                        erpCodigoFab: m.erpCodigoFab,
                        erpProdutoDesc: m.erpProdutoDesc,
                        fabricante: m.fabricante,
                        estoqueFilial: m.estoqueFilial,
                        precoUnitario: m.precoUnitario,
                        status: newSt,
                        confidenciaIdentificacao: 'alta',
                        identificadoPor: 'automatch'
                    };
                    Object.assign(it, upFields);
                    modificados.push({ id: it.id, fields: upFields });
                    total++;
                }
            }
        }

        if (total === 0) {
            _toast("Nenhuma correspondência adicional encontrada na base de 10.896 SKUs.", "info");
            return;
        }

        try {
            await Promise.all(modificados.map(function (m) {
                return DemandaDB.updateItem(did, m.id, m.fields);
            }));
            _toast("⚡ " + total + " peças identificadas e vinculadas automaticamente com sucesso!", "success");
            _renderDemandaDetalheBody();
            loadDemandasLista(_filterAtual);
        } catch (err) {
            console.error("[DemandaApp] Erro no auto-match:", err);
            _toast("Erro ao salvar auto-match: " + (err.message || err), "error");
        }
    }

    // Gestão da Cotação: Excluir, Estornar e Reabrir
    async function excluirDemanda(id, codigo) {
        var did = id || (_demandaAtual ? _demandaAtual.id : null);
        var cod = codigo || (_demandaAtual && _demandaAtual.data ? _demandaAtual.data.codigo : did);
        if (!did) return;

        var confirmMsg = "Tem certeza que deseja EXCLUIR DEFINITIVAMENTE a cotação " + (cod || did) + "?\n\nEsta ação removerá a cotação e todos os seus itens do banco de dados.";
        if (!confirm(confirmMsg)) return;

        // 1. Remove da interface visual e fecha modal imediatamente
        var cardEl = document.getElementById("card-totais-" + did);
        if (cardEl && cardEl.closest("[role='button']")) {
            cardEl.closest("[role='button']").remove();
        }
        _demandaAtual = null;
        closeModal("modalDemandaDetalhe");

        // 2. Limpa cache local do navegador imediatamente
        if (typeof DemandaDB !== "undefined" && typeof DemandaDB.purgeLocalCache === "function") {
            DemandaDB.purgeLocalCache(did);
        }

        try {
            if (typeof DemandaDB !== "undefined" && typeof DemandaDB.deleteDemanda === "function") {
                await DemandaDB.deleteDemanda(did);
            } else {
                var t = _currentTenant() || "centralpecas";
                var db = firebase.firestore().collection("tenants").doc(t).collection("demandas");
                var snapItens = await db.doc(did).collection("items").get();
                var refsToDel = snapItens.docs.map(function (d) { return d.ref; });
                refsToDel.push(db.doc(did));
                for (var bi = 0; bi < refsToDel.length; bi += 450) {
                    var batch = firebase.firestore().batch();
                    refsToDel.slice(bi, bi + 450).forEach(function (r) { batch.delete(r); });
                    await batch.commit();
                }
            }

            // Exclui também da coleção cotacoes_concorrente para não deixar registros na concorrência
            try {
                var cdb = _concDB();
                if (cdb) {
                    var refsConcMap = {};
                    var cSnap1 = await cdb.where("demandaOrigemId", "==", did).get();
                    cSnap1.docs.forEach(function (docC) { refsConcMap[docC.id] = docC.ref; });
                    if (cod) {
                        var cSnap2 = await cdb.where("demandaOrigemId", "==", cod).get();
                        cSnap2.docs.forEach(function (docC) { refsConcMap[docC.id] = docC.ref; });
                    }
                    var cAll = await cdb.limit(100).get();
                    cAll.docs.forEach(function (docC) {
                        var cd = docC.data();
                        if (cd.obs && (cd.obs.indexOf(did) >= 0 || (cod && cd.obs.indexOf(cod) >= 0))) {
                            refsConcMap[docC.id] = docC.ref;
                        }
                    });
                    var refsConc = Object.keys(refsConcMap).map(function (k) { return refsConcMap[k]; });
                    for (var ci = 0; ci < refsConc.length; ci += 450) {
                        var batchC = firebase.firestore().batch();
                        refsConc.slice(ci, ci + 450).forEach(function (r) { batchC.delete(r); });
                        await batchC.commit();
                    }
                }
            } catch (eC) {
                console.warn("[DemandaApp] Aviso ao limpar cotacoes_concorrente vinculadas:", eC);
            }

            _toast("Cotação " + (cod || did) + " excluída com sucesso!", "success");

            if (typeof loadDemandasLista === "function") {
                loadDemandasLista(_filterAtual);
            }
            if (typeof loadDashboard === "function") {
                loadDashboard();
            }
        } catch (err) {
            console.error("[DemandaApp] Erro ao excluir demanda:", err);
            _toast("Erro ao excluir cotação: " + (err.message || err), "error");
        }
    }

    async function estornarDemanda(id, codigo) {
        var did = id || (_demandaAtual ? _demandaAtual.id : null);
        var cod = codigo || (_demandaAtual && _demandaAtual.data ? _demandaAtual.data.codigo : did);
        if (!did) return;

        if (!confirm("Deseja estornar/cancelar a cotação " + (cod || did) + "?")) return;

        try {
            await DemandaDB.updateDemanda(did, {
                status: "cancelada",
                motivoCancelamento: "Estornada pelo usuário",
                canceladaEm: (typeof firebase !== "undefined" && firebase.firestore)
                    ? firebase.firestore.FieldValue.serverTimestamp()
                    : new Date()
            });

            // Atualiza status em cotacoes_concorrente para 'cancelada'
            try {
                var cdb2 = _concDB();
                if (cdb2) {
                    var cSnapCanc = await cdb2.where("demandaOrigemId", "==", did).get();
                    var bCanc = firebase.firestore().batch();
                    cSnapCanc.docs.forEach(function (docC) {
                        bCanc.update(docC.ref, { status: "cancelada" });
                    });
                    await bCanc.commit();
                }
            } catch (_) { }

            if (_demandaAtual && _demandaAtual.id === did) {
                _demandaAtual.data.status = "cancelada";
                _renderDemandaDetalheBody();
            }

            _toast("Cotação " + (cod || did) + " estornada!", "success");

            if (typeof loadDemandasLista === "function") {
                loadDemandasLista(_filterAtual);
            }
        } catch (err) {
            console.error("[DemandaApp] Erro ao estornar demanda:", err);
            _toast("Erro ao estornar: " + (err.message || err), "error");
        }
    }

    async function reabrirDemanda(id, codigo) {
        var did = id || (_demandaAtual ? _demandaAtual.id : null);
        var cod = codigo || (_demandaAtual && _demandaAtual.data ? _demandaAtual.data.codigo : did);
        if (!did) return;

        if (!confirm("Deseja reabrir a cotação " + (cod || did) + "?")) return;

        try {
            await DemandaDB.updateDemanda(did, {
                status: "aberta",
                reabertaEm: (typeof firebase !== "undefined" && firebase.firestore)
                    ? firebase.firestore.FieldValue.serverTimestamp()
                    : new Date()
            });

            if (_demandaAtual && _demandaAtual.id === did) {
                _demandaAtual.data.status = "aberta";
                _renderDemandaDetalheBody();
            }

            _toast("Cotação " + (cod || did) + " reaberta com sucesso!", "success");

            if (typeof loadDemandasLista === "function") {
                loadDemandasLista(_filterAtual);
            }
        } catch (err) {
            console.error("[DemandaApp] Erro ao reabrir demanda:", err);
            _toast("Erro ao reabrir: " + (err.message || err), "error");
        }
    }

    async function alterarFilialDemanda(id, filialId) {
        var did = id || (_demandaAtual ? _demandaAtual.id : null);
        if (!did || !filialId) return;
        var fId = Number(filialId);
        var fNome = (window.DemandaFilial && typeof DemandaFilial.nome === "function")
            ? DemandaFilial.nome(fId)
            : ("Filial " + fId);
        try {
            if (typeof DemandaDB !== "undefined" && typeof DemandaDB.updateDemanda === "function") {
                await DemandaDB.updateDemanda(did, {
                    filialId: fId,
                    filialNome: fNome
                });
            }
            if (_demandaAtual && _demandaAtual.id === did) {
                _demandaAtual.data.filialId = fId;
                _demandaAtual.data.filialNome = fNome;
                _renderDemandaDetalheBody();
            }
            _toast("Filial da cotação informada/atualizada: " + fNome, "success");
            if (typeof loadDemandasLista === "function") loadDemandasLista(_filterAtual);
            if (typeof loadOrcamento === "function") loadOrcamento();
        } catch (err) {
            console.error("[DemandaApp] Erro ao alterar filial da demanda:", err);
            _toast("Erro ao alterar filial: " + (err.message || err), "error");
        }
    }

    // Ações em Lote para Itens da Cotação
    function enviarItensParaComprasLote(tipo) {
        if (!_demandaAtual || !_demandaAtual.itens) return;
        var itensAlvo = [];
        if (tipo === "nao_cadastrado") {
            itensAlvo = _demandaAtual.itens.filter(function (i) { return i.status === "nao_cadastrado"; });
        } else if (tipo === "catalogado") {
            itensAlvo = _demandaAtual.itens.filter(function (i) { return i.status === "catalogado"; });
        } else if (tipo === "nao_encontrado") {
            itensAlvo = _demandaAtual.itens.filter(function (i) {
                return i.status === "demanda_recebida" || i.status === "nao_encontrado" || i.status === "em_identificacao" || i.status === "identificado";
            });
        } else if (tipo === "sem_estoque") {
            itensAlvo = _demandaAtual.itens.filter(function (i) { return i.status === "sem_estoque"; });
        } else if (tipo === "todos_faltantes") {
            itensAlvo = _demandaAtual.itens.filter(function (i) {
                return i.status === "nao_cadastrado" || i.status === "catalogado" || i.status === "demanda_recebida" || i.status === "nao_encontrado" || i.status === "sem_estoque";
            });
        }
        if (itensAlvo.length === 0) {
            _toast("Nenhum item aplicável para enviar p/ compras.", "warning");
            return;
        }
        if (!confirm("Deseja encaminhar " + itensAlvo.length + " item(ns) para a Fila de Compras?")) return;

        var s = _sessao;
        var por = s ? (s.login || s.nome || "sistema") : "sistema";
        var tl = { evento: "status_changed", de: "lote", para: "encaminhado_compras", por: por, obs: "Encaminhado em lote para Fila de Compras" };
        var itemIds = itensAlvo.map(function (i) { return i.id; });

        itensAlvo.forEach(function (i) { i.status = "encaminhado_compras"; });
        _renderDemandaDetalheBody();
        _toast("Encaminhando " + itemIds.length + " item(ns) para compras...", "info");

        if (typeof DemandaDB !== "undefined" && DemandaDB.updateItensBatch) {
            DemandaDB.updateItensBatch(_demandaAtual.id, itemIds, { status: "encaminhado_compras" }, tl)
                .then(function () {
                    _toast(itemIds.length + " item(ns) encaminhado(s) para a Fila de Compras com sucesso!", "success");
                    loadDemandasLista(_filterAtual);
                })
                .catch(function (err) {
                    console.error("Erro ao atualizar lote:", err);
                    _toast("Erro ao enviar lote: " + (err.message || err), "error");
                });
        }
    }

    function enviarItensParaOrcamentoLote() {
        if (!_demandaAtual || !_demandaAtual.itens) return;
        var itensAlvo = _demandaAtual.itens.filter(function (i) {
            return i.status === "estoque_disponivel" || i.status === "estoque_parcial";
        });
        if (itensAlvo.length === 0) {
            _toast("Nenhum item com estoque para orçar.", "warning");
            return;
        }
        if (!confirm("Deseja avançar " + itensAlvo.length + " item(ns) em estoque para a Proposta / Orçamento?")) return;

        var s = _sessao;
        var por = s ? (s.login || s.nome || "sistema") : "sistema";
        var tl = { evento: "status_changed", de: "estoque", para: "proposta_enviada", por: por, obs: "Itens avançados em lote para proposta" };
        var itemIds = itensAlvo.map(function (i) { return i.id; });

        itensAlvo.forEach(function (i) { i.status = "proposta_enviada"; });
        _renderDemandaDetalheBody();
        _toast("Avançando " + itemIds.length + " item(ns) para proposta...", "info");

        if (typeof DemandaDB !== "undefined" && DemandaDB.updateItensBatch) {
            DemandaDB.updateItensBatch(_demandaAtual.id, itemIds, { status: "proposta_enviada" }, tl)
                .then(function () {
                    _toast(itemIds.length + " item(ns) avançados para Proposta com sucesso!", "success");
                    loadDemandasLista(_filterAtual);
                })
                .catch(function (err) {
                    _toast("Erro ao avançar lote: " + (err.message || err), "error");
                });
        }
    }

    function consultarFiliaisLote() {
        if (!_demandaAtual || !_demandaAtual.itens) return;
        var itensAlvo = _demandaAtual.itens.filter(function (i) { return i.status === "sem_estoque"; });
        if (itensAlvo.length === 0) {
            _toast("Nenhum item sem estoque para consultar filiais.", "warning");
            return;
        }
        var s = _sessao;
        var por = s ? (s.login || s.nome || "sistema") : "sistema";
        var tl = { evento: "status_changed", de: "sem_estoque", para: "consulta_outras_filiais", por: por, obs: "Consulta de filiais em lote" };
        var itemIds = itensAlvo.map(function (i) { return i.id; });

        itensAlvo.forEach(function (i) { i.status = "consulta_outras_filiais"; });
        _renderDemandaDetalheBody();

        if (typeof DemandaDB !== "undefined" && DemandaDB.updateItensBatch) {
            DemandaDB.updateItensBatch(_demandaAtual.id, itemIds, { status: "consulta_outras_filiais" }, tl)
                .then(function () {
                    _toast(itemIds.length + " item(ns) enviados para Consulta de Outras Filiais!", "success");
                    loadDemandasLista(_filterAtual);
                })
                .catch(function (err) {
                    _toast("Erro: " + (err.message || err), "error");
                });
        }
    }

    async function reavaliarEstoque(demandaId) {
        var id = demandaId || (_demandaAtual ? _demandaAtual.id : null);
        if (!id) {
            _toast("Nenhuma cotação selecionada.", "warning");
            return;
        }

        if (!_demandaAtual || !_demandaAtual.itens || _demandaAtual.itens.length === 0) {
            _toast("A cotação não possui itens para reavaliar.", "info");
            return;
        }

        var itens = _demandaAtual.itens;
        _toast("Reavaliando estoque no ERP Maxdata e Base Técnica...", "info");

        var btnReavaliar = document.querySelector("button[onclick*='reavaliarEstoque']");
        var textoOriginal = btnReavaliar ? btnReavaliar.innerHTML : "";
        if (btnReavaliar) {
            btnReavaliar.disabled = true;
            btnReavaliar.innerHTML = "<span class='material-icons-round' style='font-size:.95rem;animation:spin 1s linear infinite'>sync</span> Reavaliando...";
        }

        var atualizados = 0;
        var comEstoque = 0;
        var semEstoque = 0;

        try {
            if (_baseTecnicaPecas.length === 0 && typeof _PECA_MESTRE_SEED !== "undefined") {
                _baseTecnicaPecas = JSON.parse(JSON.stringify(_PECA_MESTRE_SEED));
            }

            for (var i = 0; i < itens.length; i++) {
                var item = itens[i];
                var refBusca = (item.erpCodigoFab || item.refOriginal || "").trim();
                var codErp = (item.erpProdutoId || "").trim();
                var descBusca = (item.erpProdutoDesc || item.descOriginal || "").trim();

                var produtoEncontrado = null;

                // 1. Tenta buscar via DemandaSearch por código ERP ou referência/código de fábrica
                var queryRef = codErp || refBusca;
                if (queryRef && queryRef.length >= 2) {
                    try {
                        if (typeof DemandaSearch !== "undefined" && DemandaSearch.search) {
                            var res = await DemandaSearch.search(queryRef, { limit: 5, forceRefresh: true });
                            if (res && res.length > 0) {
                                produtoEncontrado = res[0];
                            }
                        }
                    } catch (e) {
                        console.warn("[DemandaApp] Erro na busca DemandaSearch por código/ref:", item.id, e);
                    }
                }

                // 1.1 Se não encontrou por ref/código exato, tenta via smartMatch com alta confiança
                if (!produtoEncontrado && typeof DemandaSearch !== "undefined" && typeof DemandaSearch.smartMatch === "function") {
                    try {
                        var mSmart = DemandaSearch.smartMatch({
                            refOriginal: item.refOriginal,
                            descOriginal: item.descOriginal,
                            precoConcorrente: item.precoConcorrente
                        });
                        if (mSmart && (mSmart.score >= 90 || mSmart.confidencia === 'alta')) {
                            produtoEncontrado = mSmart;
                        }
                    } catch (e) {
                        console.warn("[DemandaApp] Erro na busca smartMatch:", item.id, e);
                    }
                }

                // 2. Fallback: Lista em memória de produtos ERP
                if (!produtoEncontrado && _produtosErpList && _produtosErpList.length > 0) {
                    var refUpper = refBusca.toUpperCase();
                    produtoEncontrado = _produtosErpList.find(function (p) {
                        if (codErp && String(p.codigoErp) === codErp) return true;
                        if (refUpper && (p.codigoFab || "").toUpperCase() === refUpper) return true;
                        if (refUpper && (p.codigoOriginal || "").toUpperCase() === refUpper) return true;
                        return false;
                    });
                }

                // 3. Fallback: Base Técnica Mestre
                var pecaMestre = null;
                if (!produtoEncontrado && _baseTecnicaPecas && _baseTecnicaPecas.length > 0) {
                    var refNorm = refBusca.toUpperCase().replace(/[^A-Z0-9]/g, "");
                    pecaMestre = _baseTecnicaPecas.find(function (pm) {
                        var oemNorm = (pm.refOem || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
                        if (oemNorm && oemNorm === refNorm) return true;
                        if (pm.equivalentes) {
                            return pm.equivalentes.some(function (eq) {
                                var eqNorm = (eq.ref || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
                                return eqNorm && eqNorm === refNorm;
                            });
                        }
                        return false;
                    });
                }

                var fieldsToUpdate = {};
                var novoStatus = item.status;
                var qtdeSol = Number(item.qtdeSolicitada || 1);

                if (produtoEncontrado) {
                    var saldo = Number(produtoEncontrado.estoque || produtoEncontrado.saldoEstoque || 0);
                    var preco = Number(produtoEncontrado.preco || produtoEncontrado.precoVenda || produtoEncontrado.valorVenda || 0);

                    if (saldo >= qtdeSol) {
                        novoStatus = "estoque_disponivel";
                        fieldsToUpdate.qtdeDisponivel = qtdeSol;
                        fieldsToUpdate.qtdeFaltante = 0;
                        comEstoque++;
                    } else if (saldo > 0) {
                        novoStatus = "estoque_parcial";
                        fieldsToUpdate.qtdeDisponivel = saldo;
                        fieldsToUpdate.qtdeFaltante = qtdeSol - saldo;
                        comEstoque++;
                    } else {
                        novoStatus = "sem_estoque";
                        fieldsToUpdate.qtdeDisponivel = 0;
                        fieldsToUpdate.qtdeFaltante = qtdeSol;
                        semEstoque++;
                    }

                    fieldsToUpdate.status = novoStatus;
                    fieldsToUpdate.estoqueFilial = saldo;
                    if (preco > 0) fieldsToUpdate.precoUnitario = preco;
                    if (produtoEncontrado.erpProdutoId || produtoEncontrado.id) {
                        fieldsToUpdate.erpProdutoId = String(produtoEncontrado.erpProdutoId || produtoEncontrado.id);
                    }
                    if (produtoEncontrado.erpProdutoDesc || produtoEncontrado.descricao) {
                        fieldsToUpdate.erpProdutoDesc = produtoEncontrado.erpProdutoDesc || produtoEncontrado.descricao;
                    }
                    if (produtoEncontrado.fabricante) {
                        fieldsToUpdate.fabricante = produtoEncontrado.fabricante;
                    }
                    if (produtoEncontrado.codigoFab) {
                        fieldsToUpdate.erpCodigoFab = produtoEncontrado.codigoFab;
                    }
                } else if (pecaMestre) {
                    novoStatus = "catalogado";
                    fieldsToUpdate.status = novoStatus;
                    fieldsToUpdate.parteMestreId = pecaMestre.id;
                    fieldsToUpdate.qtdeDisponivel = 0;
                    fieldsToUpdate.qtdeFaltante = qtdeSol;
                    if (pecaMestre.marca) fieldsToUpdate.fabricante = pecaMestre.marca;
                    semEstoque++;
                }

                if (novoStatus !== item.status || fieldsToUpdate.estoqueFilial !== undefined) {
                    atualizados++;
                    var statusAnterior = item.status;
                    Object.assign(item, fieldsToUpdate);
                    if (typeof DemandaDB !== "undefined" && DemandaDB.updateItem) {
                        var tl = {
                            evento: "estoque_reavaliado",
                            de: statusAnterior,
                            para: novoStatus,
                            por: (_sessao && _sessao.nome) || "sistema",
                            obs: "Reavaliação automática de estoque",
                            em: new Date().toISOString()
                        };
                        await DemandaDB.updateItem(id, item.id, fieldsToUpdate, tl).catch(function (err) {
                            console.warn("[DemandaApp] Falha ao atualizar item no Firestore:", item.id, err);
                        });
                    }
                }
            }

            if (typeof DemandaDB !== "undefined" && DemandaDB.recalcTotals) {
                await DemandaDB.recalcTotals(id).catch(function () { });
            }

            if (typeof DemandaDB !== "undefined" && DemandaDB.getDemanda && DemandaDB.getItens) {
                var res = await Promise.all([DemandaDB.getDemanda(id), DemandaDB.getItens(id)]);
                _demandaAtual = { id: id, data: res[0], itens: res[1] };
            }

            _renderDemandaDetalheBody();
            _toast("Estoque reavaliado com sucesso! " + comEstoque + " com estoque, " + semEstoque + " faltantes.", "success");
        } catch (err) {
            console.error("[DemandaApp] Erro ao reavaliar estoque:", err);
            _toast("Erro ao reavaliar estoque: " + (err.message || String(err)), "error");
        } finally {
            if (btnReavaliar) {
                btnReavaliar.disabled = false;
                btnReavaliar.innerHTML = textoOriginal || "<span class='material-icons-round' style='font-size:.95rem'>sync</span> Reavaliar Estoque";
            }
        }
    }


    // ════════════════════════════════════════════════════════
    // AVANÇAR ESTADO DO ITEM → FIRESTORE
    // ════════════════════════════════════════════════════════

    function avancarItemStatus(itemId, novoStatus, selectEl) {
        if (!novoStatus || !_demandaAtual) return;
        if (selectEl) selectEl.value = ""; // reset imediatamente

        // Encontra o item na memória
        var item = null;
        for (var i = 0; i < _demandaAtual.itens.length; i++) {
            if (_demandaAtual.itens[i].id === itemId) { item = _demandaAtual.itens[i]; break; }
        }
        if (!item) { _toast("Item não encontrado.", "error"); return; }

        // Valida transição
        if (typeof DemandaStates !== "undefined") {
            var check = DemandaStates.canTransition(item.status, novoStatus);
            if (!check.valid) { _toast(check.reason, "error"); return; }
        }

        // Caso especial: venda_perdida → pede motivo
        if (novoStatus === "venda_perdida") {
            _confirmarVendaPerdida(itemId, item.status); return;
        }

        // Caso especial: estoque_disponivel ou estoque_parcial → verifica quantidade
        if ((novoStatus === "estoque_disponivel" || novoStatus === "estoque_parcial") && (item.qtdeSolicitada || 1) > 1) {
            _confirmarQuantidadeParcial(itemId, item.status, novoStatus); return;
        }

        // Persiste
        _persistirTransicao(itemId, item.status, novoStatus, "");
    }

    function _persistirTransicao(itemId, deStatus, paraStatus, obs) {
        if (typeof DemandaDB === "undefined") { _toast("DemandaDB indisponível.", "error"); return; }

        var s = _sessao;
        var por = s ? (s.login || s.nome || "sistema") : "sistema";

        var timelineEntry = { evento: "status_changed", de: deStatus, para: paraStatus, por: por, obs: obs };

        DemandaDB.updateItem(_demandaAtual.id, itemId, { status: paraStatus }, timelineEntry)
            .then(function () {
                // Atualiza memória local
                for (var i = 0; i < _demandaAtual.itens.length; i++) {
                    if (_demandaAtual.itens[i].id === itemId) {
                        _demandaAtual.itens[i].status = paraStatus;
                        break;
                    }
                }
                var sc = (typeof DemandaStates !== "undefined") ? DemandaStates.get(paraStatus) : { label: paraStatus };
                _toast("Status avançado para: " + sc.label, "success");
                if (_demandaAtual && _demandaAtual._fromOrcamento) {
                    loadOrcamento();
                } else {
                    _renderDemandaDetalheBody();
                }
                // Atualiza a lista de demandas em background
                loadDemandasLista(_filterAtual);
            })
            .catch(function (err) {
                _toast("Erro ao avançar: " + (err.message || err), "error");
            });
    }

    function _confirmarVendaPerdida(itemId, deStatus) {
        if (typeof DemandaStates === "undefined") { _persistirTransicao(itemId, deStatus, "venda_perdida", ""); return; }
        var motivos = DemandaStates.MOTIVOS_PERDA;
        var opts = motivos.map(function (m) { return "<option value='" + m.key + "'>" + m.label + "</option>"; }).join("");

        // Pequeno modal inline via confirm-like approach usando div overlay temporário
        var overlay = document.createElement("div");
        overlay.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center";
        overlay.innerHTML =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border);border-radius:var(--radius-lg);padding:1.5rem;width:360px;max-width:90vw'>" +
            "<h4 style='margin:0 0 1rem;display:flex;align-items:center;gap:.5rem'>" +
            "<span class='material-icons-round' style='color:var(--accent-danger)'>cancel</span>Registrar Venda Perdida</h4>" +
            "<label style='font-size:.82rem;color:var(--text-secondary);display:block;margin-bottom:.4rem'>Motivo da perda:</label>" +
            "<select id='_motivoPerdaSelect' style='width:100%;background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.45rem .7rem;color:var(--text-primary);margin-bottom:.75rem'>" +
            opts + "</select>" +
            "<label style='font-size:.82rem;color:var(--text-secondary);display:block;margin-bottom:.4rem'>Observação (opcional):</label>" +
            "<input id='_motivoPerdaObs' type='text' placeholder='Detalhes...' " +
            "style='width:100%;background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.45rem .7rem;color:var(--text-primary);box-sizing:border-box;margin-bottom:1rem'>" +
            "<div style='display:flex;gap:.5rem;justify-content:flex-end'>" +
            "<button onclick='this.closest(\"div[style*=inset]\").remove()' " +
            "style='background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.4rem .9rem;color:var(--text-secondary);cursor:pointer'>Cancelar</button>" +
            "<button id='_btnConfirmarPerda' " +
            "style='background:var(--accent-danger);border:none;border-radius:6px;padding:.4rem 1rem;color:#fff;cursor:pointer;font-weight:600'>Confirmar Perda</button>" +
            "</div></div>";
        document.body.appendChild(overlay);

        document.getElementById("_btnConfirmarPerda").onclick = function () {
            var motivo = document.getElementById("_motivoPerdaSelect").value;
            var obs = (document.getElementById("_motivoPerdaObs").value || "").trim();
            var obsStr = "Motivo: " + motivo + (obs ? " — " + obs : "");
            overlay.remove();
            _registrarPerdaDMD(itemId, motivo, obs);
            _persistirTransicao(itemId, deStatus, "venda_perdida", obsStr);
        };
    }


    // ════════════════════════════════════════════════════════
    // VIEW: DASHBOARD — KPIs DE INTELIGÊNCIA
    // ════════════════════════════════════════════════════════

    function loadDashboard() {
        var container = document.getElementById("dashboardContainer");
        if (!container) return;
        container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='font-size:2rem;animation:spin 1s linear infinite'>sync</span>" +
            "<p style='margin-top:.5rem;font-size:.85rem'>Carregando KPIs...</p></div>";

        if (typeof DemandaDB === "undefined") {
            container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>DemandaDB indisponível.</p>"; return;
        }

        _popularSelFilialRelatorio("selFilialDashboard");
        DemandaDB.getDashboardStats(_filialRelatorio || null)
            .then(function (s) {
                var SL = { aberta: "Abertas", em_atendimento: "Em Atendimento", encerrada: "Encerradas", cancelada: "Canceladas" };
                var SC = { aberta: "#6366f1", em_atendimento: "#f59e0b", encerrada: "#10b981", cancelada: "#6b7280" };

                // KPI cards
                var kpis = [
                    { icon: "receipt_long", label: "Total Cotações", val: s.totalDemandas, color: "#6366f1" },
                    { icon: "inventory", label: "Itens Recebidos", val: s.totalItens, color: "#3b82f6" },
                    { icon: "manage_search", label: "Identificados", val: s.totalIdentificados, color: "#f59e0b" },
                    { icon: "check_circle", label: "Com Estoque", val: s.totalComEstoque, color: "#10b981" },
                    { icon: "inventory_2", label: "Sem Estoque", val: s.totalSemEstoque, color: "#ef4444" },
                    { icon: "cancel", label: "Venda Perdida", val: s.totalPerdidos, color: "#6b7280" },
                ];

                var kpiHtml = "<div style='display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:1rem;margin-bottom:2rem'>" +
                    kpis.map(function (k) {
                        return "<div style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.1rem 1.25rem;display:flex;flex-direction:column;gap:.4rem'>" +
                            "<div style='display:flex;align-items:center;gap:.5rem;margin-bottom:.2rem'>" +
                            "<span class='material-icons-round' style='font-size:1.1rem;color:" + k.color + "'>" + k.icon + "</span>" +
                            "<span style='font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.05em'>" + k.label + "</span>" +
                            "</div>" +
                            "<span style='font-size:1.75rem;font-weight:800;color:" + k.color + "'>" + k.val + "</span>" +
                            "</div>";
                    }).join("") + "</div>";

                // Taxas como barras de progresso
                var taxas = [
                    { label: "Taxa de Identificação", val: s.taxaIdentificacao, color: "#f59e0b", desc: s.totalIdentificados + " de " + s.totalItens + " itens identificados" },
                    { label: "Taxa de Estoque", val: s.taxaEstoque, color: "#10b981", desc: s.totalComEstoque + " de " + s.totalIdentificados + " têm estoque disponível" },
                    { label: "Taxa de Venda Perdida", val: s.taxaPerda, color: "#ef4444", desc: s.totalPerdidos + " de " + s.totalItens + " itens perdidos" },
                ];

                var taxasHtml = "<div style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem;margin-bottom:2rem'>" +
                    "<h4 style='margin:0 0 1.25rem;font-size:.9rem;color:var(--text-primary)'>Indicadores de Performance</h4>" +
                    taxas.map(function (t) {
                        return "<div style='margin-bottom:1.1rem'>" +
                            "<div style='display:flex;justify-content:space-between;margin-bottom:.3rem'>" +
                            "<span style='font-size:.82rem;color:var(--text-secondary)'>" + t.label + "</span>" +
                            "<span style='font-size:.82rem;font-weight:700;color:" + t.color + "'>" + t.val + "%</span>" +
                            "</div>" +
                            "<div style='height:6px;background:var(--border-color);border-radius:4px;overflow:hidden'>" +
                            "<div style='height:100%;width:" + t.val + "%;background:" + t.color + ";border-radius:4px;transition:width .5s'></div></div>" +
                            "<div style='font-size:.72rem;color:var(--text-secondary);margin-top:.2rem'>" + t.desc + "</div>" +
                            "</div>";
                    }).join("") + "</div>";

                // Demandas por status
                var statusKeys = Object.keys(s.porStatus);
                var statusHtml = statusKeys.length === 0 ? "" :
                    "<div style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem'>" +
                    "<h4 style='margin:0 0 1.25rem;font-size:.9rem;color:var(--text-primary)'>Cotações por Status</h4>" +
                    "<div style='display:flex;flex-direction:column;gap:.5rem'>" +
                    statusKeys.map(function (sk) {
                        var cnt = s.porStatus[sk] || 0;
                        var pct = s.totalDemandas > 0 ? Math.round((cnt / s.totalDemandas) * 100) : 0;
                        var cor = SC[sk] || "#6b7280";
                        var lbl = SL[sk] || sk;
                        return "<div>" +
                            "<div style='display:flex;justify-content:space-between;margin-bottom:.25rem'>" +
                            "<span style='font-size:.82rem;color:var(--text-secondary)'>" + lbl + "</span>" +
                            "<span style='font-size:.82rem;font-weight:700;color:" + cor + "'>" + cnt + " (" + pct + "%)</span></div>" +
                            "<div style='height:5px;background:var(--border-color);border-radius:4px;overflow:hidden'>" +
                            "<div style='height:100%;width:" + pct + "%;background:" + cor + ";border-radius:4px'></div></div>" +
                            "</div>";
                    }).join("") + "</div></div>";

                // Carrega radar de itens pendentes de compras e demandas reprimidas
                DemandaDB.listItensFila(80).then(function (itensFila) {
                    var semCadastro = [];
                    var semEstoqueRecorrente = [];
                    var marcasCount = {};

                    (itensFila || []).forEach(function (it) {
                        var st = it.status || "peca_nao_cadastrada";
                        var ref = (it.refOriginal || it.erpCodigoFab || "?").toUpperCase();
                        var desc = (it.descOriginal || it.erpProdutoDesc || "Item sem descrição").toUpperCase();
                        var qtde = Number(it.qtdeSolicitada || it.qtde || 1);

                        // Mapeia marcas para distribuição
                        var fullText = ref + " " + desc + " " + (it.fabricante || "");
                        ["JOHN DEERE", "CASE", "NEW HOLLAND", "VALTRA", "MASSEY", "KUHN", "STARA", "JACTO", "TATU", "BALDAN", "JAN", "VENCE TUDO", "JUMIL", "SEMEATO", "PICCIN", "ZF"].forEach(function (m) {
                            if (fullText.indexOf(m) !== -1) {
                                marcasCount[m] = (marcasCount[m] || 0) + qtde;
                            }
                        });

                        if (st === "peca_nao_cadastrada" || st === "peca_nao_encontrada" || st === "demanda_recebida" || st === "demanda_registrada" || st === "novo" || st === "catalogado") {
                            var achou = semCadastro.find(function (x) { return x.ref === ref; });
                            if (achou) { achou.qtde += qtde; achou.pedidos++; }
                            else { semCadastro.push({ ref: ref, desc: desc, qtde: qtde, pedidos: 1, status: st }); }
                        } else if (st === "sem_estoque") {
                            var achouEst = semEstoqueRecorrente.find(function (x) { return x.ref === ref; });
                            var precoEst = Number(it.precoUnitario || it.preco || 0);
                            if (achouEst) { achouEst.qtde += qtde; achouEst.pedidos++; }
                            else { semEstoqueRecorrente.push({ ref: ref, desc: desc, qtde: qtde, pedidos: 1, preco: precoEst }); }
                        }
                    });

                    semCadastro.sort(function (a, b) { return b.qtde - a.qtde; });
                    semEstoqueRecorrente.sort(function (a, b) { return b.qtde - a.qtde; });

                    var radarHtml = "<div style='display:grid;grid-template-columns:1fr 1fr;gap:1.25rem;margin-top:2rem'>" +
                        "<div style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem'>" +
                        "<div style='display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem'>" +
                        "<h4 style='margin:0;font-size:.9rem;color:var(--text-primary);display:flex;align-items:center;gap:.4rem'>" +
                        "<span class='material-icons-round' style='color:#ef4444;font-size:1.1rem'>radar</span> Radar de Peças Sem Cadastro (Demanda Reprimida)</h4>" +
                        "<span style='font-size:.72rem;color:var(--text-secondary)'>" + semCadastro.length + " itens</span>" +
                        "</div>" +
                        (semCadastro.length === 0 ? "<p style='font-size:.8rem;color:var(--text-secondary);padding:1rem 0'>Nenhuma peça pendente de cadastro.</p>" :
                            "<div style='display:flex;flex-direction:column;gap:.5rem;max-height:300px;overflow-y:auto'>" +
                            semCadastro.slice(0, 10).map(function (sc) {
                                return "<div style='display:flex;justify-content:space-between;align-items:center;padding:.4rem .6rem;background:rgba(255,255,255,.02);border-radius:6px;border-left:3px solid #ef4444'>" +
                                    "<div style='overflow:hidden;padding-right:.5rem'>" +
                                    "<strong style='font-size:.8rem;color:var(--text-primary)'>" + _esc(sc.ref) + "</strong>" +
                                    "<div style='font-size:.7rem;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>" + _esc(sc.desc) + "</div>" +
                                    "</div>" +
                                    "<div style='text-align:right;flex-shrink:0'>" +
                                    "<span style='font-size:.78rem;font-weight:700;color:var(--text-primary)'>" + sc.qtde + " UN</span>" +
                                    "<div style='font-size:.65rem;color:var(--text-secondary)'>" + sc.pedidos + " cotações</div>" +
                                    "</div>" +
                                    "</div>";
                            }).join("") + "</div>") +
                        "</div>" +

                        "<div style='background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem'>" +
                        "<div style='display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem'>" +
                        "<h4 style='margin:0;font-size:.9rem;color:var(--text-primary);display:flex;align-items:center;gap:.4rem'>" +
                        "<span class='material-icons-round' style='color:#f59e0b;font-size:1.1rem'>trending_down</span> Demanda Recorrente Sem Estoque (Ruptura)</h4>" +
                        "<span style='font-size:.72rem;color:var(--text-secondary)'>" + semEstoqueRecorrente.length + " itens</span>" +
                        "</div>" +
                        (semEstoqueRecorrente.length === 0 ? "<p style='font-size:.8rem;color:var(--text-secondary);padding:1rem 0'>Sem itens em ruptura no momento.</p>" :
                            "<div style='display:flex;flex-direction:column;gap:.5rem;max-height:300px;overflow-y:auto'>" +
                            semEstoqueRecorrente.slice(0, 10).map(function (se) {
                                return "<div style='display:flex;justify-content:space-between;align-items:center;padding:.4rem .6rem;background:rgba(255,255,255,.02);border-radius:6px;border-left:3px solid #f59e0b'>" +
                                    "<div style='overflow:hidden;padding-right:.5rem'>" +
                                    "<strong style='font-size:.8rem;color:var(--text-primary)'>" + _esc(se.ref) + "</strong>" +
                                    "<div style='font-size:.7rem;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>" + _esc(se.desc) + "</div>" +
                                    "</div>" +
                                    "<div style='text-align:right;flex-shrink:0'>" +
                                    "<span style='font-size:.78rem;font-weight:700;color:#f59e0b'>" + se.qtde + " UN</span>" +
                                    (se.preco ? "<div style='font-size:.65rem;color:var(--text-secondary)'>R$ " + (se.preco * se.qtde).toFixed(2).replace(".", ",") + " est.</div>" : "") +
                                    "</div>" +
                                    "</div>";
                            }).join("") + "</div>") +
                        "</div>" +
                        "</div>";

                    container.innerHTML = kpiHtml + taxasHtml + statusHtml + radarHtml;
                }).catch(function () {
                    container.innerHTML = kpiHtml + taxasHtml + statusHtml;
                });
            })
            .catch(function (err) {
                container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>Erro ao carregar: " + _esc(err.message || err) + "</p>";
            });
    }

    // ════════════════════════════════════════════════════════
    // VIEW: FILA DE COMPRAS
    // ════════════════════════════════════════════════════════

    function loadFilaCompras() {
        var container = document.getElementById("comprasContainer");
        if (!container) return;
        container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='font-size:2rem;animation:spin 1s linear infinite'>sync</span>" +
            "<p style='margin-top:.5rem;font-size:.85rem'>Carregando fila...</p></div>";

        if (typeof DemandaDB === "undefined") {
            container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>DemandaDB indisponível.</p>"; return;
        }

        DemandaDB.listItensFila(80)
            .then(function (itens) {
                if (itens.length === 0) {
                    container.innerHTML =
                        "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                        "<span class='material-icons-round' style='font-size:3rem;opacity:.3'>shopping_cart</span>" +
                        "<h4 style='margin:.75rem 0 .25rem;color:var(--text-primary)'>Fila vazia</h4>" +
                        "<p style='font-size:.85rem'>Nenhum item aguardando compra no momento.</p></div>";
                    return;
                }

                var SLBL = { sem_estoque: "Sem Estoque", encaminhado_compras: "Em Compras", cotacao_fornecedor: "Cotando", compra_possivel: "Compra Possível" };
                var SCOR = { sem_estoque: "#ef4444", encaminhado_compras: "#8b5cf6", cotacao_fornecedor: "#f97316", compra_possivel: "#10b981" };

                // Agrupa por status
                var grupos = {};
                itens.forEach(function (item) {
                    if (!grupos[item.status]) grupos[item.status] = [];
                    grupos[item.status].push(item);
                });

                var html = "<div style='padding:1rem 1.5rem'>" +
                    "<div style='display:flex;align-items:center;gap:.75rem;margin-bottom:1.25rem;flex-wrap:wrap'>" +
                    "<span style='font-size:.88rem;font-weight:700'>" + itens.length + " " + (itens.length === 1 ? "item" : "itens") + " na fila</span>" +
                    "<button class='btn btn-secondary btn-sm' onclick='DemandaApp.loadFilaCompras()' style='margin-left:auto'>" +
                    "<span class='material-icons-round'>refresh</span> Atualizar</button>" +
                    "</div>";

                Object.keys(grupos).forEach(function (status) {
                    var grpItens = grupos[status];
                    var cor = SCOR[status] || "#6366f1";
                    var lbl = SLBL[status] || status;

                    html += "<div style='margin-bottom:1.5rem'>" +
                        "<div style='display:flex;align-items:center;gap:.5rem;margin-bottom:.75rem;padding-bottom:.5rem;border-bottom:1px solid var(--border-color)'>" +
                        "<span class='material-icons-round' style='color:" + cor + ";font-size:1rem'>shopping_cart</span>" +
                        "<span style='font-weight:700;color:" + cor + "'>" + lbl + "</span>" +
                        "<span style='font-size:.75rem;color:var(--text-secondary);margin-left:.25rem'>(" + grpItens.length + ")</span></div>" +
                        "<div style='overflow-x:auto'><table style='width:100%;border-collapse:collapse;font-size:.82rem'>" +
                        "<thead><tr style='border-bottom:1px solid var(--border-color)'>" +
                        ["Referência", "Descrição", "Qtd Solicitada", "Demanda", "Ação"].map(function (h) {
                            return "<th style='padding:.35rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:600;text-transform:uppercase'>" + h + "</th>";
                        }).join("") + "</tr></thead><tbody>" +
                        grpItens.map(function (item) {
                            var nexts = (typeof DemandaStates !== "undefined") ? DemandaStates.nextStates(item.status) : [];
                            var acaoHtml = nexts.length === 0 ? "—" :
                                "<select onchange=\"DemandaApp.avancarItemFilaCompras('" + _esc(item.id) + "','" + _esc(item.demandaId) + "',this.value,this)\" " +
                                "style='background:var(--bg-dark);border:1px solid var(--border);border-radius:5px;padding:.2rem .4rem;color:var(--text-primary);font-size:.73rem;cursor:pointer'>" +
                                "<option value=''>Avançar...</option>" +
                                nexts.map(function (n) { return "<option value='" + n.key + "'>" + n.label + "</option>"; }).join("") +
                                "</select>";
                            return "<tr style='border-bottom:1px solid rgba(255,255,255,.04)'>" +
                                "<td style='padding:.4rem .6rem;font-weight:600'>" + _esc(item.refOriginal || "—") + "</td>" +
                                "<td style='padding:.4rem .6rem;color:var(--text-secondary);max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" + _esc(item.descOriginal || "—") + "</td>" +
                                "<td style='padding:.4rem .6rem;text-align:center'>" + (item.qtdeSolicitada || 1) + "</td>" +
                                "<td style='padding:.4rem .6rem'>" +
                                "<a onclick=\"DemandaApp.abrirDemanda('" + _esc(item.demandaId) + "')\" style='color:var(--primary-color);cursor:pointer;font-size:.78rem;text-decoration:underline'>" +
                                (item.demandaId ? item.demandaId.substring(0, 8) + "..." : "—") + "</a></td>" +
                                "<td style='padding:.4rem .6rem'>" + acaoHtml + "</td>" +
                                "</tr>";
                        }).join("") +
                        "</tbody></table></div></div>";
                });
                html += "</div>";
                container.innerHTML = html;
            })
            .catch(function (err) {
                container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>Erro: " + _esc(err.message || err) + "</p>";
            });
    }

    // Avança estado de item direto pela fila de compras (sem _demandaAtual)
    function avancarItemFilaCompras(itemId, demandaId, novoStatus, selectEl) {
        if (!novoStatus || !demandaId) return;
        if (selectEl) selectEl.value = "";
        if (typeof DemandaDB === "undefined") { _toast("DemandaDB indisponível.", "error"); return; }
        var s = _sessao;
        var por = s ? (s.login || s.nome || "sistema") : "sistema";
        DemandaDB.updateItem(demandaId, itemId, { status: novoStatus }, { evento: "status_changed", por: por, obs: "" })
            .then(function () {
                var sc = (typeof DemandaStates !== "undefined") ? DemandaStates.get(novoStatus) : { label: novoStatus };
                _toast("Status avançado: " + sc.label, "success");
                setTimeout(function () { loadFilaCompras(); }, 300);
            })
            .catch(function (err) { _toast("Erro: " + (err.message || err), "error"); });
    }

    // ════════════════════════════════════════════════════════
    // AUTOSAVE DE RASCUNHO
    // ════════════════════════════════════════════════════════

    var _RASCUNHO_KEY = "demanda_rascunho";

    function _autosave() {
        try {
            var tid = _sessao ? (_sessao.tenantId || "default") : "default";
            sessionStorage.setItem(_RASCUNHO_KEY + "_" + tid, JSON.stringify({
                itens: _itens, cliente: _clienteAtual, ts: Date.now()
            }));
        } catch (e) { }
    }

    function _restoreRascunho() {
        try {
            var tid = _sessao ? (_sessao.tenantId || "default") : "default";
            var raw = sessionStorage.getItem(_RASCUNHO_KEY + "_" + tid);
            if (!raw) return;
            var data = JSON.parse(raw);
            if (!data || !data.itens || data.itens.length === 0) return;
            if (Date.now() - data.ts > 24 * 60 * 60 * 1000) return;
            if (confirm("H\u00e1 um rascunho salvo com " + data.itens.length + " item(s). Deseja restaurar?")) {
                _itens = data.itens;
                if (data.cliente) {
                    _clienteAtual = data.cliente;
                    var elNome = document.getElementById("clienteNome");
                    if (elNome) elNome.value = data.cliente.nome || "";
                }
                renderItens();
                _toast("Rascunho restaurado com " + _itens.length + " item(s).", "success");
            }
        } catch (e) { }
    }

    function _limparRascunho() {
        try {
            var tid = _sessao ? (_sessao.tenantId || "default") : "default";
            sessionStorage.removeItem(_RASCUNHO_KEY + "_" + tid);
        } catch (e) { }
    }

    // ════════════════════════════════════════════════════════
    // TIMELINE VISUAL POR ITEM
    // ════════════════════════════════════════════════════════

    function _renderTimeline(item) {
        var tl = item.timeline || [];
        if (tl.length === 0) return "<p style='color:var(--text-secondary);font-size:.8rem;padding:.3rem 0'>Nenhum evento registrado.</p>";
        var html = "<div style='position:relative;padding-left:1.1rem;border-left:2px solid var(--border-color)'>";
        tl.slice().reverse().forEach(function (e) {
            var sc = (typeof DemandaStates !== "undefined" && e.para) ? DemandaStates.get(e.para) : { label: e.para || "?", color: "#6366f1" };
            var dt = e.em ? new Date(e.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
            html += "<div style='position:relative;margin-bottom:.65rem'>" +
                "<div style='position:absolute;left:-1.32rem;top:.3rem;width:.55rem;height:.55rem;border-radius:50%;background:" + sc.color + "'></div>" +
                "<div style='font-size:.72rem;color:var(--text-secondary)'>" + _esc(dt) + (e.por ? " \u00b7 " + _esc(e.por) : "") + "</div>" +
                "<div style='font-size:.78rem;font-weight:600;color:" + sc.color + "'>" + _esc(sc.label || e.para || "?") + "</div>" +
                (e.obs ? "<div style='font-size:.75rem;color:var(--text-secondary);margin-top:.1rem'>" + _esc(e.obs) + "</div>" : "") +
                "</div>";
        });
        return html + "</div>";
    }

    function toggleItemTimeline(itemId) {
        var el = document.getElementById("timeline_" + itemId);
        if (!el) return;
        var open = el.style.display !== "none";
        el.style.display = open ? "none" : "";
        var btn = document.getElementById("btnTimeline_" + itemId);
        if (btn) btn.querySelector(".material-icons-round").textContent = open ? "history" : "expand_less";
    }

    // ════════════════════════════════════════════════════════
    // IDENTIFICAR ITEM VIA ERP — CRUZAMENTO DE SIMILARES
    // ════════════════════════════════════════════════════════

    var _buscaErpItemId = null;
    var _buscaErpItemRef = "";


    // ════════════════════════════════════════════════════════
    // SELOS VISUAIS DE GRAU DE CONFIANÇA (Prompt 2 — Seção 5.4)
    // ════════════════════════════════════════════════════════
    function getGrauConfiancaBadge(grau) {
        var g = String(grau || "").toLowerCase().trim();
        if (g === "1" || g.indexOf("oficial") !== -1 || g.indexOf("oem") !== -1) {
            return "<span class='badge-confianca badge-grau1' title='Grau 1: Código Oficial da Montadora (100% de Confiança)'>🛡️ Grau 1 · Oficial OEM</span>";
        }
        if (g === "2" || g.indexOf("catalogo") !== -1 || g.indexOf("catálogo") !== -1) {
            return "<span class='badge-confianca badge-grau2' title='Grau 2: Extraído de Catálogo Oficial do Fabricante (95% de Confiança)'>📘 Grau 2 · Catálogo</span>";
        }
        if (g === "3" || g.indexOf("confirmada") !== -1 || g.indexOf("tecnica") !== -1 || g.indexOf("técnica") !== -1) {
            return "<span class='badge-confianca badge-grau3' title='Grau 3: Equivalência Técnica Confirmada / Dimensionalmente Idêntica (90% de Confiança)'>🔧 Grau 3 · Conf. Técnica</span>";
        }
        if (g === "4" || g.indexOf("historica") !== -1 || g.indexOf("histórica") !== -1 || g.indexOf("historico") !== -1) {
            return "<span class='badge-confianca badge-grau4' title='Grau 4: Histórico de Venda Consolidado sem Devoluções (75% de Confiança)'>📜 Grau 4 · Histórico</span>";
        }
        return "<span class='badge-confianca badge-grau5' title='Grau 5: Sugestão Algorítmica / Similaridade de Código ou Descrição (50% de Confiança)'>💡 Grau 5 · Sugestão</span>";
    }

    function _abrirBuscaERP(itemId, refOriginal, descOriginal) {
        _buscaErpItemId = itemId;
        _buscaErpItemRef = refOriginal || "";
        var modal = document.getElementById("modalBuscaERP");
        if (!modal) { _toast("Modal ERP não encontrado.", "error"); return; }
        var inp = document.getElementById("inpBuscaERP");
        var termoInicial = (refOriginal || descOriginal || "").trim();
        if (inp) {
            inp.value = termoInicial;
            setTimeout(function () { inp.focus(); inp.select(); }, 100);
        }
        var res = document.getElementById("buscaERPResultados");
        if (res) {
            res.innerHTML = "<p style='color:var(--text-secondary);font-size:.83rem;padding:.5rem 0'>Pesquise por código original, similar, descrição ou aplicação de máquina...</p>";
        }
        modal.style.display = "flex";

        if (termoInicial.length >= 2) {
            _executarBuscaERP();
        }
    }

    function _fecharBuscaERP() {
        var modal = document.getElementById("modalBuscaERP");
        if (modal) modal.style.display = "none";
        _buscaErpItemId = null;
        _buscaErpItemRef = "";
        _buscaErpConferenciaIdx = null;
        _buscaErpCotacaoIdx = null;
    }

    function _executarBuscaERP() {
        var inp = document.getElementById("inpBuscaERP");
        var q = inp ? inp.value.trim() : "";
        if (q.length < 2) { _toast("Digite ao menos 2 caracteres.", "warning"); return; }
        var res = document.getElementById("buscaERPResultados");
        if (res) res.innerHTML = "<div style='padding:1.5rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:1.8rem;color:var(--accent-primary)'>sync</span>" +
            "<br><small style='margin-top:.4rem;display:inline-block'>Cruzando referências e aplicações no ERP...</small></div>";

        if (typeof DemandaSearch === "undefined") {
            if (res) res.innerHTML = "<p style='color:var(--accent-danger);font-size:.83rem'>DemandaSearch não disponível. Configure a integração ERP.</p>";
            return;
        }

        DemandaSearch.search(q, { filialId: (window.DemandaFilial ? DemandaFilial.atual() : 1), limit: 60 })
            .then(function (resultados) {
                if (!resultados || resultados.length === 0) {
                    if (res) res.innerHTML = "<div style='text-align:center;padding:1.5rem;color:var(--text-secondary)'>" +
                        "<span class='material-icons-round' style='font-size:2rem;opacity:.4'>search_off</span>" +
                        "<p style='font-size:.85rem;margin-top:.5rem'>Nenhum produto ou similar encontrado para \"<strong>" + _esc(q) + "</strong>\".</p>" +
                        "<p style='font-size:.75rem;color:var(--text-secondary)'>Dica: verifique se o código possui traços ou tente buscar pela descrição ou modelo da máquina.</p>" +
                        "</div>";
                    return;
                }

                // Ordenação inteligente:
                // Prioriza opções com estoque em qualquer filial + match exato/similar + filial atual
                var qClean = q.toUpperCase().replace(/[\s\-\.\/]/g, "");
                var filAtual = window.DemandaFilial && typeof DemandaFilial.atual === "function" ? Number(DemandaFilial.atual()) : 1;
                resultados.sort(function (a, b) {
                    var aEstoque = Number(a.estoqueFilial || a.estoque || 0);
                    var bEstoque = Number(b.estoqueFilial || b.estoque || 0);
                    var aFilBonus = Number(a.filialEstoqueId) === filAtual ? 10 : 0;
                    var bFilBonus = Number(b.filialEstoqueId) === filAtual ? 10 : 0;
                    var aScore = (aEstoque > 0 ? 1000 : 0) + (a.tipoMatch === "exato" ? 200 : (a.tipoMatch === "similar" ? 150 : 100)) + aFilBonus;
                    var bScore = (bEstoque > 0 ? 1000 : 0) + (b.tipoMatch === "exato" ? 200 : (b.tipoMatch === "similar" ? 150 : 100)) + bFilBonus;
                    if (bScore !== aScore) return bScore - aScore;
                    return bEstoque - aEstoque;
                });

                var headerHtml = "<div style='display:flex;justify-content:space-between;align-items:center;padding:.45rem .75rem;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.25);border-radius:6px;margin-bottom:.75rem'>" +
                    "<div style='font-size:.8rem;color:#60a5fa;font-weight:600'>" +
                    "<span class='material-icons-round' style='font-size:1rem;vertical-align:middle;margin-right:.3rem'>compare_arrows</span>" +
                    resultados.length + (resultados.length === 1 ? " opção encontrada (filiais/fornecedores)" : " opções encontradas entre filiais e fornecedores") +
                    "</div>" +
                    "<div style='font-size:.72rem;color:var(--text-secondary)'>Escolha filial e fornecedor para vincular</div>" +
                    "</div>";

                var html = resultados.map(function (p, idx) {
                    var estoque = p.estoqueFilial !== undefined ? p.estoqueFilial : (p.estoque !== undefined ? p.estoque : 0);
                    estoque = Number(estoque || 0);
                    var temEstoque = estoque > 0;
                    var badgeCor = temEstoque ? "#10b981" : "#f59e0b";
                    var estoqTxt = temEstoque ? "Estoque: " + estoque + " UN" : "Sem Estoque (0 UN)";
                    var fornNome = p.fornecedor || p.fabricante || "";
                    var filNome = p.filialEstoqueNome || (p.filialEstoqueId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(p.filialEstoqueId) : null);
                    var filBadge = _badgeFilialHtml(filNome, p.filialEstoqueId);

                    var refPrincipal = p.referencia || p.codigoFab || p.codigo || p.erpCodigoFab || "?";
                    var matchBadge = "";
                    var grauItem = p.confidencia || (p.tipoMatch === "exato" ? "oficial" : (p.tipoMatch === "similar" ? "confirmada" : "sugerida"));
                    var grauBadgeHtml = getGrauConfiancaBadge(grauItem);
                    if (p.tipoMatch === "exato") {
                        matchBadge = "<span style='font-size:.68rem;font-weight:700;padding:.12rem .4rem;border-radius:4px;background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3)'>✓ Código Exato</span> " + grauBadgeHtml;
                    } else if (p.tipoMatch === "similar") {
                        matchBadge = "<span style='font-size:.68rem;font-weight:700;padding:.12rem .4rem;border-radius:4px;background:rgba(59,130,246,.15);color:#60a5fa;border:1px solid rgba(59,130,246,.3)'>🔄 Similar</span> " + grauBadgeHtml;
                    } else {
                        matchBadge = "<span style='font-size:.68rem;font-weight:700;padding:.12rem .4rem;border-radius:4px;background:rgba(139,92,246,.15);color:#a78bfa;border:1px solid rgba(139,92,246,.3)'>🚜 Aplicação</span> " + grauBadgeHtml;
                    }

                    var crossList = Array.isArray(p.referenciasCruzadas) ? p.referenciasCruzadas : [];
                    var crossHtml = "";
                    if (crossList.length > 0) {
                        crossHtml = "<div style='margin-top:.35rem;font-size:.7rem;color:var(--text-secondary);display:flex;align-items:center;flex-wrap:wrap;gap:.25rem'>" +
                            "<span style='font-weight:600;color:var(--text-primary)'>Ref. Cruzadas:</span> " +
                            crossList.slice(0, 8).map(function (c) {
                                var isMatch = (c === qClean || c.indexOf(qClean) !== -1);
                                return "<span style='padding:.05rem .3rem;border-radius:3px;background:" + (isMatch ? "rgba(59,130,246,.3)" : "rgba(255,255,255,.06)") + ";color:" + (isMatch ? "#93c5fd" : "var(--text-secondary)") + ";font-weight:" + (isMatch ? "700" : "400") + "'>" + _esc(c) + "</span>";
                            }).join("") +
                            "</div>";
                    }

                    var appHtml = "";
                    if (p.aplicacao && p.aplicacao.trim()) {
                        appHtml = "<div style='margin-top:.35rem;font-size:.72rem;background:rgba(255,255,255,.03);padding:.35rem .5rem;border-radius:5px;border-left:3px solid var(--accent-primary);color:var(--text-secondary)'>" +
                            "<strong style='color:var(--text-primary)'>Aplicação:</strong> " + _esc(p.aplicacao) +
                            "</div>";
                    }

                    var pid = JSON.stringify({
                        erpId: p.erpProdutoId || p.erpId || p.id || refPrincipal,
                        referencia: refPrincipal,
                        desc: p.erpProdutoDesc || p.descricao || p.nome || "",
                        fabricante: p.fabricante || fornNome || "",
                        fornecedor: fornNome || "",
                        filialEstoqueId: p.filialEstoqueId || null,
                        filialEstoqueNome: filNome || null,
                        estoque: estoque,
                        preco: p.preco || p.valorVenda || 0,
                        aplicacao: p.aplicacao || "",
                        tipoMatch: p.tipoMatch || "exato"
                    });

                    return "<div style='border:1px solid " + (p.tipoMatch === "exato" ? "rgba(16,185,129,.35)" : "rgba(255,255,255,.1)") + ";background:" + (p.tipoMatch === "exato" ? "rgba(16,185,129,.03)" : "var(--bg-card)") + ";border-radius:8px;padding:.85rem;margin-bottom:.65rem;transition:all .15s ease'>" +
                        "<div style='display:flex;justify-content:space-between;align-items:flex-start;gap:.6rem'>" +
                        "<div style='flex:1'>" +
                        "<div style='display:flex;align-items:center;gap:.45rem;flex-wrap:wrap'>" +
                        "<span style='font-weight:700;font-size:.92rem;color:var(--text-primary);letter-spacing:.02em'>" + _esc(refPrincipal) + "</span>" +
                        matchBadge +
                        (fornNome ? "<span style='font-size:.7rem;padding:.1rem .35rem;border-radius:4px;background:rgba(255,255,255,.08);color:var(--text-secondary);font-weight:600'>🏷️ " + _esc(fornNome) + "</span>" : "") +
                        (p.erpProdutoId ? "<span style='font-size:.66rem;color:var(--text-muted)'>ERP #" + _esc(String(p.erpProdutoId)) + "</span>" : "") +
                        "</div>" +
                        "<div style='font-size:.79rem;color:var(--text-primary);margin-top:.2rem;font-weight:500'>" + _esc(p.erpProdutoDesc || p.descricao || "\u2014") + "</div>" +
                        appHtml +
                        crossHtml +
                        "</div>" +
                        "<div style='text-align:right;flex-shrink:0'>" +
                        "<div style='display:flex;align-items:center;justify-content:flex-end;gap:.3rem;flex-wrap:wrap'>" +
                        filBadge +
                        "<div style='font-size:.72rem;padding:.15rem .45rem;border-radius:5px;background:" + badgeCor + "22;color:" + badgeCor + ";font-weight:700;display:inline-block'>" + estoqTxt + "</div>" +
                        "</div>" +
                        (p.preco || p.valorVenda ? "<div style='font-size:.85rem;font-weight:700;color:var(--text-primary);margin-top:.3rem'>R$ " + Number(p.preco || p.valorVenda).toFixed(2).replace(".", ",") + "</div>" : "") +
                        "</div>" +
                        "</div>" +
                        "<div style='display:flex;gap:.5rem;margin-top:.7rem;border-top:1px solid rgba(255,255,255,.06);padding-top:.6rem'>" +
                        "<button onclick=\"DemandaApp._vincularProduto(" + pid.replace(/\"/g, "&quot;") + ")\" " +
                        "style='flex:1;background:var(--accent-primary);color:#fff;border:none;border-radius:6px;padding:.38rem .75rem;font-size:.78rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:.35rem'>" +
                        "<span class='material-icons-round' style='font-size:.9rem'>check</span> Vincular esta Opção ao Item</button>" +
                        "<button onclick=\"DemandaApp._adicionarProdutoAlternativo(" + pid.replace(/\"/g, "&quot;") + ")\" " +
                        "title='Adicionar esta peça como item alternativo na cotação para o cliente escolher' " +
                        "style='background:rgba(255,255,255,.07);color:var(--text-primary);border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:.38rem .75rem;font-size:.76rem;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:.3rem'>" +
                        "<span class='material-icons-round' style='font-size:.9rem'>add_circle_outline</span> Incluir como Alternativa</button>" +
                        "</div>" +
                        "</div>";
                }).join("");

                if (res) res.innerHTML = headerHtml + html;
            })
            .catch(function (err) {
                if (res) res.innerHTML = "<p style='color:var(--accent-danger);font-size:.83rem;padding:.5rem'>Erro ao pesquisar: " + _esc(err.message || String(err)) + "</p>";
            });
    }

    function _vincularProduto(produto) {
        if (typeof produto === "string") { try { produto = JSON.parse(produto); } catch (e) { _toast("Erro ao processar produto.", "error"); return; } }

        // Caso 1.5: Vinculação direta a partir da Tabela de Cotação (Nova Cotação)
        if (_buscaErpCotacaoIdx !== null && _buscaErpCotacaoIdx !== undefined && _itens && _itens[_buscaErpCotacaoIdx]) {
            var cotIdx = _buscaErpCotacaoIdx;
            var itemCot = _itens[cotIdx];
            var estqCot = Number(produto.estoque || 0);
            var prcCot = Number(produto.preco || 0);
            var refP = produto.referencia || produto.erpId || "";

            var filCotId = produto.filialEstoqueId ? Number(produto.filialEstoqueId) : null;
            var filCotNome = produto.filialEstoqueNome || (filCotId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(filCotId) : null);

            itemCot.erpProdutoId = String(produto.erpId || "");
            itemCot.erpCodigoFab = refP;
            itemCot.erpProdutoDesc = produto.desc || "";
            itemCot.fabricante = produto.fabricante || produto.fornecedor || "";
            itemCot.fornecedor = produto.fornecedor || produto.fabricante || "";
            itemCot.estoqueFilial = estqCot;
            itemCot.filialEstoqueId = filCotId;
            itemCot.filialEstoqueNome = filCotNome;
            itemCot._filialManual = Boolean(filCotId);
            itemCot.precoUnitario = prcCot;
            itemCot.preco = prcCot;
            itemCot.status = estqCot > 0 ? "estoque_disponivel" : "sem_estoque";

            if (itemCot.refOriginal && typeof DemandaSearch !== "undefined" && typeof DemandaSearch.addConcorrenteMapping === "function") {
                DemandaSearch.addConcorrenteMapping(itemCot.refOriginal, refP);
            }

            _buscaErpCotacaoIdx = null;
            _fecharBuscaERP();
            renderItens();
            _toast("Peça " + refP + (filCotNome ? " (" + filCotNome + ")" : "") + " vinculada ao item " + (cotIdx + 1) + " da cotação!", "success");
            return;
        }

        // Caso 1: Vinculação direta a partir do modal de Conferência de Importação
        if (_buscaErpConferenciaIdx !== null && _buscaErpConferenciaIdx !== undefined && _importItensTemp && _importItensTemp[_buscaErpConferenciaIdx]) {
            var cIdx = _buscaErpConferenciaIdx;
            var itemConf = _importItensTemp[cIdx];
            var estqConf = Number(produto.estoque || 0);
            var prcConf = Number(produto.preco || 0);
            var refP = produto.referencia || produto.erpId || "";
            var filConfId = produto.filialEstoqueId ? Number(produto.filialEstoqueId) : null;
            var filConfNome = produto.filialEstoqueNome || (filConfId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(filConfId) : null);

            var m = {
                erpProdutoId: String(produto.erpId || ""),
                codigoErp: String(produto.erpId || ""),
                referencia: refP,
                erpCodigoFab: refP,
                codigoFab: refP,
                descricao: produto.desc || "",
                erpProdutoDesc: produto.desc || "",
                fabricante: produto.fabricante || produto.fornecedor || "",
                fornecedor: produto.fornecedor || produto.fabricante || "",
                filialEstoqueId: filConfId,
                filialEstoqueNome: filConfNome,
                _selecionadoManualmente: true,
                estoqueFilial: estqConf,
                saldoEstoque: estqConf,
                preco: prcConf,
                precoUnitario: prcConf,
                status: estqConf > 0 ? "estoque_disponivel" : "sem_estoque",
                score: 100,
                tipoMatch: "manual_conferencia"
            };
            itemConf._match = m;
            if (!Array.isArray(itemConf._opcoesMatch)) itemConf._opcoesMatch = [];
            var jaExisteOpt = itemConf._opcoesMatch.some(function (op) {
                return String(op.erpProdutoId) === String(m.erpProdutoId) && Number(op.filialEstoqueId || 0) === Number(m.filialEstoqueId || 0);
            });
            if (!jaExisteOpt) itemConf._opcoesMatch.unshift(m);
            itemConf._manualUnlinked = false;

            if (itemConf.refOriginal && typeof DemandaSearch !== "undefined" && typeof DemandaSearch.addConcorrenteMapping === "function") {
                DemandaSearch.addConcorrenteMapping(itemConf.refOriginal, refP);
            }

            _atualizarConfRowDOM(cIdx);

            _buscaErpConferenciaIdx = null;
            _fecharBuscaERP();
            _toast("Peça " + refP + (filConfNome ? " (" + filConfNome + ")" : "") + " vinculada ao item " + (cIdx + 1) + "!", "success");
            return;
        }

        // Caso 2: Vinculação a item já gravado na demanda
        if (!_buscaErpItemId || !_demandaAtual) { _toast("Contexto perdido. Reabra a cotação.", "error"); return; }
        var itemId = _buscaErpItemId;
        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";

        var estoque = Number(produto.estoque || 0);
        var novoStatus = estoque > 0 ? "estoque_disponivel" : "sem_estoque";
        var filDemId = produto.filialEstoqueId ? Number(produto.filialEstoqueId) : null;
        var filDemNome = produto.filialEstoqueNome || (filDemId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(filDemId) : null);

        var fields = {
            erpProdutoId: String(produto.erpId || ""),
            erpProdutoDesc: produto.desc || "",
            erpCodigoFab: produto.referencia || "",
            fabricante: produto.fabricante || produto.fornecedor || "",
            fornecedor: produto.fornecedor || produto.fabricante || "",
            filialEstoqueId: filDemId,
            filialEstoqueNome: filDemNome,
            estoqueFilial: estoque,
            preco: Number(produto.preco || 0),
            precoUnitario: Number(produto.preco || 0),
            status: novoStatus,
            confidenciaIdentificacao: "alta",
            identificadoPor: por
        };

        // Se a demanda tem concorrente informado, registra o de-para automaticamente
        if (_demandaAtual && _demandaAtual.data && _demandaAtual.data.concorrenteNome) {
            var itemBase = _demandaAtual.itens ? _demandaAtual.itens.find(function (it) { return it.id === itemId; }) : null;
            if (itemBase && itemBase.refOriginal && typeof DemandaSearch !== "undefined" && typeof DemandaSearch.addConcorrenteMapping === "function") {
                DemandaSearch.addConcorrenteMapping(itemBase.refOriginal, produto.referencia || produto.erpId);
            }
        }

        var tl = {
            evento: "produto_vinculado",
            para: novoStatus,
            por: por,
            obs: "ERP: " + (produto.erpId || "") + " | " + (produto.referencia || "") + (filDemNome ? " [" + filDemNome + "]" : "") + (produto.tipoMatch === "similar" ? " (Similar Vinculado)" : "")
        };

        DemandaDB.updateItem(_demandaAtual.id, itemId, fields, tl)
            .then(function () {
                for (var i = 0; i < _demandaAtual.itens.length; i++) {
                    if (_demandaAtual.itens[i].id === itemId) {
                        Object.assign(_demandaAtual.itens[i], fields);
                        break;
                    }
                }
                _fecharBuscaERP();
                _renderDemandaDetalheBody();
                loadDemandasLista(_filterAtual);
                _toast("Peça " + (produto.referencia || produto.erpId) + " vinculada com sucesso (" + (estoque > 0 ? "Em Estoque" : "Sem Estoque") + ")!", "success");
            })
            .catch(function (err) { _toast("Erro ao vincular: " + (err.message || err), "error"); });
    }

    function _adicionarProdutoAlternativo(produto) {
        if (!_demandaAtual) { _toast("Abra uma demanda primeiro.", "error"); return; }
        if (typeof produto === "string") { try { produto = JSON.parse(produto); } catch (e) { _toast("Erro ao processar produto.", "error"); return; } }

        var itemBase = null;
        if (_buscaErpItemId && _demandaAtual.itens) {
            itemBase = _demandaAtual.itens.find(function (it) { return it.id === _buscaErpItemId; });
        }

        var estoque = Number(produto.estoque || 0);
        var novoStatus = estoque > 0 ? "estoque_disponivel" : "sem_estoque";
        var novoId = "item_alt_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
        var precoAlt = Number(produto.precoUnitario || produto.preco || 0);

        var filAltId = produto.filialEstoqueId ? Number(produto.filialEstoqueId) : null;
        var filAltNome = produto.filialEstoqueNome || (filAltId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(filAltId) : null);

        var novoItem = {
            id: novoId,
            demandaId: _demandaAtual.id,
            seq: (_demandaAtual.itens ? _demandaAtual.itens.length + 1 : 1),
            refOriginal: produto.referencia || produto.erpId || "SIMILAR",
            descOriginal: (produto.desc || "") + (itemBase ? " [Alternativa de " + (itemBase.refOriginal || "") + "]" : " [Alternativa]"),
            qtdeSolicitada: itemBase ? Number(itemBase.qtdeSolicitada || 1) : 1,
            unidadeOriginal: itemBase ? (itemBase.unidadeOriginal || "UN") : "UN",
            obsCliente: itemBase ? "Opção similar/alternativa sugerida para a peça " + (itemBase.refOriginal || "") : "Peça alternativa",
            status: novoStatus,
            erpProdutoId: String(produto.erpId || ""),
            erpProdutoDesc: produto.desc || "",
            erpCodigoFab: produto.referencia || "",
            fabricante: produto.fabricante || produto.fornecedor || "",
            fornecedor: produto.fornecedor || produto.fabricante || "",
            filialEstoqueId: filAltId,
            filialEstoqueNome: filAltNome,
            estoqueFilial: estoque,
            preco: precoAlt,
            precoUnitario: precoAlt,
            confidenciaIdentificacao: "confirmada"
        };

        if (!_demandaAtual.itens) _demandaAtual.itens = [];
        _demandaAtual.itens.push(novoItem);

        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";
        var tl = {
            evento: "item_alternativo_adicionado",
            para: novoStatus,
            por: por,
            obs: "Adicionado similar: " + (produto.referencia || "") + " (" + (produto.fabricante || "") + ")"
        };

        DemandaDB.updateItens(_demandaAtual.id, _demandaAtual.itens, tl)
            .then(function () {
                _fecharBuscaERP();
                _renderDemandaDetalheBody();
                loadDemandasLista(_filterAtual);
                _toast("Peça alternativa " + (produto.referencia || "") + " incluída na cotação!", "success");
            })
            .catch(function (err) {
                _toast("Erro ao incluir alternativa: " + (err.message || err), "error");
            });
    }

    // ════════════════════════════════════════════════════════
    // QUANTIDADE PARCIAL — SPLIT DE ITEM
    // ════════════════════════════════════════════════════════

    function _confirmarQuantidadeParcial(itemId, deStatus, paraStatus) {
        var item = null;
        for (var i = 0; i < _demandaAtual.itens.length; i++) {
            if (_demandaAtual.itens[i].id === itemId) { item = _demandaAtual.itens[i]; break; }
        }
        var qtdeSol = item ? (item.qtdeSolicitada || 1) : 1;
        var overlay = document.createElement("div");
        overlay.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center";
        overlay.innerHTML =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border);border-radius:var(--radius-lg);padding:1.5rem;width:360px;max-width:90vw'>" +
            "<h4 style='margin:0 0 .75rem;display:flex;align-items:center;gap:.5rem'>" +
            "<span class='material-icons-round' style='color:var(--accent-primary)'>call_split</span>Quantidade Dispon\u00edvel</h4>" +
            "<p style='font-size:.83rem;color:var(--text-secondary);margin-bottom:1rem'>Qtde solicitada: <strong style='color:var(--text-primary)'>" + qtdeSol + "</strong></p>" +
            "<label style='font-size:.82rem;color:var(--text-secondary);display:block;margin-bottom:.4rem'>Qtde atendida pelo estoque:</label>" +
            "<input id='_qtdeAtendidaInp' type='number' min='1' max='" + qtdeSol + "' value='" + qtdeSol + "' " +
            "style='width:100%;background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.45rem .7rem;color:var(--text-primary);box-sizing:border-box;margin-bottom:.5rem'>" +
            "<p style='font-size:.74rem;color:var(--text-secondary);margin-bottom:1rem'>Se menor que " + qtdeSol + ", a qtde faltante retorna como nova demanda pendente.</p>" +
            "<div style='display:flex;gap:.5rem;justify-content:flex-end'>" +
            "<button onclick='this.closest(\"div[style*=inset]\").remove()' style='background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.4rem .9rem;color:var(--text-secondary);cursor:pointer'>Cancelar</button>" +
            "<button id='_btnConfirmarQtde' style='background:var(--accent-success);border:none;border-radius:6px;padding:.4rem 1rem;color:#fff;cursor:pointer;font-weight:600'>Confirmar</button>" +
            "</div></div>";
        document.body.appendChild(overlay);
        document.getElementById("_btnConfirmarQtde").onclick = function () {
            var qtdeAtendida = parseInt(document.getElementById("_qtdeAtendidaInp").value, 10) || qtdeSol;
            overlay.remove();
            _persistirTransicao(itemId, deStatus, paraStatus, "");
            if (qtdeAtendida < qtdeSol && typeof DemandaDB !== "undefined" && DemandaDB.splitItem) {
                var faltante = qtdeSol - qtdeAtendida;
                DemandaDB.splitItem(_demandaAtual.id, itemId, qtdeAtendida, faltante)
                    .then(function () {
                        _toast(qtdeAtendida + " atendidos; " + faltante + " retornam como nova demanda.", "info");
                        abrirDemanda(_demandaAtual.id);
                    })
                    .catch(function (e) { _toast("Erro no split: " + e.message, "error"); });
            }
        };
    }

    // ========================================================
    // DEVOLUTIVA DE COMPRAS
    // ========================================================

    function _abrirDevolutivaCompras(itemId, demandaId) {
        var old = document.getElementById("overlayDevolutiva"); if (old) old.remove();
        var overlay = document.createElement("div");
        overlay.id = "overlayDevolutiva";
        overlay.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center";
        var fi = function (lbl, id, type, ph) {
            return "<div><label style='font-size:.78rem;color:var(--text-secondary);display:block;margin-bottom:.25rem'>" + lbl + "</label>" +
                "<input id='" + id + "' type='" + type + "' placeholder='" + ph + "' " +
                "style='width:100%;background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.4rem .65rem;color:var(--text-primary);box-sizing:border-box'></div>";
        };
        overlay.innerHTML =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border);border-radius:var(--radius-lg);padding:1.5rem;width:400px;max-width:90vw;max-height:90vh;overflow-y:auto'>" +
            "<h4 style='margin:0 0 1rem;display:flex;align-items:center;gap:.5rem'>" +
            "<span class='material-icons-round' style='color:var(--accent-primary)'>local_shipping</span>Devolutiva de Compras</h4>" +
            "<div style='display:grid;gap:.6rem'>" +
            fi("Fornecedor *", "_devFornecedor", "text", "Ex: Rolamentos Irmãos") +
            fi("Marca / Fabricante", "_devMarca", "text", "Ex: SKF, NSK, FAG") +
            fi("Custo unitário (R$)", "_devCusto", "number", "0.00") +
            fi("Qtde disponível", "_devQtde", "number", "1") +
            fi("Prazo estimado (dias)", "_devPrazo", "number", "7") +
            fi("Observação", "_devObs", "text", "Opcional") +
            "</div>" +
            "<div style='display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem'>" +
            "<button onclick=\"document.getElementById('overlayDevolutiva').remove()\" " +
            "style='background:var(--bg-dark);border:1px solid var(--border);border-radius:6px;padding:.4rem .9rem;color:var(--text-secondary);cursor:pointer'>Cancelar</button>" +
            "<button onclick=\"DemandaApp._confirmarDevolutiva('" + itemId + "','" + demandaId + "')\" " +
            "style='background:var(--accent-primary);border:none;border-radius:6px;padding:.4rem 1rem;color:#fff;cursor:pointer;font-weight:600'>Confirmar</button>" +
            "</div></div>";
        document.body.appendChild(overlay);
    }

    function _confirmarDevolutiva(itemId, demandaId) {
        var g = function (id) { return (document.getElementById(id) || {}).value || ""; };
        var fornecedor = g("_devFornecedor");
        if (!fornecedor) { _toast("Informe o fornecedor.", "warning"); return; }
        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";
        var fields = {
            compraFornecedor: fornecedor, compraMarca: g("_devMarca"),
            compraCusto: parseFloat(g("_devCusto")) || 0,
            compraQtde: parseInt(g("_devQtde"), 10) || 1,
            compraPrazo: parseInt(g("_devPrazo"), 10) || 0,
            status: "cotacao_fornecedor"
        };
        var tl = {
            evento: "devolutiva_compras", para: "cotacao_fornecedor", por: por,
            obs: "Forn.: " + fornecedor + (g("_devObs") ? " — " + g("_devObs") : "")
        };
        DemandaDB.updateItem(demandaId, itemId, fields, tl)
            .then(function () {
                var el = document.getElementById("overlayDevolutiva"); if (el) el.remove();
                _toast("Devolutiva registrada: " + fornecedor, "success");
                loadFilaCompras();
            })
            .catch(function (err) { _toast("Erro: " + (err.message || err), "error"); });
    }

    // ========================================================
    // VIEW: ORÇAMENTO BÁSICO (com separação por filial)
    // ========================================================

    var _filtroFilialOrcamento = "";

    function filtrarFilialOrcamento(filialId) {
        _filtroFilialOrcamento = (filialId !== "" && filialId !== undefined && filialId !== null) ? Number(filialId) : "";
        loadOrcamento();
    }

    function _renderSeletorFilialOrcamento() {
        var sel = document.getElementById("selFilialOrcamento");
        if (!sel || !window.DemandaFilial) return;
        var valorAtual = _filtroFilialOrcamento !== "" ? String(_filtroFilialOrcamento) : "";
        sel.innerHTML = "<option value=''" + (!valorAtual ? " selected" : "") + " style='background:#0f172a;color:#fff'>Todas as Filiais</option>" +
            DemandaFilial.listar().map(function (f) {
                return "<option style='background:#0f172a;color:#fff' value='" + f.empId + "'" + (String(f.empId) === valorAtual ? " selected" : "") + ">" + _esc(f.nome) + "</option>";
            }).join("");
    }

    function loadOrcamento() {
        var container = document.getElementById("orcamentoContainer");
        if (!container) return;
        _renderSeletorFilialOrcamento();

        container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='font-size:2rem;animation:spin 1s linear infinite'>sync</span>" +
            "<p style='margin-top:.5rem;font-size:.85rem'>Carregando orçamentos...</p></div>";
        if (typeof DemandaDB === "undefined") { container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>DemandaDB indisponível.</p>"; return; }
        var STATUS_ORC = ["proposta_enviada", "aguardando_cliente", "venda_aprovada"];
        DemandaDB.listDemandas({ status: "todas", limit: 200 })
            .then(function (demandas) {
                var ativas = (demandas || []).filter(function (d) { return d && d.status !== "cancelada"; });
                // Cache versionado: só relê os itens das cotações que mudaram desde a última carga
                if (typeof DemandaDB.getItensMany === "function") return DemandaDB.getItensMany(ativas, 6);
                return Promise.all(ativas.map(function (d) {
                    return DemandaDB.getItens(d.id).then(function (itens) { return { demanda: d, itens: itens }; });
                }));
            })
            .then(function (todos) {
                // Filtra as demandas com ao menos 1 item em status de orçamento
                var comItensOrcamento = todos.filter(function (t) {
                    return t.itens.some(function (i) { return STATUS_ORC.indexOf(i.status) >= 0; });
                });

                // Calcula contadores por filial para os pills
                var filiaisLista = (window.DemandaFilial && typeof DemandaFilial.listar === "function") ? DemandaFilial.listar() : [
                    { empId: 1, nome: "1.CTR MATRIZ" },
                    { empId: 2, nome: "2.CTR PALMAS VAREJO" },
                    { empId: 3, nome: "4.CTR PORTO" },
                    { empId: 5, nome: "5.CTR REDENÇÃO" }
                ];
                var contagemPorFilial = { "": comItensOrcamento.length };
                filiaisLista.forEach(function (fl) { contagemPorFilial[fl.empId] = 0; });
                comItensOrcamento.forEach(function (t) {
                    var fid = (t.demanda && t.demanda.filialId) ? Number(t.demanda.filialId) : 1;
                    if (contagemPorFilial[fid] !== undefined) contagemPorFilial[fid]++;
                    else contagemPorFilial[fid] = 1;
                });

                // Renderiza Pills de Seleção Rápida por Filial
                var pillsEl = document.getElementById("orcamentoFilialPills");
                if (pillsEl) {
                    var pillsData = [
                        { id: "", label: "Todas as Filiais", count: comItensOrcamento.length }
                    ];
                    filiaisLista.forEach(function (fl) {
                        pillsData.push({ id: fl.empId, label: fl.nome, count: contagemPorFilial[fl.empId] || 0 });
                    });
                    pillsEl.innerHTML = pillsData.map(function (p) {
                        var isAct = String(_filtroFilialOrcamento) === String(p.id);
                        var actStyle = isAct
                            ? "background:rgba(59,130,246,.25);border-color:#3b82f6;color:#fff;font-weight:700;box-shadow:0 0 0 1px #3b82f6"
                            : "background:rgba(255,255,255,.03);border-color:var(--border-color);color:var(--text-secondary)";
                        return "<button type='button' onclick=\"DemandaApp.filtrarFilialOrcamento('" + p.id + "')\" " +
                            "style='display:inline-flex;align-items:center;gap:.35rem;padding:.25rem .65rem;border-radius:20px;font-size:.74rem;border:1px solid;cursor:pointer;transition:all .15s;" + actStyle + "'>" +
                            "<span class='material-icons-round' style='font-size:.85rem;color:" + (isAct ? "#60a5fa" : "inherit") + "'>store</span>" +
                            "<span>" + _esc(p.label) + "</span>" +
                            "<span style='background:" + (isAct ? "#3b82f6" : "rgba(255,255,255,.1)") + ";color:#fff;padding:.05rem .4rem;border-radius:10px;font-size:.68rem;font-weight:700'>" + p.count + "</span>" +
                            "</button>";
                    }).join("");
                }

                // Aplica o filtro de filial atual
                var comItens = comItensOrcamento.filter(function (t) {
                    if (_filtroFilialOrcamento === "") return true;
                    var dFilial = (t.demanda && t.demanda.filialId) ? Number(t.demanda.filialId) : 1;
                    return (dFilial === _filtroFilialOrcamento);
                });

                if (comItens.length === 0) {
                    var avisoF = _filtroFilialOrcamento !== "" && window.DemandaFilial
                        ? " para a filial " + DemandaFilial.nome(_filtroFilialOrcamento) : "";
                    container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                        "<span class='material-icons-round' style='font-size:2.5rem;opacity:.4'>description</span>" +
                        "<p style='margin-top:.75rem'>Nenhum item em orçamento" + _esc(avisoF) + ".</p>" +
                        "<small>Itens em Proposta Enviada, Aguardando Cliente ou Venda Aprovada aparecem aqui.</small></div>";
                    return;
                }

                function _renderCardOrcamento(t) {
                    var d = t.demanda;
                    var itensOrc = t.itens.filter(function (i) { return STATUS_ORC.indexOf(i.status) >= 0; });
                    var total = itensOrc.reduce(function (acc, i) { return acc + ((Number(i.precoUnitario || i.preco) || 0) * (i.qtdeSolicitada || 1)); }, 0);
                    var dt = d.criadoEm && d.criadoEm.toDate ? d.criadoEm.toDate().toLocaleDateString("pt-BR") : "—";
                    var dFId = (d.filialId !== undefined && d.filialId !== null && d.filialId !== "") ? Number(d.filialId) : 1;
                    var dFNome = d.filialNome || (window.DemandaFilial ? DemandaFilial.nome(dFId) : ("Filial " + dFId));
                    var fBadge = "<span style='display:inline-flex;align-items:center;gap:.25rem;padding:.15rem .55rem;border-radius:6px;background:rgba(59,130,246,.15);color:#93c5fd;font-size:.72rem;font-weight:700;border:1px solid rgba(59,130,246,.3)'><span class='material-icons-round' style='font-size:.85rem'>store</span> " + _esc(dFNome) + "</span>";

                    var rows = itensOrc.map(function (item) {
                        var sc = (typeof DemandaStates !== "undefined") ? DemandaStates.get(item.status) : { label: item.status, color: "#6366f1" };
                        var precoExibir = Number(item.precoUnitario || item.preco || 0);
                        var btnAprovar = item.status !== "venda_aprovada"
                            ? "<button onclick=\"DemandaApp._aprovarItemOrcamento('" + d.id + "','" + item.id + "')\" " +
                            "style='background:var(--accent-success);color:#fff;border:none;border-radius:4px;padding:.2rem .55rem;font-size:.72rem;cursor:pointer;margin-right:.3rem'>Aprovar</button>" : "";
                        var btnPerder = "<button onclick=\"DemandaApp._perderItemOrcamento('" + d.id + "','" + item.id + "','" + item.status + "')\" " +
                            "style='background:var(--accent-danger);color:#fff;border:none;border-radius:4px;padding:.2rem .55rem;font-size:.72rem;cursor:pointer'>Perder</button>";
                        return "<tr style='border-bottom:1px solid rgba(255,255,255,.04)'>" +
                            "<td style='padding:.38rem .5rem;font-weight:600;font-size:.8rem'>" + _esc(item.refOriginal || item.erpProdutoId || "—") + "</td>" +
                            "<td style='padding:.38rem .5rem;color:var(--text-secondary);font-size:.78rem;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" + _esc(item.descOriginal || item.erpProdutoDesc || "—") + "</td>" +
                            "<td style='padding:.38rem .5rem;text-align:center'>" + (item.qtdeSolicitada || 1) + "</td>" +
                            "<td style='padding:.38rem .5rem'><span style='font-size:.7rem;padding:.12rem .45rem;border-radius:8px;background:" + sc.color + "22;color:" + sc.color + "'>" + _esc(sc.label) + "</span></td>" +
                            "<td style='padding:.38rem .5rem'>" + (precoExibir > 0 ? "R$ " + precoExibir.toFixed(2).replace(".", ",") : "—") + "</td>" +
                            "<td style='padding:.38rem .5rem'>" + btnAprovar + btnPerder + "</td></tr>";
                    }).join("");

                    return "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem;margin-bottom:1rem'>" +
                        "<div style='display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:.75rem;flex-wrap:wrap;gap:.5rem'>" +
                        "<div style='display:flex;flex-direction:column;gap:.25rem'>" +
                        "  <div style='display:flex;align-items:center;gap:.5rem;flex-wrap:wrap'>" +
                        "    <span role='button' onclick=\"DemandaApp.abrirDemanda('" + _esc(d.id) + "')\" style='font-weight:800;font-size:1.05rem;color:var(--primary-color);cursor:pointer;text-decoration:underline' title='Abrir Detalhe desta Cotação'>" + _esc(d.codigo || d.id) + "</span>" +
                        "    " + fBadge +
                        "  </div>" +
                        "  <div style='font-size:.8rem;color:var(--text-secondary)'><strong style='color:var(--text-primary)'>Cliente:</strong> " + _esc(d.clienteNome || "—") + " · " + dt + "</div>" +
                        "</div>" +
                        (total > 0 ? "<div style='text-align:right'><div style='font-size:.7rem;color:var(--text-secondary)'>Total estimado</div>" +
                            "<div style='font-weight:700;color:var(--accent-success)'>R$ " + total.toFixed(2).replace(".", ",") + "</div></div>" : "") + "</div>" +
                        "<div style='overflow-x:auto'><table style='width:100%;border-collapse:collapse;font-size:.8rem'>" +
                        "<thead><tr style='border-bottom:1px solid var(--border-color)'>" +
                        ["Referência", "Descrição", "Qtd", "Status", "Preço", "Ação"].map(function (h) {
                            return "<th style='padding:.35rem .5rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:600;text-transform:uppercase'>" + h + "</th>";
                        }).join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
                        "<div style='margin-top:.85rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;border-top:1px solid rgba(255,255,255,.06);padding-top:.75rem'>" +
                        "  <div style='display:flex;align-items:center;gap:.4rem'>" +
                        "    <button class='btn-orc-erp' onclick=\"DemandaApp.converterEmPedidoErp('" + d.id + "')\" title='Gerar Pedido no MaxData ERP (Estrutura Pausada)'>" +
                        "      <span class='material-icons-round' style='font-size:.9rem'>hub</span> Gerar Pedido ERP (Pausado)</button>" +
                        "  </div>" +
                        "  <div style='display:flex;align-items:center;gap:.5rem'>" +
                        "    <button class='btn-orc-whatsapp' onclick=\"DemandaApp.enviarPropostaWhatsapp('" + d.id + "')\" title='Enviar Proposta Comercial no WhatsApp'>" +
                        "      <span class='material-icons-round' style='font-size:.9rem'>chat</span> WhatsApp</button>" +
                        "    <button class='btn-orc-proposta' onclick=\"DemandaApp.gerarPropostaPdf('" + d.id + "')\" title='Visualizar e Imprimir Proposta Timbrada'>" +
                        "      <span class='material-icons-round' style='font-size:.9rem'>description</span> Proposta PDF</button>" +
                        "  </div>" +
                        "</div></div>";
                }

                // Se "Todas as Filiais" estiver selecionado, agrupa os orçamentos por Filial com cabeçalhos visuais
                if (_filtroFilialOrcamento === "") {
                    var gruposFilial = {};
                    comItens.forEach(function (t) {
                        var fId = (t.demanda && t.demanda.filialId) ? Number(t.demanda.filialId) : 1;
                        if (!gruposFilial[fId]) gruposFilial[fId] = [];
                        gruposFilial[fId].push(t);
                    });

                    var htmlAgrupado = "";
                    var fIds = Object.keys(gruposFilial).map(Number).sort(function (a, b) { return a - b; });
                    fIds.forEach(function (fid) {
                        var fNomeG = (window.DemandaFilial && typeof DemandaFilial.nome === "function") ? DemandaFilial.nome(fid) : ("Filial " + fid);
                        var listaGrupo = gruposFilial[fid];
                        htmlAgrupado += "<div style='display:flex;align-items:center;gap:.5rem;padding:.45rem .85rem;background:rgba(59,130,246,.08);border-left:4px solid #3b82f6;border-radius:4px;margin-bottom:.85rem;margin-top:1.25rem'>" +
                            "<span class='material-icons-round' style='font-size:1.1rem;color:#60a5fa'>store</span>" +
                            "<strong style='font-size:.88rem;color:#93c5fd'>" + _esc(fNomeG) + "</strong>" +
                            "<span style='font-size:.74rem;color:var(--text-secondary)'>(" + listaGrupo.length + (listaGrupo.length === 1 ? " orçamento" : " orçamentos") + ")</span>" +
                            "</div>";
                        htmlAgrupado += listaGrupo.map(_renderCardOrcamento).join("");
                    });
                    container.innerHTML = htmlAgrupado;
                } else {
                    container.innerHTML = comItens.map(_renderCardOrcamento).join("");
                }
            })
            .catch(function (err) { container.innerHTML = "<p style='padding:2rem;color:var(--accent-danger)'>Erro: " + _esc(err.message || String(err)) + "</p>"; });
    }

    function _aprovarItemOrcamento(demandaId, itemId) {
        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";
        DemandaDB.updateItem(demandaId, itemId, { status: "venda_aprovada" },
            { evento: "status_changed", para: "venda_aprovada", por: por, obs: "Aprovado no or\u00e7amento" })
            .then(function () { _toast("Venda aprovada!", "success"); loadOrcamento(); })
            .catch(function (e) { _toast("Erro: " + e.message, "error"); });
    }

    async function _perderItemOrcamento(demandaId, itemId, deStatus) {
        var dData = (typeof DemandaDB !== "undefined" && DemandaDB.getDemandaLocal) ? (DemandaDB.getDemandaLocal(demandaId) || {}) : {};
        var dItens = (typeof DemandaDB !== "undefined" && DemandaDB.getItensLocal) ? (DemandaDB.getItensLocal(demandaId) || []) : [];
        if ((!dItens || !dItens.some(function (i) { return i.id === itemId; })) && typeof DemandaDB !== "undefined") {
            try {
                var res = await Promise.all([
                    DemandaDB.getDemanda(demandaId).catch(function () { return dData; }),
                    DemandaDB.getItens(demandaId).catch(function () { return dItens; })
                ]);
                if (res[0]) dData = res[0];
                if (Array.isArray(res[1]) && res[1].length) dItens = res[1];
            } catch (_) { }
        }
        if (!dItens || !dItens.some(function (i) { return i.id === itemId; })) {
            dItens = [{ id: itemId, status: deStatus }];
        }
        _demandaAtual = { id: demandaId, data: dData || {}, itens: dItens, _fromOrcamento: true };
        _confirmarVendaPerdida(itemId, deStatus);
    }

    // ════════════════════════════════════════════════════════
    // VIEW: PREÇO CONCORRENTE & INTELIGÊNCIA COMPETITIVA
    // ════════════════════════════════════════════════════════

    var _concItens = [];
    var _concClienteSelecionado = null;
    var _concorrenteAtual = null; // { id, nome } | null
    var _concorrentesCadastrados = [];
    var _concSubTabAtual = "precos"; // 'precos' | 'cotacoes' | 'concorrentes'
    var _precosMapeadosCache = [];
    var _termoFiltroPrecos = "";
    var _concorrenteFiltroPrecos = "todos";
    var _filialFiltroPrecos = null;   // null = filial padrão do usuário
    var _CONC_INP = "width:100%;background:var(--bg-dark);border:1px solid var(--border-color);border-radius:5px;padding:.3rem .55rem;color:var(--text-primary);font-size:.8rem;box-sizing:border-box";

    var _CONCORRENTES_DEFAULT = [
        { id: "ja_agricola", nome: "J.A. Agrícola", cidade: "Redenção - PA", telefone: "(94) 99157-5463", obs: "Peças e Insumos Agrícolas / Rolamentos" },
        { id: "carlos_central", nome: "Carlos Central Peças", cidade: "Região Central", telefone: "", obs: "Distribuidor de Rolamentos e Retentores" },
        { id: "rondobras", nome: "Rondobras Peças", cidade: "Rondônia", telefone: "", obs: "Linha Pesada e Agrícola" },
        { id: "central_rol", nome: "Central Rolamentos", cidade: "Matriz", telefone: "", obs: "Rolamentos e Retentores Industriais" },
        { id: "casa_produtor", nome: "Casa do Produtor", cidade: "Interior", telefone: "", obs: "Peças para Tratores e Implementos" }
    ];

    function _concColRaw() {
        if (typeof firebase === "undefined" || !firebase.firestore) return null;
        var t = (typeof DemandaDB !== "undefined" && DemandaDB.TENANT_ID) ? DemandaDB.TENANT_ID : "centralpecas";
        return firebase.firestore().collection("tenants").doc(t).collection("cotacoes_concorrente");
    }

    // Cache curto da coleção cotacoes_concorrente (evita reler 100 docs a cada abertura de cotação/aba)
    var _concSnapCache = null;      // { ts, tenant, snap }
    var _concSnapInflight = null;
    var _CONC_TTL = 3 * 60 * 1000;

    function _invalidarConcCache() { _concSnapCache = null; }

    /** Acesso para ESCRITA/consultas pontuais: invalida o cache de leitura em lote. */
    function _concDB() {
        _invalidarConcCache();
        return _concColRaw();
    }

    /** Leitura em lote (limit 100) com cache de 3 minutos e deduplicação. */
    function _getConcSnapCached(force) {
        var col = _concColRaw();
        if (!col) return Promise.resolve({ docs: [] });
        var t = (typeof DemandaDB !== "undefined" && DemandaDB.TENANT_ID) ? DemandaDB.TENANT_ID : "";
        if (!force && _concSnapCache && _concSnapCache.tenant === t && (Date.now() - _concSnapCache.ts) < _CONC_TTL) {
            return Promise.resolve(_concSnapCache.snap);
        }
        if (_concSnapInflight) return _concSnapInflight;
        _concSnapInflight = col.limit(100).get()
            .then(function (snap) {
                _concSnapCache = { ts: Date.now(), tenant: t, snap: snap };
                return snap;
            })
            .catch(function (err) {
                console.warn("[DemandaApp] Falha ao ler cotacoes_concorrente:", err);
                return { docs: [] };
            })
            .finally(function () { _concSnapInflight = null; });
        return _concSnapInflight;
    }

    function _concorrentesCadDB() {
        if (typeof firebase === "undefined" || !firebase.firestore) return null;
        var t = (typeof DemandaDB !== "undefined" && DemandaDB.TENANT_ID) ? DemandaDB.TENANT_ID : "centralpecas";
        return firebase.firestore().collection("tenants").doc(t).collection("concorrentes_cadastro");
    }

    function _carregarConcorrentesAsync() {
        try {
            var cached = localStorage.getItem("demanda_concorrentes_cadastrados");
            if (cached) {
                var parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    _concorrentesCadastrados = parsed;
                    _popularSelectsConcorrentes();
                }
            }
        } catch (_) { }

        if (_concorrentesCadastrados.length === 0) {
            _concorrentesCadastrados = _CONCORRENTES_DEFAULT.slice();
            _popularSelectsConcorrentes();
        }

        var db = _concorrentesCadDB();
        if (!db) return;

        db.orderBy("nome").get()
            .then(function (snap) {
                if (!snap.empty) {
                    var doBanco = snap.docs.map(function (d) {
                        var data = d.data();
                        data.id = d.id;
                        return data;
                    });
                    var mapNomes = {};
                    doBanco.forEach(function (c) { mapNomes[c.nome.toLowerCase()] = true; });
                    _CONCORRENTES_DEFAULT.forEach(function (def) {
                        if (!mapNomes[def.nome.toLowerCase()]) doBanco.push(def);
                    });
                    _concorrentesCadastrados = doBanco;
                } else {
                    _CONCORRENTES_DEFAULT.forEach(function (def) {
                        db.doc(def.id).set(def).catch(function () { });
                    });
                    _concorrentesCadastrados = _CONCORRENTES_DEFAULT.slice();
                }
                try {
                    localStorage.setItem("demanda_concorrentes_cadastrados", JSON.stringify(_concorrentesCadastrados));
                } catch (_) { }
                _popularSelectsConcorrentes();
            })
            .catch(function (err) {
                console.warn("[DemandaApp] Falha ao carregar concorrentes do Firestore:", err);
            });
    }

    function _popularSelectsConcorrentes() {
        var sel1 = document.getElementById("selectConcorrente");
        var sel2 = document.getElementById("confSelectConcorrente");

        var html1 = "<option value=''>📁 Cotação Própria (Sem Concorrente)</option>" +
            _concorrentesCadastrados.map(function (c) {
                var sel = (_concorrenteAtual && _concorrenteAtual.nome === c.nome) ? "selected" : "";
                return "<option value='" + _escAttr(c.nome) + "' " + sel + ">" + _esc(c.nome) + (c.cidade ? " (" + _esc(c.cidade) + ")" : "") + "</option>";
            }).join("");

        if (sel1) {
            sel1.innerHTML = html1;
            sel1.value = _concorrenteAtual ? _concorrenteAtual.nome : "";
        }

        var html2 = "<option value=''>📁 Cotação Própria (Central Peças)</option>" +
            _concorrentesCadastrados.map(function (c) {
                var sel = (_concorrenteAtual && _concorrenteAtual.nome === c.nome) ? "selected" : "";
                return "<option value='" + _escAttr(c.nome) + "' " + sel + ">" + _esc(c.nome) + "</option>";
            }).join("");

        if (sel2) {
            sel2.innerHTML = html2;
            sel2.value = _concorrenteAtual ? _concorrenteAtual.nome : "";
        }

        _populateConcSugestoes();
    }

    function onConcorrenteChange(val) {
        if (!val) {
            _concorrenteAtual = null;
        } else {
            var found = _concorrentesCadastrados.find(function (c) { return c.nome === val; });
            _concorrenteAtual = found ? { id: found.id, nome: found.nome } : { id: null, nome: val };
        }
        renderItens();
    }

    function onConfConcorrenteChange(val) {
        var sel1 = document.getElementById("selectConcorrente");
        if (!val) {
            if (sel1) sel1.value = "";
            _concorrenteAtual = null;
            return;
        }
        if (sel1) sel1.value = val;
        var found = _concorrentesCadastrados.find(function (c) { return c.nome === val; });
        _concorrenteAtual = found ? { id: found.id, nome: found.nome } : { id: null, nome: val };
    }

    function abrirModalNovoConcorrente() {
        var inpNome = document.getElementById("novoConcNome");
        var inpCid = document.getElementById("novoConcCidade");
        var inpTel = document.getElementById("novoConcTelefone");
        var inpObs = document.getElementById("novoConcObs");
        if (inpNome) inpNome.value = "";
        if (inpCid) inpCid.value = "";
        if (inpTel) inpTel.value = "";
        if (inpObs) inpObs.value = "";
        _openModal("modalNovoConcorrente");
        setTimeout(function () { if (inpNome) inpNome.focus(); }, 150);
    }

    function salvarNovoConcorrenteModal() {
        var inpNome = document.getElementById("novoConcNome");
        var nome = inpNome ? inpNome.value.trim() : "";
        if (!nome) {
            _toast("Informe o nome do concorrente.", "warning");
            if (inpNome) inpNome.focus();
            return;
        }
        var cid = (document.getElementById("novoConcCidade") || {}).value || "";
        var tel = (document.getElementById("novoConcTelefone") || {}).value || "";
        var obs = (document.getElementById("novoConcObs") || {}).value || "";

        var novoObj = {
            id: "conc_" + Date.now(),
            nome: nome,
            cidade: cid.trim(),
            telefone: tel.trim(),
            obs: obs.trim(),
            criadoEm: new Date().toISOString()
        };

        _concorrentesCadastrados.push(novoObj);
        try {
            localStorage.setItem("demanda_concorrentes_cadastrados", JSON.stringify(_concorrentesCadastrados));
        } catch (_) { }

        var db = _concorrentesCadDB();
        if (db) {
            db.doc(novoObj.id).set(novoObj).catch(function (e) { console.warn("Erro ao salvar concorrente no Firestore:", e); });
        }

        _concorrenteAtual = { id: novoObj.id, nome: novoObj.nome };
        _popularSelectsConcorrentes();

        var sel1 = document.getElementById("selectConcorrente");
        if (sel1) sel1.value = novoObj.nome;
        var sel2 = document.getElementById("confSelectConcorrente");
        if (sel2) sel2.value = novoObj.nome;

        closeModal("modalNovoConcorrente");
        _toast("Concorrente '" + nome + "' cadastrado com sucesso!", "success");
        renderItens();
    }

    function _salvarVinculoConcorrenteAutomatico(concNome, cliente, itens, demandaId) {
        var db = _concDB();
        if (!db) return;
        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";

        var catalogo = (typeof DemandaSearch !== "undefined" && typeof DemandaSearch.getProdutos === "function")
            ? DemandaSearch.getProdutos()
            : [];

        var itensFormatados = itens.map(function (it, idx) {
            var refUpper = (it.refOriginal || it.erpCodigoFab || it.ref || "").toUpperCase().trim();
            var prodMeu = catalogo.find(function (p) {
                return (p.codigo && p.codigo.toUpperCase() === refUpper) ||
                    (p.referencia && p.referencia.toUpperCase() === refUpper) ||
                    (p.codigoFab && p.codigoFab.toUpperCase() === refUpper);
            });
            var pm = (prodMeu && prodMeu.preco > 0) ? parseFloat(prodMeu.preco) : 0;
            if (!pm && typeof window !== "undefined") {
                if (window.ERP_PRICES_BY_FAB && window.ERP_PRICES_BY_FAB[refUpper]) {
                    pm = window.ERP_PRICES_BY_FAB[refUpper].v || 0;
                } else if (window.ERP_PRICES_BY_ID && window.ERP_PRICES_BY_ID[refUpper]) {
                    pm = window.ERP_PRICES_BY_ID[refUpper].v || 0;
                }
            }
            if (!pm && it.precoUnitario) pm = parseFloat(it.precoUnitario) || 0;
            var pc = parseFloat(it.precoConcorrente) || 0;
            if (!pc && it.obsCliente) {
                var m = String(it.obsCliente).match(/(?:preço|preco|concorrente|r\$|\$)\s*:?\s*(\d+[\.,]?\d*)/i);
                if (m) pc = parseFloat(m[1].replace(",", "."));
            }

            return {
                id: String(Date.now() + idx),
                ref: it.refOriginal || "",
                desc: it.descOriginal || "",
                qtde: parseFloat(it.qtdeSolicitada) || 1,
                precoConcorrente: pc,
                precoMeu: pm,
                marca: _marcaConcorrenteItem(it)
            };
        });

        var doc = {
            concorrente: concNome.trim(),
            clienteRef: cliente ? cliente.nome : "",
            clienteId: cliente ? cliente.id : null,
            clienteCnpj: cliente ? (cliente.cnpj || cliente.cpf || "") : "",
            obs: "Gerado a partir da Cotação #" + demandaId + " (Intenção de Compra)",
            vendedorNome: por,
            criadoEm: (typeof firebase !== "undefined" && firebase.firestore) ? firebase.firestore.FieldValue.serverTimestamp() : new Date(),
            status: "ativa",
            demandaOrigemId: demandaId,
            filialId: (window.DemandaFilial ? DemandaFilial.atual() : 1),
            itens: itensFormatados
        };

        db.add(doc).then(function (r) { r.update({ id: r.id }); }).catch(function (e) { console.warn("Erro ao salvar histórico do concorrente:", e); });
    }

    function loadConcorrente() {
        _carregarConcorrentesAsync();
        switchConcSubTab(_concSubTabAtual || "precos");
    }

    function switchConcSubTab(tab) {
        _concSubTabAtual = tab;
        var btnPrecos = document.getElementById("chipConcPrecos");
        var btnCotacoes = document.getElementById("chipConcCotacoes");
        var btnConcs = document.getElementById("chipConcCadastrados");

        if (btnPrecos) btnPrecos.classList.toggle("active", tab === "precos");
        if (btnCotacoes) btnCotacoes.classList.toggle("active", tab === "cotacoes");
        if (btnConcs) btnConcs.classList.toggle("active", tab === "concorrentes");

        var fc = document.getElementById("concFormContainer");

        if (tab === "precos") {
            if (fc) fc.style.display = "none";
            _renderMapeamentoPrecos();
        } else if (tab === "cotacoes") {
            if (fc) fc.style.display = "block";
            if (_concItens.length === 0) _concAddItem();
            _renderConcorrenteForm();
            _loadHistoricoConcorrente();
        } else if (tab === "concorrentes") {
            if (fc) fc.style.display = "none";
            _renderListaConcorrentesCadastrados();
        }
    }

    function _renderMapeamentoPrecos() {
        var hc = document.getElementById("concHistoricoContainer");
        if (!hc) return;

        hc.innerHTML = "<div style='text-align:center;padding:2.5rem;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2rem;color:var(--primary-color)'>sync</span>" +
            "<p style='margin-top:.5rem;font-size:.85rem'>Carregando mapeamento de preços da concorrência...</p></div>";

        var db = _concColRaw();
        var catalogo = (typeof DemandaSearch !== "undefined" && typeof DemandaSearch.getProdutos === "function")
            ? DemandaSearch.getProdutos()
            : [];

        // 1. Busca cotações de concorrente (cache de 3 min, sem where composto)
        var pCotacoes = db ? _getConcSnapCached() : Promise.resolve({ docs: [] });

        // 2. Busca cotações gerais de demandas para mesclar quaisquer cotações com concorrente vinculado
        var pDemandas = (typeof DemandaDB !== "undefined" && typeof DemandaDB.listDemandas === "function")
            ? DemandaDB.listDemandas().catch(function () { return []; })
            : Promise.resolve([]);

        Promise.all([pCotacoes, pDemandas])
            .then(async function (res) {
                var snap = res[0];
                var todasDemandas = res[1] || [];

                var cotacoes = (snap.docs || []).map(function (d) {
                    var data = d.data();
                    data.id = d.id;
                    return data;
                }).filter(function (c) {
                    return !c.status || c.status === "ativa";
                });

                // Ordenação em memória para não exigir composite index
                cotacoes.sort(function (a, b) {
                    var ta = a.criadoEm && a.criadoEm.toMillis ? a.criadoEm.toMillis() : (new Date(a.criadoEm || 0)).getTime();
                    var tb = b.criadoEm && b.criadoEm.toMillis ? b.criadoEm.toMillis() : (new Date(b.criadoEm || 0)).getTime();
                    return tb - ta;
                });

                // Mantém cotações ativas sem exclusão automática destrutiva
                cotacoes = cotacoes.filter(function (c) {
                    return !c.status || c.status === "ativa";
                });

                var linhasMapeadas = [];
                var origensRegistradas = {};

                // Pré-carrega os itens das cotações de origem para comprovar o vínculo
                // entre a referência do orçamento importado e a referência interna (ERP)
                var itensPorDemanda = {};
                var idsOrigem = [];
                cotacoes.forEach(function (c) {
                    if (c.demandaOrigemId && idsOrigem.indexOf(c.demandaOrigemId) < 0) idsOrigem.push(c.demandaOrigemId);
                });

                // Demandas com concorrente vinculado ainda não registradas em cotacoes_concorrente
                var origensSet = {};
                idsOrigem.forEach(function (oid) { origensSet[oid] = true; });
                var demandasComConcPre = todasDemandas.filter(function (dm) {
                    return !origensSet[dm.id] && (dm.concorrenteNome || dm.isConcorrente) && dm.status !== "cancelada";
                });

                // Carga única, paralela (concorrência limitada) e com cache versionado de itens
                var demandaPorId = {};
                todasDemandas.forEach(function (dm) { demandaPorId[dm.id] = dm; });
                var paraCarregar = idsOrigem.map(function (oid) { return demandaPorId[oid] || { id: oid }; })
                    .concat(demandasComConcPre);
                if (typeof DemandaDB.getItensMany === "function") {
                    var paresIt = await DemandaDB.getItensMany(paraCarregar, 6).catch(function () { return []; });
                    paresIt.forEach(function (p) { if (p && p.demanda) itensPorDemanda[p.demanda.id] = p.itens || []; });
                } else {
                    for (var oi = 0; oi < paraCarregar.length; oi++) {
                        try { itensPorDemanda[paraCarregar[oi].id] = await DemandaDB.getItens(paraCarregar[oi].id); }
                        catch (_) { itensPorDemanda[paraCarregar[oi].id] = []; }
                    }
                }

                cotacoes.forEach(function (c) {
                    if (c.demandaOrigemId) origensRegistradas[c.demandaOrigemId] = true;
                    var dtStr = c.criadoEm && c.criadoEm.toDate
                        ? c.criadoEm.toDate().toLocaleDateString("pt-BR")
                        : (c.criadoEm ? String(c.criadoEm).slice(0, 10) : "—");
                    var itensOrigem = itensPorDemanda[c.demandaOrigemId] || [];

                    (c.itens || []).forEach(function (it, itIdx) {
                        var pc = parseFloat(it.precoConcorrente) || 0;
                        var refUpper = (it.ref || "").toUpperCase().trim();

                        // 1. Vínculo na cotação de origem
                        var itOrig = refUpper ? itensOrigem.find(function (io) {
                            return (io.refOriginal || "").toUpperCase().trim() === refUpper;
                        }) : null;
                        if (!itOrig && itensOrigem.length === (c.itens || []).length) itOrig = itensOrigem[itIdx];
                        var vinc = _extrairVinculoInterno(itOrig);
                        if (vinc.ref) vinc.origem = "Cotação de origem";
                        // 2. Vínculo salvo manualmente neste item
                        if (!vinc.ref) { vinc = _extrairVinculoInterno(it); if (vinc.ref) vinc.origem = it.vinculoOrigem || "Vínculo manual"; }
                        // 3. Código de fábrica / cross-ref exato no ERP
                        if (!vinc.ref) vinc = _resolverVinculoPorCodigo(it.ref);

                        // Preço interno SOMENTE com vínculo comprovado
                        var pm = vinc.ref ? _precoVendaInterno(vinc, catalogo) : 0;

                        if (pc <= 0 && pm <= 0) return;

                        var d = (pc > 0 && pm > 0) ? (pm - pc) : null;
                        var pct = (pc > 0 && d !== null) ? ((d / pc) * 100).toFixed(1) : null;

                        linhasMapeadas.push({
                            ref: it.ref || "—",
                            desc: it.desc || "—",
                            refInterna: vinc.ref,
                            descInterna: vinc.desc,
                            idInterno: vinc.id,
                            vinculoOrigem: vinc.origem || "",
                            itemIndex: itIdx,
                            fonte: "conc",
                            qtde: it.qtde || 1,
                            concorrente: c.concorrente || "Concorrente",
                            precoConcorrente: pc,
                            precoMeu: pm,
                            _pmFallback: pm,
                            fabInterno: _fabricanteInterno(vinc, itOrig),
                            marcaConc: _marcaConcorrenteItem(it) || _marcaConcorrenteItem(itOrig),
                            diff: d,
                            pct: pct,
                            cliente: c.clienteRef || "—",
                            data: dtStr,
                            demandaOrigemId: c.demandaOrigemId || null,
                            cotacaoId: c.id
                        });
                    });
                });

                // Adiciona demandas que tenham concorrente vinculado e estejam ativas
                var demandasComConc = todasDemandas.filter(function (dm) {
                    return !origensRegistradas[dm.id] && (dm.concorrenteNome || dm.isConcorrente) && dm.status !== "cancelada";
                });

                for (var ki = 0; ki < demandasComConc.length; ki++) {
                    var dm = demandasComConc[ki];
                    try {
                        var dmItens = itensPorDemanda[dm.id] || [];
                        var dmDtStr = dm.criadoEm && dm.criadoEm.toDate
                            ? dm.criadoEm.toDate().toLocaleDateString("pt-BR")
                            : (dm.criadoEm ? String(dm.criadoEm).slice(0, 10) : "—");
                        var cNome = dm.concorrenteNome || "J.A. Agrícola";

                        dmItens.forEach(function (it) {
                            var pc = parseFloat(it.precoConcorrente) || 0;
                            if (!pc && it.obsCliente) {
                                var m = String(it.obsCliente).match(/(?:preço|preco|concorrente|r\$|\$)\s*:?\s*(\d+[\.,]?\d*)/i);
                                if (m) pc = parseFloat(m[1].replace(",", "."));
                            }
                            var vincD = _extrairVinculoInterno(it);
                            if (vincD.ref) vincD.origem = "Cotação de origem";
                            else vincD = _resolverVinculoPorCodigo(it.refOriginal);

                            // Preço interno SOMENTE com vínculo comprovado
                            var pm = vincD.ref ? _precoVendaInterno(vincD, catalogo) : 0;
                            if (vincD.ref && pm <= 0 && it.precoUnitario) {
                                pm = parseFloat(it.precoUnitario) || 0;
                            }

                            if (pc <= 0 && pm <= 0) return;

                            var d = (pc > 0 && pm > 0) ? (pm - pc) : null;
                            var pct = (pc > 0 && d !== null) ? ((d / pc) * 100).toFixed(1) : null;

                            linhasMapeadas.push({
                                ref: it.refOriginal || "—",
                                desc: it.descOriginal || "—",
                                refInterna: vincD.ref,
                                descInterna: vincD.desc,
                                idInterno: vincD.id,
                                vinculoOrigem: vincD.origem || "",
                                itemId: it.id,
                                fonte: "demanda",
                                qtde: it.qtdeSolicitada || 1,
                                concorrente: cNome,
                                precoConcorrente: pc,
                                precoMeu: pm,
                                _pmFallback: pm,
                                fabInterno: _fabricanteInterno(vincD, it),
                                marcaConc: _marcaConcorrenteItem(it),
                                diff: d,
                                pct: pct,
                                cliente: dm.clienteNome || "—",
                                data: dmDtStr,
                                demandaOrigemId: dm.id,
                                cotacaoId: dm.id
                            });
                        });
                    } catch (eIt) {
                        console.warn("[DemandaApp] Erro ao carregar itens da demanda concorrente:", dm.id, eIt);
                    }
                }

                _precosMapeadosCache = linhasMapeadas;
                _desenharTabelaPrecosMapeados();
            })
            .catch(function (err) {
                console.error("[DemandaApp] Erro ao carregar preços concorrentes:", err);
                hc.innerHTML = "<p style='color:var(--accent-danger);padding:1rem'>Erro: " + _esc(err.message || String(err)) + "</p>";
            });
    }

    // Resolve o vínculo SOMENTE por correspondência exata de código (comprovável).
    // Nunca compara a referência do concorrente com o ID interno do ERP (evita colisões numéricas).
    function _resolverVinculoPorCodigo(refConc) {
        var vazio = { ref: "", desc: "", id: "", origem: "" };
        var refNorm = String(refConc || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (refNorm.length < 3 || typeof window === "undefined" || !Array.isArray(window.COMPACT_SKUS)) return vazio;
        var skus = window.COMPACT_SKUS;
        var estq = function (s) { return Number(s[10] != null ? s[10] : (s[9] || 0)); };
        var montar = function (s, origem) {
            return { ref: String(s[38] || s[0] || ""), desc: String(s[1] || ""), id: String(s[0] || ""), origem: origem };
        };

        // 1. Mapa de referências do concorrente salvo por vinculação manual anterior
        try {
            var mapa = JSON.parse(localStorage.getItem("demanda_concorrente_cross_ref") || "{}");
            var alvo = mapa[refNorm] || mapa[String(refConc || "").trim()];
            if (alvo) {
                var alvoNorm = String(alvo).toUpperCase().replace(/[^A-Z0-9]/g, "");
                var sMap = skus.find(function (s) {
                    return String(s[0]) === String(alvo) || String(s[38] || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === alvoNorm;
                });
                if (sMap) return montar(sMap, "Vínculo manual salvo");
            }
        } catch (_) { }

        // 2. Código de fábrica exato / 3. Cross-reference exato (token inteiro)
        var porFab = [], porCross = [];
        for (var i = 0; i < skus.length; i++) {
            var s = skus[i];
            var fabN = String(s[38] || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
            if (fabN && fabN === refNorm) { porFab.push(s); continue; }
            if (refNorm.length >= 4 && s[39]) {
                var tokens = String(s[39]).toUpperCase().split(/[\s,;]+/);
                for (var t = 0; t < tokens.length; t++) {
                    if (tokens[t].replace(/[^A-Z0-9]/g, "") === refNorm) { porCross.push(s); break; }
                }
            }
        }
        var escolher = function (lista) {
            return lista.slice().sort(function (a, b) { return (estq(b) > 0 ? 1 : 0) - (estq(a) > 0 ? 1 : 0); })[0];
        };
        if (porFab.length > 0) return montar(escolher(porFab), "Cód. fábrica exato" + (porFab.length > 1 ? " (" + porFab.length + " opções)" : ""));
        if (porCross.length > 0) return montar(escolher(porCross), "Cross-reference ERP" + (porCross.length > 1 ? " (" + porCross.length + " opções)" : ""));
        return vazio;
    }

    // Vincula manualmente um item do mapeamento a um produto interno do ERP
    async function vincularItemMapeamento(cacheIdx) {
        var r = _precosMapeadosCache[cacheIdx];
        if (!r) return;
        var cod = prompt("Vincular a referência do concorrente \"" + r.ref + "\" (" + r.desc + ")\n\nInforme o CÓDIGO INTERNO (ERP) ou o CÓDIGO DE FÁBRICA do produto Central Peças:", r.refInterna || "");
        if (cod === null) return;
        cod = String(cod).trim();
        if (!cod) return;
        var codNorm = cod.toUpperCase().replace(/[^A-Z0-9]/g, "");
        var skus = (typeof window !== "undefined" && Array.isArray(window.COMPACT_SKUS)) ? window.COMPACT_SKUS : [];
        var s = skus.find(function (x) { return String(x[0]) === cod; }) ||
            skus.find(function (x) { return String(x[38] || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === codNorm; });
        if (!s) { _toast("Código \"" + cod + "\" não encontrado no cadastro do ERP.", "error"); return; }

        var vinc = { id: String(s[0]), ref: String(s[38] || s[0]), desc: String(s[1] || "") };
        var preco = _precoVendaInterno(vinc, []);
        var estoque = Number(s[10] != null ? s[10] : (s[9] || 0));
        if (!confirm("Confirmar vínculo?\n\nConcorrente: " + r.ref + " — " + r.desc +
            "\nInterno: " + vinc.ref + " — " + vinc.desc + " (ERP " + vinc.id + ")" +
            "\nPreço de venda: " + (preco > 0 ? "R$ " + preco.toFixed(2).replace(".", ",") : "sem preço") +
            " · Estoque: " + estoque)) return;

        var campos = { erpProdutoId: vinc.id, erpCodigoFab: vinc.ref, erpProdutoDesc: vinc.desc, vinculoOrigem: "Vínculo manual" };
        try {
            if (r.fonte === "conc" && r.cotacaoId) {
                var cdb = _concDB();
                var snap = await cdb.doc(r.cotacaoId).get();
                if (snap.exists) {
                    var itens = (snap.data().itens || []).slice();
                    if (itens[r.itemIndex]) {
                        itens[r.itemIndex] = Object.assign({}, itens[r.itemIndex], campos);
                        await cdb.doc(r.cotacaoId).update({ itens: itens });
                    }
                }
            } else if (r.fonte === "demanda" && r.itemId && r.demandaOrigemId) {
                await DemandaDB.updateItem(r.demandaOrigemId, r.itemId, {
                    erpProdutoId: vinc.id, erpCodigoFab: vinc.ref, erpProdutoDesc: vinc.desc,
                    estoqueFilial: estoque, precoUnitario: preco || null,
                    status: estoque > 0 ? "estoque_disponivel" : "sem_estoque",
                    identificadoPor: "manual_preco_concorrente"
                }, { evento: "produto_vinculado", para: estoque > 0 ? "estoque_disponivel" : "sem_estoque", por: (_sessao && _sessao.nome) || "usuario", obs: "Vínculo manual via Preço Concorrente" });
                DemandaDB.recalcTotals(r.demandaOrigemId).catch(function () { });
            }
            if (typeof DemandaSearch !== "undefined" && typeof DemandaSearch.addConcorrenteMapping === "function") {
                DemandaSearch.addConcorrenteMapping(r.ref, vinc.id);
            }
            _toast("Vínculo salvo: " + r.ref + " → " + vinc.ref, "success");
            _renderMapeamentoPrecos();
        } catch (err) {
            console.error("[DemandaApp] Erro ao vincular item:", err);
            _toast("Erro ao salvar vínculo: " + (err.message || err), "error");
        }
    }

    // Extrai o vínculo interno (ERP Central Peças) de um item de cotação
    function _extrairVinculoInterno(it) {
        if (!it) return { ref: "", desc: "", id: "" };
        var id = String(it.erpProdutoId || "").trim();
        var ref = String(it.erpCodigoFab || "").trim();
        if (!id && !ref) return { ref: "", desc: "", id: "" };
        return { ref: ref || id, desc: String(it.erpProdutoDesc || "").trim(), id: id };
    }

    // Marca/fabricante cotada pelo concorrente (vem do orçamento importado: "Marca: X")
    function _marcaConcorrenteItem(it) {
        if (!it) return "";
        if (it.marca) return String(it.marca).trim();
        var m = String(it.obsCliente || it.obs || "").match(/marca\s*:\s*([^|]+)/i);
        return m ? m[1].trim() : "";
    }

    // Fabricante do nosso produto vinculado (cadastro ERP / MaxData)
    var _fabPorIdCache = null;
    function _fabricanteInterno(vinc, itOrig) {
        if (!vinc || (!vinc.id && !vinc.ref)) return "";
        if (itOrig && itOrig.fabricante && _extrairVinculoInterno(itOrig).id === vinc.id) return String(itOrig.fabricante).trim();
        if (!_fabPorIdCache) {
            _fabPorIdCache = {};
            if (typeof window !== "undefined" && Array.isArray(window.COMPACT_SKUS)) {
                window.COMPACT_SKUS.forEach(function (s) {
                    if (s && s[0] != null && s[2] && !/^n[aã]o informado$/i.test(String(s[2]).trim())) _fabPorIdCache[String(s[0])] = String(s[2]).trim();
                });
            }
        }
        return (vinc.id && _fabPorIdCache[String(vinc.id)]) || "";
    }

    // Preço de venda do produto interno vinculado (ERP > catálogo)
    function _precoVendaInterno(vinc, catalogo) {
        if (!vinc || (!vinc.id && !vinc.ref)) return 0;
        var refU = (vinc.ref || "").toUpperCase();
        if (typeof window !== "undefined") {
            if (vinc.id && window.ERP_PRICES_BY_ID && window.ERP_PRICES_BY_ID[vinc.id]) {
                var v1 = Number(window.ERP_PRICES_BY_ID[vinc.id].v || 0);
                if (v1 > 0) return v1;
            }
            if (refU && window.ERP_PRICES_BY_FAB && window.ERP_PRICES_BY_FAB[refU]) {
                var v2 = Number(window.ERP_PRICES_BY_FAB[refU].v || 0);
                if (v2 > 0) return v2;
            }
        }
        if (catalogo && catalogo.length > 0) {
            var p = catalogo.find(function (x) {
                return (vinc.id && String(x.codigo || x.codigoErp || "") === vinc.id) ||
                    (refU && (x.codigoFab || "").toUpperCase() === refU);
            });
            if (p && Number(p.preco) > 0) return Number(p.preco);
        }
        return 0;
    }

    // Preço interno na filial escolhida: { v, exato, empId } (exato=false => caiu no preço da filial 1)
    function _precoInternoFilial(vinc, empId) {
        if (vinc && vinc.id && window.DemandaFilial && DemandaFilial.temDadosPorFilial()) {
            var pf = DemandaFilial.preco(vinc.id, empId);
            if (pf.v > 0) return pf;
        }
        var v = _precoVendaInterno(vinc, null);
        return { v: v, exato: Number(empId) === 1, empId: 1 };
    }

    function _desenharTabelaPrecosMapeados() {
        var hc = document.getElementById("concHistoricoContainer");
        if (!hc) return;

        // Nosso preço conforme a filial selecionada (padrão = filial do usuário)
        var empSel = _filialFiltroPrecos || (window.DemandaFilial ? (DemandaFilial.padraoUsuario() || DemandaFilial.atual()) : 1);
        _precosMapeadosCache.forEach(function (r) {
            if (!r.refInterna) return;
            var pf = _precoInternoFilial({ id: r.idInterno, ref: r.refInterna }, empSel);
            var pm = pf.v > 0 ? pf.v : (r._pmFallback || 0);
            r.precoMeu = pm;
            r.precoExato = pf.v > 0 ? pf.exato : false;
            r.diff = (r.precoConcorrente > 0 && pm > 0) ? (pm - r.precoConcorrente) : null;
            r.pct = (r.precoConcorrente > 0 && r.diff !== null) ? ((r.diff / r.precoConcorrente) * 100).toFixed(1) : null;
        });
        var nomeFilSel = window.DemandaFilial ? DemandaFilial.nome(empSel) : "";

        var q = (_termoFiltroPrecos || "").trim().toLowerCase();
        var concFiltro = _concorrenteFiltroPrecos || "todos";

        var filtrados = _precosMapeadosCache.filter(function (r) {
            if (concFiltro !== "todos" && r.concorrente.toLowerCase() !== concFiltro.toLowerCase()) {
                return false;
            }
            if (q) {
                var hay = (r.ref + " " + r.desc + " " + (r.refInterna || "") + " " + (r.descInterna || "") + " " + r.concorrente + " " + r.cliente).toLowerCase();
                return hay.indexOf(q) >= 0;
            }
            return true;
        });

        var concsUnicos = [];
        _precosMapeadosCache.forEach(function (r) {
            if (r.concorrente && concsUnicos.indexOf(r.concorrente) === -1) {
                concsUnicos.push(r.concorrente);
            }
        });

        var totalItens = filtrados.length;
        var maisBaratos = filtrados.filter(function (r) { return r.diff !== null && r.diff < 0; }).length;
        var maisCaros = filtrados.filter(function (r) { return r.diff !== null && r.diff > 0; }).length;

        var kpiHtml =
            "<div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.75rem;margin-bottom:1rem'>" +
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:.85rem 1rem'>" +
            "<div style='font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;font-weight:600'>Preços Mapeados</div>" +
            "<div style='font-size:1.4rem;font-weight:800;color:var(--text-primary);margin-top:.2rem'>" + totalItens + "</div>" +
            "<div style='font-size:.72rem;color:var(--text-secondary)'>" + concsUnicos.length + " concorrente(s) monitorado(s)</div>" +
            "</div>" +
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:.85rem 1rem'>" +
            "<div style='font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;font-weight:600'>Nós Mais Baratos</div>" +
            "<div style='font-size:1.4rem;font-weight:800;color:#10b981;margin-top:.2rem'>" + maisBaratos + "</div>" +
            "<div style='font-size:.72rem;color:var(--text-secondary)'>Ganhamos em preço</div>" +
            "</div>" +
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:.85rem 1rem'>" +
            "<div style='font-size:.72rem;color:var(--text-secondary);text-transform:uppercase;font-weight:600'>Concorrente Mais Barato</div>" +
            "<div style='font-size:1.4rem;font-weight:800;color:#ef4444;margin-top:.2rem'>" + maisCaros + "</div>" +
            "<div style='font-size:.72rem;color:var(--text-secondary)'>Oportunidade de cobrir</div>" +
            "</div>" +
            "</div>";

        var barHtml =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:.85rem 1rem;display:flex;align-items:center;gap:.75rem;flex-wrap:wrap;margin-bottom:1rem'>" +
            "<div style='position:relative;flex:1;min-width:240px'>" +
            "<span class='material-icons-round' style='position:absolute;left:.65rem;top:50%;transform:translateY(-50%);font-size:1rem;color:var(--text-secondary)'>search</span>" +
            "<input type='text' id='inpBuscaPrecosMapeados' placeholder='Buscar por código da peça, descrição, concorrente ou cliente...' value='" + _escAttr(_termoFiltroPrecos) + "' " +
            "oninput='DemandaApp.filtrarPrecosMapeados(this.value)' " +
            "style='width:100%;background:var(--bg-dark);border:1px solid var(--border-color);border-radius:6px;padding:.4rem .6rem .4rem 2.2rem;color:var(--text-primary);font-size:.82rem'>" +
            "</div>" +
            "<select id='selFiltroConcPrecos' onchange='DemandaApp.filtrarPorConcorrente(this.value)' " +
            "style='background:var(--bg-dark);border:1px solid var(--border-color);border-radius:6px;padding:.4rem .6rem;color:var(--text-primary);font-size:.82rem'>" +
            "<option value='todos'>Todos os Concorrentes (" + concsUnicos.length + ")</option>" +
            concsUnicos.map(function (c) {
                return "<option value='" + _escAttr(c) + "' " + (concFiltro.toLowerCase() === c.toLowerCase() ? "selected" : "") + ">" + _esc(c) + "</option>";
            }).join("") +
            "</select>" +
            (window.DemandaFilial ?
                "<select id='selFiltroFilialPrecos' onchange='DemandaApp.filtrarPorFilialPrecos(this.value)' title='Filial usada no Nosso Preço' " +
                "style='background:var(--bg-dark);border:1px solid rgba(16,185,129,.4);border-radius:6px;padding:.4rem .6rem;color:var(--text-primary);font-size:.82rem'>" +
                DemandaFilial.listar().map(function (f) {
                    return "<option value='" + f.empId + "' " + (f.empId === empSel ? "selected" : "") + ">Nosso preço: " + _esc(f.nome) + "</option>";
                }).join("") +
                "</select>" : "") +
            "<button class='btn btn-secondary btn-sm' onclick='DemandaApp._limparMapeamentoOrfao()' title='Limpar cotações e registros excluídos da concorrência' style='display:inline-flex;align-items:center;gap:.3rem'>" +
            "<span class='material-icons-round' style='font-size:.9rem'>cleaning_services</span> Limpar Excluídos" +
            "</button>" +
            "<button class='btn btn-primary btn-sm' onclick='DemandaApp.switchView(\"captura\")' style='display:inline-flex;align-items:center;gap:.3rem;margin-left:auto'>" +
            "<span class='material-icons-round' style='font-size:.9rem'>add_circle</span> Nova Cotação" +
            "</button>" +
            "</div>";

        var tableRows = filtrados.map(function (r, idx) {
            var ci = _precosMapeadosCache.indexOf(r);
            var cor = r.diff !== null
                ? (r.diff < 0 ? "#10b981" : r.diff > 0 ? "#ef4444" : "var(--text-secondary)")
                : "var(--text-secondary)";

            var diffTxt = r.diff !== null
                ? ("R$ " + Math.abs(r.diff).toFixed(2).replace(".", ",") + " <span style='font-size:.7rem;opacity:.85'>(" + (r.diff > 0 ? "+" : "") + r.pct + "%)</span>")
                : "—";

            var badgeComparativo = !r.refInterna
                ? "<span style='padding:.15rem .45rem;border-radius:4px;background:rgba(245,158,11,.12);color:#f59e0b;font-size:.72rem;font-weight:700'>Sem vínculo</span>"
                : r.diff !== null
                    ? (r.diff < 0
                        ? "<span style='padding:.15rem .45rem;border-radius:4px;background:rgba(16,185,129,.15);color:#10b981;font-size:.72rem;font-weight:700'>Nós - Barato</span>"
                        : r.diff > 0
                            ? "<span style='padding:.15rem .45rem;border-radius:4px;background:rgba(239,68,68,.15);color:#ef4444;font-size:.72rem;font-weight:700'>Conc. - Barato</span>"
                            : "<span style='padding:.15rem .45rem;border-radius:4px;background:rgba(255,255,255,.08);color:var(--text-secondary);font-size:.72rem'>Empatado</span>")
                    : "<span style='color:var(--text-secondary);font-size:.72rem'>Sem preço ERP</span>";

            var refCell = r.refInterna
                ? "<strong style='font-size:.85rem;color:#10b981;letter-spacing:.02em;font-family:monospace' title='Referência interna vinculada (ERP)'>" + _esc(r.refInterna) + "</strong>" +
                " <button onclick='DemandaApp.vincularItemMapeamento(" + ci + ")' title='Alterar vínculo' style='background:none;border:none;color:var(--text-secondary);cursor:pointer;padding:0;vertical-align:middle'><span class='material-icons-round' style='font-size:.85rem'>edit</span></button>" +
                (r.ref && r.ref !== r.refInterna ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary);font-weight:normal'>Orig: " + _esc(r.ref) + "</span>" : "") +
                (r.vinculoOrigem ? "<span style='display:block;font-size:.64rem;color:#10b981;opacity:.85'>✓ " + _esc(r.vinculoOrigem) + "</span>" : "")
                : "<strong style='font-size:.85rem;color:var(--text-primary);letter-spacing:.02em;font-family:monospace'>" + _esc(r.ref) + "</strong>" +
                "<span style='display:block;font-size:.66rem;color:#f59e0b;font-weight:600'>Sem vínculo interno</span>";

            var descTitle = (r.descInterna || r.desc) + (r.descInterna && r.desc && r.desc !== r.descInterna ? " | Orig: " + r.desc : "");
            var descCell = r.descInterna
                ? "<span style='color:var(--text-primary);font-weight:500'>" + _esc(r.descInterna) + "</span>" +
                (r.desc && r.desc !== r.descInterna ? "<span style='display:block;font-size:.68rem;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis'>Orig: " + _esc(r.desc) + "</span>" : "")
                : _esc(r.desc);

            return "<tr style='border-bottom:1px solid rgba(255,255,255,.04)'>" +
                "<td style='padding:.45rem .6rem;color:var(--text-secondary);font-size:.75rem'>" + (idx + 1) + "</td>" +
                "<td style='padding:.45rem .6rem;white-space:nowrap'>" + refCell + "</td>" +
                "<td style='padding:.45rem .6rem;font-size:.8rem;color:var(--text-secondary);max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' title='" + _escAttr(descTitle) + "'>" + descCell + "</td>" +
                "<td style='padding:.45rem .6rem;font-size:.78rem;white-space:nowrap' title='Nosso fabricante (ERP) / marca cotada pelo concorrente'>" +
                (r.fabInterno ? "<span style='color:var(--text-primary);font-weight:600'>" + _esc(r.fabInterno) + "</span>" : (r.refInterna ? "<span style='color:var(--text-secondary)'>—</span>" : "")) +
                (r.marcaConc ? "<span style='display:block;font-size:.68rem;color:" + (r.fabInterno && r.fabInterno.toUpperCase() !== r.marcaConc.toUpperCase() ? "#f59e0b" : "var(--text-secondary)") + "'>Conc.: " + _esc(r.marcaConc) + "</span>" : "") +
                (!r.fabInterno && !r.marcaConc ? "<span style='color:var(--text-secondary)'>—</span>" : "") +
                "</td>" +
                "<td style='padding:.45rem .6rem'><span style='padding:.18rem .55rem;border-radius:4px;background:rgba(245,158,11,.12);color:#f59e0b;font-size:.74rem;font-weight:700;display:inline-block;white-space:nowrap'><span class='material-icons-round' style='font-size:.8rem;vertical-align:middle;margin-right:2px'>store</span>" + _esc(r.concorrente) + "</span></td>" +
                "<td style='padding:.45rem .6rem;text-align:right;font-weight:700;color:#f59e0b;font-size:.85rem'>" + (r.precoConcorrente > 0 ? "R$ " + r.precoConcorrente.toFixed(2).replace(".", ",") : "—") + "</td>" +
                "<td style='padding:.45rem .6rem;text-align:right;font-weight:600;font-size:.85rem;color:var(--text-primary)'>" + (!r.refInterna
                    ? "<button class='btn btn-secondary btn-sm' onclick='DemandaApp.vincularItemMapeamento(" + ci + ")' title='Vincular a um produto interno para ver nosso preço' style='display:inline-flex;align-items:center;gap:.2rem;font-size:.72rem;padding:.2rem .5rem'><span class='material-icons-round' style='font-size:.85rem'>link</span> Vincular</button>"
                    : r.precoMeu > 0 ? "R$ " + r.precoMeu.toFixed(2).replace(".", ",") + (r.precoExato === false && empSel !== 1 ? "<span style='display:block;font-size:.62rem;color:#f59e0b;font-weight:600' title='Sem preço desta filial na carga; exibindo o preço da filial 1'>preço filial 1</span>" : "") : "<span style='color:var(--text-secondary);font-size:.72rem'>Sem preço ERP</span>") + "</td>" +
                "<td style='padding:.45rem .6rem;text-align:center'>" + badgeComparativo + " " + (r.diff !== null ? "<div style='font-size:.72rem;color:" + cor + ";margin-top:2px'>" + diffTxt + "</div>" : "") + "</td>" +
                "<td style='padding:.45rem .6rem;font-size:.78rem;color:var(--text-secondary)'>" + _esc(r.cliente) + "</td>" +
                "<td style='padding:.45rem .6rem;font-size:.75rem;color:var(--text-secondary);white-space:nowrap'>" + r.data + "</td>" +
                "<td style='padding:.45rem .6rem;text-align:center'>" +
                "<button onclick=\"DemandaApp._excluirItemMapeamento(" + ci + ")\" title='Excluir somente este item do mapeamento' style='background:none;border:none;color:var(--accent-danger);cursor:pointer;padding:.2rem;display:inline-flex;align-items:center;opacity:.8' onmouseover='this.style.opacity=\"1\"' onmouseout='this.style.opacity=\"0.8\"'>" +
                "<span class='material-icons-round' style='font-size:1.05rem'>delete</span>" +
                "</button>" +
                "</td>" +
                "</tr>";
        }).join("");

        var tableHtml =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);overflow:hidden'>" +
            "<div style='overflow-x:auto'>" +
            "<table style='width:100%;border-collapse:collapse;font-size:.82rem'>" +
            "<thead><tr style='border-bottom:1px solid var(--border-color);background:rgba(255,255,255,.02)'>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>#</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Referência</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Descrição</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Fabricante</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Concorrente</th>" +
            "<th style='padding:.5rem .6rem;text-align:right;color:#f59e0b;font-size:.7rem;font-weight:700;text-transform:uppercase'>Preço Concorrente</th>" +
            "<th style='padding:.5rem .6rem;text-align:right;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Nosso Preço" + (nomeFilSel ? "<span style='display:block;font-size:.6rem;color:#10b981;text-transform:none'>" + _esc(nomeFilSel) + "</span>" : "") + "</th>" +
            "<th style='padding:.5rem .6rem;text-align:center;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Comparativo</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Cliente</th>" +
            "<th style='padding:.5rem .6rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Data</th>" +
            "<th style='padding:.5rem .6rem;text-align:center;color:var(--text-secondary);font-size:.7rem;font-weight:700;text-transform:uppercase'>Ação</th>" +
            "</tr></thead>" +
            "<tbody>" +
            (tableRows || "<tr><td colspan='11' style='text-align:center;padding:2.5rem;color:var(--text-secondary)'>Nenhum preço mapeado encontrado.</td></tr>") +
            "</tbody>" +
            "</table>" +
            "</div>" +
            "</div>";

        hc.innerHTML = kpiHtml + barHtml + tableHtml;
    }

    function filtrarPrecosMapeados(termo) {
        _termoFiltroPrecos = termo || "";
        _desenharTabelaPrecosMapeados();
    }

    function filtrarPorConcorrente(conc) {
        _concorrenteFiltroPrecos = conc || "todos";
        _desenharTabelaPrecosMapeados();
    }

    function filtrarPorFilialPrecos(v) {
        _filialFiltroPrecos = Number(v) || null;
        _desenharTabelaPrecosMapeados();
    }

    function _renderListaConcorrentesCadastrados() {
        var hc = document.getElementById("concHistoricoContainer");
        if (!hc) return;

        var header =
            "<div style='display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;flex-wrap:wrap;gap:.5rem'>" +
            "<div>" +
            "<h3 style='margin:0;font-size:1.05rem;font-weight:700;color:var(--text-primary);display:flex;align-items:center;gap:.4rem'>" +
            "<span class='material-icons-round' style='color:#f59e0b'>store</span> Empresas Concorrentes Cadastradas</h3>" +
            "<p style='margin:.2rem 0 0;font-size:.78rem;color:var(--text-secondary)'>Empresas concorrentes mapeadas para inteligência e precificação comparativa.</p>" +
            "</div>" +
            "<button class='btn btn-primary btn-sm' onclick='DemandaApp.abrirModalNovoConcorrente()' style='display:inline-flex;align-items:center;gap:.3rem'>" +
            "<span class='material-icons-round' style='font-size:.9rem'>add_business</span> + Novo Concorrente" +
            "</button>" +
            "</div>";

        var cards = _concorrentesCadastrados.map(function (c, i) {
            return "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1rem;margin-bottom:.75rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap'>" +
                "<div>" +
                "<div style='font-weight:700;font-size:.95rem;color:var(--text-primary);display:flex;align-items:center;gap:.4rem'>" +
                "<span class='material-icons-round' style='font-size:1rem;color:#f59e0b'>store</span>" + _esc(c.nome) +
                "</div>" +
                "<div style='font-size:.78rem;color:var(--text-secondary);margin-top:.25rem;display:flex;gap:.75rem;flex-wrap:wrap'>" +
                (c.cidade ? "<span>📍 " + _esc(c.cidade) + "</span>" : "") +
                (c.telefone ? "<span>📞 " + _esc(c.telefone) + "</span>" : "") +
                (c.obs ? "<span>📝 " + _esc(c.obs) + "</span>" : "") +
                "</div>" +
                "</div>" +
                "<div style='display:flex;gap:.5rem'>" +
                "<button class='btn btn-secondary btn-sm' onclick=\"DemandaApp.filtrarPorConcorrente('" + _escAttr(c.nome) + "');DemandaApp.switchConcSubTab('precos');\" style='font-size:.75rem;padding:.25rem .65rem'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>table_rows</span> Ver Preços" +
                "</button>" +
                "</div>" +
                "</div>";
        }).join("");

        hc.innerHTML = header + cards;
    }

    function _renderConcorrenteForm() {
        var fc = document.getElementById("concFormContainer");
        if (!fc) return;
        fc.innerHTML =
            "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.25rem'>" +
            "<h3 style='margin:0 0 1rem;font-size:.95rem;display:flex;align-items:center;gap:.5rem'>" +
            "<span class='material-icons-round' style='color:#f59e0b'>trending_up</span>Nova Cotação do Concorrente</h3>" +
            "<div style='display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:.75rem;margin-bottom:.75rem'>" +
            _concField("concNome", "Concorrente *", "text", "Ex: Distribuidora ABC", "list='concNomeSugestoes'") +
            "<div>" +
            "<label style='font-size:.78rem;color:var(--text-secondary);display:block;margin-bottom:.3rem'>Cliente <span style=\'color:var(--accent-danger);font-weight:bold;\'>*</span></label>" +
            "<div style='position:relative'>" +
            "<input id='concCliente' type='text' placeholder='Buscar ou digitar cliente (obrigat\u00f3rio)...' list='concClienteSugestoes' autocomplete='off' style='" + _CONC_INP + "' oninput=\"this.style.borderColor='';DemandaApp._onConcClienteInput(this.value)\" onfocus='DemandaApp._onConcClienteFocus(this)'>" +
            "<div id='concClienteDropdown' class='client-dropdown' style='width:100%;left:0;right:0;top:100%;'></div>" +
            "</div>" +
            "</div>" +
            _concField("concObs", "Observação", "text", "Contexto opcional", "") +
            "</div>" +
            "<datalist id='concNomeSugestoes'></datalist>" +
            "<datalist id='concClienteSugestoes'></datalist>" +
            "<div style='overflow-x:auto;margin-bottom:.75rem'>" +
            "<table style='width:100%;border-collapse:collapse;font-size:.8rem'>" +
            "<thead><tr style='border-bottom:1px solid var(--border-color)'>" +
            ["#", "Referência", "Descrição", "Qtde", "Preço Concorrente", "Preço Nosso", "Diferença", ""].map(function (h) {
                return "<th style='padding:.35rem .4rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:600;text-transform:uppercase;white-space:nowrap'>" + h + "</th>";
            }).join("") +
            "</tr></thead>" +
            "<tbody id='concTbody'></tbody>" +
            "</table></div>" +
            "<div style='display:flex;gap:.5rem;align-items:center;flex-wrap:wrap'>" +
            "<button onclick='DemandaApp._concAddItem()' style='background:transparent;border:1px dashed var(--border-color);border-radius:6px;padding:.3rem .75rem;color:var(--text-secondary);cursor:pointer;font-size:.8rem'>" +
            "<span class='material-icons-round' style='font-size:.9rem;vertical-align:middle'>add</span> Adicionar item</button>" +
            "<button onclick='DemandaApp._salvarCotacaoConcorrente()' style='margin-left:auto;background:var(--accent-primary);color:#fff;border:none;border-radius:6px;padding:.4rem 1.1rem;font-size:.85rem;cursor:pointer;font-weight:600'>" +
            "<span class='material-icons-round' style='font-size:.9rem;vertical-align:middle'>save</span> Salvar Cotação</button>" +
            "</div></div>";
        _renderConcTbody();
        _populateConcSugestoes();
        _atualizarSugestoesClientesConcorrente();
    }

    function _concField(id, label, type, ph, extra) {
        return "<div><label style='font-size:.78rem;color:var(--text-secondary);display:block;margin-bottom:.3rem'>" + label + "</label>" +
            "<input id='" + id + "' type='" + type + "' placeholder='" + ph + "' " + (extra || '') + " style='" + _CONC_INP + "'></div>";
    }

    function _renderConcTbody() {
        var tbody = document.getElementById("concTbody");
        if (!tbody) return;
        tbody.innerHTML = _concItens.map(function (item, i) {
            var pc = parseFloat(item.precoConcorrente) || 0;
            var pm = parseFloat(item.precoMeu) || 0;
            var d = (pc && pm) ? (pm - pc) : null;
            var pct = (pc && d !== null) ? ((d / pc) * 100).toFixed(1) : null;
            var cor = d !== null ? (d < 0 ? "#10b981" : d > 0 ? "#ef4444" : "var(--text-secondary)") : "var(--text-secondary)";
            var dTxt = d !== null
                ? "R$ " + d.toFixed(2).replace(".", ",") + (pct ? " <span style='font-size:.7rem;opacity:.8'>(" + (d > 0 ? "+" : "") + pct + "%)</span>" : "")
                : "\u2014";
            return "<tr style='border-bottom:1px solid rgba(255,255,255,.04)'>" +
                "<td style='padding:.3rem .4rem;color:var(--text-secondary);font-size:.72rem'>" + (i + 1) + "</td>" +
                "<td style='padding:.3rem .4rem'><input value='" + _escAttr(item.ref || '') + "' oninput=\"DemandaApp._concUpdateItem(" + i + ",'ref',this.value)\" placeholder='Ref.' style='" + _CONC_INP + "min-width:90px'></td>" +
                "<td style='padding:.3rem .4rem'><input value='" + _escAttr(item.desc || '') + "' oninput=\"DemandaApp._concUpdateItem(" + i + ",'desc',this.value)\" placeholder='Descri\u00e7\u00e3o' style='" + _CONC_INP + "min-width:140px'></td>" +
                "<td style='padding:.3rem .4rem'><input type='number' min='1' value='" + (item.qtde || 1) + "' oninput=\"DemandaApp._concUpdateItem(" + i + ",'qtde',this.value)\" style='" + _CONC_INP + "width:55px;text-align:center'></td>" +
                "<td style='padding:.3rem .4rem'><input type='number' step='0.01' min='0' value='" + (item.precoConcorrente || '') + "' oninput=\"DemandaApp._concUpdateItem(" + i + ",'precoConcorrente',this.value)\" placeholder='0,00' style='" + _CONC_INP + "width:90px'></td>" +
                "<td style='padding:.3rem .4rem'><input id='concPrecoMeu_" + i + "' type='number' step='0.01' min='0' value='" + (item.precoMeu || '') + "' oninput=\"DemandaApp._concUpdateItem(" + i + ",'precoMeu',this.value)\" placeholder='0,00' style='" + _CONC_INP + "width:90px'></td>" +
                "<td id='concDiffCell_" + i + "' style='padding:.3rem .4rem;font-size:.78rem;font-weight:700;color:" + cor + ";white-space:nowrap'>" + dTxt + "</td>" +
                "<td style='padding:.3rem .4rem'><button onclick=\"DemandaApp._concRemoveItem(" + i + ")\" style='background:transparent;border:none;color:var(--accent-danger);cursor:pointer;padding:.1rem'><span class='material-icons-round' style='font-size:1rem'>close</span></button></td>" +
                "</tr>";
        }).join("");
    }

    function _escAttr(str) {
        if (!str && str !== 0) return "";
        return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function _concAddItem() {
        _concItens.push({ id: Date.now(), ref: "", desc: "", qtde: 1, precoConcorrente: "", precoMeu: "" });
        _renderConcTbody();
    }

    function _concRemoveItem(idx) {
        _concItens.splice(idx, 1);
        if (_concItens.length === 0) _concAddItem();
        else _renderConcTbody();
    }

    function _concUpdateItem(idx, field, value) {
        if (!_concItens[idx]) return;
        _concItens[idx][field] = value;
        if (field === 'ref' && value && !_concItens[idx].precoMeu) {
            var valUp = String(value).toUpperCase().trim();
            if (typeof window !== 'undefined') {
                var foundPrc = (window.ERP_PRICES_BY_FAB && window.ERP_PRICES_BY_FAB[valUp])
                    || (window.ERP_PRICES_BY_ID && window.ERP_PRICES_BY_ID[valUp]);
                if (foundPrc && foundPrc.v) {
                    var pfC = (window.DemandaFilial && window.ERP_PRICES_BY_ID && window.ERP_PRICES_BY_ID[valUp]) ? DemandaFilial.preco(valUp) : null;
                    _concItens[idx].precoMeu = (pfC && pfC.exato && pfC.v > 0) ? pfC.v : foundPrc.v;
                    var inpPm = document.getElementById("concPrecoMeu_" + idx);
                    if (inpPm) inpPm.value = _concItens[idx].precoMeu;
                }
            }
        }
        // Atualiza apenas a célula de diferença sem re-renderizar o tbody (mantém o foco do input)
        var diffCell = document.getElementById("concDiffCell_" + idx);
        if (diffCell) {
            var pc = parseFloat(_concItens[idx].precoConcorrente) || 0;
            var pm = parseFloat(_concItens[idx].precoMeu) || 0;
            var d = (pc && pm) ? (pm - pc) : null;
            var pct = (pc && d !== null) ? ((d / pc) * 100).toFixed(1) : null;
            diffCell.style.color = d !== null ? (d < 0 ? "#10b981" : d > 0 ? "#ef4444" : "var(--text-secondary)") : "var(--text-secondary)";
            diffCell.innerHTML = d !== null
                ? "R$ " + d.toFixed(2).replace(".", ",") + (pct ? " <span style='font-size:.7rem;opacity:.8'>(" + (d > 0 ? "+" : "") + pct + "%)</span>" : "")
                : "\u2014";
        }
    }

    function _onConcClienteInput(val) {
        var dd = document.getElementById("concClienteDropdown");
        if (!dd) return;
        var qTerm = (val || "").trim().toLowerCase();
        if (!qTerm) {
            dd.style.display = "none";
            return;
        }

        var todos = (_todosClientesCache && _todosClientesCache.length > 0)
            ? _todosClientesCache
            : _extrairClientesLocais();

        var matches = todos.filter(function (c) {
            var hay = (c.nome + " " + (c.cnpj || "") + " " + (c.codigo || "") + " " + (c.cidade || "")).toLowerCase();
            return hay.indexOf(qTerm) >= 0;
        }).slice(0, 15);

        if (matches.length === 0) {
            dd.style.display = "none";
            return;
        }

        _concClientesCache = matches;
        dd.style.display = "block";
        dd.innerHTML = matches.map(function (c, i) {
            var detalhe = [c.cnpj || c.cpf || "", c.codigo ? "Cód: " + c.codigo : "", c.cidade || ""].filter(Boolean).join(" • ");
            return "<div class='client-dropdown-item' onclick='DemandaApp._selectConcCliente(" + i + ")'>" +
                "<strong>" + _esc(c.nome) + "</strong>" +
                (detalhe ? "<span>" + _esc(detalhe) + "</span>" : "") +
                "</div>";
        }).join("");
    }

    function _onConcClienteFocus(inp) {
        if (!_todosClientesCache || _todosClientesCache.length === 0) {
            _carregarClientesAsync();
        }
        if (inp && inp.value.trim()) {
            _onConcClienteInput(inp.value);
        }
    }

    function _selectConcCliente(i) {
        if (!_concClientesCache || !_concClientesCache[i]) return;
        var c = _concClientesCache[i];
        var inp = document.getElementById("concCliente");
        if (inp) inp.value = c.nome;
        _concClienteSelecionado = { id: c.id || c.codigo || null, nome: c.nome, cnpj: c.cnpj || c.cpf || "" };
        var dd = document.getElementById("concClienteDropdown");
        if (dd) dd.style.display = "none";
    }

    function _atualizarSugestoesClientesConcorrente() {
        var dl = document.getElementById("concClienteSugestoes");
        if (!dl) return;
        var todos = (_todosClientesCache && _todosClientesCache.length > 0) ? _todosClientesCache : _extrairClientesLocais();
        if (!todos || todos.length === 0) return;
        dl.innerHTML = todos.slice(0, 150).map(function (c) {
            var label = c.nome + (c.cnpj ? " (" + c.cnpj + ")" : "") + (c.cidade ? " - " + c.cidade : "");
            return "<option value=\"" + _escAttr(c.nome) + "\" label=\"" + _escAttr(label) + "\">";
        }).join("");
    }

    function _salvarCotacaoConcorrente() {
        var db = _concDB();
        if (!db) { _toast("Firebase n\u00e3o dispon\u00edvel.", "error"); return; }
        var concNome = (document.getElementById("concNome") || {}).value || "";
        if (!concNome.trim()) { _toast("Informe o nome do concorrente.", "warning"); return; }
        var concClienteVal = (document.getElementById("concCliente") || {}).value || "";
        if (!concClienteVal.trim()) {
            _toast("Obrigatório informar o cliente antes de salvar a cotação.", "warning");
            var cliInp = document.getElementById("concCliente");
            if (cliInp) {
                cliInp.focus();
                cliInp.style.borderColor = "var(--accent-danger)";
                cliInp.style.animation = "shake 0.4s ease";
                setTimeout(function () { if (cliInp) cliInp.style.animation = ""; }, 500);
            }
            return;
        }
        var itens = _concItens.filter(function (it) { return it.ref || it.desc; });
        if (itens.length === 0) { _toast("Adicione ao menos um item.", "warning"); return; }
        var por = _sessao ? (_sessao.login || _sessao.nome || "sistema") : "sistema";
        var doc = {
            concorrente: concNome.trim(),
            clienteRef: (document.getElementById("concCliente") || {}).value || "",
            clienteId: (_concClienteSelecionado ? _concClienteSelecionado.id : null),
            clienteCnpj: (_concClienteSelecionado ? _concClienteSelecionado.cnpj : ""),
            obs: (document.getElementById("concObs") || {}).value || "",
            vendedorNome: por,
            criadoEm: firebase.firestore.FieldValue.serverTimestamp(),
            status: "ativa",
            itens: itens.map(function (it) {
                return {
                    id: String(it.id), ref: it.ref || '', desc: it.desc || '',
                    qtde: parseFloat(it.qtde) || 1,
                    precoConcorrente: parseFloat(it.precoConcorrente) || 0,
                    precoMeu: parseFloat(it.precoMeu) || 0
                };
            })
        };
        db.add(doc)
            .then(function (ref) {
                return ref.update({ id: ref.id });
            })
            .then(function () {
                _toast("Cota\u00e7\u00e3o de " + concNome + " salva!", "success");
                _concItens = [];
                _concClienteSelecionado = null;
                _concAddItem();
                _renderConcorrenteForm();
                _loadHistoricoConcorrente();
            })
            .catch(function (e) { _toast("Erro ao salvar: " + (e.message || e), "error"); });
    }

    function _loadHistoricoConcorrente() {
        var hc = document.getElementById("concHistoricoContainer");
        if (!hc) return;
        hc.innerHTML = "<div style='text-align:center;padding:1.5rem;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='animation:spin 1s linear infinite'>sync</span></div>";
        var db = _concColRaw();
        if (!db) { hc.innerHTML = "<p style='color:var(--accent-danger);font-size:.83rem'>Firebase não disponível.</p>"; return; }
        _getConcSnapCached()
            .then(function (snap) {
                var cotacoes = (snap.docs || []).map(function (d) { var o = d.data(); if (!o.id) o.id = d.id; return o; })
                    .filter(function (c) { return !c.status || c.status === "ativa"; });
                cotacoes.sort(function (a, b) {
                    var ta = a.criadoEm && a.criadoEm.toMillis ? a.criadoEm.toMillis() : (new Date(a.criadoEm || 0)).getTime();
                    var tb = b.criadoEm && b.criadoEm.toMillis ? b.criadoEm.toMillis() : (new Date(b.criadoEm || 0)).getTime();
                    return tb - ta;
                });
                _renderHistoricoConcorrente(cotacoes);
            })
            .catch(function (err) {
                hc.innerHTML = "<p style='color:var(--accent-danger);font-size:.83rem'>Erro: " + _esc(err.message || String(err)) + "</p>";
            });
    }

    function _renderHistoricoConcorrente(cotacoes) {
        var hc = document.getElementById("concHistoricoContainer");
        if (!hc) return;
        if (cotacoes.length === 0) {
            hc.innerHTML = "<div style='text-align:center;padding:2rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:2rem;opacity:.4'>trending_up</span>" +
                "<p style='margin-top:.5rem;font-size:.85rem'>Nenhuma cota\u00e7\u00e3o registrada ainda.</p></div>";
            return;
        }
        var header = "<div style='display:flex;align-items:center;justify-content:space-between;margin-bottom:.75rem'>" +
            "<h3 style='margin:0;font-size:.88rem;color:var(--text-secondary);font-weight:600;text-transform:uppercase;letter-spacing:.04em'>Hist\u00f3rico (" + cotacoes.length + ") cota\u00e7\u00f5es</h3>" +
            "<button onclick='DemandaApp._loadHistoricoConcorrente()' title='Atualizar' style='background:transparent;border:none;color:var(--accent-primary);cursor:pointer'>" +
            "<span class='material-icons-round' style='font-size:1rem'>refresh</span></button></div>";
        var cards = cotacoes.map(function (c) {
            var dt = c.criadoEm && c.criadoEm.toDate
                ? c.criadoEm.toDate().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })
                : "\u2014";
            var itens = c.itens || [];
            var totalC = itens.reduce(function (a, it) { return a + ((it.precoConcorrente || 0) * (it.qtde || 1)); }, 0);
            var totalM = itens.reduce(function (a, it) { return a + ((it.precoMeu || 0) * (it.qtde || 1)); }, 0);
            var diff = totalM - totalC;
            var bCor = diff > 0 ? "#ef4444" : diff < 0 ? "#10b981" : "#6366f1";
            var bTxt = (totalC && totalM) ? (diff > 0 ? "Concorrente mais barato" : diff < 0 ? "N\u00f3s somos mais baratos" : "Mesmo pre\u00e7o") : "";
            var rows = itens.map(function (it, i) {
                var pc = it.precoConcorrente || 0; var pm = it.precoMeu || 0;
                var d = (pc && pm) ? (pm - pc) : null;
                var pct = (pc && d !== null) ? ((d / pc) * 100).toFixed(1) : null;
                var cor = d !== null ? (d < 0 ? "#10b981" : d > 0 ? "#ef4444" : "var(--text-secondary)") : "var(--text-secondary)";
                return "<tr style='border-bottom:1px solid rgba(255,255,255,.04)'>" +
                    "<td style='padding:.28rem .5rem;font-size:.72rem;color:var(--text-secondary)'>" + (i + 1) + "</td>" +
                    "<td style='padding:.28rem .5rem;font-weight:600;font-size:.8rem'>" + _esc(it.ref || "\u2014") + "</td>" +
                    "<td style='padding:.28rem .5rem;font-size:.78rem;color:var(--text-secondary);max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" + _esc(it.desc || "\u2014") + "</td>" +
                    "<td style='padding:.28rem .5rem;text-align:center;font-size:.8rem'>" + (it.qtde || 1) + "</td>" +
                    "<td style='padding:.28rem .5rem;font-size:.8rem'>" + (pc ? "R$ " + pc.toFixed(2).replace(".", ",") : "\u2014") + "</td>" +
                    "<td style='padding:.28rem .5rem;font-size:.8rem'>" + (pm ? "R$ " + pm.toFixed(2).replace(".", ",") : "\u2014") + "</td>" +
                    "<td style='padding:.28rem .5rem;font-size:.78rem;font-weight:700;color:" + cor + "'>" +
                    (d !== null ? "R$ " + d.toFixed(2).replace(".", ",") + (pct ? " (" + (d > 0 ? "+" : "") + pct + "%)" : "") : "\u2014") +
                    "</td></tr>";
            }).join("");
            var cid = _esc(c.id || "");
            return "<div style='background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:1.1rem;margin-bottom:.75rem'>" +
                "<div style='display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem;cursor:pointer' onclick=\"DemandaApp._toggleConcCard('" + cid + "')\">" +
                "<div><div style='font-weight:700;font-size:.93rem;display:flex;align-items:center;gap:.5rem;flex-wrap:wrap'>" +
                "<span class='material-icons-round' style='font-size:1rem;color:#f59e0b'>trending_up</span>" + _esc(c.concorrente) +
                (bTxt ? "<span style='font-size:.68rem;padding:.12rem .4rem;border-radius:6px;background:" + bCor + "22;color:" + bCor + "'>" + bTxt + "</span>" : "") +
                "</div><div style='font-size:.77rem;color:var(--text-secondary);margin-top:.2rem'>" + dt +
                (c.clienteRef ? " \u00b7 " + _esc(c.clienteRef) : "") + " \u00b7 " + _esc(c.vendedorNome || "") + "</div></div>" +
                "<div style='display:flex;align-items:center;gap:.75rem'>" +
                (totalC ? "<div style='text-align:right'><div style='font-size:.68rem;color:var(--text-secondary)'>Total concorrente</div><div style='font-weight:700;font-size:.88rem'>R$ " + totalC.toFixed(2).replace(".", ",") + "</div></div>" : "") +
                "<span class='material-icons-round' id='concCardIcon_" + cid + "' style='color:var(--text-secondary);font-size:1.1rem'>expand_more</span>" +
                "</div></div>" +
                "<div id='concCardBody_" + cid + "' style='display:none;margin-top:.75rem'>" +
                (c.obs ? "<div style='font-size:.78rem;color:var(--text-secondary);margin-bottom:.5rem;font-style:italic'>" + _esc(c.obs) + "</div>" : "") +
                "<div style='overflow-x:auto'><table style='width:100%;border-collapse:collapse;font-size:.8rem'>" +
                "<thead><tr style='border-bottom:1px solid var(--border-color)'>" +
                ["#", "Ref.", "Descri\u00e7\u00e3o", "Qtde", "Pre\u00e7o Concorrente", "Pre\u00e7o Nosso", "Diferen\u00e7a"].map(function (h) {
                    return "<th style='padding:.28rem .5rem;text-align:left;color:var(--text-secondary);font-size:.7rem;font-weight:600;text-transform:uppercase'>" + h + "</th>";
                }).join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
                "<div style='margin-top:.75rem;text-align:right;display:flex;justify-content:flex-end;gap:.5rem'>" +
                "<button onclick=\"DemandaApp._arquivarCotacaoConcorrente('" + cid + "')\" style='background:transparent;border:1px solid var(--border-color);border-radius:6px;padding:.25rem .65rem;color:var(--text-secondary);cursor:pointer;font-size:.75rem'>Arquivar</button>" +
                "<button onclick=\"DemandaApp._excluirCotacaoConcorrente('" + cid + "')\" style='background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);border-radius:6px;padding:.25rem .65rem;color:#ef4444;cursor:pointer;font-size:.75rem;display:inline-flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.85rem'>delete</span> Excluir</button>" +
                "</div></div></div>";
        }).join("");
        hc.innerHTML = header + cards;
    }

    function _toggleConcCard(id) {
        var body = document.getElementById("concCardBody_" + id);
        var icon = document.getElementById("concCardIcon_" + id);
        if (!body) return;
        var open = body.style.display !== "none";
        body.style.display = open ? "none" : "";
        if (icon) icon.textContent = open ? "expand_more" : "expand_less";
    }

    function _arquivarCotacaoConcorrente(id) {
        if (!id || !confirm("Arquivar esta cota\u00e7\u00e3o do concorrente?")) return;
        var db = _concDB();
        if (!db) return;
        db.doc(id).update({ status: "arquivada" })
            .then(function () { _toast("Cota\u00e7\u00e3o arquivada.", "info"); _loadHistoricoConcorrente(); })
            .catch(function (e) { _toast("Erro: " + e.message, "error"); });
    }

    function _excluirCotacaoConcorrente(id) {
        if (!id || !confirm("Tem certeza que deseja EXCLUIR DEFINITIVAMENTE esta cotação do concorrente?")) return;
        var db = _concDB();
        if (!db) return;
        db.doc(id).delete()
            .then(function () {
                _toast("Cotação excluída com sucesso!", "success");
                _loadHistoricoConcorrente();
                _renderMapeamentoPrecos();
            })
            .catch(function (e) { _toast("Erro ao excluir: " + e.message, "error"); });
    }

    async function _excluirItemMapeamento(rowIdxOrId) {
        var r = (typeof rowIdxOrId === "number") ? _precosMapeadosCache[rowIdxOrId] : null;
        var cotacaoId = r ? r.cotacaoId : rowIdxOrId;
        if (!cotacaoId) return;
        var msg = r
            ? ("Remover o item " + (r.ref || "") + " (" + (r.concorrente || "concorrente") + ") do mapeamento de preços?")
            : "Deseja remover este registro do mapeamento de concorrência?";
        if (!confirm(msg)) return;
        var db = _concDB();
        try {
            if (r && r.fonte === "demanda" && r.demandaOrigemId && r.itemId && typeof DemandaDB !== "undefined") {
                await DemandaDB.updateItem(r.demandaOrigemId, r.itemId, { precoConcorrente: null }, {
                    evento: "preco_concorrente_removido",
                    por: (_sessao && (_sessao.login || _sessao.nome)) || "sistema",
                    obs: "Preço concorrente removido no mapeamento"
                });
            } else if (r && r.fonte === "conc" && db) {
                var docRef = db.doc(cotacaoId);
                var docSnap = await docRef.get();
                if (docSnap.exists) {
                    var data = docSnap.data() || {};
                    var itensOrig = Array.isArray(data.itens) ? data.itens.slice() : [];
                    var idxRemover = (typeof r.itemIndex === "number" && r.itemIndex >= 0 && r.itemIndex < itensOrig.length)
                        ? r.itemIndex
                        : itensOrig.findIndex(function (it) {
                            return (it.ref || "—") === r.ref && (parseFloat(it.precoConcorrente) || 0) === r.precoConcorrente;
                        });
                    if (idxRemover >= 0) {
                        itensOrig.splice(idxRemover, 1);
                    }
                    if (itensOrig.length === 0) {
                        await docRef.delete();
                    } else {
                        await docRef.update({ itens: itensOrig });
                    }
                }
            } else if (db) {
                await db.doc(cotacaoId).delete().catch(function () { });
                var snap = await db.where("demandaOrigemId", "==", cotacaoId).get();
                var batch = firebase.firestore().batch();
                snap.docs.forEach(function (d) { batch.delete(d.ref); });
                await batch.commit();
            }
            _toast("Item removido da concorrência!", "success");
            _renderMapeamentoPrecos();
            _loadHistoricoConcorrente();
        } catch (err) {
            console.error("[DemandaApp] Erro ao excluir do mapeamento:", err);
            _toast("Erro: " + (err.message || err), "error");
        }
    }

    async function _limparMapeamentoOrfao() {
        if (!confirm("Deseja verificar e remover todas as cotações excluídas ou canceladas do mapeamento de concorrência?")) return;
        var db = _concDB();
        if (!db) return;
        try {
            var snap = await db.get();
            var todasDemandas = (typeof DemandaDB !== "undefined" && typeof DemandaDB.listDemandas === "function")
                ? await DemandaDB.listDemandas()
                : [];
            var refsOrfaos = [];
            snap.docs.forEach(function (doc) {
                var c = doc.data();
                var deveExcluir = false;
                if (c.demandaOrigemId) {
                    var dm = todasDemandas.find(function (d) { return d.id === c.demandaOrigemId || d.codigo === c.demandaOrigemId; });
                    if (!dm || dm.status === "cancelada") deveExcluir = true;
                } else if (c.obs && /Gerado a partir da Cotação #([^\s\)]+)/i.test(c.obs)) {
                    var m = c.obs.match(/Gerado a partir da Cotação #([^\s\)]+)/i);
                    var cod = m ? m[1] : "";
                    var dm2 = todasDemandas.find(function (d) { return d.id === cod || d.codigo === cod; });
                    if (!dm2 || dm2.status === "cancelada") deveExcluir = true;
                }
                if (deveExcluir) {
                    refsOrfaos.push(doc.ref);
                }
            });
            var count = refsOrfaos.length;
            if (count > 0) {
                for (var oi = 0; oi < count; oi += 450) {
                    var batch = firebase.firestore().batch();
                    refsOrfaos.slice(oi, oi + 450).forEach(function (r) { batch.delete(r); });
                    await batch.commit();
                }
                _toast(count + " cotação(ões) órfã(s) removida(s) da concorrência!", "success");
            } else {
                _toast("Nenhum registro órfão pendente.", "info");
            }
            _renderMapeamentoPrecos();
            _loadHistoricoConcorrente();
        } catch (err) {
            console.error("[DemandaApp] Erro ao limpar órfãos:", err);
            _toast("Erro: " + (err.message || err), "error");
        }
    }

    function _populateConcSugestoes() {
        var dl = document.getElementById("concNomeSugestoes");
        if (!dl) return;
        var nomes = _concorrentesCadastrados.map(function (c) { return c.nome; }).filter(Boolean);
        dl.innerHTML = nomes.map(function (n) { return "<option value='" + _escAttr(n) + "'>"; }).join("");
    }

    // ════════════════════════════════════════════════════════
    // TOAST / NOTIFICAÇÕES
    // ════════════════════════════════════════════════════════

    function _toast(msg, type) {
        var COLORS = { success: "#10b981", error: "#ef4444", info: "#3b82f6", warning: "#f59e0b" };
        var ICONS = { success: "check_circle", error: "error", info: "info", warning: "warning" };
        var cor = COLORS[type] || COLORS.info;
        var icon = ICONS[type] || "info";
        var el = document.createElement("div");
        el.style.cssText =
            "position:fixed;bottom:80px;right:1.5rem;z-index:99999;" +
            "background:var(--bg-sidebar);border:1px solid " + cor + ";" +
            "color:var(--text-primary);padding:.7rem 1.1rem;border-radius:var(--radius-lg);" +
            "display:flex;align-items:center;gap:.6rem;font-size:.85rem;font-weight:500;" +
            "box-shadow:0 8px 24px rgba(0,0,0,.4);transition:opacity .35s;max-width:360px;";
        el.innerHTML =
            "<span class='material-icons-round' style='color:" + cor + ";font-size:1.1rem;flex-shrink:0'>" + icon + "</span>" +
            "<span>" + _esc(msg) + "</span>";
        document.body.appendChild(el);
        setTimeout(function () {
            el.style.opacity = "0";
            setTimeout(function () { el.remove(); }, 350);
        }, 3200);
    }

    // ════════════════════════════════════════════════════════
    // UTILITÁRIOS
    // ════════════════════════════════════════════════════════

    function _esc(str) {
        if (!str && str !== 0) return "";
        return String(str)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;")
            .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    // ════════════════════════════════════════════════════════
    // AUTH / SIDEBAR
    // ════════════════════════════════════════════════════════

    function _updateUser(s) {
        var n = (s && (s.nome || s.name || s.email)) || "Usuario";
        var f = (s && (s.filial || s.tenantNome || s.empresa)) || "Plataforma";
        var r = (s && s.role) || "";
        var en = document.getElementById("sidebarUserName"); if (en) en.textContent = n;
        var ef = document.getElementById("sidebarFilial"); if (ef) ef.textContent = f;
        var er = document.getElementById("sidebarRole"); if (er) er.textContent = r || f;
        var ea = document.getElementById("sidebarAvatarLetter"); if (ea) ea.textContent = n.charAt(0).toUpperCase();
    }

    function logout() {
        if (typeof ParreiraAuth !== "undefined" && ParreiraAuth.logout) { ParreiraAuth.logout(); }
        else { window.location.href = "/platform/index.html"; }
    }

    // ════════════════════════════════════════════════════════
    // BOOTSTRAP
    // ════════════════════════════════════════════════════════

    function init() {
        console.log("[DemandaApp] Inicializando v1.1.0...");

        // Guard de autenticação ANTES de exibir o shell (evita flash de conteúdo não autorizado)
        if (typeof ParreiraAuth !== "undefined") {
            if (!ParreiraAuth.isLogado()) {
                var destPath = encodeURIComponent("modules/demanda/index.html");
                window.location.href = "/platform/login.html?module=demanda&redirect=" + destPath;
                return;
            }
            try {
                _sessao = ParreiraAuth.getSessao ? ParreiraAuth.getSessao() : null;
                var mods = (_sessao && _sessao.modulos) ? _sessao.modulos : [];
                var role = _sessao ? (_sessao.role || "") : "";
                var tenant = _sessao ? (_sessao.tenantId || "") : "";
                var isAdmin = (role === "admin" || role === "master");
                var isCentralPecas = (tenant === "centralpecas");
                if (!isAdmin && !isCentralPecas && mods.length > 0 && mods.indexOf("demanda") === -1) {
                    alert("Voce nao tem acesso ao modulo Inteligencia de Demanda.\nContate o administrador.");
                    history.back(); return;
                }
            } catch (e) { console.warn("[DemandaApp] Erro ao verificar modulos:", e); }
        }

        // Exibe shell após validação
        var sh = document.getElementById("appShell");
        if (sh) sh.style.display = "flex";

        // Preenche sidebar
        try { _updateUser(_sessao || { nome: "Demo", filial: "Demo" }); } catch (e) { }

        // Filial da cotação: começa vazia (obrigatória para salvar)
        try { _renderSeletorFilial(); } catch (e) { }

        // Versão no footer
        fetch("version.json?v=" + Date.now())
            .then(function (r) { return r.json(); })
            .then(function (d) {
                var el = document.getElementById("demandaFooterVersion");
                if (el) el.textContent = "v" + (d.version || "1.1.0");
            })
            .catch(function () { });

        // Fecha dropdown de cliente ao clicar fora
        document.addEventListener("click", function (ev) {
            var dd = document.getElementById("clienteDropdown");
            var btn = document.getElementById("btnSelectCliente");
            if (!dd || dd.style.display !== "block") return;
            if (btn && (ev.target === btn || btn.contains(ev.target))) return;
            if (!dd.contains(ev.target)) dd.style.display = "none";
        });

        // Exibe shell e vai para captura imediatamente
        var sh = document.getElementById("appShell");
        if (sh) sh.style.display = "flex";
        switchView("captura");

        // Carrega clientes assincronamente em segundo plano
        try { _carregarClientesAsync(); } catch (e) { console.warn("[DemandaApp] _carregarClientesAsync:", e); }
        // Carrega concorrentes cadastrados
        try { _carregarConcorrentesAsync(); } catch (e) { console.warn("[DemandaApp] _carregarConcorrentesAsync:", e); }

        // Fecha dropdown de cliente concorrente ao clicar fora
        document.addEventListener("click", function (ev) {
            var cdd = document.getElementById("concClienteDropdown");
            var cinp = document.getElementById("concCliente");
            if (!cdd || cdd.style.display !== "block") return;
            if (cinp && (ev.target === cinp || cinp.contains(ev.target))) return;
            if (!cdd.contains(ev.target)) cdd.style.display = "none";
        });

        console.log("[DemandaApp] Pronto v1.1.0.");
    }

    // ════════════════════════════════════════════════════════
    // VIEW: PESQUISAR PEÇAS & SIMILARES
    // ════════════════════════════════════════════════════════

    var _pesquisaViewResultados = [];
    var _filtroPesquisaViewAtivo = 'todos';

    function executarPesquisaPecasView() {
        var inp = document.getElementById('inpPesquisaPecasView');
        var q = inp ? inp.value.trim() : '';
        if (q.length < 2) {
            _toast('Digite ao menos 2 caracteres para pesquisar.', 'warning');
            return;
        }

        var container = document.getElementById('pesquisaPecasContainer');
        if (container) {
            container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2.2rem;color:var(--accent-primary)'>sync</span>" +
                "<p style='margin-top:.75rem;font-size:.88rem'>Cruzando catálogo do ERP e similares para \"<strong>" + _esc(q) + "</strong>\"...</p>" +
                "</div>";
        }

        if (typeof DemandaSearch === 'undefined') {
            if (container) container.innerHTML = "<p style='color:var(--accent-danger);padding:1.5rem'>DemandaSearch indisponível.</p>";
            return;
        }

        DemandaSearch.search(q, { filialId: (window.DemandaFilial ? DemandaFilial.atual() : 1), limit: 60 })
            .then(function (resultados) {
                _pesquisaViewResultados = resultados || [];
                _renderPesquisaView();
            })
            .catch(function (err) {
                if (container) {
                    container.innerHTML = "<p style='color:var(--accent-danger);padding:1.5rem'>Erro na busca: " + _esc(err.message || String(err)) + "</p>";
                }
            });
    }

    function filtrarPesquisaView(filtro) {
        _filtroPesquisaViewAtivo = filtro;
        ['Todos', 'Estoque', 'JD', 'CNH', 'AGCO', 'Kuhn', 'Stara', 'Jacto', 'Tatu', 'Baldan', 'JAN', 'ZF'].forEach(function (k) {
            var el = document.getElementById('chipPesq' + k);
            if (el) el.classList.remove('active');
        });
        var mapChip = {
            todos: 'Todos', estoque: 'Estoque', john_deere: 'JD', cnh: 'CNH', agco: 'AGCO',
            kuhn: 'Kuhn', stara: 'Stara', jacto: 'Jacto', tatu: 'Tatu', baldan: 'Baldan', jan: 'JAN', zf: 'ZF'
        };
        var activeEl = document.getElementById('chipPesq' + (mapChip[filtro] || 'Todos'));
        if (activeEl) activeEl.classList.add('active');

        _renderPesquisaView();
    }

    function _renderPesquisaView() {
        var container = document.getElementById('pesquisaPecasContainer');
        if (!container) return;

        if (!_pesquisaViewResultados || _pesquisaViewResultados.length === 0) {
            container.innerHTML = "<div style='text-align:center;padding:3rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:2.5rem;opacity:.3'>search_off</span>" +
                "<p style='font-size:.9rem;margin-top:.5rem'>Nenhuma peça ou similar encontrada para os critérios informados.</p>" +
                "</div>";
            return;
        }

        var filtrados = _pesquisaViewResultados.filter(function (p) {
            var est = Number(p.estoqueFilial || p.estoque || 0);
            var fab = (p.fabricante || '').toUpperCase();
            var app = (p.aplicacao || '').toUpperCase();
            var desc = (p.descricao || '').toUpperCase();

            if (_filtroPesquisaViewAtivo === 'estoque') return est > 0;
            if (_filtroPesquisaViewAtivo === 'john_deere') return fab.indexOf('DEERE') !== -1 || app.indexOf('DEERE') !== -1 || desc.indexOf('DEERE') !== -1;
            if (_filtroPesquisaViewAtivo === 'cnh') return fab.indexOf('CASE') !== -1 || fab.indexOf('CNH') !== -1 || fab.indexOf('NEW HOLLAND') !== -1 || app.indexOf('CASE') !== -1 || app.indexOf('NEW HOLLAND') !== -1;
            if (_filtroPesquisaViewAtivo === 'agco') return fab.indexOf('AGCO') !== -1 || fab.indexOf('MASSEY') !== -1 || fab.indexOf('VALTRA') !== -1 || app.indexOf('VALTRA') !== -1;
            if (_filtroPesquisaViewAtivo === 'kuhn') return fab.indexOf('KUHN') !== -1 || app.indexOf('KUHN') !== -1 || desc.indexOf('KUHN') !== -1;
            if (_filtroPesquisaViewAtivo === 'stara') return fab.indexOf('STARA') !== -1 || app.indexOf('STARA') !== -1 || desc.indexOf('STARA') !== -1;
            if (_filtroPesquisaViewAtivo === 'jacto') return fab.indexOf('JACTO') !== -1 || app.indexOf('JACTO') !== -1 || desc.indexOf('JACTO') !== -1;
            if (_filtroPesquisaViewAtivo === 'tatu') return fab.indexOf('TATU') !== -1 || fab.indexOf('MARCHESAN') !== -1 || app.indexOf('TATU') !== -1 || app.indexOf('MARCHESAN') !== -1;
            if (_filtroPesquisaViewAtivo === 'baldan') return fab.indexOf('BALDAN') !== -1 || fab.indexOf('PICCIN') !== -1 || fab.indexOf('SEMEATO') !== -1 || app.indexOf('BALDAN') !== -1 || app.indexOf('PICCIN') !== -1 || app.indexOf('SEMEATO') !== -1;
            if (_filtroPesquisaViewAtivo === 'jan') return fab.indexOf('JAN') !== -1 || fab.indexOf('VENCE TUDO') !== -1 || fab.indexOf('JUMIL') !== -1 || app.indexOf('JAN') !== -1 || app.indexOf('VENCE TUDO') !== -1 || app.indexOf('JUMIL') !== -1;
            if (_filtroPesquisaViewAtivo === 'zf') return fab.indexOf('ZF') !== -1 || app.indexOf('ZF') !== -1 || fab.indexOf('EATON') !== -1 || fab.indexOf('SPICER') !== -1;
            return true;
        });

        var html = "<div style='margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center'>" +
            "<span style='font-size:.85rem;color:var(--text-secondary)'>Exibindo <strong style='color:var(--text-primary)'>" + filtrados.length + "</strong> de " + _pesquisaViewResultados.length + " peças encontradas</span>" +
            "</div>" +
            "<div style='display:grid;grid-template-columns:repeat(auto-fill, minmax(320px, 1fr));gap:.85rem'>";

        html += filtrados.map(function (p) {
            var est = Number(p.estoqueFilial || p.estoque || 0);
            var temEst = est > 0;
            var badgeCor = temEst ? '#10b981' : '#f59e0b';
            var estoqTxt = temEst ? 'Estoque: ' + est + ' UN' : 'Sem Estoque';
            var refP = p.referencia || p.codigoFab || p.codigo || '?';

            var matchBadge = '';
            var grauConf = p.confidencia || (p.tipoMatch === 'exato' ? 'oficial' : (p.tipoMatch === 'similar' ? 'confirmada' : 'sugerida'));
            var seloConf = getGrauConfiancaBadge(grauConf);
            if (p.tipoMatch === 'exato') {
                matchBadge = "<span style='font-size:.65rem;font-weight:700;padding:.1rem .35rem;border-radius:4px;background:rgba(16,185,129,.15);color:#10b981'>Exato</span> " + seloConf;
            } else if (p.tipoMatch === 'similar') {
                matchBadge = "<span style='font-size:.65rem;font-weight:700;padding:.1rem .35rem;border-radius:4px;background:rgba(59,130,246,.15);color:#60a5fa'>Similar</span> " + seloConf;
            } else {
                matchBadge = seloConf;
            }

            var crossList = Array.isArray(p.referenciasCruzadas) ? p.referenciasCruzadas : [];
            var crossHtml = '';
            if (crossList.length > 0) {
                crossHtml = "<div style='margin-top:.35rem;font-size:.68rem;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>" +
                    "<strong style='color:var(--accent-primary)'>Ref. Cruzadas:</strong> " + _esc(crossList.slice(0, 6).join(', ')) +
                    "</div>";
            }

            var appHtml = '';
            if (p.aplicacao) {
                appHtml = "<div style='margin-top:.3rem;font-size:.7rem;color:var(--text-secondary);background:rgba(255,255,255,.02);padding:.25rem .45rem;border-radius:4px;line-height:1.3'>" +
                    "<strong>Aplicação:</strong> " + _esc(p.aplicacao) +
                    "</div>";
            }

            var refEsc = _esc(refP);
            var descEsc = _esc(p.descricao || p.erpProdutoDesc || '');
            var fornPesq = p.fornecedor || p.fabricante || '';
            var filPesqNome = p.filialEstoqueNome || (p.filialEstoqueId && window.DemandaFilial && DemandaFilial.nome ? DemandaFilial.nome(p.filialEstoqueId) : null);
            var filPesqBadge = _badgeFilialHtml(filPesqNome, p.filialEstoqueId);

            return "<div class='card' style='padding:.85rem;display:flex;flex-direction:column;justify-content:space-between;border:1px solid rgba(255,255,255,.08)'>" +
                "<div>" +
                "<div style='display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem'>" +
                "<div>" +
                "<div style='display:flex;align-items:center;gap:.35rem;flex-wrap:wrap'>" +
                "<span style='font-weight:700;font-size:.9rem;color:var(--text-primary)'>" + refEsc + "</span>" +
                matchBadge +
                "</div>" +
                (fornPesq ? "<span style='font-size:.7rem;color:var(--text-secondary);font-weight:600'>🏷️ " + _esc(fornPesq) + "</span>" : "") +
                (p.erpProdutoId ? "<span style='font-size:.65rem;color:var(--text-muted);margin-left:.3rem'>#" + _esc(String(p.erpProdutoId)) + "</span>" : "") +
                "</div>" +
                "<div style='text-align:right;flex-shrink:0'>" +
                "<div style='display:flex;align-items:center;justify-content:flex-end;gap:.25rem;flex-wrap:wrap'>" +
                filPesqBadge +
                "<span style='font-size:.68rem;padding:.12rem .4rem;border-radius:4px;background:" + badgeCor + "22;color:" + badgeCor + ";font-weight:700'>" + estoqTxt + "</span>" +
                "</div>" +
                (p.preco || p.valorVenda ? "<div style='font-size:.8rem;font-weight:700;color:var(--text-primary);margin-top:.2rem'>R$ " + Number(p.preco || p.valorVenda).toFixed(2).replace('.', ',') + "</div>" : "") +
                "</div>" +
                "</div>" +
                "<div style='font-size:.78rem;color:var(--text-primary);margin-top:.35rem;font-weight:500'>" + descEsc + "</div>" +
                appHtml +
                crossHtml +
                "</div>" +
                "<div style='display:flex;gap:.4rem;margin-top:.75rem;padding-top:.55rem;border-top:1px solid rgba(255,255,255,.06)'>" +
                "<button onclick=\"navigator.clipboard.writeText('" + refEsc + "');DemandaApp._toast('Código " + refEsc + " copiado!','success')\" class='btn btn-secondary btn-sm' style='flex:1;font-size:.72rem;padding:.25rem .5rem'>" +
                "<span class='material-icons-round' style='font-size:.8rem'>content_copy</span> Copiar" +
                "</button>" +
                "<button onclick=\"DemandaApp.criarDemandaComPeca('" + refEsc + "','" + descEsc.replace(/'/g, "\\'") + "')\" class='btn btn-primary btn-sm' style='flex:1.4;font-size:.72rem;padding:.25rem .5rem;white-space:nowrap'>" +
                "<span class='material-icons-round' style='font-size:.8rem'>add</span> Nova Cotação" +
                "</button>" +
                "</div>" +
                "</div>";
        }).join('');

        html += "</div>";
        container.innerHTML = html;
    }

    function criarDemandaComPeca(codigo, descricao) {
        switchView('captura');
        setTimeout(function () {
            var inpLista = document.getElementById('inpDemandaTexto');
            if (inpLista) {
                inpLista.value = codigo + (descricao ? ' - ' + descricao : '') + ' (1 UN)';
                _toast('Item ' + codigo + ' adicionado à Central de Captura!', 'success');
            }
        }, 150);
    }


    // ════════════════════════════════════════════════════════
    // VIEW: CADASTRO DE PRODUTOS (ERP MAXDATA)
    // ════════════════════════════════════════════════════════

    var _produtosErpList = [];
    var _produtosErpFiltrados = [];
    var _produtosErpCarregando = false;
    var _produtosErpBuscaTimeout = null;
    var _erpExpandedRows = {};
    var _erpPageAtual = 1;
    var _erpTotalPages = 1;
    var _erpTotalGeral = 18750;
    var _erpPageSize = 50;
    var _erpUltimaQuery = "";

    function toggleErpRow(prodId) {
        _erpExpandedRows[prodId] = !_erpExpandedRows[prodId];
        _renderProdutosErpTable(_produtosErpFiltrados);
    }

    function irParaPaginaErp(pg) {
        if (_produtosErpCarregando) return;
        var p = Number(pg);
        if (isNaN(p) || p < 1 || p > _erpTotalPages || p === _erpPageAtual) return;
        _erpPageAtual = p;
        loadProdutosErp(true, p, _erpUltimaQuery);
    }

    function onErpBuscaRemota(termo) {
        clearTimeout(_produtosErpBuscaTimeout);
        _produtosErpBuscaTimeout = setTimeout(function () {
            var inpDesc = document.getElementById("erpInpBuscaDesc") || document.getElementById("erpInpBusca");
            var q = (termo !== undefined ? termo : (inpDesc ? inpDesc.value : "")).trim();
            _erpUltimaQuery = q;
            _erpPageAtual = 1;
            loadProdutosErp(true, 1, q);
        }, 400);
    }

    function loadProdutosErp(forceRefresh, page, searchOverride) {
        var container = document.getElementById("erpProdutosContainer");
        var contador = document.getElementById("erpTotalContador");
        if (!container) return;

        // Garante que a base mestre de peças tecnicas esteja pronta para busca de equivalentes
        if (_baseTecnicaPecas.length === 0 && typeof _PECA_MESTRE_SEED !== "undefined") {
            _baseTecnicaPecas = JSON.parse(JSON.stringify(_PECA_MESTRE_SEED));
        }

        var targetPage = page !== undefined ? page : _erpPageAtual;

        if (!forceRefresh && _produtosErpList.length > 0 && targetPage === _erpPageAtual && searchOverride === undefined) {
            filtrarProdutosErp();
            return;
        }

        _produtosErpCarregando = true;
        if (contador) contador.textContent = "Consultando catálogo do ERP Maxdata...";
        container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2.2rem;color:var(--accent-primary)'>sync</span>" +
            "<p style='margin-top:.75rem;font-size:.88rem'>Carregando produtos do ERP Maxdata (página " + targetPage + ")...</p></div>";

        _buscarProdutosErpRemoto(forceRefresh, targetPage, searchOverride).then(function (prods) {
            _produtosErpList = prods;
            _produtosErpCarregando = false;
            _popularFiltrosErp(prods);
            filtrarProdutosErp();
        }).catch(function (err) {
            console.warn("[DemandaApp] Falha ao carregar direto do ERP via proxy, tentando cache do Firestore:", err);
            _buscarProdutosErpFirestore().then(function (fsProds) {
                _produtosErpList = fsProds;
                _produtosErpCarregando = false;
                _popularFiltrosErp(fsProds);
                filtrarProdutosErp();
            }).catch(function (err2) {
                _produtosErpCarregando = false;
                container.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--accent-danger)'>" +
                    "<span class='material-icons-round' style='font-size:2rem'>error_outline</span>" +
                    "<p style='margin-top:.5rem'>Não foi possível carregar os produtos do ERP: " + _esc(err.message || err) + "</p>" +
                    "<button class='btn btn-secondary btn-sm' onclick='DemandaApp.loadProdutosErp(true)' style='margin-top:.75rem'>Tentar novamente</button>" +
                    "</div>";
            });
        });
    }

    async function _buscarProdutosErpRemoto(forceRefresh, page, searchOverride) {
        var adapter = null;
        if (typeof DemandaSearch !== "undefined" && DemandaSearch.getAdapter) {
            try { adapter = DemandaSearch.getAdapter(); } catch (_) { }
        }
        if (!adapter && window.MaxDataAdapter) {
            var cfg = JSON.parse(sessionStorage.getItem('_demanda_erp_config') || '{}');
            if (!cfg.baseUrl) {
                cfg = {
                    baseUrl: 'http://rds.skytins.com.br:8720/v2',
                    empId: 1,
                    terminal: '364F64E6539974C1D75C8A46C14B2D3D'
                };
            }
            adapter = new MaxDataAdapter('centralpecas', cfg);
        }
        if (!adapter) {
            throw new Error("Integração ERP não autenticada.");
        }

        var headers = await adapter._authHeaders();
        var curPage = Number(page || _erpPageAtual || 1);
        var params = { limit: _erpPageSize || 50, page: curPage, sincronizacao: true };

        var chkUsoConsumo = document.getElementById("erpChkOcultarUsoConsumo");
        if (!chkUsoConsumo || chkUsoConsumo.checked) {
            params.tipoSped = "00";
        }

        var qText = searchOverride !== undefined ? searchOverride : _erpUltimaQuery;
        if (qText) {
            if (/^\d+$/.test(qText)) {
                params.id = qText;
            } else {
                params.descricao = qText;
            }
        }

        var url = adapter._buildUrl('product', params);
        var resp = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
        if (!resp.ok) throw new Error("HTTP " + resp.status + " ao consultar ERP");
        var data = await resp.json();

        var rawDocs = Array.isArray(data) ? data : (data.docs || data.data || []);
        if (data && data.total !== undefined) {
            _erpTotalGeral = Number(data.total);
            _erpTotalPages = Number(data.pages || Math.ceil(_erpTotalGeral / (params.limit || 50)) || 1);
            _erpPageAtual = Number(data.page || curPage);
        }

        return rawDocs.map(function (item) {
            var saldo = 0;
            if (item.estoque && typeof item.estoque === "object") {
                saldo = Number(item.estoque.filial1 || item.estoque.saldo || item.estoque.total || 0);
            } else if (item.saldoEstoque !== undefined) {
                saldo = Number(item.saldoEstoque || 0);
            } else if (item.estoque !== undefined) {
                saldo = Number(item.estoque || 0);
            }

            var preco = Number(item.precoVenda || item.preco || item.valorVenda || item.valorCusto || 0);

            return {
                id: item.id || item.codigo || item.codigoErp || "",
                codigoErp: String(item.id || item.codigo || item.codigoErp || ""),
                codigoFab: (item.codigoFab || item.referencia || item.codigoOriginal || "").trim(),
                codigoOriginal: (item.codigoOriginal || "").trim(),
                descricao: (item.descricao || item.descPdv || "").trim(),
                fabricante: (item.fabricante || (item.fabricanteObj && item.fabricanteObj.nome) || item.marca || "").trim(),
                marca: (item.marca || item.fabricante || "").trim(),
                grupo: (item.grupo || (item.grupoObj && item.grupoObj.nome) || "").trim(),
                subGrupo: (item.subGrupo || "").trim(),
                equipamento: (item.equipamento || "").trim(),
                aplicacao: (item.aplicacao || "").trim(),
                similarGenuino: (item.similarGenuino || item.similar_genuino || "").trim(),
                similar1: (item.similar1 || item.similares1 || "").trim(),
                similar2: (item.similar2 || item.similares2 || "").trim(),
                similar3: (item.similar3 || item.similares3 || "").trim(),
                similar4: (item.similar4 || item.similares4 || "").trim(),
                refFornecedor: (item.refFornecedor || item.ref_fornecedor || "").trim(),
                fotoProduto: (item.fotoProduto || "").trim(),
                fonte: (item.fonte || "").trim(),
                statusPesquisa: (item.statusPesquisa || "").trim(),
                tipoSped: String(item.tipoSped || ""),
                tipo: String(item.tipo || ""),
                unidade: item.unidade || item.un || "UN",
                estoque: saldo,
                preco: preco,
                origem: "erp"
            };
        });
    }

    var _erpFsCache = null; // { ts, tenant, data } — cache de 10 min do fallback Firestore (até 1.000 docs)

    async function _buscarProdutosErpFirestore() {
        if (typeof firebase === "undefined") return [];
        var tenantAtual = _currentTenant();
        if (_erpFsCache && _erpFsCache.tenant === tenantAtual && (Date.now() - _erpFsCache.ts) < 10 * 60 * 1000) {
            return _erpFsCache.data.slice();
        }
        var db = firebase.firestore();
        var snap = await db.collection("tenants/" + tenantAtual + "/demanda/techbase/products")
            .where("ativo", "==", true)
            .limit(1000)
            .get();

        var mapeados = snap.docs.map(function (doc) {
            var d = doc.data();
            return {
                id: d.codigoErp || doc.id,
                codigoErp: String(d.codigoErp || doc.id || ""),
                codigoFab: (d.referencia || d.codigoFab || "").trim(),
                codigoOriginal: (d.referencia || "").trim(),
                descricao: (d.descricao || "").trim(),
                fabricante: (d.fabricante || d.marca || "").trim(),
                marca: (d.marca || d.fabricante || "").trim(),
                grupo: (d.grupo || "").trim(),
                subGrupo: (d.subGrupo || "").trim(),
                equipamento: (d.equipamento || "").trim(),
                aplicacao: (d.aplicacao || "").trim(),
                similarGenuino: (d.similarGenuino || "").trim(),
                similar1: (d.similar1 || "").trim(),
                similar2: (d.similar2 || "").trim(),
                similar3: (d.similar3 || "").trim(),
                similar4: (d.similar4 || "").trim(),
                refFornecedor: (d.refFornecedor || "").trim(),
                fotoProduto: (d.fotoProduto || "").trim(),
                fonte: (d.fonte || "").trim(),
                statusPesquisa: (d.statusPesquisa || "").trim(),
                tipoSped: String(d.tipoSped || d.tipo || ""),
                tipo: String(d.tipo || ""),
                unidade: d.unidade || "UN",
                estoque: Number(d.estoque || 0),
                preco: Number(d.preco || 0),
                origem: "firestore"
            };
        });
        _erpFsCache = { ts: Date.now(), tenant: tenantAtual, data: mapeados };
        return mapeados.slice();
    }

    function _popularFiltrosErp(prods) {
        var selFab = document.getElementById("erpSelFabricante");
        var selGrp = document.getElementById("erpSelGrupo");
        if (!selFab || !selGrp) return;

        var fabSet = {}, grpSet = {};
        prods.forEach(function (p) {
            if (_isProdutoImpureza(p)) return;
            if (p.fabricante) fabSet[p.fabricante.toUpperCase()] = true;
            if (p.grupo) grpSet[p.grupo.toUpperCase()] = true;
        });

        var curFab = selFab.value;
        var curGrp = selGrp.value;

        selFab.innerHTML = "<option value=''>Todos os Fabricantes (" + Object.keys(fabSet).length + ")</option>" +
            Object.keys(fabSet).sort().map(function (f) {
                return "<option value='" + _escAttr(f) + "'>" + _esc(f) + "</option>";
            }).join("");

        selGrp.innerHTML = "<option value=''>Todos os Grupos (" + Object.keys(grpSet).length + ")</option>" +
            Object.keys(grpSet).sort().map(function (g) {
                return "<option value='" + _escAttr(g) + "'>" + _esc(g) + "</option>";
            }).join("");

        if (curFab) selFab.value = curFab;
        if (curGrp) selGrp.value = curGrp;
    }

    function onErpBuscaInput() {
        clearTimeout(_produtosErpBuscaTimeout);
        _produtosErpBuscaTimeout = setTimeout(function () {
            var inp = document.getElementById("erpInpBusca");
            var q = inp ? inp.value.trim() : "";
            if (q.length >= 2) {
                var contador = document.getElementById("erpTotalContador");
                if (contador) contador.textContent = "Buscando \"" + q + "\" no ERP...";

                if (typeof DemandaSearch !== "undefined") {
                    DemandaSearch.search(q, { limit: 60, forceRefresh: true }).then(function (res) {
                        var mapeados = res.map(function (r) {
                            return {
                                id: r.erpProdutoId || r._firestoreId || "",
                                codigoErp: String(r.erpProdutoId || ""),
                                codigoFab: r.erpCodigoFab || r.referencia || "",
                                codigoOriginal: r.erpCodigoOriginal || "",
                                descricao: r.erpProdutoDesc || r.descricao || "",
                                fabricante: r.fabricante || r.marca || "",
                                marca: r.marca || r.fabricante || "",
                                grupo: r.erpGrupo || "",
                                equipamento: r.equipamento || "",
                                aplicacao: r.aplicacao || "",
                                similarGenuino: r.similarGenuino || "",
                                similar1: r.similar1 || "",
                                similar2: r.similar2 || "",
                                similar3: r.similar3 || "",
                                similar4: r.similar4 || "",
                                refFornecedor: r.refFornecedor || "",
                                fotoProduto: r.fotoProduto || "",
                                fonte: r.fonte || "",
                                statusPesquisa: r.statusPesquisa || "",
                                unidade: r.unidade || "UN",
                                estoque: Number(r.estoque || 0),
                                preco: Number(r.preco || 0),
                                origem: r._fonte || "busca"
                            };
                        });
                        _produtosErpFiltrados = mapeados;
                        _renderProdutosErpTable(_produtosErpFiltrados);
                    }).catch(function () {
                        filtrarProdutosErp();
                    });
                    return;
                }
            }
            filtrarProdutosErp();
        }, 300);
    }

    function _obterEquivalentesDoProduto(item) {
        var equivs = [];
        var jaVistos = {};
        var meuCodErp = String(item.codigoErp || item.id || "").trim();
        var meuCodFab = String(item.codigoFab || "").trim().toUpperCase();
        var minhaAplicacao = String(item.aplicacao || "").trim().toUpperCase();

        // 0. Equivalentes diretos do Enriquecimento Técnico (Similar Genuíno OEM e Similares de Mercado)
        if (item.similarGenuino) {
            var simGenUp = item.similarGenuino.toUpperCase().trim();
            if (simGenUp && simGenUp !== meuCodFab && !jaVistos[simGenUp]) {
                jaVistos[simGenUp] = true;
                equivs.push({
                    codigo: "?",
                    codigoFab: item.similarGenuino.trim(),
                    descricao: item.descricao + " (Original Genuíno / OEM)",
                    fabricante: "GENUÍNO / OEM",
                    grau: "1",
                    grauBadge: "<span class='badge-confianca badge-grau1' title='Original Genuíno (OEM)'>OEM Genuíno</span>",
                    estoque: 0,
                    preco: 0,
                    origem: "Enriquecimento Técnico"
                });
            }
        }

        [item.similar1, item.similar2, item.similar3, item.similar4].forEach(function (sim, idx) {
            if (sim) {
                var simUp = sim.toUpperCase().trim();
                if (simUp && simUp !== meuCodFab && !jaVistos[simUp]) {
                    jaVistos[simUp] = true;
                    equivs.push({
                        codigo: "?",
                        codigoFab: sim.trim(),
                        descricao: item.descricao + " (Similar de Mercado)",
                        fabricante: "SIMILAR " + (idx + 1),
                        grau: "2",
                        grauBadge: "<span class='badge-confianca badge-grau2' title='Peça Similar'>Similar " + (idx + 1) + "</span>",
                        estoque: 0,
                        preco: 0,
                        origem: "Enriquecimento Técnico"
                    });
                }
            }
        });

        if (item.refFornecedor) {
            var refFornUp = item.refFornecedor.toUpperCase().trim();
            if (refFornUp && refFornUp !== meuCodFab && !jaVistos[refFornUp]) {
                jaVistos[refFornUp] = true;
                equivs.push({
                    codigo: "?",
                    codigoFab: item.refFornecedor.trim(),
                    descricao: item.descricao + " (Ref. Fornecedor)",
                    fabricante: "FORNECEDOR",
                    grau: "2",
                    grauBadge: "<span class='badge-confianca badge-grau2' title='Ref. Fornecedor'>Ref. Fornec.</span>",
                    estoque: 0,
                    preco: 0,
                    origem: "Enriquecimento Técnico"
                });
            }
        }

        // 1. Pesquisa na Base Técnica Mestre (_baseTecnicaPecas)
        if (typeof _baseTecnicaPecas !== "undefined" && _baseTecnicaPecas.length > 0) {
            _baseTecnicaPecas.forEach(function (pm) {
                var bate = false;
                var refOemUp = (pm.refOem || "").toUpperCase();
                if (meuCodFab && refOemUp && (meuCodFab === refOemUp || meuCodFab.indexOf(refOemUp) !== -1 || refOemUp.indexOf(meuCodFab) !== -1)) {
                    bate = true;
                }
                if (meuCodErp && pm.erpCodigo && String(pm.erpCodigo) === meuCodErp) {
                    bate = true;
                }
                if (!bate && pm.equivalentes) {
                    pm.equivalentes.forEach(function (eq) {
                        var eqRefUp = (eq.ref || "").toUpperCase();
                        if (meuCodFab && eqRefUp && (meuCodFab === eqRefUp || meuCodFab.indexOf(eqRefUp) !== -1)) {
                            bate = true;
                        }
                    });
                }

                if (bate) {
                    if (pm.refOem && pm.refOem.toUpperCase() !== meuCodFab && !jaVistos[pm.refOem.toUpperCase()]) {
                        jaVistos[pm.refOem.toUpperCase()] = true;
                        equivs.push({
                            codigo: pm.erpCodigo || "—",
                            codigoFab: pm.refOem,
                            descricao: pm.funcaoTecnica,
                            fabricante: pm.marca,
                            grau: "1",
                            grauBadge: getGrauConfiancaBadge("1"),
                            estoque: pm.estoque || 0,
                            preco: pm.preco || 0,
                            origem: "Base Técnica Mestre"
                        });
                    }
                    (pm.equivalentes || []).forEach(function (eq) {
                        var rUp = (eq.ref || "").toUpperCase();
                        if (rUp && rUp !== meuCodFab && !jaVistos[rUp]) {
                            jaVistos[rUp] = true;
                            equivs.push({
                                codigo: "—",
                                codigoFab: eq.ref,
                                descricao: pm.funcaoTecnica + " (" + (pm.modeloEquipamento || "") + ")",
                                fabricante: eq.marca,
                                grau: eq.grau || "2",
                                grauBadge: getGrauConfiancaBadge(eq.grau || "2"),
                                estoque: 0,
                                preco: 0,
                                origem: "Catálogo de Mercado"
                            });
                        }
                    });
                }
            });
        }

        // 2. Pesquisa em outros produtos do ERP que compartilham aplicação ou código cruzado
        if (meuCodFab || minhaAplicacao) {
            var meusTokens = [];
            if (meuCodFab && meuCodFab.length >= 4) meusTokens.push(meuCodFab);
            var tokensApp = (minhaAplicacao.match(/[A-Z0-9\-\.\/]{4,}/g) || []);
            tokensApp.forEach(function (tk) {
                if (tk.length >= 4 && meusTokens.indexOf(tk) === -1) meusTokens.push(tk);
            });

            _produtosErpList.forEach(function (outro) {
                var outroCodErp = String(outro.codigoErp || outro.id || "").trim();
                if (outroCodErp === meuCodErp) return;
                var outroCodFab = String(outro.codigoFab || "").trim().toUpperCase();
                var outraAplicacao = String(outro.aplicacao || "").trim().toUpperCase();

                var bateCruzado = false;
                for (var i = 0; i < meusTokens.length; i++) {
                    var tk = meusTokens[i];
                    if (outroCodFab === tk || (outroCodFab && outroCodFab.indexOf(tk) !== -1)) {
                        bateCruzado = true;
                        break;
                    }
                    if (outraAplicacao && outraAplicacao.indexOf(tk) !== -1) {
                        bateCruzado = true;
                        break;
                    }
                }

                if (bateCruzado && !jaVistos[outroCodErp]) {
                    jaVistos[outroCodErp] = true;
                    equivs.push({
                        codigo: outro.codigoErp,
                        codigoFab: outro.codigoFab || "—",
                        descricao: outro.descricao,
                        fabricante: outro.fabricante || "—",
                        grau: "3",
                        grauBadge: "<span class='badge-confianca badge-grau3' title='Encontrado por compatibilidade de aplicação cruzada no ERP'>🔧 Cruzamento ERP</span>",
                        estoque: outro.estoque || 0,
                        preco: outro.preco || 0,
                        origem: "ERP Maxdata"
                    });
                }
            });
        }

        return equivs;
    }

    function _isProdutoImpureza(p) {
        if (!p) return false;
        var sped = String(p.tipoSped || "").trim();
        // SPED 07 = Uso e Consumo, 08 = Ativo Imobilizado, 09 = Serviços, 99 = Outros
        if (sped === "07" || sped === "08" || sped === "09" || sped === "99") return true;

        var fab = (p.fabricante || "").toUpperCase().trim();
        if (fab === "USO E CONSUMO" || fab === "IMOBILIZADO" || fab === "ATIVO" || fab === "INTERNO" || fab === "DESPESA") return true;

        var grp = (p.grupo || "").toUpperCase().trim();
        if (grp === "30.FRETE" || grp === "20.SERVICO" || grp === "ERRADO" || grp === "USO E CONSUMO" || grp === "IMOBILIZADO" || grp === "ATIVO IMOBILIZADO" || grp === "DESPESAS" || grp === "FROTA") return true;

        var desc = (p.descricao || "").toUpperCase().trim();
        // Veículos da frota / imobilizado
        if (desc.indexOf("FIAT/") !== -1 || desc.indexOf("STRADA") !== -1 || desc.indexOf("VOLKSWAGEN") !== -1 ||
            desc.indexOf("CHEVROLET") !== -1 || desc.indexOf("HILUX") !== -1 || desc.indexOf("SAVEIRO") !== -1 ||
            desc.indexOf("AUTOMOVEL") !== -1 || desc.indexOf("VEICULO") !== -1 || desc.indexOf("PASSAGEIROS") !== -1 ||
            desc.indexOf("CAMINHAO") !== -1) {
            return true;
        }

        // Embalagens, fitas e material de expedição
        if (desc.indexOf("FITA DE EMPACOTAMENTO") !== -1 || desc.indexOf("FITA ADESIVA") !== -1 ||
            desc.indexOf("SC BOPP") !== -1 || desc.indexOf("SACO PLASTICO") !== -1 ||
            desc.indexOf("ETIQUETA") !== -1 || desc.indexOf("PAPEL TOALHA") !== -1 ||
            desc.indexOf("COPO DESCARTAVEL") !== -1 || desc.indexOf("BOBBINA") !== -1) {
            return true;
        }

        // Refeições e alimentação
        if (desc.indexOf("SELF SERVICE") !== -1 || desc.indexOf("REFEICAO") !== -1 ||
            desc.indexOf("ALMOCO") !== -1 || desc.indexOf("MARMITA") !== -1 || desc.indexOf("LANCHE") !== -1) {
            return true;
        }

        return false;
    }

    function filtrarProdutosErp() {
        var inpDesc = document.getElementById("erpInpBuscaDesc") || document.getElementById("erpInpBusca");
        var inpFab = document.getElementById("erpInpBuscaCodFab");
        var inpApp = document.getElementById("erpInpBuscaAplicacao");
        var selFab = document.getElementById("erpSelFabricante");
        var selGrp = document.getElementById("erpSelGrupo");
        var chkEst = document.getElementById("erpChkEstoque");
        var chkUsoConsumo = document.getElementById("erpChkOcultarUsoConsumo");

        var qDesc = (inpDesc ? inpDesc.value : "").trim().toLowerCase();
        var qFab = (inpFab ? inpFab.value : "").trim().toLowerCase();
        var qApp = (inpApp ? inpApp.value : "").trim().toLowerCase();
        var f = (selFab ? selFab.value : "").toUpperCase();
        var g = (selGrp ? selGrp.value : "").toUpperCase();
        var soEstoque = chkEst ? chkEst.checked : false;
        var ocultarUsoConsumo = chkUsoConsumo ? chkUsoConsumo.checked : true;

        var filtrados = _produtosErpList.filter(function (p) {
            // Filtro rigoroso de Uso e Consumo e Ativo Imobilizado
            if (ocultarUsoConsumo && _isProdutoImpureza(p)) {
                return false;
            }

            if (soEstoque && Number(p.estoque || 0) <= 0) return false;
            if (f && (p.fabricante || "").toUpperCase() !== f) return false;
            if (g && (p.grupo || "").toUpperCase() !== g) return false;

            // Filtro de Cód. ERP ou Descrição
            if (qDesc) {
                var hayDesc = ((p.codigoErp || "") + " " + (p.descricao || "")).toLowerCase();
                if (hayDesc.indexOf(qDesc) < 0) return false;
            }

            // Filtro de Código de Fábrica / OEM / Referência
            if (qFab) {
                var hayFab = ((p.codigoFab || "") + " " + (p.codigoOriginal || "")).toLowerCase();
                if (hayFab.indexOf(qFab) < 0) return false;
            }

            // Filtro de Aplicação técnica
            if (qApp) {
                var hayApp = (p.aplicacao || "").toLowerCase();
                if (hayApp.indexOf(qApp) < 0) return false;
            }

            return true;
        });

        _produtosErpFiltrados = filtrados;
        _renderProdutosErpTable(_produtosErpFiltrados);
    }

    function _renderProdutosErpTable(lista) {
        var container = document.getElementById("erpProdutosContainer");
        var contador = document.getElementById("erpTotalContador");
        if (!container) return;

        if (contador) {
            var totalExibido = _erpTotalGeral > 0 ? _erpTotalGeral.toLocaleString('pt-BR') : lista.length;
            contador.textContent = totalExibido + " produtos no catálogo ERP (Página " + _erpPageAtual + " de " + _erpTotalPages + ")";
        }

        if (lista.length === 0) {
            container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:3rem;opacity:.3'>inventory_2</span>" +
                "<h4 style='margin:.75rem 0 .25rem;color:var(--text-primary)'>Nenhum produto encontrado</h4>" +
                "<p style='font-size:.85rem'>Tente ajustar os filtros ou pesquisar por outro termo (código OEM, referência ou descrição).</p>" +
                "</div>";
            return;
        }

        var html = "<div class='bt-table-wrapper'>" +
            "<table class='bt-data-table'>" +
            "<thead><tr>" +
            "<th style='width:40px;text-align:center'></th>" +
            "<th style='width:90px'>Cód. ERP</th>" +
            "<th style='width:150px'>Cód. Fábrica / OEM</th>" +
            "<th>Descrição do Produto & Aplicação no ERP</th>" +
            "<th style='width:130px'>Fabricante</th>" +
            "<th style='width:120px'>Grupo</th>" +
            "<th style='width:95px;text-align:center'>Estoque</th>" +
            "<th style='width:110px;text-align:right'>Preço Venda</th>" +
            "<th style='width:120px;text-align:center'>Ações</th>" +
            "</tr></thead><tbody>";

        html += lista.map(function (item) {
            var temEstoque = Number(item.estoque || 0) > 0;
            var estCor = temEstoque ? "#10b981" : "#94a3b8";
            var estBg = temEstoque ? "rgba(16,185,129,.12)" : "rgba(148,163,184,.1)";
            var precoFormatado = Number(item.preco || 0) > 0
                ? "R$ " + Number(item.preco).toFixed(2).replace(".", ",")
                : "—";

            var codErp = item.codigoErp ? _esc(item.codigoErp) : "—";
            var codFab = item.codigoFab ? _esc(item.codigoFab) : "—";
            var desc = _esc(item.descricao || "SEM DESCRIÇÃO");
            var fab = item.fabricante ? "<span class='bt-brand-badge'>" + _esc(item.fabricante) + "</span>" : "—";
            var grp = item.grupo ? _esc(item.grupo) : "—";

            var safeRef = _escAttr(item.codigoFab || item.codigoErp || "");
            var safeDesc = _escAttr(item.descricao || "");
            var safePreco = Number(item.preco || 0);
            var safeId = _escAttr(item.codigoErp || item.id || "");

            var isExp = !!_erpExpandedRows[item.id];
            var equivs = _obterEquivalentesDoProduto(item);
            var temEquivs = equivs.length > 0;

            var rowHtml = "<tr class='bt-tr-main " + (isExp ? "bt-row-expanded" : "") + "'>" +
                "<td style='text-align:center;padding:0 .25rem'>" +
                "<button onclick=\"DemandaApp.toggleErpRow('" + safeId + "')\" style='background:none;border:none;color:var(--text-secondary);cursor:pointer;display:inline-flex;align-items:center;padding:.2rem;border-radius:4px' title='Ver aplicação detalhada e produtos equivalentes'>" +
                "<span class='material-icons-round' style='font-size:1.15rem;transition:transform .2s ease;" + (isExp ? "transform:rotate(90deg);color:var(--accent-primary)" : "") + "'>chevron_right</span>" +
                "</button>" +
                "</td>" +
                "<td style='font-family:monospace;font-weight:700;color:var(--accent-primary)'>" + codErp + "</td>" +
                "<td>" +
                "<div style='display:flex;align-items:center;gap:.35rem;flex-wrap:wrap'>" +
                "<strong style='color:var(--text-primary);letter-spacing:.02em'>" + codFab + "</strong>" +
                (temEquivs ? "<span style='font-size:.65rem;background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3);border-radius:4px;padding:.1rem .35rem;font-weight:700' title='" + equivs.length + " equivalentes disponíveis'>+" + equivs.length + " equiv.</span>" : "") +
                "</div>" +
                "</td>" +
                "<td>" +
                "<div style='font-weight:600;color:var(--text-primary);line-height:1.3'>" + desc + "</div>" +
                ((function () {
                    var bHtml = "";
                    if (item.equipamento) {
                        bHtml += "<span style='display:inline-flex;align-items:center;gap:3px;font-size:.67rem;background:rgba(59,130,246,.15);color:#60a5fa;border:1px solid rgba(59,130,246,.3);border-radius:4px;padding:.08rem .35rem;font-weight:600' title='Equipamento / Máquina'><span class='material-icons-round' style='font-size:.78rem'>agriculture</span>" + _esc(item.equipamento) + "</span>";
                    }
                    if (item.similarGenuino) {
                        bHtml += "<span style='display:inline-flex;align-items:center;gap:3px;font-size:.67rem;background:rgba(245,158,11,.15);color:#fbbf24;border:1px solid rgba(245,158,11,.3);border-radius:4px;padding:.08rem .35rem;font-weight:700' title='Similar Genuíno (OEM)'><span class='material-icons-round' style='font-size:.78rem'>verified</span>OEM: " + _esc(item.similarGenuino) + "</span>";
                    }
                    if (item.refFornecedor) {
                        bHtml += "<span style='display:inline-flex;align-items:center;gap:3px;font-size:.67rem;background:rgba(168,85,247,.15);color:#c084fc;border:1px solid rgba(168,85,247,.3);border-radius:4px;padding:.08rem .35rem;font-weight:600' title='Ref. Fornecedor'><span class='material-icons-round' style='font-size:.78rem'>store</span>Ref: " + _esc(item.refFornecedor) + "</span>";
                    }
                    return bHtml ? "<div style='display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;margin-top:4px'>" + bHtml + "</div>" : "";
                })()) +
                (item.aplicacao ? "<div style='font-size:.73rem;color:#93c5fd;margin-top:3px;display:flex;align-items:center;gap:.3rem'><span class='material-icons-round' style='font-size:.85rem;color:#3b82f6'>category</span><strong>Aplicação:</strong> <span style='font-family:monospace'>" + _esc(item.aplicacao) + "</span></div>" : "") +
                "</td>" +
                "<td>" + fab + "</td>" +
                "<td style='font-size:.75rem;color:var(--text-secondary)'>" + grp + "</td>" +
                "<td style='text-align:center'>" +
                "<span style='display:inline-block;padding:.15rem .45rem;border-radius:4px;font-weight:700;font-size:.72rem;background:" + estBg + ";color:" + estCor + "'>" +
                (item.estoque || 0) + " " + (item.unidade || "UN") +
                "</span>" +
                "</td>" +
                "<td style='text-align:right;font-weight:700;color:var(--text-primary);font-size:.82rem'>" + precoFormatado + "</td>" +
                "<td style='text-align:center;white-space:nowrap'>" +
                "<div style='display:inline-flex;gap:.35rem'>" +
                "<button onclick=\"DemandaApp.cotarProdutoErp('" + safeId + "','" + safeRef + "','" + safeDesc + "'," + safePreco + ")\" class='btn btn-primary btn-sm' style='padding:.25rem .55rem;font-size:.72rem' title='Adicionar à Cotação Atual'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>add_shopping_cart</span> Cotar" +
                "</button>" +
                "<button onclick=\"DemandaApp.toggleErpRow('" + safeId + "')\" class='btn btn-secondary btn-sm' style='padding:.25rem .45rem;font-size:.72rem' title='Ver aplicação e produtos equivalentes'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>compare_arrows</span>" +
                "</button>" +
                "</div>" +
                "</td>" +
                "</tr>";

            if (isExp) {
                var equivRowsHtml = "";
                if (equivs.length > 0) {
                    equivRowsHtml = "<table style='width:100%;font-size:.76rem;border-collapse:collapse;margin-top:.4rem;background:rgba(0,0,0,.25);border-radius:6px;overflow:hidden'>" +
                        "<thead><tr style='background:rgba(255,255,255,.03);color:var(--text-secondary);border-bottom:1px solid rgba(255,255,255,.06)'>" +
                        "<th style='padding:.45rem .6rem;text-align:left'>Cód. ERP</th>" +
                        "<th style='padding:.45rem .6rem;text-align:left'>Cód. Fábrica / Ref</th>" +
                        "<th style='padding:.45rem .6rem;text-align:left'>Descrição</th>" +
                        "<th style='padding:.45rem .6rem;text-align:left'>Fabricante</th>" +
                        "<th style='padding:.45rem .6rem;text-align:left'>Nível / Confiança</th>" +
                        "<th style='padding:.45rem .6rem;text-align:center'>Estoque</th>" +
                        "<th style='padding:.45rem .6rem;text-align:right'>Preço Venda</th>" +
                        "<th style='padding:.45rem .6rem;text-align:center'>Ação</th>" +
                        "</tr></thead><tbody>" +
                        equivs.map(function (eq) {
                            var eqTemEstoque = Number(eq.estoque || 0) > 0;
                            var eqEstCor = eqTemEstoque ? "#10b981" : "#94a3b8";
                            var eqPreco = Number(eq.preco || 0) > 0 ? "R$ " + Number(eq.preco).toFixed(2).replace(".", ",") : "—";
                            var eqSafeRef = _escAttr(eq.codigoFab || "");
                            var eqSafeDesc = _escAttr(eq.descricao || "");
                            var eqSafePreco = Number(eq.preco || 0);
                            var eqSafeId = _escAttr(eq.codigo !== "—" ? eq.codigo : "");

                            return "<tr style='border-bottom:1px solid rgba(255,255,255,.03)'>" +
                                "<td style='padding:.45rem .6rem;font-family:monospace;color:var(--accent-primary)'>" + _esc(eq.codigo) + "</td>" +
                                "<td style='padding:.45rem .6rem;font-weight:700;color:var(--text-primary)'>" + _esc(eq.codigoFab) + "</td>" +
                                "<td style='padding:.45rem .6rem;color:var(--text-secondary)'>" + _esc(eq.descricao) + "</td>" +
                                "<td style='padding:.45rem .6rem'><span class='bt-brand-badge'>" + _esc(eq.fabricante) + "</span></td>" +
                                "<td style='padding:.45rem .6rem'>" + (eq.grauBadge || eq.origem) + "</td>" +
                                "<td style='padding:.45rem .6rem;text-align:center;color:" + eqEstCor + ";font-weight:700'>" + (eq.estoque || 0) + " UN</td>" +
                                "<td style='padding:.45rem .6rem;text-align:right;font-weight:700;color:var(--text-primary)'>" + eqPreco + "</td>" +
                                "<td style='padding:.45rem .6rem;text-align:center'>" +
                                "<button onclick=\"DemandaApp.cotarProdutoErp('" + eqSafeId + "','" + eqSafeRef + "','" + eqSafeDesc + "'," + eqSafePreco + ")\" class='btn btn-primary btn-sm' style='padding:.15rem .45rem;font-size:.68rem'>" +
                                "<span class='material-icons-round' style='font-size:.78rem'>add_shopping_cart</span> Cotar" +
                                "</button>" +
                                "</td>" +
                                "</tr>";
                        }).join("") +
                        "</tbody></table>";
                } else {
                    equivRowsHtml = "<div style='padding:.75rem;background:rgba(255,255,255,.02);border-radius:6px;font-size:.78rem;color:var(--text-secondary);display:flex;align-items:center;gap:.4rem'>" +
                        "<span class='material-icons-round' style='font-size:1rem;color:var(--text-secondary)'>info</span>" +
                        "Nenhum produto equivalente direto vinculado no momento para este código. Consulte também a aba <strong>Base Externa</strong> para consultar as 15 marcas homologadas." +
                        "</div>";
                }

                rowHtml += "<tr class='bt-detail-tr'>" +
                    "<td colspan='9' style='padding:0;background:rgba(15,23,42,.95)'>" +
                    "<div class='bt-detail-container' style='border-left:3px solid var(--accent-primary);padding:1rem 1.25rem'>" +
                    // Painel de Enriquecimento Técnico Complementar
                    "<div style='display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:.65rem;margin-bottom:.85rem'>" +
                    "<div style='background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);border-radius:6px;padding:.6rem .8rem'>" +
                    "<div style='font-size:.67rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.2rem;display:flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.85rem;color:#60a5fa'>agriculture</span>Equipamento / Máquina</div>" +
                    "<div style='font-size:.82rem;color:#e2e8f0;font-weight:600'>" + (item.equipamento ? _esc(item.equipamento) : "<span style='color:var(--text-secondary);font-size:.74rem'>Não especificado</span>") + "</div>" +
                    "</div>" +
                    "<div style='background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);border-radius:6px;padding:.6rem .8rem'>" +
                    "<div style='font-size:.67rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.2rem;display:flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.85rem;color:#fbbf24'>verified</span>Similar Genuíno (OEM)</div>" +
                    "<div style='font-size:.82rem;color:#fbbf24;font-family:monospace;font-weight:700'>" + (item.similarGenuino ? _esc(item.similarGenuino) : "<span style='color:var(--text-secondary);font-size:.74rem'>Não vinculado</span>") + "</div>" +
                    "</div>" +
                    "<div style='background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);border-radius:6px;padding:.6rem .8rem'>" +
                    "<div style='font-size:.67rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.2rem;display:flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.85rem;color:#c084fc'>store</span>Ref. Fornecedor</div>" +
                    "<div style='font-size:.82rem;color:#c084fc;font-family:monospace;font-weight:700'>" + (item.refFornecedor ? _esc(item.refFornecedor) : "<span style='color:var(--text-secondary);font-size:.74rem'>Não informado</span>") + "</div>" +
                    "</div>" +
                    "<div style='background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);border-radius:6px;padding:.6rem .8rem'>" +
                    "<div style='font-size:.67rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.2rem;display:flex;align-items:center;gap:.25rem'><span class='material-icons-round' style='font-size:.85rem;color:#34d399'>link</span>Fonte de Validação</div>" +
                    "<div style='font-size:.75rem;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" +
                    (item.fonte ? (item.fonte.indexOf("http") === 0 ? "<a href='" + _escAttr(item.fonte) + "' target='_blank' style='color:#38bdf8;text-decoration:underline'>Ver Catálogo Oficial ↗</a>" : _esc(item.fonte)) : (item.statusPesquisa ? _esc(item.statusPesquisa) : "<span style='color:var(--text-secondary)'>Catálogo Padrão</span>")) +
                    "</div>" +
                    "</div>" +
                    "</div>" +
                    // Box Aplicação
                    "<div style='margin-bottom:.85rem'>" +
                    "<div style='font-size:.72rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.35rem;display:flex;align-items:center;gap:.35rem'>" +
                    "<span class='material-icons-round' style='font-size:.95rem;color:#3b82f6'>description</span> Aplicação Cadastrada no ERP (Campo Oficial Maxdata):" +
                    "</div>" +
                    "<div style='font-size:.85rem;color:#e2e8f0;font-family:monospace;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:6px;padding:.55rem .85rem'>" +
                    (item.aplicacao ? _esc(item.aplicacao) : "<span style='color:var(--text-secondary);font-style:italic'>Sem texto de aplicação cadastrado no ERP Maxdata.</span>") +
                    "</div>" +
                    "</div>" +
                    // Seção Produtos Equivalentes
                    "<div>" +
                    "<div style='font-size:.72rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.35rem;display:flex;align-items:center;gap:.35rem'>" +
                    "<span class='material-icons-round' style='font-size:.95rem;color:#10b981'>compare_arrows</span> Produtos Equivalentes & Similares (" + equivs.length + "):" +
                    "</div>" +
                    equivRowsHtml +
                    "</div>" +
                    "</div>" +
                    "</td></tr>";
            }

            return rowHtml;
        }).join("");

        html += "</tbody></table></div>";
        html += _renderErpPaginacao();
        container.innerHTML = html;
    }

    function _renderErpPaginacao() {
        if (_erpTotalPages <= 1 && _produtosErpList.length <= _erpPageSize) return "";
        return "<div class='bt-paginacao-wrapper' style='display:flex;align-items:center;justify-content:space-between;padding:.75rem 1.25rem;background:rgba(255,255,255,.02);border-top:1px solid var(--border-color);flex-wrap:wrap;gap:.75rem;margin-top:.75rem;border-radius:8px'>" +
            "<div style='font-size:.78rem;color:var(--text-secondary)'>" +
            "Página <strong style='color:var(--text-primary)'>" + _erpPageAtual + "</strong> de <strong style='color:var(--text-primary)'>" + _erpTotalPages + "</strong> &bull; Total no ERP: <strong style='color:var(--accent-primary)'>" + _erpTotalGeral.toLocaleString('pt-BR') + " produtos</strong>" +
            "</div>" +
            "<div style='display:flex;align-items:center;gap:.35rem'>" +
            "<button onclick='DemandaApp.irParaPaginaErp(1)' class='btn btn-secondary btn-sm' " + (_erpPageAtual <= 1 ? "disabled style='opacity:.35;pointer-events:none'" : "") + " title='Primeira página'>" +
            "<span class='material-icons-round' style='font-size:.95rem'>first_page</span>" +
            "</button>" +
            "<button onclick='DemandaApp.irParaPaginaErp(" + (_erpPageAtual - 1) + ")' class='btn btn-secondary btn-sm' " + (_erpPageAtual <= 1 ? "disabled style='opacity:.35;pointer-events:none'" : "") + " title='Página anterior'>" +
            "<span class='material-icons-round' style='font-size:.95rem'>chevron_left</span> Anterior" +
            "</button>" +
            "<span style='font-size:.8rem;padding:0 .5rem;color:var(--text-primary);font-weight:700'>" + _erpPageAtual + " / " + _erpTotalPages + "</span>" +
            "<button onclick='DemandaApp.irParaPaginaErp(" + (_erpPageAtual + 1) + ")' class='btn btn-secondary btn-sm' " + (_erpPageAtual >= _erpTotalPages ? "disabled style='opacity:.35;pointer-events:none'" : "") + " title='Próxima página'>" +
            "Próxima <span class='material-icons-round' style='font-size:.95rem'>chevron_right</span>" +
            "</button>" +
            "<button onclick='DemandaApp.irParaPaginaErp(" + _erpTotalPages + ")' class='btn btn-secondary btn-sm' " + (_erpPageAtual >= _erpTotalPages ? "disabled style='opacity:.35;pointer-events:none'" : "") + " title='Última página'>" +
            "<span class='material-icons-round' style='font-size:.95rem'>last_page</span>" +
            "</button>" +
            "</div>" +
            "</div>";
    }

    function cotarProdutoErp(codigo, ref, desc, preco) {
        switchView("captura");
        _itens.push({
            refOriginal: ref || codigo,
            descOriginal: desc || "",
            qtdeSolicitada: 1,
            erpProdutoId: codigo || null,
            preco: preco || 0
        });
        renderItens();
        _toast("Produto " + (ref || codigo) + " adicionado à cotação!", "success");
    }

    // ════════════════════════════════════════════════════════
    // VIEW: BASE TÉCNICA HIERÁRQUICA (Prompt 2 — Seções 5.2, 5.3, 5.4)
    // ════════════════════════════════════════════════════════

    // Base Externa de Catálogos & Peças Técnicas (Limpa e Pronta para Alimentação)
    var _PECA_MESTRE_SEED = [];
    var _baseTecnicaPecas = [];
    var _baseTecnicaInicializada = false;
    var _btBuscaGeralTimeout = null;
    var _btExpandedRows = {};
    var _btViewMode = "grid";

    function onBtBuscaGeral(val) {
        clearTimeout(_btBuscaGeralTimeout);
        _btBuscaGeralTimeout = setTimeout(function () {
            filtrarBaseTecnica();
        }, 250);
    }

    function setBtViewMode(mode) {
        _btViewMode = mode;
        filtrarBaseTecnica();
    }

    function toggleBtDetalhes(codigoMestre) {
        _btExpandedRows[codigoMestre] = !_btExpandedRows[codigoMestre];
        filtrarBaseTecnica();
    }

    function onBtFiltroChange() {
        filtrarBaseTecnica();
    }

    function abrirModalImportarCatalogo() {
        var m = document.getElementById("modalImportarCatalogo");
        if (m) m.style.display = "flex";
        var st = document.getElementById("catImpStatus");
        if (st) st.textContent = "Pronto para importar";
    }

    function fecharModalImportarCatalogo() {
        var m = document.getElementById("modalImportarCatalogo");
        if (m) m.style.display = "none";
        var txt = document.getElementById("catImpTexto");
        if (txt) txt.value = "";
    }

    function processarImportacaoCatalogo() {
        var inpMarca = document.getElementById("catImpMarca");
        var selTipo = document.getElementById("catImpTipoOrigem");
        var selSist = document.getElementById("catImpSistema");
        var inpArquivo = document.getElementById("catImpNomeArquivo");
        var txtDados = document.getElementById("catImpTexto");
        var elStatus = document.getElementById("catImpStatus");

        var marca = (inpMarca ? inpMarca.value : "").trim().toUpperCase();
        var tipo = (selTipo ? selTipo.value : "OEM").trim().toUpperCase();
        var sist = (selSist ? selSist.value : "DISCO_MANCAL").trim().toUpperCase();
        var arq = (inpArquivo ? inpArquivo.value : "").trim() || ("Catálogo " + marca);
        var texto = (txtDados ? txtDados.value : "").trim();

        if (!marca) {
            if (elStatus) elStatus.textContent = "⚠️ Informe a Marca / Fabricante do catálogo.";
            if (typeof DemandaApp._toast === "function") DemandaApp._toast("Informe a marca do catálogo!", "warning");
            return;
        }

        if (!texto) {
            if (elStatus) elStatus.textContent = "⚠️ Cole ao menos uma linha de dados da peça.";
            if (typeof DemandaApp._toast === "function") DemandaApp._toast("Cole os dados das peças no campo de texto!", "warning");
            return;
        }

        var linhas = texto.split(/\r?\n/);
        var novosItens = [];
        var timestamp = new Date().toISOString();

        linhas.forEach(function (linha, idx) {
            var l = linha.trim();
            if (!l) return;
            // Ignora cabeçalhos comuns
            if (/^(c[oó]d|refer[eê]ncia|item|part|pe[çc]a|descri)/i.test(l)) return;

            // Separadores aceitos: TAB, ponto e vírgula, ou barra vertical
            var cols = l.indexOf("\t") !== -1 ? l.split("\t") : (l.indexOf(";") !== -1 ? l.split(";") : l.split("|"));
            cols = cols.map(function (c) { return (c || "").trim(); });

            var codigo = cols[0] || "";
            if (!codigo) return;

            var desc = cols[1] || ("PEÇA " + codigo + " " + marca);
            var app = cols[2] || "Geral / Máquinas e Implementos";
            var rawSim = cols[3] || "";

            // Trata referências similares
            var equivalentes = [];
            if (rawSim) {
                var partesSim = rawSim.split(/[,;/]+/);
                partesSim.forEach(function (sim) {
                    var s = sim.trim();
                    if (s) {
                        equivalentes.push({
                            ref: s,
                            marca: tipo === "OEM" ? "SIMILAR" : "ORIGINAL OEM",
                            grau: tipo === "OEM" ? "1" : "2"
                        });
                    }
                });
            }

            var itemObj = {
                codigoMestre: (tipo === "OEM" ? "OEM-" : "FAB-") + codigo.replace(/[^A-Z0-9\-_]/gi, ""),
                codigo: codigo,
                codigoNorm: codigo.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                funcaoTecnica: desc.toUpperCase(),
                marca: marca,
                tipoOrigem: tipo,
                tipoEquipamento: "IMPLEMENTOS",
                modeloEquipamento: app,
                sistema: sist,
                subsistema: arq,
                refOem: tipo === "OEM" ? codigo : (equivalentes[0] ? equivalentes[0].ref : codigo),
                equivalentes: equivalentes,
                origemCatalogo: arq,
                criadoEm: timestamp
            };

            novosItens.push(itemObj);
        });

        if (novosItens.length === 0) {
            if (elStatus) elStatus.textContent = "❌ Nenhuma peça válida detectada no texto.";
            return;
        }

        if (elStatus) elStatus.textContent = "⏳ Gravando " + novosItens.length + " peças no catálogo...";

        // Atualiza cache em memória
        novosItens.forEach(function (novo) {
            var jaExiste = _baseTecnicaPecas.some(function (p) {
                return (p.codigoNorm && p.codigoNorm === novo.codigoNorm && p.marca === novo.marca);
            });
            if (!jaExiste) {
                _baseTecnicaPecas.unshift(novo);
            }
        });

        // Persiste no localStorage
        try {
            localStorage.setItem("demanda_catalogos_centralpecas", JSON.stringify(_baseTecnicaPecas));
        } catch (_) { }

        // Persiste no Firestore em lotes de 400 (evita truncamento silencioso e limite de 500 ops/batch)
        if (typeof firebase !== "undefined" && firebase.firestore) {
            try {
                var db = firebase.firestore();
                var colRef = db.collection("tenants/" + _currentTenant() + "/demanda/techbase/catalogos");
                var CHUNK = 400;
                for (var bi = 0; bi < novosItens.length; bi += CHUNK) {
                    var batch = db.batch();
                    novosItens.slice(bi, bi + CHUNK).forEach(function (item) {
                        var docId = (item.marca + "_" + item.codigoNorm).replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 60);
                        batch.set(colRef.doc(docId), item, { merge: true });
                    });
                    batch.commit().catch(function (err) {
                        console.warn("[DemandaApp] Erro ao sincronizar lote de catálogo no Firestore:", err);
                    });
                }
            } catch (e) {
                console.warn("[DemandaApp] Falha Firestore batch:", e);
            }
        }

        _popularSelectMarcas();
        filtrarBaseTecnica();
        fecharModalImportarCatalogo();

        if (typeof DemandaApp._toast === "function") {
            DemandaApp._toast("Catálogo gravado! " + novosItens.length + " peças importadas com sucesso.", "success");
        }
    }

    function _popularSelectMarcas() {
        var sel = document.getElementById("btSelMarca");
        if (!sel) return;

        var valAtual = sel.value;
        var marcasMap = {};
        _baseTecnicaPecas.forEach(function (p) {
            if (p.marca) marcasMap[p.marca.toUpperCase()] = true;
        });
        var marcas = Object.keys(marcasMap).sort();

        var optHtml = '<option value="">Todas as Marcas' + (marcas.length > 0 ? ' (' + marcas.length + ')' : '') + '</option>';
        marcas.forEach(function (m) {
            optHtml += '<option value="' + _esc(m) + '">' + _esc(m) + '</option>';
        });
        sel.innerHTML = optHtml;
        if (valAtual && marcasMap[valAtual]) {
            sel.value = valAtual;
        }
    }

    function loadBaseTecnica(forceRefresh) {
        var container = document.getElementById("btContainerPrincipal");
        if (!container) return;

        if (_baseTecnicaInicializada && !forceRefresh && _baseTecnicaPecas.length > 0) {
            _popularSelectMarcas();
            filtrarBaseTecnica();
            return;
        }

        if (forceRefresh) {
            _baseTecnicaPecas = [];
        }

        container.innerHTML = "<div style='padding:3rem;text-align:center;color:var(--text-secondary)'>" +
            "<span class='material-icons-round' style='animation:spin 1s linear infinite;font-size:2.2rem;color:var(--accent-primary)'>sync</span>" +
            "<p style='margin-top:.75rem;font-size:.88rem'>Carregando Catálogo de Peças & Fabricantes...</p></div>";

        // 1. Tenta carregar do cache local
        var localData = null;
        try {
            var raw = localStorage.getItem("demanda_catalogos_centralpecas");
            if (raw) localData = JSON.parse(raw);
        } catch (_) { }

        if (Array.isArray(localData) && localData.length > 0) {
            _baseTecnicaPecas = localData;
        }

        // Evita reler até 300 documentos a cada abertura: sincroniza no máximo a cada 30 min
        var _btSyncKey = "demanda_catalogos_sync_ts_" + _currentTenant();
        var _btUltimoSync = 0;
        try { _btUltimoSync = Number(localStorage.getItem(_btSyncKey) || 0); } catch (_) { }
        if (!forceRefresh && _baseTecnicaPecas.length > 0 && (Date.now() - _btUltimoSync) < 30 * 60 * 1000) {
            _baseTecnicaInicializada = true;
            _popularSelectMarcas();
            filtrarBaseTecnica();
            return;
        }

        // 2. Consulta Firestore para carregar catálogos persistidos
        if (typeof firebase !== "undefined" && firebase.firestore) {
            try {
                var db = firebase.firestore();
                db.collection("tenants/" + _currentTenant() + "/demanda/techbase/catalogos")
                    .limit(300)
                    .get()
                    .then(function (snap) {
                        try { localStorage.setItem(_btSyncKey, String(Date.now())); } catch (_) { }
                        snap.docs.forEach(function (d) {
                            var dt = d.data();
                            var codNorm = dt.codigoNorm || (dt.codigo || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
                            var jaTem = _baseTecnicaPecas.some(function (p) {
                                return (p.codigoNorm && p.codigoNorm === codNorm && p.marca === dt.marca);
                            });
                            if (!jaTem && (dt.codigo || dt.codigoMestre)) {
                                _baseTecnicaPecas.push(dt);
                            }
                        });
                        _baseTecnicaInicializada = true;
                        _popularSelectMarcas();
                        filtrarBaseTecnica();
                    })
                    .catch(function () {
                        _baseTecnicaInicializada = true;
                        _popularSelectMarcas();
                        filtrarBaseTecnica();
                    });
                return;
            } catch (_) { }
        }

        _baseTecnicaInicializada = true;
        _popularSelectMarcas();
        filtrarBaseTecnica();
    }

    function filtrarBaseTecnica() {
        var container = document.getElementById("btContainerPrincipal");
        var elContador = document.getElementById("btTotalContador");
        if (!container) return;

        var inpGeral = document.getElementById("btInpBuscaGeral");
        var inpDesc = document.getElementById("btInpBuscaDesc");
        var inpRef = document.getElementById("btInpBuscaRef");
        var inpApp = document.getElementById("btInpBuscaAplicacao");
        var selMarca = document.getElementById("btSelMarca");
        var selTipo = document.getElementById("btSelTipoOrigem");
        var selSist = document.getElementById("btSelSistema");

        var qGeral = (inpGeral ? inpGeral.value : "").trim().toLowerCase();
        var qDesc = (inpDesc ? inpDesc.value : "").trim().toLowerCase();
        var qRef = (inpRef ? inpRef.value : "").trim().toLowerCase();
        var qApp = (inpApp ? inpApp.value : "").trim().toLowerCase();
        var fMarca = (selMarca ? selMarca.value : "").trim().toUpperCase();
        var fTipo = (selTipo ? selTipo.value : "").trim().toUpperCase();
        var fSist = (selSist ? selSist.value : "").trim().toUpperCase();

        var filtradas = _baseTecnicaPecas.filter(function (p) {
            // Filtro Marca
            if (fMarca && (p.marca || "").toUpperCase() !== fMarca) {
                var bateEquiv = p.equivalentes && p.equivalentes.some(function (eq) {
                    return (eq.marca || "").toUpperCase() === fMarca;
                });
                if (!bateEquiv) return false;
            }

            // Filtro Tipo Origem (OEM vs FABRICANTE)
            if (fTipo && (p.tipoOrigem || "OEM").toUpperCase() !== fTipo) {
                return false;
            }

            // Filtro Sistema
            if (fSist && (p.sistema || "").toUpperCase() !== fSist) {
                return false;
            }

            // Filtro Cód / Descrição
            if (qDesc) {
                var hayDesc = ((p.codigo || "") + " " + (p.codigoMestre || "") + " " + (p.funcaoTecnica || "")).toLowerCase();
                if (hayDesc.indexOf(qDesc) === -1) return false;
            }

            // Filtro Ref / Similar
            if (qRef) {
                var hayRef = ((p.refOem || "") + " " + (p.codigo || "")).toLowerCase();
                var eqText = (p.equivalentes || []).map(function (e) { return (e.ref || "") + " " + (e.marca || ""); }).join(" ").toLowerCase();
                if (hayRef.indexOf(qRef) === -1 && eqText.indexOf(qRef) === -1) return false;
            }

            // Filtro Aplicação
            if (qApp) {
                var hayApp = ((p.modeloEquipamento || "") + " " + (p.aplicacao || "") + " " + (p.subsistema || "")).toLowerCase();
                if (hayApp.indexOf(qApp) === -1) return false;
            }

            // Filtro Busca Geral (Top bar)
            if (qGeral) {
                var searchStr = ((p.codigo || "") + " " + (p.codigoMestre || "") + " " + (p.funcaoTecnica || "") + " " + (p.marca || "") + " " + (p.refOem || "") + " " + (p.modeloEquipamento || "") + " " + (p.erpDesc || "")).toLowerCase();
                var eqStr = (p.equivalentes || []).map(function (e) { return (e.ref || "") + " " + (e.marca || ""); }).join(" ").toLowerCase();
                if (searchStr.indexOf(qGeral) === -1 && eqStr.indexOf(qGeral) === -1) return false;
            }

            return true;
        });

        // Atualiza contador de cadastros
        if (elContador) {
            if (_baseTecnicaPecas.length === 0) {
                elContador.textContent = "0 peças catalogadas na base";
            } else {
                var marcasUnicas = {};
                _baseTecnicaPecas.forEach(function (p) { if (p.marca) marcasUnicas[p.marca] = true; });
                var qtdMarcas = Object.keys(marcasUnicas).length;
                elContador.textContent = filtradas.length.toLocaleString("pt-BR") + " de " + _baseTecnicaPecas.length.toLocaleString("pt-BR") + " peças catalogadas (" + qtdMarcas + " marcas)";
            }
        }

        _renderBaseTecnica(filtradas);
    }

    function _renderBaseTecnica(lista) {
        var container = document.getElementById("btContainerPrincipal");
        if (!container) return;

        // Caso 1: Base totalmente vazia / limpa (conforme instrução do usuário)
        if (_baseTecnicaPecas.length === 0) {
            container.innerHTML = "<div style='text-align:center;padding:4rem 2rem;max-width:620px;margin:2rem auto;background:rgba(255,255,255,.015);border:1px dashed var(--border-color);border-radius:14px'>" +
                "<div style='width:64px;height:64px;border-radius:50%;background:rgba(59,130,246,.1);display:flex;align-items:center;justify-content:center;margin:0 auto 1.25rem'>" +
                "<span class='material-icons-round' style='font-size:2.2rem;color:var(--primary-color)'>menu_book</span>" +
                "</div>" +
                "<h3 style='font-size:1.2rem;color:var(--text-primary);margin-bottom:.5rem'>Base Externa Limpa & Pronta para Catálogos</h3>" +
                "<p style='font-size:.86rem;color:var(--text-secondary);line-height:1.6;margin-bottom:1.5rem'>" +
                "A base externa foi reestruturada para receber os <strong>catálogos de peças originais (OEM)</strong> e de <strong>fabricantes parceiros</strong>. " +
                "Assim que os dados forem alimentados, o sistema ativará o cruzamento bidirecional por aplicação, referências de similaridade e consulta ao estoque do ERP Maxdata." +
                "</p>" +
                "<button class='btn btn-primary' onclick='DemandaApp.abrirModalImportarCatalogo()' style='display:inline-flex;align-items:center;gap:.5rem;padding:.6rem 1.4rem;font-weight:600'>" +
                "<span class='material-icons-round' style='font-size:1.1rem'>upload_file</span> Importar Primeiro Catálogo" +
                "</button>" +
                "</div>";
            return;
        }

        // Caso 2: Filtros não encontraram registros
        if (!lista || lista.length === 0) {
            container.innerHTML = "<div style='text-align:center;padding:3.5rem;color:var(--text-secondary)'>" +
                "<span class='material-icons-round' style='font-size:3rem;opacity:.3'>search_off</span>" +
                "<h4 style='margin:.75rem 0 .25rem;color:var(--text-primary)'>Nenhuma peça encontrada</h4>" +
                "<p style='font-size:.85rem'>Tente ajustar ou limpar os filtros de pesquisa de catálogos.</p>" +
                "</div>";
            return;
        }

        var sistLabels = {
            TRANSMISSAO: "⚙️ Transmissão & Eixo",
            PLANTIO: "🌱 Linha de Plantio",
            CORTE: "🌾 Corte & Rotor",
            DISCO_MANCAL: "🛞 Mancais & Discos",
            PULVERIZACAO: "💧 Pulverização",
            HIDRAULICO: "🦾 Hidráulico",
            MOTOR: "🔋 Motor & Filtros"
        };

        var html = "<div class='bt-table-wrapper'>" +
            "<table class='bt-data-table'>" +
            "<thead>" +
            "<tr>" +
            "<th style='width:36px;text-align:center'></th>" +
            "<th style='width:140px'>Código / Part Number</th>" +
            "<th>Peça / Descrição Técnica & Aplicação</th>" +
            "<th style='width:130px'>Marca / Catálogo</th>" +
            "<th style='min-width:240px'>Referências Cruzadas & Similaridades</th>" +
            "<th style='width:170px'>Cruzamento ERP Maxdata</th>" +
            "<th style='width:110px;text-align:center'>Ações</th>" +
            "</tr>" +
            "</thead>" +
            "<tbody>";

        html += lista.map(function (p) {
            var isOem = (p.tipoOrigem || "OEM") === "OEM";
            var origBadge = isOem
                ? "<span class='badge-confianca badge-grau1' title='Peça de Catálogo Oficial de Montadora'>🛡️ Original OEM</span>"
                : "<span class='badge-confianca badge-grau2' title='Peça de Fabricante / Aftermarket'>📘 Fabricante</span>";

            var codExibido = _esc(p.codigo || p.codigoMestre || p.refOem);
            var safeDesc = _esc(p.funcaoTecnica || p.descricao || "PEÇA TÉCNICA");
            var safeMarca = _esc(p.marca || "CATÁLOGO");
            var safeApp = _esc(p.modeloEquipamento || p.aplicacao || "Geral");
            var sistNome = sistLabels[p.sistema] || p.sistema || "Peças Agrícolas";
            var isExp = !!_btExpandedRows[p.codigoMestre || codExibido];

            // Renderiza referências equivalentes / similares
            var equivHtml = (p.equivalentes || []).map(function (eq) {
                var eqBadge = getGrauConfiancaBadge(eq.grau || "2");
                return "<span class='bt-sim-pill' title='" + _esc(eq.marca || "Similar") + "'>" +
                    "<strong>" + _esc(eq.ref) + "</strong> " +
                    "<span style='color:#94a3b8;font-size:.62rem'>(" + _esc(eq.marca || "SIMILAR") + ")</span> " +
                    eqBadge +
                    "</span>";
            }).join("");

            // Cruzamento em tempo real com o ERP Maxdata
            var erpHtml = "";
            var itemErpBate = null;
            if (typeof _produtosErpList !== "undefined" && _produtosErpList.length > 0) {
                var codNorm = (p.codigoNorm || p.codigo || "").toUpperCase();
                itemErpBate = _produtosErpList.find(function (erp) {
                    var cFab = (erp.codigoFab || "").toUpperCase();
                    var cOrig = (erp.codigoOriginal || "").toUpperCase();
                    return (cFab && cFab === codNorm) || (cOrig && cOrig === codNorm);
                });
            }

            if (itemErpBate || p.erpCodigo) {
                var erpCod = itemErpBate ? itemErpBate.codigoErp : p.erpCodigo;
                var erpEst = itemErpBate ? Number(itemErpBate.estoque || 0) : Number(p.estoque || 0);
                var erpPrc = itemErpBate ? Number(itemErpBate.preco || 0) : Number(p.preco || 0);
                var temEstoque = erpEst > 0;
                var estCor = temEstoque ? "#10b981" : "#f59e0b";

                erpHtml = "<div>" +
                    "<span style='color:#10b981;font-weight:700;font-size:.74rem'>#" + _esc(erpCod) + "</span> " +
                    "<span style='font-size:.65rem;padding:.1rem .35rem;border-radius:3px;background:" + estCor + "22;color:" + estCor + ";font-weight:700'>" +
                    (temEstoque ? erpEst + " UN" : "Sem Estoque") + "</span>" +
                    (erpPrc > 0 ? "<div style='font-size:.75rem;font-weight:700;color:var(--text-primary);margin-top:.15rem'>R$ " + erpPrc.toFixed(2).replace(".", ",") + "</div>" : "") +
                    "</div>";
            } else {
                erpHtml = "<span style='font-size:.68rem;color:var(--text-muted);display:inline-flex;align-items:center;gap:.25rem' title='Não cadastrado no ERP Maxdata'>" +
                    "<span class='material-icons-round' style='font-size:.85rem;color:#f59e0b'>info</span> Sem Cadastro ERP</span>";
            }

            var rowKey = _esc(p.codigoMestre || codExibido);
            var safeDescEsc = safeDesc.replace(/'/g, "\\\'");
            var rowHtml = "<tr class='bt-tr-main " + (isExp ? "bt-row-expanded" : "") + "'>" +
                "<td style='text-align:center'>" +
                "<button onclick=\"DemandaApp.toggleBtDetalhes('" + rowKey + "')\" title='Detalhes técnicos e aplicações' style='background:none;border:none;color:var(--text-secondary);cursor:pointer;padding:2px;display:inline-flex;align-items:center;transition:transform .2s;transform:" + (isExp ? "rotate(90deg)" : "none") + "'>" +
                "<span class='material-icons-round' style='font-size:1.1rem'>chevron_right</span>" +
                "</button>" +
                "</td>" +
                "<td>" +
                "<div style='display:flex;align-items:center;gap:.35rem'>" +
                "<strong style='font-size:.86rem;color:#f8fafc;letter-spacing:.02em'>" + codExibido + "</strong>" +
                "<button onclick=\"navigator.clipboard.writeText('" + codExibido + "');DemandaApp._toast('Código " + codExibido + " copiado!','success')\" title='Copiar Código' style='background:none;border:none;color:var(--text-secondary);cursor:pointer;padding:2px;display:flex;align-items:center'><span class='material-icons-round' style='font-size:.85rem'>content_copy</span></button>" +
                "</div>" +
                "<div style='margin-top:.3rem'>" + origBadge + "</div>" +
                "</td>" +
                "<td>" +
                "<div style='font-weight:700;color:var(--text-primary);font-size:.82rem;line-height:1.3'>" + safeDesc + "</div>" +
                "<div style='font-size:.7rem;color:var(--text-secondary);margin-top:.2rem'><span style='color:#64748b'>Aplicação:</span> " + safeApp + "</div>" +
                "<div class='bt-system-tag' style='margin-top:.25rem;display:inline-block;font-size:.62rem'>" + sistNome + "</div>" +
                "</td>" +
                "<td><span class='bt-brand-badge'>" + safeMarca + "</span></td>" +
                "<td><div class='bt-similares-pills'>" + (equivHtml || "<span style='color:var(--text-muted);font-size:.7rem'>Sem similaridades cadastradas</span>") + "</div></td>" +
                "<td>" + erpHtml + "</td>" +
                "<td style='text-align:center'>" +
                "<button onclick=\"DemandaApp.criarDemandaComPeca('" + codExibido + "','" + safeDescEsc + "')\" class='btn btn-primary btn-sm' style='font-size:.72rem;padding:.3rem .6rem;display:inline-flex;align-items:center;gap:.25rem;white-space:nowrap' title='Adicionar à nova cotação'>" +
                "<span class='material-icons-round' style='font-size:.85rem'>add</span> Cotar" +
                "</button>" +
                "</td>" +
                "</tr>";
            if (isExp) {
                rowHtml += "<tr class='bt-tr-detail'>" +
                    "<td colspan='7' style='padding:.85rem 1.25rem;background:rgba(15,23,42,.6);border-left:3px solid var(--accent-primary)'>" +
                    "<div style='display:grid;grid-template-columns:1.5fr 1fr;gap:1.5rem'>" +
                    "<div>" +
                    "<h5 style='margin:0 0 .5rem;color:var(--text-primary);font-size:.82rem'>📘 Detalhamento de Aplicação & Catálogo</h5>" +
                    "<p style='font-size:.78rem;color:var(--text-secondary);margin:.2rem 0'><strong>Catálogo / Origem:</strong> " + _esc(p.origemCatalogo || "Manual / Planilha") + "</p>" +
                    "<p style='font-size:.78rem;color:var(--text-secondary);margin:.2rem 0'><strong>Modelos e Equipamentos:</strong> " + safeApp + "</p>" +
                    "<p style='font-size:.78rem;color:var(--text-secondary);margin:.2rem 0'><strong>Sistema Mecânico:</strong> " + sistNome + "</p>" +
                    "</div>" +
                    "<div>" +
                    "<h5 style='margin:0 0 .5rem;color:var(--text-primary);font-size:.82rem'>🔗 Cruzamento de Similaridades (" + (p.equivalentes ? p.equivalentes.length : 0) + ")</h5>" +
                    "<div style='font-size:.76rem;color:var(--text-secondary)'>" +
                    (equivHtml || "Nenhuma referência equivalente registrada para este código.") +
                    "</div>" +
                    "</div>" +
                    "</div>" +
                    "</td>" +
                    "</tr>";
            }

            return rowHtml;
        }).join("");

        html += "</tbody></table></div>";
        container.innerHTML = html;
    }

    // ── Base Técnica ───────────────────────────────────────────
    function abrirBaseTecnica() {
        var modal = document.getElementById('modalBaseTecnica');
        if (!modal) return;
        modal.style.display = 'flex';
        _loadBaseTecnicaStats();
    }

    function _loadBaseTecnicaStats(force) {
        if (typeof firebase === 'undefined') return;
        var colPath = 'tenants/' + _currentTenant() + '/demanda/techbase/products';
        function _set(id, n) {
            var el = document.getElementById(id);
            if (el && n != null) el.textContent = Number(n).toLocaleString('pt-BR');
        }

        // Agregação count(): 1 leitura por 1.000 entradas de índice (antes: leitura de TODOS os produtos)
        if (typeof DemandaDB !== 'undefined' && typeof DemandaDB.countDocs === 'function') {
            Promise.all([
                DemandaDB.countDocs(colPath, null, null, { force: !!force }),
                DemandaDB.countDocs(colPath, 'hasErpRecord', true, { force: !!force }),
                DemandaDB.countDocs(colPath, 'origem', 'pdf_catalog', { force: !!force })
            ]).then(function (r) {
                if (r[0] == null) return _loadBaseTecnicaStatsLegado(colPath, _set);
                _set('btCountTotal', r[0]);
                _set('btCountErp', r[1]);
                _set('btCountPdf', r[2]);
            }).catch(function () { _loadBaseTecnicaStatsLegado(colPath, _set); });
            return;
        }
        _loadBaseTecnicaStatsLegado(colPath, _set);
    }

    // Fallback (SDK sem count()): leitura completa com cache local de 6 horas
    function _loadBaseTecnicaStatsLegado(colPath, _set) {
        var key = 'demanda_bt_stats_' + colPath;
        try {
            var c = JSON.parse(localStorage.getItem(key) || 'null');
            if (c && (Date.now() - c.ts) < 6 * 60 * 60 * 1000) {
                _set('btCountTotal', c.total); _set('btCountErp', c.erp); _set('btCountPdf', c.pdf);
                return;
            }
        } catch (_) { }
        firebase.firestore().collection(colPath).get().then(function (snap) {
            var total = snap.size;
            var erp = snap.docs.filter(function (d) { return d.data().hasErpRecord; }).length;
            var pdf = snap.docs.filter(function (d) { return d.data().origem === 'pdf_catalog'; }).length;
            _set('btCountTotal', total); _set('btCountErp', erp); _set('btCountPdf', pdf);
            try { localStorage.setItem(key, JSON.stringify({ ts: Date.now(), total: total, erp: erp, pdf: pdf })); } catch (_) { }
        }).catch(function () { });
    }

    function syncMaxdataTechbase() {
        if (typeof DemandaLookup === 'undefined') { _toast('DemandaLookup não carregado.', 'error'); return; }
        var btn = document.getElementById('btBtnSync');
        var stat = document.getElementById('btSyncStatus');
        var bar = document.getElementById('btSyncBar');
        var fill = document.getElementById('btSyncBarFill');
        if (btn) btn.disabled = true;
        if (bar) bar.style.display = 'block';
        if (fill) fill.style.width = '5%';
        if (stat) stat.textContent = 'Conectando ao Maxdata...';
        DemandaLookup.syncMaxdataToTechbase(1, function (salvo, pagina) {
            if (stat) stat.textContent = 'Sincronizando... ' + salvo + ' peças (pág. ' + (pagina || '?') + ')';
            if (fill) fill.style.width = Math.min(95, 5 + salvo / 10) + '%';
        }).then(function (total) {
            if (fill) fill.style.width = '100%';
            if (stat) stat.textContent = '✓ ' + total + ' peças agrícolas sincronizadas!';
            _toast(total + ' peças salvas na base técnica.', 'success');
            _loadBaseTecnicaStats();
        }).catch(function (e) {
            if (stat) stat.textContent = '✗ Erro: ' + (e.message || e);
            _toast('Erro na sincronização: ' + (e.message || e), 'error');
        }).finally(function () {
            if (btn) btn.disabled = false;
        });
    }

    function importarCatalogoPDF(file) {
        if (!file) return;
        if (typeof DemandaPDF === 'undefined') { _toast('DemandaPDF não carregado.', 'error'); return; }
        var stat = document.getElementById('btPdfStatus');
        var bar = document.getElementById('btPdfBar');
        var fill = document.getElementById('btPdfBarFill');
        if (stat) stat.textContent = 'Processando: ' + file.name;
        if (bar) bar.style.display = 'block';
        if (fill) fill.style.width = '5%';
        var meta = {
            fabricante: (document.getElementById('btPdfFabricante') || {}).value || '',
            equipamento: (document.getElementById('btPdfEquipamento') || {}).value || '',
            modelo: (document.getElementById('btPdfModelo') || {}).value || '',
        };
        DemandaPDF.importCatalogPDF(file, meta, function (fase, atual, total, msg) {
            if (stat) stat.textContent = msg || (fase + ' ' + atual + '/' + total);
            var pct = total > 0 ? Math.round((atual / total) * 90) + 5 : 50;
            if (fill) fill.style.width = pct + '%';
        }).then(function (result) {
            if (fill) fill.style.width = '100%';
            if (stat) stat.textContent = '✓ ' + result.totalRefs + ' referências de ' + result.totalPaginas +
                ' páginas | ' + result.fabricante + ' ' + result.equipamento;
            _toast(result.totalRefs + ' peças importadas do PDF!', 'success');
            _loadBaseTecnicaStats();
        }).catch(function (e) {
            if (stat) stat.textContent = '✗ Erro: ' + (e.message || e);
            _toast('Erro ao importar PDF: ' + (e.message || e), 'error');
        }).finally(function () {
            var inp = document.getElementById('btPdfInput');
            if (inp) inp.value = '';
        });
    }


    // ════════════════════════════════════════════════════════
    // EVOLUÇÕES: PROPOSTA COMERCIAL PDF, WHATSAPP & INTEGRAÇÃO ERP (PROMPTS 1 & 2)
    // ════════════════════════════════════════════════════════

    var _propostaAtualCache = null;
    var _splitAtualContext = null;

    function _currentTenant() {
        var raw = "";
        try {
            if (typeof DemandaDB !== "undefined" && DemandaDB.TENANT_ID) {
                raw = DemandaDB.TENANT_ID;
            } else if (typeof DemandaDB !== "undefined" && typeof DemandaDB.getTenantId === "function") {
                raw = DemandaDB.getTenantId();
            }
        } catch (_) { }

        if (!raw) {
            try {
                if (window.ParreiraAuth) {
                    if (typeof ParreiraAuth.getTenantId === "function") raw = ParreiraAuth.getTenantId();
                    if (!raw && typeof ParreiraAuth.getTenant === "function") {
                        var tAuth = ParreiraAuth.getTenant();
                        if (tAuth && typeof tAuth === "object" && tAuth.id) raw = tAuth.id;
                        else if (typeof tAuth === "string") raw = tAuth;
                    }
                }
                if (!raw && window.sessionManager && typeof sessionManager.getTenantId === "function") {
                    raw = sessionManager.getTenantId();
                }
                if (!raw) {
                    var s = JSON.parse(sessionStorage.getItem("parreira_session") || localStorage.getItem("parreira_session_ls") || "null");
                    if (s && s.tenantId) raw = s.tenantId;
                }
            } catch (_) { }
        }
        if (!raw) raw = localStorage.getItem("app_tenant_id") || "centralpecas";
        if (raw && typeof raw === "object") return String(raw.id || raw.tenantId || "centralpecas");
        return String(raw || "centralpecas");
    }

    /**
     * Gera e abre a Proposta Comercial em PDF Timbrado (Prompt 1 & 2)
     */
    async function gerarPropostaPdf(demandaId) {
        if (!demandaId) return;
        _toast("Montando Proposta Comercial...", "info");

        try {
            var demanda = await DemandaDB.getDemanda(demandaId);
            if (!demanda) throw new Error("Cotação não encontrada.");

            var itens = demanda.itens;
            if (!itens || itens.length === 0) {
                itens = await DemandaDB.getItens(demandaId);
            }

            var itensValidos = (itens || []).filter(function (i) {
                return i.status !== 'venda_perdida';
            });

            _propostaAtualCache = { demanda: demanda, itens: itensValidos };

            var s = _sessao || {};
            var filialNome = demanda.filialNome || s.filial || s.tenantNome || "Central Peças Agrícolas";
            var vendedorNome = demanda.vendedorNome || s.nome || s.login || "Consultor de Peças";
            var clienteNome = demanda.clienteNome || "Cliente Não Informado";
            var clienteDoc = demanda.clienteCnpj || demanda.clienteCpf || "—";
            var codigoCotacao = demanda.codigo || ("CTR-" + demandaId.slice(0, 8).toUpperCase());

            var emissaoDt = new Date();
            var validadeDt = new Date();
            validadeDt.setDate(emissaoDt.getDate() + 5);

            var totalGeral = 0;
            var rowsHtml = itensValidos.map(function (item, idx) {
                var qtd = Number(item.qtdeSolicitada || 1);
                var unit = Number(item.preco || item.precoUnitario || 0);
                var subtotal = qtd * unit;
                totalGeral += subtotal;

                var ref = item.refOriginal || item.erpProdutoId || item.codigoFab || "—";
                var desc = item.descOriginal || item.erpProdutoDesc || item.descricao || "Item cotado";
                var marca = item.marca || item.fabricante || "Genuína / OEM";

                return "<tr style='border-bottom:1px solid #e2e8f0;'>" +
                    "<td style='padding:8px;font-size:12px;color:#64748b;text-align:center;'>" + (idx + 1) + "</td>" +
                    "<td style='padding:8px;font-size:12px;font-weight:700;color:#0f172a;font-family:monospace;'>" + _esc(ref) + "</td>" +
                    "<td style='padding:8px;font-size:12px;color:#334155;'>" + _esc(desc) + "</td>" +
                    "<td style='padding:8px;font-size:12px;color:#64748b;'>" + _esc(marca) + "</td>" +
                    "<td style='padding:8px;font-size:12px;text-align:center;font-weight:700;'>" + qtd + "</td>" +
                    "<td style='padding:8px;font-size:12px;text-align:right;'>" + (unit > 0 ? "R$ " + unit.toFixed(2).replace(".", ",") : "Consulte") + "</td>" +
                    "<td style='padding:8px;font-size:12px;text-align:right;font-weight:700;color:#0f172a;'>" + (subtotal > 0 ? "R$ " + subtotal.toFixed(2).replace(".", ",") : "—") + "</td>" +
                    "</tr>";
            }).join("");

            if (itensValidos.length === 0) {
                rowsHtml = "<tr><td colspan='7' style='padding:20px;text-align:center;color:#94a3b8;'>Nenhum item válido para proposta nesta cotação.</td></tr>";
            }

            var html =
                "<div style='border-bottom:2px solid #0284c7;padding-bottom:14px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:flex-start;'>" +
                "  <div>" +
                "    <div style='display:flex;align-items:center;gap:8px;margin-bottom:4px;'>" +
                "      <div style='background:#0284c7;color:#fff;width:34px;height:34px;border-radius:6px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;'>CTR</div>" +
                "      <div><h2 style='margin:0;font-size:18px;color:#0f172a;font-weight:800;letter-spacing:-0.02em;'>CENTRAL PEÇAS AGRÍCOLAS</h2>" +
                "      <small style='color:#64748b;font-size:11px;'>Distribuição Especializada de Peças e Componentes para Tratores e Colheitadeiras</small></div>" +
                "    </div>" +
                "    <div style='font-size:11px;color:#475569;margin-top:6px;line-height:1.4;'>" +
                "      <span><strong>Unidade:</strong> " + _esc(filialNome) + "</span> | " +
                "      <span><strong>Atendimento:</strong> " + _esc(vendedorNome) + "</span><br>" +
                "      <span><strong>CNPJ:</strong> 03.957.561/0001-92</span> | <span><strong>Inscrição Estadual:</strong> 29.384.910-1</span>" +
                "    </div>" +
                "  </div>" +
                "  <div style='text-align:right;background:#f8fafc;padding:8px 14px;border-radius:6px;border:1px solid #e2e8f0;'>" +
                "    <div style='font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;'>Proposta Comercial</div>" +
                "    <div style='font-size:16px;font-weight:800;color:#0284c7;'>" + _esc(codigoCotacao) + "</div>" +
                "    <div style='font-size:11px;color:#334155;margin-top:2px;'>Emissão: " + emissaoDt.toLocaleDateString("pt-BR") + "</div>" +
                "    <div style='font-size:11px;color:#ef4444;font-weight:700;'>Validade: " + validadeDt.toLocaleDateString("pt-BR") + "</div>" +
                "  </div>" +
                "</div>" +

                "<!-- Dados do Cliente -->" +
                "<div style='background:#f1f5f9;border-radius:6px;padding:10px 14px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;font-size:12px;border:1px solid #e2e8f0;'>" +
                "  <div><strong>Cliente / Razão Social:</strong> " + _esc(clienteNome) + "</div>" +
                "  <div><strong>CPF / CNPJ:</strong> " + _esc(clienteDoc) + "</div>" +
                "  <div><strong>Condição:</strong> À vista / Faturado 30d</div>" +
                "</div>" +

                "<!-- Tabela de Itens -->" +
                "<table style='width:100%;border-collapse:collapse;margin-bottom:16px;'>" +
                "  <thead>" +
                "    <tr style='background:#f8fafc;border-bottom:2px solid #cbd5e1;'>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:center;width:35px;'>#</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:left;width:130px;'>CÓDIGO / REF</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:left;'>DESCRIÇÃO TÉCNICA</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:left;width:110px;'>MARCA</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:center;width:45px;'>QTD</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:right;width:105px;'>UNITÁRIO</th>" +
                "      <th style='padding:8px;font-size:11px;font-weight:700;color:#475569;text-align:right;width:115px;'>SUBTOTAL</th>" +
                "    </tr>" +
                "  </thead>" +
                "  <tbody>" + rowsHtml + "</tbody>" +
                "</table>" +

                "<!-- Resumo Financeiro & Condições Gerais -->" +
                "<div style='display:grid;grid-template-columns:1.4fr 1fr;gap:16px;margin-top:14px;border-top:1px solid #e2e8f0;padding-top:14px;'>" +
                "  <div style='font-size:11px;color:#475569;line-height:1.5;background:#f8fafc;padding:12px;border-radius:6px;border:1px solid #e2e8f0;'>" +
                "    <strong style='color:#0f172a;display:block;margin-bottom:4px;font-size:12px;'>Condições Comerciais & Entrega:</strong>" +
                "    • <strong>Prazo de Entrega:</strong> Pronta Entrega na Filial " + _esc(filialNome) + " ou despacho em até 24h.<br>" +
                "    • <strong>Modalidade do Frete:</strong> CIF (Entrega no cliente) ou FOB (Retirada no Balcão).<br>" +
                "    • <strong>Pagamento via PIX:</strong> Chave CNPJ: <code>03.957.561/0001-92</code> (Central Peças Agrícolas).<br>" +
                "    • <strong>Garantia:</strong> 90 dias contra defeitos de fabricação conforme legislação vigente." +
                "  </div>" +
                "  <div style='background:#f8fafc;padding:14px;border-radius:6px;border:2px solid #0284c7;display:flex;flex-direction:column;justify-content:center;text-align:right;'>" +
                "    <span style='font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;'>Valor Total da Proposta</span>" +
                "    <span style='font-size:22px;font-weight:800;color:#0284c7;'>R$ " + totalGeral.toFixed(2).replace(".", ",") + "</span>" +
                "    <span style='font-size:11px;color:#10b981;font-weight:600;margin-top:4px;'>Tributos e ICMS Inclusos</span>" +
                "  </div>" +
                "</div>" +

                "<!-- Assinatura / Aceite do Cliente -->" +
                "<div style='margin-top:35px;display:flex;justify-content:space-between;align-items:flex-end;font-size:11px;color:#475569;'>" +
                "  <div style='border-top:1px solid #94a3b8;width:240px;text-align:center;padding-top:4px;'>" +
                "    " + _esc(vendedorNome) + "<br><small>Consultor Comercial Central Peças</small>" +
                "  </div>" +
                "  <div style='border-top:1px solid #94a3b8;width:240px;text-align:center;padding-top:4px;'>" +
                "    De Acordo / Assinatura do Cliente<br><small>" + _esc(clienteNome) + "</small>" +
                "  </div>" +
                "</div>";

            var badge = document.getElementById("propostaCodigoBadge");
            if (badge) badge.textContent = codigoCotacao;

            var cont = document.getElementById("folhaPropostaConteudo");
            if (cont) cont.innerHTML = html;

            var modal = document.getElementById("modalPropostaComercial");
            if (modal) modal.style.display = "block";

        } catch (err) {
            console.error("[DemandaApp] Erro ao gerar proposta PDF:", err);
            _toast("Erro ao gerar proposta: " + err.message, "error");
        }
    }

    function fecharModalProposta() {
        var modal = document.getElementById("modalPropostaComercial");
        if (modal) modal.style.display = "none";
    }

    /**
     * Envia Proposta Comercial Formatada diretamente ao WhatsApp do Cliente
     */
    async function enviarPropostaWhatsapp(demandaId) {
        if (!demandaId) return;
        try {
            var demanda = await DemandaDB.getDemanda(demandaId);
            if (!demanda) throw new Error("Cotação não encontrada.");

            var itens = demanda.itens;
            if (!itens || itens.length === 0) itens = await DemandaDB.getItens(demandaId);

            var clienteNome = demanda.clienteNome || "Cliente";
            var codigoCotacao = demanda.codigo || ("CTR-" + demandaId.slice(0, 8).toUpperCase());
            var vendedorNome = demanda.vendedorNome || (_sessao ? (_sessao.nome || _sessao.login) : "Consultor");
            var filialNome = demanda.filialNome || (_sessao ? _sessao.filial : "Central Peças");

            var totalGeral = 0;
            var linhasTexto = [];
            (itens || []).forEach(function (i) {
                if (i.status === 'venda_perdida') return;
                var q = Number(i.qtdeSolicitada || 1);
                var p = Number(i.preco || i.precoUnitario || 0);
                var tot = q * p;
                totalGeral += tot;

                var ref = i.refOriginal || i.erpProdutoId || "—";
                var desc = i.descOriginal || i.erpProdutoDesc || "Peça";
                var marca = i.marca ? " (" + i.marca + ")" : "";
                linhasTexto.push("• " + q + "x *" + ref + "* - " + desc + marca + (p > 0 ? " — R$ " + tot.toFixed(2).replace(".", ",") : ""));
            });

            var msg =
                "🚜 *CENTRAL PEÇAS AGRÍCOLAS*\n" +
                "📋 *Proposta Comercial:* " + codigoCotacao + "\n" +
                "👤 *Cliente:* " + clienteNome + "\n" +
                "👨‍💼 *Atendente:* " + vendedorNome + " | Filial: " + filialNome + "\n" +
                "📅 *Validade:* 5 dias corridos\n\n" +
                "📦 *ITENS DA COTAÇÃO:*\n" +
                linhasTexto.slice(0, 15).join("\n") + "\n\n" +
                (linhasTexto.length > 15 ? "_(...e mais " + (linhasTexto.length - 15) + " itens)_\n\n" : "") +
                "💰 *VALOR TOTAL: R$ " + totalGeral.toFixed(2).replace(".", ",") + "*\n" +
                "💳 *Condição:* À vista / Faturado 30 dias\n" +
                "🚚 *Entrega:* Pronta entrega / Despacho imediato\n\n" +
                "Deseja confirmar o pedido ou precisa de mais algum item? Estamos à disposição!";

            var telCliente = (demanda.clienteTelefone || demanda.clienteCelular || "").replace(/\D/g, "");
            var url = "https://wa.me/" + (telCliente.length >= 10 ? "55" + telCliente : "") + "?text=" + encodeURIComponent(msg);

            window.open(url, "_blank");
            _toast("Proposta formatada e aberta no WhatsApp!", "success");

        } catch (err) {
            console.error("[DemandaApp] Erro WhatsApp:", err);
            _toast("Erro: " + err.message, "error");
        }
    }

    function enviarWhatsappDaPropostaAtual() {
        if (_propostaAtualCache && _propostaAtualCache.demanda) {
            enviarPropostaWhatsapp(_propostaAtualCache.demanda.id);
        } else {
            _toast("Nenhuma proposta carregada.", "warning");
        }
    }

    /**
     * Estrutura de Integração ERP: Conversão em Pedido MaxData (Prompt 1)
     * Conforme instrução do usuário: Mapeia e valida toda a estrutura mas PAUSA a gravação em produção.
     */
    async function converterEmPedidoErp(demandaId) {
        if (!demandaId) return;
        _toast("Montando estrutura para envio ao ERP...", "info");

        try {
            var demanda = await DemandaDB.getDemanda(demandaId);
            if (!demanda) throw new Error("Cotação não encontrada.");

            var itens = demanda.itens;
            if (!itens || itens.length === 0) itens = await DemandaDB.getItens(demandaId);

            var itensAprovados = (itens || []).filter(function (i) {
                return i.status === 'venda_aprovada' || i.status === 'proposta_enviada' || i.status === 'aguardando_cliente';
            });

            if (itensAprovados.length === 0) {
                itensAprovados = itens || [];
            }

            var s = _sessao || {};
            var empId = Number(demanda.filialId || s.empId || 1);
            var clientId = Number(demanda.clienteId || 0);
            var sellerId = Number(s.vendedorId || s.idUser || 804);
            var paymentConditionId = 1;

            var itemsPayload = itensAprovados.map(function (it, idx) {
                var q = Number(it.qtdeSolicitada || 1);
                var p = Number(it.preco || it.precoUnitario || 0);
                return {
                    seq: idx + 1,
                    productId: Number(it.erpProdutoId || it.codigoErp || 0),
                    reference: it.refOriginal || it.codigoFab || "",
                    description: it.descOriginal || it.erpProdutoDesc || "",
                    quantity: q,
                    price: p,
                    discount: Number(it.desconto || 0),
                    total: Number((q * p).toFixed(2))
                };
            });

            var totalValor = itemsPayload.reduce(function (acc, it) { return acc + it.total; }, 0);

            var payloadErp = {
                header: {
                    empId: empId,
                    clientId: clientId,
                    clientName: demanda.clienteNome || "Cliente Balcão",
                    clientCnpj: demanda.clienteCnpj || "",
                    sellerId: sellerId,
                    sellerName: demanda.vendedorNome || s.nome || "Vendedor",
                    paymentConditionId: paymentConditionId,
                    pricingTableId: 1,
                    origin: "PLATAFORMA_COTACAO",
                    quoteCode: demanda.codigo || ("CTR-" + demandaId.slice(0, 8).toUpperCase()),
                    totalAmount: Number(totalValor.toFixed(2)),
                    observation: "Pedido originado da Cotação " + (demanda.codigo || demandaId) + " na Plataforma Comercial Central Peças"
                },
                items: itemsPayload,
                status: "PAUSADO_HOMOLOGACAO",
                targetEndpoint: "POST /v2/sale & POST /v2/sale/items/array",
                swaggerSpec: "http://rds.skytins.com.br:8720/swagger/index.html",
                createdAt: new Date().toISOString()
            };

            var jsonStr = JSON.stringify(payloadErp, null, 2);
            var codeEl = document.getElementById("erpPayloadCode");
            if (codeEl) codeEl.textContent = jsonStr;

            var gridEl = document.getElementById("erpResumoGrid");
            if (gridEl) {
                gridEl.innerHTML =
                    "<div style='background:#1e293b;padding:0.75rem;border-radius:6px;border:1px solid #334155;'>" +
                    "  <div style='font-size:0.7rem;color:#94a3b8;text-transform:uppercase;font-weight:700;'>Cotação Vinculada</div>" +
                    "  <div style='font-size:0.95rem;font-weight:800;color:#38bdf8;margin-top:2px;'>" + _esc(demanda.codigo || demandaId) + "</div>" +
                    "</div>" +
                    "<div style='background:#1e293b;padding:0.75rem;border-radius:6px;border:1px solid #334155;'>" +
                    "  <div style='font-size:0.7rem;color:#94a3b8;text-transform:uppercase;font-weight:700;'>Cliente (MaxData)</div>" +
                    "  <div style='font-size:0.95rem;font-weight:800;color:#f8fafc;margin-top:2px;'>" + _esc(demanda.clienteNome || "Balcão") + "</div>" +
                    "</div>" +
                    "<div style='background:#1e293b;padding:0.75rem;border-radius:6px;border:1px solid #334155;'>" +
                    "  <div style='font-size:0.7rem;color:#94a3b8;text-transform:uppercase;font-weight:700;'>Qtd de Itens Válidos</div>" +
                    "  <div style='font-size:0.95rem;font-weight:800;color:#10b981;margin-top:2px;'>" + itemsPayload.length + " itens</div>" +
                    "</div>" +
                    "<div style='background:#1e293b;padding:0.75rem;border-radius:6px;border:1px solid #334155;'>" +
                    "  <div style='font-size:0.7rem;color:#94a3b8;text-transform:uppercase;font-weight:700;'>Valor Total do Pedido</div>" +
                    "  <div style='font-size:0.95rem;font-weight:800;color:#f59e0b;margin-top:2px;'>R$ " + totalValor.toFixed(2).replace(".", ",") + "</div>" +
                    "</div>";
            }

            var modal = document.getElementById("modalIntegracaoERP");
            if (modal) modal.style.display = "block";

            DemandaDB.updateDemanda(demandaId, {
                erpPayloadHomologacao: payloadErp,
                erpStatusIntegracao: "pausado_homologacao"
            }).catch(function () { });

        } catch (err) {
            console.error("[DemandaApp] Erro na estrutura ERP:", err);
            _toast("Erro: " + err.message, "error");
        }
    }

    function fecharModalIntegracaoERP() {
        var modal = document.getElementById("modalIntegracaoERP");
        if (modal) modal.style.display = "none";
    }

    function copiarPayloadErp() {
        var el = document.getElementById("erpPayloadCode");
        if (el && el.textContent) {
            navigator.clipboard.writeText(el.textContent)
                .then(function () { _toast("JSON copiado para a área de transferência!", "success"); })
                .catch(function () { _toast("Selecione e copie o texto manualmente.", "info"); });
        }
    }

    /**
     * Atendimento Parcial / Split de Item (Prompt 2, Seção 7)
     */
    function abrirModalSplit(demandaId, itemId, qtdeTotal) {
        _splitAtualContext = { demandaId: demandaId, itemId: itemId, qtdeTotal: qtdeTotal };
        var totalEl = document.getElementById("splitQtdeTotal");
        var atEl = document.getElementById("splitQtdeAtendida");
        var fatEl = document.getElementById("splitQtdeFaltante");

        if (totalEl) totalEl.textContent = qtdeTotal;
        var inicialAtendida = Math.max(1, Math.floor(qtdeTotal / 2));
        if (atEl) {
            atEl.value = inicialAtendida;
            atEl.max = qtdeTotal - 1;
        }
        if (fatEl) fatEl.value = qtdeTotal - inicialAtendida;

        var modal = document.getElementById("modalSplitItem");
        if (modal) modal.style.display = "block";
    }

    function fecharModalSplit() {
        _splitAtualContext = null;
        var modal = document.getElementById("modalSplitItem");
        if (modal) modal.style.display = "none";
    }

    function onSplitInput() {
        if (!_splitAtualContext) return;
        var atEl = document.getElementById("splitQtdeAtendida");
        var fatEl = document.getElementById("splitQtdeFaltante");
        var total = _splitAtualContext.qtdeTotal;
        var atendida = parseInt(atEl.value, 10) || 0;

        if (atendida >= total) {
            atendida = total - 1;
            atEl.value = atendida;
        }
        if (atendida < 1) {
            atendida = 1;
            atEl.value = 1;
        }
        var faltante = total - atendida;
        if (fatEl) fatEl.value = faltante;
    }

    async function confirmarSplitItem() {
        if (!_splitAtualContext) return;
        var atEl = document.getElementById("splitQtdeAtendida");
        var atendida = parseInt(atEl.value, 10);
        var total = _splitAtualContext.qtdeTotal;
        var faltante = total - atendida;

        if (!atendida || atendida <= 0 || faltante <= 0) {
            _toast("Quantidades inválidas para divisão.", "warning");
            return;
        }

        try {
            _toast("Dividindo item em atendimento parcial...", "info");
            await DemandaDB.splitItem(_splitAtualContext.demandaId, _splitAtualContext.itemId, atendida, faltante);
            _toast("✓ Item dividido: " + atendida + " atendidos e " + faltante + " para Compras!", "success");
            fecharModalSplit();
            loadOrcamento();
        } catch (e) {
            _toast("Erro ao dividir item: " + e.message, "error");
        }
    }

    /**
     * Lote B: Inteligência de Equivalências OEM & Similares Técnicos
     */
    var _equivContext = null;

    async function abrirModalEquivalencias(demandaId, itemId, refOriginal, descOriginal, statusAtual) {
        _equivContext = { demandaId: demandaId, itemId: itemId, refOriginal: refOriginal, descOriginal: descOriginal, statusAtual: statusAtual };

        var refEl = document.getElementById("equivRefOriginal");
        var descEl = document.getElementById("equivDescOriginal");
        var container = document.getElementById("equivTabelaContainer");

        if (refEl) refEl.textContent = refOriginal || "Sem Código";
        if (descEl) descEl.textContent = descOriginal || "Peça Solicitada";

        if (container) {
            container.innerHTML = "<div style='padding:2rem;text-align:center;color:var(--text-secondary);'>" +
                "<span class='material-icons-round' style='font-size:2rem;animation:spin 1s linear infinite;'>sync</span>" +
                "<p style='margin-top:0.5rem;'>Cruzando base técnica de marcas OEM, Genuínos e Similares...</p></div>";
        }

        var modal = document.getElementById("modalEquivalenciasOEM");
        if (modal) modal.style.display = "block";

        try {
            var equivalencias = [];
            if (typeof DemandaLookup !== "undefined" && typeof DemandaLookup.getEquivalencias === "function") {
                equivalencias = await DemandaLookup.getEquivalencias(refOriginal);
            }

            if (!container) return;

            if (equivalencias.length === 0) {
                container.innerHTML = "<div style='padding:2rem;text-align:center;color:#94a3b8;'>" +
                    "<span class='material-icons-round' style='font-size:2.5rem;opacity:0.3;'>search_off</span>" +
                    "<p style='margin-top:0.5rem;'>Nenhuma equivalência OEM cadastrada para esta referência.</p>" +
                    "<button class='btn btn-primary btn-sm' style='margin-top:0.5rem;' onclick=\"DemandaApp._abrirBuscaERP('" + _esc(itemId) + "','" + _esc(refOriginal) + "','" + _esc(descOriginal) + "');DemandaApp.fecharModalEquivalencias();\">" +
                    "<span class='material-icons-round'>search</span> Pesquisar Catálogo ERP</button></div>";
                return;
            }

            var html = "<table style='width:100%;border-collapse:collapse;font-size:0.82rem;'>" +
                "<thead><tr style='background:#1e293b;border-bottom:1px solid #334155;color:#94a3b8;text-transform:uppercase;font-size:0.7rem;'>" +
                "<th style='padding:0.6rem 0.8rem;text-align:left;'>Código Alternativo</th>" +
                "<th style='padding:0.6rem 0.8rem;text-align:left;'>Marca / Fabricante</th>" +
                "<th style='padding:0.6rem 0.8rem;text-align:center;'>Grau de Confiança</th>" +
                "<th style='padding:0.6rem 0.8rem;text-align:center;'>Estoque Local</th>" +
                "<th style='padding:0.6rem 0.8rem;text-align:right;'>Preço Unit.</th>" +
                "<th style='padding:0.6rem 0.8rem;text-align:center;'>Ação</th>" +
                "</tr></thead><tbody>";

            html += equivalencias.map(function (eq, idx) {
                var badgeEstoque = eq.temEstoque
                    ? "<span style='background:rgba(16,185,129,0.2);color:#10b981;padding:0.2rem 0.5rem;border-radius:4px;font-weight:700;'>" + eq.estoque + " un (Disponível)</span>"
                    : "<span style='background:rgba(239,68,68,0.15);color:#ef4444;padding:0.2rem 0.5rem;border-radius:4px;'>Sem Estoque</span>";

                var corConf = eq.confianca >= 95 ? "#10b981" : (eq.confianca >= 85 ? "#38bdf8" : "#f59e0b");
                var precoFmt = eq.preco > 0 ? "R$ " + Number(eq.preco).toFixed(2).replace(".", ",") : "A cotar";

                var jsonArg = _escAttr(JSON.stringify(eq));

                return "<tr style='border-bottom:1px solid #1e293b;'>" +
                    "<td style='padding:0.65rem 0.8rem;font-weight:700;color:#f8fafc;'>" + _esc(eq.codigo) + "<div style='font-size:0.72rem;color:#94a3b8;font-weight:400;'>" + _esc(eq.descricao) + "</div></td>" +
                    "<td style='padding:0.65rem 0.8rem;'><span style='background:#334155;color:#e2e8f0;padding:0.15rem 0.45rem;border-radius:3px;font-size:0.72rem;font-weight:600;'>" + _esc(eq.marca) + "</span> <small style='color:#94a3b8;display:block;margin-top:2px;'>" + _esc(eq.tipo) + "</small></td>" +
                    "<td style='padding:0.65rem 0.8rem;text-align:center;'><strong style='color:" + corConf + ";'>" + eq.confianca + "%</strong><div style='font-size:0.68rem;color:#64748b;'>Homologado</div></td>" +
                    "<td style='padding:0.65rem 0.8rem;text-align:center;'>" + badgeEstoque + "</td>" +
                    "<td style='padding:0.65rem 0.8rem;text-align:right;font-weight:700;color:#38bdf8;'>" + precoFmt + "</td>" +
                    "<td style='padding:0.65rem 0.8rem;text-align:center;white-space:nowrap;'>" +
                    "<button onclick=\"DemandaApp.substituirPorEquivalencia(" + jsonArg + ")\" style='background:var(--accent-primary);color:#fff;border:none;border-radius:4px;padding:0.3rem 0.6rem;font-size:0.75rem;font-weight:600;cursor:pointer;margin-right:0.3rem;'>Substituir</button>" +
                    "<button onclick=\"DemandaApp.adicionarComoAlternativa(" + jsonArg + ")\" style='background:rgba(255,255,255,0.08);color:#cbd5e1;border:1px solid #334155;border-radius:4px;padding:0.3rem 0.6rem;font-size:0.75rem;cursor:pointer;'>+ Alternativa</button>" +
                    "</td></tr>";
            }).join("");

            html += "</tbody></table>";
            container.innerHTML = html;

        } catch (e) {
            console.error("[DemandaApp] Erro em abrirModalEquivalencias:", e);
            if (container) container.innerHTML = "<div style='color:var(--accent-danger);padding:1rem;'>Erro ao carregar equivalências: " + _esc(e.message) + "</div>";
        }
    }

    function fecharModalEquivalencias() {
        _equivContext = null;
        var modal = document.getElementById("modalEquivalenciasOEM");
        if (modal) modal.style.display = "none";
    }

    async function substituirPorEquivalencia(eq) {
        if (!_equivContext || !_equivContext.itemId) return;
        var ctx = _equivContext;
        try {
            _toast("Substituindo peça pela equivalência OEM...", "info");
            var prcEq = Number(eq.precoUnitario || eq.preco || 0);
            var patch = {
                refOriginal: eq.codigo,
                descOriginal: eq.descricao || eq.codigo,
                erpProdutoId: eq.erpProdutoId || null,
                preco: prcEq,
                precoUnitario: prcEq,
                status: eq.temEstoque ? "estoque_disponivel" : "sem_estoque",
                marca: eq.marca || "",
                tipoEquivalencia: eq.tipo || "OEM"
            };

            await DemandaDB.updateItem(ctx.demandaId, ctx.itemId, patch, {
                evento: "equivalencia_aplicada",
                de: ctx.refOriginal,
                para: eq.codigo,
                tipo: eq.tipo,
                por: (_sessao && (_sessao.login || _sessao.nome)) || "Consultor"
            });

            _toast("✓ Peça substituída por " + eq.codigo + " (" + eq.marca + ") com sucesso!", "success");
            fecharModalEquivalencias();
            if (_demandaAtual && _demandaAtual.id === ctx.demandaId) {
                abrirDemanda(_demandaAtual.id);
            }
        } catch (e) {
            _toast("Erro ao substituir: " + e.message, "error");
        }
    }

    async function adicionarComoAlternativa(eq) {
        if (!_equivContext || !_equivContext.demandaId) return;
        var ctx = _equivContext;
        try {
            _toast("Adicionando alternativa técnica à cotação...", "info");
            var prcEq = Number(eq.precoUnitario || eq.preco || 0);
            var novoItem = {
                refOriginal: eq.codigo,
                descOriginal: "[ALT] " + (eq.descricao || eq.codigo) + " (" + eq.marca + ")",
                qtdeSolicitada: 1,
                erpProdutoId: eq.erpProdutoId || null,
                preco: prcEq,
                precoUnitario: prcEq,
                status: eq.temEstoque ? "estoque_disponivel" : "sem_estoque",
                obs: "Alternativa técnica à peça " + ctx.refOriginal
            };

            await DemandaDB.addItens(ctx.demandaId, [novoItem]);
            _toast("✓ Item alternativo " + eq.codigo + " adicionado à cotação!", "success");
            fecharModalEquivalencias();
            if (_demandaAtual && _demandaAtual.id === ctx.demandaId) {
                abrirDemanda(_demandaAtual.id);
            }
        } catch (e) {
            _toast("Erro ao adicionar alternativa: " + e.message, "error");
        }
    }

    /**
     * Lote C: Registro de Demanda Reprimida / Ruptura para DMD de Compras
     */
    function _registrarPerdaDMD(itemId, motivo, obs) {
        try {
            if (!_demandaAtual || !_demandaAtual.itens) return;
            var it = _demandaAtual.itens.find(function (i) { return i.id === itemId; });
            if (!it) return;

            var key = it.erpProdutoId || it.refOriginal || it.codigoFab || "";
            if (!key) return;

            if (!window.COTACAO_REPRIMIDA_MAP) {
                try {
                    window.COTACAO_REPRIMIDA_MAP = JSON.parse(localStorage.getItem("cotacao_reprimida_map") || "{}");
                } catch (_) { window.COTACAO_REPRIMIDA_MAP = {}; }
            }
            var prev = window.COTACAO_REPRIMIDA_MAP[key] || { count: 0, qtdPerdida: 0, historico: [] };
            prev.count += 1;
            prev.qtdPerdida += (it.qtdeSolicitada || 1);
            prev.historico.push({
                demandaId: _demandaAtual.id,
                codigo: (_demandaAtual.data && _demandaAtual.data.codigo) || _demandaAtual.codigo || "",
                cliente: (_demandaAtual.data && _demandaAtual.data.clienteNome) || _demandaAtual.clienteNome || "Cliente",
                motivo: motivo || "Ruptura de Estoque",
                obs: obs || "",
                data: new Date().toISOString()
            });
            window.COTACAO_REPRIMIDA_MAP[key] = prev;

            try {
                localStorage.setItem("cotacao_reprimida_map", JSON.stringify(window.COTACAO_REPRIMIDA_MAP));
            } catch (_) { }

            console.log("[DemandaApp] Demanda reprimida registrada para SKU:", key, prev);
        } catch (e) {
            console.warn("[DemandaApp] Erro ao registrar demanda reprimida:", e);
        }
    }

    // ════════════════════════════════════════════════════════
    // API PÚBLICA
    // ════════════════════════════════════════════════════════

    return {
        // Equivalências OEM & Demanda Reprimida (Lotes B e C)
        abrirModalEquivalencias: abrirModalEquivalencias,
        fecharModalEquivalencias: fecharModalEquivalencias,
        substituirPorEquivalencia: substituirPorEquivalencia,
        adicionarComoAlternativa: adicionarComoAlternativa,
        _registrarPerdaDMD: _registrarPerdaDMD,
        // Proposta Comercial, WhatsApp e ERP (Prompts 1 e 2)
        gerarPropostaPdf: gerarPropostaPdf,
        fecharModalProposta: fecharModalProposta,
        enviarPropostaWhatsapp: enviarPropostaWhatsapp,
        enviarWhatsappDaPropostaAtual: enviarWhatsappDaPropostaAtual,
        converterEmPedidoErp: converterEmPedidoErp,
        fecharModalIntegracaoERP: fecharModalIntegracaoERP,
        copiarPayloadErp: copiarPayloadErp,
        abrirModalSplit: abrirModalSplit,
        fecharModalSplit: fecharModalSplit,
        onSplitInput: onSplitInput,
        confirmarSplitItem: confirmarSplitItem,
        _currentTenant: _currentTenant,
        init: init,
        logout: logout,
        switchView: switchView,
        // Pesquisa
        onSearchInput: onSearchInput,
        clearSearch: clearSearch,
        selectSearchResult: selectSearchResult,
        // Importação
        openImportModal: openImportModal,
        closeModal: closeModal,
        addItemFromDetails: addItemFromDetails,
        processImportTexto: processImportTexto,
        processImportTextoMapeador: processImportTextoMapeador,
        _setModoTexto: _setModoTexto,
        _atualizarContadorLinhasTexto: _atualizarContadorLinhasTexto,
        _aoEditarLinhaInput: _aoEditarLinhaInput,
        _excluirLinhaTexto: _excluirLinhaTexto,
        _adicionarLinhaTexto: _adicionarLinhaTexto,
        _organizarTextoInteligente: _organizarTextoInteligente,
        _quebrarTextoPor: _quebrarTextoPor,
        _limparWhatsAppTexto: _limparWhatsAppTexto,
        _removerLinhasVaziasTexto: _removerLinhasVaziasTexto,
        // Import PDF
        _abrirImportPDF: _abrirImportPDF,
        _fecharImportPDF: _fecharImportPDF,
        _copiarDoPDF: _copiarDoPDF,
        // Import Foto
        _abrirImportFoto: _abrirImportFoto,
        _fecharImportFoto: _fecharImportFoto,
        _processarFotoTranscricao: _processarFotoTranscricao,
        // Import John Deere
        _setModoJDTab: _setModoJDTab,
        onJohnDeereDrop: onJohnDeereDrop,
        onJohnDeereFileSelected: onJohnDeereFileSelected,
        _processarPDFJohnDeere: _processarPDFJohnDeere,
        processarTextoJohnDeere: processarTextoJohnDeere,
        onExcelDrop: onExcelDrop,
        onExcelFileSelected: onExcelFileSelected,
        confirmExcelImport: confirmExcelImport,
        updateConferenciaItem: updateConferenciaItem,
        selectAllConferencia: selectAllConferencia,
        toggleAllConferencia: toggleAllConferencia,
        desmarcarIncertosConferencia: desmarcarIncertosConferencia,
        confirmConferencia: confirmConferencia,
        desvincularConferenciaItem: desvincularConferenciaItem,
        buscarErpConferenciaItem: buscarErpConferenciaItem,
        // Grade de entrada
        addItemGrade: addItemGrade,
        onGradeKeydown: onGradeKeydown,
        removeItem: removeItem,
        renderItens: renderItens,
        limparDemanda: limparDemanda,
        // Salvar
        salvarDemanda: salvarDemanda,
        // Cliente
        toggleClienteDropdown: toggleClienteDropdown,
        searchCliente: searchCliente,
        selectClienteIdx: selectClienteIdx,
        limparClienteSelecionado: limparClienteSelecionado,
        usarClienteAvulso: usarClienteAvulso,
        onClienteSearchEnter: onClienteSearchEnter,
        _onConcClienteInput: _onConcClienteInput,
        _onConcClienteFocus: _onConcClienteFocus,
        _selectConcCliente: _selectConcCliente,
        carregarClientes: _carregarClientesAsync,
        // Lista
        filterDemandas: filterDemandas,
        filtrarFilialRelatorio: filtrarFilialRelatorio,
        loadDemandasLista: loadDemandasLista,
        abrirDemanda: abrirDemanda,
        setFiltroDetalhe: setFiltroDetalhe,
        onFiltroTextoChange: onFiltroTextoChange,
        enviarItensParaComprasLote: enviarItensParaComprasLote,
        enviarItensParaOrcamentoLote: enviarItensParaOrcamentoLote,
        consultarFiliaisLote: consultarFiliaisLote,
        avancarItemStatus: avancarItemStatus,
        toggleItemTimeline: toggleItemTimeline,
        // Dashboard e Compras
        loadDashboard: loadDashboard,
        loadFilaCompras: loadFilaCompras,
        avancarItemFilaCompras: avancarItemFilaCompras,
        // Orçamento
        loadOrcamento: loadOrcamento,
        filtrarFilialOrcamento: filtrarFilialOrcamento,
        alterarFilialDemanda: alterarFilialDemanda,
        _aprovarItemOrcamento: _aprovarItemOrcamento,
        _perderItemOrcamento: _perderItemOrcamento,
        // Busca ERP
        _abrirBuscaERP: _abrirBuscaERP,
        _fecharBuscaERP: _fecharBuscaERP,
        _executarBuscaERP: _executarBuscaERP,
        _vincularProduto: _vincularProduto,
        _adicionarProdutoAlternativo: _adicionarProdutoAlternativo,
        selecionarOpcaoConferencia: selecionarOpcaoConferencia,
        executarPesquisaPecasView: executarPesquisaPecasView,
        filtrarPesquisaView: filtrarPesquisaView,
        criarDemandaComPeca: criarDemandaComPeca,
        // Ações Rápidas da Cotação
        reavaliarEstoque: reavaliarEstoque,
        // Gestão da Cotação
        autoMatchDemanda: autoMatchDemanda,
        vincularItemMapeamento: vincularItemMapeamento,
        excluirDemanda: excluirDemanda,
        estornarDemanda: estornarDemanda,
        reabrirDemanda: reabrirDemanda,
        // Devolutiva Compras
        _abrirDevolutivaCompras: _abrirDevolutivaCompras,
        _confirmarDevolutiva: _confirmarDevolutiva,
        // Preço Concorrente & Concorrentes
        loadConcorrente: loadConcorrente,
        vincularConcorrenteDemanda: vincularConcorrenteDemanda,
        onConcorrenteChange: onConcorrenteChange,
        onConfConcorrenteChange: onConfConcorrenteChange,
        abrirModalNovoConcorrente: abrirModalNovoConcorrente,
        salvarNovoConcorrenteModal: salvarNovoConcorrenteModal,
        updateItemPrecoConc: updateItemPrecoConc,
        switchConcSubTab: switchConcSubTab,
        filtrarPrecosMapeados: filtrarPrecosMapeados,
        filtrarPorConcorrente: filtrarPorConcorrente,
        carregarConcorrentes: _carregarConcorrentesAsync,
        _concAddItem: _concAddItem,
        _concRemoveItem: _concRemoveItem,
        _concUpdateItem: _concUpdateItem,
        _salvarCotacaoConcorrente: _salvarCotacaoConcorrente,
        setFilialCotacao: setFilialCotacao,
        definirFilialPadrao: definirFilialPadrao,
        filtrarPorFilialPrecos: filtrarPorFilialPrecos,
        _loadHistoricoConcorrente: _loadHistoricoConcorrente,
        _toggleConcCard: _toggleConcCard,
        _arquivarCotacaoConcorrente: _arquivarCotacaoConcorrente,
        _excluirCotacaoConcorrente: _excluirCotacaoConcorrente,
        _excluirItemMapeamento: _excluirItemMapeamento,
        _limparMapeamentoOrfao: _limparMapeamentoOrfao,
        // Cadastro de Produtos (ERP Maxdata)
        loadProdutosErp: loadProdutosErp,
        onErpBuscaInput: onErpBuscaInput,
        onErpBuscaRemota: onErpBuscaRemota,
        irParaPaginaErp: irParaPaginaErp,
        filtrarProdutosErp: filtrarProdutosErp,
        toggleErpRow: toggleErpRow,
        cotarProdutoErp: cotarProdutoErp,
        abrirModalImportarEnriquecimento: function () {
            if (window.DemandaEnrichment && window.DemandaEnrichment.abrirModal) {
                DemandaEnrichment.abrirModal();
            } else {
                alert("Módulo de enriquecimento não carregado.");
            }
        },
        atualizarAposEnriquecimento: function (enriquecidos) {
            if (!Array.isArray(enriquecidos) || enriquecidos.length === 0) return;
            var mapa = {};
            enriquecidos.forEach(function (e) { mapa[String(e.codigo)] = e; });
            _produtosErpList.forEach(function (p) {
                var cod = String(p.codigoErp || p.id || "");
                if (mapa[cod]) {
                    var e = mapa[cod];
                    if (e.equip) p.equipamento = e.equip;
                    if (e.simGen) p.similarGenuino = e.simGen;
                    if (e.sim1) p.similar1 = e.sim1;
                    if (e.sim2) p.similar2 = e.sim2;
                    if (e.sim3) p.similar3 = e.sim3;
                    if (e.sim4) p.similar4 = e.sim4;
                    if (e.refForn) p.refFornecedor = e.refForn;
                    if (e.foto) p.fotoProduto = e.foto;
                    if (e.fonte) p.fonte = e.fonte;
                    if (e.status) p.statusPesquisa = e.status;
                }
            });
            filtrarProdutosErp();
        },
        _setProdutosErpList: function (lista) { _produtosErpList = lista || []; filtrarProdutosErp(); },
        // Base Técnica Hierárquica (Prompt 2)
        loadBaseTecnica: loadBaseTecnica,
        onBtFiltroChange: onBtFiltroChange,
        filtrarBaseTecnica: filtrarBaseTecnica,
        getGrauConfiancaBadge: getGrauConfiancaBadge,
        abrirBaseTecnica: abrirBaseTecnica,
        syncMaxdataTechbase: syncMaxdataTechbase,
        importarCatalogoPDF: importarCatalogoPDF,
        setBtViewMode: setBtViewMode,
        toggleBtDetalhes: toggleBtDetalhes,
        onBtBuscaGeral: onBtBuscaGeral,
        abrirModalImportarCatalogo: abrirModalImportarCatalogo,
        fecharModalImportarCatalogo: fecharModalImportarCatalogo,
        processarImportacaoCatalogo: processarImportacaoCatalogo,
        sincronizarTodasCotacoes: sincronizarTodasCotacoes,
        buscarErpItemCotacao: buscarErpItemCotacao,
        desvincularItemCotacao: desvincularItemCotacao,
        reexecutarAutoMatchConferencia: reexecutarAutoMatchConferencia,
        desvincularTodosConferencia: desvincularTodosConferencia,
        adicionarProdutoDoErp: adicionarProdutoDoErp,
        adicionarItemManualBusca: adicionarItemManualBusca,
        executarBuscaManualImediata: executarBuscaManualImediata,
        retomarUltimoArquivo: retomarUltimoArquivo,
        descartarUltimoArquivo: descartarUltimoArquivo,
    };

    async function sincronizarTodasCotacoes() {
        var btn = document.getElementById("btnSincronizarCotacoes");
        var textoOrig = btn ? btn.innerHTML : "";
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = "<span class='material-icons-round' style='animation:spin 1s linear infinite'>sync</span> Sincronizando...";
        }
        _toast("Sincronizando e conferindo totalizadores de todas as cotações...", "info");
        try {
            var demandas = await DemandaDB.listDemandas({ force: true });
            // Aquece o cache versionado (só relê itens de cotações alteradas) antes de recalcular
            if (typeof DemandaDB.getItensMany === "function") {
                await DemandaDB.getItensMany(demandas, 6).catch(function () { });
            }
            var cont = 0;
            for (var i = 0; i < demandas.length; i++) {
                var dItem = demandas[i];
                if (dItem && dItem.id) {
                    await DemandaDB.recalcTotals(dItem.id).catch(function () { });
                    cont++;
                }
            }
            _toast("Totalizadores de " + cont + " cotações conferidos e sincronizados com sucesso!", "success");
            loadDemandasLista(_filterAtual);
        } catch (e) {
            console.error(e);
            _toast("Erro ao sincronizar: " + (e.message || e), "error");
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = textoOrig || "<span class='material-icons-round'>sync</span> Sincronizar Totais";
            }
        }
    }

})();

if (typeof window !== "undefined") window.DemandaApp = DemandaApp;

// ── Bootstrap: aguarda ParreiraAuth antes de inicializar ─────
function _bootDemandaApp() {
    var attempts = 0;
    var t = setInterval(function () {
        attempts++;
        if (typeof ParreiraAuth !== "undefined") {
            clearInterval(t);
            DemandaApp.init();
            return;
        }
        if (attempts >= 25) {
            clearInterval(t);
            console.error("[DemandaApp] ParreiraAuth indisponível após 2.5s — redirecionando para login.");
            var destPath = encodeURIComponent("modules/demanda/index.html");
            window.location.href = "/platform/login.html?module=demanda&redirect=" + destPath;
        }
    }, 100);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _bootDemandaApp);
} else {
    _bootDemandaApp();
}
