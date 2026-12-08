# Self-host the sync relay

```mermaid
flowchart LR
  A[Clone the repository] --> B[Build the image]
  B --> C[Run it with a token]
  C --> D[Put TLS in front]
  D --> E[Point your apps at it]
```

The relay stores and forwards changes between your devices. It stores only end-to-end encrypted
data, so it cannot read what it carries. Self-hosting it is free.

## Build from source

A published image is planned (#1417). Until then, build it from a clone:

```bash
git clone https://github.com/trajectonomics/trajectonomics.git
cd trajectonomics
docker build -f apps/relay/Dockerfile -t trajectonomics-relay .
```

## Run it

Create a volume for the data, then start the relay with a token. The token is a password for
your devices, so generate a long one:

```bash
docker volume create relay-data
export RELAY_TOKEN="$(openssl rand -hex 32)"
docker run -d --name relay -p 127.0.0.1:8787:8787 -v relay-data:/data \
  -e RELAY_TOKEN="$RELAY_TOKEN" trajectonomics-relay
```

The relay refuses to start off loopback without a token, so a run with no `RELAY_TOKEN` exits
straight away and says so. Keep the token: every device needs it.

The port is published on `127.0.0.1` only, so nothing outside the machine reaches the relay
until a proxy in front of it does.

## Put TLS in front

The relay speaks plain HTTP. Put a reverse proxy that terminates TLS in front of it, for example
Caddy, which fetches its certificate on its own:

```
sync.example.com {
	reverse_proxy 127.0.0.1:8787
}
```

Then give your apps `https://sync.example.com` and the token.

## Settings

The relay reads these variables. The Docker image already sets `RELAY_HOST`, `RELAY_PORT` and
`RELAY_DATA`; the rest are optional.

| Variable | Default | Meaning |
|---|---|---|
| `RELAY_AUTH` | `none` | `none` or `platform` |
| `RELAY_HOST` | `0.0.0.0` in the image | Off loopback, `RELAY_TOKEN` is required |
| `RELAY_PORT` | `8787` | `0` picks a free port |
| `RELAY_TOKEN` | unset | The bearer token, 32 characters at least; required on every request once set |
| `RELAY_ACCOUNT` | `local` | The one account id in `none` mode |
| `RELAY_ISSUER`, `RELAY_AUDIENCE` | `https://platform.trajectonomics.com`, `https://sync.trajectonomics.com` | The token checks in `platform` mode |
| `RELAY_DATA` | `/data` in the image | The data directory |
| `RELAY_HISTORY_DAYS` | `30` | How long replaced changes are kept |
| `RELAY_RATE_LIMIT` | `10000` | Changes per author per hour |
| `RELAY_MAX_SPACE_BYTES` | unset | A cap on a space's size; unset means no cap |

In `none` mode the relay trusts the one token and serves one account. In `platform` mode it checks
the sign-in tokens that the Trajectonomics platform issues.

## Back up

A backup is safe while the relay runs:

```bash
docker exec relay bun /app/relay.js backup /data/backup.sqlite
```

The file lands in the `relay-data` volume. Copy it somewhere else as well.

## Restore

Restoring replaces the data, so do it with the relay stopped:

```bash
docker stop relay
docker run --rm -v relay-data:/data trajectonomics-relay restore /data/backup.sqlite
docker start relay
```

After a restore every space and account starts a new generation. Your devices notice the new
generation and send back whatever the backup lacks. A new device that joins after a restore waits
until one of your existing devices has been online since the restore, because only those devices
can hand it its keys.

A restore never deletes data. The database it replaced stays in the volume as
`relay.sqlite.before-restore`, and an older one moves to `relay.sqlite.before-restore.1`, `.2` and
so on. To undo a restore, stop the relay and restore from that file the same way. Remove these
files, and old backups in the volume, yourself once you no longer need them.

## Upgrade

Rebuild the image from a fresh clone, then replace the container. The data stays in the volume:

```bash
docker build -f apps/relay/Dockerfile -t trajectonomics-relay .
docker stop relay && docker rm relay
docker run -d --name relay -p 127.0.0.1:8787:8787 -v relay-data:/data \
  -e RELAY_TOKEN="$RELAY_TOKEN" trajectonomics-relay
```

## What the relay can see

The relay can see who shares a space with whom, how many records a space holds and how big they
are, and when they change. It cannot see what the records say.
