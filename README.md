# GTP server

This is the source of the GTP API server, the code that runs at `api.askgtp.com`. It is published so anyone can check
how GTP handles their data. It is updated automatically every time a new version is deployed to production, and each
commit names the production commit it was copied from.

`shared/` holds the types, constants and small helpers the server shares with the web app. The web app itself is not
published. Imports starting with `@/` point to `src/`, and imports from `@gtp/shared` point to `shared/`. All paths
below are relative to the root of this repository.

## What to check

GTP makes three promises about your data. Each section below says how the code keeps it and which files show it.

| Promise                                                                                                                                                                                                                                    | Main files                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The server can't read the access tokens to your Gmail, Slack, GitHub or Granola account.                                                                                                                                                | [`src/services/attestor/traffic.ts`](src/services/attestor/traffic.ts), [`src/services/attestor/http.ts`](src/services/attestor/http.ts)                                                                                                                                                                 |
| 2. Each record is checked against its source and signed, so any change would show.                                                                                                                                                         | [`src/services/attestor/handshake.ts`](src/services/attestor/handshake.ts), [`src/services/attestor/claim.ts`](src/services/attestor/claim.ts)                                                                                                                                                           |
| 3. The emails, messages and files GTP reads from your accounts are only held in memory while AI analyzes them, never saved to the database, file storage or logs, and the answer, findings and notes GTP keeps from a check are encrypted. | [`src/controllers/checks.ts`](src/controllers/checks.ts), [`src/services/verification/analysis/run-check.ts`](src/services/verification/analysis/run-check.ts), [`src/functions/crypto/encryption.ts`](src/functions/crypto/encryption.ts), [`src/models/request.model.ts`](src/models/request.model.ts) |

### 1. The server can't read the access tokens to your accounts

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

### 3. What GTP reads from your accounts is never saved, and the answer, findings and notes it keeps are encrypted

This is about what GTP reads from your connected Gmail, Slack, GitHub and Granola accounts during a check. "Saved"
means written to a database, a file or a log. During a check the server does read your emails, messages and files,
because that is how GTP analyzes them with AI. It holds them in memory only, for the length of one request, and never
writes them anywhere.

Files that someone uploads to GTP themselves, such as a document attached to a question in the chat, are a different
thing: they are kept so the question can be checked against them, and they are encrypted (see below).

**The evidence lives in memory.**
[`src/services/verification/evidence/proven-evidence.ts`](src/services/verification/evidence/proven-evidence.ts) reads
each verified record into an `EvidenceStore` ([`src/types/evidence.types.ts`](src/types/evidence.types.ts)). Despite
its name, this is not storage: it is a plain in-memory object, made new for each request by `newEvidenceStore` or
rebuilt from what the browser sends back, and it is never passed to a database model or written to disk.

**It goes back to your browser, not into the database.** The browser sends the signed records to the server in chunks
(`sealProofs` in [`src/controllers/checks.ts`](src/controllers/checks.ts)). The server verifies each chunk and returns
the evidence so far to your browser. It is signed so the server can tell if it was changed
([`src/services/verification/evidence/sealed-evidence.ts`](src/services/verification/evidence/sealed-evidence.ts)).
When the check starts, the browser sends it back once more. `runAnalysis` in
[`src/services/verification/analysis/run-check.ts`](src/services/verification/analysis/run-check.ts) opens it in
memory and has Gemini on Google Cloud Vertex AI analyze it ([`src/API/gemini.ts`](src/API/gemini.ts)). The request
goes to Vertex AI under GTP's own Google Cloud project (`GEMINI_ENDPOINT` in
[`src/constants/gemini.constants.ts`](src/constants/gemini.constants.ts)), not to a consumer AI app. That project is set
up for zero data retention: caching is turned off and it is exempt from prompt logging for abuse monitoring, so Google
does not keep the prompts or the answers. The code uses no Gemini feature that would keep data anyway, such as
grounding with Google Search or cached context. These are project settings rather than code, so this repository can't
show them; Google describes them in
[Gemini platform and zero data retention](https://docs.cloud.google.com/gemini/platform/resources/zero-data-retention).

**Only what GTP wrote is saved.** After the analysis, `runAnalysis` saves the answer with its findings (`artifact`)
and the names of the sources used (`connected`). `saveMemo` in
[`src/services/verification/memory/memo.ts`](src/services/verification/memory/memo.ts) saves short notes for later
questions on the same request (`memo`). The AI writing them is told to describe what was found and never copy quotes
(`MEMO_PROMPT` in [`src/constants/prompts.constants.ts`](src/constants/prompts.constants.ts)).

**There is nowhere else for it to go.** The server keeps data in only two places: the MongoDB models in
[`src/models/`](src/models/) and Google Cloud Storage through [`src/API/storage.ts`](src/API/storage.ts). No model has
a field for message text, attachments, transcripts or evidence items. Cloud Storage holds only profile pictures, blog
images, share images and files someone uploads to GTP themselves (`saveRequestFileBytes`), never files read from your
accounts. The logs get only GTP's own error messages and counts (`describeAnalysisError` in
[`src/services/verification/analysis/run-check.ts`](src/services/verification/analysis/run-check.ts)).

**What GTP keeps is encrypted.** Every stored field that holds text you wrote or that GTP wrote from your accounts is
declared with `encryptedString` or `encryptedJson` in [`src/models/`](src/models/). For a check, that is the answer
(`disclosure.summary`), each finding (`reasons[].finding`) and the `memo` in
[`src/models/request.model.ts`](src/models/request.model.ts). These fields are encrypted with AES-256-GCM before they
reach the database ([`src/functions/crypto/encryption.ts`](src/functions/crypto/encryption.ts)). Files someone uploads
to GTP themselves are encrypted the same way before they are stored ([`src/API/storage.ts`](src/API/storage.ts)). When
a lookup has to find an encrypted field, the field also gets a keyed hash (`hmacText`) and the query matches that
hash, never the plain text. Fields that hold no text, such as IDs, statuses, timestamps, counts and source names
(`gmail`, `slack`), are stored as they are.

## License

All rights reserved. See [LICENSE](LICENSE).
