import { useEffect, useState } from "react";
import { useWallet } from "./hooks/useWallet";
import { WalletConnect } from "./components/WalletConnect";
import { CreatePollForm } from "./components/CreatePollForm";
import { PollList } from "./components/PollList";
import { PollView } from "./components/PollView";
import { ToastProvider, useToast } from "./components/Toast";
import { ConfettiCanvas } from "./components/Confetti";

// Sub-component for Stellar Ledger Simulator/Status Monitor
function NetworkStatusPanel({ isLive }: { isLive: boolean }) {
  const [ledgerHeight, setLedgerHeight] = useState(1837482);
  const [latency, setLatency] = useState(128);

  useEffect(() => {
    // Tick ledger up every 5.2 seconds (Stellar average ledger consensus time)
    const ledgerInterval = setInterval(() => {
      setLedgerHeight((h) => h + 1);
    }, 5200);

    // Randomize ping simulation slightly
    const latencyInterval = setInterval(() => {
      setLatency(() => Math.floor(110 + Math.random() * 45));
    }, 4000);

    return () => {
      clearInterval(ledgerInterval);
      clearInterval(latencyInterval);
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-4 bg-ink-soft/40 border border-ink-line/50 rounded-xl px-4 py-2 text-xs font-mono text-starlight">
      <div className="flex items-center gap-1.5">
        <span className={`w-2 h-2 rounded-full ${isLive ? "bg-success animate-pulse" : "bg-gold animate-pulse"}`} />
        <span className="font-semibold text-ink-text">{isLive ? "Stellar Testnet" : "Local Sandbox"}</span>
      </div>
      <div className="hidden sm:inline text-starlight/40">|</div>
      <div>Ledger: <span className="text-ink-text">#{ledgerHeight}</span></div>
      <div className="hidden sm:inline text-starlight/40">|</div>
      <div>RPC: <span className="text-ink-text">{isLive ? `${latency}ms` : "0ms (Local)"}</span></div>
    </div>
  );
}

// Activity Feed Mock
function ActivityFeed() {
  return (
    <div className="glass-card p-6 fade-up">
      <h3 className="font-display text-xl text-ink-text mb-4">On-Chain Activity Feed</h3>
      <div className="space-y-4">
        {[
          { time: "2 min ago", type: "Vote cast", text: "Address GCBX...V4X voted on Poll #1", hash: "4f7a...3c2e" },
          { time: "15 min ago", type: "New Ballot", text: "Address GCGH...K89 created Poll #3", hash: "8d9e...1b0a" },
          { time: "1 hour ago", type: "Ballot closed", text: "Admin ended Poll #2 early", hash: "2a3d...9c8f" },
        ].map((act, i) => (
          <div key={i} className="flex justify-between items-start gap-4 border-b border-ink-line/30 pb-3 last:border-0 last:pb-0">
            <div>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-ink-line/40 text-starlight mb-1 inline-block">
                {act.type}
              </span>
              <p className="text-xs text-ink-text leading-snug">{act.text}</p>
              <span className="text-[10px] font-mono text-starlight/50">Tx: {act.hash}</span>
            </div>
            <span className="text-[10px] text-starlight/50 font-mono shrink-0">{act.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MainDashboard() {
  const { publicKey, connecting, error, connect, disconnect } = useWallet();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filter, setFilter] = useState<"all" | "live" | "ended">("all");
  const [activeTab, setActiveTab] = useState<"explore" | "create" | "activity">("explore");

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  const effectiveKey = publicKey || "sandbox";
  const isSandboxMode = !publicKey;

  // URL deep linking: ?poll=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pollParam = params.get("poll");
    if (pollParam !== null) {
      const id = parseInt(pollParam, 10);
      if (!isNaN(id)) {
        setSelectedId(id);
        setActiveTab("explore");
      }
    }
  }, []);

  // Update URL when poll selection changes
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId !== null) {
      url.searchParams.set("poll", String(selectedId));
    } else {
      url.searchParams.delete("poll");
    }
    window.history.replaceState({}, "", url.toString());
  }, [selectedId]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const id = setInterval(bumpRefresh, 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative z-10 flex flex-col min-h-screen">
      {/* Twinkling star canvas context */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        {[...Array(25)].map((_, i) => (
          <div
            key={i}
            className="star"
            style={{
              left: `${Math.random() * 100}%`,
              top: `${Math.random() * 100}%`,
              width: `${Math.random() * 2 + 1.2}px`,
              height: `${Math.random() * 2 + 1.2}px`,
              "--dur": `${2.5 + Math.random() * 4}s`,
              "--delay": `${Math.random() * 3}s`,
            } as React.CSSProperties}
          />
        ))}
      </div>

      {/* Header section */}
      <header className="border-b border-ink-line/30 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink-text select-none">
              Poll<span className="text-gold glow-gold-text">Chain</span>
            </h1>
            <NetworkStatusPanel isLive={!isSandboxMode} />
          </div>
          <WalletConnect
            publicKey={publicKey}
            connecting={connecting}
            error={error}
            onConnect={() => {
              connect();
              toast("Connecting to Freighter Wallet...", "info");
            }}
            onDisconnect={() => {
              disconnect();
              toast("Disconnected from Freighter. Switched to Sandbox Mode.", "info");
            }}
          />
        </div>
      </header>

      {/* Main layout container */}
      <main className="max-w-6xl mx-auto w-full px-6 py-8 flex-1 grid md:grid-cols-[280px_1fr] gap-8 items-start">
        {/* Navigation Sidebar */}
        <aside className="space-y-6">
          {/* Navigation Links */}
          <div className="glass-card p-4 space-y-1">
            <p className="text-[10px] font-mono tracking-widest text-starlight/40 uppercase px-3 mb-2">Dashboard</p>
            {[
              { id: "explore", label: "Explore Ballots", icon: "🗳️" },
              { id: "create", label: "Create Ballot", icon: "➕" },
              { id: "activity", label: "Activity Feed", icon: "📡" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200 ${
                  activeTab === tab.id
                    ? "bg-gold/10 text-gold font-medium border-l-2 border-gold"
                    : "text-starlight/70 hover:text-ink-text hover:bg-ink-soft/40"
                }`}
              >
                <span>{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* Sandbox informational overlay widget */}
          {isSandboxMode && (
            <div className="rounded-xl border border-gold/20 bg-gold/5 p-4 text-xs text-starlight leading-relaxed space-y-3">
              <div>
                <p className="font-bold text-gold mb-1">Sandbox Active</p>
                Freighter is disconnected. You can create mock polls and simulate voting immediately. 
                Connect a wallet to toggle Live Ledger Mode.
              </div>
              <button
                onClick={() => {
                  localStorage.removeItem("pollchain_sandbox_v2");
                  bumpRefresh();
                  setSelectedId(null);
                  toast("Sandbox ballot data has been reset to defaults.", "info");
                }}
                className="w-full text-center py-1.5 rounded-lg border border-gold/30 hover:bg-gold/15 text-gold font-mono text-[10px] uppercase transition-all"
              >
                Reset Sandbox Data
              </button>
            </div>
          )}
        </aside>

        {/* Content Pane */}
        <section className="space-y-6">
          {activeTab === "explore" && (
            <div className="grid lg:grid-cols-[340px_1fr] gap-6 items-start">
              {/* Poll list sidebar */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg text-ink-text">All Ballots</h2>
                  <div className="flex gap-1">
                    {[
                      { key: "all", label: "All" },
                      { key: "live", label: "Live" },
                      { key: "ended", label: "Ended" },
                    ].map((t) => (
                      <button
                        key={t.key}
                        onClick={() => setFilter(t.key as any)}
                        className={`text-[10px] px-2 py-0.5 rounded-full font-mono transition-all ${
                          filter === t.key
                            ? "bg-gold/25 text-gold border border-gold/40"
                            : "text-starlight/50 hover:text-starlight"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <PollList
                  simAccountPublicKey={effectiveKey}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  refreshKey={refreshKey}
                  filter={filter}
                />
              </div>

              {/* View area */}
              <div>
                {selectedId === null ? (
                  <div className="glass-card p-12 text-center text-starlight">
                    <div className="text-4xl mb-3">🗳️</div>
                    <p className="text-sm">Select an active ballot from the list to inspect vote weights and verify results on-chain.</p>
                  </div>
                ) : (
                  <PollView
                    pollId={selectedId}
                    publicKey={effectiveKey}
                    onChanged={bumpRefresh}
                  />
                )}
              </div>
            </div>
          )}

          {activeTab === "create" && (
            <div className="max-w-xl">
              <CreatePollForm publicKey={effectiveKey} onCreated={bumpRefresh} />
            </div>
          )}

          {activeTab === "activity" && <ActivityFeed />}
        </section>
      </main>

      {/* Footer bar */}
      <footer className="border-t border-ink-line/30 py-6 text-center text-[10px] font-mono text-starlight/30 relative z-10 bg-ink/20">
        PollChain · Decoupled Verification System · Powered by Stellar Consensus Protocol (SCP)
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <ConfettiCanvas />
      <MainDashboard />
    </ToastProvider>
  );
}
