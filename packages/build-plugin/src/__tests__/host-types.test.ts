// withPinpoint's types as a host app sees them in the packed copy (host-types/,
// tools/pack-for-host.mjs) must match the source: written by hand, so these checks fail, in the
// typecheck and here, if the source changes and they do not.
import { describe, expectTypeOf, it } from "vitest";
import type * as Host from "../../host-types/next";
import type { PinpointOptions, withPinpoint } from "../next/with-pinpoint";

describe("withPinpoint's types for host apps", () => {
  it("take the same options, and the real withPinpoint can be called as they say", () => {
    expectTypeOf<Host.PinpointOptions>().toEqualTypeOf<PinpointOptions>();
    expectTypeOf<typeof withPinpoint>().toExtend<typeof Host.withPinpoint>();
    // An app passes the config and the options, nothing more (the rest are for Pinpoint's tests).
    expectTypeOf<Parameters<typeof Host.withPinpoint>>().toEqualTypeOf<[object, PinpointOptions]>();
    expectTypeOf<ReturnType<typeof Host.withPinpoint<{ distDir: string }>>>().toEqualTypeOf<{ distDir: string }>();
  });
});
