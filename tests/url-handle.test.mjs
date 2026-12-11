import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { handleWhileTyping, isHandle, tidyHandle, typedHandle } from "../src/lib/url-handle.ts";

const root = resolve(import.meta.dirname, "..");
const read = relativePath => readFileSync(resolve(root, relativePath), "utf8");

test("a hyphen stays where it is typed, even at the end, so words can be joined", () => {
  assert.equal(handleWhileTyping("gold-"), "gold-");
  assert.equal(handleWhileTyping("gold-ring"), "gold-ring");
  assert.equal(handleWhileTyping("-"), "-");
  assert.equal(handleWhileTyping("gold "), "gold-", "a space becomes a hyphen as it is typed");
  assert.equal(handleWhileTyping("Gold Ring"), "gold-ring");
  assert.equal(handleWhileTyping("rings/bands"), "rings-bands");
  assert.equal(handleWhileTyping("café"), "cafe", "accents are dropped, not turned into hyphens");
});

test("typing keeps the caret where it was", () => {
  const input = { value: "goldRing", selectionStart: 5, setSelectionRange(start, end) { this.range = [start, end]; } };
  assert.equal(typedHandle(input), "goldring");
  assert.equal(input.value, "goldring");
  assert.deepEqual(input.range, [5, 5]);
  const plain = { value: "gold-", selectionStart: 5, setSelectionRange() { throw new Error("the caret is left alone when nothing changes"); } };
  assert.equal(typedHandle(plain), "gold-");
});

test("the saved handle is tidy", () => {
  assert.equal(tidyHandle("gold-"), "gold");
  assert.equal(tidyHandle("-gold--ring-"), "gold-ring");
  assert.equal(tidyHandle("  Gold   Ring! "), "gold-ring");
  assert.equal(tidyHandle("Women's Bands"), "women-s-bands", "the same handle the old editor made from a name, so saved products keep their address");
  assert.equal(tidyHandle("---"), "");
  assert.equal(tidyHandle("abc-def", 4), "abc", "cut to length without a hyphen left at the end");
  for (const handle of ["gold", "gold-ring", "lab-round-1-00ct-d-vs1"]) assert.ok(isHandle(handle), handle);
  for (const handle of ["", "gold-", "-gold", "gold--ring", "Gold", "gold ring"]) assert.ok(!isHandle(handle), handle);
});

test("product, collection and blog handle fields keep a typed hyphen, and the server saves a tidy handle", () => {
  const product = read("src/components/admin/connected-product-editor.tsx");
  assert.match(product, /onChange=\{\(event\) => handleSlugChange\(event\.currentTarget\)\} onBlur=\{handleSlugBlur\}/);
  assert.match(product, /setSlug\(typedHandle\(input\)\)/);
  assert.match(product, /slug: tidyHandle\(slug\) \|\| slugify\(name\)/);
  assert.ok(read("src/components/admin/repository-catalog-extras.tsx").includes(`label="URL slug" value={editing.slug} onChange={(slug) => setEditing({ ...editing, slug })} handle required`), "the collection URL slug field is a handle field");
  assert.match(read("src/components/admin/catalog/admin-ui.tsx"), /onChange=\{\(event\) => onChange\(typedHandle\(event\.currentTarget\)\)\}/);
  assert.match(read("src/components/admin/repository-marketing-content.tsx"), /update\("slug", typedHandle\(event\.currentTarget\)\)/);
  const route = read("src/app/api/admin/[resource]/route.ts");
  assert.match(route, /HANDLE_ENTITIES = new Set<EntityName>\(\["products", "collections", "blog"\]\)/);
  assert.match(route, /body\.value\.slug = tidyHandle\(body\.value\.slug\)/);
  for (const file of ["src/components/admin/connected-product-editor.tsx", "src/components/admin/repository-catalog-extras.tsx", "src/components/admin/repository-marketing-content.tsx"]) {
    assert.doesNotMatch(read(file), /onChange=\{[^}]*slugify\(event\.target\.value\)/, `${file} tidies on every keystroke again`);
  }
});
