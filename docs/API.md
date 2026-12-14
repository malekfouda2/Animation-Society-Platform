# API reference (`/api/v1`)

The Express API owns every business rule; the Next.js site only renders. Web and API share one origin, so browsers call `/api/v1/...` on the site's own address. Request and response shapes are defined with zod in `packages/contracts/src/` (named below), which is the source of truth; this page is the map.

## Conventions

- **Format:** JSON in and out, except uploads (raw image bytes with the image's `Content-Type`), the PDF card and the CSV export. JSON bodies are limited to 100 kB; images to 8 MB (PNG, JPEG or WebP, re-encoded to WebP with metadata removed).
- **Validation:** every body and query is parsed strictly. Unknown fields are refused, so server-owned values (price, status, dates, role) can never be set by a client.
- **Errors:** always `{ "error": { "code", "message", "requestId", "fields"? } }`. `fields` maps a field path (`answers.fullName`, `planId`) to message keys the web app translates. Codes and statuses:

  | Code | Status | Meaning |
  | --- | --- | --- |
  | `validation_failed` | 400 | Input refused; see `fields` |
  | `token_invalid` | 400 | Email link expired or already used |
  | `unauthenticated` | 401 | Not signed in, or the session ended |
  | `invalid_credentials` | 401 | Wrong email or password (the same answer for unknown emails) |
  | `email_unverified` | 403 | The email address isn't confirmed yet |
  | `mfa_required` | 403 | Staff must complete two-step sign-in first |
  | `forbidden` | 403 | Signed in but not allowed. With `fields.reauth = ["reauth_required"]`: confirm with `POST /auth/reauth`, then retry |
  | `not_found` | 404 | Doesn't exist, or isn't visible to you (the two are deliberately indistinguishable) |
  | `conflict` | 409 | Stale `version`, or the record's state doesn't allow this change |
  | `rate_limited` | 429 | Too many attempts; wait and retry |
  | `internal_error` | 500 | Logged with the `requestId` |

- **Request IDs:** every response carries `X-Request-Id` (accepted from the reverse proxy when well-formed).
- **Sessions:** an opaque, HttpOnly cookie (`__Host-as_session` in production, `as_session` in development). Never a bearer token.
- **Cross-site protection:** every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) to account, member and staff routes must carry the site's own `Origin`, or it gets `403`.
- **Concurrency:** editable records carry a `version`. Changes send the version they started from; a stale one gets `409` and nothing is overwritten.
- **Caching:** member, staff and verification responses are `Cache-Control: no-store`.
- **Pagination:** lists take `page` (from 1) and return `{ items, page, pages, total }`, 25 per page unless noted.
- **Roles:** `member`, `editor` (public content only), `admin`. Staff must pass two-step sign-in before any staff route. **Re-confirm** below means an authenticator code from the last 10 minutes (`POST /auth/reauth`).

## Health

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /health` | Public | Process is up. No database check |
| `GET /ready` | Public | `503` unless MongoDB is connected as a replica set |

## Accounts and sessions (`auth.ts`)

| Method and path | Access | Notes |
| --- | --- | --- |
| `POST /auth/register` | Public | Name, email, password (12+ characters), locale. Same answer whether or not the email exists. Rate-limited |
| `POST /auth/verify-email` | Public | `{ token }` from the emailed link; single use, 24 hours |
| `POST /auth/verify-email/resend` | Public | Rate-limited per address and per IP |
| `POST /auth/sign-in` | Public | Rate-limited per IP and per email. Staff then need `/auth/mfa/...` |
| `POST /auth/sign-out` | Signed in | Revokes the session on the server |
| `GET /auth/session` | Signed in | The current account, role and two-step state |
| `POST /auth/password/forgot` | Public | Same answer for unknown emails |
| `POST /auth/password/reset` | Public | `{ token, password }`; single use, 1 hour; ends every session. Also how invited staff set a first password |
| `POST /auth/mfa/enroll` | Staff, first sign-in | Returns the authenticator secret and QR data |
| `POST /auth/mfa/enroll/confirm` | Staff | `{ code }`; returns ten single-use recovery codes |
| `POST /auth/mfa/verify` | Staff | `{ code }` or a recovery code. Five wrong codes end the session |
| `GET /auth/mfa/recovery-codes` | Staff | How many recovery codes are left |
| `POST /auth/mfa/recovery-codes` | Staff | `{ code }`; replaces all recovery codes |
| `POST /auth/reauth` | Signed in | Staff: `{ code }`. Members: `{ password }`. Opens a 10-minute window for re-confirmed actions |
| `PATCH /account/profile` | Signed in | Name and email language |
| `POST /account/password` | Signed in | Current and new password; ends the other sessions |

Staff accounts are created only with the server command `npm run staff -w @as/api -- invite` (also `reset-mfa` and `disable`). There is no public route that creates staff.

## Public content (`content.ts`)

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /content/:kinds` | Public | `kinds`: `posts`, `projects`, `partners`, `sections`. Published copies only |
| `GET /content/:kinds/:slug` | Public | One published entry; drafts are `404` |
| `GET /media/:id` | Depends | Public once a published entry uses the image (5-minute cache). Member photos: the owner and administrators only. Otherwise staff only |
| `POST /contact` | Public | Name, email, subject, message. Line breaks are refused in header fields; honeypot field; rate-limited. Delivered through the email outbox |

