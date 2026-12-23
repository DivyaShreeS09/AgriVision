import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const sourceRoot = fileURLToPath(new URL("../src/", import.meta.url));
const messagesPath = path.join(sourceRoot, "services", "messages.ts");
const parse = (file, contents) => ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true);
const lit = (value) =>
  value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) ? value.text : null;
const keys = new Set();
const errors = [];
const encodingDefect = (value) =>
  /\?{3,}|\uFFFD|\u00e0[\u00ae\u00af]|\u00e2\u20ac|\u00c3[\u0080-\u00bf]/u.test(value);
// Punctuation in a normal question and the nullish operator are valid.
if (encodingDefect("உங்கள் பெயர் என்ன?") || encodingDefect("value ?? fallback"))
  throw new Error("Encoding check rejected legitimate punctuation");
if (!["???", "\uFFFD", "\u00e0\u00ae"].every(encodingDefect))
  throw new Error("Encoding check missed a known corruption");
const messageAst = parse(messagesPath, await readFile(messagesPath, "utf8"));

function checkCatalog(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(messageAst) === "messages") {
    const dictionary = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
    if (!dictionary || !ts.isObjectLiteralExpression(dictionary))
      throw new Error("Expected a literal messages catalog");
    for (const entry of dictionary.properties) {
      if (!ts.isPropertyAssignment(entry) || !ts.isArrayLiteralExpression(entry.initializer)) continue;
      const key = entry.name.getText(messageAst).replace(/^['"]|['"]$/g, "");
      const [english, tamil] = entry.initializer.elements.map(lit);
      if (keys.has(key) || !english?.trim() || !tamil?.trim() || encodingDefect(tamil))
        errors.push("Invalid message entry " + key);
      keys.add(key);
    }
  }
  ts.forEachChild(node, checkCatalog);
}
checkCatalog(messageAst);
if (!keys.size) throw new Error("No messages were found");

const untranslated = [];
let checks = 0;
for (const name of await readdir(sourceRoot, { recursive: true })) {
  if (!/\.(tsx?|jsx?)$/.test(name)) continue;
  const ast = parse(name, await readFile(path.join(sourceRoot, name), "utf8"));
  let raw = 0;
  function visit(node) {
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) &&
      encodingDefect(node.text)
    ) {
      errors.push(
        name + ":" + (ast.getLineAndCharacterOfPosition(node.getStart()).line + 1) + " Corrupted literal",
      );
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const scope = node.expression.text;
      const value = lit(node.arguments[0]);
      const where = name + ":" + (ast.getLineAndCharacterOfPosition(node.getStart()).line + 1);
      if (scope === "t" && value !== null) {
        checks++;
        if (!keys.has(value)) errors.push(where + " Unknown message key " + value);
      }
      if (scope === "text" && value !== null) {
        checks++;
        const tamil = lit(node.arguments[1]);
        if (
          node.arguments.length !== 2 ||
          !value.trim() ||
          tamil === "" ||
          (tamil && encodingDefect(tamil))
        ) {
          errors.push(where + " Incomplete English/Tamil pair");
        }
      }
    }
    if (ts.isJsxText(node) && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(node.text.trim())) raw++;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (raw) untranslated.push({ name, raw });
}
console.log(keys.size + " message keys, " + checks + " literal uses/pairs, " + errors.length + " defects");
console.log(
  "Literal JSX prose review: " +
    untranslated.reduce((sum, file) => sum + file.raw, 0) +
    " nodes across " +
    untranslated.length +
    " files",
);
for (const { name, raw } of untranslated.sort((a, b) => b.raw - a.raw).slice(0, 12)) console.log(raw, name);
for (const error of errors) console.error(error);
process.exitCode = errors.length ? 1 : 0;
