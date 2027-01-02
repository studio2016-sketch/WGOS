import {NextResponse} from "next/server";
import {requireApiAgreement,requireApiUser} from "../../../../../../lib/authz";
import {createAgreementCheckout} from "../../../../../../lib/stripe-checkout";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireApiUser();if(!auth.ok)return NextResponse.json({ok:false,error:auth.error},{status:auth.status});
 try{const {id}=await params;const access=await requireApiAgreement(auth.identity,id);if(!access.ok)return NextResponse.json({ok:false,error:access.error},{status:access.status});const text=await req.text();const options=text?JSON.parse(text):{};
 if(options.collection!==undefined && options.collection!=="balance") return NextResponse.json({ok:false,error:"Unknown collection request."},{status:400});
 const checkout=await createAgreementCheckout({agreementId:id,balance:options.collection==="balance",actor:String((auth.identity as any).auth_user_id)});return NextResponse.json({ok:true,checkout});}
 catch(e){return NextResponse.json({ok:false,error:e instanceof Error?e.message:"Unable to create checkout"},{status:400});}
}
