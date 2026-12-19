import './globals.css';
import * as Sentry from '@sentry/nextjs';
import type { Metadata, Viewport } from 'next';
import { PostHogProvider } from '@/components/PostHogProvider';
import { QueryProvider } from '@/components/QueryProvider';
import { FeedbackProvider } from '@/components/ui/Feedback';

const SITE_NAME = 'School Manager';
const SITE_DESCRIPTION = 'School management for parents, students, teachers, and admins.';

// Absolute base for og:image / og:url. Link previews (WhatsApp, Facebook,
// X, Slack) fetch these from outside, so a relative URL is useless. Falls
// back to Vercel's own production hostname when NEXT_PUBLIC_APP_URL isn't set.
function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const raw = explicit || (vercel ? `https://${vercel}` : 'http://localhost:3000');
  try {
    return new URL(raw);
  } catch {
    return new URL('http://localhost:3000');
  }
}

export function generateMetadata(): Metadata {
  return {
    metadataBase: siteUrl(),
    title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    manifest: '/manifest.webmanifest',
    // The og:image itself comes from app/opengraph-image.tsx (Next adds it
    // automatically, with width/height/alt).
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title: SITE_NAME,
      description: SITE_DESCRIPTION,
      url: '/',
      locale: 'en_KE',
    },
    twitter: {
      card: 'summary_large_image',
      title: SITE_NAME,
      description: SITE_DESCRIPTION,
    },
    other: {
      ...Sentry.getTraceData(),
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f172a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Chillax (Hum's face), 500 and 600 only */}
        <link rel="preconnect" href="https://api.fontshare.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=chillax@500,600&display=swap" />
      </head>
      <body>
        <PostHogProvider>
          <QueryProvider>
            <FeedbackProvider>{children}</FeedbackProvider>
          </QueryProvider>
        </PostHogProvider>
      </body>
    </html>
  );
}
