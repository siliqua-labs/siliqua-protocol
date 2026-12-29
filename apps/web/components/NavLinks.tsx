"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./SiteHeader.module.css";
import { WalletButton } from "./WalletButton";
import { XLink } from "./XLink";

const links = [
  ["/", "Indexes"],
  ["/narratives", "Narratives"],
  ["/markets", "Markets"],
  ["/portfolio", "Portfolio"],
  ["/methodology", "Methodology"],
  ["/oracle", "Oracle"],
] as const;

const tools = [
  ["/carat", "Carat", "Rent GPUs through one agent endpoint", true],
  ["/uncia", "Uncia", "Run your own model on a rented GPU", true],
  ["/exagium", "Exagium", "Weigh a paid price against GRI", true],
  ["/trutina", "Trutina", "GRI badges on provider pricing pages", false],
] as const;

export function NavLinks({ carat }: { carat: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  // A deployment without the Carat service has no Carat, Uncia or Exagium page.
  const visibleTools = tools.filter(
    ([, , , needsCarat]) => carat || !needsCarat,
  );
  const isOn = (href: string) =>
    href === "/"
      ? path === "/" || path.startsWith("/gpu")
      : path.startsWith(href);
  const onTool = visibleTools.some(([href]) => isOn(href));

  useEffect(() => {
    if (!toolsOpen) return;
    // Only taps outside the whole nav close it: in the phone menu, collapsing on pointerdown would move
    // the buttons below out from under the finger.
    const close = (event: Event) => {
      if (!nav.current?.contains(event.target as Node)) setToolsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setToolsOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [toolsOpen]);
  return (
    <>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls="primary-nav"
        onClick={() => setOpen((o) => !o)}
      >
        Menu
      </button>
      <nav
        id="primary-nav"
        ref={nav}
        aria-label="Primary"
        className={`${styles.nav} ${open ? styles.open : ""}`}
      >
        {links.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={isOn(href) ? "page" : undefined}
            onClick={() => {
              setOpen(false);
              setToolsOpen(false);
            }}
          >
            {label}
          </Link>
        ))}
        <div className={styles.group}>
          <button
            type="button"
            className={styles.groupButton}
            aria-expanded={toolsOpen}
            aria-controls="tools-menu"
            aria-current={onTool ? "true" : undefined}
            onClick={() => setToolsOpen((o) => !o)}
          >
            Tools
          </button>
          <div id="tools-menu" className={styles.menu} hidden={!toolsOpen}>
            {visibleTools.map(([href, label, note]) => (
              <Link
                key={href}
                href={href}
                aria-current={isOn(href) ? "page" : undefined}
                onClick={() => {
                  setOpen(false);
                  setToolsOpen(false);
                }}
              >
                <strong>{label}</strong>
                <span>{note}</span>
              </Link>
            ))}
          </div>
        </div>
        <div className={styles.extras}>
          <WalletButton />
          <XLink />
        </div>
      </nav>
    </>
  );
}
