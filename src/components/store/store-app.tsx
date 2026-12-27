"use client";

import {
  BookOpen,
  House,
  LayoutGrid,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

const tabs = [
  ["/", "Home", House],
  ["/store", "Shop", LayoutGrid],
  ["/store/ilm-ai-notes", "Notes", BookOpen],
  ["/cart", "Basket", ShoppingBag],
  ["/account", "Account", UserRound],
] as const;

export function StoreApp() {
  const path = usePathname();
  const [install, setInstall] = useState<InstallEvent>();
  useEffect(() => {
    if (
      "serviceWorker" in navigator &&
      window.isSecureContext &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker
        .register("/store-sw.js")
        .catch(() => console.warn("Offline screen unavailable"));
    }
    const capture = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    const done = () => setInstall(undefined);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (
    !/^\/(?:$|(?:store|install|international|cart|account|orders)(?:\/|$))/.test(
      path,
    )
  )
    return null;
  const active = path.startsWith("/store/ilm-ai-notes")
    ? "/store/ilm-ai-notes"
    : /^\/(account|orders)/.test(path)
      ? "/account"
      : path.startsWith("/cart")
        ? "/cart"
        : path === "/"
          ? "/"
          : path === "/install"
            ? null
            : "/store";
  return (
    <>
      {install && path === "/install" && (
        <button
          className="install-action"
          onClick={() => {
            setInstall(undefined);
            void install
              .prompt()
              .catch(() =>
                window.alert(
                  "Use your browser menu to add IlmAI Store to your home screen.",
                ),
              );
          }}
        >
          Install IlmAI Store
        </button>
      )}
      <nav className="store-dock" aria-label="Mobile shopping">
        {tabs.map(([href, label, Icon]) => (
          <Link
            key={href}
            href={href}
            aria-current={active === href ? "page" : undefined}
          >
            <Icon size={22} strokeWidth={active === href ? 2.3 : 1.8} />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
