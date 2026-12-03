import { SignJWT, jwtVerify } from "jose";
import { SessionUser } from "@/types/domain";

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? "local-dev-secret");
function requireProductionSecret(){if(process.env.NODE_ENV==="production"&&(!process.env.JWT_SECRET||process.env.JWT_SECRET==="local-dev-secret"))throw new Error("Güvenli oturum anahtarı yapılandırılmalıdır.");}

export async function createSessionToken(user: SessionUser) {
  requireProductionSecret();
  return new SignJWT(user)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret);
}

export async function readSessionToken(token: string) {
  requireProductionSecret();
  const result = await jwtVerify<SessionUser>(token, secret);
  return result.payload;
}

export function isManager(user?: SessionUser | null) {
  return user?.role === "MANAGER";
}

export function canManageSite(user?: SessionUser | null) {
  return user?.role === "MANAGER" || user?.role === "SITE_MODERATOR";
}
