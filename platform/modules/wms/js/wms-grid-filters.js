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

    const _norm = (s) => String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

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
        const active = inputs
            .map(inp => ({ col: Number(inp.dataset.col), val: _norm(inp.value) }))
            .filter(f => f.val !== '');

        const clearBtn = thead.querySelector('tr.wms-filter-row .wms-filter-clear');
        if (clearBtn) clearBtn.style.display = active.length > 0 ? 'inline-flex' : 'none';

        // Remove mensagem temporária anterior
        const oldEmpty = tbody.querySelector('tr.wms-filter-empty');
        if (oldEmpty) oldEmpty.remove();

        const rows = [...tbody.querySelectorAll('tr')];
        let visibleCount = 0;

        rows.forEach(tr => {
            const cells = tr.querySelectorAll('td');
            // Linha de aviso/empty original com colspan
            if (cells.length === 1 && cells[0].hasAttribute('colspan')) {
                tr.style.display = active.length > 0 ? 'none' : '';
                return;
            }
            if (!active.length) {
                tr.style.display = '';
                visibleCount++;
                return;
            }
            const match = active.every(f => {
                const cell = cells[f.col];
                return cell ? _norm(cell.textContent).includes(f.val) : false;
            });
            tr.style.display = match ? '' : 'none';
            if (match) visibleCount++;
        });

        if (active.length > 0 && visibleCount === 0 && rows.length > 0) {
            const colCount = thead.querySelector('tr')?.querySelectorAll('th').length || 1;
            const emptyTr = document.createElement('tr');
            emptyTr.className = 'wms-filter-empty';
            emptyTr.innerHTML = `<td colspan="${colCount}" style="text-align:center;padding:1.25rem;color:var(--text-secondary);font-size:0.82rem;">Nenhum registro encontrado para os filtros informados.</td>`;
            tbody.appendChild(emptyTr);
        }
    }

    function enhanceTable(table) {
        if (!_shouldEnhance(table)) return;
        const thead = table.querySelector('thead');
        const headerRow = thead.querySelector('tr');
        const ths = [...headerRow.querySelectorAll('th')];

        const filterTr = document.createElement('tr');
        filterTr.className = 'wms-filter-row';

        let lastNonFilterCol = -1;
        ths.forEach((th, idx) => { if (!_isFilterableHeader(th)) lastNonFilterCol = idx; });

        ths.forEach((th, idx) => {
            const fTh = document.createElement('th');
            if (_isFilterableHeader(th)) {
                const label = th.textContent.trim();
                const inp = document.createElement('input');
                inp.type = 'text';
                inp.className = 'wms-filter-input';
                inp.dataset.col = String(idx);
                inp.placeholder = `🔍 ${label}`;
                inp.title = `Filtrar por ${label}`;
                inp.autocomplete = 'off';
                inp.addEventListener('input', () => _applyFilter(table));
                inp.addEventListener('click', (e) => e.stopPropagation());
                fTh.appendChild(inp);
            } else if (idx === lastNonFilterCol) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'wms-filter-clear';
                btn.title = 'Limpar filtros da tabela';
                btn.textContent = '✕ Limpar';
                btn.style.display = 'none';
                btn.addEventListener('click', () => {
                    filterTr.querySelectorAll('input.wms-filter-input').forEach(i => { i.value = ''; });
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
                    const hasVal = [...thead.querySelectorAll('tr.wms-filter-row input.wms-filter-input')].some(i => i.value.trim() !== '');
                    if (hasVal) _applyFilter(table);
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
        _observer = new MutationObserver(() => {
            clearTimeout(_timer);
            _timer = setTimeout(() => applyAll(target), 80);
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
