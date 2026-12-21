// The tool data of a ported file: each tool the upstream file declares, as its name, label,
// description and parameters, with the code that runs it left out. Upstream writes a tool's words
// inside the call that also binds the code that runs it, so a cut, which takes whole top-level
// statements, cannot keep the words without the mechanism. This step takes them out of the upstream
// copy instead, read from TypeScript's own parse, and copies each property's source text unchanged:
// a sentence is never retyped, reindented or rejoined, so the comparison proves it equal to upstream.

import ts from "typescript";

import type { Finding, ManifestRow } from "./records.ts";

/** The calls upstream declares a tool with. */
export const TOOL_DECLARERS: readonly string[] = ["crewmateTool", "boundTool", "defineTool"];
/** A tool's data, in the order each entry holds it. */
export const TOOL_DATA_FIELDS: readonly string[] = ["name", "label", "description", "parameters"];
/** What binds or runs a tool: left out of its data. */
export const TOOL_RUN_FIELDS: readonly string[] = ["bind", "run", "execute", "prepareArguments"];
/** The name the tool data is exported under in a ported file. */
export const TOOL_DATA_EXPORT = "PORTED_TOOLS";

/** One tool declaration in an upstream file. */
export type ToolDeclaration = {
  /** The 1-based upstream line its declaring call starts on. */
  readonly line: number;
  /** The lines of the top-level statement that holds it. */
  readonly statement: { readonly start: number; readonly end: number };
  /**
   * Each data field's upstream lines, whole: from the start of the line its name opens, indentation
   * included, to its value's end.
   */
  readonly fields: readonly { readonly text: string; readonly line: number }[];
  /** The parameters of the code around it that its data reads, as upstream declares them. */
  readonly parameters: readonly string[];
  /** Why its data cannot be taken; empty when it can. */
  readonly problems: readonly string[];
};

function propertyName(property: ts.ObjectLiteralElementLike): string | undefined {
  return property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : undefined;
}

/** Names declared inside `scope` other than in `inside`: what the data could read only by running the code around it. */
function localNames(scope: ts.Node, inside: ts.Node): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (node === inside) return;
    if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      if (ts.isIdentifier(node.name)) names.add(node.name.text);
      else {
        node.name.elements.forEach((element) => {
          if (ts.isBindingElement(element) && ts.isIdentifier(element.name)) names.add(element.name.text);
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(scope, visit);
  return names;
}

/** An identifier read as a value or type, not a property's name. */
function isReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === node) return false;
  return true;
}

