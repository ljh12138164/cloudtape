# CloudTape Production Deploy (Alibaba Cloud ECS + Baota Nginx)

Mirrors OpenPick's zero-secret-in-repo, forced-command SSH streaming deployment with automatic Nginx vhost sync and atomic rollback.

## Architecture on Beijing ECS
- `/opt/stacks/cloudtape/` (`0750 root:root`): holds `.env` (`0600`), synced `compose.yaml`, `active-image`, and `backups/`.
  - `postgres` (`postgres:18-alpine`, `160m`, `127.0.0.1:55433`)
  - `api` (`cloudtape-api:sha-<commit>`, `96m`, `127.0.0.1:18090`)
- `/var/www/cloudtape/` (`0755 root:root`): static Astro `dist/` extracted to `releases/<TAG>` with atomic symlink `current` served directly by host Baota Nginx (0 extra web container RAM).
- `/www/server/panel/vhost/nginx/cloud.ljhboard.cn.conf`: synced automatically under shared lock `/run/lock/ljhboard-nginx.lock`, validated via `nginx -t` before `nginx -s reload`.

## One-Time Server Bootstrap (Run as `root` on ECS)
```bash
# 1. Create stack & static web directories
install -d -m 750 /opt/stacks/cloudtape
install -d -m 755 /var/www/cloudtape/releases

# 2. Create least-privilege SSH deploy user
id cloudtape-deploy >/dev/null 2>&1 || useradd -m -s /bin/bash cloudtape-deploy
install -d -m 700 -o cloudtape-deploy -g cloudtape-deploy /home/cloudtape-deploy/.ssh

# 3. Install forced-command gate, deploy script, and sudoers (auto-synced on future deploys)
install -m 755 deploy/server/deploy-cloudtape /usr/local/sbin/deploy-cloudtape
install -m 755 deploy/server/cloudtape-deploy-gate /usr/local/bin/cloudtape-deploy-gate
install -m 440 deploy/server/cloudtape-deploy.sudoers /etc/sudoers.d/cloudtape-deploy
visudo -cf /etc/sudoers.d/cloudtape-deploy

# 4. Restrict SSH key in /home/cloudtape-deploy/.ssh/authorized_keys:
# command="/usr/local/bin/cloudtape-deploy-gate",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAA...

# 5. Create /opt/stacks/cloudtape/.env (chmod 600) with real POSTGRES_PASSWORD, PUBLIC_SITE_URL, optional CF_RELAY_* & SMTP_*
```

## GitHub Actions Configuration (`production` Environment)
In GitHub repo **Settings -> Environments -> `production`** (and optionally Repository Variables for `PUBLIC_URL`):
- Variables:
  - `DEPLOY_HOST`: ECS IP or hostname
  - `PUBLIC_URL`: `https://cloud.ljhboard.cn`
  - Optional: `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `BAIDU_SITE_VERIFICATION`
- Secrets:
  - `DEPLOY_SSH_KEY`: private key matching `/home/cloudtape-deploy/.ssh/authorized_keys`
  - `DEPLOY_KNOWN_HOSTS`: output of `ssh-keyscan -H <DEPLOY_HOST>`
