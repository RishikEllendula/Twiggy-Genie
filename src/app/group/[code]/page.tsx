import { GroupPage } from "@/components/GroupPage";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  return <GroupPage code={(await params).code} />;
}
