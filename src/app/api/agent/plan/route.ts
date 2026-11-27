import { NextResponse } from "next/server";
import { z } from "zod";
import { buildAgentPlan } from "@/lib/agent/planner";
import { MandatePolicySchema } from "@/lib/policy/schemas";

export const dynamic = "force-dynamic";

// PHYSICAL KEY ISOLATION:
// This route NEVER imports @/lib/crypto/stamp or reads TM_SIGNER_PRIVATE_KEY_HEX.
const PlanRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(1000),
  policy: MandatePolicySchema,
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = PlanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_PLAN_REQUEST",
          detail: parsed.error.issues[0]?.message ?? "Invalid prompt or policy",
        },
        { status: 400 },
      );
    }

    const plan = await buildAgentPlan(parsed.data.prompt, parsed.data.policy);
    return NextResponse.json(plan);
  } catch (err) {
    return NextResponse.json(
      {
        error: "PLANNER_FAILED",
        detail: err instanceof Error ? err.message : "Failed to build agent plan",
      },
      { status: 500 },
    );
  }
}
