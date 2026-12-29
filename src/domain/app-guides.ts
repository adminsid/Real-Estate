import type { WorkspaceCategoryMeta } from '@/utils/constants/navigation'

export type GuideCategoryId = WorkspaceCategoryMeta['id'] | 'core'

export interface AppGuide {
  appId: string
  title: string
  category: GuideCategoryId
  summary: string
  whenToUse: string
  steps: string[]
  tips: string[]
  relatedAppIds: string[]
  routePrefixes: string[]
  path: string
  externalUrl?: string
}

export interface CategoryWorkflowStep {
  appId: string
  label: string
  note: string
}

export interface CategoryWorkflow {
  categoryId: WorkspaceCategoryMeta['id']
  headline: string
  summary: string
  steps: CategoryWorkflowStep[]
}

export const CATEGORY_WORKFLOWS: Record<
  WorkspaceCategoryMeta['id'],
  CategoryWorkflow
> = {
  clients: {
    categoryId: 'clients',
    headline: 'How Clients & Network tools work together',
    summary:
      'Keep your full phonebook in Address Book, manage active buyers and sellers in CRM, and share trusted vendors from Network.',
    steps: [
      {
        appId: 'contacts-directory',
        label: 'Address Book',
        note: 'Store & bulk-clean all contacts',
      },
      {
        appId: 'crm',
        label: 'CRM',
        note: 'Track daily follow-ups & inquiries',
      },
      {
        appId: 'network',
        label: 'Network',
        note: 'Introduce attorneys, lenders & vendors',
      },
    ],
  },
  operations: {
    categoryId: 'operations',
    headline: 'How Deals & Operations tools work together',
    summary:
      'Price the property with CMA, run the listing launch in Projects, track closing milestones in Deals, and sign forms in TransactionDesk.',
    steps: [
      { appId: 'cma', label: 'CMA', note: 'Estimate value for your client' },
      {
        appId: 'operations-projects',
        label: 'Projects',
        note: 'Run MLS checklist & 21-day launch',
      },
      {
        appId: 'deals',
        label: 'Deals',
        note: 'Track contract-to-closing timeline',
      },
      {
        appId: 'transaction-desk',
        label: 'TransactionDesk',
        note: 'Send forms & e-signatures',
      },
    ],
  },
  inventory: {
    categoryId: 'inventory',
    headline: 'How Listings & Keys tools work together',
    summary:
      'Enter listings in Inventory Admin, browse & share active homes in Listings, feed regional MLS in OneKey, and log office keys in Key Center.',
    steps: [
      {
        appId: 'inventory-admin',
        label: 'Inventory Admin',
        note: 'Create drafts & upload media',
      },
      {
        appId: 'mls',
        label: 'Listings',
        note: 'Browse, share & print flyers',
      },
      {
        appId: 'onekey-portal',
        label: 'OneKey MLS',
        note: 'Sync & search regional MLS',
      },
      {
        appId: 'key-center',
        label: 'Key Center',
        note: 'Check office keys in & out',
      },
    ],
  },
  marketing: {
    categoryId: 'marketing',
    headline: 'How Marketing tools work together',
    summary:
      'Grab templates in Brand Hub, host visitors in Open Houses, send campaigns in Campaign Studio, or generate plans with DIRECTOR.EXE.',
    steps: [
      {
        appId: 'brand-marketing-hub',
        label: 'Brand Hub',
        note: 'Logos, flyers & Canva templates',
      },
      {
        appId: 'openhouse-list',
        label: 'Open Houses',
        note: 'Collect visitor sign-ins',
      },
      {
        appId: 'campaigns',
        label: 'Campaign Studio',
        note: 'Send outreach packs fast',
      },
      {
        appId: 'director',
        label: 'DIRECTOR.EXE',
        note: 'AI marketing copy & ideas',
      },
    ],
  },
  learning: {
    categoryId: 'learning',
    headline: 'How Resources tools work together',
    summary:
      'Use Bookmarks for daily websites, Prime America KB for brokerage SOPs, License Law for NY 12-A rules, and NYCE Academy for CE & training.',
    steps: [
      {
        appId: 'bookmarks',
        label: 'Bookmarks',
        note: 'One-click daily portals & sites',
      },
      {
        appId: 'prime-america-kb',
        label: 'Prime America KB',
        note: 'Office SOPs & checklists',
      },
      {
        appId: 'license-law',
        label: 'License Law',
        note: 'NY Article 12-A quick reference',
      },
      {
        appId: 'academy',
        label: 'NYCE Academy',
        note: 'Classes, coaching & CE credits',
      },
    ],
  },
  hr: {
    categoryId: 'hr',
    headline: 'How Brokerage tools work together',
    summary:
      'Manage active agents & NY DOS licenses in Team & HR, monitor quarterly compliance in Executive Scorecard, and configure admins & AI tools.',
    steps: [
      {
        appId: 'hr-roster',
        label: 'Team & HR',
        note: 'Roster, onboarding & NY DOS sync',
      },
      {
        appId: 'executive-scorecard',
        label: 'Executive Scorecard',
        note: 'Broker KPIs & quarterly audits',
      },
      {
        appId: 'tenant-management',
        label: 'Tenant Management',
        note: 'Offices, domains & access',
      },
      {
        appId: 'director-admin',
        label: 'DIRECTOR Admin',
        note: 'AI quotas & prompt settings',
      },
    ],
  },
}

