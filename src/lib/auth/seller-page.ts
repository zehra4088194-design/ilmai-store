import { redirect } from "next/navigation";
import { AuthenticationError, AuthorizationError } from "@/lib/errors";
import { requireSeller as check } from "./admin";

export async function requireSeller(allowExistingDeliveries=false) {
  try {
    return await check(allowExistingDeliveries);
  } catch (error) {
    if (error instanceof AuthenticationError) redirect("/login?redirect=/seller");
    if (error instanceof AuthorizationError) redirect("/seller-request");
    throw error;
  }
}
