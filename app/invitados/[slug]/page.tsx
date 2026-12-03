import GuestPortal from "../../guest-portal";

export const metadata = {
  title: "Portal de invitados | Áurela Estudio",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function GuestEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <GuestPortal slug={slug} />;
}
