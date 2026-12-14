import LoginScreen from "./LoginScreen";

export const dynamic = "force-dynamic";

export default function LoginPage() {
 return <LoginScreen
  authConfigured={Boolean(process.env.NEON_AUTH_BASE_URL)}
  isPreview={process.env.VERCEL_ENV==="preview"}
 />;
}
