export type LoaderOptions = {
  project: string;
  server: string;
  build?: string | undefined;
};

export function startPinpoint(options: LoaderOptions): boolean;

export type ContextValue = string | number | boolean | null;

export type PinpointHub = {
  project: string;
  server: string;
  setContext(values: Record<string, ContextValue>): void;
};
