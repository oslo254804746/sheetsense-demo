import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Columns2,
  Download,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import type {
  CompareOptionsConfig,
  CsvOptionsConfig,
  ExportFormat,
  ExportScope,
  HeaderModeType,
  HtmlOptionsConfig,
  ViewMode,
} from '../types/diff';

interface ControlToolbarProps {
  viewMode: ViewMode;
  compareOptions: CompareOptionsConfig;
  htmlOptions: HtmlOptionsConfig;
  csvOptions: CsvOptionsConfig;
  hasCsvInput: boolean;
  isWorkbook: boolean;
  detectedColumns: string[];
  searchQuery: string;
  onlyChangedRows: boolean;
  hunkCount: number;
  activeHunkCursor: number;
  onChangeViewMode: (mode: ViewMode) => void;
  onUpdateCompare: (next: CompareOptionsConfig) => void;
  onUpdateHtml: (next: HtmlOptionsConfig) => void;
  onUpdateCsv: (next: CsvOptionsConfig) => void;
  onResetOptions: () => void;
  onChangeSearch: (q: string) => void;
  onToggleOnlyChangedRows: () => void;
  onStepHunk: (dir: -1 | 1) => void;
  onExport: (format: ExportFormat, scope: ExportScope) => void;
}

export function ControlToolbar({
  viewMode,
  compareOptions,
  htmlOptions,
  csvOptions,
  hasCsvInput,
  isWorkbook,
  detectedColumns,
  searchQuery,
  onlyChangedRows,
  hunkCount,
  activeHunkCursor,
  onChangeViewMode,
  onUpdateCompare,
  onUpdateHtml,
  onUpdateCsv,
  onResetOptions,
  onChangeSearch,
  onToggleOnlyChangedRows,
  onStepHunk,
  onExport,
}: ControlToolbarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [activeDraft, setActiveDraft] = useState<{
    field: 'pk' | 'ignored' | 'eps';
    value: string;
  } | null>(null);

  const pkDisplay =
    activeDraft?.field === 'pk' ? activeDraft.value : compareOptions.primaryKeys.join(', ');
  const ignoredDisplay =
    activeDraft?.field === 'ignored'
      ? activeDraft.value
      : compareOptions.ignoredColumns.join(', ');
  const epsilonDisplay =
    activeDraft?.field === 'eps'
      ? activeDraft.value
      : compareOptions.ignoreEpsilon !== null
        ? String(compareOptions.ignoreEpsilon)
        : '';

  const exportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handler = (ev: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(ev.target as Node)) {
        setExportOpen(false);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [exportOpen]);

  const toggleColumnList = (list: string[], col: string): string[] =>
    list.includes(col) ? list.filter((c) => c !== col) : [...list, col];

  const parseCommaList = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const activeCustomCount =
    compareOptions.primaryKeys.length +
    compareOptions.ignoredColumns.length +
    (compareOptions.ignoreWhitespace ? 1 : 0) +
    (compareOptions.ignoreCase ? 1 : 0) +
    (compareOptions.ignoreEpsilon !== null ? 1 : 0) +
    (!compareOptions.ordered ? 1 : 0) +
    (compareOptions.header.mode !== 'auto' ? 1 : 0);

  return (
    <>
      <div className="control-toolbar">
        <div className="toolbar-group">
          <div className="segmented" role="tablist" aria-label="视图模式">
            <button
              id="tab-view-unified"
              type="button"
              role="tab"
              aria-selected={viewMode === 'unified'}
              className={`segmented-btn ${viewMode === 'unified' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('unified')}
            >
              <Table2 size={13} />
              合并差异视图
            </button>
            <button
              id="tab-view-split"
              type="button"
              role="tab"
              aria-selected={viewMode === 'split'}
              className={`segmented-btn ${viewMode === 'split' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('split')}
            >
              <Columns2 size={13} />
              双栏并排视图
            </button>
            <button
              id="tab-view-inspector"
              type="button"
              role="tab"
              aria-selected={viewMode === 'inspector'}
              className={`segmented-btn ${viewMode === 'inspector' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('inspector')}
            >
              <Code2 size={13} />
              SDK 标准输出
            </button>
          </div>

          <div className="segmented" title="切换跨位置移动行的展示方式">
            <button
              id="btn-move-follow"
              type="button"
              className={`segmented-btn ${compareOptions.moveStrategy === 'follow' ? 'is-active' : ''}`}
              onClick={() => onUpdateCompare({ ...compareOptions, moveStrategy: 'follow' })}
            >
              跟随新位置
            </button>
            <button
              id="btn-move-split"
              type="button"
              className={`segmented-btn ${compareOptions.moveStrategy === 'split' ? 'is-active' : ''}`}
              onClick={() => onUpdateCompare({ ...compareOptions, moveStrategy: 'split' })}
            >
              拆分为删+增
            </button>
          </div>

          <button
            id="btn-toggle-all-rows"
            type="button"
            className={`btn ${compareOptions.showUnchangedRows ? 'btn-active' : ''}`}
            style={{ height: 30 }}
            onClick={() =>
              onUpdateCompare({
                ...compareOptions,
                showUnchangedRows: !compareOptions.showUnchangedRows,
              })
            }
          >
            {compareOptions.showUnchangedRows ? '已展开全部行' : '折叠未改行'}
          </button>

          <button
            id="btn-toggle-only-changes"
            type="button"
            className={`btn ${onlyChangedRows ? 'btn-active' : ''}`}
            style={{ height: 30 }}
            onClick={onToggleOnlyChangedRows}
          >
            仅看变更行
          </button>
        </div>

        <div className="toolbar-group">
          {viewMode !== 'inspector' && (
            <>
              <div className="search-box">
                <Search size={13} className="search-icon" />
                <input
                  id="input-row-search"
                  type="text"
                  className="search-input"
                  placeholder="搜索单元格内容..."
                  value={searchQuery}
                  onChange={(e) => onChangeSearch(e.target.value)}
                />
                {searchQuery && (
                  <button
                    id="btn-clear-search"
                    type="button"
                    className="search-clear"
                    onClick={() => onChangeSearch('')}
                    aria-label="清空搜索"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="hunk-stepper" title="在当前表的变更行之间快速跳转">
                <span className="hunk-count">
                  {hunkCount === 0 ? '0 处变更' : `${activeHunkCursor + 1} / ${hunkCount}`}
                </span>
                <button
                  id="btn-prev-diff"
                  type="button"
                  className="hunk-nav-btn"
                  disabled={hunkCount === 0}
                  onClick={() => onStepHunk(-1)}
                  aria-label="上一处变更"
                  title="上一处变更"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  id="btn-next-diff"
                  type="button"
                  className="hunk-nav-btn"
                  disabled={hunkCount === 0}
                  onClick={() => onStepHunk(1)}
                  aria-label="下一处变更"
                  title="下一处变更"
                >
                  <ChevronDown size={14} />
                </button>
              </div>
            </>
          )}

          <button
            id="btn-toggle-params"
            type="button"
            className={`btn ${drawerOpen || activeCustomCount > 0 ? 'btn-active' : ''}`}
            style={{ height: 30 }}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <SlidersHorizontal size={13} />
            比对参数{activeCustomCount > 0 ? ` (${activeCustomCount})` : ''}
          </button>

          <div className="dropdown-anchor" ref={exportRef}>
            <button
              id="btn-export-menu"
              type="button"
              className="btn btn-primary"
              style={{ height: 30 }}
              onClick={() => setExportOpen((v) => !v)}
            >
              <Download size={13} />
              导出报告
              <ChevronDown size={13} />
            </button>

            {exportOpen && (
              <div className="dropdown-menu" role="menu">
                <div className="dropdown-section-label">
                  {isWorkbook ? '导出整个工作簿' : '导出比对报告'}
                </div>
                <button
                  id="export-wb-html"
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('html', 'workbook');
                  }}
                >
                  <span>独立 HTML 网页报告</span>
                  <span className="dropdown-item-ext">.html</span>
                </button>
                <button
                  id="export-wb-md"
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('markdown', 'workbook');
                  }}
                >
                  <span>GitHub / 飞书 Markdown</span>
                  <span className="dropdown-item-ext">.md</span>
                </button>
                <button
                  id="export-wb-csv"
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('csv', 'workbook');
                  }}
                >
                  <span>Daff 兼容 Highlighter</span>
                  <span className="dropdown-item-ext">.csv</span>
                </button>
                <button
                  id="export-wb-json"
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('json', 'workbook');
                  }}
                >
                  <span>StructuredDiff AST</span>
                  <span className="dropdown-item-ext">.json</span>
                </button>

                {isWorkbook && (
                  <>
                    <div className="dropdown-divider" />
                    <div className="dropdown-section-label">仅导出当前工作表</div>
                    <button
                      id="export-sheet-html"
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('html', 'sheet');
                      }}
                    >
                      <span>当前表独立 HTML</span>
                      <span className="dropdown-item-ext">.html</span>
                    </button>
                    <button
                      id="export-sheet-csv"
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('csv', 'sheet');
                      }}
                    >
                      <span>当前表 Daff Patch</span>
                      <span className="dropdown-item-ext">.csv</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {drawerOpen && (
        <div className="options-drawer">
          {/* Card 1: Header Mode & Context Folding */}
          <div className="opt-card">
            <div className="opt-card-title">
              <span>表头识别与冻结区</span>
              <button
                id="btn-reset-options"
                type="button"
                className="btn btn-ghost"
                style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                onClick={onResetOptions}
              >
                <RotateCcw size={11} />
                恢复默认
              </button>
            </div>

            <div className="opt-row">
              <label htmlFor="select-header-mode">表头模式</label>
              <select
                id="select-header-mode"
                className="opt-select"
                value={compareOptions.header.mode}
                onChange={(e) =>
                  onUpdateCompare({
                    ...compareOptions,
                    header: {
                      ...compareOptions.header,
                      mode: e.target.value as HeaderModeType,
                    },
                  })
                }
              >
                <option value="auto">Auto 自动探测（前12行）</option>
                <option value="single">Single 单行表头</option>
                <option value="multi">Multi 多行冻结表头</option>
                <option value="none">None 无表头纯矩阵</option>
              </select>
            </div>

            {compareOptions.header.mode === 'auto' && (
              <div className="opt-row">
                <label htmlFor="input-meta-prefix">元数据行前缀 (Luban)</label>
                <input
                  id="input-meta-prefix"
                  type="text"
                  className="opt-input"
                  style={{ width: 90, fontFamily: 'var(--font-mono)' }}
                  placeholder="如 ##"
                  value={compareOptions.header.metaPrefix}
                  onChange={(e) =>
                    onUpdateCompare({
                      ...compareOptions,
                      header: { ...compareOptions.header, metaPrefix: e.target.value },
                    })
                  }
                />
              </div>
            )}

            {(compareOptions.header.mode === 'single' ||
              compareOptions.header.mode === 'multi') && (
              <div className="opt-row">
                <label htmlFor="input-key-row">主列名行号 (0-based)</label>
                <input
                  id="input-key-row"
                  type="number"
                  min={0}
                  className="opt-input opt-input-num"
                  value={compareOptions.header.keyRow}
                  onChange={(e) =>
                    onUpdateCompare({
                      ...compareOptions,
                      header: {
                        ...compareOptions.header,
                        keyRow: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                />
              </div>
            )}

            {compareOptions.header.mode === 'multi' && (
              <div className="opt-row">
                <label htmlFor="input-frozen-rows">冻结总行数</label>
                <input
                  id="input-frozen-rows"
                  type="number"
                  min={1}
                  className="opt-input opt-input-num"
                  value={compareOptions.header.frozenRows}
                  onChange={(e) =>
                    onUpdateCompare({
                      ...compareOptions,
                      header: {
                        ...compareOptions.header,
                        frozenRows: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                />
              </div>
            )}

            <div className="opt-row">
              <label htmlFor="input-context-rows">折叠保留上下文行数</label>
              <input
                id="input-context-rows"
                type="number"
                min={0}
                max={20}
                className="opt-input opt-input-num"
                disabled={compareOptions.showUnchangedRows}
                value={compareOptions.contextRows}
                onChange={(e) =>
                  onUpdateCompare({
                    ...compareOptions,
                    contextRows: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>
          </div>

          {/* Card 2: Primary Keys */}
          <div className="opt-card">
            <div className="opt-card-title">
              <span>显式主键列 (-k)</span>
              <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontWeight: 400 }}>
                留空则自适应复合键推断
              </span>
            </div>

            <input
              id="input-primary-keys"
              type="text"
              className="opt-input"
              placeholder="逗号分隔列名，如 id, region"
              value={pkDisplay}
              onFocus={() =>
                setActiveDraft({ field: 'pk', value: compareOptions.primaryKeys.join(', ') })
              }
              onChange={(e) => setActiveDraft({ field: 'pk', value: e.target.value })}
              onBlur={() => {
                const raw = pkDisplay;
                setActiveDraft(null);
                onUpdateCompare({
                  ...compareOptions,
                  primaryKeys: parseCommaList(raw),
                });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const raw = pkDisplay;
                  setActiveDraft(null);
                  onUpdateCompare({
                    ...compareOptions,
                    primaryKeys: parseCommaList(raw),
                  });
                }
              }}
            />

            {detectedColumns.length > 0 && (
              <div className="col-chip-cloud" aria-label="点选当前表列名作为主键">
                {detectedColumns.map((col) => {
                  const selected = compareOptions.primaryKeys.includes(col);
                  return (
                    <button
                      key={col}
                      type="button"
                      className={`col-chip ${selected ? 'is-pk' : ''}`}
                      onClick={() =>
                        onUpdateCompare({
                          ...compareOptions,
                          primaryKeys: toggleColumnList(compareOptions.primaryKeys, col),
                          ignoredColumns: compareOptions.ignoredColumns.filter((c) => c !== col),
                        })
                      }
                    >
                      {selected ? `🔑 ${col}` : col}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 3: Ignored Columns */}
          <div className="opt-card">
            <div className="opt-card-title">
              <span>忽略比对列 (-I)</span>
              <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontWeight: 400 }}>
                排除时间戳/备注列噪音
              </span>
            </div>

            <input
              id="input-ignored-cols"
              type="text"
              className="opt-input"
              placeholder="逗号分隔列名，如 updated_at, remark"
              value={ignoredDisplay}
              onFocus={() =>
                setActiveDraft({
                  field: 'ignored',
                  value: compareOptions.ignoredColumns.join(', '),
                })
              }
              onChange={(e) => setActiveDraft({ field: 'ignored', value: e.target.value })}
              onBlur={() => {
                const raw = ignoredDisplay;
                setActiveDraft(null);
                onUpdateCompare({
                  ...compareOptions,
                  ignoredColumns: parseCommaList(raw),
                });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const raw = ignoredDisplay;
                  setActiveDraft(null);
                  onUpdateCompare({
                    ...compareOptions,
                    ignoredColumns: parseCommaList(raw),
                  });
                }
              }}
            />

            {detectedColumns.length > 0 && (
              <div className="col-chip-cloud" aria-label="点选当前表需要忽略的列">
                {detectedColumns.map((col) => {
                  const ignored = compareOptions.ignoredColumns.includes(col);
                  return (
                    <button
                      key={col}
                      type="button"
                      className={`col-chip ${ignored ? 'is-ignored' : ''}`}
                      onClick={() =>
                        onUpdateCompare({
                          ...compareOptions,
                          ignoredColumns: toggleColumnList(compareOptions.ignoredColumns, col),
                          primaryKeys: compareOptions.primaryKeys.filter((c) => c !== col),
                        })
                      }
                    >
                      {col}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 4: Value Normalization, Epsilon & Rendering */}
          <div className="opt-card">
            <div className="opt-card-title">
              <span>容差、规范化与细节高亮</span>
            </div>

            <div className="opt-row">
              <label htmlFor="input-epsilon">浮点数值容差 ε</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  id="input-epsilon"
                  type="text"
                  className="opt-input"
                  style={{ width: 96, fontFamily: 'var(--font-mono)' }}
                  placeholder="如 1e-5"
                  value={epsilonDisplay}
                  onFocus={() =>
                    setActiveDraft({
                      field: 'eps',
                      value:
                        compareOptions.ignoreEpsilon !== null
                          ? String(compareOptions.ignoreEpsilon)
                          : '',
                    })
                  }
                  onBlur={() => setActiveDraft(null)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setActiveDraft({ field: 'eps', value: raw });
                    const trimmed = raw.trim();
                    if (trimmed === '') {
                      onUpdateCompare({ ...compareOptions, ignoreEpsilon: null });
                    } else {
                      const num = Number(trimmed);
                      if (!Number.isNaN(num) && num >= 0) {
                        onUpdateCompare({ ...compareOptions, ignoreEpsilon: num });
                      }
                    }
                  }}
                />
                <button
                  id="btn-preset-epsilon"
                  type="button"
                  className="btn btn-ghost"
                  style={{ height: 28, padding: '0 7px', fontSize: 11 }}
                  onClick={() => {
                    setActiveDraft(null);
                    onUpdateCompare({
                      ...compareOptions,
                      ignoreEpsilon: compareOptions.ignoreEpsilon === 1e-5 ? null : 1e-5,
                    });
                  }}
                >
                  {compareOptions.ignoreEpsilon === 1e-5 ? '清除' : '1e-5'}
                </button>
              </div>
            </div>

            <div className="opt-checkbox-list">
              <label className="opt-check">
                <input
                  id="chk-ignore-ws"
                  type="checkbox"
                  checked={compareOptions.ignoreWhitespace}
                  onChange={(e) =>
                    onUpdateCompare({ ...compareOptions, ignoreWhitespace: e.target.checked })
                  }
                />
                忽略首尾空白
              </label>

              <label className="opt-check">
                <input
                  id="chk-ignore-case"
                  type="checkbox"
                  checked={compareOptions.ignoreCase}
                  onChange={(e) =>
                    onUpdateCompare({ ...compareOptions, ignoreCase: e.target.checked })
                  }
                />
                忽略大小写
              </label>

              <label className="opt-check">
                <input
                  id="chk-unordered"
                  type="checkbox"
                  checked={!compareOptions.ordered}
                  onChange={(e) =>
                    onUpdateCompare({ ...compareOptions, ordered: !e.target.checked })
                  }
                />
                无序模式（忽略移动）
              </label>

              <label className="opt-check">
                <input
                  id="chk-all-cols"
                  type="checkbox"
                  checked={compareOptions.showUnchangedCols}
                  onChange={(e) =>
                    onUpdateCompare({ ...compareOptions, showUnchangedCols: e.target.checked })
                  }
                />
                展示全部列
              </label>

              <label className="opt-check">
                <input
                  id="chk-inline-diff"
                  type="checkbox"
                  checked={htmlOptions.inlineDiff}
                  onChange={(e) => onUpdateHtml({ ...htmlOptions, inlineDiff: e.target.checked })}
                />
                字符级高亮
              </label>

              <label className="opt-check">
                <input
                  id="chk-vis-ws"
                  type="checkbox"
                  checked={htmlOptions.visualizeWhitespace}
                  onChange={(e) =>
                    onUpdateHtml({ ...htmlOptions, visualizeWhitespace: e.target.checked })
                  }
                />
                空白差异符号化 (␣)
              </label>
            </div>

            {hasCsvInput && (
              <div
                style={{
                  borderTop: '1px solid var(--border-hairline)',
                  paddingTop: 7,
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>CSV 解码:</span>
                <select
                  id="select-csv-encoding"
                  className="opt-select"
                  value={csvOptions.encoding}
                  onChange={(e) =>
                    onUpdateCsv({
                      ...csvOptions,
                      encoding: e.target.value as CsvOptionsConfig['encoding'],
                    })
                  }
                >
                  <option value="auto">编码: 自动探测</option>
                  <option value="utf-8">UTF-8</option>
                  <option value="gb18030">GB18030 / GBK</option>
                  <option value="utf-16le">UTF-16 LE</option>
                  <option value="utf-16be">UTF-16 BE</option>
                </select>

                <select
                  id="select-csv-delimiter"
                  className="opt-select"
                  value={csvOptions.delimiter}
                  onChange={(e) => onUpdateCsv({ ...csvOptions, delimiter: e.target.value })}
                >
                  <option value="auto">分隔符: 自动嗅探</option>
                  <option value=",">逗号 (,)</option>
                  <option value="tab">制表符 (Tab)</option>
                  <option value=";">分号 (;)</option>
                  <option value="|">竖线 (|)</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
