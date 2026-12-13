"use client";

import { motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";

export default function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduced=useReducedMotion();

  return (
    <motion.div
        key={pathname}
        initial={reduced?false:{ opacity: 1, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced?0:0.15 }}
        className="w-full"
      >
        {children}
    </motion.div>
  );
}
