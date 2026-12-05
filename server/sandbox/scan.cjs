const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const [mode, file, toolsArg] = process.argv.slice(2);
const ROOT = "/work/p";
fs.mkdirSync(ROOT, { recursive: true });

if (file.toLowerCase().endsWith(".zip")) {
  spawnSync("unzip", ["-oq", file, "-d", ROOT]);
} else {
  fs.copyFileSync(file, path.join(ROOT, path.basename(file)));
}

const files = [];
(function walk(d) {
  for (const n of fs.readdirSync(d, { withFileTypes: true })) {
    if (["__MACOSX", "node_modules", ".git"].includes(n.name) || n.name.startsWith("._")) continue;
    const p = path.join(d, n.name);
    if (n.isDirectory()) walk(p);
    else files.push(p);
  }
})(ROOT);

const has = (re) => files.filter((f) => re.test(f));
let pkg = {};
try {
  pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
} catch {}
const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);

const py = has(/\.py$/i);
const js = has(/\.(js|mjs|cjs)$/i);
const jsx = has(/\.jsx$/i);
const ts = has(/\.tsx?$/i);
const html = has(/\.html?$/i);
const css = has(/\.css$/i);
const jsonFiles = has(/\.json$/i);

let combinedSource = "";
for (const f of [...py, ...js, ...jsx, ...ts, ...html, ...css]) {
  try {
    combinedSource += "\n" + fs.readFileSync(f, "utf8");
  } catch {}
}

const tech = [];
if (py.length) tech.push("Python");
if (js.length || jsx.length) tech.push("JavaScript");
if (ts.length) tech.push("TypeScript");
if (
  jsx.length ||
  has(/\.tsx$/i).length ||
  Boolean(deps.react) ||
  /\bfrom\s+['"]react['"]|\brequire\(['"]react['"]\)/i.test(combinedSource)
) {
  tech.push("React");
}
if (
  Boolean(deps.jest) ||
  has(/\.(test|spec)\.[jt]sx?$/i).length ||
  /\b(describe|test|it|expect)\s*\(/i.test(combinedSource)
) {
  tech.push("Jest");
}
if (html.length) tech.push("HTML");
if (css.length) tech.push("CSS");
if (jsonFiles.length && !pkg.name) tech.push("JSON");

const tools = [];
if (py.length) {
  tools.push({
    id: "python-lint",
    name: "Python Linting",
    description: "Find errors in Python code (pyflakes)",
  });
}
if (js.length || jsx.length || ts.length) {
  tools.push({
    id: "eslint",
    name: "ESLint",
    description: "JavaScript/TypeScript code quality",
  });
}
if (ts.length) {
  tools.push({
    id: "typescript",
    name: "TypeScript Check",
    description: "Type checking for TypeScript files",
  });
}
if (js.length || jsx.length || ts.length || py.length) {
  tools.push({
    id: "runtime-check",
    name: "Runtime / Syntax Check",
    description: "Execute or validate detected code for runtime and syntax errors",
  });
}

const rel = (f) => path.relative(ROOT, f);

if (mode === "scan") {
  console.log(
    JSON.stringify({
      technologies: tech,
      tools,
      fileCount: files.length,
      codeFiles: py.length + js.length + jsx.length + ts.length + html.length + css.length,
      files: files.map(rel),
    })
  );
  process.exit(0);
}

const sel = (toolsArg || "").split(",").filter(Boolean);
const issues = [];
const toolRuns = [];

function add(severity, tool, message, filePath, line) {
  const cleanFile = filePath
    ? path.isAbsolute(filePath)
      ? path.relative(ROOT, filePath)
      : filePath
    : "";
  issues.push({
    severity,
    tool,
    message,
    file: cleanFile,
    line: Number(line) || 0,
  });
}

function run(id, name, fn) {
  if (!sel.includes(id)) return;
  const t = Date.now();
  const n0 = issues.length;
  try {
    fn();
  } catch (e) {
    add("error", name, "Tool crashed: " + e.message, "", 0);
  }
  const seconds = +((Date.now() - t) / 1000).toFixed(1);
  toolRuns.push({ id, name, seconds, issues: issues.length - n0 });
}

run("python-lint", "Python Linting", () => {
  if (!py.length) return;
  const r = spawnSync("pyflakes", py, { cwd: ROOT, encoding: "utf8" });
  const lines = (r.stdout + "\n" + r.stderr).split("\n").filter(Boolean);
  lines.forEach((l) => {
    const m = l.match(/^(.+?):(\d+):(?:\d+:?)?\s*(.*)$/);
    if (!m) return;
    const sev = /undefined name|syntax|invalid/i.test(m[3]) ? "error" : "warning";
    add(sev, "Python Linting", m[3], m[1], m[2]);
  });
});

run("eslint", "ESLint", () => {
  const targets = [...js, ...jsx, ...ts];
  if (!targets.length) return;
  const args = ["--no-eslintrc", "-c", "/tool/eslintrc.json", "-f", "json", ...targets];
  const r = spawnSync("eslint", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    add("error", "ESLint", (r.stderr || "ESLint failed").slice(0, 300), "", 0);
    return;
  }
  data.forEach((f) =>
    (f.messages || []).forEach((m) => {
      const text = m.message + (m.ruleId ? " (" + m.ruleId + ")" : "");
      add(m.severity === 2 ? "error" : "warning", "ESLint", text, f.filePath, m.line);
    })
  );
});

run("typescript", "TypeScript Check", () => {
  if (!ts.length) return;
  const args = [
    "--noEmit",
    "--skipLibCheck",
    "--jsx",
    "preserve",
    "--target",
    "es2022",
    "--pretty",
    "false",
    ...ts,
  ];
  const r = spawnSync("tsc", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  (r.stdout || "").split("\n").forEach((l) => {
    const m = l.match(/^(.+?)\((\d+),\d+\): (error|warning) (TS\d+): (.*)$/);
    if (m) add(m[3], "TypeScript Check", m[5] + " (" + m[4] + ")", m[1], m[2]);
  });
});

run("runtime-check", "Runtime / Syntax Check", () => {
  for (const f of js) {
    const chk = spawnSync("node", ["--check", f], { cwd: ROOT, encoding: "utf8" });
    if (chk.status !== 0) {
      const msg = (chk.stderr || chk.stdout || "Syntax error").trim().split("\n")[0];
      add("error", "Runtime / Syntax Check", msg, f, 1);
      continue;
    }
    const exec = spawnSync("node", [f], { cwd: ROOT, encoding: "utf8", timeout: 5000 });
    if (exec.status !== 0) {
      const raw = (exec.stderr || exec.stdout || "Runtime error").trim();
      const lineMatch = raw.match(/:(\d+)/);
      const firstLine = raw.split("\n").find((x) => /Error:|Exception:|throw /i.test(x)) || raw.split("\n")[0];
      add("error", "Runtime / Syntax Check", firstLine, f, lineMatch ? lineMatch[1] : 1);
    }
  }
  for (const f of py) {
    const chk = spawnSync("python3", ["-m", "py_compile", f], { cwd: ROOT, encoding: "utf8" });
    if (chk.status !== 0) {
      const msg = (chk.stderr || chk.stdout || "Python compile error").trim().split("\n").slice(-1)[0];
      add("error", "Runtime / Syntax Check", msg, f, 1);
    }
  }
});

issues.forEach((i, k) => {
  i.id = k + 1;
});

console.log(
  JSON.stringify({
    technologies: tech,
    issues,
    toolRuns,
    fileCount: files.length,
    codeFiles: py.length + js.length + jsx.length + ts.length + html.length + css.length,
  })
);
