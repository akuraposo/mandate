import { NextResponse } from "next/server";
import { z } from "zod";
import { createGatewayQuote } from "@/lib/gateway/client";

export const dynamic = "force-dynamic";

const QuoteRequestSchema = z.object({
  symbol: z.string().min(1).max(20),
  amountUsd: z.number().finite().positive().max(1_000_000),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = QuoteRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_QUOTE_REQUEST",
          detail: parsed.error.issues[0]?.message ?? "Invalid symbol or amountUsd",
        },
        { status: 400 },
      );
    }

    const quote = await createGatewayQuote({
      symbol: parsed.data.symbol,
      amountUsd: parsed.data.amountUsd,
    });
    return NextResponse.json(quote);
  } catch (err) {
    return NextResponse.json(
      {
        error: "QUOTE_FAILED",
        detail: err instanceof Error ? err.message : "Failed to compute quote",
      },
      { status: 500 },
    );
  }
}
