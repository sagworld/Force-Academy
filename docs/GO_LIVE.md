# Go-live checklist

- [ ] Workers Paid is active on the account.
- [ ] Production `PEPPER` is stored in a password manager and configured as a Worker secret.
- [ ] The hostname spelling is confirmed and the production custom domain is bound.
- [ ] The R2 bucket is private; public access and `r2.dev` are disabled.
- [ ] All migrations through `0010_production_hardening.sql` are applied to production.
- [ ] The initial admin account is created and its temporary password has been changed.
- [ ] Academy profile details and logo are set.
- [ ] Onboarding is complete in this order: courses, trainers, batches, students or admissions, timetable, fee plans.
- [ ] The production smoke test passed.
- [ ] A D1 export backup was taken and its location recorded.

**Important:** Production data entered during testing consumes real student PRNs and receipt numbers. Do not use disposable records unless you are prepared to retain them.
