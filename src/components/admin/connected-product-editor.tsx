"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ProductCard } from "@/components/commerce/product-card";
import type { AdminProduct, Collection, ProductImage, RecordStatus, SeoPage } from "@/shared/admin-types";
import { siteUrl } from "@/shared/site-config";
import { STATIC_USD_RATES } from "@/lib/currency";
import { jewelryTypeOptions } from "@/lib/jewelry-type";
import { collectionKind } from "@/lib/collection-rules";
import { DIAMOND_SIZES, caratValue, diamondSizeError, isDiamondSizePrice, type DiamondSize, type DiamondSizePrices } from "@/lib/diamond-sizes";
import { metalChoices, metalError, metalOptions, type MetalChoice, type MetalPrices } from "@/lib/product-options";
import type { Metal } from "@/data/products";
import { PRODUCT_IMAGE_SIZE, sizeLabel, sizeVerdict } from "@/lib/site-images";
import { tidyHandle, typedHandle } from "@/lib/url-handle";
import { IMAGE_ACCEPT, uploadImage } from "./image-upload";
import { PRODUCT_VIDEO_SIZE, videoTargetFacts, videoVerdict, type VideoVerdict } from "@/lib/site-videos";
import { ShareImageUpload } from "./share-image-upload";
import { TemporaryStorageNotice } from "./storage-notice";
import { VIDEO_ACCEPT, uploadVideo } from "./video-upload";
import { LOW_STOCK_DEFAULT, openingStockError, stockSettingsError } from "@/lib/inventory";
import { ProductInventoryBlock } from "./product-inventory-block";
import { Card, CharactersUsed, Switch, chipClass, hintText, inputClass, labelText, quietButton } from "./product-editor-ui";
import { ProductMetaobjectsCard } from "./metaobjects/product-metaobjects-card";
import { useLeaveGuard } from "./purchase-orders/purchase-ui";
import { useAdminToast } from "./toast";

// Admin → Products → Add product and the product page that edits a saved product, laid out like Shopify's: title,
// description, media and category, then price, inventory, variants, the stone details and the search engine listing
// on the left; status, organization and a small storefront preview on the right. Every field the site had is here.
// Shopify-only fields (vendor, barcode, shipping, theme template, sales channels) are not: nothing on the site uses them.

const placeholder = "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1200&q=85";
const productImageSize = sizeLabel(PRODUCT_IMAGE_SIZE.width, PRODUCT_IMAGE_SIZE.height);
const MAX_IMAGES = 8;
const productVideoFacts = videoTargetFacts(PRODUCT_VIDEO_SIZE);
// The metal the product opens on first, then the others in the order of metalOptions.
const orderMetals = (first: Metal, metals: Metal[]) => [first, ...metalOptions.map((option) => option.name).filter((name) => name !== first && metals.includes(name))];
const startingMetals = (initial?: AdminProduct): MetalChoice[] => initial ? metalChoices(initial) : [{ name: "18K Yellow Gold", usdAdjustment: 0 }];
const slugify = (text: string) => tidyHandle(text);
const toolbarButton = "inline-flex h-8 min-h-0 min-w-8 items-center justify-center rounded-md px-2 text-sm text-[#303030] hover:bg-[#f1f0ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]";
const primaryButton = "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-lg bg-[#1f2b22] px-4 text-[13px] font-semibold text-white shadow-[0_1px_0_rgba(0,0,0,0.2)] hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-50";
const money = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type RichTextCommand = "bold" | "italic" | "link" | "heading";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(body.error || "The repository request could not be completed.");
  return body;
}

function ensureImages(product?: AdminProduct): ProductImage[] {
  const images = (product?.images ?? []).filter((image) => image.src.trim()).slice(0, MAX_IMAGES);
  if (!images.length) return [{ src: placeholder, alt: "Product image", isPrimary: true }];
  if (!images.some((image) => image.isPrimary)) return images.map((image, index) => ({ ...image, isPrimary: index === 0 }));
  let primaryFound = false;
  return images.map((image) => {
    const isPrimary = image.isPrimary && !primaryFound;
    if (isPrimary) primaryFound = true;
    return { ...image, isPrimary };
  });
}

