import type { RateBase } from '../../src/query/index.ts';
import { parseDecimal } from '../../src/view/decimal.ts';
import type { CellInput, Item, ItemValue, LiveValue } from '../../src/view/model.ts';
import type { ShownState } from '../../src/view/vocabulary.ts';

type Extra = Partial<Omit<Item, 'value'>>;

export const NAMES = { income_tax: '소득세', local_income_tax: '지방소득세', foreign_withholding_tax: '외국 원천징수세' } as const;

export const named = (id: keyof typeof NAMES) => ({ id, name: NAMES[id] });

const item = (value: ItemValue, extra: Extra): Item => ({ pending: false, ...extra, value });

export const rate = (text: string, base: RateBase, extra: Extra = {}): Item =>
  item({ type: 'rate', rate: parseDecimal(text), base } satisfies LiveValue, extra);
export const state = (value: ShownState, extra: Extra = {}): Item => item({ type: 'state', state: value }, extra);
export const amount = (won: number, extra: Extra = {}): Item => item({ type: 'amount', amount: won }, extra);
export const duration = (years: number, extra: Extra = {}): Item => item({ type: 'duration', years }, extra);
export const text = (sentence: string, extra: Extra = {}): Item => item({ type: 'text', text: sentence }, extra);
export const unknown = (extra: Extra = {}): Item => item({ type: 'unknown' }, extra);
export const notApplicable = (extra: Extra = {}): Item => item({ type: 'not_applicable' }, extra);

export const resolved = (first: Item, ...rest: Item[]): CellInput => ({ status: 'resolved', items: [first, ...rest] });
