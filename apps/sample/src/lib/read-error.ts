// A failed read or save is said for a person (D-039): what could not be done, why in plain words
// and what to do. Never an address or a status number on screen.
export class ReadError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function readError(status: number, what: string): ReadError {
  if (status === 0) return new ReadError(status, `Could not read ${what}: there is no connection. Check it and try again.`);
  if (status === 404) return new ReadError(status, `${what[0]!.toUpperCase()}${what.slice(1)} could not be found. It may have been removed.`);
  if (status === 409 || status === 422) return new ReadError(status, `That change was refused: ${what} has moved on since this page was opened. Open it again.`);
  return new ReadError(status, `Could not read ${what}: something went wrong on our side. Try again in a moment.`);
}

export async function getJson<T>(url: string, what: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw readError(0, what);
  }
  if (!response.ok) throw readError(response.status, what);
  return (await response.json()) as T;
}
