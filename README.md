# FogMode Rail

Winter fog railway connection risk planner, simulator, and fallback advisor for the NDLS–BSB corridor.

## Stack
- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4
- **Backend:** AWS Lambda (`backend/lambda_function.py`, Python 3.12) + API Gateway HTTP API v2 (`FogModeAPI`)
- **Data & Alerts:** Amazon DynamoDB (`FogModeSchedules`, `FogModeAlerts`) + Amazon SNS (`FogModeAlertsTopic`)
- **Weather:** Open-Meteo live visibility API (with 5-minute in-memory cache + fallback)

## Run Locally

**Prerequisites:** Node.js 20+

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (already points to the public API Gateway endpoint):
   ```bash
   cp .env.example .env
   ```
3. Start dev server:
   ```bash
   npm run dev
   ```
4. Type-check and build for production:
   ```bash
   npm run lint
   npm run build
   ```

## Security Notes
- Never store AWS credentials or secret API keys in `.env` or `VITE_*` variables.
- Backend Lambda runs with least-privilege IAM policy (`backend/iam-policy-least-privilege.json`).
