import React, { useState, useMemo } from "react";
import {
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Edit2,
  Check,
  X,
  Clock,
  ChevronLeft,
  Calendar,
  AlertCircle,
  LogOut,
} from "lucide-react";
import { ChatSession, BasicProfile } from "../types";

interface HistorySidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, newTitle: string) => void;
  onClearAllSessions: () => void;
  userEmail?: string | null;
  userName?: string | null;
  userProfile?: BasicProfile | null;
  onSwitchProfile?: () => void;
}

export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  isOpen,
  onToggle,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onRenameSession,
  onClearAllSessions,
  userEmail,
  userName,
  userProfile,
  onSwitchProfile,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Group sessions by relative date and filter by search query
  const groupedSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = sessions.filter((s) => {
      if (!s || typeof s !== "object" || !s.id) return false;
      if (!query) return true;
      const titleMatch = typeof s.title === "string" && s.title.toLowerCase().includes(query);
      const contentMatch = Array.isArray(s.messages)
        ? s.messages.some((m) => typeof m?.content === "string" && m.content.toLowerCase().includes(query))
        : false;
      return titleMatch || contentMatch;
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOf7Days = startOfToday - 7 * 24 * 60 * 60 * 1000;

    const today: ChatSession[] = [];
    const yesterday: ChatSession[] = [];
    const last7Days: ChatSession[] = [];
    const older: ChatSession[] = [];

    filtered.forEach((s) => {
      const rawTime = s.updatedAt || s.createdAt || 0;
      const time = typeof rawTime === "number" ? rawTime : new Date(rawTime).getTime() || 0;
      if (time >= startOfToday) {
        today.push(s);
      } else if (time >= startOfYesterday) {
        yesterday.push(s);
      } else if (time >= startOf7Days) {
        last7Days.push(s);
      } else {
        older.push(s);
      }
    });

    const groups: { label: string; items: ChatSession[] }[] = [];
    if (today.length > 0) groups.push({ label: "Today", items: today });
    if (yesterday.length > 0) groups.push({ label: "Yesterday", items: yesterday });
    if (last7Days.length > 0) groups.push({ label: "Previous 7 Days", items: last7Days });
    if (older.length > 0) groups.push({ label: "Older Discussions", items: older });

    return groups;
  }, [sessions, searchQuery]);

  const handleStartRename = (e: React.MouseEvent, session: ChatSession) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditTitle(session.title || "");
  };

  const handleSaveRename = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (editTitle.trim()) {
      onRenameSession(sessionId, editTitle.trim());
    }
    setEditingSessionId(null);
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(null);
  };

  const handleConfirmDelete = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    onDeleteSession(sessionId);
    setDeleteConfirmId(null);
  };

  const handleStartDelete = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setDeleteConfirmId(sessionId);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onToggle}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-30 lg:hidden"
        />
      )}

      {/* Sidebar Drawer */}
      <aside
        className={`fixed lg:static top-0 bottom-0 left-0 z-40 w-72 sm:w-80 bg-[#fdfbf7] border-r border-[#dfcfb9] flex flex-col transition-all duration-300 ease-in-out font-['Space_Grotesk'] ${
          isOpen ? "translate-x-0" : "-translate-x-full lg:-ml-80"
        }`}
      >
        {/* Sidebar Header */}
        <div className="p-4 border-b border-[#dfcfb9] flex items-center justify-between bg-[#f5ebd9]/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#8c5836] to-[#b88661] flex items-center justify-center text-white font-bold text-xs shadow-xs border border-[#dfcfb9]">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#38281d]">Conversations</h2>
              <p className="text-[11px] text-[#7a6b5d]">Saved chat history</p>
            </div>
          </div>
          <button
            onClick={onToggle}
            className="p-1.5 rounded-lg text-[#7a6b5d] hover:text-[#38281d] hover:bg-[#f5ebd9] transition cursor-pointer"
            aria-label="Close sidebar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Action: New Chat Button */}
        <div className="p-3 border-b border-[#dfcfb9]">
          <button
            onClick={onNewChat}
            className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#8c5836] via-[#7d4c2b] to-[#60351a] hover:from-[#7a4929] hover:to-[#552e16] text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm shadow-[#8c5836]/20 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-3 py-2 border-b border-[#dfcfb9]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#7a6b5d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border border-[#dfcfb9] bg-white focus:outline-none focus:ring-1 focus:ring-[#8c5836] text-[#38281d] placeholder:text-[#7a6b5d]/60"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-2 text-[#7a6b5d] hover:text-[#38281d]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          {groupedSessions.length === 0 ? (
            <div className="text-center py-10 text-[#7a6b5d]">
              <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40 text-[#8c5836]" />
              <p className="font-semibold text-xs text-[#38281d]">
                {searchQuery ? "No matching conversations" : "No conversation history"}
              </p>
              <p className="text-[11px] mt-0.5 text-[#7a6b5d]">
                {searchQuery ? "Try a different search keyword" : "Start a new chat to begin"}
              </p>
            </div>
          ) : (
            groupedSessions.map((group) => (
              <div key={group.label} className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#8c5836] px-2 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  <span>{group.label}</span>
                </div>

                <div className="space-y-1">
                  {group.items.map((session) => {
                    const isActive = session.id === activeSessionId;
                    const isEditing = session.id === editingSessionId;
                    const isDeleting = session.id === deleteConfirmId;

                    return (
                      <div
                        key={session.id}
                        onClick={() => !isEditing && onSelectSession(session.id)}
                        className={`group relative rounded-xl p-2.5 transition flex items-center justify-between cursor-pointer border ${
                          isActive
                            ? "bg-[#f5ebd9] border-[#8c5836] text-[#593318] font-semibold shadow-2xs"
                            : "border-transparent hover:bg-[#f5ebd9]/50 text-[#38281d]"
                        }`}
                      >
                        {isDeleting ? (
                          <div className="flex items-center justify-between w-full p-1 bg-red-50 rounded-lg text-red-700">
                            <span className="text-[11px] font-bold">Delete chat?</span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => handleConfirmDelete(e, session.id)}
                                className="px-2 py-0.5 bg-red-600 text-white rounded font-bold text-[10px]"
                              >
                                Yes
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteConfirmId(null);
                                }}
                                className="px-2 py-0.5 bg-stone-200 text-stone-800 rounded text-[10px]"
                              >
                                No
                              </button>
                            </div>
                          </div>
                        ) : isEditing ? (
                          <div className="flex items-center gap-1 w-full" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveRename(e as any, session.id);
                                if (e.key === "Escape") handleCancelRename(e as any);
                              }}
                              autoFocus
                              className="flex-1 bg-white text-xs px-2 py-1 rounded border border-[#8c5836] focus:outline-none text-[#38281d]"
                            />
                            <button
                              onClick={(e) => handleSaveRename(e, session.id)}
                              className="p-1 hover:bg-[#dfcfb9] rounded text-emerald-600 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={handleCancelRename}
                              className="p-1 hover:bg-[#dfcfb9] rounded text-[#7a6b5d] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0 pr-1">
                              <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-[#8c5836]" : "text-[#7a6b5d]"}`} />
                              <span className="truncate text-xs">{session.title || "Untitled Discussion"}</span>
                            </div>

                            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                              <button
                                onClick={(e) => handleStartRename(e, session)}
                                className="p-1 hover:bg-[#dfcfb9] rounded text-[#7a6b5d] hover:text-[#38281d] cursor-pointer"
                                title="Rename"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                onClick={(e) => handleStartDelete(e, session.id)}
                                className="p-1 hover:bg-red-100 rounded text-[#7a6b5d] hover:text-red-600 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[#dfcfb9] bg-[#f5ebd9]/40 space-y-2">
          {sessions.length > 0 && (
            <div>
              {showClearConfirm ? (
                <div className="p-2 bg-red-50 border border-red-200 rounded-xl space-y-1.5 text-center">
                  <div className="flex items-center justify-center gap-1 text-red-700 text-xs font-bold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Clear all chats?</span>
                  </div>
                  <div className="flex justify-center gap-2">
                    <button
                      onClick={() => {
                        onClearAllSessions();
                        setShowClearConfirm(false);
                      }}
                      className="px-3 py-1 bg-red-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Clear All
                    </button>
                    <button
                      onClick={() => setShowClearConfirm(false)}
                      className="px-3 py-1 bg-stone-200 text-stone-700 rounded-lg text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setShowClearConfirm(true)}
                  className="w-full py-1.5 px-3 rounded-xl border border-[#dfcfb9] hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-[#7a6b5d] text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All Conversations</span>
                </button>
              )}
            </div>
          )}

          {/* User badge */}
          {userProfile ? (
            <div className="px-2.5 py-2 rounded-xl bg-white border border-[#dfcfb9] flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#8c5836] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {userProfile.firstName.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-[#38281d] truncate">{userProfile.fullName}</div>
                <div className="text-[10px] text-[#7a6b5d] truncate">{userProfile.city}</div>
              </div>
              {onSwitchProfile && (
                <button
                  type="button"
                  onClick={onSwitchProfile}
                  title="Switch User"
                  className="p-1.5 rounded-lg text-[#7a6b5d] hover:text-[#8c5836] hover:bg-[#f5ebd9] transition cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : userEmail ? (
            <div className="px-2 py-1.5 rounded-xl bg-white border border-[#dfcfb9] flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#8c5836] text-white flex items-center justify-center text-xs font-bold">
                {(userName || userEmail).charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-[#38281d] truncate">{userName || userEmail}</div>
                <div className="text-[10px] text-[#7a6b5d] truncate">{userEmail}</div>
              </div>
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
};
