// ClearPath Support Playbook (Draft v2, Dec 19 2026) turned into starter data:
// owners, categories with routing and "what to collect", routing board, and reply templates.
// Fixed ids so the laptop and the phone merge this data instead of doubling it.
const PLAYBOOK = {
  version: 2,
  owners: [
    { id: 'own-jacob', name: 'Jacob', role: 'Sales & Marketing, plus billing, refunds and legal' },
    { id: 'own-austin', name: 'Austin', role: 'Operations' },
    { id: 'own-rise-a2p', name: 'Rise A2P specialist', role: 'Texting carrier registration (#rise-online-a2p)' },
    { id: 'own-rise-am', name: 'Rise account managers', role: 'Rise ads clients and Rise-run HighLevel setups' },
    { id: 'own-rise-sales', name: 'Rise sales', role: 'Prospects asking to hire Rise for ads' }
  ],
  // group: Operations | Sales & Marketing | Other. owners: routing. also: second owner to tag.
  categories: [
    { name: 'Homepage, Scorecard & numbers', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin with the exact screen and numbers',
      collect: ['Exact screen', 'Number shown', 'Number they expected', 'Recent edits they made'],
      tip: 'If it is a pricing or business strategy question rather than a bug, set Type to Coaching for Austin.' },
    { name: 'Pricing Blueprint & tools', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin',
      collect: ['Equipment inputs checked', 'Crew inputs checked', 'Overhead inputs checked', 'What froze or which total is missing', 'Phone or computer, and which browser'] },
    { name: 'Quotes', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin with a screenshot',
      collect: ['Screenshot or quick screen share', 'Which quote, and what looks off'] },
    { name: 'Clients', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin with a screenshot',
      collect: ['Screenshot or quick screen share', 'Which client record'] },
    { name: 'Invoices & payments', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin with a screenshot',
      collect: ['Screenshot or quick screen share', 'Which invoice'] },
    { name: 'Job scheduling, costing & production rates', group: 'Operations', owners: ['Austin'], followUp: 'Log for Austin with a screenshot',
      collect: ['Screenshot or quick screen share', 'Which job, and what looks off'] },
    { name: 'Jobber CSV import', group: 'Operations', owners: ['Austin'], followUp: 'Collect the CSV exports and send to Austin',
      collect: ['Clients CSV', 'Quotes CSV', 'Jobs CSV', 'Invoices CSV'],
      tip: 'Route bulk Jobber imports to Operations until self-serve Account upload is live.' },
    { name: 'Messages & Sales Assistant', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Log the bug for Jacob and give a workaround',
      collect: ['Exact text or action', 'What happened', 'Screenshot or quick call', 'Workaround given'] },
    { name: 'Pipeline & calling', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Log the bug for Jacob and give a workaround',
      collect: ['Exact action', 'What happened', 'Screenshot or quick call', 'Workaround given'] },
    { name: 'Texting & A2P registration', group: 'Sales & Marketing', owners: ['Jacob', 'Rise A2P specialist'], followUp: 'Post "<Business> is ready for A2P <phone>" in #rise-online-a2p with the EIN letter',
      collect: ['IRS EIN letter received (CP 575 or 147C)', 'Legal name, EIN and address match word for word (including "LLC")', 'Website has Privacy, Terms and SMS consent wording', 'Warned them carriers may text a real verification code', 'Told them calls work but texts wait for approval (2 to 5 days)', 'After approval: number linked to the campaign'],
      tip: 'Do not type the EIN itself into the app. No EIN? Toll-free verification is the fallback.' },
    { name: 'HighLevel / CRM connection', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Escalate to Jacob with setup type and attempts',
      collect: ['Setup confirmed (Rise sub-account, own HighLevel, or own agency)', 'How many times they tried to connect', 'When they tried'],
      tip: 'Moving someone onto a free Rise HighLevel sub-account needs Jacob\'s sign-off.' },
    { name: 'Marketing suite, ads, website & social', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Send step-by-step instructions or offer a 10-minute screen share',
      collect: ['Which tool (ads, website, social posting, other)', 'What they tried', 'Screenshot'] },
    { name: 'Video Studio', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Log for Jacob with video details',
      collect: ['Video name', 'Rough upload time', 'Exact timestamp of the problem'] },
    { name: 'Billing, cancellation & plan changes', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Pass to Jacob. Promise no outcome or date.',
      collect: ['Confirmed who they are', 'What they want (cancel, refund, plan change, discount)'],
      tip: 'Plans: Founding $499/month, Yearly Pro $3,000/year. Never quote a price you aren\'t sure of.' },
    { name: 'Legal or unsubscribe complaint', group: 'Sales & Marketing', owners: ['Jacob'], followUp: 'Pass to Jacob right away',
      collect: ['Their exact words', 'Confirmed who they are'] },
    { name: 'Touches both sides', group: 'Other', owners: ['Jacob', 'Austin'], followUp: 'Tag Jacob and Austin and note which part is whose',
      collect: ['Which part is Sales & Marketing (Jacob)', 'Which part is Operations (Austin)'],
      tip: 'Example: a lead from the pipeline not showing up right in Quotes or Scorecard.' },
    { name: 'How-to question', group: 'Other', owners: [], followUp: 'Send the right guide video (landclearing.io/guides)',
      collect: ['Guide video sent'] },
    { name: 'Rise ads client question', group: 'Other', owners: ['Rise account managers'], followUp: 'Hand to the Rise account managers' },
    { name: 'Product feedback / confusing UX', group: 'Other', owners: [], followUp: 'Post 1 to 2 lines in the customer\'s words in #clearpath-support and tag the owner',
      collect: ['Their words, quoted', 'What took too many steps'],
      tip: 'If a customer is confused, assume the product should be simpler. Tag Jacob for Sales & Marketing, Austin for Operations.' },
    { name: 'Not support', group: 'Other', owners: [], followUp: 'Checkout abandoned → sales follow-up. Prospects → Rise sales. Internal, vendor or bank → not a ticket.' }
  ],
  setups: ['Not checked yet', 'Rise sub-account', 'Own HighLevel account', 'Own HighLevel agency', 'ClearPath only'],
  plans: ['Unknown', 'Founding ($499/month)', 'Yearly Pro ($3,000/year)'],
  // Words the playbook says never to use with customers, and fluff to drop.
  jargon: ['database', 'row', 'sql', 'deploy', 'bug ticket', 'cache', 'api', 'backend', 'migration', 'flag', 'tier', 'webhook'],
  fluff: ['hope this email finds you well', 'let me know if you have any other questions'],
  templates: [
    { id: 'tpl-ack', title: 'Got it, looking into it', category: '', subject: 'Re: your ClearPath question',
      body: 'Hey {first name},\n\nGot it. I\'m looking into this now and I\'ll get back to you by {day and time}.\n\n{my name}' },
    { id: 'tpl-howto', title: 'How-to with guide video', category: 'How-to question', subject: 'How to {task}',
      body: 'Hey {first name},\n\nHere\'s a short video that shows how to {task}: {guide link}\n\nYou can also find it at the top of the {page} page in ClearPath.\n\n{my name}' },
    { id: 'tpl-call', title: 'Book a quick call', category: '', subject: 'Quick call',
      body: 'Hey {first name},\n\nYes, let\'s get on a call. I can do {day} between {time window} {time zone}. Does that work?\n\nI\'ll have you share your screen so I can see what you\'re seeing.\n\n{my name}' },
    { id: 'tpl-bug', title: 'Problem logged, with a workaround', category: '', subject: 'Re: {issue}',
      body: 'Hey {first name},\n\nThanks for sending this. You\'re right, {what is wrong}. That one\'s on us, not you.\n\nWe\'re fixing it. Until then, you can {workaround}.\n\nI\'ll email you as soon as it\'s working.\n\n{my name}' },
    { id: 'tpl-fixed', title: 'Fixed and live (only after you checked it)', category: '', subject: 'Fixed: {issue}',
      body: 'Hey {first name},\n\nIt\'s fixed. {what we changed and what they\'ll see now}.\n\nRefresh the {page} page and you\'ll see it.\n\n{my name}' },
    { id: 'tpl-billing', title: 'Billing or cancellation received', category: 'Billing, cancellation & plan changes', subject: 'Re: your account',
      body: 'Hey {first name},\n\nGot it. I\'ve passed your request to {cancel / change your plan / look at the charge} to Jacob, who handles billing. He\'ll get back to you directly.\n\n{my name}' },
    { id: 'tpl-a2p', title: 'Texting setup (A2P) paperwork', category: 'Texting & A2P registration', subject: 'Getting your texting number approved',
      body: 'Hey {first name},\n\nBefore texts can go out from your number, the phone carriers have to approve it. It takes 2 to 5 days. Calls work in the meantime.\n\nTo start, I need two things:\n1. A photo or PDF of your IRS EIN letter (CP 575 or 147C). Please email it. Don\'t read the number out over the phone.\n2. A link to your website. It needs a Privacy page, Terms page, and text-message consent wording.\n\nThe carriers may text you a verification code. That one\'s real, so go ahead and answer it.\n\n{my name}' },
    { id: 'tpl-ghl', title: 'Which HighLevel setup do you have?', category: 'HighLevel / CRM connection', subject: 'Quick question about your setup',
      body: 'Hey {first name},\n\nQuick question so I give you the right steps: does Rise run your HighLevel account, do you have your own HighLevel account, or do you run your own HighLevel agency?\n\n{my name}' },
    { id: 'tpl-numbers', title: 'Numbers look wrong: need details', category: 'Homepage, Scorecard & numbers', subject: 'Re: your numbers',
      body: 'Hey {first name},\n\nLet\'s get this sorted. Can you send me:\n1. A screenshot of the screen\n2. The number you expected to see\n3. Anything you changed recently\n\nOr we can jump on a quick call and you can show me.\n\n{my name}' },
    { id: 'tpl-aftercall', title: 'After-call follow-up', category: '', subject: 'From our call today',
      body: 'Hey {first name},\n\nThanks for the call. Here\'s where we landed:\n\nDone: {what we fixed}\nNext: {what happens next}, and {Jacob or Austin} will {action} by {date}.\n\nThis video covers what we went over: {guide link}\n\n{my name}' }
  ],
  actions: [
    { id: 'act-austin', label: 'Log for Austin (screenshot / screen share)', from: 'Austin' },
    { id: 'act-jacob', label: 'Log for Jacob + give a workaround', from: 'Jacob' },
    { id: 'act-a2p', label: 'Post in #rise-online-a2p with EIN letter', from: 'Rise A2P specialist' },
    { id: 'act-guide', label: 'Send the guide video', from: 'How-to question' }
  ]
};

