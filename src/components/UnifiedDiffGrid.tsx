import { ChevronsUpDown } from 'lucide-react';
import type { SheetView, ViewCell, ViewColItem, ViewRow } from '../types/diff';

interface UnifiedDiffGridProps {
  view: SheetView;
  inlineDiff: boolean;
  activeHunkRowIndex: number | null;
  onExpandElided: (elidedId: number) => void;
  onLoadMoreRows: (all?: boolean) => void;
}

const MARKER_TOOLTIPS: Record<string, string> = {
  '!': '列结构变更行（新增列 +++、删除列 ---、重命名 (旧列名)、列移动 :）',
  '@@': '主列名表头行（用于列对齐与主键索引）',
  '@': '冻结副表头元数据行（如 Luban ##type / ##desc）',
  '@->': '存在单元格修改的冻结副表头行',
  '@+++': '仅在新表中存在的冻结副表头行',
  '@---': '在旧表中被移除的冻结副表头行',
  '@+': '携带新增列值的冻结副表头行',
  '+++': '整行新增（仅存在于目标表）',
  '---': '整行删除（仅存在于基准表）',
  '->': '单元格修改（行位置未发生跨区移动）',
  ':->': '跨位置移动且包含单元格修改',
  ':': '跨位置移动（单元格内容未变）',
  '+': '未修改行在新增列中填充了值',
};

function formatCoordPair(left: number | null, right: number | null): string {
  const l = left !== null ? String(left + 1) : '·';
  const r = right !== null ? String(right + 1) : '·';
  if (left !== null && right !== null && left === right) {
    return `${left + 1}`;
  }
  return `${l}→${r}`;
}

function formatColLetterPair(col: Extract<ViewColItem, { kind: 'col' }>): string {
  const l = col.leftLetter;
  const r = col.rightLetter;
  if (l && r) {
    return l === r ? l : `${l}→${r}`;
  }
  if (r) return `+${r}`;
  if (l) return `-${l}`;
  return '';
}

function renderUnifiedCellContent(
  cell: ViewCell,
  inlineDiff: boolean,
  isRenamedKeyCell: boolean,
) {
  switch (cell.status) {
    case 'elided':
      return '…';
    case 'absent':
      return '';
    case 'unchanged':
      return cell.newVal ?? cell.oldVal ?? '';
    case 'inserted':
      return cell.newVal ?? '';
    case 'deleted':
      return cell.oldVal ?? '';
    case 'modified': {
      if (isRenamedKeyCell) {
        // Schema row directly above already shows `(old_name)`
        return cell.newVal ?? '';
      }
      const oldVal = cell.oldVal ?? '';
      const newVal = cell.newVal ?? '';
      if (inlineDiff && cell.spans && cell.spans.length > 0) {
        return cell.spans.map((span, idx) => {
          if (span.op === 'del') {
            return (
              <del key={idx} className="ss-del-span">
                {span.text}
              </del>
            );
          }
          if (span.op === 'ins') {
            return (
              <ins key={idx} className="ss-ins-span">
                {span.text}
              </ins>
            );
          }
          return <span key={idx}>{span.text}</span>;
        });
      }
      if (!oldVal && newVal) {
        return <ins className="ss-ins-span">{newVal}</ins>;
      }
      if (oldVal && !newVal) {
        return <del className="ss-del-span">{oldVal}</del>;
      }
      return (
        <>
          <del className="ss-del-span">{oldVal}</del>
          <span className="ss-arrow-sep">→</span>
          <ins className="ss-ins-span">{newVal}</ins>
        </>
      );
    }
  }
}

