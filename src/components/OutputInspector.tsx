import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { ExportFormat, ExportScope } from '../types/diff';

interface OutputInspectorProps {
  isWorkbook: boolean;
  activeSheetIndex: number;
  revisionKey: number;
  onFetchOutput: (format: ExportFormat, scope: ExportScope) => Promise<string>;
  onDownloadOutput: (format: ExportFormat, scope: ExportScope) => void;
}

const FORMAT_OPTIONS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: 'markdown', label: 'GFM Markdown', desc: '适合粘贴至 GitHub PR / GitLab MR / 飞书文档' },
  { id: 'csv', label: 'Daff Highlighter CSV', desc: '100% 兼容 daff 1.4.2 patch 无损回放协议' },
  { id: 'json', label: 'StructuredDiff JSON', desc: 'SDK 结构化差异 AST（行列映射与明细统计）' },
  { id: 'html', label: '独立 HTML 源码', desc: '自带内联样式与吸顶表头的单文件 HTML5 报告' },
];

export function OutputInspector({
  isWorkbook,
  activeSheetIndex,
  revisionKey,
  onFetchOutput,
  onDownloadOutput,
}: OutputInspectorProps) {
  const [format, setFormat] = useState<ExportFormat>('markdown');
  const [scope, setScope] = useState<ExportScope>('sheet');
  const [loaded, setLoaded] = useState<{ key: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const effectiveScope: ExportScope = isWorkbook ? scope : 'workbook';
  const requestKey = `${format}:${effectiveScope}:${activeSheetIndex}:${revisionKey}`;
  const loading = loaded?.key !== requestKey;
  const content = loaded?.key === requestKey ? loaded.text : '';

  useEffect(() => {
    let cancelled = false;
    onFetchOutput(format, effectiveScope)
      .then((text) => {
        if (!cancelled) {
          setLoaded({ key: requestKey, text });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoaded({
            key: requestKey,
            text: `生成输出失败: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [format, effectiveScope, requestKey, onFetchOutput]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const activeMeta = FORMAT_OPTIONS.find((f) => f.id === format);

  return (
    <div className="inspector-wrap">
      <div className="inspector-bar">
        <div className="toolbar-group">
          <div className="segmented">
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                id={`inspector-fmt-${opt.id}`}
                type="button"
                className={`segmented-btn ${format === opt.id ? 'is-active' : ''}`}
                onClick={() => setFormat(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isWorkbook && (
            <div className="segmented">
              <button
                id="inspector-scope-sheet"
                type="button"
                className={`segmented-btn ${scope === 'sheet' ? 'is-active' : ''}`}
                onClick={() => setScope('sheet')}
              >
                当前工作表
              </button>
              <button
                id="inspector-scope-workbook"
                type="button"
                className={`segmented-btn ${scope === 'workbook' ? 'is-active' : ''}`}
                onClick={() => setScope('workbook')}
              >
                整个工作簿
              </button>
            </div>
          )}

          {activeMeta && (
            <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{activeMeta.desc}</span>
          )}
        </div>

        <div className="toolbar-group">
          <button
            id="btn-inspector-copy"
            type="button"
            className="btn"
            disabled={loading || !content}
            onClick={handleCopy}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? '已复制' : '复制源码'}
          </button>
          <button
            id="btn-inspector-download"
            type="button"
            className="btn btn-primary"
            disabled={loading || !content}
            onClick={() => onDownloadOutput(format, effectiveScope)}
          >
            <Download size={13} />
            下载文件
          </button>
        </div>
      </div>

      <pre className="inspector-pre" id="inspector-output-code">
        {loading ? '正在通过 WASM 渲染输出...' : content || '（无输出内容）'}
      </pre>
    </div>
  );
}
