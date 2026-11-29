import { readdirSync, readFileSync } from 'node:fs';

const OPEN_END = '9999-12-31';
const SOURCE_CHECKED = new Set(['source_checked', 'verified']);
const PENDING_LEGISLATION = new Set(['proposed', 'passed']);

const readJson = (url) => JSON.parse(readFileSync(url, 'utf8'));

export function loadDataset(root) {
  const rulesDirectory = new URL('data/rules/', root);
  return {
    taxonomy: readJson(new URL('data/taxonomy.json', root)),
    sources: readJson(new URL('data/sources.json', root)),
    ruleFiles: readdirSync(rulesDirectory)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => ({
        file: `data/rules/${name}`,
        rules: readJson(new URL(name, rulesDirectory)).rules,
      })),
  };
}

export const formatProblem = ({ file, id, message }) => `${file}: ${id}: ${message}`;

const isCalendarDate = (text) => {
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const periodsOverlap = (a, b) =>
  a.effective_from < (b.effective_to ?? OPEN_END) && b.effective_from < (a.effective_to ?? OPEN_END);

const shareAny = (a, b) => a.some((item) => b.includes(item));

const productsOf = (rule) => rule.products ?? [null];

const sameCell = (a, b) =>
  a.metric === b.metric &&
  a.component === b.component &&
  shareAny(a.accounts, b.accounts) &&
  shareAny(productsOf(a), productsOf(b));

const sameApplicability = (a, b) =>
  PENDING_LEGISLATION.has(a.legal_status) === PENDING_LEGISLATION.has(b.legal_status) &&
  JSON.stringify(a.conditions ?? []) === JSON.stringify(b.conditions ?? []);

function duplicateIds(file, entries) {
  const seen = new Map();
  const problems = [];
  for (const entry of entries) {
    const firstFile = seen.get(entry.id);
    if (firstFile === undefined) {
      seen.set(entry.id, entry.file ?? file);
      continue;
    }
    problems.push({
      check: 'duplicate_id',
      file: entry.file ?? file,
      id: entry.id,
      message: `id "${entry.id}" is already used in ${firstFile}`,
    });
  }
  return problems;
}

function spellingProblem(text) {
  if (text !== text.normalize('NFC')) return 'is not in NFC';
  if (text !== text.trim()) return 'has whitespace at the start or the end';
  if (/\s/.test(text.replaceAll(/(?<! ) (?! )/g, ''))) return 'has whitespace other than single spaces';
  const invisible = text.match(/[\p{Cc}\p{Cf}ᅟᅠ⠀ㅤ]/u);
  if (invisible) return `has an invisible character U+${invisible[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
  return null;
}

export function checkDataset({ taxonomy, sources, ruleFiles }) {
  const problems = [];
  const accounts = new Set(taxonomy.accounts.map((member) => member.id));
  const products = new Set(taxonomy.products.map((member) => member.id));
  const components = new Set(taxonomy.components.map((member) => member.id));
  const metricScope = new Map(taxonomy.metrics.map((metric) => [metric.id, metric.scope]));
  const sourceKind = new Map(sources.sources.map((source) => [source.id, source.kind]));
  const rules = ruleFiles.flatMap(({ file, rules: list }) => list.map((rule) => ({ file, rule })));

  for (const list of ['accounts', 'products', 'metrics', 'components']) {
    problems.push(...duplicateIds('data/taxonomy.json', taxonomy[list]));
  }
  problems.push(...duplicateIds('data/sources.json', sources.sources));
  problems.push(...duplicateIds(null, rules.map(({ file, rule }) => ({ id: rule.id, file }))));

  for (const source of sources.sources) {
    for (const key of ['published_at', 'checked_at']) {
      if (source[key] !== undefined && !isCalendarDate(source[key])) {
        problems.push({
          check: 'invalid_date',
          file: 'data/sources.json',
          id: source.id,
          message: `${key} "${source[key]}" is not a calendar date`,
        });
      }
    }
  }

  for (const { file, rule } of rules) {
    const report = (check, message) => problems.push({ check, file, id: rule.id, message });

    for (const account of rule.accounts) {
      if (!accounts.has(account)) report('unknown_account', `account "${account}" is not in the taxonomy`);
    }
    for (const product of rule.products ?? []) {
      if (!products.has(product)) report('unknown_product', `product "${product}" is not in the taxonomy`);
    }
    if (!metricScope.has(rule.metric)) {
      report('unknown_metric', `metric "${rule.metric}" is not in the taxonomy`);
    }
    if (rule.component !== undefined && !components.has(rule.component)) {
      report('unknown_component', `component "${rule.component}" is not in the taxonomy`);
    }
    for (const reference of rule.sources ?? []) {
      if (!sourceKind.has(reference.id)) {
        report('unknown_source', `source "${reference.id}" is not in data/sources.json`);
      }
    }

    const dates = ['effective_from', 'effective_to', 'promulgated_at', 'checked_at'].filter(
      (key) => rule[key] !== undefined && rule[key] !== null,
    );
    const invalidDates = dates.filter((key) => !isCalendarDate(rule[key]));
    for (const key of invalidDates) {
      report('invalid_date', `${key} "${rule[key]}" is not a calendar date`);
    }
    if (invalidDates.length === 0 && rule.effective_to !== null && rule.effective_to <= rule.effective_from) {
      report(
        'period_order',
        `effective_to "${rule.effective_to}" must be after effective_from "${rule.effective_from}"`,
      );
    }

    const scope = metricScope.get(rule.metric);
    if (scope === 'account' && rule.products !== undefined) {
      report('products_on_account_metric', `metric "${rule.metric}" is account-level and takes no products`);
    }
    if (scope === 'combination' && rule.products === undefined) {
      report('missing_products', `metric "${rule.metric}" needs products`);
    }
    if (scope === 'combination' && rule.event === undefined) {
      report('missing_event', `metric "${rule.metric}" needs an event`);
    }

    const texts = (rule.conditions ?? []).map((text, index) => [`conditions[${index}]`, text]);
    if (rule.value?.type === 'text') texts.push(['value.text', rule.value.text]);
    for (const [field, text] of texts) {
      const problem = spellingProblem(text);
      if (problem) report('unnormalized_text', `${field} "${text}" ${problem}`);
    }

    if (rule.value?.type === 'rate' && Number(rule.value.rate) > 1) {
      report('rate_out_of_range', `rate "${rule.value.rate}" is above 1, write a fraction and not a percentage`);
    }

    const checkedAgainstLaw = (rule.sources ?? []).some((reference) => sourceKind.get(reference.id) === 'law');
    if (rule.legal_status === 'enacted' && SOURCE_CHECKED.has(rule.review_status) && !checkedAgainstLaw) {
      report('law_source_required', `an enacted rule marked "${rule.review_status}" needs a law source`);
    }
  }

  for (const [index, { file, rule }] of rules.entries()) {
    for (const { file: earlierFile, rule: earlier } of rules.slice(0, index)) {
      if (rule.id === earlier.id || !periodsOverlap(rule, earlier)) continue;

      if (sameCell(rule, earlier) && sameApplicability(rule, earlier)) {
        problems.push({
          check: 'overlapping_rules',
          file,
          id: rule.id,
          message: `applies to the same cell and period as "${earlier.id}" in ${earlierFile}`,
        });
      }

      const [eligibility, other] = rule.metric === 'eligibility' ? [rule, earlier] : [earlier, rule];
      const blocksTrading = eligibility.metric === 'eligibility' && eligibility.state === 'ineligible';
      if (
        blocksTrading &&
        other.metric !== 'eligibility' &&
        other.products !== undefined &&
        shareAny(eligibility.accounts, other.accounts) &&
        shareAny(productsOf(eligibility), other.products)
      ) {
        const otherFile = other === rule ? file : earlierFile;
        problems.push({
          check: 'rule_on_ineligible',
          file: otherFile,
          id: other.id,
          message: `applies to a combination that "${eligibility.id}" marks ineligible`,
        });
      }
    }
  }

  return problems;
}
