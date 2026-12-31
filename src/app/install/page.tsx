import { StoreHeader } from "@/components/store/store-header";
import { StoreMark } from "@/components/store/brand";
import Link from "next/link";

export default function InstallPage() {
  return (
    <main className="store-shell min-h-screen">
      <StoreHeader />
      <section className="mx-auto max-w-xl px-6 pb-32 pt-10 sm:pt-20">
        <div className="mb-6"><StoreMark size={64} /></div>
        <h1 className="text-4xl font-bold tracking-tight">
          IlmAI Store on your phone
        </h1>
        <p className="my-5 text-slate-600">
          Open the store from your home screen. Connect to the internet to shop
          and track orders.
        </p>
        <div className="install-guide space-y-5 rounded-3xl bg-white p-6 shadow-sm">
          <div>
            <h2 className="font-semibold">iPhone or iPad</h2>
            <p>
              Open this page in Safari. Tap Share, choose Add to Home Screen,
              turn on Open as Web App if shown, then tap Add.
            </p>
          </div>
          <div>
            <h2 className="font-semibold">Android</h2>
            <p>
              In Chrome, open the three-dot menu and choose Add to Home screen,
              then Install.
            </p>
          </div>
        </div>
        <Link
          className="mt-6 inline-block font-semibold text-blue-700"
          href="/store"
        >
          Continue shopping →
        </Link>
      </section>
    </main>
  );
}
