import { useCallback, useEffect, useState } from "react";
import {
  isConnected as freighterIsConnected,
  isAllowed,
  requestAccess,
  getAddress,
} from "@stellar/freighter-api";

interface WalletState {
  publicKey: string | null;
  connecting: boolean;
  error: string | null;
}

/**
 * Minimal Freighter connection hook — the Stellar equivalent of a
 * hand-rolled `useMetaMask` hook. No wallet-connect-style multi-wallet
 * abstraction, matching the original brief's "minimal custom hook, no
 * heavyweight libraries" constraint.
 */
export function useWallet() {
  const [state, setState] = useState<WalletState>({
    publicKey: null,
    connecting: false,
    error: null,
  });

  const connect = useCallback(async () => {
    setState((s) => ({ ...s, connecting: true, error: null }));

    const { isConnected } = await freighterIsConnected();
    if (!isConnected) {
      setState({
        publicKey: null,
        connecting: false,
        error: "Freighter isn't installed. Get it at freighter.app.",
      });
      return;
    }

    const accessResult = await requestAccess();
    if (accessResult.error) {
      setState({
        publicKey: null,
        connecting: false,
        error: accessResult.error,
      });
      return;
    }

    const addressResult = await getAddress();
    if (addressResult.error) {
      setState({
        publicKey: null,
        connecting: false,
        error: addressResult.error,
      });
      return;
    }

    setState({
      publicKey: addressResult.address,
      connecting: false,
      error: null,
    });
  }, []);

  const disconnect = useCallback(() => {
    // Freighter has no programmatic "disconnect" — this just clears local
    // state. The user revokes access from the extension itself if desired.
    setState({ publicKey: null, connecting: false, error: null });
  }, []);

  // Silently reconnect on load if the site is already authorized, so
  // users don't have to click "Connect" every single page refresh.
  useEffect(() => {
    (async () => {
      const { isConnected } = await freighterIsConnected();
      if (!isConnected) return;
      const { isAllowed: allowed } = await isAllowed();
      if (!allowed) return;
      const addressResult = await getAddress();
      if (!addressResult.error) {
        setState((s) => ({ ...s, publicKey: addressResult.address }));
      }
    })();
  }, []);

  return {
    publicKey: state.publicKey,
    connecting: state.connecting,
    error: state.error,
    connect,
    disconnect,
  };
}
