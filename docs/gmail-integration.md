# Company Gmail integration

## Required environment variables (server-only)

```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://YOUR_DOMAIN/api/integrations/gmail/callback
EMAIL_TOKEN_ENCRYPTION_KEY=long-random-secret
COMPANY_EMAIL_DOMAINS=global-guidance.com,global-guidance.lk
NEXT_PUBLIC_SITE_URL=https://YOUR_DOMAIN
SUPABASE_SERVICE_ROLE_KEY=
```

## Google Cloud setup

1. Create a Google Cloud project and enable **Gmail API**.
2. Configure OAuth consent screen (Internal preferred for Workspace).
3. Create OAuth Web Client credentials.
4. Add authorized redirect URI matching `GOOGLE_REDIRECT_URI`.
5. Create staff mailboxes in **Google Workspace Admin Console** (not in this CRM).
6. Apply migration `supabase/migrations/20261212140000_company_email_integration.sql`.

## Notes

- Scopes include send + read mail (restricted). Production may require Google verification.
- Tokens are encrypted at rest when `EMAIL_TOKEN_ENCRYPTION_KEY` is set.
- Without OAuth env vars, Communication Centre Email UI still works for registration/templates; Connect Gmail will show a clear config error.
