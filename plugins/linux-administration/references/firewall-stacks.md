# Firewall stack quick reference

Check which stack a host actually runs before assuming — `ufw` and
`firewalld` are both front-ends over the kernel's `nftables`/`iptables`,
and only one is normally active at a time:

- **Debian/Ubuntu default**: `ufw`. Status: `ufw status verbose` (Tier 1).
  Scoped rule change: `ufw allow <port>/<proto>` (Tier 2). Full disable:
  `ufw disable` (Tier 3).
- **Fedora/RHEL default**: `firewalld`. Status: `firewall-cmd --state`,
  `firewall-cmd --list-all` (Tier 1). Scoped rule change: `firewall-cmd
  --add-port=<port>/<proto> --permanent && firewall-cmd --reload` (Tier 2).
  Full disable: `systemctl stop firewalld` as a blanket measure, or
  `firewall-cmd --add-interface=... --zone=trusted` opening everything
  (Tier 3).
- **Raw `nftables`/`iptables`** (no front-end, or scripting one directly):
  listing rules is Tier 1; adding one scoped rule is Tier 2; `flush`ing a
  table/chain or setting an `ACCEPT` default policy on `INPUT` is Tier 3.
