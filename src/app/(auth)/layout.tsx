import { BrandCredits } from "@/components/layout/brand-credits";
import { LanguageMenu } from "@/components/layout/language-menu";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex h-16 shrink-0 items-center justify-end px-5 sm:px-8">
        <LanguageMenu />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:pb-24">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <footer className="bg-sidebar px-5 py-3 text-sidebar-foreground sm:px-8">
        <BrandCredits />
      </footer>
    </div>
  );
}
