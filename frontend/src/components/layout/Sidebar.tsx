"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  LayoutDashboard, Map, ShoppingBag, Gavel, HandCoins, 
  Wallet, BarChart3, Settings, LogOut, Info, X, Menu
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import { backendApi } from "@/services/api";
import {useLanguage} from "@/components/providers/Language";
import Brand from "@/components/ui/Brand";


const navItems = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "My Farms", href: "/farms", icon: Map },
  { name: "Monitoring", href: "/monitoring", icon: BarChart3 },
  { name: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { name: "Auctions", href: "/auctions", icon: Gavel },
  { name: "Loans", href: "/loans", icon: HandCoins },
  { name: "Wallet", href: "/wallet", icon: Wallet },
  { name: "Action Room", href: "/action-rooms", icon: Info },
];
const tamilNav:Record<string,string>={
  Dashboard:"முகப்பு", "My Farms":"என் வயல்கள்", Monitoring:"வயல் கண்காணிப்பு",
  Marketplace:"சந்தை", Auctions:"ஏலம்", Loans:"நிதிக் கல்வி",
  Wallet:"பணப்பை பயிற்சி", "Action Room":"குழுப் பணிகள்",
};

export default function Sidebar() {
  const {text}=useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) closeButton.current?.focus();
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



  const filteredNavItems = navItems.filter(item => {
    if (!userRole) return item.name==="Dashboard";
    
    if (userRole === 'admin' || userRole === 'superadmin') return true;

    if (userRole === 'banker') {
      return ["Dashboard", "Monitoring", "Loans", "Wallet", "Action Room"].includes(item.name);
    }

    if (userRole === 'trader') {
      return ["Dashboard", "Marketplace", "Auctions", "Wallet", "Action Room"].includes(item.name);
    }

    if (userRole === 'farmer') {
      return ["Dashboard", "My Farms", "Monitoring", "Marketplace", "Auctions", "Loans", "Wallet", "Action Room"].includes(item.name);
    }

    return true;
  });

  const sidebarContent = (
    <div className="vision-sidebar flex flex-col h-full overflow-y-auto overscroll-contain">
      {/* Premium Logo Section */}
      <div className="px-6 py-7 border-b border-border">
        <Brand/>
      </div>

      <div className="px-4 py-5 flex-1">
         <nav aria-label={text("Main navigation","முதன்மை வழிசெலுத்தல்")} className="space-y-1.5 font-medium">
            {[
  {title:text("Workspace","பணியிடம்"),names:["Dashboard"]},
  {title:text("Field operations","வயல் பணிகள்"),names:["My Farms","Monitoring"]},
  {title:text("Market operations","சந்தைப் பணிகள்"),names:["Marketplace","Auctions"]},
  {title:text("Management","நிர்வாகம்"),names:["Action Room","Loans","Wallet"]}
].map(group=>{
  const items=filteredNavItems.filter(item=>group.names.includes(item.name));
  if(!items.length)return null;
  return <section key={group.title} className="mb-5">
    <p className="px-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {group.title}
    </p>
    <div className="space-y-1">
    {items.map((item) => {
               const isActive = pathname.startsWith(item.href);
               return (
                  <Link
                     key={item.href} aria-current={isActive?"page":undefined}
                     href={item.href}
                     onClick={() => setIsOpen(false)}
                     className={`flex items-center gap-3 px-4 py-3 min-h-12 rounded-lg transition-colors group
                     ${isActive 
                        ? "bg-primary text-primary-foreground" 
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
                  >
                     <item.icon size={18} className={`transition-colors duration-300 ${isActive ? "text-primary-foreground" : "text-primary group-hover:text-accent"}`} />
                     <span className="text-[15px]">
                        {text(item.name==="Loans"?"Finance education":item.name,tamilNav[item.name])}
                     </span>
                     {isActive && <motion.div layoutId="active-pill" className="ml-auto w-1.5 h-1.5 rounded-full bg-white" />}
                  </Link>
               );
            })}
    </div>
  </section>;
})}
</nav>
      </div>

      <div className="p-6 space-y-4">
         {logoutError && <p role="alert">{text("Sign out failed. Please retry.","வெளியேற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.")}</p>}
         <div className="space-y-1">
            <Link href="/settings" className={`flex items-center gap-4 px-6 py-3 text-muted-foreground hover:text-foreground transition-colors text-[15px] group ${pathname === '/settings' ? 'text-foreground font-bold' : ''}`}>
               <Settings size={18} className="group-hover:rotate-45 transition-transform" />
               {text("Settings","அமைப்புகள்")}
            </Link>
            <button 
               onClick={async () => {
                  try { await backendApi.post("/users/logout"); router.replace("/login"); }
                  catch { setLogoutError(true); }
               }}
               className="w-full flex items-center gap-4 px-6 py-4 text-destructive hover:bg-destructive/10 rounded-2xl transition-all font-bold text-[15px] group mt-2"
            >
               <LogOut size={18} className="group-hover:-translate-x-1 transition-transform" />
               {text("Sign Out","வெளியேறு")}
            </button>
         </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 h-screen fixed left-0 top-0 z-50">
        {sidebarContent}
      </aside>

      {/* Mobile Menu Button */}
      <button 
        type="button"
        aria-label={text("Open navigation","வழிசெலுத்தலைத் திறக்கவும்")}
        aria-expanded={isOpen}
        ref={menuButton}
        onClick={() => setIsOpen(true)}
        className="lg:hidden fixed top-4 left-4 z-50 p-3 bg-card border border-border rounded-2xl shadow-xl text-foreground"
      >
        <Menu size={24} />
      </button>

      {/* Mobile Sidebar (Drawer) */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeNavigation}
              className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
            />
            <motion.aside 
              aria-label={text("Mobile navigation","கைபேசி வழிசெலுத்தல்")}
              onKeyDown={event => {
                if (event.key === "Escape") closeNavigation();
              }}
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              exit={{ x: -288 }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="lg:hidden fixed top-0 left-0 w-72 h-screen z-[101]"
            >
              {sidebarContent}
              <button 
                type="button"
                aria-label={text("Close navigation","வழிசெலுத்தலை மூடவும்")}
                ref={closeButton}
                onClick={closeNavigation}
                className="absolute top-4 right-[-50px] p-2 bg-card border border-border rounded-xl text-foreground lg:hidden"
              >
                <X size={20} />
              </button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

