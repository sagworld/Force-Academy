export default function AppLayout({
  collapsed, activePage, sidebar, header, content, footer, overlays,
}) {
  return <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${activePage === "Fees & Payments" ? "fee-page-shell" : ""} ${activePage === "Class Attendance" ? "attendance-shell" : ""}`}>
    {sidebar}
    <main className="main-shell">
      {header}
      {content}
      {footer}
    </main>
    {overlays}
  </div>;
}
