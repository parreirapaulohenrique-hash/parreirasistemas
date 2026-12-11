/**
 * MaxDataAdapter — Integração com ERP MaxData
 * ============================================
 * Implementa syncClients() paginado via GET /v2/client.
 * Autenticação JWT via POST /v2/auth (empId + terminal).
 *
 * Fase 1: sincronização de catálogo de clientes para uso
 * na aba Cotação do Dispatch (Central Rolamentos).
 *
 * Configuração salva no Firestore do tenant:
 *   erp: 'maxdata'
 *   erpConfig: { baseUrl, empId, terminal }
 *
 * Versão: 2.0.0
 * Atualizado: 2026-08-28
 */

class MaxDataAdapter extends ErpAdapter {

    // ─────────────────────────────────────────────────────────
    //  AUTENTICAÇÃO — JWT com renovação automática e cache
    // ─────────────────────────────────────────────────────────

    async _getToken(forceRefresh = false) {
        const curEmp  = Number(this.config.empId || 1);
        const curTerm = (this.config.terminal || '364F64E6539974C1D75C8A46C14B2D3D').trim();
        // Token amarrado à filial: trocar empId/terminal nunca reaproveita token de outra filial
        if (!forceRefresh && this._tokenCache?.value &&
            this._tokenCache.empId === curEmp && this._tokenCache.terminal === curTerm) {
            // Se ainda faltam mais de 3 minutos para expirar, reutiliza o token atual
            const safeBufferMs = 180000; // 3 minutos de margem preventiva
            if (new Date(this._tokenCache.expiresAt).getTime() - Date.now() > safeBufferMs) {
                return this._tokenCache.value;
            }
        }

        // Deduplica renovações simultâneas (ex.: Promise.all com várias chamadas recebendo 401 juntas)
        if (this._tokenInflight) return this._tokenInflight;
        this._tokenInflight = this._requestNewToken().finally(() => { this._tokenInflight = null; });
        return this._tokenInflight;
    }

