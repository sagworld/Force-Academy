import { Trash2 } from "lucide-react";
import Avatar from "../../../shared/components/ui/Avatar.jsx";
import { getFileContentUrl } from "../../../services/fileService.js";

export default function SelectionCard({ selection, onRemove, removing = false, removeLabel }) {
  const photoUrl = selection.photoFileId ? getFileContentUrl(selection.photoFileId) : "";

  return <article className="selection-card">
    <Avatar
      name={selection.studentName}
      photoUrl={photoUrl}
      color="sage"
      size="selection-card-avatar"
      square
    />
    <div className="selection-card-copy">
      <b>{selection.studentName}</b>
      <span>{selection.post}</span>
    </div>
    {onRemove && <button
      type="button"
      className="selection-remove"
      aria-label={removeLabel}
      title={removeLabel}
      disabled={removing}
      onClick={() => onRemove(selection)}
    >
      <Trash2 size={15} />
    </button>}
  </article>;
}
