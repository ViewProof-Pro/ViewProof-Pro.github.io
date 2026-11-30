import Link from "next/link";
export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <h1 className="text-3xl font-bold">Nothing at this address</h1>
      <p className="mt-2 text-ink-soft">The page may have moved. Start again from the home page.</p>
      <Link href="/" className="btn btn-ink mt-6">Go home</Link>
    </div>
  );
}
