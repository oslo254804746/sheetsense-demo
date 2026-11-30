import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, FileSpreadsheet, Loader2 } from 'lucide-react';
import { ControlToolbar } from './components/ControlToolbar';
import { HeaderBar } from './components/HeaderBar';
import { OutputInspector } from './components/OutputInspector';
import { SheetTabBar } from './components/SheetTabBar';
import { SideBySideGrid } from './components/SideBySideGrid';
import { UnifiedDiffGrid } from './components/UnifiedDiffGrid';
import { UploadBench } from './components/UploadBench';
import { SAMPLE_PRESETS, type SamplePreset } from './presets/catalog';
import {
  DEFAULT_COMPARE_OPTIONS,
  DEFAULT_CSV_OPTIONS,
  DEFAULT_HTML_OPTIONS,
  type CompareOptionsConfig,
  type CsvOptionsConfig,
  type DiffOverview,
  type ExportFormat,
  type ExportScope,
  type FileMeta,
  type HtmlOptionsConfig,
  type SheetView,
  type ViewMode,
} from './types/diff';
import { DiffEngineError, DiffWorkerClient } from './worker/diffClient';

const INITIAL_ROW_LIMIT = 600;

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('sheetsense-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });

  const [leftMeta, setLeftMeta] = useState<FileMeta | null>(null);
  const [rightMeta, setRightMeta] = useState<FileMeta | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(SAMPLE_PRESETS[0].id);
  const [uploadCollapsed, setUploadCollapsed] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [compareOptions, setCompareOptions] =
    useState<CompareOptionsConfig>(DEFAULT_COMPARE_OPTIONS);
  const [htmlOptions, setHtmlOptions] = useState<HtmlOptionsConfig>(DEFAULT_HTML_OPTIONS);
  const [csvOptions, setCsvOptions] = useState<CsvOptionsConfig>(DEFAULT_CSV_OPTIONS);

  const [overview, setOverview] = useState<DiffOverview | null>(null);
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(0);
  const [onlyChangedSheets, setOnlyChangedSheets] = useState<boolean>(false);
  const [sheetView, setSheetView] = useState<SheetView | null>(null);

  const [expandedElidedIds, setExpandedElidedIds] = useState<number[]>([]);
  const [rowLimit, setRowLimit] = useState<number>(INITIAL_ROW_LIMIT);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyChangedRows, setOnlyChangedRows] = useState<boolean>(false);
  const [activeHunkCursor, setActiveHunkCursor] = useState<number>(0);

  const [busy, setBusy] = useState<boolean>(true);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revisionKey, setRevisionKey] = useState<number>(1);

  const clientRef = useRef<DiffWorkerClient | null>(null);
  const seqRef = useRef<number>(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('sheetsense-theme', theme);
  }, [theme]);

  const recomputeAndProject = useCallback(
    async (
      client: DiffWorkerClient,
      cmpOpts: CompareOptionsConfig,
      hOpts: HtmlOptionsConfig,
      preferredSheetIdx: number | null,
      viewParams: {
        rowLimit: number;
        expandedElidedIds: number[];
        searchQuery: string;
        onlyChangedRows: boolean;
      },
    ) => {
      const seq = ++seqRef.current;
      setErrorMsg(null);

      try {
        const diffRes = await client.computeDiff(cmpOpts, hOpts);
        if (seq !== seqRef.current) return;

        const ov = diffRes.data;
        setOverview(ov);
        setRevisionKey((k) => k + 1);

        if (ov.emptySession || ov.sheets.length === 0) {
          setSheetView(null);
          setElapsedMs(diffRes.elapsedMs);
          return;
        }

        const targetSheet =
          preferredSheetIdx !== null && preferredSheetIdx < ov.sheets.length
            ? preferredSheetIdx
            : ov.defaultSheetIndex;

        setActiveSheetIndex(targetSheet);

        const viewRes = await client.getSheetView({
          sheetIndex: targetSheet,
          rowLimit: viewParams.rowLimit,
          expandedElidedIds: viewParams.expandedElidedIds,
          searchQuery: viewParams.searchQuery,
          onlyChangedRows: viewParams.onlyChangedRows,
        });
        if (seq !== seqRef.current) return;

        setSheetView(viewRes.data);
        setActiveHunkCursor(0);
        setElapsedMs(Number((diffRes.elapsedMs + viewRes.elapsedMs).toFixed(2)));
      } catch (err) {
        if (seq !== seqRef.current) return;
        const msg = err instanceof DiffEngineError ? err.message : String(err);
        setErrorMsg(msg);
      }
    },
    [],
  );

  const loadPreset = useCallback(
    async (preset: SamplePreset, clientInstance?: DiffWorkerClient) => {
      const client = clientInstance ?? clientRef.current;
      if (!client) return;

      setBusy(true);
      setErrorMsg(null);
      setActivePresetId(preset.id);
      setExpandedElidedIds([]);
      setRowLimit(INITIAL_ROW_LIMIT);
      setSearchQuery('');
      setOnlyChangedRows(false);

      const nextCompare: CompareOptionsConfig = {
        ...DEFAULT_COMPARE_OPTIONS,
        ...preset.recommendedPatch,
      };
      setCompareOptions(nextCompare);

      try {
        const [oldResp, newResp] = await Promise.all([
          fetch(preset.oldUrl),
          fetch(preset.newUrl),
        ]);
        if (!oldResp.ok || !newResp.ok) {
          throw new Error('加载示例表格资源失败');
        }
        const [oldBuf, newBuf] = await Promise.all([
          oldResp.arrayBuffer(),
          newResp.arrayBuffer(),
        ]);

        const [lRes, rRes] = await Promise.all([
          client.setSide('left', preset.oldFileName, new Uint8Array(oldBuf), DEFAULT_CSV_OPTIONS),
          client.setSide('right', preset.newFileName, new Uint8Array(newBuf), DEFAULT_CSV_OPTIONS),
        ]);

        setLeftMeta(lRes.data);
        setRightMeta(rRes.data);

        await recomputeAndProject(client, nextCompare, htmlOptions, null, {
          rowLimit: INITIAL_ROW_LIMIT,
          expandedElidedIds: [],
          searchQuery: '',
          onlyChangedRows: false,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [htmlOptions, recomputeAndProject],
  );

  // Boot WASM Worker and auto-load default multi-sheet Excel showcase on mount
  useEffect(() => {
    const client = new DiffWorkerClient();
    clientRef.current = client;

    void loadPreset(SAMPLE_PRESETS[0], client);

    return () => {
      client.dispose();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh current sheet projection when sheet tab, search, elided unfolding, or rowLimit changes
  const refreshActiveSheetView = useCallback(
    async (params: {
      sheetIndex: number;
      rowLimit: number;
      expandedElidedIds: number[];
      searchQuery: string;
      onlyChangedRows: boolean;
    }) => {
      const client = clientRef.current;
      if (!client || !overview || overview.emptySession) return;
      const seq = ++seqRef.current;
      try {
        const res = await client.getSheetView(params);
        if (seq !== seqRef.current) return;
        setSheetView(res.data);
        setElapsedMs(res.elapsedMs);
      } catch (err) {
        if (seq !== seqRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [overview],
  );

  const handleUploadFile = async (side: 'left' | 'right', file: File) => {
    const client = clientRef.current;
    if (!client) return;

    setBusy(true);
    setErrorMsg(null);
    setActivePresetId(null);
    setExpandedElidedIds([]);
    setRowLimit(INITIAL_ROW_LIMIT);

    try {
      const buf = await file.arrayBuffer();
      const res = await client.setSide(side, file.name, new Uint8Array(buf), csvOptions);
      if (side === 'left') setLeftMeta(res.data);
      else setRightMeta(res.data);

      await recomputeAndProject(client, compareOptions, htmlOptions, null, {
        rowLimit: INITIAL_ROW_LIMIT,
        expandedElidedIds: [],
        searchQuery,
        onlyChangedRows,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClearSide = async (side: 'left' | 'right') => {
    const client = clientRef.current;
    if (!client) return;

    setBusy(true);
    setActivePresetId(null);
    setExpandedElidedIds([]);
    try {
      await client.clearSide(side);
      if (side === 'left') setLeftMeta(null);
      else setRightMeta(null);

      await recomputeAndProject(client, compareOptions, htmlOptions, null, {
        rowLimit: INITIAL_ROW_LIMIT,
        expandedElidedIds: [],
        searchQuery,
        onlyChangedRows,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSwapSides = async () => {
    const client = clientRef.current;
    if (!client) return;

    setBusy(true);
    setExpandedElidedIds([]);
    try {
      const swapped = await client.swapSides();
      setLeftMeta(swapped.data.left);
      setRightMeta(swapped.data.right);

      await recomputeAndProject(client, compareOptions, htmlOptions, activeSheetIndex, {
        rowLimit: INITIAL_ROW_LIMIT,
        expandedElidedIds: [],
        searchQuery,
        onlyChangedRows,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateCompare = async (next: CompareOptionsConfig) => {
    setCompareOptions(next);
    setExpandedElidedIds([]);
    setRowLimit(INITIAL_ROW_LIMIT);
    const client = clientRef.current;
    if (!client) return;

    await recomputeAndProject(client, next, htmlOptions, activeSheetIndex, {
      rowLimit: INITIAL_ROW_LIMIT,
      expandedElidedIds: [],
      searchQuery,
      onlyChangedRows,
    });
  };

  const handleUpdateHtml = async (next: HtmlOptionsConfig) => {
    setHtmlOptions(next);
    const client = clientRef.current;
    if (!client) return;

    await recomputeAndProject(client, compareOptions, next, activeSheetIndex, {
      rowLimit,
      expandedElidedIds,
      searchQuery,
      onlyChangedRows,
    });
  };

  const handleUpdateCsv = async (next: CsvOptionsConfig) => {
    setCsvOptions(next);
    const client = clientRef.current;
    if (!client) return;

    try {
      await client.updateCsvOptions(next);
      await recomputeAndProject(client, compareOptions, htmlOptions, activeSheetIndex, {
        rowLimit: INITIAL_ROW_LIMIT,
        expandedElidedIds: [],
        searchQuery,
        onlyChangedRows,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetOptions = async () => {
    setCompareOptions(DEFAULT_COMPARE_OPTIONS);
    setHtmlOptions(DEFAULT_HTML_OPTIONS);
    setCsvOptions(DEFAULT_CSV_OPTIONS);
    setExpandedElidedIds([]);
    setRowLimit(INITIAL_ROW_LIMIT);
    const client = clientRef.current;
    if (!client) return;

    await client.updateCsvOptions(DEFAULT_CSV_OPTIONS);
    await recomputeAndProject(
      client,
      DEFAULT_COMPARE_OPTIONS,
      DEFAULT_HTML_OPTIONS,
      activeSheetIndex,
      {
        rowLimit: INITIAL_ROW_LIMIT,
        expandedElidedIds: [],
        searchQuery,
        onlyChangedRows,
      },
    );
  };

  const handleSelectSheet = async (index: number) => {
    setActiveSheetIndex(index);
    setExpandedElidedIds([]);
    setRowLimit(INITIAL_ROW_LIMIT);
    setActiveHunkCursor(0);

    await refreshActiveSheetView({
      sheetIndex: index,
      rowLimit: INITIAL_ROW_LIMIT,
      expandedElidedIds: [],
      searchQuery,
      onlyChangedRows,
    });
  };

  const handleExpandElided = async (elidedId: number) => {
    const nextExpanded = [...expandedElidedIds, elidedId];
    setExpandedElidedIds(nextExpanded);
    await refreshActiveSheetView({
      sheetIndex: activeSheetIndex,
      rowLimit,
      expandedElidedIds: nextExpanded,
      searchQuery,
      onlyChangedRows,
    });
  };

  const handleLoadMoreRows = async (all = false) => {
    const nextLimit = all ? 0 : rowLimit + INITIAL_ROW_LIMIT;
    setRowLimit(nextLimit);
    await refreshActiveSheetView({
      sheetIndex: activeSheetIndex,
      rowLimit: nextLimit,
      expandedElidedIds,
      searchQuery,
      onlyChangedRows,
    });
  };

  const handleSearchChange = async (q: string) => {
    setSearchQuery(q);
    setActiveHunkCursor(0);
    await refreshActiveSheetView({
      sheetIndex: activeSheetIndex,
      rowLimit,
      expandedElidedIds,
      searchQuery: q,
      onlyChangedRows,
    });
  };

  const handleToggleOnlyChangedRows = async () => {
    const next = !onlyChangedRows;
    setOnlyChangedRows(next);
    setActiveHunkCursor(0);
    await refreshActiveSheetView({
      sheetIndex: activeSheetIndex,
      rowLimit,
      expandedElidedIds,
      searchQuery,
      onlyChangedRows: next,
    });
  };

  const changeIndices = sheetView?.changeRowIndices ?? [];
  const activeHunkRowIndex =
    changeIndices.length > 0
      ? changeIndices[Math.min(activeHunkCursor, changeIndices.length - 1)]
      : null;

  const handleStepHunk = (dir: -1 | 1) => {
    if (changeIndices.length === 0) return;
    const nextCursor = (activeHunkCursor + dir + changeIndices.length) % changeIndices.length;
    setActiveHunkCursor(nextCursor);
    const targetUnified = changeIndices[nextCursor];

    requestAnimationFrame(() => {
      const rowEl = document.querySelector(`[data-unified-row="${targetUnified}"]`);
      rowEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const fetchExportText = useCallback(
    async (format: ExportFormat, scope: ExportScope): Promise<string> => {
      const client = clientRef.current;
      if (!client) throw new Error('WASM 引擎尚未就绪');
      const res = await client.exportOutput(format, scope, activeSheetIndex);
      return res.data;
    },
    [activeSheetIndex],
  );

  const handleExportDownload = async (format: ExportFormat, scope: ExportScope) => {
    try {
      const text = await fetchExportText(format, scope);
      const sheetSuffix =
        scope === 'sheet' && sheetView ? `_${sheetView.name.replace(/[\\/:*?"<>|]/g, '_')}` : '';
      const extMap: Record<ExportFormat, { ext: string; mime: string }> = {
        html: { ext: 'html', mime: 'text/html;charset=utf-8' },
        markdown: { ext: 'md', mime: 'text/markdown;charset=utf-8' },
        csv: { ext: 'csv', mime: 'text/csv;charset=utf-8' },
        tsv: { ext: 'tsv', mime: 'text/tab-separated-values;charset=utf-8' },
        json: { ext: 'json', mime: 'application/json;charset=utf-8' },
      };
      const meta = extMap[format];
      triggerDownload(text, `sheetsense_diff${sheetSuffix}.${meta.ext}`, meta.mime);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const activeSheetMeta =
    overview?.sheets.find((s) => s.index === activeSheetIndex) ?? overview?.sheets[0] ?? null;

  const hasCsvInput =
    leftMeta?.format === 'csv' ||
    leftMeta?.format === 'tsv' ||
    rightMeta?.format === 'csv' ||
    rightMeta?.format === 'tsv';

  return (
    <div className="app-shell">
      <HeaderBar
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      />

      <main className="workbench-main">
        <UploadBench
          leftMeta={leftMeta}
          rightMeta={rightMeta}
          presets={SAMPLE_PRESETS}
          activePresetId={activePresetId}
          collapsed={uploadCollapsed}
          busy={busy}
          onToggleCollapsed={() => setUploadCollapsed((v) => !v)}
          onSelectPreset={(preset) => void loadPreset(preset)}
          onUploadFile={(side, file) => void handleUploadFile(side, file)}
          onClearSide={(side) => void handleClearSide(side)}
          onSwapSides={() => void handleSwapSides()}
        />

        <section className="diff-workspace" aria-label="表格差异渲染工作区">
          <ControlToolbar
            viewMode={viewMode}
            compareOptions={compareOptions}
            htmlOptions={htmlOptions}
            csvOptions={csvOptions}
            hasCsvInput={Boolean(hasCsvInput)}
            isWorkbook={Boolean(overview?.isWorkbook && overview.sheets.length > 1)}
            detectedColumns={activeSheetMeta?.detectedColumns ?? []}
            searchQuery={searchQuery}
            onlyChangedRows={onlyChangedRows}
            hunkCount={changeIndices.length}
            activeHunkCursor={activeHunkCursor}
            onChangeViewMode={setViewMode}
            onUpdateCompare={(next) => void handleUpdateCompare(next)}
            onUpdateHtml={(next) => void handleUpdateHtml(next)}
            onUpdateCsv={(next) => void handleUpdateCsv(next)}
            onResetOptions={() => void handleResetOptions()}
            onChangeSearch={(q) => void handleSearchChange(q)}
            onToggleOnlyChangedRows={() => void handleToggleOnlyChangedRows()}
            onStepHunk={handleStepHunk}
            onExport={(fmt, scope) => void handleExportDownload(fmt, scope)}
          />

          {errorMsg && (
            <div className="error-banner" role="alert">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                onClick={() => setErrorMsg(null)}
              >
                关闭提示
              </button>
            </div>
          )}

          {overview && !overview.emptySession && overview.sheets.length > 0 && (
            <SheetTabBar
              overview={overview}
              activeSheetIndex={activeSheetIndex}
              onlyChangedSheets={onlyChangedSheets}
              elapsedMs={elapsedMs}
              onSelectSheet={(idx) => void handleSelectSheet(idx)}
              onToggleOnlyChangedSheets={() => setOnlyChangedSheets((v) => !v)}
            />
          )}

          {busy && !sheetView ? (
            <div className="empty-state">
              <Loader2 size={24} className="spin" />
              <h3>正在初始化 WebAssembly 引擎并解析表格...</h3>
              <p>所有 Excel / CSV 流式解析与四阶段对齐均在浏览器本地完成</p>
            </div>
          ) : !overview || overview.emptySession ? (
            <div className="empty-state">
              <FileSpreadsheet size={28} />
              <h3>上传两个 Excel 或 CSV 文件开始结构化比对</h3>
              <p>
                也可以在上方点击任意「一键体验样例」，立即体验多 Sheet 工作簿配对、Luban
                多行冻结表头与跨位置移动对齐。
              </p>
            </div>
          ) : viewMode === 'inspector' ? (
            <OutputInspector
              isWorkbook={Boolean(overview.isWorkbook && overview.sheets.length > 1)}
              activeSheetIndex={activeSheetIndex}
              revisionKey={revisionKey}
              onFetchOutput={fetchExportText}
              onDownloadOutput={(fmt, scope) => void handleExportDownload(fmt, scope)}
            />
          ) : sheetView ? (
            viewMode === 'unified' ? (
              <UnifiedDiffGrid
                view={sheetView}
                inlineDiff={htmlOptions.inlineDiff}
                activeHunkRowIndex={activeHunkRowIndex}
                onExpandElided={(id) => void handleExpandElided(id)}
                onLoadMoreRows={(all) => void handleLoadMoreRows(all)}
              />
            ) : (
              <SideBySideGrid
                view={sheetView}
                inlineDiff={htmlOptions.inlineDiff}
                activeHunkRowIndex={activeHunkRowIndex}
                onExpandElided={(id) => void handleExpandElided(id)}
                onLoadMoreRows={(all) => void handleLoadMoreRows(all)}
              />
            )
          ) : null}
        </section>
      </main>
    </div>
  );
}

export default App;
