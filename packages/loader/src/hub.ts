import type { AppContext, BuildInfo, EnvironmentName, ErrorRecord, RequestRecord, StepRecord } from "@pinpointjs/shared";

export const HUB_VERSION = 1;

export type PinpointHub = {
  version: typeof HUB_VERSION;
  project: string;
  server: string;
  build: BuildInfo | null;
  standalone?: { environment: EnvironmentName };
  reviewCode?: string;
  requests(): RequestRecord[];
  errors(): ErrorRecord[];
  steps(): StepRecord[];
  context(): AppContext;
  setContext(values: AppContext): void;
  launcher: { hide(): void; show(): void };
  isOurs: (node: EventTarget | null) => boolean;
  intercept: ((event: Event) => boolean) | null;
  asked: boolean;
};

export const SHIELDED_EVENTS = "pointerdown pointerup mousedown mouseup click dblclick contextmenu touchstart touchend focusin focusout focus blur keydown keyup keypress beforeinput input wheel".split(" ");

declare global {
  interface Window {
    __pinpoint?: PinpointHub;
  }
}