export const APP_GUIDES: AppGuide[] = [
  // — Core ————————————————————————————————————————————————
  {
    appId: 'dashboard',
    title: 'Dashboard',
    category: 'core',
    summary:
      'Your daily home screen showing key numbers, urgent tasks, pinned apps, and shortcuts.',
    whenToUse: 'Start every morning here to see what needs attention today.',
    steps: [
      'Scan the top numbers and Needs Attention card for overdue follow-ups, closing dates, or reviews.',
      'Use Pinned Apps & Quick Links to jump directly to the tools and external portals you open daily.',
      'Click Customize Dashboard in the top right to reorder widgets, pick your 4 headline numbers, or pin apps.',
    ],
    tips: [
      'Your layout and pinned apps save automatically to your account across desktop and mobile.',
      'You can restart the Getting Started checklist anytime in Settings → Preferences.',
    ],
    relatedAppIds: ['operations-projects', 'deals', 'crm', 'bookmarks'],
    routePrefixes: ['/dashboard', '/'],
    path: '/',
  },
  {
    appId: 'apps-hub',
    title: 'All Apps Hub',
    category: 'core',
    summary:
      'Browse every tool available to your role in one searchable grid and pin your favorites.',
    whenToUse: 'When you want to discover a tool or customize what appears on your Dashboard.',
    steps: [
      'Use the search box or category filter pills to find any internal tool or external portal.',
      'Click the pin icon on any card to add or remove it from your Dashboard Pinned Apps.',
      'Click any card to launch it directly.',
    ],
    tips: [
      'You can also press Cmd+K (or Ctrl+K) anywhere in the workspace to jump straight to any app.',
    ],
    relatedAppIds: ['dashboard', 'bookmarks'],
    routePrefixes: ['/apps', '/workspace/'],
    path: '/apps',
  },
  {
    appId: 'settings',
    title: 'Settings',
    category: 'core',
    summary:
      'Manage your personal profile, headshot, notifications, timezone, and onboarding preferences.',
    whenToUse: 'Whenever you need to update your contact details, photo, password, or display preferences.',
    steps: [
      'Open Profile to upload your headshot and confirm your phone number and bio.',
      'Open Notifications to choose which alerts you want to receive.',
      'Open Preferences to set your timezone, date format, or restart Getting Started and in-app tips.',
    ],
    tips: [
      'Adding your photo and phone number helps clients and teammates recognize you across Projects and Network.',
    ],
    relatedAppIds: ['dashboard', 'prime-america-kb'],
    routePrefixes: ['/settings'],
    path: '/settings',
  },

  // — Clients & Network ———————————————————————————————————
  {
    appId: 'contacts-directory',
    title: 'Address Book',
    category: 'clients',
    summary:
      'Your clean, high-volume personal and brokerage phonebook with bulk editing, imports, and outreach.',
    whenToUse: 'To import contacts from your phone or CSV, clean missing emails/phones, or build mailing lists.',
    steps: [
      'Switch between Private (just yours), Business (shared CRM), and Prospects at the top.',
      'Click Import to upload a CSV or vCard file, or click + New contact to add someone one-by-one.',
      'Use field filters (Has phone, Missing email, Full name) to spot incomplete contacts fast.',
      'Select multiple rows to bulk-edit labels, tags, or launch a Campaign Studio outreach.',
    ],
    tips: [
      'Turn on Quick Edit mode to update phone numbers and emails inline like a spreadsheet.',
      'Click the Guide button in the top right for Address Book keyboard tips.',
    ],
    relatedAppIds: ['crm', 'campaigns', 'network'],
    routePrefixes: ['/contacts'],
    path: '/contacts',
  },
  {
    appId: 'crm',
    title: 'CRM',
    category: 'clients',
    summary:
      'Track active buyers, sellers, property inquiries, and daily client follow-ups.',
    whenToUse: 'Every day to work through your Today follow-up queue and log client calls or showings.',
    steps: [
      'Start in the Today view to call or email everyone who has a follow-up due or overdue.',
      'Click any contact to log a note, schedule the next follow-up date, or link a listing/deal.',
      'Use the Filters panel to slice contacts by budget, stage, tags, or missing phone/email.',
    ],
    tips: [
      'Click the green check icon on any Today row to mark a follow-up done in one click.',
      'Link a CRM contact directly inside a Deal or Project so everyone stays in sync.',
    ],
    relatedAppIds: ['contacts-directory', 'deals', 'operations-projects'],
    routePrefixes: ['/marketing/crm'],
    path: '/marketing/crm',
  },
  {
    appId: 'network',
    title: 'Network',
    category: 'clients',
    summary:
      'Your private and brokerage directory of attorneys, lenders, title companies, inspectors, and vendors.',
    whenToUse: 'When you need a trusted vendor for a deal or want to send a client referral card.',
    steps: [
      'Browse My Network for your personal partners or switch to Brokerage Network for office-recommended pros.',
      'Click any person or company to open their portal page with one-click Call, Email, and Website actions.',
      'Use My Team to curate your top 6 specialists and print or share a client-ready referral sheet.',
    ],
    tips: [
      'Company pages automatically pull public details in the background—click Refresh from web anytime to update.',
    ],
    relatedAppIds: ['deals', 'crm'],
    routePrefixes: ['/network'],
    path: '/network',
  },

  // — Deals & Operations ——————————————————————————————————
  {
    appId: 'operations-projects',
    title: 'Projects',
    category: 'operations',
    summary:
      'Your command center for listing launches, MLS checklists, 21-day social plans, tasks, and broker approvals.',
    whenToUse: 'Right after a listing agreement is signed — and daily to check My Tasks, Needs Review, or Post updates.',
    steps: [
      'Click + New project and confirm the signed agreement date to auto-build your MLS checklist and 21-day social posts.',
      'Use the top tabs to switch between Projects (all active work), My Tasks (grouped by due date), Needs Review (split-screen approvals), and Inbox.',
      'Click Update on any project to post a 10-second status check-in (On track / Needs attention / Behind).',
      'Inside a project, open Tasks to assign teammates, edit dates inline, or select multiple tasks for bulk changes.',
    ],
    tips: [
      'Press Space on any row in the Projects table to Quick Preview progress and upcoming tasks without leaving the list.',
      'In Needs Review, press A to Approve or R to Send back with a reason chip.',
    ],
    relatedAppIds: ['deals', 'mls', 'brand-marketing-hub'],
    routePrefixes: ['/operations'],
    path: '/operations',
  },
  {
    appId: 'deals',
    title: 'Deals',
    category: 'operations',
    summary:
      'Track every buyer, seller, and rental transaction from active listing through contract and closing.',
    whenToUse: 'Whenever a client is actively transacting, under contract, or preparing for closing.',
    steps: [
      'Click + New Deal to start a transaction and link the property listing and buyer/seller parties.',
      'Switch between Table and Board view; customize visible columns, card fields, and totals to fit your workflow.',
      'Open a deal to view Buyer & Seller parties side-by-side in Outline, track milestones, and apply closing checklists.',
    ],
    tips: [
      'Your Board view layout preferences save automatically for your account.',
      'Deals closing within 14 days automatically surface on your Dashboard.',
    ],
    relatedAppIds: ['operations-projects', 'transaction-desk', 'cma'],
    routePrefixes: ['/transactions/pipeline', '/transactions/'],
    path: '/transactions/pipeline',
  },
  {
    appId: 'cma',
    title: 'CMA',
    category: 'operations',
    summary:
      'Build Comparative Market Analyses to estimate property pricing and present comps to clients.',
    whenToUse: 'Before a listing appointment or when helping a buyer decide on an offer price.',
    steps: [
      'Enter the subject property address and basic beds, baths, and square footage.',
      'Add comparable recent sales and active listings to calculate a suggested price range.',
      'Review the summary and save or print the report for your client meeting.',
    ],
    tips: [
      'Once the seller signs, head straight to Projects to launch the listing workflow.',
    ],
    relatedAppIds: ['deals', 'operations-projects', 'mls'],
    routePrefixes: ['/transactions/cma'],
    path: '/transactions/cma',
  },
  {
    appId: 'brokerage-forms',
    title: 'Forms & Proposals',
    category: 'operations',
    summary:
      'Prepare and store NY Buyer Financial Information (BFI) forms, Buyer Pre-Qualification DTI analyses, Bills of Sale, and publishable Property Management Proposals.',
    whenToUse:
      'When qualifying a buyer, documenting an asset transfer, or sending a live 3-tier property management proposal to a building owner.',
    steps: [
      'Open Forms & Proposals and pick a template: NY BFI, Pre-Qual, Bill of Sale, or PAPM Proposal.',
      'Use Prefill from CRM Contacts or Listings to fill party and property fields in one click.',
      'From any saved BFI, click Pre-Qualify Buyer to auto-calculate 30% / 40% / 50% DTI scenarios and liquid cash-to-close coverage.',
      'For Management Proposals, keep private negotiation notes in Internal Notes (never shown to clients) and click Publish & Share Link when ready.',
    ],
    tips: [
      'Use Print / PDF on BFI, Bill of Sale, or Pre-Qualification for crisp Letter-size PDFs without browser sidebar clutter.',
      'Client tier confirmations submitted on a published proposal appear in the Client Confirmations tab and notify your team automatically.',
    ],
    relatedAppIds: ['deals', 'cma', 'transaction-desk'],
    routePrefixes: ['/forms'],
    path: '/forms',
  },
  {
    appId: 'transaction-desk',
    title: 'TransactionDesk',
    category: 'operations',
    summary:
      'Launch TransactionDesk for official NY real estate forms, disclosures, and e-signatures.',
    whenToUse: 'When drafting agreements, agency disclosures, contracts, or sending documents to sign.',
    steps: [
      'Launch TransactionDesk from here or from your Bookmarks bar.',
      'Prepare and send the required forms for client signature.',
      'Save the signed agreement reference back into your Deal or Project in Workspace.',
    ],
    tips: [
      'Keep your signed agreement date handy—entering it in Projects auto-calculates OneKey MLS Rule 302 deadlines.',
    ],
    relatedAppIds: ['deals', 'operations-projects'],
    routePrefixes: ['/transactions/desk'],
    path: '/transactions/desk',
    externalUrl: 'https://pr.transactiondesk.com/',
  },

  // — Listings & Keys —————————————————————————————————————
  {
    appId: 'mls',
    title: 'Listings',
    category: 'inventory',
    summary:
      'Browse brokerage and personal listings, filter by Active or Coming Soon, download flyers, and share property links.',
    whenToUse: 'To check live inventory, pull property facts for a client, or share a listing link.',
    steps: [
      'Switch between Brokerage Listings and My Listings, or filter by Active, Coming Soon, Under Contract, or Closed.',
      'Click any property card to view photos, floorplans, pricing calculators, and client-safe share links.',
      'Use Add to Deals or Start Project right from a listing to connect your workflow.',
    ],
    tips: [
      'Active and Coming Soon have separate filter buttons so you can spot pre-market listings fast.',
    ],
    relatedAppIds: ['inventory-admin', 'key-center', 'operations-projects'],
    routePrefixes: ['/listings', '/inventory/listings'],
    path: '/listings',
  },
  {
    appId: 'key-center',
    title: 'Key Center',
    category: 'inventory',
    summary:
      'Mobile-friendly property key checkout, return log, and office key cabinet tracker.',
    whenToUse: 'Every time you pick up or return a set of office keys for a showing or vendor visit.',
    steps: [
      'Open Key Center and search for the property address or key tag number.',
      'Tap Check Out when taking a key from the office cabinet.',
      'Tap Return as soon as the key is back so teammates always know who has it.',
    ],
    tips: [
      'Pin Key Center to your Dashboard for quick access from your phone before showings.',
    ],
    relatedAppIds: ['mls', 'openhouse-list'],
    routePrefixes: ['/inventory/keys'],
    path: '/inventory/keys',
    externalUrl: 'https://keys.primeamericany.com/',
  },
  {
    appId: 'inventory-admin',
    title: 'Inventory Admin',
    category: 'inventory',
    summary:
      'Central listing intake, photo/media upload, and broker listing approval backend.',
    whenToUse: 'When creating a new listing draft, uploading high-res media, or approving listings for brokerage display.',
    steps: [
      'Create or open a listing draft and complete the verified property details.',
      'Upload hero photos, floorplans, and supporting agreement documents to the listing vault.',
      'Submit for broker approval so the listing publishes cleanly to Workspace Listings and tours.',
    ],
    tips: [
      'Once approved, the listing photo automatically shows up as the thumbnail in Deals and Projects.',
    ],
    relatedAppIds: ['mls', 'operations-projects', 'onekey-portal'],
    routePrefixes: ['/inventory/admin'],
    path: '/inventory/admin',
    externalUrl: 'https://inventory.primeamericarealestate.com',
  },
  {
    appId: 'onekey-portal',
    title: 'OneKey MLS',
    category: 'inventory',
    summary:
      'Direct launch link to the OneKey MLS portal for regional MLS listing entry and search.',
    whenToUse: 'To submit exclusive listings within Rule 302 deadlines or search the regional MLS.',
    steps: [
      'Verify property facts and photos in Inventory Admin and your Project MLS Checklist first.',
      'Launch OneKey MLS and enter the listing before midnight on the day after the Listing Date.',
      'Record your MLS entry timestamp in Project Settings so the 24-hour exterior photo timer stays accurate.',
    ],
    tips: [
      'Check the MLS Checklist inside every Project for exact OneKey rules and official support links.',
    ],
    relatedAppIds: ['operations-projects', 'mls', 'bookmarks'],
    routePrefixes: ['/inventory/onekey'],
    path: '/inventory/onekey',
    externalUrl: 'https://onekey.clareity.net/layouts',
  },

  // — Marketing ———————————————————————————————————————————
  {
    appId: 'campaigns',
    title: 'Campaign Studio & Outreach',
    category: 'marketing',
    summary:
      'Build reusable email/SMS/social Campaign Packs and send personalized outreach rapidly.',
    whenToUse: 'To announce a new listing, invite clients to an open house, or run a targeted neighborhood outreach.',
    steps: [
      'Create a Campaign Pack with your message template, link, and media preview.',
      'Pick recipients from Address Book or CRM lists.',
      'Launch the Rapid-Send Runner to step through personalized sends quickly using your preferred channels.',
    ],
    tips: [
      'Configure your default email/WhatsApp/SMS send apps once in Settings → Outreach Protocols.',
    ],
    relatedAppIds: ['contacts-directory', 'brand-marketing-hub', 'openhouse-list'],
    routePrefixes: ['/marketing/campaigns', '/marketing/outreach'],
    path: '/marketing/campaigns',
  },
  {
    appId: 'openhouse-list',
    title: 'Open Houses',
    category: 'marketing',
    summary:
      'Schedule open house events, share digital sign-in sheets, and track visitor follow-ups.',
    whenToUse: 'Before hosting a weekend open house and right afterward to follow up with visitors.',
    steps: [
      'Create or view your scheduled open house event linked to an active listing.',
      'Display the QR code or tablet sign-in page at the door so visitors register cleanly.',
      'Review visitor sign-ins after the event and send warm follow-ups through CRM.',
    ],
    tips: [
      'Digital sign-ins eliminate unreadable handwriting and speed up Monday follow-up calls.',
    ],
    relatedAppIds: ['openhouse-admin', 'crm', 'mls'],
    routePrefixes: ['/marketing/openhouses'],
    path: '/marketing/openhouses',
  },
  {
    appId: 'openhouse-admin',
    title: 'Open House Admin',
    category: 'marketing',
    summary:
      'Manager administration portal for brokerage-wide open house events, flyers, and sign-in analytics.',
    whenToUse: 'For brokers and admins managing office-wide open house schedules and flyer templates.',
    steps: [
      'Launch Open House Admin to view all scheduled events across agents.',
      'Upload or approve event flyers and verify QR sign-in links.',
      'Review visitor logs and ensure leads are assigned properly.',
    ],
    tips: [
      'Uses the same clean admin layout as Inventory Admin and Key Center Admin.',
    ],
    relatedAppIds: ['openhouse-list', 'mls'],
    routePrefixes: ['/marketing/openhouse-admin'],
    path: '/marketing/openhouse-admin',
    externalUrl: 'https://openhouse.primeamericarealestate.com',
  },
  {
    appId: 'brand-marketing-hub',
    title: 'Brand & Marketing Hub',
    category: 'marketing',
    summary:
      'Official Prime America logos, colors, Canva flyer templates, and social media collateral.',
    whenToUse: 'Whenever you need compliant brokerage logos, print flyers, or social templates for a listing.',
    steps: [
      'Launch Brand Hub (signs you in automatically with your Workspace account).',
      'Pick a flyer, postcard, or social post template and customize it with your listing photos.',
      'Attach finished files to your listing Project for quick broker approval.',
    ],
    tips: [
      'Always use official Brand Hub logos to stay compliant with NY DOS advertising rules.',
    ],
    relatedAppIds: ['operations-projects', 'campaigns', 'license-law'],
    routePrefixes: ['/marketing/brand-marketing-hub'],
    path: '/marketing/brand-marketing-hub',
    externalUrl: '/api/sso/redirect?app=brand-hub&return_to=%2Fdashboard',
  },
  {
    appId: 'director',
    title: 'DIRECTOR.EXE',
    category: 'marketing',
    summary:
      'AI-powered real estate marketing assistant for listing descriptions, social captions, and outreach ideas.',
    whenToUse: 'When you want fast first drafts for listing copy, video scripts, or social campaigns.',
    steps: [
      'Enter the property highlights, neighborhood, and target audience.',
      'Generate listing descriptions, social post series, or email drafts.',
      'Review carefully for accuracy and fair-housing compliance before pasting into Projects or MLS.',
    ],
    tips: [
      'Always double-check square footage, taxes, and building rules against official records before publishing.',
    ],
    relatedAppIds: ['operations-projects', 'campaigns', 'brand-marketing-hub'],
    routePrefixes: ['/marketing/director'],
    path: '/marketing/director',
  },

  // — Resources & Compliance ——————————————————————————————
  {
    appId: 'bookmarks',
    title: 'Bookmarks & Portals',
    category: 'learning',
    summary:
      'Organized library of 100+ essential real estate portals, NY gov sites, marketing sites, and personal links.',
    whenToUse: 'Instead of hunting through messy Chrome bookmark folders for MLS, ACRIS, ZoLa, or marketing sites.',
    steps: [
      'Browse My Bookmarks for your personal daily links or switch to Brokerage Library for pre-loaded industry sites.',
      'Star your most-used links to pin them straight to your Dashboard Quick Links.',
      'Click Bulk Import to paste a list of URLs or import a Chrome bookmarks HTML file in seconds.',
    ],
    tips: [
      'Filter by collection (MLS, NY Gov & Title, Marketing Sites, Forms) to find tools fast.',
    ],
    relatedAppIds: ['dashboard', 'prime-america-kb', 'license-law'],
    routePrefixes: ['/resources/bookmarks'],
    path: '/resources/bookmarks',
  },
  {
    appId: 'prime-america-kb',
    title: 'Prime America KB',
    category: 'learning',
    summary:
      'The official brokerage Knowledge Base for SOPs, office procedures, compliance guides, and Q&A.',
    whenToUse: 'When you need official office policy, step-by-step brokerage SOPs, or answers to compliance questions.',
    steps: [
      'Search by keyword or filter by Space (Onboarding, Deals, Compliance, Marketing).',
      'Check the Start Here cards at the top for must-read guides tailored to your role.',
      'Use the Q&A tab to ask brokerage questions if an SOP does not cover your scenario.',
    ],
    tips: [
      'Quick Guides (this drawer) explain how to use each screen; Prime America KB holds official brokerage rules and policies.',
    ],
    relatedAppIds: ['license-law', 'bookmarks', 'academy'],
    routePrefixes: ['/resources/kb'],
    path: '/resources/kb',
  },
  {
    appId: 'license-law',
    title: 'License Law (NY 12-A)',
    category: 'learning',
    summary:
      'Quick reference for NY Real Estate Article 12-A, advertising rules, agency disclosure, and eAccessNY.',
    whenToUse: 'Whenever you need to check NY DOS advertising rules, supervision standards, or license renewal links.',
    steps: [
      'Browse the topic sections for advertising checklists, agency disclosures, and fair housing rules.',
      'Click official NY DOS and eAccessNY links to verify or renew your license.',
    ],
    tips: [
      'Bookmark your NY DOS advertising checklist so every flyer and social post passes broker review on the first try.',
    ],
    relatedAppIds: ['prime-america-kb', 'academy', 'hr-roster'],
    routePrefixes: ['/learning/license-law'],
    path: '/learning/license-law',
  },
  {
    appId: 'academy',
    title: 'NYCE Academy',
    category: 'learning',
    summary:
      'Real estate continuing education, licensing prep, coaching, and Brick-by-Brick mentorship.',
    whenToUse: 'To complete CE renewal credits, Day-1 agent orientation, or broker training modules.',
    steps: [
      'Launch NYCE Academy to access courses, coaching schedules, and mentorship replays.',
      'Track your Day-1 orientation completion alongside your Brokerage Onboarding progress on the Dashboard.',
    ],
    tips: [
      'Check your NY DOS license expiration date in Team & HR well ahead of your CE deadline.',
    ],
    relatedAppIds: ['license-law', 'prime-america-kb'],
    routePrefixes: ['/learning/academy', '/learning/broker'],
    path: '/learning/academy',
    externalUrl: 'https://nyceacademy.com/',
  },
  {
    appId: 'broker-course',
    title: 'Broker License',
    category: 'learning',
    summary:
      'Broker license coursework and exam prep resources through NYCE Academy.',
    whenToUse: 'When preparing for your NY Real Estate Broker license upgrade.',
    steps: [
      'Review NY broker experience and education requirements in License Law.',
      'Launch NYCE Academy to enroll in broker prep courses.',
    ],
    tips: [
      'Keep records of your closed transactions in Deals for broker experience verification.',
    ],
    relatedAppIds: ['academy', 'license-law'],
    routePrefixes: ['/learning/broker'],
    path: '/learning/broker',
    externalUrl: 'https://nyceacademy.com/',
  },

  // — Brokerage & HR ——————————————————————————————————————
  {
    appId: 'hr-roster',
    title: 'Team & HR',
    category: 'hr',
    summary:
      'Office roster, recruiting pipeline, new-agent onboarding/offboarding checklists, and NY DOS license sync.',
    whenToUse: 'To invite new agents, track onboarding progress, check license expirations, or manage teams.',
    steps: [
      'Use the Roster tab to view active agents, click exception pills (like Stuck onboarding >7 days), and update profiles.',
      'Use Recruiting & Invites to bring new agents in—accepting automatically starts their 9-step brokerage onboarding.',
      'Run NY DOS License Sync periodically to verify active license numbers and expiration dates.',
    ],
    tips: [
      'New agents can now see their own Brokerage Onboarding progress right on their Dashboard Getting Started card.',
    ],
    relatedAppIds: ['executive-scorecard', 'operations-projects'],
    routePrefixes: ['/hr'],
    path: '/hr',
  },
  {
    appId: 'executive-scorecard',
    title: 'Executive Scorecard',
    category: 'hr',
    summary:
      'Principal & CEO KPI scorecard, quarterly NY 12-A compliance audits, and locked leadership review packs.',
    whenToUse: 'Weekly or quarterly to review brokerage production, compliance health, and leadership goals.',
    steps: [
      'Review headline brokerage KPIs and quarterly compliance audit scores.',
      'Drill into any red or amber metric to identify deals, licenses, or onboarding tasks needing action.',
      'Lock and export quarterly review packs for brokerage records.',
    ],
    tips: [
      'Pair Executive Scorecard with Projects → Needs Review for fast weekly broker oversight.',
    ],
    relatedAppIds: ['hr-roster', 'deals', 'operations-projects'],
    routePrefixes: ['/executive'],
    path: '/executive',
  },
  {
    appId: 'tenant-management',
    title: 'Tenant Management',
    category: 'hr',
    summary:
      'Super-admin management for brokerage tenants, custom hostnames, and workspace user access.',
    whenToUse: 'When provisioning a new office/tenant, managing custom domains, or adjusting admin access.',
    steps: [
      'Select a tenant organization to inspect active users, hostnames, and module permissions.',
      'Manage user roles and verify custom domain bindings safely.',
    ],
    tips: [
      'Always verify role permissions after changing a member between assistant, agent, and broker.',
    ],
    relatedAppIds: ['hr-roster', 'settings'],
    routePrefixes: ['/user-management'],
    path: '/user-management',
  },
  {
    appId: 'director-admin',
    title: 'DIRECTOR Admin',
    category: 'hr',
    summary:
      'Configure AI models, monthly usage quotas, and brokerage brand prompts for DIRECTOR.EXE.',
    whenToUse: 'When adjusting team AI budgets, default models, or compliance guardrails.',
    steps: [
      'Review monthly quota usage and active model configuration.',
      'Update default tenant prompt guidelines to match brokerage voice and NY advertising rules.',
    ],
    tips: [
      'Test prompt updates inside DIRECTOR.EXE before rolling them out office-wide.',
    ],
    relatedAppIds: ['director', 'hr-roster'],
    routePrefixes: ['/admin/director'],
    path: '/admin/director',
  },
]

