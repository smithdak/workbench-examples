import ts from 'typescript'

export interface Mutant {
  id: string
  filePath: string
  line: number
  column: number
  start: number
  end: number
  original: string
  replacement: string
  kind: string
}

const BINARY_OPERATOR_MUTATIONS = new Map<ts.SyntaxKind, { from: string; to: string }>([
  [ts.SyntaxKind.EqualsEqualsEqualsToken, { from: '===', to: '!==' }],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, { from: '!==', to: '===' }],
  [ts.SyntaxKind.LessThanToken, { from: '<', to: '<=' }],
  [ts.SyntaxKind.LessThanEqualsToken, { from: '<=', to: '<' }],
  [ts.SyntaxKind.GreaterThanToken, { from: '>', to: '>=' }],
  [ts.SyntaxKind.GreaterThanEqualsToken, { from: '>=', to: '>' }],
  [ts.SyntaxKind.AmpersandAmpersandToken, { from: '&&', to: '||' }],
  [ts.SyntaxKind.BarBarToken, { from: '||', to: '&&' }],
])

function isSkippedDeclaration(node: ts.Node): boolean {
  return (
    ts.isTypeNode(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isImportDeclaration(node) ||
    ts.isExportDeclaration(node)
  )
}

export function generateMutants(filePath: string, source: string): Mutant[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.ES2023,
    true,
    ts.ScriptKind.TS,
  )
  const mutants: Mutant[] = []
  let counter = 0

  function addMutant(
    node: ts.Node,
    start: number,
    end: number,
    replacement: string,
    kind: string,
  ): void {
    const original = source.slice(start, end)
    if (original === replacement) {
      return
    }
    const pos = sourceFile.getLineAndCharacterOfPosition(start)
    counter += 1
    mutants.push({
      id: `m-${String(counter).padStart(4, '0')}`,
      filePath,
      line: pos.line + 1,
      column: pos.character + 1,
      start,
      end,
      original,
      replacement,
      kind,
    })
  }

  function visit(node: ts.Node): void {
    if (isSkippedDeclaration(node)) {
      return
    }

    if (ts.isBinaryExpression(node)) {
      const opMutation = BINARY_OPERATOR_MUTATIONS.get(node.operatorToken.kind)
      if (opMutation) {
        addMutant(
          node.operatorToken,
          node.operatorToken.getStart(sourceFile),
          node.operatorToken.getEnd(),
          opMutation.to,
          `binary:${opMutation.from}->${opMutation.to}`,
        )
      }
    } else if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.ExclamationToken
    ) {
      const innerStart = node.operand.getStart(sourceFile)
      const innerEnd = node.operand.getEnd()
      addMutant(
        node,
        node.getStart(sourceFile),
        node.getEnd(),
        `(${source.slice(innerStart, innerEnd)})`,
        'unary:drop-not',
      )
    } else if (node.kind === ts.SyntaxKind.TrueKeyword) {
      addMutant(
        node,
        node.getStart(sourceFile),
        node.getEnd(),
        'false',
        'boolean:true->false',
      )
    } else if (node.kind === ts.SyntaxKind.FalseKeyword) {
      addMutant(
        node,
        node.getStart(sourceFile),
        node.getEnd(),
        'true',
        'boolean:false->true',
      )
    } else if (
      ts.isNumericLiteral(node) &&
      (node.text === '0' || node.text === '1')
    ) {
      const replacement = node.text === '0' ? '1' : '0'
      addMutant(
        node,
        node.getStart(sourceFile),
        node.getEnd(),
        replacement,
        `numeric:${node.text}->${replacement}`,
      )
    } else if (
      ts.isIfStatement(node) &&
      node.expression.kind !== ts.SyntaxKind.TrueKeyword &&
      node.expression.kind !== ts.SyntaxKind.FalseKeyword
    ) {
      const start = node.expression.getStart(sourceFile)
      const end = node.expression.getEnd()
      addMutant(node.expression, start, end, 'true', 'if-condition:force-true')
      addMutant(node.expression, start, end, 'false', 'if-condition:force-false')
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return mutants
}

export function applyMutant(source: string, mutant: Mutant): string {
  return (
    source.slice(0, mutant.start) +
    mutant.replacement +
    source.slice(mutant.end)
  )
}
