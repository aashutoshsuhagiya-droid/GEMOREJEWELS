# GEMOREJEWELS

Premium fine lab-grown diamond and luxury jewellery e-commerce platform built with Next.js 15 (App Router), React 19, TypeScript, and Tailwind CSS.

## Getting Started

```bash
# Install dependencies
npm install

# Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## SQLite storage and Vercel

- Local development and self-hosted production continue to use `data/gemoire-admin.db`. Existing local data is not moved or reset.
- When `VERCEL=1`, SQLite uses `gemoire-jewels/gemoire-admin.db` inside the operating system's temporary directory (`/tmp` on Vercel). This avoids creating files in Vercel's read-only application directory while retaining native SQLite queries and transactions.
- Set `GEMOIRE_DATA_DIR` to override the data directory, for example a persistent volume on a self-hosted server. Relative paths resolve against the application directory.

Vercel temporary storage is only suitable for this seeded demo: it is not shared between function instances and can disappear when an instance is recycled or a deployment changes. Orders, bookings, subscriptions, and admin edits there are **not durable**. A managed database is required before accepting real customer data on Vercel; the temporary-path fix does not provide production persistence. Local database files are not uploaded by this change.

## Shop Pay ("Buy with Shop")

The product page shows Shopify's "Buy with Shop" button only when every setting below is present and well formed, and the database is not in Vercel's temporary folder (on Vercel, set `GEMOIRE_DATA_DIR` to durable storage). With anything missing, the button, its script and the `/api/shop-pay/*` routes are off. The values come from the Shop sales channel of a Shopify store made for Shop Pay Wallet, with Shopify Payments in test mode until live payments are ready. Read them on the server only; none is a `NEXT_PUBLIC_` variable, and none belongs in git (`.env.local` is ignored).

| Variable | Meaning |
| --- | --- |
| `SHOP_PAY_SHOP_ID` | The Shop ID, a whole number. |
| `SHOP_PAY_CLIENT_ID` | The Shop Pay Client ID, a UUID. |
| `SHOPIFY_STORE_DOMAIN` | `something.myshopify.com`. |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` or `SHOPIFY_STOREFRONT_PUBLIC_TOKEN` | Storefront API access. The private one is used when both are set. |
| `SHOPIFY_ADMIN_TOKEN`, or `SHOPIFY_APP_CLIENT_ID` and `SHOPIFY_APP_CLIENT_SECRET` | Admin API access: a fixed token, or an app's client credentials (exchanged for a token that lasts 24 hours). |
| `SHOPIFY_API_VERSION` | Optional. Default `2026-10`. |
| `SHOP_PAY_DEBUG` | Optional. `1` turns on the script's debug mode. Ignored on Vercel. |
| `SHOP_PAY_API_ORIGIN`, `SHOP_PAY_SDK_URL` | For tests only: a stand-in for Shopify's APIs and script. Ignored on Vercel. |

The site's addresses (for example `http://localhost` and the live `https://…` address) also have to be in the Shop sales channel's Domains allow list.
