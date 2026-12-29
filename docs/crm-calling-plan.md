# CRM calling and communications plan

**Prime America Real Estate · December 27, 2026 · Draft for review**

**Decision requested.** Should the first pilot let one named assistant in Nepal make a single appointment-confirmation call to a U.S. recipient selected by Gobinda, using the office number he approves? The design also supports his Spectrum mobile number independently. Start testing with an internal recipient. Add the mobile line only after verifying how callbacks and caller ID behave and obtaining his approval.

This is a planning document. The earlier assistant-calling implementation was withdrawn. No provider has been chosen. No paid account, number change, live test, code implementation or release is authorized by this plan.

## What Gobinda needs

Gobinda usually saves a name on his iPhone or in email. He seldom enters notes or maintains labels. He works directly with many exclusive sellers, wants personal oversight and sometimes asks the office to prepare disclosures before a first appointment. A useful workflow should take a few taps, preserve the existing contact and leave him with a clear next action.

| Confirmed requirement | Consequence for the design |
| --- | --- |
| Keep his Spectrum Mobile line and support Wi-Fi calls | Let his iPhone choose the network. Do not require a number transfer, SIM sharing or access to his Apple account. |
| Let Gobinda decide which number each assistant can use | Offer the office line and his verified mobile as independent permissions. Both start off. Never substitute another number silently. |
| Support a Nepal-based assistant without a current business calling service | Assess a browser voice service, the actual Nepal network and destination routing before buying anything. |
| Prime America retains brokerage records on departure | Retain assignments, authorization history, outcomes and follow-ups. Stop future access and keep personal records separate. |
| Workspace must operate independently of Google | Store decisions and activities in Workspace. Any Google compatibility remains optional. |

**Still unknown.** Confirm who controls the office line and where it rings, whether the carrier allows the proposed business use, who will answer missed calls, assistant roles and licensing, permitted tasks, expected minutes, simultaneous users, budget, and whether inbound calls or shared messages are essential at launch. Collect no credentials or verification codes in project documents.

## Proposed experience

### 1. Gobinda calls personally

