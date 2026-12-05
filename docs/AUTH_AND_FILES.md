# Authentication and files

## Current mock authentication

- Login choices are admin, teacher, and student.
- Admin uses `admin@veeracademy.in`; mock password is the stored password or fallback `Admin@123`.
- Teacher username is matched case-insensitively to trainer name; default password is a saved password or trainer name.
- Student username is matched case-insensitively to PRN; default password is a saved password or PRN.
- The signed-in user is stored in localStorage under `veer-academy-user` and hydrated asynchronously by `AuthProvider`. Logout clears the user and API token key.
- Changed passwords are stored in the mock data localStorage as plaintext (`accounts.adminPassword`, `trainers[].password`, or `students[].password`). Password change validates minimum length 6 and confirmation match in the UI.
- Client route/service filters are not authorization boundaries. No production token issuance, expiry, refresh, revocation, hashing, reset flow, or server permission check exists.

## Backend auth contract needed

Login should accept role plus username/password (or a canonical account identifier) and return a normalized user DTO plus access token and expiry/refresh strategy. The backend must identify user IDs, enforce roles/scopes for every request, hash passwords, rate-limit authentication, support secure password reset/change, audit relevant changes, and decide whether to retain role selection from the client. Do not rely on client-provided role as authority.

## Files and binary data currently handled

| File/data | Current storage/handling | Current validation |
|---|---|---|
| Academy logo | Read as data URL and stored in profile/localStorage-backed data | PNG/JPEG/GIF/WEBP; <= 1 MiB |
| Exam/question attachment | Read as data URL and stored in examination record/localStorage | PDF/TXT/MD/DOC/DOCX; non-empty; <= 1 MiB |
| Note attachment | `File`/Blob stored in IndexedDB database `veer-academy-notes`, object store `files`; metadata/ID is stored with note | PDF/TXT/MD/DOC/DOCX; <= 1 GiB |
| Payment QR | Read as data URL and stored in localStorage-backed data | PNG/JPEG/WEBP; <= 1 MiB |
| Student photo | No dedicated current upload flow found; student mapper/UI can retain a photo-like field if supplied | No dedicated validation found |
| Receipt | Generated in browser with dynamically imported jsPDF and downloaded as a PDF; no server-side binary | Receipt number required |
| Exam notes preview | PDF.js dynamically imported for PDF text extraction; Mammoth handles DOCX parsing | File input accepts PDF/DOCX/TXT/MD; no single max-size check found in that preview flow |

`localStorage` capacity is browser-dependent; large data-URL attachments and the 1 GiB note limit can exceed practical storage quotas. IndexedDB file storage is local to the browser/device and is not synchronized. File limits, MIME sniffing, malware scanning, retention, access control, and cloud/object storage belong on the backend. The note/attachment split is not transactional across stores.
