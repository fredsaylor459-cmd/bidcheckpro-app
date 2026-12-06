export const metadata = {
  title: 'BidCheckPro — Automated Bid Review',
  description: 'Paste a bid. The preview flags items roofing, kitchen, bath, and framing bids often leave off, plus soft numbers and totals that do not add up.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}