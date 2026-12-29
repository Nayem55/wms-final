import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import axios from "../api/setupAxios";
import "./InventoryAssistant.css";

const endpoint = "/api/v1/inventory/assistant/";
const prompts = [
  "Show closing stock for Perfume 100ML — Azure as of last month",
  "Which warehouse has the most Perfume 100ML — Azure?",
  "Do we have any products running out?",
  "Show the value and user of stock out this month",
  "Anything waiting for approval?",
  "Show pending stock entries in Dhaka Central Warehouse",
];

function inlineText(text) {
  return text.split(/(\*\*[^*\n]+\*\*)/).map((part, index) => (
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part
  ));
}

function ChatText({ message }) {
  return message.trim().split(/\n\s*\n/).map((block, index) => {
    const lines = block.split("\n");
    if (lines.every((line) => /^[-*] /.test(line))) {
      return <ul key={index}>{lines.map((line, i) => <li key={i}>{inlineText(line.slice(2))}</li>)}</ul>;
    }
    if (lines.every((line) => /^\d+\. /.test(line))) {
      return <ol key={index}>{lines.map((line, i) => <li key={i}>{inlineText(line.replace(/^\d+\. /, ""))}</li>)}</ol>;
    }
    if (lines.length === 1 && /^#{1,6} /.test(block)) {
      return <h3 key={index}>{inlineText(block.replace(/^#{1,6} /, ""))}</h3>;
    }
    return <p key={index}>{inlineText(block)}</p>;
  });
}

function AnswerTable({ result }) {
  if (!result.rows.length) return null;

  return (
    <div className="inventory-assistant-table" tabIndex={0} role="region" aria-label={result.title}>
      <table>
        <caption>{result.title}</caption>
        <thead>
          <tr>{result.columns.map((column) => (
            <th key={column} scope="col" className={column === "Quantity" ? "quantity" : undefined}>
              {column}
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {result.rows.map((row, index) => (
            <tr key={index}>{row.map((value, column) => (
              <td key={result.columns[column]} className={result.columns[column] === "Quantity" ? "quantity" : undefined}>
                {value === null || value === "" ? "—" : value}
              </td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Answer({ turn, busy, loadPage }) {
  const { response, error, page } = turn;
  if (error) return (
    <div className="inventory-assistant-answer" role="alert">
      <p>{error}</p>
      <button type="button" className="inventory-assistant-link" disabled={busy} onClick={() => loadPage(turn, page)}>
        Retry
      </button>
    </div>
  );
  if (!response) return <div className="inventory-assistant-answer" role="status">Working on your question…</div>;
  const {
    scope, period, as_of: asOf, message, tables, sections = [], note, kind,
    collapse_records: collapseRecords, has_more: hasMore,
  } = response;

  return (
    <div className="inventory-assistant-answer" aria-live="polite">
      {message && <div className="inventory-assistant-copy"><ChatText message={message} /></div>}
      {sections.map(({ heading, items }) => (
        <section key={heading} className="inventory-assistant-stock">
          <h3>{heading}</h3>
          <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </section>
      ))}
      {note && <p className="inventory-assistant-scope">{note}</p>}
      {tables.length > 0 && ((collapseRecords || sections.length) ? (
        <details className="inventory-assistant-records">
          <summary>View Oracle records</summary>
          {tables.map((result) => <AnswerTable key={result.title} result={result} />)}
        </details>
      ) : tables.map((result) => <AnswerTable key={result.title} result={result} />))}
      {kind === "unavailable" && (
        <button type="button" className="inventory-assistant-link" disabled={busy} onClick={() => loadPage(turn, page)}>
          Retry
        </button>
      )}
      {scope && (
        <p className="inventory-assistant-scope">
          Oracle · {scope}{period && ` · ${period}`}
          {asOf && (
            <time dateTime={asOf} title={new Date(asOf).toLocaleString()}>
              {" · "}Checked {new Date(asOf).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </time>
          )}
        </p>
      )}
      {(hasMore || page > 1) && (
        <div className="inventory-assistant-pagination" aria-label="Result pages">
          <button type="button" disabled={busy || page === 1} aria-label="Previous page"
            onClick={() => loadPage(turn, page - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span>Page {page}</span>
          <button type="button" disabled={busy || !hasMore} aria-label="Next page"
            onClick={() => loadPage(turn, page + 1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function InventoryAssistant() {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef(null);
  const sequence = useRef(0);
  const queryContext = useRef("");
  const sending = useRef(false);

  useEffect(() => {
    if (turns.length) latest.current?.scrollIntoView({ block: "start" });
  }, [turns.length]);

  async function send(question, page = 1, previousTurn) {
    if (!question.trim() || sending.current) return;
    sending.current = true;
    const turnId = previousTurn?.id ?? ++sequence.current;
    const previousQuestion = previousTurn ? previousTurn.previousQuestion : queryContext.current;
    const history = previousTurn?.history ?? turns.slice(-3).flatMap((turn) => [
      { role: "user", content: turn.question.slice(0, 1200) },
      ...(turn.response?.message
        ? [{ role: "assistant", content: turn.response.message.slice(0, 1200) }]
        : []),
    ]);
    const entry = { id: turnId, question, page, previousQuestion, history };
    const setEntry = (changes) => setTurns((previous) => (
      previous.map((turn) => turn.id === turnId ? { ...turn, ...changes } : turn)
    ));
    setBusy(true);
    if (!previousTurn) {
      setDraft("");
      setTurns((previous) => [...previous, entry]);
    }
    try {
      const { data } = await axios.post(endpoint, {
        question,
        page,
        previous_question: previousQuestion,
        resolved_lookup: previousTurn?.response?.resolved_lookup || "",
        history,
      }, { timeout: 115000 });
      if (!data.is_follow_up && (!previousTurn || turns.at(-1)?.id === turnId)) {
        if (data.kind === "inventory") queryContext.current = data.resolved_lookup || question;
        if (data.kind === "general") queryContext.current = "";
      }
      setEntry({ response: data, page, error: null });
    } catch (error) {
      setEntry({
        page,
        error: error.response?.data?.detail || "Couldn’t look up the inventory records. Please try again.",
      });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (!localStorage.getItem("wms-user")) return <Navigate to="/login" replace />;

  return (
    <main className="inventory-assistant" data-ui>
      <header className="inventory-assistant-heading">
        <div>
          <h1>Inventory assistant</h1>
          <p>Ask about warehouse records or start a general conversation.</p>
        </div>
        {turns.length > 0 && (
          <button type="button" className="inventory-assistant-reset" disabled={busy} onClick={() => {
            setTurns([]);
            setDraft("");
            queryContext.current = "";
          }}>New chat</button>
        )}
      </header>

      <div className="inventory-assistant-workspace">
        <div className="inventory-assistant-thread" aria-label="Inventory conversation">
          {!turns.length && (
            <section className="inventory-assistant-start" aria-label="Example questions">
              <h2>What would you like to look up?</h2>
              <p>Ask for closing balances, movement history, or help with a warehouse question.</p>
              <div className="inventory-assistant-prompts">
                {prompts.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => send(prompt)}>{prompt}</button>
                ))}
              </div>
            </section>
          )}
          {turns.map((turn, index) => (
            <article key={turn.id} ref={index === turns.length - 1 ? latest : null}>
              <p className="inventory-assistant-question">{turn.question}</p>
              <Answer turn={turn} busy={busy} loadPage={(entry, page) => send(entry.question, page, entry)} />
            </article>
          ))}
        </div>

        <form className="inventory-assistant-composer" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
          <label className="sr-only" htmlFor="inventory-question">Inventory question</label>
          <textarea id="inventory-question" maxLength={2000} rows={1} autoComplete="off" value={draft}
            placeholder="Ask a question…" onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(draft);
              }
            }} />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send question">
            <ArrowUp size={20} aria-hidden="true" />
          </button>
        </form>
      </div>
    </main>
  );
}
