import { useEffect, useState } from "react";
import { Download } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";

import { getNoteAttachment } from "../services/noteService.js";



export function NoteDownloadLink({ attachment, user, locale }) {
  const t = (value) => translate(locale, value);
  const [href, setHref] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setHref("");
    setError("");
    getNoteAttachment(attachment.id, user)
      .then((file) => {
        if (!active) return;
        if (!file) {
          setError(t("Could not load this notes file on this device."));
          return;
        }
        objectUrl = URL.createObjectURL(file);
        setHref(objectUrl);
      })
      .catch(() => {
        if (active) setError(t("Could not load this notes file on this device."));
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, locale, user]);

  if (error) return <span role="alert">{error}</span>;
  if (!href) return <span>{t("Loading notes file...")}</span>;
  return <a className="question-download-link" href={href} download={attachment.name}><Download size={13} />{t("Download")}</a>;
}
