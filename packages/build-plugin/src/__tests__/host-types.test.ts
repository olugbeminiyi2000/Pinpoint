import { describe, expectTypeOf, it } from "vitest";
import type * as Host from "../../host-types/next";
import type { PinpointOptions, withPinpoint } from "../next/with-pinpoint";

describe("withPinpoint's types for host apps", () => {
  it("take the same options, and the real withPinpoint can be called as they say", () => {
    expectTypeOf<Host.PinpointOptions>().toEqualTypeOf<PinpointOptions>();
    expectTypeOf<typeof withPinpoint>().toExtend<typeof Host.withPinpoint>();
    expectTypeOf<Parameters<typeof Host.withPinpoint>>().toEqualTypeOf<[object, PinpointOptions]>();
    expectTypeOf<ReturnType<typeof Host.withPinpoint<{ distDir: string }>>>().toEqualTypeOf<{ distDir: string }>();
  });
});
