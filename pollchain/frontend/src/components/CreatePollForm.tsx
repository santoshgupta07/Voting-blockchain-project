import { useState } from "react";
import { createPoll, friendlyError } from "../lib/contract";
import { useToast } from "./Toast";

interface Props {
  publicKey: string;
  onCreated: () => void;
}

const MAX_QUESTION = 200;

export function CreatePollForm({ publicKey, onCreated }: Props) {
  const { toast } = useToast();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [durationHours, setDurationHours] = useState(24);
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [eligibilityMode, setEligibilityMode] = useState<"open" | "whitelist">("open");
  const [whitelistRaw, setWhitelistRaw] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const updateOption = (i: number, value: string) =>
    setOptions((prev) => prev.map((o, idx) => (idx === i ? value : o)));
  const addOption = () => { if (options.length < 10) setOptions((p) => [...p, ""]); };
  const removeOption = (i: number) => {
    if (options.length > 2) setOptions((p) => p.filter((_, idx) => idx !== i));
  };

  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) { toast("Please enter a question.", "error"); return; }
    if (cleanOptions.length < 2) { toast("Add at least 2 options.", "error"); return; }

    let whitelist: string[] | undefined;
    if (eligibilityMode === "whitelist") {
      whitelist = whitelistRaw.split(/[\s,]+/).map((a) => a.trim()).filter(Boolean);
      if (whitelist.length === 0) {
        toast("Add at least one address to the whitelist.", "error");
        return;
      }
    }

    const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
    const totalSeconds = BigInt(
      durationHours * 3600 + durationMinutes * 60 + durationSeconds
    );
    if (totalSeconds <= 0n) {
      toast("Duration must be at least 1 second.", "error");
      return;
    }
    const endSeconds = nowSeconds + totalSeconds;

    setSubmitting(true);
    try {
      const id = await createPoll(publicKey, question.trim(), cleanOptions, nowSeconds, endSeconds, whitelist);
      setQuestion(""); setOptions(["", ""]); setWhitelistRaw("");
      toast(`Ballot #${id} created on-chain! 🎉`, "success");
      onCreated();
    } catch (err) {
      toast(friendlyError(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="parchment-card text-ink p-6 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-2xl font-semibold">New ballot</h2>
        <button
          type="button"
          onClick={() => setShowPreview((p) => !p)}
          className="text-xs font-mono text-gold-deep hover:text-gold transition-colors"
        >
          {showPreview ? "← Edit" : "Preview →"}
        </button>
      </div>

      {showPreview ? (
        /* Live preview */
        <div className="mb-4">
          <p className="font-display text-lg font-semibold mb-3">
            {question.trim() || <span className="text-ink/30 italic">Your question here…</span>}
          </p>
          <div className="flex flex-col gap-2">
            {cleanOptions.length > 0
              ? cleanOptions.map((opt, i) => (
                  <div key={i} className="rounded-lg border border-parchment-line px-3 py-2 text-sm flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full border-2 border-gold-deep inline-block" />
                    {opt}
                  </div>
                ))
              : <p className="text-ink/30 text-sm italic">Add some options…</p>
            }
          </div>
          <p className="text-xs text-ink/50 mt-3">
            Closes in {durationHours}h {durationMinutes}m {durationSeconds}s · {eligibilityMode === "open" ? "Open" : "Whitelist"}
          </p>
        </div>
      ) : (
        <>
          {/* Question */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium">Question</label>
              <span className={`text-xs font-mono ${question.length > MAX_QUESTION * 0.9 ? "text-red-600" : "text-ink/40"}`}>
                {question.length}/{MAX_QUESTION}
              </span>
            </div>
            <input
              value={question}
              maxLength={MAX_QUESTION}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="What should we decide?"
              className="w-full px-3 py-2 rounded-lg border border-parchment-line bg-white/60 focus:outline-none focus:ring-2 focus:ring-gold placeholder-ink/30 text-sm"
            />
          </div>

          {/* Options */}
          <label className="block text-sm font-medium mb-1">Options (2–10)</label>
          <div className="flex flex-col gap-2 mb-2">
            {options.map((opt, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={opt}
                  onChange={(e) => updateOption(i, e.target.value)}
                  placeholder={`Option ${i + 1}`}
                  className="flex-1 px-3 py-2 rounded-lg border border-parchment-line bg-white/60 focus:outline-none focus:ring-2 focus:ring-gold text-sm placeholder-ink/30"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(i)}
                    className="px-2 text-ink/40 hover:text-ink transition-colors"
                    aria-label={`Remove option ${i + 1}`}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < 10 && (
            <button type="button" onClick={addOption} className="text-xs text-gold-deep hover:underline mb-4">
              + Add option
            </button>
          )}

          {/* Duration */}
          <label className="block text-sm font-medium mb-1 mt-2">Voting window</label>
          <div className="flex items-center gap-2 mb-4">
            <span className="text-xs text-ink/60 mr-1">Opens now, closes in</span>
            <div className="flex items-center gap-1">
              <div className="flex flex-col items-center">
                <input
                  type="number"
                  min={0}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Math.max(0, Number(e.target.value)))}
                  className="w-12 px-1 py-1 rounded-lg border border-parchment-line bg-white/60 focus:outline-none focus:ring-2 focus:ring-gold text-sm text-center font-mono"
                />
                <span className="text-[10px] text-ink/50 mt-0.5">hrs</span>
              </div>
              <span className="text-xs text-ink/40 font-mono">:</span>
              <div className="flex flex-col items-center">
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.min(59, Math.max(0, Number(e.target.value))))}
                  className="w-12 px-1 py-1 rounded-lg border border-parchment-line bg-white/60 focus:outline-none focus:ring-2 focus:ring-gold text-sm text-center font-mono"
                />
                <span className="text-[10px] text-ink/50 mt-0.5">mins</span>
              </div>
              <span className="text-xs text-ink/40 font-mono">:</span>
              <div className="flex flex-col items-center">
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Math.min(59, Math.max(0, Number(e.target.value))))}
                  className="w-12 px-1 py-1 rounded-lg border border-parchment-line bg-white/60 focus:outline-none focus:ring-2 focus:ring-gold text-sm text-center font-mono"
                />
                <span className="text-[10px] text-ink/50 mt-0.5">secs</span>
              </div>
            </div>
          </div>

          {/* Eligibility */}
          <label className="block text-sm font-medium mb-1">Who can vote</label>
          <div className="flex gap-4 mb-3 text-sm">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" checked={eligibilityMode === "open"} onChange={() => setEligibilityMode("open")} className="accent-gold" />
              Anyone
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" checked={eligibilityMode === "whitelist"} onChange={() => setEligibilityMode("whitelist")} className="accent-gold" />
              Whitelist only
            </label>
          </div>
          {eligibilityMode === "whitelist" && (
            <textarea
              value={whitelistRaw}
              onChange={(e) => setWhitelistRaw(e.target.value)}
              placeholder="Paste Stellar addresses, separated by commas or newlines"
              rows={3}
              className="w-full mb-4 px-3 py-2 rounded-lg border border-parchment-line bg-white/60 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-gold placeholder-ink/30"
            />
          )}
        </>
      )}

      <button
        id="create-ballot-btn"
        type="submit"
        disabled={submitting}
        className="seal-button w-full py-3 rounded-xl bg-ink text-parchment font-semibold text-sm hover:bg-ink-soft transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? "Sealing on-chain…" : "Create ballot"}
      </button>
    </form>
  );
}
