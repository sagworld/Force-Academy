# Authentication and files

## Live authentication and profile

- The login page loads public academy branding from `GET /api/v1/public/branding`; it displays only the academy name and subtitle and falls back to “Academy Portal” if the request fails.
- Login uses one username/email/PRN field and posts `{ identifier, password }` to `POST /api/v1/auth/login`. The server determines the role.
- The browser uses the host-only `__Host-vasid` HttpOnly, Secure, SameSite=Lax cookie. Requests use same-origin credentials; there is no bearer token or persisted auth user.
- On startup the app checks `GET /api/v1/auth/me`. Logout, password change, and the forced `/change-password` screen use the corresponding `/auth` endpoints. Auth responses are not cached.
- Passwords must be 8–128 characters; a new password must differ from the current password. A forced change is required when the server returns `mustChangePassword`.
- The academy profile page reads and updates only name, subtitle, address, phone, and email. Only admins can edit. Logo upload is disabled (“Available soon”); logo and QR fields are not editable.
- Only the admin can currently log in. Teacher and student accounts are created in B2; their screens continue to use mock data and cannot be reached with real accounts yet.
- Other feature services remain mock-backed. A one-time localStorage cleanup removes legacy plaintext password fields and old persisted user/token entries; future mock-store writes also strip password fields.
- Client route guards and role filtering are UX controls, not security boundaries. The Worker enforces authentication, authorization, password-change gating, and Origin checks.

## Files and binary data currently handled

| File/data | Current storage/handling | Current validation |
|---|---|---|
| Academy logo | Upload is disabled in the frontend; API file fields are not editable | Not implemented |
| Exam/question attachment | Read as data URL and stored in examination record/localStorage | PDF/TXT/MD/DOC/DOCX; non-empty; <= 1 MiB |
| Note attachment | `File`/Blob stored in IndexedDB database `veer-academy-notes`, object store `files`; metadata/ID is stored with note | PDF/TXT/MD/DOC/DOCX; <= 1 GiB |
| Payment QR | Read as data URL and stored in localStorage-backed data | PNG/JPEG/WEBP; <= 1 MiB |
| Student photo | No dedicated current upload flow found; student mapper/UI can retain a photo-like field if supplied | No dedicated validation found |
| Receipt | Generated in browser with dynamically imported jsPDF and downloaded as a PDF; no server-side binary | Receipt number required |
| Exam notes preview | PDF.js dynamically imported for PDF text extraction; Mammoth handles DOCX parsing | File input accepts PDF/DOCX/TXT/MD; no single max-size check found in that preview flow |

`localStorage` capacity is browser-dependent; large data-URL attachments and the 1 GiB note limit can exceed practical storage quotas. IndexedDB file storage is local to the browser/device and is not synchronized. File limits, MIME sniffing, malware scanning, retention, access control, and cloud/object storage belong on the backend. The note/attachment split is not transactional across stores.
