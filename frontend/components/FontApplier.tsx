"use client";

import { useEffect } from "react";

/** Reads the persisted font-style preference and applies it to <html data-font>. */
export default function FontApplier() {
  useEffect(() => {
    const stored = localStorage.getItem("qf-font-style") ?? "clean";
    document.documentElement.setAttribute("data-font", stored);
  }, []);
  return null;
}
