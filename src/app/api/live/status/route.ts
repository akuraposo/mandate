import { NextResponse } from "next/server";
import { getGatewayEnvStatus, readVerifiedProof } from "@/lib/gateway/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = getGatewayEnvStatus();
  const proof = readVerifiedProof();

  return NextResponse.json({
    liveConfigured: status.liveConfigured,
    hasOrgKey: status.hasOrgKey,
    hasSignerKey: status.hasSignerKey,
    demoSolanaAddress: status.demoSolanaAddress,
    proof,
  });
}
