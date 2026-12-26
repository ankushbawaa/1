import type { Product } from '../types';

const SITE_ORIGIN = 'https://bawaco.in';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/og-bawa-campaign.jpg`;
const DYNAMIC_JSONLD_ID = 'bawa-dynamic-jsonld';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function toAbsoluteUrl(raw: string | undefined): string {
  if (!raw) return DEFAULT_OG_IMAGE;
  if (raw.startsWith('https://') || raw.startsWith('http://')) return raw;
  return `${SITE_ORIGIN}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function setJsonLd(payload: Record<string, unknown> | Record<string, unknown>[] | null): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(DYNAMIC_JSONLD_ID);
  if (!payload) {
    if (existing) existing.remove();
    return;
  }
  let script = existing as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = DYNAMIC_JSONLD_ID;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function updatePageSeo(params: {
  title: string;
  description: string;
  path?: string;
  image?: string;
  breadcrumbName?: string;
}): void {
  if (typeof document === 'undefined') return;
  const canonical = `${SITE_ORIGIN}/${params.path ? params.path.replace(/^\//, '') : ''}`;
  const imageUrl = toAbsoluteUrl(params.image);

  document.title = params.title;
  upsertMeta('name', 'description', params.description);
  upsertCanonical(canonical);

  upsertMeta('property', 'og:title', params.title);
  upsertMeta('property', 'og:description', params.description);
  upsertMeta('property', 'og:url', canonical);
  upsertMeta('property', 'og:image', imageUrl);
  upsertMeta('property', 'og:type', 'website');

  upsertMeta('name', 'twitter:title', params.title);
  upsertMeta('name', 'twitter:description', params.description);
  upsertMeta('name', 'twitter:image', imageUrl);

  if (params.breadcrumbName) {
    setJsonLd({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${SITE_ORIGIN}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: params.breadcrumbName,
          item: canonical,
        },
      ],
    });
  } else {
    setJsonLd(null);
  }
}

export function updateProductSeo(product: Product): void {
  if (typeof document === 'undefined') return;
  const title =
    product.seoTitle?.trim() || `${product.name} | Bawa & Co. — Maison Aurelle`;
  const description =
    product.seoDescription?.trim() ||
    `${product.shortNote}. Handcrafted ${product.category.toLowerCase()} jhumka (${product.weightGrams}g, ${product.dropLengthMm}mm drop) by Bawa & Co.`.slice(
      0,
      160
    );
  const url = `${SITE_ORIGIN}/#product/${encodeURIComponent(product.id)}`;
  const imageUrl = toAbsoluteUrl(product.image);
  const inStock = (product.stockQty ?? 12) > 0;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertCanonical(url);

  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', imageUrl);
  upsertMeta('property', 'og:type', 'product');

  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', imageUrl);

  const productSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    image: [imageUrl],
    sku: product.sku || product.id.toUpperCase(),
    category: product.category,
    brand: {
      '@type': 'Brand',
      name: 'Bawa & Co. — Maison Aurelle',
    },
    material: product.material,
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'INR',
      price: String(product.price),
      availability: inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: product.category, item: `${SITE_ORIGIN}/#collection` },
      { '@type': 'ListItem', position: 3, name: product.name, item: url },
    ],
  };

  setJsonLd([productSchema, breadcrumbSchema]);
}
