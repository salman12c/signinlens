# Running SignInLens yourself

SignInLens is a single HTML file with no server side. You can run it three ways.

## 1. Open the release file from disk (simplest)

1. Download `signinlens-full.html` or `signinlens-lite.html` from the
   [latest release](https://github.com/salman12c/signinlens/releases/latest).
2. Check it (optional but recommended):

   ```sh
   gh attestation verify signinlens-full.html --repo salman12c/signinlens
   sha256sum -c SHA256SUMS --ignore-missing
   ```

3. Double-click it. It runs from `file://` with no network at all, so you can use it on an
   air-gapped analysis machine.

## 2. Host it on your own web server

Copy the release file to any static host as `index.html`. Because you control the headers,
send the policy as a real header and add the parts a meta tag can't carry:

```
Content-Security-Policy: <copy the content of the page's CSP meta tag>; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

The meta tag's script and style hashes are specific to each build, so copy the policy from the
file you deploy (search it for `Content-Security-Policy`) each time you upgrade.

Example for nginx:

```nginx
location / {
    add_header Content-Security-Policy "default-src 'none'; script-src 'sha256-…'; style-src 'sha256-…'; img-src data:; font-src data:; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    try_files /index.html =404;
}
```

## 3. Build from source

You need Node 24, pnpm 10 and git.

```sh
git clone https://github.com/salman12c/signinlens.git
cd signinlens
git checkout v0.1.2            # or any release tag
pnpm install --frozen-lockfile
pnpm data:pull                 # downloads the pinned datasets and checks their SHA-256
pnpm build                     # dist/full/index.html and dist/lite/index.html
```

Builds are reproducible: the same tag gives the same bytes as the release asset, so you can
compare your `sha256sum dist/full/index.html` with the release's `SHA256SUMS`.

To use newer network data than the release, run `pnpm data:build` instead of `pnpm data:pull`.
That downloads every dataset from upstream; the build then differs from the release.

## Range pack (full edition)

Cloud provider, Apple iCloud Private Relay and some VPN ranges are published without a licence
that allows SignInLens to bundle them. Build the pack on your own machine:

```sh
pnpm range-pack signinlens-range-pack.txt
```

Then load it under **Optional lists → Range pack** each time you analyse. It stays in the tab's
memory only. The script fetches the providers' public lists directly; no sign-in data is involved.

## Your known networks

List your organisation's egress (corporate VPN, secure web gateway tenant IPs) in a text file, one
ASN, CIDR or IP per line, and load it under **Optional lists → Your known networks**. Sign-ins
from those networks still appear, with a lower score.
