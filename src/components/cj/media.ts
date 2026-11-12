export const jewelleryBlur = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 30'%3E%3Cpath fill='%23d4d0cc' d='M0 0h40v30H0z'/%3E%3Cellipse cx='20' cy='17' rx='8' ry='9' fill='none' stroke='%23c5a880' stroke-width='2'/%3E%3C/svg%3E";

// Local copies of the existing Unsplash demo photographs keep image delivery
// independent of a third-party request. Other admin image URLs pass through.
export const editorialImages = {
  hero: "/images/editorial/ring.webp",
  ring: "/images/editorial/ring.webp",
  jewellery: "/images/editorial/jewellery.webp",
  details: "/images/editorial/details.webp",
  gold: "/images/editorial/gold.webp",
  showroom: "/images/editorial/showroom.webp",
};

const demoPhotos = [
  ["1605100804763-247f67b3557e", "ring"], ["1599643478518-a784e5dc4c8f", "details"],
  ["1515562141207-7a88fb7ce338", "jewellery"], ["1617038220319-276d3cfab638", "gold"],
  ["1506630448388-4e683c67ddb0", "showroom"],
];
export const bundledDemoImages: Record<string, string> = Object.fromEntries(demoPhotos.map(([id, name]) => [`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=85`, `/images/editorial/${name}.webp`]));
