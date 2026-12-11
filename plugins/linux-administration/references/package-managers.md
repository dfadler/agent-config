# Package-manager quick reference

Command shapes are equivalent across these three, but flags and defaults
are not identical — verify against the Sourcing discipline section of SKILL.md rather
than assuming a direct translation, especially for anything beyond
install/remove/search:

| Action | Debian/Ubuntu (`apt`) | Fedora/RHEL (`dnf`) | Arch (`pacman`) |
|---|---|---|---|
| Install | `apt install <pkg>` | `dnf install <pkg>` | `pacman -S <pkg>` |
| Remove | `apt remove <pkg>` (keeps config) / `apt purge <pkg>` | `dnf remove <pkg>` | `pacman -R <pkg>` |
| Search | `apt search <term>` | `dnf search <term>` | `pacman -Ss <term>` |
| List installed | `dpkg -l` | `rpm -qa` | `pacman -Q` |
| Update index only | `apt update` (Tier 1) | `dnf check-update` (Tier 1) | not supported standalone — see the pacman note after this table |
| Upgrade all | `apt upgrade` (Tier 2, full-system) | `dnf upgrade` (Tier 2, full-system) | `pacman -Syu` (Tier 2, full-system) |

**Never run `pacman -Sy` on its own.** Unlike `apt update`/`dnf
check-update`, which only refresh metadata, Arch's own docs treat a
database sync with no immediately-following upgrade as an unsupported
partial-upgrade state that can break the system, because Arch's
rolling-release model assumes the local package database and installed
packages stay in sync (https://wiki.archlinux.org/title/System_maintenance).
Always pair it as `pacman -Syu`.
