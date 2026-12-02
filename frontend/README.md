# Pharma Grid Frontend

This folder contains the new React + TypeScript application foundation. The existing root-level HTML prototype is intentionally preserved as the current public preview while the new application is developed.

## Technology

- React: builds the interactive website screens and reusable components.
- TypeScript: adds checks that help catch coding mistakes.
- Vite: runs the development preview and creates the production website files.
- Lucide React: consistent interface icons.
- Supabase/PostgreSQL: planned later for a separate Pharma Grid database, authentication and file storage. Not connected yet.

## Local preview (optional)

You do not need to do this to continue working with the assistant through the connected GitHub repository.

If you later want to preview the new React app on your own computer:
1. Install Node.js LTS from https://nodejs.org/
2. Install Visual Studio Code from https://code.visualstudio.com/
3. Open this `frontend` folder in Visual Studio Code.
4. Open Terminal → New Terminal.
5. Run `npm install`, then `npm run dev`.
6. Open the local address Vite prints (usually http://localhost:5173).

To check the production build, run `npm run build`.

## Safety and project boundaries

- This is a design/build foundation, not a production application.
- No real distributor accounts, login, approvals, database writes or file uploads are active.
- Any figures in the interface are sample placeholders and must not be treated as verified data.
- Do not add KutchPharmaConnect credentials or connect its production database.
- A separate Pharma Grid Supabase project will be configured only after the database design and user approval.
