// What the comparison check needs to know about a file's lines, read from TypeScript's own parse:
// which lines carry text (a string, template, regular expression or comment), which lie wholly at
// a module boundary or in a type-only declaration, and how the top-level statements span lines.

import ts from "typescript";

export type StatementSpan = {
  /** First line holding the statement or its leading comments, 1-based. */
  readonly start: number;
  readonly end: number;
  /** An import or export-from declaration, whose member lines a cut may take one by one. */
  readonly moduleBoundary: boolean;
};

export type FileSyntax = {
  /** Lines touching a string, template or regular expression literal, or a comment. */
  readonly textLines: ReadonlySet<number>;
  /** Lines whose whole content lies in an import, an export-from, a type alias or an interface. */
  readonly boundaryLines: ReadonlySet<number>;
  readonly statements: readonly StatementSpan[];
};

function isModuleBoundary(node: ts.Node): boolean {
  return (
    ts.isImportDeclaration(node) ||
    ts.isImportEqualsDeclaration(node) ||
    (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined)
  );
}

function isTypeOnly(node: ts.Node): boolean {
  return ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node);
}

/** A module specifier or an import attribute: a string no agent reads. */
function inModuleBoundary(node: ts.Node): boolean {
  const boundary = ts.findAncestor(
    node.parent,
    (current) => isModuleBoundary(current) || ts.isImportTypeNode(current) || ts.isExternalModuleReference(current),
  );
  return boundary !== undefined;
}

function isText(node: ts.Node): boolean {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node) ||
    ts.isRegularExpressionLiteral(node) ||
    ts.isJsxText(node)
  );
}

export function fileSyntax(path: string, text: string): FileSyntax {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (offset: number): number => source.getLineAndCharacterOfPosition(offset).line + 1;
  const textLines = new Set<number>();
  const markLines = (from: number, to: number): void => {
    for (let line = lineOf(from); line <= lineOf(Math.max(from, to - 1)); line += 1) textLines.add(line);
  };
  const boundaryNodes: ts.Node[] = [];

  const markComments = (ranges: readonly ts.CommentRange[] | undefined): void => {
    for (const range of ranges ?? []) markLines(range.pos, range.end);
  };
  const visit = (node: ts.Node): void => {
    markComments(ts.getLeadingCommentRanges(text, node.getFullStart()));
    markComments(ts.getTrailingCommentRanges(text, node.getEnd()));
    if (isText(node) && !inModuleBoundary(node)) markLines(node.getStart(source), node.getEnd());
    if (isModuleBoundary(node) || isTypeOnly(node)) boundaryNodes.push(node);
    for (const child of node.getChildren(source)) visit(child);
  };
  visit(source);
  markComments(ts.getLeadingCommentRanges(text, source.endOfFileToken.getFullStart()));

  const boundaryLines = new Set<number>();
  const lines = text.split("\n");
  let offset = 0;
  lines.forEach((line, index) => {
    const first = line.search(/\S/);
    if (first !== -1) {
      const from = offset + first;
      const to = offset + line.trimEnd().length;
      if (boundaryNodes.some((node) => node.getStart(source) <= from && to <= node.getEnd())) {
        boundaryLines.add(index + 1);
      }
    }
    offset += line.length + 1;
  });

  const statements = source.statements.map((statement) => {
    const fullStart = statement.getFullStart();
    const firstContent = fullStart + Math.max(0, text.slice(fullStart).search(/\S/));
    return {
      start: lineOf(firstContent),
      end: lineOf(statement.getEnd() - 1),
      moduleBoundary: isModuleBoundary(statement),
    };
  });
  return { textLines, boundaryLines, statements };
}
