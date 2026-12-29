import { encode, state } from "../../chain";

export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(encode(await state()), { headers: { "content-type": "application/json" } });
}
