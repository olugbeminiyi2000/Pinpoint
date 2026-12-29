// The loader's types as a host app sees them in the packed copy (host-types/, tools/pack-for-host.mjs)
// must match the source: written by hand, so these checks fail, in the typecheck and here, if the
// source changes and they do not.
import type { AppContext } from "@pinpointjs/shared";
import { describe, expectTypeOf, it } from "vitest";
import type * as Host from "../../host-types/api";
import type { LoaderOptions, PinpointHub, startPinpoint } from "../index";

describe("the loader's types for host apps", () => {
  it("take the same options and give the same answer as the loader", () => {
    expectTypeOf<Host.LoaderOptions>().toEqualTypeOf<LoaderOptions>();
    expectTypeOf<typeof Host.startPinpoint>().toEqualTypeOf<typeof startPinpoint>();
  });

  it("let the app use only what window.__pinpoint really has, and tell it what the loader takes", () => {
    expectTypeOf<PinpointHub>().toExtend<Host.PinpointHub>();
    expectTypeOf<Record<string, Host.ContextValue>>().toEqualTypeOf<AppContext>();
  });
});
