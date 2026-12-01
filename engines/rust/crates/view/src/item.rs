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
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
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

/// CELL_VALUE.md 계산 순서 7, the three kinds of base.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum BaseRole {
    /// Multiplies an amount. Rates on it are added.
    Amount,
    /// Multiplies the income tax. Rates on it multiply the added rates.
    Stacked,
    /// Multiplies another tax. Never in the value, always footnoted.
    OtherTax,
}

/// Components of foreign taxes, CELL_VALUE.md 계산 순서 6. Their entries
/// never take part in a cell's value.
const FOREIGN_COMPONENTS: [&str; 2] = ["foreign_withholding_tax", "foreign_tax_credit"];

impl<'m> Item<'m> {
    /// Reads the entry, and its rule through `Matrix::rule`. A state or a
    /// value the schema does not allow reads as unknown.
    pub(crate) fn read(matrix: &'m Matrix, entry: &'m Entry) -> Item<'m> {
        let rule = matrix.rule(entry.rule_id()).ok();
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
            pending: matrix.pending(entry.rule_id()).unwrap_or(false),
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
        "amount" => Live::Amount(whole(field("amount")?)?),
        "duration" => Live::Duration(whole(field("years")?)?),
        "text" => Live::Text(field("text")?.as_str()?),
        _ => return None,
    })
}

/// A non-negative JSON integer. The schema's `integer` also takes a number
/// written with a point or an exponent, such as `1e8` or `3.0`, when it has no
/// fraction, so those are read too.
fn whole(value: &Value) -> Option<u64> {
    /// 2 to the 64th, the first float past `u64`.
    const PAST_U64: f64 = 18_446_744_073_709_551_616.0;
    value.as_u64().or_else(|| {
        value
            .as_f64()
            .filter(|number| number.fract() == 0.0 && (0.0..PAST_U64).contains(number))
            .map(|number| number as u64)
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

    /// The `kind` a cell showing this state has, CELL_VALUE.md "결과".
    pub(crate) fn id(self) -> &'static str {
        match self {
            ShownState::Exempt => "exempt",
            ShownState::Deferred => "deferred",
            ShownState::Unlimited => "unlimited",
            ShownState::NoEnrollmentRequirement => "no_enrollment_requirement",
            ShownState::Allowed => "allowed",
            ShownState::Ineligible => "ineligible",
        }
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

    /// How a rate on this base takes part in a cell's value, CELL_VALUE.md
    /// 계산 순서 7.
    pub(crate) fn role(self) -> BaseRole {
        match self {
            Base::SaleProceeds
            | Base::TradeAmount
            | Base::CapitalGain
            | Base::FundSaleGain
            | Base::Dividend
            | Base::IncomeOverAllowance
            | Base::Contribution
            | Base::TaxableWithdrawal
            | Base::AccountBalance => BaseRole::Amount,
            Base::WithheldIncomeTax | Base::IncomeTaxCredit => BaseRole::Stacked,
            Base::RetirementIncomeTax | Base::ForeignTaxPaid => BaseRole::OtherTax,
        }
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
