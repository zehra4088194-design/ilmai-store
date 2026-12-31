import { StoreBrand } from "@/components/store/brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChooseAccountForm } from "./choose-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AccountRoleService, safeStorePath } from "@/services/AccountRoleService";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ redirect?: string }>;

export default async function ChooseAccountPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const redirectTo = safeStorePath(params.redirect);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const back = `/choose-account?redirect=${encodeURIComponent(redirectTo)}`;
    redirect(`/login?redirect=${encodeURIComponent(back)}`);
  }

  const role = await AccountRoleService.resolve(user);
  if (role) redirect(await AccountRoleService.destinationFor(user, redirectTo));

  return (
    <main className="min-h-screen bg-[#F1F5F9] px-5 py-14 text-[#0B1D3A]">
      <div className="mx-auto max-w-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StoreBrand />
          <Link href="/store" className="text-sm font-semibold text-[#5832da]">Back to store</Link>
        </div>
        <div className="mt-8 rounded-[2rem] border bg-white p-8 shadow-[0_25px_70px_rgba(16,61,66,.08)] sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">One last step</p>
          <h1 className="display-font mt-2 text-4xl leading-tight">Buyer or seller?</h1>
          <p className="mt-3 text-sm leading-6 text-[#64748B]">
            Account ban gaya. Ab batao yeh account kharidne ke liye hai, ya apni dukaan chalane ke liye.
          </p>
          <ChooseAccountForm redirectTo={redirectTo} email={user.email ?? "your account"} />
        </div>
      </div>
    </main>
  );
}
