# NY State MLS & MyStateMLS Architecture, Governance, Data Feeds, and NYC Brokerage Assessment

Checked December 27, 2026. Primary-source research verifying **NY State MLS** (`nystatemls.com`) and its parent/national platform **My State MLS** (`mystatemls.com`, operated by **State Listings, Inc.**) against official MLS/company pages, the live **RESO Certification Registry** (`certification.reso.org` / `cert-api.reso.org`), **MLS GRID API v2** source tables, **OneKey® MLS** and **REBNY RLS** official documentation, and **New York Department of State (DOS)** licensing regulations.

This note extends and remains consistent with [mls-grid-provider-data-flow-research.md](../mls-grid-provider-data-flow-research.md) and [mls-software-landscape-and-modernization-2026-12-27.md](./mls-software-landscape-and-modernization-2026-12-27.md). No authenticated API requests, production feed inspections, or subscription commitments were made. Where operational metrics or technical API specs are not publicly disclosed, they are explicitly labeled as **unconfirmed / requires direct inquiry**.

---

## Executive Verdict: Yes — NY State MLS Is Structurally Different

**NY State MLS is not a traditional local REALTOR® board MLS, nor is it a NYC broker-board cooperative like REBNY RLS.** It is a **privately owned, non-NAR, statewide-and-nationwide SaaS MLS platform** operated by **State Listings, Inc.** (founded in 2009 in New York and expanded nationwide in 2015 as **My State MLS**).

Its five biggest structural differences from OneKey® MLS and REBNY RLS:

1. **No REALTOR® / Local Board Mandate & No Office-Wide Participation Rule:** Agents do not need NAR, NYSAR, or local association membership, and an individual agent can join without forcing their brokerage owner or other office agents to pay membership dues—only a **free broker participation sign-off** is required to satisfy brokerage supervision law.
2. **No Territorial Boundaries:** One membership covers **all 62 New York counties** (and all 50 U.S. states + Puerto Rico via My State MLS wherever the member is licensed), rather than a geographically partitioned board footprint.
3. **Proprietary Stack & Non-NAR Policy Regime:** It runs on **in-house software** (not Matrix, Flexmls, Paragon, or Rapattoni), bypasses the `AMS -> NAR M1 -> MLS` roster chain, operates outside NAR's Clear Cooperation Policy and August 2024 NAR settlement ban on MLS compensation fields (retaining optional co-broke fields and open listings), and advertises **zero listing fines**.
4. **Outside Major Distribution Hubs & Zero RESO Certifications:** Verified directly against MLS GRID API v2 and RESO's live certification registry (`cert-api.reso.org`), NY State MLS / My State MLS is **not on MLS GRID** and holds **zero RESO certifications** (unlike OneKey® MLS and REBNY RLS, both of which are **Certified Current**). It distributes IDX feeds directly (advertising RESO API, RETS, XML, and plugins) under its own vendor/participant agreement.
5. **Supplementary Role in NYC — Not a Substitute for OneKey or REBNY:** For a NYC/Queens/Long Island brokerage like Prime America, NY State MLS cannot replace **REBNY RLS** (core Manhattan/Brooklyn/western Queens + StreetEasy ecosystem) or **OneKey® MLS** (Long Island, central/eastern Queens, outer boroughs, Hudson Valley) for residential co-broking liquidity. It works best as a low-cost **secondary/supplementary tool** for Upstate/out-of-area deals, commercial/land/open listings, or cross-state referrals.

---

## 1. Corporate Identity, Governance & Policy Differences

