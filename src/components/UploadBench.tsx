import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { SamplePreset } from '../presets/catalog';
import type { FileMeta } from '../types/diff';

interface UploadBenchProps {
  leftMeta: FileMeta | null;
  rightMeta: FileMeta | null;
  presets: SamplePreset[];
  activePresetId: string | null;
  collapsed: boolean;
  busy: boolean;
  onToggleCollapsed: () => void;
  onSelectPreset: (preset: SamplePreset) => void;
  onUploadFile: (side: 'left' | 'right', file: File) => void;
  onClearSide: (side: 'left' | 'right') => void;
  onSwapSides: () => void;
}

const ACCEPT_EXTENSIONS = '.xlsx,.xlsm,.xls,.xlsb,.ods,.csv,.tsv,.tab,.txt';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface SingleDropzoneProps {
  side: 'left' | 'right';
  meta: FileMeta | null;
  busy: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
}

function SingleDropzone({ side, meta, busy, onFile, onClear }: SingleDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const isOld = side === 'left';
  const inputId = isOld ? 'upload-old-file' : 'upload-new-file';

  return (
    <div
      id={isOld ? 'dropzone-old' : 'dropzone-new'}
      className={`dropzone ${dragging ? 'is-dragging' : ''} ${meta ? 'has-file' : ''}`}
      onClick={() => {
        if (!busy) inputRef.current?.click();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (busy) return;
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !busy) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT_EXTENSIONS}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />

      <div className="dropzone-info">
        <span className={`side-pill ${isOld ? 'side-pill-old' : 'side-pill-new'}`}>
          {isOld ? 'OLD · 基准' : 'NEW · 目标'}
        </span>

        {meta ? (
          <div className="dropzone-text">
            <div className="dropzone-title" title={meta.fileName}>
              {meta.fileName}
            </div>
            <div className="dropzone-meta">
              <span>{meta.format.toUpperCase()}</span>
              <span>·</span>
              <span>{formatBytes(meta.sizeBytes)}</span>
              <span>·</span>
              <span>
                {meta.sheetCount > 1
                  ? `${meta.sheetCount} 个工作表（共 ${meta.totalRows} 行）`
                  : `${meta.totalRows} 行 × ${meta.maxCols} 列`}
              </span>
            </div>
          </div>
        ) : (
          <div className="dropzone-text">
            <div className="dropzone-title">
              拖拽或点击上传{isOld ? '旧版基准表格' : '新版目标表格'}
            </div>
            <div className="dropzone-meta">
              <span>支持 .xlsx / .xls / .xlsb / .xlsm / .ods / .csv / .tsv</span>
            </div>
          </div>
        )}
      </div>

      <div className="dropzone-actions" onClick={(e) => e.stopPropagation()}>
        {meta ? (
          <>
            <button
              id={`btn-replace-${side}`}
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              title="更换文件"
            >
              <Upload size={13} />
              更换
            </button>
            <button
              id={`btn-clear-${side}`}
              type="button"
              className="btn btn-ghost btn-icon-only"
              disabled={busy}
              onClick={onClear}
              title="移除此侧文件（支持单边新增/删除工作簿比对）"
              aria-label="移除文件"
            >
              <X size={14} />
            </button>
          </>
        ) : (
          <span className="btn" style={{ pointerEvents: 'none' }}>
            <FileSpreadsheet size={14} />
            选择文件
          </span>
        )}
      </div>
    </div>
  );
}

export function UploadBench({
  leftMeta,
  rightMeta,
  presets,
  activePresetId,
  collapsed,
  busy,
  onToggleCollapsed,
  onSelectPreset,
  onUploadFile,
  onClearSide,
  onSwapSides,
}: UploadBenchProps) {
  const activePreset = presets.find((p) => p.id === activePresetId) ?? null;

  return (
    <section className="input-section" aria-label="文件上传与内置样例">
      <div className="input-section-header">
        <div className="preset-strip">
          <span className="preset-label">
            <Sparkles size={13} />
            一键体验样例：
          </span>
          {presets.map((preset) => {
            const selected = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                id={`preset-${preset.id}`}
                type="button"
                disabled={busy}
                className={`preset-btn ${selected ? 'is-selected' : ''}`}
                onClick={() => onSelectPreset(preset)}
                title={preset.description}
              >
                <span>{preset.title}</span>
                <span className="preset-tag">{preset.badge}</span>
              </button>
            );
          })}
        </div>

        <button
          id="btn-collapse-upload"
          type="button"
          className="btn btn-ghost"
          onClick={onToggleCollapsed}
        >
          {collapsed ? (
            <>
              展开上传面板
              <ChevronDown size={14} />
            </>
          ) : (
            <>
              收起面板
              <ChevronUp size={14} />
            </>
          )}
        </button>
      </div>

      {collapsed ? (
        <div className="compact-file-bar">
          <div className="compact-pair">
            <span className="compact-file-chip">
              <span className="side-pill side-pill-old">OLD</span>
              <span className="truncate">{leftMeta ? leftMeta.fileName : '（空 / 新增对比）'}</span>
            </span>
            <button
              id="btn-swap-compact"
              type="button"
              className="btn btn-ghost btn-icon-only"
              disabled={busy || (!leftMeta && !rightMeta)}
              onClick={onSwapSides}
              title="对调左右表格"
            >
              <ArrowLeftRight size={14} />
            </button>
            <span className="compact-file-chip">
              <span className="side-pill side-pill-new">NEW</span>
              <span className="truncate">{rightMeta ? rightMeta.fileName : '（空 / 删除对比）'}</span>
            </span>
          </div>

          <button
            id="btn-expand-reupload"
            type="button"
            className="btn"
            onClick={onToggleCollapsed}
          >
            <Upload size={13} />
            上传其他 Excel / CSV
          </button>
        </div>
      ) : (
        <>
          <div className="upload-grid">
            <SingleDropzone
              side="left"
              meta={leftMeta}
              busy={busy}
              onFile={(file) => onUploadFile('left', file)}
              onClear={() => onClearSide('left')}
            />

            <div className="swap-col">
              <button
                id="btn-swap-files"
                type="button"
                className="btn btn-icon-only"
                disabled={busy || (!leftMeta && !rightMeta)}
                onClick={onSwapSides}
                title="一键对调基准表与目标表（零重解析）"
                aria-label="对调左右文件"
              >
                <ArrowLeftRight size={15} />
              </button>
            </div>

            <SingleDropzone
              side="right"
              meta={rightMeta}
              busy={busy}
              onFile={(file) => onUploadFile('right', file)}
              onClear={() => onClearSide('right')}
            />
          </div>

          {activePreset && (
            <div className="preset-hint-banner">
              <div className="hint-chips">
                <strong style={{ color: 'var(--text-primary)' }}>当前样例看点：</strong>
                {activePreset.highlights.map((item) => (
                  <span key={item} className="hint-chip">
                    {item}
                  </span>
                ))}
              </div>
              <div className="toolbar-group">
                <a
                  id="link-download-sample-old"
                  href={activePreset.oldUrl}
                  download={activePreset.oldFileName}
                  className="btn btn-ghost"
                  style={{ height: 26, fontSize: 11.5 }}
                >
                  <Download size={12} />
                  下载基准原表
                </a>
                <a
                  id="link-download-sample-new"
                  href={activePreset.newUrl}
                  download={activePreset.newFileName}
                  className="btn btn-ghost"
                  style={{ height: 26, fontSize: 11.5 }}
                >
                  <Download size={12} />
                  下载目标原表
                </a>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
