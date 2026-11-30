import React, { useEffect } from "react";
import { MessageSquareText } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import Header from "../Component/Header";

const assistantPath = "/inventory-assistant";

const Main = () => {
  const { pathname } = useLocation();
  const user = JSON.parse(localStorage.getItem("wms-user"));
  const showAssistant = user && ![assistantPath, "/login", "/signup"].includes(pathname);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div>
      {user && <Header />}
      <Outlet></Outlet>
      {showAssistant && (
        <Link
          to={assistantPath}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-50 inline-flex min-h-12 items-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white shadow-md hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-900"
        >
          <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          <span>Inventory chat</span>
        </Link>
      )}
      {/* {pathname.includes("/admin") || <BottomBar />} */}
    </div>
  );
};

export default Main;
