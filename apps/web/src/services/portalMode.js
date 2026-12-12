const PORTAL_MODE_KEY = "veer-academy.portal-mode";

export function getPortalMode() {
  return typeof window !== "undefined" &&
      window.sessionStorage.getItem(PORTAL_MODE_KEY) === "prime"
    ? "prime"
    : "academy";
}

export function setPortalMode(mode) {
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(PORTAL_MODE_KEY, mode === "prime" ? "prime" : "academy");
  }
}
