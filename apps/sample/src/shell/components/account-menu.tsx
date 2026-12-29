"use client";

import { Menu } from "@base-ui/react/menu";
import { ChevronDown, LogOut, Settings, User } from "lucide-react";
import { announce } from "@/shell/lib/notice";

// The account menu (a Base UI menu, drawn in a portal at the end of the page).
export function AccountMenu() {
  return (
    <Menu.Root>
      <Menu.Trigger className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-left hover:bg-canvas lg:min-h-9">
        <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">AM</span>
        <span className="hidden sm:block">
          <span className="block text-sm font-medium text-ink">Alex Morgan</span>
          <span className="block text-xs text-faint">Shop manager</span>
        </span>
        <ChevronDown aria-hidden className="size-4 text-faint" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end">
          <Menu.Popup className="min-w-52 rounded-xl border border-line bg-surface p-1 text-sm shadow-lg outline-none">
            <Menu.Item className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-ink data-[highlighted]:bg-canvas" onClick={() => announce("Profiles are not part of this demo shop.")}>
              <User aria-hidden className="size-4" />Your profile
            </Menu.Item>
            <Menu.Item className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-ink data-[highlighted]:bg-canvas" onClick={() => announce("Settings are not part of this demo shop.")}>
              <Settings aria-hidden className="size-4" />Shop settings
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Item className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-bad data-[highlighted]:bg-bad-soft" onClick={() => announce("This is a demo shop: there is nothing to sign out of.")}>
              <LogOut aria-hidden className="size-4" />Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
