import { useState, useEffect, useMemo } from 'react';
import { UserSidebar } from '../../components/UserSidebar';
import { AlertCircle, CheckCircle, Loader2, XCircle, PlayCircle, MessageSquare } from 'lucide-react';
import { useNavigate, useLocation, useParams } from 'react-router';
import { saveRun, setCurrent, type Issue, type Run, type ToolRun } from '../../lib/testRun';

type MonitorState = {
  projectName?: string;
  fileName?: string;
  uploadedDataUrl?: string;
  uploadedSize?: number;
  technologies?: string[];
  detectedTools?: { id: string; name: string; description: string }[];
  selectedTests?: string[];
  liveErrorReporting?: boolean;
  pauseOnError?: boolean;
  isolated?: boolean;
  sandboxResult?: { code?: number; stderr?: string; stdout?: string } | null;
};

type StepStatus = 'pending' | 'running' | 'completed';
type StepItem = { id: string; name: string; status: StepStatus; duration: string };

function dataUrlToFile(dataUrl: string, name: string): File {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch?.[1] || 'application/octet-stream';
  const binary = atob(parts[1] || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name || 'upload.zip', { type: mime });
}

export default function TestMonitor() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const state = (location.state || {}) as MonitorState;

  const projectName =
    state.projectName ||
    state.fileName ||
    decodeURIComponent(params.projectId || 'Uploaded Project');
  const pauseMode = Boolean(state.pauseOnError);
  const selectedTests = useMemo(
    () => (state.selectedTests && state.selectedTests.length ? state.selectedTests : ['eslint', 'runtime-check']),
    [state.selectedTests]
  );

  const initialSteps: StepItem[] = useMemo(() => {
    const toolMap = new Map((state.detectedTools || []).map((t) => [t.id, t.name]));
    return selectedTests.map((id, idx) => ({
      id,
      name: toolMap.get(id) || id,
      status: idx === 0 ? 'running' : 'pending',
      duration: '-',
    }));
  }, [selectedTests, state.detectedTools]);

  const [steps, setSteps] = useState<StepItem[]>(initialSteps);
  const [allIssues, setAllIssues] = useState<Issue[]>([]);
  const [visibleIssues, setVisibleIssues] = useState<Issue[]>([]);
  const [toolRuns, setToolRuns] = useState<ToolRun[]>([]);
  const [technologies, setTechnologies] = useState<string[]>(state.technologies || []);
  const [totalFiles, setTotalFiles] = useState<number>(1);
  const [skippedIds, setSkippedIds] = useState<number[]>([]);
  const [activePauseError, setActivePauseError] = useState<Issue | null>(null);
  const [pauseQueue, setPauseQueue] = useState<Issue[]>([]);
  const [finishedRun, setFinishedRun] = useState<Run | null>(null);
  const [statusMessage, setStatusMessage] = useState('Running selected testing tools...');

  function finalizeAndGo(runObj: Run) {
    setCurrent(runObj);
    saveRun(runObj);
    navigate(`/user/results/${encodeURIComponent(runObj.id)}`, { state: { run: runObj } });
  }

  useEffect(() => {
    if (state.sandboxResult && state.sandboxResult.stderr) {
      window.dispatchEvent(
        new CustomEvent('test-error', {
          detail: `Sandbox run failed (exit code ${state.sandboxResult.code}):\n${state.sandboxResult.stderr}`,
        })
      );
    }
  }, [state.sandboxResult]);

  useEffect(() => {
    let cancelled = false;

    async function executeTests() {
      setSteps(initialSteps);
      setAllIssues([]);
      setVisibleIssues([]);
      setPauseQueue([]);
      setActivePauseError(null);
      setFinishedRun(null);

      let issues: Issue[] = [];
      let runs: ToolRun[] = [];
      let techs = state.technologies || [];
      let fileCount = 1;

      try {
        if (state.uploadedDataUrl && state.fileName) {
          const file = dataUrlToFile(state.uploadedDataUrl, state.fileName);
          const form = new FormData();
          form.append('file', file);
          form.append('tools', selectedTests.join(','));
          const res = await fetch('/api/test', { method: 'POST', body: form });
          const data = await res.json();
          if (res.ok) {
            issues = Array.isArray(data.issues) ? data.issues : [];
            runs = Array.isArray(data.toolRuns) ? data.toolRuns : [];
            if (Array.isArray(data.technologies) && data.technologies.length) techs = data.technologies;
            if (typeof data.codeFiles === 'number' && data.codeFiles > 0) fileCount = data.codeFiles;
            else if (typeof data.fileCount === 'number' && data.fileCount > 0) fileCount = data.fileCount;
          } else {
            issues = [
              {
                id: 1,
                severity: 'error',
                tool: 'Test Runner',
                message: data.error || 'Test execution returned an error',
                file: state.fileName || 'project',
                line: 1,
              },
            ];
          }
        }
      } catch (err) {
        issues = [
          {
            id: 1,
            severity: 'error',
            tool: 'Test Runner',
            message: (err as Error).message || 'Could not execute test runner',
            file: state.fileName || 'project',
            line: 1,
          },
        ];
      }

      if (cancelled) return;

      setTechnologies(techs);
      setTotalFiles(fileCount);
      setToolRuns(runs);
      setAllIssues(issues);

      // Mark steps completed smoothly
      for (let i = 0; i < initialSteps.length; i++) {
        if (cancelled) return;
        setSteps((prev) =>
          prev.map((s, idx) =>
            idx < i
              ? { ...s, status: 'completed', duration: s.duration === '-' ? '0.4s' : s.duration }
              : idx === i
              ? { ...s, status: 'running' }
              : s
          )
        );
        await new Promise((r) => setTimeout(r, 250));
      }

      if (cancelled) return;

      setSteps((prev) =>
        prev.map((s) => {
          const matchRun = runs.find((tr) => tr.id === s.id);
          return {
            ...s,
            status: 'completed',
            duration: matchRun ? `${matchRun.seconds}s` : '0.4s',
          };
        })
      );

      const builtRun: Run = {
        id: `${Date.now()}`,
        project: projectName,
        date: new Date().toISOString(),
        technologies: techs,
        selectedTools: selectedTests,
        mode: pauseMode ? 'pause' : 'live',
        toolRuns: runs,
        issues,
        totalFiles: fileCount,
        skipped: [],
      };
      setFinishedRun(builtRun);

      if (!issues.length) {
        setStatusMessage('All checks finished with zero issues. Generating final report...');
        setTimeout(() => {
          if (!cancelled) finalizeAndGo(builtRun);
        }, 700);
        return;
      }

      if (pauseMode) {
        setVisibleIssues([issues[0]]);
        setActivePauseError(issues[0]);
        setPauseQueue(issues.slice(1));
        setStatusMessage(`Paused on error 1 of ${issues.length}`);
      } else {
        setVisibleIssues(issues);
        setStatusMessage(`Found ${issues.length} issue(s) in live feed. Building final report...`);
        setTimeout(() => {
          if (!cancelled) finalizeAndGo(builtRun);
        }, 1400);
      }
    }

    executeTests();
    return () => {
      cancelled = true;
    };
  }, [projectName, pauseMode, selectedTests, state.fileName, state.uploadedDataUrl]);

  function handleOpenChatbotWithError(err: Issue) {
    window.dispatchEvent(
      new CustomEvent('test-error', {
        detail: `${err.tool} (${err.file || projectName}:${err.line || 1}): ${err.message}`,
      })
    );
  }

  function handleSkipAndContinue() {
    if (!activePauseError) return;
    const nextSkipped = [...skippedIds, activePauseError.id];
    setSkippedIds(nextSkipped);

    const updatedRun: Run = {
      ...(finishedRun || {
        id: `${Date.now()}`,
        project: projectName,
        date: new Date().toISOString(),
        technologies,
        selectedTools: selectedTests,
        mode: 'pause',
        toolRuns,
        issues: allIssues,
        totalFiles,
        skipped: nextSkipped,
      }),
      skipped: nextSkipped,
    };
    setFinishedRun(updatedRun);

    if (pauseQueue.length > 0) {
      const [nextErr, ...rest] = pauseQueue;
      setPauseQueue(rest);
      setActivePauseError(nextErr);
      setVisibleIssues((prev) => [...prev, nextErr]);
      setStatusMessage(
        `Paused on error ${allIssues.length - rest.length} of ${allIssues.length}`
      );
    } else {
      setActivePauseError(null);
      setStatusMessage('All errors reviewed. Opening final report...');
      finalizeAndGo(updatedRun);
    }
  }

  const errorCount = allIssues.filter((i) => i.severity === 'error').length;
  const warningCount = allIssues.length - errorCount;

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950">
      <UserSidebar />

      <main className="flex-1 overflow-y-auto pt-[57px] lg:pt-0">
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-2">
                Test Run Monitor — {projectName}
              </h1>
              <p className="text-gray-600 dark:text-gray-400">{statusMessage}</p>
            </div>
            {finishedRun && (
              <button
                type="button"
                onClick={() => finalizeAndGo(finishedRun)}
                className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-teal-500 to-blue-500 text-white font-medium shadow hover:opacity-95"
              >
                View Final Report
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="p-6 border-b border-gray-200 dark:border-gray-800">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Testing Progress</h2>
              </div>
              <div className="p-6 space-y-4">
                {steps.map((step) => (
                  <div
                    key={step.id}
                    className="flex items-center gap-4 p-4 rounded-lg border border-gray-200 dark:border-gray-700"
                  >
                    <div className="flex-shrink-0">
                      {step.status === 'completed' && <CheckCircle className="w-6 h-6 text-green-500" />}
                      {step.status === 'running' && <Loader2 className="w-6 h-6 text-teal-500 animate-spin" />}
                      {step.status === 'pending' && (
                        <div className="w-6 h-6 rounded-full border-2 border-gray-300 dark:border-gray-600" />
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900 dark:text-white">{step.name}</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {step.status === 'completed'
                          ? `Completed in ${step.duration}`
                          : step.status === 'running'
                          ? 'Running...'
                          : 'Waiting...'}
                      </p>
                    </div>
                    <div className="text-sm text-gray-500 dark:text-gray-400">{step.duration}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
                <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-red-500" />
                    {pauseMode ? 'Paused Error Panel' : 'Live Error Feed'}
                  </h2>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                    {pauseMode ? 'Stop on Error' : 'Continuous'}
                  </span>
                </div>
                <div className="p-6">
                  <div className="space-y-3 max-h-72 overflow-y-auto">
                    {visibleIssues.length === 0 ? (
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        No errors detected yet.
                      </p>
                    ) : (
                      visibleIssues.map((err) => (
                        <div
                          key={err.id}
                          className={`p-3 rounded-lg border-l-4 ${
                            err.severity === 'error'
                              ? 'border-red-500 bg-red-50 dark:bg-red-900/20'
                              : 'border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20'
                          }`}
                        >
                          <div className="flex items-start justify-between mb-1">
                            <span
                              className={`text-xs font-semibold uppercase ${
                                err.severity === 'error'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-yellow-700 dark:text-yellow-400'
                              }`}
                            >
                              {err.severity}
                            </span>
                            <span className="text-xs text-gray-500 dark:text-gray-400">
                              Line {err.line || 1}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">
                            {err.message}
                          </p>
                          <p className="text-xs text-gray-600 dark:text-gray-400">
                            {err.tool} • {err.file || projectName}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleOpenChatbotWithError(err)}
                            className="mt-2 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
                          >
                            Ask AI about this error
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-6">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Summary Counters</h2>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20">
                    <p className="text-2xl font-semibold text-red-600 dark:text-red-400">{errorCount}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">Errors</p>
                  </div>
                  <div className="p-3 rounded-lg bg-yellow-50 dark:bg-yellow-900/20">
                    <p className="text-2xl font-semibold text-yellow-600 dark:text-yellow-400">{warningCount}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">Warnings</p>
                  </div>
                  <div className="p-3 rounded-lg bg-teal-50 dark:bg-teal-900/20">
                    <p className="text-2xl font-semibold text-teal-600 dark:text-teal-400">{skippedIds.length}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">Skipped</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {activePauseError && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-md w-full border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center justify-center w-14 h-14 bg-red-100 dark:bg-red-900/30 rounded-full mx-auto mb-4">
              <XCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
            </div>
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white text-center mb-2">
              TEST PAUSED ON ERROR
            </h3>
            <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-red-900 dark:text-red-100 mb-1">
                {activePauseError.message}
              </p>
              <p className="text-xs text-red-700 dark:text-red-300">
                {activePauseError.tool} • {activePauseError.file || projectName}:{activePauseError.line || 1}
              </p>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleOpenChatbotWithError(activePauseError)}
                className="w-full py-3 px-4 bg-gradient-to-r from-teal-500 to-blue-500 hover:from-teal-600 hover:to-blue-600 text-white rounded-lg font-medium transition-all flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                Open Chatbot With This Error
              </button>
              <button
                type="button"
                onClick={handleSkipAndContinue}
                className="w-full py-3 px-4 border-2 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-medium hover:border-teal-500 transition-all flex items-center justify-center gap-2"
              >
                <PlayCircle className="w-4 h-4" />
                Skip and Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
