# Vercel deployment

Develop locally, push to `sujal_dev`, and open a GitHub pull request into `main`. Vercel for GitHub can build the development branch as a preview. An approved merge into `main` creates the production deployment. Use the existing `interiorcalculator` project for both environments. [Vercel Git deployments](https://vercel.com/docs/git)

The [repository-root configuration](../vercel.json) builds Next.js from `frontend` and Express from `backend` in one project. Public `/api/…` requests go to Express, and the remaining routes go to Next.js. The frontend uses `/api/v1` by default in the browser and the injected `BACKEND_URL` binding on the server. Both services use Node.js 24 and separate lockfiles. [Vercel Services routing and bindings](https://vercel.com/kb/guide/vercel-services)

## One-time owner setup

1. In the existing Vercel project, open **Settings → Git → Connected Git Repository**. Confirm `badboybackagain/interiorcalc` is connected. If it is disconnected, the GitHub repository owner must grant the **Vercel** GitHub App access to that repository in **GitHub Settings → Applications → Installed GitHub Apps → Vercel → Configure**, then connect it from this Vercel project. [Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github#personal-account-repositories)
2. In **Settings → Environments → Production → Branch Tracking**, set `main` and save. The GitHub default branch is currently `sujal_dev`, so verify the explicit production setting. Leave `sujal_dev` eligible for preview builds. Confirm the existing production domain is assigned to Production and automatic domain assignment is enabled. [Production branch settings](https://vercel.com/docs/git#customizing-the-production-branch) · [Vercel environments](https://vercel.com/docs/deployments/environments)
3. In **Settings → Build and Deployment**, verify that the Root Directory is the repository root and keep the existing multi-service build settings. If an **Ignored Build Step** is configured, use **Automatic** for branch previews and production builds. Keep the existing domains, variables and environment scopes in the project. In **Settings → Git → Git Commits**, check whether **Require Verified Commits** is enabled and make sure the merge method meets that rule. [Build settings](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step) · [Verified commits](https://vercel.com/docs/project-configuration/git-settings#verified-commits)
4. In GitHub, add an active ruleset for `main` under **Settings → Rules → Rulesets** or use **Settings → Branches** with equivalent branch protection. Where the repository plan supports enforcement, require a pull request and at least one approval before merging. GitHub enforces approvals, and Vercel builds any eligible new commit on the production branch. [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)

## Collaborator eligibility

GitHub reports this repository as private and owned by the personal account `badboybackagain`. Vercel’s Git documentation describes a personal-account collaborator exception to its organization-repository access rule. Connecting a personal repository still requires the GitHub repository owner. Vercel’s separate troubleshooting guide documents Hobby commit-author restrictions for private repositories, so use the project’s deployment record to verify actual eligibility. If the record identifies a Hobby author restriction, have the Vercel project owner review and squash-merge using their linked GitHub account and verify the resulting commit’s author. Contributors keep their normal Git identities. [Personal-account exception](https://vercel.com/docs/git#deploying-private-git-repositories) · [Vercel collaboration troubleshooting](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)

## Verify the first Git deployment

1. Check the Vercel status on the next authorized `sujal_dev` push or pull request. In the existing project’s **Deployments** view, match the source branch and SHA and confirm the **Preview** environment.
2. After review, an authorized maintainer merges into `main`. Match the new `main` SHA in **Deployments** and confirm **Production** and **Ready**. Check the existing production domain with `GET /calculator`, `GET /api/v1/health`, and `GET /api/v1/estimates/options` to verify both services.
3. If GitHub reports **Deployment was blocked**, open the Vercel status details from that commit and inspect the project’s deployment record. Compare the displayed reason with Git connection, commit eligibility, verified commits, and build settings before retrying via the next approved Git change.

Configure Vercel Firewall rate limits on the protected revised and legacy estimator previews, single-offer calculations, quotation previews and quotation creation before setting `PREVIEW_FIREWALL_CONFIGURED=true`. The hosted API disables these routes until the switch is set. Public `GET /api/v1/estimates/options` contains selection metadata and no prices. Verify the platform rule and actual Vercel build in the authorized deployment project. Use a production domain and matching CORS origin once the client supplies them.

See the [Express entry point documentation](https://vercel.com/docs/frameworks/backend/express) and [the PostgreSQL access guide](postgresql-access.md).

For the live estimator, set the backend's Production `FRONTEND_URL` to `https://quote.3delevateinterior.com`. Use a comma-separated list if additional public origins are approved. The backend also accepts the Vercel-provided production hostname and the current deployment hostname when system variables are exposed. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)

Before enabling hosted enquiries, apply the reviewed schema with operator approval. In the project's **Firewall → Configure**, verify or configure rate limits covering `POST /api/v1/otp/*` and `POST /api/v1/enquiries`. Set the backend Production variable `ENQUIRY_FIREWALL_CONFIGURED=true` after the rules are active, then redeploy. Leave actual webhook delivery disabled until the n8n contract, worker credential and scheduler are configured and verified. [Vercel Firewall rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules) · [Enquiry deployment contract](enquiry-api.md)

After every production deploy, smoke-test the OTP session route with the deployed origin. It issues only a session cookie and sends no WhatsApp message. The expected status is `204`. A `403` with `Origin is not allowed` means the origin is missing. A `503` with `Enquiry submission is unavailable` means the hosted enquiry gate is off.

```powershell
curl.exe -s -o NUL -w '%{http_code}' -X POST 'https://quote.3delevateinterior.com/api/v1/otp/session' -H 'Origin: https://quote.3delevateinterior.com' -H 'Content-Type: application/json' -d '{}'
```



