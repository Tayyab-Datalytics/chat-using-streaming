"use client";

import React, { useRef, useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export default function HomePage() {
  const [input, setInput] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalContent, setModalContent] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!chatContainerRef.current) return;

    const container = chatContainerRef.current;
    const isNearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight <
      100;

    if (isNearBottom) {
      requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight;
      });
    }
  }, [chat]);

  function parseSSELines(buffer: string) {
    const parts = buffer.split("\n\n");
    const rest = parts.pop() ?? "";

    const messages = parts
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const lines = p.split("\n");
        const dataLines = lines
          .filter((l) => l.startsWith("data: "))
          .map((l) => l.replace("data: ", ""));
        return dataLines.join("\n");
      })
      .filter(Boolean);

    return { messages, rest };
  }

  async function handleSend() {
    const text = input.trim();
    if (!text) return;

    // Add user message locally
    setChat((prev) => [...prev, { role: "user", content: text }]);
    setInput("");

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);

    // Add empty assistant message for streaming
    setChat((prev) => [...prev, { role: "assistant", content: "" }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }), // <- single message for your backend
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        setChat((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1
              ? { ...m, content: "Error: failed to stream response." }
              : m,
          ),
        );
        setLoading(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");

      let buffer = "";
      let fullText = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const { messages, rest } = parseSSELines(buffer);
        buffer = rest;

        for (const msg of messages) {
          if (msg === "[DONE]") {
            setLoading(false);
            abortRef.current = null;
            return;
          }

          fullText += msg;
          setChat((prev) =>
            prev.map((m, i) =>
              i === prev.length - 1 ? { ...m, content: fullText } : m,
            ),
          );
        }
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setLoading(false);
        return;
      }

      setChat((prev) =>
        prev.map((m, i) =>
          i === prev.length - 1
            ? { ...m, content: "Error: streaming interrupted." }
            : m,
        ),
      );
      setLoading(false);
    }
  }

  function handleStop() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setLoading(false);
    }
  }

  function handleClearChat() {
    setChat([]);
  }

  return (
    <main className="min-h-screen p-6 flex flex-col max-w-3xl mx-auto bg-gradient-to-b from-blue-50 to-white">
      <h1 className="text-3xl font-bold mb-4 text-center text-blue-700">
        AI Streaming Chat
      </h1>

      <div className="flex flex-col gap-4 border rounded-2xl p-4 min-h-[400px] max-h-[70vh] overflow-y-auto bg-blue-100 shadow-inner">
        {chat.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[75%] p-3 rounded-xl whitespace-pre-wrap break-words shadow ${
                msg.role === "user"
                  ? "bg-blue-600 text-white rounded-tr-none"
                  : "bg-white text-blue-800 rounded-tl-none border border-blue-200 cursor-pointer hover:bg-blue-50"
              }`}
              onClick={() =>
                msg.role === "assistant" && setModalContent(msg.content)
              }
            >
              <div className="prose prose-blue break-words">
                <ReactMarkdown>{msg.content}</ReactMarkdown>
              </div>
            </div>
          </div>
        ))}
        <div ref={chatEndRef}></div>
      </div>

      <div className="flex gap-3 mt-4">
        <textarea
          className="flex-1 border border-blue-300 rounded-xl p-3 min-h-[60px] bg-blue-50 text-blue-900 focus:ring-2 focus:ring-blue-400 focus:outline-none"
          placeholder="Type your message..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          onClick={handleSend}
          disabled={loading}
          className="bg-blue-600 text-white rounded-xl px-4 py-2 hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Streaming..." : "Send"}
        </button>
        <button
          onClick={handleStop}
          disabled={!loading}
          className="border border-blue-400 text-black rounded-xl px-4 py-2 hover:bg-blue-50 disabled:opacity-50"
        >
          Stop
        </button>
        <button
          onClick={handleClearChat}
          className="ml-auto border border-red-400 text-red-600 rounded-xl px-4 py-2 hover:bg-red-50"
        >
          Clear Chat
        </button>
      </div>

      {modalContent && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto shadow-lg relative">
            <button
              className="absolute top-3 right-3 text-xl font-bold text-blue-700 hover:text-blue-900"
              onClick={() => setModalContent(null)}
            >
              &times;
            </button>
            <div className="prose prose-blue text-black break-words">
              <ReactMarkdown>{modalContent}</ReactMarkdown>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
