export const onKey = (project: string) => `pp:${project}:on`;

export function shouldWake(search: string, win: Window, project: string): boolean {
  const asked = new URLSearchParams(search).get("pp");
  const key = onKey(project);
  try {
    if (asked === "0") {
      win.localStorage.removeItem(key);
      win.sessionStorage.removeItem(key);
    } else if (asked === "review") return true;
    else if (asked !== null) win.localStorage.setItem(key, "1");
    else return win.localStorage.getItem(key) === "1" || Number(win.sessionStorage.getItem(key)) > Date.now();
  } catch {
  }
  return asked !== null && asked !== "0";
}
