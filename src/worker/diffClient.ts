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
import type { WorkerRequest, WorkerResponse } from './diff.worker';

export interface TimedResult<T> {
  data: T;
  elapsedMs: number;
}

export class DiffEngineError extends Error {
  readonly kind: EngineError['kind'];

  constructor(err: EngineError) {
    super(err.message);
    this.name = 'DiffEngineError';
    this.kind = err.kind;
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type RequestPayload = DistributiveOmit<WorkerRequest, 'id'>;

export class DiffWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<
    number,
    {
      resolve: (val: TimedResult<unknown>) => void;
      reject: (err: DiffEngineError) => void;
    }
  >();

  constructor() {
    this.worker = new Worker(new URL('./diff.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);

      if (msg.ok) {
        entry.resolve({ data: msg.data, elapsedMs: msg.elapsedMs });
      } else {
        entry.reject(new DiffEngineError(msg.error));
      }
    };

    this.worker.onerror = (ev) => {
      const fallback = new DiffEngineError({
        kind: 'worker',
        message: ev.message || 'WASM Worker 运行异常',
      });
      for (const [, entry] of this.pending) {
        entry.reject(fallback);
      }
      this.pending.clear();
    };
  }

  private call<T>(payload: RequestPayload, transfer?: Transferable[]): Promise<TimedResult<T>> {
    const id = this.nextId++;
    const fullRequest = { ...payload, id } as WorkerRequest;

    return new Promise<TimedResult<T>>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (val: TimedResult<unknown>) => void,
        reject,
      });
      if (transfer && transfer.length > 0) {
        this.worker.postMessage(fullRequest, transfer);
      } else {
        this.worker.postMessage(fullRequest);
      }
    });
  }

  init(): Promise<TimedResult<boolean>> {
    return this.call<boolean>({ type: 'init' });
  }

  setSide(
    side: 'left' | 'right',
    fileName: string,
    bytes: Uint8Array,
    csvOptions: CsvOptionsConfig,
  ): Promise<TimedResult<FileMeta>> {
    const transferred = new Uint8Array(bytes);
    return this.call<FileMeta>(
      {
        type: 'setSide',
        side,
        fileName,
        bytes: transferred,
        csvOptions,
      },
      [transferred.buffer],
    );
  }

  clearSide(side: 'left' | 'right'): Promise<TimedResult<boolean>> {
    return this.call<boolean>({ type: 'clearSide', side });
  }

  swapSides(): Promise<TimedResult<{ left: FileMeta | null; right: FileMeta | null }>> {
    return this.call<{ left: FileMeta | null; right: FileMeta | null }>({ type: 'swapSides' });
  }

  updateCsvOptions(csvOptions: CsvOptionsConfig): Promise<TimedResult<boolean>> {
    return this.call<boolean>({ type: 'updateCsvOptions', csvOptions });
  }

  computeDiff(
    compareOptions: CompareOptionsConfig,
    htmlOptions: HtmlOptionsConfig,
  ): Promise<TimedResult<DiffOverview>> {
    return this.call<DiffOverview>({
      type: 'computeDiff',
      compareOptions,
      htmlOptions,
    });
  }

  getSheetView(params: {
    sheetIndex: number;
    rowLimit: number;
    expandedElidedIds: number[];
    searchQuery: string;
    onlyChangedRows: boolean;
  }): Promise<TimedResult<SheetView>> {
    return this.call<SheetView>({
      type: 'getSheetView',
      ...params,
    });
  }

  exportOutput(
    format: ExportFormat,
    scope: ExportScope,
    sheetIndex: number,
  ): Promise<TimedResult<string>> {
    return this.call<string>({
      type: 'exportOutput',
      format,
      scope,
      sheetIndex,
    });
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.clear();
  }
}
