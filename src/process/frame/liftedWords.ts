// The lifted words of a ported file: the texts an agent reads that upstream writes inline in its
// mechanism, inside a function or class a cut cannot keep without the code around it. Each one the
// row names is lifted out of the upstream copy as the expression that words it, found in
// TypeScript's own parse and copied line for line: a sentence is never retyped, reindented or
// rejoined, so the comparison proves it equal to upstream. The code around it is cut; what the
// expression read from that code becomes the inputs of a function that returns the words.

import ts from "typescript";

import type { Finding, LiftedWord, ManifestRow } from "./records.ts";

/** The name the lifted words are exported under in a ported file. */
export const LIFTED_WORDS_EXPORT = "PORTED_WORDS";

/** One lifted text, read from the upstream copy. */
export type LiftedExpression = {
  /** Its lines as the ported file holds them, each with the upstream line it comes from. */
  readonly lines: readonly { readonly text: string; readonly upstreamLine: number }[];
  /** The lines of the top-level statement that holds it. */
  readonly statement: { readonly start: number; readonly end: number };
  /** The names it reads that the module declares or imports: what the ported file keeps for it. */
  readonly moduleReads: readonly string[];
  /** Why it cannot be lifted as the row declares it; empty when it can. */
  readonly problems: readonly string[];
};

/** Expressions that word a text: the outermost one starting on a lifted line is the text. */
function isWordingExpression(node: ts.Node): node is ts.Expression {
  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node) ||
    ts.isConditionalExpression(node) ||
    ts.isArrayLiteralExpression(node) ||
    ts.isParenthesizedExpression(node)
  ) {
    return true;
  }
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    return operator === ts.SyntaxKind.PlusToken || operator === ts.SyntaxKind.QuestionQuestionToken || operator === ts.SyntaxKind.BarBarToken;
  }
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "join" &&
    ts.isArrayLiteralExpression(node.expression.expression)
  );
}

function holdsText(node: ts.Node): boolean {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) return true;
  return ts.forEachChild(node, holdsText) ?? false;
}

function namesIt(node: ts.Node, name: string): boolean {
  return (ts.isIdentifier(node) && node.text === name) || (ts.forEachChild(node, (child) => namesIt(child, name)) ?? false);
}

/** An identifier read as a value or type, not a property's name. */
function isReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === node) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
  return true;
}

/** Names a node declares: variables, parameters, functions, classes and their bindings. */
function declaredNames(scope: ts.Node, outside?: ts.Node): Set<string> {
  const names = new Set<string>();
  const bind = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else name.elements.forEach((element) => ts.isBindingElement(element) && bind(element.name));
  };
  const visit = (node: ts.Node): void => {
    if (node === outside) return;
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) bind(node.name);
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) names.add(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return names;
}

