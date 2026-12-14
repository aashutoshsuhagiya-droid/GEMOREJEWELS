import { ConnectedReviewsScreen, type ReviewStatusFilter } from "@/components/admin/live-content-screens";

// ?status=pending opens the list on the reviews waiting for approval (the dashboard's alert links there).
const STATUSES: readonly ReviewStatusFilter[] = ["all", "pending", "published", "hidden"];

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const raw = (await searchParams).status;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return <ConnectedReviewsScreen initialStatus={STATUSES.find(status => status === value) ?? "all"}/>;
}
