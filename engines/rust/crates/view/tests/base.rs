mod support;

use serde_json::{Value, json};
use support::{rule, shown};

/// CELL_VALUE.md 계산 순서 7, "금액에 곱하는 기준".
const AMOUNT_BASES: [&str; 9] = [
    "sale_proceeds",
    "trade_amount",
    "capital_gain",
    "fund_sale_gain",
    "dividend",
    "income_over_allowance",
    "contribution",
    "taxable_withdrawal",
    "account_balance",
];

/// CELL_VALUE.md 계산 순서 7, "얹히는 기준".
const STACKED_BASES: [&str; 2] = ["withheld_income_tax", "income_tax_credit"];

/// CELL_VALUE.md 계산 순서 7, "다른 세액에 곱하는 기준".
const OTHER_TAX_BASES: [&str; 2] = ["retirement_income_tax", "foreign_tax_paid"];

fn rate(rate: &str, base: &str, component: &str) -> Value {
    json!({
        "component": component,
        "state": "value",
        "value": { "type": "rate", "rate": rate, "base": base }
    })
}

/// The `tax` cell with one rule per entry, IDs in the order given.
fn cell(entries: Vec<Value>) -> Result<Value, String> {
    let rules: Vec<Value> = entries
        .into_iter()
        .enumerate()
        .map(|(index, fields)| rule(&format!("tax_a{index:03}"), fields))
        .collect();
    shown(&rules, None)
}

#[test]
fn the_three_kinds_of_base_together_are_the_bases_of_the_schema() {
    let mut listed: Vec<String> = AMOUNT_BASES
        .iter()
        .chain(&STACKED_BASES)
        .chain(&OTHER_TAX_BASES)
        .map(|base| (*base).to_owned())
        .collect();
    let mut schema = support::schema_bases().unwrap();
    listed.sort();
    schema.sort();

    assert_eq!(listed, schema);
}

#[test]
fn rates_on_any_amount_base_are_added() {
    for base in AMOUNT_BASES {
        let entries = vec![
            rate("0.1", base, "income_tax"),
            rate("0.01", base, "local_income_tax"),
        ];

        assert_eq!(
            cell(entries).unwrap(),
            json!({ "kind": "rate", "text": "11%" }),
            "{base}"
        );
    }
}

#[test]
fn a_rate_on_any_stacked_base_multiplies_the_added_rates() {
    for base in STACKED_BASES {
        let entries = vec![
            rate("0.1", "dividend", "income_tax"),
            rate("0.1", base, "local_income_tax"),
        ];

        assert_eq!(
            cell(entries).unwrap(),
            json!({ "kind": "rate", "text": "11%" }),
            "{base}"
        );
    }
}

#[test]
fn a_rate_on_any_other_tax_base_is_footnoted_beside_the_added_rates() {
    for base in OTHER_TAX_BASES {
        let entries = vec![
            rate("0.1", "dividend", "income_tax"),
            rate("0.2", base, "local_income_tax"),
        ];
        let shown = cell(entries).unwrap();

        assert_eq!(shown["text"], json!("10%"), "{base}");
        assert_eq!(
            shown["footnotes"].as_array().map(Vec::len),
            Some(1),
            "{base}"
        );
    }
}

#[test]
fn a_state_is_shown_before_a_rate_on_any_stacked_or_other_tax_base() {
    for base in STACKED_BASES.iter().chain(&OTHER_TAX_BASES) {
        let entries = vec![
            json!({ "component": "income_tax", "state": "exempt" }),
            rate("0.2", base, "local_income_tax"),
        ];
        let shown = cell(entries).unwrap();

        assert_eq!(shown["kind"], json!("exempt"), "{base}");
        assert_eq!(
            shown["footnotes"].as_array().map(Vec::len),
            Some(1),
            "{base}"
        );
    }
}
