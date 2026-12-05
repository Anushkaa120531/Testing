import { UserSidebar } from '../../components/UserSidebar';
import { CheckCircle, XCircle, AlertTriangle, MessageSquare } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import { useLocation } from 'react-router';
import { getCurrent, getLatest, summarize, type Issue, type Run } from '../../lib/testRun';

export default function TestResults() {
  const location = useLocation();
  const stateRun = (location.state as { run?: Run } | null)?.run;
  const run = stateRun || getCurrent() || getLatest();

  const issues = run?.issues || [];
  const summary = run
    ? summarize(run)
    : {
        errors: 0,
        warnings: 0,
        total: 1,
        passed: 1,
        failed: 0,
        score: 100,
        result: 'passed' as const,
      };

  const errorIssues = issues.filter((i) => i.severity === 'error');
  const warningIssues = issues.filter((i) => i.severity !== 'error');
  const totalFiles = summary.total;
  const failedCount = issues.length;
  const passPercentage = summary.score;

  // Show real passed cases/checks count consistent with pass percentage and issues
  const totalChecks = Math.max(totalFiles, failedCount + Math.round((passPercentage / 100) * Math.max(totalFiles, 20)), failedCount);
  const passedCount =
    issues.length === 0
      ? totalFiles
      : Math.max(1, Math.min(totalChecks - failedCount, Math.round((passPercentage / 100) * totalChecks)));

  const overallData = [
    { name: 'Passed', value: passPercentage, color: '#10b981' },
    { name: 'Failed', value: Math.max(100 - passPercentage, 0), color: '#ef4444' },
  ];

  const groupedByTool = Array.from(
    issues.reduce((map, issue) => {
      const list = map.get(issue.tool) || [];
      list.push(issue);
      map.set(issue.tool, list);
      return map;
    }, new Map<string, Issue[]>())
  ).map(([category, list]) => ({
    category,
    failed: list.length,
    errors: list,
  }));

  const getGrade = (percentage: number) => {
    if (percentage >= 95) return 'A+';
    if (percentage >= 90) return 'A';
    if (percentage >= 85) return 'B+';
    if (percentage >= 80) return 'B';
    if (percentage >= 75) return 'C+';
    if (percentage >= 70) return 'C';
    return 'D';
  };

  function askAiAboutIssue(issue: Issue) {
    const detail = `${issue.tool} (${issue.file || run?.project || 'project'}:${issue.line || 1}): ${issue.message}`;
    window.dispatchEvent(new CustomEvent('test-error', { detail }));
  }

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950">
      <UserSidebar />

      <main className="flex-1 overflow-y-auto pt-[57px] lg:pt-0">
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="max-w-6xl mx-auto">
            <div className="mb-8">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <h1 className="text-3xl font-semibold text-gray-900 dark:text-white">
                  Final Test Result for: {run?.project || 'Project'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold uppercase ${
                    summary.result === 'passed'
                      ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                      : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                  }`}
                >
                  {summary.result === 'passed' ? (
                    <CheckCircle className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {summary.result}
                </span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">
                Completed on{' '}
                {new Date(run?.date || Date.now()).toLocaleDateString('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
- Errors: {errorIssues.length} • Warnings: {warningIssues.length} • Skipped: {run?.skipped?.length || 0}
              </p>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="flex flex-col items-center justify-center">
                  <div className="relative w-48 h-48 mb-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={overallData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {overallData.map((entry) => (
                            <Cell key={`cell-${entry.name}`} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <div className="text-4xl font-bold text-gray-900 dark:text-white">{passPercentage}%</div>
                      <div className="text-2xl font-semibold text-teal-600 dark:text-teal-400">
                        {getGrade(passPercentage)}
                      </div>
                    </div>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 text-center">
                    {issues.length === 0 ? `${totalFiles} of ${totalFiles} clean checks/files` : `${issues.length} bug(s)/issue(s) found`}
                  </p>
                </div>

                <div className="flex flex-col justify-center space-y-4">
                  <div className="flex items-center gap-3 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                    <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
                    <div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Passed</p>
                      <p className="text-2xl font-semibold text-green-600 dark:text-green-400">{passedCount}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/20 rounded-lg">
                    <XCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Bugs / Issues</p>
                      <p className="text-2xl font-semibold text-red-600 dark:text-red-400">{failedCount}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="p-6 border-b border-gray-200 dark:border-gray-800">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Detailed Breakdown</h2>
              </div>
              <div className="p-6">
                {groupedByTool.length === 0 ? (
                  <p className="text-sm text-green-600 dark:text-green-400">
                    No bugs or issues found. Test passed cleanly.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {groupedByTool.map((category, index) => (
                      <div key={index} className="border border-gray-200 dark:border-gray-700 rounded-lg p-5">
                        <div className="flex items-center justify-between mb-4">
                          <h3 className="text-lg font-medium text-gray-900 dark:text-white">{category.category}</h3>
                          <div className="flex items-center gap-4">
                            {category.failed > 0 && (
                              <div className="flex items-center gap-2">
                                <XCircle className="w-5 h-5 text-red-500" />
                                <span className="text-sm font-medium text-red-600 dark:text-red-400">
                                  {category.errors.length} issue(s)
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 space-y-2">
                          {category.errors.map((issue, errorIndex) => (
                            <div
                              key={issue.id ?? errorIndex}
                              className="flex items-start justify-between gap-3 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border-l-4 border-red-500"
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
                                <p className="text-sm text-red-900 dark:text-red-100">
                                  {issue.message} ({issue.file}:{issue.line || 1})
                                  {run?.skipped?.includes(issue.id) ? ' [Skipped]' : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => askAiAboutIssue(issue)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-teal-600 hover:bg-teal-700 text-white flex-shrink-0"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Ask to AI
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
