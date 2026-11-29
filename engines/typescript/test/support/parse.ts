import { parseSync, Visitor } from 'oxc-parser';

import type { SourceFile } from './sources.ts';

export type ParsedSource = { specifiers: string[]; opaqueDynamicImports: number; strings: string[] };

export function parseSource(file: SourceFile): ParsedSource {
  const { program, errors } = parseSync(file.path, file.text);
  if (errors.length > 0) throw new Error(`${file.path}: ${errors[0]?.message}`);

  const parsed: ParsedSource = { specifiers: [], opaqueDynamicImports: 0, strings: [] };
  const take = (source: { value: string } | null) => {
    if (source !== null) parsed.specifiers.push(source.value);
  };

  new Visitor({
    ImportDeclaration: (node) => take(node.source),
    ExportAllDeclaration: (node) => take(node.source),
    ExportNamedDeclaration: (node) => take(node.source),
    TSImportType: (node) => take(node.source),
    ImportExpression(node) {
      const { source } = node;
      if (source.type === 'Literal' && typeof source.value === 'string') parsed.specifiers.push(source.value);
      else if (source.type === 'TemplateLiteral' && source.expressions.length === 0) {
        parsed.specifiers.push(source.quasis[0]?.value.cooked ?? '');
      } else parsed.opaqueDynamicImports += 1;
    },
    Literal(node) {
      if (typeof node.value === 'string') parsed.strings.push(node.value);
    },
    TemplateElement(node) {
      parsed.strings.push(node.value.cooked ?? node.value.raw);
    },
  }).visit(program);

  return parsed;
}
