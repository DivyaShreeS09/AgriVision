"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Map,
  ShoppingBag,
  Gavel,
  HandCoins,
  BarChart3,
  Settings,
  LogOut,
  Info,
  X,
  Menu,
  Sprout,
  Landmark,
  MessageCircleQuestion,
} from "lucide-react";
import { motion } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import { backendApi } from "@/services/api";
import { useLanguage } from "@/components/providers/Language";
import Brand from "@/components/ui/Brand";
import ExperienceControl from "@/components/providers/Experience";

const navItems = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "My Farms", href: "/farms", icon: Map },
  { name: "Monitoring", href: "/monitoring", icon: BarChart3 },
  { name: "Crop planning", href: "/planning", icon: Sprout },
  { name: "Ask AgriVision", href: "/assistant", icon: MessageCircleQuestion },
  { name: "Alerts and schemes", href: "/support", icon: Landmark },
  { name: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { name: "Auctions", href: "/auctions", icon: Gavel },
  { name: "Loans", href: "/loans", icon: HandCoins },
  { name: "Action Room", href: "/action-rooms", icon: Info },
];
const tamilNav: Record<string, string> = {
  Dashboard: "முகப்பு",
  "My Farms": "என் வயல்கள்",
  Monitoring: "வயல் கண்காணிப்பு",
  Marketplace: "சந்தை",
  Auctions: "ஏலம்",
  Loans: "நிதிக் கல்வி",
  "Action Room": "குழுப் பணிகள்",
  "Crop planning": "பயிர்த் திட்டம்",
  "Ask AgriVision": "AgriVision-ஐக் கேளுங்கள்",
  "Alerts and schemes": "எச்சரிக்கை, திட்டங்கள்",
};

export default function Sidebar() {
  const { text } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButton.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        menuButton.current?.focus();
      }
      if (event.key === "Tab") {
        const controls = [
          ...(drawer.current?.querySelectorAll<HTMLElement>(
            'a[href],button,select,input,textarea,[tabindex="0"]',
          ) ?? []),
        ].filter((element) => element.getClientRects().length && !element.matches(":disabled"));
        const first = controls[0],
          last = controls.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || !drawer.current?.contains(document.activeElement))
        ) {
          event.preventDefault();
          last?.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last || !drawer.current?.contains(document.activeElement))
        ) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [isOpen]);

  function closeNavigation() {
    setIsOpen(false);
    menuButton.current?.focus();
  }

  useEffect(() => {
    const fetchRole = async () => {
      try {
        const { data } = await backendApi.get("/users/me");
        if (data.success) {
          setUserRole(data.data.role);
        }
      } catch {
        console.error("Sidebar role fetch failed");
      }
    };
    fetchRole();
  }, []);

  const filteredNavItems = navItems.filter((item) => {
    if (!userRole) return item.name === "Dashboard";

    if (userRole === "admin" || userRole === "superadmin") return true;

    if (userRole === "banker") {
      return ["Dashboard", "Monitoring", "Loans", "Action Room"].includes(item.name);
    }

    if (userRole === "trader") {
      return ["Dashboard", "Marketplace", "Auctions", "Action Room"].includes(item.name);
    }

    if (userRole === "farmer") {
      return [
        "Dashboard",
        "Ask AgriVision",
        "My Farms",
        "Monitoring",
        "Crop planning",
        "Alerts and schemes",
        "Marketplace",
        "Auctions",
        "Loans",
        "Action Room",
      ].includes(item.name);
    }

    return true;
  });

  const sidebarContent = (
    <div className="vision-sidebar flex flex-col h-full overflow-y-auto overscroll-contain">
      <div className="border-b">
        <Brand />
      </div>

      <nav aria-label={text("Main navigation", "முதன்மை வழிசெலுத்தல்")} className="flex-1">
        {[
          {
            title: text("Workspace", "பணியிடம்"),
            names: ["Dashboard", "Ask AgriVision", "Alerts and schemes"],
          },
          {
            title: text("Field operations", "வயல் பணிகள்"),
            names: ["My Farms", "Monitoring", "Crop planning"],
          },
          { title: text("Market operations", "சந்தைப் பணிகள்"), names: ["Marketplace", "Auctions"] },
          { title: text("Management", "நிர்வாகம்"), names: ["Action Room", "Loans"] },
        ].map((group) => {
          const items = filteredNavItems.filter((item) => group.names.includes(item.name));
          if (!items.length) return null;
          return (
            <section key={group.title}>
              <p>{group.title}</p>
              <div>
                {items.map((item) => {
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      aria-current={isActive ? "page" : undefined}
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      className="vision-nav-link"
                    >
                      {isActive && (
                        <motion.span
                          layoutId={isOpen ? "active-drawer" : "active-pill"}
                          className="vision-nav-mark"
                          transition={{ type: "spring", stiffness: 420, damping: 36 }}
                          aria-hidden="true"
                        />
                      )}
                      <item.icon size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {text(item.name === "Loans" ? "Finance education" : item.name, tamilNav[item.name])}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </nav>

      <div className="vision-sidebar-foot">
        <ExperienceControl />
        {logoutError && (
          <p role="alert">
            {text("Sign out failed. Please retry.", "வெளியேற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.")}
          </p>
        )}
        <div>
          <Link
            href="/settings"
            onClick={() => setIsOpen(false)}
            aria-current={pathname === "/settings" ? "page" : undefined}
            className="vision-nav-link"
          >
            <Settings size={18} strokeWidth={1.75} aria-hidden="true" />
            {text("Settings", "அமைப்புகள்")}
          </Link>
          <button
            onClick={async () => {
              try {
                await backendApi.post("/users/logout");
                router.replace("/login");
              } catch {
                setLogoutError(true);
              }
            }}
            className="vision-nav-link w-full"
          >
            <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
            {text("Sign Out", "வெளியேறு")}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 h-screen fixed left-0 top-0 z-50">{sidebarContent}</aside>

      {/* Mobile Menu Button */}
      <button
        type="button"
        aria-label={text("Open navigation", "வழிசெலுத்தலைத் திறக்கவும்")}
        aria-expanded={isOpen}
        ref={menuButton}
        onClick={() => setIsOpen(true)}
        className="vision-tool lg:hidden! fixed top-2.5 left-2 z-50"
      >
        <Menu size={24} />
      </button>

      {/* Mobile Sidebar (Drawer) */}
      <>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onClick={closeNavigation}
              className="lg:hidden fixed inset-0 bg-[#061810]/70 backdrop-blur-sm z-[100]"
            />
            <motion.aside
              ref={drawer}
              aria-label={text("Mobile navigation", "கைபேசி வழிசெலுத்தல்")}
              onKeyDown={(event) => {
                if (event.key === "Escape") closeNavigation();
              }}
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="lg:hidden fixed top-0 left-0 w-66 h-dvh z-[101]"
            >
              {sidebarContent}
              <button
                type="button"
                aria-label={text("Close navigation", "வழிசெலுத்தலை மூடவும்")}
                ref={closeButton}
                onClick={closeNavigation}
                className="absolute top-3 right-[-52px] grid size-11 place-items-center rounded-lg border border-border bg-card text-foreground lg:hidden"
              >
                <X size={20} />
              </button>
            </motion.aside>
          </>
        )}
      </>
    </>
  );
}
