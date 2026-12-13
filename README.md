# Bolpur Sports Academy

A private starter for the Bolpur Sports Academy management system.

## Included in this package
- Express API and MongoDB connection
- Role-aware user model (`admin`, `coach`, `student`)
- Password hashing, JWT login, login/API rate limiting
- Admin-only account listing and coach/student account creation endpoints
- Cloudinary environment placeholders
- Mobile-friendly PWA shell and login screen

## Important current limitations
- This is the foundation, not the complete academy system.
- No admin account is seeded automatically. A secure first-admin setup flow must be added before login can be used.
- Attendance, batches, notices, QR payments, tests, leaderboards, parent access, push notifications and reports are not implemented yet.
- The starter uses a browser-tab session token for demonstration. Before public launch, move authentication to secure HttpOnly cookies and complete security review.
- Cloudinary credentials are placeholders; upload routes are not enabled yet.

## Setup
1. Use Node.js 20 or later.
2. Copy `.env.example` to `.env` on your own computer.
3. Fill in `MONGODB_URI` and a random `JWT_SECRET` of at least 32 characters.
4. Install dependencies with `npm install`.
5. Start with `npm start`.
6. Open `http://localhost:10000`.

Never upload `.env` to GitHub. Add secrets later in Render's Environment settings, only after reviewing the configuration.
