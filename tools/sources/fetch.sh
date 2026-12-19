#!/bin/bash
cd $HOME/.cache/allegro-sources/omt
rm -f fail.log
while read -r s; do
  [ -s "$s.html" ] && continue
  code=000
  for try in 1 2 3; do
    code=$(curl -s -L -m 40 -o "$s.html" -w "%{http_code}" "https://web.archive.org/web/2024/https://viva.pressbooks.pub/openmusictheory/chapter/$s/")
    [ "$code" = 200 ] && break; sleep 4
  done
  [ "$code" = 200 ] || { echo "FAIL $s $code" >> fail.log; rm -f "$s.html"; }
  sleep 1
done < slugs.list
echo "fetched $(ls *.html | wc -l)"; cat fail.log 2>/dev/null
