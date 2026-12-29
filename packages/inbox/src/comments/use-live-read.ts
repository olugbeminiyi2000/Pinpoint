// A read that follows its address (the comments page's list, counts and chosen comment): when the
// address changes, what is shown stays until the new answer comes, marked as being read again, so
// choosing a filter never empties the page for a moment. It stays fresh like every inbox page
// (D-104), and an answer that comes after a newer read is dropped. A null address reads nothing.
import { useCallback, useEffect, useRef, useState } from "react";
import type * as z from "zod/mini";
import { ApiFailure, messageOf, request } from "../lib/api";
import { useFreshen } from "../lib/use-freshen";

export type LiveRead<T> = {
  data: T | null;
  // The address `data` was read from: a part may show it only while it matches its own.
  from: string | null;
  failed: { message: string; status: number } | null;
  reading: boolean;
};

export function useLiveRead<S extends z.ZodMiniType>(path: string | null, schema: S, what: string, every?: number) {
  const [read, setRead] = useState<LiveRead<z.infer<S>>>({ data: null, from: null, failed: null, reading: path !== null });
  const latest = useRef(0);

  const run = useCallback(
    (quiet: boolean) => {
      const mine = ++latest.current;
      if (path === null) return;
      if (!quiet) setRead((r) => ({ ...r, reading: true }));
      request("GET", path, schema, what)
        .then((data) => mine === latest.current && setRead({ data, from: path, failed: null, reading: false }))
        .catch((error: unknown) => {
          if (mine !== latest.current) return;
          // A background read that fails keeps what is shown: the next one tries again.
          if (quiet) return;
          setRead((r) => ({ ...r, failed: { message: messageOf(error), status: error instanceof ApiFailure ? error.status : 0 }, reading: false }));
        });
    },
    [path, schema, what],
  );

  useEffect(() => {
    run(false);
    return () => {
      latest.current++;
    };
  }, [run]);

  useFreshen(() => run(true), path !== null && read.data !== null && read.failed === null, every);

  // What a change sent back (an action, a reply): shown at once, and any read still on its way is
  // dropped, since it was asked before the change.
  const set = useCallback(
    (data: z.infer<S>) => {
      latest.current++;
      setRead({ data, from: path, failed: null, reading: false });
    },
    [path],
  );

  return { ...read, reload: () => run(false), refresh: () => run(true), set };
}
