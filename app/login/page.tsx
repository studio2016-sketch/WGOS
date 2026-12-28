import LoginScreen from "./LoginScreen";

export const dynamic = "force-dynamic";

export default async function LoginPage({searchParams}:{searchParams:Promise<{from?:string|string[]}>}) {
 return <LoginScreen
  returnToEnterprise={process.env.WGOS_ENTERPRISE_ENABLED==="true"&&(await searchParams).from==="enterprise"}
  authConfigured={Boolean(process.env.NEON_AUTH_BASE_URL)}
  isPreview={process.env.VERCEL_ENV==="preview"}
  isStaging={process.env.WGOS_ENVIRONMENT==="staging"}
 />;
}
