export interface WorkflowStepAction {
  id: string
  title: string
  description: string
  ctaLabel: string
  href?: string
  externalUrl?: string
  appId?: string
}

export interface RealEstateWorkflow {
  id: string
  title: string
  subtitle: string
  badge: string
  accentColor: string
  estimatedMinutes: number
  roles?: string[]
  steps: WorkflowStepAction[]
}

export const REAL_ESTATE_WORKFLOWS: RealEstateWorkflow[] = [
  {
    id: 'launch-listing',
    title: 'Launch a New Listing',
    subtitle: 'Go from signed exclusive agreement to MLS & 21-day marketing launch.',
    badge: 'Seller',
    accentColor: '#10B981',
    estimatedMinutes: 15,
    steps: [
      {
        id: 'cma',
        title: 'Confirm pricing & comps',
        description: 'Review comparable sales and pricing strategy in CMA.',
        ctaLabel: 'Open CMA',
        href: '/transactions/cma',
        appId: 'cma',
      },
      {
        id: 'inventory',
        title: 'Create listing draft & upload media',
        description: 'Enter verified property facts, floorplans, and photos in Inventory Admin.',
        ctaLabel: 'Inventory Admin',
        externalUrl: 'https://inventory.primeamericarealestate.com',
        appId: 'inventory-admin',
      },
      {
        id: 'project',
        title: 'Start your listing Project',
        description: 'Auto-builds your 5-item OneKey MLS checklist and 21-day social post schedule.',
        ctaLabel: 'Start Project',
        href: '/operations',
        appId: 'operations-projects',
      },
      {
        id: 'brand-hub',
        title: 'Create flyer & social templates',
        description: 'Grab compliant Prime America flyer and social designs in Brand Hub.',
        ctaLabel: 'Brand Hub',
        externalUrl: '/api/sso/redirect?app=brand-hub&return_to=%2Fdashboard',
        appId: 'brand-marketing-hub',
      },
      {
        id: 'open-house',
        title: 'Schedule launch Open House',
        description: 'Create your weekend event and QR visitor sign-in sheet.',
        ctaLabel: 'Open Houses',
        href: '/marketing/openhouses',
        appId: 'openhouse-list',
      },
    ],
  },
  {
    id: 'onboard-buyer',
    title: 'Onboard a New Buyer',
    subtitle: 'Capture buyer criteria, share vetted partners, and track the deal.',
    badge: 'Buyer',
    accentColor: '#2563EB',
    estimatedMinutes: 10,
    steps: [
      {
        id: 'crm-add',
        title: 'Add buyer & set next follow-up',
        description: 'Record budget, target neighborhoods, and schedule your next touchpoint.',
        ctaLabel: 'Open CRM',
        href: '/marketing/crm',
        appId: 'crm',
      },
      {
        id: 'listings',
        title: 'Browse Active & Coming Soon listings',
        description: 'Filter live and pre-market brokerage inventory to share right away.',
        ctaLabel: 'View Listings',
        href: '/listings',
        appId: 'mls',
      },
      {
        id: 'network-intro',
        title: 'Share preferred lender & attorney',
        description: 'Send a client-ready referral card from your Network.',
        ctaLabel: 'Open Network',
        href: '/network',
        appId: 'network',
      },
      {
        id: 'deal',
        title: 'Open a buyer Deal when ready',
        description: 'Track offers, contract dates, and closing milestones in Deals.',
        ctaLabel: 'Open Deals',
        href: '/transactions/pipeline',
        appId: 'deals',
      },
    ],
  },
  {
    id: 'host-open-house',
    title: 'Host an Open House',
    subtitle: 'Prepare compliant signage, check out keys, and follow up fast.',
    badge: 'Marketing',
    accentColor: '#EC4899',
    estimatedMinutes: 10,
    steps: [
      {
        id: 'flyer',
        title: 'Download or customize event flyer',
        description: 'Use an official Prime America flyer template from Brand Hub.',
        ctaLabel: 'Brand Hub',
        externalUrl: '/api/sso/redirect?app=brand-hub&return_to=%2Fdashboard',
        appId: 'brand-marketing-hub',
      },
      {
        id: 'event',
        title: 'Set up digital QR sign-in',
        description: 'Confirm your open house date, time, and tablet/QR check-in page.',
        ctaLabel: 'Open Houses',
        href: '/marketing/openhouses',
        appId: 'openhouse-list',
      },
      {
        id: 'keys',
        title: 'Check out property keys',
        description: 'Log key pickup in Key Center before heading to the property.',
        ctaLabel: 'Key Center',
        externalUrl: 'https://keys.primeamericany.com/',
        appId: 'key-center',
      },
      {
        id: 'followup',
        title: 'Send same-day visitor follow-up',
        description: 'Launch a quick thank-you message via Campaign Studio or CRM.',
        ctaLabel: 'Campaign Studio',
        href: '/marketing/campaigns',
        appId: 'campaigns',
      },
    ],
  },
  {
    id: 'contract-to-closing',
    title: 'Contract to Closing',
    subtitle: 'Keep milestones, forms, board packages, and key returns on track.',
    badge: 'Closing',
    accentColor: '#0EA5E9',
    estimatedMinutes: 12,
    steps: [
      {
        id: 'deal-outline',
        title: 'Verify Buyer & Seller parties and dates',
        description: 'Confirm escrow, inspection, appraisal, and target closing in Deal Outline.',
        ctaLabel: 'Open Deals',
        href: '/transactions/pipeline',
        appId: 'deals',
      },
      {
        id: 'forms',
        title: 'Send disclosures & forms for signature',
        description: 'Prepare NY forms and e-signatures in TransactionDesk.',
        ctaLabel: 'TransactionDesk',
        externalUrl: 'https://pr.transactiondesk.com/',
        appId: 'transaction-desk',
      },
      {
        id: 'closing-tasks',
        title: 'Apply Under Contract & Closing tasks',
        description: 'Add board package and walkthrough tasks inside your listing Project.',
        ctaLabel: 'Open Projects',
        href: '/operations',
        appId: 'operations-projects',
      },
      {
        id: 'return-keys',
        title: 'Return office keys & archive',
        description: 'Log key return in Key Center and mark the Deal closed.',
        ctaLabel: 'Key Center',
        externalUrl: 'https://keys.primeamericany.com/',
        appId: 'key-center',
      },
    ],
  },
  {
    id: 'marketing-outreach',
    title: 'Run a Marketing Outreach',
    subtitle: 'Clean your list, draft sharp copy, and send multi-channel outreach.',
    badge: 'Outreach',
    accentColor: '#8B5CF6',
    estimatedMinutes: 10,
    steps: [
      {
        id: 'list',
        title: 'Filter & clean your audience',
        description: 'Use Has email / Has phone filters in Address Book to pick clean recipients.',
        ctaLabel: 'Address Book',
        href: '/contacts',
        appId: 'contacts-directory',
      },
      {
        id: 'draft',
        title: 'Draft message copy & captions',
        description: 'Generate email, text, or social drafts quickly in DIRECTOR.EXE.',
        ctaLabel: 'DIRECTOR.EXE',
        href: '/marketing/director',
        appId: 'director',
      },
      {
        id: 'send',
        title: 'Launch your Campaign Pack',
        description: 'Use Campaign Studio Rapid-Send Runner to deliver outreach cleanly.',
        ctaLabel: 'Campaign Studio',
        href: '/marketing/campaigns',
        appId: 'campaigns',
      },
    ],
  },
  {
    id: 'onboard-agent',
    title: 'Onboard a New Agent',
    subtitle: 'Invite a new agent, sync NY DOS licensing, and share Day-1 guides.',
    badge: 'Brokerage',
    accentColor: '#F59E0B',
    estimatedMinutes: 8,
    roles: ['admin', 'broker'],
    steps: [
      {
        id: 'hr-invite',
        title: 'Send Workspace invite in Team & HR',
        description: 'Accepting automatically configures their office, team, and 9-step onboarding.',
        ctaLabel: 'Team & HR',
        href: '/hr',
        appId: 'hr-roster',
      },
      {
        id: 'dos-sync',
        title: 'Verify NY DOS license sync',
        description: 'Confirm active license status and expiration date on the office roster.',
        ctaLabel: 'Open Roster',
        href: '/hr',
        appId: 'hr-roster',
      },
      {
        id: 'kb-sops',
        title: 'Share Prime America KB & NYCE Academy',
        description: 'Direct the agent to Day-1 SOPs in Knowledge Base and orientation training.',
        ctaLabel: 'Open KB',
        href: '/resources/kb',
        appId: 'prime-america-kb',
      },
    ],
  },
]

export function getWorkflowsForRole(role?: string | null): RealEstateWorkflow[] {
  return REAL_ESTATE_WORKFLOWS.filter(
    (wf) => !wf.roles || (role ? wf.roles.includes(role) : false),
  )
}