## Membership (`membership.ts`, `members.ts`)

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /membership/plans` | Public | Offered plans with price in halalas, duration and rules |
| `GET /account/application` | Member | The member's own application, the offered plans, and whether simulated payment is on |
| `PUT /account/application` | Member | Save a draft (`version: -1` creates it). Only while in `draft` or `needs_changes`. A paid application keeps its plan |
| `POST /account/application/simulate-payment` | Member, development only | `{ version, acceptNoRefund: true }`. Stands in for a Tap payment: records a simulated order and submits the application. `404` unless `PAYMENT_MODE=mock` outside production |
| `POST /account/application/submit` | Member | Resubmits corrections to an already-paid application. A first submission must go through payment (`409 payment_required`) |
| `POST /account/application/reapply` | Member | Rejected applications only, six calendar months after the decision; the new attempt pays a new fee |
| `POST /account/photo` | Member | Private card photo or proof-of-study image. Rate-limited |
| `GET /account/membership` | Member | The member's membership (or `null`) and their payment history |
| `GET /account/membership/card.pdf` | Member | Their own PDF card, active memberships only. Rate-limited |
| `GET /verify/:token` | Public | QR verification: name, member number, membership type, status, end date and a test flag. Unknown and replaced tokens are `404`. Rate-limited per IP, `no-store`, `noindex` |

## Staff: content and media (editors and administrators)

| Method and path | Notes |
| --- | --- |
| `GET /admin/overview` | The signed-in staff role |
| `GET /admin/content/:kinds` | Drafts and published state, newest 200 |
| `POST /admin/content/:kinds` | Create a draft |
| `GET /admin/content/:kinds/:id` | One entry with its draft |
| `PATCH /admin/content/:kinds/:id` | Save the draft (`version`). Addresses lock after the first publish |
| `POST /admin/content/:kinds/:id/publish` | Copies the draft to the public copy; both languages required |
| `POST /admin/content/:kinds/:id/unpublish` | Removes the public copy |
| `DELETE /admin/content/:kinds/:id` | Only entries that aren't published. Page sections can't be deleted |
| `POST /admin/media` | Upload an image (raw body). 60 per 10 minutes per account |
| `GET /admin/media` | Library with usage counts, 60 per page, `filter=unused` |
| `DELETE /admin/media/:id` | Unused images only (`409` if in use) |

## Staff: administrators only

| Method and path | Re-confirm | Notes |
| --- | --- | --- |
| `GET /admin/audit` | | Activity log, newest first |
| `GET /admin/applications` | | `status`, `q` (name, email or city), `plan`, `page`; returns counts per state |
| `GET /admin/applications/:id` | | Answers, photo, proof, payment, plan snapshot and history |
| `POST /admin/applications/:id/request-changes` | | `{ version, message }`; the applicant sees the message |
| `POST /admin/applications/:id/approve` | | `{ version, meetingConfirmed }`. Must be paid; by-request plans need `meetingConfirmed: true`. Creates the membership in the same transaction |
| `POST /admin/applications/:id/reject` | | `{ version, reason }`. The fee isn't refunded |
| `GET /admin/plans`, `GET /admin/plans/:id` | | All plans, including switched-off ones |
| `POST /admin/plans`, `PATCH /admin/plans/:id` | Yes | Prices in halalas, durations and rules. Submitted applications keep their snapshot |
| `GET /admin/members` | | `status` (`all`, `active`, `expired`, `suspended`), `q` (number, name or email), `page`; counts per status |
| `GET /admin/members/export.csv` | Yes | Same filters. UTF-8 with BOM; formula-safe cells; no phone, photo or payment data. Logged |
| `GET /admin/members/:id` | | Details, periods and history |
| `POST /admin/members/:id/suspend` | Yes | `{ version, reason }` |
| `POST /admin/members/:id/reinstate` | Yes | `{ version, reason }` |
| `POST /admin/members/:id/extend` | Yes | `{ version, until, reason }`; `until` after the current end. Recorded as a period with no payment |
| `POST /admin/members/:id/reissue` | Yes | `{ version, reason }`; earlier card copies stop verifying |
| `POST /admin/members/:id/photo` | Yes | Raw image; returns an id for `/details` |
| `POST /admin/members/:id/details` | Yes | `{ version, name: { ar, en }, photoId, reason }`; reissues the card |
| `GET /admin/emails` | | `status` (`failed`, `pending`), `page`. Recipient, subject, attempts and last error; never the message text |
| `POST /admin/emails/:id/retry` | | Failed emails only; queued for the worker's next pass. Logged |

## Development only

| Method and path | Notes |
| --- | --- |
| `GET /dev/inbox` | The last 30 emails, for following links without an email provider. Not mounted in production |

## Background worker

`npm run worker -w @as/api` (or `worker:prod`) runs every 15 minutes under a database lease, so only one worker acts at a time: expiry reminders at 30, 14 and 3 days (each sent once per membership end date) and retries of stuck emails (up to 5 attempts, then `failed` and visible in `GET /admin/emails`). A crashed worker's lease expires after 10 minutes.
