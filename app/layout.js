import './globals.css';

export const metadata = {
  title: 'PhiVocab',
  description: 'English reading vocabulary drills',
  openGraph: {
    title: 'PhiVocab',
    description: 'English reading vocabulary drills',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.42.0/dist/tabler-icons.min.css"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
