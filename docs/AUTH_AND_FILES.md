# Authentication and files

## Live authentication and profile

- The login page loads public academy branding from `GET /api/v1/public/branding`. It displays the academy name and subtitle and, when `hasLogo` is true, loads the logo from `/api/v1/public/branding/logo`.
- Login uses one username/email/PRN field and posts `{ identifier, password }` to `POST /api/v1/auth/login`. The server determines the role.
- The browser uses the host-only `__Host-vasid` HttpOnly, Secure, SameSite=Lax cookie. Requests use same-origin credentials; there is no bearer token or persisted auth user.
- On startup the app checks `GET /api/v1/auth/me`. Logout, password change, and the forced `/change-password` screen use the corresponding `/auth` endpoints. Auth responses are not cached.
- Passwords must be 8–128 characters; a new password must differ from the current password. A forced change is required when the server returns `mustChangePassword`.
- Admins can update academy details and attach/clear a logo and fee QR. Logo images are displayed in the login page, header, and sidebar.
- Admins can upload student photos; student DTOs expose a same-origin file URL for authorized views. Fee QR images are shown to students.
- Client route guards and role filtering are UX controls, not security boundaries. The Worker enforces authentication, authorization, password-change gating, Origin checks, and file access.

## Private file storage

`FILES` is the only R2 binding. The bucket must remain private: public bucket access, an `r2.dev` URL, and a public custom domain must all be disabled. File downloads go through `GET /api/v1/files/:id/content`, which authorizes the user's access through the associated note, profile, or student. Out-of-scope access returns 404. The sole unauthenticated file route is `/api/v1/public/branding/logo`, and it serves only the academy profile's active logo.

Uploads use multipart fields `file` and `purpose`. The server rejects oversized requests using `Content-Length` where available, checks the actual file size, rejects empty files, and validates extension, declared MIME type, and magic bytes. TXT/MD files must be valid UTF-8 with no NUL bytes. It calculates SHA-256, stores a sanitized original filename as metadata, and creates a random `files/<year>/<fileId>` key that does not contain the user's filename.

| Purpose | Upload roles | Maximum size | Allowed content |
|---|---|---:|---|
| `note_attachment` | Admin, teacher | 25 MiB | PDF, TXT, MD, DOC, DOCX |
| `exam_attachment` | Admin, teacher | 5 MiB | PDF, TXT, MD, DOC, DOCX |
| `logo` | Admin | 1 MiB | PNG, JPEG, WEBP, GIF |
| `fee_qr` | Admin | 1 MiB | PNG, JPEG, WEBP |
| `student_photo` | Admin | 1 MiB | PNG, JPEG, WEBP |

Pending uploads can be downloaded only by their uploader. Attaching a pending file to a note, academy profile, or student makes it active. An active file cannot be attached to a second resource. Replacing or clearing an attachment marks the old file `deleting`; the daily scheduled cleanup removes up to 200 pending files older than one hour and up to 200 deleting files. Failed R2 deletions remain queued for retry.

Private document responses use `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`. Logo, fee QR, and student-photo images use inline disposition. The public logo response uses `Cache-Control: public, max-age=300`.

## Notes and retained legacy data

- Notes metadata and attachments are API-backed. Admins see all notes; teachers see their own and Published notes; students see only Published notes with active attachments. Admins and the owning teacher may update, publish/unpublish, or delete a note.
- The notes UI uploads attachments to the `note_attachment` purpose and downloads through the same-origin file-content URL. Deleting a note deletes its attached R2 object; failures are retried by the scheduled sweeper.
- The legacy `veer-academy-notes` IndexedDB database and old localStorage note data are intentionally retained for the B9 legacy export. The current notes UI no longer reads or writes those stores.
- Exam attachments and previews remain on their existing client-side path until B7. They are not yet stored in R2.
- Fee receipts remain client-generated PDFs from the API receipt response; payment receipt numbering and balances are server-owned.

The Worker streams private R2 objects instead of exposing bucket URLs. Do not add a public R2 binding or put file contents, credentials, or personal data in audit details.