/** Every tool declaration in an upstream file, in source order. */
export function toolDeclarations(path: string, text: string): ToolDeclaration[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (offset: number): number => source.getLineAndCharacterOfPosition(offset).line + 1;
  const declarations: ToolDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && TOOL_DECLARERS.includes(node.expression.text)) {
      declarations.push(declaration(node));
    }
    ts.forEachChild(node, visit);
  };
  const declaration = (call: ts.CallExpression): ToolDeclaration => {
    const top = source.statements.find((statement) => statement.pos <= call.pos && call.end <= statement.end);
    const statement = top
      ? { start: lineOf(top.getFullStart() + Math.max(0, text.slice(top.getFullStart()).search(/\S/))), end: lineOf(top.getEnd() - 1) }
      : { start: lineOf(call.getStart(source)), end: lineOf(call.getEnd() - 1) };
    const problems: string[] = [];
    const fields: { text: string; line: number }[] = [];
    const parameters: string[] = [];
    const argument = call.arguments[0];
    if (call.arguments.length !== 1 || !argument || !ts.isObjectLiteralExpression(argument)) {
      return { line: lineOf(call.getStart(source)), statement, fields, parameters, problems: ["its call takes no object literal"] };
    }
    const byName = new Map<string, ts.ObjectLiteralElementLike>();
    for (const property of argument.properties) {
      const name = propertyName(property);
      if (!ts.isPropertyAssignment(property) && !(ts.isMethodDeclaration(property) && name && TOOL_RUN_FIELDS.includes(name))) {
        problems.push(`its ${name ?? "spread"} is not written as "field: value"`);
        continue;
      }
      if (name === undefined) problems.push("a field has a computed name");
      else if (TOOL_DATA_FIELDS.includes(name)) byName.set(name, property);
      else if (!TOOL_RUN_FIELDS.includes(name)) problems.push(`its field ${name} is neither data nor what runs it`);
    }
    const functions: ts.SignatureDeclaration[] = [];
    for (let at: ts.Node = call.parent; at !== source; at = at.parent) {
      if (ts.isFunctionDeclaration(at) || ts.isFunctionExpression(at) || ts.isArrowFunction(at) || ts.isMethodDeclaration(at)) {
        functions.unshift(at);
      }
    }
    const parameterNodes = new Map<string, ts.ParameterDeclaration>();
    for (const fn of functions) {
      for (const parameter of fn.parameters) {
        if (ts.isIdentifier(parameter.name)) parameterNodes.set(parameter.name.text, parameter);
      }
    }
    const locals = top ? localNames(top, argument) : new Set<string>();
    const read = new Set<string>();
    for (const field of TOOL_DATA_FIELDS) {
      const property = byName.get(field);
      if (!property) {
        problems.push(`it has no ${field}`);
        continue;
      }
      const start = property.getStart(source);
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      const indent = text.slice(lineStart, start);
      fields.push({ text: `${/^[ \t]*$/.test(indent) ? indent : "    "}${property.getText(source)}`, line: lineOf(start) });
      const walk = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && isReference(node)) {
          if (parameterNodes.has(node.text)) read.add(node.text);
          else if (locals.has(node.text)) problems.push(`its ${field} reads ${node.text}, which the code around it declares`);
        }
        ts.forEachChild(node, walk);
      };
      walk(property);
    }
    for (const [name, parameter] of parameterNodes) {
      if (read.has(name)) parameters.push(parameter.getText(source));
    }
    return { line: lineOf(call.getStart(source)), statement, fields, parameters, problems };
  };
  visit(source);
  return declarations;
}

/**
 * The lines a ported file ends with: `PORTED_TOOLS`, one entry per tool the row takes, each its
 * data fields as upstream writes them. An entry whose data reads a parameter of the code around it
 * (a words mode) is a function of that parameter, declared as upstream declares it.
 */
export function toolDataLines(
  row: ManifestRow,
  upstreamText: string,
  cut: ReadonlySet<number>,
  findings: Finding[],
): { text: string; upstreamLine?: number }[] {
  if (!row.tools) return [];
  const declarations = toolDeclarations(row.upstream, upstreamText);
  const left = new Set(row.tools.leave?.map((entry) => entry.line) ?? []);
  for (const line of left) {
    if (!declarations.some((declaration) => declaration.line === line)) {
      findings.push({ file: row.source, line, message: `${row.upstream}: "leave" names upstream line ${line}, where no tool is declared` });
    }
  }
  const lines: { text: string; upstreamLine?: number }[] = [];
  const add = (...texts: string[]): void => {
    for (const text of texts) lines.push({ text });
  };
  add(
    "",
    "// The tools this file declares, as data: each one's name, label, description and parameters as",
    '// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").',
    `export const ${TOOL_DATA_EXPORT} = [`,
  );
  for (const declaration of declarations) {
    if (left.has(declaration.line)) continue;
    for (const problem of declaration.problems) {
      findings.push({ file: row.source, line: declaration.line, message: `${row.upstream}: the tool declared at upstream line ${declaration.line}: ${problem}` });
    }
    for (let line = declaration.statement.start; line <= declaration.statement.end; line += 1) {
      if (!cut.has(line)) {
        findings.push({
          file: row.source,
          line: declaration.line,
          message: `${row.upstream}: the tool declared at upstream line ${declaration.line} lies in the statement at lines ${declaration.statement.start}-${declaration.statement.end}, which the cut keeps; its words come through the tool data, so the cut takes the statement`,
        });
        break;
      }
    }
    add(`  // upstream line ${declaration.line}`);
    add(declaration.parameters.length > 0 ? `  (${declaration.parameters.join(", ")}) => ({` : "  {");
    for (const field of declaration.fields) {
      `${field.text},`.split("\n").forEach((text, offset) => lines.push({ text, upstreamLine: field.line + offset }));
    }
    add(declaration.parameters.length > 0 ? "  })," : "  },");
  }
  add("];");
  return lines;
}
