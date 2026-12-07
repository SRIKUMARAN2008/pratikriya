# Deployment Guide

## Quick Start: Already Deployed ✅

Pratikriya is live at **[pratikriya.lovable.app](https://pratikriya.lovable.app)** via Lovable.dev.

---

## Self-Hosted Deployment

### Prerequisites

- Node.js 20+
- npm (the project's canonical package manager)
- Supabase account
- Lovable API key

### Local Development

```bash
# Clone
git clone https://github.com/sri951/pratikriya.git
cd pratikriya

# Install
npm install

# Configure environment
cp .env.example .env
# Edit .env with your Supabase and Lovable API keys

# Run dev server
npm run dev
```

Server runs on `http://localhost:5173`

### Production Build

```bash
npm run build
npm run preview
```

---

## Deploy to Vercel (Recommended)

```bash
npm install -g vercel
vercel
```

Follow the prompts. Vercel auto-detects TanStack Start and configures correctly.

---

## Deploy to Other Platforms

### Docker

A production-ready multi-stage `Dockerfile` and `docker-compose.yml` are
included at the repository root.

```bash
# One-shot build + run via Compose (reads env from your shell / .env).
docker compose up --build

# Or manually:
docker build \
  --build-arg VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
  --build-arg VITE_SUPABASE_PROJECT_ID=$VITE_SUPABASE_PROJECT_ID \
  -t pratikriya:local .

docker run --rm -p 3000:3000 \
  -e SUPABASE_URL=$VITE_SUPABASE_URL \
  -e SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
  -e SUPABASE_SERVICE_ROLE_KEY=$SUPABASE_SERVICE_ROLE_KEY \
  -e GEMINI_API_KEY=$GEMINI_API_KEY \
  pratikriya:local
```

The image runs the Nitro production server on port 3000 as a non-root user.
`VITE_*` values must be provided as **build args** (Vite inlines them at
build time); server secrets and the AI key are runtime env vars. The image
builds with `NITRO_PRESET=node-server` so it runs on plain Node (the default
build targets Cloudflare Workers for Lovable hosting).

> Docker is a self-hosting convenience. The canonical production deployment
> is Vercel / Lovable + hosted Supabase — see the sections above.

### Netlify

```bash
npm install -g netlify-cli
netlify deploy --prod
```

### Traditional VPS (DigitalOcean, Linode, AWS EC2)

```bash
# SSH into server
ssh user@your-server

# Clone repo
git clone https://github.com/sri951/pratikriya.git
cd pratikriya

# Install & build
npm install
npm run build

# Use PM2 for process management
npm install -g pm2
pm2 start "npm run preview" --name pratikriya
pm2 startup
pm2 save
```

Setup Nginx reverse proxy and SSL with Let's Encrypt. Have Nginx overwrite
`X-Forwarded-For` (`proxy_set_header X-Forwarded-For $remote_addr;`) and set
`TRUST_PROXY=true` so guest rate limits count real client IPs.

---

## Environment Variables

Required for deployment:

```ini
# Browser (inlined at build time)
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key   # legacy name VITE_SUPABASE_ANON_KEY also accepted
VITE_SUPABASE_PROJECT_ID=your-project-id

# Server (runtime)
SUPABASE_URL=https://your-project.supabase.co        # defaults to VITE_SUPABASE_URL in dev
SUPABASE_PUBLISHABLE_KEY=your-publishable-key        # defaults to the VITE_ value in dev
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key      # AI rate limiting

# AI backend — set one
LOVABLE_API_KEY=      # Lovable AI Gateway
GEMINI_API_KEY=       # Google AI Studio (OpenAI-compatible endpoint)
OPENAI_API_KEY=       # OpenAI (also enables server-side text-to-speech)
AI_API_KEY=           # any OpenAI-compatible server, together with AI_BASE_URL
AI_BASE_URL=
AI_MODEL=             # optional model override
```

In local dev, `vite.config.ts` loads `.env` / `.env.local` into the server
process, so one `.env` file covers both browser and server values.

### Get These Values

**Supabase:**

1. Create project at [supabase.com](https://supabase.com)
2. Go to **Settings → API**
3. Copy `Project URL` and `Anon Key`

**Lovable API Key:**

1. Get from Lovable dashboard
2. Set as environment variable

---

## Database Setup

Migrations run automatically on first boot. If needed, manually:

```bash
# Using Supabase CLI
supabase db push
```

---

## Health Checks

After deployment, verify:

```bash
# Frontend loads
curl https://your-domain.com

# API responds
curl https://your-domain.com/api/health
```

---

## Monitoring & Logs

### Vercel

- Dashboard: [vercel.com/dashboard](https://vercel.com/dashboard)
- Logs: Real-time in dashboard

### Docker

```bash
docker logs -f pratikriya
```

### PM2

```bash
pm2 logs pratikriya
pm2 monit
```

---

## Support

- **Issues:** [GitHub Issues](https://github.com/sri951/pratikriya/issues)
- **Docs:** [Architecture](./ARCHITECTURE.md)
- **Contributing:** [Guide](./CONTRIBUTING.md)
