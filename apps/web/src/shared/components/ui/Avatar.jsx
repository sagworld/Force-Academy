export default function Avatar({ name, initials, color = "sage", size = "", photoUrl }) {
  const letters = initials || String(name || "VA").split(" ").map((part) => part[0]).slice(0, 2).join("");
  return <span className={`avatar avatar-${color} ${size}`}>{photoUrl
    ? <img src={photoUrl} alt={name ? `${name} photo` : ""} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
    : letters}</span>;
}
