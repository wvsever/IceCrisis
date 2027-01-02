# The private test site

`main` goes by itself to one address on Cloudflare Workers Static Assets, where only the people on a list can open it. It is DEV: no release, no publication. Plan: [BLR-MOB-04](mobile-development.md#private-cloudflare-deployment).

**State, 2 January 2027.** The workflow and its checks are written and tested against a pretended Cloudflare. Nothing has been deployed yet: the owner's setup below is still to be done.

The repository itself is public. The sign-in keeps people off the running site, not away from the source.

## Setup, once, by the owner

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Zero Trust**, choose a team name and the **Free** plan. Cloudflare asks for payment details there, and [says](https://developers.cloudflare.com/cloudflare-one/setup/) that it does not charge for Free.
2. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) once, accept a `workers.dev` name and copy the account ID.
3. Make a custom [API token](https://dash.cloudflare.com/profile/api-tokens) for this account only, with **Workers Scripts: Edit** and **Access: Apps and Policies: Edit**, and nothing else.
4. In GitHub, make the [environment](https://github.com/wvsever/IceCrisis/settings/environments) `bear-left-rally-dev`, allow only the branch `main`, and add these environment secrets:

| Secret | What |
|---|---|
| `CLOUDFLARE_API_TOKEN` | The token of step 3 |
| `CLOUDFLARE_ACCOUNT_ID` | The account ID of step 2 |
| `BLR_DEV_TESTERS` | Who may sign in: email addresses, with commas between them |

A new Zero Trust team signs people in with their Cloudflare account. For a tester without one, add [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/) as an identity provider in Zero Trust.

Then start [the workflow](https://github.com/wvsever/IceCrisis/actions/workflows/bear-left-rally-deploy.yml) by hand on `main`. The address is in the summary of the run. Open it in Safari, sign in, and bookmark it. The sign-in lasts up to 30 days.

## What a deployment does

[`bear-left-rally-deploy.yml`](../../../.github/workflows/bear-left-rally-deploy.yml) runs when something that the game is built from changes on `main`, or by hand. Without the secrets it deploys nothing and says so in a warning; started by hand, it then fails.

1. It takes the newest `main`, runs the unit tests and builds. Runs go one at a time, so an older commit never replaces a newer one.
2. [`deploy.ts`](../deploy/deploy.ts) finds the Worker `bear-left-rally-dev`. A new one starts without any address.
3. It makes sure that one Access application covers the whole Worker and lets in exactly the people of `BLR_DEV_TESTERS`. A changed one is put back, so change testers in the secret and not in the dashboard.
4. Wrangler uploads `dist/`. Preview addresses stay off.
5. It asks for every file without signing in. If one opens, it switches the address off and the run fails.
6. It checks that the live version is of this commit, and writes the address, commit, version and the SHA-256 of each file in the summary.

It cannot sign in, so it does not show that the game starts on a phone. Only opening it there does.

The menu shows `DEV build`, the commit and the time. Code reads the same from `__BUILD__` (`sha`, `time`), which is `unstamped` in any other build. The page is checked for changes on each visit; files in `assets/` have a hash in their name and are kept.

## Costs

Requests for static files are [free and without limit](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), and there is no Worker script that could be billed. The build is 6 files and about 5 MB; the largest is 3.5 MB.

## Going back, and trouble

- **Go back:** in the dashboard, Workers & Pages, `bear-left-rally-dev`, Deployments, roll back to an earlier version. The next deployment replaces it, so revert the cause on `main` too.
- **Switch it off:** same place, Settings, Domains & Routes, disable `workers.dev`. The next deployment switches it on again, unless the workflow is disabled in GitHub.
- **`10000 Authentication error`, or `9109`:** the token is wrong, has expired or lacks a permission.
- **`Access` refuses with another message:** Zero Trust is probably not set up, step 1.
- **No `workers.dev` address:** step 2.
- **`Open without signing in`:** the address is already off. Look at the Access application in Zero Trust before the next run.
