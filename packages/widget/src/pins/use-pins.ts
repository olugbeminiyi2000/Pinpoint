import type { EnvironmentName, Permission, Pin } from "@pinpointjs/shared";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { SendError, type ApiClient } from "../send/api-client";

export const PINS_FRESH_MS = 30_000;
export const PAGE_LOOK_MS = 500;

export type PinsState = {
  page: string;
  pins: Pin[] | null;
  more: boolean;
  held: Permission[];
  failed: string | null;
  signedOut: boolean;
  reload: () => void;
};

export function usePins(api: Pick<ApiClient, "pins" | "permissions">, win: Window, environment: EnvironmentName, enabled: boolean, fresh: number): PinsState {
  const [page, setPage] = useState(() => win.location.pathname);
  const [pins, setPins] = useState<Pin[] | null>(null);
  const [more, setMore] = useState(false);
  const [held, setHeld] = useState<Permission[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const asked = useRef(0);

  const read = useCallback(() => {
    if (!enabled) return;
    const n = ++asked.current;
    const forPage = page;
    Promise.all([api.pins(environment, forPage), api.permissions()]).then(
      ([got, permissions]) => {
        if (n !== asked.current) return;
        setPins(got.items);
        setMore(got.more);
        setHeld(permissions);
        setFailed(null);
        setSignedOut(false);
      },
      (error: Error) => {
        if (n !== asked.current) return;
        if (error instanceof SendError && error.signedOut) {
          setSignedOut(true);
          setPins([]);
          return;
        }
        setFailed(error.message);
      },
    );
  }, [api, environment, page, enabled]);

  useEffect(() => {
    setPins(null);
    setFailed(null);
    read();
  }, [read]);
  useEffect(() => {
    if (fresh > 0) read();
  }, [fresh]);

  useEffect(() => {
    const look = setInterval(() => {
      if (win.location.pathname !== page) setPage(win.location.pathname);
    }, PAGE_LOOK_MS);
    const again = setInterval(() => {
      if (win.document.visibilityState === "visible") read();
    }, PINS_FRESH_MS);
    const back = () => {
      if (win.document.visibilityState === "visible") read();
    };
    win.document.addEventListener("visibilitychange", back);
    win.addEventListener("focus", back);
    return () => {
      win.removeEventListener("focus", back);
      clearInterval(look);
      clearInterval(again);
      win.document.removeEventListener("visibilitychange", back);
    };
  }, [win, page, read]);

  return { page, pins, more, held, failed, signedOut, reload: read };
}
