import { headers } from "next/headers";
import "@fontsource-variable/inter";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
export const metadata = {
  title: "EduDevice | Gestão de recursos",
  description: "Agenda e recursos tecnológicos da sua instituição",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <ThemeProvider
          nonce={(await headers()).get("x-nonce") ?? undefined}
          attribute="class"
          defaultTheme="light"
        >
          <Toaster richColors />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
