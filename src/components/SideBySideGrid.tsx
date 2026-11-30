import { useRef } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import type { SheetView, ViewCell, ViewColItem, ViewRow } from '../types/diff';

interface SideBySideGridProps {
  view: SheetView;
  inlineDiff: boolean;
  activeHunkRowIndex: number | null;
  onExpandElided: (elidedId: number) => void;
  onLoadMoreRows: (all?: boolean) => void;
}

function renderSideCellContent(cell: ViewCell, side: 'left' | 'right', inlineDiff: boolean) {
  switch (cell.status) {
    case 'elided':
      return '…';
    case 'absent':
      return '';
    case 'unchanged':
      return side === 'left' ? (cell.oldVal ?? '') : (cell.newVal ?? '');
    case 'inserted':
      return side === 'right' ? (cell.newVal ?? '') : '';
    case 'deleted':
      return side === 'left' ? (cell.oldVal ?? '') : '';
    case 'modified': {
      if (inlineDiff && cell.spans && cell.spans.length > 0) {
        if (side === 'left') {
          return cell.spans
            .filter((s) => s.op !== 'ins')
            .map((s, idx) =>
              s.op === 'del' ? (
                <del key={idx} className="ss-del-span">
                  {s.text}
                </del>
              ) : (
                <span key={idx}>{s.text}</span>
              ),
            );
        }
        return cell.spans
          .filter((s) => s.op !== 'del')
          .map((s, idx) =>
            s.op === 'ins' ? (
              <ins key={idx} className="ss-ins-span">
                {s.text}
              </ins>
            ) : (
              <span key={idx}>{s.text}</span>
            ),
          );
      }
      return side === 'left' ? (
        <del className="ss-del-span">{cell.oldVal ?? ''}</del>
      ) : (
        <ins className="ss-ins-span">{cell.newVal ?? ''}</ins>
      );
    }
  }
}

function sideCellClass(
  cell: ViewCell,
  side: 'left' | 'right',
  col: ViewColItem | undefined,
  rowKind: ViewRow['kind'],
  isHeader: boolean,
): string {
  const classes: string[] = [];
  if (col?.kind === 'col' && col.isIgnored && !isHeader) {
    classes.push('ss-cell-ignored');
  }

  // Absent slots on the opposite side of pure row/col insert or delete
  if (side === 'left' && (rowKind === 'inserted' || cell.status === 'inserted')) {
    classes.push('ss-cell-absent');
    return classes.join(' ');
  }
  if (side === 'right' && (rowKind === 'deleted' || cell.status === 'deleted')) {
    classes.push('ss-cell-absent');
    return classes.join(' ');
  }

  switch (cell.status) {
    case 'inserted':
      classes.push('ss-cell-inserted');
      break;
    case 'deleted':
      classes.push('ss-cell-deleted');
      break;
    case 'modified':
      classes.push('ss-cell-modified');
      break;
    case 'absent':
      classes.push('ss-cell-absent');
      break;
    default:
      break;
  }
  return classes.join(' ');
}

function sideRowClass(
  row: ViewRow,
  side: 'left' | 'right',
  activeHunkRowIndex: number | null,
): string {
  const classes: string[] = [];
  if (side === 'left' && row.kind === 'deleted') classes.push('ss-row-deleted');
  if (side === 'right' && row.kind === 'inserted') classes.push('ss-row-inserted');
  if (row.kind === 'modified') classes.push('ss-row-modified');
  if (row.isMoved) classes.push('ss-row-moved');
  if (activeHunkRowIndex !== null && row.unifiedIndex === activeHunkRowIndex) {
    classes.push('ss-row-active-hunk');
  }
  return classes.join(' ');
}

interface PaneTableProps {
  side: 'left' | 'right';
  view: SheetView;
  inlineDiff: boolean;
  activeHunkRowIndex: number | null;
  onExpandElided: (elidedId: number) => void;
}