function plainText(value: string) {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

// The description editor: a toolbar like Shopify's above the text. The markup stays visible and editable.
export function RichTextField({ id, label, value, onChange, rows = 5 }: { id: string; label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function format(command: RichTextCommand) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = value.slice(start, end);
    const formats: Record<RichTextCommand, [string, string, string]> = {
      bold: ["<strong>", "</strong>", "bold text"],
      italic: ["<em>", "</em>", "italic text"],
      link: ["<a href=\"https://\">", "</a>", "link text"],
      heading: ["<h3>", "</h3>", "Section heading"]
    };
    const [before, after, fallback] = formats[command];
    const content = selected || fallback;
    const next = `${value.slice(0, start)}${before}${content}${after}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, start + before.length + content.length);
    });
  }

  return <div>
    <label htmlFor={id} className={labelText}>{label}</label>
    <div className="mt-1 overflow-hidden rounded-lg border border-[#cfcac4] focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20">
      <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap items-center gap-0.5 border-b border-[#e3e0dc] bg-white px-1.5 py-1">
        <button type="button" aria-label="Format selected text as heading level 3" aria-controls={id} onClick={() => format("heading")} className={`${toolbarButton} text-xs font-medium`}>Heading</button>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-[#e3e0dc]"/>
        <button type="button" aria-label="Bold selected text" aria-controls={id} onClick={() => format("bold")} className={toolbarButton}><strong>B</strong></button>
        <button type="button" aria-label="Italicise selected text" aria-controls={id} onClick={() => format("italic")} className={toolbarButton}><em className="font-serif">I</em></button>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-[#e3e0dc]"/>
        <button type="button" aria-label="Add link to selected text" aria-controls={id} onClick={() => format("link")} className={toolbarButton}><svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M8.5 11.5a3 3 0 0 0 4.24 0l2.83-2.83a3 3 0 0 0-4.24-4.24l-.7.7"/><path d="M11.5 8.5a3 3 0 0 0-4.24 0l-2.83 2.83a3 3 0 0 0 4.24 4.24l.7-.7"/></svg></button>
      </div>
      <textarea ref={textareaRef} id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} className="block min-h-0 w-full border-0 bg-white px-3 py-2 font-mono text-[13px] leading-6 outline-none" />
    </div>
    <p className={hintText}>Select text, then use the toolbar. The markup stays editable.</p>
  </div>;
}

export function ConnectedProductEditor({ initial }: { initial?: AdminProduct }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const idBase = useId();
  const [productId] = useState(() => initial?.id ?? `prod-${Date.now()}`);
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(() => Boolean(initial && initial.slug !== slugify(initial.name)));
  const [status, setStatus] = useState<RecordStatus>(initial?.status ?? "active");
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionsLoading, setCollectionsLoading] = useState(true);
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<string[]>(initial?.collectionIds.length ? initial.collectionIds : ["aaria"]);
  const [customCollectionName, setCustomCollectionName] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [pickingCollections, setPickingCollections] = useState(false);
  const [collectionQuery, setCollectionQuery] = useState("");
  const [priceUsd, setPriceUsd] = useState(String(initial?.priceUsd ?? ""));
  const [cost, setCost] = useState(String(initial?.cost ?? ""));
  // Stock is counted per metal. A new product is given an opening stock for each metal here. A saved product's
  // quantities change on Admin → Inventory only (the server ignores any this form sends), so every change has a reason.
  const [openingStock, setOpeningStock] = useState<Partial<Record<Metal, string>>>({});
  const [continueSelling, setContinueSelling] = useState(initial?.continueSelling ?? false);
  const [lowStockAt, setLowStockAt] = useState(String(initial?.lowStockAt ?? LOW_STOCK_DEFAULT));
  const [igeCertNo, setIgeCertNo] = useState(initial?.igeCertNo ?? "IGI-GL-PENDING");
  // A new product starts with no photos, as on Shopify. A saved one without any keeps the placeholder it showed before.
  const [images, setImages] = useState<ProductImage[]>(() => initial ? ensureImages(initial) : []);
  const [hoverImage, setHoverImage] = useState(initial?.hoverImage ?? "");
  const [selectedImage, setSelectedImage] = useState<number | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [addingUrl, setAddingUrl] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [details, setDetails] = useState(initial?.details ?? "");
  // The entries of Admin → Metaobjects this product has, by list (the Product details card).
  const [metaobjects, setMetaobjects] = useState<Record<string, string[]>>(initial?.metaobjects ?? {});
  const [setting, setSetting] = useState(initial?.setting ?? "Solitaire");
  const [jewelryType, setJewelryType] = useState<AdminProduct["jewelryType"]>(initial?.jewelryType ?? "ring");
  const [shape, setShape] = useState(initial?.shape ?? "Oval");
  const [carat, setCarat] = useState(initial?.carat ?? "1.20ct");
  const [clarity, setClarity] = useState(initial?.clarity ?? "VVS2");
  const [color, setColor] = useState(initial?.color ?? "E");
  // An older product (no metalPrices) opens with the four metals the storefront already offers, at their usual differences.
  const [metal, setMetal] = useState<Metal[]>(() => startingMetals(initial).map((choice) => choice.name));
  const [metalAmounts, setMetalAmounts] = useState(() => Object.fromEntries(startingMetals(initial).map((choice) => [choice.name, String(choice.usdAdjustment)])) as Partial<Record<Metal, string>>);
  const [sizesOn, setSizesOn] = useState(initial?.diamondSizeOptions ?? false);
  const [sizePrices, setSizePrices] = useState(() => Object.fromEntries(DIAMOND_SIZES.map(size => [size, String(initial?.diamondSizePrices?.[size] ?? "")])) as Record<DiamondSize, string>);
  const [badges, setBadges] = useState(initial?.badges ?? []);
  const [readyToShip, setReadyToShip] = useState(initial?.readyToShip ?? false);
  const [featured, setFeatured] = useState(initial?.featured ?? false);
  const [metaTitle, setMetaTitle] = useState(initial?.seoTitle ?? initial?.name ?? "");
  const [metaDescription, setMetaDescription] = useState(initial?.seoDescription ?? initial?.description ?? "");
  const [ogImage, setOgImage] = useState(initial?.ogImage ?? initial?.images.find((image) => image.isPrimary)?.src ?? initial?.images[0]?.src ?? "");
  const [jsonLd, setJsonLd] = useState(initial?.jsonLdEnabled ?? true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  // The optional product video, saved with the product like the photos. The verdict is known only after an upload.
  const [video, setVideo] = useState<AdminProduct["video"]>(initial?.video);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoCheck, setVideoCheck] = useState<VideoVerdict | null>(null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<"" | "discard">("");

  useEffect(() => {
    let cancelled = false;
    async function loadRepositoryData() {
      setCollectionsLoading(true);
      try {
        const [collectionValues, seoValues] = await Promise.all([
          requestJson<Collection[]>("/api/admin/collections"),
          requestJson<SeoPage[]>("/api/admin/seoPages")
        ]);
        if (cancelled) return;
        setCollections(collectionValues.sort((a, b) => a.name.localeCompare(b.name)));
        const seo = initial ? seoValues.find((value) => value.id === `seo-${initial.id}`) : undefined;
        if (seo) {
          setMetaTitle(initial?.seoTitle ?? seo.title);
          setMetaDescription(initial?.seoDescription ?? seo.description);
          setOgImage(initial?.ogImage ?? seo.ogImage);
          setJsonLd(initial?.jsonLdEnabled ?? seo.jsonLdType === "Product");
        }
      } catch (error) {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Collections could not load.");
      } finally {
        if (!cancelled) setCollectionsLoading(false);
      }
    }
    void loadRepositoryData();
    return () => { cancelled = true; };
  }, [initial]);

  const primaryImage = images.find((image) => image.isPrimary) ?? images[0];
  const primaryCollection = selectedCollectionIds[0] ?? "aaria";
  // Only a collection that is filled by hand can be ticked. An automatic one takes the product in by its conditions
  // when the product is saved, and the site's built-in pages choose their own products. Ids that are not shown
  // stay in selectedCollectionIds and are sent as they are: the server decides what a product save may change.
  const manualCollections = collections.filter((collection) => collectionKind(collection) === "manual");
  const automaticNames = collections.filter((collection) => collectionKind(collection) === "automatic" && collection.productIds.includes(productId)).map((collection) => collection.name);
  const handPickedCount = collectionsLoading ? selectedCollectionIds.length : selectedCollectionIds.filter((id) => manualCollections.some((collection) => collection.id === id)).length;
  // The size equal to the product's own carat is priced by the main price field, so it is never sent.
  // Prices stay saved while the switch is off, minus any that would not pass, so turning it back on restores them.
  const enteredSizePrices: DiamondSizePrices = Object.fromEntries(DIAMOND_SIZES.flatMap(size => sizePrices[size].trim() && caratValue(size) !== caratValue(carat) ? [[size, Number(sizePrices[size])]] : []));
  const diamondSizePrices: DiamondSizePrices = sizesOn ? enteredSizePrices : Object.fromEntries(Object.entries(enteredSizePrices).filter(([, price]) => isDiamondSizePrice(price)));
  const sizeError = diamondSizeError({ carat, priceUsd: Number(priceUsd), diamondSizeOptions: sizesOn, diamondSizePrices });
  const detailsValid = Boolean(name.trim() && tidyHandle(slug) && Number(priceUsd) > 0 && primaryImage?.src.trim() && handPickedCount && metal.length);
  // Only the ticked metals are sent. An empty box is missing, not 0.
  const metalPrices: MetalPrices = Object.fromEntries(metal.flatMap((name) => metalAmounts[name]?.trim() ? [[name, Number(metalAmounts[name])]] : []));
  const metalsError = metalError({ metal, metalPrices, priceUsd: Number(priceUsd), diamondSizeOptions: sizesOn, diamondSizePrices });
  // An empty opening stock box is 0. Only the ticked metals are sent.
  const openingStockByMetal: Partial<Record<Metal, number>> = Object.fromEntries(metal.map((name) => [name, openingStock[name]?.trim() ? Number(openingStock[name]) : 0]));
  const inventoryError = stockSettingsError({ lowStockAt: lowStockAt.trim() ? Number(lowStockAt) : NaN }) ?? (initial ? null : openingStockError(openingStockByMetal, metal));
  const optionError = sizeError ?? metalsError ?? inventoryError;
  const valid = detailsValid && !optionError;
  // What still stops a save, in the order of the page, so the message names the field.
  const missing = !name.trim() ? "Add a title."
    : !(Number(priceUsd) > 0) ? "Enter a price above 0."
    : !primaryImage?.src.trim() ? "Add at least one photo under Media."
    : !metal.length ? "Tick at least one metal under Variants."
    : !handPickedCount ? "Choose at least one collection under Product organization."
    : !tidyHandle(slug) ? "Add a URL handle under Search engine listing."
    : optionError;
  const preview = useMemo(() => ({
    slug: slug || "preview",
    name: name || "Untitled product",
    collection: primaryCollection === "kavya" ? "Kavya" as const : primaryCollection === "mira" ? "Mira" as const : "Aaria" as const,
    category: "engagement" as const,
    jewelryType,
    setting,
    shape,
    carat,
    clarity,
    metal: metal[0] ?? "18K Yellow Gold",
    metals: metal.map((name) => ({ name, usdAdjustment: Number(metalAmounts[name]) || 0 })),
    audPrice: Math.round((Number(priceUsd) || 0) * STATIC_USD_RATES.AUD),
    usdPrice: Number(priceUsd) || 0,
    rating: initial?.rating ?? 4.9,
    reviewCount: initial?.reviewCount ?? 0,
    tag: badges.includes("New") ? "New" as const : badges.includes("Bestseller") ? "Bestseller" as const : undefined,
    image: primaryImage?.src || placeholder,
    imageAlt: primaryImage?.alt || `Preview for ${name}`,
    images: images.filter((item) => item.src.trim()),
    hoverImage: hoverImage.trim() || undefined,
    description: plainText(description),
    details,
    igeCertNo,
    color
  }), [badges, carat, clarity, color, description, details, hoverImage, igeCertNo, images, initial, jewelryType, metal, metalAmounts, name, priceUsd, primaryCollection, primaryImage, setting, shape, slug]);

  // Unsaved changes: everything the form would send, compared with what it held once the page had loaded.
  const fingerprint = JSON.stringify([metaobjects, name, slug, status, selectedCollectionIds, priceUsd, cost, openingStock, continueSelling, lowStockAt, igeCertNo, images, hoverImage, description, details, setting, jewelryType, shape, carat, clarity, color, metal, metalAmounts, sizesOn, sizePrices, badges, readyToShip, featured, metaTitle, metaDescription, ogImage, jsonLd, video?.src ?? ""]);
  useEffect(() => { if (!collectionsLoading && baseline === null) setBaseline(fingerprint); }, [baseline, collectionsLoading, fingerprint]);
  const dirty = baseline !== null && baseline !== fingerprint;
  useLeaveGuard(dirty && !leaving, "Leave this product? Your changes have not been saved.");
  useEffect(() => { if (leaving === "discard") window.location.reload(); }, [leaving]);

  function toggle(list: string[], value: string, set: (items: string[]) => void) {
    set(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (!slugEdited) setSlug(slugify(nextName));
  }

  // A hyphen stays where it is typed; the handle is tidied when the field is left. Emptying it goes back to following the name.
  function handleSlugChange(input: HTMLInputElement) {
    setSlug(typedHandle(input));
    setSlugEdited(true);
  }

  function handleSlugBlur() {
    const tidy = tidyHandle(slug);
    setSlug(tidy || slugify(name));
    if (!tidy) setSlugEdited(false);
  }

  function updateImage(index: number, patch: Partial<ProductImage>) {
    const previous = images[index];
    if (patch.src !== undefined && previous && hoverImage === previous.src) setHoverImage(patch.src);
    setImages((current) => current.map((image, imageIndex) => imageIndex === index ? { ...image, ...patch } : image));
  }

  function choosePrimaryImage(index: number) {
    setImages((current) => current.map((image, imageIndex) => ({ ...image, isPrimary: imageIndex === index })));
  }

  function removeImage(index: number) {
    if (hoverImage && images[index]?.src === hoverImage) setHoverImage("");
    setImages((current) => {
      const removedWasPrimary = current[index]?.isPrimary;
      const next = current.filter((_, imageIndex) => imageIndex !== index);
      return removedWasPrimary ? next.map((image, imageIndex) => ({ ...image, isPrimary: imageIndex === 0 })) : next;
    });
    setSelectedImage(null);
  }

  // Each file is resized to the product photo size and stored on the site. The first photo becomes the primary one.
  async function addFiles(files: File[]) {
    const room = MAX_IMAGES - images.length;
    if (room <= 0) { setNotice(`A product can have up to ${MAX_IMAGES} photos. Remove one to add another.`); return; }
    const chosen = files.slice(0, room);
    setUploading(true);
    for (const file of chosen) {
      try {
        setNotice(`Uploading ${file.name}…`);
        const uploaded = await uploadImage(file, PRODUCT_IMAGE_SIZE);
        const verdict = sizeVerdict(uploaded.width, uploaded.height, { ...PRODUCT_IMAGE_SIZE, fit: "cover" });
        setImages((current) => current.length >= MAX_IMAGES ? current : [...current, { src: uploaded.src, alt: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), isPrimary: !current.some((image) => image.isPrimary) }]);
        setNotice(`${file.name} is uploaded (${verdict.message.replace(/\.$/, "")}). Save the product to publish it.`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "That image could not be uploaded.");
      }
    }
    if (files.length > room) setNotice(`Only ${room} more photo${room === 1 ? "" : "s"} fit: a product can have up to ${MAX_IMAGES}.`);
    setUploading(false);
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length) void addFiles(files);
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith("image/"));
    if (files.length) void addFiles(files);
  }

  function addImageFromUrl() {
    const src = imageUrl.trim();
    if (!/^(https?:\/\/|\/)/.test(src)) { setNotice("Enter the photo's full address, starting with https:// or /."); return; }
    if (images.length >= MAX_IMAGES) { setNotice(`A product can have up to ${MAX_IMAGES} photos. Remove one to add another.`); return; }
    setImages((current) => [...current, { src, alt: name.trim() || "Product image", isPrimary: !current.some((image) => image.isPrimary) }]);
    setImageUrl("");
    setAddingUrl(false);
  }

  // The video file is stored on the site in parts; the product points at it once it is saved.
  async function uploadProductVideo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setVideoProgress(0);
      setVideoCheck(null);
      setNotice(`Uploading ${file.name}…`);
      const uploaded = await uploadVideo(file, setVideoProgress);
      setVideo({ src: uploaded.src, width: uploaded.width, height: uploaded.height, duration: uploaded.duration });
      const verdict = videoVerdict(uploaded, PRODUCT_VIDEO_SIZE);
      setVideoCheck(verdict);
      setNotice(`${file.name} is uploaded (${verdict.facts}). Save the product to publish it.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That video could not be uploaded.");
    } finally {
      setVideoProgress(null);
    }
  }

  function toggleCollection(collectionId: string) {
    setSelectedCollectionIds((current) => current.includes(collectionId) ? current.filter((id) => id !== collectionId) : [...current, collectionId]);
  }

  async function createCollection() {
    const collectionName = customCollectionName.trim();
    if (!collectionName) return;
    const existing = collections.find((collection) => collection.name.toLowerCase() === collectionName.toLowerCase());
    if (existing && collectionKind(existing) !== "manual") {
      setNotice(`${existing.name} chooses its products by itself, so it cannot be ticked here.`);
      return;
    }
    if (existing) {
      setSelectedCollectionIds((current) => current.includes(existing.id) ? current : [...current, existing.id]);
      setCustomCollectionName("");
      setNotice(`${existing.name} is now selected.`);
      return;
    }
    setCreatingCollection(true);
    setNotice("");
    try {
      const baseId = slugify(collectionName) || `collection-${Date.now()}`;
      const id = collections.some((collection) => collection.id === baseId) ? `${baseId}-${String(Date.now()).slice(-4)}` : baseId;
      const value: Collection = {
        id,
        name: collectionName,
        slug: id,
        description: `${collectionName} collection.`,
        coverImage: primaryImage?.src || placeholder,
        productIds: initial ? [productId] : [],
        homepage: false,
        homepageOrder: Math.max(-1, ...collections.map((collection) => collection.homepageOrder)) + 1,
        megaProductId: undefined,
        revenue30d: 0
      };
      const saved = await requestJson<Collection>("/api/admin/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value })
      });
      setCollections((current) => [...current, saved].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCollectionIds((current) => current.includes(saved.id) ? current : [...current, saved.id]);
      setCustomCollectionName("");
      setNotice(`${saved.name} was created and selected.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The collection could not be created.");
    } finally {
      setCreatingCollection(false);
    }
  }

  function handleCustomCollectionKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void createCollection();
  }

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!valid) {
      const message = missing ?? "Add a title, price, photo, metal and at least one collection before saving.";
      setNotice(message);
      notify(message, "error");
      return;
    }
    setSaving(true);
    setNotice("Saving the product and its collections…");
    try {
      let foundPrimary = false;
      const normalizedImages = images.filter((image) => image.src.trim()).map((image) => {
        const isPrimary = image.isPrimary && !foundPrimary;
        if (isPrimary) foundPrimary = true;
        return { src: image.src.trim(), alt: image.alt.trim() || `GEMOIREJEWELSLLP ${name}`, isPrimary };
      });
      if (!foundPrimary && normalizedImages[0]) normalizedImages[0].isPrimary = true;
      const normalizedOgImage = ogImage.trim() || normalizedImages.find((image) => image.isPrimary)?.src || placeholder;
      const value: AdminProduct = {
        id: productId,
        slug: tidyHandle(slug) || slugify(name),
        name: name.trim(),
        collectionIds: selectedCollectionIds,
        metal,
        shape,
        setting,
        jewelryType,
        carat,
        clarity,
        color: color.trim(),
        priceAud: Math.round(Number(priceUsd) * STATIC_USD_RATES.AUD),
        priceUsd: Number(priceUsd),
        cost: Number(cost) || 0,
        sku: initial?.sku ?? `GM-${primaryCollection.slice(0, 3).toUpperCase()}-${String(Date.now()).slice(-3)}`,
        stock: initial?.stock ?? 0,
        stockByMetal: initial ? initial.stockByMetal : openingStockByMetal,
        continueSelling,
        lowStockAt: Number(lowStockAt),
        igeCertNo: igeCertNo.trim(),
        images: normalizedImages,
        hoverImage: hoverImage.trim() || undefined,
        badges,
        description,
        details,
        metaobjects,
        seoTitle: metaTitle.trim() || name.trim(),
        seoDescription: metaDescription,
        ogImage: normalizedOgImage,
        jsonLdEnabled: jsonLd,
        readyToShip,
        featured,
        status,
        createdAt: initial?.createdAt ?? new Date().toISOString(),
        rating: initial?.rating ?? 0,
        reviewCount: initial?.reviewCount ?? 0,
        baseCurrency: "USD",
        diamondSizeOptions: sizesOn,
        diamondSizePrices,
        metalPrices,
        video: video?.src.trim() ? { ...video, src: video.src.trim() } : undefined
      };
      await requestJson<AdminProduct>("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value })
      });

      const seoValue: SeoPage = {
        id: `seo-${value.id}`,
        pageType: "product",
        slug: `/products/${value.slug}`,
        title: value.seoTitle || value.name,
        description: value.seoDescription || "",
        canonical: siteUrl(`/products/${value.slug}`),
        ogImage: value.ogImage || normalizedOgImage,
        jsonLdType: value.jsonLdEnabled === false ? "WebSite" : "Product",
        status: status === "active" ? "published" : "draft"
      };
      await requestJson<SeoPage>("/api/admin/seoPages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: seoValue })
      });
      const message = status === "active" ? `${value.name} is saved and live on the storefront.` : status === "draft" ? `${value.name} is saved as a draft.` : `${value.name} is saved and archived.`;
      setNotice(message);
      notify(message);
      setBaseline(fingerprint);
      // A new product opens as a saved one, so its quantities show and later saves edit it. A new URL handle moves the page.
      if (!initial || initial.slug !== value.slug) router.replace(`/admin/products/${encodeURIComponent(value.slug)}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Product could not be saved.";
      setNotice(message);
      notify(message, "error");
    } finally {
      setSaving(false);
    }
  }

  const field = (suffix: string) => `${idBase}-${suffix}`;
  const priceNumber = Number(priceUsd) || 0;
  const costNumber = Number(cost) || 0;
  const profit = priceNumber - costNumber;
  const shownImage = selectedImage !== null ? images[selectedImage] : undefined;
  const pickable = manualCollections.filter((collection) => !collectionQuery.trim() || collection.name.toLowerCase().includes(collectionQuery.trim().toLowerCase()));
  const chosenCollections = manualCollections.filter((collection) => selectedCollectionIds.includes(collection.id));
  const seoTitle = metaTitle.trim() || name.trim();

  return <section className="mx-auto w-full max-w-[1160px] pb-24 text-[#232323]">
    <form onSubmit={(event) => void save(event)} noValidate>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/admin/products" aria-label="Back to products" className="inline-flex h-8 min-h-0 w-8 items-center justify-center rounded-lg text-[#4a4a4a] hover:bg-[#ebe8e3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]"><svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg></Link>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px] text-[#4a4a4a]"><Link href="/admin/products" className="hover:underline">Products</Link><span aria-hidden="true">/</span><span className="truncate text-[#1f2b22]">{initial ? initial.name : "Add product"}</span></nav>
        {initial && initial.status === "active" ? <a href={`/products/${encodeURIComponent(initial.slug)}`} target="_blank" rel="noreferrer" className={`${quietButton} ml-auto`}>View on store</a> : null}
      </div>
      <h1 className="mb-5 font-[family-name:inherit] text-2xl font-semibold tracking-normal text-[#1f2b22]">{initial ? initial.name : "Add product"}</h1>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 gap-5">
          <Card id="basics">
            <label className={labelText}>Title<input value={name} onChange={(event) => handleNameChange(event.target.value)} placeholder="Aaria Oval Solitaire" className={inputClass} /></label>
            <div className="mt-4"><RichTextField id="product-description" label="Description" value={description} onChange={setDescription} rows={9} /></div>
            <p className={hintText}>Shown first on the product page, under &ldquo;Product Description&rdquo;, and read by Google. A blank line starts a new paragraph.</p>
            <div className="mt-4"><RichTextField id="product-details" label="Details, care and provenance" value={details} onChange={setDetails} rows={4} /></div>

            <div className="mt-5">
              <div className="mb-1 flex items-center justify-between gap-2"><span className={labelText}>Media</span><span className="text-xs text-[#6d6a66]">{images.length} of {MAX_IMAGES} photos</span></div>
              {images.length ? <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Product photos">
                {images.map((image, index) => <li key={`${image.src}-${index}`} className={index === 0 ? "col-span-2 row-span-2" : ""}>
                  <button type="button" onClick={() => setSelectedImage(selectedImage === index ? null : index)} aria-pressed={selectedImage === index} aria-label={`Photo ${index + 1}${image.isPrimary ? ", primary" : ""}${image.src === hoverImage ? ", hover image" : ""}. Edit`} className={`relative block aspect-square min-h-0 w-full overflow-hidden rounded-lg border bg-[#f7f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] ${selectedImage === index ? "border-[#1f2b22] ring-2 ring-[#1f2b22]/30" : "border-[#e3e0dc]"}`}>
                    <img src={image.src} alt={image.alt || `Product photo ${index + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">{image.isPrimary ? <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#1f2b22]">Primary</span> : null}{image.src === hoverImage ? <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#1f2b22]">Hover</span> : null}</span>
                  </button>
                </li>)}
                {images.length < MAX_IMAGES ? <li><label className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#b9b4ae] text-xs text-[#4a4a4a] hover:bg-[#f7f6f4] focus-within:outline focus-within:outline-2 focus-within:outline-[#236339] ${uploading ? "opacity-50" : ""}`}><span aria-hidden="true" className="text-xl leading-none">+</span><span>{uploading ? "Uploading…" : "Add"}</span><input type="file" accept={IMAGE_ACCEPT} multiple disabled={uploading} onChange={chooseFiles} className="sr-only" aria-label="Add photos" /></label></li> : null}
              </ul> : <div onDragOver={(event) => { event.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={dropFiles} className={`flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-4 py-9 text-center ${dragOver ? "border-[#236339] bg-[#eef5ef]" : "border-[#b9b4ae]"}`}>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <label className={`${quietButton} cursor-pointer bg-[#f1f0ee] focus-within:outline focus-within:outline-2 focus-within:outline-[#236339]`}>{uploading ? "Uploading…" : "Upload new"}<input type="file" accept={IMAGE_ACCEPT} multiple disabled={uploading} onChange={chooseFiles} className="sr-only" /></label>
                  <button type="button" onClick={() => setAddingUrl((value) => !value)} className="inline-flex min-h-8 items-center px-2 text-[13px] font-medium text-[#303030] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">Add from URL</button>
                </div>
                <p className="m-0 text-xs text-[#4a4a4a]">Accepts images: JPG, PNG or WebP, up to {MAX_IMAGES}. Drop them here or choose them.</p>
              </div>}
              {addingUrl || (images.length > 0 && images.length < MAX_IMAGES) ? <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className={`${labelText} flex-1 text-xs`}>Add a photo from its address<input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addImageFromUrl(); } }} placeholder="https://…" className={inputClass} /></label>
                <button type="button" onClick={addImageFromUrl} disabled={!imageUrl.trim()} className={`${quietButton} min-h-10`}>Add</button>
              </div> : null}
              <p className={hintText}><strong className="font-semibold text-[#303030]">Photo size: {productImageSize}</strong>, JPG, PNG or WebP. Keep the piece in the middle: the product page shows the whole square and cards crop the sides. A larger photo is resized for you. Choose a photo to set the primary and hover photos, its alt text, or remove it.</p>
              {shownImage && selectedImage !== null ? <div className="mt-3 grid gap-3 rounded-lg border border-[#e3e0dc] bg-[#fbfaf8] p-3 sm:grid-cols-[96px_minmax(0,1fr)]" data-photo-editor>
                <img src={shownImage.src} alt="" className="aspect-square w-24 rounded-md object-cover" />
                <div className="min-w-0">
                  <label className={`${labelText} text-xs`}>Alt text<input value={shownImage.alt} onChange={(event) => updateImage(selectedImage, { alt: event.target.value })} placeholder="Describe the photo for people who cannot see it" className={inputClass} /></label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => choosePrimaryImage(selectedImage)} disabled={shownImage.isPrimary} className={quietButton}>{shownImage.isPrimary ? "Primary photo" : "Make primary"}</button>
                    <button type="button" onClick={() => setHoverImage(hoverImage === shownImage.src ? "" : shownImage.src)} className={quietButton}>{hoverImage === shownImage.src ? "Stop using on hover" : "Show on hover"}</button>
                    <button type="button" onClick={() => removeImage(selectedImage)} className={`${quietButton} text-[#b42318]`}>Remove</button>
                    <button type="button" onClick={() => setSelectedImage(null)} className={quietButton}>Done</button>
                  </div>
                </div>
              </div> : null}
              {hoverImage && !images.some((image) => image.src === hoverImage) ? <p className={hintText}>The hover photo is a separate address: <span className="break-all">{hoverImage}</span>. <button type="button" onClick={() => setHoverImage("")} className="font-medium text-[#236339] underline">Clear it</button></p> : null}
            </div>

            <div data-product-video className="mt-5">
              <span className={labelText}>Product video (optional)</span>
              <p className={hintText}><strong className="font-semibold text-[#303030]">Video size: {productVideoFacts.size}</strong>, {productVideoFacts.format}, {productVideoFacts.length}, {productVideoFacts.weight}. {PRODUCT_VIDEO_SIZE.tip} It is the last thumbnail on the product page and plays without sound.</p>
              <TemporaryStorageNotice className="mt-2"/>
              <div className="mt-3 grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
                {video?.src ? <video key={video.src} src={video.src} controls playsInline preload="metadata" aria-label="Product video preview" className="aspect-square w-36 rounded-lg bg-[#1c1a17] object-contain" /> : <div className="flex aspect-square w-36 items-center justify-center rounded-lg border border-dashed border-[#b9b4ae] text-xs text-[#6d6a66]">No video</div>}
                <div className="min-w-0 space-y-2">
                  <label className={`${quietButton} cursor-pointer bg-[#f1f0ee] focus-within:outline focus-within:outline-2 focus-within:outline-[#236339] ${videoProgress !== null ? "opacity-50" : ""}`}>{videoProgress !== null ? `Uploading… ${Math.round(videoProgress * 100)}%` : "Upload a video"}<input type="file" accept={VIDEO_ACCEPT} disabled={videoProgress !== null} onChange={(event) => void uploadProductVideo(event)} className="sr-only" /></label>
                  {videoProgress !== null ? <div role="progressbar" aria-label="Uploading the product video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(videoProgress * 100)} className="h-1.5 overflow-hidden rounded-full bg-[#ece7e1]"><div className="h-full bg-[#236339]" style={{ width: `${Math.round(videoProgress * 100)}%` }} /></div> : null}
                  <label className={`${labelText} text-xs`}>Video address<input value={video?.src ?? ""} onChange={(event) => { setVideo(event.target.value ? { src: event.target.value } : undefined); setVideoCheck(null); }} placeholder="https://… the address of an MP4 file, or upload one" className={inputClass} /></label>
                  {video?.src ? <button type="button" onClick={() => { setVideo(undefined); setVideoCheck(null); }} className={`${quietButton} text-[#b42318]`}>Remove video</button> : null}
                  {videoCheck ? <div role="status" className={`text-xs leading-5 ${videoCheck.tone === "warn" ? "text-amber-800" : "text-[#1b5730]"}`}><p className="m-0">{videoCheck.tone === "warn" ? "⚠ " : "✓ "}Your video: {videoCheck.facts}{videoCheck.tone === "ok" ? ". Good for a product." : "."}</p>{videoCheck.warnings.map((warning) => <p key={warning} className="m-0">⚠ {warning}</p>)}</div> : null}
                </div>
              </div>
            </div>

            <label className={`${labelText} mt-5`}>Category<select value={jewelryType} onChange={(event) => setJewelryType(event.target.value as AdminProduct["jewelryType"])} className={inputClass}>{jewelryTypeOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}</select><span className={hintText}>Decides which built-in collection pages list the piece and which options its page offers, such as ring sizes and engraving for a ring.</span></label>
          </Card>

          <Card id="price" title="Price">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelText}><span>Price USD *</span><span className="relative mt-1 block"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#6d6a66]">$</span><input type="number" min="0" step="0.01" inputMode="decimal" value={priceUsd} onChange={(event) => setPriceUsd(event.target.value)} placeholder="0.00" className={`${inputClass} mt-0 pl-7`} /></span><span className={hintText}>The price in the metal the page opens on. Metal and diamond size prices under Variants are worked out from it.</span></label>
              <label className={labelText}><span>Cost per item</span><span className="relative mt-1 block"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#6d6a66]">$</span><input type="number" min="0" step="0.01" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0.00" className={`${inputClass} mt-0 pl-7`} /></span><span className={hintText}>Customers won&rsquo;t see this.</span></label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[#eeeae5] pt-3"><span className={chipClass}>Profit <strong className="font-medium text-[#303030]">{costNumber && priceNumber ? money(profit) : "—"}</strong></span><span className={chipClass}>Margin <strong className="font-medium text-[#303030]">{costNumber && priceNumber ? `${(profit / priceNumber * 100).toFixed(1)}%` : "—"}</strong></span><span className={chipClass}>Charge GST <strong className="font-medium text-[#303030]">Settings → Billing</strong></span></div>
          </Card>

          <ProductInventoryBlock productId={productId} sku={initial?.sku} saved={Boolean(initial)} metals={metal} openingStock={openingStock} onOpeningStock={(name, value) => setOpeningStock((current) => ({ ...current, [name]: value }))} continueSelling={continueSelling} onContinueSelling={setContinueSelling} lowStockAt={lowStockAt} onLowStockAt={setLowStockAt} error={inventoryError} />

          <Card id="variants" title="Variants">
            <fieldset className="min-w-0 rounded-lg border border-[#e3e0dc]">
              <legend className="sr-only">Metal</legend>
              <div className="border-b border-[#eeeae5] px-3 py-2.5"><p className="m-0 text-[13px] font-semibold text-[#303030]">Metal</p><p className="m-0 mt-0.5 text-xs text-[#6d6a66]">Tick every metal this piece is made in. For each, enter what it adds to the price in USD, or a minus amount if it costs less. Diamond size prices get the same difference.</p></div>
              <div className="flex flex-wrap gap-1.5 px-3 py-3">{metalOptions.map((option) => { const on = metal.includes(option.name); return <label key={option.name} className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[#236339] ${on ? "border-[#1f2b22] bg-[#1f2b22] text-white" : "border-[#d4d0cc] bg-white text-[#303030] hover:border-[#8a857f]"}`}>
                <input type="checkbox" checked={on} onChange={() => setMetal((current) => on ? current.filter((name) => name !== option.name) : current.length ? orderMetals(current[0], [...current, option.name]) : [option.name])} className="sr-only" />{on ? "✓" : "+"} {option.name}
              </label>; })}</div>
              {metal.length ? <div className="border-t border-[#eeeae5]">
                <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] gap-3 bg-[#f7f6f4] px-3 py-2 text-xs font-medium text-[#6d6a66] sm:grid"><span>Variant</span><span>Price difference USD</span><span>Price</span><span>Opens on</span></div>
                <ul className="divide-y divide-[#eeeae5]">{metal.map((name) => { const difference = Number(metalAmounts[name]) || 0; return <li key={name} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]" data-variant={name}>
                  <span className="col-span-2 text-[13px] font-medium text-[#303030] sm:col-span-1">{name}</span>
                  <label className="min-w-0 text-xs text-[#6d6a66]"><span className="sm:sr-only">Price difference USD for {name}</span><input type="number" step="0.01" inputMode="decimal" value={metalAmounts[name] ?? ""} onChange={(event) => setMetalAmounts((current) => ({ ...current, [name]: event.target.value }))} aria-label={`Price difference USD for ${name}`} className={`${inputClass} mt-1 sm:mt-0`} /></label>
                  <span className="text-[13px] tabular-nums text-[#303030]"><span className="text-xs text-[#6d6a66] sm:hidden">Price </span>{priceNumber ? money(priceNumber + difference) : "—"}</span>
                  <label className="flex items-center gap-1.5 text-xs text-[#4a4a4a]"><input type="radio" name={field("opens-on")} checked={metal[0] === name} onChange={() => setMetal((current) => orderMetals(name, current))} className="h-4 min-h-0 w-4" /><span className="sm:sr-only">Opens on {name}</span></label>
                </li>; })}</ul>
              </div> : null}
              {metalsError ? <p role="alert" className="m-0 border-t border-[#eeeae5] px-3 py-2 text-xs text-red-700">{metalsError}</p> : null}
            </fieldset>

            <fieldset className="mt-4 min-w-0 rounded-lg border border-[#e3e0dc]">
              <legend className="sr-only">Diamond size</legend>
              <div className="px-3 py-2.5"><Switch checked={sizesOn} onChange={setSizesOn} label="Diamond size" hint={<>Offer sizes from 0.50ct to 5.00ct on the product page, for solitaires and other single-stone pieces. Enter the price of the whole piece at each size; the metal&apos;s difference is added on top. Leave a size empty to leave it out. The product&apos;s own carat ({carat || "not set"}) is offered at the product price.</>} /></div>
              {sizesOn ? <div className="grid grid-cols-2 gap-3 border-t border-[#eeeae5] px-3 py-3 sm:grid-cols-3 xl:grid-cols-4">{DIAMOND_SIZES.map((size) => caratValue(size) === caratValue(carat)
                ? <label key={size} className={`${labelText} text-xs`}>{size} · product price<input value={priceUsd} readOnly className={`${inputClass} bg-[#f7f6f4]`} /></label>
                : <label key={size} className={`${labelText} text-xs`}>{size} price USD<input type="number" min="0" step="0.01" value={sizePrices[size]} onChange={(event) => setSizePrices((current) => ({ ...current, [size]: event.target.value }))} placeholder="Not offered" className={inputClass} /></label>)}</div> : null}
              {sizesOn && sizeError ? <p role="alert" className="m-0 border-t border-[#eeeae5] px-3 py-2 text-xs text-red-700">{sizeError}</p> : null}
            </fieldset>
          </Card>

          <Card id="stone" title="Diamond and setting details">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelText}>Shape<input value={shape} onChange={(event) => setShape(event.target.value)} className={inputClass} /></label>
              <label className={labelText}>Setting style<input value={setting} onChange={(event) => setSetting(event.target.value)} className={inputClass} /></label>
              <label className={labelText}>Carat<input value={carat} onChange={(event) => setCarat(event.target.value)} className={inputClass} /></label>
              <label className={labelText}>Clarity<input value={clarity} onChange={(event) => setClarity(event.target.value)} className={inputClass} /></label>
              <label className={labelText}>Diamond colour<input value={color} onChange={(event) => setColor(event.target.value)} placeholder="E" className={inputClass} /></label>
              <label className={labelText}>IGI certificate number<input value={igeCertNo} onChange={(event) => setIgeCertNo(event.target.value)} className={inputClass} /></label>
            </div>
          </Card>

          <ProductMetaobjectsCard value={metaobjects} onChange={setMetaobjects}/>

          <Card id="seo" title="Search engine listing">
            {seoTitle || metaDescription ? <div className="rounded-lg bg-[#fbfaf8] p-3" data-seo-preview>
              <p className="m-0 text-xs text-[#4a4a4a]">GEMOIREJEWELSLLP <span className="text-[#6d6a66]">· {siteUrl(`/products/${slug || "…"}`)}</span></p>
              <p className="m-0 mt-0.5 text-base text-[#1a0dab]">{seoTitle || "Product title"}</p>
              <p className="m-0 mt-0.5 line-clamp-2 text-[13px] text-[#4d5156]">{metaDescription || plainText(description).slice(0, 160)}</p>
            </div> : <p className="m-0 text-[13px] text-[#303030]">Add a title and description to see how this product might appear in a search engine listing</p>}
            <div className="mt-4 grid gap-4 border-t border-[#eeeae5] pt-4">
              <label className={labelText}>Page title<input value={metaTitle} onChange={(event) => setMetaTitle(event.target.value)} className={inputClass} /><CharactersUsed value={metaTitle} limit={60} /></label>
              <label className={labelText}>Meta description<textarea value={metaDescription} onChange={(event) => setMetaDescription(event.target.value)} rows={3} className={`${inputClass} resize-y`} /><CharactersUsed value={metaDescription} limit={160} /></label>
              <label className={labelText}>URL handle<span className="mt-1 flex min-w-0 items-stretch overflow-hidden rounded-lg border border-[#cfcac4] focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20"><span className="flex items-center bg-[#f7f6f4] px-3 text-sm text-[#6d6a66]">products/</span><input value={slug} onChange={(event) => handleSlugChange(event.currentTarget)} onBlur={handleSlugBlur} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="min-h-10 min-w-0 flex-1 border-0 px-2 text-sm outline-none" /></span><span className={`${hintText} break-all`}>{siteUrl(`/products/${slug}`)}</span></label>
              <label className={labelText}>Social share image<input value={ogImage} onChange={(event) => setOgImage(event.target.value)} placeholder="Defaults to the primary photo" className={inputClass} /><span className={hintText}>Shown when the page is shared on WhatsApp, Facebook and similar.</span></label>
              <ShareImageUpload onUploaded={setOgImage} />
              <label className="flex items-center gap-2 text-[13px] text-[#303030]"><input type="checkbox" checked={jsonLd} onChange={(event) => setJsonLd(event.target.checked)} className="h-4 min-h-0 w-4" /> Give Google the product&apos;s price, stock and reviews (Product and Review structured data)</label>
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card id="status" title="Status">
            <label className="sr-only" htmlFor={field("status")}>Status</label>
            <select id={field("status")} value={status} onChange={(event) => setStatus(event.target.value as RecordStatus)} className={`${inputClass} mt-0`}><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option></select>
            <p className={hintText}>{status === "active" ? "Shown on the storefront once saved." : status === "draft" ? "Hidden from the storefront until it is made active." : "Hidden from the storefront and kept out of the way."}</p>
          </Card>

          <Card id="organization" title="Product organization">
            <div>
              <div className="flex items-center justify-between gap-2"><span className={labelText}>Collections</span>{collectionsLoading ? null : <button type="button" onClick={() => setPickingCollections((value) => !value)} aria-expanded={pickingCollections} className="text-xs font-medium text-[#236339] underline-offset-2 hover:underline">{pickingCollections ? "Done" : "Edit"}</button>}</div>
              {collectionsLoading ? <div className="mt-2 h-10 animate-pulse rounded-lg bg-[#f1eee9]" /> : <>
                <div className="mt-1.5 flex min-h-10 flex-wrap gap-1.5 rounded-lg border border-[#cfcac4] p-1.5">
                  {chosenCollections.map((collection) => <span key={collection.id} className="inline-flex items-center gap-1 rounded-md bg-[#f1f0ee] py-0.5 pl-2 pr-0.5 text-xs text-[#303030]">{collection.name}<button type="button" onClick={() => toggleCollection(collection.id)} aria-label={`Remove from ${collection.name}`} className="inline-flex h-6 min-h-0 w-6 items-center justify-center rounded text-sm text-[#6d6a66] hover:bg-[#e3e0dc] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">×</button></span>)}
                  {!pickingCollections ? <button type="button" onClick={() => setPickingCollections(true)} className="inline-flex min-h-7 items-center gap-1 rounded-md px-2 text-xs text-[#4a4a4a] hover:bg-[#f1f0ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]"><span aria-hidden="true">⊕</span> Add collections</button> : null}
                </div>
                {pickingCollections ? <div className="mt-2 rounded-lg border border-[#e3e0dc] bg-[#fbfaf8] p-2" data-collection-picker>
                  <label className="sr-only" htmlFor={field("collection-search")}>Search collections</label>
                  <input id={field("collection-search")} value={collectionQuery} onChange={(event) => setCollectionQuery(event.target.value)} placeholder="Search collections" className={`${inputClass} mt-0`} />
                  <fieldset className="mt-2 max-h-64 overflow-y-auto">
                    <legend className="sr-only">Product collections</legend>
                    <div className="grid gap-1">{manualCollections.map((collection) => <label key={collection.id} className={`${pickable.includes(collection) ? "flex" : "hidden"} cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-white`}>
                      <input type="checkbox" checked={selectedCollectionIds.includes(collection.id)} onChange={() => toggleCollection(collection.id)} className="h-4 min-h-0 w-4" />
                      <span className="min-w-0"><span className="block truncate text-[#303030]">{collection.name}</span><span className="text-[11px] text-[#6d6a66]">{collection.productIds.length} products</span></span>
                    </label>)}</div>
                    {!pickable.length ? <p className="m-0 px-2 py-1.5 text-xs text-[#6d6a66]">No collection matches that search.</p> : null}
                  </fieldset>
                  <div className="mt-2 border-t border-[#e3e0dc] pt-2">
                    <label htmlFor="custom-collection" className={`${labelText} text-xs`}>Create a custom collection</label>
                    <div className="mt-1 flex gap-2">
                      <input id="custom-collection" value={customCollectionName} onChange={(event) => setCustomCollectionName(event.target.value)} onKeyDown={handleCustomCollectionKeyDown} placeholder="Collection name" className={`${inputClass} mt-0`} />
                      <button type="button" onClick={() => void createCollection()} disabled={!customCollectionName.trim() || creatingCollection} className={`${quietButton} min-h-10`}>{creatingCollection ? "Creating…" : "Create"}</button>
                    </div>
                  </div>
                </div> : null}
                {automaticNames.length ? <p className={hintText} data-automatic-collections>Also in, by their conditions: <strong className="font-medium text-[#303030]">{automaticNames.join(", ")}</strong>. Automatic collections are worked out again each time the product is saved.</p> : null}
              </>}
            </div>
            <div className="mt-4">
              <span className={labelText}>Badges</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Badges">{["New", "Bestseller", "Sale"].map((value) => <button type="button" key={value} aria-pressed={badges.includes(value)} onClick={() => toggle(badges, value, setBadges)} className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#236339] ${badges.includes(value) ? "border-[#1f2b22] bg-[#1f2b22] text-white" : "border-[#d4d0cc] bg-white text-[#303030]"}`}>{badges.includes(value) ? "✓ " : ""}{value}</button>)}</div>
            </div>
            <div className="mt-4 grid gap-3 border-t border-[#eeeae5] pt-4">
              <Switch checked={readyToShip} onChange={setReadyToShip} label="Ready to ship" hint="Listed on the Ready-to-Ship page." />
              <Switch checked={featured} onChange={setFeatured} label="Featured in the menu" hint="Can appear in the header's mega menu." />
            </div>
          </Card>

          <Card id="preview" title="Storefront preview" action={<span className="text-xs text-[#6d6a66]">As a card</span>}>
            {/* inert: the preview is a picture of the card, not a second way to leave the page. */}
            <div inert className="mx-auto max-w-[240px]"><ProductCard key={preview.metal} product={preview} /></div>
          </Card>
        </div>
      </div>

      <footer className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4d0cc] bg-white/95 p-3 shadow-lg backdrop-blur">
        {/* Unsaved changes are always said first: an upload's or a save's message never hides them. */}
        <span role="status" aria-live="polite" className="min-w-0 flex-1 text-xs text-[#4a4a4a]">{dirty ? ["Unsaved changes", notice || missing].filter(Boolean).join(". ") : notice || (valid ? "All changes saved" : missing)}</span>
        <div className="flex gap-2">
          {dirty && initial ? <button type="button" onClick={() => { if (window.confirm("Discard your changes to this product?")) setLeaving("discard"); }} disabled={saving} className={quietButton}>Discard</button> : null}
          <button type="submit" disabled={saving || uploading} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </footer>
    </form>
  </section>;
}
