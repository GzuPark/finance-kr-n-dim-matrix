mod support;

use matrix_query::{CellQuery, Matrix, Scope};
use matrix_view::{Situation, cell_value};

#[test]
fn every_cell_of_the_data_shows_one_value_on_every_date_a_rule_starts_or_ends() {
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
                            if value.kind() != "blank" {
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
