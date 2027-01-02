// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFrom } from "../install";
import { startPinpoint } from "../start";

vi.mock("../start", () => ({ startPinpoint: vi.fn(() => true) }));
beforeEach(() => vi.clearAllMocks());
const script = (site = "shop", src = "https://pinpoint.example.com/widget/install.js") => {
  const el = document.createElement("script");
  el.src = src;
  el.dataset.site = site;
  return el;
};
describe("the standalone installation", () => {
  it("discovers the self-hosted server and public project key without build facts", () => {
    expect(installFrom(script())).toBe(true);
    expect(startPinpoint).toHaveBeenCalledWith({ project: "shop", server: "https://pinpoint.example.com" });
  });
  it("supports a server under a path and an explicit environment", () => {
    const el = script("shop", "https://company.example.com/pinpoint/widget/install.js");
    el.dataset.environment = "production";
    installFrom(el);
    expect(startPinpoint).toHaveBeenCalledWith({ project: "shop", server: "https://company.example.com/pinpoint" });
  });
  it("fails harmlessly on missing, invalid or unsupported configuration", () => {
    const badEnvironment = script();
    badEnvironment.dataset.environment = "staging";
    for (const el of [null, script(""), script("../../other"), script("shop", "data:text/javascript,hello"), script("shop", "https://company.example.com/wrong.js"), badEnvironment]) {
      expect(installFrom(el)).toBe(false);
    }
    expect(startPinpoint).not.toHaveBeenCalled();
  });
});
