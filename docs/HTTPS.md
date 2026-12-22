# HTTPS on the home server

An interim measure until the app is hosted. It lets the browser allow things it refuses over plain `http://` on a network address, such as a MIDI keyboard.

## Set it up (once)

1. On the server, or anywhere with the repo folder and `openssl`, run the script with the address you type to reach the app:
   `sh tools/make-cert.sh 192.168.1.50`
2. Restart the app.
3. Open `https://<that address>:4173/`.

It is the **same port** as before: the server answers both `http://` and `https://` on it, so no port or container setting has to change. The app's log says whether https is on.

## Move your work first

A browser keeps the autosaved score and your settings separately for `http` and `https`, so the https address starts empty. Before switching, on the old address use **File > Save the project**, then **File > Open** that file on the new one.

## Stop the warning (Linux)

The desktop's certificate viewer may offer only a greyed-out Import. Import it where the browser looks instead:

- **Firefox and Firefox-based browsers:** Settings > search "certificates" > **View Certificates** > **Authorities** > **Import** > choose `ca.crt` > tick "Trust this CA to identify websites".
- **Chrome, Chromium, Brave and others built on it:** open `chrome://certificate-manager` (or Settings > Privacy and security > Security > Manage certificates), find the list of certificates you have added or "Authorities", **Import** `ca.crt` and trust it for websites. The wording differs between versions.
- **System-wide on Arch-based systems** (CachyOS included): `sudo trust anchor --store ca.crt`. Undo with `sudo trust anchor --remove ca.crt`. Not every browser reads this list.

Restart the browser afterwards.

## Stop the warning (Windows)

The browser will warn about the certificate until you import it:

1. Copy `certs/ca.crt` to your PC.
2. Double-click it > **Install Certificate** > **Current User** > **Place all certificates in the following store** > **Browse** > **Trusted Root Certification Authorities** > Finish, and accept the question that follows.
3. Close all browser windows and open the address again. (Firefox keeps its own list: Settings > Certificates > View Certificates > Authorities > Import.)

What you are trusting: a certificate authority made only for this, limited to the addresses you gave, whose signing key was destroyed as soon as the server certificate was signed. To undo it, run `certmgr.msc` and delete "AllegroScore home certificate".

The certificate lasts 825 days. The files in `certs/` are not committed to git.
