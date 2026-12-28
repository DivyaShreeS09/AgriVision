"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Command, Search, ArrowUpRight, X } from "lucide-react";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import { mayOpen } from "@/services/access";
const routes = [
  ["/dashboard", "Operations", "செயல்பாடுகள்", "01"],
  ["/farms", "Fields", "வயல்கள்", "02"],
  ["/monitoring", "Earth observation", "புவி கண்காணிப்பு", "03"],
  ["/marketplace", "Markets", "சந்தைகள்", "04"],
  ["/auctions", "Auction simulation", "மாதிரி ஏலம்", "05"],
  ["/action-rooms", "Collaboration", "குழுப் பணிகள்", "06"],
  ["/loans", "Finance education", "நிதிக் கல்வி", "07"],
  ["/planning", "Crop planning", "பயிர்த் திட்டம்", "08"],
  ["/assistant", "Ask AgriVision", "AgriVision-ஐக் கேளுங்கள்", "09"],
  ["/support", "Alerts and schemes", "எச்சரிக்கை, திட்டங்கள்", "10"],
  ["/settings", "Settings", "அமைப்புகள்", "11"],
];
export default function CommandDeck() {
  const { text } = useLanguage();
  const { data: user } = useSession();
  const router = useRouter();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  useEffect(() => {
    const modal = dialog.current;
    if (open && !modal?.open) {
      modal?.showModal();
      search.current?.focus();
    } else if (!open && modal?.open) {
      modal.close();
      trigger.current?.focus();
    }
  }, [open]);
  const matches = routes.filter(
    (r) => mayOpen(user, r[0]) && r.some((v) => v.toLowerCase().includes(query.toLowerCase())),
  );
  function close() {
    setOpen(false);
    setQuery("");
  }
  return (
    <>
      <div className="as-deck">
        <button
          ref={trigger}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-keyshortcuts="Control+K Meta+K"
          onClick={() => setOpen(true)}
          className="as-command"
        >
          <Command size={16} />
          {text("Navigate", "வழிசெலுத்தல்")}
          <kbd>Ctrl K</kbd>
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-label={text("Workspace navigation", "பணியிட வழிசெலுத்தல்")}
        className="as-dialog"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <AnimatePresence>
          {open && (
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <div className="as-search">
                <Search size={20} />
                <input
                  ref={search}
                  aria-label={text("Search pages", "பக்கங்களைத் தேடுங்கள்")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={text("Find a workspace…", "பணியிடத்தைத் தேடுங்கள்…")}
                />
                <button aria-label={text("Close", "மூடு")} onClick={close}>
                  <X />
                </button>
              </div>
              <div className="as-results">
                {matches.map((r) => (
                  <button
                    key={r[0]}
                    onClick={() => {
                      close();
                      router.push(r[0]);
                    }}
                  >
                    {text(r[1], r[2])}
                    <ArrowUpRight size={16} />
                  </button>
                ))}
                {!matches.length && (
                  <p role="status">{text("No matching workspace", "பொருந்தும் பணியிடம் இல்லை")}</p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </dialog>
    </>
  );
}
