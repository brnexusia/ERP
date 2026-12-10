"use client";

import { useState, type ReactNode } from "react";

/** Accessible compact navigation in small viewports; desktop nav remains unchanged. */
export function MobileNavigation({ activeLabel, children }: {
  activeLabel: string; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button
        type="button"
        className="erp-mobile-menu-toggle"
        aria-controls="erp-main-navigation"
        aria-expanded={expanded}
        aria-label={expanded ? "Fechar menu de navegação" : "Abrir menu de navegação"}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="erp-mobile-menu-symbol" aria-hidden="true">{expanded ? "×" : "☰"}</span>
        <span>Menu</span>
        <span className="erp-mobile-menu-current">{activeLabel}</span>
      </button>
      <nav id="erp-main-navigation"
        className={expanded ? "erp-nav is-open" : "erp-nav"}
        aria-label="Navegação principal" tabIndex={0}>
        {children}
      </nav>
    </>
  );
}
