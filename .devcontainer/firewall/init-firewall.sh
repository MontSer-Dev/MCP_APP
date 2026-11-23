#!/usr/bin/env bash
# Egress firewall for the development environment (Plan V5, S3; task T1b of odd/tasks/parte-00-entorno.md).
# Runs in the "firewall" service, the only one with NET_ADMIN. The "dev" service shares this network
# namespace (network_mode: service:firewall) and has no capability to change these rules.
#
# Policy:
# - Outbound HTTPS only to the approved domains below (IPs kept in the "allowed-domains" ipset).
# - Outbound TCP 5432 only to the "db" service.
# - Outbound TCP 8180 only to the "keycloak" service (Part 7): the MCP server reads its signing keys.
# - DNS: every query is redirected to a local dnsmasq that only answers the approved domains and "db".
#   Only dnsmasq may reach Docker's embedded DNS, which closes DNS exfiltration to arbitrary domains.
# - Inbound: only TCP 3000 (mcp-use dev server, published on the host loopback only).
# - Everything else, inbound and outbound, is dropped or rejected. IPv6 is dropped.
set -euo pipefail

# Approved list (odd/tasks/parte-00-entorno.md, L17-L18). Changing it requires explicit approval.
ALLOWED_DOMAINS=(
  registry.npmjs.org   # npm packages
  api.anthropic.com    # Claude Code API
  platform.claude.com  # Claude Code sign-in and token refresh
  claude.ai            # Claude Code sign-in with a claude.ai account
)
DOCKER_DNS=127.0.0.11
DNSMASQ_PORT=5353
DNSMASQ_CONF=/etc/dnsmasq-firewall.conf
DNSMASQ_PID=/run/dnsmasq.pid
DB_HOST=db
DB_PORT=5432
KEYCLOAK_HOST=keycloak
KEYCLOAK_PORT=8180
DEV_SERVER_PORT=3000
READY_FILE=/run/firewall-ready

log() { echo "[firewall] $*"; }
fail() { echo "[firewall] ERROR: $*" >&2; exit 1; }
resolve_ipv4() { getent ahostsv4 "$1" | awk '{print $1}' | sort -u; }
can_connect() { timeout 5 bash -c "exec 3<>/dev/tcp/$1/$2" 2>/dev/null; }

rm -f "$READY_FILE"

# 1. Resolve names while Docker's embedded DNS is still reachable.
db_ip=$(resolve_ipv4 "$DB_HOST" | head -n 1)
[ -n "$db_ip" ] || fail "cannot resolve $DB_HOST"
keycloak_ip=$(resolve_ipv4 "$KEYCLOAK_HOST" | head -n 1)
[ -n "$keycloak_ip" ] || fail "cannot resolve $KEYCLOAK_HOST"

ipset create allowed-domains hash:ip -exist
ipset flush allowed-domains
for domain in "${ALLOWED_DOMAINS[@]}"; do
  ips=$(resolve_ipv4 "$domain")
  [ -n "$ips" ] || fail "cannot resolve $domain"
  for ip in $ips; do
    ipset add allowed-domains "$ip" -exist
  done
  log "allowed $domain"
done

# 2. DNS filter. dnsmasq also adds every IP it resolves for an approved domain to the ipset,
#    so CDN address changes do not break access.
dnsmasq_uid=$(id -u dnsmasq)
{
  echo "port=$DNSMASQ_PORT"
  echo "listen-address=127.0.0.1"
  echo "bind-interfaces"
  echo "user=dnsmasq"
  echo "pid-file=$DNSMASQ_PID"
  echo "no-resolv"
  echo "no-hosts"
  echo "no-poll"
  echo "host-record=$DB_HOST,$db_ip"
  echo "host-record=$KEYCLOAK_HOST,$keycloak_ip"
  for domain in "${ALLOWED_DOMAINS[@]}"; do
    echo "server=/$domain/$DOCKER_DNS"
    echo "ipset=/$domain/allowed-domains"
  done
  # Any other name: NXDOMAIN, answered locally, never forwarded.
  echo "address=/#/"
} > "$DNSMASQ_CONF"
dnsmasq --test --conf-file="$DNSMASQ_CONF" >/dev/null 2>&1 || fail "invalid dnsmasq configuration"

