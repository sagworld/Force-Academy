export default function Avatar({ name, initials, color = "sage", size = "" }) {
  const letters = initials || String(name || "VA").split(" ").map((part) => part[0]).slice(0, 2).join("");
  return <span className={`avatar avatar-${color} ${size}`}>{letters}</span>;
}
