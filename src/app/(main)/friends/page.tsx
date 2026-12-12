import { FriendsView } from "@/components/friends-view";
import { loadFriends, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Friends" };

export default async function FriendsPage() {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  const profile = user ? await loadProfile(user.id) : null;
  const { cards, error } = await loadFriends();
  return (
    <>
      {error ? <p className="mb-3 text-sm text-amber">{error}</p> : null}
      <FriendsView cards={cards} username={profile?.username ?? ""} />
    </>
  );
}
