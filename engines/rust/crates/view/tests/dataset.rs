mod support;

use matrix_query::{CellQuery, CellResult, Matrix, Scope};
use matrix_view::{Situation, cell_value};
use serde_json::Value;

/// Whether CELL_VALUE.md 계산 순서 1 to 5 leave the cell no known entry, read
/// only from the cell query: a blank cell must be one of these.
fn has_no_known_entry(
    matrix: &Matrix,
    query: &CellQuery<'_>,
    situation: Option<Situation>,
) -> Result<bool, String> {
    let entries = match matrix.cell(query).map_err(|error| error.to_string())? {
        CellResult::Unknown { .. } => return Ok(true),
        CellResult::Ineligible { .. } => return Ok(false),
        CellResult::Resolved { entries } => entries,
    };
    let chosen = |entry: &&matrix_query::Entry| {
        let own = matrix
            .rule(entry.rule_id())
            .ok()
            .and_then(|rule| rule.get("situation"))
            .and_then(Value::as_str);
        own.is_none_or(|own| situation.is_some_and(|chosen| chosen.id() == own))
    };
    let pending = |entry: &&matrix_query::Entry| matrix.pending(entry.rule_id()).ok() == Some(true);
    let kept: Vec<_> = entries.iter().filter(chosen).collect();
    let current: Vec<_> = kept
        .iter()
        .copied()
        .filter(|entry| !pending(entry))
        .collect();
    let considered = if current.is_empty() { kept } else { current };
    Ok(considered.iter().all(|entry| entry.state() == "unknown"))
}

#[test]
fn every_cell_of_the_data_is_blank_only_without_a_known_entry() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let taxonomy = matrix.taxonomy();
    let situations = std::iter::once(None).chain(Situation::selectable().iter().copied().map(Some));

    let mut shown = 0;
    for date in files.rule_dates().unwrap() {
        for situation in situations.clone() {
            for include_pending in [false, true] {
                for account in taxonomy.accounts() {
                    for metric in taxonomy.metrics() {
                        let products: Vec<Option<&str>> = match metric.scope() {
                            Scope::Account => vec![None],
                            Scope::Combination => taxonomy
                                .products()
                                .iter()
                                .map(|product| Some(product.id()))
                                .collect(),
                        };
                        for product in products {
                            let query = CellQuery {
                                date: &date,
                                account: account.id(),
                                product,
                                metric: metric.id(),
                                include_pending,
                                include_unverified: false,
                            };
                            let value = cell_value(&matrix, &query, situation).unwrap();
                            let place = format!(
                                "{date} {} {product:?} {} {situation:?} {include_pending}",
                                account.id(),
                                metric.id()
                            );
                            if value.kind() == "blank" {
                                assert!(
                                    has_no_known_entry(&matrix, &query, situation).unwrap(),
                                    "{place}"
                                );
                            } else {
                                assert!(
                                    !value.text().is_empty(),
                                    "{date} {} {product:?} {}",
                                    account.id(),
                                    metric.id()
                                );
                                shown += 1;
                            }
                        }
                    }
                }
            }
        }
    }

    assert!(shown > 0);
}
