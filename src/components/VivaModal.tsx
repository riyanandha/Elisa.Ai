import React, { useState } from "react";
import { X, GraduationCap, CheckCircle2 } from "lucide-react";
import { VIVA_QUESTIONS } from "../data/projectData";

interface VivaModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VivaModal: React.FC<VivaModalProps> = ({ isOpen, onClose }) => {
  const [selectedViva, setSelectedViva] = useState<string>(VIVA_QUESTIONS[0].id);

  if (!isOpen) return null;

  const currentQ = VIVA_QUESTIONS.find((q) => q.id === selectedViva) || VIVA_QUESTIONS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs animate-fadeIn font-['Space_Grotesk']">
      <div className="bg-[#ececec] w-full max-w-4xl h-[85vh] max-h-[750px] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.2)] flex flex-col overflow-hidden border border-stone-300">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-800 flex items-center justify-between bg-[#242026] text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#e581a2] text-white rounded-xl shadow-xs">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Diploma Minor Project Viva Preparation Guide</h2>
              <p className="text-xs text-[#ffb4c8] font-light">
                Simple, high-scoring answers to explain Elisa.ai to your external examiners
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Question List Sidebar */}
          <div className="w-72 sm:w-80 border-r border-stone-300 bg-white/70 p-3 overflow-y-auto space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-stone-400 px-2 py-1">
              Examiner Questions
            </p>
            {VIVA_QUESTIONS.map((item, index) => (
              <button
                key={item.id}
                onClick={() => setSelectedViva(item.id)}
                className={`w-full text-left p-3 rounded-xl text-xs transition cursor-pointer flex items-start gap-2.5 ${
                  selectedViva === item.id
                    ? "bg-[#e581a2] text-white shadow-xs font-semibold"
                    : "text-stone-700 bg-white hover:bg-[#fdf5f8] border border-stone-300/70"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${
                    selectedViva === item.id ? "bg-[#b34065] text-white" : "bg-[#fce3ec] text-[#b34065]"
                  }`}
                >
                  {index + 1}
                </span>
                <div className="space-y-0.5 truncate">
                  <span className="block truncate font-medium">{item.question}</span>
                  <span
                    className={`text-[10px] block font-light ${
                      selectedViva === item.id ? "text-white/80" : "text-stone-400"
                    }`}
                  >
                    {item.topic}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Active Question & Answer Details */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-white">
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#b34065] bg-[#fce3ec] px-3 py-1 rounded border border-[#f5b8cc] inline-block">
                Topic: {currentQ.topic}
              </span>
              <h3 className="text-xl font-bold text-stone-900 leading-snug">
                {currentQ.question}
              </h3>
            </div>

            {/* In Plain English / How to speak to examiner */}
            <div className="p-5 rounded-2xl bg-[#fdfaf5] border border-amber-200/70 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                <span>How to Answer the Examiner in 20 Seconds:</span>
              </div>
              <p className="text-stone-800 text-sm leading-relaxed font-normal">
                "{currentQ.simpleAnswer}"
              </p>
            </div>

            {/* Key Technical Points */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-widest text-stone-500">
                Key Points to Mention:
              </h4>
              <div className="space-y-2">
                {currentQ.keyPoints.map((point, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-[#ececec] border border-stone-300 text-stone-800 text-xs flex items-start gap-2"
                  >
                    <span className="text-[#e581a2] font-bold">•</span>
                    <span>{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-stone-300 bg-[#ececec] flex items-center justify-between text-xs text-stone-500">
          <p className="font-light">
            🎓 Good luck with your Diploma presentation and viva examination!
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