    async _requestNewToken() {
        const empId    = Number(this.config.empId || 1);
        const terminal = (this.config.terminal || '364F64E6539974C1D75C8A46C14B2D3D').trim();

        if (!terminal) throw new Error('Terminal Maxdata não configurado. Acesse Integração ERP → Configurar.');

        this._log('info', `Autenticando no MaxData — empId: ${empId}`);

        // Credenciais oficiais CENTRALROLAMENTOS
        const appName        = (this.config.appName || '5ca47be1-418b-4051-b490-830486f27f05').trim();
        const appKey         = (this.config.appKey || 'fa2314d0-4a4d-4133-b577-34b14bb9d85d75471f51-0855-4e50-aa36-3c8ad5d8a0a1').trim();
        const appDescription = (this.config.appDescription || 'CENTRALROLAMENTOS').trim();

        const url  = this._buildUrl('auth');
        const resp = await fetch(url, {
            method:  'POST',
            headers: {
                'Content-Type':            'application/json',
                'application_name':        appName,
                'application_key':         appKey,
                'application_description': appDescription
            },
            body:    JSON.stringify({ empId, terminal, idUser: 0 }),
            signal:  AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
        });

        if (!resp.ok) {
            const errText = await resp.text().catch(() => resp.statusText);
            throw new Error(`MaxData Auth falhou (HTTP ${resp.status}): ${errText}`);
        }

        const data = await resp.json();
        if (!data.token) throw new Error('Token JWT não retornado pelo MaxData. Verifique o terminal.');

        // Extrai a expiração exata do JWT (expiresAt / exp) ou do retorno do MaxData.
        // O MaxData envia nanossegundos (ex.: 16:33:20.747474302-03:00) — reduz para milissegundos.
        const parseDate = (v) => new Date(typeof v === 'string' ? v.replace(/(\.\d{3})\d+/, '$1') : v);
        let expiresAt = null;
        try {
            const payloadPart = data.token.split('.')[1];
            if (payloadPart) {
                const b64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
                const jsonStr = decodeURIComponent(atob(b64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
                const payload = JSON.parse(jsonStr);
                if (payload.expiresAt) {
                    expiresAt = parseDate(payload.expiresAt);
                } else if (payload.exp) {
                    expiresAt = new Date(payload.exp * 1000);
                }
            }
        } catch (_) {}

        // Fallbacks caso o payload não contenha o campo
        if (!expiresAt || isNaN(expiresAt.getTime())) {
            if (data.expiresAt) expiresAt = parseDate(data.expiresAt);
            else if (data.expiration) expiresAt = parseDate(data.expiration);
            if (!expiresAt || isNaN(expiresAt.getTime())) {
                // Tokens MaxData duram 1 hora; assume 50 minutos por segurança
                expiresAt = new Date(Date.now() + 50 * 60 * 1000);
            }
        }

        this._tokenCache = {
            value:     data.token,
            expiresAt: expiresAt,
            empId:     empId,
            terminal:  terminal
        };

        this._log('success', `✅ Token JWT obtido/renovado — expira em: ${this._tokenCache.expiresAt.toLocaleTimeString('pt-BR')} (${new Date(this._tokenCache.expiresAt).toLocaleDateString('pt-BR')})`);
        return data.token;
    }

    async _authHeaders() {
        const token = await this._getToken();
        return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };
    }

    /**
     * Wrapper de requisições autenticadas com auto-renovação de token em caso de HTTP 401.
     */
    async _fetchWithAuth(url, options = {}) {
        // Remove qualquer Authorization antigo vindo do chamador — o token é sempre resolvido aqui
        const extraHeaders = { ...(options.headers || {}) };
        delete extraHeaders.Authorization;
        delete extraHeaders.authorization;
        options = { ...options, headers: extraHeaders };

        let headers = await this._authHeaders();
        let resp = await fetch(url, {
            ...options,
            headers: { ...headers, ...(options.headers || {}) }
        });

        // Se o token expirou no ERP (HTTP 401), descarta o cache, renova via /auth e repete a chamada
        if (resp.status === 401) {
            this._log('warning', '⚠️ Token JWT expirou no ERP (HTTP 401). Renovando automaticamente via /auth...');
            this._tokenCache = null;
            const newToken = await this._getToken(true);
            headers = {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${newToken}`
            };
            resp = await fetch(url, {
                ...options,
                headers: { ...headers, ...(options.headers || {}) }
            });
        }

        return resp;
    }

    /**
     * Retorna a URL base da API.
     */
    _baseUrl() {
        let raw = (this.config.baseUrl || this.config.apiUrl || 'http://rds.skytins.com.br:8720/v2').trim();
        raw = raw.replace(/\.con\.br/gi, '.com.br');
        return raw.replace(/\/+$/, '');
    }

    /**
     * Monta a URL para um endpoint.
     * Em HTTPS (produção Vercel), usa o proxy /api/maxdata para evitar mixed-content e CORS.
     */
    _buildUrl(endpoint, params = {}) {
        const configUrl = this._baseUrl();
        const isHttpsPage = typeof location !== 'undefined' && location.protocol === 'https:';
        const isHttpApi   = configUrl.startsWith('http://');

        if (isHttpsPage && isHttpApi) {
            const qs = new URLSearchParams({ _path: endpoint, _apiUrl: configUrl, ...params }).toString();
            return `/api/maxdata?${qs}`;
        }

        const qs = Object.keys(params).length ? '?' + new URLSearchParams(params).toString() : '';
        return `${configUrl}/${endpoint}${qs}`;
    }

    // ─────────────────────────────────────────────────────────
    //  TESTE DE CONEXÃO
    // ─────────────────────────────────────────────────────────

    async testConnection() {
        this._log('info', 'Testando conexão com MaxData...');
        try {
            const token = await this._getToken();
            this._log('success', '✅ Conexão MaxData estabelecida com sucesso!');
            return { success: true, token };
        } catch (e) {
            this._log('error', `❌ Falha ao conectar: ${e.message}`);
            throw e;
        }
    }

    // ─────────────────────────────────────────────────────────
    //  CLIENTES — Fase 1
    // ─────────────────────────────────────────────────────────

    async syncClients() {
        this._log('info', '🔄 Iniciando sincronização de clientes MaxData...');
        const start = Date.now();

        try {
            const rawClients = await this._fetchAllClients();
            this._log('info', `${rawClients.length} cliente(s) recebido(s) da API. Normalizando...`);

            const current    = this._getLocalClients();
            const clientsMap = new Map(current.map(c => [String(c.codigo), c]));

            let added = 0, updated = 0, errors = 0;

            for (const raw of rawClients) {
                try {
                    const mapped = this._mapClient(raw);
                    if (!mapped.codigo || !mapped.nome) {
                        this._log('warning', `Cliente ignorado: sem código ou nome`, raw);
                        continue;
                    }
                    const key = String(mapped.codigo);
                    if (clientsMap.has(key)) {
                        clientsMap.set(key, { ...clientsMap.get(key), ...mapped });
                        updated++;
                    } else {
                        clientsMap.set(key, mapped);
                        added++;
                    }
                } catch (e) {
                    this._log('error', `Erro ao mapear cliente id=${raw?.id}: ${e.message}`);
                    errors++;
                }
            }

            const finalClients = Array.from(clientsMap.values());
            await this._saveFirestoreClients(finalClients);
            this._setLocalClients(finalClients);

            const duration = ((Date.now() - start) / 1000).toFixed(2);
            this._log('success', `✅ Clientes MaxData: ${added} novos, ${updated} atualizados, ${errors} erros — Total: ${finalClients.length} (${duration}s)`);

            if (typeof window.renderClientsList === 'function') window.renderClientsList();
            if (typeof window.renderClientList === 'function') window.renderClientList();

            return { added, updated, errors, total: finalClients.length, duration };

        } catch (e) {
            this._log('error', `❌ Falha na sincronização: ${e.message}`);
            throw e;
        }
    }

    async _fetchAllClients() {
        const limit   = 100;
        let page      = 1;
        const all     = [];

        while (true) {
            const url = this._buildUrl('client', { page, limit });
            this._log('info', `Buscando página ${page} de clientes...`);

            const resp = await this._fetchWithAuth(url, { method: 'GET', signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
            if (!resp.ok) throw new Error(`GET /client pág ${page}: HTTP ${resp.status}`);

            const data  = await resp.json();
            const items = Array.isArray(data) ? data : (data.docs || data.data || data.results || data.items || []);

            if (!items.length) break;
            all.push(...items);

            const totalPages = data.pages || Math.ceil((data.total || 0) / limit);
            if (totalPages && page >= totalPages) break;
            if (items.length < limit) break;
            page++;
        }

        return all;
    }

    /**
     * Mapeia dtos.Client (Maxdata) → formato interno do Dispatch.
     * enderecos: [{ cidade, bairro, uf, cep, endereco, numeroEndereco }]
     */
    _mapClient(raw) {
        const end    = (raw.enderecos && raw.enderecos.length > 0) ? raw.enderecos[0] : {};
        const nome   = (raw.nome || raw.fantasia || '').toUpperCase().trim();
        const cidade = (end.cidade || '').toUpperCase().trim();
        const bairro = (end.bairro || '').toUpperCase().trim();
        const phone  = (raw.telefone || raw.celular || '').replace(/\D/g, '');
        const logr   = [end.endereco, end.numeroEndereco].filter(Boolean).join(', ');

        return {
            codigo:     String(raw.id || ''),
            nome,
            fantasia:   (raw.fantasia || nome).toUpperCase().trim(),
            cidade,
            bairro,
            uf:         (end.uf || '').toUpperCase().trim(),
            cep:        (end.cep || '').replace(/\D/g, ''),
            endereco:   logr.toUpperCase().trim(),
            telefone:   phone,
            cnpj:       (raw.cpfCnpj || '').replace(/\D/g, ''),
            email:      (raw.email || '').toLowerCase().trim(),
            vendedorId: raw.vendedorPreferencialId ? String(raw.vendedorPreferencialId) : '',
            _source:    'maxdata',
            _syncedAt:  new Date().toISOString()
        };
    }

    // ─────────────────────────────────────────────────────────
    //  NOTAS FISCAIS / VENDAS — Integração com Cotação
    // ─────────────────────────────────────────────────────────

    /**
     * Busca vendas do Maxdata emitidas a partir de 28/08/2026 e consulta o número da NF-e na rota /fiscal/venda/{id}.
     */
    async fetchRecentSales(params = {}) {
        const INCEPTION_DATE = '2026-08-28';
        const limit   = 50;
        let page      = 1;
        const validDocs = [];

        try {
            while (true) {
                const url = this._buildUrl('sale', { page, limit, ...params });
                const resp = await this._fetchWithAuth(url, { method: 'GET' });
                if (!resp.ok) throw new Error(`GET /sale pág ${page} HTTP ${resp.status}`);

                const data = await resp.json();
                const docs = Array.isArray(data) ? data : (data.docs || data.data || []);
                if (!docs.length) break;

                let stopPagination = false;
                for (const s of docs) {
                    const saleDate = (s.abertura || s.data || s.fechamento || '').split('T')[0];
                    if (saleDate && saleDate < INCEPTION_DATE) {
                        stopPagination = true;
                        break;
                    }

                    // Filtros para garantir APENAS operações de SAÍDA / VENDAS:
                    // 1. Ignorar canceladas
                    if (s.status === 'cancelada') continue;

                    // 2. Ignorar pedidos de compra de fornecedores e entradas
                    const statusStr = String(s.status || '').toLowerCase();
                    if (statusStr.startsWith('pedido_compra') || statusStr.includes('compra') || statusStr.includes('entrada')) continue;

                    // 3. Ignorar CFOPs de entrada (1xxx, 2xxx, 3xxx)
                    const cfopNum = Number(s.cfop || 0);
                    if (cfopNum > 0 && cfopNum < 5000) continue;

                    validDocs.push(s);
                }

                if (stopPagination || docs.length < limit) break;
                page++;
                if (page > 10) break;
            }

            // Para cada venda encontrada, busca dados fiscais da NF-e via GET /fiscal/venda/{id} em paralelo
            const salesWithFiscal = await Promise.all(validDocs.map(async (sale) => {
                let fiscalData = null;
                try {
                    const fUrl = this._buildUrl(`fiscal/venda/${sale.id}`);
                    const fResp = await this._fetchWithAuth(fUrl, { method: 'GET' });
                    if (fResp.ok) {
                        fiscalData = await fResp.json();
                    }
                } catch (_) {}
                return this._mapSale(sale, [], fiscalData);
            }));

            // Filtro final estrito: Fila de Despacho exibe APENAS registros com NF-e emitida e autorizada
            const outputSalesOnly = salesWithFiscal.filter(s => s.numeroNf && String(s.numeroNf).trim() !== '' && String(s.numeroNf) !== '0');

            return outputSalesOnly;
        } catch (e) {
            this._log('error', `Erro ao buscar vendas do ERP: ${e.message}`);
            throw e;
        }
    }

    /**
     * Busca detalhes completos de uma venda (incluindo produtos, volumes e NF-e).
     */
    async getSale(saleId) {
        const headers = await this._authHeaders();
        try {
            const [saleResp, itemsResp, fiscalResp] = await Promise.all([
                this._fetchWithAuth(this._buildUrl(`sale/${saleId}`), { method: 'GET', headers }),
                this._fetchWithAuth(this._buildUrl(`sale/${saleId}/items`), { method: 'GET', headers }).catch(() => null),
                this._fetchWithAuth(this._buildUrl(`fiscal/venda/${saleId}`), { method: 'GET', headers }).catch(() => null)
            ]);

            if (!saleResp.ok) throw new Error(`Venda #${saleId} não encontrada (HTTP ${saleResp.status})`);
            const saleData   = await saleResp.json();
            const itemsData  = itemsResp && itemsResp.ok ? await itemsResp.json() : [];
            const fiscalData = fiscalResp && fiscalResp.ok ? await fiscalResp.json() : null;
            const itemsList  = Array.isArray(itemsData) ? itemsData : (itemsData.docs || itemsData.data || []);

            return this._mapSale(saleData, itemsList, fiscalData);
        } catch (e) {
            this._log('error', `Erro ao buscar venda #${saleId}: ${e.message}`);
            throw e;
        }
    }

    /**
     * Mapeia venda do Maxdata para o formato esperado pela Cotação de Despacho.
     */
    _mapSale(raw, items = [], fiscal = null) {
        const totalNf = Number(fiscal?.vlrTotal || raw.totalNf || raw.vlrPago || raw.valorTotalLiquidoProduto || 0);
        const dataIso = raw.abertura || raw.data || raw.fechamento || new Date().toISOString();
        const dataFormatada = dataIso.split('T')[0];
        const horaEmissao = dataIso.includes('T') ? dataIso.split('T')[1].substring(0, 5) : '';

        // Número fiscal: extrai de fiscal/venda/{id} (nrNum) ou fallback
        let numeroFiscal = '';
        if (fiscal && fiscal.nrNum && Number(fiscal.nrNum) > 0) {
            numeroFiscal = String(fiscal.nrNum);
        } else if (raw.numeroNf || raw.nfe || raw.nrNf) {
            numeroFiscal = String(raw.numeroNf || raw.nfe || raw.nrNf);
        }

        // Cálculo de peso e volumes a partir dos itens (se houver)
        let totalPeso = Number(raw.peso || raw.pesoBruto || 0);
        let totalVolumes = Number(raw.volume || raw.volumes || raw.qtdeVolumes || 0);

        if (items.length > 0) {
            let somaPeso = 0;
            let somaQtde = 0;
            items.forEach(it => {
                const qtde = Number(it.qtde || 1);
                somaQtde += qtde;
                if (it.peso || it.pesoBruto || it.pesoLiquido) {
                    somaPeso += Number(it.peso || it.pesoBruto || it.pesoLiquido) * qtde;
                }
            });
            if (!totalPeso && somaPeso > 0) totalPeso = somaPeso;
            if (!totalVolumes && somaQtde > 0) totalVolumes = Math.max(1, Math.ceil(somaQtde / 5)); // estimativa se não houver
        }

        return {
            id:           String(raw.id || ''),
            numeroPedido: String(raw.id || ''),
            numeroNf:     numeroFiscal,
            chaveNfe:     fiscal?.chave || '',
            serieNfe:     fiscal?.serie || '1',
            dataEmissao:  dataFormatada,
            horaEmissao,
            clienteId:    String(raw.clienteId || ''),
            clienteNome:  (raw.clienteNome || '').toUpperCase().trim(),
            cpfCnpj:      (raw.cpfCnpj || '').replace(/\D/g, ''),
            telefone:     raw.clienteTelefone || raw.clienteCelular || '',
            valorTotal:   Number(totalNf.toFixed(2)),
            peso:         totalPeso > 0 ? Number(totalPeso.toFixed(3)) : null,
            volumes:      totalVolumes > 0 ? totalVolumes : null,
            observacoes:  (raw.msg || '').trim(),
            vendedor:     raw.atendenteId ? String(raw.atendenteId) : (raw.separadorNome || ''),
            status:       raw.status || 'finalizada',
            statusEntrega: raw.statusEntrega || '',
            itens:        items.map(it => ({
                id:        it.id || it.produtoId,
                descricao: it.descricaoProduto || '',
                codigoFab: it.codigoFab || '',
                qtde:      Number(it.qtde || 1),
                valor:     Number(it.valor || 0),
                un:        it.un || 'UN'
            })),
            _source:      'maxdata'
        };
    }

    /**
     * Sincroniza catálogo de produtos ativos do MaxData → Firestore.
     * Salva na coleção: tenants/${tenantId}/demanda/techbase/products
     * Permite busca por referência, código ERP, descrição e estoque.
     */
    async syncProducts(options = {}) {
        this._log('info', '🔄 Iniciando sincronização de produtos ativos MaxData...');
        const start = Date.now();

        try {
            if (typeof firebase === 'undefined' || !firebase.firestore) {
                throw new Error('Firebase Firestore não disponível.');
            }

            const db = firebase.firestore();
            const tenant = this.tenantId || 'centralpecas';
            const colPath = `tenants/${tenant}/demanda/techbase/products`;
            const headers = await this._authHeaders();

            const limit = Number(options.limit || 200);
            let page = Number(options.page || 1);
            let totalSaved = 0;
            let totalPages = null;
            let totalRecords = null;
            let errors = 0;
            const maxPages = options.maxPages || null;

            while (true) {
                const url = this._buildUrl('product', { page, limit, desativado: 'false' });
                this._log('info', `Buscando página ${page}${totalPages ? '/' + totalPages : ''} de produtos ativos...`);

                let resp;
                let retries = 0;
                while (retries < 2) {
                    try {
                        resp = await this._fetchWithAuth(url, {
                            method: 'GET',
                            headers,
                            signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined
                        });
                        if (resp.ok) break;
                    } catch (netErr) {
                        retries++;
                        if (retries >= 2) throw netErr;
                        await new Promise(r => setTimeout(r, 1000));
                    }
                }

                if (!resp || !resp.ok) {
                    throw new Error(`GET /product pág ${page}: HTTP ${resp ? resp.status : 'timeout'}`);
                }

                const data = await resp.json();
                const items = Array.isArray(data) ? data : (data.docs || data.data || data.results || data.items || []);

                if (totalPages === null) {
                    totalPages = data.pages || Math.ceil((data.total || 0) / limit) || 1;
                    totalRecords = data.total || items.length;
                    this._log('info', `Total encontrado: ${totalRecords} produtos ativos em ${totalPages} página(s).`);
                }

                if (!items.length) break;

                // Filtra e normaliza produtos ativos
                const mappedList = [];
                for (const raw of items) {
                    if (raw.desativado === true || raw.desativado === 'true') continue;

                    try {
                        const mapped = this._mapProduct(raw);
                        if (mapped && mapped.id) {
                            mappedList.push(mapped);
                        }
                    } catch (mapErr) {
                        errors++;
                    }
                }

                // Salva no Firestore em lotes (máximo 450 por batch)
                const chunks = this._chunk(mappedList, 450);
                for (const chunk of chunks) {
                    const batch = db.batch();
                    for (const prod of chunk) {
                        const docRef = db.collection(colPath).doc(String(prod.id));
                        batch.set(docRef, prod, { merge: true });
                    }
                    await batch.commit();
                    totalSaved += chunk.length;
                }

                this._log('info', `Página ${page}/${totalPages} processada (${totalSaved} produtos ativos salvos)...`);

                if (options.onProgress) {
                    try { options.onProgress(totalSaved, page, totalPages); } catch (_) {}
                }

                if (maxPages && page >= maxPages) break;
                if (totalPages && page >= totalPages) break;
                if (items.length < limit) break;
                page++;
            }

            const duration = ((Date.now() - start) / 1000).toFixed(2);
            this._log('success', `✅ Produtos MaxData: ${totalSaved} produtos ativos sincronizados (${duration}s)`);

            // Dispara evento para atualização de componentes
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('erp:products-synced', {
                    detail: { total: totalSaved, tenant, duration }
                }));
            }

            return { added: totalSaved, updated: 0, errors, total: totalSaved, duration };

        } catch (e) {
            this._log('error', `❌ Falha na sincronização de produtos: ${e.message}`);
            throw e;
        }
    }

