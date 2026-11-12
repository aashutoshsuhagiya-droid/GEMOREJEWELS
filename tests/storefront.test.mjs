import test from "node:test";
import assert from "node:assert/strict";
import { catalogFacets, catalogFiltersFromQuery, filterCatalog, toggleCatalogFilter } from "../src/components/cj/catalog-filters.ts";
import { carouselPosition } from "../src/components/cj/carousel-state.ts";
import { storefrontNavigation } from "../src/components/cj/navigation.ts";

const catalogue = [
  { slug: "oval", name: "Pavé Oval", shape: "Oval", setting: "Solitaire", metal: "18ct Yellow Gold", metals: ["18ct Yellow Gold", "Platinum"], carat: "1.00ct", audPrice: 2999, clarity: "VVS2", color: "E", igeCertNo: "IGI-1", tag: "New" },
  { slug: "round", name: "Round Halo", shape: "Round", setting: "Halo", metal: "Platinum", metals: ["Platinum"], carat: "1.50ct", audPrice: 3000, clarity: "VS1", color: "F", igeCertNo: "IGI-2" },
  { slug: "pear", name: "Pear Solitaire", shape: "Pear", setting: "Solitaire", metal: "18ct Rose Gold", carat: "2.00ct", audPrice: 5000, clarity: "VVS2", color: "E", igeCertNo: "IGI-3" },
  { slug: "hoops", name: "Diamond Hoops", shape: "Round", setting: "Hoops", metal: "18ct Yellow Gold", carat: "0.50ct", audPrice: 1800, clarity: "VS1", color: "F" },
];
const slugs = products => products.map(product => product.slug);

test("collection facets use OR within a group and AND across groups, including secondary admin metals", () => {
  assert.deepEqual(slugs(filterCatalog(catalogue, { metal: ["Platinum"], shape: ["Oval", "Round"], setting: ["Solitaire"] })), ["oval"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, { metal: ["Platinum", "18ct Rose Gold"] })), ["oval", "round", "pear"]);
  assert.deepEqual(filterCatalog(catalogue, { metal: ["Platinum"], shape: ["Pear"] }), []);
});

test("price and carat brackets include boundary values exactly once", () => {
  assert.deepEqual(slugs(filterCatalog(catalogue, { price: ["under-3000"] })), ["oval", "hoops"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, { price: ["3000-5000"] })), ["round"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, { price: ["5000-plus"] })), ["pear"]);
  for (const [value, expected] of [["under-1", "hoops"], ["1-1.5", "oval"], ["1.5-2", "round"], ["2-plus", "pear"]]) assert.deepEqual(slugs(filterCatalog(catalogue, { carat: [value] })), [expected]);
  assert.deepEqual(filterCatalog(catalogue, { price: ["invented-range"] }), []);
});

test("facet counts reflect the other selected groups without inventing product options", () => {
  const facets = catalogFacets(catalogue, { shape: ["Oval"], metal: ["Platinum"] });
  const metals = facets.find(facet => facet.key === "metal").options;
  assert.equal(metals.find(option => option.value === "18ct Yellow Gold").count, 1);
  assert.equal(metals.find(option => option.value === "18ct Rose Gold").count, 0);
  assert.equal(facets.find(facet => facet.key === "shape").options.some(option => option.value === "Heart"), false);
  assert.deepEqual(catalogFacets([], {}), []);
});

test("search, accents, new-arrival links and query filters preserve the original catalogue", () => {
  const original = structuredClone(catalogue);
  assert.deepEqual(slugs(filterCatalog(catalogue, {}, { search: "pave oval" })), ["oval"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, {}, { search: "earring, hoop, drop" })), ["hoops"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, {}, { newArrivals: true })), ["oval"]);
  assert.deepEqual(slugs(filterCatalog(catalogue, { certification: ["IGI"] })), ["oval", "round", "pear"]);
  assert.deepEqual(catalogFiltersFromQuery({ shape: ["Oval", "Oval", "Pear"], metal: "Platinum", ignored: "script" }), { metal: ["Platinum"], shape: ["Oval", "Pear"] });
  const chosen = toggleCatalogFilter({ shape: ["Oval"], metal: ["Platinum"] }, "shape", "Oval");
  assert.deepEqual(chosen, { metal: ["Platinum"] });
  assert.deepEqual(catalogue, original);
});

test("carousel boundaries stay correct for overscroll, fractional widths and resizing", () => {
  assert.deepEqual(carouselPosition(-20, 1000, 1516, 258, 6), { index: 0, atStart: true, atEnd: false });
  assert.deepEqual(carouselPosition(258, 1000, 1516, 258, 6), { index: 1, atStart: false, atEnd: false });
  assert.deepEqual(carouselPosition(900, 1000, 1516, 258, 6), { index: 2, atStart: false, atEnd: true });
  assert.deepEqual(carouselPosition(0, 1000, 800, 258, 3), { index: 0, atStart: true, atEnd: true });
  assert.deepEqual(carouselPosition(0, 342, 2102, 352, 6), { index: 0, atStart: true, atEnd: false });
  assert.equal(carouselPosition(352.4, 342, 2102, 352, 6).index, 1);
  assert.deepEqual(carouselPosition(0, 0, 0, 0, 0), { index: 0, atStart: true, atEnd: true });
});

test("navigation keeps live collections and all five showroom destinations, including encoded cities", () => {
  const cities = ["Mumbai", "Delhi NCR", "Bengaluru", "Hyderabad", "Pune"];
  const nav = storefrontNavigation(cities, [{ id: "custom", name: "Admin collection", slug: "admin-collection" }]);
  assert.deepEqual(nav.map(item => item.label), ["ENGAGEMENT RINGS", "WEDDING RINGS", "FINE JEWELRY", "CUSTOM DESIGN", "GIFTS"]);
  assert.ok(nav[0].groups.flatMap(group => group.links).some(link => link.href === "/collections/admin-collection"));
  const cityLinks = nav.at(-1).groups.flatMap(group => group.links).filter(link => link.href.startsWith("/showroom?"));
  assert.deepEqual(cityLinks.map(link => new URL(link.href, "http://localhost:3000").searchParams.get("city")), cities);
  assert.equal(nav[0].groups.flatMap(group => group.links).find(link => link.label === "Three Stone").href, "/collections/wedding?setting=Three-Stone");
});