export const APP_GUIDE_MAP: Record<string, AppGuide> = Object.fromEntries(
  APP_GUIDES.map((g) => [g.appId, g]),
)

export function getAppGuide(appId: string): AppGuide | undefined {
  return APP_GUIDE_MAP[appId]
}

export function findGuideForPath(pathname: string): AppGuide {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/'

  // Match category hub routes directly to the first guide in that category or apps-hub
  const catMatch = clean.match(/^\/workspace\/([^/]+)$/)
  if (catMatch) {
    const catId = catMatch[1] as WorkspaceCategoryMeta['id']
    const workflow = CATEGORY_WORKFLOWS[catId]
    if (workflow && APP_GUIDE_MAP[workflow.steps[0].appId]) {
      return APP_GUIDE_MAP[workflow.steps[0].appId]
    }
  }

  // Prefer the longest matching route prefix so /transactions/cma wins over /transactions/
  let best: { guide: AppGuide; len: number } | null = null
  for (const guide of APP_GUIDES) {
    for (const prefix of guide.routePrefixes) {
      const normalizedPrefix = prefix.replace(/\/+$/, '') || '/'
      const matched =
        normalizedPrefix === '/'
          ? clean === '/'
          : clean === normalizedPrefix || clean.startsWith(`${normalizedPrefix}/`)
      if (matched && (!best || normalizedPrefix.length > best.len)) {
        best = { guide, len: normalizedPrefix.length }
      }
    }
  }
  return best?.guide || APP_GUIDE_MAP.dashboard
}
