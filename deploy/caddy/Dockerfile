# Caddy with the DNS plugin for your provider, so the certificate is verified through DNS (docs/DEPLOY.md).
# Built by docker compose (profile "caddy") with --build-arg DNS_PLUGIN=cloudflare|route53|digitalocean|namecheap.
FROM caddy:2.10-builder AS build
ARG DNS_PLUGIN=cloudflare
RUN case "$DNS_PLUGIN" in cloudflare|route53|digitalocean|namecheap) ;; *) echo "unsupported DNS_PLUGIN: $DNS_PLUGIN" >&2; exit 1;; esac \
 && xcaddy build --with "github.com/caddy-dns/${DNS_PLUGIN}"

FROM caddy:2.10
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY dns/ /etc/caddy/dns/
