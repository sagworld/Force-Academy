import {
  Bell, ChevronRight, ChevronDown, Menu, Search, Shield, X,
} from "lucide-react";
import Avatar from "../ui/Avatar.jsx";
import LanguageSelect from "../ui/LanguageSelect.jsx";
import { translate } from "../../i18n/index.js";

export default function Header({
  activePage, academyName, academyLogo, user, locale, setLocale, search,
  setSearch, mobileSearchOpen, setMobileSearchOpen, setSidebarOpen,
  setPasswordModal, onNavigate,
}) {
  const t = (value) => translate(locale, value);

  return <>
    <header className="topbar"><div className="topbar-left"><button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label={t("Open menu")}><Menu size={20} /></button><div className="page-context"><span className="context-icon">{academyLogo ? <img src={academyLogo} alt="" /> : <Shield size={14} />}</span><span title={academyName}>{academyName}</span><ChevronRight size={13} /><b>{t(activePage)}</b></div></div><div className="topbar-right"><label className="global-search"><Search size={15} /><input placeholder={t("Search anything...")} value={search} onChange={(event) => setSearch(event.target.value)} /><kbd>⌘ K</kbd></label><button className="mobile-search-button" onClick={() => setMobileSearchOpen(true)} aria-label={t("Search")}><Search size={17} /></button><LanguageSelect locale={locale} onChange={setLocale} /><button className="notification-button" title={t("Notifications")} onClick={() => onNavigate("Notice Board")}><Bell size={18} /><i /></button><span className="topbar-divider" /><button className="topbar-user" onClick={() => setPasswordModal(true)} title={t("Change password")} aria-label={t("Change password")}><Avatar initials={user.role === "admin" ? "CM" : user.role === "teacher" ? "VS" : "AP"} color="sage" /><ChevronDown size={14} /></button></div></header>
    {mobileSearchOpen && <div className="mobile-search-overlay" role="dialog" aria-label={t("Search")}>
      <Search size={17} />
      <input autoFocus placeholder={t("Search anything...")} value={search} onChange={(event) => setSearch(event.target.value)} />
      <button onClick={() => setMobileSearchOpen(false)} aria-label={t("Close search")}><X size={17} /></button>
    </div>}
  </>;
}
