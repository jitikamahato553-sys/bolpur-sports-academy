# Bolpur Sports Academy

Bolpur Sports Academy Management System — project foundation.

## প্রথমে কী আছে
- Express backend starter
- MongoDB connection placeholder
- Helmet security headers and basic rate limiting
- Responsive Bengali landing page
- PWA manifest and starter service worker
- `/api/health` health-check endpoint

## GitHub-এ Upload করার নিয়ম
1. ZIP extract করে `bolpur-sports-academy` folder খুলুন।
2. GitHub repository খুলুন: `bolpur-sports-academy`
3. **Add file → Upload files** নির্বাচন করুন।
4. ZIP ফাইলটি নয়, extract করা folder-এর ভেতরের সব file/folder upload করুন।
5. Commit changes দিন।

## পরবর্তী ধাপ
- Render-এ deploy করার আগে configuration ও security review হবে।
- MongoDB connection string শুধু Render Environment Variables বা local `.env`-এ রাখবেন।
- `.env` কখনও GitHub-এ upload করবেন না।
- Admin authentication, student/coach roles এবং database models পরের ধাপে যোগ হবে।

## Local run (ঐচ্ছিক)
Node.js 20+ ইনস্টল থাকলে:
```bash
npm install
cp .env.example .env
npm start
```
তারপর `http://localhost:3000` খুলুন।

**গুরুত্বপূর্ণ:** এটি প্রাথমিক starter, production-ready academy system নয়। এখনো কোনো real login, payment processing বা student data feature নেই।
