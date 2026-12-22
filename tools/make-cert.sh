#!/bin/sh
# Makes a certificate so the app can be served over https on your own network.
#   sh tools/make-cert.sh 192.168.1.50 [more addresses or names]      (add --force to replace an existing one)
# Writes certs/ca.crt (import this into the computers that use the app) and certs/server.crt + server.key (used by the server).
# The signing key of the little certificate authority is destroyed at once, and the authority is limited to the addresses given,
# so trusting it cannot be used to impersonate any other site.
set -eu
force=0
if [ "${1:-}" = "--force" ]; then force=1; shift; fi
if [ $# -lt 1 ]; then
  echo "Give the address you type in the browser to reach the app, for example: sh tools/make-cert.sh 192.168.1.50" >&2
  exit 2
fi
out="${CERT_DIR:-certs}"
if [ -f "$out/server.crt" ] && [ "$force" -ne 1 ]; then
  echo "$out/server.crt already exists. Run again with --force to replace it (computers that trusted the old one must import the new ca.crt)." >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
san="DNS:localhost,IP:127.0.0.1"
permit="permitted;DNS:localhost,permitted;IP:127.0.0.1/255.255.255.255"
for a in "$@"; do
  case "$a" in
    *[!0-9.]*) case "$a" in *[!A-Za-z0-9.-]*) echo "'$a' is not an address or a host name" >&2; exit 2 ;; esac
       san="$san,DNS:$a"; permit="$permit,permitted;DNS:$a" ;;
    *) san="$san,IP:$a"; permit="$permit,permitted;IP:$a/255.255.255.255" ;;
  esac
done
cat > "$work/ca.cnf" <<CNF
[req]
distinguished_name=dn
prompt=no
x509_extensions=v3
[dn]
CN=AllegroScore home certificate
[v3]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
nameConstraints=critical,$permit
subjectKeyIdentifier=hash
CNF
cat > "$work/server.ext" <<CNF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
CNF
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -config "$work/ca.cnf" -keyout "$work/ca.key" -out "$work/ca.crt" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=$1" -keyout "$work/server.key" -out "$work/server.csr" 2>/dev/null
openssl x509 -req -in "$work/server.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" -CAcreateserial -days 825 -extfile "$work/server.ext" -out "$work/server.crt" 2>/dev/null
openssl verify -CAfile "$work/ca.crt" "$work/server.crt" >/dev/null
mkdir -p "$out"
cp "$work/ca.crt" "$work/server.crt" "$work/server.key" "$out/"
chmod 600 "$out/server.key"
echo "Made $out/ca.crt, $out/server.crt and $out/server.key for: $san"
echo "Restart the app, open https://$1:4173/ and import $out/ca.crt on your computer (see docs/HTTPS.md)."
