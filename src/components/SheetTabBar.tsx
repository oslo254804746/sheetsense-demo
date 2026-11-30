import { Filter, Zap } from 'lucide-react';
import type { DiffOverview, SheetOverview } from '../types/diff';

interface SheetTabBarProps {
  overview: DiffOverview;
  activeSheetIndex: number;
  onlyChangedSheets: boolean;
  elapsedMs: number | null;
  onSelectSheet: (index: number) => void;
  onToggleOnlyChangedSheets: () => void;
}

function formatSheetLabel(sheet: SheetOverview): string {
  if (sheet.status === 'renamed' && sheet.oldName && sheet.newName) {
    return `${sheet.oldName} → ${sheet.newName}`;
  }
  return sheet.name;
}

function formatSheetBadge(sheet: SheetOverview): string | null {
  switch (sheet.status) {
    case 'added':
      return '新增表';
    case 'deleted':
      return '已删表';
    case 'renamed':
      return sheet.isMoved ? '重命名·移动' : '重命名';
    case 'unchanged':
      return sheet.isMoved ? '顺序移动' : '无差异';
    case 'empty':
      return '空白表';
    case 'modified': {
      const s = sheet.summary;
      const changes = s.insertedRows + s.deletedRows + s.modifiedRows + s.movedRows;
      if (changes > 0) return `${changes} 行变更`;
      if (s.insertedCols + s.deletedCols + s.renamedCols + s.movedCols > 0) return '列结构变更';
      return '表头变更';
    }
  }
}

export function SheetTabBar({
  overview,
  activeSheetIndex,
  onlyChangedSheets,
  elapsedMs,
  onSelectSheet,
  onToggleOnlyChangedSheets,
}: SheetTabBarProps) {
  const visibleSheets = onlyChangedSheets
    ? overview.sheets.filter((s) => s.hasChanges || s.index === activeSheetIndex)
    : overview.sheets;

  const activeSheet =
    overview.sheets.find((s) => s.index === activeSheetIndex) ?? overview.sheets[0];

  const sum = activeSheet?.summary;

  return (
    <div className="sheet-bar">
      <div className="toolbar-group" style={{ minWidth: 0, flex: 1 }}>
        <div className="sheet-tabs" role="tablist" aria-label="工作表切换">
          {visibleSheets.map((sheet) => {
            const active = sheet.index === activeSheetIndex;
            const badge = formatSheetBadge(sheet);
            return (
              <button
                key={sheet.index}
                id={`sheet-tab-${sheet.index}`}
                type="button"
                role="tab"
                aria-selected={active}
                className={`sheet-tab ${active ? 'is-active' : ''}`}
                onClick={() => onSelectSheet(sheet.index)}
                title={`${sheet.name} (${sheet.statusLabel}${sheet.isMoved ? ', Tab Moved' : ''})`}
              >
                <span className={`status-dot ${sheet.status}`} />
                <span>{formatSheetLabel(sheet)}</span>
                {badge && <span className="sheet-mini-tag">{badge}</span>}
              </button>
            );
          })}
        </div>

        {overview.sheets.length > 1 && (
          <button
            id="btn-filter-changed-sheets"
            type="button"
            className={`btn btn-ghost ${onlyChangedSheets ? 'btn-active' : ''}`}
            style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
            onClick={onToggleOnlyChangedSheets}
            title="切换是否隐藏无差异的工作表标签"
          >
            <Filter size={12} />
            {onlyChangedSheets
              ? `仅变更表 (${overview.sheets.filter((s) => s.hasChanges).length}/${overview.sheets.length})`
              : `全部工作表 (${overview.sheets.length})`}
          </button>
        )}
      </div>

      {sum && (
        <div className="summary-telemetry">
          {sum.insertedRows > 0 && <span className="stat-pill stat-ins">+{sum.insertedRows} 行</span>}
          {sum.deletedRows > 0 && <span className="stat-pill stat-del">-{sum.deletedRows} 行</span>}
          {sum.modifiedRows > 0 && (
            <span className="stat-pill stat-mod">
              ~{sum.modifiedRows} 行 ({sum.modifiedCells} 格)
            </span>
          )}
          {sum.movedRows > 0 && <span className="stat-pill stat-move">⇄ {sum.movedRows} 移动行</span>}
          {(sum.insertedCols > 0 ||
            sum.deletedCols > 0 ||
            sum.renamedCols > 0 ||
            sum.movedCols > 0) && (
            <span className="stat-pill stat-neutral">
              列变更:
              {sum.insertedCols > 0 ? ` +${sum.insertedCols}` : ''}
              {sum.deletedCols > 0 ? ` -${sum.deletedCols}` : ''}
              {sum.renamedCols > 0 ? ` 重命名${sum.renamedCols}` : ''}
              {sum.movedCols > 0 ? ` 移动${sum.movedCols}` : ''}
            </span>
          )}
          {!sum.hasChanges && <span className="stat-pill stat-neutral">当前表完全一致</span>}
          {elapsedMs !== null && (
            <span className="perf-badge" title="WebAssembly 引擎最近一次计算耗时">
              <Zap size={11} />
              {elapsedMs} ms
            </span>
          )}
        </div>
      )}
    </div>
  );
}
