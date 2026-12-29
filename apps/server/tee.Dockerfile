# syntax=docker/dockerfile:1.6@sha256:ac85f380a63b13dfcefa89046420e1781752bab202122f8f50032edf31be0021
# The API as a Confidential Space workload (see terraform/gcp-tee). The runtime stage starts scripts/load-secrets.js,
# which reads the secrets with the attested identity and then starts the server.
# Build context is the public tree from `apps/server/verify.sh assemble`.
FROM node:22-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS base

# Node's compile cache (on for corepack's yarn) writes V8 code that differs between runs; off keeps rebuilds identical.
ENV NODE_DISABLE_COMPILE_CACHE=1 \
    YARN_ENABLE_IMMUTABLE_INSTALLS=true \
    YARN_ENABLE_TELEMETRY=0
RUN corepack enable
WORKDIR /app

COPY package.json yarn.lock .yarnrc.yml tsconfig.base.json ./
COPY apps/server/package.json apps/server/package.json
COPY shared/package.json shared/package.json

FROM base AS build
RUN yarn workspaces focus @gtp/server

COPY shared/src shared/src
COPY apps/server/tsconfig.json apps/server/tsconfig.json
COPY apps/server/src apps/server/src
COPY apps/server/scripts apps/server/scripts
RUN yarn build:server
RUN npx tsc apps/server/scripts/load-secrets.ts \
    --target es2022 --module commonjs --esModuleInterop --resolveJsonModule --skipLibCheck \
    --rootDir apps/server --outDir apps/server/dist

FROM base AS runtime
# One image per environment: the deployment mode decides the pool, secrets and hostname the TEE uses.
ARG DEPLOYMENT_MODE
RUN test "$DEPLOYMENT_MODE" = staging || test "$DEPLOYMENT_MODE" = production

ENV NODE_ENV=production
RUN yarn workspaces focus --production @gtp/server && yarn cache clean

COPY --from=build /app/apps/server/dist apps/server/dist
COPY apps/server/assets apps/server/assets

# Node's default heap limit is far below the VM's memory; 6 GiB is double Cloud Run production's heap.
ENV DEPLOYMENT_MODE=$DEPLOYMENT_MODE \
    PORT=8080 \
    NODE_OPTIONS=--max-old-space-size=6144 \
    TEE=true \
    GCP_PROJECT_ID=global-trust-protocol \
    WIF_AUDIENCE=//iam.googleapis.com/projects/261419509490/locations/global/workloadIdentityPools/gtp-api-${DEPLOYMENT_MODE}-pool/providers/gtp-api-${DEPLOYMENT_MODE}-cs \
    GOOGLE_APPLICATION_CREDENTIALS=/app/google-credentials.json

# Cloud Storage and Vertex AI run as the runtime account, which only the attested image can impersonate.
COPY <<EOF /app/google-credentials.json
{
  "type": "external_account",
  "audience": "${WIF_AUDIENCE}",
  "subject_token_type": "urn:ietf:params:oauth:token-type:jwt",
  "token_url": "https://sts.googleapis.com/v1/token",
  "credential_source": { "file": "/run/container_launcher/attestation_verifier_claims_token" },
  "service_account_impersonation_url": "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/gtp-api-${DEPLOYMENT_MODE}-runtime@global-trust-protocol.iam.gserviceaccount.com:generateAccessToken"
}
EOF

# Container output can carry user content, so it never leaves the VM, whatever the VM metadata says.
LABEL "tee.launch_policy.log_redirect"="never"
# Confidential Space runs the container as a non-root user when the VM sets tee-nonroot-container=true; this label
# makes that mandatory, so no USER instruction is needed.
LABEL "tee.launch_policy.nonroot_container"="nonrootonly"

EXPOSE 8080
CMD ["node", "apps/server/dist/scripts/load-secrets.js", "node", "apps/server/dist/index.js"]
