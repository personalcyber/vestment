# Installing Vestment on a server

This guide takes a fresh VPS or a home server from nothing to a working editor with HTTPS, using the guided installer (`install.sh`). It asks a few questions, writes the settings file for you, and starts everything. You never edit `.env` or the compose file by hand. (For every setting and the manual route, see [`DEPLOY.md`](DEPLOY.md).)

## 1. What you need

- A Linux server you can SSH into, with **Docker Engine and the Compose plugin** ([install guide](https://docs.docker.com/engine/install/)), `git`, `curl` and **bash 4 or newer** (every current Linux has it).
- A **domain name** you control, for example `editor.example.com`. Decide now how people will reach the editor:

| Your situation | Choose | Why |
|---|---|---|
| A VPS with a public address | **caddy** | Caddy gets a certificate for you by proving ownership through your DNS provider. |
| A home server behind a router, or a host where you cannot open ports | **tunnel** | A Cloudflare tunnel connects out from your server: no port forwarding, no certificate to manage. |
| You already run nginx, Traefik or Caddy yourself, or you only want a LAN test | **none** | The installer starts just the editor. |

- **The editor must be reachable from the internet** if you use forms, waitlists or RSVPs on your Ghost sites: those post from your visitors' browsers to the editor's address. With caddy that means port 443 open to the internet (forwarded by your router at home); with a tunnel it just works.

## 2. Get the code

```bash
git clone https://github.com/personalcyber/vestment
cd vestment
```

## 3. Prepare what the installer will ask for

Do this before you start, so you can paste the values in. Skip the parts for choices you did not make.

### caddy: a DNS API token

Caddy proves you own the domain by creating a temporary DNS record, so it needs a credential that can edit your DNS records. Point the domain's `A` record at your server's public address first (at home, use your router's public address or a dynamic-DNS name).

- **Cloudflare:** *My Profile → API Tokens → Create Token → Edit zone DNS* template. Limit it to your zone. It needs *Zone → Zone → Read* and *Zone → DNS → Edit*.
  The installer **tests the token as soon as you paste it**: it checks that the token is active (and lists the permissions it was granted, if the token has API Tokens: Read), that it can see the zone for your domain, and that it can edit DNS (it adds a temporary `_vestment-token-check` TXT record and deletes it again). If something is missing it says which permission, and offers to retry with another token, continue anyway, or stop. If Cloudflare cannot be reached the test is skipped.
- **DigitalOcean:** *API → Tokens → Generate New Token* with write access.
- **Route 53:** create an IAM user with an access key and this policy (replace `ZONEID`), then note the key id, secret and region:
  ```json
  { "Version": "2012-10-17", "Statement": [
    { "Effect": "Allow", "Action": ["route53:ListHostedZonesByName", "route53:ListHostedZones"], "Resource": "*" },
    { "Effect": "Allow", "Action": ["route53:ListResourceRecordSets", "route53:ChangeResourceRecordSets"], "Resource": "arn:aws:route53:::hostedzone/ZONEID" },
    { "Effect": "Allow", "Action": "route53:GetChange", "Resource": "arn:aws:route53:::change/*" } ] }
  ```
- **Namecheap:** *Profile → Tools → API Access*: switch it on, **add this server's public IP to the allow-list** (Namecheap refuses calls from any other address), and note the API key and your user name.

Provider screens change; if a step looks different, the provider's own API-token documentation is the authority.

### tunnel: a Cloudflare tunnel token

1. In Cloudflare **Zero Trust → Networks → Tunnels**, choose **Create a tunnel → Cloudflared**, and name it.
2. On the next screen copy the **token**: the long string after `--token` in the install command shown. You only paste the token; you do not run that command.
   The installer checks the shape: a tunnel token is a long string starting with `eyJ`. A Cloudflare **API token** (starts with `cfut_` or `cfat_`) is refused with an explanation, and a pasted `cloudflared service install <token>` line is trimmed to the token.
3. Leave the dashboard open: after the installer finishes you add the public hostname (step 5).

## 4. Run the installer

```bash
./install.sh
```

It asks, in this order, pressing Enter accepts a value shown in `[brackets]`:

1. **How the editor is reached over HTTPS:** caddy, tunnel or none.
2. **The public address**, such as `editor.example.com`. (For *none* you can give `host:port` or `https://host`.)
3. **Whether visitors' browsers can reach it from the internet.** Answer *no* only for a private test; the installer warns that forms will not work.
4. **The details for your choice:** the DNS provider, the token (typed hidden, never shown) and an email for certificate notices; or the tunnel token. For *none* it also asks whether to listen on every network interface (so other machines on your LAN can connect) and whether a proxy you control sits in front.
5. **Optional:** an AI model endpoint and name, and a Google PageSpeed key. Press Enter to skip.

![The installer's questions for Caddy with Cloudflare DNS](img/27-install-questions.png)

Then it writes `.env`, builds and starts the containers (the first build takes a few minutes, mostly the Caddy image), and waits for the editor to answer. When it finishes it prints the address to open:

![The installer finishes and prints the address](img/28-install-started.png)

The settings file it wrote is readable only by you, and your tokens are in it, so keep it private (it is excluded from git and from the Docker image):

![The generated .env file, tokens hidden](img/29-install-env-file.png)

With a tunnel the questions are shorter, and the installer reminds you of the one dashboard step:

![The installer with a Cloudflare tunnel](img/30-install-tunnel.png)

## 5. Tunnel only: route the hostname

In the Cloudflare tunnel you created, open **Public hostnames → Add a public hostname**. Use your address (for example `editor.example.com`) as the hostname, type **HTTP**, and **`ghost-editor:4747`** as the URL. Save.

## 6. First run

Open the address the installer printed. Create the **owner account** and **save the recovery code**: it is the only way back in if you forget the password.

![Create the owner account](img/01-create-account.png)

Then connect your Ghost site and build a theme: [`USER-GUIDE.md`](USER-GUIDE.md#2-connect-a-ghost-site).

## 7. Changing things later

- **Change a setting or switch method:** run `./install.sh` again. Your earlier answers are the defaults, saved secrets are kept when you press Enter, and it asks before overwriting. If you switch from caddy to a tunnel (or the other way), the front end you left is stopped and removed.
- **Upgrade:** `./install.sh --update` pulls the newest code, rebuilds and restarts. Back up first (below).
- **Back up:** the Docker volume whose name ends in `ghost-editor-data` (`docker volume ls`) holds the database, uploaded images and the encryption key for your stored credentials. Back them up together.
- **Look at the logs:** `docker compose logs -f ghost-editor` (or `caddy`, `cloudflared`).
- **Stop everything:** `docker compose --profile caddy --profile tunnel down` (your data volume stays).

## 8. Unattended installs

For scripts and configuration management, skip the questions with `--yes` and pass the answers as variables; `--dry-run` writes the settings file and checks the configuration without starting anything.

```bash
GB_MODE=caddy GB_DOMAIN=editor.example.com GB_DNS_PROVIDER=cloudflare \
GB_DNS_TOKEN=... GB_ACME_EMAIL=you@example.com ./install.sh --yes
```

The variables are listed in [`DEPLOY.md`](DEPLOY.md#guided-install-recommended).

## 9. If something goes wrong

| Symptom | Likely cause and fix |
|---|---|
| "Docker with the Compose plugin is required" | Install Docker Engine with the compose plugin; `docker compose version` must work. |
| Warning that the domain "does not resolve yet" | Create the DNS `A` record (caddy) or finish step 5 (tunnel); DNS can take a few minutes. |
| Warning that port 80 or 443 is in use (caddy) | Another web server is running; stop it or choose *none* and use that server as your proxy. |
| Caddy keeps retrying the certificate | Check the DNS token's permissions and, for Namecheap, the IP allow-list: `docker compose logs caddy`. |
| Tunnel shows "Bad gateway" | The public hostname's URL must be exactly `http://ghost-editor:4747`. |
| "the editor did not become healthy" | Read `docker compose logs ghost-editor`. The wait is 120 seconds; `GB_WAIT_TIMEOUT=300 ./install.sh` allows longer on a slow machine. |
| "Docker Compose … is too old" | Install Compose 2.18 or newer (`docker compose version`). |
| Login works but you are signed out at once | The address does not match how you reach it (https vs http). Run `./install.sh` again with the exact public address. |

Not yet proven on real services: a real certificate from each DNS provider and a real tunnel carrying traffic (see [`NFR-AUDIT.md`](NFR-AUDIT.md)). If you hit a problem on your provider, please report it.
