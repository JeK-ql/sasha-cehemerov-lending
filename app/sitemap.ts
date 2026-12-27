import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  return [
    { url: `${SITE_URL}/`, lastModified: now },
    { url: `${SITE_URL}/pedal`, lastModified: now },
    { url: `${SITE_URL}/too-much-yarom`, lastModified: now },
    { url: `${SITE_URL}/game`, lastModified: now },
    { url: `${SITE_URL}/offer`, lastModified: now },
    { url: `${SITE_URL}/returns`, lastModified: now },
  ];
}
