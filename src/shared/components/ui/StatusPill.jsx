import { translate } from "../../i18n/index.js";

export default function StatusPill({ children, locale = "en" }) {
  const key = String(children ?? "").toLowerCase();
  const tone = ["active", "paid", "present", "approved", "published", "in progress", "available", "on duty", "excellent", "verified", "good"].includes(key)
    ? "success"
    : ["overdue", "fee due", "absent", "leave", "on leave", "new", "draft"].includes(key)
      ? "warning"
      : ["late", "reviewing", "upcoming"].includes(key) ? "info" : "neutral";
  return <span className={`status-pill status-${tone}`}><span className="status-dot" />{translate(locale, children)}</span>;
}
