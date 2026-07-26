import { useState } from "react";

interface Props {
  pollId: number;
  question: string;
}

export function ShareModal({ pollId, question }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const url = `${window.location.origin}${window.location.pathname}?poll=${pollId}`;
  const explorerUrl = `https://stellar.expert/explorer/testnet/search?term=pollchain`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* fallback: select the text */
    }
  };

  return (
    <>
      <button
        id={`share-btn-${pollId}`}
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-ink-line text-starlight text-xs font-mono hover:border-starlight/60 hover:text-ink-text transition-colors"
        title="Share this poll"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
        </svg>
        Share
      </button>

      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            className="relative glass-card p-6 w-full max-w-md fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg text-ink-text mb-1">Share ballot</h3>
            <p className="text-starlight text-xs mb-4 line-clamp-2">{question}</p>

            <div className="flex gap-2 mb-3">
              <input
                readOnly
                value={url}
                className="flex-1 font-mono text-xs bg-ink border border-ink-line rounded-lg px-3 py-2 text-starlight"
              />
              <button
                onClick={copy}
                className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  copied
                    ? "bg-green-800/60 text-green-300 border border-green-700/40"
                    : "bg-gold/20 text-gold border border-gold/30 hover:bg-gold/30"
                }`}
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>

            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-xs text-starlight hover:text-gold transition-colors"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
              </svg>
              View on Stellar Expert →
            </a>

            <button
              onClick={() => setOpen(false)}
              className="absolute top-4 right-4 text-starlight/60 hover:text-ink-text text-xl leading-none"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
