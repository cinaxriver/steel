import { state } from "../../chain";

export const dynamic = "force-dynamic";

export async function GET() {
  const text = JSON.stringify(await state(), (_, value) =>
    typeof value === "bigint" ? value.toString() : value,
  );
  return new Response(text, { headers: { "content-type": "application/json" } });
}
