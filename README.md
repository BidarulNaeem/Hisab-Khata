# HisabKhata — Business Memo & Accounts Management System

Mobile-first Business Memo, Invoice, Customer Ledger, Payment Collection, and Financial Reporting application designed for Bangladeshi shops and businesses (`৳` BDT, `Asia/Dhaka` timezone, Saturday–Friday business week, English & বাংলা support).

## Tech Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4
- **Backend / Database / Auth**: Firebase Authentication (Google Sign-In) & Cloud Firestore
- **PDF & Excel Exports**: Client-side multi-page A4 & 80mm thermal PDF (`jspdf` + `html2canvas-pro`), SheetJS `.xlsx` reports

## Firebase Setup
1. Provision a Firebase project and enable **Google Sign-In** under Authentication -> Sign-in method.
2. Enable **Cloud Firestore**.
3. Deploy security rules from `firestore.rules` and composite indexes from `firestore.indexes.json`:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
4. Add your deployment domain (e.g., `your-app.vercel.app`) to **Firebase Console -> Authentication -> Settings -> Authorized domains**.

## Local Development
```bash
npm install
npm run dev
```

## Vercel Deployment
1. Push this repository to GitHub.
2. Import the repository in **Vercel** (Framework Preset: `Vite`, Build Command: `npm run build`, Output Directory: `dist`).
3. Configure environment variables from `.env.example` in Vercel Project Settings (or bundle `firebase-applet-config.json` safely with public client config—never commit private Admin SDK keys).
4. `vercel.json` is preconfigured for client-side SPA routing.

## Accounting & Security Guarantees
- Tenant-isolated rules under `/businesses/{businessId}` (`request.auth.uid == businessId` and `email_verified == true`).
- Atomic Firestore `runTransaction` with client-generated idempotency keys preventing duplicate memos/payments.
- Monotonic sequential serials (`INV-000001`, `TRX-000001`, `PAY-000001`) that cannot be reused or rolled back.
- Unlimited product line items stored in bounded `/itemChunks` subcollections (100 items per chunk).
- Immutable financial transaction ledger and memo audit logs.
