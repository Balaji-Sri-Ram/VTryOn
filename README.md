# VTryOn Lab

Minimal demo web app for AI Clothes Virtual Try-On using Perfect Corp's YouCam API (`cloth-v4`), React, Vite, Tailwind CSS, and Express.

## Setup

1. Install dependencies for root, server, and client:
   ```bash
   npm install
   npm --prefix server install
   npm --prefix client install
   ```
2. Copy the environment template and add your YouCam API key:
   ```bash
   cp server/.env.example server/.env
   ```
   Edit `server/.env`:
   - `YOUCAM_API_KEY`: your Perfect Corp YouCam API Bearer token (never expose to client or commit).
   - `PORT`: server port (default `5000`).
   - `CLIENT_ORIGIN`: allowed CORS origin (default `http://localhost:5173`).
3. Run in development mode (starts Express server + Vite client):
   ```bash
   npm run dev
   ```
4. Build client & run unit tests:
   ```bash
   npm run build
   npm test
   ```

## Flow Diagram

```
[Browser (React)]
   |-- 1. POST /api/tryon (person, outfit, category)
   v
[Express Server]
   |-- 2. POST /s2s/v2.0/file (x2) ---------> [YouCam File API] (returns file_id + signed PUT URL)
   |-- 3. PUT signed URL (x2) --------------> [YouCam S3 Storage] (uploads raw image bytes)
   |-- 4. POST /s2s/v2.0/task/cloth-v4 -----> [YouCam Task API] (returns task_id; 2 API units)
   |<-- returns { taskId } immediately
   |
[Browser polls GET /api/tryon/:taskId/status every ~4s (up to 3 min)]
   |-- 5. GET /s2s/v2.0/task/cloth-v4/:id --> [YouCam Task API]
   |<-- { status: "processing" | "success" | "error" }
   |
[Browser fetches GET /api/tryon/:taskId/image once as Blob]
   |-- 6. Server downloads time-limited result URL & streams image to browser
   |-- 7. Server calls POST /s2s/v2.0/task/delete (best-effort cleanup)
```

## Privacy, Consent & Data Retention

- **Stateless & no image storage**: Multer uses `memoryStorage()` only. No database is used, and uploaded photos, outfit images, and result images/URLs are never written to disk.
- **YouCam retention & cleanup**: Per Perfect Corp's documentation, uploaded files and task IDs are retained for up to 30 days and result download URLs expire after 2 hours. After streaming the result image to the browser, this server calls `POST /s2s/v2.0/task/delete` to clean up the task and associated files early.
- **Production compliance (e.g. India's DPDP Act)**: For real deployments, provide an explicit privacy notice detailing purpose limitation, third-party processing by Perfect Corp, clear withdrawal/erasure mechanisms, and verifiable consent logs before uploading photos of identifiable individuals.

## Known Limitations

- Requires a valid `YOUCAM_API_KEY` in `server/.env` to run live try-on generations (each run consumes 2 API units).
- Images must be JPG or PNG and under 10 MB; images larger than 4096px on the long side are automatically resized client-side.
- `POST /api/tryon` is rate-limited to 5 requests per minute per IP.
- Polling stops with a timeout message if generation exceeds 3 minutes.
