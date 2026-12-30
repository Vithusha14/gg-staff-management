# WhatsApp Business inbox

This portal uses the official Meta WhatsApp Cloud API and WhatsApp Business App Coexistence. It does not use Twilio, WATI, Baileys, or WhatsApp Web automation.

Staff keep their existing WhatsApp Business number and the WhatsApp Business app. The portal stores a mapped copy of chats that Meta actually delivers. It never deletes or overwrites the phone app data.

Email and WhatsApp Click-to-Chat stay available.

## What works without a payment card

- Portal inbox, webhook receiver, and setup screens.
- Meta test WABA / test number send and receive, if you add the test credentials.
- Incoming customer messages. Meta does not charge for inbound user messages.
- Replies sent from the WhatsApp Business mobile app during Coexistence.
- Historical import of whatever Meta returns after the staff member approves sharing.

## What Meta can require billing for

- Production Cloud API sends from the portal, after Meta’s free service-reply allowance.
- Marketing or utility templates. This portal does not send templates.
- Tech Provider customer accounts must add a payment method in WhatsApp Manager before production send/receive.

The portal never asks for a card and never bypasses Meta billing. If Meta rejects a send for billing, the inbox shows that warning.

## Meta limits for history

- History is imported only if the staff member shares it during Coexistence.
- Shared history covers eligible 1:1 chats, potentially up to 180 days.
- Group chats are not synced.
- Media IDs are available only for recent media, about 14 days. Older media can arrive as a placeholder.
- Contact sync and history sync can each be requested once. Start them within 24 hours of onboarding.
- Keep the WhatsApp Business app open while history syncs.
- Do not claim that every old chat is available.

## Manual Meta setup

Do these steps yourself. The portal does not create Meta apps or credentials.

1. Create or open a Meta Business portfolio at [business.facebook.com](https://business.facebook.com).
2. Create a Meta app at [developers.facebook.com](https://developers.facebook.com) and add the WhatsApp product.
3. Become a Tech Provider if you need Coexistence for real staff WhatsApp Business app numbers: business verification, then App Review for `whatsapp_business_messaging` and `whatsapp_business_management`.
4. Create a Facebook Login for Business configuration from the WhatsApp Embedded Signup template. Copy the configuration ID.
5. Add your site domain to Facebook Login for Business allowed domains. HTTPS is required for production Embedded Signup.
6. Set the webhook callback to `https://YOUR_DOMAIN/api/whatsapp/webhook`.
7. Subscribe the app to `messages`, `smb_message_echoes`, `history`, `smb_app_state_sync`, and `account_update`.
8. Run `supabase/migrations/20261230160000_whatsapp_business_inbox.sql` in the Supabase SQL editor.
9. Add the environment variables below to `.env.local` and later to Vercel. Do not put the app secret or tokens in frontend code.
10. Each staff member opens Communication Centre → WhatsApp and connects their own number. They must approve Coexistence in the WhatsApp Business app. Do not delete the existing WhatsApp Business account to “add” the number another way.

## Environment variables

```env
NEXT_PUBLIC_META_APP_ID=
META_APP_SECRET=
NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID=
META_WHATSAPP_VERIFY_TOKEN=choose-a-long-random-string
META_GRAPH_API_VERSION=v23.0
WHATSAPP_TOKEN_ENCRYPTION_KEY=long-random-secret
```

`EMAIL_TOKEN_ENCRYPTION_KEY` can be reused if `WHATSAPP_TOKEN_ENCRYPTION_KEY` is empty.

Optional Meta test number, for first tests without a staff Business app number:

```env
META_WHATSAPP_TEST_TOKEN=
META_WHATSAPP_TEST_PHONE_NUMBER_ID=
META_WHATSAPP_TEST_WABA_ID=
```

`NEXT_PUBLIC_SITE_URL` must be the public site address so the webhook URL is correct. Local webhook tests need a public HTTPS tunnel; Meta cannot call `localhost`.

## Staff connect flow

1. Staff signs in and opens Communication Centre → WhatsApp.
2. Staff clicks **Connect my WhatsApp Business number**.
3. Meta Embedded Signup opens with Coexistence (`whatsapp_business_app_onboarding`).
4. The portal exchanges the returned code on the server, stores the token encrypted, maps Phone Number ID and WABA ID to that staff account, and subscribes the WABA.
5. For Coexistence, the portal requests contact sync and history sync once.
6. Incoming messages, mobile-app echoes, delivery, and read receipts arrive through the signed webhook.

A number is treated as connected only after Meta returns a real token and phone number ID.

## Access

- Staff and HR see only conversations for their own mapped number.
- Admins see every connected number, can filter by staff, and can reply only from the conversation’s staff number.
- Tokens and webhook payloads are not readable by portal users.
- Server routes and database grants both enforce this. Frontend filtering is not the only control.

## Do not

- Do not add a payment card from this project unless you later decide to use paid Cloud API sending.
- Do not send marketing templates from this inbox.
- Do not disconnect or delete a staff WhatsApp Business account to force Cloud API registration. That path can remove app use and history.
