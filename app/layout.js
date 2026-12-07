export const metadata = {
  title: 'BidCheckPro — Automated Bid Review',
  description: 'Paste a bid or upload the plans. The preview flags what is missing from a roof, kitchen, bath, framing, or ground-up new-build bid, and checks the math twice.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}