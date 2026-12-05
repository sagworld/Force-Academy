import { getStoredValue, setStoredValue } from "../storage/localStore.js";

const locales = ["en", "mr", "hi"];

export async function getLocalePreference() {
  const locale = getStoredValue("veer-academy-locale");
  return locales.includes(locale) ? locale : "en";
}

export async function saveLocalePreference(locale) {
  setStoredValue("veer-academy-locale", locale);
}
