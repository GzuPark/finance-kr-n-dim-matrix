use ts_rs::TS;

/// What `new Matrix` takes: each data file parsed, as the TypeScript
/// engine takes it. RUST_ENGINE.md "받는 데이터".
#[derive(TS)]
#[ts(rename = "Dataset")]
pub(crate) struct DatasetArgs {
    /// The parsed taxonomy file, as `JSON.parse` gives it.
    #[ts(type = "unknown")]
    pub(crate) taxonomy: String,
    /// The parsed sources file.
    #[ts(type = "unknown")]
    pub(crate) sources: String,
    /// Each parsed rule file, by a name the problems use, in the order of
    /// the object's keys.
    #[ts(type = "{ [key in string]: unknown }")]
    pub(crate) rules: Vec<(String, String)>,
}

/// What `cell` takes. QUERY.md "칸 조회".
#[derive(TS)]
#[ts(rename = "CellQuery")]
pub(crate) struct CellArgs {
    pub(crate) date: String,
    pub(crate) account: String,
    #[ts(optional)]
    pub(crate) product: Option<String>,
    pub(crate) metric: String,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
}

impl CellArgs {
    /// The query of the core, borrowing from these arguments.
    pub(crate) fn as_query(&self) -> matrix_query::CellQuery<'_> {
        matrix_query::CellQuery {
            date: &self.date,
            account: &self.account,
            product: self.product.as_deref(),
            metric: &self.metric,
            include_pending: self.include_pending.unwrap_or(false),
            include_unverified: self.include_unverified.unwrap_or(false),
        }
    }
}

/// What `display` takes: a cell query and the situation to read it in.
/// CELL_VALUE.md "입력".
#[derive(TS)]
#[ts(rename = "DisplayQuery")]
pub(crate) struct DisplayArgs {
    pub(crate) date: String,
    pub(crate) account: String,
    #[ts(optional)]
    pub(crate) product: Option<String>,
    pub(crate) metric: String,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
    #[ts(optional)]
    pub(crate) situation: Option<matrix_view::Situation>,
}

/// What `displayTable` takes: the cells of one table, read on one date in
/// one situation. CELL_VALUE.md "표의 각주 번호".
#[derive(TS)]
#[ts(rename = "TableQuery")]
pub(crate) struct TableArgs {
    pub(crate) date: String,
    pub(crate) cells: Vec<TableCellArgs>,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
    #[ts(optional)]
    pub(crate) situation: Option<matrix_view::Situation>,
}

/// One cell of a table, as a cell query names it.
#[derive(TS)]
#[ts(rename = "TableCell")]
pub(crate) struct TableCellArgs {
    pub(crate) account: String,
    #[ts(optional)]
    pub(crate) product: Option<String>,
    pub(crate) metric: String,
}

/// What `slice` takes: the grid of the cube, one slice of it, and the
/// situation to read it in.
#[derive(TS)]
#[ts(rename = "SliceQuery")]
pub(crate) struct SliceQueryArgs {
    pub(crate) date: String,
    #[ts(optional)]
    pub(crate) accounts: Option<Vec<String>>,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    pub(crate) axis: matrix_view::Axis,
    pub(crate) id: String,
    #[ts(optional)]
    pub(crate) situation: Option<matrix_view::Situation>,
}

/// What `grid` takes. QUERY.md "전체와 단면 조회".
#[derive(TS)]
#[ts(rename = "GridQuery")]
pub(crate) struct GridArgs {
    pub(crate) date: String,
    /// The accounts to put in. Absent selects the default accounts.
    #[ts(optional)]
    pub(crate) accounts: Option<Vec<String>>,
    #[ts(optional)]
    pub(crate) slice: Option<GridSliceArgs>,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
}

/// One axis fixed at one ID.
#[derive(TS)]
#[ts(rename = "GridSlice")]
pub(crate) struct GridSliceArgs {
    #[ts(inline)]
    pub(crate) axis: matrix_view::Axis,
    pub(crate) id: String,
}

impl GridSliceArgs {
    /// The slice of the core, borrowing the ID.
    pub(crate) fn as_slice(&self) -> matrix_query::GridSlice<'_> {
        match self.axis {
            matrix_view::Axis::Account => matrix_query::GridSlice::Account(&self.id),
            matrix_view::Axis::Product => matrix_query::GridSlice::Product(&self.id),
            matrix_view::Axis::Metric => matrix_query::GridSlice::Metric(&self.id),
        }
    }
}

