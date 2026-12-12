import {
  ChevronDown, LogOut, Shield, X, ChevronsLeft,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { pagePaths } from "../../constants/index.js";
import Avatar from "../ui/Avatar.jsx";
import { translate } from "../../i18n/index.js";

export default function Sidebar({
  activePage, navigation, rolePages, user, collapsed, setCollapsed,
  sidebarOpen, setSidebarOpen, academyName, academyLogo, academyAddress,
  onNavigate, onLogout, locale,
}) {
  const t = (value) => translate(locale, value);

  return <>
    {sidebarOpen && <button className="mobile-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand-row"><span className="brand-emblem">{academyLogo ? <img src={academyLogo} alt={`${academyName} logo`} /> : <Shield size={20} />}</span>{!collapsed && <span className="brand-name">{academyName}</span>}<button className="collapse-button" aria-label="Collapse sidebar" onClick={() => setCollapsed(!collapsed)}><ChevronsLeft size={16} /></button><button className="mobile-sidebar-close" onClick={() => setSidebarOpen(false)} aria-label={t("Close menu")}><X size={17} /></button></div>
      {!collapsed && <div className="academy-switcher"><div className="academy-mini-logo">{academyLogo ? <img src={academyLogo} alt="" /> : <Shield size={16} />}</div><div><b>{academyName}</b><span title={academyAddress}><i /><span className="academy-location">{academyAddress}</span></span></div><ChevronDown size={15} /></div>}
      <nav className="side-nav">
        {navigation.map((group) => ({
          ...group,
          items: group.items.filter(({ name }) => rolePages[user.role]?.includes(name)),
        })).filter((group) => group.items.length > 0).map((group) =>
          <div className="nav-group" key={group.section}>
            {!(user.role === "student" && group.section === "OVERVIEW") && <div className="nav-section">{!collapsed ? t(group.section) : <span className="nav-section-line" />}</div>}
            {group.items.map(({ name, label, icon: Icon }) =>
              <NavLink
                key={name}
                to={pagePaths[name]}
                title={collapsed ? t(label || name) : undefined}
                onClick={() => onNavigate(name)}
                className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}
              >
                {({ isActive }) => <>
                  <Icon size={18} strokeWidth={isActive ? 2 : 1.8} />
                  <span>{t(label || name)}</span>
                  {name === "Admissions" && !collapsed && <i className="nav-badge">3</i>}
                </>}
              </NavLink>
            )}
          </div>
        )}
      </nav>
      {!collapsed && <div className="sidebar-bottom"><div className="user-profile"><Avatar initials={user.role === "prime" ? "PS" : user.role === "admin" ? "CM" : user.role === "teacher" ? "VS" : "AP"} color="sage" /><div><b>{user.name}</b><span>{t(user.role === "prime" ? "Prime account" : user.role === "admin" ? "Academy admin" : user.role === "teacher" ? "Teacher account" : "Student account")}</span></div><button onClick={onLogout} aria-label={t("Sign out")}><LogOut size={16} /></button></div></div>}
      {collapsed && <button className="collapsed-logout" onClick={onLogout} title={t("Sign out")}><LogOut size={17} /></button>}
    </aside>
  </>;
}
