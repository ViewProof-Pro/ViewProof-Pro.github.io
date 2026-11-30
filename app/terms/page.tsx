import { PageHead } from "@/components/ui";

export default function Terms() {
  return (
    <article className="max-w-3xl">
      <PageHead title="Terms of use" lead="Plain-language rules for using this ViewProof demo." />
      <div className="space-y-6 leading-relaxed text-ink-soft">
        <section><h2 className="mb-2 text-xl font-semibold text-ink">This is a demonstration</h2>
          <p>ViewProof shows how an advertiser-funded rewards platform works. No real USDT is moved, deposit addresses are placeholders, and balances have no cash value. Don&apos;t send real funds to any address shown here.</p></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">One person, one account</h2>
          <p>Create one viewer account per person. Scripts, bots, shared devices used to farm views, and duplicate identities break the rules. Rewards from such activity are voided and returned to the advertiser who paid for them, and the account may be suspended.</p></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">How views count</h2>
          <p>A view counts when the ad is on screen for at least 75% of its length, the tab is hidden for no more than a quarter of the time, and the session finishes in time. Rewards stay pending for the review window before they can be withdrawn.</p></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">Advertisers</h2>
          <p>Campaigns must be lawful, accurate and link to an https:// page you control. We can reject or stop a campaign; unused escrow is always returned to your ad balance.</p></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">No guarantees</h2>
          <p>Earnings depend on live campaigns and are never guaranteed. The service is provided as-is, without warranty.</p></section>
      </div>
    </article>
  );
}
