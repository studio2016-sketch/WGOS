import {NextResponse,type NextRequest} from "next/server";
const {certifyHostedStaging}=require("./scripts/hosted-staging-certification.cjs");
const {stagingRequestAllowed}=require("./scripts/staging-request-policy.cjs");
const policy=require("./config/genesis-staging-route.json");
export function proxy(req:NextRequest){
 const staging=process.env.WGOS_ENVIRONMENT==="staging"||process.env.VERCEL_PROJECT_ID===policy.projectId||process.env.VERCEL_ENV==="preview";
 if(!staging)return NextResponse.next();
 if(!certifyHostedStaging(process.env).eligible)return NextResponse.json({error:"STAGING_CONFIGURATION_UNVERIFIED"},{status:503,headers:{"Cache-Control":"no-store"}});
 if(!stagingRequestAllowed(req.method,req.nextUrl.pathname))return NextResponse.json({error:"STAGING_INSPECTION_ONLY"},{status:403,headers:{"Cache-Control":"no-store"}});
 if(req.nextUrl.pathname==="/")return NextResponse.redirect(new URL("/enterprise",req.url));
 return NextResponse.next();
}
export const config={matcher:["/:path*"]};
