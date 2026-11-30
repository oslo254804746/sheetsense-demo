import initWasm, { WasmDiffSession } from '../wasm-pkg/sheetsense_wasm.js';
import wasmUrl from '../wasm-pkg/sheetsense_wasm_bg.wasm?url';
import type {
  CompareOptionsConfig,
  CsvOptionsConfig,
  DiffOverview,
  EngineError,
  ExportFormat,
  ExportScope,
  FileMeta,
  HtmlOptionsConfig,
  SheetView,
} from '../types/diff';

export type WorkerRequest =
  | { id: number; type: 'init' }
  | {
      id: number;
      type: 'setSide';
      side: 'left' | 'right';
      fileName: string;
      bytes: Uint8Array;
      csvOptions: CsvOptionsConfig;
    }
  | { id: number; type: 'clearSide'; side: 'left' | 'right' }
  | { id: number; type: 'swapSides' }
  | { id: number; type: 'updateCsvOptions'; csvOptions: CsvOptionsConfig }
  | {
      id: number;
      type: 'computeDiff';
      compareOptions: CompareOptionsConfig;
      htmlOptions: HtmlOptionsConfig;
    }
  | {
      id: number;
      type: 'getSheetView';
      sheetIndex: number;
      rowLimit: number;
      expandedElidedIds: number[];
      searchQuery: string;
      onlyChangedRows: boolean;
    }
  | {
      id: number;
      type: 'exportOutput';
      format: ExportFormat;
      scope: ExportScope;
      sheetIndex: number;
    };

export type WorkerResponse<T = unknown> =
  | { id: number; ok: true; data: T; elapsedMs: number }
  | { id: number; ok: false; error: EngineError; elapsedMs: number };

let initPromise: Promise<WasmDiffSession> | null = null;
let session: WasmDiffSession | null = null;

async function ensureSession(): Promise<WasmDiffSession> {
  if (session) {
    return session;
  }
  if (!initPromise) {
    initPromise = (async () => {
      await initWasm({ module_or_path: wasmUrl });
      session = new WasmDiffSession();
      return session;
    })();
  }
  return initPromise;
}

function parseThrownError(err: unknown): EngineError {
  if (typeof err === 'string') {
    try {
      const parsed = JSON.parse(err) as Partial<EngineError>;
      if (parsed && typeof parsed.message === 'string') {
        return {
          kind: parsed.kind ?? 'io',
          message: parsed.message,
        };
      }
    } catch {
      return { kind: 'io', message: err };
    }
  }
  if (err instanceof Error) {
    return { kind: 'worker', message: err.message };
  }
  return { kind: 'worker', message: String(err) };
}

interface DedicatedWorkerLike {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
}

const workerScope = self as unknown as DedicatedWorkerLike;

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const t0 = performance.now();

  try {
    const engine = await ensureSession();
    let result: unknown;

    switch (req.type) {
      case 'init': {
        result = true;
        break;
      }
      case 'setSide': {
        const csvJson = JSON.stringify(req.csvOptions);
        const raw =
          req.side === 'left'
            ? engine.set_left(req.fileName, req.bytes, csvJson)
            : engine.set_right(req.fileName, req.bytes, csvJson);
        result = JSON.parse(raw) as FileMeta;
        break;
      }
      case 'clearSide': {
        if (req.side === 'left') {
          engine.clear_left();
        } else {
          engine.clear_right();
        }
        result = true;
        break;
      }
      case 'swapSides': {
        const raw = engine.swap_sides();
        result = JSON.parse(raw) as { left: FileMeta | null; right: FileMeta | null };
        break;
      }
      case 'updateCsvOptions': {
        engine.update_csv_options(JSON.stringify(req.csvOptions));
        result = true;
        break;
      }
      case 'computeDiff': {
        const raw = engine.compute_diff(
          JSON.stringify(req.compareOptions),
          JSON.stringify(req.htmlOptions),
        );
        result = JSON.parse(raw) as DiffOverview;
        break;
      }
      case 'getSheetView': {
        const raw = engine.get_sheet_view(
          req.sheetIndex,
          req.rowLimit,
          JSON.stringify(req.expandedElidedIds),
          req.searchQuery,
          req.onlyChangedRows,
        );
        result = JSON.parse(raw) as SheetView;
        break;
      }
      case 'exportOutput': {
        result = engine.export_output(req.format, req.scope, req.sheetIndex);
        break;
      }
    }

    const elapsedMs = Math.max(0.1, Number((performance.now() - t0).toFixed(2)));
    workerScope.postMessage({ id: req.id, ok: true, data: result, elapsedMs });
  } catch (err) {
    const elapsedMs = Math.max(0.1, Number((performance.now() - t0).toFixed(2)));
    workerScope.postMessage({
      id: req.id,
      ok: false,
      error: parseThrownError(err),
      elapsedMs,
    });
  }
};
