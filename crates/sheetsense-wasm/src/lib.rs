#![cfg_attr(test, allow(clippy::unwrap_used))]
//! WebAssembly bindings powering the interactive `SheetSense` Playground.
//!
//! Caches parsed [`WorkbookData`] and [`DenseTable`] inputs in linear WASM memory so toggling
//! alignment, header, tolerance, move-strategy, or context-folding options recomputes diffs in
//! milliseconds without re-decoding CSV streams or re-decompressing Excel archives.

use std::collections::HashSet;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sheetsense::{
    read_csv_bytes_with_options, read_excel_bytes_with_options, AnyDiffReport, CellDiff,
    ColumnDiff, ColumnStatus, CompareOptions, CsvReadOptions, DenseTable, DiffSummary,
    ExcelReadOptions, HeaderMode, HtmlOptions, MarkdownOptions, MoveDisplayStrategy, RowDiff,
    RowKind, SheetDiffReport, SheetSense, SheetSenseError, SheetStatus, StructuredDiff,
    TableDiffReport, TextEncoding, WorkbookData, WorkbookDiffReport, WorkbookSheet,
};
use sheetsense_render::{compute_visible_cols, compute_visible_rows, VisibleItem};
use similar::{ChangeTag, TextDiff};
use wasm_bindgen::prelude::*;

const OLE2_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum InputFormat {
    Excel,
    Tsv,
    Csv,
}

impl InputFormat {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Excel => "excel",
            Self::Tsv => "tsv",
            Self::Csv => "csv",
        }
    }
}

fn classify_input_format(file_name: &str, bytes: &[u8]) -> InputFormat {
    let path = Path::new(file_name);
    if sheetsense::is_excel_extension(path) {
        return InputFormat::Excel;
    }
    if bytes.len() >= 8 && bytes[..8] == OLE2_MAGIC {
        return InputFormat::Excel;
    }
    if bytes.len() >= 4
        && (bytes[..4] == *b"PK\x03\x04"
            || bytes[..4] == *b"PK\x05\x06"
            || bytes[..4] == *b"PK\x07\x08")
    {
        return InputFormat::Excel;
    }
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        if ext.eq_ignore_ascii_case("tsv") || ext.eq_ignore_ascii_case("tab") {
            return InputFormat::Tsv;
        }
    }
    InputFormat::Csv
}

fn stem_or_default(file_name: &str, fallback: &str) -> String {
    Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(fallback)
        .to_string()
}

