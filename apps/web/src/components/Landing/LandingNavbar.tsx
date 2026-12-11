"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  LuChevronDown,
  LuGithub,
  LuLayoutGrid,
  LuMenu,
  LuPlug,
  LuX,
} from "react-icons/lu";
import ClientImage from "@/components/ClientImage";
import ThemeIconToggle from "./ThemeIconToggle";
import { GITHUB_LINK } from "./links";

const navLinks = [
  { name: "Explore", href: "/explore" },
  { name: "Pricing", href: "/pricing" },
  { name: "Use cases", href: "/use-cases" },
  { name: "Alternatives", href: "/alternatives" },
];

const integrationLinks = [
  {
    name: "MCP server",
    description: "Use Buzrr from Claude, ChatGPT, Cursor and other AI agents",
    href: "/integrations/mcp",
    Icon: LuPlug,
  },
  {
    name: "All integrations",
    description: "Every way to connect Buzrr to your tools",
    href: "/integrations",
    Icon: LuLayoutGrid,
  },
];

const linkClass =
  "text-sm text-dark/70 dark:text-gray hover:text-dark dark:hover:text-white transition-colors";

/** Desktop "Integrations" menu: opens on click, closes on outside click/Esc. */
function IntegrationsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      // Focus goes back to the trigger only if it was inside the menu; Esc
      // pressed elsewhere, or a click outside, leaves focus where it is.
      if (ref.current?.contains(e.target as Node)) trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1 cursor-pointer ${linkClass}`}
      >
        Integrations
        <LuChevronDown
          size={14}
          className={`transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute left-1/2 -translate-x-1/2 top-full mt-3 w-80 rounded-xl border border-card-light dark:border-card-dark bg-white dark:bg-dark shadow-lg p-2">
          {integrationLinks.map(({ name, description, href, Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="flex gap-3 rounded-lg p-3 hover:bg-light-bg dark:hover:bg-card-dark transition-colors"
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-lprimary/10 dark:bg-dprimary/15 text-lprimary dark:text-dprimary">
                <Icon size={16} />
              </span>
              <span>
                <span className="block text-sm font-bold text-dark dark:text-white">
                  {name}
                </span>
                <span className="block text-xs text-dark/70 dark:text-gray">
                  {description}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const LandingNavbar = () => {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-light-bg/90 dark:bg-dark-bg/90 backdrop-blur-md border-b border-card-light/70 dark:border-card-dark/70">
      <nav className="max-w-7xl mx-auto flex items-center justify-between px-4 sm:px-6 lg:px-8 py-3">
        <Link href="/" aria-label="Buzrr home">
          <ClientImage
            props={{
              src: "/images/logo.svg",
              darksrc: "/images/logo-dark.svg",
              alt: "Buzrr Logo",
              width: 72,
              height: 72,
            }}
          />
        </Link>

        <div className="hidden md:flex items-center gap-6">
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href} className={linkClass}>
              {link.name}
            </Link>
          ))}
          <IntegrationsMenu />
          <a
            href={GITHUB_LINK}
            target="_blank"
            rel="noreferrer"
            className={`flex items-center gap-1.5 ${linkClass}`}
          >
            <LuGithub size={16} />
            GitHub
          </a>
          <ThemeIconToggle />
        </div>

        <div className="flex md:hidden items-center gap-3">
          <ThemeIconToggle />
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex items-center justify-center size-9 rounded-lg text-dark dark:text-white"
          >
            {open ? <LuX size={22} /> : <LuMenu size={22} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="md:hidden border-t border-card-light dark:border-card-dark bg-light-bg dark:bg-dark-bg px-4 pb-4">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="block py-3 text-sm font-medium text-dark dark:text-gray border-b border-card-light dark:border-card-dark"
            >
              {link.name}
            </Link>
          ))}
          <div className="py-3 border-b border-card-light dark:border-card-dark">
            <p className="text-xs font-bold uppercase tracking-wide text-dark/50 dark:text-gray/70">
              Integrations
            </p>
            {integrationLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="block pt-3 pl-3 text-sm font-medium text-dark dark:text-gray"
              >
                {link.name}
              </Link>
            ))}
          </div>
          <a
            href={GITHUB_LINK}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 py-3 text-sm font-medium text-dark dark:text-gray"
          >
            <LuGithub size={16} />
            GitHub
          </a>
        </div>
      )}
    </header>
  );
};

export default LandingNavbar;
