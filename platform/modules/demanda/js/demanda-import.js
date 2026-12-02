/**
 * demanda-import.js — Motor de Importação Multimodal
 * ====================================================
 * Processa entrada de dados vindos de:
 *   - Texto colado (WhatsApp, email, texto livre)
 *   - Excel / CSV (via SheetJS)
 *   - Grade manual linha a linha
 *
 * Fase 2 (futuro): PDF (PDF.js), Imagem/OCR (Tesseract.js)
 *
 * Retorna sempre um array normalizado de ItemProvisório:
 * { refOriginal, descOriginal, qtdeSolicitada, obs, incerteza }
 *
 * Parreira Sistemas — Módulo de Inteligência de Demanda v1.0.0
 */

const DemandaImport = (() => {

    // Palavras e padrões que indicam linha de cabeçalho / rodapé / ruído em documentos e notas
    const NOISE_LINE_PATTERNS = [
        /c\.?n\.?p\.?j/i,
        /c\.?p\.?f/i,
        /insc\.?\s*estadual/i,
        /i\.?e\.?\s*:/i,
        /telefone/i,
        /fone\s*:/i,
        /endere[cç]o/i,
        /bairro/i,
        /fazenda/i,
        /estrada/i,
        /zona\s*rural/i,
        /cliente\s*:/i,
        /vendedor/i,
        /opera[cç][aã]o/i,
        /local\s*de\s*venda/i,
        /data\s*abert/i,
        /data\s*:/i,
        /or[cç]amento/i,
        /\b\d+[ªºa]?\s*via\b/i,
        /condi[cç][aã]o\s*de\s*pagamento/i,
        /boleto/i,
        /servi[cç]os\s*:/i,
        /frete\s*:/i,
        /outras\s*despesas/i,
        /total\s*de\s*itens/i,
        /total\s*geral/i,
        /nro\s*itens/i,
        /p[aá]g\s*:\s*\d+/i,
        /pe[cç]as\s*e\s*insumos/i,
        /filial\s*\d+/i,
        /agricola\s*ltda/i,
        /^produto\s+descri/i,
        /^tipo\s+cod/i,
        /^item\s+c[oó]digo/i,
        /pre[cç]o\s*unit/i,
        /pre[cç]o\s*bruto/i,
        /\b(?:orc|or[cç]amento)\s*[\d.]+/i,
        /\bfernando\b/i,
        /\b\d+\s+venda\b/i,
        /\bn[uú]mero\s+vendedor/i,
        /\bcod\.?\s*int\.?/i,
        /\bdescri[cç][aã]o\s+marca\s+local/i,
        /n\.?\s*itens/i,
        /tt\.?\s*itens/i,
        /desconto\s*:/i,
        /^total\b/i,
        /total\s*:/i,
        /observa[cç][oõ]es/i,
        /notas\s*:/i,
        /p[aá]gina\s*\d+/i,
        /vedada\s+a\s+autentica/i,
        /tipo\s+retirada/i,
        /identifica[cç][aã]o\s+do\s+destinat/i,
        /fantasia\s*:/i,
        /documento\s+fiscal/i,
        /\bmais\s+mangueira/i,
        /\bman\s+queira/i,
        /^\d+,\d{2}\s+(?:cliente|total)/i,
        /^(cod\.?\s*item|denominação|denomina|quantidade|qtde?|referencia|descrição|descri|titulo|título|peças|pecas|trator|produto|marca|obs|n[°º]|item|ref|seq|#|un|und|unid\.?)$/i
    ];

    // Padrões de conversa informal e saudações comuns em WhatsApp / mensagens
    const CONVERSATION_NOISE_PATTERNS = [
        /^(bom dia|boa tarde|boa noite|ola|olá|opa|fala|blz|oi|e ai|e aí)\b/i,
        /\b(cota\s+pra\s+mim|cota\s+a[ií]|or[cç]a\s+a[ií]|or[cç]a\s+pra\s+mim|v[eê]\s+se\s+tem|tem\s+a[ií]|tem\s+em\s+estoque|tem\s+dispon[ií]vel|tem\s+pronta\s+entrega|qual\s+o\s+pre[cç]o|qual\s+o\s+valor|quanto\s+custa|quanto\s+t[aá]|consegue\s+desconto|manda\s+o\s+or[cç]amento|manda\s+a\s+cota[cç][aã]o|segue\s+a\s+lista|segue\s+os\s+itens|segue\s+cota[cç][aã]o|segue\s+pedido|preciso\s+dessas\s+pe[cç]as|preciso\s+desses\s+itens|d[aá]\s+uma\s+olhada)\b/i,
        /^(obrigad[oa]|obg|valeu|vlw|agrade[cç]o|aguardo|aguardo\s+retorno|fico\s+no\s+aguardo|abra[cç]o|tks|thanks|fechou|perfeito|combinado|ok)\b/i,
        /\b(criptografia\s+de\s+ponta\s+a\s+ponta|mensagem\s+apagada|mensagem\s+exclu[ií]da|arquivo\s+de\s+m[ií]dia\s+oculto|m[ií]dia\s+ocult[ao]|figurinha|sticker|chamada\s+de\s+voz|chamada\s+de\s+v[ií]deo|audio\s+oculto|[aá]udio\s+oculto)\b/i,
        /^(aten[cç][aã]o|aviso|nota|importante)\b/i
    ];

    /**
     * Remove prefixos e cabeçalhos automáticos de cópia de conversas do WhatsApp Web / Mobile.
     * Ex: "[13:57, 08/10/2026] Carlos Central Peças: Rolamento 6028 2rsc3" -> "Rolamento 6028 2rsc3"
     * Ex: "08/10/2026, 13:57 - Carlos: 67048/10" -> "67048/10"
     */
    function _cleanWhatsAppPrefix(linha) {
        if (!linha) return '';
        let s = linha.trim();
        // [13:57, 08/10/2026] Nome:
        s = s.replace(/^\[\s*\d{1,2}:\d{2}(?::\d{2})?\s*,\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*\]\s*[^:\n]+:?\s*/i, '');
        // [08/10/2026, 13:57:12] Nome:
        s = s.replace(/^\[\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*,\s*\d{1,2}:\d{2}(?::\d{2})?\s*\]\s*[^:\n]+:?\s*/i, '');
        // 08/10/2026, 13:57 - Nome:
        s = s.replace(/^\d{1,2}\/\d{1,2}\/\d{2,4}\s*,?\s*\d{1,2}:\d{2}(?::\d{2})?\s*-\s*[^:\n]+:?\s*/i, '');
        // 13:57 - Nome: ou [13:57] Nome:
        s = s.replace(/^(?:\[\d{1,2}:\d{2}(?::\d{2})?\]|\d{1,2}:\d{2}(?::\d{2})?\s*-)\s*[^:\n]+:?\s*/i, '');
        // ~ Nome:
        s = s.replace(/^~\s*[^:\n]+:?\s*/, '');
        // Linha isolada que é apenas nome de contato com dois pontos: "Carlos Central Peças:"
        s = s.replace(/^[\w\s\u00C0-\u00FF.\-_]{3,40}:\s*$/, '');
        return s.trim();
    }

    // Padrões de centro de custo ou linhas de puro ruído
    function _isNoiseLine(s) {
        if (!s) return true;
        s = s.trim();
        if (s.length < 2) return true;
        if (/^\.?\d{1,3}$/.test(s)) return true; // números isolados curtos tipo 1, 2, 99
        if (/^[.:,]?\d+([.,]\d+)+$/.test(s) && s.length <= 12) return true; // números isolados tipo preço
        if (/^\.+$/.test(s)) return true; // ponto isolado
        if (/^(geral|geral-|37\s*inga|59\s*sw|56\s*cont\s*star|50\s*solus)$/i.test(s)) return true; // marcas isoladas
        if (/^[0-9][a-z][0-9]{2}$/i.test(s)) return true; // locais de prateleira isolados (ex: 1D03, 2A00; números puros como 1423 não são ruído)

        for (let i = 0; i < NOISE_LINE_PATTERNS.length; i++) {
            if (NOISE_LINE_PATTERNS[i].test(s)) return true;
        }
        for (let i = 0; i < CONVERSATION_NOISE_PATTERNS.length; i++) {
            if (CONVERSATION_NOISE_PATTERNS[i].test(s)) return true;
        }
        return false;
    }


    /**
     * Converte strings numéricas em formato brasileiro de moeda para float.
     * Trata "1.250,50", "23,340", "8.010" (OCR de 8,010), "28,50", "0,00".
     */
    function _parseMoedaBR(s) {
        if (!s) return null;
        let c = String(s).trim();
        c = c.replace(/^[R$\s]+/, '').trim();
        if (c.indexOf(',') >= 0) {
            // Tem vírgula: formato brasileiro padrão (ex: "1.400,40", "23,340")
            c = c.replace(/\./g, '').replace(',', '.');
        } else if (/^\d+\.\d{3}$/.test(c)) {
            // Caso de OCR onde vírgula com 3 casas decimais virou ponto (ex: "8.010" -> 8.01)
            // Mantém o ponto como separador decimal
        } else if (/^\d+\.\d{1,2}$/.test(c)) {
            // Decimal padrão com ponto (ex: 8.01, 15.5)
        } else {
            c = c.replace(/\./g, '');
        }
        const v = parseFloat(c);
        return (!isNaN(v) && v > 0 && v < 500000) ? Math.round(v * 100) / 100 : null;
    }

    /**
     * Motor Universal de Tabela por Cabeçalho Dinâmico.
     * Inspeciona linhas cruas (sem perdas por filtros de ruído) buscando linha de cabeçalho
     * com nomes de colunas: Produto, Descrição, Marca, Local, Referência, Un, Quant, Preço.
     * Suporta perfeitamente:
     *   - Romaneios/Separações de Balcão (ex: J.A. Agrícola Fernando) com colunas Descrição | Marca | Local | Referência
     *   - Orçamentos de Concorrentes com preços (ex: J.A. Agrícola Andrei) com colunas Produto | Descrição | Un | Quant | Preço
     */
    function _parseTableWithHeader(text) {
        if (!text) return [];
        const rawLines = text
            .split(/[\n\r]+/)
            .map(l => _cleanWhatsAppPrefix(l).trim())
            .filter(l => l.length > 0);

        // 1. Extração preventiva de metadados do cabeçalho do documento (antes de qualquer filtro)
        let detectedConcorrente = '';
        let detectedCliente = '';
        let detectedOrcamento = '';

        const mCli = text.match(/cliente\s*:\s*(?:\d+\s*-?\s*)?([A-Za-zÀ-ÿ\s]{4,40})/i);
        if (mCli) detectedCliente = mCli[1].trim();

        const mOrc = text.match(/(?:or[cç]amento|orc|cod\.?\s*int\.?)\s*:\s*(?:orc\s*)?([0-9.]+)/i);
        if (mOrc) detectedOrcamento = mOrc[1].trim();

        // 2. Localiza linha de cabeçalho da tabela
        let headerIdx = -1;
        let colMap = {};

        for (let idx = 0; idx < rawLines.length; idx++) {
            const l = rawLines[idx];
            let parts = l.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
            // Suporte para quando o cabeçalho vier separado por espaço simples (copiado de chat ou sem tab)
            if (parts.length <= 1 && /\bdescri[cç][aã]o\b/i.test(l) && /\b(marca|local|refer[eê]ncia)\b/i.test(l)) {
                parts = l.split(/\s+/).map(p => p.trim()).filter(Boolean);
            }
            let matches = 0;
            const mapping = {};
            for (let pIdx = 0; pIdx < parts.length; pIdx++) {
                const pClean = parts[pIdx].toLowerCase();
                if (/^item/i.test(pClean)) mapping.item = pIdx;
                if (/^(produto|c[oó]d(?:igo)?|c[oó]d\.?\s*int\.?)$/i.test(pClean)) { mapping.produto = pIdx; matches++; }
                else if (/^(descri[cç][aã]o|denomina[cç][aã]o|item|denomina)$/i.test(pClean)) { mapping.descricao = pIdx; matches++; }
                else if (/^(marca|fabricante)$/i.test(pClean)) { mapping.marca = pIdx; matches++; }
                else if (/^(local|loc|box)$/i.test(pClean)) { mapping.local = pIdx; matches++; }
                else if (/^(refer[eê]ncia|ref\.?)$/i.test(pClean)) { mapping.referencia = pIdx; matches++; }
                else if (/^(un|und|unid\.?)$/i.test(pClean)) { mapping.un = pIdx; matches++; }
                else if (/^(quant\.?|quantidade|qtde?|qtd)$/i.test(pClean)) { mapping.qtde = pIdx; matches++; }
                else if (/^(pre[cç]o\s*unit\.?|unit[aá]rio|vlr\.?\s*unit\.?)$/i.test(pClean)) { mapping.preco_unit = pIdx; matches++; }
                else if (/^(pre[cç]o\s*bruto|total|subtotal)$/i.test(pClean)) { mapping.preco_total = pIdx; matches++; }
                else {
                    // Cabeçalhos compostos de ERPs (ex.: "Item Cód. Fab Descrição Produto", "Qtde.", "P. Unit.")
                    if (/^item\b/i.test(pClean)) { mapping.item = pIdx; }
                    if (/c[oó]d(?:igo)?\.?(\s*(fab|f[aá]brica|int|prod)\.?)?(\s|$)/i.test(pClean) && mapping.produto === undefined) { mapping.produto = pIdx; matches++; }
                    if (/\bdescri[cç][aã]o\b/i.test(pClean) && mapping.descricao === undefined) { mapping.descricao = pIdx; matches++; }
                    if (/^(quant|qtde?|qtd)\.?$/i.test(pClean) && mapping.qtde === undefined) { mapping.qtde = pIdx; matches++; }
                    if (/^(p\.?\s*unit\.?|pre[cç]o\s*unit[aá]rio|vl\.?\s*unit\.?)$/i.test(pClean) && mapping.preco_unit === undefined) { mapping.preco_unit = pIdx; matches++; }
                }
            }
            if (matches >= 2 && (mapping.descricao !== undefined || mapping.referencia !== undefined || mapping.produto !== undefined)) {
                headerIdx = idx;
                colMap = mapping;
                break;
            }
        }

        if (headerIdx === -1) return [];

        // Detecta se é Romaneio/Separação de Balcão (tem Referência e Descrição, mas NÃO tem coluna de Quantidade explícita)
        const isPickingSlip = (colMap.referencia !== undefined && colMap.descricao !== undefined && colMap.qtde === undefined);
        const items = [];

        let ultimoFoiItem = false;
        for (let r = headerIdx + 1; r < rawLines.length; r++) {
            const rowLine = rawLines[r];
            const anteriorFoiItem = ultimoFoiItem;
            ultimoFoiItem = false;
            // Fim da tabela (rodapé do orçamento): nada abaixo daqui é item
            if (/^(n\.?\s*itens|nro\.?\s*itens|observa[cç][oõ]es|notas\s*:|desconto\s*:|ao\s+emitir|outras\s+informa[cç])/i.test(rowLine)) break;
            // Ignora rodapés / totais / mensagens do ERP e cabeçalhos residuais
            if (/^(frete|outras\s*despesas|total|nro\s*itens|condi[cç][aã]o|servi[cç]os|p[aá]g|balcao|tipo\s+cod|orc\s+[\d.]+|\d+\s+fernando|10\s+venda)\b/i.test(rowLine)) continue;
            if (/^[\d\s.,\-]+$/.test(rowLine) && rowLine.length < 8) continue;
            // Cabeçalho/rodapé repetido em PDFs de várias páginas e linhas de totais (não são itens)
            if (/^(pedido\s+de\s+(compra|cota[cç][aã]o)\s*n|or[cç]amento\s*n[ºo°.]|gerado\s+em|cnpj\b|inscri[cç][aã]o\s+estadual|itens\s+do\s+pedido|item\s+c[oó]d|rodovia\b|endere[cç]o\s*:|telefone|fone\s*:|e-?mail\s*:|d\s+e\s+s\s+c|ipi\s*:|icms\s*:)/i.test(rowLine) ||
                /p[aá]gina\s+\d+\s*(de|\/)\s*\d+/i.test(rowLine) ||
                (/descri[cç]/i.test(rowLine) && /(qtd|quant)/i.test(rowLine))) { ultimoFoiItem = false; continue; }

            let partsRow = rowLine.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
            if (partsRow.length === 0) continue;
            if (/^0[,.]00$/.test(partsRow[0]) || /^(outras\s*despesas|frete|total\b|servi[cç]os)/i.test(partsRow[0])) continue;
            if (partsRow.some(p => /^(outras\s*despesas|frete\s*:|total\s*geral|nro\s*itens)/i.test(p))) continue;

            let desc = '', ref = '', qtde = 1, preco = null, marca = '', local = '';

            if (isPickingSlip) {
                // Separação de Balcão / Picking (ex: J.A. Agrícola):
                // Estrutura das colunas: Descrição [Marca] [Local] [Referência]
                const locPattern = /\b([0-9][A-Za-z][0-9]{2})\b/;

                // Caso especial: linha veio com espaço simples (sem \t), localiza pelo padrão de local
                if (partsRow.length === 1 && locPattern.test(rowLine)) {
                    const mLoc = rowLine.match(locPattern);
                    if (mLoc) {
                        const locIdx = rowLine.lastIndexOf(mLoc[0]);
                        const beforeLoc = rowLine.slice(0, locIdx).trim();
                        const afterLoc = rowLine.slice(locIdx + mLoc[0].length).trim();
                        ref = afterLoc;
                        local = mLoc[0];
                        const mMarca = beforeLoc.match(/\b(GERAL-?|37\s*INGA|59\s*SW|56\s*CONT\s*STAR|50\s*SOLUS)\b/i);
                        if (mMarca) {
                            desc = beforeLoc.slice(0, mMarca.index).trim();
                            marca = mMarca[0];
                        } else {
                            desc = beforeLoc;
                        }
                    }
                } else if (partsRow.length >= 2) {
                    desc = partsRow[0];
                    const lastTok = partsRow[partsRow.length - 1];
                    const isLastLocal = /^[0-9][A-Za-z][0-9]{2}$/.test(lastTok);

                    if (isLastLocal) {
                        // Último token é local (ex: 2A00), linha sem código de referência explícito
                        ref = '';
                        local = lastTok;
                        if (partsRow.length >= 3) marca = partsRow[1];
                    } else {
                        ref = lastTok;
                        if (partsRow.length >= 4) {
                            local = partsRow[partsRow.length - 2];
                            marca = partsRow[1];
                        } else if (partsRow.length === 3) {
                            local = partsRow[1];
                        }
                    }
                }

                // Se não veio coluna explícita de referência, extrai código da própria descrição se houver
                if (!ref) {
                    const mCode = desc.match(/\b([A-Z]{1,4}\d{4,}|\d{5,}[A-Z\d\-_]*)\b/);
                    ref = mCode ? mCode[1] : desc;
                }
            } else {
                // Layout com Produto / Quantidade / Preço (Orçamento / Pedido de ERP)
                const UN_RE = /^(UN|UND|UNID[A-Z]{0,4}|PC|PÇ|PEC|PCS|PE[CÇ]AS?|CX|CAIXAS?|JG|JOGOS?|PAR|PARES|M|MT|MTS|METROS?|KG|KGS|LT|LITROS?|CJ|KIT|KITS|RL|ROLOS?|FD|GL|TB|BARRAS?)$/i;
                const isNum = (s) => /^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+([.,]\d+)?$/.test(String(s || '').trim());
                const QTD_UN_RE = /^(\d[\d.,]*)\s*(UN|UND|UNID[A-Z]{0,4}|PC|PÇ|PEC|PCS|PE[CÇ]AS?|CX|CAIXAS?|JG|JOGOS?|PAR|PARES|MT|MTS|METROS?|KG|KGS|LT|LITROS?|CJ|KIT|KITS|RL|ROLOS?|FD|GL|TB|BARRAS?)$/i;
                const isQtdUn = (s) => QTD_UN_RE.test(String(s || '').trim());
                const toQtde = (s) => {
                    let c = String(s || '').trim().replace(/\s*[A-ZÇ]+$/i, '');
                    if (c.indexOf(',') >= 0) c = c.replace(/\./g, '').replace(',', '.');
                    else if (!/^\d+\.\d{1,2}$/.test(c)) c = c.replace(/\./g, '');
                    return Math.round(parseFloat(c)) || 1;
                };
                const separarCodDesc = (s) => {
                    const m = String(s || '').match(/^([A-Z0-9][A-Z0-9.\-\/+*]{2,})\s+(.+)$/i);
                    return (m && /\d/.test(m[1]) && !/^\d+[.,]\d+$/.test(m[1])) ? [m[1], m[2]] : null;
                };

                // Remove o número sequencial do item (coluna "Item") quando vier antes do código
                if (partsRow.length >= 3 && /^\d{1,4}$/.test(partsRow[0]) &&
                    (colMap.item !== undefined || (/\d/.test(partsRow[1]) && /^[A-Z0-9][A-Z0-9.\-\/]*$/i.test(partsRow[1])))) {
                    partsRow = partsRow.slice(1);
                }

                // Localiza a coluna de unidade (UN, PC, PEC...) seguida da quantidade
                let unIdx = -1;
                for (let u = 1; u < partsRow.length; u++) {
                    if (UN_RE.test(partsRow[u]) && u + 1 < partsRow.length && isNum(partsRow[u + 1])) { unIdx = u; break; }
                }
                const nums = partsRow.slice(1).filter(s => isNum(s) || isQtdUn(s));

                // Linha sem unidade e sem números = continuação da descrição / prateleira / referência cruzada / lixo de OCR
                if (colMap.qtde !== undefined && unIdx === -1 && nums.length === 0) {
                    if (anteriorFoiItem && items.length > 0 && !/^(prateleira|local|endere[cç]o)\b/i.test(rowLine) && !/:\s*$/.test(rowLine) && rowLine.length <= 60) {
                        const ultimo = items[items.length - 1];
                        ultimo.descOriginal = (ultimo.descOriginal + ' ' + partsRow.join(' ')).toUpperCase().trim();
                        ultimoFoiItem = true;
                    }
                    continue;
                }
                if (partsRow.length < 2 && unIdx === -1) continue;

                if (unIdx !== -1) {
                    const entre = partsRow.slice(1, unIdx); // colunas entre o código e a unidade
                    if (colMap.marca !== undefined && entre.length >= 2) {
                        ref = partsRow[0]; desc = entre.slice(0, -1).join(' '); marca = entre[entre.length - 1];
                    } else if (colMap.marca !== undefined && entre.length === 1) {
                        // Código longo invadiu a coluna de descrição: "GE30KPPB3+COL ROLAMENTO..." | MARCA
                        const sp = separarCodDesc(partsRow[0]);
                        ref = sp ? sp[0] : partsRow[0]; desc = sp ? sp[1] : partsRow[0]; marca = entre[0];
                    } else if (entre.length >= 1) {
                        ref = partsRow[0]; desc = entre.join(' ');
                    } else {
                        const sp = separarCodDesc(partsRow[0]);
                        ref = sp ? sp[0] : partsRow[0]; desc = sp ? sp[1] : partsRow[0];
                    }
                    qtde = toQtde(partsRow[unIdx + 1]);
                    if (unIdx + 2 < partsRow.length) {
                        const pv = _parseMoedaBR(partsRow[unIdx + 2]);
                        if (pv > 0) preco = pv;
                    }
                } else {
                    // Sem coluna UN legível: código | descrição | 1º número = Qtde | 2º = Preço unitário
                    ref = partsRow[0];
                    desc = partsRow[1] && !isNum(partsRow[1]) ? partsRow[1] : '';
                    if (!desc) {
                        const sp = separarCodDesc(partsRow[0]);
                        if (sp) { ref = sp[0]; desc = sp[1]; }
                    }
                    const numsQ = partsRow.slice(desc && partsRow[1] === desc ? 2 : 1).filter(s => isNum(s) || isQtdUn(s));
                    // Quantidade com unidade colada ("15,00 UN") tem prioridade como Qtde
                    const qtdUn = numsQ.find(isQtdUn);
                    if (qtdUn) qtde = toQtde(qtdUn);
                    else if (numsQ.length > 0) qtde = toQtde(numsQ[0]);
                    const numsP = numsQ.filter(s => s !== qtdUn && isNum(s));
                    if (colMap.preco_unit !== undefined && (qtdUn ? numsP.length > 0 : numsP.length > 1)) {
                        const pv = _parseMoedaBR(qtdUn ? numsP[0] : numsP[1]);
                        if (pv > 0) preco = pv;
                    }
                }
            }

            if (!desc && ref) desc = ref;
            if (!ref && desc) ref = desc;
            if (/^(frete|outras\s*despesas|total|nro\s*itens)\b/i.test(desc)) continue;

            const obsArr = [];
            if (marca && marca.toUpperCase() !== 'GERAL') obsArr.push('Marca: ' + marca);
            if (local) obsArr.push('Local: ' + local);
            if (preco) obsArr.push('Preço conc.: R$ ' + preco.toFixed(2).replace('.', ','));

            items.push({
                refOriginal: ref.toUpperCase(),
                descOriginal: desc.toUpperCase(),
                qtdeSolicitada: Math.max(1, qtde),
                precoConcorrente: preco,
                obs: obsArr.join(' | '),
                incerteza: false,
                _metaConcorrente: detectedConcorrente || null,
                _metaCliente: detectedCliente || null,
                _metaOrcamento: detectedOrcamento || null
            });
            ultimoFoiItem = true;
        }
        return items;
    }

    function parseText(text) {
        if (!text || !text.trim()) return [];

        // 1. Tenta primeiro motor universal por cabeçalho (Romaneios, Separações e Orçamentos com colunas)
        const tableHeaderItens = _parseTableWithHeader(text);
        if (tableHeaderItens.length > 0) {
            return tableHeaderItens;
        }

        const linhas = text
            .split(/[\n\r]+/)
            .map(l => _cleanWhatsAppPrefix(l))
            .map(l => l.trim())
            .filter(l => l.length > 1 && !_isNoiseLine(l));

        // 2. Tenta interpretar como tabela sem cabeçalho explícito (colunas tabuladas / Formato A / Formato B)
        const tableItens = _tryParseTableLines(linhas);
        if (tableItens.length > 0) return tableItens;

        // 3. Fallback: processa linha a linha (WhatsApp, texto livre)
        const itens = [];
        for (const linha of linhas) {
            const item = _parseLinha(linha);
            if (item) itens.push(item);
        }

        if (itens.length === 0 && text.trim() && !_isNoiseLine(_cleanWhatsAppPrefix(text.trim()))) {
            const cleanT = _cleanWhatsAppPrefix(text.trim());
            itens.push({ refOriginal: '', descOriginal: cleanT, qtdeSolicitada: 1, obs: '', incerteza: true });
        }

        return itens;
    }

    /**
     * Tenta interpretar linhas como tabela com colunas (Código | Descrição | Qtde).
     * Suporta:
     *   0) Linhas com colunas tabuladas (\t) ou múltiplos espaços (\s{2,}) vindas de OCR/PDF
     *   A) Uma linha por registro com formato "COD DESC NUM": "DZ126340 Junta 1"
     *   B) Linhas alternadas Código / Descrição / Qtde
     */
    function _tryParseTableLines(linhas) {
        // Tenta detectar cabeçalho de concorrente ou cliente nas linhas do documento
        let detectedConcorrente = '';
        let detectedCliente = '';
        let detectedOrcamento = '';

        for (const l of linhas) {
            const mCli = l.match(/cliente\s*:\s*(?:\d+\s+)?([A-Za-zÀ-ÿ\s]{4,40})/i);
            if (mCli && !detectedCliente) {
                detectedCliente = mCli[1].trim();
            }
            const mOrc = l.match(/or[cç]amento\s*:\s*(?:orc\s*)?([0-9.]+)/i);
            if (mOrc && !detectedOrcamento) {
                detectedOrcamento = mOrc[1].trim();
            }
        }

        // ─── Formato 0: Tabela com colunas tabuladas (\t) ou múltiplos espaços ───
        // Pré-varredura: detecta se cabeçalho ou linhas superiores contêm quantidade/preço soltos (deslocamento OCR)
        let prePreco = null;
        let preQtde = null;
        for (let idx = 0; idx < Math.min(30, linhas.length); idx++) {
            const pl = linhas[idx];
            if (/(?:c[oó]d|item|un\b|p\.\s*unit)/i.test(pl)) {
                const partsPre = pl.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
                for (let pi = 0; pi < partsPre.length; pi++) {
                    if (/^(UN|PC|PÇ|CX|UND|JG|PAR|M|UNI)$/i.test(partsPre[pi]) && pi + 1 < partsPre.length) {
                        const mq = partsPre[pi + 1].match(/^(\d+(?:[.,]\d+)?)$/);
                        if (mq && !preQtde) preQtde = Math.round(parseFloat(mq[1].replace(',', '.')));
                    }
                    if (/^\d+,\d{2,5}$/.test(partsPre[pi]) && !prePreco) {
                        const pv = _parseMoedaBR(partsPre[pi]);
                        if (pv && pv > 0) prePreco = pv;
                    }
                }
            }
        }

        const tabRows = [];
        for (const l of linhas) {
            if (_isNoiseLine(l)) continue;
            const parts = l.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
            if (parts.length < 2) continue;

            let pOffset = 0;
            // Se primeiro token é número de item (ex: 1, 2, 7, 8, 10) e segundo token é código da peça:
            if (/^\d{1,3}$/.test(parts[0]) && parts.length >= 3 && _isPartCode(parts[1])) {
                pOffset = 1;
            } else if (!_isPartCode(parts[0])) {
                continue;
            }

            const ref = parts[pOffset].toUpperCase();
            const desc = (pOffset + 1 < parts.length) ? parts[pOffset + 1] : ref;
            let qtde = 1;
            let qIdx = -1;
            for (let idx = pOffset + 2; idx < parts.length; idx++) {
                const p = parts[idx];
                // Quantidade após unidade
                if (/^(UN|PC|PÇ|CX|UND|JG|PAR|M|UNI)$/i.test(p) && idx + 1 < parts.length) {
                    const mq = parts[idx + 1].match(/^(\d+(?:[.,]\d+)?)$/);
                    if (mq) {
                        qtde = Math.round(parseFloat(mq[1].replace(',', '.'))) || 1;
                        qIdx = idx + 1;
                        break;
                    }
                }
                // Quantidade com zeros ou formato inteiro
                const mq2 = p.match(/^(\d+(?:\.0+|\.0000)?)$/);
                if (mq2) {
                    const qv = parseFloat(mq2[1]);
                    if (qv > 0 && qv < 10000) {
                        qtde = Math.round(qv) || 1;
                        qIdx = idx;
                        break;
                    }
                }
            }

            // Tenta extrair preço unitário do concorrente se houver valor monetário após a quantidade
            let precoConcorrente = null;
            if (qIdx !== -1 && qIdx + 1 < parts.length) {
                const cand = parts[qIdx + 1];
                const candClean = cand.replace(/\./g, '').replace(',', '.');
                const val = parseFloat(candClean);
                if (!isNaN(val) && val > 0 && val < 500000) {
                    precoConcorrente = val;
                }
            }

            const obsTxt = precoConcorrente ? ('Preço conc.: R$ ' + precoConcorrente.toFixed(2).replace('.', ',')) : '';

            tabRows.push({
                refOriginal: ref,
                descOriginal: desc || ref,
                qtdeSolicitada: qtde,
                precoConcorrente: precoConcorrente,
                obs: obsTxt,
                incerteza: false,
                _metaConcorrente: detectedConcorrente || null,
                _metaCliente: detectedCliente || null,
                _metaOrcamento: detectedOrcamento || null
            });
        }

        // Correção de deslocamento vertical de 1 linha gerado por algoritmos OCR de tabela
        if (prePreco !== null && tabRows.length >= 3 && tabRows[tabRows.length - 1].precoConcorrente === null) {
            let shiftedQtde = preQtde || 1;
            let shiftedPreco = prePreco;
            for (let ti = 0; ti < tabRows.length; ti++) {
                const nextQ = tabRows[ti].qtdeSolicitada;
                const nextP = tabRows[ti].precoConcorrente;
                tabRows[ti].qtdeSolicitada = shiftedQtde;
                tabRows[ti].precoConcorrente = shiftedPreco;
                if (shiftedPreco) {
                    tabRows[ti].obs = 'Preço conc.: R$ ' + shiftedPreco.toFixed(2).replace('.', ',');
                }
                shiftedQtde = nextQ;
                shiftedPreco = nextP;
            }
        }
        if (tabRows.length >= 2 || (tabRows.length === 1 && linhas.length <= 6)) {
            return tabRows;
        }

        // Filtra cabeçalhos e linhas muito curtas para outros formatos
        const util = linhas.filter(l => !_isNoiseLine(l) && l.length > 1);

        // ─── Formato A: cada linha tem código + descrição + qtde ───
        const formatA = util.filter(l => _isFormatALine(l));
        if (formatA.length >= 3 || (formatA.length >= 1 && formatA.length >= util.length * 0.5)) {
            return formatA
                .map(l => _parseFormatALine(l))
                .filter(Boolean);
        }

        // ─── Formato B: linhas alternadas Código / Descrição / Qtde ───
        const codLines = util.filter(l => _isPartCode(l) && !_isOnlyNumber(l));
        if (codLines.length >= 2 && codLines.length >= util.length * 0.25) {
            return _parseFormatBLines(util);
        }

        return []; // não detectou tabela
    }

    /** Linha no formato A: começa com código, termina com número, tem descrição no meio */
    function _isFormatALine(l) {
        return /^[A-Z0-9\-\/]{3,}[\s\-\/][^\d].*\s+\d+\s*$/i.test(l)
            || /^[A-Z0-9]{1,6}\d{2,}\S*\s+.+\s+\d+$/i.test(l);
    }

    function _parseFormatALine(linha) {
        // Tenta extrair: CÓDIGO(s1) DESCRIÇÃO(s*) QTDE(último token)
        const m = linha.match(/^(\S+)\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s*$/);
        if (!m) return null;
        const ref = m[1].toUpperCase().trim();
        const desc = m[2].trim();
        const qtde = parseFloat(m[3].replace(',', '.')) || 1;
        return { refOriginal: ref, descOriginal: desc || ref, qtdeSolicitada: qtde, obs: '', incerteza: !ref };
    }

    /** Formato B: linhas agrupadas Código / Descrição / Número */
    function _parseFormatBLines(util) {
        const itens = [];
        let i = 0;
        while (i < util.length) {
            const l = util[i];
            if (_isPartCode(l) && !_isOnlyNumber(l)) {
                const ref = l.toUpperCase().trim();
                const desc = (i + 1 < util.length && !_isPartCode(util[i + 1]) && !_isOnlyNumber(util[i + 1])) ? util[i + 1].trim() : ref;
                const hasDesc = (desc !== ref);
                let qtde = 1;
                let skipCount = hasDesc ? 2 : 1;
                // Próximo após descrição pode ser número
                if (i + skipCount < util.length && _isOnlyNumber(util[i + skipCount])) {
                    qtde = parseFloat(util[i + skipCount].replace(',', '.')) || 1;
                    skipCount++;
                }
                itens.push({ refOriginal: ref, descOriginal: desc, qtdeSolicitada: qtde, obs: '', incerteza: false });
                i += skipCount;
            } else {
                i++;
            }
        }
        return itens;
    }

    /**
     * Valida se uma string é um código de peça agrícola / automotiva / industrial real.
     * Suporta formatos:
     * - Alfanumérico (14M7230/JA, 6206-2RS-C3/PFI, ALM8/JA, F110390 -INA, DZ126340, RE123456)
     * - Conjuntos de rolamento com barra ou hífen (67048/10, LM11949/10, 450452029/199)
     * - Códigos numéricos padrão de rolamentos e OEM de 4 a 12 dígitos (6204, 16012, 22310, 22309, 22216, 61174275)
     * - Prefixo de mancais/rolamentos com letras e espaço/ponto (FL. 204, F 600, UC 205, UC211-32, UCP 205)
     */
    function _isPartCode(s) {
        if (!s) return false;
        s = s.trim();
        if (s.length < 3 || s.length > 32) return false;
        if (_isNoiseLine(s)) return false;
        if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(s)) return false; // data
        if (/^\(?\d{2}\)?\s*\d{4,5}-?\d{4}$/.test(s)) return false; // telefone
        if (/^\d+([.,]\d+)+$/.test(s) && s.length < 10 && !/[A-Za-z]/.test(s)) return false; // preço/decimal puro
        if (/^\d{1,3}$/.test(s)) return false; // número curto (1 a 3 dígitos é quantidade/índice)
        if (/^(5101|5102|5405|6102|6405|7102|7401)$/.test(s)) return false; // CFOPs fiscais comuns
        if (/^(n\.?\s*itens|tt\.?\s*itens|mais\s+|man\s+queira|total|desconto|observa|notas|vendedor|p[aá]gina)/i.test(s)) return false;

        // 1. Alfanumérico com letras e dígitos (ex: 6028-2RS, FL. 204, F113407, UC211-32, F 600)
        if (/[A-Za-z]/.test(s) && /\d/.test(s)) return true;
        // 2. Números com barra ou hífen (ex: 67048/10, 67048-10, 450452029/199)
        if (/^\d{3,}[-/]\d+/.test(s)) return true;
        // 3. Rolamentos e peças numéricas padrão (4 a 12 dígitos: 6204, 16012, 22310, 22309, 22216)
        if (/^\d{4,12}$/.test(s)) return true;
        // 4. Padrão OEM com prefixo de letras e espaços/pontos (ex: FL. 204, F 600, UC 205)
        if (/^[A-Za-z]{1,4}\.?\s*[-/]?\s*\d{2,6}/.test(s)) return true;

        return false;
    }

    function _isOnlyNumber(s) {
        return /^\d+([.,]\d+)?$/.test(s.trim());
    }

    /**
     * Tenta extrair ref, qtde e desc de uma única linha de texto.
     * Suporta WhatsApp, códigos com espaços ("FL. 204", "F 600"), sufixos de rolamento e quantidade.
     */
    function _parseLinha(linha) {
        linha = _cleanWhatsAppPrefix(linha);
        linha = linha.replace(/^[-•*·]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
        if (!linha || _isNoiseLine(linha)) return null;

        let qtde = 1;
        let ref = '';
        let desc = linha;

        // ── 0. Linha que já é um código de peça direto ──
        // Ex: "67048/10", "16012", "FL. 204", "F113407", "F 600", "22310", "UC211-32", "22309", "22216"
        if (_isPartCode(linha)) {
            const code = linha.toUpperCase().trim();
            return {
                refOriginal: code,
                descOriginal: code,
                qtdeSolicitada: 1,
                obs: '',
                incerteza: false,
            };
        }

        // ── 1. Categoria no início: "Rolamento 6028 2rsc3", "Retentor 01234", "Correia A-45" ──
        const mTipo = linha.match(/^([A-Za-zÀ-ÿ]{3,20})\s+(.+)$/i);
        if (mTipo && /^(rolamento|mancal|retentor|correia|porca|parafuso|filtro|anel|bucha|cruzeta|junta|v[aá]lvula|valvula|disco|eixo|sensor|bomba)$/i.test(mTipo[1])) {
            const tipo = mTipo[1].charAt(0).toUpperCase() + mTipo[1].slice(1).toLowerCase();
            let resto = mTipo[2].trim();

            // Quantidade explícita no final do resto: "6028 2 un", "A-45 3 pçs", "6028 x 2"
            const mqFinal = resto.match(/\s+(?:x\s*)?(\d+(?:[.,]\d+)?)\s*(?:x|pcs?|un(?:id)?|peças?|pç)$/i);
            if (mqFinal) {
                const qv = parseFloat(mqFinal[1].replace(',', '.'));
                if (qv > 0 && qv < 10000) {
                    qtde = Math.round(qv) || 1;
                    resto = resto.slice(0, mqFinal.index).trim();
                }
            }

            ref = resto.toUpperCase().trim();
            desc = `${tipo} ${resto}`;
            return {
                refOriginal: ref,
                descOriginal: desc,
                qtdeSolicitada: qtde,
                obs: '',
                incerteza: false,
            };
        }

        // ── 2. Padrão John Deere / OEM com barra: "DESCRICAO/CODIGO" ou "DESCRICAO;MARCA/CODIGO" ──
        // (Apenas se a barra separa texto descritivo de código, sem ser conjunto tipo 67048/10)
        const slashIdx = linha.lastIndexOf('/');
        if (slashIdx > 0 && !/^\d{3,}[-/]\d+$/.test(linha)) {
            const candidateRef = linha.slice(slashIdx + 1).trim();
            if (candidateRef.length >= 3 && /^[A-Z0-9][A-Z0-9\-]{2,}$/i.test(candidateRef)) {
                ref = candidateRef.toUpperCase();
                desc = linha.slice(0, slashIdx).trim();
                // remove sufixo de marca tipo ";JOHN DEERE" do final da descricao
                desc = desc.replace(/[;,]\s*john\s*deere\s*$/i, '').trim();
            }
        }

        // ── 3. Quantidade no INÍCIO: "2,00000 ROLAMENTO" ou "2x 6206" ou "2 rolamento" ──
        const qtdInicio = linha.match(/^(\d+(?:[.,]\d+)?)\s*(?:x|pcs?|un(?:id)?|peças?|pç)?\s+(.+)$/i);
        if (qtdInicio) {
            const qv = parseFloat(qtdInicio[1].replace(',', '.'));
            if (qv > 0 && qv < 10000) {
                qtde = Math.round(qv) || 1;
                if (!ref) {
                    desc = qtdInicio[2].trim();
                } else {
                    desc = desc.replace(/^\d+(?:[.,]\d+)?\s+/, '').trim();
                }
            }
        }

        // ── 4. Quantidade com unidade explícita no FINAL: "6206 2 un", "DZ126340 5 pcs" ──
        const qtdFinalUn = desc.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:x|pcs?|un(?:id)?|peças?|pç)$/i);
        if (qtdFinalUn) {
            const qf = parseFloat(qtdFinalUn[2].replace(',', '.'));
            if (qf > 0 && qf < 10000) {
                desc = qtdFinalUn[1].trim();
                qtde = Math.round(qf) || 1;
            }
        }

        // Se após remover quantidade a linha restante for código puro
        if (!ref && _isPartCode(desc)) {
            ref = desc.toUpperCase().trim();
            desc = ref;
        }

        // ── 5. Fallback: detecta referência por padrão alfanumérico ou código no meio ──
        if (!ref) {
            // Primeiro tenta código composto com espaço tipo "FL. 204", "F 600", "UC 205"
            const mPre = desc.match(/\b([A-Za-z]{1,4}\.?\s*[-/]?\s*\d{2,6}[A-Za-z0-9\-]*)\b/i);
            if (mPre && _isPartCode(mPre[1])) {
                ref = mPre[1].toUpperCase().trim();
                desc = desc.replace(mPre[0], '').trim().replace(/^[,\s\-]+/, '').replace(/[,\s\-]+$/, '');
            }
        }

        if (!ref) {
            const refPatterns = [
                /\b([A-Z]{1,4}[-\s]?\d{3,}[A-Z0-9\-]*)\b/i,
                /\b(\d{3,}[A-Z0-9\-]{2,})\b/i,
                /\b([A-Z]{2,}\d{3,})\b/i,
                /\b(\d{4,12})\b/
            ];
            for (const pat of refPatterns) {
                const m = desc.match(pat);
                if (m) {
                    ref = m[1].toUpperCase().trim();
                    desc = desc.replace(m[0], '').trim().replace(/^[,\s\-]+/, '').replace(/[,\s\-]+$/, '');
                    break;
                }
            }
        }

        // Quantidade no FINAL da descrição apenas se não for parte de um código e houver número isolado
        if (!qtdInicio && !qtdFinalUn && desc) {
            const qtdFinal = desc.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*$/);
            if (qtdFinal && !_isNoiseLine(qtdFinal[1]) && !_isPartCode(qtdFinal[0])) {
                const qf = parseFloat(qtdFinal[2].replace(',', '.'));
                if (qf > 0 && qf < 10000) {
                    desc = qtdFinal[1].trim();
                    qtde = Math.round(qf) || 1;
                }
            }
        }

        if (!ref) {
            // Se não encontrou código de peça, só aceita se houver termo mecânico/agrícola na descrição
            const hasPartKeyword = /\b(rolamento|mancal|correia|junta|parafuso|porca|filtro|retentor|arruela|mangueira|mangote|bucha|disco|mola|pino|sensor|v[aá]lvula|valvula|bomba|cabo|anel|terminal|engrenagem|eixo|cubo|reparo|kit|cruzeta|bico|corrente|amortecedor|bra[cç]o|sapata|lona|tambor|cilindro|radiador|palheta|lampada|rele|fusivel|chicote|espelho|farol|lanterna|oleo|graxa|adesivo|tinta|aditivo|vela|bateria|motor|compressor|alternador|turbina|tubo|abra[cç]adeira|gaxeta|chapa|revestimento|feltro|pinhao|oring|o-ring)\b/i.test(desc);
            if (!hasPartKeyword) {
                return null;
            }
        }

        if (ref && !desc) desc = ref;

        return {
            refOriginal: ref,
            descOriginal: desc || linha,
            qtdeSolicitada: qtde,
            obs: '',
            incerteza: !ref,
        };
    }

    // ── Resiliência de SheetJS e Leitura Nativa de Arquivos Texto / CSV ──
    let _carregandoSheetJSPromise = null;
    function garantirSheetJS() {
        if (typeof XLSX !== 'undefined') return Promise.resolve(window.XLSX);
        if (_carregandoSheetJSPromise) return _carregandoSheetJSPromise;

        const cdns = [
            'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
            'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
            'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'
        ];

        _carregandoSheetJSPromise = new Promise((resolve, reject) => {
            let idx = 0;
            function tentar() {
                if (typeof XLSX !== 'undefined') return resolve(window.XLSX);
                if (idx >= cdns.length) {
                    return reject(new Error('Não foi possível carregar a biblioteca de leitura Excel (SheetJS). Verifique sua conexão à internet.'));
                }
                const url = cdns[idx++];
                const s = document.createElement('script');
                s.src = url;
                s.async = true;
                s.onload = () => {
                    if (typeof XLSX !== 'undefined') resolve(window.XLSX);
                    else tentar();
                };
                s.onerror = () => {
                    s.remove();
                    tentar();
                };
                document.head.appendChild(s);
            }
            tentar();
        });
        return _carregandoSheetJSPromise;
    }

    /**
     * Lê arquivo como texto suportando UTF-8 e fallback para Windows-1252 / ISO-8859-1 (acentos em ERPs brasileiros).
     */
    async function lerTextoArquivo(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                let texto = e.target.result || '';
                // Se detectar caractere de substituição UTF-8 (\uFFFD), relê com Windows-1252
                if (texto.indexOf('\uFFFD') >= 0 && typeof FileReader !== 'undefined') {
                    try {
                        const readerIso = new FileReader();
                        readerIso.onload = (ev) => resolve(ev.target.result || texto);
                        readerIso.onerror = () => resolve(texto);
                        readerIso.readAsText(file, 'windows-1252');
                        return;
                    } catch (_) { }
                }
                resolve(texto);
            };
            reader.onerror = (err) => reject(new Error('Erro ao ler arquivo: ' + (err && err.message ? err.message : 'Falha de I/O')));
            reader.readAsText(file, 'utf-8');
        });
    }

    /**
     * Converte texto CSV/TSV em grade 2D considerando delimitadores BR (;), vírgula, tabulação, aspas e quebras de linha dentro de células.
     */
    function csvParaGrade(texto) {
        if (!texto || !texto.trim()) return [];
        const raw = String(texto).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

        // Detecta delimitador mais provável analisando as primeiras 15 linhas
        const amostraLinhas = raw.split('\n').filter(l => l.trim()).slice(0, 15);
        let countPontoEVirgula = 0, countVirgula = 0, countTab = 0, countPipe = 0;
        amostraLinhas.forEach(l => {
            countPontoEVirgula += (l.match(/;/g) || []).length;
            countVirgula += (l.match(/,/g) || []).length;
            countTab += (l.match(/\t/g) || []).length;
            countPipe += (l.match(/\|/g) || []).length;
        });

        let delim = ';';
        if (countTab > countPontoEVirgula && countTab > countVirgula) delim = '\t';
        else if (countPontoEVirgula >= countVirgula && countPontoEVirgula > 0) delim = ';';
        else if (countVirgula > countPontoEVirgula) delim = ',';
        else if (countPipe > countPontoEVirgula && countPipe > countVirgula) delim = '|';

        const linhas = [];
        let linhaAtual = [];
        let celulaAtual = '';
        let emAspas = false;

        for (let i = 0; i < raw.length; i++) {
            const char = raw[i];
            const proxChar = raw[i + 1];

            if (emAspas) {
                if (char === '"') {
                    if (proxChar === '"') {
                        celulaAtual += '"';
                        i++;
                    } else {
                        emAspas = false;
                    }
                } else {
                    celulaAtual += char;
                }
            } else {
                if (char === '"') {
                    emAspas = true;
                } else if (char === delim) {
                    linhaAtual.push(celulaAtual.trim());
                    celulaAtual = '';
                } else if (char === '\n') {
                    linhaAtual.push(celulaAtual.trim());
                    celulaAtual = '';
                    if (linhaAtual.some(c => c !== '')) {
                        linhas.push(linhaAtual);
                    }
                    linhaAtual = [];
                } else {
                    celulaAtual += char;
                }
            }
        }
        if (celulaAtual !== '' || linhaAtual.length > 0) {
            linhaAtual.push(celulaAtual.trim());
            if (linhaAtual.some(c => c !== '')) {
                linhas.push(linhaAtual);
            }
        }
        return linhas;
    }

    // ── Parser de Excel / CSV ─────────────────────────────────
    /**
     * Processa um arquivo Excel ou CSV.
     * Suporta nativamente CSV/TXT (sem dependências) e carrega SheetJS sob demanda para .xlsx/.xls.
     *
     * @param {File} file - Arquivo do input[type=file]
     * @returns {Promise<{ itens: Array, colunas: object, amostra: Array }>}
     */
    async function parseExcel(file) {
        if (!file) throw new Error('Nenhum arquivo fornecido.');
        const nome = (file.name || '').toLowerCase();

        let rows = [];
        if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
            const texto = await lerTextoArquivo(file);
            rows = csvParaGrade(texto);
            if (!rows.length) rows = textoParaGrade(texto);
        } else {
            await garantirSheetJS();
            if (typeof XLSX === 'undefined') {
                throw new Error('SheetJS (XLSX) não está carregado. Adicione a biblioteca.');
            }
            const buffer = await file.arrayBuffer();
            const wb = XLSX.read(buffer, { type: 'array' });
            for (const sName of (wb.SheetNames || [])) {
                const candidate = XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1, defval: '', raw: false });
                const validRows = candidate.filter(r => Array.isArray(r) && r.some(c => String(c == null ? '' : c).trim() !== ''));
                if (validRows.length > rows.length) {
                    rows = candidate;
                    if (validRows.length >= 2) break;
                }
            }
        }

        if (rows.length < 2) throw new Error('Arquivo vazio ou com menos de 2 linhas.');

        // Localiza o cabeçalho real da tabela nas primeiras 60 linhas (suporta cabeçalhos empresariais acima dos itens)
        let hdrIdx = -1, colMap = null, melhorScore = 0;
        const limHdr = Math.min(60, rows.length);
        for (let i = 0; i < limHdr; i++) {
            const rawRow = rows[i].map(h => String(h == null ? '' : h).trim());
            const m = _detectColumns(rawRow);
            const score = ['ref', 'desc', 'qtde', 'preco', 'marca', 'item', 'obs'].filter(k => m[k] >= 0).length;
            const bonus = rawRow.filter(c => /^(un|und|unid\.?|unidade|ncm|aplica[çc][ãa]o|frota)$/i.test(c)).length;
            const totalScore = score * 10 + bonus * 2 + (m.ref >= 0 ? 3 : 0) + (m.desc >= 0 ? 3 : 0) + (m.qtde >= 0 ? 2 : 0);
            if ((score >= 2 || (score === 1 && bonus >= 1)) && totalScore > melhorScore) {
                melhorScore = totalScore;
                hdrIdx = i;
                colMap = m;
            }
        }
        if (hdrIdx < 0) {
            for (let i = 0; i < limHdr; i++) {
                const rawRow = rows[i].map(h => String(h == null ? '' : h).trim());
                const m = _detectColumns(rawRow);
                const score = ['ref', 'desc', 'qtde', 'preco', 'marca'].filter(k => m[k] >= 0).length;
                if (score >= 1 && !_ehLinhaExcelMetadado(rows[i])) {
                    hdrIdx = i; colMap = m; break;
                }
            }
        }
        if (!colMap) colMap = { ref: -1, desc: -1, qtde: -1, preco: -1, marca: -1, obs: -1, item: -1 };

        let startDataIdx = hdrIdx >= 0 ? hdrIdx + 1 : 0;
        if (hdrIdx < 0) {
            while (startDataIdx < rows.length - 1 && _ehLinhaExcelMetadado(rows[startDataIdx])) startDataIdx++;
        }

        const dataRows = [];
        rows.slice(startDataIdx).forEach((r, idxRel) => {
            if (!Array.isArray(r) || !r.some(c => String(c == null ? '' : c).trim() !== '')) return;
            dataRows.push({ row: r, rowNum: startDataIdx + 1 + idxRel });
        });
        _completarColunasPorConteudo(colMap, dataRows.filter(x => !_ehLinhaExcelMetadado(x.row)).map(x => x.row));

        const itens = dataRows
            .map(({ row, rowNum }) => _mapExcelRow(row, colMap, rowNum))
            .filter(Boolean);

        return {
            itens,
            colunas: colMap,
            amostra: rows.slice(0, 4), // primeiras linhas para preview
        };
    }

    const RE_EXCEL_METADADO = /^(solicita[çc][ãa]o|dados\s+da\s+solicita[çc][ãa]o|unidade\s+produtiva|cnpj|cpf|insc\.?\s*estadual|cidade\/?uf|endere[çc]o|bairro|cep|telefone|celular|e-?mail|equipamento|m[áa]quina|modelo|chassi|s[ée]rie|frota|placa|hor[íi]metro|km|sc|os|ordem\s+de\s+servi[çc]o|solicita[çc][ãa]o\s+de\s+compra|servi[çc]os?|data\s+(da\s+)?solicita[çc][ãa]o|data\s+de\s+entrega|previs[ãa]o|prazo|comprador|solicitante|respons[áa]vel|vendedor|condi[çc][ãa]o\s+de\s+pagamento|forma\s+de\s+pagamento|frete|outras\s+despesas|desconto|acr[ée]scimo|total\s+geral|total\s+dos?\s+itens|total\s+da\s+nota|sub-?total|valor\s+total|nro\s+itens|n[°º]?\s+itens|total\s+de\s+itens|dados\s+banc[áa]rios|chave\s+pix|observa[çc][õo]es?|assinatura)\b/i;
    const RE_EXCEL_BANNER = /^(solicita[çc][ãa]o\s+de\s+cota[çc][ãa]o|dados\s+da\s+solicita[çc][ãa]o|p[aá]gina\s+\d+|revis[ãa]o\s+geral\b|sc\s+\d+\s*[·\-].*\bos\s+\d+)/i;

    function _ehLinhaExcelMetadado(row) {
        if (!Array.isArray(row)) return true;
        const preenchidas = row.map(c => String(c == null ? '' : c).trim()).filter(Boolean);
        if (!preenchidas.length) return true;
        const p0 = preenchidas[0];
        const p1 = preenchidas[1] || '';
        if ((/:$/.test(p0) && RE_EXCEL_METADADO.test(p0)) || (/:$/.test(p1) && RE_EXCEL_METADADO.test(p1))) return true;
        if (RE_EXCEL_BANNER.test(p0)) return true;
        if (preenchidas.length === 1 && (RE_EXCEL_METADADO.test(p0) || (row.length >= 3 && /^(agrosb\b|solicita[çc][ãa]o|dados\s+da|sc\s+\d+|os\s+\d+|frota\s+\d+)/i.test(p0)))) return true;
        return false;
    }

    /**
     * Detecta automaticamente quais colunas contêm cada campo (pelo título).
     */
    function _detectColumns(header) {
        const map = { ref: -1, desc: -1, qtde: -1, preco: -1, marca: -1, obs: -1, item: -1 };

        const patterns = {
            item: /^(item|it|seq|n[º°o]\.?|#)$/i,
            ref: /^(ref|c[oó]d|part\s*n|p\/n|pn$|n[úu]mero\s*(da\s*)?pe[çc]a)|refer[eê]ncia|c[oó]digo/i,
            desc: /desc|produto|^pe[çc]as?$|denomina|material|^itens?$/i,
            qtde: /^(qtde?|qtd|quant\.?|qty|qt\.?)\b|quantidade/i,
            preco: /pre[çc]o|valor\s*unit|vl\.?\s*unit|unit[áa]rio/i,
            marca: /marca|fabric|brand/i,
            obs: /^obs|observ|coment|aplica[çc][ãa]o/i,
        };
        const reRefForte = /refer[eê]ncia|part\s*n|p\/n|^pn$|c[oó]d\.?\s*(fab|fabric|orig|oem)|n[úu]mero\s*(da\s*)?pe[çc]a/i;
        let refForteIdx = -1;

        header.forEach((rawCol, idx) => {
            const col = String(rawCol == null ? '' : rawCol).toLowerCase().trim();
            if (!col || col.length > 45 || /:$/.test(col)) return;
            if (/total/i.test(col) && !/pre[çc]o/i.test(col)) return; // coluna TOTAL não é preço
            if (reRefForte.test(col) && refForteIdx < 0) refForteIdx = idx;
            for (const [field, pat] of Object.entries(patterns)) {
                if (map[field] === -1 && pat.test(col)) { map[field] = idx; break; }
            }
        });
        if (refForteIdx >= 0) map.ref = refForteIdx;

        return map;
    }

    /**
     * Quando o título não identifica a coluna de descrição (ex.: título com o nome do cliente),
     * escolhe pelo conteúdo a coluna com mais textos.
     */
    function _completarColunasPorConteudo(map, dataRows) {
        if (map.desc >= 0 || !dataRows.length) return;
        const usadas = new Set(Object.values(map).filter(v => v >= 0));
        const nCols = Math.max(...dataRows.map(r => r.length));
        let best = -1, bestScore = 0;
        for (let c = 0; c < nCols; c++) {
            if (usadas.has(c)) continue;
            let score = 0;
            dataRows.forEach(r => {
                const v = String(r[c] == null ? '' : r[c]).trim();
                if (v.length >= 4 && /[A-Za-zÀ-ÿ]{3,}/.test(v)) score++;
            });
            if (score > bestScore) { bestScore = score; best = c; }
        }
        if (best >= 0 && bestScore >= Math.max(1, dataRows.length * 0.3)) map.desc = best;
    }

    /**
     * Separa "CÓDIGO - DESCRIÇÃO" de uma célula única.
     * Ex.: "03M7194 - PARAFUSO 10X40", "14M7296-PORCA 10MM", "AH168161 (AH129451) - ROLAMENTO",
     *      "AXE58085 SENSOR", "PARAFUSO H215214".
     * @returns {{ref:string, desc:string, alternativas:string[]}}
     */
    function _splitCodigoDescricao(texto) {
        let t = String(texto || '').replace(/\s+/g, ' ').trim();
        const out = { ref: '', desc: t, alternativas: [] };
        if (!t) return out;

        // Limpa pontuações comuns de fim de linha de OCR (ex: " .", ".", ";", "-")
        const t_clean = t.replace(/[\s.,;:\-]+$/, '').trim();
        if (!t_clean) return out;

        const _alts = (s) => s.split(/[-,;\/]+/).map(x => x.replace(/\s+/g, ' ').trim().toUpperCase()).filter(x => x.length >= 3 && /\d/.test(x) && x.length <= 32);

        // 1. Código no início (hífen só faz parte do código se o trecho seguinte tiver dígito: UC211-32)
        const m = t_clean.match(/^([A-Za-z0-9][A-Za-z0-9.\/]*(?:-[A-Za-z0-9.\/]*\d[A-Za-z0-9.\/]*)*)/);
        if (m && _isPartCode(m[1]) && /\d/.test(m[1])) {
            let resto = t_clean.slice(m[1].length).trim();
            const pegaParenteses = () => {
                const p = resto.match(/^\(([^)]*)\)\s*/);
                if (p) { out.alternativas.push(..._alts(p[1])); resto = resto.slice(p[0].length).trim(); }
            };
            pegaParenteses();
            resto = resto.replace(/^[-–—:]+\s*/, '').trim();
            pegaParenteses();
            out.ref = m[1].toUpperCase();
            out.desc = resto || out.ref;
            return out;
        }

        // 2. Código no final: "PARAFUSO H215214" ou "15 PORCA CNH NEW HOLLAND 725637 ."
        const f = t_clean.match(/^(.*?)\s+([A-Za-z0-9.\/-]{3,32})$/);
        if (f) {
            const candidato = f[2].replace(/[.,;:]+$/, '').trim();
            if (_isPartCode(candidato)) {
                out.ref = candidato.toUpperCase();
                out.desc = f[1].trim();
                return out;
            }
        }
        return out;
    }

    function _mapExcelRow(row, colMap, rowNum) {
        const raw = (col) => col >= 0 ? row[col] : '';
        const get = (col) => String(raw(col) == null ? '' : raw(col)).trim();

        let ref = get(colMap.ref);
        let desc = get(colMap.desc);
        const marca = get(colMap.marca);
        let obs = get(colMap.obs);

        const qRaw = raw(colMap.qtde);
        const qtde = (typeof qRaw === 'number' ? qRaw : parseFloat(String(qRaw || '').replace(',', '.'))) || 1;

        const pRaw = raw(colMap.preco);
        const preco = typeof pRaw === 'number' ? pRaw : (pRaw ? (_parseMoedaBR(String(pRaw)) || 0) : 0);

        // Sem coluna de código: separa "CÓDIGO - DESCRIÇÃO" da própria descrição
        if (!ref && desc) {
            const sp = _splitCodigoDescricao(desc);
            ref = sp.ref;
            desc = sp.desc;
            if (sp.alternativas.length) {
                obs = (obs ? obs + ' | ' : '') + 'Ref. alternativas: ' + sp.alternativas.join(', ');
            }
        }

        if (!ref && !desc) return null;
        if (!ref && /^(sub-?)?total\b|^valor\s+total|^total\s+geral/i.test(desc)) return null; // linha de total
        if (!ref && _ehLinhaExcelMetadado(row)) return null; // cabeçalho de solicitação/metadados/divisor de seção
        // Pula linhas de cabeçalho de tabela repetido no meio da planilha
        if (/^(c[oó]d\.?\s*\w*|refer[eê]ncia|part\s*number|p\/n)$/i.test(ref) && /^(descri[çc][ãa]o|produto|pe[çc]as?)$/i.test(desc)) return null;

        const item = {
            refOriginal: ref,
            descOriginal: desc || ref,
            qtdeSolicitada: qtde,
            marca,
            obs,
            incerteza: !ref,
            _rowNum: rowNum,
        };
        if (preco > 0) item.precoConcorrente = preco;
        return item;
    }

    // ── Normalização de referências ───────────────────────────
    /**
     * Normaliza uma referência para busca padronizada.
     * RE-123456, RE 123456, re123456 → RE123456
     */
    function normalizeRef(ref) {
        if (!ref) return '';
        return String(ref)
            .toUpperCase()
            .replace(/[\s\-\.\/]/g, '')
            .replace(/[^A-Z0-9]/g, '')
            .trim();
    }

    /**
     * Verifica se duas referências são candidatas equivalentes por normalização.
     */
    function refsMatch(a, b) {
        return normalizeRef(a) === normalizeRef(b);
    }

    // ── Validação dos itens importados ────────────────────────
    /**
     * Valida e completa itens importados, marcando problemas.
     * @returns {Array} itens com campo _erros adicionado se houver
     */
    function validateItens(itens) {
        return itens.map(item => {
            const erros = [];
            if (!item.refOriginal && !item.descOriginal) erros.push('Sem referência e sem descrição');
            if (!item.qtdeSolicitada || item.qtdeSolicitada <= 0) erros.push('Quantidade inválida');
            return { ...item, _erros: erros };
        });
    }

    /**
     * Processador Universal de Arquivos (PDF, Excel, CSV ou Texto).
     * @param {File} file
     * @returns {Promise<Array>} Lista de itens normalizados
     */
    async function parseFile(file) {
        if (!file) throw new Error('Nenhum arquivo fornecido.');
        const name = (file.name || '').toLowerCase();

        // 1. Arquivo PDF
        if (name.endsWith('.pdf')) {
            if (typeof DemandaPDF === 'undefined' || typeof DemandaPDF.parseCotacaoPDF !== 'function') {
                throw new Error('Motor de extração PDF.js não carregado.');
            }
            return await DemandaPDF.parseCotacaoPDF(file);
        }

        // 2. Arquivo Excel ou CSV
        if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv') || name.endsWith('.txt')) {
            const res = await parseExcel(file);
            return res.itens || [];
        }

        // 3. Arquivo de Texto livre
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const text = e.target.result;
                resolve(parseText(text));
            };
            reader.onerror = () => reject(new Error('Erro ao ler arquivo de texto.'));
            reader.readAsText(file, 'utf-8');
        });
    }

    // ── Leitura em GRADE (linhas x colunas) para o Mapeador de Colunas ──
    /**
     * Lê Excel/CSV/TXT e devolve a grade crua de células (strings/números).
     * CSV/TXT é processado nativamente sem depender de CDNs externas.
     * Excel (.xlsx, .xls) carrega SheetJS sob demanda se ainda não estiver carregado.
     */
    async function lerGradeArquivo(file) {
        if (!file) throw new Error('Nenhum arquivo fornecido.');
        const nome = (file.name || '').toLowerCase();

        // 1. Arquivo CSV ou Texto puro: parsing nativo resiliente a delimitadores (; , \t |) e acentos
        if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
            const texto = await lerTextoArquivo(file);
            let grade = csvParaGrade(texto);
            if (!grade || !grade.length) {
                grade = textoParaGrade(texto);
            }
            if (!grade || !grade.length) {
                throw new Error('O arquivo CSV/Texto selecionado está vazio ou não possui linhas legíveis.');
            }
            return grade;
        }

        // 2. Arquivo Excel (.xlsx, .xls)
        await garantirSheetJS();
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca de leitura Excel (SheetJS) não carregada.');
        }

        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        if (!wb.SheetNames || !wb.SheetNames.length) {
            throw new Error('A planilha selecionada não contém abas.');
        }
        let gradeExcel = [];
        for (const sheetNm of wb.SheetNames) {
            const sheet = wb.Sheets[sheetNm];
            // raw: false preserva a formatação visual (ex: zeros à esquerda em códigos, valores numéricos limpos)
            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
            const cleaned = rows
                .map(r => (Array.isArray(r) ? r : []).map(c => (c == null ? '' : String(c).trim())))
                .filter(r => r.some(c => c !== ''));
            if (cleaned.length > gradeExcel.length) {
                gradeExcel = cleaned;
                if (gradeExcel.length >= 2) break;
            }
        }

        if (!gradeExcel.length) {
            throw new Error('A planilha selecionada está vazia ou sem dados.');
        }
        return gradeExcel;
    }

    /** Converte texto colado em grade: tab, ';', '|' ou 2+ espaços (o que for mais consistente). */
    function textoParaGrade(text) {
        const linhas = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
        if (!linhas.length) return [];

        // v3.4.0: Se há tabulações (\t) explícitas (PDF por coordenadas ou Excel), prioriza \t
        const tabLinhas = linhas.filter(l => l.indexOf('\t') >= 0).length;
        if (tabLinhas >= Math.max(1, Math.round(linhas.length * 0.15))) {
            return linhas.map(l => l.trim().split(/\t/).map(c => c.trim()));
        }

        const seps = [/\t/, /;/, /\|/, /\s{2,}/, /\s+-\s+/];
        let melhor = null, melhorScore = 0;
        seps.forEach(sep => {
            const multi = linhas.filter(l => l.trim().split(sep).length >= 2).length;
            if (multi > melhorScore) { melhorScore = multi; melhor = sep; }
        });
        if (melhor && melhorScore >= linhas.length * 0.25) {
            return linhas.map(l => l.trim().split(melhor).map(c => c.trim()));
        }
        // Fallback: se várias linhas têm múltiplos espaços ou tab
        const multiEspacos = linhas.filter(l => /\t|\s{2,}/.test(l.trim())).length;
        if (multiEspacos >= linhas.length * 0.25) {
            return linhas.map(l => l.trim().split(/\t|\s{2,}/).map(c => c.trim()));
        }
        return linhas.map(l => [l.trim()]);
    }

    // ── Parser Especializado John Deere (Carrinho de Compras / Orçamento) ──
    /**
     * Processa orçamentos e listas do portal John Deere onde cada produto é um bloco vertical:
     * - Linha 1: Nome da peça (Descrição)
     * - Linha 2: "Número de peça: XXXXX" + Quantidade (ao lado ou na linha)
     * - Linha 3 (opcional): "Esta peça é um substituto para YYYYY"
     * - Quantidade: indicada na coluna da direita ou linha dedicada
     *
     * @param {string} texto - Texto extraído via OCR, PDF ou colado pelo operador
     * @returns {{ itens: Array, grade: Array, colunas: object }}
     */
    function parseJohnDeere(texto) {
        if (!texto || !String(texto).trim()) {
            return { itens: [], grade: [['Item', 'Código', 'Descrição', 'Quantidade', 'Substituto / Obs']], colunas: { item: 0, ref: 1, desc: 2, qtde: 3, obs: 4 } };
        }

        const linhas = String(texto).split(/\r?\n/).map(l => l.trim()).filter(Boolean);

        // Remove ruídos de cabeçalho geral do portal se houver
        const linhasUteis = linhas.filter(l => {
            const low = l.toLowerCase();
            if (/^carrinho\s+de\s+compras/i.test(low)) return false;
            if (/^pe[çc]a\s+quantidade/i.test(low)) return false;
            if (/^john\s+deere$/i.test(low)) return false;
            if (/^(itens?\s+no\s+carrinho|resumo\s+do\s+pedido|subtotal|total\b)/i.test(low)) return false;
            return true;
        });

        const itens = [];
        let bloco = null;

        function finalizarBloco() {
            if (!bloco) return;
            if (bloco.ref || bloco.desc) {
                const ref = (bloco.ref || '').toUpperCase().trim();
                const desc = (bloco.desc || bloco.ref || '').trim();
                const qtde = bloco.qtde > 0 ? bloco.qtde : 1;
                const obsPartes = [];
                if (bloco.substituto) {
                    obsPartes.push('Substituto para ' + bloco.substituto.toUpperCase().trim());
                }
                if (bloco.obs && !obsPartes.includes(bloco.obs)) {
                    obsPartes.push(bloco.obs.trim());
                }

                itens.push({
                    refOriginal: ref,
                    descOriginal: desc,
                    qtdeSolicitada: qtde,
                    marca: 'JOHN DEERE',
                    obs: obsPartes.join(' | '),
                    alternativas: bloco.substituto ? [bloco.substituto.toUpperCase().trim()] : [],
                    precoConcorrente: bloco.preco || 0,
                    incerteza: !ref,
                    _origemJD: true,
                    _rowNum: itens.length + 1
                });
            }
            bloco = null;
        }

        for (let i = 0; i < linhasUteis.length; i++) {
            let l = linhasUteis[i];
            // Remove ícones comuns tipo ⓘ, ℹ, *, •
            l = l.replace(/^[ⓘℹ*•\s\-_]+/, '').trim();

            // 1. Detecta linha de "Número de peça: XXXX" ou "Part number: XXXX" ou "Part# XXXX"
            const mRef = l.match(/(?:n[úu]mero\s*(?:da|de)?\s*pe[çc]a|part\s*n(?:umber|o|#)?|c[oó]d(?:igo)?(?:\s*pe[çc]a)?)\s*[:=\-]?\s*([A-Za-z0-9.\-\/]+)(.*)/i);
            if (mRef) {
                const refEncontrada = mRef[1].trim();
                const resto = (mRef[2] || '').trim();

                if (!bloco) {
                    bloco = { desc: '', ref: refEncontrada, qtde: 1, obs: '', substituto: null, preco: 0 };
                } else {
                    bloco.ref = refEncontrada;
                }

                // Verifica se na mesma linha há número isolado para quantidade
                if (resto) {
                    const mQ = resto.match(/\b(\d{1,4})\b/);
                    if (mQ) bloco.qtde = parseInt(mQ[1], 10);
                }
                continue;
            }

            // 2. Detecta linha de substituição: "Esta peça é um substituto para XXXXX"
            const mSubst = l.match(/(?:esta\s*pe[çc]a\s*[eé]\s*um\s*substituto\s*para|substituto\s*para|substitui\s*(?:a\s*pe[çc]a)?)\s*[:=\-]?\s*([A-Za-z0-9.\-\/]+)/i);
            if (mSubst) {
                const subst = mSubst[1].trim();
                if (!bloco) {
                    bloco = { desc: '', ref: '', qtde: 1, obs: '', substituto: subst, preco: 0 };
                } else {
                    bloco.substituto = subst;
                }
                continue;
            }

            // 3. Linha numérica isolada de quantidade (ex: "1", "2", "10 UN")
            const mQtdeSozinha = l.match(/^(\d{1,4})(?:\s*(?:un|und|pc|p[çc]a|itens?))?$/i);
            if (mQtdeSozinha && bloco) {
                bloco.qtde = parseInt(mQtdeSozinha[1], 10);
                continue;
            }

            // 4. Se já temos ref no bloco atual e encontramos novo texto: novo produto começando!
            if (bloco && bloco.ref) {
                finalizarBloco();
                bloco = { desc: l, ref: '', qtde: 1, obs: '', substituto: null, preco: 0 };
                continue;
            }

            // 5. Linha antes de encontrar a ref -> Nome / Descrição da peça
            if (!bloco) {
                bloco = { desc: l, ref: '', qtde: 1, obs: '', substituto: null, preco: 0 };
            } else {
                bloco.desc = (bloco.desc ? bloco.desc + ' ' : '') + l;
            }
        }
        finalizarBloco();

        // Constrói a grade tabular com 5 colunas padronizadas
        const grade = [
            ['Item', 'Código', 'Descrição', 'Quantidade', 'Substituto / Obs']
        ];
        itens.forEach((it, idx) => {
            grade.push([
                String(idx + 1),
                it.refOriginal,
                it.descOriginal,
                String(it.qtdeSolicitada || 1),
                it.obs || ''
            ]);
        });

        return {
            itens: itens,
            grade: grade,
            colunas: { item: 0, ref: 1, desc: 2, qtde: 3, obs: 4, marca: -1, preco: -1 }
        };
    }

    return {
        parseText,
        parseExcel,
        parseFile,
        parseJohnDeere,
        normalizeRef,
        refsMatch,
        validateItens,
        lerGradeArquivo,
        textoParaGrade,
        csvParaGrade,
        lerTextoArquivo,
        garantirSheetJS,
        _util: {
            splitCodigoDescricao: _splitCodigoDescricao,
            parseMoedaBR: _parseMoedaBR,
            detectColumns: _detectColumns,
            completarColunasPorConteudo: _completarColunasPorConteudo,
            isPartCode: _isPartCode,
        },
    };

})();

if (typeof window !== 'undefined') window.DemandaImport = DemandaImport;
