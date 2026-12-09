# Deployment

The Geekway to the West Rules Lawyer backend and Next.js frontend run on **AWS
ECS** and are released via **GitHub Actions**. This is the canonical release guide
for those two; each repo's README links here and lists only its own service names.
The three legacy SPAs in `frontends` are static bundles on S3 + CloudFront; see
that repo's README.

> **Infrastructure is defined and provisioned by the `ruleslawyer-infra` CDK
> project** — the ECS clusters and services, ECR repos, ALB/routing, RDS, IAM, and
> every **task definition** (container env vars, secrets, CPU/memory) live there
> and are its single source of truth. This repo's pipeline only ships a new image;
> it does not define or provision any of that. To stand up an environment, change
> runtime env/secrets/sizing, see `ruleslawyer-infra`: `README.md` (deployment
> model) and `DEPLOYMENT.md` (from-scratch bring-up).

## How it works

Every service follows the same pipeline, triggered manually:

1. **Trigger** — run the repo's deploy workflow from the GitHub **Actions** tab
   (`workflow_dispatch`), choosing `nonprod` or `prod`.
2. **Build** — the workflow builds the Docker image.
3. **Push** — it's pushed to the service's **ECR** repo under two tags: the commit
   SHA (immutable record) and `latest` (what the CDK-owned task definition
   references).
4. **Deploy** — `aws ecs update-service --force-new-deployment` restarts the
   service on the `geekway-{env}` cluster so its tasks re-pull `latest`, then waits
   for the service to stabilize.

The workflow no longer renders or registers a task definition — CDK owns it.
Changing container env vars or secrets is an **infra change in `ruleslawyer-infra`**
(edit `config.ts`, `cdk deploy`), not a change in this repo.

## Services

| Repo                   | Workflow         | ECR repo / ECS service |
| ---------------------- | ---------------- | ---------------------- |
| `ruleslawyer-backend`  | Build and Deploy | `ruleslawyer-backend`  |
| `ruleslawyer-frontend` | Build and Deploy | `ruleslawyer-frontend` |

## Environments

| Environment | ECS cluster       | Public host                  |
| ----------- | ----------------- | ---------------------------- |
| `nonprod`   | `geekway-nonprod` | `nonprod.library.geekway.com` |
| `prod`      | `geekway-prod`    | `library.geekway.com`        |

## Prerequisites

The workflows **deploy** to infrastructure that `ruleslawyer-infra` provisions — they
do **not** create it. Before a deploy can succeed:

- The environment must be stood up via `ruleslawyer-infra` (cluster, services, ECR
  repos, task definitions). See its `DEPLOYMENT.md`.
- The deploy credentials must target that environment's account. Auth is GitHub
  OIDC only — no static keys. The workflow assumes the per-app deploy role
  `geekway-{env}-github-deploy-backend` that the CDK creates; the job already
  declares `permissions: id-token: write` and selects the role ARN per
  environment (`PROD_ROLE_ARN` / `NONPROD_ROLE_ARN`).

  | Secret                                   | Purpose                                              |
  | ---------------------------------------- | ---------------------------------------------------- |
  | `AWS_REGION`                             | Target AWS region                                    |
  | `NONPROD_ROLE_ARN`, `PROD_ROLE_ARN`      | IAM role assumed per environment (this repo's own)   |
  | `API_URL`, `API_URL_NONPROD` (frontends) | Backend API base URL baked into the frontend bundles |

## Running a deploy

1. Open the repo on GitHub → **Actions** tab.
2. Select the **Build and Deploy** workflow.
3. Click **Run workflow**, choose `nonprod` or `prod`, and run it.
4. The job pushes the image and waits for the ECS service to reach a stable state.

## Notes

- **Runtime config lives in CDK, not here.** Container env vars, secrets, and
  CPU/memory are defined in `ruleslawyer-infra` and are the source of truth. The
  workflow only ships a new image.
- **Some frontend config is baked at build time.** The Next.js dashboard inlines
  its `NEXT_PUBLIC_*` values (such as `NEXT_PUBLIC_API_URL`) as Docker build args,
  so changing them requires a rebuild, not just an infra change.
- **The backend runs migrations on startup** (`prisma migrate deploy` via its
  start command), so no separate migration step is part of the deploy.
- **Rollback** by re-tagging an earlier image as `latest` in ECR and forcing a new
  deployment, or by re-running the workflow against an earlier commit.
