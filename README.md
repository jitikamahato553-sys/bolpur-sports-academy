# Bolpur Sports Academy

A private starter for the Bolpur Sports Academy management system.

## Included
- Express API and MongoDB connection
- Separate coach/student username + password login
- Separate admin login with mobile number, admin password and secret code
- Admin password and secret code verified using bcrypt hashes stored in private environment variables
- Role-aware JWT authentication, rate limiting and admin-only account management
- Mobile-friendly PWA login screen

## Admin login setup (required)
Admin login is intentionally not seeded with a default password. Configure these private environment variables locally in `.env` or in Render Environment settings:
- `ADMIN_PHONE`: admin mobile number (digits only)
- `ADMIN_PASSWORD_HASH`: bcrypt hash of the admin password
- `ADMIN_SECRET_CODE_HASH`: bcrypt hash of the separate secret code

Generate each bcrypt hash locally after running `npm install` (replace the example text with your own private values; do not send them to anyone):
```bash
node -e "require('bcryptjs').hash('YOUR_PRIVATE_ADMIN_PASSWORD', 12).then(console.log)"
node -e "require('bcryptjs').hash('YOUR_PRIVATE_SECRET_CODE', 12).then(console.log)"
```
Copy each generated hash into its matching variable in `.env`. Never put actual passwords, secret codes, hashes, MongoDB URI or JWT secret in GitHub. Use strong unique credentials; do not reuse any temporary credentials previously shared in chat.

## Setup
1. Use Node.js 20 or later.
2. Copy `.env.example` to `.env` on your own computer.
3. Fill in `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and the three admin variables above.
4. Install dependencies with `npm install`.
5. Start with `npm start`.
6. Open `http://localhost:10000`.

## Current limitations
This is still the foundation, not the complete academy system. Attendance, monthly gym fee tracking and notifications, QR payments, parent access, batches, notices, push notifications and reports are not implemented yet. The browser currently keeps the JWT in sessionStorage; before public launch, move sessions to secure HttpOnly cookies and complete a security review.

Never upload `.env` to GitHub. Do not deploy to Render until the private environment variables are configured and the app is tested locally.