# 3. NAT: send every DNS query except dnsmasq's own to dnsmasq, whatever server it targets.
iptables -t nat -N FIREWALL_DNS 2>/dev/null || iptables -t nat -F FIREWALL_DNS
iptables -t nat -A FIREWALL_DNS -m owner --uid-owner "$dnsmasq_uid" -j RETURN
iptables -t nat -A FIREWALL_DNS -p udp --dport 53 -j REDIRECT --to-ports "$DNSMASQ_PORT"
iptables -t nat -A FIREWALL_DNS -p tcp --dport 53 -j REDIRECT --to-ports "$DNSMASQ_PORT"
iptables -t nat -C OUTPUT -j FIREWALL_DNS 2>/dev/null || iptables -t nat -I OUTPUT 1 -j FIREWALL_DNS

# 4. Filter table (IPv4). Docker's own NAT rules for 127.0.0.11 are left untouched.
iptables -F
iptables -X
iptables -P INPUT DROP
iptables -P FORWARD DROP
iptables -P OUTPUT DROP

iptables -A INPUT -i lo -j ACCEPT
iptables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
# mcp-use dev server and Inspector (T2, approved). Docker publishes it only on 127.0.0.1 of the host.
iptables -A INPUT -p tcp --dport "$DEV_SERVER_PORT" -j ACCEPT

# Only dnsmasq may talk to Docker's embedded DNS (must come before the loopback rule).
iptables -A OUTPUT -d "$DOCKER_DNS" -m owner --uid-owner "$dnsmasq_uid" -j ACCEPT
iptables -A OUTPUT -d "$DOCKER_DNS" -j REJECT
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -p tcp -d "$db_ip" --dport "$DB_PORT" -j ACCEPT
iptables -A OUTPUT -p tcp -d "$keycloak_ip" --dport "$KEYCLOAK_PORT" -j ACCEPT
iptables -A OUTPUT -p tcp --dport 443 -m set --match-set allowed-domains dst -j ACCEPT
iptables -A OUTPUT -j REJECT --reject-with icmp-admin-prohibited

# 5. IPv6: loopback only.
if ip6tables -L -n >/dev/null 2>&1; then
  ip6tables -F
  ip6tables -P INPUT DROP
  ip6tables -P FORWARD DROP
  ip6tables -P OUTPUT DROP
  ip6tables -A INPUT -i lo -j ACCEPT
  ip6tables -A OUTPUT -o lo -j ACCEPT
else
  log "ip6tables unavailable; IPv6 assumed disabled"
fi

# 6. Start the DNS filter (forks and drops to the dnsmasq user).
dnsmasq --conf-file="$DNSMASQ_CONF" || fail "dnsmasq did not start"

# 7. Self-check. Any failure stops the container, and "dev" never starts.
can_connect registry.npmjs.org 443 || fail "registry.npmjs.org should be reachable"
can_connect "$DB_HOST" "$DB_PORT" || fail "$DB_HOST:$DB_PORT should be reachable"
can_connect "$KEYCLOAK_HOST" "$KEYCLOAK_PORT" || fail "$KEYCLOAK_HOST:$KEYCLOAK_PORT should be reachable"
if can_connect "$KEYCLOAK_HOST" 9000; then fail "$KEYCLOAK_HOST:9000 (management) should be blocked"; fi
if getent hosts example.com >/dev/null; then fail "example.com should not resolve"; fi
if can_connect 1.1.1.1 443; then fail "1.1.1.1:443 should be blocked"; fi
log "self-check passed"

touch "$READY_FILE"
log "ready"
trap 'exit 0' TERM INT
sleep infinity &
wait
