"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  Suspense,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { aiService, ChatMessage } from "@/services/aiService";
import { useAI } from "@/contexts/AIContext";

interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  context?: {
    type: "general" | "todo" | "productivity";
    todoId?: number;
  };
}

// ✅ Wraps all code that uses useSearchParams() inside Suspense boundary
function AIChatInner() {
  const router = useRouter();
  const searchParams = useSearchParams(); // ✅ now safe because inside Suspense
  const { isAIEnabled } = useAI();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("");
  const [chatType, setChatType] = useState<
    "general" | "todo-suggestions" | "productivity" | "help"
  >("general");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load saved sessions
  useEffect(() => {
    const saved = localStorage.getItem("ai-chat-sessions");
    if (saved) {
      const parsed = JSON.parse(saved);
      setSessions(parsed);
      if (parsed.length > 0) {
        const latest = parsed[0];
        setCurrentSessionId(latest.id);
        setMessages(latest.messages);
      } else createNewSession();
    } else createNewSession();
  }, []);

  // Load todos
  const { data: todos = [] } = useQuery({
    queryKey: ["todos"],
    queryFn: async () => {
      const cached = localStorage.getItem("todos");
      return cached ? JSON.parse(cached) : [];
    },
  });

  // Scroll to bottom on update
  const scrollToBottom = () =>
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  useEffect(() => scrollToBottom(), [messages, streamingMessage]);

  const saveSessions = useCallback((updated: ChatSession[]) => {
    localStorage.setItem("ai-chat-sessions", JSON.stringify(updated));
    setSessions(updated);
  }, []);

  const createNewSession = () => {
    const newSession: ChatSession = {
      id: `session-${Date.now()}`,
      title: "New Chat",
      messages: [
        {
          id: "welcome",
          role: "assistant",
          content:
            "Hi! I'm your AI assistant. I can help you with:\n\n• Creating and organizing todos\n• Productivity tips and strategies\n• Breaking down complex tasks\n• Time management advice\n• General task management\n\nHow can I help you today?",
          timestamp: Date.now(),
        },
      ],
      createdAt: Date.now(),
      context: { type: "general" },
    };

    setCurrentSessionId(newSession.id);
    setMessages(newSession.messages);
    saveSessions([newSession, ...sessions]);
  };

  const switchSession = (id: string) => {
    const session = sessions.find((s) => s.id === id);
    if (session) {
      setCurrentSessionId(id);
      setMessages(session.messages);
    }
  };

  const deleteSession = (id: string) => {
    const updated = sessions.filter((s) => s.id !== id);
    saveSessions(updated);
    if (id === currentSessionId)
      updated.length > 0 ? switchSession(updated[0].id) : createNewSession();
  };

  const updateSessionTitle = (id: string, title: string) => {
    const updated = sessions.map((s) =>
      s.id === id && s.title === "New Chat"
        ? { ...s, title: title.slice(0, 30) + (title.length > 30 ? "..." : "") }
        : s
    );
    saveSessions(updated);
  };

  const sendMessage = async (stream = false) => {
    if (!inputMessage.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: inputMessage,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInputMessage("");
    setIsLoading(true);

    if (messages.length === 1) updateSessionTitle(currentSessionId, inputMessage);

    try {
      let aiResponse: ChatMessage;
      if (stream) {
        setIsStreaming(true);
        setStreamingMessage("");
        aiResponse = await aiService.streamMessage(
          newMessages,
          { todoContext: todos, chatType },
          (chunk: string) => setStreamingMessage((prev) => prev + chunk)
        );
        setIsStreaming(false);
        setStreamingMessage("");
      } else {
        aiResponse = await aiService.sendMessage(newMessages, {
          todoContext: todos,
          chatType,
        });
      }

      const finalMessages = [...newMessages, aiResponse];
      setMessages(finalMessages);
      const updated = sessions.map((s) =>
        s.id === currentSessionId ? { ...s, messages: finalMessages } : s
      );
      saveSessions(updated);
    } catch (err) {
      console.error(err);
      setMessages([
        ...newMessages,
        {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: "Sorry, I encountered an error. Please try again.",
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const adjustTextareaHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height =
        textareaRef.current.scrollHeight + "px";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (!isAIEnabled) {
    return (
      <div className="min-h-screen bg-pink-950 text-white flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">🤖</div>
          <h1 className="text-2xl font-bold mb-4">AI Assistant Disabled</h1>
          <p className="text-pink-200 mb-6">
            The AI assistant is currently disabled. Enable it in settings to
            start chatting.
          </p>
          <Button
            onClick={() => router.push("/settings?tab=ai")}
            className="bg-pink-600 hover:bg-pink-700 text-white"
          >
            Go to Settings
          </Button>
        </div>
      </div>
    );
  }

  // ✅ same UI as before
  return (
    <div className="min-h-screen bg-pink-950 text-white flex">
      {/* Sidebar */}
      <div className="w-80 bg-pink-900/50 border-r border-pink-800 flex flex-col">
        <div className="p-4 border-b border-pink-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">AI Assistant</h2>
            <Button
              onClick={createNewSession}
              className="bg-pink-800 border-pink-700 hover:bg-pink-700 text-white"
              size="sm"
            >
              + New Chat
            </Button>
          </div>
          <select
            value={chatType}
            onChange={(e) =>
              setChatType(e.target.value as typeof chatType)
            }
            className="w-full px-3 py-2 bg-pink-800 border border-pink-700 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
          >
            <option value="general">General Assistant</option>
            <option value="todo-suggestions">Todo Helper</option>
            <option value="productivity">Productivity Coach</option>
            <option value="help">Help & Support</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`p-3 border-b border-pink-800/50 cursor-pointer hover:bg-pink-800/30 ${
                s.id === currentSessionId ? "bg-pink-800/50" : ""
              }`}
              onClick={() => switchSession(s.id)}
            >
              <div className="flex justify-between">
                <div>
                  <div className="font-medium text-sm truncate">{s.title}</div>
                  <div className="text-xs text-pink-300 mt-1">
                    {new Date(s.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSession(s.id);
                  }}
                  className="text-pink-400 hover:text-red-400"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-pink-800 text-xs text-pink-300">
          <div>Sessions: {sessions.length}</div>
          <div>Messages: {messages.length}</div>
        </div>
      </div>

      {/* Main Chat */}
      <div className="flex-1 flex flex-col">
        <div className="bg-pink-900/30 px-6 py-4 border-b border-pink-800">
          <h1 className="text-xl font-bold">AI Chat Assistant</h1>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="max-w-4xl mx-auto space-y-6">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-4 ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {m.role === "assistant" && (
                  <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                    🤖
                  </div>
                )}
                <div
                  className={`max-w-3xl px-4 py-3 rounded-lg ${
                    m.role === "user"
                      ? "bg-pink-600 text-white"
                      : "bg-white/10 backdrop-blur"
                  }`}
                >
                  <pre className="whitespace-pre-wrap text-sm font-sans">
                    {m.content}
                  </pre>
                </div>
                {m.role === "user" && (
                  <div className="w-8 h-8 bg-pink-600 rounded-full flex items-center justify-center">
                    👤
                  </div>
                )}
              </div>
            ))}

            {isStreaming && (
              <div className="flex gap-4 justify-start">
                <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                  🤖
                </div>
                <div className="max-w-3xl px-4 py-3 rounded-lg bg-white/10 backdrop-blur">
                  <pre className="whitespace-pre-wrap text-sm font-sans">
                    {streamingMessage}
                    <span className="animate-pulse">▋</span>
                  </pre>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input */}
        <div className="bg-pink-900/30 px-6 py-4 border-t border-pink-800">
          <div className="max-w-4xl mx-auto flex gap-4">
            <textarea
              ref={textareaRef}
              value={inputMessage}
              onChange={(e) => {
                setInputMessage(e.target.value);
                adjustTextareaHeight();
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask me anything about todos or productivity..."
              className="flex-1 px-4 py-3 bg-white/10 border border-pink-700 rounded-lg text-white resize-none focus:ring-2 focus:ring-pink-500"
              disabled={isLoading}
            />
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => sendMessage(false)}
                disabled={!inputMessage.trim() || isLoading}
                className="bg-pink-600 hover:bg-pink-700 text-white"
              >
                {isLoading ? "..." : "Send"}
              </Button>
              <Button
                onClick={() => sendMessage(true)}
                disabled={!inputMessage.trim() || isLoading}
                variant="outline"
                className="border-pink-600 text-pink-300 hover:bg-pink-800"
              >
                Stream
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ✅ Page export wrapped with Suspense
export default function AIChatPage() {
  return (
    <Suspense fallback={<div className="p-6">Loading chat...</div>}>
      <AIChatInner />
    </Suspense>
  );
}
