import type { MetadataRoute } from 'next';
import { NO_INDEX_PATHS, siteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: { userAgent: '*', allow: '/', disallow: NO_INDEX_PATHS },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
