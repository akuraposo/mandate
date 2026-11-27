import { NextResponse } from "next/server";
import { getFeaturedCatalogWithPrices } from "@/lib/gateway/public-market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getFeaturedCatalogWithPrices();
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error: "CATALOG_FETCH_FAILED",
        detail: err instanceof Error ? err.message : "Failed to load catalog",
      },
      { status: 500 },
    );
  }
}
