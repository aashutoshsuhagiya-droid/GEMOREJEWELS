import { STATIC_USD_RATES } from "@/lib/currency";
import { inferJewelryType } from "@/lib/jewelry-type";
import type { AdminProduct } from "@/shared/admin-types";
import type { DiamondSizeChoice } from "@/lib/diamond-sizes";
import { metalChoices, type MetalChoice } from "@/lib/product-options";

// The metals listed in metalOptions (src/lib/product-options.ts), which also reads the older "18ct …" names.
export type Metal =
  | "10K Yellow Gold" | "10K Rose Gold" | "10K White Gold"
  | "14K Yellow Gold" | "14K Rose Gold" | "14K White Gold"
  | "18K Yellow Gold" | "18K Rose Gold" | "18K White Gold"
  | "Silver (925)" | "Platinum (950)";
export type StorefrontProductImage = { src: string; alt: string; isPrimary?: boolean };
export type Product = {
  jewelryType: AdminProduct["jewelryType"];
  slug: string;
  name: string;
  collection: "Aaria" | "Kavya" | "Mira";
  category: "engagement" | "wedding" | "fine-jewelry" | "loose-stones";
  setting: string;
  shape: string;
  carat: string;
  clarity: string;
  // The metal the card and page open on, and every metal the product is offered in (that one first).
  metal: Metal;
  metals: MetalChoice[];
  audPrice: number;
  usdPrice: number;
  rating: number;
  reviewCount: number;
  tag?: "New" | "Bestseller";
  image: string;
  imageAlt: string;
  images?: StorefrontProductImage[];
  hoverImage?: string;
  description: string;
  details?: string;
  igeCertNo?: string;
  color?: string;
  // Set when the admin offers diamond sizes for this product: every size the page lists, smallest first.
  diamondSizes?: DiamondSizeChoice[];
  // The offered metals that cannot be bought now (src/lib/inventory.ts). Absent means every metal can be.
  soldOutMetals?: Metal[];
  // The product video, the last thumbnail of the product page's gallery. Set only for an address that may be played.
  video?: { src: string };
};

const placeholderImages = [
  "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1200&q=85&sat=-20",
  "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1506630448388-4e683c67ddb0?auto=format&fit=crop&w=1200&q=85"
];

