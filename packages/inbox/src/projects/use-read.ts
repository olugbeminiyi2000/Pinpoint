import { useCallback, useEffect, useRef, useState } from "react";
import type * as z from "zod/mini";
import { ApiFailure, messageOf, request } from "../lib/api";
import { useFreshen } from "../lib/use-freshen";

export type Read<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "failed"; message: string; status: number };

export function useRead<S extends z.ZodMiniType>(path: string, schema: S, what: string, live = true) {
  const [read, setRead] = useState<Read<z.infer<S>>>({ state: "loading" });
  const latest = useRef(0);

  const load = useCallback(
    (quiet = false) => {
      const mine = ++latest.current;
      if (!quiet) setRead({ state: "loading" });
      request("GET", path, schema, what)
        .then((data) => mine === latest.current && setRead({ state: "ready", data }))
        .catch((error: unknown) => mine === latest.current && setRead({ state: "failed", message: messageOf(error), status: error instanceof ApiFailure ? error.status : 0 }));
    },
    [path, schema, what],
  );

  const freshen = useCallback(() => {
    const mine = ++latest.current;
    request("GET", path, schema, what)
      .then((data) => mine === latest.current && setRead({ state: "ready", data }))
      .catch(() => undefined);
  }, [path, schema, what]);

  useEffect(() => {
    load();
    return () => {
      latest.current++;
    };
  }, [load]);

  useFreshen(freshen, live && read.state === "ready");

  return { read, load, set: (data: z.infer<S>) => setRead({ state: "ready", data }) };
}
