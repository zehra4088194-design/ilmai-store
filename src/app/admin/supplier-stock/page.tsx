import { requireAdmin } from "@/lib/auth/admin";
import { stockControls } from "@/services/SupplierStockService";
import SupplierControls from "./SupplierControls";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requireAdmin();
  const settings = await stockControls().catch(() => null);
  return (
    <main className="mx-auto max-w-5xl p-6 lg:p-10">
      <p className="text-xs font-bold uppercase tracking-[.18em] text-teal-800">
        Inventory
      </p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
        Supplier stock
      </h1>
      <p className="my-5 max-w-2xl leading-relaxed text-slate-600">
        Scheduled checks run every 15 minutes. Auto Hide only hides confirmed
        sold-out listings. Restocks restore visibility without publishing a
        draft or changing your covers and prices.
      </p>
      {!settings ? (
        <p role="alert" className="rounded-xl bg-amber-50 p-5 text-amber-950">
          Stock settings unavailable. Check the supplier availability migration
          and server connection.
        </p>
      ) : (
        <div className="grid gap-5">
          {settings.map((c) => (
            <SupplierControls key={c.provider} config={c} />
          ))}
        </div>
      )}
    </main>
  );
}
