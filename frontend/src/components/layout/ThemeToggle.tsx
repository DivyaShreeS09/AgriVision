"use client";

import { useTheme } from "next-themes";
import { Sun, Moon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import { useLanguage } from "@/components/providers/Language";

const subscribe = () => () => {};

export default function ThemeToggle() {
  const { t } = useLanguage();
  const { resolvedTheme: theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  if (!mounted) return <div className="size-11" />;

  return (
    <motion.button
      type="button"
      aria-label={t("theme")}
      whileTap={{ scale: 0.95 }}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="vision-tool"
    >
      <div className="relative overflow-hidden w-5 h-5">
        <motion.div
          initial={false}
          animate={{ y: theme === "dark" ? 0 : -28 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="flex flex-col gap-2"
        >
          <Moon size={20} className="text-(--gold)" />
          <Sun size={20} className="text-(--gold)" />
        </motion.div>
      </div>
    </motion.button>
  );
}
