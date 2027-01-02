import { useCallback, useEffect, useRef, useState } from "react";
import type * as z from "zod/mini";
import { ApiFailure, messageOf, request } from "../lib/api";
import { useFreshen } from "../lib/use-freshen";

export type LiveRead<T> = {
  data: T | null;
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

  const set = useCallback(
    (data: z.infer<S>) => {
      latest.current++;
      setRead({ data, from: path, failed: null, reading: false });
    },
    [path],
  );

  return { ...read, reload: () => run(false), refresh: () => run(true), set };
}