    _extractCrossReferences(aplicacao, descricao, codigoFab, codigoOriginal, extras = []) {
        const cross = new Set();
        if (codigoFab) {
            const c = this._normalizeRef(codigoFab);
            if (c.length >= 3) cross.add(c);
        }
        if (codigoOriginal) {
            const c = this._normalizeRef(codigoOriginal);
            if (c.length >= 3) cross.add(c);
        }
        if (Array.isArray(extras)) {
            for (const item of extras) {
                if (item && typeof item === 'string') {
                    const c = this._normalizeRef(item);
                    if (c.length >= 3) cross.add(c);
                }
            }
        }

        const text = ((aplicacao || '') + ' ' + (descricao || '')).toUpperCase();
        const tokens = text.split(/[\s,;\/\+\|]+/);
        for (const tok of tokens) {
            const clean = this._normalizeRef(tok);
            // Codigos de pecas automotivas/agricolas tem ao menos 3 caracteres e possuem digitos
            if (clean.length >= 3 && /\d/.test(clean)) {
                cross.add(clean);
            }
        }
        return Array.from(cross);
    }

    _mapProduct(raw) {
        const code = (raw.codigoFab || raw.codigoOriginal || raw.referencia || '').trim();
        const key = this._normalizeRef(code);
        const desc = (raw.descricao || raw.descPdv || '').trim();
        const descNorm = desc.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        const aplicacao = (raw.aplicacao || '').trim();
        const aplicacaoNorm = aplicacao.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

        // Novos campos tecnicos de enriquecimento (planilha / ERP)
        const equipamento = (raw.equipamento || '').trim();
        const similarGenuino = (raw.similarGenuino || raw.similar_genuino || raw.refGenuino || raw.oem || '').trim();
        const similar1 = (raw.similar1 || raw.similares1 || raw.similar_1 || '').trim();
        const similar2 = (raw.similar2 || raw.similares2 || raw.similar_2 || '').trim();
        const similar3 = (raw.similar3 || raw.similares3 || raw.similar_3 || '').trim();
        const similar4 = (raw.similar4 || raw.similares4 || raw.similar_4 || '').trim();
        const refFornecedor = (raw.refFornecedor || raw.ref_fornecedor || raw.codigoFornecedor || '').trim();
        const fotoProduto = (raw.fotoProduto || raw.foto_produto || '').trim();
        const fonte = (raw.fonte || '').trim();
        const statusPesquisa = (raw.statusPesquisa || raw.status_pesquisa || '').trim();

        const referenciasCruzadas = this._extractCrossReferences(
            aplicacao, desc, code, raw.codigoOriginal,
            [similarGenuino, similar1, similar2, similar3, similar4, refFornecedor]
        );

        return {
            id:            raw.id,
            codigoErp:     String(raw.id || ''),
            erpProdutoId:  raw.id || null,
            referencia:    code.toUpperCase(),
            codigoFab:     code,
            codigoNorm:    key,
            codigoOriginal:(raw.codigoOriginal || '').trim(),
            referenciasCruzadas: referenciasCruzadas,
            descricao:     desc,
            descNorm:      descNorm,
            fabricante:    (raw.fabricante || raw.marca || '').toUpperCase().trim(),
            marca:         (raw.marca || raw.fabricante || '').toUpperCase().trim(),
            fabricanteId:  raw.fabricanteId || null,
            grupo:         (raw.grupo || '').trim(),
            subGrupo:      (raw.subGrupo || '').trim(),
            equipamento:   equipamento,
            similarGenuino:similarGenuino,
            similar1:      similar1,
            similar2:      similar2,
            similar3:      similar3,
            similar4:      similar4,
            refFornecedor: refFornecedor,
            fotoProduto:   fotoProduto,
            fonte:         fonte,
            statusPesquisa:statusPesquisa,
            estoque:           Number(raw.estoqueDisponivel ?? raw.disponivel ?? raw.estoque ?? 0),
            estoqueDisponivel: Number(raw.estoqueDisponivel ?? raw.disponivel ?? raw.estoque ?? 0),
            estoqueReservado:  (raw.estoqueReservado ?? raw.reservado ?? raw.qtReservada) != null ? Number(raw.estoqueReservado ?? raw.reservado ?? raw.qtReservada) : null,
            estoqueBloqueado:  (raw.estoqueBloqueado ?? raw.bloqueado ?? raw.qtBloqueada) != null ? Number(raw.estoqueBloqueado ?? raw.bloqueado ?? raw.qtBloqueada) : null,
            estoqueFilial:     Number(raw.estoqueDisponivel ?? raw.disponivel ?? raw.estoque ?? 0),
            estoqueTotal:      Number(raw.estoque ?? 0),
            preco:         Number(raw.valorVenda || raw.preco || 0),
            valorVenda:    Number(raw.valorVenda || 0),
            valorCusto:    Number(raw.valorCusto || 0),
            valorAtacado:  Number(raw.valorAtacado || 0),
            unidade:       (raw.un || raw.unidade || 'UN').toUpperCase().trim(),
            un:            (raw.un || raw.unidade || 'UN').toUpperCase().trim(),
            aplicacao:     aplicacao,
            aplicacaoNorm: aplicacaoNorm,
            localizador:   (raw.localizador || '').trim(),
            ativo:         !raw.desativado && raw.desativado !== true,
            desativado:    false,
            hasErpRecord:  true,
            origem:        'maxdata',
            _source:       'maxdata',
            updatedAt:     typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue 
                           ? firebase.firestore.FieldValue.serverTimestamp() 
                           : new Date().toISOString(),
            _syncedAt:     new Date().toISOString()
        };
    }

