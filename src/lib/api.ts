/**
 * Calls the local bridge.
 *
 * In the browser and in `tauri dev`, `/api` goes through the Vite proxy, which
 * attaches the bridge token server-side. A built desktop app has no proxy: the
 * app starts its own bridge and hands the port and token to this page, so
 * requests go straight to 127.0.0.1 with the token header.
 */
type BridgeInfo = { port: number; token: string } | null;

let bridgePromise: Promise<BridgeInfo> | null = null;

function bridgeInfo(): Promise<BridgeInfo> {
  if (!bridgePromise) {
    bridgePromise =
      "__TAURI_INTERNALS__" in window
        ? import("@tauri-apps/api/core").then(({ invoke }) => invoke<BridgeInfo>("bridge_info"))
        : Promise.resolve(null);
    // Let a failed lookup retry on the next request instead of sticking.
    bridgePromise.catch(() => {
      bridgePromise = null;
    });
  }
  return bridgePromise;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const bridge = await bridgeInfo();
  if (!bridge) return fetch(path, init);

  const headers = new Headers(init.headers);
  headers.set("x-zubi-token", bridge.token);
  return fetch(`http://127.0.0.1:${bridge.port}${path}`, { ...init, headers });
}