function PaneTable({
  side,
  view,
  inlineDiff,
  activeHunkRowIndex,
  onExpandElided,
}: PaneTableProps) {
  const isLeft = side === 'left';
  const colSpan = view.columns.length + 1;

  return (
    <table className="ss-grid-table">
      <thead>
        <tr className="ss-col-coord-row">
          <th className="ss-gutter-coord ss-gutter-coord-single">行</th>
          {view.columns.map((col, idx) => {
            if (col.kind === 'elided') {
              return <th key={`c-${idx}`}>… ({col.skipped}列)</th>;
            }
            const letter = isLeft ? col.leftLetter : col.rightLetter;
            const statusCls =
              !isLeft && col.status === 'inserted'
                ? 'ss-col-inserted'
                : isLeft && col.status === 'deleted'
                  ? 'ss-col-deleted'
                  : col.status === 'renamed'
                    ? 'ss-col-renamed'
                    : col.isMoved
                      ? 'ss-col-moved'
                      : '';
            return (
              <th key={`c-${col.index}`} className={statusCls}>
                {letter ?? '—'}
                {col.status === 'renamed' && (isLeft ? ' (旧名)' : ' (重命名)')}
                {!isLeft && col.isMoved && ' ⇄'}
              </th>
            );
          })}
        </tr>

        {view.headerRows.map((hRow) => {
          const physRow = isLeft ? hRow.leftRow : hRow.rightRow;
          return (
            <tr key={`h-${hRow.unifiedIndex}`} className={sideRowClass(hRow, side, null)}>
              <th className="ss-gutter-coord ss-gutter-coord-single">
                {physRow !== null ? physRow + 1 : '—'}
              </th>
              {hRow.cells.map((cell, cIdx) => {
                const colMeta = view.columns[cIdx];
                return (
                  <th
                    key={`h-${hRow.unifiedIndex}-${cIdx}`}
                    className={sideCellClass(cell, side, colMeta, hRow.kind, true)}
                  >
                    {renderSideCellContent(cell, side, inlineDiff)}
                  </th>
                );
              })}
            </tr>
          );
        })}
      </thead>

      <tbody>
        {view.bodyItems.map((item) => {
          if (item.itemKind === 'elided') {
            return (
              <tr key={`el-${item.elidedId}`} className="ss-elided-row">
                <td className="ss-gutter-coord ss-gutter-coord-single">…</td>
                <td colSpan={Math.max(1, colSpan - 1)}>
                  <button
                    type="button"
                    className="elided-expand-btn"
                    onClick={() => onExpandElided(item.elidedId)}
                  >
                    <ChevronsUpDown size={13} />
                    展开 {item.skipped} 行未修改数据
                  </button>
                </td>
              </tr>
            );
          }

          const physRow = isLeft ? item.leftRow : item.rightRow;
          const moveBadge =
            !isLeft && item.isMoved && item.leftRow !== null && item.rightRow !== null
              ? `⇄ L${item.leftRow + 1}→${item.rightRow + 1}`
              : null;

          return (
            <tr
              key={`r-${item.unifiedIndex}`}
              data-unified-row={isLeft ? undefined : item.unifiedIndex}
              data-unified-row-left={isLeft ? item.unifiedIndex : undefined}
              className={sideRowClass(item, side, activeHunkRowIndex)}
            >
              <td
                className="ss-gutter-coord ss-gutter-coord-single"
                title={
                  moveBadge
                    ? `由旧表第 ${item.leftRow! + 1} 行跨区移动至新表第 ${item.rightRow! + 1} 行`
                    : undefined
                }
              >
                {moveBadge ?? (physRow !== null ? physRow + 1 : '—')}
              </td>
              {item.cells.map((cell, cIdx) => {
                const colMeta = view.columns[cIdx];
                return (
                  <td
                    key={`r-${item.unifiedIndex}-${cIdx}`}
                    className={sideCellClass(cell, side, colMeta, item.kind, false)}
                  >
                    {renderSideCellContent(cell, side, inlineDiff)}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function SideBySideGrid({
  view,
  inlineDiff,
  activeHunkRowIndex,
  onExpandElided,
  onLoadMoreRows,
}: SideBySideGridProps) {
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingSourceRef = useRef<'left' | 'right' | null>(null);

  const handleSyncScroll = (source: 'left' | 'right') => {
    if (syncingSourceRef.current && syncingSourceRef.current !== source) {
      return;
    }
    const srcEl = source === 'left' ? leftScrollRef.current : rightScrollRef.current;
    const dstEl = source === 'left' ? rightScrollRef.current : leftScrollRef.current;
    if (!srcEl || !dstEl) return;

    syncingSourceRef.current = source;
    dstEl.scrollTop = srcEl.scrollTop;
    dstEl.scrollLeft = srcEl.scrollLeft;

    requestAnimationFrame(() => {
      if (syncingSourceRef.current === source) {
        syncingSourceRef.current = null;
      }
    });
  };

  if (view.columns.length === 0 && view.headerRows.length === 0 && view.bodyItems.length === 0) {
    return (
      <div className="empty-state">
        <h3>当前工作表为空</h3>
        <p>未检测到非空单元格或匹配的数据行。</p>
      </div>
    );
  }

  return (
    <>
      <div className="sbs-split-container">
        <div className="sbs-pane">
          <div className="sbs-pane-header">
            <span>
              <span className="side-pill side-pill-old" style={{ marginRight: 6 }}>
                OLD
              </span>
              基准工作表：{view.oldName ?? '（无对应旧表）'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>双向同步滚动</span>
          </div>
          <div
            ref={leftScrollRef}
            id="sbs-scroll-left"
            className="sbs-pane-scroll"
            onScroll={() => handleSyncScroll('left')}
          >
            <PaneTable
              side="left"
              view={view}
              inlineDiff={inlineDiff}
              activeHunkRowIndex={activeHunkRowIndex}
              onExpandElided={onExpandElided}
            />
          </div>
        </div>

        <div className="sbs-pane">
          <div className="sbs-pane-header">
            <span>
              <span className="side-pill side-pill-new" style={{ marginRight: 6 }}>
                NEW
              </span>
              目标工作表：{view.newName ?? '（无对应新表）'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              斜纹格表示仅在对侧存在的增删槽位
            </span>
          </div>
          <div
            ref={rightScrollRef}
            id="sbs-scroll-right"
            className="sbs-pane-scroll"
            onScroll={() => handleSyncScroll('right')}
          >
            <PaneTable
              side="right"
              view={view}
              inlineDiff={inlineDiff}
              activeHunkRowIndex={activeHunkRowIndex}
              onExpandElided={onExpandElided}
            />
          </div>
        </div>
      </div>

      {view.truncated && (
        <div className="load-more-bar">
          <span>
            当前双栏已渲染前 {view.renderedBodyItems} / {view.totalBodyItems} 项数据行
          </span>
          <button type="button" className="btn" onClick={() => onLoadMoreRows(false)}>
            继续加载 600 行
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => onLoadMoreRows(true)}>
            渲染全部剩余行
          </button>
        </div>
      )}
    </>
  );
}
