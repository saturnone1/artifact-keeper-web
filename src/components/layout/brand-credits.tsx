import Image from "next/image";

export function BrandCredits() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
      {process.env.NEXT_PUBLIC_LIG_ARTWORK === "true" ? (
        <Image
          src="/brand/lig/private/logo.png"
          alt="LIG Defense & Aerospace"
          width={96}
          height={18}
          className="h-auto"
          unoptimized
        />
      ) : (
        <span>LIG Defense &amp; Aerospace</span>
      )}
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <Image src="/logo-48.png" alt="" width={16} height={16} unoptimized />
        Artifact Keeper
      </span>
    </div>
  );
}
