import { useState, useEffect, useCallback } from 'react';
import { AdminSidebar } from '../../components/AdminSidebar';
import { Users, FileCheck, TrendingUp, TrendingDown } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useUser } from '../../contexts/UserContext';
import { getRuns, summarize } from '../../lib/testRun';

type DayActivity = {
  day: string;
  tests: number;
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function AdminDashboard() {
  const { registeredUsers } = useUser();
  const [filesTested, setFilesTested] = useState(0);
  const [passRate, setPassRate] = useState<number | null>(null);
  const [failRate, setFailRate] = useState<number | null>(null);
  const [activityData, setActivityData] = useState<DayActivity[]>(
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({ day, tests: 0 }))
  );

  const uniqueEmailsCount = new Set(
    registeredUsers.map((u) => u.email.trim().toLowerCase()).filter(Boolean)
  ).size;

  const refreshAdminStats = useCallback(() => {
    const runs = getRuns();

    const totalTestedFiles = runs.reduce(
      (sum, run) => sum + Math.max(run.totalFiles || 1, 1),
      0
    );
    setFilesTested(totalTestedFiles);

    if (runs.length > 0) {
      const passedRuns = runs.filter((run) => summarize(run).result === 'passed').length;
      const computedPassRate = Math.round((passedRuns / runs.length) * 1000) / 10;
      const computedFailRate = Math.round((100 - computedPassRate) * 10) / 10;
      setPassRate(computedPassRate);
      setFailRate(computedFailRate);
    } else {
      setPassRate(null);
      setFailRate(null);
    }

    const dayCounts = new Map<string, number>([
      ['Mon', 0],
      ['Tue', 0],
      ['Wed', 0],
      ['Thu', 0],
      ['Fri', 0],
      ['Sat', 0],
      ['Sun', 0],
    ]);

    for (const run of runs) {
      const parsedDate = new Date(run.date || Date.now());
      const dayLabel = WEEKDAYS[parsedDate.getDay()] || 'Mon';
      const filesInRun = Math.max(run.totalFiles || 1, 1);
      dayCounts.set(dayLabel, (dayCounts.get(dayLabel) || 0) + filesInRun);
    }

    setActivityData(
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({
        day,
        tests: dayCounts.get(day) || 0,
      }))
    );
  }, []);

  useEffect(() => {
    refreshAdminStats();
    window.addEventListener('focus', refreshAdminStats);
    window.addEventListener('storage', refreshAdminStats);
    return () => {
      window.removeEventListener('focus', refreshAdminStats);
      window.removeEventListener('storage', refreshAdminStats);
    };
  }, [refreshAdminStats]);

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950">
      <AdminSidebar />

      <main className="flex-1 overflow-y-auto pt-[57px] lg:pt-0">
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="mb-8">
            <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-2">
              Welcome, Admin User! 👋
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              Platform overview and system monitoring
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <div className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Total Users</p>
                  <p className="text-3xl font-semibold text-gray-900 dark:text-white">
                    {uniqueEmailsCount}
                  </p>
                </div>
                <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/30 rounded-lg flex items-center justify-center">
                  <Users className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Files Tested</p>
                  <p className="text-3xl font-semibold text-gray-900 dark:text-white">
                    {filesTested}
                  </p>
                </div>
                <div className="w-12 h-12 bg-teal-100 dark:bg-teal-900/30 rounded-lg flex items-center justify-center">
                  <FileCheck className="w-6 h-6 text-teal-600 dark:text-teal-400" />
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Overall Pass Rate</p>
                  <p className="text-3xl font-semibold text-green-600 dark:text-green-400">
                    {passRate !== null ? `${passRate}%` : '--'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    From real test runs
                  </p>
                </div>
                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-green-600 dark:text-green-400" />
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Overall Fail Rate</p>
                  <p className="text-3xl font-semibold text-red-600 dark:text-red-400">
                    {failRate !== null ? `${failRate}%` : '--'}
                  </p>
                </div>
                <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-lg flex items-center justify-center">
                  <TrendingDown className="w-6 h-6 text-red-600 dark:text-red-400" />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-6">
              Testing Activity (Last 7 Days)
            </h2>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.2} />
                  <XAxis dataKey="day" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1f2937',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#fff',
                    }}
                  />
                  <Bar dataKey="tests" fill="#14b8a6" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
