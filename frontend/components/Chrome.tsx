"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";

export default function Chrome() {
  const pathname = usePathname();

  return (
    <nav className="chrome">
      <div className="chrome-top">
        <Link className="chrome-brand" href="/">
          <span className="dot" />
          QuoteForge
        </Link>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <Link className="w-btn ghost sm" href="/settings">
            Settings
          </Link>
        </div>
      </div>
      <div className="tabs">
        <Link
          className="tab"
          href="/"
          data-active={pathname === "/" ? "true" : "false"}
        >
          Templates
        </Link>
        <Link
          className="tab"
          href="/history"
          data-active={pathname === "/history" ? "true" : "false"}
        >
          History
        </Link>
      </div>
    </nav>
  );
}
