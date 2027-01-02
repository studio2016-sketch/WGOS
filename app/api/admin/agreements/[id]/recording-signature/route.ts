import { NextResponse } from "next/server";
import { requireApiUser, requireApiAgreement } from "../../../../../../lib/authz";
import { producerSigningUrl, sendRecordingLetter } from "../../../../../../lib/recording-signature";

const headers = { "Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer" };
async function handle(req:Request, params:Promise<{id:string}>) {
  const auth=await requireApiUser();
  if (!auth.ok) return NextResponse.json({error:auth.error},{status:auth.status,headers});
  const {id}=await params;
  const allowed=await requireApiAgreement(auth.identity,id);
  if (!allowed.ok) return NextResponse.json({error:allowed.error},{status:allowed.status,headers});
  if (!["OWNER","ADMIN"].includes(auth.identity.role)) return NextResponse.json({error:"Owner access required."},{status:403,headers});
  try {
    if (req.method==="GET") {
      const url=await producerSigningUrl(id,auth.identity.email);
      return NextResponse.json(url ? {url} : {error:"This link is available to the named producer signer."},{status:url ? 200:403,headers});
    }
    if (req.headers.get("content-type")!=="application/pdf" || Number(req.headers.get("content-length") || 0)>2_000_000)
      return NextResponse.json({error:"Use a completed PDF up to 2 MB."},{status:400,headers});
    const result=await sendRecordingLetter(id,Buffer.from(await req.arrayBuffer()),auth.identity.auth_user_id);
    return NextResponse.json(result,{headers});
  } catch(e) { return NextResponse.json({error:e instanceof Error ? e.message : "Recording letter unavailable."},{status:400,headers}); }
}
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}) { return handle(req,params); }
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) { return handle(req,params); }