Open the CRM contact from Today or Contacts. Show the selected number and the permitted channels. On iPhone, Call opens the phone app. Gobinda checks the line before placing the call. Spectrum says to enable Wi-Fi Calling while connected to its cellular network. For dual-SIM devices, select the Spectrum line and confirm the Wi-Fi calling indicator before relying on it abroad. Network conditions can cause fallback or a dropped call. See [Spectrum](https://www.spectrum.net/support/mobile/spectrum-mobile-wifi-calling-faqs) and [Apple](https://support.apple.com/en-us/108066).

On return, offer one-tap outcomes such as Spoke, Left voicemail and No answer, plus an optional follow-up date. Cancel leaves the record alone. Opening a device app gives Workspace no reliable evidence that a call occurred or a message was sent. Never import personal call logs or message history automatically.

### 2. Gobinda assigns one call

Use the existing contact profile. A proposed **Assign call** action shows the contact, masked destination, assistant, approved caller ID, callback destination, purpose and time window. Gobinda confirms the details. The initial proposal is one attempt during an explicitly chosen window. Changes to the intended recipient or caller ID require a new approval.

| Per-assistant choice | Available caller ID | Who normally receives a return call with an externally verified line |
| --- | --- | --- |
| Neither | None | No delegated call |
| Office only | Prime America office | Whoever answers the existing office line |
| Mobile only | Gobinda’s Spectrum mobile | Gobinda, subject to his existing routing |
| Both | Gobinda picks one when assigning each call | The selected line |

An assistant should never have to sign in as Gobinda. The broker can withdraw one line, revoke all permission for one assistant, cancel one task, or suspend the entire pilot. Removing a line should leave unrelated authorized work intact. A provider may already have connected a call when revocation occurs. Show that distinction and document how to terminate the active call.

### 3. The assistant works from Nepal

The assistant signs in with an individual Workspace account on an approved computer. A limited queue shows the assigned name, purpose, broker, time window in both locations, approved line label and instructions. The assistant checks headset and microphone, then confirms one call. No free-form dial pad, number editing, personal phone fallback, bulk dialing or access to unrelated contacts.

Example opening for broker review — “Hello, this is [name] from Prime America Real Estate. I’m calling on behalf of Gobinda Lama to confirm your appointment. Is now a good time?”

If the client asks about price, terms, representation or advice, route the question to Gobinda. If the client asks to stop, capture the request immediately and prevent further affected outreach. If the client requests a different time, create a new action for the broker. Do not retry automatically.

### 4. Gobinda reviews results

Show outstanding, due, attempted, awaiting review and resolved work in Today and on the contact timeline. Let the broker filter by assistant, date, contact and line. Keep the technical connection result separate from what the person said. A connection to voicemail can count as connected at the provider. Only a deliberate outcome can confirm an appointment.

For a first meeting, a confirmed appointment can prompt the authorized office team to check the email address and prepare the existing agency and anti-discrimination disclosures in TransactionDesk. Track requested, sent and signed separately with evidence. Never infer a signature or automatically send documents from a call outcome.

## Scope decisions before engineering

| Decision | Suggested first pilot | What expands the scope |
| --- | --- | --- |
| Who authorizes and selects the line? | Gobinda authorizes per assistant and chooses the line per task | An assistant chooses within approved lines, or another broker delegates |
| Which contacts and purposes? | A broker-selected active business CRM contact assigned to him, for a requested appointment confirmation | Other agents’ clients, callback requests, prospecting or marketing |
| Where do replies go? | Existing office and mobile routing stays intact | Shared inbound queue, forwarding, voicemail, after-hours coverage or number transfer |
| What is retained? | Actor, purpose, consent reference, timestamps, line, technical result, outcome and next step | Audio, transcripts, personal communications or analysis require separate review |
| Which channels? | One manual voice call at a time | Integrated SMS and email each require their own sender identity, permissions, consent and reply handling |
| What is the spending limit? | Approve test recipients, usage ceiling and stop conditions in advance | Broader traffic, more destinations, additional seats and ongoing support |

**Text and email.** A verified external voice caller ID does not grant SMS access to the same number. If shared texting is required, first establish a brokerage-controlled messaging identity, two-way routing, opt-out handling, registration requirements and independent permissions. For email, decide whether the sender is a personal mailbox, a brokerage mailbox or a delegated sender. Define reply ownership, authentication, bounce handling and retention before implementing an integration. Existing device-app shortcuts, where available, remain separate from these proposals. See [external caller ID limits](https://help.twilio.com/articles/223179848-Using-a-non-Twilio-number-as-the-caller-ID-for-outgoing-calls) and [U.S. business messaging registration](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc).

## Provider and cost review

Keep the existing numbers in place for evaluation. Require written confirmation that the specific account, country of operation, browser connection and use of both numbers are supported. Verify each number with its owner. Test what U.S. recipients actually see, including suppressed or spam-labeled calls. A provider’s support for caller ID cannot guarantee how every receiving carrier displays it.

| Option | What it can address | What to verify before selection |
| --- | --- | --- |
| Existing Spectrum line and office phone | Gobinda and office staff place calls themselves. Lowest operational change. | No demonstrated path for a separate assistant in Nepal to use either identity through Workspace. |
| [Twilio browser voice](https://www.twilio.com/docs/voice/sdks/javascript) with [verified external numbers](https://help.twilio.com/articles/223179848-Using-a-non-Twilio-number-as-the-caller-ID-for-outgoing-calls) | Browser audio, server-directed calls and existing outbound caller IDs. Original providers keep inbound routing for verified external numbers. | [U.S. calling profile requirements](https://support.twilio.com/hc/en-us/articles/42720101060379-Requirements-for-Calling-US-and-Canada-Numbers-1-Country-Code), Nepal eligibility, number ownership, identity display, support and total bill. |
| [Telnyx browser voice](https://developers.telnyx.com/docs/voice/webrtc/overview) with [external number verification](https://support.telnyx.com/en/articles/6790265-verified-numbers-faq) | Alternative browser and server-controlled routing with verified numbers. | Confirm both features work together on the proposed account, that arbitrary calls can be prevented, and obtain a comparable written quote. |

**Illustrative usage cost.** [Twilio’s U.S. rate table](https://www.twilio.com/en-us/voice/pricing/us) lists $0.004 per browser minute and $0.014 per standard local outbound minute. If each connection uses 1,000 billable minutes, that example totals $18. This excludes number rental, special destinations, rounding, taxes, support, data, implementation and any other fees. Reprice the actual Nepal-to-U.S. route before approval. Collect expected calls per month, average duration, concurrency and callback volume, then compare both quotes against the same use case.

**Operational review.** Confirm the actual Nepal provider and internet service arrangement against [Nepal Telecommunications Authority conditions](https://www.nta.gov.np/uploads/contents/ISP-Bylaws-2077-Final-Version-with-annexes.pdf#page=11). Have the brokerage review assistant duties, approved scripts, destination-local calling hours, do-not-call controls, privacy, offshore access and retention with appropriate counsel. [New York Department of State](https://dos.ny.gov/real-estate-broker-frequently-asked-questions) and [FTC guidance](https://www.ftc.gov/business-guidance/resources/complying-telemarketing-sales-rule) are starting points. This plan does not establish legal eligibility for any particular call.

## Proposed technical design

Preserve the current CRM Person, channel restrictions, contact assignments and office procedures. Follow [ADR 004](adr/004-cross-app-sources-link-to-canonical-crm-contacts.md), [ADR 006](adr/006-person-evidence-documents-events-and-consent.md), [ADR 029](adr/029-workspace-contacts.md) and the [role matrix](../ROLE_MATRIX.md). The current assistant assignment path expects a salesperson as principal. Broadening that relationship could expose contact and transaction data. Evaluate a separate, narrowly scoped call authorization.

| Component | Proposed responsibility |
| --- | --- |
| Workspace interface | Broker line review, assistant queue, explicit call confirmation, microphone check, hang-up, accessible status and short role-specific tutorial. Show setup or failure states without personal-device fallback. |
| Gateway and identity | Check tenant, active account, direct session, current role, CRM permission and specific task at every sensitive step. Reject impersonation. Keep the provider secrets and unrestricted dial capability out of the browser. |
| CRM service | Resolve the canonical Person, restrictions, proof of permitted purpose and current phone. Recheck at assignment and immediately before dialing. Refuse private, archived, deleted, reassigned, merged or changed records until reviewed. |
| Brokerage database | Reference the line and verification version, assistant authorization history, individual assignment, attempt, consent evidence and review outcome by stable IDs. Avoid copying phone books or storing audio. Keep broker and actual operator distinct. |
| Provider connector | Use short-lived task-bound authorization. Resolve both numbers on the server. Authenticate provider events using the provider’s [documented verification process](https://www.twilio.com/docs/usage/security). Deduplicate retries and reconcile missing or out-of-order results. |
| Operations | Restrict destinations, hours, concurrency and spending. Alert on repeated failures, unusual volume or missing results. Provide a brokerage-wide stop control. Redact secrets, tokens and full phone numbers from diagnostics. |

**Proposed sequence.** A broker assignment becomes eligible after all checks pass. An assistant’s deliberate click reserves one attempt atomically. Immediately before dialing, recheck consent, task ownership, contact revision, line verification, account state and expiry. A failed check stops the call. A provider result updates the attempt. A human outcome updates the follow-up. An absent result stays unconfirmed until reconciled. A double click, browser refresh or delayed provider event must never create a second call.

**Scale and retention.** Load only the current user’s queue, page by due time and stable ID, and index broker, assistant, contact and provider event lookups within the tenant. Compare performance with the current CRM on synthetic high-volume data. Keep event processing independent of directory search. Exclude assignments, tokens and contact details from offline caches. On departure, end permissions and sessions, cancel unused work, retain brokerage history under its retention policy and prevent former staff from exporting records.

## Implementation order after approval

| Stage | Deliverable and owner | Evidence needed to proceed |
| --- | --- | --- |
| 0. Workflow review | Gobinda and the office confirm one example call, line selection, permitted purpose and callback owner. | Agreed scope, assistant duties, budget, pilot recipient and success criteria. |
| 1. Feasibility | Operations compares the two providers, existing carriers, routing and compliance requirements. | Written support for the route, line eligibility, data handling and price. Stop if the selected line cannot be used reliably. |
| 2. Design review | Product prepares broker and assistant walkthroughs with synthetic data. Engineering proposes permissions, record lifecycle, failure cases and rollback. | Sign-off on screens, provider, access rules, timing and costs before implementation. |
| 3. Isolated implementation | Engineering builds authorization and audit first, then the CRM workflow, then one approved provider integration behind a disabled setting. | Automated permission, privacy, retry, revocation, accessibility and migration tests pass. No production recipients. |
| 4. Controlled pilot | Authorized testers use a consenting internal recipient from New York and the intended network in Nepal. Test the office line first and the mobile line separately. | Record actual caller ID, callback destination, audio quality, status accuracy, cost and broker review for each allowed route. |
| 5. Limited release | Release owner runs the full project checks, verifies recovery and publishes with calling disabled. Enable only the approved pilot accounts after authorization. | Broker accepts results. Any wider Prime America rollout requires its own decision. |

### Acceptance and rollback

- **Identity.** Test neither, office only, mobile only and both across two assistants. Deny an unauthorized assistant, other tenant, impersonated account and substituted phone number. Verify the selected number on more than one U.S. carrier and call it back.
- **Privacy.** Confirm no extra CRM, deal, export, private card or personal inbox access. Check logs, caches, session expiry and shared-device logout. Test a changed number, merged contact, new restriction, withdrawn permission and account deactivation between click and dial.
- **Reliability.** Exercise two simultaneous clicks, browser close, denied microphone, audio loss, busy, no answer, voicemail, provider outage and duplicate or missing results. Verify no silent retries or fabricated outcomes. Confirm local-time handling across New York daylight-saving changes.
- **Broker control.** Confirm a line can be withdrawn immediately, an unrelated line remains unaffected, a reinstated account requires approval, and signed documents and follow-ups never advance from a connection alone.
- **Release safety.** Require the full test suite, type checks, production build, staged migration rehearsal, release receipt and production health check. Use additive changes with a recovery point. Stop the pilot on wrong identity, out-of-scope access, an unintended call, material audio failure or an unexpected charge. Disable new calls, terminate active sessions where appropriate, reconcile provider activity and preserve records. Roll back the app independently of retained history.

**Next decision.** Review the appointment-confirmation scenario with Gobinda. If he needs an assistant to answer callbacks as well, design inbound routing before selecting a provider. No implementation should resume until the workflow and scope are approved.
