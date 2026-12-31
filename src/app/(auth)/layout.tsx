import Image from "next/image";
import { LanguageMenu } from "@/components/layout/language-menu";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex h-16 shrink-0 items-center justify-between bg-sidebar px-5 text-sidebar-foreground sm:px-8">
        {process.env.NEXT_PUBLIC_LIG_ARTWORK === "true" ? (
          <Image
            src="/brand/lig/private/logo.png"
            alt="LIG Defense & Aerospace"
            width={161}
            height={30}
            className="h-auto w-32 sm:w-[161px]"
            unoptimized
          />
        ) : (
          <Image src="/logo-96.png" alt="Artifact Keeper" width={32} height={32} />
        )}
        <LanguageMenu className="focus-visible:ring-sidebar-ring focus-visible:ring-offset-sidebar" />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:pb-24">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
