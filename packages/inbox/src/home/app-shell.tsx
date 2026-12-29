// The frame of every signed-in screen: no bar (D-106, replacing D-101's), only the person's initials
// in a round button fixed in a corner: top right on laptops and tablets, bottom right on phones,
// where a thumb reaches. It never moves or drags. It opens a menu with the name, email, the theme
// (D-159), your colours (D-180) and sign out; in local mode there is nobody to sign out, so the menu says why instead.
import { Menu } from "@base-ui/react/menu";
import type { SignedInPerson } from "@pinpointjs/shared/account";
import { Check, LogOut, Palette } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTheme, type ThemeChoice } from "../lib/theme";
import { ColoursDialog } from "./colours-dialog";
import "./app-shell.css";

const THEMES: [ThemeChoice, string][] = [
  ["computer", "Like this computer"],
  ["light", "Light"],
  ["dark", "Dark"],
];

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]![0], words[words.length - 1]![0]] : [words[0]?.[0], words[0]?.[1]];
  return letters.filter(Boolean).join("").toUpperCase() || "?";
}

// `wide`: a page that uses the whole width of a large screen (the comments page, three columns).
export function AppShell({ person, local, onSignOut, children, wide = false }: { person: SignedInPerson; local: boolean; onSignOut: () => void; children: ReactNode; wide?: boolean }) {
  const [theme, setTheme] = useTheme();
  const [colours, setColours] = useState(false);
  return (
    <div className="shell">
      <div className="account-corner">
        <Menu.Root>
          <Menu.Trigger className="avatar avatar-button" aria-label={`${person.name}: account menu`}>
            {initials(person.name)}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={6} align="end" className="menu-positioner">
              <Menu.Popup className="menu">
                <div className="menu-who">
                  <span className="menu-name">{person.name}</span>
                  {local ? null : <span className="small soft menu-email">{person.email}</span>}
                  {local ? <span className="tag">Local mode</span> : person.owner ? <span className="tag">Owner</span> : null}
                </div>
                <Menu.Separator className="menu-line" />
                <Menu.Group>
                  <Menu.GroupLabel className="menu-label">Theme</Menu.GroupLabel>
                  <Menu.RadioGroup value={theme} onValueChange={(value) => setTheme(value as ThemeChoice)}>
                    {THEMES.map(([value, words]) => (
                      <Menu.RadioItem key={value} value={value} className="menu-item">
                        <span className="menu-check" aria-hidden="true">
                          <Menu.RadioItemIndicator>
                            <Check size={16} />
                          </Menu.RadioItemIndicator>
                        </span>
                        {words}
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                </Menu.Group>
                <Menu.Item className="menu-item" onClick={() => setColours(true)}>
                  <Palette size={16} aria-hidden="true" />
                  Your colours…
                </Menu.Item>
                <Menu.Separator className="menu-line" />
                {local ? (
                  <p className="small soft menu-note">Pinpoint runs on this computer only, so there is no signing in or out.</p>
                ) : (
                  <Menu.Item className="menu-item" onClick={onSignOut}>
                    <LogOut size={16} aria-hidden="true" />
                    Sign out
                  </Menu.Item>
                )}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <ColoursDialog open={colours} onClose={() => setColours(false)} />
      <main className={`shell-main${wide ? " shell-main-wide" : ""}`}>{children}</main>
    </div>
  );
}