const blueprints: Array<Pick<Product, "name" | "collection" | "category" | "setting" | "shape" | "carat" | "clarity" | "metal" | "usdPrice" | "tag">> = [
  { name: "Aaria Classic Solitaire", collection: "Aaria", category: "engagement", setting: "Solitaire", shape: "Round", carat: "1.20ct", clarity: "VVS2", metal: "18K Yellow Gold", usdPrice: 2269, tag: "Bestseller" },
  { name: "Aaria East-West Oval", collection: "Aaria", category: "engagement", setting: "East-West", shape: "Oval", carat: "1.50ct", clarity: "VS1", metal: "18K White Gold", usdPrice: 2717, tag: "New" },
  { name: "Aaria Bezel Light", collection: "Aaria", category: "engagement", setting: "Bezel", shape: "Round", carat: "1.00ct", clarity: "VVS1", metal: "Platinum (950)", usdPrice: 2464 },
  { name: "Aaria Pear Poise", collection: "Aaria", category: "engagement", setting: "Solitaire", shape: "Pear", carat: "1.30ct", clarity: "VS1", metal: "18K Rose Gold", usdPrice: 2542 },
  { name: "Aaria Emerald Line", collection: "Aaria", category: "engagement", setting: "Solitaire", shape: "Emerald", carat: "1.40ct", clarity: "VVS2", metal: "18K Yellow Gold", usdPrice: 2639 },
  { name: "Aaria Marquise Arc", collection: "Aaria", category: "engagement", setting: "Solitaire", shape: "Marquise", carat: "1.10ct", clarity: "VS1", metal: "18K White Gold", usdPrice: 2373 },
  { name: "Aaria Cushion Frame", collection: "Aaria", category: "engagement", setting: "Bezel", shape: "Cushion", carat: "1.20ct", clarity: "VVS2", metal: "Platinum (950)", usdPrice: 2522 },
  { name: "Aaria Radiant Still", collection: "Aaria", category: "engagement", setting: "Solitaire", shape: "Radiant", carat: "1.30ct", clarity: "VS1", metal: "18K Yellow Gold", usdPrice: 2594 },
  { name: "Kavya Halo Bloom", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Oval", carat: "1.30ct", clarity: "VVS2", metal: "18K White Gold", usdPrice: 2847, tag: "Bestseller" },
  { name: "Kavya Round Halo", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Round", carat: "1.10ct", clarity: "VS1", metal: "18K Yellow Gold", usdPrice: 2678 },
  { name: "Kavya Pear Halo", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Pear", carat: "1.20ct", clarity: "VVS1", metal: "18K Rose Gold", usdPrice: 2789 },
  { name: "Kavya Cushion Glow", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Cushion", carat: "1.30ct", clarity: "VS1", metal: "Platinum (950)", usdPrice: 2958, tag: "New" },
  { name: "Kavya Emerald Halo", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Emerald", carat: "1.40ct", clarity: "VVS2", metal: "18K White Gold", usdPrice: 3049 },
  { name: "Kavya Radiant Bloom", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Radiant", carat: "1.20ct", clarity: "VS1", metal: "18K Yellow Gold", usdPrice: 2873 },
  { name: "Kavya Secret Halo", collection: "Kavya", category: "engagement", setting: "Halo", shape: "Oval", carat: "1.50ct", clarity: "VVS1", metal: "Platinum (950)", usdPrice: 3205 },
  { name: "Kavya Toi Et Moi", collection: "Kavya", category: "engagement", setting: "Toi et Moi", shape: "Pear", carat: "1.40ct", clarity: "VS1", metal: "18K Rose Gold", usdPrice: 3361 },
  { name: "Mira Three-Stone", collection: "Mira", category: "wedding", setting: "Three-Stone", shape: "Round", carat: "1.50ct", clarity: "VVS2", metal: "Platinum (950)", usdPrice: 3133, tag: "Bestseller" },
  { name: "Mira Oval Trilogy", collection: "Mira", category: "wedding", setting: "Three-Stone", shape: "Oval", carat: "1.70ct", clarity: "VS1", metal: "18K Yellow Gold", usdPrice: 3244 },
  { name: "Mira Emerald Trio", collection: "Mira", category: "wedding", setting: "Three-Stone", shape: "Emerald", carat: "1.60ct", clarity: "VVS1", metal: "18K White Gold", usdPrice: 3322 },
  { name: "Mira Pear Trilogy", collection: "Mira", category: "wedding", setting: "Three-Stone", shape: "Pear", carat: "1.40ct", clarity: "VS1", metal: "18K Rose Gold", usdPrice: 3101, tag: "New" },
  { name: "Mira Diamond Band", collection: "Mira", category: "wedding", setting: "Eternity", shape: "Round", carat: "0.80ct", clarity: "VVS2", metal: "18K White Gold", usdPrice: 1879 },
  { name: "Mira Soft Curve", collection: "Mira", category: "wedding", setting: "Curved Band", shape: "Round", carat: "0.60ct", clarity: "VS1", metal: "18K Yellow Gold", usdPrice: 1580 },
  { name: "Mira Diamond Hoops", collection: "Mira", category: "fine-jewelry", setting: "Hoops", shape: "Round", carat: "0.75ct", clarity: "VVS2", metal: "18K Yellow Gold", usdPrice: 1287 },
  { name: "Mira Pendant Light", collection: "Mira", category: "fine-jewelry", setting: "Pendant", shape: "Round", carat: "0.50ct", clarity: "VS1", metal: "18K White Gold", usdPrice: 1099 }
];

export const products: Product[] = blueprints.map((product, index) => ({
  ...product,
  jewelryType: inferJewelryType(product.name),
  metals: metalChoices({ metal: [product.metal] }),
  slug: product.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  audPrice: Math.round(product.usdPrice * STATIC_USD_RATES.AUD),
  rating: Number((4.7 + (index % 3) * 0.1).toFixed(1)),
  reviewCount: 78 + index * 11,
  image: placeholderImages[index % placeholderImages.length],
  imageAlt: `Placeholder product photography for ${product.name}`,
  description: "A considered proportion of lab-grown diamonds and precious metal, made for the everyday moments that become part of your story."
}));

export const formatAud = (value: number) => `AUD $${value.toLocaleString("en-AU")}`;
export const formatUsd = (value: number) => `USD $${value.toLocaleString("en-US")}`;
export const getProduct = (slug: string) => products.find((product) => product.slug === slug);
