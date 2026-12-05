export type Issue = {
  id: number;
  severity: string;
  tool: string;
  message: string;
  file: string;
  line: number;
};

export type ToolRun = {
  id: string;
  name: string;
  seconds: number;
  issues: number;
};

export type Run = {
  id: string;
  project: string;
  date: string;
  technologies: string[];
  selectedTools?: string[];
  mode?: 'pause' | 'live';
  toolRuns: ToolRun[];
  issues: Issue[];
  totalFiles: number;
  skipped: number[];
};

const KEY = 'smarttest_runs';
const CUR = 'smarttest_current';

export function getRuns(): Run[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveRun(r: Run) {
  const all = [r, ...getRuns().filter((x) => x.id !== r.id)].slice(0, 50);
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function deleteRun(id: string) {
  const remaining = getRuns().filter((x) => x.id !== id);
  localStorage.setItem(KEY, JSON.stringify(remaining));
  const cur = getCurrent();
  if (cur && cur.id === id) {
    if (remaining[0]) {
      setCurrent(remaining[0]);
    } else {
      sessionStorage.removeItem(CUR);
    }
  }
}

export function getLatest(): Run | null {
  return getRuns()[0] || null;
}

export function setCurrent(r: Run) {
  sessionStorage.setItem(CUR, JSON.stringify(r));
}

export function getCurrent(): Run | null {
  try {
    return JSON.parse(sessionStorage.getItem(CUR) || 'null');
  } catch {
    return null;
  }
}

export function summarize(r: Run) {
  const skippedIds = new Set(r.skipped || []);
  const errors = r.issues.filter((i) => i.severity === 'error').length;
  const warnings = r.issues.length - errors;
  const skippedCount = r.issues.filter((i) => skippedIds.has(i.id)).length;
  const unskippedWarnings = r.issues.filter(
    (i) => i.severity !== 'error' && !skippedIds.has(i.id)
  ).length;
  const penalty = errors * 15 + skippedCount * 8 + unskippedWarnings * 5;
  const score = r.issues.length === 0 ? 100 : Math.max(0, Math.min(100, 100 - penalty));

  const issueFiles = new Set(r.issues.map((i) => i.file).filter(Boolean));
  const total = Math.max(r.totalFiles || 1, issueFiles.size || 0, 1);
  const passed =
    r.issues.length === 0
      ? total
      : Math.max(1, Math.min(total - 1, Math.round((score / 100) * total)));

  return {
    errors,
    warnings,
    total,
    passed,
    failed: r.issues.length,
    score,
    result: r.issues.length === 0 ? 'passed' : 'failed',
  };
}
