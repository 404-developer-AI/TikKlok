# Deployment

TikKlok runs on an Ubuntu VPS behind a **Sophos XGS** that provides the WAF,
the web server and the certificate. The VPS itself speaks plain HTTP, and only
to the XGS.

## Requirements

- Ubuntu 24.04 LTS (22.04 works), 1 vCPU, 1 GB RAM (2 GB recommended for building), 10 GB disk.
- Outbound internet: GitHub, `deb.nodesource.com`, the Ubuntu mirrors, and
  `login.microsoftonline.com` (Entra ID sign-in).
- Inbound: SSH for you, and the app port (default 8080) from the XGS only.

## 1. Install

```bash
curl -fsSL https://raw.githubusercontent.com/404-developer-AI/TikKlok/main/install.sh | sudo bash
```

The installer asks for the IP address of the Sophos XGS. To skip the question:

```bash
curl -fsSL https://raw.githubusercontent.com/404-developer-AI/TikKlok/main/install.sh \
  | sudo TIKKLOK_PROXY_IP=192.0.2.10 TIKKLOK_PORT=8080 bash
```

At the end it prints the **setup token**. Show it again with
`sudo tikklok setup-token`.

It does **not** turn on ufw by itself (that could lock you out of SSH). If ufw
is off, turn it on yourself:

```bash
sudo ufw allow OpenSSH
sudo ufw allow from 192.0.2.10 to any port 8080 proto tcp   # the XGS
sudo ufw enable
```

## 2. Sophos XGS

Publish the VPS with a **web server protection** rule (WAF):

| Setting | Value |
|---|---|
| Hosted address | The WAN interface / public IP for this host name |
| Listening port | 443, HTTPS on, redirect HTTP → HTTPS |
| Domain | e.g. `tikklok.example.com` |
| Certificate | Let's Encrypt (requested on the XGS) or your own |
| Protected server | Web server `http://<vps-ip>:8080` (type plain HTTP) |
| Path | `/` |
| Pass host header | On |
| Protection policy | Start with the default; see notes below |

Notes:

- **X-Forwarded-For**: the XGS adds it. The app trusts it only from the
  addresses in `TRUST_PROXY` in `/etc/tikklok/tikklok.env`. If you change the
  XGS IP, update that line and `sudo systemctl restart tikklok`.
- **WAF false positives**: JSON request bodies (settings, role editor) can
  trigger generic rules. If a save fails with a Sophos block page, add an
  exception for that rule on the path `/api/`. Keep the exception narrow.
- **Rate limits / antivirus scanning** on the XGS are fine; the app has its own
  login rate limit as well.
- **Session cookies**: the app sets `Secure` cookies. Browsers accept them
  because the XGS serves HTTPS.

## 3. First run

1. Open `https://tikklok.example.com`. The setup page appears.
2. Enter the setup token, organization name, the public URL, and the first
   administrator. This account signs in with a password.
3. Go to **Settings → Microsoft Entra ID**:
   1. In the [Entra admin center](https://entra.microsoft.com): *App registrations → New registration*,
      single tenant, platform **Web**, redirect URI as shown on the settings page
      (`https://tikklok.example.com/api/auth/entra/callback`).
   2. *Certificates & secrets → New client secret*. Copy the **value**.
   3. *API permissions → Add a permission → Microsoft Graph → Application
      permissions → `User.Read.All`*, then **Grant admin consent**. TikKlok
      needs this to list the people you import. For leave e-mails also add
      the application permission `Mail.Send` (and grant consent again), then
      fill in the sending mailbox under **Settings → Leave e-mails** and use
      **Send test mail to me**. `Mail.Send` lets the app send as any mailbox in
      the tenant; to limit it to the one mailbox, add an Exchange Online
      application access policy (`New-ApplicationAccessPolicy`). To write
      leave and public holidays to calendars, also add the application
      permission `Calendars.ReadWrite` (and grant consent again), then link a
      calendar per employee under **Employees → the employee → Calendar**.
   4. Copy the *Directory (tenant) ID* and *Application (client) ID*.
   5. Enter all three, click **Test connection**, tick **Turn on Microsoft
      sign-in**, and save.
   6. Go to **Employees → Import from Microsoft**, pick the people who need
      TikKlok and their roles. Only imported people can sign in.
   7. Optional: in Entra, *Enterprise applications → TikKlok → Properties →
      Assignment required* to let only assigned users in.
4. Sign out and sign in with Microsoft to check. Then turn off password
   sign-in under **Settings** if you want everything through Entra.

The client secret expires (max. 24 months in Entra). Put a reminder in your
calendar; replace it under **Settings** before it runs out.

## 4. Update

Either command does the same:

```bash
sudo tikklok update
curl -fsSL https://raw.githubusercontent.com/404-developer-AI/TikKlok/main/install.sh | sudo bash
```

It backs up the database, fetches the newest release tag, builds, migrates on
start, restarts, and checks `/api/health`. If the new version does not start,
it returns to the previous version automatically. Migrations are not reversed;
restore the backup it made if needed.

## 5. Daily operations

| Task | Command |
|---|---|
| State, version, health | `sudo tikklok status` |
| Application log | `sudo tikklok logs` |
| Backup now | `sudo tikklok backup` (daily at 02:30 automatically; 14 kept) |
| Restore | `sudo tikklok restore /var/backups/tikklok/<file>.dump --yes` |
| Locked out of Entra | `sudo tikklok enable-local-login` |
| Forgot the admin password | `sudo tikklok reset-password <email>` |
| Locked out by IP blocking | `sudo tikklok ip-unblock <ip>` (or `ip-unblock-all`); applied within a minute |

Copy `/var/backups/tikklok` and `/etc/tikklok/tikklok.env` off the server
regularly (for example with your existing backup tool). Without
`APP_ENCRYPTION_KEY` a restored database works, but the Entra client secret has
to be entered again.

## Files on the server

| Path | Content |
|---|---|
| `/opt/tikklok` | The code (git checkout of a release tag), owned by `tikklok` |
| `/etc/tikklok/tikklok.env` | Host secrets: database URL, encryption key, setup token, port, proxy IP |
| `/var/lib/tikklok` | Home of the `tikklok` user (npm cache) |
| `/var/backups/tikklok` | Database dumps (root only) |
| `/etc/systemd/system/tikklok*.{service,timer}` | Service and backup timer |
