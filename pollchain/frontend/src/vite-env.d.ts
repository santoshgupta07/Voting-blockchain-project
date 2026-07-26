/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_POLLCHAIN_CONTRACT_ID: string;
  readonly VITE_SOROBAN_RPC_URL?: string;
  readonly VITE_NETWORK_PASSPHRASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
