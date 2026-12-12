export default function Avatar({ name, initials, color = "sage", size = "", photoUrl, square = false }) {
  const letters = initials || String(name || "VA").split(" ").map((part) => part[0]).slice(0, 2).join("");
  return <span
    className={`avatar avatar-${color} ${size}`}
    style={square ? { borderRadius: 10 } : undefined}
  >{photoUrl
    ? <img
      src={photoUrl}
      alt={name ? `${name} photo` : ""}
      style={{ width: "100%", height: "100%", borderRadius: square ? 10 : "50%", objectFit: "cover" }}
    />
    : letters}</span>;
}
