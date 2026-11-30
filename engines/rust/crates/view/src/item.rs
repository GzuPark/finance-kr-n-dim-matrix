use matrix_query::{Decimal, Entry, Matrix, Member};
use serde_json::Value;

/// One entry of a cell with what CELL_VALUE.md reads from it and its rule.
pub(crate) struct Item<'m> {
    pub(crate) component: Option<&'m Member>,
    pub(crate) conditions: Option<&'m [String]>,
    pub(crate) situation: Option<&'m str>,
    /// CELL_VALUE.md "정부안".
    pub(crate) pending: bool,
    pub(crate) value: ItemValue<'m>,
}

pub(crate) enum ItemValue<'m> {
    Unknown,
    NotApplicable,
    Live(Live<'m>),
}

/// A value that can still change what a cell shows.
pub(crate) enum Live<'m> {
    State(ShownState),
    Rate { rate: Decimal, base: Base },
    Amount(u64),
    Duration(u64),
    Text(&'m str),
}

/// A state a cell can show for an entry without a value.
#[derive(Clone, Copy)]
pub(crate) enum ShownState {
    Exempt,
    Deferred,
    Unlimited,
    NoEnrollmentRequirement,
    Allowed,
    Ineligible,
}

/// A rate base of `schemas/rules.schema.json`.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Base {
    SaleProceeds,
    TradeAmount,
    CapitalGain,
    FundSaleGain,
    Dividend,
    IncomeOverAllowance,
    Contribution,
    TaxableWithdrawal,
    AccountBalance,
    WithheldIncomeTax,
    IncomeTaxCredit,
    RetirementIncomeTax,
    ForeignTaxPaid,
}

/// Components of foreign taxes, CELL_VALUE.md 계산 순서 6. Their entries
/// never take part in a cell's value.
const FOREIGN_COMPONENTS: [&str; 2] = ["foreign_withholding_tax", "foreign_tax_credit"];

impl<'m> Item<'m> {
    /// Reads the entry, and its rule through `Matrix::rule`. A state or a
    /// value the schema does not allow reads as unknown.
    pub(crate) fn read(matrix: &'m Matrix, entry: &'m Entry) -> Item<'m> {
        let rule = matrix.rule(entry.rule_id());
        Item {
            component: entry.component().and_then(|id| {
                matrix
                    .taxonomy()
                    .components()
                    .iter()
                    .find(|component| component.id() == id)
            }),
            conditions: entry.conditions(),
            situation: rule
                .and_then(|rule| rule.get("situation"))
                .and_then(Value::as_str),
            pending: rule.is_some_and(is_pending),
            value: read_value(entry),
        }
    }

    pub(crate) fn component_id(&self) -> Option<&'m str> {
        self.component.map(Member::id)
    }

    pub(crate) fn rate_base(&self) -> Option<Base> {
        match self.value {
            ItemValue::Live(Live::Rate { base, .. }) => Some(base),
            _ => None,
        }
    }

    pub(crate) fn is_foreign(&self) -> bool {
        self.component
            .is_some_and(|component| FOREIGN_COMPONENTS.contains(&component.id()))
    }
}

/// Whether a recorded rule is a proposal or a passed bill, CELL_VALUE.md
/// "정부안".
pub(crate) fn is_pending(rule: &Value) -> bool {
    rule.get("legal_status")
        .and_then(Value::as_str)
        .is_some_and(|status| matches!(status, "proposed" | "passed"))
}

fn read_value(entry: &Entry) -> ItemValue<'_> {
    let live = match entry.state() {
        "unknown" => return ItemValue::Unknown,
        "not_applicable" => return ItemValue::NotApplicable,
        "value" => entry.value().and_then(read_live),
        state => ShownState::parse(state).map(Live::State),
    };
    live.map_or(ItemValue::Unknown, ItemValue::Live)
}

fn read_live(value: &Value) -> Option<Live<'_>> {
    let field = |key| value.get(key);
    Some(match field("type")?.as_str()? {
        "rate" => Live::Rate {
            rate: Decimal::parse(field("rate")?.as_str()?)?,
            base: Base::parse(field("base")?.as_str()?)?,
        },
        "amount" => Live::Amount(field("amount")?.as_u64()?),
        "duration" => Live::Duration(field("years")?.as_u64()?),
        "text" => Live::Text(field("text")?.as_str()?),
        _ => return None,
    })
}

impl ShownState {
    fn parse(state: &str) -> Option<ShownState> {
        Some(match state {
            "exempt" => ShownState::Exempt,
            "deferred" => ShownState::Deferred,
            "unlimited" => ShownState::Unlimited,
            "no_enrollment_requirement" => ShownState::NoEnrollmentRequirement,
            "allowed" => ShownState::Allowed,
            "ineligible" => ShownState::Ineligible,
            _ => return None,
        })
    }

    /// CELL_VALUE.md "상태의 한 마디".
    pub(crate) fn word(self) -> &'static str {
        match self {
            ShownState::Exempt => "비과세",
            ShownState::Deferred => "과세이연",
            ShownState::Unlimited => "한도 없음",
            ShownState::NoEnrollmentRequirement => "가입 제한 없음",
            ShownState::Allowed => "가능",
            ShownState::Ineligible => "불가",
        }
    }
}

impl Base {
    fn parse(base: &str) -> Option<Base> {
        Some(match base {
            "sale_proceeds" => Base::SaleProceeds,
            "trade_amount" => Base::TradeAmount,
            "capital_gain" => Base::CapitalGain,
            "fund_sale_gain" => Base::FundSaleGain,
            "dividend" => Base::Dividend,
            "income_over_allowance" => Base::IncomeOverAllowance,
            "contribution" => Base::Contribution,
            "taxable_withdrawal" => Base::TaxableWithdrawal,
            "account_balance" => Base::AccountBalance,
            "withheld_income_tax" => Base::WithheldIncomeTax,
            "income_tax_credit" => Base::IncomeTaxCredit,
            "retirement_income_tax" => Base::RetirementIncomeTax,
            "foreign_tax_paid" => Base::ForeignTaxPaid,
            _ => return None,
        })
    }

    /// CELL_VALUE.md "기준의 말".
    pub(crate) fn word(self) -> &'static str {
        match self {
            Base::SaleProceeds => "매도 거래대금의",
            Base::TradeAmount => "거래대금의",
            Base::CapitalGain => "양도소득과세표준의",
            Base::FundSaleGain => "집합투자증권 매도 배당소득금액의",
            Base::Dividend => "배당금의",
            Base::IncomeOverAllowance => "비과세 한도를 넘는 소득의",
            Base::Contribution => "납입액의",
            Base::TaxableWithdrawal => "과세 대상 인출액의",
            Base::AccountBalance => "적립금의",
            Base::WithheldIncomeTax => "원천징수하는 소득세의",
            Base::IncomeTaxCredit => "공제되는 소득세액의",
            Base::RetirementIncomeTax => "이연된 퇴직소득세의",
            Base::ForeignTaxPaid => "외국에 낸 세액의",
        }
    }
}
