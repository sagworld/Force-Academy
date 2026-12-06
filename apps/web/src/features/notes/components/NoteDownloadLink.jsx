import { Download } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { getFileContentUrl } from "../../../services/fileService.js";

export function NoteDownloadLink({ attachment, user, locale }) {
  const t = (value) => translate(locale, value);
  return <a
    className="question-download-link"
    href={getFileContentUrl(attachment.id)}
    download={attachment.name}
  >
    <Download size={13} />{t("Download")}
  </a>;
}
