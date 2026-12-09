import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function proxyToBackend(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
  const { path } = await context.params;
  const search = req.nextUrl.search || "";
  const target = `${backendUrl}/api/${path.join("/")}${search}`;

  try {
    const res = await fetch(target, {
      method: req.method,
      headers: {
        accept: req.headers.get("accept") ?? "application/json",
      },
      cache: "no-store",
    });

    const body = await res.arrayBuffer();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") ?? "application/json",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Backend proxy error";
    return NextResponse.json({ detail: msg }, { status: 502 });
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(req, context);
}
