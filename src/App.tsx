import React, { useState } from "react";
import { ChatInterface } from "./components/ChatInterface";
import { ProjectHubModal } from "./components/ProjectHubModal";
import { VivaModal } from "./components/VivaModal";

export default function App() {
  const [isProjectHubOpen, setIsProjectHubOpen] = useState(false);
  const [isVivaOpen, setIsVivaOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#ececec] flex flex-col justify-center items-center p-0 sm:p-4 font-['Space_Grotesk'] text-stone-900 selection:bg-[#fce3ec] selection:text-[#b34065]">
      
      {/* Main Elisa.ai Chatbot Application */}
      <ChatInterface
        onOpenProjectHub={() => setIsProjectHubOpen(true)}
        onOpenViva={() => setIsVivaOpen(true)}
      />

      {/* Interactive Project Hub & Windows Terminal Stepper */}
      <ProjectHubModal
        isOpen={isProjectHubOpen}
        onClose={() => setIsProjectHubOpen(false)}
      />

      {/* Viva Q&A Guide Modal */}
      <VivaModal
        isOpen={isVivaOpen}
        onClose={() => setIsVivaOpen(false)}
      />

    </div>
  );
}