    _normalizeRef(ref) {
        return (ref || '').toUpperCase().replace(/[\s\-\.\/]/g, '');
    }
    async syncOrders()              { return this.fetchRecentSales(); }
    async syncNFs(filters = {})     { return this.fetchRecentSales(filters); }
    async confirmDispatch(nfData)   { this._log('info', 'confirmDispatch: fora de escopo.'); return { success: true }; }


    // ─────────────────────────────────────────────────────────
    //  HELPERS — Firestore + localStorage
    // ─────────────────────────────────────────────────────────

    async _saveFirestoreClients(clients) {
        try {
            if (typeof Utils !== 'undefined' && Utils.Cloud && Utils.Cloud.save) {
                await Utils.Cloud.save('clients', clients);
            } else {
                const db     = firebase.firestore();
                const chunks = this._chunk(clients, 500);
                for (const chunk of chunks) {
                    await db.collection(`tenants/${this.tenantId}/data`).doc('clients')
                        .set({ items: chunk, updatedAt: new Date().toISOString() }, { merge: true });
                }
            }
        } catch (e) { this._log('warning', `Aviso Firestore: ${e.message}`); }
    }

    _getLocalClients() {
        try {
            // Tenta sessionStorage primeiro (dados do ERP não persistem entre sessões — ok)
            const ss = sessionStorage.getItem('_erp_clients_maxdata');
            if (ss) return JSON.parse(ss);
            // Fallback para Utils.getStorage (localStorage com prefixo de tenant)
            if (typeof Utils !== 'undefined' && Utils.getStorage) return Utils.getStorage('clients') || [];
            const r = localStorage.getItem('clients');
            return r ? JSON.parse(r) : [];
        } catch { return []; }
    }

