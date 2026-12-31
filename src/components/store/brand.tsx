import Image from "next/image";
import Link from "next/link";

export function StoreMark({ size = 36 }: { size?: number }) {
  return <Image src="/app-512.png?v=1d914db7" width={size} height={size} className="rounded-[22%]" alt="" unoptimized aria-hidden="true" />;
}

export function StoreBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="ilmAI Store home" className={compact ? "boutique-logo brand-compact" : "boutique-logo"}>
      <StoreMark size={44} />
      <span>ilmAI <b>Store</b></span>
    </Link>
  );
}

export function DashboardMark() {
  return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white"><StoreMark size={36} /></span>;
}
