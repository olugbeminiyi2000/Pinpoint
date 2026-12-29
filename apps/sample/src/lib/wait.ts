// A short pause in the API routes, so loading looks are seen and requests take real time.
export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
