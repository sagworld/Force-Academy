import { ArrowUpRight } from "lucide-react";

export default function MetricCard({ title, value, change, caption, icon: Icon, tint }) {
  return <div className="metric-card"><div className="metric-top"><span>{title}</span><span className={`metric-icon metric-${tint}`}><Icon size={17} /></span></div><div className="metric-value">{value}</div><div className="metric-foot"><span className={`metric-change ${change.startsWith("+") ? "" : "change-plain"}`}>{change.startsWith("+") && <ArrowUpRight size={13} />}{change}</span><span>{caption}</span></div></div>;
}
