# Privacy

**SignInLens collects nothing.** It has no backend, no accounts, no analytics, no telemetry, no
error reporting and no cookies.

## Your sign-in exports

- Files you load are read by your browser, inside the tab, by a Web Worker started from the page
  itself. They are never uploaded: the page's Content-Security-Policy (`connect-src 'none'`) makes
  the browser refuse every network request, and the automated tests check this on every build.
- Nothing is written to storage. Close or reload the tab and the data is gone.
- The optional lists (your known networks, a range pack) are handled the same way.
- Reports and CSV files you export are created in the tab and saved by your browser's normal
  download. Switch on **Redact names and IPs** to replace users, IPs, devices, tenants and
  session IDs with stable pseudonyms (`user-01`, `ip-07`) in the view, the exports and the KQL.

## Hosting

The hosted copies are served by GitHub Pages:

- https://salman12c.github.io/signinlens/ (full edition)
- https://salman12c.github.io/signinlens-lite/ (lite edition)

Fetching the page is an ordinary web request, so GitHub receives your IP address and browser
details the way any website host does, under the
[GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
That request happens before you load any file and contains none of your data.

To avoid it entirely, download the HTML file from a
[release](https://github.com/salman12c/signinlens/releases) and open it from disk. It is the same
file the site serves, and it works offline.

## Links

Reference links (Microsoft Learn and similar) open in a new tab, without a referrer. Following
one is a normal visit to that site.

## Questions

Open an issue in [salman12c/signinlens](https://github.com/salman12c/signinlens/issues). Please
don't paste real sign-in data into issues.
