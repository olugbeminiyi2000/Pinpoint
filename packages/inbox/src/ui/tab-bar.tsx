// A page's tabs, each one its own address (D-103): the pill slides to the tab chosen, the arrow
// keys move between tabs, and only the chosen tab's part of the page is drawn.
import { Tabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";
import "./tab-bar.css";

export type TabChoice<T extends string> = { value: T; label: string; icon: ReactNode; count?: number };

export function TabBar<T extends string>({ label, tabs, value, onChange, children }: { label: string; tabs: TabChoice<T>[]; value: T; onChange: (value: T) => void; children: ReactNode }) {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(next as T)} className="tab-bar">
      <div className="tab-strip">
        <Tabs.List className="tab-list" aria-label={label}>
          {tabs.map((tab) => (
            <Tabs.Tab key={tab.value} value={tab.value} className="tab">
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined ? <span className="tab-count">{tab.count.toLocaleString("en")}</span> : null}
            </Tabs.Tab>
          ))}
          <Tabs.Indicator className="tab-pill" />
        </Tabs.List>
      </div>
      <Tabs.Panel value={value} className="tab-panel">
        {children}
      </Tabs.Panel>
    </Tabs.Root>
  );
}
