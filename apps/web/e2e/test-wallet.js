/*
 * A Wallet Standard wallet for browser tests, run in the page before the app
 * loads. It holds one throwaway devnet test key, passed in as
 * window.__TEST_WALLET_KEY (the 64 numbers of a Solana key file), and signs
 * whatever the app asks without a prompt. Never give it a key that holds
 * anything real. window.__TEST_WALLET may set { reject: true } to refuse
 * every signature as a person would, or { chains: [...] } for another network.
 */
(() => {
  const secret = Uint8Array.from(window.__TEST_WALLET_KEY);
  const publicKey = secret.slice(32, 64);
  const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const base58 = (bytes) => {
    let n = 0n;
    for (const b of bytes) n = n * 256n + BigInt(b);
    let out = "";
    while (n > 0n) {
      out = ALPHABET[Number(n % 58n)] + out;
      n /= 58n;
    }
    for (const b of bytes) {
      if (b !== 0) break;
      out = "1" + out;
    }
    return out;
  };
  // PKCS#8 wrapping of an Ed25519 seed, so WebCrypto can import it.
  const pkcs8 = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...secret.slice(0, 32)]);
  const key = crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);

  const options = window.__TEST_WALLET ?? {};
  const CHAINS = options.chains ?? ["solana:devnet"];
  const account = Object.freeze({
    address: base58(publicKey),
    publicKey,
    chains: CHAINS,
    features: ["solana:signTransaction"],
    label: "Test wallet",
  });
  const listeners = new Set();
  const wallet = {
    version: "1.0.0",
    name: "Test wallet",
    icon: "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#1A211E"/></svg>'),
    chains: CHAINS,
    accounts: [],
    features: {
      "standard:connect": {
        version: "1.0.0",
        connect: async () => {
          wallet.accounts = [account];
          for (const l of listeners) l({ accounts: wallet.accounts });
          return { accounts: wallet.accounts };
        },
      },
      "standard:disconnect": {
        version: "1.0.0",
        disconnect: async () => {
          wallet.accounts = [];
          for (const l of listeners) l({ accounts: wallet.accounts });
        },
      },
      "standard:events": {
        version: "1.0.0",
        on: (event, listener) => {
          if (event !== "change") return () => {};
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0],
        signTransaction: async (...inputs) =>
          Promise.all(
            inputs.map(async ({ transaction }) => {
              if (options.reject) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
              // Wire format: a short-vec count of signatures, the signatures, then the message.
              let count = 0;
              let offset = 0;
              for (let shift = 0; ; shift += 7) {
                const byte = transaction[offset++];
                count |= (byte & 0x7f) << shift;
                if (!(byte & 0x80)) break;
              }
              const message = transaction.slice(offset + count * 64);
              const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", await key, message));
              const signed = transaction.slice();
              signed.set(signature, offset); // the fee payer signs first, and this wallet is the fee payer
              window.__TEST_WALLET_SIGNED = (window.__TEST_WALLET_SIGNED ?? 0) + 1;
              return { signedTransaction: signed };
            })
          ),
      },
    },
  };

  const register = ({ register }) => register(wallet);
  window.addEventListener("wallet-standard:app-ready", ({ detail }) => register(detail));
  window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
})();
