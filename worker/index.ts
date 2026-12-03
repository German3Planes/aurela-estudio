import { portal } from "./portal";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url=new URL(request.url);
    if(url.pathname.startsWith("/api/")) {
      const response=await portal(request,env as Parameters<typeof portal>[1]).catch(()=>Response.json({error:"No pudimos completar la operación. Volvé a intentar."},{status:500}));
      return withNoIndex(response);
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response=await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    const hasClientSession=(request.headers.get("cookie")||"").split(";").some(value=>value.trim().startsWith("aurela_session="));
    if(url.pathname==="/admin"||url.pathname.startsWith("/admin/")||url.pathname.startsWith("/invitados/")||(url.pathname==="/"&&hasClientSession))return withNoIndex(response);
    return response;
  },
};

function withNoIndex(response:Response){
  const headers=new Headers(response.headers);
  headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export default worker;
