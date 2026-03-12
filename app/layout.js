import "./globals.css";

export const metadata = {
  title: "Coda Dashboard",
  description: "Real-time task dashboard extracted from Coda",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
