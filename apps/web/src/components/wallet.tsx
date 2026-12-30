"use client";
/**
 * Wallets, through the Wallet Standard: any Solana wallet installed in the
 * browser shows up on its own. The chosen account is remembered on this
 * device only.
 */
import { SelectedWalletAccountContextProvider, useSelectedWalletAccount, useWalletAccountTransactionSigner } from "@solana/react";
import type { TransactionModifyingSigner } from "@solana/kit";
import { getWalletFeature, uiWalletAccountBelongsToUiWallet, useConnect, useDisconnect, type UiWallet, type UiWalletAccount } from "@wallet-standard/react";
import type { StandardConnectFeature } from "@wallet-standard/features";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CHAIN } from "@/lib/chain";

const KEY = "overflow:wallet";
const stateSync = {
  getSelectedWallet: () => (typeof window === "undefined" ? null : window.localStorage.getItem(KEY)),
  storeSelectedWallet: (key: string) => window.localStorage.setItem(KEY, key),
  deleteSelectedWallet: () => window.localStorage.removeItem(KEY),
};
const canSign = (wallet: UiWallet) =>
  wallet.chains.some((c) => c.startsWith("solana:")) && wallet.features.includes("solana:signTransaction");

export function WalletProvider({ children }: { children: React.ReactNode }) {
  return (
    <SelectedWalletAccountContextProvider filterWallets={canSign} stateSync={stateSync}>
      <Reconnect />
      {children}
    </SelectedWalletAccountContextProvider>
  );
}

/**
 * Most wallets list no accounts after a page load until the site connects
 * again. This asks the remembered wallet once, silently: a wallet that still
 * trusts the site answers without a prompt, and any other says no quietly.
 */
function Reconnect() {
  const [account, , wallets] = useSelectedWalletAccount();
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (account) return;
    const saved = stateSync.getSelectedWallet()?.split(":")[0];
    const wallet = wallets.find((w) => w.name === saved);
    if (!wallet || wallet.accounts.length > 0 || tried.current.has(wallet.name) || !wallet.features.includes("standard:connect")) return;
    tried.current.add(wallet.name);
    const feature = getWalletFeature(wallet, "standard:connect") as StandardConnectFeature["standard:connect"];
    feature.connect({ silent: true }).catch(() => {});
  }, [account, wallets]);
  return null;
}

/** False on the server and in the first render, so wallet state never mismatches the server’s HTML. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
}

export interface WalletState {
  /** Undefined until the page has loaded in the browser. */
  ready: boolean;
  account: UiWalletAccount | undefined;
  wallets: UiWallet[];
  /** The account can’t sign for devnet: its wallet is set to another network. */
  wrongNetwork: boolean;
}

export function useWallet(): WalletState {
  const [account, , wallets] = useSelectedWalletAccount();
  const ready = useMounted();
  return {
    ready,
    account: ready ? account : undefined,
    wallets: ready ? wallets : [],
    wrongNetwork: Boolean(ready && account && !account.chains.includes(CHAIN)),
  };
}

/** Renders `children` with a signer for the connected account. Hooks need an account, so this only mounts with one. */
export function WithSigner({
  account,
  children,
}: {
  account: UiWalletAccount;
  children: (signer: TransactionModifyingSigner) => React.ReactNode;
}) {
  const signer = useWalletAccountTransactionSigner(account, CHAIN);
  return <>{children(signer)}</>;
}

function WalletChoice({ wallet, onConnected }: { wallet: UiWallet; onConnected: (account: UiWalletAccount) => void }) {
  const [connecting, connect] = useConnect(wallet);
  const [error, setError] = useState<string>();
  return (
    <li>
      <button
        type="button"
        disabled={connecting}
        onClick={async () => {
          setError(undefined);
          try {
            const accounts = await connect();
            if (accounts[0]) onConnected(accounts[0]);
            else setError("It shared no account.");
          } catch (e) {
            setError(/reject|denied|cancel|declin|closed/i.test(String((e as Error)?.message)) ? "You cancelled." : "It didn’t connect. Try again.");
          }
        }}
        className="flex min-h-11 w-full items-center gap-3 px-5 py-2 text-left hover:underline disabled:opacity-60"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URLs */}
        <img src={wallet.icon} alt="" width={24} height={24} className="size-6" />
        {connecting ? `Connecting to ${wallet.name}…` : wallet.name}
      </button>
      {error && <p className="px-5 pb-2 text-caption text-slate">{error}</p>}
    </li>
  );
}

function Disconnect({ wallet, onDone }: { wallet: UiWallet; onDone: () => void }) {
  const [busy, disconnect] = useDisconnect(wallet);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        await disconnect().catch(() => {});
        onDone();
      }}
      className="min-h-11 w-full px-5 py-2 text-left hover:underline"
    >
      Disconnect
    </button>
  );
}

/**
 * The header's wallet link: "Connect a wallet", or the connected address.
 * `big` makes it a full button, for the Rank panel and My picks when no wallet
 * is connected. `full` is the menu's on phones: a button as wide as the menu,
 * with the whole short address, and its list of wallets opens inside the menu.
 */
export function WalletButton({ big = false, full = false }: { big?: boolean; full?: boolean }) {
  const [account, setAccount, allWallets] = useSelectedWalletAccount();
  const ready = useMounted();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const wallets = ready ? allWallets : [];
  const connected = ready ? account : undefined;
  const owner = connected ? wallets.find((w) => uiWalletAccountBelongsToUiWallet(connected, w)) : undefined;
  const forget = () => {
    setAccount(undefined);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className={full ? "relative wallet-big wallet-full" : big ? "relative wallet-big" : "relative"}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={big || full ? "btn" : "min-h-11 py-2.5 text-body underline decoration-1 underline-offset-[0.24em] hover:decoration-2"}
      >
        {(big || full) && !connected ? (
          "Connect a wallet"
        ) : connected && full ? (
          <span className="tabular">
            Wallet {connected.address.slice(0, 4)}…{connected.address.slice(-4)}
          </span>
        ) : connected ? (
          <span className="tabular">
            <span className="hidden sm:inline">Wallet </span>
            {/* The narrowest phones get the first four characters only, so the bar stays on one line. */}
            {connected.address.slice(0, 4)}…
            <span className="hidden min-[390px]:inline">{connected.address.slice(-4)}</span>
          </span>
        ) : (
          <>
            Connect<span className="hidden sm:inline"> a wallet</span>
          </>
        )}
      </button>
      {open && (
        <div className="wallet-menu">
          {connected ? (
            <>
              <p className="px-5 py-2 text-caption text-slate">
                Connected with {owner?.name ?? "your wallet"}
              </p>
              {owner ? (
                <Disconnect wallet={owner} onDone={forget} />
              ) : (
                <button type="button" onClick={forget} className="min-h-11 w-full px-5 py-2 text-left hover:underline">
                  Disconnect
                </button>
              )}
            </>
          ) : wallets.length > 0 ? (
            <ul aria-label="Wallets in this browser">
              {wallets.map((w) => (
                <WalletChoice
                  key={w.name}
                  wallet={w}
                  onConnected={(a) => {
                    setAccount(a);
                    setOpen(false);
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="px-5 py-2 text-caption">
              No Solana wallet in this browser. Install one such as Phantom, Solflare or Backpack, then reload this page.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
