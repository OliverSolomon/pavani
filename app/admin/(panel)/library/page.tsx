import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { sanityWriter } from "@/lib/sanityAdmin";
import LibraryApp, { type DesignOption, type DistrictOption, type LibraryAsset, type PropertyFolder, type StreetOption } from "./LibraryApp";

export default async function LibraryPage() {
  const staff = await requireAdmin("library");
  const client = sanityWriter();
  const canListing = can(staff, "content");
  const [assets, properties, designs, districts, streets] = await Promise.all([
    client.fetch<LibraryAsset[]>(
      `*[_type in ["sanity.imageAsset", "sanity.fileAsset"]] | order(_createdAt desc)[0...2000]{
        "id": _id, "kind": _type, url, "name": originalFilename, mimeType, size, "createdAt": _createdAt,
        "width": metadata.dimensions.width, "height": metadata.dimensions.height,
        "uses": count(*[references(^._id)])
      }`
    ),
    // Drafts too, so photos assigned to a listing that is not published yet are found under it.
    client.fetch<PropertyFolder[]>(
      `*[_type == "property"] | order(title asc){
        "id": _id, title, "listingType": status, "bedrooms": details, "location": street->name, "district": district->name,
        "assetIds": array::unique(array::compact([image.asset._ref] + coalesce(media[_type == "image"].asset._ref, [])))
      }`
    ),
    getPool()?.query<DesignOption>("SELECT id, name, width, height FROM designs ORDER BY updated_at DESC LIMIT 100"),
    canListing
      ? client.fetch<DistrictOption[]>(`*[_type == "district" && !(_id in path("drafts.**"))] | order(name asc){ "id": _id, name, "county": county->name }`)
      : Promise.resolve([] as DistrictOption[]),
    canListing
      ? client.fetch<StreetOption[]>(`*[_type == "street" && !(_id in path("drafts.**"))] | order(name asc){ "id": _id, name, "district": district._ref }`)
      : Promise.resolve([] as StreetOption[]),
  ]);
  // One folder per listing: the draft (what is being worked on) wins over the published copy.
  const published = new Set(properties.filter((row) => !row.id.startsWith("drafts.")).map((row) => row.id));
  const folders = new Map<string, PropertyFolder>();
  for (const row of properties) {
    const id = row.id.replace(/^drafts\./, "");
    if (!folders.has(id) || row.id.startsWith("drafts.")) folders.set(id, { ...row, id, draft: !published.has(id) });
  }
  return (
    <LibraryApp
      initial={assets}
      properties={[...folders.values()].sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""))}
      designs={designs?.rows ?? []}
      districts={districts}
      streets={streets}
      canDesign={can(staff, "design")}
      canListing={canListing}
    />
  );
}
