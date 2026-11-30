import { useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import type { MarketCapList } from "../lib/marketCap";

let cache: MarketCapList | null = null;
let loading: Promise<MarketCapList | null> | null = null;

function load(): Promise<MarketCapList | null> {
  if (!loading) {
    loading = apiFetch("/api/market-cap")
      .then((r) => (r.ok ? (r.json() as Promise<MarketCapList>) : null))
      .catch(() => null)
      .then((list) => {
        cache = list?.symbols ? list : null;
        // let the next screen retry if the bridge wasn't reachable
        if (!cache) loading = null;
        return cache;
      });
  }
  return loading;
}

/** Large / mid / small cap lookup from the bridge; null until loaded. */
export function useMarketCaps(): MarketCapList | null {
  const [list, setList] = useState<MarketCapList | null>(cache);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    load().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, []);
  return list;
}