/// Converts a 0-based column index into a standard Excel bijective base-26 column label (`0 -> "A"`, `26 -> "AA"`).
pub fn excel_col_letter(mut col: usize) -> String {
    let mut chars = Vec::with_capacity(4);
    loop {
        let rem = (col % 26) as u8;
        chars.push((b'A' + rem) as char);
        if col < 26 {
            break;
        }
        col = (col / 26) - 1;
    }
    chars.iter().rev().collect()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CsvOptionsInput {
    #[serde(default = "default_encoding_str")]
    encoding: String,
    #[serde(default)]
    delimiter: Option<String>,
    #[serde(default)]
    strict_encoding: bool,
}

fn default_encoding_str() -> String {
    "auto".to_string()
}

impl Default for CsvOptionsInput {
    fn default() -> Self {
        Self {
            encoding: default_encoding_str(),
            delimiter: None,
            strict_encoding: false,
        }
    }
}

impl CsvOptionsInput {
    fn to_csv_read_options(&self, default_tsv: bool) -> Result<CsvReadOptions, String> {
        let encoding: TextEncoding = self.encoding.parse()?;
        let delimiter = match self.delimiter.as_deref() {
            None | Some("") | Some("auto") => {
                if default_tsv {
                    Some(b'\t')
                } else {
                    None
                }
            }
            Some("tab") | Some("\\t") | Some("\t") => Some(b'\t'),
            Some(s) if s.len() == 1 => s.as_bytes().first().copied(),
            Some(other) => {
                return Err(format!(
                    "不支持的分隔符 `{other}`（请输入单字节字符如 `,`、`;`、`|` 或选择 Tab）"
                ));
            }
        };
        Ok(CsvReadOptions {
            delimiter,
            encoding,
            strict_encoding: self.strict_encoding,
            ..CsvReadOptions::default()
        })
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HeaderModeInput {
    /// `"auto" | "single" | "multi" | "none"`
    mode: String,
    #[serde(default)]
    meta_prefix: Option<String>,
    #[serde(default)]
    key_row: usize,
    #[serde(default = "default_frozen_rows")]
    frozen_rows: usize,
}

const fn default_frozen_rows() -> usize {
    1
}

impl Default for HeaderModeInput {
    fn default() -> Self {
        Self {
            mode: "auto".to_string(),
            meta_prefix: Some("##".to_string()),
            key_row: 0,
            frozen_rows: 1,
        }
    }
}

impl HeaderModeInput {
    fn to_header_mode(&self) -> HeaderMode {
        match self.mode.as_str() {
            "single" => HeaderMode::SingleRow(self.key_row),
            "multi" => HeaderMode::MultiRow {
                key_row: self.key_row,
                frozen_rows: self.frozen_rows.max(1),
            },
            "none" => HeaderMode::None,
            _ => {
                let prefix = self
                    .meta_prefix
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToOwned::to_owned);
                HeaderMode::Auto {
                    meta_prefix: prefix,
                }
            }
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompareOptionsInput {
    #[serde(default)]
    header: HeaderModeInput,
    #[serde(default)]
    primary_keys: Vec<String>,
    #[serde(default)]
    ignored_columns: Vec<String>,
    #[serde(default = "default_true")]
    ordered: bool,
    /// `"follow" | "split"`
    #[serde(default = "default_move_strategy")]
    move_strategy: String,
    #[serde(default = "default_one")]
    context_rows: usize,
    #[serde(default = "default_one")]
    context_cols: usize,
    #[serde(default)]
    show_unchanged_rows: bool,
    #[serde(default = "default_true")]
    show_unchanged_cols: bool,
    #[serde(default)]
    ignore_whitespace: bool,
    #[serde(default)]
    ignore_case: bool,
    #[serde(default)]
    ignore_epsilon: Option<f64>,
}

const fn default_true() -> bool {
    true
}

const fn default_one() -> usize {
    1
}

fn default_move_strategy() -> String {
    "follow".to_string()
}

impl Default for CompareOptionsInput {
    fn default() -> Self {
        Self {
            header: HeaderModeInput::default(),
            primary_keys: Vec::new(),
            ignored_columns: Vec::new(),
            ordered: true,
            move_strategy: default_move_strategy(),
            context_rows: 1,
            context_cols: 1,
            show_unchanged_rows: false,
            show_unchanged_cols: true,
            ignore_whitespace: false,
            ignore_case: false,
            ignore_epsilon: None,
        }
    }
}

impl CompareOptionsInput {
    fn to_compare_options(&self) -> CompareOptions {
        let move_strategy =
            if self.move_strategy == "split" || self.move_strategy == "split-delete-insert" {
                MoveDisplayStrategy::SplitDeleteInsert
            } else {
                MoveDisplayStrategy::FollowTarget
            };

        let primary_keys = self
            .primary_keys
            .iter()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect();

        let ignored_columns = self
            .ignored_columns
            .iter()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect();

        CompareOptions {
            header_mode: self.header.to_header_mode(),
            primary_keys,
            ignored_columns,
            ordered: self.ordered,
            move_strategy,
            context_rows: self.context_rows,
            context_cols: self.context_cols,
            show_unchanged_rows: self.show_unchanged_rows,
            show_unchanged_cols: self.show_unchanged_cols,
            ignore_whitespace: self.ignore_whitespace,
            ignore_case: self.ignore_case,
            ignore_epsilon: self.ignore_epsilon,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HtmlOptionsInput {
    #[serde(default = "default_report_title")]
    title: String,
    #[serde(default = "default_true")]
    inline_diff: bool,
    #[serde(default = "default_true")]
    visualize_whitespace: bool,
}

fn default_report_title() -> String {
    "SheetSense Diff Report".to_string()
}

impl Default for HtmlOptionsInput {
    fn default() -> Self {
        Self {
            title: default_report_title(),
            inline_diff: true,
            visualize_whitespace: true,
        }
    }
}

impl HtmlOptionsInput {
    fn to_html_options(&self) -> HtmlOptions {
        HtmlOptions {
            title: if self.title.trim().is_empty() {
                default_report_title()
            } else {
                self.title.clone()
            },
            inline_diff: self.inline_diff,
            visualize_whitespace: self.visualize_whitespace,
        }
    }
}

#[derive(Debug, Clone)]
enum CachedInput {
    Excel {
        file_name: String,
        size_bytes: usize,
        workbook: WorkbookData,
    },
    Text {
        file_name: String,
        size_bytes: usize,
        is_tsv: bool,
        raw_bytes: Vec<u8>,
        table: DenseTable,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FileMetaDto {
    file_name: String,
    format: String,
    size_bytes: usize,
    sheet_count: usize,
    total_rows: usize,
    max_cols: usize,
    sheet_names: Vec<String>,
}

impl CachedInput {
    fn to_meta(&self) -> FileMetaDto {
        match self {
            Self::Excel {
                file_name,
                size_bytes,
                workbook,
            } => {
                let total_rows = workbook.sheets.iter().map(|s| s.table.height()).sum();
                let max_cols = workbook
                    .sheets
                    .iter()
                    .map(|s| s.table.width())
                    .max()
                    .unwrap_or(0);
                let sheet_names = workbook.sheets.iter().map(|s| s.name.clone()).collect();
                FileMetaDto {
                    file_name: file_name.clone(),
                    format: InputFormat::Excel.as_str().to_string(),
                    size_bytes: *size_bytes,
                    sheet_count: workbook.sheets.len(),
                    total_rows,
                    max_cols,
                    sheet_names,
                }
            }
            Self::Text {
                file_name,
                size_bytes,
                is_tsv,
                table,
                ..
            } => FileMetaDto {
                file_name: file_name.clone(),
                format: if *is_tsv { "tsv" } else { "csv" }.to_string(),
                size_bytes: *size_bytes,
                sheet_count: 1,
                total_rows: table.height(),
                max_cols: table.width(),
                sheet_names: vec![stem_or_default(file_name, "Sheet1")],
            },
        }
    }

    fn as_workbook_cow(&self) -> WorkbookData {
        match self {
            Self::Excel { workbook, .. } => workbook.clone(),
            Self::Text {
                file_name, table, ..
            } => WorkbookData {
                sheets: vec![WorkbookSheet {
                    name: stem_or_default(file_name, "Sheet1"),
                    table: table.clone(),
                }],
            },
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SwapResultDto {
    left: Option<FileMetaDto>,
    right: Option<FileMetaDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkbookSummaryDto {
    total_sheets: usize,
    unchanged_sheets: usize,
    modified_sheets: usize,
    renamed_sheets: usize,
    moved_sheets: usize,
    added_sheets: usize,
    deleted_sheets: usize,
    empty_sheets: usize,
    has_changes: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiffSummaryDto {
    header_rows: usize,
    unchanged_rows: usize,
    inserted_rows: usize,
    deleted_rows: usize,
    modified_rows: usize,
    moved_rows: usize,
    modified_cells: usize,
    unchanged_cols: usize,
    inserted_cols: usize,
    deleted_cols: usize,
    renamed_cols: usize,
    moved_cols: usize,
    has_header_changes: bool,
    has_changes: bool,
}

impl From<&DiffSummary> for DiffSummaryDto {
    fn from(s: &DiffSummary) -> Self {
        Self {
            header_rows: s.header_rows,
            unchanged_rows: s.unchanged_rows,
            inserted_rows: s.inserted_rows,
            deleted_rows: s.deleted_rows,
            modified_rows: s.modified_rows,
            moved_rows: s.moved_rows,
            modified_cells: s.modified_cells,
            unchanged_cols: s.unchanged_cols,
            inserted_cols: s.inserted_cols,
            deleted_cols: s.deleted_cols,
            renamed_cols: s.renamed_cols,
            moved_cols: s.moved_cols,
            has_header_changes: s.has_header_changes,
            has_changes: s.has_changes(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SheetOverviewDto {
    index: usize,
    name: String,
    old_name: Option<String>,
    new_name: Option<String>,
    status: String,
    status_label: String,
    is_moved: bool,
    has_changes: bool,
    summary: DiffSummaryDto,
    detected_columns: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiffOverviewDto {
    empty_session: bool,
    is_workbook: bool,
    has_changes: bool,
    workbook_summary: WorkbookSummaryDto,
    sheets: Vec<SheetOverviewDto>,
    default_sheet_index: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum ViewColItemDto {
    #[serde(rename_all = "camelCase")]
    Col {
        index: usize,
        left_col: Option<usize>,
        right_col: Option<usize>,
        left_letter: Option<String>,
        right_letter: Option<String>,
        status: String,
        schema_marker: String,
        is_moved: bool,
        is_ignored: bool,
        is_key: bool,
        old_name: Option<String>,
        new_name: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Elided { skipped: usize },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiffSpanDto {
    /// `"eq" | "del" | "ins"`
    op: &'static str,
    text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewCellDto {
    /// `"unchanged" | "modified" | "inserted" | "deleted" | "absent" | "elided"`
    status: &'static str,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    whitespace_only: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    old_val: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    new_val: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    spans: Option<Vec<DiffSpanDto>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewRowDto {
    unified_index: usize,
    left_row: Option<usize>,
    right_row: Option<usize>,
    kind: &'static str,
    is_key_header: bool,
    is_moved: bool,
    has_changes: bool,
    marker: String,
    cells: Vec<ViewCellDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "itemKind", rename_all = "camelCase")]
enum ViewBodyItemDto {
    #[serde(rename_all = "camelCase")]
    Row(ViewRowDto),
    #[serde(rename_all = "camelCase")]
    Elided { elided_id: usize, skipped: usize },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SheetViewDto {
    sheet_index: usize,
    name: String,
    old_name: Option<String>,
    new_name: Option<String>,
    status: String,
    is_moved: bool,
    summary: DiffSummaryDto,
    has_schema_changes: bool,
    columns: Vec<ViewColItemDto>,
    header_rows: Vec<ViewRowDto>,
    body_items: Vec<ViewBodyItemDto>,
    total_body_items: usize,
    rendered_body_items: usize,
    truncated: bool,
    change_row_indices: Vec<usize>,
}

struct ActiveDiffState {
    report: AnyDiffReport,
    table_sheet_name: String,
    compare_opts: CompareOptions,
    html_opts: HtmlOptions,
}

fn format_err_json(kind: &str, message: impl Into<String>) -> JsValue {
    let payload = serde_json::json!({
        "kind": kind,
        "message": message.into(),
    });
    JsValue::from_str(&payload.to_string())
}

fn map_sdk_error(err: SheetSenseError) -> JsValue {
    match err {
        SheetSenseError::InvalidConfig(cfg) => format_err_json("config", cfg.to_string()),
        SheetSenseError::Io(io) => format_err_json("io", io.to_string()),
        SheetSenseError::Render(ren) => format_err_json("render", ren.to_string()),
    }
}

fn extract_detected_columns(report: &TableDiffReport) -> Vec<String> {
    let diff = report.structured_diff();
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for col in &diff.columns {
        for candidate in [col.new_name.as_deref(), col.old_name.as_deref()]
            .into_iter()
            .flatten()
        {
            let trimmed = candidate.trim();
            if !trimmed.is_empty() && seen.insert(trimmed.to_string()) {
                out.push(trimmed.to_string());
            }
        }
    }
    out
}

#[inline]
fn is_invisible_format_char(ch: char) -> bool {
    matches!(
        ch,
        '\u{00AD}'
            | '\u{034F}'
            | '\u{061C}'
            | '\u{180E}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2060}'..='\u{2064}'
            | '\u{2066}'..='\u{2069}'
            | '\u{FEFF}'
    )
}

fn has_invisible_format_char(s: &str) -> bool {
    s.chars().any(is_invisible_format_char)
}

fn is_whitespace_only_diff(old: &str, new: &str) -> bool {
    old != new
        && old
            .chars()
            .filter(|c| !c.is_whitespace() && !is_invisible_format_char(*c))
            .eq(new
                .chars()
                .filter(|c| !c.is_whitespace() && !is_invisible_format_char(*c)))
}

fn symbolize_invisible_and_ws(raw: &str, symbolize_all_ws: bool) -> String {
    let mut out = String::with_capacity(raw.len().saturating_add(4));
    for ch in raw.chars() {
        if is_invisible_format_char(ch) {
            out.push_str(&format!("[U+{:04X}]", ch as u32));
            continue;
        }
        if symbolize_all_ws {
            match ch {
                ' ' => out.push('\u{2423}'),
                '\t' => out.push('\u{21e5}'),
                '\r' => out.push('\u{240d}'),
                '\n' => out.push_str("\u{21b5}\n"),
                '\u{00a0}' => out.push('\u{237d}'),
                '\u{3000}' => out.push('\u{2b1a}'),
                c if c.is_whitespace() => out.push_str(&format!("[U+{:04X}]", c as u32)),
                c if c.is_control() => {}
                c => out.push(c),
            }
        } else if ch == '\r' {
            out.push('\u{240d}');
        } else if ch.is_control() && !matches!(ch, '\n' | '\t') {
            // Strip C0/C1 control characters safely
        } else {
            out.push(ch);
        }
    }
    out
}

fn compute_diff_spans(old: &str, new: &str) -> Vec<DiffSpanDto> {
    let diff = TextDiff::from_chars(old, new);
    let mut spans: Vec<DiffSpanDto> = Vec::new();
    let mut active_tag: Option<ChangeTag> = None;
    let mut chunk = String::new();

    let flush = |spans: &mut Vec<DiffSpanDto>, tag: Option<ChangeTag>, chunk: &mut String| {
        if chunk.is_empty() {
            return;
        }
        let op = match tag {
            Some(ChangeTag::Delete) => "del",
            Some(ChangeTag::Insert) => "ins",
            Some(ChangeTag::Equal) | None => "eq",
        };
        spans.push(DiffSpanDto {
            op,
            text: std::mem::take(chunk),
        });
    };

    for change in diff.iter_all_changes() {
        let tag = change.tag();
        if active_tag != Some(tag) {
            flush(&mut spans, active_tag, &mut chunk);
            active_tag = Some(tag);
        }
        chunk.push_str(change.value());
    }
    flush(&mut spans, active_tag, &mut chunk);
    spans
}

fn classify_header_row_marker(row: &RowDiff, is_key_row: bool) -> String {
    if is_key_row {
        return "@@".to_string();
    }
    match (row.unit.left, row.unit.right) {
        (None, Some(_)) => "@+++".to_string(),
        (Some(_), None) => "@---".to_string(),
        _ => {
            if row.cells.iter().any(CellDiff::is_modified) {
                "@->".to_string()
            } else if row.cells.iter().any(|c| matches!(c, CellDiff::Inserted(_))) {
                "@+".to_string()
            } else {
                "@".to_string()
            }
        }
    }
}

fn classify_data_row_marker(row: &RowDiff) -> &'static str {
    match (row.kind, row.is_moved) {
        (RowKind::Inserted, _) => "+++",
        (RowKind::Deleted, _) => "---",
        (RowKind::Modified, true) => ":->",
        (RowKind::Modified, false) => "->",
        (RowKind::Unchanged | RowKind::Header, true) => ":",
        (RowKind::Unchanged | RowKind::Header, false) => {
            if row.cells.iter().any(|c| matches!(c, CellDiff::Inserted(_))) {
                "+"
            } else {
                ""
            }
        }
    }
}

fn row_kind_str(kind: RowKind) -> &'static str {
    match kind {
        RowKind::Header => "header",
        RowKind::Unchanged => "unchanged",
        RowKind::Inserted => "inserted",
        RowKind::Deleted => "deleted",
        RowKind::Modified => "modified",
    }
}

fn col_status_and_marker(col: &ColumnDiff) -> (&'static str, String) {
    match col.status {
        ColumnStatus::Inserted => ("inserted", "+++".to_string()),
        ColumnStatus::Deleted => ("deleted", "---".to_string()),
        ColumnStatus::Renamed => {
            let old = col.old_name.as_deref().unwrap_or("");
            let marker = if col.is_moved {
                format!(":({old})")
            } else {
                format!("({old})")
            };
            ("renamed", marker)
        }
        ColumnStatus::Unchanged => {
            let marker = if col.is_moved {
                ":".to_string()
            } else {
                String::new()
            };
            ("unchanged", marker)
        }
    }
}

fn row_matches_query(row: &RowDiff, query_lower: &str) -> bool {
    if query_lower.is_empty() {
        return true;
    }
    row.cells.iter().any(|cell| match cell {
        CellDiff::Unchanged(v) | CellDiff::Inserted(v) | CellDiff::Deleted(v) => {
            v.to_lowercase().contains(query_lower)
        }
        CellDiff::Modified { old, new } => {
            old.to_lowercase().contains(query_lower) || new.to_lowercase().contains(query_lower)
        }
        CellDiff::Absent => false,
    })
}

fn build_view_row(
    diff: &StructuredDiff,
    row: &RowDiff,
    r_idx: usize,
    visible_cols: &[VisibleItem],
    html_opts: &HtmlOptions,
) -> ViewRowDto {
    let is_header = row.kind == RowKind::Header;
    let is_key_header = is_header
        && match diff.key_row_index {
            Some(kr) => kr == r_idx,
            None => r_idx == 0,
        };
    let marker = if is_header {
        classify_header_row_marker(row, is_key_header)
    } else {
        classify_data_row_marker(row).to_string()
    };

    let mut cells = Vec::with_capacity(visible_cols.len());
    for vis_col in visible_cols {
        match *vis_col {
            VisibleItem::Elided { .. } => {
                cells.push(ViewCellDto {
                    status: "elided",
                    whitespace_only: false,
                    old_val: None,
                    new_val: None,
                    spans: None,
                });
            }
            VisibleItem::Index(c_idx) => {
                let cell = row.cells.get(c_idx).unwrap_or(&CellDiff::Absent);
                let dto = match cell {
                    CellDiff::Unchanged(v) => {
                        let clean = symbolize_invisible_and_ws(v, false);
                        ViewCellDto {
                            status: "unchanged",
                            whitespace_only: false,
                            old_val: Some(clean.clone()),
                            new_val: Some(clean),
                            spans: None,
                        }
                    }
                    CellDiff::Inserted(v) => ViewCellDto {
                        status: "inserted",
                        whitespace_only: false,
                        old_val: None,
                        new_val: Some(symbolize_invisible_and_ws(v, false)),
                        spans: None,
                    },
                    CellDiff::Deleted(v) => ViewCellDto {
                        status: "deleted",
                        whitespace_only: false,
                        old_val: Some(symbolize_invisible_and_ws(v, false)),
                        new_val: None,
                        spans: None,
                    },
                    CellDiff::Absent => ViewCellDto {
                        status: "absent",
                        whitespace_only: false,
                        old_val: None,
                        new_val: None,
                        spans: None,
                    },
                    CellDiff::Modified { old, new } => {
                        let ws_only =
                            html_opts.visualize_whitespace && is_whitespace_only_diff(old, new);
                        let has_inv = html_opts.visualize_whitespace
                            && (has_invisible_format_char(old) || has_invisible_format_char(new));
                        let old_disp = symbolize_invisible_and_ws(old, ws_only);
                        let new_disp = symbolize_invisible_and_ws(new, ws_only);
                        let _ = has_inv;

                        let spans = if html_opts.inline_diff {
                            Some(compute_diff_spans(&old_disp, &new_disp))
                        } else {
                            None
                        };

                        ViewCellDto {
                            status: "modified",
                            whitespace_only: ws_only,
                            old_val: Some(old_disp),
                            new_val: Some(new_disp),
                            spans,
                        }
                    }
                };
                cells.push(dto);
            }
        }
    }

    let has_added_col_val = !is_header
        && row
            .cells
            .iter()
            .any(|c| matches!(c, CellDiff::Inserted(s) if !s.is_empty()));

    ViewRowDto {
        unified_index: r_idx,
        left_row: row.unit.left,
        right_row: row.unit.right,
        kind: row_kind_str(row.kind),
        is_key_header,
        is_moved: row.is_moved,
        has_changes: !is_header && (row.has_changes() || has_added_col_val),
        marker,
        cells,
    }
}

/// Stateful WASM diff engine session holding parsed left/right tables or workbooks.
#[wasm_bindgen]
#[derive(Default)]
pub struct WasmDiffSession {
    left: Option<CachedInput>,
    right: Option<CachedInput>,
    csv_opts_input: CsvOptionsInput,
    active: Option<ActiveDiffState>,
}

#[wasm_bindgen]
impl WasmDiffSession {
    /// Creates an empty [`WasmDiffSession`].
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    fn parse_side(
        file_name: &str,
        bytes: &[u8],
        csv_input: &CsvOptionsInput,
    ) -> Result<CachedInput, JsValue> {
        let format = classify_input_format(file_name, bytes);
        match format {
            InputFormat::Excel => {
                let workbook = read_excel_bytes_with_options(bytes, &ExcelReadOptions::default())
                    .map_err(|e| format_err_json("io", e.to_string()))?;
                Ok(CachedInput::Excel {
                    file_name: file_name.to_string(),
                    size_bytes: bytes.len(),
                    workbook,
                })
            }
            InputFormat::Tsv | InputFormat::Csv => {
                let is_tsv = format == InputFormat::Tsv;
                let csv_opts = csv_input
                    .to_csv_read_options(is_tsv)
                    .map_err(|msg| format_err_json("config", msg))?;
                let table = read_csv_bytes_with_options(bytes, &csv_opts)
                    .map_err(|e| format_err_json("io", e.to_string()))?;
                Ok(CachedInput::Text {
                    file_name: file_name.to_string(),
                    size_bytes: bytes.len(),
                    is_tsv,
                    raw_bytes: bytes.to_vec(),
                    table,
                })
            }
        }
    }

    /// Loads and parses the left (old / base) spreadsheet file from raw bytes.
    pub fn set_left(
        &mut self,
        file_name: &str,
        bytes: &[u8],
        csv_opts_json: &str,
    ) -> Result<String, JsValue> {
        if !csv_opts_json.trim().is_empty() {
            self.csv_opts_input = serde_json::from_str(csv_opts_json)
                .map_err(|e| format_err_json("config", format!("CSV 参数解析失败: {e}")))?;
        }
        let parsed = Self::parse_side(file_name, bytes, &self.csv_opts_input)?;
        let meta = parsed.to_meta();
        self.left = Some(parsed);
        self.active = None;
        serde_json::to_string(&meta).map_err(|e| format_err_json("render", e.to_string()))
    }

    /// Loads and parses the right (new / target) spreadsheet file from raw bytes.
    pub fn set_right(
        &mut self,
        file_name: &str,
        bytes: &[u8],
        csv_opts_json: &str,
    ) -> Result<String, JsValue> {
        if !csv_opts_json.trim().is_empty() {
            self.csv_opts_input = serde_json::from_str(csv_opts_json)
                .map_err(|e| format_err_json("config", format!("CSV 参数解析失败: {e}")))?;
        }
        let parsed = Self::parse_side(file_name, bytes, &self.csv_opts_input)?;
        let meta = parsed.to_meta();
        self.right = Some(parsed);
        self.active = None;
        serde_json::to_string(&meta).map_err(|e| format_err_json("render", e.to_string()))
    }

    /// Clears the left (old) file.
    pub fn clear_left(&mut self) {
        self.left = None;
        self.active = None;
    }

    /// Clears the right (new) file.
    pub fn clear_right(&mut self) {
        self.right = None;
        self.active = None;
    }

    /// Swaps the cached left and right inputs in $O(1)$ without re-parsing.
    pub fn swap_sides(&mut self) -> Result<String, JsValue> {
        std::mem::swap(&mut self.left, &mut self.right);
        self.active = None;
        let res = SwapResultDto {
            left: self.left.as_ref().map(CachedInput::to_meta),
            right: self.right.as_ref().map(CachedInput::to_meta),
        };
        serde_json::to_string(&res).map_err(|e| format_err_json("render", e.to_string()))
    }

    /// Re-decodes any cached CSV/TSV inputs when delimiter or character encoding options change.
    pub fn update_csv_options(&mut self, csv_opts_json: &str) -> Result<(), JsValue> {
        let next_csv: CsvOptionsInput = serde_json::from_str(csv_opts_json)
            .map_err(|e| format_err_json("config", format!("CSV 参数解析失败: {e}")))?;

        if let Some(CachedInput::Text {
            is_tsv,
            raw_bytes,
            table,
            ..
        }) = &mut self.left
        {
            let opts = next_csv
                .to_csv_read_options(*is_tsv)
                .map_err(|msg| format_err_json("config", msg))?;
            *table = read_csv_bytes_with_options(raw_bytes, &opts)
                .map_err(|e| format_err_json("io", e.to_string()))?;
        }

        if let Some(CachedInput::Text {
            is_tsv,
            raw_bytes,
            table,
            ..
        }) = &mut self.right
        {
            let opts = next_csv
                .to_csv_read_options(*is_tsv)
                .map_err(|msg| format_err_json("config", msg))?;
            *table = read_csv_bytes_with_options(raw_bytes, &opts)
                .map_err(|e| format_err_json("io", e.to_string()))?;
        }

        self.csv_opts_input = next_csv;
        self.active = None;
        Ok(())
    }

    /// Runs the 4-stage `SheetSense` alignment and diff engine on the cached inputs and returns
    /// workbook-level and per-sheet summary metadata.
    pub fn compute_diff(
        &mut self,
        compare_opts_json: &str,
        html_opts_json: &str,
    ) -> Result<String, JsValue> {
        if self.left.is_none() && self.right.is_none() {
            self.active = None;
            let empty_dto = DiffOverviewDto {
                empty_session: true,
                is_workbook: false,
                has_changes: false,
                workbook_summary: WorkbookSummaryDto {
                    total_sheets: 0,
                    unchanged_sheets: 0,
                    modified_sheets: 0,
                    renamed_sheets: 0,
                    moved_sheets: 0,
                    added_sheets: 0,
                    deleted_sheets: 0,
                    empty_sheets: 0,
                    has_changes: false,
                },
                sheets: Vec::new(),
                default_sheet_index: 0,
            };
            return serde_json::to_string(&empty_dto)
                .map_err(|e| format_err_json("render", e.to_string()));
        }

        let compare_input: CompareOptionsInput = if compare_opts_json.trim().is_empty() {
            CompareOptionsInput::default()
        } else {
            serde_json::from_str(compare_opts_json)
                .map_err(|e| format_err_json("config", format!("比对参数解析失败: {e}")))?
        };
        let html_input: HtmlOptionsInput = if html_opts_json.trim().is_empty() {
            HtmlOptionsInput::default()
        } else {
            serde_json::from_str(html_opts_json)
                .map_err(|e| format_err_json("config", format!("渲染参数解析失败: {e}")))?
        };

        let compare_opts = compare_input.to_compare_options();
        let html_opts = html_input.to_html_options();

        let has_excel = matches!(self.left, Some(CachedInput::Excel { .. }))
            || matches!(self.right, Some(CachedInput::Excel { .. }));

        let differ = SheetSense::builder().options(compare_opts.clone());

        if has_excel {
            let old_wb = self.left.as_ref().map(CachedInput::as_workbook_cow);
            let new_wb = self.right.as_ref().map(CachedInput::as_workbook_cow);
            let wb_report = differ
                .try_diff_workbooks(old_wb.as_ref(), new_wb.as_ref())
                .map_err(map_sdk_error)?;

            let overview = build_workbook_overview(&wb_report);
            self.active = Some(ActiveDiffState {
                report: AnyDiffReport::Workbook(wb_report),
                table_sheet_name: String::new(),
                compare_opts,
                html_opts,
            });
            serde_json::to_string(&overview).map_err(|e| format_err_json("render", e.to_string()))
        } else {
            let empty_tbl = DenseTable::empty();
            let old_tbl = match &self.left {
                Some(CachedInput::Text { table, .. }) => table,
                _ => &empty_tbl,
            };
            let new_tbl = match &self.right {
                Some(CachedInput::Text { table, .. }) => table,
                _ => &empty_tbl,
            };
            let sheet_name = match (&self.left, &self.right) {
                (_, Some(CachedInput::Text { file_name, .. })) => stem_or_default(file_name, "CSV"),
                (Some(CachedInput::Text { file_name, .. }), _) => stem_or_default(file_name, "CSV"),
                _ => "Table".to_string(),
            };
            let status = match (&self.left, &self.right) {
                (None, Some(_)) => SheetStatus::Added,
                (Some(_), None) => SheetStatus::Deleted,
                _ => SheetStatus::Modified,
            };

            let tbl_report = differ
                .try_diff_tables(old_tbl, new_tbl)
                .map_err(map_sdk_error)?;

            let effective_status = if matches!(status, SheetStatus::Modified) {
                if tbl_report.has_changes() {
                    SheetStatus::Modified
                } else {
                    SheetStatus::Unchanged
                }
            } else {
                status
            };

            let summary_dto = DiffSummaryDto::from(tbl_report.summary());
            let detected_columns = extract_detected_columns(&tbl_report);
            let has_changes = tbl_report.has_changes()
                || matches!(effective_status, SheetStatus::Added | SheetStatus::Deleted);

            let sheet_dto = SheetOverviewDto {
                index: 0,
                name: sheet_name.clone(),
                old_name: self.left.as_ref().map(|_| sheet_name.clone()),
                new_name: self.right.as_ref().map(|_| sheet_name.clone()),
                status: effective_status.as_code().to_string(),
                status_label: effective_status.label().to_string(),
                is_moved: false,
                has_changes,
                summary: summary_dto,
                detected_columns,
            };

            let overview = DiffOverviewDto {
                empty_session: false,
                is_workbook: false,
                has_changes,
                workbook_summary: WorkbookSummaryDto {
                    total_sheets: 1,
                    unchanged_sheets: usize::from(effective_status == SheetStatus::Unchanged),
                    modified_sheets: usize::from(effective_status == SheetStatus::Modified),
                    renamed_sheets: 0,
                    moved_sheets: 0,
                    added_sheets: usize::from(effective_status == SheetStatus::Added),
                    deleted_sheets: usize::from(effective_status == SheetStatus::Deleted),
                    empty_sheets: 0,
                    has_changes,
                },
                sheets: vec![sheet_dto],
                default_sheet_index: 0,
            };

            self.active = Some(ActiveDiffState {
                report: AnyDiffReport::Table(Box::new(tbl_report)),
                table_sheet_name: sheet_name,
                compare_opts,
                html_opts,
            });
            serde_json::to_string(&overview).map_err(|e| format_err_json("render", e.to_string()))
        }
    }

    /// Projects the unified & side-by-side view model for a single active worksheet, supporting
    /// interactive unfolding of elided blocks, row search, change-only filtering, and DOM row capping.
    pub fn get_sheet_view(
        &self,
        sheet_index: usize,
        row_limit: usize,
        expanded_elided_json: &str,
        search_query: &str,
        only_changed_rows: bool,
    ) -> Result<String, JsValue> {
        let Some(state) = &self.active else {
            return Err(format_err_json("state", "尚未执行比对"));
        };

        let expanded_ids: HashSet<usize> = if expanded_elided_json.trim().is_empty() {
            HashSet::new()
        } else {
            serde_json::from_str::<Vec<usize>>(expanded_elided_json)
                .map(|v| v.into_iter().collect())
                .unwrap_or_default()
        };

        let (name, old_name, new_name, status_code, is_moved, report): (
            String,
            Option<String>,
            Option<String>,
            String,
            bool,
            &TableDiffReport,
        ) = match &state.report {
            AnyDiffReport::Table(tbl) => {
                let status = if tbl.has_changes() {
                    "modified"
                } else {
                    "unchanged"
                };
                (
                    state.table_sheet_name.clone(),
                    Some(state.table_sheet_name.clone()),
                    Some(state.table_sheet_name.clone()),
                    status.to_string(),
                    false,
                    tbl.as_ref(),
                )
            }
            AnyDiffReport::Workbook(wb) => {
                let sheet: &SheetDiffReport = wb.sheets().get(sheet_index).ok_or_else(|| {
                    format_err_json("state", format!("工作表索引越界: {sheet_index}"))
                })?;
                (
                    sheet.name().to_string(),
                    sheet.old_name().map(ToOwned::to_owned),
                    sheet.new_name().map(ToOwned::to_owned),
                    sheet.status().as_code().to_string(),
                    sheet.is_moved(),
                    sheet.report(),
                )
            }
        };

        let diff = report.structured_diff();
        let visible_cols = compute_visible_cols(diff, &state.compare_opts);
        let visible_rows = compute_visible_rows(diff, &state.compare_opts);

        let has_schema_changes = diff.columns.iter().any(ColumnDiff::has_schema_change);
        let mut columns = Vec::with_capacity(visible_cols.len());
        for vis_col in &visible_cols {
            match *vis_col {
                VisibleItem::Elided { skipped } => {
                    columns.push(ViewColItemDto::Elided { skipped });
                }
                VisibleItem::Index(c_idx) => {
                    if let Some(col) = diff.columns.get(c_idx) {
                        let (status_str, schema_marker) = col_status_and_marker(col);
                        columns.push(ViewColItemDto::Col {
                            index: c_idx,
                            left_col: col.unit.left,
                            right_col: col.unit.right,
                            left_letter: col.unit.left.map(excel_col_letter),
                            right_letter: col.unit.right.map(excel_col_letter),
                            status: status_str.to_string(),
                            schema_marker,
                            is_moved: col.is_moved,
                            is_ignored: col.is_ignored,
                            is_key: col.is_key,
                            old_name: col.old_name.clone(),
                            new_name: col.new_name.clone(),
                        });
                    }
                }
            }
        }

        let query_lower = search_query.trim().to_lowercase();
        let filtering_active = !query_lower.is_empty() || only_changed_rows;

        let mut header_rows = Vec::new();
        for (r_idx, row) in diff.rows.iter().enumerate() {
            if row.kind == RowKind::Header {
                header_rows.push(build_view_row(
                    diff,
                    row,
                    r_idx,
                    &visible_cols,
                    &state.html_opts,
                ));
            }
        }

        let mut all_body_items: Vec<ViewBodyItemDto> = Vec::new();
        let mut change_row_indices: Vec<usize> = Vec::new();

        if filtering_active {
            // When search or change-only filter is active, scan all non-header rows directly
            for (r_idx, row) in diff.rows.iter().enumerate() {
                if row.kind == RowKind::Header {
                    continue;
                }
                let has_added_col_val = row
                    .cells
                    .iter()
                    .any(|c| matches!(c, CellDiff::Inserted(s) if !s.is_empty()));
                let row_changed = row.has_changes() || has_added_col_val;
                if only_changed_rows && !row_changed {
                    continue;
                }
                if !row_matches_query(row, &query_lower) {
                    continue;
                }
                let dto = build_view_row(diff, row, r_idx, &visible_cols, &state.html_opts);
                if dto.has_changes {
                    change_row_indices.push(r_idx);
                }
                all_body_items.push(ViewBodyItemDto::Row(dto));
            }
        } else {
            let mut cursor = 0usize;
            for (vis_idx, vis_row) in visible_rows.iter().enumerate() {
                match *vis_row {
                    VisibleItem::Index(r_idx) => {
                        cursor = r_idx.saturating_add(1);
                        if let Some(row) = diff.rows.get(r_idx) {
                            if row.kind != RowKind::Header {
                                let dto = build_view_row(
                                    diff,
                                    row,
                                    r_idx,
                                    &visible_cols,
                                    &state.html_opts,
                                );
                                if dto.has_changes {
                                    change_row_indices.push(r_idx);
                                }
                                all_body_items.push(ViewBodyItemDto::Row(dto));
                            }
                        }
                    }
                    VisibleItem::Elided { skipped } => {
                        let start_idx = cursor;
                        let end_excl = start_idx.saturating_add(skipped).min(diff.rows.len());
                        cursor = end_excl;
                        if expanded_ids.contains(&vis_idx) {
                            for r_idx in start_idx..end_excl {
                                if let Some(row) = diff.rows.get(r_idx) {
                                    if row.kind != RowKind::Header {
                                        let dto = build_view_row(
                                            diff,
                                            row,
                                            r_idx,
                                            &visible_cols,
                                            &state.html_opts,
                                        );
                                        if dto.has_changes {
                                            change_row_indices.push(r_idx);
                                        }
                                        all_body_items.push(ViewBodyItemDto::Row(dto));
                                    }
                                }
                            }
                        } else {
                            all_body_items.push(ViewBodyItemDto::Elided {
                                elided_id: vis_idx,
                                skipped,
                            });
                        }
                    }
                }
            }
        }

        let total_body_items = all_body_items.len();
        let effective_limit = if row_limit == 0 {
            total_body_items
        } else {
            row_limit.min(total_body_items)
        };
        let truncated = effective_limit < total_body_items;
        all_body_items.truncate(effective_limit);

        // Keep change_row_indices aligned with currently mounted rows so stepper never scrolls to unmounted row
        if truncated {
            let max_mounted_unified = all_body_items
                .iter()
                .rev()
                .find_map(|item| match item {
                    ViewBodyItemDto::Row(r) => Some(r.unified_index),
                    ViewBodyItemDto::Elided { .. } => None,
                })
                .unwrap_or(0);
            change_row_indices.retain(|&idx| idx <= max_mounted_unified);
        }

        let rendered_body_items = all_body_items.len();

        let view_dto = SheetViewDto {
            sheet_index,
            name,
            old_name,
            new_name,
            status: status_code,
            is_moved,
            summary: DiffSummaryDto::from(report.summary()),
            has_schema_changes,
            columns,
            header_rows,
            body_items: all_body_items,
            total_body_items,
            rendered_body_items,
            truncated,
            change_row_indices,
        };

        serde_json::to_string(&view_dto).map_err(|e| format_err_json("render", e.to_string()))
    }

    /// Exports the diff report in one of `SheetSense`'s official output formats:
    /// `"html" | "markdown" | "csv" | "tsv" | "json"`.
    ///
    /// `scope`: `"workbook"` (entire workbook) or `"sheet"` (single worksheet at `sheet_index`).
    pub fn export_output(
        &self,
        format: &str,
        scope: &str,
        sheet_index: usize,
    ) -> Result<String, JsValue> {
        let Some(state) = &self.active else {
            return Err(format_err_json("state", "尚未执行比对"));
        };

        if scope == "sheet" {
            if let AnyDiffReport::Workbook(wb) = &state.report {
                let sheet = wb.sheets().get(sheet_index).ok_or_else(|| {
                    format_err_json("state", format!("工作表索引越界: {sheet_index}"))
                })?;
                let mut sheet_html_opts = state.html_opts.clone();
                sheet_html_opts.title = format!("{} — {}", state.html_opts.title, sheet.name());
                return export_table_report(sheet.report(), format, &sheet_html_opts);
            }
        }

        match &state.report {
            AnyDiffReport::Table(tbl) => export_table_report(tbl, format, &state.html_opts),
            AnyDiffReport::Workbook(wb) => match format {
                "html" => Ok(wb.render_html_page_with_options(&state.html_opts)),
                "markdown" | "md" => Ok(wb.render_markdown_with_options(&MarkdownOptions {
                    include_summary: true,
                })),
                "csv" => wb.render_highlighter_csv().map_err(map_sdk_error),
                "tsv" => wb.render_highlighter_tsv().map_err(map_sdk_error),
                "json" => wb.render_json_pretty().map_err(map_sdk_error),
                other => Err(format_err_json(
                    "config",
                    format!("不支持的导出格式: {other}"),
                )),
            },
        }
    }
}

fn export_table_report(
    report: &TableDiffReport,
    format: &str,
    html_opts: &HtmlOptions,
) -> Result<String, JsValue> {
    match format {
        "html" => Ok(report.render_html_page_with_options(html_opts)),
        "markdown" | "md" => Ok(report.render_markdown_with_options(&MarkdownOptions {
            include_summary: true,
        })),
        "csv" => report.render_highlighter_csv().map_err(map_sdk_error),
        "tsv" => report.render_highlighter_tsv().map_err(map_sdk_error),
        "json" => report.render_json_pretty().map_err(map_sdk_error),
        other => Err(format_err_json(
            "config",
            format!("不支持的导出格式: {other}"),
        )),
    }
}

fn build_workbook_overview(wb: &WorkbookDiffReport) -> DiffOverviewDto {
    let s = wb.summary();
    let mut sheets = Vec::with_capacity(wb.sheets().len());
    let mut first_changed: Option<usize> = None;
    let mut first_non_empty: Option<usize> = None;

    for (idx, sheet) in wb.sheets().iter().enumerate() {
        if first_changed.is_none() && sheet.has_changes() {
            first_changed = Some(idx);
        }
        if first_non_empty.is_none() && sheet.status() != SheetStatus::Empty {
            first_non_empty = Some(idx);
        }
        sheets.push(SheetOverviewDto {
            index: idx,
            name: sheet.name().to_string(),
            old_name: sheet.old_name().map(ToOwned::to_owned),
            new_name: sheet.new_name().map(ToOwned::to_owned),
            status: sheet.status().as_code().to_string(),
            status_label: sheet.status().label().to_string(),
            is_moved: sheet.is_moved(),
            has_changes: sheet.has_changes(),
            summary: DiffSummaryDto::from(sheet.summary()),
            detected_columns: extract_detected_columns(sheet.report()),
        });
    }

    let default_sheet_index = first_changed.or(first_non_empty).unwrap_or(0);

    DiffOverviewDto {
        empty_session: false,
        is_workbook: true,
        has_changes: wb.has_changes(),
        workbook_summary: WorkbookSummaryDto {
            total_sheets: s.total_sheets,
            unchanged_sheets: s.unchanged_sheets,
            modified_sheets: s.modified_sheets,
            renamed_sheets: s.renamed_sheets,
            moved_sheets: s.moved_sheets,
            added_sheets: s.added_sheets,
            deleted_sheets: s.deleted_sheets,
            empty_sheets: s.empty_sheets,
            has_changes: s.has_changes(),
        },
        sheets,
        default_sheet_index,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excel_col_letter_converts_boundaries() {
        assert_eq!(excel_col_letter(0), "A");
        assert_eq!(excel_col_letter(25), "Z");
        assert_eq!(excel_col_letter(26), "AA");
        assert_eq!(excel_col_letter(27), "AB");
        assert_eq!(excel_col_letter(701), "ZZ");
        assert_eq!(excel_col_letter(702), "AAA");
    }

    #[test]
    fn session_csv_diff_and_view_roundtrip() {
        let mut session = WasmDiffSession::new();
        let old_csv = b"##var,id,name,rarity,atk,desc\n##type,int,string,string,int,string\n,100,Rusty Dagger,N,15,Starter blade\n,101,Iron Sword,R,50,Standard sword\n,102,Wooden Shield,N,20,Oak shield\n,104,Leather Boots,N,10,Light boots\n";
        let new_csv = b"##var,id,name,rarity,attack_power,desc\n##type,int,string,string,int,string\n,100,Rusty Dagger,N,15,Starter blade\n,102,Wooden Shield,N,20,Oak shield\n,101,Iron Sword,R,65,Tempered sword\n,103,Longbow,SR,45,Hunter bow\n,104,Leather Boots,N,10,Light boots\n";

        session.set_left("items_old.csv", old_csv, "{}").unwrap();
        session.set_right("items_new.csv", new_csv, "{}").unwrap();

        let overview_json = session.compute_diff("{}", "{}").unwrap();
        let overview: serde_json::Value = serde_json::from_str(&overview_json).unwrap();
        assert_eq!(overview["hasChanges"], true);
        assert_eq!(overview["sheets"][0]["summary"]["renamedCols"], 1);
        assert_eq!(overview["sheets"][0]["summary"]["insertedRows"], 1);
        assert_eq!(overview["sheets"][0]["summary"]["modifiedRows"], 1);

        let view_json = session.get_sheet_view(0, 500, "[]", "", false).unwrap();
        let view: serde_json::Value = serde_json::from_str(&view_json).unwrap();
        assert_eq!(view["hasSchemaChanges"], true);
        assert_eq!(view["headerRows"].as_array().unwrap().len(), 2);

        let md = session.export_output("markdown", "workbook", 0).unwrap();
        assert!(md.contains("attack\\_power"));
    }

    #[test]
    fn generated_game_config_workbooks_showcase_all_features() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../public/samples");
        let old_bytes = std::fs::read(root.join("game_config_old.xlsx")).unwrap();
        let new_bytes = std::fs::read(root.join("game_config_new.xlsx")).unwrap();

        let mut session = WasmDiffSession::new();
        session
            .set_left("game_config_old.xlsx", &old_bytes, "{}")
            .unwrap();
        session
            .set_right("game_config_new.xlsx", &new_bytes, "{}")
            .unwrap();

        let overview_json = session.compute_diff("{}", "{}").unwrap();
        let overview: serde_json::Value = serde_json::from_str(&overview_json).unwrap();
        assert_eq!(overview["isWorkbook"], true);
        assert_eq!(overview["workbookSummary"]["modifiedSheets"], 1);
        assert_eq!(overview["workbookSummary"]["renamedSheets"], 1);
        assert_eq!(overview["workbookSummary"]["addedSheets"], 1);
        assert_eq!(overview["workbookSummary"]["deletedSheets"], 1);

        let equip_summary = &overview["sheets"][0]["summary"];
        assert_eq!(equip_summary["renamedCols"], 1);
        assert_eq!(equip_summary["insertedCols"], 1);
        assert_eq!(equip_summary["deletedCols"], 1);
        assert!(equip_summary["movedRows"].as_u64().unwrap() >= 1);
    }
}
