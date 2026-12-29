# GG Connect calls

Calls connect directly between browsers when the network allows it. A TURN server relays calls when a strict network, such as office Wi-Fi or some mobile networks, blocks that direct connection.

Add one of these options to `.env.local` and to Vercel, then redeploy.

## Cloudflare TURN

Create a TURN key in the Cloudflare dashboard under **Realtime → TURN**.

```env
GG_CONNECT_CLOUDFLARE_TURN_KEY_ID=
GG_CONNECT_CLOUDFLARE_TURN_API_TOKEN=
```

## Metered TURN

```env
GG_CONNECT_METERED_DOMAIN=yourapp.metered.live
GG_CONNECT_METERED_API_KEY=
```

## Your own TURN server

```env
GG_CONNECT_TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:443?transport=tcp
GG_CONNECT_TURN_SECRET=
```

For a fixed login, use `GG_CONNECT_TURN_USERNAME` and `GG_CONNECT_TURN_CREDENTIAL` instead of `GG_CONNECT_TURN_SECRET`.