### Privately Owned Independent Platform (State Listings, Inc.)
- **Origin & Corporate Parent:** Founded in **2009** by broker/appraiser/entrepreneur **Dawn Pfaff** as **NY State MLS** to let New York licensees search and list across county lines without joining multiple local REALTOR® boards ([State Listings](https://statelistings.com/), [NY State MLS](https://www.nystatemls.com/)). In **2015**, parent company **State Listings, Inc.** (registered in RESO's UOI directory as a Technology Company based in Jupiter, FL, UOI `T00000213`) expanded the same proprietary platform nationwide as **My State MLS**, covering all 50 states and Puerto Rico alongside state-branded portals such as NY State MLS and LA State MLS ([My State MLS](https://www.mystatemls.com/), [RESO Certification Registry](https://certification.reso.org/)).
- **Ownership Contrast:** Traditional MLSs are either subsidiaries of local REALTOR® associations (e.g., **OneKey® MLS**, jointly owned by LIBOR and HGAR) or non-NAR trade-board cooperatives (e.g., **REBNY RLS**, operated by the Real Estate Board of New York's Residential Brokerage Division). State Listings, Inc. is a **privately owned commercial software/MLS company**, meaning governance, fee schedules, and rule changes are set by the company rather than local board committees or NAR mandates.

### No Mandatory Association Dues & No "All Agents Must Join" Rule
- **No NAR / REALTOR® Prerequisite:** Unlike OneKey® MLS—which explicitly states *"OneKey MLS is a REALTOR®-only multiple listing service... We require all of our real estate professionals to be REALTORS®"* ([OneKey MLS Join](https://corporate.onekeymls.com/join))—NY State MLS requires **no NAR, NYSAR, or local REALTOR® board affiliation** ([NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/)).
- **No Brokerage-Wide Mandatory Enrollment:** Both OneKey® MLS (requiring the broker/owner and main office to participate first, with billing/compliance tied to the office roster) and REBNY RLS (requiring 100% REBNY membership compliance across all brokers, associate brokers, and salespersons affiliated with a participating NYC firm) enforce firm-wide participation models ([OneKey MLS Join](https://corporate.onekeymls.com/join), [REBNY RLS](https://www.rebny.com/rls/)). By contrast, NY State MLS allows **a single agent inside a non-member brokerage to join individually**, provided the supervising broker signs a **free Broker Participation Form** ([My State MLS](https://www.mystatemls.com/), [NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/)).
- **NY State Legal Constraint Still Applies (`RPL Article 12-A` & `19 NYCRR § 175.25`):** Under New York Real Property Law §§ 440–441-c and NY Department of State advertising regulations (`19 NYCRR § 175.25`), a licensed salesperson cannot operate or advertise property independently—all advertising, websites, and MLS submissions remain under the **explicit authorization and direct supervision of the sponsoring real estate broker**, and every ad must conspicuously display the supervising brokerage's name and office address or phone number ([NY DOS Real Estate Advertising](https://dos.ny.gov/real-estate-advertising), [NY DOS Real Estate Advertising Regulations](https://dos.ny.gov/real-estate-advertising-regulations)). That statutory requirement is exactly why NY State MLS still requires supervising-broker sign-off before unlocking an individual agent's account.

### Geographic Scope & Policy Divergences
- **Statewide & Nationwide Coverage:** A single NY State MLS / My State MLS account covers **all 62 New York counties** (NYC, Long Island, Hudson Valley, Capital Region, Central NY, Finger Lakes, Western NY, Southern Tier, North Country) and extends nationwide across all 50 states and Puerto Rico wherever the member holds a valid license ([NY State MLS](https://www.nystatemls.com/), [My State MLS](https://www.mystatemls.com/)).
- **Independent Rules vs. NAR Policies (Clear Cooperation & 2024 Settlement):**
  - Because NY State MLS is **not NAR-affiliated**, it is not bound by the **NAR Handbook on Multiple Listing Policy**, **Clear Cooperation Policy (Policy 8.0)**, or March 2025's **Multiple Listing Options for Sellers (Policy 8.14)** ([NAR Clear Cooperation Policy](https://www.nar.realtor/about-nar/policies/mls-clear-cooperation-policy), [NAR Multiple Listing Options for Sellers](https://www.nar.realtor/about-nar/policies/multiple-listing-options-for-sellers)).
  - **Optional Co-Broke / Compensation Fields Retained:** Following the August 2024 NAR settlement (which removed cooperative buyer-broker compensation fields from NAR-affiliated MLSs), My State MLS explicitly retained **optional co-broke / cooperative compensation fields** and added an in-platform **"Request Co-broke"** tool allowing buyer agents to propose compensation terms, listing agents to accept/counter/decline, and both sides to e-sign a binding agreement stored in the account ([My State MLS](https://www.mystatemls.com/)).
  - **Zero Listing Fines vs. Automated Compliance Policing:** NY State MLS markets **no listing fines or surprise board penalties**, whereas OneKey® MLS and traditional boards enforce compliance via automated engines like Cotality's Listing Data Checker and REBNY RLS enforces its Universal Co-Brokerage Agreement (UCBA) via the RLS Compliance Group and Violations Sub-Committee ([NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/), [REBNY RLS](https://www.rebny.com/rls/)). NY State MLS does reserve the right to request a copy of a listing agreement (sensitive details redactable) to verify owner authorization to advertise ([NY State MLS](https://www.nystatemls.com/)).

---

## 2. Technology Stack, Listing Input & Onboarding Architecture

### Proprietary In-House Software Platform
Unlike the mainstream U.S. MLS market concentrated on Cotality **Matrix**, FBS **Flexmls**, ICE **Paragon**, or **Rapattoni** (see [mls-software-landscape-and-modernization-2026-12-27.md](./mls-software-landscape-and-modernization-2026-12-27.md)), NY State MLS / My State MLS runs on **proprietary, in-house web and mobile software** built and operated by State Listings, Inc. ([State Listings](https://statelistings.com/), [My State MLS](https://www.mystatemls.com/)).

Bundled member software capabilities include:
- Statewide/nationwide MLS search and **Listing Wizard** (Add/Edit);
- Unlimited CMAs, contact management/CRM, client tracking, and showing logs;
- 500+ customizable marketing/social templates and real estate forms across all 50 states;
- Mobile app access (**MLSChat**) and transaction/commercial integrations (e.g., Constellation1 transaction workflows and commercial syndication partners such as Crexi and Brevitas) ([NY State MLS](https://www.nystatemls.com/), [My State MLS](https://www.mystatemls.com/)).

### Listing Input (Add/Edit), Supported Property Types & Brokerage Oversight
- **Listing Wizard Workflow:** Agents initiate new listings from their dashboard via three paths: (1) **Blank Listing**, (2) **Public Records pre-fill**, or (3) **Clone** a prior/expired company listing. Required fields are enforced step-by-step with auto-save, followed by an internal verification/approval step before publication and syndication ([My State MLS](https://www.mystatemls.com/)).
- **Broad Property & Listing Type Flexibility:** Unlike residential-only board MLSs, NY State MLS accepts virtually all property classes in one database: **residential** (single-family, multi-family, condos, co-ops), **rentals**, **commercial**, **land**, **auctions**, **manufactured housing (including homes on leased land)**, **businesses**, and **vacation properties**, as well as **Coming Soon** statuses and **open listings** ([NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/), [My State MLS](https://www.mystatemls.com/)).
  - *Note on FSBOs:* Platform membership is restricted to licensed real estate professionals (agents, brokers, appraisers, auctioneers, and manufactured housing dealers)—unlicensed consumers do not join as MLS members. Instead, My State MLS permits licensed agents to work and market **open listings** and alternative seller arrangements under its listing-authorization rules. Exact rules governing FSBO-adjacent/limited-service entry should be verified in the current Member Terms before use.
- **Brokerage Accounts & Pre-Publication Oversight:** Brokerages can maintain office accounts, assign administrative staff privileges to manage rosters and company listings, and enable **broker/admin approval gates** requiring supervising-broker sign-off before an agent's listing goes live—giving managing brokers a direct technical control to satisfy NY DOS `19 NYCRR § 175.25` supervision duties ([NY State MLS](https://www.nystatemls.com/), [My State MLS](https://www.mystatemls.com/)).

### Agent/Office Onboarding Without the AMS -> NAR M1/NRDS Chain
A major operational contrast highlighted in our prior MLS landscape research is identity propagation. Traditional REALTOR® MLSs depend on a multi-hop chain (`State Regulator -> Local Association AMS -> NAR M1/NRDS -> MLS Member/Office tables -> Lockbox/Hub permissions`). NY State MLS eliminates the AMS and NAR M1 layers entirely:

```mermaid
flowchart TD
    subgraph Traditional["Traditional REALTOR® MLS (e.g., OneKey MLS)"]
        T1["NY DOS License"] --> T2["Local Association AMS\n(LIBOR / HGAR)"]
        T2 <--> T3["NAR M1 / NRDS\n(Primary Assoc. / DR Check)"]
        T2 --> T4["MLS Member & Office Tables\n(Broker & Office Must Be Active)"]
        T4 --> T5["MLS GRID Licensing\n& Website Compliance Review"]
    end

    subgraph NYState["NY State MLS / My State MLS (State Listings, Inc.)"]
        N1["Agent Direct Signup\n($50/mo or $420/yr)"] --> N2["Direct State License Check\n(Automated or Manual Review)"]
        N2 --> N3["Limited Member State\n(Explore UI & Draft Listings)"]
        N3 --> N4["Free E-Sign Broker\nParticipation Form"]
        N4 --> N5["Full Member Access\n(Publish, Co-Broke & IDX Eligible)"]
    end
```

1. **Direct Registration & License Verification:** The licensee creates an account directly and submits state license credentials; State Listings verifies licenses automatically in supported states and manually in others ([My State MLS](https://www.mystatemls.com/)).
2. **Limited Member Sandbox:** If the agent's supervising broker is not yet registered, the agent enters **Limited Member** status (can explore the system and draft listings, but cannot view/offer full co-broke terms or publish live until broker approval completes) ([NY State MLS](https://www.nystatemls.com/), [My State MLS](https://www.mystatemls.com/)).
3. **Zero-Cost Broker Approval:** State Listings emails a **free e-sign Broker Participation Form** to the supervising broker. Once signed, the agent's full account activates without requiring the broker or other office agents to pay membership fees ([My State MLS](https://www.mystatemls.com/)).

---

## 3. Data Distribution, RESO Certification, IDX & Syndication

### Hub Verification: Not on MLS GRID, Trestle, or Bridge Interactive
- **MLS GRID (Verified Negative):** Direct inspection of the official [MLS GRID API v2.0 documentation](https://docs.mlsgrid.com/api-documentation/api-version-2.0) confirms that **OneKey® MLS** is present (`onekey2`), whereas **NY State MLS, My State MLS, and State Listings are NOT listed as MLS GRID sources** (consistent with [mls-grid-provider-data-flow-research.md](../mls-grid-provider-data-flow-research.md)).
- **Cotality Trestle & Bridge Interactive (Not Distributed as Primary Hubs):** Neither NY State MLS nor My State MLS distributes its standard broker/vendor IDX feeds through Cotality Trestle or Zillow's Bridge Interactive. While industry metadata lookup enumerations (such as Trestle's MLS lookup tables) may catalog State Listings/My State MLS identifiers, **actual IDX/API feed provisioning is contracted and delivered directly through State Listings, Inc.** (or via third-party IDX vendors who contract directly with My State MLS) ([My State MLS](https://www.mystatemls.com/)).

### RESO Certification Verification (Live Registry Check)
Direct queries against the live **RESO Certification Registry API** (`https://cert-api.reso.org/api/v1/organization` and `/certification_reports/summary/{uoi}`, synced December 10, 2026) establish the exact certification status of NY State MLS / My State MLS versus OneKey® MLS and REBNY RLS:

| Organization | RESO UOI | Registry Type & Active Flag | RESO Data Dictionary Certification | RESO Web API Core Certification | RESO Web API Add/Edit Certification |
| --- | --- | --- | --- | --- | --- |
| **My State MLS** | `M00000080` | MLS (`active: false`, updated `2026-08-07`; *"product of State Listings"*) | **None** (`[]`) | **None** (`[]`) | **None** (`[]`) |
| **NY State MLS** | `M00000845` | MLS (`active: false`, updated `2026-08-07`; *"product of State Listings"*) | **None** (`[]`) | **None** (`[]`) | **None** (`[]`) |
| **State Listings** | `T00000213` | Technology Company (`active: true`, Jupiter, FL) | **None** (`[]`) | **None** (`[]`) | **None** (`[]`) |
| **OneKey® MLS** | `M00000489` | MLS (`active: true`, Farmingdale, NY) | **Certified Current — DD 2.0** (via MLS Grid `T00000045`, exp. `2027-03-24`) | **Certified Current — Core 2.0.0** (via Bridge `T00000044`, exp. `2027-01-01`) | None listed |
| **REBNY (RLS)** | `T00000046` | MLS / Pooled Platform (`active: true`, New York, NY) | **Certified Current — DD 2.1** (via Cotality `T00000050`, exp. `2028-11-11`) & DD 2.0 | **Certified Current — Core 2.0.0** (via Perchwell `T00000009`, exp. `2027-01-01`) | **Certified Current — Add/Edit 2.0.0** (via Cotality `T00000050`, exp. `2027-05-19`) |

*Primary source: Live RESO Certification Registry ([certification.reso.org](https://certification.reso.org/), queried via `cert-api.reso.org` on December 27, 2026).*

**Critical Engineering Implication:** Although NY State MLS / My State MLS marketing and FAQs advertise **"RESO API, XML, and RETS"** feeds ([NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/), [NY State MLS Member FAQ](https://www.nystatemls.com/Member_FAQ.html)), **holding zero RESO certifications means State Listings' API has not passed formal RESO Data Dictionary 2.0 or Web API Core 2.0.0 automated compliance testing.** Engineering teams must **not** assume drop-in OData v4 / RESO DD 2.0 parity with MLS GRID or Trestle; inspect the actual live metadata, field names, lookup enumerations, pagination, and auth mechanism directly before estimating integration effort.

### IDX Delivery Channels, Pricing & Third-Party Vendors
Based on My State MLS's published IDX documentation ([My State MLS](https://www.mystatemls.com/)):

- **Own Brokerage Listings Feed:** **Free** for participating brokerages pulling *only* their own brokerage's listings back onto their website.
- **Raw Statewide IDX Feed (RESO API / RETS / XML):** Published starting rate of **$25/month + $200 one-time setup fee** (structured for small setups of 1–4 agents; larger offices and multi-state feeds require approval and custom quoting), with a **1–3 business day** provisioning turnaround.
- **Plug-and-Play Website Plugins:**
  - **iFrame Plugin:** **$50/month**, no setup fee (fast embed, limited customization).
  - **HTML Plugin:** **$75/month**, no setup fee (greater styling flexibility).
  - Turnkey agent/brokerage website packages are also marketed (approx. **$129–$249/month** + setup fees).
- **Licensing & Vendor Flow:**
  - Recognized IDX/CRM vendors (My State MLS lists partners such as **Lofty, kvCore / Inside Real Estate, Showcase IDX, iHomefinder, Real Geeks, Luxury Presence, Constellation1, IDX Broker, Realtyna, iHouseweb, Elm Street, Home Junction**) can request feeds on a member's behalf.
  - In-house brokerage engineering teams (such as Prime America's custom platform) or unlisted vendors must execute State Listings' **IDX Vendor/Participant Agreement** (tri-party agreement among the MLS, participating broker, and developer/vendor).
- **Unconfirmed Technical Specs (Requires Direct Inquiry):** Public pages do **not** publish My State MLS's API base URL, exact OData/REST vs. RETS vs. XML wire schema, OAuth 2.0 vs. token auth, rate/byte caps, tombstone/deletion semantics, media URL expiry/hotlinking rules, or whether VOW / Broker Back Office (BBO) / AI-use licenses exist separately from IDX.

### Consumer Portal Syndication & Critical NYC / Zillow Caveats
- **Officially Advertised Syndication Network:** NY State MLS / My State MLS advertises distribution to **135–150+ national, local, and international websites**, including:
  - Direct feeds advertised to **Realtor.com, Homes.com, Zillow, Trulia, and HomeFinder** (with opt-in/opt-out controls);
  - **ListHub** integration (90+ additional publisher sites);
  - **HouseCanary ComeHome** / Google listings program;
  - Commercial partners (**Crexi**, **Brevitas**);
  - International portals (e.g., **Juwai.com** / ListGlobally networks across ~20 sites in 24 languages) ([NY State MLS](https://www.nystatemls.com/), [My State MLS](https://www.mystatemls.com/)).
- **Caveat 1 — Zillow's Post-2021 IDX-Only Ingestion Model:** Starting in **January 2021**, Zillow transitioned from legacy third-party portal syndication to operating as a licensed brokerage pulling for-sale listings via **MLS IDX feeds** ([Zillow Help / MLS Transition](https://www.zillow.com/)). Because marketing pages often retain legacy "direct syndication to Zillow" phrasing, brokerages should directly verify with State Listings how Zillow currently ingests NY State MLS residential sales/rentals in their target counties (and whether agent MLS ID linking and IDX opt-in are required).
- **Caveat 2 — NYC & StreetEasy Restrictions:** My State MLS itself notes that Zillow Group restricts listing sources in specific **New York City zip codes**, requiring listings to route through Zillow's NYC platform **StreetEasy** rather than standard nationwide Zillow syndication feeds ([My State MLS](https://www.mystatemls.com/), [StreetEasy](https://streeteasy.com/)). In NYC's five boroughs, StreetEasy enforces strict exclusive-listing verification and NYC-specific feed/entry channels (REBNY RLS feeds, approved NYC broker feeds, or StreetEasy Listing Tools). Consequently, **posting a NYC listing on NY State MLS alone does not guarantee StreetEasy or NYC Zillow visibility.**

---

## 4. Side-by-Side Comparison for Prime America (NYC / NY Metro)

| Dimension | **NY State MLS / My State MLS** | **OneKey® MLS** | **REBNY RLS** |
| --- | --- | --- | --- |
| **Operator & Structure** | **State Listings, Inc.** (privately owned commercial SaaS MLS; Jupiter, FL) | **OneKey® MLS, LLC** (owned jointly by LIBOR & HGAR) | **Real Estate Board of New York** (non-NAR NYC real estate trade board) |
| **NAR Affiliation** | **No** (independent of NAR & local boards) | **Yes** (REALTOR®-only; requires active membership in any local REALTOR® association) | **No** (independent of NAR; governed by REBNY & UCBA) |
| **Office Participation Rule** | **Optional / Agent-level:** Individual agent can join with free broker e-sign; non-joining office agents pay $0 | **Broker-first:** Broker/owner & main office must join first; REALTOR® office roster & billing rules apply | **Mandatory 100% firm-wide:** Principal broker applies (with endorsements); 100% of firm's NYC agents must join REBNY |
| **Geographic Scope** | **All 62 NY counties** + all 50 states & PR (via My State MLS) | **Long Island** (Nassau/Suffolk), **NYC** (all 5 boroughs; strongest in outer boroughs/Queens), **Hudson Valley** (Westchester, Putnam, Rockland, Orange, Sullivan; + Dutchess/Ulster overlap) | **New York City (5 boroughs)** — dominant in Manhattan, core Brooklyn, and western Queens (LIC, Astoria) |
| **Published Scale & Liquidity** | Parent claims ~39k–40k+ members *nationwide*; **NY-only & NYC-only active listing/agent counts NOT publicly disclosed (unconfirmed)** | **40,000+ subscribers**; **>1,000,000** active, pending & historical listings ([OneKey Who We Are](https://corporate.onekeymls.com/about-who-we-are)) | **500+ member firms**; **~70,000 listings/year**; **~$75B** annual listing value ([REBNY RLS](https://www.rebny.com/rls/)) |
| **Core MLS Software** | Proprietary in-house platform (Listing Wizard, CRM, CMA, MLSChat) | **Cotality Matrix** (+ OneHome) | Open multi-vendor **Listing Management Platforms (LMPs)** (e.g., **Perchwell**, etc.) |
| **RESO Certifications (`cert-api.reso.org`)** | **None** (`M00000845` / `M00000080` inactive; `T00000213` uncertified) | **Certified Current:** DD 2.0 (MLS Grid), Web API Core 2.0.0 | **Certified Current:** DD 2.1 & 2.0 (Cotality), Web API Core 2.0.0 (Perchwell), **Add/Edit 2.0.0** (Cotality) |
| **Data Distribution Hub / Feed** | **Direct from State Listings** (advertises RESO API, RETS, XML, iFrame/HTML plugins); **NOT on MLS GRID** | **MLS GRID** (`onekey2` — RESO Web API v2, replication-only, 1-hr single-use media URLs) | **Cotality Trestle** (RESO Web API distribution) + LMP Add/Edit; powers **Citysnap** |
| **Published Pricing** | **$50/mo** or **$420/yr** per agent (office volume discounts); **Broker sign-off: $0**; Raw IDX feed from **$25/mo + $200 setup** (own listings free) | **Broker:** $650 startup + $190/mo (+ $650/$190 per branch); **Agent:** $200 startup + $125/semi-annual cycle; **+ separate local/NYSAR/NAR dues**; IDX via MLS GRID (~$250/mo/feed + $20/mo/license per OneKey support) | Annual REBNY dues tiered by Principal/Broker A vs. salesperson (**exact current dues schedule requires direct REBNY verification**); plus LMP vendor & Trestle feed costs |
| **Co-Broke / Compliance Regime** | Optional co-broke fields + in-app e-sign; allows open listings; **zero listing fines**; outside NAR CCP | NAR-bound (no MLS compensation fields post-Aug 2024; Clear Cooperation Policy 8.0 & 8.14); Listing Data Checker compliance & fines | **UCBA** binding co-broking rules, strict simultaneous-entry & DOM timelines, buyer-rep rules, RLS Compliance Group fines |
| **NYC Consumer / StreetEasy Reality** | Advertises 135–150+ portals, **but Zillow enforces StreetEasy rules in NYC zip codes** — does *not* solve StreetEasy | Strong outer-borough/LI consumer & broker visibility; ~98% of OneKey inventory in IDX | Core feed backbone for Manhattan/NYC broker sites, **Citysnap**, and NYC **StreetEasy** ecosystem |

*Sources: [NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/), [My State MLS](https://www.mystatemls.com/), [OneKey MLS Join](https://corporate.onekeymls.com/join), [OneKey MLS Data Delivery](https://corporate.onekeymls.com/benefits-data-delivery), [OneKey Data Delivery Resources](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources), [REBNY RLS](https://www.rebny.com/rls/), [MLS GRID API v2](https://docs.mlsgrid.com/api-documentation/api-version-2.0), [RESO Certification Registry](https://certification.reso.org/).*

---

## 5. Strategic & Technical Implications for Prime America Real Estate

### A. Co-Broking & Inventory Reality in NYC / Queens / Long Island vs. Upstate NY
Because New York City has no single unified MLS, buyer-agent co-broking liquidity is split along clear geographic and asset-class lines:
- **Manhattan, Core Brooklyn & Western Queens (LIC, Astoria, Sunnyside):** **REBNY RLS** is indispensable. Major NYC brokerages co-broke exclusives under the UCBA inside RLS-connected LMPs, and NYC consumer demand centers on StreetEasy and Citysnap.
- **Central/Eastern/Southern Queens (Flushing, Bayside, Kew Gardens, Jamaica), Long Island (Nassau/Suffolk), Outer Boroughs & Lower/Mid Hudson Valley:** **OneKey® MLS** is indispensable, carrying over 40,000 subscribers and entrenched suburban/Queens single-family, multi-family, and co-op inventory.
- **Upstate NY / Cross-County / Commercial / Open Listings:** **NY State MLS** fills real gaps where joining 3–5 separate local Upstate boards (e.g., Capital Region, Catskills, Central NY, Finger Lakes, Western NY) is cost-prohibitive for occasional deals, or when an agent needs to market **commercial, land, auctions, manufactured housing, or open listings** across county/state lines for **$420/year** without forcing office-wide REALTOR® dues.
- **What NY State MLS Is *Not*:** Relying solely on NY State MLS for residential listings in NYC, Queens, or Long Island would leave Prime America outside the primary co-broking pools where active local buyer agents search daily.

### B. Engineering & Data-Pipeline Implications
If Prime America ever integrates NY State MLS alongside OneKey® MLS (and/or REBNY RLS), treat it as a **separate, uncertified third feed architecture**—not an additional source parameter on MLS GRID:

1. **Three Distinct Ingestion Adapters:**
   - **OneKey® MLS** -> **MLS GRID** (`onekey2`, strict sequential replication, RESO DD 2.0, `MlgCanUse`/`MlgCanView`, 1-hour single-use `media.mlsgrid.com` downloads).
   - **REBNY RLS** -> **Cotality Trestle** (RESO DD 2.1, building-centric NYC co-op/condo fields, UCBA display rules).
   - **NY State MLS** -> **Direct State Listings feed** (separate IDX Vendor/Participant Agreement, separate credentials, custom schema mapping after inspecting its actual uncertified RESO API/RETS/XML payload).
2. **Deduplication & Multi-Source Lineage (Non-Destructive Grouping):**
   - Agents frequently cross-list properties on both OneKey® MLS and NY State MLS (or REBNY RLS and OneKey® MLS). Consistent with [mls-grid-provider-data-flow-research.md](../mls-grid-provider-data-flow-research.md), **never destructively merge records across MLS sources**. Store each source listing under its own isolated lineage (`source_system`, `source_listing_key`, source-specific `IDX`/`VOW`/`BBO` rights, independent refresh/purge watermarks), and link physical-property duplicates reversibly in a higher presentation/property-grouping layer.
   - Maintain independent attribution and compliance rules per source (a listing revoked from OneKey® MLS via `MlgCanView=false` must be purged from OneKey surfaces even if a duplicate record still exists in NY State MLS, and vice versa).

---

## 6. Open Questions Requiring Direct Inquiry with State Listings, Inc.

Before committing engineering time or a brokerage IDX contract to NY State MLS, confirm the following **publicly undisclosed** details directly with State Listings, Inc.:

1. **NY & NYC-Specific Inventory Depth:** Current active residential/commercial listing counts and active subscriber counts specifically inside the five NYC boroughs, Nassau/Suffolk, and Hudson Valley (rather than nationwide totals).
2. **Exact API Transport & Schema:** Whether the current raw IDX feed is OData v4 / JSON (and how closely its fields/lookups align with RESO DD 2.0 despite lacking RESO certification), or legacy RETS/XML; authentication method; rate limits; pagination; and sandbox access.
3. **Sync, Deletion & Media Mechanics:** Modification timestamp semantics, how off-market/withdrawn/expired removals are signaled (tombstone window vs. full-key reconciliation), and whether media URLs are signed/expiring or require self-hosting.
4. **License Scope (IDX vs. VOW vs. BBO vs. AI):** Whether the $25/mo + $200 setup tier scales up by total brokerage headcount (even if only a subset of agents join NY State MLS), whether VOW/BBO internal CRM ingestion is permitted, and whether any AI/search-indexing restrictions exist in the IDX Vendor/Participant Agreement.
5. **Current Zillow & StreetEasy Behavior in NYC:** Exact current syndication/IDX routing for NY State MLS listings located in NYC zip codes (especially Queens, Brooklyn, and Manhattan) versus Long Island and Upstate NY.

---

## 7. Primary Sources & Verification Notes

### Primary Sources Cited
- **NY State MLS / My State MLS / State Listings, Inc.:**
  - [NY State MLS](https://www.nystatemls.com/), [NY State MLS FAQ](https://www.nystatemls.com/mls-real-estate-faq/), [NY State MLS Member FAQ](https://www.nystatemls.com/Member_FAQ.html)
  - [My State MLS](https://www.mystatemls.com/) (membership, broker participation, Listing Wizard, co-broke tools, IDX pricing/vendor agreements, syndication)
  - [State Listings, Inc.](https://statelistings.com/)
- **RESO Certification Registry (Live API Verification):**
  - [RESO Certification Portal](https://certification.reso.org/) (queried live via `https://cert-api.reso.org/api/v1/organization?uoi=...` and `/api/v1/certification_reports/summary/{uoi}` on December 27, 2026 for UOIs `M00000080`, `M00000845`, `T00000213`, `M00000489`, and `T00000046`)
- **MLS GRID, OneKey® MLS & REBNY RLS:**
  - [MLS GRID API Version 2.0 Documentation](https://docs.mlsgrid.com/api-documentation/api-version-2.0) (verified source table via `api-version-2.0.md`)
  - [OneKey® MLS — Who We Are](https://corporate.onekeymls.com/about-who-we-are), [OneKey® MLS — Data Delivery](https://corporate.onekeymls.com/benefits-data-delivery), [OneKey® MLS — Join & Pricing](https://corporate.onekeymls.com/join), [OneKey Data Delivery Resources](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources)
  - [REBNY Residential Listing Service (RLS)](https://www.rebny.com/rls/)
- **Regulatory & Industry Policy Sources:**
  - [NY Department of State — Real Estate Advertising](https://dos.ny.gov/real-estate-advertising) and [Real Estate Advertising Regulations (19 NYCRR § 175.25)](https://dos.ny.gov/real-estate-advertising-regulations)
  - [NAR Clear Cooperation Policy (Policy Statement 8.0)](https://www.nar.realtor/about-nar/policies/mls-clear-cooperation-policy) and [NAR Multiple Listing Options for Sellers (Policy Statement 8.14)](https://www.nar.realtor/about-nar/policies/multiple-listing-options-for-sellers)
  - [Zillow](https://www.zillow.com/) & [StreetEasy](https://streeteasy.com/)

### Research Limitations
- Direct automated HTTP requests to `nystatemls.com`, `mystatemls.com`, and `support.onekeymls.com` returned HTTP 403 WAF responses; in compliance with access-control guidelines, no bypasses were attempted. Claims from those domains were corroborated via search-indexed primary pages and cross-checked against live unrestricted primary endpoints (`cert-api.reso.org`, `docs.mlsgrid.com`, `corporate.onekeymls.com`, `rebny.com`, and `dos.ny.gov`).
- NY-only/NYC-only active listing counts, NY-only active member counts, exact REBNY annual dues schedules, and non-public My State MLS API technical specifications are not publicly published and must be verified directly with the respective providers.
