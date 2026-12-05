import { mkdtemp, rm, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const TOOL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "sandbox");

function dockerArgs(name, dir, file, mode, tools) {
  return [
    "run", "--rm", "--name", name,
    "--network", "none", "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "128",
    "--memory", "512m", "--cpus", "1",
    "--tmpfs", "/work:size=128m,mode=1777",
    "-v", `${TOOL_DIR}:/tool:ro`, "-v", `${dir}:/in:ro`,
    "sandbox-tools", "node", "/tool/scan.cjs", mode, `/in/${file}`, tools,
  ];
}

function runScan(buffer, originalName, mode, tools) {
  return new Promise(async (resolve, reject) => {
    const name = `scan-${randomUUID()}`;
    const safe = path.basename(originalName).replace(/[^\w.\-]/g, "_");
    const dir = await mkdtemp(path.join(tmpdir(), "scan-"));
    const cleanup = () => rm(dir, { recursive: true, force: true });
    try {
      await chmod(dir, 0o755);
      await writeFile(path.join(dir, safe), buffer);
      await chmod(path.join(dir, safe), 0o644);
    } catch (e) {
      await cleanup();
      return reject(e);
    }
    const p = spawn("docker", dockerArgs(name, dir, safe, mode, tools));
    let out = "", err = "";
    const timer = setTimeout(() => {
      spawn("docker", ["kill", name]);
    }, 60000);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", async () => {
      clearTimeout(timer);
      await cleanup();
      reject(new Error("Docker not available"));
    });
    p.on("close", async () => {
      clearTimeout(timer);
      await cleanup();
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error(err.slice(0, 300) || "Scan failed or timed out"));
      }
    });
  });
}

export function registerAnalyze(app, upload) {
  app.post("/api/analyze", upload.single("file"), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    try {
      res.json(await runScan(req.file.buffer, req.file.originalname, "scan", ""));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/test", upload.single("file"), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    try {
      res.json(await runScan(req.file.buffer, req.file.originalname, "test", req.body.tools || ""));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
