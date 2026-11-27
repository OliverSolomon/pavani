import { adminFromRequest } from "@/lib/auth/admin";
import { imageRefUrl } from "@/lib/media";
import { sanityWriter } from "@/lib/sanityAdmin";

export const dynamic = "force-dynamic";

interface Row {
  _id: string;
  title: string | null;
  status: string | null;
  district: string | null;
  county: string | null;
  image: string | null;
  externalImage: string | null;
  slug: string | null;
}

/**
 * Published listings for pickers (shared groups, to-dos, deals). Any signed-in staff member.
 * Pavani listings have no buy/stay type: the project status from Studio (Off-Plan, Ready…)
 * fills listingType, and the district and county make the location.
 */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 80);
  try {
    const rows = await sanityWriter().fetch<Row[]>(
      `*[_type == "property" && !(_id in path("drafts.**"))
          && ($q == "" || title match $m || buildingName match $m || district->name match $m || county->name match $m)]
        | order(_updatedAt desc)[0...30]{
          _id, title, status, "district": district->name, "county": county->name,
          "image": image.asset._ref, "externalImage": image.externalUrl, "slug": slug.current
        }`,
      { q, m: `${q}*` }
    );
    const items = rows.map((row) => {
      const external = row.externalImage && /^https:\/\//i.test(row.externalImage) ? row.externalImage : null;
      return {
        id: row._id,
        title: row.title || "Untitled listing",
        listingType: row.status,
        location: [row.district, row.county].filter(Boolean).join(", ") || null,
        slug: row.slug,
        image: imageRefUrl(row.image, "w=160&h=120&fit=crop&auto=format") ?? external,
      };
    });
    return Response.json({ items }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Property search failed:", error);
    return Response.json({ items: [] }, { headers: { "cache-control": "no-store" } });
  }
}
