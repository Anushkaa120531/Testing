try { process.loadEnvFile?.(".env"); } catch {}
import express from "express";
import multer from "multer";
import { mkdtemp, rm, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { registerAnalyze } from "./analyze.js";

const app = express();
app.use(express.json({ limit: "200kb" }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const ZIP_PY = `
import sys, zipfile, os, subprocess, py_compile
z = zipfile.ZipFile(sys.argv[1])
for n in z.namelist():
    if n.startswith("/") or ".." in n:
        sys.exit("Unsafe path in zip: " + n)
z.extractall("/tmp/x")
print("Files in zip:", len(z.namelist()))
for n in z.namelist()[:40]:
    print("  " + n)
m = [f for f in ("main.py", "app.py") if os.path.exists("/tmp/x/" + f)]
if m:
    sys.exit(subprocess.run(["python", m[0]], cwd="/tmp/x").returncode)
bad = 0
for root, _, files in os.walk("/tmp/x"):
    for f in files:
        if f.endswith(".py"):
            try:
                py_compile.compile(os.path.join(root, f), doraise=True)
            except Exception as e:
                bad += 1
                print(e)
print("Syntax check done, errors:", bad)
sys.exit(1 if bad else 0)
`;

const RUNNERS = {
  ".py": { image: "python:3.12-alpine", cmd: (f) => ["python", f] },
  ".js": { image: "node:20-alpine", cmd: (f) => ["node", f] },
  ".zip": { image: "python:3.12-alpine", cmd: (f) => ["python", "-c", ZIP_PY, f] },
};

function runIsolated(dir, fileName) {
  const ext = path.extname(fileName).toLowerCase();
  const runner = RUNNERS[ext];
  if (!runner) return Promise.reject(new Error(`Unsupported file type: ${ext}`));
  const name = `sandbox-${randomUUID()}`;
  const args = [
    "run", "--rm", "--name", name,
    "--network", "none", "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "64", "--memory", "256m", "--cpus", "0.5",
    "--tmpfs", "/tmp:size=64m,noexec",
    "-v", `${dir}:/sandbox:ro`, "-w", "/sandbox",
    runner.image, ...runner.cmd(fileName),
  ];
  return new Promise((resolve, reject) => {
    const p = spawn("docker", args);
    let out = "", err = "";
    const timer = setTimeout(() => {
      spawn("docker", ["kill", name]);
      reject(new Error("Timeout: sandbox killed after 15s"));
    }, 15000);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", () => {
      clearTimeout(timer);
      reject(new Error("Docker not available on this machine"));
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: out.slice(0, 20000), stderr: err.slice(0, 20000) });
    });
  });
}

app.post("/api/run", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const isolated = req.body.isolated === "true";
  if (!isolated) {
    return res.status(501).json({ error: "Non-isolated flow: connect your existing logic here" });
  }
  let dir;
  try {
    dir = await mkdtemp(path.join(tmpdir(), "sbx-"));
    await chmod(dir, 0o755);
    const safeName = path.basename(req.file.originalname).replace(/[^\w.\-]/g, "_");
    const fp = path.join(dir, safeName);
    await writeFile(fp, req.file.buffer);
    await chmod(fp, 0o644);
    const result = await runIsolated(dir, safeName);
    res.json({ isolated: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

const SECRET_PATTERNS = [
  /(api[_-]?key|token|secret|password|authorization)\s*[:=]\s*\S+/gi,
  /\b(sk|ghp|AIza)[A-Za-z0-9_\-]{16,}\b/g,
  /Bearer\s+[A-Za-z0-9._\-]+/gi,
];
const mask = (s = "") =>
  SECRET_PATTERNS.reduce((t, r) => t.replace(r, "[REDACTED]"), String(s)).slice(0, 8000);

const SYSTEM = `You are a debugging assistant inside a testing tool. The user shares an error detected during a test run. Explain the real root cause in simple language, give concrete fix steps and a short code example if useful. If the info is insufficient, say what extra detail you need. Always reply in English only, even if the user writes in another language.`;

app.post("/api/chat", async (req, res) => {
  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(500).json({ error: "GROQ_API_KEY not set on server" });
  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  const { messages = [], errorContext } = req.body;
  const chat = [{ role: "system", content: SYSTEM }];
  if (errorContext) {
    chat.push({ role: "user", content: `Error from test run (sanitized):\n${mask(errorContext)}` });
    chat.push({ role: "assistant", content: "Got it. Ask me anything about this error." });
  }
  for (const m of messages) {
    chat.push({ role: m.role === "assistant" ? "assistant" : "user", content: mask(m.content) });
  }
  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages: chat }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: data?.error?.message || "LLM request failed" });
    res.json({ reply: data.choices?.[0]?.message?.content ?? "" });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

registerAnalyze(app, upload);

app.listen(3001, () => console.log("API on :3001"));