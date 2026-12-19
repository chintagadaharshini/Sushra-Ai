import { getSessionUser } from "@/server/session";
import ShareReader from "./reader";
export const dynamic = "force-dynamic";
export default async function Page() {
  return <ShareReader signedIn={!!(await getSessionUser())} />;
}
