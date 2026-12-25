"use client";

import { useEffect, useState } from "react";
import { Bot, Send, ShieldCheck, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const QUICK_PROMPTS = [
  "Show our hiring funnel figures",
  "List open jobs and application counts",
  "Find candidates with React skills",
  "Draft an outreach email for Frontend Engineer",
  "Summarize recent candidate match evidence",
];

export default function AssistantPage() {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/ai/chat");
      if (!res.ok) return;
      const json = await res.json();
      const list = json.data.conversations ?? [];
      setConversations(list);
      if (list[0]) setActiveId(list[0].id);
    }
    load();
  }, []);

  const activeConversation = conversations.find((c) => c.id === activeId) || null;

  async function sendMessage(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;
    setSending(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeId || undefined,
          message: trimmed,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Assistant request failed.");
        return;
      }
      const updated = json.data.conversation;
      setConversations((prev) => [updated, ...prev.filter((c) => c.id !== updated.id)]);
      setActiveId(updated.id);
      setPrompt("");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge className="bg-accent text-accent-foreground border-transparent">
            Module G · AI Assistant
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight">AI Recruitment Assistant</h1>
          <p className="text-muted-foreground text-sm">
            Grounded in approved, permission-checked tools — never writes raw SQL or auto-sends emails.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setActiveId("")}>
          New conversation
        </Button>
      </header>

      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="hm-glass lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Conversations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {conversations.length === 0 ? (
              <p className="text-muted-foreground text-xs">No saved chats yet.</p>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    conv.id === activeId
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  <p className="truncate">{conv.title}</p>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="hm-glass lg:col-span-3">
          <CardHeader className="border-b pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="size-4 text-primary" />
                <CardTitle className="text-base">
                  {activeConversation ? activeConversation.title : "Ask about your hiring data"}
                </CardTitle>
              </div>
              <Badge variant="outline" className="gap-1 text-[11px]">
                <ShieldCheck className="size-3" />
                Tenant-scoped tools
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Every count matches PostgreSQL. Email drafts stay unsent until a person sends them.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((q) => (
                <Button
                  key={q}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => sendMessage(q)}
                  disabled={sending}
                >
                  {q}
                </Button>
              ))}
            </div>

            {errorMessage ? (
              <p className="text-destructive text-sm">{errorMessage}</p>
            ) : null}

            <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {!activeConversation || activeConversation.messages.length === 0 ? (
                <div className="bg-secondary/50 rounded-xl p-6 text-center text-sm text-muted-foreground">
                  Pick a quick prompt above or type a question about candidates, jobs, or funnel metrics.
                </div>
              ) : (
                activeConversation.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3.5 text-sm ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground ml-10"
                        : "bg-secondary/80 text-foreground mr-6"
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    {Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-black/10 pt-2">
                        {msg.toolCalls.map((tc, i) => (
                          <Badge key={i} variant="outline" className="gap-1 bg-card text-[10px]">
                            <Wrench className="size-2.5" />
                            {tc.tool}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(prompt);
              }}
              className="flex gap-2"
            >
              <Input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask e.g. How many candidates are shortlisted?"
                disabled={sending}
              />
              <Button type="submit" disabled={sending || !prompt.trim()}>
                <Send className="mr-1.5 size-4" />
                {sending ? "Thinking..." : "Send"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
