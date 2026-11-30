import { ExternalLink, Moon, ShieldCheck, Sun } from 'lucide-react';

interface HeaderBarProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function HeaderBar({ theme, onToggleTheme }: HeaderBarProps) {
  return (
    <header className="top-header">
      <div className="brand-cluster">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt="SheetSense Logo"
          className="brand-mark"
        />
        <div className="brand-titles">
          <h1>SheetSense Playground</h1>
          <span className="brand-subtitle">
            四阶段智能表格结构化差异比对引擎（Excel / ODS / CSV / TSV）
          </span>
        </div>
        <span className="privacy-tag" title="所有文件均在浏览器本地 WebAssembly 内存中解析与比对，绝不上传至任何服务器">
          <ShieldCheck size={13} />
          WASM 纯本地计算 · 零上传
        </span>
      </div>

      <nav className="header-actions" aria-label="外部链接与外观设置">
        <a
          id="link-github-sdk"
          href="https://github.com/oslo254804746/sheetsense"
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost"
        >
          GitHub SDK
          <ExternalLink size={13} />
        </a>
        <a
          id="link-crates-io"
          href="https://crates.io/crates/sheetsense"
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost"
        >
          crates.io
          <ExternalLink size={13} />
        </a>
        <button
          id="btn-theme-toggle"
          type="button"
          className="btn btn-icon-only"
          onClick={onToggleTheme}
          title={theme === 'light' ? '切换深色石墨主题' : '切换浅色纸感主题'}
          aria-label={theme === 'light' ? '切换深色主题' : '切换浅色主题'}
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </nav>
    </header>
  );
}
