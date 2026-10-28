import { useEffect, useRef, useState } from "react";
import { Bot, Info, LoaderCircle, MessageCircle, Send, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { postAssistantChat } from "@/services/eripApi";
import { useAssistantContext } from "./AssistantContext";

const starterQuestions = [
  "Which area does ERIP currently cover?",
  "What data feeds the flood-susceptibility layer?",
  "How is the relative screening score calculated?",
];

function SourceList({ sources = [] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-3 border-t border-white/[0.07] pt-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-neutral-600">Sources used</p>
      <ul className="mt-1.5 space-y-1.5">
        {sources.map((source) => (
          <li key={source.id} className="text-[10px] leading-4 text-neutral-500">
            <span className="text-neutral-300">{source.title}</span>
            {source.reference && <span> · {source.reference}</span>}
            {source.links?.filter((link) => /^https:\/\//i.test(link)).map((link) => (
              <a key={link} href={link} target="_blank" rel="noreferrer" className="ml-2 text-sky-300 underline decoration-sky-300/30 underline-offset-2 hover:text-sky-200">Open source</a>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

function renderInline(text) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-semibold text-neutral-100">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function AssistantAnswer({ content }) {
  const blocks = [];
  let paragraph = [];
  let list = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: "list", items: list });
    list = [];
  };

  for (const line of String(content || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);

    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
    } else if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", text: heading[1] });
    } else if (!trimmed) {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(trimmed);
    }
  }
  flushParagraph();
  flushList();

  return (
    <div className="space-y-2">
      {blocks.map((block, index) => {
        if (block.type === "list") {
          return <ul key={index} className="list-disc space-y-1 pl-4">{block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-0.5">{renderInline(item)}</li>)}</ul>;
        }
        if (block.type === "heading") {
          return <p key={index} className="font-semibold text-neutral-100">{renderInline(block.text)}</p>;
        }
        return <p key={index}>{renderInline(block.text)}</p>;
      })}
    </div>
  );
}

export default function AssistantWidget() {
  const { mapContext } = useAssistantContext();
  const route = useLocation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content: "Ask about ERIP data, map layers, methods, or coverage.",
    },
  ]);
  const toggleRef = useRef(null);
  const inputRef = useRef(null);
  const logRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || busy) return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const submitQuestion = async (question = draft) => {
    const message = question.trim();
    if (!message || busy) return;

    const previousMessages = messages.filter((item) => item.id !== "welcome");
    const history = previousMessages.slice(-6).map(({ role, content }) => ({ role, content }));
    const userMessage = { id: globalThis.crypto.randomUUID(), role: "user", content: message };
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setBusy(true);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    const context = mapContext ? {
      layerId: mapContext.layerId || undefined,
      location: mapContext.location ? { lng: mapContext.location.lng, lat: mapContext.location.lat } : undefined,
    } : undefined;

    try {
      const result = await postAssistantChat({ message, history, context }, controller.signal);
      setMessages((current) => [...current, {
        id: globalThis.crypto.randomUUID(),
        role: "assistant",
        content: result.answer || "ERIP returned an empty response. Please retry.",
        sources: result.sources || [],
      }]);
    } catch (error) {
      if (error.name === "AbortError") return;
      setMessages((current) => [...current, {
        id: globalThis.crypto.randomUUID(),
        role: "assistant",
        content: error.message || "The assistant could not connect. Try again shortly.",
        sources: error.body?.sources || [],
        error: true,
      }]);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const mapContextLabel = mapContext
    ? [mapContext.layerTitle, mapContext.location?.label || (mapContext.location ? `${mapContext.location.lat}, ${mapContext.location.lng}` : "")].filter(Boolean).join(" · ")
    : "";
  const toggleBottom = route.pathname === "/map" && !open
    ? "bottom-[calc(5rem+env(safe-area-inset-bottom))]"
    : "bottom-[calc(1rem+env(safe-area-inset-bottom))]";
  const closePanel = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  return (
    <>
      {open && (
        <section
          id="erip-assistant-panel"
          aria-labelledby="erip-assistant-title"
          className="fixed inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex h-[min(76dvh,42rem)] max-h-[calc(100dvh-6rem)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#090909]/[0.98] shadow-2xl backdrop-blur-xl sm:inset-auto sm:bottom-20 sm:right-4 sm:w-[min(26rem,calc(100vw-2rem))]"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-amber-200/15 bg-amber-200/[0.06] text-amber-100"><Bot className="size-4" /></span>
              <div className="min-w-0">
                <h2 id="erip-assistant-title" className="text-sm font-medium text-neutral-100">Ask ERIP</h2>
                <p className="text-[10px] text-neutral-500">Project-grounded data assistant</p>
              </div>
            </div>
            <button type="button" onClick={closePanel} aria-label="Close ERIP assistant" className="grid size-9 shrink-0 place-items-center rounded-lg text-neutral-400 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"><X className="size-4" /></button>
          </header>

          {mapContextLabel && <div className="border-b border-white/[0.06] px-4 py-2 text-[10px] text-neutral-500"><span className="text-neutral-400">Map context:</span> {mapContextLabel}</div>}

          <div ref={logRef} role="log" aria-live="polite" aria-relevant="additions text" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4">
            {messages.map((message) => (
              <article key={message.id} className={`max-w-[94%] rounded-xl px-3 py-2.5 ${message.role === "user" ? "ml-auto bg-white/[0.08] text-neutral-100" : "mr-auto border border-white/[0.06] bg-white/[0.025] text-neutral-300"}`}>
                <div className={`text-xs leading-5 ${message.error ? "text-amber-100" : ""}`}>
                  <AssistantAnswer content={message.content} />
                </div>
                <SourceList sources={message.sources} />
              </article>
            ))}
            {messages.length === 1 && !busy && (
              <div className="space-y-2 pl-1">
                <p className="text-[10px] uppercase tracking-wider text-neutral-600">Try asking</p>
                {starterQuestions.map((question) => (
                  <button key={question} type="button" onClick={() => setDraft(question)} className="block max-w-full rounded-lg border border-white/[0.07] px-2.5 py-2 text-left text-[11px] leading-4 text-neutral-400 transition hover:border-amber-200/20 hover:text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200">{question}</button>
                ))}
              </div>
            )}
            {busy && <div className="flex items-center gap-2 px-2 text-[11px] text-neutral-500"><LoaderCircle className="size-3.5 animate-spin" />Checking ERIP sources…</div>}
          </div>

          <form onSubmit={(event) => { event.preventDefault(); submitQuestion(); }} className="shrink-0 border-t border-white/[0.07] p-3 sm:p-4">
            <label htmlFor="erip-assistant-question" className="sr-only">Your question about ERIP</label>
            <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-black/30 p-2 focus-within:border-amber-200/30">
              <textarea
                id="erip-assistant-question"
                ref={inputRef}
                rows={2}
                maxLength={1200}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submitQuestion(); } }}
                placeholder="Ask about a dataset or map layer…"
                className="max-h-28 min-h-10 flex-1 resize-y bg-transparent px-1 py-1.5 text-xs leading-5 text-neutral-100 outline-none placeholder:text-neutral-600"
                disabled={busy}
              />
              <button type="submit" disabled={busy || !draft.trim()} aria-label="Send question" className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-200 text-neutral-950 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"><Send className="size-4" /></button>
            </div>
            <div className="relative mt-1.5 flex items-center justify-between">
              <button
                type="button"
                aria-label="Information about answers and data use"
                aria-expanded={showInfo}
                aria-controls="erip-assistant-info"
                onClick={() => setShowInfo((current) => !current)}
                className="grid size-7 place-items-center rounded-md text-neutral-500 transition hover:bg-white/[0.06] hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              >
                <Info className="size-4" />
              </button>
              {showInfo && (
                <div id="erip-assistant-info" role="region" aria-label="Answer and data-use information" className="absolute bottom-full left-0 z-20 mb-2 w-full rounded-xl border border-white/10 bg-[#111]/[0.98] p-3 text-[10px] leading-4 text-neutral-400 shadow-xl">
                  <p>Answers use ERIP project records. Screening is not a forecast.</p>
                  <p className="mt-2">Your question, recent chat, and selected map context are sent to Cloudflare Workers AI to generate replies. Cloudflare says standard inference prompts are not retained after processing or used to train models. <a className="underline underline-offset-2 hover:text-neutral-200" href="https://developers.cloudflare.com/workers-ai/platform/data-usage/" target="_blank" rel="noreferrer">Data policy</a>.</p>
                  <p className="mt-2 text-neutral-500">Ctrl+Enter to send.</p>
                </div>
              )}
              <p className="text-[9px] leading-4 text-neutral-600">{draft.length}/1200</p>
            </div>
          </form>
        </section>
      )}

      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? "erip-assistant-panel" : undefined}
        aria-label={open ? "Close ERIP assistant" : "Ask ERIP assistant"}
        onClick={() => setOpen((current) => !current)}
        className={`fixed ${toggleBottom} right-4 z-50 grid size-12 place-items-center rounded-full border border-amber-100/20 bg-amber-200 text-neutral-950 shadow-[0_10px_30px_rgba(0,0,0,.45)] transition hover:scale-[1.03] hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black`}
      >
        {open ? <X className="size-5" /> : <MessageCircle className="size-5" />}
      </button>
    </>
  );
}

