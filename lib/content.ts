export const FAQ: { q: string; a: string }[] = [
  {
    q: "Where does the money for rewards come from?",
    a: "Only from advertisers. A brand deposits USDT, our team checks the transfer on-chain, and the brand then moves part of that balance into a campaign. The campaign budget is held in escrow and every verified view draws one cost-per-view (CPV) from it. Nothing is paid out of new sign-ups, plan purchases or other viewers' money.",
  },
  {
    q: "How is one view's payment split?",
    a: "By default 50% of the CPV goes to the viewer, 5% to the person who invited them, 2% to the person who invited that person, and the rest to ViewProof to pay for review, support and payouts. If nobody invited you, those referral shares stay with the platform. The split is shown on the receipt for every view and written to the ledger.",
  },
  {
    q: "Do I have to buy anything to earn?",
    a: "No. The free plan gives you 10 views a day with a 5% withdrawal fee. Paid plans add daily slots and lower the fee for 30 days. They are priced so that they only make sense if enough campaigns are live for you to fill the extra slots — the Plans page shows that arithmetic with today's campaigns before you decide.",
  },
  {
    q: "What makes a view count?",
    a: "The ad timer runs only while the ad is visible in your tab. You need at least 75% of the ad's length on screen, the session has to finish within two minutes of the ad's length, and the tab can be hidden for no more than a quarter of the time. One ad at a time per account.",
  },
  {
    q: "Why are rewards pending for 48 hours?",
    a: "That window lets us catch scripted viewing, shared devices and duplicate identities before money becomes withdrawable. If a view is confirmed as fraudulent, its reward goes back to the advertiser who paid for it.",
  },
  {
    q: "Why do I need to verify my identity?",
    a: "One person, one account. Verification happens once before your first withdrawal. We keep only the last four characters and a one-way fingerprint of your document number, which lets us spot a document used twice without storing the number itself.",
  },
  {
    q: "How do referral earnings work?",
    a: "Share your code. When someone you invited completes a verified view, you get 5% of that view's CPV; when someone they invited does, you get 2%. There are no bonuses for sign-ups, deposits or plan purchases, and only two levels.",
  },
  {
    q: "What stops ViewProof owing more than it holds?",
    a: "Every balance is a line in a double-entry ledger whose entries are chained with SHA-256 hashes, so a changed entry breaks the chain. Admins can re-verify the whole ledger at any time, and a circuit breaker refuses any payout that the USDT we hold can't cover.",
  },
];
