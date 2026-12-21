// =============================================================
// WmsGridFilters — Padrão Universal de Filtros Livres por Coluna
// -------------------------------------------------------------
// Inspirado no padrão .filter-input do Despacho Logístico:
// • Injeta automaticamente uma 2ª linha no <thead> de todas as
//   grids do WMS com inputs livres (🔍) nas colunas usuais.
// • Ignora colunas de Ações, checkboxes e tabelas dentro de modais.
// • Combina filtros (AND) sem diferenciar maiúsculas ou acentos,
//   e inclui botão rápido para limpar os filtros da tabela.
// =============================================================
window.WmsGridFilters = (function () {
    'use strict';

    const SKIP_HEADERS = new Set([
        '', 'acoes', 'acao', 'acoes ', 'editar', 'excluir', 'sel', 'selecionar', '#'
    ]);
    let _observer = null;
    let _timer = null;
    let _activePopover = null;

    const _norm = (s) => String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    function _cleanCellText(text) {
        return String(text ?? '').replace(/[✓✔✗✕⚠•]/g, '').replace(/\s+/g, ' ').trim();
    }

    function _isCellEmpty(raw) {
        const clean = _cleanCellText(raw);
        const n = _norm(clean);
        return !clean || clean === '-' || clean === '—' || n === 'n/i' || n === 'sem endereco' || n === 'a enderecar' || n === 'sem local';
    }

    function _parseNumValue(text) {
        const raw = _cleanCellText(text);
        if (!raw || raw === '-' || raw === '—') return null;
        if (/^\d{2}\/\d{2}\/\d{4}/.test(raw)) return null;
        let s = raw.replace(/^#/, '').replace(/^R\$\s*/i, '').replace(/%$/, '').trim();
        if (/^[+-]?\d{1,3}(\.\d{3})*(,\d+)?$/.test(s)) {
            s = s.replace(/\./g, '').replace(',', '.');
        } else if (!/^[+-]?\d+(\.\d+)?$/.test(s)) {
            return null;
        }
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
    }

    function _closePopover() {
        if (_activePopover) {
            _activePopover.remove();
            _activePopover = null;
        }
    }

    document.addEventListener('click', (e) => {
        if (_activePopover && !_activePopover.contains(e.target) && !e.target.closest('.wms-excel-btn')) {
            _closePopover();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') _closePopover();
    });

    function _isFilterableHeader(th) {
        if (!th) return false;
        if (th.hasAttribute('data-no-filter')) return false;
        if (th.querySelector('input[type="checkbox"], input[type="radio"]')) return false;
        const txt = _norm(th.textContent);
        if (!txt || SKIP_HEADERS.has(txt)) return false;
        return true;
    }

    function _shouldEnhance(table) {
        if (!table || table.hasAttribute('data-no-filter')) return false;
        if (table.closest('[id*="modal"], [id*="Modal"]')) return false;
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        if (!thead || !tbody) return false;
        const headerRows = thead.querySelectorAll('tr');
        if (!headerRows.length) return false;
        const ths = headerRows[0].querySelectorAll('th');
        if (ths.length < 2) return false;
        // Já possui linha de filtro (nativa ou injetada)
        if (thead.querySelector('tr.wms-filter-row') || thead.querySelector('input.filter-input, input.wms-filter-input')) {
            return false;
        }
        return true;
    }

    function _applyFilter(table) {
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        if (!thead || !tbody) return;

        const inputs = [...thead.querySelectorAll('tr.wms-filter-row input.wms-filter-input')];
        const activeText = inputs
            .map(inp => ({ col: Number(inp.dataset.col), val: _norm(inp.value) }))
            .filter(f => f.val !== '');

        const excelMap = table._wmsExcelFilters || {};
        const activeExcel = Object.entries(excelMap)
            .map(([col, cfg]) => ({ col: Number(col), cfg }))
            .filter(x => x.cfg && (x.cfg.cond || x.cfg.selected instanceof Set));

        // Atualiza destaque visual dos botões ▾
        thead.querySelectorAll('tr.wms-filter-row .wms-excel-btn').forEach(btn => {
            const c = Number(btn.dataset.col);
            const hasEx = !!(excelMap[c] && (excelMap[c].cond || excelMap[c].selected instanceof Set));
            btn.classList.toggle('active', hasEx);
        });

        const hasAnyFilter = activeText.length > 0 || activeExcel.length > 0;
        const clearBtn = thead.querySelector('tr.wms-filter-row .wms-filter-clear');
        if (clearBtn) clearBtn.style.display = hasAnyFilter ? 'inline-flex' : 'none';

        // Remove mensagem temporária anterior
        const oldEmpty = tbody.querySelector('tr.wms-filter-empty');
        if (oldEmpty) oldEmpty.remove();

        const rows = [...tbody.querySelectorAll('tr')];
        let visibleCount = 0;

        rows.forEach(tr => {
            const cells = tr.querySelectorAll('td');
            // Linha de aviso/empty original com colspan
            if (cells.length === 1 && cells[0].hasAttribute('colspan')) {
                tr.style.display = hasAnyFilter ? 'none' : '';
                return;
            }
            if (!hasAnyFilter) {
                tr.style.display = '';
                visibleCount++;
                return;
            }
            const matchText = activeText.every(f => {
                const cell = cells[f.col];
                return cell ? _norm(cell.textContent).includes(f.val) : false;
            });
            const matchExcel = matchText && activeExcel.every(({ col, cfg }) => {
                const cell = cells[col];
                if (!cell) return false;
                const rawText = cell.textContent || '';
                const clean = _cleanCellText(rawText);
                const key = clean || '(Vazio)';
                if (cfg.cond === 'filled' && _isCellEmpty(rawText)) return false;
                if (cfg.cond === 'empty' && !_isCellEmpty(rawText)) return false;
                if (cfg.cond === 'nonzero' || cfg.cond === 'zero' || cfg.cond === 'pos' || cfg.cond === 'neg') {
                    const num = _parseNumValue(rawText);
                    if (num === null) return false;
                    if (cfg.cond === 'nonzero' && num === 0) return false;
                    if (cfg.cond === 'zero' && num !== 0) return false;
                    if (cfg.cond === 'pos' && num <= 0) return false;
                    if (cfg.cond === 'neg' && num >= 0) return false;
                }
                if (cfg.selected instanceof Set && !cfg.selected.has(key)) return false;
                return true;
            });
            tr.style.display = matchExcel ? '' : 'none';
            if (matchExcel) visibleCount++;
        });

        if (hasAnyFilter && visibleCount === 0 && rows.length > 0) {
            const colCount = thead.querySelector('tr')?.querySelectorAll('th').length || 1;
            const emptyTr = document.createElement('tr');
            emptyTr.className = 'wms-filter-empty';
            emptyTr.innerHTML = `<td colspan="${colCount}" style="text-align:center;padding:1.25rem;color:var(--text-secondary);font-size:0.82rem;">Nenhum registro encontrado para os filtros informados.</td>`;
            tbody.appendChild(emptyTr);
        }

        // Exibe contagem parcial filtrada + total no cabeçalho do card
        const card = table.closest('.card');
        const header = card && card.querySelector('.card-header');
        if (header) {
            let badge = header.querySelector('.wms-filter-count-badge');
            const totalRows = rows.filter(tr => {
                if (tr.classList.contains('wms-filter-empty')) return false;
                const c = tr.querySelectorAll('td');
                return !(c.length === 1 && c[0].hasAttribute('colspan'));
            }).length;
            if (hasAnyFilter) {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'wms-filter-count-badge';
                    const rightBox = header.querySelector(':scope > div:last-child');
                    if (rightBox && rightBox !== header.querySelector('h3, h2')) {
                        rightBox.prepend(badge);
                    } else {
                        header.appendChild(badge);
                    }
                }
                badge.textContent = `Filtrados: ${visibleCount.toLocaleString('pt-BR')} (de ${totalRows.toLocaleString('pt-BR')} na tabela)`;
                badge.style.display = 'inline-flex';
            } else if (badge) {
                badge.style.display = 'none';
            }
        }
    }

    function _parseSortValue(text) {
        const raw = String(text ?? '').trim();
        if (!raw || raw === '-' || raw === '—') return { type: 'empty', val: '' };
        // Data dd/mm/aaaa
        const dm = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (dm) return { type: 'num', val: Number(`${dm[3]}${dm[2]}${dm[1]}`) };
        // Número puro, moeda ou ID numérico (#2, #3085, 1.250,50)
        const numClean = raw.replace(/^#/, '').replace(/^R\$\s*/i, '').replace(/\./g, '').replace(',', '.').replace(/%$/, '').trim();
        if (/^-?\d+(\.\d+)?$/.test(numClean)) {
            return { type: 'num', val: Number(numClean) };
        }
        return { type: 'str', val: _norm(raw) };
    }

    function _sortTable(table, colIdx, dir) {
        const tbody = table.querySelector('tbody');
        if (!tbody) return;
        const rows = [...tbody.querySelectorAll('tr')];
        const dataRows = [];
        const tailRows = [];
        rows.forEach(tr => {
            const cells = tr.querySelectorAll('td');
            if (tr.classList.contains('wms-filter-empty') || (cells.length === 1 && cells[0].hasAttribute('colspan'))) {
                tailRows.push(tr);
            } else {
                dataRows.push(tr);
            }
        });

        dataRows.sort((a, b) => {
            const ta = a.querySelectorAll('td')[colIdx]?.textContent || '';
            const tb = b.querySelectorAll('td')[colIdx]?.textContent || '';
            const pa = _parseSortValue(ta);
            const pb = _parseSortValue(tb);
            if (pa.type === 'empty' && pb.type !== 'empty') return 1;
            if (pb.type === 'empty' && pa.type !== 'empty') return -1;
            let cmp = 0;
            if (pa.type === 'num' && pb.type === 'num') {
                cmp = pa.val - pb.val;
            } else {
                cmp = String(ta).trim().localeCompare(String(tb).trim(), 'pt-BR', { numeric: true, sensitivity: 'base' });
            }
            return dir === 'desc' ? -cmp : cmp;
        });

        dataRows.forEach(tr => tbody.appendChild(tr));
        tailRows.forEach(tr => tbody.appendChild(tr));
    }

    function _openExcelPopover(table, colIdx, label, anchorBtn) {
        if (_activePopover && _activePopover._anchor === anchorBtn) {
            _closePopover();
            return;
        }
        _closePopover();

        const tbody = table.querySelector('tbody');
        if (!tbody) return;

        // Coleta valores únicos da coluna e detecta se a coluna é numérica
        const valueCounts = new Map();
        let numCount = 0;
        let totalCells = 0;
        [...tbody.querySelectorAll('tr')].forEach(tr => {
            if (tr.classList.contains('wms-filter-empty')) return;
            const cells = tr.querySelectorAll('td');
            if (cells.length === 1 && cells[0].hasAttribute('colspan')) return;
            const cell = cells[colIdx];
            if (!cell) return;
            totalCells++;
            const raw = cell.textContent || '';
            const clean = _cleanCellText(raw);
            const key = clean || '(Vazio)';
            valueCounts.set(key, (valueCounts.get(key) || 0) + 1);
            if (_parseNumValue(raw) !== null) numCount++;
        });

        const isNumericCol = totalCells > 0 && numCount >= Math.max(1, Math.floor(totalCells * 0.4));
        const uniqueVals = [...valueCounts.keys()].sort((a, b) => {
            if (a === '(Vazio)') return 1;
            if (b === '(Vazio)') return -1;
            return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
        });

        table._wmsExcelFilters = table._wmsExcelFilters || {};
        const prevCfg = table._wmsExcelFilters[colIdx] || {};
        let draftCond = prevCfg.cond || '';
        let draftSelected = prevCfg.selected instanceof Set ? new Set(prevCfg.selected) : null;

        const pop = document.createElement('div');
        pop.className = 'wms-excel-popover';
        pop._anchor = anchorBtn;

        const condButtons = [
            { id: '', lbl: 'Todos' },
            { id: 'filled', lbl: 'Preenchidos' },
            { id: 'empty', lbl: 'Vazios / Sem valor' }
        ];
        if (isNumericCol) {
            condButtons.push(
                { id: 'nonzero', lbl: 'Com diferença (≠ 0)' },
                { id: 'zero', lbl: 'Zerados (= 0)' },
                { id: 'pos', lbl: 'Positivos (> 0)' },
                { id: 'neg', lbl: 'Negativos (< 0)' }
            );
        }

        pop.innerHTML = `
            <div class="wms-excel-pop-head">
                <span>Filtro: ${label}</span>
                <span style="cursor:pointer;color:var(--text-secondary);" data-act="close">✕</span>
            </div>
            <div class="wms-excel-pop-sec">
                <div class="wms-excel-sort-row">
                    <button type="button" class="wms-excel-chip" data-act="sort-asc">▲ A → Z / Menor</button>
                    <button type="button" class="wms-excel-chip" data-act="sort-desc">▼ Z → A / Maior</button>
                </div>
            </div>
            <div class="wms-excel-pop-sec">
                <div style="font-size:0.68rem;color:var(--text-secondary);font-weight:700;text-transform:uppercase;">Característica do Conteúdo</div>
                <div class="wms-excel-cond-grid">
                    ${condButtons.map(b => `<button type="button" class="wms-excel-chip ${draftCond === b.id ? 'active' : ''}" data-cond="${b.id}">${b.lbl}</button>`).join('')}
                </div>
            </div>
            <div class="wms-excel-pop-sec" style="border-bottom:none;padding-bottom:0.25rem;">
                <input type="text" class="wms-excel-search" placeholder="🔍 Pesquisar valores na coluna...">
            </div>
            <div class="wms-excel-list"></div>
            <div class="wms-excel-pop-foot">
                <button type="button" class="wms-excel-chip" data-act="clear" style="color:#f87171;border-color:rgba(239,68,68,0.35);">Limpar Coluna</button>
                <div style="display:flex;gap:0.35rem;">
                    <button type="button" class="wms-excel-chip" data-act="close">Cancelar</button>
                    <button type="button" class="wms-excel-chip active" data-act="apply">Aplicar</button>
                </div>
            </div>
        `;

        const listEl = pop.querySelector('.wms-excel-list');
        const searchEl = pop.querySelector('.wms-excel-search');

        const renderList = (q = '') => {
            const qNorm = _norm(q);
            const shown = qNorm ? uniqueVals.filter(v => _norm(v).includes(qNorm)) : uniqueVals;
            const allChecked = !draftSelected || shown.every(v => draftSelected.has(v));
            let html = `
                <label class="wms-excel-item" style="font-weight:700;border-bottom:1px solid var(--border-color);padding-bottom:0.3rem;margin-bottom:0.15rem;">
                    <input type="checkbox" data-all="1" ${allChecked ? 'checked' : ''}>
                    <span>(Selecionar Tudo)</span>
                    <small>${shown.length}</small>
                </label>
            `;
            const maxItems = 350;
            shown.slice(0, maxItems).forEach(v => {
                const chk = !draftSelected || draftSelected.has(v);
                const safeV = v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
                html += `
                    <label class="wms-excel-item">
                        <input type="checkbox" data-val="${safeV}" ${chk ? 'checked' : ''}>
                        <span title="${safeV}">${safeV}</span>
                        <small>${valueCounts.get(v) || 0}</small>
                    </label>
                `;
            });
            if (shown.length > maxItems) {
                html += `<div style="font-size:0.68rem;color:var(--text-secondary);text-align:center;padding:0.25rem;">Mostrando ${maxItems} de ${shown.length} valores (use a busca acima).</div>`;
            }
            listEl.innerHTML = html;
        };

        renderList();
        searchEl.addEventListener('input', () => renderList(searchEl.value));

        listEl.addEventListener('change', (e) => {
            const cb = e.target;
            if (!cb || cb.type !== 'checkbox') return;
            if (cb.dataset.all) {
                const qNorm = _norm(searchEl.value);
                const shown = qNorm ? uniqueVals.filter(v => _norm(v).includes(qNorm)) : uniqueVals;
                if (cb.checked) {
                    if (draftSelected) {
                        shown.forEach(v => draftSelected.add(v));
                        if (draftSelected.size >= uniqueVals.length) draftSelected = null;
                    }
                } else {
                    if (!draftSelected) draftSelected = new Set(uniqueVals);
                    shown.forEach(v => draftSelected.delete(v));
                }
                renderList(searchEl.value);
            } else {
                const val = cb.dataset.val;
                if (!draftSelected) draftSelected = new Set(uniqueVals);
                if (cb.checked) draftSelected.add(val);
                else draftSelected.delete(val);
                if (draftSelected.size >= uniqueVals.length) draftSelected = null;
                const allCb = listEl.querySelector('input[data-all="1"]');
                if (allCb) allCb.checked = !draftSelected;
            }
        });

        pop.addEventListener('click', (e) => {
            const condBtn = e.target.closest('[data-cond]');
            if (condBtn) {
                draftCond = condBtn.dataset.cond || '';
                pop.querySelectorAll('[data-cond]').forEach(b => b.classList.toggle('active', b === condBtn));
                return;
            }
            const actBtn = e.target.closest('[data-act]');
            if (!actBtn) return;
            const act = actBtn.dataset.act;
            if (act === 'close') {
                _closePopover();
            } else if (act === 'sort-asc' || act === 'sort-desc') {
                const dir = act === 'sort-asc' ? 'asc' : 'desc';
                const headerThs = [...(table.querySelector('thead tr')?.querySelectorAll('th') || [])];
                table.dataset.wmsSortCol = String(colIdx);
                table.dataset.wmsSortDir = dir;
                headerThs.forEach((otherTh, oIdx) => {
                    otherTh.classList.remove('wms-sort-asc', 'wms-sort-desc');
                    const oInd = otherTh.querySelector('.wms-sort-ind');
                    if (oInd) oInd.textContent = oIdx === colIdx ? (dir === 'asc' ? '▲' : '▼') : '⇅';
                    if (oIdx === colIdx) otherTh.classList.add(dir === 'asc' ? 'wms-sort-asc' : 'wms-sort-desc');
                });
                _sortTable(table, colIdx, dir);
                _closePopover();
            } else if (act === 'clear') {
                delete table._wmsExcelFilters[colIdx];
                const inp = table.querySelector(`thead tr.wms-filter-row input.wms-filter-input[data-col="${colIdx}"]`);
                if (inp) inp.value = '';
                _applyFilter(table);
                _closePopover();
            } else if (act === 'apply') {
                if (!draftCond && !draftSelected) {
                    delete table._wmsExcelFilters[colIdx];
                } else {
                    table._wmsExcelFilters[colIdx] = { cond: draftCond, selected: draftSelected };
                }
                _applyFilter(table);
                _closePopover();
            }
        });

        document.body.appendChild(pop);
        _activePopover = pop;

        // Posiciona abaixo do botão âncora sem sair da tela
        const rect = anchorBtn.getBoundingClientRect();
        const popW = pop.offsetWidth || 270;
        const popH = pop.offsetHeight || 340;
        let left = Math.min(rect.left, window.innerWidth - popW - 8);
        if (left < 8) left = 8;
        let top = rect.bottom + 4;
        if (top + popH > window.innerHeight - 8) {
            top = Math.max(8, rect.top - popH - 4);
        }
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
        searchEl.focus();
    }

    function _ensureSheetJS() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        return new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-wms-xlsx]');
            if (existing) {
                const t = setInterval(() => {
                    if (window.XLSX) { clearInterval(t); resolve(window.XLSX); }
                }, 80);
                setTimeout(() => { clearInterval(t); reject(new Error('Timeout ao carregar biblioteca Excel.')); }, 10000);
                return;
            }
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            s.dataset.wmsXlsx = '1';
            s.onload = () => resolve(window.XLSX);
            s.onerror = () => reject(new Error('Falha ao carregar biblioteca Excel (XLSX).'));
            document.head.appendChild(s);
        });
    }

    function _getReportTitle(table) {
        const card = table.closest('.card');
        const h = card && card.querySelector('.card-header h3, .card-header h2, .card-header strong');
        let txt = h ? h.textContent.replace(/\s+/g, ' ').trim() : '';
        // Remove possíveis nomes de ícones material-icons-round concatenados
        if (h) {
            const clone = h.cloneNode(true);
            clone.querySelectorAll('.material-icons, .material-icons-round').forEach(i => i.remove());
            txt = clone.textContent.replace(/\s+/g, ' ').trim();
        }
        return txt || 'Relatório WMS';
    }

    function _extractTableData(table) {
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        if (!thead || !tbody) return { headers: [], rows: [] };
        const ths = [...(thead.querySelector('tr')?.querySelectorAll('th') || [])];
        const cols = [];
        ths.forEach((th, idx) => {
            if (!_isFilterableHeader(th)) return;
            const clone = th.cloneNode(true);
            clone.querySelectorAll('.wms-sort-ind').forEach(el => el.remove());
            cols.push({ idx, label: clone.textContent.replace(/\s+/g, ' ').trim() });
        });
        const rows = [];
        [...tbody.querySelectorAll('tr')].forEach(tr => {
            if (tr.style.display === 'none' || tr.classList.contains('wms-filter-empty')) return;
            const cells = tr.querySelectorAll('td');
            if (cells.length === 1 && cells[0].hasAttribute('colspan')) return;
            rows.push(cols.map(c => {
                const raw = (cells[c.idx]?.textContent || '').replace(/\s+/g, ' ').trim();
                return raw;
            }));
        });
        return { headers: cols.map(c => c.label), rows };
    }

    async function _exportTableExcel(table) {
        const { headers, rows } = _extractTableData(table);
        if (!rows.length) {
            alert('Nenhum registro visível para exportar.');
            return;
        }
        try {
            const XLSX = await _ensureSheetJS();
            const title = _getReportTitle(table);
            const aoa = [headers, ...rows.map(r => r.map(v => {
                const num = _parseNumValue(v);
                return num !== null ? num : v;
            }))];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            ws['!cols'] = headers.map((h, i) => {
                const maxLen = Math.max(h.length, ...rows.slice(0, 100).map(r => String(r[i] || '').length));
                return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
            });
            const wb = XLSX.utils.book_new();
            const sheetName = title.replace(/[\\\/\?\*\[\]:]/g, '').slice(0, 31) || 'Relatorio';
            XLSX.utils.book_append_sheet(wb, ws, sheetName);
            const slug = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'relatorio_wms';
            const dt = new Date().toISOString().slice(0, 10);
            XLSX.writeFile(wb, `${slug}_${dt}.xlsx`);
        } catch (err) {
            alert('Erro ao exportar Excel: ' + (err.message || err));
        }
    }

    function _printTablePdf(table) {
        const { headers, rows } = _extractTableData(table);
        if (!rows.length) {
            alert('Nenhum registro visível para imprimir.');
            return;
        }
        const title = _getReportTitle(table);
        const filial = document.getElementById('wmsFilialBadge')?.textContent?.trim()
            || document.querySelector('[onclick*="abrirSeletorFilial"]')?.textContent?.trim()
            || 'WMS';
        const nowStr = new Date().toLocaleString('pt-BR');
        const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>${esc(title)}</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; font-size: 11px; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1e293b; padding-bottom: 8px; margin-bottom: 10px; }
  .head h1 { margin: 0; font-size: 16px; color: #0f172a; }
  .meta { font-size: 10px; color: #475569; text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; font-size: 10px; text-transform: uppercase; color: #0f172a; }
  tr:nth-child(even) td { background: #f8fafc; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div style="font-size:10px;color:#475569;font-weight:700;">BÚSSOLA WMS • ${esc(filial)}</div>
      <h1>${esc(title)}</h1>
    </div>
    <div class="meta">
      <div>Emitido em: ${esc(nowStr)}</div>
      <div>Registros: <strong>${rows.length.toLocaleString('pt-BR')}</strong></div>
    </div>
  </div>
  <table>
    <thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };<\/script>
</body>
</html>`;
        const win = window.open('', '_blank');
        if (!win) {
            alert('Permita pop-ups no navegador para gerar a impressão em PDF.');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    }

    function _injectExportButtons(table) {
        const card = table.closest('.card');
        const header = card && card.querySelector('.card-header');
        if (!header || header.querySelector('.wms-grid-export-wrap')) return;
        const wrap = document.createElement('div');
        wrap.className = 'wms-grid-export-wrap';

        const btnXlsx = document.createElement('button');
        btnXlsx.type = 'button';
        btnXlsx.className = 'wms-export-btn wms-export-xlsx';
        btnXlsx.title = 'Exportar registros visíveis para Excel (.xlsx)';
        btnXlsx.textContent = '📊 Excel';
        btnXlsx.addEventListener('click', () => _exportTableExcel(table));

        const btnPdf = document.createElement('button');
        btnPdf.type = 'button';
        btnPdf.className = 'wms-export-btn wms-export-pdf';
        btnPdf.title = 'Imprimir ou salvar registros visíveis em PDF';
        btnPdf.textContent = '🖨️ PDF';
        btnPdf.addEventListener('click', () => _printTablePdf(table));

        wrap.appendChild(btnXlsx);
        wrap.appendChild(btnPdf);

        const rightBox = header.querySelector(':scope > div:last-child');
        if (rightBox && rightBox !== header.querySelector('h3, h2')) {
            rightBox.prepend(wrap);
        } else {
            header.appendChild(wrap);
        }
    }

    function enhanceTable(table) {
        if (!_shouldEnhance(table)) return;
        _injectExportButtons(table);
        const thead = table.querySelector('thead');
        const headerRow = thead.querySelector('tr');
        const ths = [...headerRow.querySelectorAll('th')];
        thead.classList.add('wms-grid-thead');

        // Garante container com rolagem própria para que o thead (títulos + filtros) fique fixo ao rolar
        const parent = table.parentElement;
        if (parent && !parent.classList.contains('wms-grid-scroll-wrap')) {
            const isDedicatedWrap = parent.tagName === 'DIV' && (
                (parent.getAttribute('style') || '').toLowerCase().includes('overflow') ||
                parent.classList.contains('table-responsive') ||
                parent.classList.contains('table-container')
            ) && !parent.classList.contains('card') && !parent.classList.contains('card-body');

            if (isDedicatedWrap) {
                parent.classList.add('wms-grid-scroll-wrap');
            } else {
                const wrap = document.createElement('div');
                wrap.className = 'wms-grid-scroll-wrap';
                parent.insertBefore(wrap, table);
                wrap.appendChild(table);
            }
        }

        const filterTr = document.createElement('tr');
        filterTr.className = 'wms-filter-row';

        let lastNonFilterCol = -1;
        ths.forEach((th, idx) => { if (!_isFilterableHeader(th)) lastNonFilterCol = idx; });

        ths.forEach((th, idx) => {
            const fTh = document.createElement('th');
            if (_isFilterableHeader(th)) {
                const label = th.textContent.trim();

                // Torna o título da coluna clicável para ordenação (crescente / decrescente)
                if (!th.dataset.wmsSortable) {
                    th.dataset.wmsSortable = '1';
                    th.classList.add('wms-sortable-th');
                    th.title = `Ordenar por ${label}`;
                    const ind = document.createElement('span');
                    ind.className = 'wms-sort-ind';
                    ind.textContent = '⇅';
                    th.appendChild(ind);
                    th.addEventListener('click', () => {
                        const prevCol = Number(table.dataset.wmsSortCol ?? -1);
                        const prevDir = table.dataset.wmsSortDir || '';
                        const nextDir = (prevCol === idx && prevDir === 'asc') ? 'desc' : 'asc';
                        table.dataset.wmsSortCol = String(idx);
                        table.dataset.wmsSortDir = nextDir;
                        ths.forEach((otherTh, oIdx) => {
                            otherTh.classList.remove('wms-sort-asc', 'wms-sort-desc');
                            const oInd = otherTh.querySelector('.wms-sort-ind');
                            if (oInd) oInd.textContent = oIdx === idx ? (nextDir === 'asc' ? '▲' : '▼') : '⇅';
                        });
                        th.classList.add(nextDir === 'asc' ? 'wms-sort-asc' : 'wms-sort-desc');
                        _sortTable(table, idx, nextDir);
                    });
                }

                const wrap = document.createElement('div');
                wrap.className = 'wms-filter-cell-wrap';

                const inp = document.createElement('input');
                inp.type = 'text';
                inp.className = 'wms-filter-input';
                inp.dataset.col = String(idx);
                inp.placeholder = `🔍 ${label}`;
                inp.title = `Filtrar por ${label}`;
                inp.autocomplete = 'off';
                inp.addEventListener('input', () => _applyFilter(table));
                inp.addEventListener('click', (e) => e.stopPropagation());

                const exBtn = document.createElement('button');
                exBtn.type = 'button';
                exBtn.className = 'wms-excel-btn';
                exBtn.dataset.col = String(idx);
                exBtn.title = `Filtro avançado estilo Excel (${label})`;
                exBtn.textContent = '▾';
                exBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    _openExcelPopover(table, idx, label, exBtn);
                });

                wrap.appendChild(inp);
                wrap.appendChild(exBtn);
                fTh.appendChild(wrap);
            } else if (idx === lastNonFilterCol) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'wms-filter-clear';
                btn.title = 'Limpar filtros da tabela';
                btn.textContent = '✕ Limpar';
                btn.style.display = 'none';
                btn.addEventListener('click', () => {
                    filterTr.querySelectorAll('input.wms-filter-input').forEach(i => { i.value = ''; });
                    table._wmsExcelFilters = {};
                    _applyFilter(table);
                });
                fTh.appendChild(btn);
            }
            filterTr.appendChild(fTh);
        });

        thead.appendChild(filterTr);

        // Reaplica filtros automaticamente se o tbody for atualizado via JS (paginação, sync, etc.)
        const tbody = table.querySelector('tbody');
        if (tbody && !tbody.dataset.wmsFilterObs) {
            tbody.dataset.wmsFilterObs = '1';
            const tbObs = new MutationObserver(() => {
                if (thead.querySelector('tr.wms-filter-row input.wms-filter-input')) {
                    const hasText = [...thead.querySelectorAll('tr.wms-filter-row input.wms-filter-input')].some(i => i.value.trim() !== '');
                    const hasEx = table._wmsExcelFilters && Object.keys(table._wmsExcelFilters).length > 0;
                    if (hasText || hasEx) _applyFilter(table);
                }
            });
            tbObs.observe(tbody, { childList: true });
        }
    }

    function applyAll(root = document) {
        const scope = root.querySelectorAll ? root : document;
        scope.querySelectorAll('table').forEach(enhanceTable);
    }

    function init() {
        applyAll(document);
        if (_observer) return;
        const target = document.querySelector('.content-wrapper') || document.body;
        _observer = new MutationObserver((mutations) => {
            const hasNewTable = mutations.some(m => [...m.addedNodes].some(n =>
                n.nodeType === 1 && (n.tagName === 'TABLE' || (n.querySelector && n.querySelector('table')))
            ));
            if (hasNewTable) {
                clearTimeout(_timer);
                applyAll(target);
                return;
            }
            clearTimeout(_timer);
            _timer = setTimeout(() => applyAll(target), 40);
        });
        _observer.observe(target, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return { init, applyAll, enhanceTable };
})();
