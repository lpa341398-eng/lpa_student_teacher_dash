# Testing

## Automated database tests
`scripts/test-db.sh <new-database-name>` on a local PostgreSQL 15+ (never your live project) runs 45 checks on
permissions, fee and salary transactions, attendance, promotion and deactivation.

## Checklist on your Supabase project (use test data first)
Authentication
- [ ] Each role signs in and lands on its own dashboard; sign out works; session survives a refresh
- [ ] Forgot password email arrives and the link sets a new password
- [ ] Admin resets a staff password and changes a staff email
- [ ] Deactivated teacher and accountant cannot sign in; an open session is signed out
- [ ] Teacher typing /admin in the address bar is redirected

Admin
- [ ] Session, class, section, subject create/edit/delete; a class with history refuses deletion
- [ ] Admit, edit, change class, archive and restore a student; CSV and PDF export
- [ ] Upload a student photo, teacher photo and school logo
- [ ] Mark student and teacher attendance, edit it, find the edit in Audit Logs
- [ ] Promote, repeat and pass out students; old session history remains

Fees
- [ ] Three months in one payment gives one receipt covering all three
- [ ] Paid month cannot be paid again; partial payment leaves the right balance
- [ ] Discount above the limit is refused; refund, void and correction work
- [ ] Receipt shows logo, address and ₹; download, print, reprint and search by receipt number
- [ ] Defaulter filters and exports

Salary and teacher
- [ ] Generate a month, add bonus and deduction, pay partly then fully
- [ ] Teacher sees only assigned classes; add, edit and remove requests; admin approves
- [ ] Teacher sees own salary only when enabled in Settings

Devices
- [ ] Phone, tablet and desktop layouts