/// What `diffGrid` takes: the keys of `GridQuery` with `from` and `to` for
/// its `date`. The TypeScript engine's `DiffGridQuery`.
#[derive(TS)]
#[ts(rename = "DiffGridQuery")]
pub(crate) struct DiffGridArgs {
    pub(crate) from: String,
    pub(crate) to: String,
    /// The accounts to put in. Absent selects the accounts with a rule in
    /// effect on either date.
    #[ts(optional)]
    pub(crate) accounts: Option<Vec<String>>,
    #[ts(optional)]
    pub(crate) slice: Option<GridSliceArgs>,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
}

/// What `diff` takes. QUERY.md "두 날짜 비교".
#[derive(TS)]
#[ts(rename = "DiffQuery")]
pub(crate) struct DiffArgs {
    pub(crate) from: String,
    pub(crate) to: String,
    pub(crate) account: String,
    #[ts(optional)]
    pub(crate) product: Option<String>,
    pub(crate) metric: String,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) include_unverified: Option<bool>,
}

/// What `new Engine` takes besides the `Matrix`.
#[cfg(feature = "cube")]
#[derive(TS)]
#[ts(rename = "EngineOptions")]
pub(crate) struct EngineArgs {
    pub(crate) date: String,
}

/// How `engine.attach` draws, every key optional.
#[cfg(feature = "cube")]
#[derive(TS)]
#[ts(rename = "Appearance")]
pub(crate) struct AppearanceArgs {
    #[ts(optional)]
    pub(crate) theme: Option<matrix_render::appearance::Theme>,
    #[ts(optional)]
    pub(crate) background: Option<matrix_render::appearance::Background>,
}

/// What `view.cube` takes: the grid of the cube, the part looked at, and
/// the cell to mark selected.
#[cfg(feature = "cube")]
#[derive(TS)]
#[ts(rename = "CubeQuery")]
pub(crate) struct CubeQueryArgs {
    pub(crate) date: String,
    #[ts(optional)]
    pub(crate) accounts: Option<Vec<String>>,
    #[ts(optional)]
    pub(crate) include_pending: Option<bool>,
    #[ts(optional)]
    pub(crate) view: Option<matrix_view::CubeView>,
    #[ts(optional)]
    pub(crate) selection: Option<matrix_view::CellRef>,
}

/// What `engine.slice` takes.
#[cfg(feature = "cube")]
#[derive(TS)]
#[ts(rename = "SliceOptions")]
pub(crate) struct SliceArgs {
    #[ts(optional)]
    pub(crate) situation: Option<matrix_view::Situation>,
}

#[cfg(test)]
mod tests {
    use matrix_query::{
        AccountCell, CellResult, Change, CombinationCell, DiffResult, DiffStatus, Entry,
        GridResult, Scope, Side, Taxonomy,
    };
    use ts_rs::{Config, TS};

    use super::{CellArgs, DatasetArgs, DiffArgs, GridArgs, GridSliceArgs};
    use crate::error::{DataProblemView, QueryProblemView};

    /// A rule or a source as its file records it. The schemas give their
    /// keys; the engine reads only some of them.
    const RECORDED: &str = "export type Recorded = { [key in string]?: JsonValue };\n\n";

