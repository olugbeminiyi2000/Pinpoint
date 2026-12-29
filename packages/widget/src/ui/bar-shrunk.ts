// Whether the bar was last shrunk into the corner button while picking (D-064, D-065), kept in this
// browser for every project, so picking starts the way the reviewer left it.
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
    // The browser refuses storage: the choice lasts until the page closes.
  }
}