// Routing board: Operations requests on the left flow to Austin, Sales & Marketing requests on
// the right flow to Jacob, and the odd ones out sit along the bottom.
PLAYBOOK.board = (() => {
  const nodes = [], edges = [];
  const id = s => 'pb-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const pos = {
    'Touches both sides': [505, 40],
    'How-to question': [40, 640], 'Rise ads client question': [330, 640], 'Product feedback / confusing UX': [680, 640], 'Not support': [1000, 640]
  };
  let ops = 0, sm = 0;
  for (const c of PLAYBOOK.categories) {
    const xy = pos[c.name] || (c.group === 'Operations' ? [40, 40 + 75 * ops++] : [1000, 40 + 70 * sm++]);
    nodes.push({ id: id('r-' + c.name), type: 'request', label: c.name, x: xy[0], y: xy[1] });
  }
  const owners = { Austin: [330, 250], Jacob: [680, 250], 'Rise A2P specialist': [1290, 180], 'Rise account managers': [330, 740], 'Rise sales': [1000, 740] };
  for (const [name, [x, y]] of Object.entries(owners)) nodes.push({ id: id('o-' + name), type: 'owner', label: name, x, y });
  for (const c of PLAYBOOK.categories) for (const o of c.owners) edges.push({ id: id('e-' + c.name + '-' + o), from: id('r-' + c.name), to: id('o-' + o), label: '' });
  const acts = { 'act-austin': [330, 350], 'act-jacob': [680, 350], 'act-a2p': [1290, 270], 'act-guide': [40, 740] };
  for (const a of PLAYBOOK.actions) {
    nodes.push({ id: a.id, type: 'action', label: a.label, x: acts[a.id][0], y: acts[a.id][1] });
    const from = nodes.find(x => x.label === a.from);
    if (from) edges.push({ id: id('e-' + a.id), from: from.id, to: a.id, label: '' });
  }
  nodes.push({ id: 'pb-note', type: 'note', label: 'Billing & legal always go to Jacob', x: 680, y: 740 });
  return { id: 'main', nodes, edges };
})();
window.PLAYBOOK = PLAYBOOK;
