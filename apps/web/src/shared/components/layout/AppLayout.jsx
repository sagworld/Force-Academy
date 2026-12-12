import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Check, X } from "lucide-react";
import { navigation, pagePaths, rolePages } from "../../constants/index.js";
import { translate } from "../../i18n/index.js";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useAcademyProfile } from "../../../features/academy-profile/index.js";
import { PasswordChangeModal } from "../../../features/auth/index.js";
import usePageNavigation from "../../hooks/usePageNavigation.js";
import Header from "./Header.jsx";
import Sidebar from "./Sidebar.jsx";

function getActivePage(pathname) {
  const entry = Object.entries(pagePaths)
    .sort((left, right) => right[1].length - left[1].length)
    .find(([, path]) => pathname === path || pathname.startsWith(`${path}/`));
  return entry?.[0] || "Dashboard";
}

export default function AppLayout() {
  const { user, logoutUser, changePassword, passwordModalOpen, setPasswordModalOpen } = useAuth();
  const {
    locale, setLocale, search, setSearch, sidebarOpen, setSidebarOpen,
    collapsed, setCollapsed, mobileSearchOpen, setMobileSearchOpen,
    toast, setToast,
  } = useUI();
  const { data: profiles } = useAcademyProfile(user);
  const location = useLocation();
  const navigate = useNavigate();
  const navigateToPage = usePageNavigation();
  const t = (value) => translate(locale, value);
  const activePage = getActivePage(location.pathname);
  const academyProfile = profiles[0] || {};
  const academyName = user?.role === "prime"
    ? "Prime Solutions"
    : academyProfile.name?.trim() || "Veer Defence Academy";
  const academyLogo = academyProfile.logo || "";

  useEffect(() => {
    document.title = `${academyName} · Management Portal`;
  }, [academyName]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast, setToast]);

  useEffect(() => {
    const closeMobileUi = (event) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setMobileSearchOpen(false);
      }
    };
    const closeOnDesktop = () => {
      if (window.innerWidth > 820) {
        setSidebarOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener("keydown", closeMobileUi);
    window.addEventListener("resize", closeOnDesktop);
    return () => {
      window.removeEventListener("keydown", closeMobileUi);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, [setMobileSearchOpen, setSidebarOpen]);

  useEffect(() => {
    document.body.classList.toggle("mobile-ui-open", sidebarOpen || mobileSearchOpen);
    return () => document.body.classList.remove("mobile-ui-open");
  }, [sidebarOpen, mobileSearchOpen]);

  async function handlePasswordChange(currentPassword, nextPassword) {
    const changed = await changePassword(currentPassword, nextPassword);
    if (changed) setToast(t("Password changed successfully."));
    return changed;
  }

  async function handleLogout() {
    try {
      await logoutUser();
      navigate("/dashboard", { replace: true });
    } catch (error) {
      console.error("Could not complete sign out.", error);
      setToast(t("Could not sign out completely. Please try again."));
    }
  }

  return <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${activePage === "Fees & Payments" ? "fee-page-shell" : ""} ${activePage === "Class Attendance" ? "attendance-shell" : ""}`}>
    <Sidebar
      activePage={activePage}
      navigation={navigation}
      rolePages={rolePages}
      user={user}
      collapsed={collapsed}
      setCollapsed={setCollapsed}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
      academyName={academyName}
      academyLogo={academyLogo}
      academyAddress={academyProfile.address}
      onNavigate={navigateToPage}
      onLogout={handleLogout}
      locale={locale}
    />
    <main className="main-shell">
      <Header
        activePage={activePage}
        academyName={academyName}
        academyLogo={academyLogo}
        user={user}
        locale={locale}
        setLocale={setLocale}
        search={search}
        setSearch={setSearch}
        mobileSearchOpen={mobileSearchOpen}
        setMobileSearchOpen={setMobileSearchOpen}
        setSidebarOpen={setSidebarOpen}
        setPasswordModal={setPasswordModalOpen}
        onNavigate={navigateToPage}
      />
      <div className="content-area"><Outlet context={{ academyProfile }} /></div>
      <footer className="app-footer">
        <span>© 2026 {academyName}</span>
        <span><i /> {t("All systems operational")}</span>
        <button onClick={() => setToast(`${t("Help & support")} · ${academyName} 1.0`)}>{t("Help & support")}</button>
      </footer>
    </main>
    {passwordModalOpen && <PasswordChangeModal
      user={user}
      onClose={() => setPasswordModalOpen(false)}
      onChangePassword={handlePasswordChange}
      locale={locale}
    />}
    {toast && <div className="toast-message">
      <span className="toast-check"><Check size={14} /></span>
      {toast}
      <button onClick={() => setToast("")} aria-label={t("Dismiss notification")}><X size={14} /></button>
    </div>}
  </div>;
}