    /// The value of one cell, CELL_VALUE.md "결과". A blank cell has no
    /// other key, which the Rust type, serialized by hand, cannot declare.
    const DISPLAY: &str = "\
export type DisplayKind = \"blank\" | \"ineligible\" | \"not_applicable\" | \"exempt\" | \"deferred\" | \"unlimited\" | \"no_enrollment_requirement\" | \"allowed\" | \"rate\" | \"amount\" | \"duration\" | \"requirement\";

export type CellDisplay = { kind: \"blank\", text: \"\" } | { kind: Exclude<DisplayKind, \"blank\">, text: string, footnotes?: Array<string>, pending?: true };

export type MarkedCell = { kind: \"blank\", text: \"\" } | { kind: Exclude<DisplayKind, \"blank\">, text: string, pending?: true, marks?: Array<number> };

";

    /// The members of the taxonomy, each as its file records it, as the
    /// TypeScript engine declares them. The Rust types serialize the record
    /// by hand, so they cannot declare it.
    const MEMBERS: &str = "\
export type Member = { id: string, name: string, note?: string };

export type Account = Member;

export type Product = Member & { kind: string, listing: string, exposure?: string };

export type Metric = Member & { scope: Scope };

";

    /// The two errors are classes the entry exports, real `Error`s a
    /// caller tests with `instanceof`.
    const ERRORS: &str = "\
export class DataError extends Error {
  constructor(problems: Array<DataProblem>);
  name: \"DataError\";
  problems: Array<DataProblem>;
}

export class QueryError extends Error {
  constructor(problems: Array<QueryProblem>);
  name: \"QueryError\";
  problems: Array<QueryProblem>;
}
";

    /// The declarations `src/types.d.ts` holds, made from the Rust types.
    fn declarations() -> String {
        let config = Config::default();
        let types = [
            DatasetArgs::decl(&config),
            CellArgs::decl(&config),
            CellResult::decl(&config),
            Entry::decl(&config),
            matrix_view::Situation::decl(&config),
            super::DisplayArgs::decl(&config),
            super::TableArgs::decl(&config),
            super::TableCellArgs::decl(&config),
            matrix_view::Table::decl(&config),
            super::SliceQueryArgs::decl(&config),
            matrix_view::Slice::decl(&config),
            matrix_view::SliceTable::decl(&config),
            matrix_view::SliceMember::decl(&config),
            matrix_view::Axis::decl(&config),
            Taxonomy::decl(&config),
            Scope::decl(&config),
            GridArgs::decl(&config),
            GridSliceArgs::decl(&config),
            GridResult::<CellResult>::decl(&config),
            CombinationCell::<CellResult>::decl(&config),
            AccountCell::<CellResult>::decl(&config),
            super::DiffGridArgs::decl(&config),
            DiffArgs::decl(&config),
            DiffResult::decl(&config),
            DiffStatus::decl(&config),
            Change::decl(&config),
            Side::decl(&config),
            <serde_json::Value as TS>::decl(&config),
            crate::error::OriginView::decl(&config),
            DataProblemView::decl(&config),
            QueryProblemView::decl(&config),
        ];
        let mut text: String = types
            .iter()
            .map(|decl| format!("export {decl}\n\n"))
            .collect();
        text.push_str(MEMBERS);
        text.push_str(RECORDED);
        text.push_str(DISPLAY);
        text.push_str(ERRORS);
        text
    }

    /// The declarations `src/cube.d.ts` holds, for the build with `cube`.
    #[cfg(feature = "cube")]
    fn cube_declarations() -> String {
        let config = Config::default();
        let types = [
            super::EngineArgs::decl(&config),
            super::SliceArgs::decl(&config),
            super::CubeQueryArgs::decl(&config),
            crate::engine::AttachReason::decl(&config),
            super::AppearanceArgs::decl(&config),
            matrix_render::appearance::Theme::decl(&config),
            matrix_render::appearance::Background::decl(&config),
            matrix_engine::EngineState::decl(&config),
            matrix_view::CubeView::decl(&config),
            matrix_view::SliceRef::decl(&config),
            matrix_view::CellRef::decl(&config),
            matrix_view::CubeModel::decl(&config),
            matrix_view::CubeCell::decl(&config),
            matrix_view::Look::decl(&config),
            matrix_view::Tone::decl(&config),
            matrix_view::Sliceable::decl(&config),
            matrix_view::Focus::decl(&config),
            matrix_view::Header::decl(&config),
            matrix_view::Frame::decl(&config),
            matrix_engine::CubeHover::decl(&config),
            matrix_engine::Named::decl(&config),
        ];
        let mut text: String = types
            .iter()
            .map(|decl| format!("export {decl}\n\n"))
            .collect();
        text.push_str(ATTACH);
        text.push_str(COLORS);
        text
    }

    /// What `attach` gives. `ok` is a boolean literal, which no Rust type
    /// with serde declares.
    #[cfg(feature = "cube")]
    const ATTACH: &str =
        "export type AttachResult = { ok: true } | { ok: false, reason: AttachReason };\n\n";

    /// What `colors` gives. Its tones are the fields of a Rust struct, which
    /// ts-rs cannot key by `Tone`.
    #[cfg(feature = "cube")]
    const COLORS: &str =
        "export type Colors = { tones: Record<Tone, string>, selected: string, };\n\n";

    /// Set `UPDATE_TYPES` to write the file from the Rust types.
    fn matches_the_committed(file: &str, made: &str) {
        let path = format!("{}/src/{file}", env!("CARGO_MANIFEST_DIR"));
        if std::env::var_os("UPDATE_TYPES").is_some() {
            std::fs::write(&path, made).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&path).unwrap(), made, "{file}");
    }

    #[test]
    fn the_committed_declarations_are_the_ones_the_rust_types_make() {
        matches_the_committed("types.d.ts", &declarations());
    }

    #[cfg(feature = "cube")]
    #[test]
    fn the_declared_situations_are_the_ones_slice_reads() {
        let ids: Vec<String> = matrix_view::Situation::selectable()
            .iter()
            .map(|situation| format!("\"{}\"", situation.id()))
            .collect();

        assert_eq!(
            matrix_view::Situation::inline(&Config::default()),
            ids.join(" | ")
        );
    }

    #[cfg(feature = "cube")]
    #[test]
    fn the_committed_cube_declarations_are_the_ones_the_rust_types_make() {
        matches_the_committed("cube.d.ts", &cube_declarations());
    }
}
