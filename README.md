# Bolpur Sports Academy

A mobile-friendly academy management portal built with Express, MongoDB, Cloudinary and a Progressive Web App interface.

## Roles and access
- **Admin:** separate mobile number + admin password + secret code login; full management permissions.
- **Coach:** username/password login; student directory, assigned batch view, attendance, tests and results.
- **Student:** own profile, attendance, monthly fee status, payment QR, notices and published results.
- **Parent/Guardian:** linked child attendance, fee status, payment submission, notices and results.

## Academy features included in this codebase
- Student, coach and parent account creation and management.
- Batch creation and coach assignment.
- Manual attendance register and time-limited QR attendance sessions (10 minutes).
- Monthly gym fee generation for all active students, individual fee records and paid/unpaid/pending states.
- Academy UPI/payment QR settings; QR image upload to Cloudinary.
- Student/parent UTR submission and admin approve/reject workflow; approval marks the fee as PAID.
- In-app notices and notifications for attendance, monthly fees and payment decisions.
- Tests/assessments, student scores, admin result approval and rankings.
- Admin reports for attendance, fees and payments.
- Responsive mobile/desktop PWA dashboard.

## Required private environment settings
Configure these in the hosting provider's private Environment settings. Do not commit real values to GitHub:
- `MONGODB_URI`
- `JWT_SECRET` (random, at least 32 characters)
- `ADMIN_PHONE`
- `ADMIN_PASSWORD_HASH` (bcrypt hash, cost 12)
- `ADMIN_SECRET_CODE_HASH` (bcrypt hash, cost 12)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (needed for QR image uploads)
- `PUBLIC_APP_URL` (public site URL, used to make attendance QR links)

Generate the admin password and secret-code hashes on a trusted private device using bcryptjs:
```bash
node -e "require('bcryptjs').hash('YOUR_PRIVATE_ADMIN_PASSWORD', 12).then(console.log)"
node -e "require('bcryptjs').hash('YOUR_PRIVATE_SECRET_CODE', 12).then(console.log)"
```
Do not reuse the weak temporary values previously shared in chat. Never send passwords, secret codes, hashes or database credentials in chat.

## Deployment
- Node.js 20 or later.
- Install dependencies with `npm install`.
- Start with `npm start`.
- `npm run check` performs JavaScript syntax checks.
- GitHub Actions runs the syntax check on pushes and pull requests.

## Important launch checklist
1. Set all private environment variables on the hosting service.
2. Confirm MongoDB network access and Cloudinary credentials.
3. Run the GitHub Actions checks.
4. Test admin, coach, student and parent flows with test accounts.
5. Test payment verification and QR attendance on a phone.
6. Configure secure HttpOnly cookie sessions, backup/restore and production security review before handling real student data/payments.

No automatic payment gateway charge is performed: payment is submitted with UTR/reference and manually verified by the admin. In-app notifications are implemented; native push notifications require separate VAPID/service-worker subscription configuration.
