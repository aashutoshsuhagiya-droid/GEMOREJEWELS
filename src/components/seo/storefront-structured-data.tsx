import { jsonLdForPath, serializeJsonLd } from "@/lib/seo";

type ProductSchemaInput = {
  name: string;
  description: string;
  image: string;
  usdPrice: number;
  rating: number;
  reviewCount: number;
  stock?: number;
};

export function StorefrontStructuredData({ pathname, product, faqs }: { pathname: string; product?: ProductSchemaInput; faqs?: ReadonlyArray<{ question: string; answer: string }> }) {
  const value = jsonLdForPath(pathname, product, faqs);
  return value
    ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(value) }}/>
    : null;
}
