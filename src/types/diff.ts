export type HeaderModeType = 'auto' | 'single' | 'multi' | 'none';

export interface HeaderModeConfig {
  mode: HeaderModeType;
  metaPrefix: string;
  keyRow: number;
  frozenRows: number;
}

export type MoveStrategyType = 'follow' | 'split';

export interface CompareOptionsConfig {
  header: HeaderModeConfig;
  primaryKeys: string[];
  ignoredColumns: string[];
  ordered: boolean;
  moveStrategy: MoveStrategyType;
  contextRows: number;
  contextCols: number;
  showUnchangedRows: boolean;
  showUnchangedCols: boolean;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  ignoreEpsilon: number | null;
}

export interface HtmlOptionsConfig {
  title: string;
  inlineDiff: boolean;
  visualizeWhitespace: boolean;
}

export interface CsvOptionsConfig {
  encoding: 'auto' | 'utf-8' | 'gb18030' | 'utf-16le' | 'utf-16be';
  delimiter: string; // 'auto' | ',' | 'tab' | ';' | '|'
  strictEncoding: boolean;
}

export interface FileMeta {
  fileName: string;
  format: 'excel' | 'csv' | 'tsv';
  sizeBytes: number;
  sheetCount: number;
  totalRows: number;
  maxCols: number;
  sheetNames: string[];
}

export interface WorkbookSummary {
  totalSheets: number;
  unchangedSheets: number;
  modifiedSheets: number;
  renamedSheets: number;
  movedSheets: number;
  addedSheets: number;
  deletedSheets: number;
  emptySheets: number;
  hasChanges: boolean;
}

export interface DiffSummary {
  headerRows: number;
  unchangedRows: number;
  insertedRows: number;
  deletedRows: number;
  modifiedRows: number;
  movedRows: number;
  modifiedCells: number;
  unchangedCols: number;
  insertedCols: number;
  deletedCols: number;
  renamedCols: number;
  movedCols: number;
  hasHeaderChanges: boolean;
  hasChanges: boolean;
}

export type SheetStatusCode =
  | 'unchanged'
  | 'modified'
  | 'renamed'
  | 'added'
  | 'deleted'
  | 'empty';

export interface SheetOverview {
  index: number;
  name: string;
  oldName: string | null;
  newName: string | null;
  status: SheetStatusCode;
  statusLabel: string;
  isMoved: boolean;
  hasChanges: boolean;
  summary: DiffSummary;
  detectedColumns: string[];
}

export interface DiffOverview {
  emptySession: boolean;
  isWorkbook: boolean;
  hasChanges: boolean;
  workbookSummary: WorkbookSummary;
  sheets: SheetOverview[];
  defaultSheetIndex: number;
}

export type ViewColItem =
  | {
      kind: 'col';
      index: number;
      leftCol: number | null;
      rightCol: number | null;
      leftLetter: string | null;
      rightLetter: string | null;
      status: 'unchanged' | 'inserted' | 'deleted' | 'renamed';
      schemaMarker: string;
      isMoved: boolean;
      isIgnored: boolean;
      isKey: boolean;
      oldName: string | null;
      newName: string | null;
    }
  | {
      kind: 'elided';
      skipped: number;
    };

export interface DiffSpan {
  op: 'eq' | 'del' | 'ins';
  text: string;
}

export interface ViewCell {
  status: 'unchanged' | 'modified' | 'inserted' | 'deleted' | 'absent' | 'elided';
  whitespaceOnly?: boolean;
  oldVal?: string;
  newVal?: string;
  spans?: DiffSpan[];
}

export interface ViewRow {
  unifiedIndex: number;
  leftRow: number | null;
  rightRow: number | null;
  kind: 'header' | 'unchanged' | 'inserted' | 'deleted' | 'modified';
  isKeyHeader: boolean;
  isMoved: boolean;
  hasChanges: boolean;
  marker: string;
  cells: ViewCell[];
}

export type ViewBodyItem =
  | ({ itemKind: 'row' } & ViewRow)
  | {
      itemKind: 'elided';
      elidedId: number;
      skipped: number;
    };

export interface SheetView {
  sheetIndex: number;
  name: string;
  oldName: string | null;
  newName: string | null;
  status: SheetStatusCode;
  isMoved: boolean;
  summary: DiffSummary;
  hasSchemaChanges: boolean;
  columns: ViewColItem[];
  headerRows: ViewRow[];
  bodyItems: ViewBodyItem[];
  totalBodyItems: number;
  renderedBodyItems: number;
  truncated: boolean;
  changeRowIndices: number[];
}

export type ExportFormat = 'html' | 'markdown' | 'csv' | 'tsv' | 'json';
export type ExportScope = 'workbook' | 'sheet';
export type ViewMode = 'unified' | 'split' | 'inspector';

export interface EngineError {
  kind: 'config' | 'io' | 'render' | 'state' | 'worker';
  message: string;
}

export const DEFAULT_COMPARE_OPTIONS: CompareOptionsConfig = {
  header: {
    mode: 'auto',
    metaPrefix: '##',
    keyRow: 0,
    frozenRows: 1,
  },
  primaryKeys: [],
  ignoredColumns: [],
  ordered: true,
  moveStrategy: 'follow',
  contextRows: 2,
  contextCols: 1,
  showUnchangedRows: false,
  showUnchangedCols: true,
  ignoreWhitespace: false,
  ignoreCase: false,
  ignoreEpsilon: null,
};

export const DEFAULT_HTML_OPTIONS: HtmlOptionsConfig = {
  title: 'SheetSense 差异比对报告',
  inlineDiff: true,
  visualizeWhitespace: true,
};

export const DEFAULT_CSV_OPTIONS: CsvOptionsConfig = {
  encoding: 'auto',
  delimiter: 'auto',
  strictEncoding: false,
};
