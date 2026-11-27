# so over / so back

A public gauge for the day's mood. Each visitor votes once: **it's so over** or **we're so back**. The needle shows today's ratio, and a small chart keeps the last 30 days.

A day runs midnight to midnight UTC. Votes are tied to an httpOnly cookie and a flag in `localStorage`. Raw IP addresses are not stored.

**Live:** [https://so-back-meter.pages.dev](https://so-back-meter.pages.dev)

## Run it locally

You need a Cloudflare account and [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

```bash
npx wrangler d1 create so-back-meter
```

Put the printed `database_id` into `wrangler.toml`, then:

```bash
npx wrangler d1 migrations apply so-back-meter --local
npx wrangler pages dev ./public --d1 DB
```

Open http://127.0.0.1:8788.

## Deploy your own

Apply the schema to the remote database, create the Pages project, and deploy the `public` folder. Wrangler reads the D1 binding from `wrangler.toml`.

```bash
npx wrangler d1 migrations apply so-back-meter --remote
npx wrangler pages project create so-back-meter --production-branch main
npx wrangler pages deploy ./public --project-name so-back-meter --branch main
```

The site is static HTML plus Pages Functions and D1. It stays on the free tier. No custom domain is required.
