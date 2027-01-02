const SHRUNK_KEY = "pp:bar";

export function readShrunk(win: Window): boolean {
  try {
    return win.localStorage.getItem(SHRUNK_KEY) === "shrunk";
  } catch {
    return false;
  }
}

export function saveShrunk(win: Window, shrunk: boolean): void {
  try {
    if (shrunk) win.localStorage.setItem(SHRUNK_KEY, "shrunk");
    else win.localStorage.removeItem(SHRUNK_KEY);
  } catch {
  }
}
