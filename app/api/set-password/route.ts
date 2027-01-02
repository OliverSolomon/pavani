import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/admin";
import { readPasswordToken, redeemPasswordToken } from "@/lib/auth/invites";
import { passwordProblem } from "@/lib/auth/passwords";
import { withinRateLimit } from "@/lib/leads";

/**
 * Public: sets a password from a link made on the Team page (/admin/set-password?token=…). The token is checked,
 * spent and the person signed out everywhere in one database call (staff_password_redeem, migration 0015).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { token?: unknown; password?: unknown; confirm?: unknown };
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirm = typeof body.confirm === "string" ? body.confirm : "";
  if (!(await withinRateLimit(request, "set-password", 10))) {
    return NextResponse.json({ error: "Too many tries. Please wait a few minutes and try again." }, { status: 429 });
  }
  const problem = passwordProblem(password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  if (password !== confirm) return NextResponse.json({ error: "The two passwords are not the same." }, { status: 400 });

  try {
    const before = await readPasswordToken(token);
    if (before.state !== "valid") return NextResponse.json({ error: stateMessage(before.state), state: before.state }, { status: 410 });
    const email = await redeemPasswordToken(token, password);
    if (!email) return NextResponse.json({ error: stateMessage("used"), state: "used" }, { status: 410 });
    await audit(email, "staff.password_set_by_link", email, { purpose: before.purpose });
    return NextResponse.json({ ok: true, email });
  } catch (error) {
    console.error("Setting a password from a link failed:", error);
    return NextResponse.json({ error: "The password could not be saved. Please try again." }, { status: 500 });
  }
}

function stateMessage(state: "expired" | "used" | "invalid") {
  if (state === "expired") return "This link has expired. Ask the person who invited you to send a new one.";
  if (state === "used") return "This link has already been used. Sign in with your password, or ask for a new link.";
  return "This link is not valid. Check that you opened the whole link, or ask for a new one.";
}
