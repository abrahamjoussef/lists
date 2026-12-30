# Friendly page when Tickwise can't be reached

`unavailable-page.js` is a Cloudflare Worker for `tickwise.incodiya.com`. Without it, people see Cloudflare's own
"Error 1033" page while the server is off or offline. Cloudflare's built-in custom error pages need a paid plan;
Workers are included in the free plan (100,000 requests a day, for all Workers in the account together).

`sw.js` holds the same page for people who have opened Tickwise on that device before. The two copies must match
(`tests/unavailable-page.test.js`). After changing the page, paste the Worker into Cloudflare again: a normal deploy
to the server doesn't update it.

## Set it up (once)

1. Cloudflare dashboard > **Workers & Pages** > create a Worker named `tickwise-unavailable-page`, and deploy the example.
2. **Edit code**, replace everything with the contents of `unavailable-page.js`, and deploy.
3. In the Worker's domains and routes settings, add a **route** (not a custom domain, which would replace the tunnel):
   zone `incodiya.com`, route `tickwise.incodiya.com/*`, failure mode **Fail open**. With fail open, going over the
   daily limit only switches the friendly page off; Tickwise itself keeps working.

To undo it, delete the route.
