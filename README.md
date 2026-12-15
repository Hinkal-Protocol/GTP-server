# GTP server

This is the source of the GTP API server, the code that runs at `api.askgtp.com`. It is published so anyone can check
how GTP handles their data. It is updated automatically every time a new version is deployed to production, and each
commit names the production commit it was copied from.

`shared/` holds the types, constants and small helpers the server shares with the web app. The web app itself is not
published. Imports starting with `@/` point to `src/`, and imports from `@gtp/shared` point to `shared/`. All paths
below are relative to the root of this repository.

## What to check

GTP makes three promises about your data. Each section below says how the code keeps it and which files show it.

| Promise                                                                                        | Main files                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. The server can't read the keys to your Gmail, Slack, GitHub or Granola account.             | [`src/services/attestor/traffic.ts`](src/services/attestor/traffic.ts), [`src/services/attestor/http.ts`](src/services/attestor/http.ts)                                                                                                   |
| 2. Each record is checked against its source and signed, so any change would show.             | [`src/services/attestor/handshake.ts`](src/services/attestor/handshake.ts), [`src/services/attestor/claim.ts`](src/services/attestor/claim.ts)                                                                                             |
| 3. Your emails, messages and files aren't saved, and what GTP keeps from a check is encrypted. | [`src/controllers/checks.ts`](src/controllers/checks.ts), [`src/services/verification/analysis/run-check.ts`](src/services/verification/analysis/run-check.ts), [`src/functions/crypto/encryption.ts`](src/functions/crypto/encryption.ts) |

### 1. The server can't read the keys to your accounts

Your access tokens for Gmail, Slack, GitHub and Granola stay in your browser. To read a source, your browser opens its
own TLS 1.3 connection to it, and the server only carries the encrypted bytes
([`src/services/attestor/socket.ts`](src/services/attestor/socket.ts),
[`src/services/attestor/tunnel.ts`](src/services/attestor/tunnel.ts)). The server will only connect to
`gmail.googleapis.com`, `api.github.com`, `slack.com` and `mcp.granola.ai`, plus `mcp-auth.granola.ai` for Granola's
sign-in, which it passes along without recording (`ATTEST_HOSTS` and `RELAY_HOSTS` in
[`src/constants/attestor.constants.ts`](src/constants/attestor.constants.ts)).

The browser sends each request in three parts, each encrypted under its own TLS key. Afterwards it gives the server the
keys for the first part, the last part and the response. For the middle part, which holds the
`Authorization: Bearer <token>` header, it sends only the size, never the key (`readClientTraffic` in
[`src/services/attestor/traffic.ts`](src/services/attestor/traffic.ts)). The server checks that the readable text
stops right at `Authorization: Bearer ` and that the hidden part is at most 4096 bytes (`readRequest` in
[`src/services/attestor/http.ts`](src/services/attestor/http.ts)), so the token is what stays hidden. The server
never stores an account token: no model in [`src/models/`](src/models/) has a field for one.

### 2. Each record is checked against its source and signed

[`src/services/attestor/handshake.ts`](src/services/attestor/handshake.ts) checks the recorded TLS 1.3 handshake. The
source's certificate must chain to a trusted root, be current and match the host, and the source must have signed the
handshake with that certificate. [`src/services/attestor/attest.ts`](src/services/attestor/attest.ts) then decrypts
the recorded traffic with the keys the browser revealed, accepts only one complete `200` response, and signs the
request and response with GTP's attestor key ([`src/services/attestor/claim.ts`](src/services/attestor/claim.ts)).

Before a record is used, [`src/services/attestor/verify-proof.ts`](src/services/attestor/verify-proof.ts) checks the
signature over the exact signed text, so a single changed byte is rejected. It also checks that the record was made for
the same signed-in person and is recent.
[`src/services/verification/evidence/proven-evidence.ts`](src/services/verification/evidence/proven-evidence.ts) builds
the evidence only from records that pass.

### 3. Your emails, messages and files aren't saved, and what GTP keeps is encrypted

**Not saved.** The browser sends the signed records to the server in chunks (`sealProofs` in
[`src/controllers/checks.ts`](src/controllers/checks.ts)). The server verifies each chunk and sends the evidence so far
back to your browser instead of writing it to the database. It is signed so the server can tell if it was changed
([`src/services/verification/evidence/sealed-evidence.ts`](src/services/verification/evidence/sealed-evidence.ts)).
When the check starts, the browser sends it back once more. `runAnalysis` in
[`src/services/verification/analysis/run-check.ts`](src/services/verification/analysis/run-check.ts) opens it in
memory, has Gemini on Google Cloud Vertex AI analyze it ([`src/API/gemini.ts`](src/API/gemini.ts)), and saves only
what GTP wrote: the answer with its findings (`artifact`), and a short memo for later questions on the same request
(`memo`, written in [`src/services/verification/memory/memo.ts`](src/services/verification/memory/memo.ts)). The logs
get only GTP's own error messages and counts, never the evidence.

**Encrypted.** Every stored field that holds text you wrote or that GTP wrote from your accounts is declared with
`encryptedString` or `encryptedJson` in [`src/models/`](src/models/). For a check, that is the answer
(`disclosure.summary`), each finding (`reasons[].finding`) and the `memo` in
[`src/models/request.model.ts`](src/models/request.model.ts). These fields are encrypted with AES-256-GCM before they
reach the database ([`src/functions/crypto/encryption.ts`](src/functions/crypto/encryption.ts)). Files attached to a
request are encrypted the same way before they are stored ([`src/API/storage.ts`](src/API/storage.ts)). When a lookup
has to find an encrypted field, the field also gets a keyed hash (`hmacText`) and the query matches that hash, never
the plain text.

## License

All rights reserved. See [LICENSE](LICENSE).
