import React, { useState } from "react";
import { X, Copy, Check, FileCode, ArrowRight } from "lucide-react";
import { PROJECT_FILES, STEP_BY_STEP_GUIDE } from "../data/projectData";
import { ProjectFile } from "../types";

interface ProjectHubModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProjectHubModal: React.FC<ProjectHubModalProps> = ({ isOpen, onClose }) => {
  const [selectedFile, setSelectedFile] = useState<ProjectFile>(PROJECT_FILES[0]);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"step-by-step" | "files">("step-by-step");

  if (!isOpen) return null;

  const handleCopyCode = (file: ProjectFile) => {
    navigator.clipboard.writeText(file.content);
    setCopiedPath(file.path);
    setTimeout(() => setCopiedPath(null), 2000);
  };

  const handleCopyCmd = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs animate-fadeIn font-['Space_Grotesk']">
      <div className="bg-[#ececec] w-full max-w-5xl h-[90vh] max-h-[850px] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.2)] flex flex-col overflow-hidden border border-stone-300">
        
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-stone-300 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#fce3ec] text-[#e581a2] rounded-xl border border-[#f5b8cc]">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-900">Elisa.ai Project Workspace</h2>
              <p className="text-xs text-stone-500 font-light">
                Diploma Minor Project Starter Files & Step-by-Step Terminal Guide
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-stone-200/80 p-1 rounded-xl text-xs font-semibold">
              <button
                onClick={() => setActiveTab("step-by-step")}
                className={`px-3.5 py-1.5 rounded-lg transition uppercase tracking-wider text-[11px] ${
                  activeTab === "step-by-step"
                    ? "bg-white text-[#c7557a] shadow-xs font-bold"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                1. Step-by-Step Setup
              </button>
              <button
                onClick={() => setActiveTab("files")}
                className={`px-3.5 py-1.5 rounded-lg transition uppercase tracking-wider text-[11px] ${
                  activeTab === "files"
                    ? "bg-white text-[#c7557a] shadow-xs font-bold"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                2. Project Source Files
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200 transition ml-2 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab 1: Step by Step Guidance */}
        {activeTab === "step-by-step" && (
          <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#ececec]">
            {/* Current Status Box */}
            <div className="p-5 rounded-2xl bg-[#242026] text-white shadow-md border border-stone-800 relative overflow-hidden">
              <div className="space-y-1 relative z-10">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#e581a2] animate-ping"></span>
                  <h3 className="font-bold text-xs tracking-wider uppercase text-[#ffb4c8]">Your Current Status</h3>
                </div>
                <p className="text-xs text-stone-300 font-light">
                  You have Python installed and your virtual environment <code className="bg-stone-900 px-1.5 py-0.5 rounded text-[#ffb4c8] font-mono">(venv)</code> activated in VS Code!
                </p>
                <div className="mt-3 p-3 bg-stone-950 rounded-xl font-mono text-xs text-[#fce3ec] flex items-center justify-between border border-stone-800">
                  <span>(venv) PS C:\Users\Asus\Desktop\ELISA.ai&gt;</span>
                  <span className="text-stone-400 text-[11px]">Ready for Next Step</span>
                </div>
              </div>
            </div>

            {/* Stepper Cards */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-widest text-stone-500">
                Execute Steps in VS Code on Windows:
              </h4>

              {STEP_BY_STEP_GUIDE.map((item) => (
                <div
                  key={item.step}
                  className={`p-5 rounded-2xl border transition-all ${
                    item.step === 1
                      ? "bg-white border-[#e581a2]/60 shadow-[0_4px_20px_rgba(229,129,162,0.15)] ring-2 ring-[#e581a2]/15"
                      : "bg-white/90 border-stone-300/80 shadow-xs hover:border-stone-400"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          item.step === 1
                            ? "bg-[#e581a2] text-white shadow-xs"
                            : "bg-stone-200 text-stone-700"
                        }`}
                      >
                        {item.step}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h5 className="text-sm font-bold text-stone-900">{item.title}</h5>
                          {item.step === 1 && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 bg-[#fce3ec] text-[#b34065] border border-[#f5b8cc] rounded">
                              Next Step to Run
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-600 font-light leading-relaxed">{item.desc}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        const target = PROJECT_FILES.find((f) => f.path === item.fileTarget);
                        if (target) {
                          setSelectedFile(target);
                          setActiveTab("files");
                        }
                      }}
                      className="text-xs font-semibold text-[#c7557a] hover:text-[#b34065] bg-[#fce3ec] hover:bg-[#fbd3e1] px-3.5 py-1.5 rounded-lg shrink-0 transition flex items-center gap-1 cursor-pointer border border-[#f5b8cc]"
                    >
                      <span>View {item.fileTarget}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Terminal Command Box */}
                  <div className="mt-3 bg-[#1e1b20] rounded-xl p-3 flex items-center justify-between text-xs font-mono text-[#f3ecde] border border-stone-800">
                    <code>{item.cmd}</code>
                    <button
                      onClick={() => handleCopyCmd(item.cmd)}
                      className="p-1 rounded text-stone-400 hover:text-white transition cursor-pointer"
                      title="Copy command"
                    >
                      {copiedCmd === item.cmd ? (
                        <span className="flex items-center gap-1 text-[#ffb4c8] text-[11px] font-sans">
                          <Check className="w-3 h-3" /> Copied
                        </span>
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 2: Project Files Browser */}
        {activeTab === "files" && (
          <div className="flex-1 flex overflow-hidden">
            {/* File List Sidebar */}
            <div className="w-72 border-r border-stone-300 bg-white/70 p-4 overflow-y-auto space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-widest text-stone-400 mb-2 px-2">
                Project Files
              </p>
              {PROJECT_FILES.map((file) => (
                <button
                  key={file.path}
                  onClick={() => setSelectedFile(file)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                    selectedFile.path === file.path
                      ? "bg-[#e581a2] text-white shadow-xs font-semibold"
                      : "text-stone-700 hover:bg-stone-200/80"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <FileCode className="w-4 h-4 shrink-0" />
                    <span className="truncate">{file.path}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Code Content Viewer */}
            <div className="flex-1 flex flex-col bg-[#1c191f] text-stone-100 overflow-hidden">
              {/* File Info Header */}
              <div className="px-5 py-3 border-b border-stone-800 flex items-center justify-between bg-[#141217]">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white font-mono">{selectedFile.path}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-stone-800 text-[#ffb4c8] font-semibold uppercase">
                      {selectedFile.language}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 font-light">{selectedFile.description}</p>
                </div>

                <button
                  onClick={() => handleCopyCode(selectedFile)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#e581a2] hover:bg-[#d8688d] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                >
                  {copiedPath === selectedFile.path ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy File Code</span>
                    </>
                  )}
                </button>
              </div>

              {/* Code Area */}
              <div className="flex-1 overflow-auto p-5 font-mono text-xs leading-relaxed text-stone-200 bg-[#1c191f]">
                <pre className="whitespace-pre">{selectedFile.content}</pre>
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-stone-300 bg-white flex items-center justify-between text-xs text-stone-500">
          <p className="font-light">
            💡 Tip: All files are structured according to the standard Flask project layout for your Diploma minor project.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold cursor-pointer transition text-xs uppercase tracking-wider"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
