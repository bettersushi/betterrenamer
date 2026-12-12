#!/usr/bin/env bash
# Deploy di BR sul VPS netcup (https://br.hsdd.it).
# Uso: ./deploy.sh
# Build in locale con il redirect OAuth del VPS, invio dei file con rsync, riavvio del servizio.
# Il file .env del server (/srv/br/.env) NON viene toccato.
set -euo pipefail

HOST="br@62.83.183.22"
KEY="$HOME/.ssh/br_vps"
DEST="/srv/br"
SSH="ssh -i $KEY -o IdentitiesOnly=yes"

cd "$(dirname "$0")"

echo "→ Build (redirect: https://br.hsdd.it/callback)"
VITE_REDIRECT_URI="https://br.hsdd.it/callback" npx vite build --outDir dist-vps --emptyOutDir >/dev/null

echo "→ Invio file"
rsync -az --delete -e "$SSH" dist-vps/ "$HOST:$DEST/dist/"
rsync -az --delete -e "$SSH" api/ "$HOST:$DEST/api/"
rsync -az -e "$SSH" server.js "$HOST:$DEST/server.js"
rsync -az -e "$SSH" deploy/server-package.json "$HOST:$DEST/package.json"

echo "→ Dipendenze e riavvio"
$SSH "$HOST" "cd $DEST && npm install --omit=dev --no-audit --no-fund --silent && sudo /bin/systemctl restart br"

sleep 2
code=$(curl -s -o /dev/null -w '%{http_code}' https://br.hsdd.it/ || true)
echo "✓ Fatto — https://br.hsdd.it risponde $code"