/** The text an input's type may not carry: a string, a template or a comment would be words of Crew's own. */
const NOT_IN_A_TYPE = /["'`]|\/\/|\/\*/;

/** The expression a lifted word names, read from the upstream copy. */
export function liftedExpression(path: string, text: string, word: LiftedWord): LiftedExpression {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (offset: number): number => source.getLineAndCharacterOfPosition(offset).line + 1;
  const problems: string[] = [];
  const starting: ts.Expression[] = [];
  const visit = (node: ts.Node): void => {
    if (isWordingExpression(node) && lineOf(node.getStart(source)) === word.line) starting.push(node);
    else ts.forEachChild(node, visit);
  };
  visit(source);
  // A line can start several (`{ effect: "refused", refusal: `…${ref}.` }`): the one that names the inputs is meant.
  const inputNames = word.inputs.map((input) => input.slice(0, input.indexOf(":")).trim());
  const found = starting.find((node) => inputNames.every((name) => namesIt(node, name))) ?? starting[0];
  const empty = { lines: [], statement: { start: word.line, end: word.line }, moduleReads: [] };
  if (!found) return { ...empty, problems: [`no expression that words a text starts on upstream line ${word.line}`] };
  const expression = found;
  if (!holdsText(expression)) problems.push("its expression holds no string or template");
  const top = source.statements.find((statement) => statement.pos <= expression.pos && expression.end <= statement.end);
  const statement = top
    ? { start: lineOf(top.getFullStart() + Math.max(0, text.slice(top.getFullStart()).search(/\S/))), end: lineOf(top.getEnd() - 1) }
    : { start: word.line, end: word.line };
  const locals = top ? declaredNames(top, expression) : new Set<string>();
  const own = declaredNames(expression);
  const inputs = new Map(word.inputs.map((input) => [input.slice(0, input.indexOf(":")).trim(), input]));
  for (const [name, input] of inputs) {
    if (!/^[A-Za-z_$][\w$]*$/.test(name) || !input.includes(":")) problems.push(`its input "${input}" is not "name: Type"`);
    if (NOT_IN_A_TYPE.test(input)) problems.push(`its input "${input}" carries a string, a template or a comment`);
  }
  const read = new Set<string>();
  const moduleReads = new Set<string>();
  const walk = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.ThisKeyword || node.kind === ts.SyntaxKind.SuperKeyword) {
      problems.push("it reads this, the state of the object around it");
    } else if (ts.isIdentifier(node) && isReference(node) && !own.has(node.text)) {
      if (locals.has(node.text)) {
        if (inputs.has(node.text)) read.add(node.text);
        else problems.push(`it reads ${node.text}, which the code around it declares and its inputs do not name`);
      } else moduleReads.add(node.text);
    }
    ts.forEachChild(node, walk);
  };
  walk(expression);
  for (const name of inputs.keys()) if (!read.has(name)) problems.push(`its input ${name} is never read`);
  const start = expression.getStart(source);
  const end = expression.getEnd();
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const indent = text.slice(lineStart, start).replace(/[^ \t][\s\S]*$/, "");
  const body = `${indent}${text.slice(start, end)}`;
  const lines = body.split("\n").map((line, offset) => ({ text: line, upstreamLine: word.line + offset }));
  return { lines, statement, moduleReads: [...moduleReads].sort(), problems };
}

/**
 * The lines a ported file ends with: `PORTED_WORDS`, one entry per lifted word, each a function of
 * the inputs it reads that returns the upstream expression as upstream writes it.
 */
export function liftedWordLines(
  row: ManifestRow,
  upstreamText: string,
  cut: ReadonlySet<number>,
  findings: Finding[],
): { text: string; upstreamLine?: number }[] {
  if (!row.words) return [];
  const lines: { text: string; upstreamLine?: number }[] = [];
  const add = (...texts: string[]): void => {
    for (const text of texts) lines.push({ text });
  };
  add(
    "",
    "// The words this file writes inline in its mechanism, as data: each one the upstream expression",
    '// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").',
    `export const ${LIFTED_WORDS_EXPORT} = {`,
  );
  const names = new Set<string>();
  for (const word of row.words.lift) {
    const at = `${row.upstream}: the lifted word ${word.name} (upstream line ${word.line})`;
    if (!/^[A-Za-z_$][\w$]*$/.test(word.name) || names.has(word.name)) {
      findings.push({ file: row.source, line: word.line, message: `${at}: its name is not a unique identifier` });
    }
    names.add(word.name);
    const lifted = liftedExpression(row.upstream, upstreamText, word);
    for (const problem of lifted.problems) findings.push({ file: row.source, line: word.line, message: `${at}: ${problem}` });
    for (let line = lifted.statement.start; line <= lifted.statement.end; line += 1) {
      if (!cut.has(line)) {
        findings.push({
          file: row.source,
          line: word.line,
          message: `${at} lies in the statement at lines ${lifted.statement.start}-${lifted.statement.end}, which the cut keeps; its words come through the lifted words, so the cut takes the statement`,
        });
        break;
      }
    }
    const inputs = word.inputs.map((input) => input.slice(0, input.indexOf(":")).trim());
    add(`  // upstream line ${word.line}`);
    add(
      inputs.length > 0
        ? `  ${word.name}: ({ ${inputs.join(", ")} }: { ${word.inputs.join("; ")} }) =>`
        : `  ${word.name}: () =>`,
    );
    const body = lifted.lines.map((line, index) => (index === lifted.lines.length - 1 ? { ...line, text: `${line.text},` } : line));
    lines.push(...body);
  }
  add("};");
  return lines;
}