    _setLocalClients(clients) {
        try {
            // v3.22.17 FIX: Usa sessionStorage para evitar QuotaExceededError no localStorage.
            // Clientes do Maxdata (até 860+ registros) pesam vários KB e podem encher o quota.
            // sessionStorage é limpo automaticamente ao fechar o browser — sem problema de acúmulo.
            sessionStorage.setItem('_erp_clients_maxdata', JSON.stringify(clients));

            // Também tenta salvar em Utils (com catch para não travar se cheio)
            if (typeof Utils !== 'undefined' && Utils.saveRaw) {
                try { Utils.saveRaw('clients', JSON.stringify(clients)); } catch (_) { /* quota cheio — silencioso */ }
            }
        } catch (e) {
            this._log('warning', `Aviso ao salvar clientes localmente: ${e.message}`);
        }
    }

    _chunk(arr, size) {
        const r = [];
        for (let i = 0; i < arr.length; i += size) r.push(arr.slice(i, i + size));
        return r;
    }

    // ─────────────────────────────────────────────────────────
    //  NOVOS RECURSOS — MaxAPI Go v2.0 (Doc Outubro/2026)
    // ─────────────────────────────────────────────────────────

    /**
     * Marca uma Nota Fiscal de Entrada como conferida no MaxData (WMS Inbound).
     * Endpoint: PUT /v2/entry/{id}/markaschecked
     */
    async markEntryAsChecked(entryId, conferidorId) {
        if (!entryId) throw new Error('ID da entrada obrigatório.');
        const url = this._buildUrl(`entry/${entryId}/markaschecked`);
        this._log('info', `Marcando NF de entrada #${entryId} como conferida no MaxData...`);

        // Body oficial (API Doc): { conferidorId, pendente: false }
        const confId = Number(conferidorId || this.config.conferidorId || 0);
        const resp = await this._fetchWithAuth(url, { method: 'PUT', body: JSON.stringify({ conferidorId: confId, pendente: false }) });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.success === false) {
            throw new Error(`Falha ao marcar entrada como conferida (HTTP ${resp.status}): ${data.message || resp.statusText}`);
        }
        this._log('success', `✅ Entrada #${entryId} marcada como conferida no MaxData.`);
        return { success: true, entryId };
    }

    /**
     * Consulta produto diretamente pelo código de barras (EAN-13, DUN-14, etc.).
     * Endpoint: GET /v2/product/ean?ean={ean} ou POST /v2/product/ean
     */
    async getProductByEan(ean) {
        if (!ean) return null;
        const cleanEan = String(ean).trim();
        const headers = await this._authHeaders();

        try {
            const url = this._buildUrl('product/ean', { ean: cleanEan });
            let resp = await this._fetchWithAuth(url, { method: 'GET', headers });

            if (!resp.ok && resp.status === 405) {
                const postUrl = this._buildUrl('product/ean');
                resp = await this._fetchWithAuth(postUrl, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ ean: cleanEan })
                });
            }

            if (resp.ok) {
                const prod = await resp.json();
                return this._mapProduct(prod);
            }
            return null;
        } catch (e) {
            this._log('warning', `Consulta de produto por EAN (${cleanEan}) falhou: ${e.message}`);
            return null;
        }
    }

    /**
     * Lista cargas ativas para expedição e despacho logístico.
     * Endpoint: GET /v2/carga
     */
    async listLoads(params = {}) {
        const headers = await this._authHeaders();
        const url = this._buildUrl('carga', params);
        const resp = await this._fetchWithAuth(url, { method: 'GET', headers });
        if (!resp.ok) throw new Error(`Falha ao consultar cargas (HTTP ${resp.status})`);
        const data = await resp.json();
        return Array.isArray(data) ? data : (data.docs || data.data || []);
    }

    /**
     * Obtém detalhes e itens de uma carga logística específica.
     * Endpoint: GET /v2/carga/{id} e GET /v2/carga/{id}/itens
     */
    async getLoadDetails(loadId) {
        if (!loadId) throw new Error('ID da carga obrigatório.');
        const headers = await this._authHeaders();
        const [cargaResp, itensResp] = await Promise.all([
            this._fetchWithAuth(this._buildUrl(`carga/${loadId}`), { method: 'GET', headers }),
            this._fetchWithAuth(this._buildUrl(`carga/${loadId}/itens`), { method: 'GET', headers }).catch(() => null)
        ]);

        if (!cargaResp.ok) throw new Error(`Carga #${loadId} não encontrada`);
        const carga = await cargaResp.json();
        const itens = itensResp && itensResp.ok ? await itensResp.json() : [];
        return {
            ...carga,
            itens: Array.isArray(itens) ? itens : (itens.docs || itens.data || [])
        };
    }

    /**
     * Registra ajuste de inventário ou avaria diretamente no estoque do MaxData.
     * Endpoints: POST /v2/adjustmentstock -> POST /v2/adjustmentstock/items -> POST /v2/adjustmentstock/conclude
     */
    async createStockAdjustment({ usuarioId = 0, motivo = 'Inventário WMS', itens = [] }) {
        if (!itens || !itens.length) throw new Error('Nenhum item informado para ajuste de estoque.');
        const headers = await this._authHeaders();

        const createUrl = this._buildUrl('adjustmentstock');
        const headResp = await this._fetchWithAuth(createUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({ usuarioId, motivo, data: new Date().toISOString() })
        });
        if (!headResp.ok) throw new Error(`Falha ao criar cabeçalho de ajuste (HTTP ${headResp.status})`);
        const headData = await headResp.json();
        const adjustmentId = headData.id || headData.adjustmentStockId;

        const itemsUrl = this._buildUrl('adjustmentstock/items');
        const itemsPayload = itens.map(it => ({
            adjustmentStockId: adjustmentId,
            produtoId: it.produtoId || it.id,
            qtdeAjuste: Number(it.qtdeAjuste || it.quantidade),
            tipo: it.tipo || (Number(it.qtdeAjuste) >= 0 ? 'ENTRADA' : 'SAIDA'),
            motivo: it.motivo || motivo
        }));

        const itemsResp = await this._fetchWithAuth(itemsUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(itemsPayload)
        });
        if (!itemsResp.ok) throw new Error(`Falha ao inserir itens do ajuste (HTTP ${itemsResp.status})`);

        const concludeUrl = this._buildUrl('adjustmentstock/conclude');
        await this._fetchWithAuth(concludeUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({ id: adjustmentId })
        }).catch(() => {});

        this._log('success', `✅ Ajuste de estoque #${adjustmentId} concluído no MaxData com ${itens.length} item(ns).`);
        return { success: true, adjustmentId, totalItens: itens.length };
    }

    // ─────────────────────────────────────────────────────────
    //  LOG
    // ─────────────────────────────────────────────────────────

    _log(type, message, details = null) {
        const prefix = `[MaxDataAdapter:${this.tenantId || '?'}]`;
        if (type === 'error')        console.error(prefix, message, details || '');
        else if (type === 'warning') console.warn(prefix,  message, details || '');
        else                         console.log(prefix,   message, details || '');

        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('erp:log', {
                detail: { type, message, details, tenant: this.tenantId, provider: 'maxdata' }
            }));
        }
    }
}

if (typeof window !== 'undefined') {
    window.MaxDataAdapter = MaxDataAdapter;
}
