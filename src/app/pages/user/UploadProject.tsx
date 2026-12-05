import { useState } from 'react';
import { UserSidebar } from '../../components/UserSidebar';
import { Upload, FileCode, CheckCircle, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router';

type DetectedTool = {
  id: string;
  name: string;
  description: string;
};

type AnalyzeResponse = {
  technologies?: string[];
  tools?: DetectedTool[];
  fileCount?: number;
  codeFiles?: number;
  error?: string;
};

const TECH_COLORS: Record<string, string> = {
  Python: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300',
  JavaScript: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300',
  TypeScript: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300',
  React: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  Jest: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300',
};

export default function UploadProject() {
  const navigate = useNavigate();
  const [uploadStep, setUploadStep] = useState<'upload' | 'analyzing' | 'configure'>('upload');
  const [technologies, setTechnologies] = useState<string[]>([]);
  const [detectedTools, setDetectedTools] = useState<DetectedTool[]>([]);
  const [selectedTests, setSelectedTests] = useState<string[]>([]);
  const [liveErrorReporting, setLiveErrorReporting] = useState(true);
  const [pauseOnError, setPauseOnError] = useState(false);
  const [fileName, setFileName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isolated, setIsolated] = useState(false);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setSelectedFile(file);
    setRunError('');
    setUploadStep('analyzing');

    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/analyze', { method: 'POST', body: form });
      const data: AnalyzeResponse = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to analyze project file');

      const techs = Array.isArray(data.technologies) ? data.technologies : [];
      const tools = Array.isArray(data.tools) ? data.tools : [];
      setTechnologies(techs);
      setDetectedTools(tools);
      setSelectedTests(tools.map((t) => t.id));
      setUploadStep('configure');
    } catch (err) {
      setRunError((err as Error).message);
      setTechnologies([]);
      setDetectedTools([]);
      setSelectedTests([]);
      setUploadStep('configure');
    }
  };

  const toggleTest = (testId: string) => {
    setSelectedTests((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
    );
  };

  const handleLiveErrorReportingToggle = () => {
    const next = !liveErrorReporting;
    setLiveErrorReporting(next);
    if (next) setPauseOnError(false);
    else if (!pauseOnError) setPauseOnError(true);
  };

  const handlePauseOnErrorToggle = () => {
    const next = !pauseOnError;
    setPauseOnError(next);
    if (next) setLiveErrorReporting(false);
    else if (!liveErrorReporting) setLiveErrorReporting(true);
  };

  const handleStartTesting = async () => {
    setRunning(true);
    setRunError('');
    let sandboxResult: unknown = null;

    if (isolated && selectedFile) {
      try {
        const form = new FormData();
        form.append('file', selectedFile);
        form.append('isolated', 'true');
        const res = await fetch('/api/run', { method: 'POST', body: form });
        sandboxResult = await res.json();
        if (!res.ok) throw new Error((sandboxResult as { error?: string }).error || 'Sandbox run failed');
      } catch (err) {
        setRunError((err as Error).message);
        setRunning(false);
        return;
      }
    }

    let uploadedDataUrl: string | undefined;
    let uploadedSize = 0;
    if (selectedFile && selectedFile.size <= 4 * 1024 * 1024) {
      uploadedSize = selectedFile.size;
      uploadedDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read uploaded file'));
        reader.readAsDataURL(selectedFile);
      });
    }

    setRunning(false);
    const projectId = encodeURIComponent((fileName || 'project').replace(/\.[^.]+$/, ''));
    navigate(`/user/monitor/${projectId}`, {
      state: {
        projectName: fileName || 'Uploaded Project',
        fileName,
        uploadedDataUrl,
        uploadedSize,
        technologies,
        detectedTools,
        selectedTests,
        liveErrorReporting,
        pauseOnError,
        isolated,
        sandboxResult,
      },
    });
  };

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950">
      <UserSidebar />

      <main className="flex-1 overflow-y-auto pt-[57px] lg:pt-0">
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="max-w-4xl mx-auto">
            <div className="mb-8">
              <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-2">
                Project Upload & Setup
              </h1>
              <p className="text-gray-600 dark:text-gray-400">
                Upload your project files and configure testing preferences
              </p>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-full bg-teal-500 text-white flex items-center justify-center font-semibold">
                  1
                </div>
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Upload Project Files</h2>
              </div>

              <div className="relative">
                <input
                  type="file"
                  id="file-upload"
                  className="sr-only"
                  onChange={handleFileUpload}
                  accept=".zip,.py,.js,.mjs,.cjs,.jsx,.ts,.tsx,.json,.html,.css"
                />
                <label
                  htmlFor="file-upload"
                  className="flex flex-col items-center justify-center w-full h-64 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl cursor-pointer bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 transition-colors"
                >
                  {fileName ? (
                    <div className="flex flex-col items-center">
                      <CheckCircle className="w-16 h-16 text-green-500 mb-4" />
                      <p className="text-lg font-medium text-gray-900 dark:text-white mb-1">{fileName}</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Click to change file</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <Upload className="w-16 h-16 text-gray-400 mb-4" />
                      <p className="text-lg font-medium text-gray-900 dark:text-white mb-1">
                        Drop your project files here
                      </p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        or click to browse
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                        Supports .zip and source code files (.py, .js, .jsx, .ts, .tsx, ...)
                      </p>
                    </div>
                  )}
                </label>
              </div>
            </div>

            {uploadStep === 'analyzing' && (
              <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 rounded-full bg-teal-500 text-white flex items-center justify-center font-semibold">
                    2
                  </div>
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Analyzing Project Structure</h2>
                </div>

                <div className="flex flex-col items-center justify-center py-12">
                  <Loader2 className="w-12 h-12 text-teal-500 animate-spin mb-4" />
                  <p className="text-lg text-gray-900 dark:text-white mb-2">Scanning file contents and languages...</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Detecting languages and available testing tools</p>
                </div>
              </div>
            )}

            {uploadStep === 'configure' && (
              <>
                <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 rounded-full bg-teal-500 text-white flex items-center justify-center font-semibold">
                      2
                    </div>
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Detected Technologies</h2>
                  </div>

                  {technologies.length > 0 ? (
                    <div className="flex flex-wrap gap-3">
                      {technologies.map((tech) => (
                        <span
                          key={tech}
                          className={`px-4 py-2 rounded-lg font-medium ${
                            TECH_COLORS[tech] || 'bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300'
                          }`}
                        >
                          <FileCode className="w-4 h-4 inline mr-2" />
                          {tech}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      No supported source languages detected in this file.
                    </p>
                  )}
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 rounded-full bg-teal-500 text-white flex items-center justify-center font-semibold">
                      3
                    </div>
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Select Testing Tools</h2>
                  </div>

                  {detectedTools.length > 0 ? (
                    <div className="space-y-3">
                      {detectedTools.map((tool) => (
                        <div
                          key={tool.id}
                          className={`p-4 rounded-lg border-2 transition-all cursor-pointer ${
                            selectedTests.includes(tool.id)
                              ? 'border-teal-500 bg-teal-50 dark:bg-teal-900/20'
                              : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                          }`}
                          onClick={() => toggleTest(tool.id)}
                        >
                          <div className="flex items-start gap-4">
                            <input
                              type="checkbox"
                              checked={selectedTests.includes(tool.id)}
                              onChange={() => {}}
                              className="mt-1 w-5 h-5 text-teal-500 rounded"
                            />
                            <div className="flex-1">
                              <h3 className="font-medium text-gray-900 dark:text-white mb-1">{tool.name}</h3>
                              <p className="text-sm text-gray-600 dark:text-gray-400">{tool.description}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      No matching testing tools for the uploaded file.
                    </p>
                  )}
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8 mb-6">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 rounded-full bg-teal-500 text-white flex items-center justify-center font-semibold">
                      4
                    </div>
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Testing Preferences</h2>
                  </div>

                  <div className="space-y-6">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="font-medium text-gray-900 dark:text-white mb-1">Live Error Reporting</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          Receive and view errors in real-time in the side panel as tests run
                        </p>
                        {liveErrorReporting && (
                          <p className="text-xs text-teal-600 dark:text-teal-400 mt-1">
                            ✓ Active - Errors will stream to the side panel without pausing
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleLiveErrorReportingToggle}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          liveErrorReporting ? 'bg-teal-500' : 'bg-gray-300 dark:bg-gray-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            liveErrorReporting ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="font-medium text-gray-900 dark:text-white mb-1">Pause on Error</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          Pause on each error, open chatbot with the error if clicked, or Skip and Continue
                        </p>
                        {pauseOnError && (
                          <p className="text-xs text-teal-600 dark:text-teal-400 mt-1">
                            ✓ Active - Will pause on errors for chatbot inspection or skip
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handlePauseOnErrorToggle}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          pauseOnError ? 'bg-teal-500' : 'bg-gray-300 dark:bg-gray-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            pauseOnError ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="font-medium text-gray-900 dark:text-white mb-1">Run in isolated sandbox (Docker)</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          No internet, so your file data cannot leak
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={isolated}
                        onChange={(e) => setIsolated(e.target.checked)}
                        className="mt-1 h-5 w-5 accent-teal-500"
                      />
                    </div>
                  </div>
                </div>

                {runError && <p className="text-sm text-red-500 mb-3">{runError}</p>}
                <button
                  type="button"
                  onClick={handleStartTesting}
                  disabled={running || !selectedFile}
                  className="w-full py-4 px-6 bg-gradient-to-r from-teal-500 to-blue-500 hover:from-teal-600 hover:to-blue-600 disabled:opacity-50 text-white rounded-lg font-medium text-lg transition-all transform hover:scale-[1.02] shadow-lg"
                >
                  {running ? 'Starting...' : 'Start Testing'}
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
