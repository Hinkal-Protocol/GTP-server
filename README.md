# GTP server

This is the source of the GTP API server, the code that runs at `api.askgtp.com`. It is published so anyone can check
how GTP handles their data. It is updated automatically every time a new version is deployed to production, and each
commit names the production commit it was copied from.

`shared/` holds the types, constants and small helpers the server shares with the web app. The web app itself is not
published. Imports starting with `@/` point to `src/`, and imports from `@gtp/shared` point to `shared/`.

## What to check

**Your account tokens never reach the server.** Your browser opens its own encrypted connection to Gmail, Slack,
GitHub or Granola, and the server only relays and records that encrypted traffic. Afterwards the browser reveals the
keys for the response and for the request, except the part of the request that holds your access token, which stays
encrypted. The server checks what was recorded against the source's certificate and signs it as proof. See
`src/services/attestor/` and `src/services/verification/evidence/proven-evidence.ts`.

**Sensitive data is encrypted at rest.** Text you write or that comes from your accounts is stored encrypted with
AES-256-GCM. See `src/functions/crypto/encryption.ts`, and in `src/models/` every field declared with
`encryptedString`, `encryptedJson` or `encryptedBuffer`. When a lookup has to find an encrypted field, the field also
gets a keyed hash (`hmacText`) and the query matches that hash, never the plain text.

## License

All rights reserved. See [LICENSE](LICENSE).
