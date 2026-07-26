import { useState } from "react";
import { getNetworkDetails } from "@stellar/freighter-api";

interface Props {
  publicKey: string | null;
  connecting: boolean;
  error: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
}

function shorten(key: string): string {
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

export function WalletConnect({ publicKey, connecting, error, onConnect, onDisconnect }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [network, setNetwork] = useState<string | null>(null);

  if (publicKey) {
    // Fetch network lazily
    if (!network) {
      getNetworkDetails().then((n) => {
        if (!n.error) setNetwork(n.network ?? "Unknown");
      }).catch(() => {});
    }

    return (
      <div className="relative">
        <button
          id="wallet-menu-btn"
          onClick={() => setMenuOpen((o) => !o)}
          className="flex items-center gap-2 font-mono text-sm px-3 py-2 rounded-full border border-ink-line text-starlight hover:border-gold hover:text-gold transition-all"
          title="Wallet options"
        >
          <span className={`w-2 h-2 rounded-full ${network?.toLowerCase().includes("testnet") ? "bg-green-400" : "bg-yellow-400"}`} />
          {shorten(publicKey)}
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full mt-2 z-40 glass-card py-2 min-w-[220px] fade-up">
              {/* Network badge */}
              <div className="px-4 py-2 border-b border-ink-line/60 mb-1">
                <p className="text-xs text-starlight/60 mb-0.5">Network</p>
                <p className={`text-xs font-mono font-medium ${network?.toLowerCase().includes("testnet") ? "text-green-400" : "text-yellow-400"}`}>
                  {network ?? "Detecting…"}
                </p>
              </div>

              {/* Address */}
              <div className="px-4 py-2 border-b border-ink-line/60 mb-1">
                <p className="text-xs text-starlight/60 mb-0.5">Connected address</p>
                <p className="text-xs font-mono text-ink-text break-all">{publicKey}</p>
              </div>

              {/* Actions */}
              <a
                href={`https://stellar.expert/explorer/testnet/account/${publicKey}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 text-xs text-starlight hover:text-gold hover:bg-ink-glow transition-colors"
                onClick={() => setMenuOpen(false)}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
                View on Stellar Expert
              </a>
              <button
                onClick={() => { setMenuOpen(false); onDisconnect(); }}
                className="w-full text-left flex items-center gap-2 px-4 py-2 text-xs text-red-400 hover:text-red-300 hover:bg-red-900/20 transition-colors"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                  <polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                Disconnect
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        id="connect-wallet-btn"
        onClick={onConnect}
        disabled={connecting}
        className="seal-button px-5 py-2 rounded-full bg-gradient-to-r from-gold to-gold-deep text-ink font-semibold text-sm hover:from-gold-light hover:to-gold transition-all disabled:opacity-60 shadow-glow-gold"
      >
        {connecting ? "Connecting…" : "Connect Freighter"}
      </button>
      {error && (
        <span className="text-xs text-red-300 max-w-xs text-right">{error}</span>
      )}
    </div>
  );
}
