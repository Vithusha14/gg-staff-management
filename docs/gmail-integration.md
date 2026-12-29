# Company email integration

Each employee connects their own work mailbox from **Email** in the sidebar, or from **Communication Centre → Email**. Mail is read live from the mail server. Only emails sent to a lead are also saved on that lead's record.

## Company email (IMAP/SMTP)

Staff sign in with their `@global-guidance.com` address and webmail password. The password is stored encrypted on the server and removed when they disconnect.

```env
EMAIL_TOKEN_ENCRYPTION_KEY=long-random-secret
# Optional overrides. These are the defaults.
IMAP_EMAIL_DOMAINS=global-guidance.com
MAIL_IMAP_HOST=mail.global-guidance.com
MAIL_IMAP_PORT=993
MAIL_SMTP_HOST=mail.global-guidance.com
MAIL_SMTP_PORT=465
MAIL_WEBMAIL_URL=https://mail.global-guidance.com:2096
```

Admins can open **Email → Staff mailboxes** to view connected company mailboxes of staff and HR managers. This access is view only: reading an email does not mark it as read. Gmail accounts and other admins' mailboxes are excluded. Staff see a notice about admin viewing before and after they connect.

Connecting a company mailbox is refused until `supabase/migrations/20261228109000_mail_token_privacy.sql` has been run.

## Gmail setup (optional)

Personal Gmail and Google Workspace accounts can connect. While the Google app is in Testing, add each account under **Audience → Test users**. Google ends those connections after 7 days.

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/) with a company Google Workspace account and create a project.
2. Open **APIs & Services → Library**, search for **Gmail API** and enable it.
3. Open **Google Auth Platform** and set up the consent screen. Choose **Internal** so only company accounts can connect.
4. Under **Data Access**, add the scope `https://www.googleapis.com/auth/gmail.modify`.
5. Under **Clients**, create an OAuth client of type **Web application**.
6. Add these **Authorized redirect URIs**:
   - `http://localhost:3000/api/integrations/gmail/callback`
   - `https://YOUR_DOMAIN/api/integrations/gmail/callback`
7. Copy the Client ID and Client Secret.

## Environment variables

Add these to `.env.local` and to Vercel:

```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
EMAIL_TOKEN_ENCRYPTION_KEY=long-random-secret
# Optional: limit which Gmail domains can connect.
COMPANY_EMAIL_DOMAINS=yourcompany.com
```

`NEXT_PUBLIC_SITE_URL` must be the site's address, because the redirect URI is built from it. Set `GOOGLE_REDIRECT_URI` only if you need a different one.

## Database

Run `supabase/migrations/20261228109000_mail_token_privacy.sql` so Gmail tokens can only be read by the server.

## Notes

- Attachments sent from the portal can total up to 3 MB.
- Mailboxes cannot be opened during impersonation.