function cellStatusClass(
  cell: ViewCell,
  col: ViewColItem | undefined,
  isKeyHeader: boolean,
): string {
  const classes: string[] = [];
  if (col && col.kind === 'col' && col.isIgnored && !isKeyHeader) {
    classes.push('ss-cell-ignored');
  }
  if (isKeyHeader && col && col.kind === 'col' && col.status === 'renamed') {
    classes.push('ss-col-renamed');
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

function rowStatusClass(row: ViewRow, activeHunkRowIndex: number | null): string {
  const classes: string[] = [];
  if (row.kind === 'inserted') classes.push('ss-row-inserted');
  else if (row.kind === 'deleted') classes.push('ss-row-deleted');
  else if (row.kind === 'modified') classes.push('ss-row-modified');
  if (row.isMoved) classes.push('ss-row-moved');
  if (activeHunkRowIndex !== null && row.unifiedIndex === activeHunkRowIndex) {
    classes.push('ss-row-active-hunk');
  }
  return classes.join(' ');
}

export function UnifiedDiffGrid({
  view,
  inlineDiff,
  activeHunkRowIndex,
  onExpandElided,
  onLoadMoreRows,
}: UnifiedDiffGridProps) {
  if (view.columns.length === 0 && view.headerRows.length === 0 && view.bodyItems.length === 0) {
    return (
      <div className="empty-state">
        <h3>当前工作表为空</h3>
        <p>未检测到非空单元格或匹配的数据行。</p>
      </div>
    );
  }

  const totalColSpan = view.columns.length + 2;

  return (
    <div className="grid-viewport" id="unified-grid-viewport">
      <table className="ss-grid-table">
        <thead>
          {/* Physical Excel Column Letter Coordinate Row */}
          <tr className="ss-col-coord-row">
            <th className="ss-gutter-marker" title="Daff / SheetSense 行级标记符">
              标记
            </th>
            <th
              className="ss-gutter-coord ss-gutter-coord-unified"
              title="基准表 → 目标表 1-based Excel 物理行号"
            >
              行号
            </th>
            {view.columns.map((col, idx) =>
              col.kind === 'elided' ? (
                <th key={`coord-el-${idx}`} title={`省略了 ${col.skipped} 列未修改列`}>
                  … ({col.skipped}列)
                </th>
              ) : (
                <th
                  key={`coord-${col.index}`}
                  title={`基准列: ${col.leftLetter ?? '无'} / 目标列: ${col.rightLetter ?? '无'}`}
                >
                  {formatColLetterPair(col)}
                </th>
              ),
            )}
          </tr>

          {/* Schema Change Row (`!`) when columns were added, deleted, renamed, or moved */}
          {view.hasSchemaChanges && (
            <tr className="ss-schema-banner-row">
              <th className="ss-gutter-marker" title={MARKER_TOOLTIPS['!']}>
                !
              </th>
              <th className="ss-gutter-coord ss-gutter-coord-unified">列变更</th>
              {view.columns.map((col, idx) => {
                if (col.kind === 'elided') {
                  return <th key={`sch-el-${idx}`}>…</th>;
                }
                const cls =
                  col.status === 'inserted'
                    ? 'ss-col-inserted'
                    : col.status === 'deleted'
                      ? 'ss-col-deleted'
                      : col.status === 'renamed'
                        ? 'ss-col-renamed'
                        : col.isMoved
                          ? 'ss-col-moved'
                          : '';
                return (
                  <th key={`sch-${col.index}`} className={cls}>
                    {col.schemaMarker}
                  </th>
                );
              })}
            </tr>
          )}

          {/* Frozen Header Rows (`@@`, `@`, `@->`, ...) */}
          {view.headerRows.map((hRow) => (
            <tr key={`hdr-${hRow.unifiedIndex}`} className={rowStatusClass(hRow, null)}>
              <th
                className="ss-gutter-marker"
                title={MARKER_TOOLTIPS[hRow.marker] ?? '冻结表头行'}
              >
                {hRow.marker}
              </th>
              <th className="ss-gutter-coord ss-gutter-coord-unified">
                {formatCoordPair(hRow.leftRow, hRow.rightRow)}
              </th>
              {hRow.cells.map((cell, cIdx) => {
                const colMeta = view.columns[cIdx];
                const isRenamedKey =
                  hRow.isKeyHeader &&
                  colMeta?.kind === 'col' &&
                  colMeta.status === 'renamed';
                return (
                  <th
                    key={`hdr-${hRow.unifiedIndex}-c-${cIdx}`}
                    className={cellStatusClass(cell, colMeta, hRow.isKeyHeader)}
                  >
                    {renderUnifiedCellContent(cell, inlineDiff, isRenamedKey)}
                    {hRow.isKeyHeader && colMeta?.kind === 'col' && (colMeta.isKey || colMeta.isIgnored) && (
                      <span className="col-meta-badges">
                        {colMeta.isKey && (
                          <span className="col-tiny-badge col-tiny-pk" title="对齐主键列">
                            KEY
                          </span>
                        )}
                        {colMeta.isIgnored && (
                          <span className="col-tiny-badge col-tiny-ign" title="已配置忽略此列差异">
                            忽略
                          </span>
                        )}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>

        <tbody>
          {view.bodyItems.map((item) => {
            if (item.itemKind === 'elided') {
              return (
                <tr key={`elided-${item.elidedId}`} className="ss-elided-row">
                  <td className="ss-gutter-marker">…</td>
                  <td className="ss-gutter-coord ss-gutter-coord-unified">…</td>
                  <td colSpan={Math.max(1, totalColSpan - 2)}>
                    <button
                      type="button"
                      className="elided-expand-btn"
                      onClick={() => onExpandElided(item.elidedId)}
                    >
                      <ChevronsUpDown size={13} />
                      展开此处折叠的 {item.skipped} 行未修改数据
                    </button>
                  </td>
                </tr>
              );
            }

            return (
              <tr
                key={`row-${item.unifiedIndex}`}
                data-unified-row={item.unifiedIndex}
                className={rowStatusClass(item, activeHunkRowIndex)}
              >
                <td
                  className="ss-gutter-marker"
                  title={MARKER_TOOLTIPS[item.marker] ?? '未修改上下文行'}
                >
                  {item.marker}
                </td>
                <td
                  className="ss-gutter-coord ss-gutter-coord-unified"
                  title={
                    item.isMoved && item.leftRow !== null && item.rightRow !== null
                      ? `跨位置移动：由旧表第 ${item.leftRow + 1} 行移动至新表第 ${item.rightRow + 1} 行`
                      : undefined
                  }
                >
                  {formatCoordPair(item.leftRow, item.rightRow)}
                </td>
                {item.cells.map((cell, cIdx) => {
                  const colMeta = view.columns[cIdx];
                  return (
                    <td
                      key={`r-${item.unifiedIndex}-c-${cIdx}`}
                      className={cellStatusClass(cell, colMeta, false)}
                    >
                      {renderUnifiedCellContent(cell, inlineDiff, false)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {view.truncated && (
        <div className="load-more-bar">
          <span>
            当前已流畅渲染前 {view.renderedBodyItems} / {view.totalBodyItems} 项数据行
          </span>
          <button type="button" className="btn" onClick={() => onLoadMoreRows(false)}>
            继续加载 600 行
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => onLoadMoreRows(true)}>
            渲染全部剩余行
          </button>
        </div>
      )}
    </div>
  );
}
