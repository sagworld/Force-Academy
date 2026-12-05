import { translate } from "../../i18n/index.js";

export default function LanguageSelect({ locale, onChange }) {
  return <select className="language-select" aria-label={translate(locale, "Select language")} value={locale} onChange={(event) => onChange(event.target.value)}>
    <option value="en">English</option>
    <option value="mr">मराठी</option>
    <option value="hi">हिन्दी</option>
  </select>;
}
