import { PageHead } from "@/components/ui";

export default function Privacy() {
  return (
    <article className="max-w-3xl">
      <PageHead title="Privacy" lead="What this demo stores, where, and why." />
      <div className="space-y-6 leading-relaxed text-ink-soft">
        <section><h2 className="mb-2 text-xl font-semibold text-ink">What we store</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Account details you enter: name, username, email, phone and an optional profile picture.</li>
            <li>A salted PBKDF2 hash of your password, never the password itself.</li>
            <li>For identity checks: legal name, country, document type, the last four characters of the document number and a one-way fingerprint used only to spot a document used twice.</li>
            <li>View sessions, rewards, withdrawals and the hash-chained ledger.</li>
            <li>A coarse device fingerprint used to detect duplicate accounts.</li>
          </ul></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">Where it lives</h2>
          <p>Depending on how this site is deployed, data is kept in your browser&apos;s local storage or in a shared database. Because this is a static demo, the shared database can be read by anyone technically skilled: don&apos;t enter real personal data or reuse a real password.</p></section>
        <section><h2 className="mb-2 text-xl font-semibold text-ink">Your choices</h2>
          <p>You can change your profile, picture and password at any time from Account, sign out of every device, and clear your notifications. Theme preference is stored only in your browser.</p></section>
      </div>
    </article>
  );
}
